"""고객 접속(로그인) 감사 로그 — 기록 헬퍼 + 조회 API (AccessLog, 2026-07).

GET /api/access-logs        — 본인 접속 로그(최신순, get_current_user)
GET /api/admin/access-logs  — 전체 조회·필터(get_current_admin)

기록은 auth.py 라우트가 record_access() 를 best-effort 로 호출한다(로그인 자체는 절대
막지 않는다). ★원문 IP 는 저장·응답 어디에도 노출하지 않는다★ — 저장은 sha256 해시
(ip_hash)+앞2옥텟(ip_prefix), 응답은 ip_prefix 만.
"""
from __future__ import annotations

import logging
from datetime import datetime, timezone, timedelta
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import and_, or_
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_current_admin
from app.api.routes._log_cursor import decode_log_cursor, encode_log_cursor
from app.db.database import get_db, SessionLocal
from app.models.models import User
from app.models.access_log import AccessLog

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/access-logs", tags=["접속 로그"])
admin_router = APIRouter(prefix="/api/admin/access-logs", tags=["접속 로그(어드민)"])

# 유효 이벤트 — 그 외 값은 'unknown' 으로 저장(정직: 임의 문자열 방치 금지).
# 'password_change'(로그인 상태에서 현재 비밀번호를 알고 바꾼 것)는 'password_reset'
# (코드·SMS 로 현재 비밀번호 없이 되찾은 것)과 **다른 사건**이다 — 보안 화면에서
# 고객이 «내가 한 것인지»를 가르는 유일한 단서라 한 이름으로 뭉개지 않는다(§178).
# 'email_change'(마이페이지에서 이메일 주소를 바꾼 것 — auth.py `change_my_email`)도
# 따로 둔다. 그 주소는 `password_reset.py` `reset_request` 가 **재설정 코드를 보내는
# 곳**이라, 세션을 쥔 누군가가 그것을 갈아 끼우면 이후의 비밀번호 되찾기가 통째로
# 그 사람에게 간다 — 비밀번호를 바꾼 것과 같은 무게의 사건이다.
# 'password_reset_request'(재설정 «코드를 보내 달라» 고 요청한 것)는
# 'password_reset'(그 코드를 맞혀 실제로 비밀번호를 바꾼 것)과 **다른 사건**이다 —
# 계정 탈취의 **가장 이른 신호**가 이쪽이다. 탈취자가 코드를 요청해 놓고 못 맞히면
# 'password_reset' 은 끝까지 안 적히므로, 이 값이 없으면 고객의 보안 화면에는
# 「누군가 내 비밀번호를 되찾으려 했다」가 **한 줄도 남지 않는다**(§178).
# 적는 자리는 `password_reset.py` 의 `reset_request`(이메일)·
# `reset_by_phone_request`(SMS) 둘이고, **코드가 실제로 나간 회만** 적는다.
VALID_EVENTS = {
    "login", "login_fail", "logout", "token_refresh",
    "password_reset_request", "password_reset", "password_change", "email_change",
}

# 기기 종류 표시 순서 — parse_device_type() 이 내는 값(mobile|tablet|desktop|bot|unknown).
# 이 표에 없는 값(옛 행 등)은 뒤에 알파벳순으로 붙는다.
_DEVICE_ORDER = ["desktop", "mobile", "tablet", "bot", "unknown"]

# 구분(이벤트) 표시 순서 — `my_access_logs` 의 `events` 칸이 이 차례로 나간다.
# ★왜 생겼나(2026-09-30 · 조각 ᵈʳᵛ-ᵃᶜˡᵉᵛᵖʳᵉˢ)★ [기기] 칸은 이미 «이 고객의 기록에
# 실제로 있는 값만» 내려주는데([기기] = `device_types`), [구분] 은 그 칸이 없어
# 두 기기의 화면이 여덟 갈래를 **통째로 박아 두고** 있었다. 그래서 SMS 재설정을 한
# 번도 안 쓴 고객에게 「비밀번호 재설정」이 뜨고, 고를 때마다 **반드시 0건**이다 —
# `device_types` 를 세울 때 §178 로 막았던 것과 **같은 결함**이다.
# 이 표에 없는 값(`unknown` 등 옛 행)은 뒤에 알파벳순으로 붙는다 — 그 줄도 고객의
# 기록이라 좁혀 볼 길을 없애지 않는다(§178 — 있는 것을 감추지 않는다).
_EVENT_ORDER = [
    "login", "login_fail", "token_refresh", "logout",
    "password_reset_request", "password_reset", "password_change", "email_change",
]

# 클라이언트(앱) 표시 순서 — parse_client_app() 이 내는 값.
# 이 표에 없는 값(옛 행 등)은 뒤에 알파벳순으로 붙는다.
_CLIENT_APP_ORDER = ["pc-app", "mobile-app", "browser", "admin-web", "homepage", "unknown"]

# UA 가 «앱» 이라고 스스로 말하는 표식. 앱은 Origin 이 없거나(네이티브 fetch)
# `http://localhost`(Capacitor/Expo)라 Origin 으로는 가를 수 없다 — UA 가 유일한 단서다.
_UA_PC_APP = ("electron",)
_UA_MOBILE_APP = ("expo", "okhttp", "dalvik", "cfnetwork", "reactnative", "react-native")

# 브라우저 Origin 호스트 → 앱 이름. `CORS_ORIGINS`(core/config.py)에 실제로 적힌
# 운영 호스트만 적는다(§178 — 없는 주소를 지어내지 않는다).
_ORIGIN_ADMIN = ("alpha-admin",)
_ORIGIN_HOMEPAGE = ("cafe24", "xn--ai-ro2im86dohhp4oltbovl", "한국ai투자센터")

# 클라이언트가 스스로 밝힐 수 있는 헤더. 값은 위 _CLIENT_APP_ORDER 안의 것만 받는다
# (임의 문자열을 그대로 적으면 이 칸이 곧 쓰레기가 된다 — `event` 와 같은 규칙).
CLIENT_APP_HEADER = "x-client-app"


# ──────────────────────────────────────────────────────────────────────────────
# IP/UA 추출 + 개인정보 최소화 (원문 IP 미저장)
# ──────────────────────────────────────────────────────────────────────────────
def client_meta(request: Optional[Request]) -> tuple[Optional[str], Optional[str]]:
    """요청에서 (client_ip, user_agent) 추출.

    IP: X-Forwarded-For(Render 프록시) 우선(맨 앞 = 원 클라이언트), 없으면
    request.client.host. ★여기서 얻은 원문 IP 는 record_access 내부에서 해시+prefix
    로만 변환되고 절대 저장되지 않는다.★
    """
    if request is None:
        return None, None
    ip: Optional[str] = None
    try:
        xff = request.headers.get("x-forwarded-for") or request.headers.get("X-Forwarded-For")
        if xff:
            ip = xff.split(",")[0].strip() or None
        if not ip:
            xri = request.headers.get("x-real-ip")
            if xri:
                ip = xri.strip() or None
        if not ip and request.client:
            ip = request.client.host
    except Exception:  # noqa: BLE001
        ip = None
    ua = None
    try:
        ua = request.headers.get("user-agent")
    except Exception:  # noqa: BLE001
        ua = None
    return ip, ua


def hash_ip(ip: Optional[str]) -> Optional[str]:
    """★원문 IP 저장 금지★ — sha256(ip+salt) 헥사 해시만 반환.

    analytics 의 동일 유틸(같은 salt)을 재사용해 방문 로그와 해시가 일관된다.
    import 실패 시 로컬 폴백으로 계산(어떤 경우에도 원문은 저장하지 않는다).
    """
    if not ip:
        return None
    try:
        from app.api.routes.analytics import hash_ip as _analytics_hash_ip
        return _analytics_hash_ip(ip)
    except Exception:  # noqa: BLE001
        import hashlib
        return hashlib.sha256((ip + "alpha-access-ip-salt-v1").encode("utf-8")).hexdigest()


def ip_prefix(ip: Optional[str]) -> Optional[str]:
    """원문 IP → 앞 2옥텟만 표시용("1.2.x.x"). 원문 전체는 저장하지 않는다.

    IPv4: "1.2.3.4" → "1.2.x.x". IPv6: 앞 2그룹만 → "2001:db8:x".
    """
    if not ip:
        return None
    s = ip.strip()
    if not s:
        return None
    if ":" in s:  # IPv6
        groups = [g for g in s.split(":") if g != ""]
        head = ":".join(groups[:2]) if groups else ""
        return (f"{head}:x")[:20] if head else None
    parts = s.split(".")
    if len(parts) == 4:
        return f"{parts[0]}.{parts[1]}.x.x"[:20]
    return None


def parse_device_type(user_agent: Optional[str]) -> str:
    """User-Agent → mobile|tablet|desktop|bot|unknown. analytics 유틸 재사용."""
    try:
        from app.api.routes.analytics import parse_device_type as _pdt
        return _pdt(user_agent)
    except Exception:  # noqa: BLE001
        return "unknown"


def client_origin(request: Optional[Request]) -> Optional[str]:
    """요청의 Origin(없으면 Referer)을 돌려준다. 브라우저만 보내는 값이다.

    ★`client_meta` 에 세 번째 칸을 더하지 않은 까닭★ 그 함수를 부르는 자리가 여럿이고
    (`record_access_from_request` · 테스트), 튜플 길이를 바꾸면 전부 깨진다. 이 칸은
    «있으면 쓰는» 값이라 따로 뽑는다.
    """
    if request is None:
        return None
    try:
        v = request.headers.get("origin") or request.headers.get("referer")
        return (v or "").strip() or None
    except Exception:  # noqa: BLE001
        return None


def _origin_host(origin: Optional[str]) -> str:
    """Origin/Referer 문자열 → 호스트만(소문자). 못 읽으면 빈 문자열."""
    s = (origin or "").strip().lower()
    if not s:
        return ""
    if "//" in s:
        s = s.split("//", 1)[1]
    s = s.split("/", 1)[0]
    # 포트 제거(IPv6 대괄호 꼴은 이 칸에 올 일이 없어 단순히 자른다).
    if ":" in s:
        s = s.rsplit(":", 1)[0]
    return s


def parse_client_app(
    user_agent: Optional[str],
    origin: Optional[str] = None,
    declared: Optional[str] = None,
) -> str:
    """(UA, Origin) → pc-app|mobile-app|admin-web|homepage|browser|unknown.

    ★왜 생겼나(2026-10-13 · 조각 ᵈʳᵛ-ʷᵉᵇʳᵉᵃᶜʰ)★ `device_type` 은 «기기» 만 가른다 —
    Electron PC 프로그램도 웹 브라우저도 둘 다 `desktop` 이다. 그래서 고객의 보안
    화면 「접속 기록」은 ⟪내 PC 프로그램에서 들어온 로그인⟫ 과 ⟪누군가 브라우저로
    들어온 로그인⟫ 을 **같은 한 글자**로 그렸고, 운영에서도 ⟪어느 클라이언트가
    실제로 쓰이는가⟫ 를 세는 자리가 0곳이었다.

    ★판정 차례 — 확실한 것부터★
      ⑴ 클라이언트가 스스로 밝힌 값(`X-Client-App`) — 단, 아는 값일 때만.
      ⑵ UA 의 앱 표식(Electron / Expo·okhttp·CFNetwork…) — 앱은 Origin 이 없다.
      ⑶ 브라우저면 Origin 호스트로 어드민/홈페이지를 가른다.
      ⑷ 그 밖의 브라우저는 `browser` — ★`web-trading` 이라고 적지 않는다★
         (`CORS_ORIGINS` 에 그 앱의 운영 호스트가 **0개**라 가를 근거가 없다 · §178).
      ⑸ 아무 단서도 없으면 `unknown`.
    """
    d = (declared or "").strip().lower()
    if d in _CLIENT_APP_ORDER and d != "unknown":
        return d

    ua = (user_agent or "").lower()
    if any(t in ua for t in _UA_PC_APP):
        return "pc-app"
    if any(t in ua for t in _UA_MOBILE_APP):
        return "mobile-app"

    host = _origin_host(origin)
    if host:
        if any(t in host for t in _ORIGIN_ADMIN):
            return "admin-web"
        if any(t in host for t in _ORIGIN_HOMEPAGE):
            return "homepage"

    # 브라우저라고 말할 근거가 있을 때만 browser. UA 도 Origin 도 없으면 모른다.
    if host or "mozilla" in ua:
        return "browser"
    return "unknown"


# ──────────────────────────────────────────────────────────────────────────────
# 기록 헬퍼 — auth.py 라우트가 best-effort 로 호출 (로그인 자체를 절대 막지 않음)
# ──────────────────────────────────────────────────────────────────────────────
def record_access(
    db_or_session=None,
    *,
    event: str,
    user_id: Optional[int] = None,
    username_tried: Optional[str] = None,
    ip: Optional[str] = None,
    user_agent: Optional[str] = None,
    origin: Optional[str] = None,
    declared_client_app: Optional[str] = None,
) -> Optional[int]:
    """AccessLog 1행 insert + commit. 실패해도 예외를 호출부로 던지지 않는다(best-effort).

    Args:
        db_or_session: 있으면 그 세션을 사용(테스트), 없으면 자체 SessionLocal 을 연다.
            ★기본 None 권장★ — 격리 세션으로 로그인 라우트의 트랜잭션에 개입하지 않는다.
        ip: 원문 IP. ★내부에서 해시+앞2옥텟으로만 변환되어 저장되며 원문은 저장 X★.

    Returns:
        생성된 AccessLog.id (성공 시). 실패 시 None.
    """
    own = db_or_session is None
    db = None
    try:
        ev = event if event in VALID_EVENTS else "unknown"
        row = AccessLog(
            user_id=user_id,
            username_tried=(str(username_tried)[:50] if username_tried else None),
            event=ev[:20],
            ip_hash=hash_ip(ip),        # ★해시만★
            ip_prefix=ip_prefix(ip),    # ★앞2옥텟만★ — 원문 전체 저장 금지
            user_agent=(str(user_agent)[:300] if user_agent else None),
            device_type=parse_device_type(user_agent),
            client_app=parse_client_app(user_agent, origin, declared_client_app),
        )
        db = db_or_session or SessionLocal()
        db.add(row)
        db.commit()
        try:
            db.refresh(row)
        except Exception:  # noqa: BLE001
            pass
        return row.id
    except Exception as exc:  # noqa: BLE001 — 기록 실패가 로그인을 깨지 않게(정직 로그만)
        logger.warning("[AccessLog] 기록 실패(무시, 로그인 흐름 유지): %s", exc)
        if db is not None:
            try:
                db.rollback()
            except Exception:  # noqa: BLE001
                pass
        return None
    finally:
        if own and db is not None:
            try:
                db.close()
            except Exception:  # noqa: BLE001
                pass


def record_access_from_request(
    request: Optional[Request],
    *,
    event: str,
    user_id: Optional[int] = None,
    username_tried: Optional[str] = None,
) -> Optional[int]:
    """Request 에서 IP/UA 를 추출해 record_access 를 호출하는 편의 래퍼(best-effort)."""
    try:
        ip, ua = client_meta(request)
        declared = None
        try:
            declared = request.headers.get(CLIENT_APP_HEADER) if request is not None else None
        except Exception:  # noqa: BLE001
            declared = None
        return record_access(
            event=event, user_id=user_id, username_tried=username_tried,
            ip=ip, user_agent=ua, origin=client_origin(request),
            declared_client_app=declared,
        )
    except Exception as exc:  # noqa: BLE001
        logger.warning("[AccessLog] request 기록 실패(무시): %s", exc)
        return None


# ──────────────────────────────────────────────────────────────────────────────
# 조회 API — 본인 / 어드민 (원문 IP·해시 미노출, ip_prefix 만)
# ──────────────────────────────────────────────────────────────────────────────
def _serialize_self(row: AccessLog) -> dict:
    """본인 조회 — 최소 정보만(ip_prefix, 해시·원문 미노출)."""
    created = row.created_at
    return {
        "event": row.event,
        "device_type": row.device_type,
        # 옛 행은 null 이다 — 화면은 그때 종전처럼 device_type 만 그린다(§178).
        "client_app": row.client_app,
        "ip_prefix": row.ip_prefix,   # 앞2옥텟만 — 원문/해시 노출 금지
        "created_at": created.isoformat() if created else None,
    }


def _serialize_admin(row: AccessLog, username: Optional[str]) -> dict:
    """어드민 조회 — user 조인 username 포함. ip_hash·원문 IP 는 노출하지 않는다."""
    created = row.created_at
    return {
        "user_id": row.user_id,
        "username": username,
        "username_tried": row.username_tried,
        "event": row.event,
        "device_type": row.device_type,
        "client_app": row.client_app,
        "ip_prefix": row.ip_prefix,   # 앞2옥텟만
        "created_at": created.isoformat() if created else None,
    }


@router.get("", summary="본인 접속 로그 (최신순)")
def my_access_logs(
    days: Optional[int] = Query(None, ge=1, le=365),
    limit: int = Query(100, ge=1, le=1000),
    offset: int = Query(0, ge=0),
    cursor: Optional[str] = Query(
        None,
        description="더 보기 커서(응답 next_cursor 를 그대로 대입) — 있으면 offset 무시, 새 행 유실·중복 없음",
    ),
    event: Optional[str] = Query(None),
    device_type: Optional[str] = Query(None, description="기기 종류로 좁히기(desktop|mobile|tablet|bot|unknown)"),
    client_app: Optional[str] = Query(None, description="앱으로 좁히기(pc-app|mobile-app|admin-web|homepage|browser|unknown)"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """본인 접속 로그. `event`·`device_type` 으로 좁힐 수 있다.

    ★`cursor`★(Q-204) `offset` 만으로 "더 보기" 를 거듭하면, 한 페이지 요청
    사이에 새 행이 `limit` 개 이상 쌓이는 순간 받은 행 전부가 "겹친 행"으로
    오판돼 더보기가 멈춘다. `cursor` 를 보내면 `offset` 대신 (created_at, id)
    복합 위치로 다음 행을 받아 이 문제가 없다 — 기존 `offset` 경로는 그대로
    둔다(하위호환).

    ★`device_types`★ — 좁히기 «전» 기준으로, 이 고객의 로그에 **실제로 있는** 기기
    종류만 돌려준다(기간만 적용, event·device_type 은 빼고 센다). 화면이 그걸로
    [기기] 칸을 만들면 §178 대로 «고를 수 있는데 반드시 0건» 인 값이 생기지 않는다.

    ★`events`★ — 같은 규칙을 [구분] 에도 준다(2026-09-30 · 조각 ᵈʳᵛ-ᵃᶜˡᵉᵛᵖʳᵉˢ).
    이 칸이 없던 동안 두 기기의 화면은 여덟 갈래를 **통째로 박아 두었고**
    (`alpha-desktop/src/lib/accessLogView.ts` `ACCESS_EVENT_FILTERS` ·
    폰 같은 파일의 칩 표), 그래서 SMS 로 비밀번호를 되찾은 적이 없는 고객에게도
    「비밀번호 재설정」이 떠서 고를 때마다 반드시 0건이었다. `device_types` 와
    **같은 기준**이다 — 기간만 적용, `event`·`device_type` 은 빼고 센다.
    """
    base = db.query(AccessLog).filter(AccessLog.user_id == current_user.id)
    since = None
    if days:
        since = datetime.now(timezone.utc) - timedelta(days=days)
        base = base.filter(AccessLog.created_at >= since)

    # 기간 안에 실제로 있는 기기 종류(좁히기 전) — 없는 값은 내려보내지 않는다.
    present = [
        r[0] for r in base.with_entities(AccessLog.device_type).distinct().all()
        if r[0]
    ]
    device_types = sorted(present, key=lambda d: (_DEVICE_ORDER.index(d) if d in _DEVICE_ORDER else len(_DEVICE_ORDER), d))

    # 기간 안에 실제로 있는 구분(좁히기 전) — [기기] 와 **같은 기준**이다.
    present_events = [
        r[0] for r in base.with_entities(AccessLog.event).distinct().all()
        if r[0]
    ]
    events = sorted(present_events, key=lambda e: (_EVENT_ORDER.index(e) if e in _EVENT_ORDER else len(_EVENT_ORDER), e))

    # 기간 안에 실제로 있는 앱(좁히기 전) — [기기]·[구분] 과 **같은 기준**이다.
    # 옛 행은 이 칸이 null 이라 목록에 안 뜬다(§178 — 모르는 것을 값으로 지어내지 않는다).
    present_apps = [
        r[0] for r in base.with_entities(AccessLog.client_app).distinct().all()
        if r[0]
    ]
    client_apps = sorted(
        present_apps,
        key=lambda a: (_CLIENT_APP_ORDER.index(a) if a in _CLIENT_APP_ORDER else len(_CLIENT_APP_ORDER), a),
    )

    q = base
    if event:
        q = q.filter(AccessLog.event == event)
    if device_type:
        q = q.filter(AccessLog.device_type == device_type)
    if client_app:
        q = q.filter(AccessLog.client_app == client_app)
    total = q.count()
    paged = q.order_by(AccessLog.created_at.desc(), AccessLog.id.desc())
    if cursor:
        try:
            cursor_ts, cursor_id = decode_log_cursor(cursor)
        except ValueError:
            raise HTTPException(status_code=400, detail="유효하지 않은 cursor 입니다")
        paged = paged.filter(
            or_(
                AccessLog.created_at < cursor_ts,
                and_(AccessLog.created_at == cursor_ts, AccessLog.id < cursor_id),
            )
        )
        rows = paged.limit(limit).all()
    else:
        rows = paged.offset(offset).limit(limit).all()
    next_cursor = encode_log_cursor(rows[-1].created_at, rows[-1].id) if len(rows) == limit else None
    return {
        "count": len(rows),
        "total": total,
        "limit": limit,
        "offset": offset,
        "next_cursor": next_cursor,
        "device_types": device_types,
        "events": events,
        "client_apps": client_apps,
        "items": [_serialize_self(r) for r in rows],
    }


@admin_router.get("", summary="전체 접속 로그 조회·필터 (어드민)")
def admin_access_logs(
    user_id: Optional[int] = Query(None),
    username: Optional[str] = Query(None),
    event: Optional[str] = Query(None),
    days: Optional[int] = Query(None, ge=1, le=365),
    limit: int = Query(200, ge=1, le=2000),
    offset: int = Query(0, ge=0),
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    q = db.query(AccessLog)
    if user_id is not None:
        q = q.filter(AccessLog.user_id == user_id)
    if username:
        # username → user_id 해석 후 필터(성공 로그). 조회 실패 시 실패 로그의 시도된 아이디도 포함.
        matched = db.query(User).filter(User.username == username).first()
        if matched is not None:
            q = q.filter(
                (AccessLog.user_id == matched.id) | (AccessLog.username_tried == username)
            )
        else:
            q = q.filter(AccessLog.username_tried == username)
    if event:
        q = q.filter(AccessLog.event == event)
    if days:
        since = datetime.now(timezone.utc) - timedelta(days=days)
        q = q.filter(AccessLog.created_at >= since)
    total = q.count()
    rows = q.order_by(AccessLog.created_at.desc(), AccessLog.id.desc()).offset(offset).limit(limit).all()

    # user_id → username 조인 표시 (배치 조회)
    uids = {r.user_id for r in rows if r.user_id is not None}
    name_map: dict[int, str] = {}
    if uids:
        for u in db.query(User.id, User.username).filter(User.id.in_(uids)).all():
            name_map[u.id] = u.username

    return {
        "count": len(rows),
        "total": total,
        "filters": {"user_id": user_id, "username": username, "event": event, "days": days},
        "limit": limit,
        "offset": offset,
        "items": [_serialize_admin(r, name_map.get(r.user_id)) for r in rows],
    }

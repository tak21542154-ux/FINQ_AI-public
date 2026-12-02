"""웹/앱 트래픽·유입경로(acquisition) 분석 API (2026-07).

수집(공개 비콘) + 집계(어드민) 를 제공한다. 어드민 대시보드/홈페이지 비콘이
이 계약을 소비한다(계약 고정 — 임의 변경 금지).

정직·보안(§178, 컴플라이언스):
  - 원문 IP 저장·로그 금지 — sha256(ip+salt) 해시만(hash_ip).
  - 비콘은 인증·CSRF 없이 열려 있으므로 실패해도 사이트를 깨지 않는다:
    /api/track 은 어떤 예외에도 항상 200 {"ok": true} 를 반환한다.
  - 데이터 없으면 빈 배열/0 을 정직하게 반환(가짜 수치 금지).
"""
from __future__ import annotations

import hashlib
import json
import logging
import os
from datetime import datetime, timedelta, timezone
from typing import Optional
from urllib.parse import urlparse

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy import and_, case, distinct, func, or_
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin
from app.services.analytics_self_host import (
    external_host_expr,
    external_only,
)
from app.services.analytics_surface import (
    DEFAULT_SURFACE,
    SURFACE_APP,
    SURFACE_LABEL,
    SURFACE_PC,
    normalize_surface,
    surface_filter,
)
from app.db.database import get_db
from app.models.analytics import AnalyticsEvent
from app.models.payment import Payment

logger = logging.getLogger(__name__)

# ──────────────────────────────────────────────────────────────────────────────
# 라우터 (공개 비콘 + 어드민 집계)
# ──────────────────────────────────────────────────────────────────────────────
public_router = APIRouter(tags=["트래픽 분석"])
admin_router = APIRouter(prefix="/api/admin/analytics", tags=["어드민-트래픽 분석"])

# ── 파싱 상수 ──────────────────────────────────────────────────────────────────
VALID_EVENTS = {"pageview", "signup_start", "app_open", "custom"}
PAID_MEDIA = {"cpc", "ppc", "paid", "cpm", "cpv", "display"}
# 검색엔진 호스트(organic 판정) — referrer_host 부분일치.
SEARCH_ENGINE_HOSTS = ("google.", "naver.", "bing.", "daum.", "yahoo.",
                       "duckduckgo.", "baidu.", "yandex.", "kakao.")

# ip_hash salt — 재시작 간 일관성 위해 전용 env 우선(미설정 시 상수 폴백).
# 원문 IP 는 절대 저장하지 않으며, salt 는 레인보우테이블 방지를 위한 것.
_IP_SALT = os.getenv("ANALYTICS_IP_SALT") or "alpha-analytics-ip-salt-v1"


def hash_ip(ip: Optional[str]) -> Optional[str]:
    """★원문 IP 저장 금지★ — sha256(ip+salt) 헥사 해시만 반환."""
    if not ip:
        return None
    return hashlib.sha256((ip + _IP_SALT).encode("utf-8")).hexdigest()


def parse_referrer_host(referrer: Optional[str]) -> Optional[str]:
    """referrer URL → host(소문자, www 제거). 파싱 실패 시 None."""
    if not referrer:
        return None
    try:
        netloc = urlparse(referrer.strip()).netloc.lower()
        if not netloc:
            # scheme 없는 값도 시도 (e.g. "naver.com/path")
            netloc = urlparse("//" + referrer.strip()).netloc.lower()
        if "@" in netloc:
            netloc = netloc.split("@", 1)[1]
        if ":" in netloc:
            netloc = netloc.split(":", 1)[0]
        if netloc.startswith("www."):
            netloc = netloc[4:]
        return netloc[:150] or None
    except Exception:
        return None


def parse_device_type(user_agent: Optional[str]) -> str:
    """User-Agent → mobile|tablet|desktop|bot|unknown (경량 휴리스틱, 외부 의존 없음)."""
    if not user_agent:
        return "unknown"
    ua = user_agent.lower()
    bot_tokens = ("bot", "crawl", "spider", "slurp", "curl", "wget",
                  "python-requests", "httpx", "headless", "monitor", "preview",
                  "facebookexternalhit", "bingpreview", "lighthouse")
    if any(t in ua for t in bot_tokens):
        return "bot"
    if "ipad" in ua or ("tablet" in ua) or ("android" in ua and "mobile" not in ua):
        return "tablet"
    mobile_tokens = ("iphone", "android", "mobile", "ipod", "windows phone",
                     "blackberry", "webos", "opera mini")
    if any(t in ua for t in mobile_tokens):
        return "mobile"
    return "desktop"


def _extract_user_id(request: Request, db: Session) -> Optional[int]:
    """Authorization 헤더가 있으면 user_id 를 해석(옵션). 없거나 무효면 None."""
    auth = request.headers.get("authorization") or request.headers.get("Authorization")
    if not auth or not auth.lower().startswith("bearer "):
        return None
    try:
        from app.core.security import decode_token
        payload = decode_token(auth.split(" ", 1)[1].strip())
        if not payload or payload.get("type") != "access":
            return None
        return int(payload.get("sub"))
    except Exception:
        return None


def _client_ip(request: Request) -> Optional[str]:
    """클라이언트 IP (SecurityMiddleware 와 동일한 신뢰 프록시 규약 재사용)."""
    try:
        from app.middleware.security import _get_client_ip
        return _get_client_ip(request)
    except Exception:
        return request.client.host if request.client else None


def _s(val, limit: int) -> Optional[str]:
    """문자열 정규화 + 길이 제한(비콘 악성 대량 방어의 기본 검증)."""
    if val is None:
        return None
    try:
        s = str(val).strip()
    except Exception:
        return None
    if not s:
        return None
    return s[:limit]


def record_lead_attribution(
    db: Session,
    *,
    event: str,
    user_id: Optional[int] = None,
    utm_source: Optional[str] = None,
    utm_medium: Optional[str] = None,
    utm_campaign: Optional[str] = None,
    utm_term: Optional[str] = None,
    utm_content: Optional[str] = None,
    referrer: Optional[str] = None,
    session_id: Optional[str] = None,
    path: str = "/lead",
) -> None:
    """리드 유입귀속을 이벤트 1행으로 남긴다(회원 매칭 전이면 user_id=None 가능).

    상담 신청 등 '가입은 아니지만 유입경로가 있는' 리드용. best-effort —
    실패해도 리드 접수는 성공시킨다.
    """
    try:
        ev = AnalyticsEvent(
            event=_s(event, 50) or "lead",
            path=_s(path, 300) or "/lead",
            referrer=_s(referrer, 500),
            referrer_host=parse_referrer_host(referrer),
            utm_source=_s(utm_source, 150),
            utm_medium=_s(utm_medium, 150),
            utm_campaign=_s(utm_campaign, 150),
            utm_term=_s(utm_term, 150),
            utm_content=_s(utm_content, 150),
            session_id=_s(session_id, 64),
            user_id=user_id,
        )
        db.add(ev)
        db.commit()
    except Exception as e:  # noqa: BLE001
        db.rollback()
        logger.warning("[analytics] 리드 귀속 기록 실패(event=%s uid=%s): %s", event, user_id, e)


def record_signup_attribution(
    db: Session,
    *,
    user_id: int,
    utm_source: Optional[str] = None,
    utm_medium: Optional[str] = None,
    utm_campaign: Optional[str] = None,
    utm_term: Optional[str] = None,
    utm_content: Optional[str] = None,
    referrer: Optional[str] = None,
    session_id: Optional[str] = None,
    path: str = "/signup",
) -> None:
    """가입 출처 귀속 — signup_start 이벤트 1행으로 first-touch 를 남긴다.

    trial-signup / register 에서 호출. best-effort: 실패해도 가입은 성공시킨다.
    /api/admin/analytics/attribution 이 이 행들을 user_id 기준으로 집계한다.
    """
    try:
        ev = AnalyticsEvent(
            event="signup_start",
            path=_s(path, 300) or "/signup",
            referrer=_s(referrer, 500),
            referrer_host=parse_referrer_host(referrer),
            utm_source=_s(utm_source, 150),
            utm_medium=_s(utm_medium, 150),
            utm_campaign=_s(utm_campaign, 150),
            utm_term=_s(utm_term, 150),
            utm_content=_s(utm_content, 150),
            session_id=_s(session_id, 64),
            user_id=user_id,
        )
        db.add(ev)
        db.commit()
    except Exception as e:  # noqa: BLE001
        db.rollback()
        logger.warning("[analytics] 가입 귀속 기록 실패(uid=%s): %s", user_id, e)


# ──────────────────────────────────────────────────────────────────────────────
# 수집 (공개, 인증 없음 — 비콘)
# ──────────────────────────────────────────────────────────────────────────────
@public_router.post("/api/track", summary="트래픽 비콘 수집(공개)")
async def track(request: Request, db: Session = Depends(get_db)):
    """방문 이벤트 비콘 수집. 실패해도 항상 200 {"ok": true} (사이트 무중단).

    body(JSON 또는 text/plain — navigator.sendBeacon 호환):
      {event, path, referrer?, utm_source?, utm_medium?, utm_campaign?,
       utm_term?, utm_content?, session_id, screen?, meta?}
    """
    try:
        raw = await request.body()
        data = {}
        if raw:
            try:
                data = json.loads(raw.decode("utf-8") or "{}")
            except Exception:
                data = {}
        if not isinstance(data, dict):
            data = {}

        event = _s(data.get("event"), 30) or "custom"
        if event not in VALID_EVENTS:
            event = "custom"

        user_agent = _s(request.headers.get("user-agent"), 300)
        referrer = _s(data.get("referrer"), 500)

        ev = AnalyticsEvent(
            event=event,
            path=_s(data.get("path"), 300) or "",
            referrer=referrer,
            referrer_host=parse_referrer_host(referrer),
            utm_source=_s(data.get("utm_source"), 150),
            utm_medium=_s(data.get("utm_medium"), 150),
            utm_campaign=_s(data.get("utm_campaign"), 150),
            utm_term=_s(data.get("utm_term"), 150),
            utm_content=_s(data.get("utm_content"), 150),
            session_id=_s(data.get("session_id"), 64),
            user_id=_extract_user_id(request, db),
            ip_hash=hash_ip(_client_ip(request)),   # ★해시만 저장★
            user_agent=user_agent,
            device_type=parse_device_type(user_agent),
        )
        db.add(ev)
        db.commit()
    except Exception as e:  # noqa: BLE001 — 비콘은 절대 사이트를 깨지 않는다
        try:
            db.rollback()
        except Exception:
            pass
        logger.debug("[analytics] track 삼킨 예외: %s", e)
    return {"ok": True}


# ──────────────────────────────────────────────────────────────────────────────
# 집계 (어드민)
# ──────────────────────────────────────────────────────────────────────────────
def _cutoff(days: int) -> datetime:
    """윈도우 시작 시각 — naive UTC (모델 저장 규약과 동일)."""
    days = max(1, min(int(days or 30), 365))
    return datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(days=days)


def _channel_expr():
    """referrer/utm → 채널 분류 case 식.

    우선순위: paid(utm_medium cpc/paid류) > organic(utm_medium=organic 또는
    검색엔진 referrer) > direct(referrer·utm_source 모두 없음) > referral(그 외).
    """
    med = func.lower(func.coalesce(AnalyticsEvent.utm_medium, ""))
    # ★우리 도메인은 «유입» 이 아니다★ 같은 사이트 안에서 링크를 눌러도 브라우저는
    #   Referer 를 보낸다. 거르지 않으면 내부 이동이 전부 `referral` 로 쌓여
    #   `direct` 가 실제보다 작아진다(`services/analytics_self_host.py`).
    host = func.lower(external_host_expr(AnalyticsEvent.referrer_host))
    src = func.coalesce(AnalyticsEvent.utm_source, "")
    is_search = or_(*[host.like(f"%{h}%") for h in SEARCH_ENGINE_HOSTS])
    return case(
        (med.in_(PAID_MEDIA), "paid"),
        (or_(med == "organic", is_search), "organic"),
        (and_(host == "", src == ""), "direct"),
        else_="referral",
    )


@admin_router.get("/traffic", summary="일자별 트래픽")
def traffic(
    days: int = Query(30),
    surface: str = Query(DEFAULT_SURFACE, description="web(기본)·app·pc·all"),
    _: object = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    cutoff = _cutoff(days)
    surface = normalize_surface(surface)
    surf = surface_filter(AnalyticsEvent.path, surface)
    day = func.date(AnalyticsEvent.created_at)
    visitor_key = func.coalesce(AnalyticsEvent.ip_hash, AnalyticsEvent.session_id)
    pv_case = case((AnalyticsEvent.event == "pageview", 1), else_=None)

    rows = (
        db.query(
            day.label("d"),
            func.count(pv_case).label("pageviews"),
            func.count(distinct(AnalyticsEvent.session_id)).label("sessions"),
            func.count(distinct(visitor_key)).label("visitors"),
        )
        .filter(AnalyticsEvent.created_at >= cutoff, *( [surf] if surf is not None else [] ))
        .group_by(day)
        .order_by(day)
        .all()
    )
    series = [
        {"date": str(r.d), "pageviews": int(r.pageviews or 0),
         "sessions": int(r.sessions or 0), "visitors": int(r.visitors or 0)}
        for r in rows
    ]
    tot = (
        db.query(
            func.count(pv_case).label("pageviews"),
            func.count(distinct(AnalyticsEvent.session_id)).label("sessions"),
            func.count(distinct(visitor_key)).label("visitors"),
        )
        .filter(AnalyticsEvent.created_at >= cutoff, *( [surf] if surf is not None else [] ))
        .one()
    )
    return {
        # ★무엇을 센 숫자인지 응답이 스스로 말한다(§178)★ 같은 「방문자」라도
        #   홈페이지만 센 것과 앱까지 센 것은 다른 값이다.
        "surface": surface,
        "surface_label": SURFACE_LABEL.get(surface, surface),
        "series": series,
        "totals": {
            "pageviews": int(tot.pageviews or 0),
            "sessions": int(tot.sessions or 0),
            "visitors": int(tot.visitors or 0),
        },
    }


@admin_router.get("/sources", summary="유입 소스(referrer/utm/channel)")
def sources(
    days: int = Query(30),
    surface: str = Query(DEFAULT_SURFACE, description="web(기본)·app·pc·all"),
    _: object = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    cutoff = _cutoff(days)
    surface = normalize_surface(surface)
    surf = surface_filter(AnalyticsEvent.path, surface)
    ext = external_only(AnalyticsEvent.referrer_host)   # 우리 도메인 제외 조건
    pv_case = case((AnalyticsEvent.event == "pageview", 1), else_=None)

    ref_rows = (
        db.query(
            AnalyticsEvent.referrer_host.label("host"),
            func.count(distinct(AnalyticsEvent.session_id)).label("sessions"),
            func.count(pv_case).label("pageviews"),
        )
        # ★우리 도메인은 유입처가 아니다★ 내부 이동이 맨 윗줄을 차지하면 표가
        #   「어디서 오는지」를 말하지 못한다(`services/analytics_self_host.py`).
        .filter(AnalyticsEvent.created_at >= cutoff,
                AnalyticsEvent.referrer_host.isnot(None),
                AnalyticsEvent.referrer_host != "",
                *( [ext] if ext is not None else [] ),
                *( [surf] if surf is not None else [] ))
        .group_by(AnalyticsEvent.referrer_host)
        .order_by(func.count(distinct(AnalyticsEvent.session_id)).desc())
        .all()
    )
    referrers = [
        {"host": r.host, "sessions": int(r.sessions or 0), "pageviews": int(r.pageviews or 0)}
        for r in ref_rows
    ]

    def _utm_dim(col):
        rows = (
            db.query(col.label("value"),
                     func.count(distinct(AnalyticsEvent.session_id)).label("sessions"))
            .filter(AnalyticsEvent.created_at >= cutoff, col.isnot(None), col != "",
                    *( [surf] if surf is not None else [] ))
            .group_by(col)
            .order_by(func.count(distinct(AnalyticsEvent.session_id)).desc())
            .all()
        )
        return [{"value": r.value, "sessions": int(r.sessions or 0)} for r in rows]

    ch_rows = (
        db.query(_channel_expr().label("ch"),
                 func.count(distinct(AnalyticsEvent.session_id)).label("sessions"))
        .filter(AnalyticsEvent.created_at >= cutoff, *( [surf] if surf is not None else [] ))
        .group_by(_channel_expr())
        .all()
    )
    channel = {"direct": 0, "referral": 0, "organic": 0, "paid": 0, "unknown": 0}
    for r in ch_rows:
        key = r.ch if r.ch in channel else "unknown"
        channel[key] += int(r.sessions or 0)

    return {
        "referrers": referrers,
        "utm_source": _utm_dim(AnalyticsEvent.utm_source),
        "utm_medium": _utm_dim(AnalyticsEvent.utm_medium),
        "utm_campaign": _utm_dim(AnalyticsEvent.utm_campaign),
        "channel": channel,
    }


@admin_router.get("/pages", summary="상위 페이지")
def pages(
    days: int = Query(30),
    surface: str = Query(DEFAULT_SURFACE, description="web(기본)·app·pc·all"),
    limit: int = Query(20),
    _: object = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    cutoff = _cutoff(days)
    surface = normalize_surface(surface)
    surf = surface_filter(AnalyticsEvent.path, surface)
    limit = max(1, min(int(limit or 20), 200))
    pv_case = case((AnalyticsEvent.event == "pageview", 1), else_=None)
    rows = (
        db.query(
            AnalyticsEvent.path.label("path"),
            func.count(pv_case).label("pageviews"),
            func.count(distinct(AnalyticsEvent.session_id)).label("sessions"),
        )
        .filter(AnalyticsEvent.created_at >= cutoff, *( [surf] if surf is not None else [] ))
        .group_by(AnalyticsEvent.path)
        .order_by(func.count(pv_case).desc())
        .limit(limit)
        .all()
    )
    # ★모양을 바꾸지 않는다 — 배열 그대로★ 어드민 화면(`TrafficAnalytics.tsx`)이
    #   이 응답을 `PageRow[]` 로 받아 `.map()` 한다. 객체로 감싸면 그 화면이 통째로
    #   깨진다(고치려다 부수는 자리다). «무엇을 센 것인지»는 부른 쪽이 넘긴
    #   `surface` 값 그대로이므로 화면이 안다.
    return [
        {"path": r.path or "", "pageviews": int(r.pageviews or 0), "sessions": int(r.sessions or 0)}
        for r in rows
    ]


@admin_router.get("/devices", summary="디바이스 유형")
def devices(
    days: int = Query(30),
    surface: str = Query(DEFAULT_SURFACE, description="web(기본)·app·pc·all"),
    _: object = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    cutoff = _cutoff(days)
    surface = normalize_surface(surface)
    surf = surface_filter(AnalyticsEvent.path, surface)
    dim = func.coalesce(AnalyticsEvent.device_type, "unknown")
    rows = (
        db.query(dim.label("value"),
                 func.count(distinct(AnalyticsEvent.session_id)).label("sessions"))
        .filter(AnalyticsEvent.created_at >= cutoff, *( [surf] if surf is not None else [] ))
        .group_by(dim)
        .order_by(func.count(distinct(AnalyticsEvent.session_id)).desc())
        .all()
    )
    return {
        "surface": surface,
        "surface_label": SURFACE_LABEL.get(surface, surface),
        "device_type": [{"value": r.value, "sessions": int(r.sessions or 0)} for r in rows],
    }


@admin_router.get("/attribution", summary="가입 출처 귀속")
def attribution(days: int = Query(30), _: object = Depends(get_current_admin), db: Session = Depends(get_db)):
    """가입(signup_start) 회원의 first-touch utm/referrer 기준 집계 + 유료전환 귀속.

    source = utm_source → referrer_host → 'direct'(둘 다 없으면).

    signups 뿐 아니라 **그 회원들이 실제로 결제까지 갔는지**(paid/revenue)를 함께
    돌려준다 — 어느 유입경로가 매출로 이어지는지 판단하기 위함.
    결제는 기간 무관(가입 후 언제 결제해도 그 유입경로의 성과)으로 집계하며,
    성공 결제(status='done')만 센다. 데이터 없으면 0 (가짜 수치 금지, §178).
    """
    cutoff = _cutoff(days)
    src = func.coalesce(
        func.nullif(AnalyticsEvent.utm_source, ""),
        func.nullif(external_host_expr(AnalyticsEvent.referrer_host), ""),
        "direct",
    )
    med = func.coalesce(AnalyticsEvent.utm_medium, "")
    camp = func.coalesce(AnalyticsEvent.utm_campaign, "")

    # 가입회원 × 유입경로 (중복 이벤트 제거)
    sig = (
        db.query(
            AnalyticsEvent.user_id.label("user_id"),
            src.label("source"), med.label("medium"), camp.label("campaign"),
        )
        .filter(AnalyticsEvent.event == "signup_start",
                AnalyticsEvent.created_at >= cutoff)
        .distinct()
        .subquery()
    )
    # 회원별 성공 결제 합계
    pay = (
        db.query(
            Payment.user_id.label("user_id"),
            func.sum(Payment.amount).label("revenue"),
        )
        .filter(Payment.status == "done")
        .group_by(Payment.user_id)
        .subquery()
    )

    signups_expr = func.count(distinct(sig.c.user_id))
    paid_expr = func.count(distinct(case((pay.c.user_id.isnot(None), sig.c.user_id))))
    rows = (
        db.query(
            sig.c.source, sig.c.medium, sig.c.campaign,
            signups_expr.label("signups"),
            paid_expr.label("paid"),
            func.coalesce(func.sum(pay.c.revenue), 0).label("revenue"),
        )
        .outerjoin(pay, pay.c.user_id == sig.c.user_id)
        .group_by(sig.c.source, sig.c.medium, sig.c.campaign)
        .order_by(signups_expr.desc())
        .all()
    )
    out = []
    for r in rows:
        signups = int(r.signups or 0)
        paid = int(r.paid or 0)
        out.append({
            "source": r.source or "direct",
            "medium": r.medium or "",
            "campaign": r.campaign or "",
            "signups": signups,
            "paid": paid,
            "revenue": int(r.revenue or 0),
            "paid_rate": round(paid / signups, 4) if signups else 0.0,
        })
    return out


@admin_router.get("/leads", summary="상담 리드 유입경로")
def leads(days: int = Query(30), _: object = Depends(get_current_admin), db: Session = Depends(get_db)):
    """상담 신청(consult_lead) 리드를 유입경로별로 집계.

    홈페이지 상담폼이 record_lead_attribution 으로 남긴 consult_lead 이벤트를
    source(utm_source → referrer_host → 'direct') × medium × campaign 으로 센다.
    '어느 채널이 상담 문의를 만드는가'를 영업팀이 판단하기 위함.
    데이터 없으면 빈 배열(§178 — 가짜 수치 금지).
    """
    cutoff = _cutoff(days)
    src = func.coalesce(
        func.nullif(AnalyticsEvent.utm_source, ""),
        func.nullif(external_host_expr(AnalyticsEvent.referrer_host), ""),
        "direct",
    )
    med = func.coalesce(AnalyticsEvent.utm_medium, "")
    camp = func.coalesce(AnalyticsEvent.utm_campaign, "")

    leads_expr = func.count(AnalyticsEvent.id)
    # 이미 회원과 매칭된 상담(user_id 존재) 수 — 기존 고객 vs 신규 리드 구분에 유용.
    matched_expr = func.count(distinct(AnalyticsEvent.user_id))
    rows = (
        db.query(
            src.label("source"), med.label("medium"), camp.label("campaign"),
            leads_expr.label("leads"),
            matched_expr.label("matched_members"),
        )
        .filter(AnalyticsEvent.event == "consult_lead",
                AnalyticsEvent.created_at >= cutoff)
        .group_by(src, med, camp)
        .order_by(leads_expr.desc())
        .all()
    )
    return [
        {
            "source": r.source or "direct",
            "medium": r.medium or "",
            "campaign": r.campaign or "",
            "leads": int(r.leads or 0),
            "matched_members": int(r.matched_members or 0),
        }
        for r in rows
    ]


@admin_router.get("/overview", summary="요약 타일")
def overview(
    days: int = Query(30),
    surface: str = Query(DEFAULT_SURFACE, description="web(기본)·app·pc·all"),
    _: object = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    cutoff = _cutoff(days)
    surface = normalize_surface(surface)
    surf = surface_filter(AnalyticsEvent.path, surface)
    pv_case = case((AnalyticsEvent.event == "pageview", 1), else_=None)
    visitor_key = func.coalesce(AnalyticsEvent.ip_hash, AnalyticsEvent.session_id)

    agg = (
        db.query(
            func.count(pv_case).label("pageviews"),
            func.count(distinct(AnalyticsEvent.session_id)).label("sessions"),
            func.count(distinct(visitor_key)).label("visitors"),
        )
        .filter(AnalyticsEvent.created_at >= cutoff, *( [surf] if surf is not None else [] ))
        .one()
    )
    pageviews = int(agg.pageviews or 0)
    sessions = int(agg.sessions or 0)
    visitors = int(agg.visitors or 0)

    signups = (
        db.query(func.count(distinct(AnalyticsEvent.user_id)))
        .filter(AnalyticsEvent.event == "signup_start",
                AnalyticsEvent.created_at >= cutoff,
                *( [surf] if surf is not None else [] ))
        .scalar()
    ) or 0

    # top_source: utm_source → referrer_host → 'direct' 차원의 세션 최다.
    src = func.coalesce(
        func.nullif(AnalyticsEvent.utm_source, ""),
        func.nullif(external_host_expr(AnalyticsEvent.referrer_host), ""),
        "direct",
    )
    top = (
        db.query(src.label("source"),
                 func.count(distinct(AnalyticsEvent.session_id)).label("sessions"))
        .filter(AnalyticsEvent.created_at >= cutoff, *( [surf] if surf is not None else [] ))
        .group_by(src)
        .order_by(func.count(distinct(AnalyticsEvent.session_id)).desc())
        .first()
    )
    top_source = top.source if top else None

    # 기간 내 가입자 중 실제 결제까지 간 회원 수(퍼널 마지막 칸). 결제는 기간 무관.
    paid_signups = (
        db.query(func.count(distinct(AnalyticsEvent.user_id)))
        .join(Payment, Payment.user_id == AnalyticsEvent.user_id)
        .filter(AnalyticsEvent.event == "signup_start",
                AnalyticsEvent.created_at >= cutoff,
                Payment.status == "done",
                *( [surf] if surf is not None else [] ))
        .scalar()
    ) or 0

    conversion_rate = round(signups / sessions, 4) if sessions else 0.0

    # ── 가른 것을 «버리지는» 않는다 ──────────────────────────────────────────
    # 위 타일은 홈페이지(기본)만 센 값이다. 폰 앱·PC 프로그램 사용량도 볼 값어치가
    # 있는 숫자이므로 따로 담아 함께 준다 — 섞지도, 숨기지도 않는다.
    def _usage(kind: str) -> dict:
        f = surface_filter(AnalyticsEvent.path, kind)
        r = (
            db.query(
                func.count(pv_case).label("pageviews"),
                func.count(distinct(AnalyticsEvent.session_id)).label("sessions"),
            )
            .filter(AnalyticsEvent.created_at >= cutoff, f)
            .one()
        )
        return {"pageviews": int(r.pageviews or 0), "sessions": int(r.sessions or 0)}

    return {
        # ★무엇을 센 숫자인지 응답이 스스로 말한다(§178)★ 같은 「방문자」라도
        #   홈페이지만 센 것과 앱까지 센 것은 뜻이 다르다.
        "surface": surface,
        "surface_label": SURFACE_LABEL.get(surface, surface),
        # 「실행 한 번 = 세션 한 개」다. 사람 수가 아니다 — 이름으로 못박아 둔다.
        "product_usage": {SURFACE_APP: _usage(SURFACE_APP), SURFACE_PC: _usage(SURFACE_PC)},
        "pageviews": pageviews,
        "visitors": visitors,
        "sessions": sessions,
        "signups": int(signups),
        "paid_signups": int(paid_signups),
        "paid_rate": round(paid_signups / signups, 4) if signups else 0.0,
        "top_source": top_source,
        "conversion_rate": conversion_rate,
    }

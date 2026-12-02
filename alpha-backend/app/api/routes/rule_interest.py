"""홈페이지 '내 규칙 만들기' 빌더 관심도 수집·집계 API (2026-08).

랜딩(finqai.php)의 인터랙티브 규칙 빌더에서 방문자가 고른 조합을 수집하고,
어드민에서 "어떤 규칙 조합에 관심이 몰리는가"를 집계해 본다.

정직·보안(§178, 컴플라이언스) — analytics.py 와 동일 규약:
  - 원문 IP 저장 금지: sha256(ip+salt) 해시만(analytics.hash_ip 재사용).
  - 공개 비콘은 인증 없이 열려 있고, **실패해도 사이트를 깨지 않는다**:
    POST /api/track/rule-interest 는 어떤 예외에도 항상 200 {"ok": true}.
    (현재 프로덕션 DB 장애 중에도 홈페이지가 멀쩡히 동작해야 한다.)
  - 값 화이트리스트: 허용된 값만 저장하고, 그 외는 조용히 무시한다(임의 문자열 저장 금지).
  - 집계는 데이터가 없으면 빈 배열/0 을 정직하게 반환(가짜 수치 금지).

경로가 `/api/track/...` 인 것은 의도적이다 — SecurityMiddleware 의
TRACK_PATH_PREFIXES("/api/track") 에 걸려 관대한 레이트리밋이 적용되고,
초과 시에도 200 으로 삼켜 사이트를 깨지 않는다.
"""
from __future__ import annotations

import json
import logging
import re
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy import case, func
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin
from app.api.routes.analytics import hash_ip
from app.db.database import get_db
from app.models.rule_interest import RuleInterestEvent  # ★Base.metadata 등록 체인

logger = logging.getLogger(__name__)

public_router = APIRouter(tags=["규칙 빌더 관심도"])
admin_router = APIRouter(prefix="/api/admin/rule-interest", tags=["어드민-규칙 빌더 관심도"])

# ── 화이트리스트 (빌더 UI 의 data-val 과 1:1) ─────────────────────────────────
ALLOWED_ASSET = {"stock", "coin"}
#: ★지정가 두 종을 더했다★ 랜딩이 고를 수 있게 됐으므로 집계도 함께 열어야
#  "어떤 조건에 관심이 몰리나" 가 사실대로 모인다(빠지면 조용히 누락된다).
ALLOWED_ENTRY = {"rsi", "golden", "volume", "volatility", "bollinger", "macd",
                 "px_below", "px_above"}
ALLOWED_EXEC = {"split", "once", "split5"}
ALLOWED_RISK = {"both", "target", "trailing", "stop"}
# 유입 지점. "check" = 랜딩에서 **실제 시세로 조건을 확인해 본** 경우 —
# 규칙만 만든 사람보다 관심도가 한 단계 높은 신호라 따로 구분한다.
# "scan" = 한 조건을 여러 종목에 한꺼번에 적용해 본 경우. 한 종목만 확인한 사람보다
#          더 깊게 들여다본 신호라 따로 구분한다.
ALLOWED_SOURCE = {"builder", "preset", "landing", "trial", "share", "check", "scan"}

# 조건 확인에 쓸 수 있는 종목 — 랜딩 칩. 임의 문자열이 쌓이지 않게 막는다.
ALLOWED_CHECK_MARKET = {
    "KRW-BTC", "KRW-ETH", "KRW-XRP", "KRW-SOL",      # 코인 원화
    "005930", "000660", "035420", "005380",          # 국내주식
    "AAPL", "NVDA", "TSLA",                          # 해외주식
    "BTCUSDT",                                       # 글로벌 현물/선물
}

# ★랜딩이 국내주식 전 종목(약 2,900)을 확인할 수 있게 열렸다★
#   그런데 여기 화이트리스트는 칩 13개 그대로여서, 검색으로 확인한 종목은 전부
#   조용히 버려지고 있었다. "실제 시세로 확인한 종목" 집계가 13개만 보여 주면
#   **가장 알고 싶은 정보(방문자가 실제로 궁금해한 종목)가 통째로 빠진다.**
#   임의 문자열은 여전히 막아야 하므로, 6자리 숫자 코드 형태만 추가로 받는다.
_KR_CODE_RE = re.compile(r"^\d{6}$")
# 해외주식도 랜딩이 전 종목으로 열렸다. 심볼은 대문자 1~5자다(NASDAQ/NYSE/AMEX 공통).
#   ★같은 실수를 네 번째로 하지 않는다★ 랜딩의 선택지를 넓히면 이 화이트리스트와
#   어드민 라벨, 무료체험 표기까지 **같은 회차에** 넓힌다.
_US_SYM_RE = re.compile(r"^[A-Z]{1,5}$")
# 업비트 원화마켓(실측 286종)도 열렸다. 같은 회차에 여기까지 넓힌다.
_COIN_RE = re.compile(r"^KRW-[A-Z0-9]{2,12}$")
# 글로벌 현물·선물도 열렸다(USDT 짝). 같은 회차에 여기까지 넓힌다.
_GLOBAL_RE = re.compile(r"^[A-Z0-9]{2,20}USDT$")


def _norm_checked_market(value) -> Optional[str]:
    if value is None:
        return None
    v = str(value)[:20]
    if (v in ALLOWED_CHECK_MARKET or _KR_CODE_RE.match(v)
            or _US_SYM_RE.match(v) or _COIN_RE.match(v) or _GLOBAL_RE.match(v)):
        return v
    return None
ALLOWED_CHECK_DAYS = {90, 180, 365}
# 조건 강도 — 지표 기준값을 얼마나 조였는지. 랜딩 칩과 1:1.
# custom = 랜딩에서 기준값을 직접 조정해 본 경우. 프리셋과 뭉뚱그리면 "기본값을 쓰는
# 사람이 많다" 는 잘못된 그림이 된다. 숫자 자체는 받지 않는다(브라우저 안에만 있다).
ALLOWED_CHECK_STRICT = {"loose", "base", "tight", "custom"}
# 봉 단위 — 랜딩이 일봉/주봉을 고를 수 있게 되면서 함께 넓혔다(2026-08-25).
ALLOWED_CHECK_BAR = {"day", "week", "month"}
# 분할 매수 간격(초) — 랜딩이 고를 수 있는 값만. 백엔드 상한은 3600초.
ALLOWED_EXEC_GAP = {30, 300, 1800, 3600}
# 목표 수익 %(진입가 대비). 랜딩이 고를 수 있는 값만 — 손절은 짝으로 정해진다.
ALLOWED_TARGET_PCT = {2.0, 3.0, 5.0, 10.0}
# 2026-08-26: 빌더 칩에 있는 값만. 화면이 못 고르는 값이 집계에 남으면 그림이 틀어진다.
ALLOWED_HOLD_PCT = {3.0, 5.0, 10.0, 20.0}
ALLOWED_DCA_TIERS = {2, 3, 5, 10}
ALLOWED_SPLIT_SELL = {3, 5, 10}
_SPLITS_MIN, _SPLITS_MAX = 1, 20

_MAX_SESSION_ID = 64


def _market_name(code: Optional[str]) -> Optional[str]:
    """코드에 이름을 붙인다. 모르면 ``None`` — 코드만 보여 주고 지어내지 않는다."""
    if not code:
        return None
    fixed = {
        "KRW-BTC": "비트코인", "KRW-ETH": "이더리움", "KRW-XRP": "리플", "KRW-SOL": "솔라나",
        "AAPL": "애플", "NVDA": "엔비디아", "TSLA": "테슬라", "BTCUSDT": "BTC(글로벌)",
    }
    if code in fixed:
        return fixed[code]
    if _KR_CODE_RE.match(code):
        try:
            from app.services.kr_stock_search import resolve_name
            return resolve_name(code)
        except Exception:
            return None
    if _COIN_RE.match(code):
        try:
            from app.services.coin_market_search import resolve_name as coin_name
            return coin_name(code)
        except Exception:
            return None
    if _GLOBAL_RE.match(code):
        # 현물·선물 어느 쪽으로 봤는지는 이 값만으로 알 수 없다 — 심볼을 그대로 둔다.
        return code
    if _US_SYM_RE.match(code):
        try:
            from app.services.us_stock_search import search as us_search
            for it in (us_search(code, 5) or {}).get("items") or []:
                if str(it.get("code", "")).upper() == code:
                    return it.get("name")
        except Exception:
            return None
    return None


def _client_ip(request: Request) -> Optional[str]:
    """프록시(Render/Cloudflare) 뒤에서도 원 IP 추정. 저장은 해시만 한다."""
    fwd = request.headers.get("x-forwarded-for")
    if fwd:
        return fwd.split(",")[0].strip()
    return request.client.host if request.client else None


@public_router.post("/api/track/rule-interest", summary="규칙 빌더 선택 수집(공개)")
async def track_rule_interest(request: Request, db: Session = Depends(get_db)):
    """규칙 빌더에서 고른 조합 1건 수집.

    body(JSON 또는 text/plain — navigator.sendBeacon 호환):
      {asset, entry, exec, risk, source?, session_id?}

    화이트리스트에 없는 값이면 저장하지 않는다. 어떤 예외에도 200 {"ok": true}
    를 반환해 홈페이지를 깨지 않는다(DB 장애 포함).
    """
    try:
        raw = await request.body()
        data = {}
        if raw:
            try:
                data = json.loads(raw)
            except Exception:
                data = {}
        if not isinstance(data, dict):
            return {"ok": True}

        asset = str(data.get("asset") or "")
        entry = str(data.get("entry") or "")
        # JSON 키는 'exec' (파이썬 내장명이라 컬럼/변수는 exec_mode).
        exec_mode = str(data.get("exec") or "")
        risk = str(data.get("risk") or "")

        # ★화이트리스트★ — 하나라도 벗어나면 저장하지 않고 조용히 200.
        if (asset not in ALLOWED_ASSET or entry not in ALLOWED_ENTRY
                or exec_mode not in ALLOWED_EXEC or risk not in ALLOWED_RISK):
            return {"ok": True}

        source = str(data.get("source") or "builder")
        if source not in ALLOWED_SOURCE:
            source = "builder"

        # 조건 확인 맥락(선택) — 확인하지 않았으면 None 그대로 둔다(지어내지 않는다).
        checked_market = _norm_checked_market(data.get("market"))
        checked_strict = data.get("strict")
        if checked_strict is not None:
            checked_strict = str(checked_strict)[:10]
            if checked_strict not in ALLOWED_CHECK_STRICT:
                checked_strict = None
        try:
            exec_gap = int(data.get("gap")) if data.get("gap") is not None else None
        except Exception:
            exec_gap = None
        if exec_gap not in ALLOWED_EXEC_GAP:
            exec_gap = None

        try:
            target_pct = float(data.get("tp")) if data.get("tp") is not None else None
        except Exception:
            target_pct = None
        if target_pct not in ALLOWED_TARGET_PCT:
            target_pct = None

        checked_bar = data.get("bar")
        if checked_bar is not None:
            checked_bar = str(checked_bar)[:10]
            if checked_bar not in ALLOWED_CHECK_BAR:
                checked_bar = None
        try:
            checked_days = int(data.get("days")) if data.get("days") is not None else None
        except Exception:
            checked_days = None
        if checked_days not in ALLOWED_CHECK_DAYS:
            checked_days = None

        # 빌더가 열어 온 설정들 — 고르지 않았으면 None 그대로(지어내지 않는다)
        # ★키를 변수로 감추지 않는다★ `data.get(key)` 로 쓰면 "화면이 보내는 키를 라우트가
        # 읽는가" 를 확인하는 테스트가 그 키를 못 본다. 값만 받아 거른다.
        def _int_in(raw_value, allowed):
            try:
                v = int(raw_value) if raw_value is not None else None
            except Exception:
                return None
            return v if v in allowed else None

        splits = None
        try:
            sp = int(data.get("splits")) if data.get("splits") is not None else None
            if sp is not None and _SPLITS_MIN <= sp <= _SPLITS_MAX:
                splits = sp
        except Exception:
            splits = None

        try:
            hold_pct = float(data.get("hold")) if data.get("hold") is not None else None
        except Exception:
            hold_pct = None
        if hold_pct not in ALLOWED_HOLD_PCT:
            hold_pct = None

        # ★불리언은 '켰다' 만 담는다★ False 와 '안 골랐다' 를 섞으면 집계가 거짓말을 한다
        auto_hold = True if data.get("auto_hold") is True else None

        dca_tiers = _int_in(data.get("dca_tiers"), ALLOWED_DCA_TIERS)
        split_sell = _int_in(data.get("split_sell"), ALLOWED_SPLIT_SELL)

        session_id = data.get("session_id")
        if session_id is not None:
            session_id = str(session_id)[:_MAX_SESSION_ID]

        db.add(RuleInterestEvent(
            asset=asset,
            entry=entry,
            exec_mode=exec_mode,
            risk=risk,
            source=source,
            session_id=session_id,
            checked_market=checked_market,
            checked_days=checked_days,
            checked_strict=checked_strict,
            checked_bar=checked_bar,
            exec_gap=exec_gap,
            target_pct=target_pct,
            splits=splits,
            hold_pct=hold_pct,
            auto_hold=auto_hold,
            dca_tiers=dca_tiers,
            split_sell=split_sell,
            ip_hash=hash_ip(_client_ip(request)),
        ))
        db.commit()
    except Exception:
        # 사이트 무중단이 최우선 — 원인은 로그로만 남기고 200 을 돌려준다.
        try:
            db.rollback()
        except Exception:
            pass
        logger.exception("rule-interest 수집 실패(무시하고 200 반환)")
    return {"ok": True}


@admin_router.get("/summary", summary="규칙 조합 관심도 집계(어드민)")
def rule_interest_summary(
    days: int = Query(30, ge=1, le=365, description="최근 N일"),
    db: Session = Depends(get_db),
    _admin=Depends(get_current_admin),
):
    """최근 N일간 선택된 규칙 조합 집계.

    데이터가 없으면 빈 배열과 0 을 정직하게 반환한다(§178 — 가짜 수치 금지).
    """
    since = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(days=days)

    def _count_by(column):
        rows = (
            db.query(column, func.count(RuleInterestEvent.id))
            .filter(RuleInterestEvent.created_at >= since)
            .group_by(column)
            .order_by(func.count(RuleInterestEvent.id).desc())
            .all()
        )
        return [{"value": value, "count": count} for value, count in rows]

    total = (
        db.query(func.count(RuleInterestEvent.id))
        .filter(RuleInterestEvent.created_at >= since)
        .scalar()
    ) or 0

    # ── 일자별 추이 ────────────────────────────────────────────────────────
    # 언제 관심이 몰렸는지 보려면 합계만으로는 부족하다.
    # ★빈 날은 0 으로 채운다★ — 이벤트가 없었다는 것도 사실이고, 빠뜨리면 그래프가
    #   실제보다 촘촘해 보여 추세를 오독하게 된다(§178: 없으면 없다고 표시).
    day_rows = (
        db.query(
            func.date(RuleInterestEvent.created_at).label("d"),
            func.count(RuleInterestEvent.id),
            func.sum(case((RuleInterestEvent.source == "check", 1), else_=0)),
        )
        .filter(RuleInterestEvent.created_at >= since)
        .group_by(func.date(RuleInterestEvent.created_at))
        .all()
    )
    day_map = {str(d): (int(n or 0), int(c or 0)) for d, n, c in day_rows}
    by_day = []
    for i in range(days):
        d = (since + timedelta(days=i + 1)).strftime("%Y-%m-%d")
        n, c = day_map.get(d, (0, 0))
        by_day.append({"date": d, "count": n, "check": c})

    # ★따로 보면 안 보이는 것★ '삼성전자를 많이 봤다' 와 '골든크로스를 많이 봤다' 는
    #   각각 알 수 있어도, **삼성전자에 무슨 조건을 걸어 봤는지**는 알 수 없다.
    #   상담·기획에 실제로 쓰이는 건 그 조합이다.
    checked_combo_rows = (
        db.query(
            RuleInterestEvent.checked_market,
            RuleInterestEvent.entry,
            func.count(RuleInterestEvent.id),
        )
        .filter(
            RuleInterestEvent.created_at >= since,
            RuleInterestEvent.checked_market.isnot(None),
        )
        .group_by(RuleInterestEvent.checked_market, RuleInterestEvent.entry)
        .order_by(func.count(RuleInterestEvent.id).desc())
        .limit(20)
        .all()
    )

    combo_rows = (
        db.query(
            RuleInterestEvent.asset,
            RuleInterestEvent.entry,
            RuleInterestEvent.exec_mode,
            RuleInterestEvent.risk,
            func.count(RuleInterestEvent.id),
        )
        .filter(RuleInterestEvent.created_at >= since)
        .group_by(
            RuleInterestEvent.asset,
            RuleInterestEvent.entry,
            RuleInterestEvent.exec_mode,
            RuleInterestEvent.risk,
        )
        .order_by(func.count(RuleInterestEvent.id).desc())
        .limit(20)
        .all()
    )

    return {
        "days": days,
        "total": total,
        "by_asset": _count_by(RuleInterestEvent.asset),
        "by_entry": _count_by(RuleInterestEvent.entry),
        "by_exec": _count_by(RuleInterestEvent.exec_mode),
        "by_risk": _count_by(RuleInterestEvent.risk),
        "by_source": _count_by(RuleInterestEvent.source),
        "by_day": by_day,
        "by_checked_strict": [
            {"value": v, "count": n}
            for v, n in (
                db.query(RuleInterestEvent.checked_strict, func.count(RuleInterestEvent.id))
                .filter(RuleInterestEvent.created_at >= since,
                        RuleInterestEvent.checked_strict.isnot(None))
                .group_by(RuleInterestEvent.checked_strict)
                .order_by(func.count(RuleInterestEvent.id).desc())
                .all()
            )
        ],
        "by_target_pct": [
            {"value": str(v), "count": n}
            for v, n in (
                db.query(RuleInterestEvent.target_pct, func.count(RuleInterestEvent.id))
                .filter(RuleInterestEvent.created_at >= since,
                        RuleInterestEvent.target_pct.isnot(None))
                .group_by(RuleInterestEvent.target_pct)
                .order_by(func.count(RuleInterestEvent.id).desc())
                .all()
            )
        ],
        "by_exec_gap": [
            {"value": str(v), "count": n}
            for v, n in (
                db.query(RuleInterestEvent.exec_gap, func.count(RuleInterestEvent.id))
                .filter(RuleInterestEvent.created_at >= since,
                        RuleInterestEvent.exec_gap.isnot(None))
                .group_by(RuleInterestEvent.exec_gap)
                .order_by(func.count(RuleInterestEvent.id).desc())
                .all()
            )
        ],
        "by_checked_bar": [
            {"value": v, "count": n}
            for v, n in (
                db.query(RuleInterestEvent.checked_bar, func.count(RuleInterestEvent.id))
                .filter(RuleInterestEvent.created_at >= since,
                        RuleInterestEvent.checked_bar.isnot(None))
                .group_by(RuleInterestEvent.checked_bar)
                .order_by(func.count(RuleInterestEvent.id).desc())
                .all()
            )
        ],
        "by_checked_market": [
            {"value": v, "count": n, "name": _market_name(v)}
            for v, n in (
                db.query(RuleInterestEvent.checked_market, func.count(RuleInterestEvent.id))
                .filter(RuleInterestEvent.created_at >= since,
                        RuleInterestEvent.checked_market.isnot(None))
                .group_by(RuleInterestEvent.checked_market)
                .order_by(func.count(RuleInterestEvent.id).desc())
                .all()
            )
        ],
        "top_checked_combos": [
            {"market": m, "name": _market_name(m), "entry": e, "count": c}
            for m, e, c in checked_combo_rows
        ],
        "top_combos": [
            {"asset": a, "entry": e, "exec": x, "risk": r, "count": c}
            for a, e, x, r, c in combo_rows
        ],
        "disclaimer": "홈페이지 규칙 빌더에서 방문자가 선택한 조합의 집계입니다. 실제 매매·수익과 무관합니다.",
    }

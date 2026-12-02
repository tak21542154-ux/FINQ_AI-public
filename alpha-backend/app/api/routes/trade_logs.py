"""매매 감사 추적 로그 조회 API (TradeLog, 2026-07).

GET /api/trade-logs        — 본인 매매 로그(최신순, get_current_user)
GET /api/admin/trade-logs  — 전체 조회·필터(get_current_admin)

★계좌번호는 이미 마스킹된 값만 저장되어 있으므로 응답에도 마스킹 값만 노출된다★.
"""
from __future__ import annotations

from datetime import datetime, timezone, timedelta
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import and_, or_
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_current_admin
from app.api.routes._log_cursor import decode_log_cursor, encode_log_cursor
from app.db.database import get_db
from app.models.models import TradingInstance, User
from app.models.trade_log import TradeLog

router = APIRouter(prefix="/api/trade-logs", tags=["매매 로그"])
admin_router = APIRouter(prefix="/api/admin/trade-logs", tags=["매매 로그(어드민)"])


def _serialize(row: TradeLog, names: Optional[dict] = None) -> dict:
    """TradeLog → 응답 dict. account_no 는 저장 시점에 마스킹된 값(원문 아님).

    names: `instance_id → 인스턴스 이름` 표(`_instance_names`). 없거나 그 줄의
        인스턴스를 못 찾으면 `instance_name` 은 **None** 이다 — 지어내지 않는다(§178).
    """
    created = row.created_at
    return {
        "id": row.id,
        "user_id": row.user_id,
        "instance_id": row.instance_id,
        # ★그 줄을 «어느 전략이» 냈는가★ `instance_id` 는 숫자라 고객이 읽을 수 없다.
        # 고객이 인스턴스 목록에서 보는 **그 이름**(`TradingInstance.name`)을 같이 싣는다.
        # 못 찾은 줄(수동 주문 등 `instance_id` 가 없는 줄, 지워진 인스턴스)은 None 이다.
        "instance_name": (names or {}).get(row.instance_id),
        "strategy_id": row.strategy_id,
        "source": row.source,
        "event": row.event,
        "side": row.side,
        "asset_class": row.asset_class,
        "broker": row.broker,
        "account_no": row.account_no,   # 마스킹된 값만
        "is_mock": bool(row.is_mock),
        "symbol": row.symbol,
        "symbol_name": row.symbol_name,
        "qty": row.qty,
        "price": row.price,
        "filled_qty": row.filled_qty,
        "filled_price": row.filled_price,
        "order_no": row.order_no,
        "status": row.status,
        "message": row.message,
        "meta_json": row.meta_json,
        "created_at": created.isoformat() if created else None,
    }


def _instance_names(db: Session, rows, *, user_id: Optional[int] = None) -> dict:
    """이 «페이지에 실린» 인스턴스들의 이름만 한 번에 읽어 `{id: 이름}` 으로 돌려준다.

    ★왜 필요한가(조각 ᵈʳᵛ-ᵗˡⁱⁿˢᵗ · 소스로 셌다 · 추측 0건)★ 매매일지 줄의 「경로」는
    `예약매매`·`코인 전략`·`물타기` 처럼 **길의 갈래**만 말한다
    (`tradeSourceLabelOrNull` 열 벌). 그래서 같은 갈래의 인스턴스를 **둘 이상**
    돌리는 고객은 「예약매매 · 거절 · 주문가능금액 부족」 한 줄을 보고 **어느 전략을
    고쳐야 하는지** 가릴 수 없었다. 서버는 `instance_id` 를 종전부터 적어 두는데
    (`scheduled_strategy_engine:316` · `wild_sniper:1197`) 그 숫자는 고객이 읽는
    이름이 아니고, 응답에 이름이 실려 오지 않아 두 기기 모두 그릴 수가 없었다.

    ★쿼리는 «한 번»이다★ 줄마다 묻지 않는다(100줄 페이지에서 N+1 이 된다).
    ★남의 이름을 내주지 않는다★ `user_id` 를 주면 그 사람의 인스턴스만 읽는다 —
    본인 조회 라우트는 항상 준다. 못 찾은 id 는 표에 아예 안 실려 `None` 이 된다.
    ★§178★ 이름이 빈 문자열인 인스턴스는 표에 넣지 않는다(빈 이름을 이름처럼
    그리면 「전략:」 뒤가 공백으로 서서 이름이 있는 줄처럼 보인다).
    """
    ids = {r.instance_id for r in rows if r.instance_id is not None}
    if not ids:
        return {}
    q = db.query(TradingInstance.id, TradingInstance.name).filter(TradingInstance.id.in_(ids))
    if user_id is not None:
        q = q.filter(TradingInstance.user_id == user_id)
    out = {}
    for iid, name in q.all():
        nm = (name or "").strip()
        if nm:
            out[iid] = nm
    return out


# ★자산군으로 좁히는 칸 — 코드 일곱★ (2026-09-28 · 조각 ᵈʳᵛ-ᵗˡˢⁱᵈᵉ²²²)
#
# ★왜 생겼나(소스로 셌다 · 추측 0건)★ 이 라우트의 질의 파라미터는 여섯이었고
# (`limit`·`offset`·`symbol`·`search`·`event`·`days`) **자산군은 0개**였다. 그런데
# 같은 패널의 이웃 탭인 타임라인(`/api/user/timeline`)은 자산군 칩 여섯이 이미 서서
# 서버로 보낸다(`audit.py:39`). 즉 한 패널 안에서 타임라인은 자산군으로 좁혀지고
# 매매일지는 안 좁혀졌다 — 코인·국내주식·국내선물옵션을 같이 돌리는 고객이
# 「코인 쪽 거절만 모아 보기」를 못 해 30일 수백 줄을 눈으로 훑어야 했다.
#
# ★타임라인의 다섯이 아니라 일곱이다★ `audit.py:39` 의 pattern 은
# `^(stock|us_stock|crypto|spot|futures)$` 다섯인데, **매매일지에는 `kr_futures`·
# `kr_options` 도 실려 온다**(PC 에서 만든 국내 선물옵션 계좌 — 조각 `ᵈʳᵛ-ᵗˡᵃᶜ` 가
# 이미 센 사실이고, 화면 이름표도 일곱 칸이다 `app/services/asset_class_label.py`).
# 다섯만 받으면 국내 선물옵션 고객은 제 기록을 좁힐 수 없다.
#
# ★왜 pattern 으로 못박는가★ 표 밖의 값이 오면 422 로 **조회 자체가 실패**해야 한다.
# 조용히 무시하면(필터를 안 걸고 전체를 돌려주면) 화면은 「코인 현물만」이라 적고
# 국내주식 줄까지 세운다 — 좁힌 줄 알고 잘못 읽는다(§178).
TRADE_LOG_ASSET_CLASSES = ("stock", "us_stock", "crypto", "spot", "futures", "kr_futures", "kr_options")
_ASSET_CLASS_PATTERN = "^(" + "|".join(TRADE_LOG_ASSET_CLASSES) + ")$"


def _search_clause(needle: str):
    """종목을 «이름으로도» 좁히기 위한 부분일치 조건.

    ★왜 `symbol` 과 따로 두는가★ `symbol` 은 종목코드 **완전일치**다(PC 가 이미
    그렇게 쓴다). 그런데 고객이 아는 것은 「삼성전자」이지 `005930` 이 아니다.
    그래서 코드·이름 **둘 다** 부분일치로 보는 칸을 따로 뒀다 — 기존 호출부의
    뜻은 한 글자도 바뀌지 않는다.

    ★고객이 친 `%`·`_` 는 검색 «문자»다★ 패턴으로 새지 않게 이스케이프한다.
    (안 그러면 `%` 한 글자가 전체 목록을 돌려주고 고객은 좁힌 줄 안다.)
    """
    esc = needle.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    like = f"%{esc}%"
    return or_(
        TradeLog.symbol.ilike(like, escape="\\"),
        TradeLog.symbol_name.ilike(like, escape="\\"),
    )


@router.get("", summary="본인 매매 감사 로그 (최신순)")
def my_trade_logs(
    limit: int = Query(100, ge=1, le=1000),
    offset: int = Query(0, ge=0),
    cursor: Optional[str] = Query(
        None,
        description="더 보기 커서(응답 next_cursor 를 그대로 대입) — 있으면 offset 무시, 새 행 유실·중복 없음(Q-204)",
    ),
    symbol: Optional[str] = Query(None),
    search: Optional[str] = Query(None, max_length=40, description="종목코드·종목명 부분일치"),
    event: Optional[str] = Query(None),
    asset_class: Optional[str] = Query(
        None, pattern=_ASSET_CLASS_PATTERN,
        description="자산군 — stock/us_stock/crypto/spot/futures/kr_futures/kr_options",
    ),
    days: Optional[int] = Query(None, ge=1, le=365),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    # ★두 갈래로 나눈다★ `base` 는 **[자산군] 셀렉트로 좁히기 전**이다. 그 셀렉트의
    # 갈래를 여기서 세기 때문이다(아래 `asset_classes`). 종목·기간은 base 에 걸고,
    # 셀렉트 두 칸(`event`·`asset_class`)은 base 뒤에 건다.
    base = db.query(TradeLog).filter(TradeLog.user_id == current_user.id)
    if symbol:
        base = base.filter(TradeLog.symbol == symbol)
    if search and search.strip():
        base = base.filter(_search_clause(search.strip()))
    if days:
        since = datetime.now(timezone.utc) - timedelta(days=days)
        base = base.filter(TradeLog.created_at >= since)

    # ★이 고객의 기록에 «실제로 있는» 자산군만 내려준다★ (2026-09-30 · 조각 ᵈʳᵛ-ᵗˡᵃᶜᵖʳᵉˢ)
    #
    # ★왜(소스로 셌다 · 추측 0건)★ 응답에 이 칸이 없던 동안 두 기기의 [자산군] 셀렉트는
    # `TRADE_ASSET_FILTERS` **일곱 갈래를 통째로 박아** 세웠다
    # (`alpha-desktop/src/lib/tradeLogView.ts:255` · 폰 같은 파일 `:120`). 그런데 자산군은
    # **고객이 어떤 계좌를 붙였는지**로 정해진다 — 코인만 돌리는 고객의 매매일지에는
    # `crypto`(·`spot`) 밖에 안 쌓이므로 나머지 **여섯은 고를 때마다 반드시 0건**이다.
    # 이웃 접속 기록이 `device_types`·`events` 로 §178 로 막아 둔 것과 **같은 결함**이다
    # (`access_logs.py:my_access_logs` — 그 주석에 까닭이 그대로 있다).
    #
    # ★기준(접속 기록과 한 벌)★ 기간·종목은 적용하고, **셀렉트 두 칸은 빼고** 센다.
    # 좁힌 뒤에 세면 고른 갈래가 목록에서 빠져 [전체] 로 되돌아갈 칸이 사라진다.
    # (`event` × `asset_class` 를 겹쳐 고른 회는 여전히 0건일 수 있다 — 접속 기록의
    #  `event` × `device_type` 과 같은 잣대다. 화면은 고른 값을 목록에 남긴다.)
    #
    # ★§178 — 값을 고쳐 적지 않는다★ 표(`TRADE_LOG_ASSET_CLASSES`) 밖의 값이나 대문자로
    # 쌓인 옛 행도 **원문 그대로** 올린다. 소문자로 바꿔 내려주면 화면이 그 갈래를
    # 세우는데 라우트의 같음비교는 원문과 안 맞아 «고를 수 있는데 0건» 이 되살아난다.
    present_assets = [
        r[0] for r in base.with_entities(TradeLog.asset_class).distinct().all()
        if r[0]
    ]
    asset_classes = sorted(
        present_assets,
        key=lambda a: (
            TRADE_LOG_ASSET_CLASSES.index(a) if a in TRADE_LOG_ASSET_CLASSES
            else len(TRADE_LOG_ASSET_CLASSES),
            a,
        ),
    )

    # ★이 고객의 기록에 «실제로 있는» 구분만 내려준다★ (2026-09-30 · 조각 ᵈʳᵛ-ᵗˡᵉᵛᵖʳᵉˢ)
    #
    # ★왜(소스·실측으로 셌다 · 추측 0건)★ 응답에 이 칸이 없던 동안 두 기기의 [구분]
    # 셀렉트는 `TRADE_EVENT_FILTERS` **열네 갈래를 통째로 박아** 세웠다
    # (`alpha-desktop/src/lib/tradeLogView.ts:215`). 그런데 이 파일 머리의 실측
    # (2026-09-13 · 백엔드가 실제로 적는 값)은 reject·fail·submit·fill·split·half_sell·
    # exit·entry·dca·cancel 뿐이다 — **예약매매를 안 쓰는 고객**(`cycle_exit`·`dca`·
    # `half_sell`·`split` 0건)과 **부분체결·재시도·복구를 겪은 적 없는 고객**
    # (`partial_fill`·`retry`·`recover`)에게 그 일곱은 고를 때마다 반드시 0건이고,
    # 수동 주문만 내는 고객이면 **열 갈래**가 0건이다.
    # 위 `asset_classes` 와 이웃 접속 기록(`access_logs.py:my_access_logs` 의 `events`)이
    # §178 로 막아 둔 것과 **같은 결함**이다.
    #
    # ★기준은 `asset_classes` 와 한 벌★ 기간·종목은 적용하고 셀렉트 두 칸은 빼고 센다
    # (같은 `base` 다). 좁힌 뒤에 세면 고른 갈래가 목록에서 빠져 [전체] 로 되돌아갈 칸이
    # 사라진다.
    #
    # ★차례는 안 정한다(가나다순으로만 준다)★ 뜨는 차례는 화면의 `TRADE_EVENT_FILTERS`
    # 표가 쥔다 — 이름표와 차례가 한 자리에 있어야 갈리지 않는다. 접속 기록은
    # `_EVENT_ORDER` 를 두지만 매매일지 쪽에는 백엔드에 그 표가 없고(모델 주석의 나열이
    # 전부다 · `git grep TRADE_LOG_EVENTS` → 0건), 없는 표를 여기 새로 지으면 화면 표와
    # 두 곳에서 갈린다. 화면은 이 목록을 **있음/없음만** 쓴다.
    #
    # ★§178 — 값을 고쳐 적지 않는다★ 표 밖의 값(엔진이 새로 적기 시작한 구분·옛 행)도
    # **원문 그대로** 올린다. 화면 `tradeEventLabel` 이 못 찾으면 원문을 그대로 적는다.
    events = sorted(
        r[0] for r in base.with_entities(TradeLog.event).distinct().all() if r[0]
    )

    q = base
    if event:
        q = q.filter(TradeLog.event == event)
    if asset_class:
        # 저장 값은 소문자 코드다(`models/trade_log.py:60`). pattern 이 이미 일곱으로
        # 막았으므로 여기서는 그대로 완전일치로 좁힌다 — `total` 도 좁힌 수다
        # (안 그러면 [더 보기]가 걸러지지 않은 페이지를 이어 붙인다).
        q = q.filter(TradeLog.asset_class == asset_class)
    total = q.count()
    paged = q.order_by(TradeLog.created_at.desc(), TradeLog.id.desc())
    if cursor:
        try:
            cursor_ts, cursor_id = decode_log_cursor(cursor)
        except ValueError:
            raise HTTPException(status_code=400, detail="유효하지 않은 cursor 입니다")
        paged = paged.filter(
            or_(
                TradeLog.created_at < cursor_ts,
                and_(TradeLog.created_at == cursor_ts, TradeLog.id < cursor_id),
            )
        )
        rows = paged.limit(limit).all()
    else:
        rows = paged.offset(offset).limit(limit).all()
    next_cursor = encode_log_cursor(rows[-1].created_at, rows[-1].id) if len(rows) == limit else None
    names = _instance_names(db, rows, user_id=current_user.id)
    return {
        "count": len(rows),
        "total": total,
        "limit": limit,
        "offset": offset,
        "next_cursor": next_cursor,
        # 이 고객의 기록에 실제로 있는 자산군(기간·종목만 적용, 셀렉트로 좁히기 전).
        "asset_classes": asset_classes,
        # 이 고객의 기록에 실제로 있는 구분(같은 기준 — 기간·종목만 적용).
        "events": events,
        "items": [_serialize(r, names) for r in rows],
    }


@admin_router.get("", summary="전체 매매 감사 로그 조회·필터 (어드민)")
def admin_trade_logs(
    user_id: Optional[int] = Query(None),
    instance_id: Optional[int] = Query(None),
    symbol: Optional[str] = Query(None),
    event: Optional[str] = Query(None),
    is_mock: Optional[bool] = Query(None),
    days: Optional[int] = Query(None, ge=1, le=365),
    limit: int = Query(200, ge=1, le=2000),
    offset: int = Query(0, ge=0),
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    q = db.query(TradeLog)
    if user_id is not None:
        q = q.filter(TradeLog.user_id == user_id)
    if instance_id is not None:
        q = q.filter(TradeLog.instance_id == instance_id)
    if symbol:
        q = q.filter(TradeLog.symbol == symbol)
    if event:
        q = q.filter(TradeLog.event == event)
    if is_mock is not None:
        q = q.filter(TradeLog.is_mock == is_mock)
    if days:
        since = datetime.now(timezone.utc) - timedelta(days=days)
        q = q.filter(TradeLog.created_at >= since)
    total = q.count()
    rows = q.order_by(TradeLog.created_at.desc(), TradeLog.id.desc()).offset(offset).limit(limit).all()
    return {
        "count": len(rows),
        "total": total,
        "filters": {
            "user_id": user_id, "instance_id": instance_id, "symbol": symbol,
            "event": event, "is_mock": is_mock, "days": days,
        },
        "limit": limit,
        "offset": offset,
        "items": [_serialize(r, _instance_names(db, rows)) for r in rows],
    }

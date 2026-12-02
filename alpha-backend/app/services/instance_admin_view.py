"""«가동 중» 인스턴스 중 «주문이 한 건도 못 나가는» 것을 갈라 센다 (어드민 감시 전용).

★왜 필요한가(2026-09-10 실측)★
`instance_manager` 는 어댑터가 없는 증권사로 만든 계좌라도 [시작] 을 받으면
`_init_broker()` 의 오류를 삼키고 `status="running"` 을 커밋한다. broker 가 `None`
이라 시세도 잔고도 주문도 0건인데 DB 에는 '가동' 으로 남는다.
고객 화면(PC `systemRunState` · 폰 `systemTradingStatus`)은 이미 이 어긋남을
갈라 말하게 고쳤다. 그런데 **운영자 화면은 아직 `status == 'running'` 하나만
세고 있었다** — 고객이 「매매가 안 됩니다」 라고 문의해도 어드민에는 「실행중」
으로만 보여 원인을 짚을 자리가 없었다.

★판정을 새로 만들지 않는다★ «어댑터가 있는가» 는 실행 경로가 실제로 보는 표
(`UnifiedRegistry`)로만 판단한다. 백엔드에 어댑터가 생기면 그 표가 바뀌고 이
집계도 같이 사라진다 — 어드민에 증권사 이름을 하드코딩해 두면 그때 거짓말이 된다.
보는 표가 셋이다: 자산군 판정(`asset_class_for`) · **해외주식 예외 목록**
(`US_STOCK_NO_ADAPTER`, 표에 이름은 있는데 어댑터 파일이 0건인 자리) ·
**국내주식 예외 목록**(`STOCK_NO_ENDPOINT`, 어댑터 파일은 있는데 닿을 주소가
없는 자리). 사유가 다르므로 표도 따로 둔다 — 섞으면 문구가 거짓이 된다(§178).

★모르면 «미연동» 이라 하지 않는다(§178)★ `broker_type` 이 비어 있으면 판정을
`None`(모름)으로 두고 «매매 안 됨» 으로도 «정상» 으로도 세지 않는다.
"""
from __future__ import annotations

import logging
from typing import Any, Dict, List, Optional

logger = logging.getLogger(__name__)

RUNNING_STATUS = "running"


def adapter_missing(
    broker_type: Optional[str],
    asset_class: Optional[str] = None,
) -> Optional[bool]:
    """이 계좌가 붙을 어댑터가 백엔드에 **아예 없는가**.

    True  = 없다(주문이 나갈 수 없다) · False = 있다 · None = 판단할 근거가 없다.
    """
    from app.adapters.unified_registry import UnifiedRegistry

    bt = (broker_type or "").strip().lower()
    if not bt:
        return None  # 증권사 값이 비었다 — 지어내지 않는다

    ac = (asset_class or "").strip().lower()
    # 국내 선물·옵션은 broker_type 이 주식과 겹치므로 명시 자산군으로만 라우팅된다.
    # (그 어댑터는 있다 — 실주문이 막혀 있는 것은 별개의 사실이고 다른 자리가 말한다.)
    if ac in UnifiedRegistry.DERIVATIVES_ASSET_CLASSES:
        return bt not in {b.lower() for b in UnifiedRegistry.DERIVATIVES_BROKERS}

    # ★표에 이름이 있다고 어댑터가 있는 것이 아니다 (2026-09-10 실측)★
    #   ibkr·schwab·tdameritrade 는 `US_STOCK_BROKERS` 에 남아 있어
    #   `asset_class_for()` 가 "us_stock" 을 돌려주지만, `create_adapter()` 는 그 셋을
    #   **None 으로 거절한다**(`unified_registry.py` us_stock 분기, sync·async 양쪽).
    #   그래서 이 함수만 «어댑터 있다» 라고 답해, 그런 계좌가 가동 중이어도 어드민의
    #   `trading_blind`·`running_blind_total` 이 **한 건도 세지 않았다** — 고객이
    #   「매매가 안 됩니다」 라고 문의해도 운영자 화면에는 「실행중」 으로만 보였다.
    #   ★이름을 여기 새로 적지 않는다★ 실행 경로가 보는 그 집합을 그대로 읽는다.
    #   어댑터가 생기면 `US_STOCK_NO_ADAPTER` 에서 빠지고 이 갈래도 같이 사라진다.
    if bt in {b.lower() for b in UnifiedRegistry.US_STOCK_NO_ADAPTER}:
        return True

    # ★같은 꼴이 국내주식에도 있다 — 사유만 다르다 (2026-09-10 · BACKLOG ㋐-2ᵃ²)★
    #   삼성·미래에셋·대신·NH 는 어댑터 파일이 **있어서** 위의 `asset_class_for()` 가
    #   "stock" 을 돌려준다. 그런데 닿을 곳이 없다(앱키 주소는 이름 조회 실패 ·
    #   OCX 는 키움 컨트롤 한 벌 — `STOCK_NO_ENDPOINT` 주석에 실측 근거).
    #   그래서 `get_adapter()` 가 이제 그 넷을 **None 으로 거절한다.** 이 함수가
    #   여기서 갈라 주지 않으면, 실행 경로는 거절하는데 고객 화면과 어드민만
    #   «어댑터 있다» 라고 말하는 어긋남이 us_stock 때와 똑같이 돌아온다.
    #   ★이름을 여기 새로 적지 않는다★ 실행 경로가 보는 그 집합을 그대로 읽는다.
    if bt in {b.lower() for b in UnifiedRegistry.STOCK_NO_ENDPOINT}:
        return True

    return UnifiedRegistry.asset_class_for(bt) == "unknown"


# ─────────────────────────────────────────────────────────────────────────────
# 어댑터가 «아예 없다» 는 사실을 고객에게 말하는 한 줄 (2026-09-10)
# ─────────────────────────────────────────────────────────────────────────────
#
# ★왜 여기 두나(BACKLOG ㋐-3′ᵃ¹ᵖ¹ˢ¹ᵈ¹²)★ 이 문장은 원래 예약매매 엔진
# (`scheduled_strategy_engine.broker_unavailable_note`)에만 있었다. 그런데 같은
# 사실을 말해야 하는 자리가 **하나 더** 있다 — 인스턴스를 [시작] 했을 때다.
# 문장을 두 벌로 베끼면 한쪽만 고쳐지는 날이 온다. 판정(`adapter_missing`)이 사는
# 이 파일에 문장도 함께 두고, 두 엔진이 같은 한 벌을 읽는다.
#
# ★모르면 말하지 않는다(§178)★ `adapter_missing()` 이 `True` 가 아니면(있다·
# 판단 근거 없음) `None` 을 돌려준다 — 부르는 쪽이 제 문맥의 원래 문장을 쓴다.

NO_ADAPTER_NOTE = (
    "이 증권사/거래소는 아직 연동되지 않았습니다 — 기다려도 주문이 나가지 않습니다. "
    "연동된 계좌로 다시 등록해 주세요."
)


def no_adapter_note(
    broker_type: Optional[str],
    asset_class: Optional[str] = None,
) -> Optional[str]:
    """어댑터가 **아예 없는** 계좌면 그 사실을 말하는 한 줄, 아니면 `None`.

    판정이 터져도 매매·시작 로직은 그대로 간다 — 사유 한 줄이 덜 친절해질 뿐이다.
    """
    # 증권사 값이 문자열이 아니면 «미연동» 이라고 단정하지 않는다(§178) —
    # `adapter_missing` 은 그런 값을 `asset_class_for()` 에 넘겨 «unknown» 으로
    # 읽고 True 를 돌려주는데, 그건 판정이 아니라 사고다.
    if not isinstance(broker_type, str) or not broker_type.strip():
        return None
    try:
        if adapter_missing(broker_type, asset_class) is True:
            return NO_ADAPTER_NOTE
    except Exception as exc:  # noqa: BLE001
        logger.warning(
            "[NoAdapterNote] 어댑터 유무 판정 실패 broker_type=%s: %s", broker_type, exc
        )
    return None


def annotate_instance_rows(rows: List[Dict[str, Any]]) -> Dict[str, Any]:
    """각 행에 판정을 더하고(제자리 수정) 집계를 돌려준다.

    더하는 칸은 둘뿐이고 **기존 칸은 하나도 바꾸지 않는다** — 옛 어드민 빌드가
    그대로 읽는다.
      · `broker_adapter_missing` : True/False/None (위 판정 그대로)
      · `trading_blind`          : 「가동」인데 주문이 나갈 수 없는 회만 True
    """
    by_asset_class: Dict[str, int] = {}
    blind_total = 0
    unknown_total = 0

    for row in rows:
        missing = adapter_missing(row.get("broker_type"), row.get("asset_class"))
        row["broker_adapter_missing"] = missing
        running = row.get("status") == RUNNING_STATUS
        blind = bool(running and missing is True)
        row["trading_blind"] = blind
        if blind:
            blind_total += 1
            ac = row.get("asset_class") or "stock"
            by_asset_class[ac] = by_asset_class.get(ac, 0) + 1
        elif running and missing is None:
            unknown_total += 1

    return {
        "running_blind_total": blind_total,
        # ★모름을 «정상» 에 섞지 않는다★ 화면이 «어긋남 0» 이라 말하지 못하게 따로 센다.
        "running_broker_unknown_total": unknown_total,
        "blind_by_asset_class": by_asset_class,
    }

"""가상 체결 엔진 — 프로그램 내장 모의투자의 심장부.

★왜 만들었나★
    기존 모의투자는 증권사(키움 등)의 모의투자 계좌를 신청하고 OCX/API 로
    로그인해야 했다. 고객이 서비스를 체험하기까지 문턱이 너무 높다.
    이 엔진은 **증권사 계정 없이** 프로그램 안에서 체결을 계산한다.
    시세·호가는 실제 시장 데이터를 그대로 쓰고, 주문만 밖으로 나가지 않는다.

★§178 정직 — 이 모듈이 지키는 선★
    · **없는 시세를 만들어내지 않는다.** 스냅샷이 없으면 체결을 만들지 않고
      ``NO_MARKET_DATA`` 로 거절한다. 난수 가격으로 체결시키지 않는다.
      (구 `MockBroker` 는 하드코딩 기준가 ± `random.uniform` 으로 체결가를
       지어냈다. 고객 눈에는 그게 진짜 시세로 보였다.)
    · **체결 모델을 숨기지 않는다.** 호가창이 있으면 호가를 소진하며 체결하고
      (`FillModel.ORDER_BOOK`), 현재가만 있으면 현재가로 체결한 뒤
      (`FillModel.LAST_PRICE`) 그 사실을 결과에 담아 화면에 표기하게 한다.
      "호가 미연동 — 현재가 기준 체결" 이라고 말할 수 있어야 한다.
    · 수수료·세금·호가단위는 **명시된 가정**이며 상수로 드러나 있다.

★순수 함수★
    이 모듈은 I/O 를 하지 않는다. 시세는 호출부가 `MarketSnapshot` 으로 넣어준다
    (실데이터 조달은 `app/services/paper_market.py` 담당). 그래서 체결 규칙을
    네트워크 없이 전부 테스트할 수 있다.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from enum import Enum
from typing import List, Optional


# ──────────────────────────────────────────────────────────────────────────
# 비용 모델 (명시된 가정 — 실제 계약 조건에 맞춰 조정 가능)
# ──────────────────────────────────────────────────────────────────────────

#: 위탁수수료율. 국내 온라인 위탁 기준 흔한 값(0.015%)을 기본으로 둔다.
#: 증권사·이벤트에 따라 다르므로 계정별로 덮어쓸 수 있다.
DEFAULT_COMMISSION_RATE = 0.00015

#: 매도 시 증권거래세(농어촌특별세 포함). **2025년 기준 0.15%** 를 기본값으로 둔다.
#: ★세율은 법령 개정 대상이다 — 운영 반영 전 반드시 최신 고시를 확인할 것.★
DEFAULT_SELL_TAX_RATE = 0.0015

#: 호가창을 한 번에 얼마나 소진할 수 있는지(0~1). 1.0 = 해당 호가 잔량 전부.
#: 우리 주문이 시장을 밀어올리는 효과는 모형화하지 않는다(모의투자 목적상 과함).
DEFAULT_PARTICIPATION = 1.0


# ──────────────────────────────────────────────────────────────────────────
# 호가단위 (KRX 2023-01 개편 기준 — 사실 표)
# ──────────────────────────────────────────────────────────────────────────

#: (상한 미만 가격, 호가단위). 마지막 항목은 그 이상 전부.
TICK_TABLE = (
    (2_000, 1),
    (5_000, 5),
    (20_000, 10),
    (50_000, 50),
    (200_000, 100),
    (500_000, 500),
)
TICK_ABOVE = 1_000


def tick_size(price: float) -> int:
    """해당 가격대의 호가단위(원)."""
    for upper, tick in TICK_TABLE:
        if price < upper:
            return tick
    return TICK_ABOVE


#: 호가단위를 적용하지 않는 자산군(코인 등)용 — 가격을 그대로 쓴다.
#: 거래소마다 tick 규칙이 다르고, 우리가 임의로 반올림하면 사용자가 넣은 가격과
#: 달라진다. 알 수 없으면 **건드리지 않는 것**이 정직하다.
def no_tick(price: float, side: str = "buy") -> float:
    return float(price)


def round_to_tick(price: float, side: str = "buy") -> int:
    """호가단위에 맞춰 지정가를 보정.

    매수는 내림(불리하지 않게), 매도는 올림 — 사용자가 의도한 것보다
    유리한 가격이 되지 않도록 보수적으로 맞춘다.
    """
    if price <= 0:
        return 0
    t = tick_size(price)
    if side == "buy":
        return int(price // t * t)
    return int(-(-price // t) * t)  # ceil


# ──────────────────────────────────────────────────────────────────────────
# 수량 표기 — ★규칙은 한 벌이다★
# ──────────────────────────────────────────────────────────────────────────
#   체결 사유 문구는 `reason` 을 타고 **고객 화면에 그대로** 나간다
#   (데스크톱 `PaperTradingPanel` · 모바일 `paper-account`).
#   예전에는 체결 엔진이 `f"{filled_qty}주"` 로 날 float 를 찍어
#   '3e-05주' · '0.30000000000000004주' 처럼 읽을 수 없는 값을 내보냈고,
#   코인·글로벌에도 '주' 를 붙였다. 계좌 쪽(`paper_account`)에는 이미 제대로 된
#   규칙이 있었는데 엔진만 그것을 안 거쳤다 — 그래서 여기로 끌어올려 한 벌로 둔다.

def format_qty(v: float, integer_qty: bool = True) -> str:
    """수량 표기. 정수 자산군은 천단위 쉼표를 넣은 정수로, 소수 자산군은
    8자리까지 쓰되 꼬리 0을 뗀다.

    ★지수 표기를 피한다★ 파이썬은 작은 float 를 '9.99e-05' 로 찍는다.
    고객이 읽을 수 없는 값이 주문 결과 문구에 그대로 나갔다.
    """
    if integer_qty:
        return f"{int(v):,}"
    txt = f"{v:.8f}".rstrip("0").rstrip(".")
    return txt or "0"


def qty_unit(integer_qty: bool = True) -> str:
    """수량 단위. 주식은 '주', 코인·선물 등 소수 수량 자산군은 '개'."""
    return "주" if integer_qty else "개"


def format_money(v: float, currency: str = "KRW") -> str:
    """계좌 통화로 금액을 적는다. 화면(paperMoney)·계좌 안내문과 같은 한 벌.

    ★통화를 붙이지 않으면 단위가 틀린 안내가 나간다★ 달러 계좌의 $189.42 를
    원화 형식으로 찍으면 "189원" 이 된다 — 금액도 단위도 틀리다.

    ★작은 금액을 0 으로 뭉개지 않는다★ 원화 1원 단위가 기본이지만 업비트
    원화마켓에는 1원 미만 호가(0.01원 단위)를 쓰는 종목이 있고, 달러는 센트
    미만이 흔하다. 그대로 반올림하면 실제로 오간 돈이 '0원'·'$0.00' 이 된다.
    """
    av = abs(v)
    if currency == "USD":
        # ★부호는 통화기호 앞에★ "$-12.35" 가 아니라 "-$12.35" 로 적는다.
        neg = "-" if v < 0 else ""
        if av and av < 0.01:
            return neg + "$" + f"{av:,.8f}".rstrip("0").rstrip(".")
        return f"{neg}${av:,.2f}"
    if av and av < 1:
        return f"{v:,.4f}".rstrip("0").rstrip(".") + "원"
    return f"{v:,.0f}원"


# ──────────────────────────────────────────────────────────────────────────
# 자료구조
# ──────────────────────────────────────────────────────────────────────────

class FillModel(str, Enum):
    """무엇을 근거로 체결했는지 — 화면에 그대로 표기한다."""

    ORDER_BOOK = "order_book"   # 실제 호가창을 소진하며 체결
    LAST_PRICE = "last_price"   # 호가 미연동 — 현재가 단일 가격으로 체결


class FillStatus(str, Enum):
    FILLED = "filled"                   # 전량 체결
    PARTIAL = "partial"                 # 일부 체결 (호가 잔량 부족)
    PENDING = "pending"                 # 미체결 — 지정가가 시장가와 안 만남
    REJECTED = "rejected"               # 주문 자체가 거절 (수량/가격 오류 등)
    NO_MARKET_DATA = "no_market_data"   # ★실시세 없음 — 체결을 지어내지 않는다★


@dataclass(frozen=True)
class BookLevel:
    price: float
    #: 잔량. 주식은 정수(주), 코인은 소수(0.001 BTC) — 둘 다 받는다.
    qty: float


@dataclass(frozen=True)
class MarketSnapshot:
    """체결 판정에 쓰는 시장 스냅샷. **실데이터만 담긴다.**"""

    code: str
    last_price: float
    #: 매수호가(높은 가격부터) / 매도호가(낮은 가격부터). 비어 있으면 호가 미연동.
    bids: tuple = ()
    asks: tuple = ()
    #: 데이터 출처 — 'kis_ws' / 'fdr_daily' / 'broker' 등. 화면 표기용.
    source: str = "unknown"
    #: 스냅샷 시각(epoch). 지연 표기용.
    ts: float = 0.0
    #: 일봉 종가처럼 실시간이 아닌 출처인지. True 면 화면에 지연을 알린다.
    delayed: bool = False

    # ── 시세 부가정보 ────────────────────────────────────────────────────
    # 체결 계산에는 쓰이지 않지만 화면(시세판·차트)이 요구하는 값들.
    # **조회된 것만 채운다.** 없으면 ``None`` — 0 이나 추정치로 메우지 않는다(§178).
    change_pct: Optional[float] = None
    volume: Optional[float] = None
    open_price: Optional[float] = None
    high: Optional[float] = None
    low: Optional[float] = None
    prev_close: Optional[float] = None

    @property
    def has_depth(self) -> bool:
        return bool(self.bids) or bool(self.asks)


@dataclass(frozen=True)
class Fill:
    price: float
    qty: float


@dataclass
class FillResult:
    status: FillStatus
    fills: List[Fill] = field(default_factory=list)
    filled_qty: float = 0
    avg_price: float = 0.0
    remaining_qty: float = 0
    #: 체결 근거 모델 — 호가 소진인지 현재가 단일가인지.
    model: Optional[FillModel] = None
    #: 거절·미체결 사유(사람이 읽는 문장). 성공 시 빈 문자열.
    reason: str = ""
    #: 체결대금(수수료·세금 제외)
    gross_amount: float = 0.0
    commission: float = 0.0
    tax: float = 0.0
    #: 매수: 총 차감액(대금+수수료) / 매도: 총 수령액(대금-수수료-세금)
    net_amount: float = 0.0
    #: 시세 출처·지연 여부 — 화면에 "무엇으로 체결했는지" 그대로 보여주기 위함.
    price_source: str = ""
    delayed: bool = False

    @property
    def ok(self) -> bool:
        return self.status in (FillStatus.FILLED, FillStatus.PARTIAL)


# ──────────────────────────────────────────────────────────────────────────
# 체결 시뮬레이션
# ──────────────────────────────────────────────────────────────────────────

def _walk_book(
    levels, qty: float, participation: float, price_ok
) -> List[Fill]:
    """호가를 순서대로 소진하며 체결 목록을 만든다.

    `price_ok(level_price) -> bool` 가 False 인 호가를 만나면 즉시 멈춘다
    (지정가 한계 — 그 너머는 체결되지 않는다).
    """
    fills: List[Fill] = []
    remaining = qty
    for lv in levels:
        if remaining <= 0:
            break
        if not price_ok(lv.price):
            break
        # 주식은 정수 주 단위, 코인은 소수 — 잔량을 그대로 쓰고 상한만 곱한다.
        avail = lv.qty * participation
        if avail <= 0:
            continue
        take = min(remaining, avail)
        fills.append(Fill(price=float(lv.price), qty=take))
        remaining -= take
    return fills


def simulate_fill(
    side: str,
    qty: float,
    snapshot: Optional[MarketSnapshot],
    order_type: str = "지정가",
    limit_price: Optional[float] = None,
    commission_rate: float = DEFAULT_COMMISSION_RATE,
    sell_tax_rate: float = DEFAULT_SELL_TAX_RATE,
    participation: float = DEFAULT_PARTICIPATION,
    tick_rule=round_to_tick,
    amount_decimals: int = 0,
    integer_qty: bool = True,
) -> FillResult:
    """주문 하나를 시장 스냅샷에 대고 체결시킨다.

    Args:
        side: 'buy' | 'sell'
        qty: 주문 수량(주)
        snapshot: 실시장 스냅샷. ``None`` 이면 체결하지 않는다(§178).
        order_type: '시장가' | '지정가'
        limit_price: 지정가일 때의 주문 가격
        tick_rule: 지정가를 호가단위에 맞추는 함수. 기본은 KRX 표(`round_to_tick`).
            코인처럼 거래소마다 규칙이 다른 자산군은 `no_tick` 을 넘겨
            **사용자가 넣은 가격을 그대로** 쓴다(임의 반올림 금지).
        integer_qty: 수량이 정수(주식 '주')인 자산군인가. 부분체결 사유 문구의
            **수량 표기와 단위**를 이것으로 가른다(`format_qty`·`qty_unit`).
            코인·선물처럼 소수 수량인 계좌는 `False` 를 넘겨야 '3e-05주' 같은
            읽을 수 없는 문구가 고객 화면에 나가지 않는다.

    Returns:
        FillResult — 체결 내역·비용·근거 모델. 실패도 사유와 함께 정직하게 담는다.
    """
    side = (side or "").lower()
    if side not in ("buy", "sell"):
        return FillResult(FillStatus.REJECTED, reason=f"알 수 없는 주문 구분: {side!r}")
    # ★수량은 정수(주식 '주')일 수도, 소수(코인 0.001 BTC)일 수도 있다.★
    #   예전에는 `isinstance(qty, int)` 로 정수만 받아 코인을 아예 처리할 수 없었다.
    if not isinstance(qty, (int, float)) or isinstance(qty, bool) or qty <= 0:
        return FillResult(FillStatus.REJECTED, reason="주문 수량은 0보다 커야 합니다.")

    # ★§178★ 실시세가 없으면 체결을 만들지 않는다. 난수·기준가로 메우지 않는다.
    if snapshot is None or not snapshot.last_price or snapshot.last_price <= 0:
        return FillResult(
            FillStatus.NO_MARKET_DATA,
            remaining_qty=qty,
            reason="실시간 시세를 가져오지 못해 체결하지 않았습니다. 잠시 후 다시 시도해 주세요.",
        )

    is_market = order_type in ("시장가", "market", "MARKET")
    if not is_market:
        if limit_price is None or limit_price <= 0:
            return FillResult(FillStatus.REJECTED, reason="지정가 주문에는 주문 가격이 필요합니다.")
        limit_price = float(tick_rule(limit_price, side))
        if limit_price <= 0:
            return FillResult(FillStatus.REJECTED, reason="호가단위에 맞는 주문 가격이 아닙니다.")

    # ── 체결 계산 ────────────────────────────────────────────────────────
    if snapshot.has_depth:
        model = FillModel.ORDER_BOOK
        levels = snapshot.asks if side == "buy" else snapshot.bids
        if not levels:
            return FillResult(
                FillStatus.PENDING,
                remaining_qty=qty,
                model=model,
                reason=("매도호가가 없어 매수 체결이 불가합니다."
                        if side == "buy" else "매수호가가 없어 매도 체결이 불가합니다."),
                price_source=snapshot.source,
                delayed=snapshot.delayed,
            )
        if is_market:
            def price_ok(_p):
                return True
        elif side == "buy":
            def price_ok(p):
                return p <= limit_price
        else:
            def price_ok(p):
                return p >= limit_price
        fills = _walk_book(levels, qty, participation, price_ok)
    else:
        # 호가 미연동 — 현재가 단일 가격으로 체결. 그 사실을 결과에 남긴다.
        model = FillModel.LAST_PRICE
        last = float(snapshot.last_price)
        if is_market:
            fills = [Fill(price=last, qty=qty)]
        elif side == "buy":
            # 지정가 매수: 시장가가 지정가 이하로 내려와야 체결. 체결가는 시장가.
            fills = [Fill(price=last, qty=qty)] if last <= limit_price else []
        else:
            fills = [Fill(price=last, qty=qty)] if last >= limit_price else []

    filled_qty = sum(f.qty for f in fills)
    remaining = qty - filled_qty

    if filled_qty == 0:
        return FillResult(
            FillStatus.PENDING,
            remaining_qty=qty,
            model=model,
            reason="지정가에 도달하지 않아 체결되지 않았습니다(미체결 대기).",
            price_source=snapshot.source,
            delayed=snapshot.delayed,
        )

    gross = sum(f.price * f.qty for f in fills)
    avg = gross / filled_qty
    # ★통화 최소단위로 반올림한다★ 예전에는 자릿수 없이 round() 를 써서 **정수(원)**
    # 로 맞췄다. 원화(최소단위 1원)는 맞지만 달러 계좌에서는 센트가 통째로 사라진다 —
    # 글로벌 현물 $350 매수의 수수료 $0.35 가 $0 이 되어 **비용이 아예 안 빠졌고**,
    # 해외주식 $0.77 은 $1 로 올림돼 30% 더 뗐다. 둘 다 연습 손익을 거짓으로 만든다.
    def _money(v: float) -> float:
        return round(v, amount_decimals) if amount_decimals else float(round(v))

    commission = _money(gross * commission_rate)
    tax = _money(gross * sell_tax_rate) if side == "sell" else 0.0
    net = gross + commission if side == "buy" else gross - commission - tax

    return FillResult(
        status=FillStatus.FILLED if remaining == 0 else FillStatus.PARTIAL,
        fills=fills,
        filled_qty=filled_qty,
        avg_price=round(avg, 2),
        remaining_qty=remaining,
        model=model,
        reason="" if remaining == 0 else (
            f"호가 잔량이 부족해 {format_qty(filled_qty, integer_qty)}"
            f"{qty_unit(integer_qty)}만 체결되었습니다."
        ),
        gross_amount=round(gross, 2),
        commission=float(commission),
        tax=float(tax),
        net_amount=round(net, 2),
        price_source=snapshot.source,
        delayed=snapshot.delayed,
    )

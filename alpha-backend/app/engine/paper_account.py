"""모의투자 계좌 — 현금·보유종목·손익.

`paper_fill.simulate_fill()` 이 계산한 체결을 계좌에 반영하고, 실시세로 평가한다.

★§178 — 이 모듈이 지키는 선★
    · **평가손익은 실시세로만 낸다.** 현재가를 못 가져온 종목은
      `valuation_available=False` 로 표시하고 평가금액·손익을 **비운다**.
      평균단가를 현재가인 척 쓰면 손익이 0 으로 보이는데, 그것도 거짓말이다.
      (구 `MockBroker` 는 `total_pnl = stock_value * 0.02`, `pnl_rate = 2.0` 로
       **모든 고객에게 언제나 +2% 수익**을 보여줬고, 종목별 현재가는
       `base * (1 + random.uniform(-0.03, 0.03))` 난수였다.)
    · 평가 못 한 종목이 하나라도 있으면 계좌 요약도 `partial=True` 로 알린다.
      "총자산 얼마" 를 단정하지 않는다.
    · 잔고·보유수량을 넘는 주문은 체결시키지 않는다(실제 계좌와 같은 제약).
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Callable, Dict, List, Optional

from app.engine.paper_fill import (
    DEFAULT_COMMISSION_RATE,
    DEFAULT_SELL_TAX_RATE,
    FillResult,
    FillStatus,
    MarketSnapshot,
    format_money,
    format_qty,
    qty_unit,
    round_to_tick,
    simulate_fill,
)

#: 모의투자 기본 예수금
DEFAULT_SEED_CASH = 10_000_000.0

#: 거래내역 보존 상한 (메모리·직렬화 크기 보호)
MAX_TRADES = 500

#: 총자산 시계열 보존 상한
MAX_EQUITY_POINTS = 1000

#: 승률·손익비를 '의미 있다'고 말하기 위한 최소 청산 건수.
#: 1건 이기고 "승률 100%" 라고 보여주는 것은 거짓말에 가깝다(§178).
MIN_TRADES_FOR_STATS = 10


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


@dataclass
class Holding:
    code: str
    #: 보유 수량. 주식은 정수(주), 코인은 소수(0.001 BTC) — 둘 다 담는다.
    qty: float = 0
    avg_price: float = 0.0
    #: 진입 배율. 현물·주식은 1.0(기본) — 그때는 아래 margin 도 쓰이지 않는다.
    leverage: float = 1.0
    #: 이 포지션에 묶인 증거금. 레버리지 계좌에서만 채워진다.
    #: 청산 시 이만큼이 예수금으로 돌아오고, 손익이 여기에 더해진다.
    margin: float = 0.0

    @property
    def cost(self) -> float:
        return self.qty * self.avg_price

    @property
    def notional(self) -> float:
        """명목금액 — 실제 시장에 노출된 크기. 레버리지 계좌는 증거금의 L 배다."""
        return self.qty * self.avg_price

    @property
    def is_short(self) -> bool:
        """숏(공매도) 포지션인지. 수량이 음수면 숏이다."""
        return self.qty < 0

    def liquidation_price(self, maintenance_margin_rate: float) -> Optional[float]:
        """강제청산 가격. 배율이 1이면 청산 개념이 없으므로 ``None``.

        증거금이 유지증거금 밑으로 떨어지는 가격이다:
            롱  진입가 x (1 - 1/L + 유지증거금률)   ← 가격이 **내려가면** 죽는다
            숏  진입가 x (1 + 1/L - 유지증거금률)   ← 가격이 **올라가면** 죽는다

        ★이 값을 화면에 반드시 보여줘야 한다★ 10배로 들어가면 진입가 대비 10%만
        움직여도 원금이 사라진다. 배율만 고르게 하고 청산가를 안 알려주면, 고객은
        자기가 얼마나 위험한 자리에 있는지 모른 채 연습하게 된다.
        """
        if self.leverage <= 1.0 or self.avg_price <= 0:
            return None
        if self.is_short:
            # 숏은 오를수록 손실이라 청산가가 진입가 **위**에 있다.
            ratio = 1.0 + (1.0 / self.leverage) - maintenance_margin_rate
        else:
            ratio = 1.0 - (1.0 / self.leverage) + maintenance_margin_rate
        return max(0.0, self.avg_price * ratio)


def _normalize_order_type(order_type: str) -> str:
    """주문유형을 한글 표기로 통일 — 'limit'→'지정가', 'market'→'시장가'.

    호출부가 제각각이다: 화면·모의투자 API 는 한글, 예약매매 엔진은 영문을 쓴다.
    모르는 값은 손대지 않고 그대로 돌려준다(임의 해석 금지).
    """
    t = (order_type or "").strip()
    if t.lower() in ("limit", "지정가"):
        return "지정가"
    if t.lower() in ("market", "시장가"):
        return "시장가"
    return t


@dataclass
class PaperAccount:
    """프로그램 내장 모의투자 계좌 (증권사 계정 불필요)."""

    cash: float = DEFAULT_SEED_CASH
    seed_cash: float = DEFAULT_SEED_CASH
    holdings: Dict[str, Holding] = field(default_factory=dict)
    trades: List[dict] = field(default_factory=list)
    #: 매도로 확정된 실현손익 누계 (수수료·세금 반영 후)
    realized_pnl: float = 0.0

    # ── 성과 누적 통계 ──────────────────────────────────────────────────
    #: ★거래내역이 잘려도 살아남는 집계★ `trades` 는 500건에서 잘린다. 예전에는
    #: 승률·평균손익·연습기간을 그 잘린 목록에서 계산했다. 그래서 실현손익률은
    #: 전체 기준인데 승률은 최근 500건 기준이라 **한 화면에서 기준이 섞였고**,
    #: 오래 연습한 사람의 '연습 기간' 이 실제보다 짧게 나왔다.
    #: None 은 '아직 집계 안 됨' 이며 옛 계좌를 불러올 때 거래내역에서 복원한다.
    closed_count: int = 0
    win_count: int = 0
    loss_count: int = 0
    win_sum: float = 0.0
    loss_sum: float = 0.0
    #: 첫 거래 시각(ISO). 거래내역이 잘려도 연습 기간을 정확히 셀 수 있게 남긴다.
    first_trade_ts: Optional[str] = None
    #: 옛 계좌를 불러올 때만 True — 거래내역에서 집계를 복원해야 한다는 표시.
    #: 저장 대상이 아니다(`to_dict` 에 넣지 않는다).
    _needs_stats_backfill: bool = False
    commission_rate: float = DEFAULT_COMMISSION_RATE
    sell_tax_rate: float = DEFAULT_SELL_TAX_RATE
    #: 지정가를 호가단위에 맞추는 규칙. 주식은 KRX 표, 코인은 `no_tick`
    #: (거래소마다 달라 임의 반올림하면 사용자가 넣은 가격과 달라진다).
    #: ★함수이므로 직렬화 대상이 아니다★ — `to_dict()` 에 넣지 않는다.
    tick_rule: Callable = round_to_tick
    #: 수량이 정수 단위인지. 주식=True(1주), 코인=False(0.001 BTC 가능).
    integer_qty: bool = True
    #: 최소 주문금액(원). 업비트 원화마켓은 5,000원. 0 이면 제한 없음.
    #: 없으면 10원으로 0.0000001 BTC 를 사는 비현실적 주문이 체결된다.
    min_order_amount: float = 0.0
    #: 금액(수수료·세금) 반올림 자릿수. 원화=0(1원 단위), 달러=2(센트).
    #: 0 으로 두면 달러 계좌에서 $0.35 수수료가 $0 이 되어 비용이 안 빠진다.
    amount_decimals: int = 0
    #: 계좌 통화. 거부 사유 문구의 단위에 쓴다 — 설정에서 오며 저장하지 않는다.
    #: ★없을 때 무슨 일이 있었나★ 거부 메시지가 '원' 을 하드코딩해서, 달러 계좌의
    #: 주문가능 $6,921.07 이 "6,921원" 으로 나왔다. 금액도 단위도 틀린 안내다.
    currency: str = "KRW"
    #: 진입 배율. 1.0 이면 **기존 동작 그대로** — 명목금액 전액이 예수금에서 나간다.
    #: 1 보다 크면 증거금(명목/배율)만 묶이고, 손익은 명목금액 기준으로 커진다.
    leverage: float = 1.0
    #: 유지증거금률. 청산가 계산에 쓴다. 바이낸스 BTC 무기한은 0.4~0.5% 수준.
    maintenance_margin_rate: float = 0.0
    #: 숏(공매도) 허용 여부. 선물만 True — 현물·주식에서 보유분보다 많이 팔면
    #: 없는 물건을 파는 것이라 실제 계좌에서도 거부된다.
    short_supported: bool = False
    #: 미체결(대기) 지정가 주문. 실제 계좌처럼 **호가에 걸린 채 남아 있다가**
    #: 나중에 가격이 닿으면 체결된다. 예전에는 pending 을 그대로 버렸다 —
    #: 사용자 입장에서는 주문이 소리 없이 사라지는 것이라 실제 매매 연습이 안 됐다.
    pending_orders: List[dict] = field(default_factory=list)
    #: 대기 매수 주문이 잡아둔 예수금(증거금). 잔고를 두 번 쓰지 못하게 막는다.
    reserved_cash: float = 0.0
    #: 직전 `match_pending` 에서 **보류 사유가 달라졌는지**. 저장 대상이 아니라
    #: 호출부(서비스)가 "체결은 없지만 저장은 해야 한다" 를 알기 위한 신호다.
    #: 체결이 없다고 저장을 건너뛰면 방금 적은 사유가 다음 조회에서 사라진다.
    pending_changed: bool = False
    #: 총자산 시계열 [{ts, total_asset, cash, stock_value, partial}].
    #: **평가 시점에만** 쌓인다 — 시세를 못 가져온 종목이 있으면 partial=True 로
    #: 함께 남겨, 나중에 그래프가 "이 구간은 일부 종목이 빠진 값" 이라고 말할 수 있게 한다.
    equity_curve: List[dict] = field(default_factory=list)

    def required_cash(self, r: FillResult) -> float:
        """이 체결에 실제로 필요한 예수금.

        현물·주식은 명목금액 전액 + 수수료지만, **레버리지 계좌는 증거금만** 든다.
        이걸 구분하지 않으면 10배 계좌인데도 전액을 요구해 주문이 거부된다 —
        레버리지가 아예 동작하지 않는 것과 같다.
        """
        if self.leverage > 1.0:
            return r.gross_amount / self.leverage + r.commission
        return r.net_amount

    @property
    def available_cash(self) -> float:
        """실제로 쓸 수 있는 현금 = 예수금 − 대기 매수 주문이 잡아둔 금액."""
        return max(0.0, self.cash - self.reserved_cash)

    def reserve_for_limit_buy(self, limit_price: float, qty: float) -> float:
        """지정가 한 건을 대기로 걸어둘 때 잡아둘 금액(명목 기준 증거금+수수료).

        ★`required_cash` 와 같은 셈이어야 한다★ 체결 판정은 레버리지를 나누는데
        (`required_cash`) 대기 등록만 명목 전액을 요구하면, **시장가로는 되는
        주문이 지정가로는 '예수금 부족'으로 거절된다.** 실제로 그랬다:
        7,000달러 3배 계좌에서 시장가 3개(명목 9,000)는 체결되는데
        지정가 3개(명목 7,500)는 "필요 7,504 / 주문가능 7,000" 으로 거절됐다.
        수수료는 명목 기준이라 나누지 않는다 — `required_cash` 와 같다.

        숏 진입도 `_apply_sell` 이 `명목/배율 + 수수료` 를 예수금에서 빼므로
        **같은 식**이다. 그래서 매수·매도가 이 하나를 함께 쓴다
        (어느 쪽을 걸어둘지는 `reserve_for_pending` 이 판정한다).
        """
        gross = limit_price * qty
        if self.leverage > 1.0:
            return gross / self.leverage + gross * self.commission_rate
        return gross * (1 + self.commission_rate)

    def reserve_for_pending(
        self, code: str, side: str, limit_price: float, qty: float
    ) -> float:
        """이 대기 주문이 잡아둘 예수금. 잡을 것이 없으면 0.

        ★매도라고 항상 0 이 아니다★ 숏 지원 자산군에서 보유 없는(또는 이미 숏인)
        지정가 매도는 **숏 진입·증액 예약**이고, 체결되면 증거금이 나간다.
        예전에는 매수만 잡아둬서, 숏 지정가를 여러 건 걸어둔 고객의 '주문가능'이
        **실제보다 크게** 보였다. 실측(7,000달러 3배 선물 계좌):
          숏 @3,500 를 5건(필요 증거금 5,842) 걸어도 주문가능 7,000 그대로 →
          그 돈으로 6,900달러 롱을 또 체결 → 가격이 닿자 숏 5건 중 **3건만
          체결**되고 2건은 이유 없이 대기에 남았다.
        고객은 걸어둔 예약이 다 살아 있다고 믿고 다음 주문을 넣는다 — 잡아두지
        않은 돈은 결국 누군가의 주문을 못 채운다.

        ★매수라고 항상 잡는 것도 아니다★ 숏을 들고 있을 때의 매수는 **환매**다.
        `_apply_buy` 는 그때 증거금을 **돌려주고**(`self.cash += released + realized`)
        예수금을 쓰지 않는다. 그런데 여기서 신규 진입처럼 잡아두면, 증거금이
        포지션에 묶여 현금이 얼마 없는 계좌는 **자기 숏에 익절·손절 예약을 걸 수
        없다.** 실측(7,000달러 3배 선물 · ETH/USDT 6개 숏, 주문가능 992):
          익절 지정가 6개 @2,500 → "예수금이 부족합니다 (필요 $5,007.50 /
          주문가능 $992.00)" **거절**.
        롱 청산 예약이 0 인 것과 같은 이유다 — 닫는 쪽은 돈이 **들어온다.**

        롱 청산 예약은 0 이다 — 파는 쪽은 돈이 **들어온다.**
        """
        h = self.holdings.get(code)
        if side == "buy":
            if self.short_supported and h is not None and h.is_short:
                return 0.0                  # 숏 환매 — 증거금이 풀리는 쪽이다
            return self.reserve_for_limit_buy(limit_price, qty)
        if not self.short_supported:
            return 0.0
        if h is not None and h.qty > 0:
            return 0.0                      # 롱 청산 — 증거금이 들지 않는다
        return self.reserve_for_limit_buy(limit_price, qty)

    def _is_reduce_only(self, code: str, side: str) -> bool:
        """이 주문이 **지금 들고 있는 포지션을 닫으려는 것**인가.

        숏이 있는 자산군에서는 같은 `side` 가 정반대 두 가지를 뜻한다 —
        매도는 '롱 청산' 이거나 '숏 진입' 이고, 매수는 '숏 환매' 이거나
        '롱 진입' 이다. 무엇이었는지는 **주문을 낸 그 순간의 포지션**만이 안다.

        ★왜 체결 시점에 다시 보면 안 되는가★ 그 사이 고객이 손으로 포지션을
        닫을 수 있기 때문이다. 그러면 남아 있던 청산 예약이 체결 시점에는
        '보유 없는 매도/매수' 로 보여 **주문한 적 없는 신규 진입**이 된다.
        """
        if not self.short_supported:
            return False
        h = self.holdings.get(code)
        if h is None or h.qty == 0:
            return False
        return h.qty > 0 if side == "sell" else h.qty < 0

    # ── 주문 ────────────────────────────────────────────────────────────
    def place_order(
        self,
        code: str,
        side: str,
        qty: int,
        snapshot: Optional[MarketSnapshot],
        order_type: str = "지정가",
        limit_price: Optional[float] = None,
        allow_resting: bool = False,
        defer_fill: bool = False,
        valid_date: Optional[str] = None,
    ) -> dict:
        """주문 한 건을 체결시키고 계좌에 반영한다.

        Args:
            allow_resting: 지정가가 안 닿았을 때 **대기 주문으로 걸어둘지**.
                ★기본 False★ — 기존 호출부(`MockBroker` 등 어댑터 경로)는 즉시
                체결/미체결이 확정되는 계약이라, 여기서 대기 주문을 만들면
                `ok=True` 인데 `filled_qty=0` 인 결과가 나가 호출부가 체결로
                오인한다(실제로 `fill_model` 키가 없어 KeyError 까지 났다).
                회원이 직접 넣는 주문 경로(`paper_trading_service`)만 True 로 쓴다.
            defer_fill: 장이 닫혀 있어 **체결 판정을 미룰지**. 지정가를 예약주문으로
                걸어두는 데 쓴다. 시장이 닫혔는데 전일 종가로 체결시키면
                모의가 실전보다 관대해져, 체험에서 배운 것이 실전에서 통하지 않는다.
            valid_date: 대기 주문의 **유효 거래일**(YYYY-MM-DD). 실전 국내주식
                지정가는 당일 유효라 장 마감 시 미체결분이 자동 취소된다.
                ``None`` 이면 만료 없음(코인처럼 거래일 경계가 없는 자산군).
                시각 판단은 이 클래스가 하지 않는다 — 호출부가 넘긴다.

        Returns:
            체결 결과 dict — 실패도 사유와 함께 정직하게 담는다.
        """
        side = (side or "").lower()
        # ★주문유형 표기 통일★ 이 함수는 아래에서 `order_type == "지정가"` 정확일치로
        #   판정하는데, 예약매매 엔진은 영문 'limit'/'market' 을 넘긴다.
        #   그대로 두면 지정가 주문인데 한글과 안 맞아 **지정가 취급이 통째로 빠졌다**:
        #     · 최소주문금액을 지정가가 아닌 현재가로 판정
        #     · 미체결 지정가를 대기주문으로 걸지 못하고 버림
        #   `simulate_fill` 은 이미 영문을 알아듣지만(is_market), 여기서 한 번 더
        #   정규화해 두 판정이 어긋나지 않게 한다.
        order_type = _normalize_order_type(order_type)

        # ★고객이 넣은 수량은 끝까지 그대로 남긴다★ 아래에서 보유·예수금에 맞춰
        #   줄일 수 있는데, 화면은 '얼마를 주문했고 얼마가 됐는지' 를 둘 다
        #   보여줘야 무엇이 깎였는지 알 수 있다.
        requested_qty = qty
        unit = self._unit()

        # ★주식은 1주 단위다 — 소수 수량을 조용히 받아 주지 않는다★
        #   `integer_qty` 는 여태 **깎을 수량을 고를 때만** 쓰였고
        #   (`_affordable_qty`·`_max_qty_for_limit`·표기), 고객이 넣은 수량
        #   자체는 어디서도 안 잘렸다. 그래서 국내주식 계좌에 1.9 를 넣으면
        #   **삼성전자 1.9주가 그대로 체결돼 보유로 남았다**(실측: 시장가·지정가
        #   둘 다 `filled_qty=1.9`). 실전 증권사는 받지 않는 수량이라, 모의로
        #   익힌 수량 감각과 성과가 실전과 어긋난다.
        #   데스크톱 입력칸은 `parseInt` 로 막고 있었지만 폰과 API 는 그대로
        #   통과했다 — 막는 자리를 **엔진 한 곳**으로 옮긴다.
        #   ★float 꼬리는 정수로 본다★ 예약·분할 계산을 거친 수량이
        #   3.0000000001 로 오는 일이 있어, 그것까지 거절하면 자동 전략이 멈춘다.
        if self.integer_qty:
            whole = round(qty)
            if abs(qty - whole) > 1e-9:
                return self._reject(
                    code, side, requested_qty,
                    f"{unit} 단위로만 주문할 수 있습니다 — 소수점 없이 "
                    f"1{unit} 이상으로 입력해 주세요 (주문 {qty}{unit}).",
                )
            qty = float(whole)
            if qty <= 0:
                return self._reject(
                    code, side, requested_qty,
                    f"1{unit} 이상 주문해 주세요 (주문 {requested_qty}{unit}).",
                )

        # 매도는 보유 수량을 넘을 수 없다 — 시세 조회보다 먼저 막는다.
        #   대기 매도 주문이 이미 잡아둔 수량은 뺀 '주문 가능 수량'으로 본다.
        #
        # ★넘겼다고 통째로 버리지 않는다 — 있는 만큼 판다★
        #   같은 계좌가 방향에 따라 다르게 굴었다. 매수는 예수금을 넘으면
        #   `_fit_to_cash` 가 살 수 있는 만큼 줄여 체결하고(`b2de4350` 로 숏
        #   진입도 같아졌다), 대기 지정가 매도는 `match_pending` 이 "그 사이 보유
        #   수량이 줄었을 수 있다 — 있는 만큼만" 으로 이미 줄여 체결한다.
        #   **손으로 넣는 매도만** 한 줄 넘겨도 전량 거절됐다.
        #   실측(코인 현물 · 0.03 BTC 보유):
        #     시장가 0.05 매도 → 거절 "보유 수량이 부족합니다 (보유 0.03주)"
        #     지정가 0.05 매도 → 거절 (대기 목록에도 안 남음)
        #   코인 보유는 수수료·분할체결 때문에 0.03 이 아니라 0.0299xx 로 끝나는
        #   일이 흔하다. 화면에 최대수량 버튼이 없어, 고객은 소수 8자리를 손으로
        #   맞출 때까지 계속 거절당했다 — 그 사이 팔려던 가격은 지나간다.
        #   ('보유 0.03주' 도 틀렸다. 코인은 '개' 다.)
        oversell_note: Optional[str] = None
        #: 아래 최소 주문금액 거절에 덧붙일 한 마디. 줄인 뒤 금액이 미달이면
        #: 고객이 넣은 금액은 기준을 넘었는데 왜 거절인지 알 수 없기 때문이다.
        oversell_hint = ""
        if side == "sell" and not self.short_supported:
            held = self.holdings.get(code)
            held_qty = held.qty if held else 0.0
            reserved = self._reserved_qty(code)
            sellable = held_qty - reserved
            if sellable < qty:
                detail = f" (보유 {self._qty(held_qty)}{unit}"
                detail += f", 대기 매도 {self._qty(reserved)}{unit})" if reserved else ")"
                # ★줄일 것이 없으면 그대로 거절한다★ 팔 물건이 0 인데 0 을
                #   체결시키면 '주문했는데 아무 일도 없는' 상태가 된다.
                if sellable <= 0:
                    return self._reject(
                        code, side, requested_qty, f"보유 수량이 부족합니다{detail}.")
                oversell_note = (
                    f"보유 범위에서 {self._qty(sellable)}{unit}만 주문했습니다 "
                    f"(주문 {self._qty(qty)}{unit})."
                )
                oversell_hint = f" 보유 {self._qty(sellable)}{unit} 로 줄인 뒤 금액입니다."
                qty = sellable

        # ★포지션을 뒤집는 주문은 거부한다★ (숏 지원 자산군에만 해당)
        #
        # 보유 3주인데 5주를 팔면 롱 청산 + 숏 2주가 되어야 하고, 숏 0.05 인데
        # 0.15 를 사면 숏 청산 + 롱 0.1 이 되어야 한다. 두 포지션은 진입가·증거금이
        # 달라 한 행에 담을 수 없다.
        #
        # ★실제로 터졌던 것★ 이 검증이 _apply_* 안에 있어서 이미 늦었다:
        #   · 롱 초과매도 → _apply_sell 이 조용히 return 하는데 applied=True 로
        #     보고돼, **체결되지 않은 주문이 체결됐다고** 화면에 떴다.
        #   · 숏 초과매수 → 0.15 전량 비용을 청구하고 0.05 만 청산해서
        #     **예수금이 음수(-707)** 가 되고 나머지 0.1 은 사라졌다.
        # 그래서 체결을 만들기 전에, 여기서 막는다.
        if self.short_supported:
            pos = self.holdings.get(code)
            held = pos.qty if pos else 0.0
            if side == "sell" and held > 0 and qty > held:
                return self._reject(
                    code, side, qty,
                    f"보유 {held} 를 넘겨 팔면 숏으로 뒤집힙니다. "
                    f"먼저 {held} 를 청산한 뒤 숏을 따로 주문해 주세요.",
                )
            if side == "buy" and held < 0 and qty > abs(held):
                return self._reject(
                    code, side, qty,
                    f"숏 {abs(held)} 를 넘겨 사면 롱으로 뒤집힙니다. "
                    f"먼저 {abs(held)} 를 환매한 뒤 롱을 따로 주문해 주세요.",
                )

        # 최소 주문금액 — 시세를 알아야 판정할 수 있으므로 스냅샷이 있을 때만 본다.
        if self.min_order_amount and snapshot is not None and snapshot.last_price > 0:
            ref = limit_price if (order_type == "지정가" and limit_price) else snapshot.last_price
            # ★판정은 side 를 가리지 않는다★ 랜딩이 그렇게 안내한다.
            if ref * qty < self.min_order_amount:
                return self._reject(
                    code, side, requested_qty,
                    f"최소 주문금액은 {self._fmt(self.min_order_amount)} 입니다 "
                    f"(주문금액 {self._fmt(ref * qty)}).{oversell_hint}",
                )

        result = simulate_fill(
            side=side,
            qty=qty,
            snapshot=snapshot,
            order_type=order_type,
            limit_price=limit_price,
            commission_rate=self.commission_rate,
            sell_tax_rate=self.sell_tax_rate,
            tick_rule=self.tick_rule,
            amount_decimals=self.amount_decimals,
            integer_qty=self.integer_qty,
        )

        # ★미체결은 버리지 않고 남긴다★
        #   지정가가 시장가와 만나지 않았을 뿐, 주문은 살아 있어야 한다.
        #   예전에는 이 결과를 그대로 돌려주고 끝이라 주문이 소리 없이 사라졌다.
        # ★장이 닫혀 있으면 체결 판정 결과와 무관하게 걸어둔다★
        #   전일 종가가 지정가에 닿아 있다고 체결시키면 어제 가격으로 오늘 산 것이
        #   된다. 실전 예약주문처럼 개장까지 기다리게 한다.
        if (
            allow_resting
            and order_type == "지정가"
            and limit_price
            and (defer_fill or result.status is FillStatus.PENDING)
        ):
            return self._rest_order(
                code, side, qty, float(limit_price), result,
                reason=("장 시간이 아니라 예약주문으로 접수했습니다 — "
                        "개장 후 지정가에 닿으면 체결됩니다.") if defer_fill else None,
                valid_date=valid_date,
                note=oversell_note,
                requested_qty=requested_qty,
            )

        if not result.ok:
            return self._as_dict(code, side, requested_qty, result, applied=False)

        # ★숏 진입도 증거금이 든다★ 매도라고 현금이 들어오는 게 아니다 —
        # 없는 물건을 파는 것이라 담보를 걸어야 한다. 이 검증이 없으면 예수금
        # 7,000 달러 계좌가 100,000 달러짜리 숏을 잡고 현금이 음수가 된다.
        if side == "sell" and self.short_supported:
            existing = self.holdings.get(code)
            opening_short = existing is None or existing.is_short
            if opening_short and self.required_cash(result) > self.available_cash:
                # ★롱과 같은 대접을 한다★ 매수는 예수금을 넘으면 살 수 있는 만큼
                #   줄여 체결하는데, 숏만 통째로 거절됐다. 선물의 절반은 숏이다.
                result, rejected = self._fit_to_cash(
                    code, side, qty, result, snapshot, order_type, limit_price,
                    shortage_label="숏 진입 증거금", fund_label="증거금",
                )
                if rejected is not None:
                    return rejected

        if side == "buy":
            # ★숏 환매는 돈이 드는 주문이 아니다★ 숏을 들고 있을 때의 매수는
            #   신규 진입이 아니라 **되사서 갚는** 것이고, `_apply_buy` 는 묶여
            #   있던 증거금을 돌려준다. 그런데 아래 예수금 한도가 이것까지 깎아,
            #   **고객이 자기 숏을 닫지 못했다.** 실측(7,000달러 3배 선물 ·
            #   ETH/USDT 6개 숏 진입 후 주문가능 992):
            #     시장가 6개 환매 @2,800(이익) → **0.354개만 체결**
            #     시장가 6개 환매 @3,200(손실) → **0.310개만 체결**
            #   손절이 5%만 되니 나머지 95%는 그대로 강제청산까지 간다.
            #   롱 청산 매도를 막지 않는 것과 같은 대칭이다(위 숏 진입 검증도
            #   `opening_short` 일 때만 본다). 뒤집기는 이 함수 앞에서 이미 막았으므로
            #   여기 오는 숏 보유 매수는 전부 환매다.
            pos = self.holdings.get(code)
            covering_short = self.short_supported and pos is not None and pos.is_short
            # 현금이 모자라면 살 수 있는 만큼만 — 조용히 마이너스 잔고를 만들지 않는다.
            #   대기 매수 주문이 잡아둔 금액(reserved_cash)은 쓸 수 없다.
            if not covering_short and self.required_cash(result) > self.available_cash:
                result, rejected = self._fit_to_cash(
                    code, side, qty, result, snapshot, order_type, limit_price,
                    shortage_label="예수금", fund_label="예수금",
                )
                if rejected is not None:
                    return rejected
            self._apply_buy(code, result)
        else:
            if oversell_note is not None:
                # 매수 축소(`_fit_to_cash`)와 같은 모양으로 알린다 — 사유를 적고
                # 남은 수량을 남긴다. 그러지 않으면 0.05 를 주문한 고객의 화면에
                # '0.03 체결' 만 뜨고 나머지 0.02 가 왜 없는지 말해주지 않는다.
                result.reason = " ".join(
                    t for t in (oversell_note, result.reason) if t)
                result.status = FillStatus.PARTIAL
                result.remaining_qty = requested_qty - result.filled_qty
            self._apply_sell(code, result)

        return self._as_dict(code, side, requested_qty, result, applied=True)

    # ── 미체결(대기) 주문 ────────────────────────────────────────────────
    def _reserved_qty(self, code: str) -> int:
        """해당 종목에서 대기 매도 주문이 잡아둔 수량."""
        return sum(
            o["qty"] for o in self.pending_orders
            if o["code"] == code and o["side"] == "sell"
        )

    def _rest_order(
        self, code: str, side: str, qty: int, limit_price: float, r: FillResult,
        reason: Optional[str] = None, valid_date: Optional[str] = None,
        note: Optional[str] = None, requested_qty: Optional[float] = None,
    ) -> dict:
        """미체결 지정가 주문을 대기 목록에 올린다(실제 계좌와 같은 동작).

        돈이 나가는 예약(매수 · 숏 진입/증액)은 필요한 예수금을 **잡아둔다**.
        그러지 않으면 같은 돈으로 여러 건을 걸어두고 전부 체결시켜 마이너스
        잔고를 만들 수 있다. 어느 쪽인지는 `reserve_for_pending` 이 본다.

        ★여력을 넘기면 줄여서 걸어둔다 — 통째로 버리지 않는다★
        체결되는 주문은 `_fit_to_cash` 가 낼 수 있는 만큼 줄여 체결하는데,
        **대기로 갈 주문만 거절**됐다. 같은 주문이 지금 가격에 닿았느냐로
        갈렸다는 뜻이다. 실측(7,000달러 3배 선물 · ETH 3,000 · 10개 주문):

          시장가 10개                    → 6.99451991개 체결
          지정가 10개 @3,001 (닿음)      → 6.99451991개 체결
          지정가 10개 @2,500 (안 닿음)   → **거절** (필요 $8,337.08)
          장 마감 뒤 지정가 10개 @3,001  → **거절** (필요 $10,007.83)
          지정가 숏 10개 @3,500          → **거절** (필요 $11,671.92)

        아래 두 줄이 특히 아프다 — 장이 닫힌 뒤에는 **모든** 지정가가 이 길로
        온다. 즉 장중에는 줄여주던 계좌가 마감 후에는 예약을 못 걸었다.
        고객은 거절 문구의 '필요/주문가능' 만 보고 수량을 손으로 되계산해야
        했고(화면에 최대수량 버튼이 없다), 그 사이 다음 개장을 놓친다.

        ★거절이 없어지는 것은 아니다★ 잡아둘 돈이 0 이거나 줄인 결과가 최소
        주문금액에 못 미치면 그대로 거절한다 — 마이너스 잔고는 만들지 않는다.
        """
        # 호출부가 이미 (보유에 맞춰) 줄였다면 그쪽이 넘긴 원래 수량을 쓴다.
        requested_qty = qty if requested_qty is None else requested_qty
        fitted_note: Optional[str] = None
        need = self.reserve_for_pending(code, side, limit_price, qty)
        if need > self.available_cash:
            label = "예수금이" if side == "buy" else "숏 진입 증거금이"
            fund_label = "예수금" if side == "buy" else "증거금"
            reject = self._reject(
                code, side, qty,
                f"{label} 부족합니다 (필요 {self._fmt(need)} / "
                f"주문가능 {self._fmt(self.available_cash)}).",
            )
            fitted = self._fit_reserve_to_cash(limit_price)
            if fitted <= 0:
                return reject
            if self.min_order_amount and limit_price * fitted < self.min_order_amount:
                return self._reject(
                    code, side, qty,
                    f"{fund_label}으로는 최소 주문금액({self._fmt(self.min_order_amount)})을 "
                    f"채울 수 없습니다 (주문가능 {self._fmt(self.available_cash)}).",
                )
            qty = fitted
            need = self.reserve_for_pending(code, side, limit_price, qty)
            if need > self.available_cash:      # 여기까지 왔으면 줄이지 못한 것이다
                return reject
            unit = self._unit()
            fitted_note = (
                f"{fund_label} 범위에서 {self._qty(qty)}{unit}만 예약했습니다 "
                f"(주문 {self._qty(requested_qty)}{unit})."
            )
        if need > 0:
            self.reserved_cash += need

        order = {
            "order_no": f"P{uuid.uuid4().hex[:8].upper()}",
            "code": code,
            "side": side,
            "qty": qty,
            "order_type": "지정가",
            "limit_price": limit_price,
            # 잡아둔 금액을 그대로 적는다 — 취소·만료·체결 시 이 값으로 되돌린다.
            "reserved": need,
            "created_at": _now_iso(),
            # 유효 거래일. None 이면 만료 없음(24시간 자산군).
            "valid_date": valid_date,
            # ★이 주문이 '들고 있는 것을 닫으려는 것'인가★ 주문을 낸 그 순간의
            #   포지션으로 판정해 적어 둔다. 체결 시점에 다시 보면 이미 늦다 —
            #   그 사이 포지션이 사라지면 청산 예약이 **신규 진입**으로 둔갑한다.
            "reduce_only": self._is_reduce_only(code, side),
        }
        self.pending_orders.append(order)
        return {
            "ok": True,
            "status": FillStatus.PENDING.value,
            "code": code,
            "side": side,
            # ★고객이 넣은 수량을 그대로 남긴다★ 줄여서 걸었을 때 무엇이
            #   깎였는지는 이 둘의 차이로만 알 수 있다.
            "requested_qty": requested_qty,
            "filled_qty": 0,
            "avg_price": 0.0,
            "remaining_qty": qty,
            "limit_price": limit_price,
            "reason": " ".join(
                t for t in (
                    note,
                    fitted_note,
                    reason or "지정가에 도달하지 않아 미체결 대기 중입니다.",
                ) if t
            ),
            "order_no": order["order_no"],
            "resting": True,
            "valid_date": valid_date,
            "price_source": r.price_source,
            "delayed": r.delayed,
        }

    @staticmethod
    def _hold(o: dict, reason: str) -> bool:
        """대기 주문에 **왜 아직 안 됐는지**를 적는다. 값이 달라졌으면 True.

        ★'가격에 안 닿았다' 는 여기 적지 않는다★ 그건 대기 주문의 기본 상태이고,
        모든 주문에 사유를 달면 진짜 문제(돈이 모자라 못 채웠다)가 묻힌다.
        """
        if o.get("hold_reason") == reason:
            return False
        o["hold_reason"] = reason
        o["hold_at"] = _now_iso()
        return True

    @staticmethod
    def _clear_hold(o: dict) -> bool:
        """보류 사유를 지운다(가격이 다시 멀어졌거나 일부라도 체결됐을 때).

        지우지 않으면 한 번 걸린 사유가 **영원히 남아** 이미 해소된 문제를
        계속 말한다 — 고객은 없는 문제를 붙들게 된다.
        """
        if not o.get("hold_reason"):
            return False
        o.pop("hold_reason", None)
        o.pop("hold_at", None)
        return True

    def cancel_pending(self, order_no: str) -> dict:
        """대기 주문 취소. 잡아둔 예수금을 돌려준다.

        ★side 로 보지 않고 `reserved` 로 본다★ 숏 진입 예약도 증거금을 잡으므로
        매수만 환불하면 취소해도 돈이 묶인 채 남는다. 잡아둔 적 없는 주문은
        `reserved` 가 0 이라 이 갈래가 아무 일도 하지 않는다.
        """
        for i, o in enumerate(self.pending_orders):
            if o["order_no"] == order_no:
                if o.get("reserved"):
                    self.reserved_cash = max(0.0, self.reserved_cash - o.get("reserved", 0.0))
                self.pending_orders.pop(i)
                return {"ok": True, "order_no": order_no, "message": "주문을 취소했습니다."}
        return {"ok": False, "order_no": order_no, "message": "대기 중인 주문을 찾을 수 없습니다."}

    def expire_orders(self, current_date: Optional[str]) -> list:
        """유효 거래일이 지난 대기 주문을 취소하고 잡아둔 예수금을 돌려준다.

        ★왜 필요한가★ 실전 국내주식 지정가는 당일 유효다. 장 마감 시 미체결분은
        자동 취소되고 증거금이 풀린다. 이게 없으면 **어제 걸어둔 주문이 오늘
        엉뚱한 시세에 체결**되고, 그동안 예수금은 계속 묶여 있다.

        Args:
            current_date: 지금 속한 거래일(YYYY-MM-DD). ``None`` 이면(24시간
                자산군) 아무것도 만료시키지 않는다.

        ★valid_date 가 없는 옛 주문은 건드리지 않는다★ 유효기간 도입 전에 걸린
        주문이라 어느 거래일 것인지 알 수 없다. 모르는 것을 근거로 고객 주문을
        취소하지 않는다 — 화면에서 직접 취소할 수 있다.
        """
        if not current_date or not self.pending_orders:
            return []

        expired, keep = [], []
        for o in self.pending_orders:
            vd = o.get("valid_date")
            if vd and vd < current_date:
                expired.append(o)
            else:
                keep.append(o)
        if not expired:
            return []

        for o in expired:
            self.reserved_cash = max(0.0, self.reserved_cash - float(o.get("reserved") or 0.0))
        self.pending_orders = keep
        return [{**o, "reason": f"유효기간({o['valid_date']})이 지나 자동 취소되었습니다."}
                for o in expired]

    def match_pending(self, snapshots: Dict[str, Optional[MarketSnapshot]]) -> List[dict]:
        """대기 주문을 현재 시세에 대고 체결 시도.

        Args:
            snapshots: {종목코드: 스냅샷}. 시세를 못 가져온 종목은 ``None`` 이며,
                       그 주문은 **건드리지 않는다**(§178: 없는 시세로 체결 금지).

        가격이 닿았는데 **돈이 모자라 못 채운** 주문에는 `hold_reason` 을 적는다.
        예전에는 아무 표시 없이 대기에 남아, 고객은 지정가에 닿는 것을 보고도
        왜 체결이 안 되는지 알 수 없었다(§178). 특히 **갭**에서 흔하다 — 매도는
        지정가 **이상**에서 체결되므로(숏 @3,500 예약 → 4,500 체결) 지정가 기준으로
        잡아둔 증거금으로는 모자란다.

        Returns:
            체결된 주문의 결과 dict 목록. 아무것도 안 되면 빈 목록.
            (체결이 없어도 `pending_changed` 가 True 면 호출부는 저장해야 한다.)
        """
        filled: List[dict] = []
        still_pending: List[dict] = []
        changed = False

        for o in self.pending_orders:
            snap = snapshots.get(o["code"])
            if snap is None:
                still_pending.append(o)
                continue

            # 대기 중이던 예수금·수량 제약을 잠시 푼 상태로 체결을 판정한다.
            #   ★매수만이 아니다★ 숏 진입 예약도 증거금을 잡아두므로, 여기서
            #   풀지 않으면 자기가 잡아둔 돈 때문에 자기 체결이 거절된다.
            if o.get("reserved"):
                self.reserved_cash = max(0.0, self.reserved_cash - o.get("reserved", 0.0))

            r = simulate_fill(
                side=o["side"], qty=o["qty"], snapshot=snap,
                order_type="지정가", limit_price=o["limit_price"],
                commission_rate=self.commission_rate,
                sell_tax_rate=self.sell_tax_rate,
                # ★계좌 설정을 빠뜨리면 예약주문만 다른 규칙으로 체결된다★
                #   `place_order` 는 넘기는데 여기서는 빠져 있었다. 기본값은
                #   KRX 호가표(`round_to_tick`)와 원화 1원 단위(0)라,
                #   코인·달러 계좌의 예약주문이 **접수될 때와 다른 규칙**으로
                #   판정됐다. 자세한 것은 `tests/test_paper_pending_tick_rule.py`.
                tick_rule=self.tick_rule,
                amount_decimals=self.amount_decimals,
                integer_qty=self.integer_qty,
            )

            if not r.ok:
                # 아직 가격이 안 닿았다 — 예수금을 다시 잡아두고 대기 유지.
                # ★사유는 지운다★ 지난번에 돈이 모자랐더라도 지금은 그 문제가
                #   아니다. 남겨두면 이미 해소된 이유를 계속 말하게 된다.
                changed |= self._clear_hold(o)
                self.reserved_cash += o.get("reserved", 0.0)
                still_pending.append(o)
                continue

            # 매도는 그 사이 보유 수량이 줄었을 수 있다 — 있는 만큼만.
            if o["side"] == "sell":
                held = self.holdings.get(o["code"])
                long_qty = held.qty if (held and held.qty > 0) else 0.0
                if long_qty > 0:
                    # 롱 청산 — 보유를 넘겨 팔면 포지션이 뒤집히므로 있는 만큼만.
                    if r.filled_qty > long_qty:
                        r = simulate_fill(
                            side="sell", qty=long_qty, snapshot=snap,
                            order_type="지정가", limit_price=o["limit_price"],
                            commission_rate=self.commission_rate,
                            sell_tax_rate=self.sell_tax_rate,
                            tick_rule=self.tick_rule,
                            amount_decimals=self.amount_decimals,
                            integer_qty=self.integer_qty,
                        )
                        if not r.ok:
                            continue  # 잡아둔 것이 있었다면 위에서 이미 풀렸다
                elif not self.short_supported:
                    continue  # 팔 것이 없어졌다 → 주문 소멸
                elif o.get("reduce_only"):
                    # ★청산 예약을 신규 숏으로 둔갑시키지 않는다★
                    #   롱 3개에 익절 매도를 걸어둔 뒤 손으로 전량 청산하면
                    #   보유가 없어진다. 그 상태로 지정가에 닿으면 아래 갈래가
                    #   **주문한 적 없는 3배 숏**을 열었다(실측: 진입 3,600 ·
                    #   증거금 3,600 · 청산가 4,786). 고객은 익절을 걸어뒀을 뿐인데
                    #   강제청산 위험을 새로 떠안았다.
                    #   버리지도 않는다 — 다시 롱을 잡으면 그대로 살아 있어야 한다.
                    changed |= self._hold(o, self._closed_position_text("sell"))
                    self.reserved_cash += o.get("reserved", 0.0)
                    still_pending.append(o)
                    continue
                else:
                    # ★숏 지원 자산군에서 '보유 없는 매도'는 숏 진입이다★
                    #   여기서 `continue` 로 떨어뜨리던 탓에, 지정가로 걸어둔
                    #   **숏 진입·숏 증액 예약주문이 가격에 닿는 순간 조용히
                    #   사라졌다** — 체결도 없고 대기 목록에도 없고 사유도 없다.
                    #   (보유가 숏이면 `qty < 0` 이라 옛 조건 `qty <= 0` 에 걸려
                    #    숏을 더 쌓는 예약도 같이 없어졌다.)
                    #   숏 진입에는 증거금이 든다 — 모자라면 대기로 되돌린다.
                    if self.required_cash(r) > self.available_cash:
                        changed |= self._hold(o, self._hold_text("sell", r))
                        self.reserved_cash += o.get("reserved", 0.0)
                        still_pending.append(o)
                        continue
                self._apply_sell(o["code"], r)
            else:
                # 매수도 그 사이 숏이 줄었을 수 있다 — 매도와 대칭으로 본다.
                held = self.holdings.get(o["code"])
                short_qty = abs(held.qty) if (held and held.qty < 0) else 0.0
                if short_qty > 0:
                    # 숏 환매 — 남은 숏을 넘겨 사면 롱으로 뒤집힌다.
                    #   ★넘기면 조용히 망가진다★ `_apply_buy` 는 초과분을 닫지
                    #   않으면서 **체결 명목 전액**을 손익에서 빼, 숏 1개를
                    #   2개짜리 예약으로 덮으면 예수금이 통째로 어긋났다
                    #   (실측: 이익 나는 환매인데 예수금 6,096 → 5,294).
                    if r.filled_qty > short_qty:
                        r = simulate_fill(
                            side="buy", qty=short_qty, snapshot=snap,
                            order_type="지정가", limit_price=o["limit_price"],
                            commission_rate=self.commission_rate,
                            sell_tax_rate=self.sell_tax_rate,
                            tick_rule=self.tick_rule,
                            amount_decimals=self.amount_decimals,
                            integer_qty=self.integer_qty,
                        )
                        if not r.ok:
                            continue  # 잡아둔 것이 있었다면 위에서 이미 풀렸다
                elif o.get("reduce_only"):
                    # 환매 예약이 **주문한 적 없는 롱 진입**으로 둔갑하던 자리다
                    #   (실측: 손절 환매를 손으로 먼저 끝냈더니 남은 예약이
                    #    3배 롱 2개를 열었다). 매도와 같은 이유로 버리지 않는다.
                    changed |= self._hold(o, self._closed_position_text("buy"))
                    self.reserved_cash += o.get("reserved", 0.0)
                    still_pending.append(o)
                    continue
                # ★환매(short_qty > 0)에는 예수금이 들지 않는다★ 여기서 함께
                #   보던 탓에, 숏에 걸어둔 익절·손절 예약이 **지정가에 닿아도
                #   '예수금이 부족' 으로 영영 보류**됐다. 증거금이 포지션에 묶인
                #   계좌일수록 확실히 걸린다 — 정작 닫아야 할 때 안 닫힌다.
                if short_qty <= 0 and self.required_cash(r) > self.available_cash:
                    # 다른 체결로 돈이 빠졌다 — 정직하게 대기로 되돌린다.
                    changed |= self._hold(o, self._hold_text("buy", r))
                    self.reserved_cash += o.get("reserved", 0.0)
                    still_pending.append(o)
                    continue
                self._apply_buy(o["code"], r)

            out = self._as_dict(o["code"], o["side"], o["qty"], r, applied=True)
            out["order_no"] = o["order_no"]
            out["was_pending"] = True
            filled.append(out)

            # 부분 체결이면 남은 수량으로 다시 걸어둔다.
            if r.remaining_qty > 0:
                rest = dict(o)
                rest["qty"] = r.remaining_qty
                # 일부라도 채워졌으니 이전 보류 사유는 더 이상 사실이 아니다.
                changed |= self._clear_hold(rest)
                # 남은 수량 기준으로 다시 계산한다 — 방금 체결로 포지션이 바뀌었을
                # 수 있으므로(숏 진입 → 숏 보유) 현재 보유를 보고 판정한다.
                rest["reserved"] = self.reserve_for_pending(
                    o["code"], o["side"], o["limit_price"], r.remaining_qty
                )
                self.reserved_cash += rest["reserved"]
                still_pending.append(rest)

        self.pending_orders = still_pending
        self.pending_changed = changed
        return filled

    @staticmethod
    def _closed_position_text(side: str) -> str:
        """'닫을 포지션이 이미 없다' 를 고객의 말로 적는다.

        새 포지션을 여는 것은 고객이 주문한 적 없는 일이므로 하지 않는다.
        그렇다고 주문을 버리지도 않는다 — 같은 방향으로 다시 진입하면 이 예약이
        그대로 쓰이는 것이 맞다. 그래서 **왜 지금 안 되는지**를 적어 두고,
        필요 없으면 고객이 취소할 수 있게 한다(§178: 조용히 없애지 않는다).
        """
        pos = "롱" if side == "sell" else "숏"
        return (
            f"지정가에 도달했지만 청산할 {pos} 포지션이 이미 없어 체결하지 "
            f"않았습니다. 이 주문은 {pos} 청산 예약이라 새 포지션을 열지 "
            f"않습니다 — 다시 {pos}에 진입하면 그대로 체결되고, 필요 없으면 "
            f"취소해 주세요."
        )

    def _hold_text(self, side: str, r: FillResult) -> str:
        """'가격은 닿았는데 못 채웠다' 를 고객의 말로 적는다.

        체결가 기준 **필요한 돈**과 지금 **쓸 수 있는 돈**을 나란히 적는다 —
        얼마를 채우면 되는지 알 수 있어야 고객이 손을 쓸 수 있다.
        """
        label = "예수금이" if side == "buy" else "숏 진입 증거금이"
        return (
            f"지정가에 도달했지만 {label} 모자라 체결하지 못했습니다 "
            f"(체결가 {self._fmt(r.avg_price)} 기준 필요 "
            f"{self._fmt(self.required_cash(r))} / 주문가능 "
            f"{self._fmt(self.available_cash)}). "
            f"예수금을 채우거나 다른 대기 주문을 취소하면 체결됩니다."
        )

    def _fit_reserve_to_cash(self, limit_price: float) -> float:
        """지정가 **대기** 주문을 잡아둘 수 있는 최대 수량. 못 걸면 0.

        `_affordable_qty` 의 대기 주문판이다. 다른 점은 호가를 훑지 않는다는 것
        뿐이다 — 대기 주문은 아직 체결되지 않아 체결내역이 없고, 잡아둘 금액은
        지정가 하나로 정해진다(`reserve_for_limit_buy`). 그래서 예산을 그대로
        지정가로 나눈다.

        ★예산 식은 `required_cash`·`_affordable_qty` 와 같아야 한다★
        `명목/배율 + 명목×수수료율 ≤ 주문가능` 을 푼 것이다. 여기서만 명목 전액을
        요구하면 3배 계좌가 1배만큼밖에 못 걸어, **시장가로는 되는 수량이
        지정가 예약으로는 1/3** 이 된다.
        """
        if limit_price <= 0:
            return 0.0
        lev = self.leverage if self.leverage > 1.0 else 1.0
        qty = (self.available_cash / (1.0 / lev + self.commission_rate)) / limit_price
        if self.integer_qty:
            qty = float(int(qty))
        # 금액 반올림 때문에 역산한 수량이 몇 원 넘칠 수 있다 — 넘으면 조금씩
        # 줄인다. 잡아둔 돈이 주문가능을 넘으면 그 자체가 마이너스 잔고다.
        for _ in range(3):
            if qty <= 0:
                return 0.0
            if self.reserve_for_limit_buy(limit_price, qty) <= self.available_cash:
                # 주식은 1주 단위 — `_affordable_qty` 와 같이 정수로 돌려준다.
                return int(qty) if self.integer_qty else qty
            qty *= 0.999
            if self.integer_qty:
                qty = float(int(qty))
        return 0.0

    def _affordable_qty(self, result: FillResult, cash: float) -> float:
        """체결 내역을 앞에서부터 훑어 현금으로 살 수 있는 최대 수량.

        체결가는 호가를 거슬러 올라가며 비싸지므로 호가 단계별로 누적해 판정한다.
        수수료는 체결대금 비례이므로 예산을 미리 반영해 **명목금액 한도**로 바꾼다.

        ★이 예산은 `required_cash` 와 같은 셈이어야 한다★ 체결 가부 판정은
        레버리지를 나누는데(`required_cash` = 명목/배율 + 수수료) 줄일 수량을
        고르는 여기서만 명목 전액을 요구하면, **고객이 자기 배율만큼 못 산다.**
        실측(예수금 7,000달러 · ETH 3,000 · 시장가 매수, 가진 돈을 다 쓰는 주문):

          배율   실제 매수여력   체결      남은 현금
            2배     4.664개     2.332개    3,498   ← 여력의 50%
            3배     6.997개     2.332개    4,664   ← 여력의 33% (운영 선물 계좌)
           10배    23.322개     2.332개    6,297   ← 여력의 10%

        배율과 무관하게 **1배 계좌와 똑같은 수량**에서 잘렸다 — 정확히 여력의
        `1/L` 이다. 예수금 7,000 중 4,664 가 놀고 있는데 화면에는 "예수금
        범위에서 2.33개만 체결되었습니다" 가 뜬다. 고객 계좌에 대한 **거짓
        진술**이다(§178) — 예수금 범위는 6.99개다.

        명목 한도는 `명목/배율 + 명목×수수료율 ≤ cash` 를 풀어서 얻는다.
        1배에서는 `cash / (1 + rate)` 로 예전 식과 완전히 같다 — 주식·현물
        계좌의 체결 수량은 한 주도 바뀌지 않는다.

        ★소수 수량 지원★ 예전에는 `for _ in range(f.qty)` 로 **한 주씩** 돌았다.
        코인은 0.001 BTC 처럼 소수라 `range()` 가 TypeError 를 내고, 정수라 해도
        수량이 크면 루프가 과도해진다. 지금은 단계별 산술로 처리한다.
        """
        # `required_cash` 와 같은 기준으로 배율을 본다(1배 이하는 전액 필요).
        lev = self.leverage if self.leverage > 1.0 else 1.0
        budget = cash / (1.0 / lev + self.commission_rate)
        gross = 0.0
        bought = 0.0
        for f in result.fills:
            cost = f.price * f.qty
            if gross + cost <= budget:
                gross += cost
                bought += f.qty
                continue
            room = budget - gross
            if room <= 0 or f.price <= 0:
                break
            bought += room / f.price
            break
        # 주식은 1주 단위 — 소수 주는 존재하지 않는다.
        return int(bought) if self.integer_qty else bought

    def _fit_to_cash(
        self, code: str, side: str, qty: float, result: FillResult,
        snapshot: Optional[MarketSnapshot], order_type: str,
        limit_price: Optional[float],
        shortage_label: str, fund_label: str,
    ) -> "tuple[Optional[FillResult], Optional[dict]]":
        """예수금(증거금)을 넘는 시장가 주문을 **낼 수 있는 만큼 줄여** 다시 체결한다.

        돌려주는 것은 `(줄인 체결, None)` 또는 `(None, 거절 dict)` 둘 중 하나다.

        ★왜 매도(숏 진입)도 여기를 지나게 됐나★
        매수는 예수금을 넘으면 거절하지 않고 살 수 있는 만큼 줄여 체결하는데,
        **숏 진입만 통째로 거절**됐다. 실측(7,000달러 3배 선물 · ETH 3,000 ·
        여력을 1.5배 넘겨 주문):

            배율   여력      롱                      숏
             1배   2.332개   2.332개 체결            거절 (현금 7,000 그대로)
             2배   4.664개   4.662개 체결            거절
             3배   6.997개   6.990개 체결            거절  ← 운영 선물 계좌
            10배  23.322개  23.194개 체결            거절

        같은 계좌·같은 수량인데 방향만 바꾸면 주문이 사라졌다. "선물의 절반은
        숏" 이라 열어둔 자산군에서, 하락에 걸려는 순간에만 문이 닫힌 것이다.
        고객은 거절 문구의 '필요/주문가능' 을 보고 수량을 손으로 되계산해야 했다.

        ★거절이 없어지는 것은 아니다★ 증거금으로 최소 주문금액조차 못 채우면
        여전히 거절한다 — 마이너스 잔고는 만들지 않는다.
        """
        def _sim(q: float) -> FillResult:
            return simulate_fill(
                side=side, qty=q, snapshot=snapshot,
                order_type=order_type, limit_price=limit_price,
                commission_rate=self.commission_rate,
                sell_tax_rate=self.sell_tax_rate,
                tick_rule=self.tick_rule,
                amount_decimals=self.amount_decimals,
                integer_qty=self.integer_qty,
            )

        # 현금이 모자라면 낼 수 있는 만큼만 — 조용히 마이너스 잔고를 만들지 않는다.
        #   대기 주문이 잡아둔 금액(reserved_cash)은 쓸 수 없다.
        affordable = self._affordable_qty(result, self.available_cash)
        if affordable <= 0:
            return None, self._reject(
                code, side, qty,
                f"{shortage_label}이 부족합니다 "
                f"(필요 {self._fmt(self.required_cash(result))} / "
                f"주문가능 {self._fmt(self.available_cash)}).",
            )
        result = _sim(affordable)
        if not result.ok:
            return None, self._reject(
                code, side, qty, f"{fund_label} 범위에서 체결하지 못했습니다.")

        # ★잔고 초과 최종 방어★
        #   수수료는 `round()` 로 원 단위 반올림되므로, 예산에서 역산한 수량이라도
        #   마지막에 몇 원 넘칠 수 있다. 실제로 코인 소수 수량에서 현금이 -0.02 원
        #   까지 내려갔다. 넘치면 비율만큼 줄여 다시 계산하고, 그래도 안 되면
        #   체결하지 않는다(마이너스 잔고 금지).
        for _ in range(3):
            if self.required_cash(result) <= self.available_cash:
                break
            shrink = self.available_cash / self.required_cash(result)
            smaller = result.filled_qty * shrink * 0.999
            if self.integer_qty:
                smaller = int(smaller)
            if smaller <= 0:
                return None, self._reject(
                    code, side, qty,
                    f"{shortage_label}이 부족합니다 "
                    f"(주문가능 {self._fmt(self.available_cash)}).",
                )
            result = _sim(smaller)
            if not result.ok:
                return None, self._reject(
                    code, side, qty, f"{fund_label} 범위에서 체결하지 못했습니다.")
        else:
            if self.required_cash(result) > self.available_cash:
                return None, self._reject(
                    code, side, qty,
                    f"{shortage_label}이 부족합니다 "
                    f"(주문가능 {self._fmt(self.available_cash)}).",
                )

        # 맞춰 줄인 결과가 최소 주문금액에 못 미치면 주문 자체가 불가.
        #   (요청 금액은 기준을 넘었어도, 실제 체결 가능 금액이 미달일 수 있다.)
        if self.min_order_amount and result.gross_amount < self.min_order_amount:
            return None, self._reject(
                code, side, qty,
                f"{fund_label}으로는 최소 주문금액({self._fmt(self.min_order_amount)})을 "
                f"채울 수 없습니다 (주문가능 {self._fmt(self.available_cash)}).",
            )

        unit = self._unit()
        # ★수량을 float 그대로 찍지 않는다★ 코인 소수 수량이
        #   '9.998500224966255e-05개' 처럼 지수 표기로 나와 읽을 수 없었다.
        result.reason = (
            f"{fund_label} 범위에서 {self._qty(result.filled_qty)}{unit}만 체결되었습니다."
        )
        result.status = FillStatus.PARTIAL
        result.remaining_qty = qty - result.filled_qty
        return result, None

    def _apply_buy(self, code: str, r: FillResult) -> None:
        h = self.holdings.get(code) or Holding(code=code)

        # ── 숏 청산(환매) ────────────────────────────────────────────────
        # 숏 상태에서의 매수는 새 포지션이 아니라 **되사서 갚는** 것이다.
        # 손익 = (진입가 − 환매가) x 수량 — 롱과 부호가 반대다.
        if h.is_short:
            covering = min(r.filled_qty, abs(h.qty))
            entry_basis = h.avg_price * covering
            realized = entry_basis - r.gross_amount - r.commission - r.tax
            portion = covering / abs(h.qty)
            released = h.margin * portion
            self.cash += released + realized
            self.realized_pnl += realized
            h.margin -= released
            h.qty += covering
            if h.qty >= 0:
                del self.holdings[code]
            self._record(code, "buy", r, realized=realized, closing=True)
            return

        total_qty = h.qty + r.filled_qty

        if self.leverage > 1.0:
            # ★레버리지 계좌★ 명목금액 전액이 아니라 **증거금만** 예수금에서 빠진다.
            # 평균단가는 수수료를 섞지 않은 **순수 진입가** 로 둔다 — 청산은 가격으로
            # 판정하므로, 여기에 수수료를 섞으면 청산가가 실제와 어긋난다.
            margin = r.gross_amount / self.leverage
            self.cash -= margin + r.commission
            h.avg_price = (h.avg_price * h.qty + r.gross_amount) / total_qty
            h.leverage = self.leverage
            h.margin += margin
        else:
            # 현물·주식 — 기존 동작 그대로. 평균단가에 수수료를 포함해 손익과 맞춘다.
            self.cash -= r.net_amount
            h.avg_price = (h.cost + r.net_amount) / total_qty

        h.qty = total_qty
        self.holdings[code] = h
        self._record(code, "buy", r)

    def _apply_sell(self, code: str, r: FillResult) -> None:
        h = self.holdings.get(code)

        # ── 신규 숏 진입 (보유 없음 + 숏 허용) ────────────────────────────
        # 선물의 절반은 숏이다. 하락에 베팅하는 연습이 안 되면 선물 모의투자는
        # 반쪽이다. 롱과 대칭이라 **수량을 음수로** 들고, 손익 식
        # (현재가 − 진입가) x 수량 이 부호까지 알아서 뒤집는다.
        if h is None:
            if not self.short_supported:
                return          # place_order 가 이미 막지만 방어적으로 둔다
            margin = r.gross_amount / self.leverage
            self.cash -= margin + r.commission
            self.holdings[code] = Holding(
                code=code, qty=-r.filled_qty, avg_price=r.avg_price,
                leverage=self.leverage, margin=margin,
            )
            self._record(code, "sell", r, realized=0.0)
            return

        # ── 기존 숏을 더 키우는 경우 ──────────────────────────────────────
        if h.is_short:
            add_margin = r.gross_amount / h.leverage
            self.cash -= add_margin + r.commission
            total = abs(h.qty) + r.filled_qty
            h.avg_price = (h.avg_price * abs(h.qty) + r.gross_amount) / total
            h.qty = -total
            h.margin += add_margin
            self._record(code, "sell", r, realized=0.0)
            return

        # ── 롱 축소/청산 ─────────────────────────────────────────────────
        # 뒤집기는 place_order 가 체결 전에 이미 막는다. 여기 걸리면 그 검증이
        # 뚫린 것이므로, 조용히 넘기지 말고 아무 것도 적용하지 않는다.
        if r.filled_qty > h.qty:
            return

        if h.leverage > 1.0:
            # 청산분 증거금을 돌려주고 손익을 더한다.
            # 손익 = (청산 명목 − 진입 명목) − 수수료 − 세금.
            entry_basis = h.avg_price * r.filled_qty
            realized = r.gross_amount - entry_basis - r.commission - r.tax
            portion = (r.filled_qty / h.qty) if h.qty else 1.0
            released = h.margin * portion
            self.cash += released + realized
            self.realized_pnl += realized
            h.margin -= released
        else:
            cost_basis = h.avg_price * r.filled_qty
            realized = r.net_amount - cost_basis
            self.cash += r.net_amount
            self.realized_pnl += realized

        h.qty -= r.filled_qty
        if h.qty <= 0:
            del self.holdings[code]
        self._record(code, "sell", r, realized=realized, closing=True)

    @staticmethod
    def _is_closing(t: dict) -> bool:
        """이 거래가 포지션을 닫았는가.

        ★옛 기록에는 `closing` 이 없다★ 그때는 side 로 추론하는 수밖에 없는데,
        그 추론이 바로 숏 환매와 강제청산을 빠뜨린 원인이다. 실현손익이 실려
        있으면 청산으로 본다 — side 보다 정확하다.
        """
        if "closing" in t:
            return bool(t["closing"])
        return t.get("side") == "sell" or bool(t.get("realized_pnl"))

    def _qty(self, v: float) -> str:
        """수량 표기 — ★규칙은 `paper_fill.format_qty` 한 벌이다★

        예전에는 이 규칙이 여기에만 있어서, 같은 문장을 만드는 체결 엔진이
        날 float 를 찍어 '3e-05주' 를 내보냈다. 두 벌로 두지 않는다.
        """
        return format_qty(v, self.integer_qty)

    def _unit(self) -> str:
        """수량 단위 — 체결 엔진과 같은 한 벌(`paper_fill.qty_unit`)."""
        return qty_unit(self.integer_qty)

    def _fmt(self, v: float) -> str:
        """계좌 통화로 금액을 적는다 — 체결 엔진과 같은 한 벌(`paper_fill.format_money`)."""
        return format_money(v, self.currency)

    def _bump_stats(self, realized: float, closing: bool) -> None:
        """성과 누적 집계를 갱신한다. 거래내역이 잘려도 이 숫자는 남는다."""
        if self.first_trade_ts is None:
            self.first_trade_ts = _now_iso()
        if not closing:
            return
        self.closed_count += 1
        if realized > 0:
            self.win_count += 1
            self.win_sum += realized
        elif realized < 0:
            self.loss_count += 1
            self.loss_sum += realized

    def _record(self, code: str, side: str, r: FillResult,
                realized: float = 0.0, closing: bool = False) -> None:
        """거래 한 건을 기록한다.

        ★closing 을 side 로 추론하지 않는다★ 예전에는 성과 통계가
        `side == "sell"` 만 청산으로 봤는데, 그러면 **숏 환매(side='buy')와
        강제청산(side='liquidation')이 통째로 빠진다.** 강제청산은 항상 손실이라
        빠지면 승률이 실제보다 좋아 보인다 — 모의가 실전보다 낫게 보이는 지점이다.
        """
        self._bump_stats(realized, closing)
        self.trades.append({
            "order_no": f"P{uuid.uuid4().hex[:8].upper()}",
            "code": code,
            "side": side,
            "qty": r.filled_qty,
            "price": r.avg_price,
            "amount": r.gross_amount,
            "commission": r.commission,
            "tax": r.tax,
            "realized_pnl": round(realized, 2),
            # 이 거래가 포지션을 닫았는가 — 성과 통계의 표본 기준.
            "closing": bool(closing),
            "fill_model": r.model.value if r.model else None,
            "price_source": r.price_source,
            "delayed": r.delayed,
            "ts": _now_iso(),
        })
        if len(self.trades) > MAX_TRADES:
            self.trades = self.trades[-MAX_TRADES:]

    # ── 결과 포맷 ────────────────────────────────────────────────────────
    def _reject(self, code: str, side: str, qty: int, reason: str) -> dict:
        return {
            "ok": False,
            "status": FillStatus.REJECTED.value,
            "code": code,
            "side": side,
            "requested_qty": qty,
            "filled_qty": 0,
            "reason": reason,
        }

    def _as_dict(self, code: str, side: str, qty: int, r: FillResult, applied: bool) -> dict:
        return {
            "ok": r.ok and applied,
            "status": r.status.value,
            "code": code,
            "side": side,
            "requested_qty": qty,
            "filled_qty": r.filled_qty,
            "avg_price": r.avg_price,
            "remaining_qty": r.remaining_qty,
            "amount": r.gross_amount,
            "commission": r.commission,
            "tax": r.tax,
            "net_amount": r.net_amount,
            "fill_model": r.model.value if r.model else None,
            "price_source": r.price_source,
            "delayed": r.delayed,
            "reason": r.reason,
            "order_no": self.trades[-1]["order_no"] if (applied and self.trades) else "",
        }

    # ── 평가 ────────────────────────────────────────────────────────────
    def _cancel_closing_orders(self, code: str, was_short: bool) -> List[dict]:
        """방금 사라진 포지션을 **닫으려고** 걸어둔 예약을 취소한다.

        강제청산은 거래소가 포지션을 대신 닫아 버리는 사건이다. 그 자리에 걸려
        있던 익절·손절 예약은 **닫을 것이 없어진** 주문이고, `match_pending` 은
        (`86766a69` 이후) 이것을 신규 진입으로 둔갑시키지 않으려고 **영원히
        보류**한다. 그래서 청산 뒤에도 예약이 그대로 남고, 지정가에 닿을 때마다

          "지정가에 도달했지만 청산할 롱 포지션이 이미 없어 체결하지 않았습니다.
           … 다시 롱에 진입하면 그대로 체결되고, 필요 없으면 취소해 주세요."

        가 붙는다. 이 문구는 **고객이 자기 손으로 닫았을 때**를 위한 말이라
        청산당한 고객에게는 사실과 다르다 — 자기는 아무것도 닫지 않았는데
        "이미 없다" 는 말을 듣고, 손대지 않은 종목의 예약을 직접 취소해야 한다.
        (돈이 새지는 않는다 — 청산 예약은 잡아둔 예수금이 0 이다.)

        ★신규 진입 예약은 건드리지 않는다★ 같은 종목에 걸어둔 반대 방향 예약
        (롱이 청산됐는데 남아 있는 롱 추가매수, 숏 진입 예약 등)은 포지션이
        없어져도 여전히 고객이 주문한 그대로다. 증거금도 잡고 있다. 청산을
        빌미로 고객 주문을 지우지 않는다.

        Args:
            code: 청산된 종목.
            was_short: 청산된 포지션이 숏이었는가. 닫는 방향이 반대다 —
                숏은 **매수**로 닫고 롱은 **매도**로 닫는다.

        Returns:
            취소된 주문들(사유 포함). 화면이 "예약도 함께 취소됐다" 를 말할 수 있게.
        """
        if not self.pending_orders:
            return []

        closing_side = "buy" if was_short else "sell"
        cancelled, keep = [], []
        for o in self.pending_orders:
            # ★`reduce_only` 가 False 로 적혀 있으면 신규 진입이다 — 남긴다★
            #   키가 아예 없는 옛 주문(플래그 도입 전)은 방향으로 판정한다.
            #   그 시절 주문이 청산 뒤 반대 포지션을 여는 것보다, 취소하고
            #   알리는 쪽이 고객에게 낫다.
            is_closing = (
                o["code"] == code
                and o["side"] == closing_side
                and o.get("reduce_only", True)
            )
            if not is_closing:
                keep.append(o)
                continue
            self.reserved_cash = max(
                0.0, self.reserved_cash - float(o.get("reserved") or 0.0)
            )
            pos = "숏" if was_short else "롱"
            cancelled.append({
                **o,
                "reason": (
                    f"{pos} 포지션이 강제청산되어 이 청산 예약을 함께 취소했습니다 "
                    f"(닫을 포지션이 없습니다)."
                ),
            })
        if not cancelled:
            return []
        self.pending_orders = keep
        return cancelled

    def check_liquidations(self, price_map: Dict[str, float]) -> List[dict]:
        """청산가에 닿은 레버리지 포지션을 **실제로 닫는다**.

        청산가를 계산해 보여주기만 하고 도달해도 그대로 두면, 고객은 이미 증거금이
        다 날아간 자리에서 "아직 살아 있다" 고 착각한 채 연습하게 된다. 실거래에서는
        거래소가 강제로 닫는다 — 모의투자도 같아야 연습이 된다.

        ★증거금은 돌려주지 않는다★ 청산은 증거금을 모두 잃는 사건이다.
        일부만 남는 부분청산은 거래소마다 규칙이 달라 구현하지 않는다(전량 청산).

        ★시세를 못 가져온 종목은 건드리지 않는다★ 값을 모르는데 청산부터 하면
        멀쩡한 포지션이 사라진다(§178).

        Returns:
            청산된 포지션 목록 — 화면이 사용자에게 알릴 수 있도록.
        """
        if self.maintenance_margin_rate <= 0:
            return []

        liquidated: List[dict] = []
        for code, h in list(self.holdings.items()):
            if h.leverage <= 1.0:
                continue
            price = price_map.get(code)
            if not price or price <= 0:
                continue          # 시세 없음 — 판단하지 않는다
            liq = h.liquidation_price(self.maintenance_margin_rate)
            if liq is None:
                continue
            # 롱은 청산가 **아래**로, 숏은 청산가 **위**로 가면 죽는다.
            hit = (price >= liq) if h.is_short else (price <= liq)
            if not hit:
                continue

            lost = h.margin
            was_short = h.is_short
            self.realized_pnl -= lost
            entry = {
                "code": code,
                "qty": h.qty,
                "avg_price": round(h.avg_price, 2),
                "liquidation_price": round(liq, 2),
                "market_price": round(float(price), 2),
                "lost_margin": round(lost, 2),
                "leverage": h.leverage,
                "reason": (
                    f"청산가 {liq:,.2f} 에 도달해 강제청산되었습니다 "
                    f"(진입 {h.avg_price:,.2f}, {h.leverage:g}배). 증거금 전액 손실."
                ),
            }
            self.trades.append({
                "order_no": f"L{uuid.uuid4().hex[:8].upper()}",
                "code": code, "side": "liquidation",
                "qty": h.qty, "price": round(float(price), 2),
                "commission": 0.0, "tax": 0.0,
                "realized_pnl": round(-lost, 2),
                # 강제청산도 포지션을 닫은 거래다 — 손실만 통계에서 빼면 안 된다.
                "closing": True,
                "fill_model": "liquidation",
                "price_source": "market", "delayed": False,
                "ts": _now_iso(),
            })
            del self.holdings[code]
            self._bump_stats(-lost, True)
            # ★청산은 그 포지션의 청산 예약까지 함께 끝낸다★ 닫을 것이 없어진
            #   익절·손절 예약을 그대로 두면 화면에 영영 남는다(아래 참고).
            cancelled = self._cancel_closing_orders(code, was_short)
            if cancelled:
                entry["cancelled_orders"] = cancelled
                entry["reason"] += (
                    f" 이 포지션에 걸려 있던 청산 예약 {len(cancelled)}건도 함께 취소했습니다."
                )
            liquidated.append(entry)

        if len(self.trades) > MAX_TRADES:
            self.trades = self.trades[-MAX_TRADES:]
        return liquidated

    def valuation(self, price_map: Dict[str, float]) -> dict:
        """실시세로 계좌를 평가한다.

        Args:
            price_map: {종목코드: 현재가}. **조회된 종목만** 담겨 있어야 한다.

        ★현재가가 없는 종목은 평가하지 않는다.★ 평균단가를 현재가처럼 써서
        손익 0 으로 보여주는 것도 거짓이다. 그런 종목은
        `valuation_available=False` 로 표시하고, 계좌 요약은 `partial=True` 가 된다.
        """
        rows = []
        valued_stock_value = 0.0
        valued_cost = 0.0
        unpriced: List[str] = []

        for code, h in self.holdings.items():
            price = price_map.get(code)
            if not price or price <= 0:
                unpriced.append(code)
                rows.append({
                    "code": code,
                    "qty": h.qty,
                    "avg_price": round(h.avg_price, 2),
                    "cur_price": None,
                    "eval_amount": None,
                    "pnl": None,
                    "pnl_rate": None,
                    "leverage": h.leverage,
                    "margin": round(h.margin, 2) if h.leverage > 1.0 else None,
                    "liquidation_price": None,
                    "liquidation_gap_pct": None,
                    "valuation_available": False,
                    "reason": "현재가를 가져오지 못했습니다.",
                })
                continue
            # ★레버리지 포지션의 자산 기여는 '명목' 이 아니라 '증거금 + 평가손익' 이다★
            # 현금에서 나간 것은 증거금뿐인데 명목 전액을 자산에 더하면 총자산이
            # 명목−증거금 만큼 부풀려진다. 3배 계좌에서 7,700 명목이면 5,133 이
            # 허공에서 생긴다 — 고객이 자기 자산을 실제의 1.7배로 보게 된다(§178).
            #
            # 평가손익은 (현재가 − 진입가) × 수량 이다. 수량이 음수(숏)면 부호가
            # 자연히 뒤집혀 하락에서 이익이 난다 — 롱·숏이 같은 식으로 처리된다.
            pnl = (float(price) - h.avg_price) * h.qty
            if h.leverage > 1.0:
                eval_amt = h.margin + pnl        # 이 포지션이 계좌에 기여하는 값
                basis = h.margin                 # 수익률 분모도 증거금 기준
            else:
                eval_amt = float(price) * h.qty
                basis = h.cost
            valued_stock_value += eval_amt
            valued_cost += basis
            # ★레버리지 포지션은 청산가를 반드시 함께 준다★ 3배면 진입가 대비
            # 약 33%, 10배면 약 10%만 빠져도 증거금이 사라진다. 배율만 보여주고
            # 청산가를 숨기면 고객은 자기가 어디서 죽는지 모른 채 들어간다.
            liq = h.liquidation_price(self.maintenance_margin_rate)
            # ★청산까지 남은 여유는 롱·숏이 서로 반대 방향이다★ 롱은 청산가가
            # 진입가 **아래**에 있으니 (현재가 − 청산가) 가 여유고, 숏은 **위**에
            # 있으니 (청산가 − 현재가) 가 여유다. 롱 식 하나로만 재면 숏은
            # 멀쩡할수록 크게 **음수**가 되어, 화면이 "이미 청산 구간" 으로 읽는다
            # — 갓 진입해 33% 여유가 있는 숏이 0.5% 남은 숏과 같은 빨간색이 된다.
            # 부호의 뜻을 롱·숏에서 하나로 통일한다: 양수면 남은 여유(%),
            # 음수면 청산가를 이미 지나쳤다.
            liq_gap = None
            if liq and price:
                room = (liq - float(price)) if h.is_short else (float(price) - liq)
                liq_gap = round(room / float(price) * 100, 2)
            rows.append({
                "code": code,
                "qty": h.qty,
                "avg_price": round(h.avg_price, 2),
                "cur_price": round(float(price), 2),
                "eval_amount": round(eval_amt, 2),
                "leverage": h.leverage,
                "margin": round(h.margin, 2) if h.leverage > 1.0 else None,
                "liquidation_price": round(liq, 2) if liq else None,
                #: 청산까지 남은 여유(%). 롱은 내려갈 여유, 숏은 올라갈 여유다.
                #: 음수면 청산가를 이미 지나쳤다 — 롱·숏 모두 같은 뜻이다.
                "liquidation_gap_pct": liq_gap,
                "pnl": round(pnl, 2),
                "pnl_rate": round(pnl / basis * 100, 2) if basis else 0.0,
                "valuation_available": True,
                "reason": "",
            })

        partial = bool(unpriced)
        unrealized = valued_stock_value - valued_cost
        return {
            "cash": round(self.cash, 2),
            # 대기 매수 주문이 잡아둔 금액은 쓸 수 없다 — 화면이 구분해 보여준다.
            "available_cash": round(self.available_cash, 2),
            "reserved_cash": round(self.reserved_cash, 2),
            "pending_orders": list(self.pending_orders),
            "seed_cash": round(self.seed_cash, 2),
            "stock_value": round(valued_stock_value, 2),
            "total_asset": round(self.cash + valued_stock_value, 2),
            "unrealized_pnl": round(unrealized, 2),
            "unrealized_pnl_rate": (
                round(unrealized / valued_cost * 100, 2) if valued_cost else 0.0
            ),
            "realized_pnl": round(self.realized_pnl, 2),
            "holdings": rows,
            # ★평가 못 한 종목이 있으면 총자산을 단정하지 않는다★
            "partial": partial,
            "unpriced_codes": unpriced,
            "notice": (
                f"현재가를 가져오지 못한 {len(unpriced)}종목은 평가에서 제외했습니다 "
                f"— 총자산은 실제와 다를 수 있습니다."
                if partial else ""
            ),
        }

    def record_equity(self, valuation: dict) -> None:
        """총자산 시계열에 한 점을 남긴다.

        ★조회 시점 기록★ 별도 스케줄러가 없으므로 사용자가 화면을 열 때마다
        쌓인다. 따라서 점 간격이 일정하지 않다 — 그래프는 이를 시간축으로
        그대로 그려야 하며, 균등 간격인 척 보간해선 안 된다.
        같은 분(minute) 안에서는 마지막 값만 남겨 과도한 증식을 막는다.
        """
        point = {
            "ts": _now_iso(),
            "total_asset": valuation["total_asset"],
            "cash": valuation["cash"],
            "stock_value": valuation["stock_value"],
            # 이 시점 평가에서 빠진 종목이 있었는지 — 나중에 그래프가 밝힐 수 있게.
            "partial": valuation["partial"],
        }
        if self.equity_curve and self.equity_curve[-1]["ts"][:16] == point["ts"][:16]:
            self.equity_curve[-1] = point
        else:
            self.equity_curve.append(point)
        if len(self.equity_curve) > MAX_EQUITY_POINTS:
            self.equity_curve = self.equity_curve[-MAX_EQUITY_POINTS:]

    def performance(self) -> dict:
        """실현 손익 기반 성과 통계.

        ★§178 — 여기서 조심해야 하는 것★
          · **청산된 매도만** 집계한다. 아직 들고 있는 종목의 평가손익은
            확정이 아니므로 승률에 넣지 않는다(그 사실을 응답에 명시한다).
          · 표본이 적으면 승률이 무의미하다 — 1건 이기고 "승률 100%" 라고
            보여주면 거짓말에 가깝다. `reliable` 로 구분해 화면이 단정하지
            않게 한다.
          · 최대낙폭(MDD)은 평가가 온전했던 시점만으로 계산한다. 일부 종목이
            빠진 시점을 섞으면 없는 낙폭이 생긴다.
        """
        # ★잘린 목록이 아니라 누적 집계를 쓴다★ trades 는 500건에서 잘린다.
        #   거기서 세면 실현손익률(전체 기준)과 승률(최근 500건 기준)이 한 화면에서
        #   섞인다. 그리고 청산 판정은 `closing` 으로 한다 — side 로 추론하면
        #   숏 환매(buy)와 강제청산(liquidation)이 빠져 승률이 좋아 보인다.
        n_closed = self.closed_count
        n_wins = self.win_count
        n_losses = self.loss_count
        avg_win = (self.win_sum / n_wins) if n_wins else 0.0
        avg_loss = (self.loss_sum / n_losses) if n_losses else 0.0

        # MDD — 평가가 온전했던 점만 사용
        clean = [p["total_asset"] for p in self.equity_curve if not p.get("partial")]
        mdd = 0.0
        peak = None
        for v in clean:
            peak = v if peak is None else max(peak, v)
            if peak > 0:
                mdd = min(mdd, (v - peak) / peak * 100.0)

        # ── 수익률·기간 ────────────────────────────────────────────────
        # 금액만 보여주면 계좌 크기가 다른 자산군끼리 비교가 안 된다.
        # 원화 1천만 계좌의 +10만원과 달러 7천 계좌의 +100달러 중 어느 쪽이
        # 나은지 금액으로는 알 수 없다 — 시드 대비 %로 줘야 비교가 된다.
        realized_rate = (
            round(self.realized_pnl / self.seed_cash * 100.0, 2)
            if self.seed_cash else None
        )

        # 연습 기간 — 첫 거래부터 며칠째인지. "3일 해보고 승률 70%" 와
        # "3개월 해보고 승률 55%" 는 전혀 다른 이야기다.
        days = None
        # ★잘린 목록의 첫 거래가 아니다★ trades[0] 은 500건에서 잘린 뒤의 첫 거래라
        #   오래 연습한 사람의 '연습 기간' 이 실제보다 짧게 나왔다.
        first_ts = self.first_trade_ts or (self.trades[0].get("ts") if self.trades else None)
        if first_ts:
            try:
                started = datetime.fromisoformat(str(first_ts))
                if started.tzinfo is None:
                    started = started.replace(tzinfo=timezone.utc)
                days = max(1, (datetime.now(timezone.utc) - started).days + 1)
            except (TypeError, ValueError):
                days = None

        # ── 최근 추세 ──────────────────────────────────────────────────
        # 전체 승률만 보면 나아지고 있는지 나빠지고 있는지 알 수 없다.
        # 최근 절반과 전체를 나란히 준다 — 해석은 고객이 한다(§178, 조언 아님).
        # ★추세만은 남아 있는 거래내역에서 센다★ 누적 집계로는 '최근' 을 알 수
        #   없다(합계만 있고 순서가 없다). 보관 중인 목록에서 세되, 그것이 전체가
        #   아닐 수 있음을 응답에 밝힌다.
        kept = [t for t in self.trades if self._is_closing(t)]
        recent_win_rate = None
        if len(kept) >= MIN_TRADES_FOR_STATS:
            half = kept[len(kept) // 2:]
            recent_wins = sum(1 for t in half if t["realized_pnl"] > 0)
            recent_win_rate = round(recent_wins / len(half) * 100.0, 2)

        return {
            "closed_trades": n_closed,
            "wins": n_wins,
            "losses": n_losses,
            "realized_pnl_rate": realized_rate,
            "days_active": days,
            #: 최근 절반의 승률. 표본이 부족하면 None — 추세를 지어내지 않는다.
            "recent_win_rate": recent_win_rate,
            "win_rate": round(n_wins / n_closed * 100.0, 2) if n_closed else None,
            "avg_win": round(avg_win, 2),
            "avg_loss": round(avg_loss, 2),
            "profit_factor": (
                round(abs(self.win_sum / self.loss_sum), 2)
                if n_losses and self.loss_sum else None
            ),
            "realized_pnl": round(self.realized_pnl, 2),
            "max_drawdown_pct": round(mdd, 2) if clean else None,
            "equity_points": len(self.equity_curve),
            # ★MDD 는 '우리가 본 최저점' 이다★ 총자산 시계열은 사용자가 화면을 열
            #   때(그리고 예약주문 루프가 돌 때) 기록된다. 하루에 두 번만 열어 본
            #   사람은 그 사이의 더 깊은 하락이 기록되지 않아 **MDD 가 실제보다
            #   작게** 나온다. 실전보다 좋아 보이는 방향이라 반드시 밝힌다(§178).
            "mdd_sampled": True,
            # ★한 문장으로 합친다★ 클라이언트가 조건별로 문구를 조립하게 두면
            #   화면마다 말이 갈리고, 백엔드 설명이 바뀌어도 옛말이 남는다.
            #   시계열 잘림도 같은 한계라 여기서 함께 적는다.
            "notice_mdd": (
                ("최대낙폭은 화면을 연 시점의 총자산으로만 계산합니다 — "
                 "그 사이 더 깊은 하락이 있었어도 잡히지 않습니다."
                 + (" 오래된 구간은 기록 상한을 넘어 빠져 있습니다."
                    if len(self.equity_curve) >= MAX_EQUITY_POINTS else ""))
                if clean else
                "총자산 기록이 없어 최대낙폭을 계산하지 못했습니다."
            ),
            # 시계열도 상한(1000점)에서 잘린다 — 그 이전 구간의 낙폭은 빠진다.
            # (문구는 notice_mdd 에 포함되므로 화면이 따로 조립할 필요가 없다.)
            "equity_truncated": len(self.equity_curve) >= MAX_EQUITY_POINTS,
            # ★표본이 적으면 단정하지 않는다★
            "reliable": n_closed >= MIN_TRADES_FOR_STATS,
            "notice": (
                ""
                if n_closed >= MIN_TRADES_FOR_STATS
                else f"청산 {n_closed}건 — {MIN_TRADES_FOR_STATS}건 이상 쌓여야 "
                     f"승률·손익비를 의미 있게 볼 수 있습니다."
            ),
            # ★거래내역은 잘려도 통계는 전체다★ 화면이 '내역 N건인데 청산 M건?'
            #   으로 어긋나 보이지 않도록 보관 건수를 함께 밝힌다.
            "trades_kept": len(self.trades),
            "history_truncated": len(self.trades) >= MAX_TRADES,
            "excludes_open_positions": True,
            "notice_open": "보유 중인 종목의 평가손익은 확정이 아니므로 승률 계산에서 제외했습니다.",
        }

    # ── 직렬화 ──────────────────────────────────────────────────────────
    def to_dict(self) -> dict:
        return {
            "cash": self.cash,
            "seed_cash": self.seed_cash,
            "realized_pnl": self.realized_pnl,
            "reserved_cash": self.reserved_cash,
            "pending_orders": self.pending_orders,
            "equity_curve": self.equity_curve[-MAX_EQUITY_POINTS:],
            "holdings": {
                c: (
                    {"code": h.code, "qty": h.qty, "avg_price": h.avg_price}
                    if h.leverage <= 1.0 else
                    # 레버리지 포지션만 추가 필드를 쓴다 — 현물·주식 계좌의 저장
                    # 형식은 그대로 두어 기존 데이터와 어긋나지 않게 한다.
                    {"code": h.code, "qty": h.qty, "avg_price": h.avg_price,
                     "leverage": h.leverage, "margin": h.margin}
                )
                for c, h in self.holdings.items()
            },
            "trades": self.trades[-MAX_TRADES:],
            # ★거래내역이 잘려도 살아남아야 하는 집계★ 저장하지 않으면 다음 조회에
            #   다시 잘린 목록에서 세게 되어 원래 문제로 돌아간다.
            "stats": {
                "closed": self.closed_count,
                "wins": self.win_count,
                "losses": self.loss_count,
                "win_sum": round(self.win_sum, 4),
                "loss_sum": round(self.loss_sum, 4),
                "first_trade_ts": self.first_trade_ts,
            },
        }

    def _backfill_stats(self) -> None:
        """옛 계좌 — 저장된 집계가 없으면 남아 있는 거래내역에서 복원한다.

        ★잘려 나간 것은 되살릴 수 없다★ 500건에서 잘린 계좌는 이 값이 실제보다
        작다. 그 사실을 감추지 않기 위해 `history_truncated` 를 함께 내보낸다.
        복원 시점부터는 정확하다.
        """
        self.closed_count = self.win_count = self.loss_count = 0
        self.win_sum = self.loss_sum = 0.0
        self.first_trade_ts = None
        for t in self.trades:
            if self.first_trade_ts is None:
                self.first_trade_ts = t.get("ts")
            if not self._is_closing(t):
                continue
            pnl = float(t.get("realized_pnl") or 0.0)
            self.closed_count += 1
            if pnl > 0:
                self.win_count += 1
                self.win_sum += pnl
            elif pnl < 0:
                self.loss_count += 1
                self.loss_sum += pnl

    @classmethod
    def from_dict(cls, data: Optional[dict]) -> "PaperAccount":
        acc = cls()
        if not isinstance(data, dict):
            return acc
        try:
            acc.cash = float(data.get("cash", DEFAULT_SEED_CASH))
            acc.seed_cash = float(data.get("seed_cash", DEFAULT_SEED_CASH))
            acc.realized_pnl = float(data.get("realized_pnl", 0.0))
            acc.reserved_cash = float(data.get("reserved_cash", 0.0))
        except (TypeError, ValueError):
            return cls()
        st = data.get("stats")
        if isinstance(st, dict):
            try:
                acc.closed_count = int(st.get("closed") or 0)
                acc.win_count = int(st.get("wins") or 0)
                acc.loss_count = int(st.get("losses") or 0)
                acc.win_sum = float(st.get("win_sum") or 0.0)
                acc.loss_sum = float(st.get("loss_sum") or 0.0)
                acc.first_trade_ts = st.get("first_trade_ts") or None
            except (TypeError, ValueError):
                acc.closed_count = acc.win_count = acc.loss_count = 0
                acc.win_sum = acc.loss_sum = 0.0
                acc.first_trade_ts = None
        acc._needs_stats_backfill = not isinstance(st, dict)

        pending = data.get("pending_orders")
        if isinstance(pending, list):
            # 형태가 깨진 항목은 버린다 — 잘못된 대기 주문이 잔고를 먹으면 안 된다.
            acc.pending_orders = [
                o for o in pending
                if isinstance(o, dict) and o.get("code") and o.get("qty")
            ]
        # 대기 주문이 하나도 없는데 예약금만 남아 있으면 정합성이 깨진 상태다 → 해제.
        if not acc.pending_orders:
            acc.reserved_cash = 0.0
        for code, h in (data.get("holdings") or {}).items():
            try:
                # ★float 로 복원한다★ 예전에는 int() 로 잘라, 코인 보유(0.001 BTC)가
                #   저장 후 복원 시 0 이 되어 **보유 종목이 통째로 사라졌다.**
                #   (매수로 현금은 빠졌는데 코인은 없는 상태가 됐다.)
                qty = float(h.get("qty", 0))
                avg = float(h.get("avg_price", 0.0))
            except (TypeError, ValueError, AttributeError):
                continue
            # ★음수 수량(숏)도 복원한다★ 예전에는 `qty > 0` 이라 **선물 숏
            #   포지션이 저장은 되고 복원은 되지 않았다.** 숏은 `h.qty = -total`
            #   로 담기는데(`is_short` = 수량이 음수), 복원에서 걸러지니
            #   증거금은 예수금에서 빠진 채 포지션만 사라졌다 — 고객은 청산할
            #   자리도 없이 돈만 없어진다. 총자산도 강제청산 판정도 함께 어긋난다.
            #   (실측 2026-08-27: 7,000 달러 선물 계좌에서 ETH/USDT 1개 숏 진입 →
            #    저장 직후 재조회에서 보유 0건 · 예수금은 5,998.5 그대로.)
            #   수량 0 만 보유가 아니다.
            if qty != 0:
                acc.holdings[code] = Holding(
                    code=code, qty=qty, avg_price=avg,
                    # 예전 데이터에는 없다 — 없으면 현물(1배)로 본다.
                    leverage=float(h.get("leverage") or 1.0),
                    margin=float(h.get("margin") or 0.0),
                )
        trades = data.get("trades")
        if isinstance(trades, list):
            acc.trades = trades[-MAX_TRADES:]
        curve = data.get("equity_curve")
        if isinstance(curve, list):
            acc.equity_curve = [
                p for p in curve[-MAX_EQUITY_POINTS:]
                if isinstance(p, dict) and "total_asset" in p and "ts" in p
            ]
        # 저장된 집계가 없는 옛 계좌만 거래내역에서 복원한다(거래내역 복원 뒤여야 한다).
        if getattr(acc, "_needs_stats_backfill", False):
            acc._backfill_stats()
        return acc

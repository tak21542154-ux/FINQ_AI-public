from pydantic import BaseModel
from typing import Optional, List, Any, Dict
from datetime import datetime


# ── Auth ──────────────────────────────────────────────
class UserRegister(BaseModel):
    username: str
    email: str
    password: str
    full_name: Optional[str] = None


class UserLogin(BaseModel):
    username: str
    password: str


class UserOut(BaseModel):
    id: int
    username: str
    email: str
    full_name: Optional[str]
    is_active: bool
    is_admin: bool
    created_at: datetime

    class Config:
        from_attributes = True


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    user_id: int
    username: str
    user: Optional[UserOut] = None  # admin/web에서 is_admin 등 사용


class RefreshRequest(BaseModel):
    refresh_token: str


# ── Account ───────────────────────────────────────────
class AccountSummary(BaseModel):
    account_number: str
    total_assets: float
    cash_balance: float
    invested_amount: float
    total_profit: float
    total_profit_rate: float
    daily_profit: float
    daily_profit_rate: float


class HoldingItem(BaseModel):
    stock_code: str
    stock_name: str
    #: 보유 수량. ★소수를 받는다(조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ¹‴, 2026-09-05)★
    #: 종전 `int` 는 broker 가 준 `0.5`(0.5 BTC)를 **0** 으로 깎았고, 라우트가
    #: `qty <= 0` 으로 그 줄을 **버려서** 코인 보유가 화면에서 통째로 사라졌다.
    #: 체결 내역이 같은 병으로 「0」 을 찍던 것(조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ)보다 나쁘다 —
    #: 고객은 자기 보유가 없어진 줄 안다.
    #: DB 쪽(`Holding.quantity`)은 여전히 `Integer` 라 정수로 들어온다 —
    #: 이 칸이 `float` 여도 그 줄의 값·자릿수는 한 자도 바뀌지 않는다.
    quantity: float
    avg_price: float
    current_price: float
    eval_amount: float
    profit: float
    profit_rate: float

    #: 이 보유 중 **지금 주문을 낼 수 있는 수량**(조각 ㋿¹⁹³′ᵃ³‴, 2026-09-05).
    #: `quantity` 는 총 보유라, 미체결 매도가 걸려 있으면 그만큼은 팔 수 없다.
    #: broker 가 그 칸을 실제로 준 줄에만 값이 있고, 안 주면 `None` 이다 —
    #: `quantity` 로 대신 채우면 「전량 팔 수 있다」는 거짓이 된다(§178).
    #: DB 누적 장부(`Holding`)에는 이 칸이 아예 없으므로 그 줄은 언제나 `None`.
    orderable_quantity: Optional[float] = None

    # v18 (2026-08-27) — 이 보유가 **어느 계좌의 것인지** 밝힌다.
    #   `/api/account/holdings` 는 (1) 계좌 체결 누적(DB Holding) 과
    #   (2) 가동중 인스턴스 broker 보유를 **한 목록으로 합쳐** 돌려준다.
    #   인스턴스는 모의(`is_mock=True`)일 수도 실계좌일 수도 있는데 지금까지
    #   그 표시가 없어, 고객 화면에서 **모의 인스턴스 보유와 실제 돈이 들어간
    #   보유가 구분 없이 한 줄씩** 놓였다. 같은 종목을 두 인스턴스에서 들고
    #   있으면 이유 없이 두 줄이 되기도 한다.
    #   ★모르는 것은 모른다고 둔다(§178)★ DB 누적분은 어느 인스턴스에서 난
    #   체결인지 기록이 없으므로 `is_mock=None` 이다 — 실계좌라고 단정하지 않는다.
    source: str = "account"          # "account"(계좌 체결 누적) | "instance"
    instance_id: Optional[int] = None
    instance_name: Optional[str] = None
    is_mock: Optional[bool] = None   # None = 알 수 없음(단정하지 않는다)

    #: 이 보유의 **자산군**. 수량 칸의 단위(`주`·`개`·`계약`)가 여기서 갈린다
    #: (조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ¹‴). 값은 `TradingInstance.asset_class` 그대로 —
    #: `'stock'|'us_stock'|'crypto'|'spot'|'futures'|'kr_futures'|'kr_options'`.
    #: ★모르면 `None` 이다(§178)★ DB 장부(`Holding`)에는 이 컬럼이 **0개**다
    #: (`models.py:88~103` 전수). 그 줄을 `'stock'` 으로 채우면 코인 보유에 「주」가
    #: 붙던 그 거짓이 서버 쪽에서 되살아난다 — 그 줄을 쌓는 `order_engine.
    #: _apply_fill_to_holding` 는 자산군을 보지 않고(`broker_registry` 로 어떤
    #: 어댑터든 들어온다) `fill_qty: float` 를 그대로 받는다. 화면은 `None` 인 줄에
    #: 단위를 붙이지 않는다.
    #: ★`stock_code` 로 추론하지 않는다★ `ExecutedOrder.asset_class` 와 같은 판정이다.
    asset_class: Optional[str] = None

    #: 이 보유의 **진입 방향**(조각 ㋿¹⁹³′ᵃ³‴¹ᵇ¹, 2026-09-05).
    #: `'long'`(매수 진입) | `'short'`(매도 진입) | `None`(모른다).
    #: ★왜 칸이 필요한가★ 선물옵션은 **매도로도 신규 진입**한다
    #: (`kis_derivatives_broker._build_order_payload` — `SLL_BUY_DVSN_CD` 01 매도).
    #: 방향 없이 그 줄을 목록에 세우면 **숏 포지션이 롱처럼** 보인다 — 값이 반대로
    #: 움직이는 보유를 반대로 읽는 것이라, 줄이 통째로 없는 것보다 나쁘다.
    #: 그래서 이 칸이 생기기 전까지 그 어댑터의 보유는 라우트에서 버려지고 있었다.
    #: ★말은 새로 짓지 않았다★ `'long'`/`'short'` 는 `engine/futures_strategy_engine.py`
    #: (`PositionSide.LONG`/`SHORT`)가 이미 쓰는 그대로다.
    #: ★모르면 `None` 이다(§178)★ 주식·코인 현물 보유는 방향이라는 개념이 없고,
    #: DB 누적 장부(`Holding`)에도 이 컬럼이 0개다. `'long'` 으로 채우면 없는 사실을
    #: 만드는 셈이라 그대로 비운다 — 화면은 `None` 인 줄에 방향을 안 적는다.
    position_side: Optional[str] = None

    class Config:
        from_attributes = True


class ExecutedOrder(BaseModel):
    order_number: str
    stock_code: str
    stock_name: str
    order_type: str
    executed_price: Optional[float]
    #: ★소수 수량 자산군은 정수로 깎으면 거짓이 된다(조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ)★
    #: 종전 `int` 는 코인·선물 체결(`paper_account` 실측 「10개 주문 → 6.99451991개
    #: 체결」)을 **6** 으로, 0.5 를 **0** 으로 깎아 내보냈다. 0 은 '체결되지 않았다'
    #: 는 없는 사실이라 고객이 같은 주문을 한 번 더 낸다. 이 저장소는 같은 병을
    #: 이미 한 번 앓았다 — `scripts/check_qty_text_parity.py` 머리글의
    #: 「'0.0001 BTC' 를 '0주' 로 찍었다」가 그것이다.
    #: DB 쪽(`Order.executed_quantity`)은 여전히 `Integer` 라 정수로 들어온다 —
    #: 이 칸이 `float` 여도 그 줄의 값·자릿수는 한 자도 바뀌지 않는다.
    executed_quantity: float
    #: 고객이 **낸** 주문 수량. `executed_quantity` 는 그중 실제로 체결된 수량이라,
    #: 부분체결 줄은 이 둘의 차이가 곧 **안 나간 수량**이다(조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³).
    #: ★모르면 `None` 이다(§178)★ DB `Order.order_quantity` 는 이미 있었고,
    #: broker 장부 쪽은 어댑터가 적어 둔 줄에만 있다. 없는 줄에 0 을 채우면
    #: '주문 0주' 라는 없는 사실이 되고, 화면이 그 차이로 잔량을 만들어 낸다.
    #: 옆 칸과 **함께** 소수를 받는다(조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ) — 한쪽만 열면
    #: '체결 0.5 · 주문 0' 처럼 체결보다 작은 주문이 나온다.
    order_quantity: Optional[float] = None
    #: 이 줄의 **자산군**. 수량 칸의 단위(`주`·`개`·`계약`)가 여기서 갈린다
    #: (조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ¹). 값은 `TradingInstance.asset_class` 그대로 —
    #: `'stock'|'us_stock'|'crypto'|'spot'|'futures'|'kr_futures'|'kr_options'`.
    #: ★모르면 `None` 이다(§178)★ DB 장부(`Order`)에는 이 컬럼이 **없다**
    #: (`models.py:106~121`). 없는 줄을 `'stock'` 으로 채우면 코인 체결에 「주」가
    #: 붙던 그 거짓이 이번엔 서버 쪽에서 되살아난다. 화면은 `None` 인 줄에
    #: 단위를 붙이지 않는다.
    #: ★`stock_code` 로 추론하지 않는다★ 그 칸에는 `005930`·`KRW-BTC`·`AAPL` 이
    #: 섞여 들어온다 — 모양으로 가르는 규칙은 새 코드 체계 하나에 무너진다.
    asset_class: Optional[str] = None
    #: 이 체결이 **어느 계좌의 것인가**(조각 ⓐ-3ᵖ³⁸).
    #: 체결 내역은 DB 장부(`Order`)와 가동 중 인스턴스 broker 장부를 **합친** 표다.
    #: 그런데 출처 칸이 없어서, 모의 인스턴스가 낸 체결과 실제 돈이 나간 체결이
    #: 고객 화면에 구분 없이 나란히 놓였다 — 바로 옆 탭(잔고)은 v18 부터 이 넷을
    #: 이미 내고 있었다(`HoldingItem.source`). 값은 한 칸도 바뀌지 않고 출처만 붙는다.
    #: ★`is_mock=None` 은 «모른다» 다(§178)★ DB 장부 줄은 어느 인스턴스의 체결인지
    #: 기록이 없다(`models.Order` 에 컬럼이 0개다) — 실계좌라고 단정하지 않는다.
    source: str = "account"          # "account"(계좌 장부) | "instance"
    instance_id: Optional[int] = None
    instance_name: Optional[str] = None
    is_mock: Optional[bool] = None   # None = 알 수 없음(단정하지 않는다)
    status: str
    created_at: datetime
    executed_at: Optional[datetime]

    class Config:
        from_attributes = True


class PendingOrder(BaseModel):
    order_number: str
    stock_code: str
    stock_name: str
    order_type: str
    order_price: float
    order_quantity: int
    executed_quantity: int
    status: str
    created_at: datetime

    class Config:
        from_attributes = True


class ProfitRecord(BaseModel):
    date: str
    profit: float
    profit_rate: float
    cumulative: float
    # 그 날 외화(미국주식·선물) 실현손익을 원화로 환산했을 때의 적용 환율.
    # 환산이 없던 날은 None — 화면은 환율 문구를 붙이지 않는다(일일 다이제스트와 같은 규칙).
    fx_usd_krw: Optional[float] = None
    # 그 환율이 어디서 온 값인가 — 'env' | 'live' | 'cache' | 'fallback'.
    # ★'fallback' 은 시세가 아니라 하드코딩 상수다★ 창 고지는 그때 환율 숫자를
    # 말하면 안 된다(§178). `LifetimeRealized.fx_source` 와 같은 어휘다.
    fx_source: Optional[str] = None
    # 그 날 청산 건수. ★`profit == 0` 은 「청산이 없었다」가 아니다★ 본전 청산이나
    # `realized_pnl` 이 아직 NULL 인 행은 금액 0 으로 접히지만 청산은 일어났다 —
    # 화면이 금액만 보고 「청산이 없습니다」라고 적으면 거짓이다(§178).
    # `LifetimeRealized.exit_count` 와 같은 어휘이고 `paper_exit_count` 를 포함한다.
    # ★구버전 백엔드는 이 값을 안 준다(None)★ — 화면은 그때 종전 판정으로 돌아간다.
    exit_count: Optional[int] = None
    # 그 날 실현손익 중 «모의투자(연습) 계좌» 몫과 그 청산 건수.
    # ★`profit` 에서 빼지 않았다★ — 갈라 적기만 한다(빼면 그 청산이 화면에서 사라진다).
    # 계좌를 가르지 못했으면 둘 다 None — 「0건」 과 「못 갈랐다」 는 다른 말이다(§178).
    # `LifetimeRealized.paper_realized`·`paper_exit_count` 와 같은 어휘다.
    paper_profit: Optional[float] = None
    paper_exit_count: Optional[int] = None
    # 그 날 `profit` 에 섞인 ★증권사가 체결을 아직 확인해 주지 않은 청산★ 건수.
    # ★`profit` 에서 빠져 있지 않다 — 그 안에 들어 있다★(`paper_profit` 과 같은 규약)
    # 확정되면 그 날 막대의 높이가 바뀔 수 있다. 화면은 `unconfirmed_notice` 를
    # **글자 그대로** 그린다 — 건수를 보고 화면이 문장을 지으면 전 기간 카드
    # (`LifetimeRealized.realized_notice`)·폰 「통합 포트폴리오」·텔레그램 `/잔고`·
    # `/수익`·AI 코파일럿과 갈린다. 0건인 날은 `unconfirmed_notice` 가 **0글자**다.
    # ★구버전 백엔드는 둘 다 안 준다(None/없음)★ — 화면은 그때 아무 말도 하지 않는다.
    unconfirmed_exits: Optional[int] = None
    unconfirmed_notice: str = ""
    # 그 **창 전체**(최근 N일)·**이번달**(그 달 1일~오늘) 합계에 섞인 같은 건수와
    # 그 사실을 적은 문장. ★창의 모든 레코드에 같은 값이 실린다★ — 이 응답은 평면
    # 배열이라 ⟪창 수준의 칸⟫ 을 둘 봉투가 없고, 봉투로 바꾸면 이미 배포된 PC·폰이
    # 수익현황을 통째로 못 읽는다. 화면은 자리와 무관하게 한 칸만 읽으면 된다.
    # 문장은 `unconfirmed_notice` 와 **같은 한 벌**이 짓는다(새 어휘 0단어).
    # ★구버전 백엔드는 이 넷을 안 준다★ — 화면은 그때 아무 말도 하지 않는다.
    window_unconfirmed_exits: Optional[int] = None
    window_unconfirmed_notice: str = ""
    month_unconfirmed_exits: Optional[int] = None
    month_unconfirmed_notice: str = ""


class LifetimeRealized(BaseModel):
    """전 기간 누적 실현손익(원화). `GET /api/account/profit/lifetime`.

    `ProfitRecord.cumulative` 는 **받은 창 안의 누계**라 전 기간이 아니다 —
    그래서 이 응답이 따로 있다. 집계 범위는 예약매매 청산분만이고,
    화면은 그 범위를 반드시 함께 밝혀야 한다.
    """
    realized: float
    exit_count: int
    # 위 합계 중 **모의투자 계좌**(`TradingInstance.is_mock`)에서 난 몫.
    # ★합계에서 빠져 있지 않다 — 그 안에 들어 있다★ 모의투자도 고객이 한 일이라
    # 빼면 화면에서 사라진다. 화면은 이 값으로 「그중 연습분이 얼마인가」를 밝힌다.
    # ★None 은 0건이 아니다★ 계좌 표를 못 읽어 **가르지 못한** 경우다 — 그때
    # 화면은 종전과 같이 아무 말도 하지 않는다(§178).
    paper_realized: Optional[float] = None
    paper_exit_count: Optional[int] = None
    # 청산 시각이 기록된 건들의 처음/마지막 날(KST). 그런 건이 없으면 None.
    first_exit_date: Optional[str] = None
    last_exit_date: Optional[str] = None
    # 청산 시각이 없어 위 구간 밖에 있는 건수. 합계에는 **포함**돼 있다.
    undated_count: int = 0
    # 위 합계에 섞인 ★증권사가 체결을 아직 확인해 주지 않은 청산★ 건수.
    # ★합계에서 빠져 있지 않다 — 그 안에 들어 있다★(`paper_realized` 와 같은 규약)
    # 확정되면 `realized` 가 바뀔 수 있다. 화면은 `realized_notice` 를 **글자 그대로**
    # 그린다 — 건수를 보고 화면이 문장을 지으면 폰 「통합 포트폴리오」·텔레그램
    # `/잔고`·`/수익`·AI 코파일럿과 갈린다(`summary.today_pnl_notice` 와 같은 규약).
    # 0건이면 `realized_notice` 는 **0글자**다(침묵한다 · §178).
    unconfirmed_exits: int = 0
    realized_confirmed: bool = True
    realized_notice: str = ""
    # 외화 청산을 실제로 환산했을 때의 적용 환율. 환산이 없으면 None.
    fx_usd_krw: Optional[float] = None
    # 그 환율이 어디서 온 값인가 — 'env' | 'live' | 'cache' | 'fallback'.
    # ★'fallback' 은 시세가 아니라 하드코딩 상수다★ 화면은 그때 환율을 시세처럼
    # 말하면 안 된다(§178). 환산이 없으면 None.
    fx_source: Optional[str] = None


# ── Market ────────────────────────────────────────────
class IndexData(BaseModel):
    name: str
    value: float
    change: float
    change_rate: float
    volume: int


class IndicesResponse(BaseModel):
    kospi: IndexData
    kosdaq: IndexData
    updated_at: str
    # #7/FABLE5: 조회 실패·휴장으로 마지막 정규장 종가를 반환한 경우 True(§178 정직 표기).
    stale: bool = False


class MarketSessionResponse(BaseModel):
    """지금 이 자산군이 열려 있는가 — 휴장일 달력을 반영한 판정.

    진실원본은 ``services/market_hours.session()`` 하나뿐이다. 화면이 요일·시각으로
    다시 계산하면 두 벌이 되어 해가 바뀔 때 한쪽만 낡는다.
    """

    market: str
    is_open: bool
    #: 그대로 띄울 수 있는 문구. 예 "휴장 — 설날 (다음 개장 02/19 09:00)"
    label: str
    #: 다음 개장 시각(ISO, KST). 항상 열린 자산군은 None.
    next_open: Optional[str] = None
    #: 정규장 시간표 설명. 예 "평일 09:00~15:30 (KST)"
    schedule: str = ""
    #: 달력이 담지 못하는 것(임시공휴일 등). §178 — 단정하지 않기 위해 함께 보낸다.
    caveat: str = ""
    #: 그 날 **장후 시간외단일가** 창이 평소(16:00~18:00)와 다르면
    #: ``{"open": "17:00", "close": "18:00", "reason": "수능"}`` · 평소와 같거나
    #: 그 창이 없는 자산군(파생·미국주식·코인)이면 ``None``.
    #: 왜 실어 보내는지는 `services/market_hours.MarketSession.after_hours_today`
    #: 머리말에 있다 — 그 창을 아는 곳이 화면뿐이어서 수능일 16:30~17:00 에
    #: 「시간외」 라고 적고 있었다.
    after_hours_today: Optional[dict] = None
    #: 장 상태 한 낱말: preopen(개장 60분 전~개장)·regular·afterhours(시간외단일가
    #: 창 — `after_hours_today` 와 같은 출처, 파생엔 없음)·closed.
    #: 추가 필드(Q-192) — 기존 필드는 변경하지 않는다.
    mode: Optional[str] = None
    #: 오늘(그 자산군 현지 달력)이 거래일인가. 주말·휴장일이면 False, 24시간
    #: 자산군은 항상 True.
    is_trading_day: Optional[bool] = None
    #: 오늘의 시각표('HH:MM', KST). 거래일이 아니면 전부 None.
    times: Optional[dict] = None


class OrderbookLevel(BaseModel):
    price: float
    quantity: int


class OrderbookResponse(BaseModel):
    stock_code: str
    stock_name: str
    current_price: float
    asks: List[OrderbookLevel]
    bids: List[OrderbookLevel]
    # #11: 실시간 호가가 없어(장마감/클라우드) 마지막 정규장 호가 스냅샷을 반환한 경우 True.
    stale: bool = False
    # ★비었으면 «왜» 비었는지 함께 보낸다(§178)★ 종전에는 빈 배열만 갔고, 화면은
    #   사유를 몰라 「거래소 호가가 비어 있습니다」 하나로 뭉뚱그렸다 — 장 마감인지,
    #   키가 없는 건지, 조회가 거절된 건지 고객도 우리도 구별할 수 없었다.
    #   값이 있으면 `None`(붙일 말이 없다).
    orderbook_notice: Optional[str] = None
    #: 호가를 어디서 얻었나 — `bridge`(키움 OpenAPI) · `kis`(한국투자 REST) ·
    #: `snapshot`(마지막 정규장 호가) · `none`. 「왜 비었나」를 가리는 데 쓴다.
    orderbook_source: str = "none"
    # ★스냅샷이 «언제» 것인지 함께 보낸다(§178)★ 종전에는 스냅샷에 시각이 없어서,
    #   프로세스가 안 죽으면 **며칠 전 호가**도 방금 받은 호가와 똑같은 얼굴로 나갔다.
    #   화면은 「지난 호가」라고만 할 수 있었을 뿐 얼마나 지난 것인지 말할 수 없었다.
    #   UTC ISO-8601(초 단위, 오프셋 포함). 스냅샷 갈래(`stale=True`)에서만 채운다 —
    #   실시간 호가에는 붙일 말이 없으므로 `None`.
    orderbook_saved_at: Optional[str] = None
    # ★`current_price` 가 «어디서» 왔는지도 함께 보낸다(§178)★ 국내주식은 현재가도
    #   이 라우트에서 나가는데, 브리지가 없으면 그 값은 **FDR 일봉 종가**다
    #   (`market.py` 2)번 갈래). 종전에는 그 사실이 응답에 한 칸도 없어서 화면이
    #   구별할 길이 없었고, 폰은 200 이면 무조건 초록 「실시세」 배지를 달았다 —
    #   **어제 종가 위에 「실시세」가 붙어** 고객이 그 값으로 지정가를 냈다.
    #   `bridge`(키움 OpenAPI 실시간 체결가) · `fdr_daily`(FinanceDataReader 일봉
    #   종가 — 실시간 값이 아니다) · `none`(현재가 없음 — 이 라우트는 그때 503).
    #   ★모르는 값을 지어내지 않는다★ 이 칸이 없는 옛 서버를 보는 화면은 종전대로
    #   행동해야 한다 — 「실시세가 아니다」라고 단정하려면 이 칸이 그렇게 말해야 한다.
    price_source: str = "none"


class ChartCandle(BaseModel):
    date: str
    open: float
    high: float
    low: float
    close: float
    volume: int


# ── 분봉 차트 (KIS 주식당일분봉 FHKST03010200, Phase D1) ─────────────
# 기존 일봉 응답(List[ChartCandle])은 그대로 두고(하위호환),
# interval=1m|3m|... 요청에만 이 envelope 를 반환한다.
class MinuteCandle(BaseModel):
    date: str    # YYYY-MM-DD
    time: str    # HH:MM (캔들 시작 시각, KST)
    open: float
    high: float
    low: float
    close: float
    volume: int


class MinuteChartResponse(BaseModel):
    code: str                    # 종목코드
    interval: str                # "1m"|"3m"|"5m"|"10m"|"15m"|"30m"|"60m"
    candles: List[MinuteCandle]  # 시간 오름차순
    notice: str                  # 당일 한정 안내 또는 빈 데이터 사유 (§178 정직 처리)
    source: str = "kis"


# ── Theme (네이버 금융 테마 순위 실데이터) ─────────────
class ThemeItem(BaseModel):
    no: int                # 네이버 테마 번호 (sise_group_detail no)
    name: str              # 테마명 (예: 2차전지, 반도체)
    change_pct: float      # 테마 전일대비 등락률 % (상승 +, 하락 -)
    up_count: int          # 상승 종목수
    flat_count: int        # 보합 종목수
    down_count: int        # 하락 종목수
    rank: int              # 전체 목록 기준 순위 (2페이지 첫 줄 = 41)


class ThemeStock(BaseModel):
    code: str              # 종목코드 (6자리)
    name: str              # 종목명
    price: int             # 현재가 (원)
    change_pct: float      # 등락률 % (상승 +, 하락 -)
    volume: int            # 거래량


class ThemeDetailResponse(BaseModel):
    no: int                # 테마 번호
    name: str              # 테마명
    change_pct: float      # 테마 전일대비 등락률 %
    stocks: List[ThemeStock]  # 소속 종목 (실패/없음 시 빈 배열)


# ── Theme Insight (테마매매 AI 분석 사유 — 왜 이 테마가 움직이는가) ─────────
# ※ 실데이터(테마 소속 종목·등락)를 근거로만 분석. 가짜 예측/수익전망 금지(§178).
#   source='ai'  → 실데이터를 컨텍스트로 LLM(Claude)이 생성한 자연어 'why'.
#   source='data'→ LLM 미설정/실패 시 실데이터 규칙 요약(상승/하락 수·대표주·등락률).
#   데이터 자체가 없으면 summary="" (빈 분석).
class ThemeInsightResponse(BaseModel):
    no: int                # 테마 번호
    name: str              # 테마명
    summary: str           # 이 테마가 왜 움직이는지 한두 문단 (없으면 "")
    reasons: List[str]     # 핵심 근거 불릿
    source: str            # 'ai' | 'data'


# ── 종목 재무지표 (네이버 금융 item/main 실데이터) ─────────
# ※ 파싱 실패한 값은 절대 0/가짜로 채우지 않고 None 으로 둔다(자본시장법 §178).
#   프론트(FinancePanel)에서 None 은 '-' 로 표시한다.
class FinancialsResponse(BaseModel):
    code: str                          # 종목코드 (6자리)
    name: str                          # 종목명
    per: Optional[float] = None        # PER (배)
    eps: Optional[int] = None          # EPS (원)
    pbr: Optional[float] = None        # PBR (배)
    bps: Optional[int] = None          # BPS (원)
    dividend_yield: Optional[float] = None  # 배당수익률 (%)
    market_cap: Optional[int] = None   # 시가총액 (억원)
    roe: Optional[float] = None        # ROE (%) — 최근 확정 연간, 없으면 None(가짜 금지)


# ── 종목 뉴스 (제목/시간/출처/링크만 — 저작권상 본문 미포함) ─
class StockNewsItem(BaseModel):
    title: str             # 기사 제목
    datetime: str          # 게재 일시 (YYYY-MM-DD HH:MM, 파싱 실패 시 원문 그대로)
    source: str            # 언론사명
    url: str               # 원문 절대 URL


# ── 종목 공시 (제목/날짜/출처/링크) ───────────────────────
class StockDisclosureItem(BaseModel):
    title: str             # 공시 제목
    # 공시 날짜 (YYYY-MM-DD · 형식이 다르면 원문 그대로). ★시각은 안 싣는다★ —
    # 출처가 시각을 주지만 KST/UTC 를 재지 못했다(§178 · `get_stock_disclosures` 머리말).
    date: str
    source: str            # 출처 (거래소/DART/KOSCOM 등 — 출처가 말한 `author` 그대로)
    url: str               # 원문 절대 URL (네이버 공시 상세)


# ── Strategy ──────────────────────────────────────────
class StrategyCreate(BaseModel):
    name: str
    description: Optional[str] = None
    strategy_type: str
    settings: Optional[Dict[str, Any]] = {}


class StrategyUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    is_active: Optional[bool] = None
    settings: Optional[Dict[str, Any]] = None


class StrategyOut(BaseModel):
    id: int
    name: str
    description: Optional[str]
    strategy_type: str
    is_active: bool
    settings: Optional[Dict[str, Any]]
    performance: Optional[Dict[str, Any]]
    created_at: datetime

    class Config:
        from_attributes = True


class StrategySettings(BaseModel):
    max_loss_rate: Optional[float] = None
    take_profit_rate: Optional[float] = None
    max_position_size: Optional[float] = None
    trading_hours_start: Optional[str] = None
    trading_hours_end: Optional[str] = None
    auto_trade: Optional[bool] = None
    notification_enabled: Optional[bool] = None


# ── Stocks ────────────────────────────────────────────
class StockItem(BaseModel):
    code: str
    name: str
    market: str
    sector: Optional[str]
    current_price: float
    change: float
    change_rate: float
    volume: int

    class Config:
        from_attributes = True


# ── Info ──────────────────────────────────────────────
class NewsItem(BaseModel):
    id: int
    title: str
    summary: Optional[str]
    source: str
    url: Optional[str]
    related_stocks: Optional[List[str]]
    published_at: datetime

    class Config:
        from_attributes = True


class DisclosureItem(BaseModel):
    id: int
    stock_code: Optional[str]
    stock_name: Optional[str]
    title: str
    disclosure_type: Optional[str]
    submitted_at: datetime
    url: Optional[str]

    class Config:
        from_attributes = True


# ── Order ─────────────────────────────────────────────
class OrderRequest(BaseModel):
    stock_code: str
    stock_name: str
    price: float
    quantity: int
    order_type: Optional[str] = "LIMIT"  # LIMIT / MARKET


class OrderModify(BaseModel):
    order_number: str
    new_price: float
    new_quantity: int


class OrderCancel(BaseModel):
    order_number: str


class OrderResponse(BaseModel):
    order_number: str
    stock_code: str
    stock_name: str
    order_type: str
    price: float
    quantity: int
    status: str
    created_at: datetime


# ── Messages ──────────────────────────────────────────
class MessageItem(BaseModel):
    id: int
    message_type: str
    title: str
    content: str
    is_read: bool
    created_at: datetime

    class Config:
        from_attributes = True


# ── Portfolio AI 조언 (통합 대시보드 — 실보유 기반 성향 분석·배분 조언) ──────
# ※ 실데이터(holdings: 실보유 투자처·평가금액·손익률)만 근거. 가짜 수익예측/투자자문
#   오인 금지(자본시장법 §178). 참고용 인사이트일 뿐 투자자문이 아니다.
#   source='ai'  → 실보유를 컨텍스트로 LLM(Claude)이 생성한 성향/조언.
#   source='data'→ LLM 미설정/실패 시 실데이터 규칙 요약(자산군 집중도·손익 분포).
#   holdings 가 비면 tendency="데이터 부족".
class PortfolioHolding(BaseModel):
    name: str                  # 투자처/인스턴스 이름 또는 종목명
    asset_class: str           # 'stock' | 'us_stock' | 'crypto' | 'spot' | 'futures'
    value: float               # 평가금액 (원)
    pnl_pct: float             # 평가손익률 % (매수적 +, 매도청 -)


class PortfolioAdviceReq(BaseModel):
    holdings: List[PortfolioHolding]   # 실보유 목록 (비면 "데이터 부족")
    total: float                       # 총 평가금액 (원)


class PortfolioAdviceResponse(BaseModel):
    tendency: str              # 투자 성향 (예: 공격형/균형형/방어형/데이터 부족)
    summary: str               # 종합 코멘트 (없으면 "")
    suggestions: List[str]     # 배분/리밸런싱 제안 (참고용, 없으면 [])
    risk_level: str            # 위험도 (낮음/보통/높음/-)
    source: str                # 'ai' | 'data'


# ── Admin ─────────────────────────────────────────────
class AdminStats(BaseModel):
    total_users: int
    active_users: int
    total_orders: int
    total_strategies: int
    total_trade_volume: float

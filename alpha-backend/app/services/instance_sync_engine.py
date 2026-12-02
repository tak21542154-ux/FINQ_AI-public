"""인스턴스 동기화 엔진 (v9 — 2026-05-10)

각 운영중인 TradingInstance 마다 백그라운드 폴링 루프를 띄워
- 잔고 (총자산/예수금/평가금액)
- 미체결/체결 주문
- 보유종목 평가금액/평가손익
을 N초 주기로 거래소 API 에서 끌어와 DB 갱신 + WS broadcast.

설계 의도:
- 강력한 폴링 주기는 거래소별 rate-limit 에 따라 다르므로 인스턴스마다 별도 루프.
- 코인 거래소(업비트/빗썸)는 1초도 OK, 증권사(키움 OCX)는 3~5초 권장.
- 'instance_sync' 타입으로 묶어 **그 계좌 주인의 인증 연결에만** 보낸다
  (PC EXE·폰이 통합 대시보드를 갱신한다). ★전체 방송이 아니다★ — 스냅샷에
  보유 종목·수량·평균단가가 들어 있어, 방송하면 남의 계좌가 남에게 간다
  (`_broadcast_snapshot` 주석 · 2026-09-30).

main.py lifespan 에서 `asyncio.create_task(run_instance_sync_loop())` 로 등록.
"""
from __future__ import annotations

import asyncio
import logging
import time
from typing import Any, Dict, Optional

from app.db.database import SessionLocal
from app.models.models import TradingInstance as InstanceModel
from app.services.instance_manager import instance_manager
from app.services.instance_open_orders import safe_error_detail
from app.services.upstream_error_text import upstream_error_kind

logger = logging.getLogger(__name__)


# 자산군별 폴링 주기 (초)
SYNC_INTERVAL_BY_ASSET: Dict[str, float] = {
    "stock": 3.0,     # 증권사 OCX/REST — rate limit 보수적
    "us_stock": 3.0,  # KIS 해외주식 — 모의서버 초당 1건 제한, 보수적 (2026-07)
    "crypto": 1.0,    # 업비트/빗썸 — 초당 10회까지 가능
    "spot": 1.0,      # 바이낸스/바이비트 현물 (2026-07)
    "futures": 1.0,   # 바이낸스/바이비트
}
DEFAULT_INTERVAL = 3.0

# 마지막 sync 시각 (인스턴스별)
_last_sync: Dict[int, float] = {}
# 캐시된 최신 잔고 (대시보드 응답 가속)
_balance_cache: Dict[int, Dict[str, Any]] = {}

#: 인스턴스별 **이 시각 전에는 잔고를 다시 묻지 않는다**(`time.time()` 기준).
#: ★값을 캐시하는 것이 아니다★ (2026-09-05 조각 ㋿¹⁷⁹) 잔고를 재사용하면 낡은
#: 잔고를 방송하게 된다 — 여기 담기는 것은 '언제까지 쉰다' 뿐이고, 그 사이 화면은
#: 종전대로 「아직 받지 못했습니다」다(§178).
#: ★왜 필요한가★ `_last_sync` 는 **성공한 갈래에서만** 적힌다. 루프는 0.5초마다
#: 깨어 `now - _last_sync.get(inst_id, 0.0) >= interval` 로 고르므로, 잔고 조회가
#: 실패한 인스턴스는 `last` 가 영원히 `0.0` 이라 **매 tick(초당 2회)** 거래소를
#: 다시 불렀다. 거래소가 속도 제한을 건 순간에는 그 두드림이 바로 제한이 안
#: 풀리는 이유다 — 시세 갈래에서 조각 ㋿¹⁷⁷·㋿¹⁷⁸ 이 고친 것과 같은 병이다.
_balance_retry_after: Dict[int, float] = {}

#: 인스턴스별 **마지막으로 거래소에 잔고를 실제로 물어본 시각**(`time.time()` 기준).
#: ★`_last_sync`(성공 시각)와 뜻이 다르다★ (2026-09-05 조각 ㋿¹⁷⁹′) 아래
#: `_sync_one` 에는 예외를 던지지 않고 **성공적으로 응답을 받았는데 그 모양을
#: 해석하지 못해** 물러나는 갈래가 둘 있다(`normalize_ccxt_balance` 가 `None` ·
#: dict 도 두 모델도 아닌 응답 — 모의(`_mock`) 어댑터가 정확히 여기다). 그 갈래는
#: 예외가 아니라서 조각 ㋿¹⁷⁹ 의 `_balance_retry_after` 가 안 걸리고, 성공도
#: 아니라서 `_last_sync` 도 안 적힌다. 그래서 루프의 판정식이 영원히 참이 되어
#: **매 tick(0.5초)** 거래소를 다시 불렀다.
#: ★60초로 늦추지 않는다★ 이 갈래는 사정이 바뀌면(고객이 USDT 를 입금하거나
#: 못 받던 시세가 붙으면) **다음 조회가 곧바로 값을 받는다** — 늦추면 그만큼
#: 고객의 평가금액이 늦게 뜬다. 그래서 여기 담기는 시각은 자산군 주기
#: (`SYNC_INTERVAL_BY_ASSET`)만큼만 쉬게 한다 — 성공한 인스턴스가 받는 것과
#: **똑같은 간격**이라 고객이 잃는 시간은 0 이다.
#: ★부수 효과 하나★ 이 시각은 조회를 **부르기 전에** 적힌다. 거래소 응답이
#: 주기보다 느린 순간에도 같은 인스턴스의 조회가 0.5초마다 겹쳐 쌓이지 않는다.
_last_attempt: Dict[int, float] = {}


def _is_due(inst_id: int, interval: float, now: float) -> bool:
    """이 인스턴스를 지금 다시 물어도 되나 (루프의 주기 판정).

    성공 시각과 **물어본 시각** 중 나중 것을 기준으로 센다 — 응답을 받고도
    해석하지 못한 갈래를 성공과 같은 간격으로 쉬게 하기 위해서다(조각 ㋿¹⁷⁹′).
    """
    last = max(_last_sync.get(inst_id, 0.0), _last_attempt.get(inst_id, 0.0))
    return now - last >= interval


def get_cached_balance(instance_id: int) -> Optional[Dict[str, Any]]:
    """가장 최근에 sync 된 잔고 데이터 (없으면 None)."""
    return _balance_cache.get(instance_id)


def get_all_cached() -> Dict[int, Dict[str, Any]]:
    return dict(_balance_cache)


def forget_instance(instance_id: int) -> None:
    """★더 이상 sync 하지 않는 인스턴스가 남긴 것을 전부 지운다★
    (2026-09-05 조각 ㋿¹⁸¹ — 항목 ㋿¹⁸⁰′ + ㋿¹⁷⁸″)

    ★메모리 정리가 아니라 고객 화면 문제다★ 루프는 `running`/`paused` 인
    인스턴스만 돈다(`run_instance_sync_loop`). 그런데 `/api/instances/sync-cache`
    는 **소유자만** 걸러 `_balance_cache` 를 그대로 내주므로, 고객이 정지를 누른
    인스턴스는 **정지하던 순간의 잔고와 '오늘 수익' 이 며칠이고 그대로** 나갔다.
    폰(`store/instances.tsx`)은 상태도 `ts` 도 보지 않고 그 값을 덮어써
    `totalAsset`·`totalPnl` 에 합산한다 — 재 본 적 없는 오늘을 초록 숫자로
    단정하는 것이라 §178 위반이다.

    ★지운다 = 값을 만들지 않는다★ 캐시가 비면 그 인스턴스는 응답에서 빠지고
    화면은 종전 규약대로 「아직 받지 못했습니다」다. 지어낸 값 0개.

    다시 켜면(`start_instance`) 첫 sync 가 곧바로 새 값을 채운다 — 자산군 주기
    (1~3초) 뒤다.
    """
    _balance_cache.pop(instance_id, None)
    _last_sync.pop(instance_id, None)
    _last_attempt.pop(instance_id, None)
    _balance_retry_after.pop(instance_id, None)
    _price_cache.pop(instance_id, None)


# ── 글로벌 거래소(CCXT) 잔고 해석 ──────────────────────────────────────────────
#: 정산(마진) 통화 후보 — 앞에 있을수록 우선. 글로벌 선물·현물 계좌는 이 중 하나로
#: 정산한다. `scheduledCurrency`(데스크톱 `api/backend.ts`)가 `spot`·`futures` 를
#: `USD` 로 가르므로 화면 단위는 이미 맞춰져 있다.
_SETTLE_CURRENCIES = ("USDT", "USDC", "BUSD", "USD")

#: 정산 통화 밖 코인의 시세를 다시 받는 간격(초). 아래 `_settle_prices` 참고.
_PRICE_TTL = 10.0
#: ★다시 물어도 답이 안 바뀌는 갈래의 간격(초)★ (2026-09-05 조각 ㋿¹⁷⁸)
#: 조각 ㋿¹⁷⁷ 이 실패도 캐시에 남겨 초당 1회를 10초로 늦췄지만, 그 10초는 **성공과
#: 같은 값**이었다. 그래서 (ㄱ) 거래소가 속도 제한을 건 순간에도 10초마다 계속
#: 두드려 제한이 풀릴 틈을 안 주고, (ㄴ) 거래소에 아예 없는 심볼(상장폐지·먼지
#: 잔고)은 **영원히** 10초마다 물었다. 답이 안 바뀌는 갈래는 여기까지 쉰다.
#: ★고객이 잃는 것은 없다★ 이 갈래는 어차피 값을 못 받아 방송하지 않았다(§178).
#: 사정이 풀리면 그때 처음 오는 조회가 값을 받아 온다 — 최대 이만큼만 늦는다.
_PRICE_BACKOFF_TTL = 60.0
#: 인스턴스별 `(물어본 시각, {심볼: 현재가}, 물어본 심볼, 다시 묻기까지 기다릴 초)`.
#: ★못 받은 것도 '물어봤다' 로 남긴다★ (2026-09-05 조각 ㋿¹⁷⁷) 값이 담긴 심볼만
#: 유효로 치면, 시세를 못 받는 코인이 하나라도 섞인 계좌는 캐시가 **매번 빗나가**
#: `spot`·`futures` 의 1초 주기가 그대로 거래소 조회가 된다. 그래서 물어본 심볼
#: 집합을 함께 들고, 그 안의 심볼은 그 간격 동안 다시 묻지 않는다.
_price_cache: Dict[int, tuple[float, Dict[str, float], frozenset[str], float]] = {}


def _retry_delay_for(exc: BaseException) -> float:
    """시세 조회가 `exc` 로 실패했을 때 **다시 묻기까지 기다릴 초**.

    ★클래스로 가른다 — 문구를 파싱하지 않는다★ (2026-09-05 조각 ㋿¹⁷⁸)
    어댑터 두 벌(`spot_ccxt_adapter.get_tickers` · `ccxt_adapter.get_tickers`)은
    실거래 모드에서 `logger.error(...)` 뒤 **`raise` 로 원본 예외를 그대로 올린다** —
    그래서 여기 도착하는 것은 ccxt 예외 클래스 그 자체다. ccxt 4.5 에서
    `RateLimitExceeded`·`DDoSProtection` 은 `NetworkError` 아래,
    `BadSymbol` 은 `BadRequest`→`ExchangeError` 아래, `AuthenticationError` 는
    `ExchangeError` 아래로 서로 다른 가지다.

    긴 간격을 주는 갈래는 두 종류뿐이고, 둘 다 **10초 뒤에 다시 물어도 같은 답**이다:
      · 거래소가 속도를 제한했다(`RateLimitExceeded`·`DDoSProtection`) — 계속
        두드리는 것이 바로 제한이 안 풀리는 이유다.
      · 물음 자체가 성립하지 않는다(`BadSymbol`·`AuthenticationError`) — 잔고에
        남은 상장폐지 코인이나 권한 없는 키는 시간이 지난다고 답이 생기지 않는다.

    ★일시적인 것은 종전 그대로 10초다★ `RequestTimeout`·`ExchangeNotAvailable`·
    그 밖의 네트워크 오류는 다음 순간 풀릴 수 있다. 여기서 늦추면 사정이 풀린
    고객의 평가금액이 이유 없이 1분 늦게 뜬다.
    ★ccxt 가 없어도 동작해야 한다★ 이 모듈은 ccxt 를 의존하지 않는다(어댑터만
    쓴다). 못 불러오면 전부 종전 간격이다 — 늦추지 않는 쪽이 안전한 기본값이다.
    """
    for cls in _backoff_error_classes():
        if isinstance(exc, cls):
            return _PRICE_BACKOFF_TTL
    return _PRICE_TTL


_backoff_classes_cache: Optional[tuple[type[BaseException], ...]] = None


def _backoff_error_classes() -> tuple[type[BaseException], ...]:
    """`_PRICE_BACKOFF_TTL` 을 적용할 ccxt 예외 클래스들(없으면 빈 튜플)."""
    global _backoff_classes_cache
    if _backoff_classes_cache is None:
        found: list[type[BaseException]] = []
        try:
            import ccxt  # noqa: PLC0415  (선택적 의존성 — 지연 로드)

            for name in (
                "RateLimitExceeded",
                "DDoSProtection",
                "BadSymbol",
                "AuthenticationError",
            ):
                cls = getattr(ccxt, name, None)
                if isinstance(cls, type) and issubclass(cls, BaseException):
                    found.append(cls)
        except Exception:  # noqa: BLE001  — ccxt 미설치/로드 실패
            found = []
        _backoff_classes_cache = tuple(found)
    return _backoff_classes_cache


def _ccxt_parts(balance: Dict[str, Any]) -> Optional[tuple[str, float, Dict[str, float]]]:
    """ccxt 잔고 dict → `(정산통화, 정산통화 총액, {그 밖에 잔고가 있는 코인: 수량})`.

    ccxt 응답이 아니거나 정산 통화가 없으면 `None`. 이 함수는 **읽기만** 한다 —
    평가(시세 곱하기)는 하지 않는다.
    """
    totals = balance.get("total")
    if not isinstance(totals, dict) or not totals:
        return None

    parsed: Dict[str, float] = {}
    for cur, amt in totals.items():
        try:
            parsed[str(cur).upper()] = float(amt or 0)
        except (TypeError, ValueError):
            return None

    settle = next((c for c in _SETTLE_CURRENCIES if c in parsed), None)
    if settle is None:
        return None

    others = {c: v for c, v in parsed.items() if c != settle and v > 0}
    return settle, parsed[settle], others


def ccxt_market_type(broker: Any) -> str:
    """어댑터가 보고 있는 시장 — `"future"` | `"spot"`.

    ★왜 필요한가★ (2026-09-05 조각 ㋿¹⁸⁷) ccxt 의 통일 심볼은 시장마다 다르다.
    현물은 `BTC/USDT` 지만 선물(linear swap)은 `BTC/USDT:USDT` 다. 선물 지갑에
    정산 통화 밖 코인을 담아 둔 고객에게 `BTC/USDT` 로 물으면 `fetch_tickers` 가
    그 키로 답하지 않아 시세를 못 받고, 그러면 `normalize_ccxt_balance` 가 `None`
    이라 **스냅샷 자체가 안 만들어진다** — 평가금액이 영영 「아직 받지 못했습니다」다.

    판정은 어댑터가 ccxt 에 넘긴 `options.defaultType` 을 그대로 읽는다
    (`ccxt_adapter.py` 는 `"future"`, `spot_ccxt_adapter.py` 는 `"spot"`).
    ★모르면 `"spot"` 이다★ 종전 동작이 그것이고, 여기서 `"future"` 로 넘겨짚으면
    지금 값이 나오고 있는 현물 계좌가 조용히 멈춘다.
    """
    options = getattr(getattr(broker, "exchange", None), "options", None)
    if isinstance(options, dict):
        kind = str(options.get("defaultType") or "").strip().lower()
        if kind in ("future", "futures", "swap", "delivery"):
            return "future"
    return "spot"


def _settle_symbol(cur: str, settle: str, market_type: str) -> str:
    """평가에 쓸 ccxt 통일 심볼 한 개. 선물이면 `:정산통화` 가 붙는다."""
    base = f"{cur}/{settle}"
    return f"{base}:{settle}" if market_type == "future" else base


def unvalued_ccxt_symbols(
    balance: Dict[str, Any], market_type: str = "spot"
) -> list[str]:
    """정산 통화로 **평가해야** 값이 나오는 심볼 목록(`["BTC/USDT", …]`).

    평가할 것이 없거나 응답을 못 읽으면 빈 목록 — 호출부는 시세를 부르지 않는다.
    ★`market_type` 은 `ccxt_market_type(broker)` 이 정한다★ 기본값이 `"spot"` 이라
    종전 호출부·시험은 한 글자도 안 바뀐다(조각 ㋿¹⁸⁷).
    """
    parts = _ccxt_parts(balance)
    if parts is None:
        return []
    settle, _total, others = parts
    return [_settle_symbol(cur, settle, market_type) for cur in sorted(others)]


def normalize_ccxt_balance(
    balance: Dict[str, Any],
    prices: Optional[Dict[str, float]] = None,
    market_type: str = "spot",
) -> Optional[Dict[str, Any]]:
    """ccxt `fetch_balance()` dict → `{"currency", "total"}`. 해석 못 하면 `None`.

    ★해석하지 못하는 것을 0 으로 지어내지 않는다★ (§178) — `None` 을 돌려주면
    `_sync_one` 이 스냅샷을 만들지 않고, 화면은 종전대로 「아직 받지 못했습니다」다.

    해석하지 않는 갈래(전부 '지어내야만 값이 나오는' 자리다):
      · `total` 이 dict 가 아니거나 비어 있다 — ccxt 응답이 아니다.
      · 숫자로 못 읽는 항이 있다 — 모양을 모르는 응답이다.
      · **정산 통화 말고 잔고가 있는 코인의 시세를 못 받았다** — ccxt 잔고는 수량만
        주고 평가액을 주지 않는다. 그 코인을 0 으로 세면 1 BTC 를 가진 고객에게
        「읽어 보니 0」이라고 단언하게 된다(조각 ㋿¹⁷³‴ 가 닫은 바로 그 병).

    ★2026-09-05 조각 ㋿¹⁷⁶ — `prices` 가 붙었다★ 종전에는 정산 통화 밖 코인이
    한 톨이라도 있으면 무조건 `None` 이라, 현물 계좌에 BTC·ETH 를 담아 둔 고객은
    평가금액을 **영영** 못 봤다. 이제 호출부가 `unvalued_ccxt_symbols()` 로 심볼을
    받아 시세를 조달해 넘기면 `수량 × 현재가` 를 정산 통화로 더한다 — 국내 코인
    갈래(`instances.py` 의 `_coin_price`)가 이미 쓰는 방식 그대로다.
    ★시세를 하나라도 못 받으면 여전히 `None` 이다★ 못 받은 코인만 빼고 더하면
    그 코인이 0 으로 세어져 이 함수가 막으려던 거짓말이 되돌아온다.

    정산 통화가 **0 인 것은 해석 성공**이다 — '읽어 보니 빈 계좌' 이고, 화면은
    이미 그 갈래를 「받아 보니 0원」으로 따로 말한다(`ASSET_ZERO_NOTE`).
    """
    parts = _ccxt_parts(balance)
    if parts is None:
        return None
    settle, total, others = parts

    for cur, qty in others.items():
        px = (prices or {}).get(_settle_symbol(cur, settle, market_type))
        try:
            px = float(px)
        except (TypeError, ValueError):
            return None
        if px <= 0:
            return None
        total += qty * px

    return {"currency": settle, "total": total}


def ccxt_holdings(
    balance: Dict[str, Any],
    prices: Optional[Dict[str, float]] = None,
    market_type: str = "spot",
) -> Optional[list[Dict[str, Any]]]:
    """ccxt 잔고 dict → '보유 코인 상세' 표가 읽는 행 목록. 해석 못 하면 `None`.

    ★2026-09-05 조각 ㋿¹⁸⁸★ 글로벌 거래소(spot·futures) 계좌는 총 평가금액만 KPI 에
    뜨고 **무엇으로 이루어졌는지는 화면에 한 줄도 없었다** — `crypto-balance` 라우트가
    `asset_class != "crypto"` 를 400 으로 막았기 때문이다. 이 함수는 그 라우트가
    국내 코인 갈래와 **같은 모양**(`currency`·`balance`·`avg_buy_price`·
    `current_price`·`eval_krw`)으로 행을 낼 수 있게 한다 — 데스크톱 표·도넛·각주는
    이미 그 모양을 읽고 통화별로 갈라 그린다(`coinHoldingsByCurrency`).

    ★`normalize_ccxt_balance` 와 판정을 한 벌로 쓴다★ 같은 `_ccxt_parts` ·
    `_settle_symbol` 을 부르므로 「총액은 나오는데 표는 비었다」가 생기지 않는다.
    시세를 하나라도 못 받으면 **여기도 `None`** 이다 — 못 받은 코인만 빼고 실으면
    1 BTC 를 가진 고객의 보유가 화면에서 사라진다(§178).

    ★매수가는 짓지 않는다★ ccxt 잔고는 수량만 준다. `avg_buy_price` 는 `0.0` 으로
    비워 싣는다 — 데스크톱은 매수가 0 을 이미 '손익을 셀 수 없는 행'으로 다룬다
    (`UnifiedDashboard.tsx:125` — 국내에도 에어드랍 코인으로 실재하는 값이다).

    정산 통화 항은 **행이 아니다** — 라우트가 `total_krw`(= 그 통화 잔고)로 따로 낸다.
    국내 갈래가 KRW 를 행에서 빼는 것과 같은 규약이다.
    """
    parts = _ccxt_parts(balance)
    if parts is None:
        return None
    settle, _total, others = parts

    #  ★2026-09-05 조각 ㋿¹⁹³′ᵃ³★ ccxt 는 `total` 과 함께 `free`(= 주문에 묶이지
    #    않은 수량)를 준다. `_ccxt_parts` 는 `total` 만 읽으므로 여기서 직접 본다 —
    #    그 함수는 `normalize_ccxt_balance`·심볼 목록과 공유라 반환 모양을 넓히면
    #    관계없는 두 경로가 함께 흔들린다. **새 요청 0건**(같은 응답 한 벌이다).
    free = balance.get("free")
    if not isinstance(free, dict):
        free = {}

    rows: list[Dict[str, Any]] = []
    for cur, qty in others.items():
        px = (prices or {}).get(_settle_symbol(cur, settle, market_type))
        try:
            px = float(px)
        except (TypeError, ValueError):
            return None
        if px <= 0:
            return None
        row = {
            "currency": cur,
            "balance": qty,
            "avg_buy_price": 0.0,
            "current_price": px,
            "eval_krw": qty * px,
        }
        #  ★셀 수 있을 때만 싣는다★ 거래소가 `free` 를 안 주거나 이 코인 칸이
        #    비면 키를 아예 넣지 않는다 — 0 으로 대신하면 팔 수 있는 코인을
        #    못 팔게 막는다(PC 는 값이 없으면 종전대로 총 보유를 기준으로 쓴다).
        fv = free.get(cur) if cur in free else free.get(str(cur).upper())
        if isinstance(fv, (int, float)) and not isinstance(fv, bool):
            row["available"] = max(0.0, min(qty, float(fv)))
        rows.append(row)

    rows.sort(key=lambda h: h["eval_krw"], reverse=True)
    return rows


async def _settle_prices(
    inst_id: int, broker: Any, symbols: list[str]
) -> Dict[str, float]:
    """정산 통화 기준 현재가 `{"BTC/USDT": 62000.0, …}`. 못 받은 심볼은 **뺀다.**

    ★한 번에 묻고 잠시 들고 있는다★ 이 루프는 `spot`·`futures` 를 **1초 주기**로
    돌린다(`SYNC_INTERVAL_BY_ASSET`). 심볼마다 매 초 시세를 부르면 거래소 rate
    limit 을 그대로 들이받으므로, 다종목 조회 한 번(`get_tickers`)으로 받고
    `_PRICE_TTL` 동안 재사용한다. 평가금액이 최대 그만큼 늦을 뿐 **지어낸 값은
    섞이지 않는다** — 실패하면 빈 dict 이고, 그러면 방송 자체를 안 한다.
    """
    now = time.time()
    cached = _price_cache.get(inst_id)
    if cached and now - cached[0] < cached[3] and set(symbols) <= cached[2]:
        return cached[1]

    fetch = getattr(broker, "get_tickers", None)
    if fetch is None:
        return {}
    asked = frozenset(symbols)
    try:
        raw = await fetch(symbols)
    except Exception as exc:  # noqa: BLE001
        # ★실패도 들고 있는다★ 여기서 빈손으로 돌아가면 1초 뒤 같은 조회가 또
        #   나간다 — 거래소가 막고 있는 바로 그 순간에 초당 1회로 두드리는 꼴이다.
        #   화면은 종전 그대로 「아직 받지 못했습니다」이고
        #   (`normalize_ccxt_balance` 가 `None`), 다시 묻는 것만 늦춘다.
        #   ★얼마나 늦출지는 실패의 종류가 정한다★ (조각 ㋿¹⁷⁸) 속도 제한·없는
        #   심볼처럼 **다시 물어도 답이 안 바뀌는** 것은 `_PRICE_BACKOFF_TTL`,
        #   일시적인 네트워크 오류는 종전대로 `_PRICE_TTL` 이다.
        delay = _retry_delay_for(exc)
        logger.debug(
            f"[InstanceSync] #{inst_id} 시세 조회 실패({symbols}): {exc} "
            f"— {delay:.0f}초 뒤 재시도"
        )
        _price_cache[inst_id] = (now, {}, asked, delay)
        return {}
    if not isinstance(raw, dict):
        _price_cache[inst_id] = (now, {}, asked, _PRICE_TTL)
        return {}

    prices: Dict[str, float] = {}
    for sym in symbols:
        tick = raw.get(sym)
        if not isinstance(tick, dict):
            continue
        px = tick.get("last")
        if px is None:
            px = tick.get("close")
        try:
            px = float(px)
        except (TypeError, ValueError):
            continue
        if px > 0:
            prices[sym] = px

    # ★한 심볼도 못 받았으면 '없는 심볼' 로 본다★ (조각 ㋿¹⁷⁸) 거래소가 200 으로
    #   답했는데 물어본 심볼이 응답에 하나도 없다면 상장폐지·먼지 잔고처럼 다시
    #   물어도 답이 안 생기는 자리다. 종전에는 이것이 10초마다 **영원히** 돌았다.
    #   일부라도 받았으면 나머지가 곧 붙을 수 있으니 종전 간격 그대로다.
    _price_cache[inst_id] = (
        now, prices, asked, _PRICE_TTL if prices else _PRICE_BACKOFF_TTL
    )
    return prices


async def _sync_one(inst_id: int) -> Optional[Dict[str, Any]]:
    """단일 인스턴스의 잔고 sync. 성공 시 dict 반환, 실패 시 None."""
    rt = instance_manager._runtime.get(inst_id)
    if not rt or not rt.broker:
        return None

    # ★실패한 뒤에는 잠시 쉰다★ (2026-09-05 조각 ㋿¹⁷⁹) 아래 `except` 가 적어 둔
    #   시각 전에는 **거래소를 부르지 않고** 그대로 물러난다. 값을 재사용하는 것이
    #   아니라 묻지 않는 것이므로, 화면은 종전대로 「아직 받지 못했습니다」다.
    if time.time() < _balance_retry_after.get(inst_id, 0.0):
        return None

    # ★물어본 사실을 먼저 적는다★ (2026-09-05 조각 ㋿¹⁷⁹′) 아래에는 예외도
    #   성공도 아닌 채 물러나는 갈래가 있다(응답을 받았는데 모양을 해석하지 못함).
    #   그 갈래에도 주기가 생기도록 루프의 판정식이 이 시각을 함께 본다.
    _last_attempt[inst_id] = time.time()

    try:
        balance = await rt.broker.get_balance()
    except Exception as exc:  # noqa: BLE001
        # 간격 판정은 시세 갈래(조각 ㋿¹⁷⁸)의 `_retry_delay_for` 한 벌을 그대로 쓴다 —
        # 속도 제한·권한 없음처럼 **다시 물어도 답이 안 바뀌는** 것은 60초,
        # 일시적인 네트워크 오류는 10초다. 새 분류 규칙은 만들지 않는다.
        delay = _retry_delay_for(exc)
        _balance_retry_after[inst_id] = time.time() + delay
        # ★멀쩡했다가 ⟪죽은 키⟫ — 목록이 그것을 적게 한다 (2026-10-14)★
        #   바로 위 성공 갈래가 닫은 것은 ⟪[시작] 때 한 번 빗나간 거절이 멀쩡한
        #   계좌에 영영 붙는 것⟫ 이고, 그 ★반대 방향은 0글자★ 였다 — [시작] 때는
        #   통한 뒤 토큰 만료·IP 변경·키 폐기로 증권사가 거절하기 시작하면
        #   `broker_auth_failed` 를 `True` 로 바꾸는 자리가 ★0곳★ 이라(그 칸을
        #   적는 곳은 `_init_broker` 의 검증 한 곳뿐이고 수명에 한 번만 불린다)
        #   목록은 그 계좌를 멀쩡한 계좌와 ⟪한 픽셀도 다르지 않게⟫ 그렸다.
        #   ★잣대는 이미 있는 한 벌이다 — 새로 짓지 않았다★ `upstream_error_kind`
        #   는 예외의 ⟪클래스 이름⟫ 만 보고 `timeout`·`connection`·`auth`·
        #   `unknown` 을 가른다(문구 안의 낱말을 뒤지지 않는다 — 그 모듈의 규칙).
        #   ★`auth` 가 아닌 회는 종전과 한 바이트도 같다(§178)★ 네트워크가 한 번
        #   끊긴 것(`timeout`·`connection`)이나 ⟪가릴 근거가 없는 것⟫(`unknown`)
        #   을 「키를 확인하세요」 로 말하면 멀쩡한 계좌에 ★없는 병★ 을 적는다.
        #   ★주문을 막지 않는다★ 이 칸을 읽는 자리는 고객이 읽는 쪽지 둘
        #   (`broker_auth_start_note`·`get_runtime_auth_note`)뿐이고, 엔진의
        #   게이트(`_broker_valid_until`·`status`·`last_error`)는 0줄이다.
        if upstream_error_kind(exc) == "auth":
            rt.mark_broker_auth_failed(safe_error_detail(exc))
        logger.debug(
            f"[InstanceSync] #{inst_id} 잔고 조회 실패({delay:.0f}초 쉼): {exc}"
        )
        return None

    # 받아 냈으면 쉬는 시각을 지운다 — 사정이 풀린 뒤 이유 없이 늦지 않는다.
    _balance_retry_after.pop(inst_id, None)

    # ★증권사가 방금 답했다 — 얼어붙은 옛 거절을 지운다 (2026-10-14)★
    #   `instance_manager._validate_broker_cached` 는 ⟪인스턴스 수명에 딱 한 번⟫
    #   불린다(호출자는 `_init_broker` 한 곳이다 — 소스로 셌다). 그래서 [시작]
    #   때 한 번 빗나간 거절(호출 제한·일시 장애)이 멀쩡한 계좌에 ★영영★ 붙어
    #   목록의 `stop_notice` 가 「증권사 인증 확인에 실패했습니다 … 키·시크릿 …
    #   확인해 주세요」 를 계속 적었다. 다시 묻는 자리가 ★여기★ 다 — 바로 위
    #   `get_balance()` 가 그 검증이 쓰는 ⟪같은 호출⟫ 이라, 증권사 호출은
    #   ★0회 늘지 않는다★.
    #   ★실패는 여기서 ⟪거절⟫ 로 적지 않는다(§178)★ 조회 실패는 네트워크가 한 번
    #   끊긴 것일 수도 있다 — 위 `except` 는 종전대로 쉬는 시각만 적는다.
    rt.mark_broker_auth_ok()

    # 응답 정규화 — 증권사(AccountBalance) vs 코인(CryptoBalance) 통일
    asset = 0.0
    pnl = 0.0
    pnl_rate = 0.0
    pnl_known = True
    holdings: list[Dict[str, Any]] = []

    if hasattr(balance, "total_asset"):
        asset = float(balance.total_asset or 0)
        pnl = float(getattr(balance, "total_pnl", 0) or 0)
        pnl_rate = float(getattr(balance, "total_pnl_rate", 0) or 0)
        for h in (getattr(balance, "holdings", []) or []):
            holdings.append({
                "code": getattr(h, "stock_code", "") or getattr(h, "code", ""),
                "name": getattr(h, "stock_name", "") or getattr(h, "name", ""),
                "qty": float(getattr(h, "quantity", 0) or 0),
                "avg_price": float(getattr(h, "avg_price", 0) or 0),
                "current_price": float(getattr(h, "current_price", 0) or 0),
                "eval": float(getattr(h, "eval_amount", 0) or 0),
                "pnl": float(getattr(h, "profit", 0) or 0),
                "pnl_rate": float(getattr(h, "profit_rate", 0) or 0),
            })
    elif hasattr(balance, "total_krw"):
        krw = float(balance.total_krw or 0)
        coin_eval = sum(
            float(getattr(b, "eval_amount", 0) or 0)
            for b in (getattr(balance, "holdings", []) or [])
        )
        asset = krw + coin_eval
        for b in (getattr(balance, "holdings", []) or []):
            holdings.append({
                "code": getattr(b, "currency", "") or getattr(b, "symbol", ""),
                "name": getattr(b, "currency", "") or getattr(b, "symbol", ""),
                "qty": float(getattr(b, "balance", 0) or getattr(b, "qty", 0) or 0),
                "avg_price": float(getattr(b, "avg_buy_price", 0) or 0),
                "current_price": float(getattr(b, "current_price", 0) or 0),
                "eval": float(getattr(b, "eval_amount", 0) or 0),
                "pnl": float(getattr(b, "profit", 0) or 0),
                "pnl_rate": float(getattr(b, "profit_rate", 0) or 0),
            })
    elif isinstance(balance, dict) and not getattr(rt.broker, "_mock", False):
        # ★글로벌 거래소(CCXT) — dict 응답을 해석한다★ (2026-09-05 조각 ㋿¹⁷⁴)
        #   `unified_registry` 의 `ac=='spot'`/`ac=='futures'` 갈래가 인스턴스 키로
        #   `SpotCCXTAdapter`/`CCXTAdapter` 를 열므로 이 자리에는 이미 **고객 실계좌의
        #   잔고**가 와 있었다. 직전 조각 ㋿¹⁷³‴ 가 '해석 못 하면 방송하지 않는다' 로
        #   거짓 0 을 막았고, 여기서 해석을 붙인다.
        #   ★모의(`_mock`) 어댑터는 여기 안 들어온다★ 그때 `get_balance()` 는
        #   `MOCK_BALANCE`(하드코딩 5,000 USDT)를 돌려준다 — 실잔고로 방송하면
        #   고객이 넣은 적 없는 돈이 화면에 뜬다(§178). 모의 계좌는 종전대로
        #   「아직 받지 못했습니다」이고, 그 자리는 별도 조각(㋿¹⁷³‴ᵇ)이다.
        norm = normalize_ccxt_balance(balance)
        if norm is None:
            # ★평가할 수단이 있으면 평가한다★ (2026-09-05 조각 ㋿¹⁷⁶) 정산 통화 밖
            #   코인(BTC·ETH…)이 있으면 위 정규화는 `None` 이다 — ccxt 잔고가 수량만
            #   주기 때문이다. 그 수량에 **공개 시세**를 곱하면 값이 나온다(국내 코인
            #   갈래가 이미 같은 방식이다). 못 받은 시세는 0 으로 세지 않는다 —
            #   `_settle_prices` 가 그 심볼을 빼고 오면 정규화가 다시 `None` 이다.
            #   ★심볼 표기는 시장이 정한다★ (2026-09-05 조각 ㋿¹⁸⁷) 현물은
            #   `BTC/USDT` 지만 ccxt 선물의 통일 심볼은 `BTC/USDT:USDT` 다. 종전에는
            #   선물 지갑에도 현물 표기로 물어, 정산 통화 밖 코인(마진으로 넣어 둔
            #   BTC·BNB…)을 담아 둔 고객은 `fetch_tickers` 가 그 키로 답하지 않아
            #   시세를 못 받고 → 정규화가 `None` → **평가금액이 영영 안 떴다.**
            market_type = ccxt_market_type(rt.broker)
            symbols = unvalued_ccxt_symbols(balance, market_type)
            if symbols:
                prices = await _settle_prices(inst_id, rt.broker, symbols)
                if prices:
                    norm = normalize_ccxt_balance(balance, prices, market_type)
        if norm is None:
            logger.debug(
                f"[InstanceSync] #{inst_id} CCXT 잔고를 해석하지 못해 건너뜀 "
                f"(정산 통화 없음/시세를 못 받은 코인 보유)"
            )
            return None
        # ★'오늘 손익' 은 싣지 않는다★ ccxt 잔고에 그런 값이 없다. 아래에서 키를
        #   아예 빼므로 데스크톱(`useBackendWS`)이 `pnlSynced` 를 켜지 않고,
        #   '오늘 수익' 칸·KPI 는 종전대로 「아직 받지 못했습니다」라 말한다.
        #   ★통화는 프런트가 자산군으로 안다★ `scheduledCurrency` 가 `spot`·`futures`
        #   를 `USD` 로 가르고 표·KPI·탭줄이 전부 통화별로 나눠 센다(조각 ㋿¹⁷ᵃ) —
        #   그래서 이 값에 환율을 곱하지 않는다(폴백 상수가 섞인다).
        asset = norm["total"]
        pnl_known = False
    else:
        # ★모양을 모르는 응답을 0 으로 지어내지 않는다★ (2026-09-05 조각 ㋿¹⁷³‴ · §178)
        # 위 두 갈래는 증권사(`AccountBalance.total_asset`)와 국내 코인
        # (`CryptoBalance.total_krw`) 두 모양만 안다. 그런데 글로벌 거래소 어댑터는
        # **dict** 를 돌려준다 — `ccxt_adapter.py` `fetch_balance({"type": "future"})` ·
        # `spot_ccxt_adapter.py` `fetch_balance({"type": "spot"})` (ccxt 원본 형식).
        # dict 에는 그 속성이 없어 두 갈래를 다 건너뛰고, 종전에는 `asset=0.0` ·
        # `pnl=0.0` · `holdings=[]` 인 스냅샷이 **그대로 broadcast** 됐다.
        # 데스크톱은 `snap.asset`·`snap.pnl` 이 `null` 이 아니면 `assetSynced`·
        # `pnlSynced` 를 켜므로(`useBackendWS.ts`), 바이낸스·바이비트·OKX·코인베이스·
        # 크라켄·쿠코인 계좌가 매매화면 탭줄 「전체」와 통합 대시보드 KPI 에서
        # **'받았다'** 로 세어져 0 이 합계에 들어갔고, '오늘 수익' 칸은 초록 `+0원` 을
        # 단정했다 — 백엔드가 그 잔고를 **해석한 적이 없는데** 잰 값처럼 말한 것이다.
        # 해석하지 못했으면 방송하지 않는다. 그러면 화면은 종전 그대로
        # 「아직 받지 못했습니다」라 말하고, 통합 대시보드 표는 왜 비었는지
        # (`GLOBAL_EXCHANGE_NOTE`) 이미 한 줄로 밝힌다.
        # ★2026-09-05 조각 ㋿¹⁷⁴ — 위에 세 번째 갈래가 붙었다★ ccxt dict 는 이제
        # `normalize_ccxt_balance` 가 정산 통화 총액으로 읽는다. 여기 남는 것은
        # **그 정규화도 못 읽은** 응답이다(정산 통화 없음 · 평가 수단 없는 코인 보유 ·
        # 모의 어댑터의 `MOCK_BALANCE` · dict 도 두 모델도 아닌 모양).
        logger.debug(
            f"[InstanceSync] #{inst_id} 잔고 응답 형식을 해석하지 못해 건너뜀: {type(balance).__name__}"
        )
        return None

    snapshot: Dict[str, Any] = {
        "instance_id": inst_id,
        "asset": asset,
        "holdings": holdings,
        "ts": time.time(),
    }
    # 손익을 실제로 읽은 갈래에서만 싣는다 — 없는 키는 프런트가 '아직 못 받음' 으로
    # 정확히 판정한다(`useBackendWS.handleInstanceSync`). 0 을 넣으면 재 본 적 없는
    # 값이 초록 `+0원` 으로 단정된다(§178).
    if pnl_known:
        snapshot["pnl"] = pnl
        snapshot["pnl_rate"] = pnl_rate
    _balance_cache[inst_id] = snapshot
    _last_sync[inst_id] = snapshot["ts"]
    return snapshot


#: 루프 몸통이 연속으로 실패했을 때 다음 회까지 쉴 초. 성공하면 즉시 0 으로 돌아간다.
_LOOP_BACKOFF_BASE_SEC = 2.0
_LOOP_BACKOFF_MAX_SEC = 30.0
#: 정상일 때 깨어나는 간격 — 자산군별 폴링 주기(1~3초)를 놓치지 않으려면 이 정도로
#: 짧아야 한다. 문제는 이 값이 **실패했을 때도 그대로였다**는 것이다.
_LOOP_TICK_SEC = 0.5


def _loop_sleep_seconds(consec_failures: int) -> float:
    """이번 바퀴 뒤 몇 초 쉴지. (2026-09-28 — DB 쿼터 초과가 이 루프를 초당 2번 두드렸다)

    ★어쩌다 봤나★ Neon 이 "account or project has exceeded the quota" 로 연결을
    거절하는 동안, 이 루프는 실패해도 그냥 `await asyncio.sleep(0.5)` 하고 다시
    시도했다 — 초당 2번, 하루 17만 번 넘게. 컴퓨트 시간·커넥션 수로 한도를 매기는
    Neon 에서, 이 재시도 자체가 **한도를 다 쓴 원인이자 리셋돼도 금방 다시 채우는
    이유**였을 수 있다. 근거 없이 «그럴 것이다» 로 고치지 않는다 — 다만 실패
    상태에서 초당 2번 두드리는 것이 정상적인 부하일 수는 없다.

    ★성공하면 즉시 원래 간격으로★ 실패가 길게 이어지는 것을 벌하는 것이지,
    한 번 실패했다고 계속 느리게 도는 것은 고객의 실시간성을 깎는다.
    """
    if consec_failures <= 0:
        return _LOOP_TICK_SEC
    return min(_LOOP_BACKOFF_MAX_SEC, _LOOP_BACKOFF_BASE_SEC * (2 ** (consec_failures - 1)))


def _due_with_owner(
    jobs: "list[tuple[int, float, Optional[int]]]", now: float
) -> "list[tuple[int, Optional[int]]]":
    """이번 바퀴에 돌릴 «인스턴스와 그 주인» 짝 — **순서를 지켜** 돌려준다.

    ★왜 함수로 떼어 놨나★ 스냅샷은 이 짝으로만 주인을 찾는다. 짝이 한 칸이라도
    어긋나면 **남의 잔고가 남에게 간다** — 고치려는 그 결함이 모양만 바꿔 되살아난다.
    시험이 그 순서를 못 박을 수 있게 순수 함수로 둔다.
    """
    return [
        (inst_id, owner_id)
        for inst_id, interval, owner_id in jobs
        if _is_due(inst_id, interval, now)
    ]


async def _broadcast_snapshot(snapshot: Dict[str, Any], user_id: Optional[int]) -> None:
    """이 스냅샷을 **그 계좌 주인의 인증 연결에만** 보낸다.

    ★종전에 무엇이 나갔나(2026-09-30 · 소스로 셌다)★ 여기는 `broadcast_all` 이었다 —
    한 고객의 **보유 종목·수량·평균단가·평가금액·평가손익**(`holdings`)과 총자산이
    1~3초마다 **접속한 모든 소켓**으로 나갔다. 폰의 주 소켓은 토큰을 아예 안 싣고
    맺으므로(`alpha-mobile/src/services/websocket.ts`) 그 「모든 소켓」에는
    **로그인하지 않은 연결까지** 들어 있었다.

    ★같은 판정이 이 저장소에 이미 있다★ `ws/realtime.py:105` 가 체결 알림에
    「여기서 `broadcast_all` 을 쓰면 한 사람의 주문번호·종목·수량·단가가 다른
    고객에게도 간다」고 적고 `send_to_user` 한 벌을 세워 두었다. 잔고 스냅샷은
    같은 등급의 값인데 그 한 벌을 안 쓰고 있었다 — 새 판정을 짓지 않고 그것을 쓴다.

    ★주인을 모르면 «아무에게도» 안 보낸다(§178)★ 모른다고 전체 방송으로 되돌리면
    그것이 바로 고치려는 그 결함이다. 그 회는 화면이 종전대로 「아직 받지 못했습니다」다.
    """
    if user_id is None:
        logger.warning(
            "[InstanceSync] 인스턴스 #%s 의 주인을 몰라 스냅샷을 보내지 않았다",
            snapshot.get("instance_id"),
        )
        return
    try:
        from app.ws.realtime import manager as ws_manager
        await ws_manager.send_to_user(user_id, {"type": "instance_sync", "data": snapshot})
    except Exception as exc:  # noqa: BLE001
        logger.debug(f"[InstanceSync] 스냅샷 전송 실패: {exc}")


async def run_instance_sync_loop() -> None:
    """전체 인스턴스 동기화 루프.

    매 0.5초마다 깨어나서, 각 인스턴스 자산군별 폴링 주기에 도달한 인스턴스만 sync.
    """
    logger.info("[InstanceSync] 인스턴스 sync 루프 시작 (자산군별 1~3초 주기)")
    consec_failures = 0
    while True:
        try:
            db = SessionLocal()
            try:
                running = db.query(InstanceModel).filter(
                    InstanceModel.status.in_(["running", "paused"])
                ).all()
                # asset_class & interval map
                # ★주인을 같은 조회에서 집어 둔다★ 스냅샷은 그 사람의 인증 연결에만
                #   나간다(`_broadcast_snapshot`) — 나중에 따로 물으면 DB 를 한 번 더
                #   두드리고, 이 루프는 0.5초마다 돈다.
                jobs = [
                    (
                        inst.id,
                        SYNC_INTERVAL_BY_ASSET.get(
                            getattr(inst, "asset_class", None) or "stock",
                            DEFAULT_INTERVAL,
                        ),
                        getattr(inst, "user_id", None),
                    )
                    for inst in running
                ]
            finally:
                db.close()

            due = _due_with_owner(jobs, time.time())
            if due:
                results = await asyncio.gather(
                    *(_sync_one(inst_id) for inst_id, _ in due), return_exceptions=True
                )
                for (_inst_id, owner_id), snap in zip(due, results):
                    if isinstance(snap, dict):
                        await _broadcast_snapshot(snap, owner_id)
            consec_failures = 0
        except Exception as exc:  # noqa: BLE001
            consec_failures += 1
            logger.warning(f"[InstanceSync] loop error: {exc}")
        await asyncio.sleep(_loop_sleep_seconds(consec_failures))

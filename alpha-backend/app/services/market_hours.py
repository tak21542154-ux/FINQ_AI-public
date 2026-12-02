"""자산군별 거래시간 — 지금 주문을 받아도 되는 때인지 판정한다.

★왜 필요한가★ 모의투자에 거래시간 개념이 아예 없었다. 새벽 6시 54분에 삼성전자
시장가 매수를 넣으면 **전일 종가로 체결되고 성공으로 보고**됐다. 실제 증권사는
"장 시간이 아닙니다"로 거부한다. 체험 고객이 실전으로 넘어가면 같은 주문이
거부되므로, 모의에서 배운 것이 실전에서 통하지 않는다.

★설계★ 닫혀 있다고 아무것도 못 하게 막지는 않는다. 실전과 같은 두 갈래를 준다:
  · 시장가 → 거부. 다음 개장 시각을 알려준다.
  · 지정가 → 예약주문으로 대기 등록. 개장 후 시세에 닿으면 체결된다.
체험이 저녁·주말에 몰린다는 점을 생각하면 전부 거부하는 쪽이 오히려 비현실적이다.

★공휴일★ 휴장일 달력은 `market_holidays` 에 표로 둔다(음력·대체공휴일·임시
공휴일은 규칙으로 계산할 수 없다). **아는 해만** 반영하고, 모르는 해는 예전처럼
평일이면 열린 것으로 보되 `caveat` 로 그 사실을 말한다.

★한계를 분명히 적는다(§178)★
  · **달력에 없는 해는 공휴일을 모른다.** 그 해에는 설날·추석·독립기념일에도
    열려 있다고 판정한다 — `caveat` 가 화면에 그대로 나간다.
  · **새로 지정되는 임시공휴일은 표에 없다.** 표를 만든 뒤 정부가 지정한 날은
    반영되지 않는다.
  · 미국 조기폐장(추수감사절 다음날·크리스마스 이브 13:00)은 **달력이 있는 해만**
    반영한다. 없는 해는 16:00 까지 열린 것으로 본다.
  · 국내 **수능일은 정규장이 10:00~16:30 으로 1시간씩 순연**된다 — 달력이 있는
    해만 반영한다. 없는 해는 09:00~15:30 으로 본다.
  · 국내 시간외단일가·장전 동시호가는 다루지 않는다. 정규장만 본다.
  · **국내 선물·옵션은 정규장(09:00~15:45)만 안다.** 최종거래일(만기) 종목별
    거래종료 시각 표가 없고, 야간·글로벌 파생 거래시간도 다루지 않는다 —
    `caveat` 로 그 사실을 함께 내보낸다.

★미국 서머타임을 직접 계산하는 이유★ ``zoneinfo`` 는 tz 데이터베이스가 있어야
동작하는데, 리눅스 컨테이너에서 그게 빠져 있으면 ``ZoneInfo`` 가 예외를 던진다.
거래시간 판정이 실패하면 **주문 경로 전체가 죽는다.** 미국 서머타임 규칙은
2007년부터 '3월 둘째 일요일 ~ 11월 첫째 일요일'로 고정이라 직접 계산하는 편이
의존성 없이 확실하다. ``test_market_hours`` 가 zoneinfo 와 대조해 검증한다.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Optional

from app.services import market_holidays

KST = timezone(timedelta(hours=9))

#: `times` 의 빈 값 — 거래일이 아니거나(주말·휴장일) 모르는 창은 전부 None.
_EMPTY_TIMES = {"open": None, "close": None, "after_market_end": None, "special": None}

#: 24시간 도는 자산군 — 암호화폐는 주말에도 쉬지 않는다.
ALWAYS_OPEN = frozenset({"crypto", "spot", "futures"})


@dataclass(frozen=True)
class MarketSession:
    """지금 이 자산군이 열려 있는가."""

    market: str
    is_open: bool
    #: 화면에 그대로 띄울 수 있는 문구. 예 "정규장" / "장 마감 (다음 개장 08/24 09:00)"
    label: str
    #: 다음 개장 시각(KST). 항상 열린 자산군은 ``None``.
    next_open: Optional[datetime] = None
    #: 정규장 시간표 설명. 예 "평일 09:00~15:30 (KST)"
    schedule: str = ""
    #: 공휴일을 반영하지 못한다는 사실. 화면이 단정하지 않도록 함께 내보낸다.
    caveat: str = ""
    #: 그 날 **장후 시간외단일가** 창이 평소(16:00~18:00)와 다르면
    #: ``{"open": "17:00", "close": "18:00", "reason": "수능"}``. 평소와 같거나
    #: 그 창이 없는 자산군이면 ``None`` — `Venue.hours_today` 와 **같은 꼴**이다.
    #:
    #: ★왜 실어 보내나 — 이 창을 아는 곳이 화면뿐이었다★ 정규장은 서버가 판정해
    #: 내려주지만 시간외단일가는 이 모듈의 판정 대상이 아니어서, PC 상태바가
    #: **16:00~18:00 을 제 코드에 못박아** 「시간외」 배지를 그렸다
    #: (`components/trading/StatusBar.getKstMarketState`). 그래서 수능일
    #: **16:30~17:00** — 정규장은 16:30 에 닫혔고 시간외단일가는 17:00 에야
    #: 열리는 그 30분 — 에 「시간외」 라고 적었다. 고객은 그 배지를 보고 주문을
    #: 넣고 기다린다.
    #: ★달력을 화면에 베끼게 하지 않는다★ 휴장일·특례 시간표의 진실원본은
    #: `services/market_holidays` 하나다(`marketSessionBadge.ts` 머리말이 같은
    #: 말을 적어 두었다). 그래서 **그 날만 다른 창**을 서버가 말해 주고, 화면은
    #: 평소 창을 기본값으로만 갖는다.
    after_hours_today: Optional[dict] = None
    #: 장 상태를 한 낱말로. ``preopen``(개장 60분 전~개장) · ``regular`` ·
    #: ``afterhours``(장후 시간외단일가 창 — `after_hours_today` 와 같은 출처,
    #: 파생에는 이 창이 없어 절대 나오지 않음) · ``closed``.
    #:
    #: ★왜 필요했나 — 클라가 수능일 같은 특례를 다시 계산하고 있었다★ `is_open`
    #: 만으로는 "개장 임박"·"시간외"를 구분할 수 없어, 데스크톱 상태바가 요일·시각으로
    #: 다시 계산했다(`StatusBar.getKstMarketState`). 그 계산은 달력(수능일 등)을
    #: 모른다 — 이 모듈이 아는 것을 그대로 내보낸다.
    mode: str = "closed"
    #: 오늘(그 자산군의 현지 달력)이 거래일인가. 주말·휴장일이면 False. 24시간
    #: 자산군(코인 등)은 거래일 경계가 없어 항상 True.
    is_trading_day: bool = False
    #: 오늘의 시각표(KST, 'HH:MM'). 거래일이 아니면 전부 None(§178 — 없는 걸
    #: 있는 척하지 않는다). ``special`` 은 그 날 시각표가 평소와 다른 사유
    #: (예: "수능") — 평소와 같으면 None.
    times: dict = field(default_factory=lambda: dict(_EMPTY_TIMES))

    def as_dict(self) -> dict:
        return {
            "market": self.market,
            "is_open": self.is_open,
            "label": self.label,
            "next_open": self.next_open.isoformat() if self.next_open else None,
            "schedule": self.schedule,
            "caveat": self.caveat,
            "after_hours_today": self.after_hours_today,
            "mode": self.mode,
            "is_trading_day": self.is_trading_day,
            "times": self.times,
        }


# ── 미국 동부 시간 ─────────────────────────────────────────────────────────

def _nth_weekday(year: int, month: int, weekday: int, n: int) -> datetime:
    """그 달의 n번째 <weekday> (weekday: 월=0 … 일=6). tz 없는 naive."""
    d = datetime(year, month, 1)
    shift = (weekday - d.weekday()) % 7
    return d + timedelta(days=shift + 7 * (n - 1))


def us_eastern_offset_hours(utc: datetime) -> int:
    """미국 동부 UTC 오프셋(-4 서머타임 / -5 표준시).

    전환은 **현지 기준** 3월 둘째 일요일 02:00(=07:00 UTC)에 시작해
    11월 첫째 일요일 02:00(=06:00 UTC, 이미 EDT라 -4)에 끝난다.
    """
    y = utc.year
    start = _nth_weekday(y, 3, 6, 2) + timedelta(hours=7)   # 07:00 UTC
    end = _nth_weekday(y, 11, 6, 1) + timedelta(hours=6)    # 06:00 UTC
    naive = utc.replace(tzinfo=None)
    return -4 if start <= naive < end else -5


def _minutes(dt: datetime) -> int:
    return dt.hour * 60 + dt.minute


# ── 자산군별 판정 ──────────────────────────────────────────────────────────

_KR_OPEN, _KR_CLOSE = 9 * 60, 15 * 60 + 30          # 09:00 ~ 15:30 KST
_US_OPEN, _US_CLOSE = 9 * 60 + 30, 16 * 60          # 09:30 ~ 16:00 ET

#: 국내 선물·옵션(KRX 파생)은 **주식보다 15분 늦게** 닫는다 — 09:00~15:45.
#: 이 15분을 주식 시간표로 답하면 15:30~15:45 에 **열려 있는 장을 「장 마감」이라고**
#: 말하게 된다(이 저장소가 이미 같은 값을 적어 뒀다 —
#: `engine/scheduled_strategy_engine.py` 「KRX 파생 정규장은 09:00~15:45 뿐」).
_KRD_CLOSE = 15 * 60 + 45
#: 이 시간표를 쓰는 자산군. 휴장일 달력·개장 시각은 주식과 같다(KRX 공통).
KR_DERIVATIVES = frozenset({"kr_futures", "kr_options"})

#: 파생에만 붙는 단서 — 정규장 시간표만으로는 못 말하는 것(§178).
#: 최종거래일(만기)의 거래종료는 종목별로 다르고(코스피200 옵션 등) 이 모듈은
#: 그 표를 갖고 있지 않다. 「15:45 까지 열려 있다」고 단정하지 않기 위해 함께 내보낸다.
_CAVEAT_KRD = ("국내 선물·옵션은 최종거래일 등 종목에 따라 거래종료 시각이 다를 수 있습니다 "
               "— 정규장 시간표만 반영합니다.")

#: 휴장일 달력이 **없는 해**의 안내. 화면이 '정규장' 을 단정하지 않도록 함께 나간다.
_CAVEAT_UNKNOWN = "공휴일 휴장은 반영하지 못합니다 — 휴장일에는 주문이 대기 상태로 남습니다."
#: 달력이 **있는 해**의 안내. 반영됐다고 끝내지 않는다 — 표를 만든 뒤 지정되는
#: 임시공휴일은 담을 수 없다는 사실을 남긴다(§178).
_CAVEAT_KNOWN = "휴장일 달력이 반영되어 있습니다 — 이후 새로 지정되는 임시공휴일은 반영되지 않을 수 있습니다."


def _caveat(market: str, *years: int) -> str:
    """관련된 해를 **전부** 아는 경우에만 '반영됨' 이라고 말한다.

    지금은 알아도 다음 개장이 표에 없는 해로 넘어가면 그 판정은 근거가 없다.
    (예: 12월 31일 밤에 보는 '다음 개장 01/02' — 새해 달력이 없으면 모르는 것이다.)
    """
    return _CAVEAT_KNOWN if all(market_holidays.covers(market, y) for y in years) else _CAVEAT_UNKNOWN


def _next_open_day(market: str, d):
    """``d`` 부터 세어 **처음 열리는 날**. 주말과 휴장일을 건너뛴다.

    ★반드시 끝나야 한다★ 표가 잘못돼 한 해가 통째로 휴장이면 무한 루프가 되고
    거래시간 판정이 멈추면 주문 경로 전체가 죽는다. 30일이면 어떤 연휴보다 길다 —
    그래도 못 찾으면 마지막 후보를 그대로 돌려주고 판정을 멈추지 않는다.
    """
    from datetime import timedelta as _td
    for _ in range(30):
        if d.weekday() < 5 and not market_holidays.is_holiday(market, d.date()):
            return d
        d = d + _td(days=1)
    return d


def _hhmm(minutes: int) -> str:
    return f"{minutes // 60:02d}:{minutes % 60:02d}"


def _et_minutes_to_kst_hhmm(et: datetime, minutes: int) -> str:
    """미국 동부 그 날의 분(минут) 시각을 KST 'HH:MM' 로.

    ``times`` 는 전 자산군이 **KST** 로 통일되어 있다(수용기준). ``et`` 는 이미
    그 날 올바른 오프셋(서머타임 포함)을 가진 시각이라, 시·분만 바꿔 끼우고
    KST 로 환산하면 날짜가 넘어가도(22:30 KST 가 다음날 09:30 ET) 맞는 값이 된다.
    """
    local = et.replace(hour=minutes // 60, minute=minutes % 60, second=0, microsecond=0)
    kst = local.astimezone(KST)
    return _hhmm(kst.hour * 60 + kst.minute)


def _us_schedule(early: Optional[tuple]) -> str:
    """정규장 시간표 설명. 조기폐장일이면 **그 날의 실제 마감**을 쓴다."""
    base = "평일 09:30~16:00 (미국 동부)"
    if early:
        return f"{base} · 이 날은 {_hhmm(early[1])} 조기폐장 — {early[0]}"
    return base


def _kr_schedule(special: Optional[tuple], close_m: int = _KR_CLOSE) -> str:
    """정규장 시간표 설명. 시간이 바뀌는 날이면 **그 날의 실제 개장·마감**을 쓴다.

    ``close_m`` 은 그 자산군의 평소 마감이다(주식 15:30 · 파생 15:45). 파생에
    주식 시간표를 적으면 화면이 15분을 잘못 말한다.
    """
    base = f"평일 09:00~{_hhmm(close_m)} (KST)"
    if special:
        return f"{base} · 이 날은 {_hhmm(special[1])}~{_hhmm(special[2])} — {special[0]}"
    return base


def _kr_hours(market: str, day_special: Optional[tuple]) -> tuple:
    """그 날의 (개장분, 마감분, 화면에 쓸 special 튜플).

    ★파생의 «시간표가 바뀌는 날»은 주식 표를 그대로 쓰지 않는다★ 수능일 표
    (`market_holidays._KR_SPECIAL`)는 **주식 정규시장** 기준이고, 그 모듈은 스스로
    「파생상품·금시장은 이 모듈 범위가 아니다」라고 적어 두었다. 그렇다고 그 날만
    평소 시간표로 답하면 **10:00 개장을 09:00 이라고** 말하게 되므로(1시간 순연은
    거래소가 정규시장 전체에 적용한다), **주식과 같은 폭으로 밀되** 자산군의
    평소 마감을 기준으로 민다 — 15:45 마감이 1시간 밀리면 16:45 다.
    단정하지 않도록 사유에 그 사실을 남긴다.
    """
    close_base = _KRD_CLOSE if market in KR_DERIVATIVES else _KR_CLOSE
    if not day_special:
        return _KR_OPEN, close_base, None
    if market not in KR_DERIVATIVES:
        return day_special[1], day_special[2], day_special
    shifted = (day_special[0], day_special[1], close_base + (day_special[2] - _KR_CLOSE))
    return shifted[1], shifted[2], shifted


def _kr_caveat(deriv: bool, special: Optional[tuple], *years: int) -> str:
    """주식 달력 단서 + 파생에만 해당하는 단서.

    ★파생은 «달력이 있다»로 끝내지 않는다★ 최종거래일 거래종료를 모르고,
    시간표가 바뀌는 날은 주식과 같은 폭으로 민 **추정**이다. 화면이 단정하지
    않도록 그 사실을 함께 내보낸다(§178).
    """
    base = _caveat("kr_stock", *years)
    if not deriv:
        return base
    parts = [base, _CAVEAT_KRD]
    if special:
        parts.append(f"{special[0]}일 시간표는 주식과 같은 폭으로 순연한 값입니다 "
                     f"— 파생 공지는 따로 확인해 주세요.")
    return " ".join(parts)


def _kr_after_hours_today(market: str, day) -> Optional[dict]:
    """그 날 **장후 시간외단일가** 창이 평소와 다르면 그 창, 같으면 ``None``.

    ★파생에는 이 창이 없다★ `market_holidays._AFTER_TABLE` 은 `kr_stock` 하나만
    담고, 이 모듈도 파생의 시간외단일가를 다루지 않는다. 파생에 주식 창을
    옮겨 적으면 **없는 창을 열어 주는** 셈이다(§178 — 모르는 것을 말하지 않는다).

    ★모르는 해는 ``None``★ `special_after_hours` 가 그렇게 답한다 — 모른다고
    평소 창을 잘라 내면 실제로 접수되는 주문을 고객이 잃는다.
    """
    if market in KR_DERIVATIVES:
        return None
    sp = market_holidays.special_after_hours("kr_stock", day)
    if not sp:
        return None
    return {"open": _hhmm(sp[1]), "close": _hhmm(sp[2]), "reason": sp[0]}


def _kr_after_hours_window_minutes(deriv: bool, day) -> tuple:
    """`mode` 판정용 — 장후 시간외단일가 창을 **분 단위**로.

    파생은 이 창이 없다(``_kr_after_hours_today`` 와 같은 이유). 평소 창은
    데스크톱이 지금 하드코딩해 둔 16:00~18:00(`StatusBar.getKstMarketState`)과
    같다 — 그 하드코딩을 걷어낼 때도 이 모듈의 값과 달라지면 안 된다.
    """
    if deriv:
        return None, None
    sp = market_holidays.special_after_hours("kr_stock", day)
    if sp:
        return sp[1], sp[2]
    return 16 * 60, 18 * 60


def _kr_after_market_end(deriv: bool, after_today: Optional[dict]) -> Optional[str]:
    """`times.after_market_end` — 그 날 장후 시간외단일가 **마감**. 파생은 None."""
    if deriv:
        return None
    return after_today["close"] if after_today else "18:00"


def _kr_session(now_kst: datetime, market: str = "kr_stock") -> MarketSession:
    """KRX 시간표. ``market`` 이 파생(`kr_futures`·`kr_options`)이면 마감이 15:45 다.

    ★휴장일 달력은 한 벌이다★ KRX 는 주식과 파생이 **같은 날** 쉰다. 달력을
    자산군별로 복사하면 해가 바뀔 때 한쪽만 낡는다 — `kr_stock` 표를 그대로 본다.
    """
    deriv = market in KR_DERIVATIVES
    holiday = market_holidays.holiday_name("kr_stock", now_kst.date())
    # ★수능일은 개장이 1시간 늦다★ 09:00~10:00 을 '정규장' 이라고 말하면 예약매매가
    #   닫힌 장에 30초마다 주문을 내 전부 거절당하고(3연속이면 서킷브레이커로 전략
    #   영구 정지), 반대로 15:30~16:30 은 **실제로 열린 장을 막아** 고객이 접수되는
    #   주문을 한 시간 잃는다. 뒤쪽이 더 나쁘다.
    raw_special = market_holidays.special_hours("kr_stock", now_kst.date())
    open_m, close_m, special = _kr_hours(market, raw_special)
    tradable = now_kst.weekday() < 5 and holiday is None
    m = _minutes(now_kst)
    # ★장후 시간외단일가 창은 정규장과 **같은 폭으로 밀지 않는다**★ 수능일 정규장은
    #   통째로 1시간 순연하지만 시간외단일가는 **개시만** 밀리고 마감은 18:00 그대로다
    #   (`market_holidays._KR_SPECIAL_AFTER` 출처 세 곳). 그 창을 아는 곳이 화면뿐이라
    #   생긴 30분의 거짓을 이 칸이 닫는다 — `MarketSession.after_hours_today` 머리말.
    after_today = _kr_after_hours_today(market, now_kst.date())
    if tradable and open_m <= m <= close_m:
        # 열려 있어도 오늘 시간표가 다르면 **미리** 말한다 — 마감 뒤에 알려주면 늦다.
        label = (f"정규장 — 오늘은 {special[0]}이라 {_hhmm(close_m)} 마감" if special
                 else "정규장")
        times = {
            "open": _hhmm(open_m), "close": _hhmm(close_m),
            "after_market_end": _kr_after_market_end(deriv, after_today),
            "special": special[0] if special else None,
        }
        return MarketSession(market, True, label, None,
                             _kr_schedule(special, _KRD_CLOSE if deriv else _KR_CLOSE),
                             _kr_caveat(deriv, special, now_kst.year),
                             after_today, mode="regular", is_trading_day=True, times=times)

    # 오늘 개장 전이면 오늘이 다음 개장일이다. 아니면 내일부터 세되
    # ★주말만 건너뛰던 자리다★ 휴장일을 개장일로 세면 그날이 예약주문의
    #   유효기간이 되고, 열리지도 않은 장에서 주문이 만료된다.
    if tradable and m < open_m:
        nxt_day = now_kst
    else:
        nxt_day = _next_open_day("kr_stock", now_kst + timedelta(days=1))
    nxt_open_m, _nxt_close_m, nxt_special = _kr_hours(
        market, market_holidays.special_hours("kr_stock", nxt_day.date()))
    nxt = nxt_day.replace(hour=nxt_open_m // 60, minute=nxt_open_m % 60,
                          second=0, microsecond=0)

    if holiday:
        head = f"휴장 — {holiday}"
    elif special and m > close_m:
        # '장 마감' 이라고만 하면 평소 15:30 에 닫힌 줄 안다. 왜 늦게 닫혔는지 남긴다.
        head = f"장 마감 — {special[0]}이라 {_hhmm(close_m)} 마감"
    elif special:
        head = f"개장 지연 — {special[0]}이라 오늘은 {_hhmm(open_m)} 개장"
    else:
        head = "장 마감"
    # 개장 전이라면 오늘 시간표를, 마감 뒤라면 **다음 개장일** 시간표를 보여준다.
    sched_special = special if (special and m < open_m) else nxt_special

    # ★`times` 는 «오늘»의 시각표다★ 거래일이 아니면(주말·휴장일) 오늘 자체에
    #   시각표가 없다 — None으로 "모른다"가 아니라 "없다"를 말한다(§178).
    if not tradable:
        mode = "closed"
        times = dict(_EMPTY_TIMES)
    else:
        times = {
            "open": _hhmm(open_m), "close": _hhmm(close_m),
            "after_market_end": _kr_after_market_end(deriv, after_today),
            "special": special[0] if special else None,
        }
        if m < open_m:
            # ★60분★ 데스크톱 상태바가 이미 '개장 임박' 을 쓰는 창과 같은 폭이다.
            mode = "preopen" if (open_m - m) <= 60 else "closed"
        else:
            ah_open_m, ah_close_m = _kr_after_hours_window_minutes(deriv, now_kst.date())
            mode = ("afterhours" if ah_open_m is not None and ah_open_m <= m < ah_close_m
                    else "closed")

    return MarketSession(
        market, False, f"{head} (다음 개장 {nxt:%m/%d %H:%M})", nxt,
        _kr_schedule(sched_special, _KRD_CLOSE if deriv else _KR_CLOSE),
        _kr_caveat(deriv, sched_special, now_kst.year, nxt.year),
        # ★«오늘» 의 창이다 — 다음 개장일 것으로 갈아 끼우지 않는다★ 이 칸을 읽는
        #   자리는 「지금 시간외단일가인가」 를 가리는 **지금** 의 판정이다.
        after_today,
        mode=mode, is_trading_day=tradable, times=times,
    )


def _us_session(now_utc: datetime) -> MarketSession:
    off = us_eastern_offset_hours(now_utc)
    et = now_utc.astimezone(timezone(timedelta(hours=off)))
    m = _minutes(et)
    # ★미국 휴장일은 **미국 동부 날짜**로 본다★ 한국 날짜로 보면 한국시간
    #   밤 22:30~다음날 05:00 인 정규장이 하루 밀려 엉뚱한 날을 막는다.
    holiday = market_holidays.holiday_name("us_stock", et.date())
    # ★조기폐장은 휴장이 아니다★ 그 날도 09:30 에 열린다 — 마감만 13:00 로 당겨진다.
    #   이걸 모르면 13:00~16:00 세 시간을 '정규장' 이라고 말하고, 그 사이 예약매매가
    #   30초마다 주문을 내 전부 거절당한다(3연속이면 서킷브레이커로 전략 영구 정지).
    early = market_holidays.early_close("us_stock", et.date())
    close_m = early[1] if early else _US_CLOSE

    tradable_us = et.weekday() < 5 and holiday is None
    if tradable_us and _US_OPEN <= m < close_m:
        # 열려 있어도 오늘이 조기폐장이면 **미리** 말한다 — 마감 뒤에 알려주면 늦다.
        label = f"정규장 — 오늘 {_hhmm(close_m)} 조기폐장 ({early[0]})" if early else "정규장"
        times = {
            "open": _et_minutes_to_kst_hhmm(et, _US_OPEN),
            "close": _et_minutes_to_kst_hhmm(et, close_m),
            "after_market_end": None,   # 미국은 이 모듈이 시간외단일가를 다루지 않는다.
            "special": early[0] if early else None,
        }
        return MarketSession("us_stock", True, label, None, _us_schedule(early),
                             _caveat("us_stock", et.year),
                             mode="regular", is_trading_day=True, times=times)

    nxt_et = et.replace(hour=9, minute=30, second=0, microsecond=0)
    if m >= close_m or et.weekday() >= 5 or holiday is not None:
        nxt_et += timedelta(days=1)
    nxt_et = _next_open_day("us_stock", nxt_et)
    # ★개장 시점의 오프셋으로 다시 환산한다★ 서머타임 전환 주말을 사이에 두면
    #   지금 오프셋으로 계산한 값이 한 시간 어긋난다.
    nxt_utc = nxt_et.replace(tzinfo=timezone(timedelta(hours=off))).astimezone(timezone.utc)
    off2 = us_eastern_offset_hours(nxt_utc)
    if off2 != off:
        nxt_utc = nxt_et.replace(
            tzinfo=timezone(timedelta(hours=off2))).astimezone(timezone.utc)
    nxt = nxt_utc.astimezone(KST)
    if holiday:
        head = f"휴장 — {holiday}"
    elif early and m >= close_m:
        # '장 마감' 이라고만 하면 평소 16:00 에 닫힌 줄 안다. 왜 일찍 닫혔는지 남긴다.
        head = f"조기폐장 — {early[0]} ({_hhmm(close_m)} 마감)"
    else:
        head = "장 마감"
    # 개장 전이라면 오늘 시간표를, 마감 뒤라면 **다음 개장일** 시간표를 보여준다.
    sched_early = early if (early and m < _US_OPEN) else market_holidays.early_close(
        "us_stock", nxt_et.date())

    if not tradable_us:
        mode = "closed"
        times = dict(_EMPTY_TIMES)
    else:
        times = {
            "open": _et_minutes_to_kst_hhmm(et, _US_OPEN),
            "close": _et_minutes_to_kst_hhmm(et, close_m),
            "after_market_end": None,
            "special": early[0] if early else None,
        }
        # ★미국은 개장만 60분 창을 본다★ 개장 지연이 없는 시장이라(마감만 당겨짐)
        #   `preopen` 은 정규장 시작 전 60분으로만 판정한다.
        mode = "preopen" if m < _US_OPEN and (_US_OPEN - m) <= 60 else "closed"

    return MarketSession(
        "us_stock", False, f"{head} (다음 개장 한국시간 {nxt:%m/%d %H:%M})", nxt,
        _us_schedule(sched_early), _caveat("us_stock", et.year, nxt_et.year),
        mode=mode, is_trading_day=tradable_us, times=times,
    )


def session(market: str, now: Optional[datetime] = None) -> MarketSession:
    """``market`` 이 지금 열려 있는지. ``now`` 는 tz 를 가진 시각(테스트용 주입)."""
    if market in ALWAYS_OPEN:
        return MarketSession(market, True, "24시간 거래", None, "연중무휴 24시간", "",
                             mode="regular", is_trading_day=True)

    now = now or datetime.now(timezone.utc)
    if now.tzinfo is None:
        raise ValueError("now 에는 시간대가 있어야 한다 — naive 시각은 오판의 원인이다.")

    if market == "us_stock":
        return _us_session(now.astimezone(timezone.utc))
    if market in KR_DERIVATIVES:
        return _kr_session(now.astimezone(KST), market)
    return _kr_session(now.astimezone(KST))


def is_open(market: str, now: Optional[datetime] = None) -> bool:
    return session(market, now).is_open


#: 자산군별 현지 시간대 — 거래일은 **현지 달력** 기준이다.
_LOCAL_TZ = {"kr_stock": KST}


def trading_date(market: str, now: Optional[datetime] = None) -> Optional[str]:
    """이 자산군이 지금 '어느 거래일 안에' 있는지 (YYYY-MM-DD, 현지 달력).

    ★무엇에 쓰나★ 예약(지정가) 주문의 유효기간이다. 실전 국내주식 지정가는
    **당일 유효**라 장 마감 시 미체결분이 자동 취소되고 증거금이 풀린다.
    이게 없으면 어제 걸어둔 주문이 오늘 엉뚱한 시세에 체결되고, 그동안 예수금은
    계속 묶여 있다.

    · 장중이면 → 오늘(현지 달력)
    · 장외면  → **다음 개장일**. 지금 넣는 예약은 그 장에서 유효하다.
    · 24시간 자산군(코인·현물·선물) → ``None``. 거래일 경계가 없어 만료도 없다
      (실거래소도 GTC 가 기본이다).
    """
    if market in ALWAYS_OPEN:
        return None

    sess = session(market, now)
    if sess.is_open:
        base = (now or datetime.now(timezone.utc))
        if market == "us_stock":
            off = us_eastern_offset_hours(base.astimezone(timezone.utc))
            local = base.astimezone(timezone(timedelta(hours=off)))
        else:
            local = base.astimezone(_LOCAL_TZ.get(market, KST))
        return local.strftime("%Y-%m-%d")

    nxt = sess.next_open
    if nxt is None:
        return None
    if market == "us_stock":
        off = us_eastern_offset_hours(nxt.astimezone(timezone.utc))
        nxt = nxt.astimezone(timezone(timedelta(hours=off)))
    return nxt.strftime("%Y-%m-%d")

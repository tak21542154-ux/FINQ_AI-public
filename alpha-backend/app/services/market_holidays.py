"""휴장일 달력 — **평일이어도 시장이 열리지 않는 날**.

★왜 필요해졌나★ `market_hours` 는 '평일 09:00~15:30' 만 알았다. 공휴일 달력이
없어 설날·추석·한글날에도 **`is_open=True` · 라벨 '정규장'** 을 내보냈다.
실측(2026 달력, 수정 전):

    2026-01-01(목) 신정      is_open=True  label='정규장'
    2026-03-02(월) 삼일절대체 is_open=True  label='정규장'
    2026-09-24(목) 추석연휴   is_open=True  label='정규장'
    2026-09-07(월) Labor Day is_open=True  label='정규장'

두 가지가 고객에게 그대로 갔다.

  ① **화면이 거짓을 말한다(§178).** 문 닫힌 시장을 '정규장' 이라고 한다.
  ② **예약주문이 열리지도 않은 장에서 만료된다.** 지정가의 유효기간은
     `trading_date()` 가 정하는데, 그것이 `next_open` 을 그대로 쓴다. 휴장일을
     '개장일' 로 보면 유효기간이 **휴장일**로 찍히고, 다음 영업일에
     `expire_orders` 가 그것을 지난 날짜로 보고 취소한다. 실측:
       토요일(2026-02-28)에 삼성전자 지정가 10주 예약 → valid_date 2026-03-02
       (월 · 삼일절 대체공휴일) → 처음 열리는 화요일(03-03)에
       "유효기간(2026-03-02)이 지나 자동 취소되었습니다" 로 **소멸**.
     고객은 **한 번도 체결 기회를 갖지 못한 채** 예약을 잃는다. 모의투자 안내문이
     "그날 넣은 주문은 체결되지 않고 대기 상태로 남습니다" 라고 약속한 것과 반대다.

★표로 둔다 — 규칙으로 계산하지 않는다★ 설날·추석·부처님오신날은 음력이라
공식이 없고, 대체공휴일·임시공휴일(2026-06-03 지방선거)·연말 폐장일은 규칙으로
유도되지 않는다. 잘못 계산해 **영업일을 휴장으로 막으면** 고객이 주문을 못 넣는다.
지어내느니 아는 해만 적고, 모르는 해는 모른다고 말한다(`covers()`).

★출처★ 아래 두 곳이 서로 일치하는 것만 담았다(확인 2026-08-27).
  · 2026 증시 휴장일 국내·미국 전체 일정 — https://jangjeon.kr/events/holidays/
  · 2026년 공휴일·대체공휴일 정리 — https://kr.trip.com/blog/2026-calendar/
  제헌절(2026-07-17)이 18년 만에 공휴일로 재지정된 건은 따로 확인했다
  (https://www.segye.com/newsView/20260714516113).

★2027 출처★ (확인 2026-08-27) — 2027년 월력요항이 나온 뒤라 대조가 가능했다.
  국내:
  · 2027년 월력요항 정리 — https://kbthink.com/life/daily/2027-calendar-holidays.html
  · 2027년 공휴일 72일·**대체공휴일 7차례** — https://www.vegannews.co.kr/news/article.html?no=383666
  · 2027년 대한민국 달력 — https://time.is/ko/calendar/2027/South%20Korea
  · 제헌절 대체공휴일 7/19 확정 — https://www.gukjenews.com/news/articleView.html?idxno=3631749
  대체공휴일 7일(2/9·5/3·7/19·8/16·10/4·10/11·12/27)이 출처들 사이에 정확히
  일치했고, **일수(7차례)까지 맞다** — 하나라도 더 있거나 빠지면 어긋난다.
  ★현충일(6/6 일)에는 대체공휴일이 없다★ 대체공휴일 대상 공휴일이 아니다.
  넣었다면 **영업일인 6/7(월)을 막아** 고객이 주문을 못 넣었을 것이다.
  ★노동절(5/1)이 2026년 개정으로 관공서 공휴일이 됐다★ 그래서 2027년에는
  토요일과 겹쳐 5/3(월)이 대체공휴일이다 — 예전 규칙으로는 유도되지 않는다.
  미국:
  · NYSE Group 2025·2026·2027 Holiday and Early Closings Calendar(거래소 공시) —
    https://ir.theice.com/press/news-details/2024/NYSE-Group-Announces-2025-2026-and-2027-Holiday-and-Early-Closings-Calendar/default.aspx
  · 2027 NYSE Market Holidays — https://www.calendarlabs.com/nyse-market-holidays-2027/
  두 곳의 10일이 완전히 일치한다.
  조기폐장(13:00 ET)도 **같은 두 곳**에서 대조해 아래 `_US_EARLY` 에 담았다 —
  2026-11-27 · 2026-12-24 · 2027-11-26 세 날이 양쪽 모두 일치한다.
  ★2027-12-24 를 조기폐장으로 넣지 마라★ 2027년 성탄절은 토요일이라 12/24(금)이
  **관측 휴장일**이다(위 `_US` 에 이미 있다). 조기폐장으로 적으면 통째로 쉬는
  날에 09:30~13:00 을 '정규장' 이라고 말하게 된다.
"""
from __future__ import annotations

from datetime import date, datetime
from typing import Dict, Optional, Union

#: 한국거래소 휴장일. 공휴일 + 근로자의 날 + 연말 폐장일.
#: 주말과 겹쳐 어차피 쉬는 날(광복절 08-15 토, 현충일 06-06 토, 개천절 10-03 토)은
#: 담지 않는다 — 요일 판정이 이미 막는다. 대체공휴일만 담는다.
_KR: Dict[int, Dict[str, str]] = {
    2026: {
        "2026-01-01": "신정",
        "2026-02-16": "설날 연휴",
        "2026-02-17": "설날",
        "2026-02-18": "설날 연휴",
        "2026-03-02": "삼일절 대체공휴일",
        "2026-05-01": "근로자의 날",
        "2026-05-05": "어린이날",
        "2026-05-25": "부처님오신날 대체공휴일",
        "2026-06-03": "지방선거일",
        "2026-07-17": "제헌절",
        "2026-08-17": "광복절 대체공휴일",
        "2026-09-24": "추석 연휴",
        "2026-09-25": "추석",
        "2026-10-05": "개천절 대체공휴일",
        "2026-10-09": "한글날",
        "2026-12-25": "성탄절",
        "2026-12-31": "연말 폐장일",
    },
    2027: {
        "2027-01-01": "신정",
        # 설 연휴는 2/6(토)~2/8(월). 앞의 이틀은 주말이라 담지 않는다.
        "2027-02-08": "설날 연휴",
        "2027-02-09": "설날 대체공휴일",
        "2027-03-01": "삼일절",
        "2027-05-03": "노동절 대체공휴일",
        "2027-05-05": "어린이날",
        "2027-05-13": "부처님오신날",
        "2027-07-19": "제헌절 대체공휴일",
        "2027-08-16": "광복절 대체공휴일",
        "2027-09-14": "추석 연휴",
        "2027-09-15": "추석",
        "2027-09-16": "추석 연휴",
        "2027-10-04": "개천절 대체공휴일",
        "2027-10-11": "한글날 대체공휴일",
        "2027-12-27": "성탄절 대체공휴일",
        "2027-12-31": "연말 폐장일",
    },
}

#: 미국 증시(NYSE·NASDAQ) 휴장일. 주말과 겹치면 앞뒤 영업일로 옮겨 쉬므로
#: (2026-07-03 = 07-04 토요일의 대체) 옮겨진 날짜 그대로 적는다.
#: 조기폐장(추수감사절 다음날 13:00 등)은 여기서 다루지 않는다 — 휴장이 아니다.
_US: Dict[int, Dict[str, str]] = {
    2026: {
        "2026-01-01": "New Year's Day",
        "2026-01-19": "Martin Luther King Jr. Day",
        "2026-02-16": "Presidents' Day",
        "2026-04-03": "Good Friday",
        "2026-05-25": "Memorial Day",
        "2026-06-19": "Juneteenth",
        "2026-07-03": "Independence Day (관측일)",
        "2026-09-07": "Labor Day",
        "2026-11-26": "Thanksgiving Day",
        "2026-12-25": "Christmas Day",
    },
    2027: {
        "2027-01-01": "New Year's Day",
        "2027-01-18": "Martin Luther King Jr. Day",
        "2027-02-15": "Presidents' Day",
        "2027-03-26": "Good Friday",
        "2027-05-31": "Memorial Day",
        "2027-06-18": "Juneteenth (관측일)",
        "2027-07-05": "Independence Day (관측일)",
        "2027-09-06": "Labor Day",
        "2027-11-25": "Thanksgiving Day",
        "2027-12-24": "Christmas Day (관측일)",
    },
}

#: 정규장 시간이 **평소와 다른 날** — ``날짜 -> (사유, 개장시각(분), 마감시각(분))``.
#: 09:30 = 570 · 13:00 = 780 · 10:00 = 600 · 16:30 = 990.
#: ★휴장과 다르다★ 그 날 장은 **열린다.** 통째로 막으면 고객이 실제로 접수되는
#: 주문을 잃는다 — 그 날의 개장·마감 시각만 옮긴다.
#: ★'조기폐장' 이 아니라 '시간 변경' 이다★ 미국은 마감만 당겨지지만(추수감사절
#: 다음날·크리스마스 이브 13:00), 국내 수능일은 **개장이 1시간 늦춰지고 마감도
#: 1시간 밀린다.** 마감시각만 담는 그릇으로는 국내를 담을 수 없어 개장시각까지
#: 함께 둔다.
_US_EARLY: Dict[int, Dict[str, tuple]] = {
    2026: {
        "2026-11-27": ("추수감사절 다음날", 9 * 60 + 30, 13 * 60),
        "2026-12-24": ("크리스마스 이브", 9 * 60 + 30, 13 * 60),
    },
    2027: {
        # 2027년 크리스마스 이브(12/24)는 **관측 휴장일**이라 여기 없다.
        "2027-11-26": ("추수감사절 다음날", 9 * 60 + 30, 13 * 60),
    },
}

#: 국내 증시 **수능일 개장 지연** — 정규장이 10:00~16:30 으로 1시간씩 순연된다.
#: 출처 두 곳 이상 대조(2026-08-27 확인):
#:   · 수능 시행일 — 교육부 보도자료. 2027학년도=2026-11-19(목)
#:     https://www.korea.kr/briefing/pressReleaseView.do?newsId=156646031
#:     https://www.moe.go.kr/boardCnts/viewRenew.do?boardID=294&boardSeq=100526
#:     2028학년도=2027-11-18(목)
#:     https://www.korea.kr/briefing/pressReleaseView.do?newsId=156692078
#:     https://www.moe.go.kr/boardCnts/viewRenew.do?boardID=294&boardSeq=103512
#:   · 거래시간 — 한국거래소 공지를 전한 보도. 유가증권·코스닥·코넥스 정규시장이
#:     10:00~16:30 으로 1시간 순연(매년 같은 방식으로 반복됐다).
#:     https://www.hankyung.com/article/2025111296366   (2025-11-13 수능일)
#:     https://www.newspim.com/news/view/20231116000039 (2023-11-16 수능일)
#: ★파생상품(통화상품은 개장만 순연)·금시장은 이 모듈 범위가 아니다★ 아는 것만
#: 담는다(§178). 시간외단일가는 아래 `_KR_SPECIAL_AFTER` 가 따로 담는다.
_KR_SPECIAL: Dict[int, Dict[str, tuple]] = {
    2026: {"2026-11-19": ("수능", 10 * 60, 16 * 60 + 30)},
    2027: {"2027-11-18": ("수능", 10 * 60, 16 * 60 + 30)},
}

#: 국내 증시 **수능일 장후 시간외단일가** — 평소 16:00~18:00 → 그 날 17:00~18:00.
#: ★개시만 밀린다 · 마감은 18:00 그대로다★ 정규장처럼 통째로 한 시간 순연하면
#: 18:00~19:00 은 열리지도 않은 창이 되고, 16:31~17:00 은 거래가 없는 창이다.
#: 출처 두 곳 이상 대조(2026-08-27 확인. 2025-11-13 = 2026학년도 수능일 기준):
#:   · 증권사 안내표 — 장후 시간외종가 15:40~16:00 → **16:40~17:00**,
#:     정규장 09:00~15:30 → 10:00~16:30
#:     https://kbsec.com/go.able?idt=20251107&linkcd=s060901010000&seq=10009203
#:   · 거래소 공지 인용 — "정규시장 및 장개시전 시간외시장의 거래시간은 1시간
#:     순연, **장종료후 시간외시장은 16시 40분에 시작하여 18시00분에 종료**"
#:     https://www.gukjenews.com/news/articleView.html?idxno=3426522
#:   · 마감이 18:00 그대로임을 다시 확인 — "개시 시점이 1시간 늦춰지지만,
#:     마감 시간은 오후 6시 그대로" https://v.daum.net/v/20251113060234533
#: 시간외종가(16:40~17:00)는 여기 담지 않는다 — 평소의 짝(15:40~16:00)도 이
#: 시스템이 다루지 않아, 그 날만 새로 열면 없던 창이 생긴다.
_KR_SPECIAL_AFTER: Dict[int, Dict[str, tuple]] = {
    2026: {"2026-11-19": ("수능", 17 * 60, 18 * 60)},
    2027: {"2027-11-18": ("수능", 17 * 60, 18 * 60)},
}

#: 대체거래소(넥스트레이드) **수능일 운영시간** — 평소 08:00~20:00 → 10:00~20:00.
#: ★프리마켓(08:00~)이 통째로 안 열린다★ 평소 시간표를 그대로 두면 08:00~10:00
#: 두 시간 동안 **열리지도 않은 시장으로 주문이 나간다.**
#: 출처 두 곳 이상 대조(2026-08-27 확인. 2025-11-13 기준):
#:   · "오전 8시부터 시작하는 프리마켓은 이날 운영하지 않는다. 메인마켓은
#:     10:00~16:20, 애프터마켓은 16:30 시작·20:00 종료(마감은 그대로)"
#:     https://news.bizwatch.co.kr/article/market/2025/10/30/0017
#:   · 같은 내용 — https://www.ebn.co.kr/news/articleView.html?idxno=1684387
#:   · 애프터마켓 마감 20:00 유지를 다시 확인 — https://v.daum.net/v/20251113060234533
#: 그래서 그 날 NXT 가 실제로 접수하는 창은 **10:00~20:00** 이다(메인 10:00 개시
#: ~ 애프터 20:00 종료). 16:20~16:30 의 십 분 공백은 담지 않는다 — 평소에도
#: 메인·애프터 사이 십 분 공백을 이 시스템이 다루지 않는다.
_NXT_SPECIAL: Dict[int, Dict[str, tuple]] = {
    2026: {"2026-11-19": ("수능", 10 * 60, 20 * 60)},
    2027: {"2027-11-18": ("수능", 10 * 60, 20 * 60)},
}

_EARLY_TABLE: Dict[str, Dict[int, Dict[str, tuple]]] = {
    "us_stock": _US_EARLY,
    "kr_stock": _KR_SPECIAL,
    "kr_nxt": _NXT_SPECIAL,
}

#: 자산군별 **장후 시간외** 특례표 — `special_after_hours` 전용.
_AFTER_TABLE: Dict[str, Dict[int, Dict[str, tuple]]] = {
    "kr_stock": _KR_SPECIAL_AFTER,
}

_TABLE: Dict[str, Dict[int, Dict[str, str]]] = {"kr_stock": _KR, "us_stock": _US}


def _as_date(d: Union[date, datetime, str]) -> Optional[date]:
    if isinstance(d, datetime):
        return d.date()
    if isinstance(d, date):
        return d
    try:
        return date.fromisoformat(str(d)[:10])
    except (TypeError, ValueError):
        return None


def covers(market: str, year: int) -> bool:
    """그 자산군의 그 해 휴장일을 **알고 있는가**.

    모르는 해는 화면이 단정하지 않도록 안내문이 달라진다(§178).
    """
    return year in _TABLE.get(market, {})


def holiday_name(market: str, d: Union[date, datetime, str]) -> Optional[str]:
    """그 날의 휴장 사유. 휴장일이 아니거나 **모르는 해**면 ``None``."""
    day = _as_date(d)
    if day is None:
        return None
    return _TABLE.get(market, {}).get(day.year, {}).get(day.isoformat())


def is_holiday(market: str, d: Union[date, datetime, str]) -> bool:
    """그 날이 휴장일인가. ★모르는 해는 False★ — 모른다고 영업일을 막지 않는다."""
    return holiday_name(market, d) is not None


def special_hours(market: str, d: Union[date, datetime, str]) -> Optional[tuple]:
    """그 날 정규장 시간이 **평소와 다르면** ``(사유, 개장시각(분), 마감시각(분))``.

    아니거나 **모르는 해**면 ``None``.

    ★모르는 해는 ``None``★ `is_holiday` 와 같은 원칙이다. 모른다고 영업시간을
    잘못 자르면 실제로 접수되는 주문을 고객이 잃는다.
    ★휴장일에는 묻지 마라★ 통째로 쉬는 날은 `is_holiday` 가 먼저 잡는다.
    """
    day = _as_date(d)
    if day is None:
        return None
    return _EARLY_TABLE.get(market, {}).get(day.year, {}).get(day.isoformat())


def special_after_hours(market: str, d: Union[date, datetime, str]) -> Optional[tuple]:
    """그 날 **장후 시간외단일가** 창이 평소와 다르면 ``(사유, 개시(분), 종료(분))``.

    아니거나 **모르는 해**면 ``None`` — 평소 창을 그대로 쓰라는 뜻이다.

    ★정규장 순연과 같은 폭으로 밀지 마라★ 수능일 정규장은 통째로 한 시간
    순연하지만 시간외단일가는 **개시만** 밀리고 마감은 18:00 그대로다
    (`_KR_SPECIAL_AFTER` 출처). 통째로 밀면 18:00~19:00 에 닫힌 창을 열어
    굳은 값을 실시간처럼 흘리게 된다.
    """
    day = _as_date(d)
    if day is None:
        return None
    return _AFTER_TABLE.get(market, {}).get(day.year, {}).get(day.isoformat())


def early_close(market: str, d: Union[date, datetime, str]) -> Optional[tuple]:
    """`special_hours` 의 **좁은 뷰** — ``(사유, 마감시각(분))``.

    ★개장 지연은 담지 못한다★ 마감시각만 옮겨지는 시장(미국)에서만 뜻이 맞는다.
    국내 수능일처럼 **개장까지 늦춰지는** 날은 `special_hours` 를 써야 한다 —
    여기만 보면 09:00 에 열린 줄 알고 닫힌 장에 주문을 던진다.
    """
    sp = special_hours(market, d)
    return (sp[0], sp[2]) if sp else None

"""거래소 (Venue) 메타데이터 — KRX(한국거래소) + NXT(넥스트레이드 ATS).

NXT (NextTrade) — 한국 최초 ATS:
  - 정식 가동: 2025-03-04
  - 거래시간: 08:00 ~ 20:00 KST (KRX 보다 5시간 30분 연장)
  - 수수료: KRX 대비 약 70% 수준
  - 최초 770여 종목 → 점진 확대 (KRX 상장 전체로 확장 계획)
  - 회원 증권사: 키움/한투/삼성/NH/미래/KB/신한/하나 등 주요 25개
  - 가격 우선 + 시간 우선 매칭 + SOR(Smart Order Routing) 으로 KRX/NXT 자동 라우팅

운영자 통합 관점:
  - venue='krx' → 정규시간만 (09:00-15:30)
  - venue='nxt' → 확장시간 (08:00-20:00)
  - venue='auto' → SOR (가격/유동성 우위 선택, 브로커별 구현)
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, time, timezone, timedelta
from typing import Literal, Optional

from app.services.market_holidays import covers, holiday_name, special_hours

KST = timezone(timedelta(hours=9))


@dataclass(frozen=True)
class Venue:
    id: str                          # 'krx' | 'nxt' | 'auto'
    name: str                        # 표시명
    name_en: str
    open_time: time                  # 정규 개장 (KST)
    close_time: time                 # 정규 폐장 (KST)
    fee_taker_bps: float             # 수수료 (bps, taker 기준)
    description: str
    weekdays_only: bool = True       # 평일만
    holiday_market: str = "kr_stock"  # 휴장일 달력 키 — KRX/NXT/SOR 모두 국내
    follows_special_hours: bool = False  # 그 날 특례 시간표(수능 등)를 따르는가
    special_hours_market: Optional[str] = None  # 특례 시간표 키(기본: holiday_market)

    def hours_on(self, day) -> tuple:
        """그 날 **실제 접수 시간표** ``(개장, 마감, 사유)``. 평소와 같으면 사유 ``None``.

        ★수능일은 휴장이 아니라 '한 시간 순연' 이다★ 거래소는 정규시장을
        10:00~16:30 으로 옮긴다. 09:00~15:30 으로 못박아 두면 피해가 양쪽이다 —
        09:00~10:00 은 닫힌 장에 주문을 내보내고, 15:30~16:30 은 **실제로 열린
        장을 막아** 고객이 접수되는 주문을 한 시간 잃는다. 뒤쪽이 더 나쁘다.

        ★NXT 는 KRX 표를 쓰면 안 된다 — 자기 표가 따로 있다★ 수능일 넥스트레이드는
        **프리마켓(08:00~)을 아예 열지 않고** 메인 10:00, 애프터 마감은 20:00 그대로다.
        그래서 그 날 NXT 가 접수하는 창은 10:00~20:00 이다(`_NXT_SPECIAL`, 출처 두 곳).
        평소 표(08:00~20:00)를 그대로 두면 **08:00~10:00 두 시간 동안 열리지도 않은
        시장으로 주문이 나간다.** 반대로 KRX 표(10:00~16:30)를 얹으면 마감이
        20:00→16:30 으로 잘려 실제로 접수되는 애프터마켓 세 시간 반을 없앤다 —
        그래서 `special_hours_market` 으로 표를 갈랐다(§178).

        ★모르는 해는 평소 시간표★ `special_hours` 가 ``None`` 이면 그대로다.
        모른다고 영업시간을 옮기면 매년 한 시간을 없애는 셈이다.
        """
        if not self.follows_special_hours:
            return self.open_time, self.close_time, None
        sp = special_hours(self.special_hours_market or self.holiday_market, day)
        if not sp:
            return self.open_time, self.close_time, None
        reason, open_min, close_min = sp
        return (time(open_min // 60, open_min % 60),
                time(close_min // 60, close_min % 60), reason)

    def closed_reason(self, now: datetime | None = None) -> Optional[str]:
        """지금 닫혀 있다면 그 사유. 열려 있으면 ``None``.

        휴장일은 **평일이어도 열리지 않는다** — 달력을 보지 않으면 추석·설날에
        '개장 중' 이라고 말하게 된다. 달력을 모르는 해는 사유를 지어내지 않고
        예전대로 요일·시각만으로 판정한다(§178 · 모른다고 영업일을 막지 않는다).
        """
        n = (now or datetime.now(KST)).astimezone(KST)
        if self.weekdays_only and n.weekday() >= 5:
            return "주말 휴장"
        name = holiday_name(self.holiday_market, n.date())
        if name:
            return f"{name} 휴장"
        open_t, close_t, special = self.hours_on(n.date())
        t = n.time()
        if not (open_t <= t <= close_t):
            if special:
                # 화면이 "평일 09:00~15:30" 이라고 말하면 고객은 고장난 줄 안다.
                return (f"장 시간 아님 — {special}이라 오늘은 "
                        f"{open_t:%H:%M}~{close_t:%H:%M}")
            return "장 시간 아님"
        return None

    def hours_today(self, now: datetime | None = None) -> Optional[dict]:
        """그 날 **실제 접수 시간표** — 평소와 같으면 ``None``.

        ★`open_time`/`close_time` 만 내보내면 화면이 거짓을 말하는 날이 있다★
        `list_venues` 는 2026-09 까지 **평소 표**(KRX 09:00~15:30 · NXT 08:00~20:00)
        만 실어 보냈다. 그런데 엔진이 실제로 보는 것은 `hours_on(그 날)` 이라,
        특례일(수능 — KRX 10:00~16:30 · NXT 10:00~20:00)에는 **서버가 두 가지
        말을 한다**:
          ㉠ 15:30~16:30 — `currently_open` 은 True 인데 화면의 「폐장 15:30」 을
             읽은 고객은 **열려 있는 장을 닫힌 줄 알고** 한 시간을 안 쓴다.
          ㉡ 08:00~10:00(NXT)·09:00~10:00(KRX) — 「개장」 칸이 가리킨 시각에
             주문을 걸어 두면 그 날은 접수되지 않는다.
        `closed_reason` 은 이미 그 사유를 말하지만(「장 시간 아님 — 수능이라
        오늘은 10:00~16:30」) **장중(15:30~16:30)에는 ``None``** 이라, 가장
        손해가 큰 ㉠ 의 회에는 아무 말도 하지 않는다.

        ★평소와 같은 날은 ``None`` 이다 — 칸을 늘려 화면을 어지럽히지 않는다★
        모르는 해(`special_hours` 가 ``None``)도 같다(§178 — 모른다고 영업시간을
        옮기지 않는다).
        """
        n = (now or datetime.now(KST)).astimezone(KST)
        open_t, close_t, special = self.hours_on(n.date())
        if not special:
            return None
        return {
            "open": open_t.strftime("%H:%M"),
            "close": close_t.strftime("%H:%M"),
            "reason": special,
        }

    def day_closed_reason(self, now: datetime | None = None) -> Optional[str]:
        """그 날 **하루 내내** 닫혀 있는 사유(달력상 휴장일 이름). 아니면 ``None``.

        ★`closed_reason` 은 ⟪지금⟫ 의 값이라 화면이 그것으로 하루를 말할 수 없다★
        그 칸에는 「장 시간 아님」·「장 시간 아님 — 수능이라 …」 이 섞여 들어오고,
        장중에는 ``None`` 이 된다. 그래서 화면이 ⟪오늘 하루 주문이 0건인가⟫ 를
        그 칸으로 가르려면 **글자를 파싱**해야 했다 — 폰 「🏛 거래소 정보」 가
        `closed_reason.endsWith('휴장')` 로 그렇게 했다. 사유 문구를 한 글자만
        고치면 그 판정이 조용히 뒤집힌다.

        ★주말은 담지 않는다★ 예약매매 카드·등록 화면이 적는 줄은 이미 「**평일**
        08:00~20:00 접수」 이고 거래소 카드에는 「주말 ✗」 칸이 따로 있다 — 토·일에
        또 한 줄을 세우면 아무것도 새로 말하지 않으면서 열두 화면이 어지러워진다.
        여기서 말하는 것은 **평일인데 열리지 않는 날**(설·추석·한글날·연말 폐장일 등)
        하나다. 엔진이 그 날 주문을 내지 않는 판정과 같은 표를 본다
        (`scheduled_strategy_engine._kr_closed_reason` → `market_holidays.holiday_name`).

        ★모르는 해는 ``None`` 이다(§178)★ 달력이 없는 해는 `holiday_name` 이
        ``None`` 을 돌려준다 — 모른다고 휴장이라 적으면 열려 있는 날 고객이
        전략을 끄게 된다. 그 해에는 `holidays_known` 이 거짓이라 화면이 이미
        「반영되지 않을 수 있습니다」 를 따로 말한다.
        """
        n = (now or datetime.now(KST)).astimezone(KST)
        return holiday_name(self.holiday_market, n.date())

    def holidays_known(self, now: datetime | None = None) -> bool:
        """그 해 휴장일 달력을 갖고 있는가 — 화면이 단정해도 되는지의 근거."""
        n = (now or datetime.now(KST)).astimezone(KST)
        return covers(self.holiday_market, n.year)

    def is_open(self, now: datetime | None = None) -> bool:
        return self.closed_reason(now) is None


VenueId = Literal["krx", "nxt", "auto"]

VENUES: dict[str, Venue] = {
    "krx": Venue(
        id="krx",
        name="한국거래소",
        name_en="Korea Exchange",
        open_time=time(9, 0),
        close_time=time(15, 30),
        fee_taker_bps=2.5,           # 평균 0.025% (브로커 별 차이 있음)
        description="정규 시장 — 09:00 ~ 15:30 KST",
        follows_special_hours=True,  # 수능일 10:00~16:30 순연 (market_holidays)
    ),
    "nxt": Venue(
        id="nxt",
        name="넥스트레이드",
        name_en="NextTrade (NXT)",
        open_time=time(8, 0),
        close_time=time(20, 0),
        fee_taker_bps=1.7,           # KRX 대비 약 70% (예시)
        description="대체거래소 ATS — 08:00 ~ 20:00 KST (확장 시간)",
        follows_special_hours=True,  # 수능일 프리마켓 미운영 → 10:00~20:00
        special_hours_market="kr_nxt",
    ),
    "auto": Venue(
        id="auto",
        name="자동 라우팅 (SOR)",
        name_en="Smart Order Routing",
        open_time=time(8, 0),
        close_time=time(20, 0),
        fee_taker_bps=2.0,
        description="가격/유동성 우위에 따라 KRX/NXT 자동 선택",
        # SOR 이 실제로 고를 수 있는 창 = KRX(10:00~16:30) ∪ NXT(10:00~20:00).
        follows_special_hours=True,
        special_hours_market="kr_nxt",
    ),
}


def get_venue(venue_id: str) -> Venue:
    """venue_id → Venue. 미지원 시 KRX 기본."""
    return VENUES.get(venue_id, VENUES["krx"])


def venue_display_name(venue_id: object) -> str:
    """거래소 id → **고객이 읽는 이름**. 표 밖의 값은 받은 그대로다(§178).

    ★`get_venue` 를 쓰면 안 되는 자리다★ 그쪽은 모르는 id 에 **KRX 를 기본으로
    준다**(위 한 줄). 판정에는 그게 맞다(가장 넓은 창을 주는 쪽으로 기운다) —
    그러나 **화면에 적을 때**는 모르는 값을 「한국거래소」 라고 부르는 ★거짓★ 이
    된다. 그래서 이 함수는 표에 있는 것만 이름으로 바꾸고, 없으면 받은 id 를
    그대로 돌려준다(고객이 보낸/서버가 적어 둔 그 글자다).

    ★이름을 새로 짓지 않는다★ 세 이름은 이 파일 `VENUES` 한 벌이 정하고, 그 한
    벌을 이미 ⑴ 엔진의 장 시간 안내(`_kr_offhours_note` → `f"… {v.name} 주문
    접수는 …"`) ⑵ 주문 거절 사유(`services/order_adapter_reason:99` → `venue.name`)
    ⑶ `GET /api/venues`(`list_venues`) 가 쓴다. 표를 베끼면 또 갈린다.
    """
    key = str(venue_id or "").strip()
    if not key:
        return ""
    v = VENUES.get(key.lower())
    return v.name if v is not None else key


def is_market_open(venue_id: str = "krx", now: datetime | None = None) -> bool:
    """시장 개장 여부 — venue 기준."""
    return get_venue(venue_id).is_open(now)


def list_venues() -> list[dict]:
    """API 노출용 — 모든 venue 메타데이터."""
    return [
        {
            "id": v.id,
            "name": v.name,
            "name_en": v.name_en,
            "open_time": v.open_time.strftime("%H:%M"),
            "close_time": v.close_time.strftime("%H:%M"),
            "fee_taker_bps": v.fee_taker_bps,
            "description": v.description,
            "weekdays_only": v.weekdays_only,
            "currently_open": v.is_open(),
            "closed_reason": v.closed_reason(),
            "holidays_known": v.holidays_known(),
            # 그 날만 다른 시간표(수능 등). 평소와 같으면 None — `Venue.hours_today`.
            "hours_today": v.hours_today(),
            # 평일인데 하루 내내 열리지 않는 날의 사유. 아니면 None —
            # `Venue.day_closed_reason`(화면이 `closed_reason` 을 파싱하지 않게).
            "day_closed_reason": v.day_closed_reason(),
        }
        for v in VENUES.values()
    ]


# ══════════════════════════════════════════════════════════════════════════════
# 넥스트레이드 회원 증권사 — 이 저장소의 `broker_type` id 로 적는다 (정보용)
#
# ★원본 (2026-09-11 대조 · BACKLOG ㋐-2ᵃ¹ᵃᵛ¹ᵃ)★
#   넥스트레이드 「NXT 참여 증권사」 공시 https://www.nextrade.co.kr/stockFirm/content.do
#   — 서른여섯 곳. 종전 목록은 스스로 "2026-05 기준" 이라 적어 두었고 **둘이 틀렸다.**
#
#   ㉠ ★고객에게 거짓 경고가 나가고 있었다 — `db`(DB증권)가 빠져 있었다★
#      DB증권은 공시 명단에 **있다.** 그런데 `db` 는 PC(`types/index.ts`
#      「DB금융투자」)·폰(`api/client.ts`) 양쪽에서 **고를 수 있는** 국내주식
#      증권사이고 `STOCK_BROKERS`·`BROKER_MAP['db']` 에도 있다. 그래서 DB 계좌로
#      국내주식 전략을 만들면, 거래소 칸이 「NXT」든 기본값 「자동(SOR)」이든
#      PC 매매화면(`StrategyForm.tsx` → `lib/nxtVenueNote.ts`)과 예약 목록
#      (`scheduledRowNxtNote`)·폰(`scheduled-new.tsx`·`(tabs)/scheduled.tsx`)이
#      붉은 상자로 이렇게 적었다 —
#        「DB금융투자 는 서버가 준 넥스트레이드 회원 목록에 없습니다. … 15:30 이후
#         주문이 거절될 수 있습니다. 거절이 3회 연속 쌓이면 전략이 자동 정지되고
#         다시 켜지지 않습니다. … 「KRX」 를 고르세요.」
#      전부 거짓이고, 고객은 자기가 실제로 쓸 수 있는 08:00~20:00 접수를 스스로
#      포기했다(KRX 를 고르면 09:00~15:30 만 접수한다).
#
#   ㉡ 공시에 없는 곳이 둘 섞여 있었다 — `korea_post`(우체국)·`etoro`.
#      서른여섯 곳에 **0건**이고, 애초에 국내 금융투자업자가 아니다(우체국은
#      증권사가 아니고 eToro 는 국내 인가가 없다). 이 저장소의 증권사 표
#      어디에도 원본이 0건이라(`_BROKER_LABEL`·PC·폰 `BROKERS`·카페24 신청 폼)
#      폰 「🏛 거래소 정보」 화면이 그 둘을 **이름표 없이 내부 id 그대로** 칩으로
#      세우고 있었다. §178 — 근거 없는 것을 사실로 내보내지 않는다.
#
# ★이 목록은 주문을 막지 않는다★ 읽는 곳은 `GET /api/venues` 의
#   `nxt_member_brokers` 한 칸뿐이다(`api/routes/venues.py:19`). 어댑터·엔진은
#   이 이름을 읽지 않는다(`app/adapters/` 전수 0건). 그래서 빠진 것은 「거짓 경고」
#   로만, 더한 것은 「거짓 경고가 사라지는 것」으로만 나타난다.
#
# ★공시 서른여섯 곳 중 이 저장소가 `broker_type` 을 안 가진 곳은 적지 않는다★
#   (부국·상상인·신영·유진·카카오페이·케이프·리딩·넥스트·한양·한화·흥국·BNK·
#    우리투자·맥쿼리·메릴린치·모간스탠리 등) — id 를 지어내면 위 ㉡ 과 똑같이
#   화면에 이름표 없는 글자가 칩으로 선다. 계좌를 만들 수 있게 되는 회차에 함께 넣는다.
# ══════════════════════════════════════════════════════════════════════════════
NXT_MEMBER_BROKERS = [
    "kiwoom", "korea", "samsung", "mirae", "kb", "shinhan", "hana",
    "nh", "ebest", "ibk", "hyundai", "daishin", "kyobo", "yuanta",
    "hi", "meritz", "sk", "daol",
    # DB증권(구 DB금융투자) — 2026-09-11 추가. 공시에 있는데 빠져 있었다(위 ㉠).
    "db",
]

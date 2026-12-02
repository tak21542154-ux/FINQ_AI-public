"""장 마감 요약이 «이 고객의» 오늘을 적기 위한 한 벌.

★왜 생겼나 — 모두가 똑같은 「오늘 수익률: 산출 미연동」 을 받았다★
장 마감 푸시·앱 알림함은 한 벌의 글을 **전체 고객**에게 보낸다
(`ai_scheduler.default_closing_handler`). 그래서 첫 줄이 늘
「오늘 수익률: 산출 미연동」 이었다 — 계좌 손익은 사람마다 다른데 한 벌의 글에
담을 수가 없었기 때문이다. 고객 쪽에서 보면 매일 15:30 에 **아무 말도 하지 않는**
알림이 한 통씩 쌓였다.

★그래서 무엇을 재는가 — 재는 것만 이름 붙인다(§178)★
여기서 세는 것은 «직전 발송(어제 15:30 KST) 이후 청산이 체결된 예약매매» 의
실현손익이다.
- ★«오늘» 이 아니라 «직전 발송 이후» 다(2026-09-17)★ 종전 구간은 KST 하루
  전체(00:00~24:00)였는데 글은 **15:30 에** 나간다. 그래서 15:30 이후에 청산된
  건들은 그날 글에 없고 **다음 날 글에도 없었다**(날짜가 어제라서) — 어느 글에도
  안 들어가고 사라졌다. 코인은 자정까지, 넥스트레이드(NXT) 예약매매는 20:00 까지
  청산이 이어지므로 그 고객들에게는 하루가 반쯤 잘려 있었다.
  이제 구간은 [어제 15:30, 오늘 15:30) 이다 — 모든 청산이 **정확히 한 글에
  한 번** 들어간다. 빠지지도, 두 번 세지지도 않는다.
  (구간의 끝을 «지금» 이 아니라 15:30 으로 못박은 덕에, 지수 봉을 기다리느라
  발송이 몇 분 늦어도 그 몇 분치가 두 번 세지지 않는다.)
- ★통화를 섞어 더하지 않는다(2026-09-17)★ 종전에는 `asset_class == "stock"` 만
  세고 코인·미국주식·글로벌 예약매매를 통째로 뺐다 — 원과 USDT 를 한 수로
  더하지 않으려는 것이었는데, 그 대가로 코인 예약매매만 돌리는 고객은 매일
  「오늘 청산된 국내주식 예약매매 없음」 만 받았다. 이제는 **정산 통화별로 갈라**
  적는다. 건수는 통화와 무관하니 합쳐 세고, 금액은 통화마다 따로 적는다.
  통화 판정은 포트폴리오·수익차트가 쓰는 `fx_rate.detect_currency` 한 벌이다
  (국내주식·업비트 원화마켓=KRW · 미국주식=USD · 글로벌 현물/선물=USDT).
- ★환산하지 않는다★ 여기서 원화로 환산하면 푸시 한 줄이 «오늘 환율» 을 말하게
  된다. 고객이 검산할 수 없는 자리라 원본 통화 그대로 적는다.
- ★코인 봇(WILD_SNIPER)의 청산도 센다(2026-09-17)★ 종전에는 예약매매만 셌다.
  그래서 코인 봇 하나만 켜 둔 고객은 봇이 밤새 몇 번을 청산해도 매일 15:30 에
  「청산된 예약매매 없음」 한 줄만 받았다 — 그 고객에게 이 알림은 여전히 «아무
  말도 하지 않는» 한 통이었다. 이제 `SniperBotTrade.exit_at` 이 같은 구간 안에
  있는 행을 함께 센다(계좌 소유자는 `TradingInstance.user_id` 로 가른다).
  ★예약매매와 «한 수로 합치지» 않는다★ 다른 상품이고 고객이 켠 스위치도 다르다 —
  합쳐 적으면 어느 쪽이 얼마인지 알 길이 없다. 줄을 갈라 적는다.
- ★모의투자 계좌를 실계좌와 한 수로 더하지 않는다(2026-09-17)★ 예약매매도 코인
  봇도 `TradingInstance.is_mock` 인 계좌에서 그대로 돈다(모의체결은
  `paper_pending_scheduler` 가 채운다). 그런데 이 집계는 계좌를 안 봤다 — 연습으로
  낸 손익이 **실현손익** 이라는 이름을 달고 푸시에 찍혔다. 모의투자로 「+125만원」
  을 본 고객은 그 돈을 찾을 수 없다(§178). 이제 계좌가 모의면 줄을 갈라
  「모의투자 예약매매 …」 로 적는다 — 빼지는 않는다(연습도 고객이 한 일이다).
  ★가를 수 없으면 실계좌라고 하지 않는다★ 계좌 행을 못 찾은 청산은 모의로도
  실계좌로도 단정하지 않고 「계좌 확인 불가」 로 따로 적는다.
- ★반복매매(recursive)의 «끝난 사이클» 도 센다(2026-09-19)★ 반복매매는 청산 뒤
  곧바로 재무장된다(`_maybe_recurse`) — 그 순간 행은 `pending_entry` 로 돌아가고
  `exit_filled_at`·`realized_pnl` 이 지워진다. 이 집계는 `status == "exited"` 를
  걸러 세므로 **재무장된 사이클을 한 건도 못 봤다.** 반복매매만 돌리는 고객은
  오늘 다섯 번을 청산하고도 「청산된 예약매매 없음」 을 받았다 — 봇만 켠 고객·
  코인만 돌리는 고객을 고친 것과 같은 꼴의 구멍이다. 이제 재무장 직전에 남기는
  `TradeLog`(`cycle_exit`) 행을 함께 센다.
  ★두 장부가 겹치지 않는다★ `cycle_exit` 행은 **재무장에 성공한 사이클에만**
  쓰인다. 재무장하지 않고 끝난 사이클(마지막 사이클·만료·반복매매 아님)은
  `ScheduledStrategy` 가 `exited` 로 남아 종전대로 세어진다 — 한 사이클은 정확히
  한 번 세어진다.
- 손으로 낸 주문(`Order`)은 여전히 **안 센다** — 그 표에는 실현손익 칸이 아예
  없어(`executed_price`·`executed_quantity` 뿐) 매수·매도를 짝지어야 나온다.
  별도 회차다(BACKLOG `ᶜᵖⁿ-b`).
- `exit_filled_at` 이 없는 `exited` 행은 **언제 청산됐는지 모른다** — 오늘로
  끌어오지 않고 뺀다.
그래서 문구도 「수익률」 이 아니라 「어제 15:30 이후 예약매매 청산 N건 ·
실현손익 …」 이다 — 구간을 글에 그대로 적는다. 앱의 「오늘 실현손익」 카드
(`/api/account/profit`)는 여전히 KST 하루 기준이라 수가 다를 수 있는데, 두 자리가
**서로 다른 구간을 이름에 적고 있으므로** 어긋난 말이 아니다.
못 재면(질의 실패) 종전과 같은 「산출 미연동」 으로 돌아간다 — 0원이라고 적지 않는다.
"""
from __future__ import annotations

import logging
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple

from app.models.models import ScheduledStrategy, SniperBotTrade, TradingInstance
from app.models.trade_log import CYCLE_EXIT_EVENT, TradeLog
from app.services.cycle_exit_ledger import cycle_pnl
from app.services.fx_rate import detect_currency

logger = logging.getLogger(__name__)

KST = timezone(timedelta(hours=9))

#: 계좌 손익을 못 쟀을 때 쓰던 종전 표기 — 수치를 지어내지 않는다.
RETURN_NOT_WIRED = "산출 미연동"

#: 이 글이 나가는 시각(KST). ★`ai_scheduler.CLOSING_REPORT_TIME` 과 같아야 한다★ —
#: 어긋나면 그 차이만큼의 청산이 어느 글에도 안 들어가거나 두 번 들어간다.
#: 여기서 `ai_scheduler` 를 import 하면 순환이라 값을 적고 **시험으로 못질**했다.
REPORT_CUTOFF = time(15, 30)

#: 글에 그대로 적는 구간 이름. 「오늘」 이라고 적으면 15:30~24:00 청산이 빠진 것을
#: 고객이 알 길이 없다.
WINDOW_LABEL = "어제 15:30 이후"

#: 적는 차례. 국내 고객이 읽는 글이라 원화를 먼저 적는다. 여기 없는 통화가
#: 생기면(자산군이 늘면) 뒤에 이름순으로 붙는다 — 조용히 빠지지 않게.
CURRENCY_ORDER = ("KRW", "USD", "USDT")

#: 상품 이름 — 글에 그대로 적는다. 고객이 켠 스위치가 서로 달라, 합쳐 적으면
#: 어느 쪽에서 난 손익인지 알 길이 없다.
SCHEDULED_LABEL = "예약매매"
BOT_LABEL = "코인 봇"

#: 계좌 갈래 이름 — 「실현손익」 이라는 말이 붙는 자리라 **어느 돈인지** 밝힌다.
#: 모의투자 손익을 실계좌와 한 줄에 더하면 고객은 찾을 수 없는 돈을 벌었다고 읽는다.
#: 실계좌 접두어는 **다른 갈래가 함께 있을 때만** 붙인다 — 실계좌만 돌리는 고객
#: (대다수)의 글을 종전과 한 글자도 다르게 만들지 않기 위해서다.
PAPER_PREFIX = "모의투자 "
REAL_PREFIX = "실계좌 "
#: 청산 행은 있는데 그 계좌(`TradingInstance`) 행을 못 찾은 경우. 모의라고도
#: 실계좌라고도 단정하지 않는다 — 빼면 「없음」 이 되어 안 잰 것을 없다고 적는 꼴이다.
UNKNOWN_PREFIX = "계좌 미확인 "

#: WILD_SNIPER 는 **Binance Spot** 봇이고 `SniperBotTrade.pnl_usdt` 는 이름 그대로
#: USDT 다(`app/engine/wild_sniper.py` 머리말·알림 문구). 자산군 칼럼이 없으므로
#: `detect_currency` 로 판정할 것이 없다 — 여기서 못박고 시험으로 지킨다.
BOT_CURRENCY = "USDT"

#: 계좌 갈래 키(집계 안에서만 쓰는 이름).
REAL, PAPER, UNKNOWN = "real", "paper", "unknown"


@dataclass(frozen=True)
class CurrencyPnl:
    """한 정산 통화의 오늘 청산 집계."""

    currency: str
    count: int
    pnl: float


@dataclass(frozen=True)
class ClosingPnl:
    """이 구간에 청산된 것들의 집계. `count == 0` 은 «없었다» 는 사실이다.

    ★상품별로 갈라 든다★ `buckets` 는 예약매매, `bot_buckets` 는 코인 봇
    (WILD_SNIPER)이다. 한 칸에 더하면 고객은 어느 쪽에서 난 손익인지 알 수 없고,
    예약매매를 한 건도 안 돌린 고객의 글이 「예약매매 청산 3건」 이 된다(§178).
    """

    buckets: Tuple[CurrencyPnl, ...] = ()
    bot_buckets: Tuple[CurrencyPnl, ...] = ()
    #: ★모의투자 계좌(2026-09-17)★ 실계좌와 **한 칸에 더하지 않는다** — 연습으로 낸
    #: 손익이 「실현손익」 으로 찍히면 고객은 찾을 수 없는 돈을 벌었다고 읽는다.
    paper_buckets: Tuple[CurrencyPnl, ...] = ()
    paper_bot_buckets: Tuple[CurrencyPnl, ...] = ()
    #: 계좌 행을 못 찾은 청산. 어느 쪽이라고도 단정하지 않되 **빼지도 않는다**.
    unknown_buckets: Tuple[CurrencyPnl, ...] = ()
    unknown_bot_buckets: Tuple[CurrencyPnl, ...] = ()

    @property
    def groups(self) -> Tuple[Tuple[str, Tuple[CurrencyPnl, ...]], ...]:
        """글에 적는 차례대로 (이름, 칸들). 비어 있는 갈래는 빼고 든다.

        ★안 돌린 갈래는 아예 안 적는다★ 「모의투자 0건」 을 늘 붙이면 모의투자를
        켠 적도 없는 고객의 알림이 매일 «연습 이야기» 를 한다.
        """
        real = ((SCHEDULED_LABEL, self.buckets), (BOT_LABEL, self.bot_buckets))
        others = (
            (PAPER_PREFIX + SCHEDULED_LABEL, self.paper_buckets),
            (PAPER_PREFIX + BOT_LABEL, self.paper_bot_buckets),
            (UNKNOWN_PREFIX + SCHEDULED_LABEL, self.unknown_buckets),
            (UNKNOWN_PREFIX + BOT_LABEL, self.unknown_bot_buckets),
        )
        # 실계좌만 있으면 접두어를 안 붙인다(종전 글과 한 글자도 다르지 않다).
        prefix = REAL_PREFIX if any(b for _, b in others) else ""
        return tuple(
            (prefix + label, b) for label, b in real if b
        ) + tuple((label, b) for label, b in others if b)

    @property
    def count(self) -> int:
        """통화·상품·계좌 갈래와 무관한 수 — 건수는 합쳐 센다."""
        return sum(b.count for _, buckets in self.groups for b in buckets)


def closing_window_utc(day: Optional[date] = None) -> Tuple[datetime, datetime]:
    """이 글이 덮는 구간 [직전 발송, 이번 발송) 을 UTC 로.

    ``day`` 는 «글이 나가는 날»(KST) 이다. 반환은 UTC 인데, DB 의 시각 칼럼이
    UTC 기준이기 때문이다.

    ★하루가 아니라 발송 사이다★ 이 루프는 요일을 가리지 않고 **매일** 15:30 에
    돈다(`run_closing_report_loop`). 그래서 구간은 늘 꼭 24시간이고, 주말에도
    끊기지 않는다 — 토·일 새벽 코인 청산이 월요일까지 미아가 되지 않는다.
    """
    d = day or datetime.now(KST).date()
    end_kst = datetime.combine(d, REPORT_CUTOFF, tzinfo=KST)
    start_kst = end_kst - timedelta(days=1)
    return start_kst.astimezone(timezone.utc), end_kst.astimezone(timezone.utc)


def _to_buckets(by_currency: Dict[str, List[float]]) -> Tuple[CurrencyPnl, ...]:
    """통화별 낱값을 «적는 차례» 대로 묶는다. 표에 없는 통화도 뒤에 붙어 안 빠진다."""
    order = [c for c in CURRENCY_ORDER if c in by_currency]
    order += sorted(c for c in by_currency if c not in CURRENCY_ORDER)
    return tuple(
        CurrencyPnl(currency=c, count=len(by_currency[c]), pnl=sum(by_currency[c]))
        for c in order
    )


def _cycle_pnl(meta_json: Optional[str]) -> float:
    """`cycle_exit` 행의 meta 에서 그 사이클의 실현손익을 꺼낸다.

    ★읽는 규칙은 `cycle_exit_ledger` 한 벌이다(2026-09-19)★ 폰 「예약매매 성과」
    카드(`my_scheduled_performance`)도 같은 장부를 읽게 되면서 파싱이 두 벌이 될
    자리였다 — 한쪽만 고치면 장 마감 글과 폰 카드가 서로 다른 수를 말한다.
    ★건수를 지우지 않는다★ meta 가 깨졌거나 칸이 비어 있으면 금액은 0 으로
    두되 **행은 그대로 센다** — `realized_pnl` 이 `None` 인 `exited` 행을 다루는
    규칙과 같다(청산은 실제로 있었다). 못 읽은 것은 로그에 남긴다.
    """
    return cycle_pnl(meta_json)


def compute_closing_pnl(db: Any, user_id: int, day: Optional[date] = None) -> Optional[ClosingPnl]:
    """이 고객의 «직전 발송 이후» 청산 집계(상품별 · 정산 통화별). 못 재면 ``None``.

    ★못 잰 것과 0건을 가른다★ 질의가 실패하면 ``None``(=「산출 미연동」)이고,
    구간 안에 청산이 하나도 없었으면 `count 0` 이다 — 그건 잰 값이다.

    ★둘 중 하나만 실패해도 ``None`` 이다★ 예약매매는 셌는데 봇 질의가 깨졌다고
    예약매매 줄만 내보내면, 고객 눈에는 «봇이 한 건도 청산하지 않은 날» 과 구별이
    안 된다 — 안 잰 것을 「없음」 으로 적는 것이라 §178 위반이다.
    """
    start, end = closing_window_utc(day)
    #: 계좌 갈래(`REAL`/`PAPER`/`UNKNOWN`)별 · 통화별 낱값.
    by_currency: Dict[str, Dict[str, List[float]]] = {}
    bot_by_currency: Dict[str, Dict[str, List[float]]] = {}
    # ★집계까지 한 울타리 안에 둔다★ 이 함수는 고객 한 명마다 불린다
    # (`default_closing_handler`). 여기서 예외가 새어 나가면 **그날 장 마감 알림이
    # 전원에게 안 나간다** — 한 사람의 이상한 행 하나가 나머지 고객의 알림을
    # 가져가면 안 된다. 어떤 이유로든 못 셌으면 「산출 미연동」 으로 돌아간다.
    try:
        # ★계좌가 모의인지 먼저 읽는다(2026-09-17)★ 예약매매도 코인 봇도 모의투자
        # 계좌에서 그대로 돈다. 종전에는 계좌를 안 봐서 연습 손익이 실계좌 손익과
        # 한 칸에 더해졌다 — 「실현손익 +125만원」 을 본 고객이 그 돈을 찾을 수
        # 없었다(§178). 계좌 표를 **한 번만** 읽어 `instance_id` 로 가른다
        # (고객 한 명당 계좌는 몇 개뿐이라 청산 행마다 조인하는 것보다 싸다).
        kinds = {
            iid: (PAPER if bool(mock) else REAL)
            for iid, mock in db.query(TradingInstance.id, TradingInstance.is_mock)
            .filter(TradingInstance.user_id == user_id)
            .all()
        }

        rows = (
            db.query(ScheduledStrategy.asset_class, ScheduledStrategy.realized_pnl,
                     ScheduledStrategy.instance_id)
            .filter(
                ScheduledStrategy.user_id == user_id,
                ScheduledStrategy.status == "exited",
                ScheduledStrategy.exit_filled_at >= start,
                ScheduledStrategy.exit_filled_at < end,
            )
            .all()
        )
        # `None` 은 0원으로 센다 — 청산된 행인데 손익이 비어 있으면 «모르는 값» 이
        # 아니라 아직 안 채워진 칸이고, 건수는 그대로 센다(수를 지어내지 않는다).
        for asset_class, raw, instance_id in rows:
            kind = kinds.get(instance_id, UNKNOWN)
            (by_currency.setdefault(kind, {})
             .setdefault(detect_currency(asset_class), [])
             .append(float(raw or 0.0)))

        # ★반복매매의 «끝난 사이클» 도 센다(2026-09-19)★
        # 반복매매가 재무장되면 위 질의는 그 사이클을 **한 건도 못 본다** —
        # `status` 가 `pending_entry` 로 되돌아가고 `exit_filled_at` 이 지워지기
        # 때문이다. 그래서 반복매매만 돌리는 고객은 오늘 다섯 번을 청산하고도
        # 「청산된 예약매매 없음」 을 받았다(봇만 켠 고객·코인만 돌리는 고객을
        # 고친 것과 **같은 꼴**의 구멍이다).
        # 재무장 직전에 남긴 `cycle_exit` 행이 그 사이클의 기록이다.
        # ★두 번 세지 않는다★ 이 행은 재무장에 성공한 사이클에만 쓰인다 —
        # 재무장하지 않고 끝난 사이클은 위 질의가 `exited` 로 센다.
        # ★시각은 «청산 체결» 이 아니라 «재무장» 이다★ 두 일은 같은 평가 안에서
        # 잇달아 일어나 초 단위로 붙어 있지만 같은 순간은 아니다. 구간 경계
        # (15:30)에 걸친 그 몇 초는 옆 글로 넘어갈 수 있다 — 빠지지도 두 번
        # 세지지도 않으므로 그대로 둔다(글에 적는 수가 달라지지 않는다).
        cycle_rows = (
            db.query(TradeLog.asset_class, TradeLog.meta_json, TradeLog.instance_id)
            .filter(
                TradeLog.user_id == user_id,
                TradeLog.event == CYCLE_EXIT_EVENT,
                TradeLog.created_at >= start,
                TradeLog.created_at < end,
            )
            .all()
        )
        for asset_class, meta_json, instance_id in cycle_rows:
            kind = kinds.get(instance_id, UNKNOWN)
            (by_currency.setdefault(kind, {})
             .setdefault(detect_currency(asset_class), [])
             .append(_cycle_pnl(meta_json)))

        # ★코인 봇(WILD_SNIPER) — 한 행이 곧 «진입~청산 한 사이클» 이다★
        # 이 표에는 `user_id` 가 없다(계좌에 매달려 있다) — `TradingInstance` 로
        # 잇는다. `exit_at` 이 비어 있는 행은 예약매매의 `exit_filled_at` 과 같은
        # 이유로 빠진다(부등호가 `NULL` 을 걸러 낸다) — 언제 청산됐는지 모르는
        # 행을 이 구간으로 끌어오지 않는다.
        bot_rows = (
            db.query(SniperBotTrade.pnl_usdt, TradingInstance.is_mock)
            .join(TradingInstance, SniperBotTrade.instance_id == TradingInstance.id)
            .filter(
                TradingInstance.user_id == user_id,
                SniperBotTrade.exit_at >= start,
                SniperBotTrade.exit_at < end,
            )
            .all()
        )
        # 봇은 계좌를 **조인으로 이미 거쳐** 오므로 «계좌 미확인» 이 생기지 않는다
        # (계좌가 없으면 그 행은 애초에 이 고객 것으로 세어지지 않는다).
        for raw, mock in bot_rows:
            (bot_by_currency.setdefault(PAPER if bool(mock) else REAL, {})
             .setdefault(BOT_CURRENCY, [])
             .append(float(raw or 0.0)))
    except Exception as e:  # noqa: BLE001 — 못 셌으면 «못 쟀다» 로 돌아간다
        logger.warning("[Closing] uid=%s 오늘 손익 집계 실패 — 「%s」 로 적는다: %s",
                       user_id, RETURN_NOT_WIRED, e)
        return None

    return ClosingPnl(
        buckets=_to_buckets(by_currency.get(REAL, {})),
        bot_buckets=_to_buckets(bot_by_currency.get(REAL, {})),
        paper_buckets=_to_buckets(by_currency.get(PAPER, {})),
        paper_bot_buckets=_to_buckets(bot_by_currency.get(PAPER, {})),
        unknown_buckets=_to_buckets(by_currency.get(UNKNOWN, {})),
        unknown_bot_buckets=_to_buckets(bot_by_currency.get(UNKNOWN, {})),
    )


def format_pnl_amount(currency: str, amount: float) -> str:
    """부호를 항상 붙인다 — 「12,300원」 만으론 벌었는지 잃었는지 알 수 없다."""
    if currency == "KRW":
        return f"{amount:+,.0f}원"
    # 외화는 소수점을 버리지 않는다(USDT 0.45 가 「+0원」 이 되면 안 센 것과 같다).
    return f"{amount:+,.2f} {currency}"


def closing_pnl_line(pnl: Optional[ClosingPnl]) -> str:
    """푸시·알림함 첫 줄. 재지 못한 것을 수치로 적지 않는다(§178).

    ★구간을 글에 적는다★ 「오늘」 이라고 적으면 15:30~24:00 청산(코인·NXT)이
    빠진 것을 고객이 알 길이 없다 — 어느 구간을 센 글인지 그대로 적는다.

    ★수익을 약속하는 말을 쓰지 않는다★ 「수익률」 대신 실제로 센 것을 그대로
    적는다 — 청산 건수와 그 건들의 실현손익 합이다.
    """
    if pnl is None:
        return f"{WINDOW_LABEL} 실현손익: {RETURN_NOT_WIRED}"
    if pnl.count <= 0:
        # ★무엇을 보고 «없다» 고 하는지 적는다★ 「예약매매 없음」 만 적으면 봇을
        # 돌리는 고객은 봇을 세었는지조차 알 수 없다.
        return f"{WINDOW_LABEL} 청산된 {SCHEDULED_LABEL}·{BOT_LABEL} 거래 없음"
    # ★안 돌린 상품·계좌는 아예 안 적는다★ 「코인 봇 0건」·「모의투자 0건」 을 늘
    # 붙이면 그것을 켠 적도 없는 고객의 알림이 매일 «남의 이야기» 를 하게 된다.
    # 어느 갈래를 적고 어떤 이름을 붙이는지는 `ClosingPnl.groups` 한 곳이 정한다.
    parts = [
        f"{label} 청산 {sum(b.count for b in buckets)}건 · 실현손익 "
        + " · ".join(format_pnl_amount(b.currency, b.pnl) for b in buckets)
        for label, buckets in pnl.groups
    ]
    return f"{WINDOW_LABEL} " + " / ".join(parts)

"""고객별 수익률 집계 (2026-07, Fable5)

문제: Account.total_profit / total_profit_rate / invested_amount 를 갱신하는 코드가 없어
어드민·홈페이지의 '고객별 수익률'이 항상 0 으로 표시됐다(감사 지적).

해결: 보유종목(Holding, 미실현) + 예약매매 청산(ScheduledStrategy.realized_pnl, 실현)을
합산해 계좌별 수익을 재계산하고 Account 에 영속화한다.

- invested_amount : 현재 보유 원가 합 (Σ qty × avg_price)
- 미실현 손익      : Σ holding.profit (없으면 eval − cost 로 계산)
- 실현 손익        : Σ ScheduledStrategy.realized_pnl (status == 'exited')
- total_profit     : 미실현 + 실현
- total_profit_rate: total_profit / invested_amount × 100 (invested 0 이면 0)

호출 지점:
- 스케줄러(주기적 배치, main.py lifespan)
- 체결 직후(order_engine) — 선택적
- 어드민 수익 API 조회 시 on-demand 재계산(선택)
"""
from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone
from typing import Optional

from sqlalchemy.orm import Session

from app.db.database import SessionLocal
from app.models.models import Account, Holding, ScheduledStrategy, TradingInstance
from app.services.portfolio_pnl_text import today_pnl_unconfirmed_note
from app.services.fx_rate import (
    detect_currency,
    get_usd_krw,
    get_usd_krw_with_source,
    to_krw,
)

logger = logging.getLogger(__name__)

KST = timezone(timedelta(hours=9))


#: 계좌를 가르지 못했을 때 쓰는 값. ★0 건이 아니다★ — 「모의투자 청산 0건」 과
#: 「모의투자인지 못 갈랐다」 는 다른 말이다(§178). 화면은 이때 아무 말도 하지 않는다
#: (종전과 같다) — 없는 사실을 지어내느니 말을 아낀다.
PAPER_SPLIT_UNKNOWN = None


def _paper_instance_ids(db: Session, user_id: int) -> Optional[set]:
    """이 고객의 **모의투자** 계좌(`TradingInstance.is_mock`) id 들.

    ★왜 필요한가(2026-09-17 · BACKLOG ᶜᵖⁿ-b⁵ᵃ)★ 이 파일의 두 집계는 계좌를 한 번도
    안 봤다. 예약매매는 모의 브로커에서도 그대로 돌기 때문에(`scheduled_strategy_engine`
    이 `is_mock` 브로커를 통과시키고 모의체결은 `paper_pending_scheduler` 가 채운다)
    연습으로 낸 손익이 실계좌 손익과 **한 수로 더해져** 「누적 실현손익」 이라는
    이름을 달고 고객 화면에 찍혔다. 고객은 그 돈을 찾을 수 없다.

    ★장 마감 알림과 같은 자를 쓴다★ 판정은 `closing_pnl` 이 쓰는 것과 같은
    `TradingInstance.is_mock` 이다 — 따로 두면 같은 계좌를 푸시와 화면이 다르게
    센다.

    못 읽었으면 `None`(=가르지 못했다)이다. 빈 집합(=모의 계좌가 없다)과 다르다.
    """
    try:
        return {
            iid
            for iid, mock in db.query(TradingInstance.id, TradingInstance.is_mock)
            .filter(TradingInstance.user_id == user_id)
            .all()
            if bool(mock)
        }
    except Exception as e:  # noqa: BLE001
        logger.debug("[profit] 모의투자 계좌 판정 스킵(user=%s): %s", user_id, e)
        return PAPER_SPLIT_UNKNOWN


#: 같은 판정을 쓰는 **바깥 자리**가 쓰는 공개 이름(2026-09-19).
#: 폰 「예약매매」 성과 카드(`api/routes/scheduled_strategy.my_scheduled_performance`)도
#: 합계에 섞인 연습분을 갈라 밝히는데, 그 자리가 자기 판정을 따로 두면 같은 계좌를
#: 화면마다 다르게 센다. 이름만 공개하고 규칙은 한 벌 그대로다.
paper_instance_ids = _paper_instance_ids


def recompute_account_profit(db: Session, account: Account) -> dict:
    """단일 계좌의 수익 재계산 + Account 필드 갱신(commit 은 호출자 책임 아님 — 여기서 flush만)."""
    holdings = db.query(Holding).filter(Holding.account_id == account.id).all()

    invested = 0.0
    unrealized = 0.0
    for h in holdings:
        qty = h.quantity or 0
        avg = h.avg_price or 0.0
        cost = qty * avg
        invested += cost
        if h.profit is not None and (h.eval_amount or 0) > 0:
            unrealized += h.profit
        else:
            cur = h.current_price or avg
            unrealized += (qty * cur) - cost

    # 실현 손익 — 예약매매 청산 누적 (해당 사용자 전체)
    realized = 0.0
    try:
        rows = (
            db.query(ScheduledStrategy.realized_pnl)
            .filter(
                ScheduledStrategy.user_id == account.user_id,
                ScheduledStrategy.status == "exited",
            )
            .all()
        )
        realized = float(sum((r[0] or 0.0) for r in rows))
    except Exception as e:  # noqa: BLE001
        logger.debug("[profit] 실현손익 집계 스킵(user=%s): %s", account.user_id, e)

    total_profit = round(unrealized + realized, 2)
    rate = round((total_profit / invested * 100.0), 4) if invested > 0 else 0.0

    account.invested_amount = round(invested, 2)
    account.total_profit = total_profit
    account.total_profit_rate = rate

    return {
        "user_id": account.user_id,
        "invested_amount": account.invested_amount,
        "unrealized": round(unrealized, 2),
        "realized": round(realized, 2),
        "total_profit": total_profit,
        "total_profit_rate": rate,
    }


def compute_user_daily_profit(db: Session, user_id: int, days: int = 30) -> list[dict]:
    """사용자의 일별 실현손익 시계열(최근 ``days`` 일, **오늘 포함**) 반환.

    §178 — ★가짜/랜덤 금지★. 예약매매 청산(ScheduledStrategy.status == 'exited')의
    realized_pnl 을 청산일별로 합산한 '실데이터'만 사용한다. 청산 내역이 없으면
    랜덤이 아니라 정직한 0(빈 상태)을 반환한다.

    ★2026-08-27 — 고객 화면에 잘못된 숫자가 나가던 결함 셋을 고쳤다★
    (데스크톱 '수익추이' 차트 · 모바일 '오늘의 요약' 카드가 이 함수 하나를 본다.)

    ① **날짜를 UTC 로 잘랐다.** 고객이 읽는 '하루'는 한국 날짜인데 버킷 경계가
       UTC 자정(= 09:00 KST)이었다. 그래서 한국시간 00:00~09:00 에 청산된 건은
       **하루 앞 날짜에 찍혔다**. 국내장은 09:00 개장이라 티가 안 났지만
       미국주식(22:30~05:00 KST)·코인(24시간)은 그 시간대가 주력이다.
       → 청산 시각을 KST 로 변환한 뒤 날짜를 뽑는다.

    ② **통화를 섞어 더했다.** realized_pnl 을 자산군과 무관하게 그냥 합산해
       미국주식 +$50 이 '+50원' 으로 찍혔다(1/1350 로 축소). → 자산군별
       ``detect_currency`` → ``to_krw``. ★자체 환율표를 두지 않았다★ —
       포트폴리오 화면·일일 다이제스트가 쓰는 ``fx_rate`` 와 한 벌이다.
       업비트 원화마켓(crypto)은 원화 정산이라 환산하지 않는다.

    ③ **오늘이 창에서 빠져 있었다.** 창이 `어제 ~ days일 전` 이라 오늘 청산은
       어느 레코드에도 없었다. 모바일 '오늘의 요약' 카드는 오늘 날짜 레코드를
       찾아 실현손익을 표시하므로 ★얼마를 청산했든 항상 "+0" 이 떴다★.
       → 창을 `오늘 ~ (days-1)일 전` 으로 옮겼다(길이는 그대로 ``days``).

    ★2026-08-27(2) — 환산 사실을 고객에게 밝힌다★
    ②로 원화 환산이 시작됐지만 적용 환율은 **서버 로그에만** 남아서, 미국주식을
    하는 고객은 차트의 원화 숫자가 어떤 환율로 나온 건지 검산할 수 없었다.
    → 레코드에 ``fx_usd_krw`` 를 더한다. **그 날 실제로 환산이 일어났을 때만**
    채우고(안 일어난 날은 ``None`` → 화면에 환율 문구 없음), 이는 일일
    다이제스트(`fff1f152`)가 "원화 환산, 1 USD=1,350원" 을 붙이는 규칙과 같다.

    ★2026-09-04(조각 ㋿¹⁰⁵) — 그 환율이 «시세» 였는지도 함께 낸다★
    ``get_usd_krw()`` 는 원/달러를 아무 데서도 못 구했을 때 하드코딩 상수
    (``FALLBACK_RATES["USD_KRW"] = 1350.0``)를 실측치와 **같은 모양**으로 돌려준다.
    그래서 수익현황·수익추이의 창 고지가 시세가 없던 시간에도
    「해외 실현손익 N일치를 원화로 환산했습니다 · 1 USD=1,350원」이라 말했다 —
    고객은 바로 그 문구로 증권사 명세와 검산하는데, 상수를 시세라고 부른 것이라
    검산이 어긋난 이유조차 알 수 없었다(§178).
    → 레코드에 ``fx_source``('env'|'live'|'cache'|'fallback')를 더한다.
    전 기간 카드(``compute_user_lifetime_realized``)가 ㋿¹⁰³ 에서 이미 같은 필드를
    싣고 있다 — **같은 화면의 두 줄이 같은 사건을 다르게 부르지 않게** 한 벌로 맞춘다.

    수익률(profit_rate) = 당일 실현손익 / 계좌 투자원가(invested_amount) × 100.
    투자원가가 0이면 0.0.

    ★모의투자 청산이 «오늘 실현손익» 에 섞여 있었다(2026-09-17 · BACKLOG ᶜᵖⁿ-b⁵ᵃ¹)★
    전 기간 카드(``compute_user_lifetime_realized``)는 앞 회차에서 갈랐는데 이 일별
    집계는 계좌를 **한 번도 안 봤다** — 예약매매는 모의 브로커에서도 그대로 돌기
    때문에(모의체결은 ``paper_pending_scheduler`` 가 채운다) 연습으로 낸 손익이
    실계좌 손익과 한 수로 더해져 폰 홈 「오늘 실현손익」 에 찍혔다. 고객은 그 돈을
    찾을 수 없다(§178).
    ★빼지 않고 갈라 적는다★ ``profit``·``cumulative``·``profit_rate`` 는 **한 원도
    바뀌지 않는다** — 빼면 그 청산이 화면에서 사라진다. 대신 그 날 얼마가 연습분인지를
    ``paper_profit``·``paper_exit_count`` 로 밝혀 화면이 함께 적게 한다. 판정은 장 마감
    알림·전 기간 카드가 쓰는 것과 **같은 한 벌**(``_paper_instance_ids``)이다 —
    따로 두면 같은 계좌를 화면마다 다르게 센다.
    ★못 갈랐으면 0건이라 하지 않는다★ 계좌 표를 못 읽으면 두 필드가 ``None`` 이고
    화면은 종전과 똑같이 아무 말도 하지 않는다(``PAPER_SPLIT_UNKNOWN``).

    ★그 날 «청산이 몇 건이었나» 도 함께 낸다(2026-09-18 · ᶜᵖⁿ-b⁵ᵃ¹ᵇ′ᵇ)★
    금액만 내려보내면 화면은 「청산이 없던 날」과 「청산은 있었는데 합이 0 원인 날」을
    가를 수 없다. 0 원은 실제로 난다 — 본전 청산(수수료 0 인 모의 체결)이나
    ``realized_pnl`` 이 아직 NULL 인 행이다. PC [수익추이] 탭은 그 둘을 못 가른 채
    「이 집계 구간에는 청산이 없습니다」라고 적고 있었다(§178). ``exit_count`` 는
    ``LifetimeRealized.exit_count`` 와 같은 어휘이고 ``paper_exit_count`` 를 **포함**한다.

    ★그 날 합계가 «확정된 수인가» 도 함께 낸다(2026-10-08 · ᵈʳᵛ-ᵈʸᵘⁿᶜⁿᵒᵗᵉ)★
    실전 엔진은 매도가 **접수(ack)만 된** 회에도 행을 청산으로 닫고 ``exit_filled_at``
    을 찍으므로(`scheduled_strategy_engine:2699~2732` · ``exit_fill_confirmed = False``)
    그 행은 이 창에 **그대로 들어온다** — 그런데 이 함수는 그 칸을 한 번도 안 봐서
    PC [수익추이] 의 날짜별 막대·꺾은선이 그 손익을 **확정된 수처럼** 그렸다. 뒤에
    재폴링·대사가 진짜 체결가로 되쓰면(`_sync_strategy_fill:958~963`) 그 날 막대가
    말없이 바뀐다(§178). 전 기간 카드(``compute_user_lifetime_realized``)는 같은 날
    같은 규약으로 이미 갈라 적고 있다 — **같은 화면의 두 줄이 같은 사건을 다르게
    부르지 않게** 한 벌로 맞춘다.
    ★빼지 않고 갈라 적는다★ ``profit``·``cumulative``·``profit_rate`` 는 **한 원도
    바뀌지 않는다** — 확정 전 손익을 빼 버리는 것도 거짓이다. 대신 ``unconfirmed_exits``
    로 건수를, ``unconfirmed_notice`` 로 **서버가 지은 문장**을 밝힌다.

    반환: [{date, profit, profit_rate, cumulative, fx_usd_krw, fx_source,
            exit_count, paper_profit, paper_exit_count,
            unconfirmed_exits, unconfirmed_notice}, ...]
    (날짜 오름차순, 길이 == days)
    """
    today = datetime.now(KST).date()

    # 수익률 기준이 되는 투자원가 (없으면 0 → rate 0)
    account = db.query(Account).filter(Account.user_id == user_id).first()
    invested = float((account.invested_amount if account else 0.0) or 0.0)

    # 청산된 예약매매의 실현손익을 청산일(KST)별로 집계
    daily: dict = {}
    # 실제로 환산이 일어난 날만 적용 환율을 기록한다 — 고객이 검산할 수 있게.
    # (환산이 없던 날은 키가 없다 → 레코드의 fx_usd_krw 는 None)
    daily_fx: dict = {}
    # 그 환율이 어디서 온 값인가(시세인가 상수 폴백인가) — 날짜별로 같이 적는다.
    daily_fx_source: dict = {}
    # 그 날 «연습으로 낸» 몫 — 합계에서 빼지 않고 따로 센다(원화 환산 뒤 값).
    daily_paper: dict = {}
    daily_paper_count: dict = {}
    # ★그 날 청산이 «몇 건» 이었나 — 금액과 별개로 센다★
    # 금액만으로는 「청산이 없던 날」과 「청산은 있었는데 합이 0 원인 날」을 가를 수
    # 없다. 0 원은 실제로 난다 — 본전에 청산했거나(수수료 0 인 모의 체결) ·
    # `realized_pnl` 이 아직 NULL 이라 `float(None or 0.0)` 로 접힌 행이다.
    # 그 둘을 못 가르면 화면이 「이 집계 구간에는 청산이 없습니다」라고 적는다(§178).
    daily_count: dict = {}
    # ★그 날 청산 중 «증권사가 체결을 아직 확인해 주지 않은» 건수★ (2026-10-08)
    # 합계(`profit`)에서 빼지 않는다 — `paper_profit` 과 같은 규약으로 갈라 적기만 한다.
    daily_unconfirmed: dict = {}
    try:
        rows = (
            db.query(
                ScheduledStrategy.exit_filled_at,
                ScheduledStrategy.realized_pnl,
                ScheduledStrategy.asset_class,
                ScheduledStrategy.instance_id,
                ScheduledStrategy.exit_fill_confirmed,
            )
            .filter(
                ScheduledStrategy.user_id == user_id,
                ScheduledStrategy.status == "exited",
                ScheduledStrategy.exit_filled_at.isnot(None),
            )
            .all()
        )
    except Exception as e:  # noqa: BLE001
        logger.debug("[profit] 일별 실현손익 집계 스킵(user=%s): %s", user_id, e)
        rows = []

    # ★어느 돈인지 가른다★ 계좌 표는 **고객당 한 번**만 읽는다(청산 건수와 무관).
    # 청산이 0 건이면 읽지 않는다 — 가를 것이 없다.
    paper_ids = _paper_instance_ids(db, user_id) if rows else set()

    for row in rows:
        exit_at, pnl = row[0], row[1]
        asset_class = row[2] if len(row) > 2 else None
        instance_id = row[3] if len(row) > 3 else None
        if exit_at is None:
            continue
        if exit_at.tzinfo is None:  # SQLite 등 naive → UTC 로 간주
            exit_at = exit_at.replace(tzinfo=timezone.utc)
        d = exit_at.astimezone(KST).date()  # ★UTC 아님 — 고객의 '하루'는 KST★
        currency = detect_currency(asset_class or "stock")
        amount = float(pnl or 0.0)
        if currency != "KRW" and amount:
            # ★한 벌로 뽑는다★ 환율과 출처를 따로 조회하면 그 사이에 캐시가 갱신돼
            # 「상수인데 출처는 live」 같은 어긋난 짝이 나올 수 있다.
            daily_fx[d], daily_fx_source[d] = get_usd_krw_with_source()
        krw = to_krw(amount, currency)
        daily[d] = daily.get(d, 0.0) + krw
        # 금액이 0 이어도 «청산은 있었다» — 건수는 금액과 무관하게 센다.
        daily_count[d] = daily_count.get(d, 0) + 1
        # ★판정은 전 기간 카드·전략 한 줄·「오늘 PnL」 합계와 ⟪같은 잣대⟫ 다★
        #   라우트 `_to_dict` 와 `portfolio_aggregator` 가 쓰는
        #   `bool(getattr(s, "exit_fill_confirmed", False))` 그대로다 — 다른 잣대를
        #   쓰면 같은 매매를 두고 차트와 누계가 서로 다른 말을 한다.
        # ★행에 그 칸이 없는 회(구버전 DB)는 세지 않는다★ 모르면 침묵한다(§178).
        if len(row) > 4 and not bool(row[4]):
            daily_unconfirmed[d] = daily_unconfirmed.get(d, 0) + 1
        if paper_ids is not None and instance_id in paper_ids:
            daily_paper[d] = daily_paper.get(d, 0.0) + krw
            daily_paper_count[d] = daily_paper_count.get(d, 0) + 1

    if daily_fx:
        logger.info(
            "[profit] user=%s 외화 실현손익 원화 환산 적용 (1 USD=%.2f KRW, %d일)",
            user_id, get_usd_krw(), len(daily_fx),
        )

    # ★창 수준의 고지도 ⟪서버가⟫ 짓는다(2026-10-08 · 조각 ᵈʳᵛ-ʷⁿᵘⁿᶜˢᵘᵐ)★
    #   화면의 「최근 N일 실현손익」·「이번달 실현손익」 두 칸은 **이 창의 같은 행들을
    #   더한 수**다. 그 두 칸은 확정 전 청산이 섞여 있어도 0글자였다 — 오늘 칸만
    #   밝히고 그 아래 두 칸은 안 밝히면 한 상자 안에서 앞뒤가 다르다(§178).
    # ★화면이 짓게 하지 않는다★ 건수를 넘겨 화면이 글자를 지으면 오늘 칸·전 기간
    #   카드·폰 「통합 포트폴리오」·텔레그램·AI 코파일럿과 갈린다. 짓는 한 벌은
    #   오늘 칸과 **같은 함수**다(`today_pnl_unconfirmed_note`) — 새 어휘 0단어.
    # ★창 수준의 문장을 ⟪레코드마다 같은 값으로⟫ 싣는다★ 이 라우트의 응답은
    #   `List[ProfitRecord]` 평면 배열이라 봉투가 없고, 봉투로 바꾸면 **지금 고객
    #   손에 깔려 있는** PC·폰이 수익현황을 통째로 못 읽는다(깨는 것이다). 모든
    #   레코드에 같은 값을 실으면 화면은 **자리와 무관하게** 한 칸만 읽으면 된다.
    window_start = today - timedelta(days=days - 1)
    month_start = today.replace(day=1)
    window_unconfirmed = sum(
        n for d, n in daily_unconfirmed.items() if window_start <= d <= today
    )
    month_unconfirmed = sum(
        n for d, n in daily_unconfirmed.items() if month_start <= d <= today
    )
    window_unconfirmed_notice = today_pnl_unconfirmed_note(window_unconfirmed)
    month_unconfirmed_notice = today_pnl_unconfirmed_note(month_unconfirmed)

    records: list[dict] = []
    cumulative = 0.0
    for i in range(days - 1, -1, -1):  # ★오늘 포함★ (예전엔 어제에서 끝났다)
        d = today - timedelta(days=i)
        profit = round(daily.get(d, 0.0), 0)
        rate = round((profit / invested * 100.0), 2) if invested > 0 else 0.0
        cumulative += profit
        records.append({
            "date": d.isoformat(),
            "profit": profit,
            "profit_rate": rate,
            "cumulative": round(cumulative, 0),
            # 그 날 외화 청산이 실제로 환산됐을 때만 값이 있다(없으면 None).
            "fx_usd_krw": daily_fx.get(d),
            # 'fallback' 이면 그 값은 시세가 아니라 하드코딩 상수다 — 화면은 그때
            # 환율 숫자를 말하면 안 된다(§178). 환산이 없던 날은 None.
            "fx_source": daily_fx_source.get(d),
            # 그 날 청산 건수. ★`profit == 0` 과 「청산 0 건」 은 다른 말이다★
            # 질의가 통째로 깨진 날은 `rows` 가 비어 모든 날이 0 건인데, 그것은
            # 위 `except` 가 로그로 남긴다(건수 0 을 «없다» 로 읽는 것은 화면 몫).
            "exit_count": daily_count.get(d, 0),
            # 그 날 실현손익 중 «모의투자 계좌» 몫. ★위 profit 에서 빼지 않았다★ —
            # 갈라 적기만 한다. 계좌를 못 갈랐으면 둘 다 None(=「0건」이 아니다).
            "paper_profit": (
                round(daily_paper.get(d, 0.0), 0) if paper_ids is not None else PAPER_SPLIT_UNKNOWN
            ),
            "paper_exit_count": (
                daily_paper_count.get(d, 0) if paper_ids is not None else PAPER_SPLIT_UNKNOWN
            ),
            # ★그 날 합계에 섞인 «증권사가 체결을 아직 확인해 주지 않은» 청산 건수★
            #   (2026-10-08) 실전 엔진은 매도 주문이 **접수(ack)만 된** 회에도 행을
            #   청산으로 닫고 `exit_filled_at` 을 찍으며 `realized_pnl` 을 ⟪그 시점
            #   현재가⟫ 로 계산해 넣는다(`scheduled_strategy_engine:2699~2732` ·
            #   `exit_fill_confirmed = False`) — 그 행은 이 집계의 창에 **그대로
            #   들어온다**. 뒤에 재폴링·대사가 **진짜 체결가로 되쓰면**
            #   (`_sync_strategy_fill:958~963`) 그 날 막대의 높이가 말없이 바뀐다.
            # ★`profit` 은 한 원도 바뀌지 않는다★ 확정 전 손익을 빼 버리는 것도
            #   거짓이다 — `paper_profit` 과 같은 규약으로 갈라 적기만 한다.
            "unconfirmed_exits": daily_unconfirmed.get(d, 0),
            # ★문장까지 서버가 짓는다★ 화면이 건수를 보고 글자를 지으면 전 기간
            #   카드(`realized_notice`)·폰 「통합 포트폴리오」·텔레그램 `/잔고`·
            #   `/수익`·AI 코파일럿과 또 갈린다. 그 다섯이 쓰는 한 벌
            #   (`portfolio_pnl_text.today_pnl_unconfirmed_note`)을 **그대로** 부른다
            #   — ★새 어휘 0단어★. 0건인 날은 **0글자**다(침묵한다 · §178).
            "unconfirmed_notice": today_pnl_unconfirmed_note(daily_unconfirmed.get(d, 0)),
            # ★창(최근 N일) 전체·이번달(그 달 1일~오늘)의 같은 사실★ 두 칸은 **이
            #   창의 모든 레코드에 같은 값**이다(위 머리주석의 사유). 0건이면 둘 다
            #   **0글자**라 화면이 예전과 한 글자도 같다.
            # ★이번달 칸의 창이 그 달 1일을 못 덮는 회★ 는 화면이 숫자 대신 사유를
            #   내므로(`monthToDateRealized`) 그 갈래에서는 이 문장을 안 그린다 —
            #   판정은 화면 한 곳이 쥔다(여기서 다시 하지 않는다).
            "window_unconfirmed_exits": window_unconfirmed,
            "window_unconfirmed_notice": window_unconfirmed_notice,
            "month_unconfirmed_exits": month_unconfirmed,
            "month_unconfirmed_notice": month_unconfirmed_notice,
        })
    return records


def compute_user_lifetime_realized(db: Session, user_id: int) -> dict:
    """사용자의 **전 기간** 누적 실현손익(원화). 창을 두지 않는다.

    ★왜 별도 함수인가(2026-08-28)★ ``compute_user_daily_profit`` 의 ``cumulative``
    는 **받은 창의 시작에서 0 으로 놓고** 누적한 값이라 전 기간 누계가 아니다.
    그 값을 '누적' 이라 부르던 화면이 실제로 있었고(데스크톱 수익추이 카드),
    1년을 매매한 고객에게 최근 한 달치를 '누적' 이라고 말했다(§178).
    창 밖의 과거는 그 응답 어느 필드에도 없어서 화면이 만들 수 없다 — 그래서
    여기서 낸다.

    ★``Account.total_profit`` 을 쓰지 않는 이유★ 그건 **미실현 + 실현**을 합친
    값이라(``recompute_account_profit``) '누적 실현손익' 이 아니다. 그대로 쓰면
    보유평가액이 섞인 숫자에 실현손익이라는 이름을 붙이게 된다.

    집계 범위: ``ScheduledStrategy.status == 'exited'`` 의 ``realized_pnl`` 전부.
    ★**예약매매 청산분만**이다★ — 수동 매매·브리지 체결은 여기 없다. 화면이 그
    범위를 반드시 함께 밝혀야 한다(데스크톱 ``REALIZED_SCOPE_NOTE``).

    ★날짜 없는 청산도 합계에서 빼지 않는다★ ``exit_filled_at`` 이 비어 있는
    청산건은 **언제인지만** 모르는 것이지 손익이 없는 게 아니다. 일별 집계는
    버킷이 필요해 그런 건을 뺄 수밖에 없지만(위 함수), 전 기간 합계는 뺄 이유가
    없다 — 빼면 고객 돈이 화면에서 사라진다. 대신 ``undated_count`` 로 몇 건이
    구간(``first_exit_date`` ~ ``last_exit_date``) 밖에 있는지 밝힌다.

    통화는 위 일별 집계와 **같은 한 벌**(``detect_currency`` → ``to_krw``)로
    환산한다. 자체 환율표를 두면 두 화면의 값이 갈린다.

    ★모의투자 청산이 «실현손익» 이라는 이름을 달고 섞여 있었다(2026-09-17)★
    예약매매는 모의 브로커에서도 그대로 돈다 — 그런데 이 집계는 계좌를 한 번도
    안 봐서, 연습으로 낸 손익이 실계좌 손익과 한 수로 더해져 고객 화면의
    「전 기간 누적 실현손익」 에 찍혔다. 고객은 그 돈을 찾을 수 없다(§178).
    ★빼지 않고 갈라 적는다★ 합계(``realized``)는 **한 원도 바뀌지 않는다** —
    모의투자도 고객이 한 일이라 빼면 그 청산이 화면에서 사라진다. 대신 그중
    얼마가 연습분인지를 ``paper_realized``·``paper_exit_count`` 로 밝혀 화면이
    함께 적게 한다. 장 마감 알림(``closing_pnl``)이 고른 것과 같은 길이고,
    판정도 같은 ``TradingInstance.is_mock`` 한 벌이다.
    ★못 갈랐으면 0건이라 하지 않는다★ 계좌 표를 못 읽으면 두 필드가 ``None``
    이다 — 화면은 그때 종전과 똑같이 아무 말도 하지 않는다.

    반환: {realized, exit_count, first_exit_date, last_exit_date,
           undated_count, fx_usd_krw, paper_realized, paper_exit_count}
    청산이 한 건도 없으면 ``exit_count == 0`` + ``realized == 0.0`` 이고 날짜는
    ``None`` 이다 — 화면은 이걸 '0원을 벌었다' 가 아니라 **빈 상태**로 읽어야 한다.
    """
    try:
        rows = (
            db.query(
                ScheduledStrategy.exit_filled_at,
                ScheduledStrategy.realized_pnl,
                ScheduledStrategy.asset_class,
                ScheduledStrategy.instance_id,
                ScheduledStrategy.exit_fill_confirmed,
            )
            .filter(
                ScheduledStrategy.user_id == user_id,
                ScheduledStrategy.status == "exited",
            )
            .all()
        )
    except Exception as e:  # noqa: BLE001
        logger.debug("[profit] 전 기간 실현손익 집계 스킵(user=%s): %s", user_id, e)
        rows = []

    # ★어느 돈인지 가른다★ 계좌 표는 **고객당 한 번**만 읽는다(청산 건수와 무관).
    paper_ids = _paper_instance_ids(db, user_id) if rows else set()

    total = 0.0
    converted = False
    first_d = None
    last_d = None
    undated = 0
    paper_total = 0.0
    paper_count = 0
    unconfirmed = 0

    for row in rows:
        exit_at, pnl = row[0], row[1]
        asset_class = row[2] if len(row) > 2 else None
        instance_id = row[3] if len(row) > 3 else None
        # ★판정은 전략 ⟪한 줄⟫·「오늘 PnL」 합계와 같은 잣대다★ 라우트 `_to_dict` 와
        #   `portfolio_aggregator` 가 쓰는 `bool(getattr(s,"exit_fill_confirmed",False))`
        #   그대로다 — 다른 잣대를 쓰면 같은 매매를 두고 목록과 누계가 다른 말을 한다.
        #   ★행에 그 칸이 없는 회(구버전 DB)는 세지 않는다★ 모르면 침묵한다(§178).
        if len(row) > 4 and not bool(row[4]):
            unconfirmed += 1
        currency = detect_currency(asset_class or "stock")
        amount = float(pnl or 0.0)
        if currency != "KRW" and amount:
            converted = True
        krw = to_krw(amount, currency)
        total += krw
        # 계좌를 못 갈랐으면(`None`) 아무것도 모의라고 하지 않는다 — 단정하느니
        # 말을 아낀다. 계좌 행을 못 찾은 청산도 모의라고 하지 않는다.
        if paper_ids and instance_id in paper_ids:
            paper_total += krw
            paper_count += 1

        if exit_at is None:
            undated += 1
            continue
        if exit_at.tzinfo is None:  # SQLite 등 naive → UTC 로 간주
            exit_at = exit_at.replace(tzinfo=timezone.utc)
        d = exit_at.astimezone(KST).date()  # ★고객의 '하루'는 KST★
        if first_d is None or d < first_d:
            first_d = d
        if last_d is None or d > last_d:
            last_d = d

    # 실제로 환산이 일어났을 때만 값이 있다(없으면 None → 화면에 환율 문구 없음).
    #
    # ★환율이 «어디서 온 값인지» 를 함께 낸다(2026-09-04 조각 ㋿¹⁰³)★
    # `get_usd_krw()` 는 시세를 못 구하면 `FALLBACK_RATES["USD_KRW"] = 1350.0` 상수를
    # 실측치와 **같은 모양**으로 돌려준다. 화면(데스크톱 누적 실현손익 카드)은 그 값을
    # 「1 USD=1,350원 으로 환산했습니다」라고 찍고, 고객은 그 문구로 증권사 명세와
    # 검산한다 — 상수를 시세라고 말한 것이라 §178 위반이다. 무엇으로 곱했는지가
    # 아니라 **그 곱셈을 믿어도 되는지**를 화면이 판정할 수 있어야 한다.
    fx_rate, fx_source = get_usd_krw_with_source()
    return {
        "realized": round(total, 0),
        "exit_count": len(rows),
        # ★합계에서 빼지 않는다 — 갈라 적는다★ 모의투자도 고객이 한 일이라 빼면
        # 「청산 없음」 이 되어 안 잰 것을 없다고 적는 꼴이다. 장 마감 알림
        # (`closing_pnl`)이 고른 것과 같은 길이다. 못 갈랐으면 `None` 이고 화면은
        # 종전과 똑같이 아무 말도 하지 않는다(0건이라고 말하지 않는다).
        "paper_realized": round(paper_total, 0) if paper_ids is not None else None,
        "paper_exit_count": paper_count if paper_ids is not None else None,
        "first_exit_date": first_d.isoformat() if first_d else None,
        "last_exit_date": last_d.isoformat() if last_d else None,
        "undated_count": undated,
        # ★증권사가 체결을 아직 확인해 주지 않은 청산이 이 누계에 몇 건 섞였는가★
        #   (2026-10-08) 실전 엔진은 매도 주문이 **접수(ack)만 된** 회에도 행을
        #   청산으로 닫고 `realized_pnl` 을 ⟪그 시점 현재가⟫ 로 계산해 넣는다
        #   (`scheduled_strategy_engine:2698~2732` · `exit_fill_confirmed = False`) ·
        #   뒤에 재폴링·대사가 **진짜 체결가로 되쓴다**(`_sync_strategy_fill:958~963`).
        # ★합계(`realized`)는 한 원도 바뀌지 않는다★ 확정 전 손익을 빼 버리는 것도
        #   거짓이다(`paper_realized` 와 같은 규약) — 갈라 적기만 한다.
        # ★문장까지 서버가 짓는다★ 화면이 건수를 보고 글자를 지으면 폰 「통합
        #   포트폴리오」·텔레그램 `/잔고`·`/수익`·AI 코파일럿과 또 갈린다. 그 넷이
        #   쓰는 한 벌(`portfolio_pnl_text.today_pnl_unconfirmed_note`)을 그대로
        #   부른다 — ★새 어휘 0단어★.
        "unconfirmed_exits": unconfirmed,
        "realized_confirmed": unconfirmed == 0,
        "realized_notice": today_pnl_unconfirmed_note(unconfirmed),
        "fx_usd_krw": fx_rate if converted else None,
        # 'env' | 'live' | 'cache' | 'fallback'. 환산이 없으면 None(말할 것이 없다).
        "fx_source": fx_source if converted else None,
    }


def recompute_user_profit(db: Session, user_id: int) -> Optional[dict]:
    """특정 사용자의 계좌 수익 재계산 + commit."""
    account = db.query(Account).filter(Account.user_id == user_id).first()
    if not account:
        return None
    out = recompute_account_profit(db, account)
    db.commit()
    return out


def recompute_all_profits(db: Optional[Session] = None) -> int:
    """전 계좌 수익 재계산 배치. 갱신 건수 반환."""
    own = False
    if db is None:
        db = SessionLocal()
        own = True
    try:
        accounts = db.query(Account).all()
        n = 0
        for acc in accounts:
            try:
                recompute_account_profit(db, acc)
                n += 1
            except Exception as e:  # noqa: BLE001
                logger.warning("[profit] 계좌 %s 재계산 실패: %s", acc.id, e)
        db.commit()
        logger.info("[profit] 전 계좌 수익 재계산 완료: %d건", n)
        return n
    finally:
        if own:
            db.close()


async def profit_aggregation_loop(interval_sec: int = 300):
    """주기 배치 — main.py lifespan 에서 asyncio task 로 기동."""
    import asyncio
    while True:
        try:
            await asyncio.to_thread(recompute_all_profits)
        except Exception as e:  # noqa: BLE001
            logger.error("[profit] 집계 루프 오류: %s", e)
        await asyncio.sleep(interval_sec)

"""장 마감 알림이 «이 고객의» 오늘을 적는가.

★고친 것★ 종전 장 마감 푸시·앱 알림함은 전체 고객에게 한 벌의 글을 보냈고,
첫 줄이 늘 「오늘 수익률: 산출 미연동」 이었다(계좌 손익은 사람마다 다르니
한 벌의 글에 담을 수가 없었다). 이제 고객마다 오늘 청산된 예약매매를 **정산
통화별로 갈라** 세어 적는다.

여기서 못박는 것:
  ① 문구 — 못 잰 것·0건·N건을 가른다(§178). 0원이라고 적지 않는다.
  ② 집계 — **직전 발송(어제 15:30 KST) 이후** 청산 체결된 예약매매를 정산
     통화별로 갈라 센다. 구간 밖·다른 사람·`exit_filled_at` 이 없는 행은 안 센다.
     ★구간이 «KST 하루» 가 아닌 이유(2026-09-17)★ 글은 15:30 에 나가는데 코인은
     자정까지, NXT 예약매매는 20:00 까지 청산이 이어진다 — 하루로 세면 그 건들이
     **그날 글에도 다음 날 글에도** 안 들어갔다. 여기서 «정확히 한 번» 을 못박는다.
  ③ 배선 — 고객마다 «자기 글» 이 가고, 알림함 행도 그 고객 것으로 남는다.
"""
from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from unittest.mock import MagicMock, patch

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.models.models import ScheduledStrategy, SniperBotTrade, TradingInstance
from app.models.trade_log import TradeLog
from app.services.closing_pnl import (
    BOT_CURRENCY,
    BOT_LABEL,
    PAPER_PREFIX,
    REAL_PREFIX,
    UNKNOWN_PREFIX,
    RETURN_NOT_WIRED,
    SCHEDULED_LABEL,
    ClosingPnl,
    CurrencyPnl,
    REPORT_CUTOFF,
    WINDOW_LABEL,
    closing_pnl_line,
    closing_window_utc,
    compute_closing_pnl,
)


def _krw(count: int, pnl: float) -> ClosingPnl:
    """원화 한 통화뿐인 집계 — 종전 글 모양을 그대로 재는 자리에 쓴다."""
    return ClosingPnl((CurrencyPnl("KRW", count, pnl),))


# ── ① 문구 ───────────────────────────────────────────────────────────────────


class TestClosingPnlLine:
    def test_unmeasured_stays_not_wired(self):
        # 못 쟀으면 종전과 같은 표기 — 0원이라고 적지 않는다.
        line = closing_pnl_line(None)
        assert RETURN_NOT_WIRED in line
        assert "0원" not in line

    def test_no_exit_today_is_a_fact_not_a_gap(self):
        line = closing_pnl_line(ClosingPnl())
        assert line == f"{WINDOW_LABEL} 청산된 {SCHEDULED_LABEL}·{BOT_LABEL} 거래 없음"
        assert RETURN_NOT_WIRED not in line

    def test_profit_is_signed_and_grouped(self):
        line = closing_pnl_line(_krw(2, 12300.0))
        assert "2건" in line
        assert "+12,300원" in line

    def test_loss_keeps_its_sign(self):
        line = closing_pnl_line(_krw(1, -4500.0))
        assert "-4,500원" in line

    def test_currencies_are_printed_side_by_side_never_added(self):
        # ★원과 USDT 를 한 수로 더하지 않는다★ 나란히 적는다.
        line = closing_pnl_line(ClosingPnl((
            CurrencyPnl("KRW", 2, 12300.0), CurrencyPnl("USDT", 1, 45.2),
        )))
        assert "3건" in line                       # 건수는 통화와 무관하다
        assert "+12,300원" in line
        assert "+45.20 USDT" in line
        assert "12345" not in line.replace(",", "")  # 두 통화를 더한 수는 없다

    def test_never_promises_a_return(self):
        # 컴플라이언스 — 수익을 약속하는 말을 쓰지 않는다.
        for pnl in (ClosingPnl(), _krw(3, 1000.0)):
            line = closing_pnl_line(pnl)
            assert "수익률" not in line
            assert "수익보장" not in line


class TestWindowIsWrittenIntoTheText:
    """구간을 글에 적는다 — 「오늘」 이라고 적으면 잘린 반나절을 고객이 모른다."""

    def test_every_line_names_the_window(self):
        for pnl in (None, ClosingPnl(), _krw(1, 100.0)):
            assert closing_pnl_line(pnl).startswith(WINDOW_LABEL)

    def test_the_label_does_not_claim_to_be_today(self):
        # 15:30~24:00 청산이 빠져 있으므로 «오늘» 이라고 부르면 §178 위반이다.
        assert not WINDOW_LABEL.startswith("오늘")


def test_window_runs_from_the_previous_send_to_this_one():
    start, end = closing_window_utc(date(2026, 9, 17))
    # KST 9/16 15:30 → 9/17 15:30 (UTC 로는 -9h)
    assert start == datetime(2026, 9, 16, 6, 30, tzinfo=timezone.utc)
    assert end == datetime(2026, 9, 17, 6, 30, tzinfo=timezone.utc)
    assert end - start == timedelta(hours=24)


def test_windows_of_consecutive_days_tile_without_gap_or_overlap():
    """★이 회차의 핵심★ 어제 글의 끝과 오늘 글의 시작이 **같은 순간**이어야
    모든 청산이 정확히 한 번 들어간다. 종전 KST 하루 구간은 여기서 15:30~24:00
    만큼의 구멍(=어느 글에도 안 들어가는 시간)이 났다."""
    _, yesterday_end = closing_window_utc(date(2026, 9, 16))
    today_start, _ = closing_window_utc(date(2026, 9, 17))
    assert yesterday_end == today_start


def test_cutoff_matches_the_scheduler_send_time():
    """★값이 어긋나면 조용히 구멍이 난다★ `closing_pnl` 은 순환 import 를 피하려
    시각을 제 파일에 적어 두었다 — 여기서 스케줄러와 같은 값인지 못질한다."""
    from app.ai.ai_scheduler import CLOSING_REPORT_TIME

    assert REPORT_CUTOFF == CLOSING_REPORT_TIME


# ── ② 집계 ───────────────────────────────────────────────────────────────────


@pytest.fixture
def session():
    engine = create_engine("sqlite://")
    ScheduledStrategy.__table__.create(engine)
    # 코인 봇 청산은 계좌(`TradingInstance`)를 거쳐야 «누구 것» 인지 알 수 있다.
    TradingInstance.__table__.create(engine)
    SniperBotTrade.__table__.create(engine)
    # ★반복매매의 «끝난 사이클» 은 이 장부에 있다(2026-09-19)★ 재무장되면
    # `ScheduledStrategy` 행에서는 지워지므로 집계가 이 표를 함께 읽는다.
    # 없으면 질의가 통째로 깨져 **모든 시험이 「산출 미연동」** 을 받는다.
    TradeLog.__table__.create(engine)
    s = sessionmaker(bind=engine)()
    yield s
    s.close()


def _instance(session, instance_id: int, user_id: int, is_mock: bool = False):
    """계좌 한 개. ★기본은 실계좌★ — 모델 기본값(`is_mock=True`)을 그대로 쓰면
    시험이 저도 모르게 «모의투자 계좌» 를 만들어 갈래를 뒤집는다."""
    if session.query(TradingInstance).filter(TradingInstance.id == instance_id).first():
        return
    session.add(TradingInstance(id=instance_id, user_id=user_id, name="봇계좌",
                                broker_type="binance", asset_class="crypto",
                                account_no="X", status="running", is_mock=is_mock))
    session.commit()


def _bot_exit(session, instance_id: int = 1, pnl_usdt: float = 0.0, exit_at=None):
    """WILD_SNIPER 가 남기는 «진입~청산 한 사이클» 한 행."""
    session.add(SniperBotTrade(instance_id=instance_id, symbol="BTCUSDT",
                               pnl_usdt=pnl_usdt, exit_at=exit_at))
    session.commit()


def _exited(session, **kw):
    # 청산 행은 늘 어떤 계좌에 매달려 있다(`instance_id` 는 NOT NULL FK) — 계좌가
    # 실계좌인지 모의인지가 곧 글의 갈래라, 여기서 함께 만든다.
    instance_id = kw.get("instance_id", 1)
    _instance(session, instance_id, kw.get("user_id", 1), is_mock=kw.get("is_mock", False))
    row = ScheduledStrategy(
        user_id=kw.get("user_id", 1),
        instance_id=instance_id,
        asset_class=kw.get("asset_class", "stock"),
        symbol="005930",
        status=kw.get("status", "exited"),
        realized_pnl=kw.get("realized_pnl", 0.0),
        exit_filled_at=kw.get("exit_filled_at"),
        expires_at=datetime(2026, 9, 30, tzinfo=timezone.utc),
        user_consent_at=datetime(2026, 9, 17, tzinfo=timezone.utc),
        user_consent_text="테스트",
    )
    session.add(row)
    session.commit()
    return row


TODAY = date(2026, 9, 17)
NOON = datetime(2026, 9, 17, 3, 0, tzinfo=timezone.utc)      # KST 12:00
YESTERDAY_NOON = NOON - timedelta(days=1)
# 코인·NXT 가 실제로 청산되는 저녁 시각 — 종전 구간이 통째로 흘리던 자리다.
YESTERDAY_EVENING = datetime(2026, 9, 16, 12, 0, tzinfo=timezone.utc)   # KST 9/16 21:00
TONIGHT = datetime(2026, 9, 17, 12, 0, tzinfo=timezone.utc)             # KST 9/17 21:00
JUST_BEFORE_CUTOFF = datetime(2026, 9, 17, 6, 29, tzinfo=timezone.utc)  # KST 15:29
JUST_AFTER_CUTOFF = datetime(2026, 9, 17, 6, 31, tzinfo=timezone.utc)   # KST 15:31


class TestComputeClosingPnl:
    def test_sums_only_todays_exits(self, session):
        _exited(session, realized_pnl=10000.0, exit_filled_at=NOON)
        _exited(session, realized_pnl=-2500.0, exit_filled_at=NOON)
        _exited(session, realized_pnl=999999.0, exit_filled_at=YESTERDAY_NOON)
        got = compute_closing_pnl(session, user_id=1, day=TODAY)
        assert got == _krw(2, 7500.0)

    def test_last_nights_coin_exit_is_finally_counted(self, session):
        """★이 회차가 고치는 것★ 어젯밤 21:00 에 청산된 코인 예약매매.
        종전 구간(오늘 00:00~24:00)에서는 어제 글에도(15:30 에 나갔으니 아직
        일어나지 않았다) 오늘 글에도(날짜가 어제다) 안 들어갔다 — 사라졌다."""
        _exited(session, asset_class="crypto", realized_pnl=8000.0,
                exit_filled_at=YESTERDAY_EVENING)
        assert compute_closing_pnl(session, user_id=1, day=TODAY) == _krw(1, 8000.0)

    def test_tonights_exit_waits_for_tomorrows_report(self, session):
        """오늘 21:00 청산은 아직 일어나지 않았다 — 내일 글이 센다.
        (내일 글의 구간이 오늘 15:30 에서 시작하므로 빠지지 않는다.)"""
        _exited(session, asset_class="crypto", realized_pnl=8000.0, exit_filled_at=TONIGHT)
        assert compute_closing_pnl(session, user_id=1, day=TODAY) == ClosingPnl()
        tomorrow = TODAY + timedelta(days=1)
        assert compute_closing_pnl(session, user_id=1, day=tomorrow) == _krw(1, 8000.0)

    def test_the_cutoff_minute_belongs_to_exactly_one_report(self, session):
        # 15:29 는 오늘 글, 15:31 은 내일 글 — 경계에서 두 번 세지 않는다.
        _exited(session, realized_pnl=100.0, exit_filled_at=JUST_BEFORE_CUTOFF)
        _exited(session, realized_pnl=200.0, exit_filled_at=JUST_AFTER_CUTOFF)
        assert compute_closing_pnl(session, user_id=1, day=TODAY) == _krw(1, 100.0)
        assert compute_closing_pnl(session, user_id=1, day=TODAY + timedelta(days=1)) == _krw(1, 200.0)

    def test_other_users_are_not_counted(self, session):
        _exited(session, user_id=2, realized_pnl=50000.0, exit_filled_at=NOON)
        assert compute_closing_pnl(session, user_id=1, day=TODAY) == ClosingPnl()

    def test_krw_settled_classes_share_one_bucket(self, session):
        # 업비트 원화마켓(`crypto`)은 국내주식과 같은 원화다 — 한 칸에 더한다.
        _exited(session, realized_pnl=10000.0, exit_filled_at=NOON)
        _exited(session, asset_class="crypto", realized_pnl=3500.0, exit_filled_at=NOON)
        assert compute_closing_pnl(session, user_id=1, day=TODAY) == _krw(2, 13500.0)

    def test_foreign_currency_is_a_separate_bucket_never_a_sum(self, session):
        # ★원과 USDT 를 한 수로 더하지 않는다★ 종전에는 이 행들을 통째로 뺐다 —
        #   그래서 코인·미국주식 예약매매만 돌리는 고객은 매일 「없음」 만 받았다.
        _exited(session, realized_pnl=10000.0, exit_filled_at=NOON)
        _exited(session, asset_class="spot", realized_pnl=45.2, exit_filled_at=NOON)
        _exited(session, asset_class="us_stock", realized_pnl=-12.5, exit_filled_at=NOON)
        got = compute_closing_pnl(session, user_id=1, day=TODAY)
        assert got.count == 3
        # 원화 먼저, 그다음 USD·USDT — 국내 고객이 읽는 글이다.
        assert got.buckets == (
            CurrencyPnl("KRW", 1, 10000.0),
            CurrencyPnl("USD", 1, -12.5),
            CurrencyPnl("USDT", 1, 45.2),
        )

    def test_a_usdt_only_customer_is_no_longer_silent(self, session):
        _exited(session, asset_class="futures", realized_pnl=45.2, exit_filled_at=NOON)
        line = closing_pnl_line(compute_closing_pnl(session, user_id=1, day=TODAY))
        assert "1건" in line
        assert "+45.20 USDT" in line
        assert "없음" not in line

    def test_a_new_currency_does_not_silently_vanish(self, session, monkeypatch):
        # 자산군이 늘어 `detect_currency` 가 새 코드를 돌려줘도 빠지지 않는다.
        monkeypatch.setattr("app.services.closing_pnl.detect_currency", lambda ac: "JPY")
        _exited(session, realized_pnl=800.0, exit_filled_at=NOON)
        got = compute_closing_pnl(session, user_id=1, day=TODAY)
        assert got.buckets == (CurrencyPnl("JPY", 1, 800.0),)
        assert "+800.00 JPY" in closing_pnl_line(got)

    def test_still_running_strategies_are_not_counted(self, session):
        _exited(session, status="entered", realized_pnl=1000.0, exit_filled_at=NOON)
        assert compute_closing_pnl(session, user_id=1, day=TODAY) == ClosingPnl()

    def test_exit_without_a_timestamp_is_not_pulled_into_today(self, session):
        # 언제 청산됐는지 모르는 행을 오늘로 끌어오면 §178 위반이다.
        _exited(session, realized_pnl=7000.0, exit_filled_at=None)
        assert compute_closing_pnl(session, user_id=1, day=TODAY) == ClosingPnl()

class TestCoinBotExitsAreCountedToo:
    """★이 회차가 고치는 것★ 코인 봇(WILD_SNIPER)만 켜 둔 고객은 봇이 밤새 몇 번을
    청산해도 매일 15:30 에 「청산된 예약매매 없음」 한 줄만 받았다."""

    def test_a_bot_only_customer_is_no_longer_silent(self, session):
        _instance(session, 1, user_id=1)
        _bot_exit(session, pnl_usdt=12.5, exit_at=YESTERDAY_EVENING)
        _bot_exit(session, pnl_usdt=-4.0, exit_at=NOON)
        got = compute_closing_pnl(session, user_id=1, day=TODAY)
        assert got.buckets == ()                                  # 예약매매는 0건
        assert got.bot_buckets == (CurrencyPnl(BOT_CURRENCY, 2, 8.5),)
        line = closing_pnl_line(got)
        assert f"{BOT_LABEL} 청산 2건" in line
        assert "+8.50 USDT" in line
        assert "없음" not in line

    def test_bot_and_scheduled_are_written_apart_never_summed(self, session):
        # ★한 수로 합치지 않는다★ 예약매매를 한 건도 안 돌린 고객의 글이
        #   「예약매매 청산 3건」 이 되면 §178 위반이다.
        _instance(session, 1, user_id=1)
        _exited(session, realized_pnl=10000.0, exit_filled_at=NOON)
        _bot_exit(session, pnl_usdt=45.2, exit_at=NOON)
        got = compute_closing_pnl(session, user_id=1, day=TODAY)
        assert got.count == 2
        line = closing_pnl_line(got)
        assert f"{SCHEDULED_LABEL} 청산 1건 · 실현손익 +10,000원" in line
        assert f"{BOT_LABEL} 청산 1건 · 실현손익 +45.20 USDT" in line

    def test_a_customer_without_a_bot_never_reads_about_one(self, session):
        # 봇을 켠 적 없는 고객의 알림이 매일 «봇 이야기» 를 하면 안 된다.
        _exited(session, realized_pnl=10000.0, exit_filled_at=NOON)
        assert BOT_LABEL not in closing_pnl_line(compute_closing_pnl(session, user_id=1, day=TODAY))

    def test_another_persons_bot_is_not_counted(self, session):
        # 봇 표에는 `user_id` 가 없다 — 계좌를 거쳐 가르는 것이 맞는지 못박는다.
        _instance(session, 7, user_id=2)
        _bot_exit(session, instance_id=7, pnl_usdt=999.0, exit_at=NOON)
        assert compute_closing_pnl(session, user_id=1, day=TODAY) == ClosingPnl()

    def test_bot_exits_use_the_same_window(self, session):
        # 구간 밖(어제 낮·오늘 밤)은 다른 글이 센다 — 두 번 세지도, 빠지지도 않는다.
        _instance(session, 1, user_id=1)
        _bot_exit(session, pnl_usdt=1.0, exit_at=YESTERDAY_NOON)
        _bot_exit(session, pnl_usdt=2.0, exit_at=TONIGHT)
        _bot_exit(session, pnl_usdt=3.0, exit_at=JUST_BEFORE_CUTOFF)
        got = compute_closing_pnl(session, user_id=1, day=TODAY)
        assert got.bot_buckets == (CurrencyPnl(BOT_CURRENCY, 1, 3.0),)

    def test_bot_exit_without_a_timestamp_is_not_pulled_in(self, session):
        # 언제 청산됐는지 모르는 행을 이 구간으로 끌어오면 §178 위반이다.
        _instance(session, 1, user_id=1)
        _bot_exit(session, pnl_usdt=7.0, exit_at=None)
        assert compute_closing_pnl(session, user_id=1, day=TODAY) == ClosingPnl()

    def test_bot_pnl_is_never_relabelled_as_won(self, session):
        # WILD_SNIPER 는 Binance Spot 이다 — USDT 를 「원」 으로 적으면 자릿수가
        # 통째로 달라진다.
        _instance(session, 1, user_id=1)
        _bot_exit(session, pnl_usdt=45.2, exit_at=NOON)
        line = closing_pnl_line(compute_closing_pnl(session, user_id=1, day=TODAY))
        assert "USDT" in line
        assert "원" not in line


class TestPartialMeasurementIsNeverPrintedAsNone:
    def test_a_bot_query_failure_takes_the_whole_line_to_not_wired(self):
        """★둘 중 하나만 깨져도 「산출 미연동」★ 예약매매 줄만 내보내면 고객 눈에는
        «봇이 한 건도 청산하지 않은 날» 과 구별이 안 된다 — 안 잰 것을 「없음」 으로
        적는 것이다."""
        db = MagicMock()
        calls = {"n": 0}

        def query(*cols):
            calls["n"] += 1
            if calls["n"] == 1:                       # 예약매매 — 정상
                q = MagicMock()
                q.filter.return_value.all.return_value = [("stock", 10000.0)]
                return q
            raise RuntimeError("sniper_bot_trades 없음")

        db.query.side_effect = query
        assert compute_closing_pnl(db, user_id=1, day=TODAY) is None


class TestComputeClosingPnlErrors:
    def test_a_broken_row_does_not_escape_and_kill_everyone_elses_alert(self):
        # 이 함수는 고객 한 명마다 불린다 — 예외가 새면 그날 알림이 전원에게 안 나간다.
        broken = MagicMock()
        broken.query.return_value.filter.return_value.all.return_value = [("stock",)]
        assert compute_closing_pnl(broken, user_id=1, day=TODAY) is None

    def test_db_failure_is_not_measured_zero(self):
        broken = MagicMock()
        broken.query.side_effect = RuntimeError("DB down")
        assert compute_closing_pnl(broken, user_id=1, day=TODAY) is None
        assert RETURN_NOT_WIRED in closing_pnl_line(None)


# ── ③ 배선 (스케줄러) ────────────────────────────────────────────────────────


def _fake_db(users, tokens):
    """`User.id` 질의와 `DeviceToken` 질의를 갈라 답하는 가짜 세션."""
    db = MagicMock()

    def query(*cols):
        q = MagicMock()
        key = getattr(cols[0], "key", None)
        if key == "id":                             # User.id
            q.filter.return_value.all.return_value = [(u,) for u in users]
        else:                                       # DeviceToken.user_id, .token
            q.join.return_value.filter.return_value.all.return_value = tokens
        return q

    db.query.side_effect = query
    return db


@pytest.mark.asyncio
class TestClosingHandlerSendsPerCustomer:
    async def _run(self, users, tokens, pnl_by_uid, push=None, index=None):
        from app.ai import ai_scheduler

        generator = MagicMock()
        generator.generate_closing_report.return_value = {
            "tomorrow_outlook": "코스피가 전일 대비 +1.00% 마감했습니다",
            "summary": "요약",
        }

        async def fake_fetch(*a, **kw):
            return index

        sent, saved = [], []

        def default_push(**kw):
            sent.append(kw)
            return {"success_count": len(kw["tokens"])}

        def save(_db, mtype, title, body, user_id=None):
            saved.append((user_id, body))
            return True

        with (
            patch("app.ai.ai_scheduler.ReportGenerator", return_value=generator),
            patch("app.ai.ai_scheduler.fetch_index_changes_settled", fake_fetch),
            patch("app.ai.ai_scheduler.send_telegram_alert", return_value=True),
            patch("app.ai.ai_scheduler.SessionLocal", return_value=_fake_db(users, tokens)),
            patch("app.ai.ai_scheduler.compute_closing_pnl",
                  side_effect=lambda _db, uid: pnl_by_uid.get(uid)),
            patch("app.ai.ai_scheduler.send_batch_push", side_effect=push or default_push),
            patch("app.ai.ai_scheduler.save_broadcast_message", side_effect=save),
        ):
            await ai_scheduler.default_closing_handler()
        return sent, saved

    async def test_each_customer_gets_their_own_numbers(self):
        sent, _ = await self._run(
            users=[1, 2],
            tokens=[(1, "tok-a"), (2, "tok-b")],
            pnl_by_uid={1: _krw(2, 12300.0), 2: ClosingPnl()},
        )
        assert [s["tokens"] for s in sent] == [["tok-a"], ["tok-b"]]
        assert "+12,300원" in sent[0]["body"]
        assert closing_pnl_line(ClosingPnl()) in sent[1]["body"]
        # 남의 숫자가 섞이지 않는다.
        assert "12,300" not in sent[1]["body"]

    async def test_the_measured_index_still_rides_along(self):
        sent, _ = await self._run(
            users=[1], tokens=[(1, "tok-a")], pnl_by_uid={1: ClosingPnl()},
            index={"kospi": 1.0},
        )
        assert "오늘 지수: 코스피가 전일 대비 +1.00% 마감했습니다" in sent[0]["body"]
        assert "+0.00%" not in sent[0]["body"]

    async def test_inbox_row_belongs_to_that_customer(self):
        # 전체 공지(`user_id=None`)로 남기면 남의 계좌 이야기가 섞인다.
        _, saved = await self._run(
            users=[7, 8], tokens=[], pnl_by_uid={7: _krw(1, 500.0), 8: None},
        )
        assert [uid for uid, _ in saved] == [7, 8]
        assert "+500원" in saved[0][1]
        assert RETURN_NOT_WIRED in saved[1][1]

    async def test_a_customer_without_tokens_still_gets_the_inbox_row(self):
        sent, saved = await self._run(
            users=[1, 2], tokens=[(2, "tok-b")],
            pnl_by_uid={1: ClosingPnl(), 2: ClosingPnl()},
        )
        assert [s["tokens"] for s in sent] == [["tok-b"]]      # 1번에겐 푸시가 없다
        assert [uid for uid, _ in saved] == [1, 2]             # 알림함은 둘 다 남는다

    async def test_one_customers_push_failure_does_not_swallow_the_rest(self):
        def push(**kw):
            if kw["tokens"] == ["bad"]:
                raise RuntimeError("FCM 오류")
            return {"success_count": 1}

        sent, saved = await self._run(
            users=[1, 2], tokens=[(1, "bad"), (2, "ok")],
            pnl_by_uid={1: ClosingPnl(), 2: ClosingPnl()},
            push=push,
        )
        # 첫 고객에서 예외가 났어도 둘째 고객의 알림함·푸시는 살아 있다.
        assert [uid for uid, _ in saved] == [1, 2]


# ── ④ 모의투자 계좌를 실계좌와 한 수로 더하지 않는다(2026-09-17) ──────────────


class TestPaperAccountsAreNotCountedAsRealMoney:
    """★이 회차가 고치는 것★ 예약매매도 코인 봇도 모의투자 계좌에서 그대로 돈다.
    그런데 이 집계는 계좌를 안 봤다 — 연습으로 낸 손익이 「실현손익」 이라는 이름을
    달고 푸시에 찍혔고, 모의투자로 「+125만원」 을 본 고객은 그 돈을 찾을 수 없다.
    빼지는 않는다(연습도 고객이 한 일이다) — 줄을 갈라 이름을 밝힌다."""

    def test_paper_exit_never_lands_in_the_real_money_bucket(self, session):
        _exited(session, instance_id=7, is_mock=True,
                realized_pnl=1_250_000.0, exit_filled_at=NOON)
        got = compute_closing_pnl(session, user_id=1, day=TODAY)
        assert got.buckets == ()          # 실계좌 칸은 비어 있어야 한다
        assert got.paper_buckets == (CurrencyPnl("KRW", 1, 1_250_000.0),)

    def test_the_text_says_which_money_it_is(self, session):
        _exited(session, instance_id=7, is_mock=True,
                realized_pnl=1_250_000.0, exit_filled_at=NOON)
        line = closing_pnl_line(compute_closing_pnl(session, user_id=1, day=TODAY))
        assert f"{PAPER_PREFIX}{SCHEDULED_LABEL}" in line
        assert "+1,250,000원" in line

    def test_a_paper_customer_is_not_told_there_was_nothing(self, session):
        """빼 버리면 「청산된 거래 없음」 이 된다 — 안 잰 것을 없다고 적는 꼴이다."""
        _exited(session, instance_id=7, is_mock=True, realized_pnl=300.0,
                exit_filled_at=NOON)
        got = compute_closing_pnl(session, user_id=1, day=TODAY)
        assert got.count == 1
        assert "없음" not in closing_pnl_line(got)

    def test_both_accounts_are_written_as_two_lines(self, session):
        _exited(session, instance_id=1, realized_pnl=12_300.0, exit_filled_at=NOON)
        _exited(session, instance_id=7, is_mock=True, realized_pnl=-500.0,
                exit_filled_at=NOON)
        line = closing_pnl_line(compute_closing_pnl(session, user_id=1, day=TODAY))
        # 한 수로 더하면 「+11,800원」 이 된다 — 그 수는 어느 계좌에도 없다.
        assert "+11,800원" not in line
        assert f"{REAL_PREFIX}{SCHEDULED_LABEL} 청산 1건 · 실현손익 +12,300원" in line
        assert f"{PAPER_PREFIX}{SCHEDULED_LABEL} 청산 1건 · 실현손익 -500원" in line

    def test_a_real_only_customer_reads_exactly_the_same_text_as_before(self, session):
        """대다수 고객의 글은 한 글자도 바뀌지 않는다 — 접두어는 갈래가 둘 이상일
        때만 붙는다."""
        _exited(session, realized_pnl=12_300.0, exit_filled_at=NOON)
        line = closing_pnl_line(compute_closing_pnl(session, user_id=1, day=TODAY))
        assert line == f"{WINDOW_LABEL} {SCHEDULED_LABEL} 청산 1건 · 실현손익 +12,300원"
        assert REAL_PREFIX not in line and PAPER_PREFIX not in line

    def test_paper_bot_trades_are_split_too(self, session):
        _instance(session, 3, 1, is_mock=True)
        _bot_exit(session, instance_id=3, pnl_usdt=4.5, exit_at=NOON)
        got = compute_closing_pnl(session, user_id=1, day=TODAY)
        assert got.bot_buckets == ()
        assert got.paper_bot_buckets == (CurrencyPnl(BOT_CURRENCY, 1, 4.5),)
        assert f"{PAPER_PREFIX}{BOT_LABEL}" in closing_pnl_line(got)

    def test_real_bot_trades_stay_in_the_real_bucket(self, session):
        _instance(session, 3, 1, is_mock=False)
        _bot_exit(session, instance_id=3, pnl_usdt=4.5, exit_at=NOON)
        got = compute_closing_pnl(session, user_id=1, day=TODAY)
        assert got.bot_buckets == (CurrencyPnl(BOT_CURRENCY, 1, 4.5),)
        assert got.paper_bot_buckets == ()

    def test_an_exit_whose_account_is_gone_is_not_called_real_money(self, session):
        """계좌 행을 못 찾으면 모의라고도 실계좌라고도 단정하지 않는다(§178) —
        그렇다고 빼지도 않는다."""
        _exited(session, realized_pnl=9_000.0, exit_filled_at=NOON)
        session.query(TradingInstance).delete()
        session.commit()
        got = compute_closing_pnl(session, user_id=1, day=TODAY)
        assert got.buckets == () and got.paper_buckets == ()
        assert got.unknown_buckets == (CurrencyPnl("KRW", 1, 9_000.0),)
        assert f"{UNKNOWN_PREFIX}{SCHEDULED_LABEL}" in closing_pnl_line(got)

    def test_another_customers_paper_account_does_not_flip_my_line(self, session):
        """계좌 표는 **내 계좌만** 읽는다 — 남의 모의 계좌 id 가 겹쳐도 안 섞인다."""
        _exited(session, user_id=2, instance_id=9, is_mock=True,
                realized_pnl=777.0, exit_filled_at=NOON)
        _exited(session, user_id=1, instance_id=1, realized_pnl=100.0,
                exit_filled_at=NOON)
        mine = compute_closing_pnl(session, user_id=1, day=TODAY)
        assert mine == _krw(1, 100.0)

    def test_paper_is_not_mentioned_to_someone_who_never_ran_it(self, session):
        _exited(session, realized_pnl=100.0, exit_filled_at=NOON)
        assert PAPER_PREFIX not in closing_pnl_line(
            compute_closing_pnl(session, user_id=1, day=TODAY))

    def test_count_still_covers_every_kind(self, session):
        _exited(session, instance_id=1, realized_pnl=100.0, exit_filled_at=NOON)
        _exited(session, instance_id=7, is_mock=True, realized_pnl=200.0,
                exit_filled_at=NOON)
        _instance(session, 3, 1, is_mock=True)
        _bot_exit(session, instance_id=3, pnl_usdt=1.0, exit_at=NOON)
        assert compute_closing_pnl(session, user_id=1, day=TODAY).count == 3

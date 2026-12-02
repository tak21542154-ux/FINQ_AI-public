"""사용자 일일 다이제스트 — 실현손익 통화·단위·집계창 회귀 (2026-08-27)

고객의 개인 텔레그램으로 매일 23:55(KST) 나가는 문장이다. 여기가 틀리면 고객은
**자기 손익을 틀린 숫자로** 통보받는다(§178 — 화면이 거짓을 말하는 자리).

수정 전 실측 결함 세 가지:
  ① 단위가 없다        — "실현손익 +50.00" 이 원인지 달러인지 알 수 없다.
  ② 통화를 섞어 더한다 — `func.sum(realized_pnl)` 이 자산군을 안 본다.
     국내주식 100,000원 + 미국주식 $50 을 "100050.00" 이라고 말했다.
     같은 저장소의 `portfolio_aggregator` 는 이미 자산군별로 환산하고 있었다
     (`detect_currency` → `to_krw`) — 다이제스트만 그것을 안 거쳤다.
  ③ '오늘' 이 UTC 자정에서 시작했다 — 그건 한국시간 09:00 이다. 23:55 KST 에
     발송하므로 창은 09:00~23:55 KST 뿐이었고, **00:00~09:00 KST 청산은 그날
     다이제스트에서 빠진 채 다음 날 창보다 앞이라 영영 안 나왔다.** 국내장은
     09:00 개장이라 티가 안 났지만 미국주식(22:30~05:00 KST)·코인(24시간)은
     그 시간대가 주력이다. 이 파일을 쓰던 중 `오늘 청산: 0건` 으로 실측됐다.
"""
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool


@pytest.fixture
def db():
    import main  # noqa: F401 — 모든 모델을 Base.metadata 에 등록
    import app.db.database as db_module

    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    db_module.Base.metadata.create_all(bind=engine)
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.close()
        db_module.Base.metadata.drop_all(bind=engine)


@pytest.fixture(autouse=True)
def fixed_fx(monkeypatch):
    """환율을 고정한다 — 테스트가 외부 API·시간에 흔들리면 안 된다."""
    monkeypatch.setenv("FX_USD_KRW", "1350")
    yield


def _make_user(db):
    from app.models.models import User
    u = User(
        username="digest_user",
        email="digest@t.local",
        hashed_password="x",
        full_name="다이제스트 고객",
        is_active=True,
        is_admin=False,
    )
    db.add(u)
    db.commit()
    db.refresh(u)
    return u


def _make_instance(db, user_id):
    from app.models.models import TradingInstance
    inst = TradingInstance(
        user_id=user_id,
        name="테스트 인스턴스",
        broker_type="mock",
        account_no="00000000",
        status="running",
    )
    db.add(inst)
    db.commit()
    db.refresh(inst)
    return inst


KST = timezone(timedelta(hours=9))


def _kst_today_at(hour=0, minute=1):
    """한국시간 오늘 hh:mm 을 UTC 로. ★now 기준 상대시간을 쓰지 않는다★
    '1시간 전' 은 테스트를 도는 시각에 따라 어제가 되기도 해서 회귀가 흔들린다.
    """
    return (
        datetime.now(KST)
        .replace(hour=hour, minute=minute, second=0, microsecond=0)
        .astimezone(timezone.utc)
    )


def _exit(db, user_id, instance_id, asset_class, symbol, pnl, at=None):
    """청산된 예약전략 하나. `at` 미지정이면 한국시간 오늘 00:01."""
    from app.models.models import ScheduledStrategy
    now = datetime.now(timezone.utc)
    s = ScheduledStrategy(
        user_id=user_id,
        instance_id=instance_id,
        asset_class=asset_class,
        symbol=symbol,
        status="exited",
        realized_pnl=pnl,
        exit_filled_at=_kst_today_at() if at is None else at,
        expires_at=now + timedelta(days=1),
        user_consent_at=now,
    )
    db.add(s)
    db.commit()
    return s


def _summary(db, user):
    from app.services.user_daily_digest import build_user_summary
    return build_user_summary(db, user)


# ═══════════════════════════════════════════════════════════════════════════
# ① 단위 — 숫자에 '원' 이 붙는가
# ═══════════════════════════════════════════════════════════════════════════

class TestUnit:
    def test_krw_only_has_won_unit(self, db):
        """국내주식만 청산 — '원' 이 붙어야 한다."""
        u = _make_user(db)
        inst = _make_instance(db, u.id)
        _exit(db, u.id, inst.id, "stock", "005930", 123456.0)

        txt = _summary(db, u)
        assert "+123,456원" in txt, txt

    def test_loss_keeps_minus_sign(self, db):
        u = _make_user(db)
        inst = _make_instance(db, u.id)
        _exit(db, u.id, inst.id, "stock", "005930", -45000.0)

        txt = _summary(db, u)
        assert "-45,000원" in txt, txt
        assert "+-" not in txt, txt

    def test_no_bare_two_decimal_number(self, db):
        """수정 전 문구('실현손익 +123456.00')가 남아 있으면 안 된다."""
        u = _make_user(db)
        inst = _make_instance(db, u.id)
        _exit(db, u.id, inst.id, "stock", "005930", 123456.0)

        txt = _summary(db, u)
        assert "123456.00" not in txt, txt


# ═══════════════════════════════════════════════════════════════════════════
# ② 통화 — 달러 손익을 원화에 그냥 더하지 않는가
# ═══════════════════════════════════════════════════════════════════════════

class TestCurrency:
    def test_us_stock_is_converted_not_added_raw(self, db):
        """미국주식 $50 → 67,500원. 그냥 '50' 을 더하면 안 된다."""
        u = _make_user(db)
        inst = _make_instance(db, u.id)
        _exit(db, u.id, inst.id, "us_stock", "AAPL", 50.0)

        txt = _summary(db, u)
        assert "+67,500원" in txt, txt

    def test_mixed_krw_and_usd_sums_in_krw(self, db):
        """국내 100,000원 + 미국 $50 = 167,500원. 수정 전에는 100050 이었다."""
        u = _make_user(db)
        inst = _make_instance(db, u.id)
        _exit(db, u.id, inst.id, "stock", "005930", 100000.0)
        _exit(db, u.id, inst.id, "us_stock", "AAPL", 50.0)

        txt = _summary(db, u)
        assert "+167,500원" in txt, txt
        assert "100050" not in txt, txt
        assert "2건" in txt, txt

    def test_global_futures_uses_usdt(self, db):
        """글로벌 선물(USDT 정산) 100 → 135,000원."""
        u = _make_user(db)
        inst = _make_instance(db, u.id)
        _exit(db, u.id, inst.id, "futures", "BTCUSDT", 100.0)

        txt = _summary(db, u)
        assert "+135,000원" in txt, txt

    def test_upbit_crypto_stays_krw(self, db):
        """업비트 원화마켓(crypto)은 원화 정산 — 환산하면 안 된다."""
        u = _make_user(db)
        inst = _make_instance(db, u.id)
        _exit(db, u.id, inst.id, "crypto", "KRW-BTC", 30000.0)

        txt = _summary(db, u)
        assert "+30,000원" in txt, txt
        assert "40,500,000" not in txt, txt  # 30000 × 1350 (잘못 환산한 값)


# ═══════════════════════════════════════════════════════════════════════════
# ③ 정직 — 환산했으면 환산했다고 말하는가 (§178)
# ═══════════════════════════════════════════════════════════════════════════

class TestHonesty:
    def test_conversion_discloses_rate(self, db):
        """달러가 섞이면 적용 환율을 밝힌다 — 고객이 숫자를 검산할 수 있어야 한다."""
        u = _make_user(db)
        inst = _make_instance(db, u.id)
        _exit(db, u.id, inst.id, "us_stock", "AAPL", 50.0)

        txt = _summary(db, u)
        assert "환산" in txt, txt
        assert "1,350" in txt or "1350" in txt, txt

    def test_krw_only_does_not_mention_rate(self, db):
        """국내만이면 환율 문구가 붙지 않는다 — 없는 환산을 말하지 않는다."""
        u = _make_user(db)
        inst = _make_instance(db, u.id)
        _exit(db, u.id, inst.id, "stock", "005930", 10000.0)

        txt = _summary(db, u)
        assert "환산" not in txt, txt

    def test_zero_exits_has_no_pnl_clause(self, db):
        """청산 0건이면 손익 숫자를 만들어 내지 않는다."""
        u = _make_user(db)
        _make_instance(db, u.id)

        txt = _summary(db, u)
        assert "오늘 청산: 0건" in txt, txt
        assert "실현손익" not in txt, txt

    def test_other_users_exits_are_not_counted(self, db):
        """남의 청산이 내 다이제스트에 섞이면 안 된다."""
        from app.models.models import User
        u = _make_user(db)
        inst = _make_instance(db, u.id)
        other = User(username="other", email="o@t.local", hashed_password="x",
                     is_active=True, is_admin=False)
        db.add(other)
        db.commit()
        db.refresh(other)
        other_inst = _make_instance(db, other.id)
        _exit(db, other.id, other_inst.id, "stock", "005930", 999999.0)
        _exit(db, u.id, inst.id, "stock", "000660", 1000.0)

        txt = _summary(db, u)
        assert "+1,000원" in txt, txt
        assert "999,999" not in txt, txt


# ═══════════════════════════════════════════════════════════════════════════
# ④ 집계창 — '오늘' 이 한국 날짜인가
# ═══════════════════════════════════════════════════════════════════════════

class TestDayWindow:
    def test_overnight_us_exit_is_counted(self, db):
        """새벽 03:00 KST 미국주식 청산 — 예전에는 통째로 빠졌다.

        UTC 자정 창은 09:00 KST 부터라 이 건을 못 봤고, 다음 날 창은 더 뒤라
        **어느 날에도 안 나왔다.** 미국장은 22:30~05:00 KST 다.
        """
        u = _make_user(db)
        inst = _make_instance(db, u.id)
        _exit(db, u.id, inst.id, "us_stock", "TSLA", 100.0,
              at=_kst_today_at(hour=3, minute=0))

        txt = _summary(db, u)
        assert "오늘 청산: 1건" in txt, txt
        assert "+135,000원" in txt, txt

    def test_early_morning_crypto_exit_is_counted(self, db):
        """코인은 24시간이라 00:30 KST 청산이 흔하다."""
        u = _make_user(db)
        inst = _make_instance(db, u.id)
        _exit(db, u.id, inst.id, "crypto", "KRW-ETH", 77000.0,
              at=_kst_today_at(hour=0, minute=30))

        txt = _summary(db, u)
        assert "오늘 청산: 1건" in txt, txt
        assert "+77,000원" in txt, txt

    def test_yesterday_exit_is_excluded(self, db):
        """어제 23:00 KST 청산은 오늘 것이 아니다 — 창을 넓히기만 하면 안 된다."""
        u = _make_user(db)
        inst = _make_instance(db, u.id)
        _exit(db, u.id, inst.id, "stock", "005930", 500000.0,
              at=_kst_today_at(hour=23, minute=0) - timedelta(days=1))

        txt = _summary(db, u)
        assert "오늘 청산: 0건" in txt, txt
        assert "500,000" not in txt, txt

    def test_header_date_is_korean_date(self, db):
        """제목의 날짜도 고객이 보는 한국 날짜여야 한다."""
        u = _make_user(db)
        txt = _summary(db, u)
        assert datetime.now(KST).strftime("%Y-%m-%d") in txt, txt


# ═══════════════════════════════════════════════════════════════════════════
# ⑤ 배선 — 다이제스트가 같은 환산 규칙(fx_rate)을 쓰는가
# ═══════════════════════════════════════════════════════════════════════════

class TestWiring:
    def test_uses_shared_fx_helpers(self):
        """포트폴리오 화면과 같은 한 벌이어야 한다 — 자체 환율표를 두면 갈린다."""
        import inspect
        from app.services import user_daily_digest
        src = inspect.getsource(user_daily_digest)
        assert "detect_currency" in src, "자산군→통화 판정을 fx_rate 와 공유해야 한다"
        assert "to_krw" in src, "환산을 fx_rate 와 공유해야 한다"

    def test_does_not_sum_pnl_in_sql(self):
        """SQL 로 통째 합산하면 자산군을 볼 수 없다 — 그래서 결함이 났다."""
        import inspect
        from app.services import user_daily_digest
        src = inspect.getsource(user_daily_digest.build_user_summary)
        assert "func.sum(ScheduledStrategy.realized_pnl)" not in src, src

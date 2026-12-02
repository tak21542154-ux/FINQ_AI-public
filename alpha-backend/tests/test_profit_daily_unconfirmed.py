"""일별 실현손익이 «확정 전 청산» 을 갈라 밝히는가 (2026-10-08 · 조각 ᵈʳᵛ-ᵈʸᵘⁿᶜⁿᵒᵗᵉ).

★왜 생겼나 — 소스로 따라갔다(추측 0건)★ 실전 엔진은 매도 주문이 **접수(ack)만
된** 회에도 행을 청산으로 닫고 `exit_filled_at` 을 찍으며 `realized_pnl` 을 ⟪그
시점 현재가⟫ 로 계산해 넣는다(`scheduled_strategy_engine:2699~2732` ·
`exit_fill_confirmed = False`) — 그래서 그 행은 이 집계의 창에 **그대로 들어온다**.
뒤에 재폴링·대사가 **진짜 체결가로 되쓰면**(`_sync_strategy_fill:958~963`) 그 날
막대의 높이가 말없이 바뀐다. 그런데 `compute_user_daily_profit` 은
`exit_fill_confirmed` 를 **한 번도 안 봐서** PC [수익추이] 의 「오늘 실현손익」 이
그 가정값을 확정된 실현손익처럼 냈다(§178).

★빼지 않고 갈라 적는다★ `profit`·`cumulative`·`profit_rate` 는 한 원도 바뀌지
않는다 — 확정 전 손익을 빼 버리는 것도 거짓이다(`paper_profit` 과 같은 규약).
이 파일이 다섯을 잠근다 — 합계 불변 · 건수 분리 · 날짜별로 따로 셈 ·
문장은 서버 한 벌이 짓는다 · 확정뿐이면 0글자.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.db.database import Base
from app.models.models import Account, ScheduledStrategy, TradingInstance, User
from app.services.portfolio_pnl_text import today_pnl_unconfirmed_note
from app.services.profit_aggregator import compute_user_daily_profit

KST = timezone(timedelta(hours=9))


@pytest.fixture(autouse=True)
def _fixed_fx(monkeypatch):
    """환율을 고정해 검산 가능하게 한다(1 USD = 1,350 KRW)."""
    monkeypatch.setenv("FX_USD_KRW", "1350")
    from app.services import fx_rate
    monkeypatch.setattr(fx_rate, "_CACHE", {}, raising=False)
    yield


@pytest.fixture
def db():
    eng = create_engine("sqlite://")
    Base.metadata.create_all(eng)
    s = sessionmaker(bind=eng)()
    yield s
    s.close()


@pytest.fixture
def user(db):
    u = User(email="k@x.com", username="k", hashed_password="x")
    db.add(u)
    db.commit()
    db.add(Account(user_id=u.id, account_number="A1", invested_amount=10_000_000))
    db.commit()
    db.add(TradingInstance(id=1, user_id=u.id, name="계좌", broker_type="kis",
                           asset_class="stock", account_no="X", status="running",
                           is_mock=False))
    db.commit()
    return u


def _exit(db, user, pnl, *, confirmed, days_ago=0):
    """청산 한 건. ★`exit_fill_confirmed` 를 기본값에 맡기지 않는다★ — 모델 기본값에
    기대면 시험이 저도 모르게 갈래를 뒤집는다."""
    when = datetime.now(KST) - timedelta(days=days_ago)
    other = datetime.now(timezone.utc).replace(tzinfo=None)
    db.add(ScheduledStrategy(
        user_id=user.id, instance_id=1, symbol="005930",
        asset_class="stock", status="exited", realized_pnl=pnl,
        exit_filled_at=when.astimezone(timezone.utc).replace(tzinfo=None),
        exit_fill_confirmed=confirmed,
        expires_at=other, user_consent_at=other,
    ))
    db.commit()


def _today_key() -> str:
    return datetime.now(KST).date().isoformat()


def _day(records, key):
    return next(r for r in records if r["date"] == key)


def test_확정_전_청산이_건수로_갈라_적힌다(db, user):
    _exit(db, user, 300_000, confirmed=False)
    _exit(db, user, 200_000, confirmed=False)
    today = _day(compute_user_daily_profit(db, user.id), _today_key())
    assert today["unconfirmed_exits"] == 2


def test_합계는_한_원도_바뀌지_않는다(db, user):
    """★빼면 그 청산이 화면에서 사라진다★ 확정 전 손익을 빼 버리는 것도 거짓이다."""
    _exit(db, user, 300_000, confirmed=False)
    _exit(db, user, 200_000, confirmed=True)
    today = _day(compute_user_daily_profit(db, user.id), _today_key())
    assert today["profit"] == 500_000
    assert today["cumulative"] == 500_000
    assert today["exit_count"] == 2
    # 확정분은 그 2건에 **포함**돼 있다 — 밝히기만 한다.
    assert today["unconfirmed_exits"] == 1


def test_확정뿐인_날은_0건이고_문장이_0글자다(db, user):
    """대다수 고객의 화면은 종전과 한 글자도 같아야 한다(§178)."""
    _exit(db, user, 150_000, confirmed=True)
    today = _day(compute_user_daily_profit(db, user.id), _today_key())
    assert today["unconfirmed_exits"] == 0
    assert today["unconfirmed_notice"] == ""


def test_청산이_없는_날도_0글자다(db, user):
    records = compute_user_daily_profit(db, user.id, days=3)
    assert [r["unconfirmed_exits"] for r in records] == [0, 0, 0]
    assert [r["unconfirmed_notice"] for r in records] == ["", "", ""]


def test_날짜별로_따로_센다(db, user):
    """어제 확인 중인 건이 오늘 칸에 섞이면 고객이 오늘 수를 의심할 근거가 없다."""
    _exit(db, user, 100_000, confirmed=False, days_ago=0)
    _exit(db, user, 100_000, confirmed=False, days_ago=1)
    _exit(db, user, 100_000, confirmed=False, days_ago=1)
    records = compute_user_daily_profit(db, user.id, days=3)
    yesterday = (datetime.now(KST).date() - timedelta(days=1)).isoformat()
    assert _day(records, _today_key())["unconfirmed_exits"] == 1
    assert _day(records, yesterday)["unconfirmed_exits"] == 2


def test_문장은_다섯_자리가_쓰는_한_벌이_짓는다(db, user):
    """★화면이 건수를 보고 글자를 지으면 전 기간 카드·폰·봇 둘·코파일럿과 갈린다★"""
    _exit(db, user, 100_000, confirmed=False)
    _exit(db, user, 100_000, confirmed=False)
    today = _day(compute_user_daily_profit(db, user.id), _today_key())
    assert today["unconfirmed_notice"] == today_pnl_unconfirmed_note(2)
    # 그 한 벌이 실제로 무슨 말을 하는지도 못질한다 — 조용히 빈 말이 되면 안 된다.
    assert "청산 체결 확인 중인 2건" in today["unconfirmed_notice"]
    assert today["unconfirmed_notice"].endswith("확정되면 이 실현손익이 바뀔 수 있습니다.")


def test_집계가_문장을_리터럴로_적지_않는다():
    """문구를 두 벌로 만들면 한쪽만 고쳐지는 날이 온다 — 소스를 읽어 못질한다."""
    import inspect
    from app.services import profit_aggregator
    src = inspect.getsource(profit_aggregator.compute_user_daily_profit)
    assert "청산 체결 확인 중" not in src
    assert "today_pnl_unconfirmed_note" in src


def test_NULL_인_옛_행은_확정이라_적지_않는다(db, user):
    """마이그레이션 뒤 행은 `exit_fill_confirmed` 가 NULL 일 수 있다 —
    ★판정은 전 기간 카드·라우트 `_to_dict` 와 같은 잣대다★
    `bool(None)` 은 False 이므로 ⟪확인 중⟫ 으로 센다. NULL 을 확정으로 읽으면
    확인되지 않은 손익이 확정된 수로 나간다(§178)."""
    _exit(db, user, 100_000, confirmed=None)
    today = _day(compute_user_daily_profit(db, user.id), _today_key())
    assert today["unconfirmed_exits"] == 1
    assert today["unconfirmed_notice"] != ""


def test_외화_청산도_같은_규약으로_센다(db, user):
    """건수는 통화와 무관하다 — 환산은 금액의 일이고 확정 여부는 그와 별개다."""
    when = datetime.now(KST)
    other = datetime.now(timezone.utc).replace(tzinfo=None)
    db.add(ScheduledStrategy(
        user_id=user.id, instance_id=1, symbol="AAPL",
        asset_class="us_stock", status="exited", realized_pnl=100.0,
        exit_filled_at=when.astimezone(timezone.utc).replace(tzinfo=None),
        exit_fill_confirmed=False,
        expires_at=other, user_consent_at=other,
    ))
    db.commit()
    today = _day(compute_user_daily_profit(db, user.id), _today_key())
    assert today["unconfirmed_exits"] == 1
    # 금액은 종전 규약 그대로 원화 환산된다(이 조각이 한 원도 안 바꿨다).
    assert today["profit"] == 135_000


def test_스키마가_두_칸을_내보낸다():
    """라우트가 `ProfitRecord` 로 접어 보내므로, 스키마에 칸이 없으면 **조용히
    버려진다** — 집계만 고치고 끝내면 고객 화면은 한 픽셀도 안 바뀐다."""
    from app.schemas.schemas import ProfitRecord
    rec = ProfitRecord(
        date="2026-10-08", profit=500_000.0, profit_rate=5.0, cumulative=500_000.0,
        unconfirmed_exits=2, unconfirmed_notice=today_pnl_unconfirmed_note(2),
    )
    assert rec.unconfirmed_exits == 2
    assert "2건" in rec.unconfirmed_notice
    # 구버전 호출부가 두 칸을 안 줘도 깨지지 않는다(0글자 · 침묵한다).
    bare = ProfitRecord(date="2026-10-08", profit=0.0, profit_rate=0.0, cumulative=0.0)
    assert bare.unconfirmed_exits is None
    assert bare.unconfirmed_notice == ""


# ── 창 합계(최근 N일)·이번달도 같은 사실을 적는다 (조각 ᵈʳᵛ-ʷⁿᵘⁿᶜˢᵘᵐ · 2026-10-08) ──
# ★왜 생겼나★ 위 다섯이 **오늘 한 칸**을 잠근 뒤에도 화면의 「최근 N일 실현손익」·
# 「이번달 실현손익」 두 칸은 0글자였다 — 그 둘은 **이 창의 같은 행들을 더한 수**라
# 확정 전 청산이 똑같이 섞인다. 오늘 섞인 것만 밝히고 어제 섞인 것은 안 밝히면 한
# 상자 안에서 앞뒤가 다르다(§178).
# ★문장은 서버가 짓는다★ 화면이 건수를 보고 글자를 지으면 오늘 칸·전 기간 카드·폰
# 「통합 포트폴리오」·텔레그램·AI 코파일럿과 갈린다 — 짓는 한 벌은 오늘 칸과 같은
# 함수(`today_pnl_unconfirmed_note`)다.
# ★창의 모든 레코드에 같은 값이 실린다★ 이 라우트의 응답은 `List[ProfitRecord]`
# 평면 배열이라 ⟪창 수준의 칸⟫ 을 둘 봉투가 없다 — 봉투로 바꾸면 이미 배포된 PC·폰이
# 수익현황을 통째로 못 읽는다.


def test_창_합계는_창_안의_확정_전_건수를_더해_센다(db, user):
    _exit(db, user, 100_000, confirmed=False, days_ago=0)
    _exit(db, user, 100_000, confirmed=False, days_ago=1)
    _exit(db, user, 100_000, confirmed=True, days_ago=1)
    records = compute_user_daily_profit(db, user.id, days=3)
    assert [r["window_unconfirmed_exits"] for r in records] == [2, 2, 2]
    assert records[0]["window_unconfirmed_notice"] == today_pnl_unconfirmed_note(2)


def test_창_밖의_확정_전_청산은_창_합계에_안_들어간다(db, user):
    """창이 3일인데 10일 전 건이 섞이면 고객이 못 맞춰 보는 수가 된다."""
    _exit(db, user, 100_000, confirmed=False, days_ago=10)
    _exit(db, user, 100_000, confirmed=False, days_ago=0)
    records = compute_user_daily_profit(db, user.id, days=3)
    assert records[0]["window_unconfirmed_exits"] == 1
    assert records[0]["window_unconfirmed_notice"] == today_pnl_unconfirmed_note(1)


def test_이번달은_그_달_1일부터_센다(db, user):
    """지난달 확인 중인 건이 「이번달」 칸에 섞이면 그 칸이 다른 구간을 말한다."""
    today = datetime.now(KST).date()
    # 창을 지난달까지 넉넉히 덮는다 — 그 달 1일 앞의 건을 일부러 창 안에 둔다.
    days = today.day + 5
    _exit(db, user, 100_000, confirmed=False, days_ago=today.day + 1)  # 지난달
    _exit(db, user, 100_000, confirmed=False, days_ago=0)              # 이번달
    records = compute_user_daily_profit(db, user.id, days=days)
    assert records[0]["window_unconfirmed_exits"] == 2
    assert records[0]["month_unconfirmed_exits"] == 1
    assert records[0]["month_unconfirmed_notice"] == today_pnl_unconfirmed_note(1)


def test_확정뿐이면_창_이번달_둘_다_0글자다(db, user):
    """대다수 고객의 두 칸은 종전과 한 글자도 같아야 한다(§178)."""
    _exit(db, user, 150_000, confirmed=True)
    records = compute_user_daily_profit(db, user.id, days=3)
    for r in records:
        assert r["window_unconfirmed_exits"] == 0
        assert r["window_unconfirmed_notice"] == ""
        assert r["month_unconfirmed_exits"] == 0
        assert r["month_unconfirmed_notice"] == ""


def test_창_수준_문장은_오늘_칸과_같은_한_벌이_짓는다(db, user):
    """새 어휘 0단어 — 두 줄이 같은 사실을 다른 꼴로 적을 자리가 없다."""
    _exit(db, user, 100_000, confirmed=False, days_ago=0)
    records = compute_user_daily_profit(db, user.id, days=3)
    today = _day(records, _today_key())
    assert today["window_unconfirmed_notice"] == today["unconfirmed_notice"]
    assert "청산 체결 확인 중인 1건이 포함된 수" in today["window_unconfirmed_notice"]

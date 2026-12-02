# -*- coding: utf-8 -*-
"""실전 전환 준비 상태 — 만져 본 다음 무엇이 남았는지 알려 주는 경로.

★이 테스트가 막는 것★
  · **없는 길을 있다고 말하는 것.** 글로벌 현물·선물은 실거래 연결 수단이 아직
    제품에 없다. `supported: true` 로 나가면 고객이 준비물을 다 갖춰 놓고
    "이제 어디로 가나" 에서 막힌다(§178).
  · **증권사 모의투자 키를 실전 연결로 세는 것.** trading_mode='paper' 만
    넣어 둔 사람에게 "연결됨" 이라고 하면, 무엇이 모자란지 모른 채 기다린다.
  · **만료된 라이선스를 통과시키는 것.** 실주문은 `is_license_valid` 에서 어차피
    막힌다 — 키를 다 넣고 주문을 낸 뒤에 알게 되는 대신 여기서 먼저 말해야 한다.
  · **연습 기록을 지어내는 것.** 손대지 않은 자산군은 started=false 이지
    "청산 0건, 승률 0%" 가 아니다.
"""
import pathlib
import sys
import uuid
from datetime import datetime, timedelta, timezone

import pytest

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))


@pytest.fixture()
def db():
    """공유 세션 — `test_paper_summary.py` 관례를 따른다(engine 은 import 시점 고정)."""
    from app.db.database import Base, SessionLocal, engine
    Base.metadata.create_all(bind=engine)
    s = SessionLocal()
    yield s
    s.close()


@pytest.fixture()
def user(db):
    """이 테스트 전용 사용자 — 다른 테스트가 남긴 계좌·크리덴셜과 섞이지 않게."""
    from app.models.models import User

    u = User(
        username=f"golive_{uuid.uuid4().hex[:8]}",
        email=f"golive_{uuid.uuid4().hex[:8]}@example.com",
        hashed_password="x",
    )
    db.add(u)
    db.commit()
    db.refresh(u)
    yield u


def _license(db, user_id: int, days: int, status: str = "active", type_: str = "paid"):
    from app.models.models import License

    lic = License(
        user_id=user_id, license_key=f"K-{uuid.uuid4().hex[:10]}",
        type=type_, status=status,
        end_date=datetime.now(timezone.utc) + timedelta(days=days),
    )
    db.add(lic)
    db.commit()
    return lic


def _broker(db, user_id: int, mode: str, *, full: bool = True):
    from app.models.broker_credential import BrokerCredential

    c = BrokerCredential(
        user_id=user_id, broker_code="korea_investment",
        account_no="12345678-01" if full else None,
        encrypted_app_key="enc" if full else None,
        encrypted_app_secret="enc" if full else None,
        trading_mode=mode, is_active=True,
    )
    db.add(c)
    db.commit()
    return c


def _exchange(db, user_id: int, name: str = "upbit"):
    from app.models.exchange_credential import ExchangeCredential

    c = ExchangeCredential(user_id=user_id, exchange=name,
                           access_key_enc="enc", secret_key_enc="enc", is_active=True)
    db.add(c)
    db.commit()
    return c


def _readiness(db, user_id: int) -> dict:
    from app.services.go_live_service import get_go_live_readiness
    return get_go_live_readiness(db, user_id)


def _market(out: dict, market: str) -> dict:
    return next(m for m in out["markets"] if m["market"] == market)


def _req(m: dict, key: str) -> dict:
    return next(r for r in m["requirements"] if r["key"] == key)


class TestUnsupportedMarketsAreHonest:
    """★없는 길을 있다고 말하지 않는다★"""

    @pytest.mark.parametrize("market", ["spot", "futures"])
    def test_global_markets_say_no_connection_path(self, db, user, market):
        _license(db, user.id, days=30)
        m = _market(_readiness(db, user.id), market)
        assert m["supported"] is False
        assert m["ready"] is False
        # 사유가 비어 있으면 화면이 "준비 중" 같은 말을 지어내게 된다.
        assert "연결 수단이" in _req(m, "connection")["detail"]

    def test_supported_markets_are_the_ones_with_a_store(self, db, user):
        out = _readiness(db, user.id)
        supported = {m["market"] for m in out["markets"] if m["supported"]}
        assert supported == {"kr_stock", "us_stock", "crypto"}


class TestActionPointsAtARealScreen:
    """★고객을 없는 화면으로 보내지 않는다★

    준비물 문구만으로는 고객이 연결 화면을 스스로 찾아가야 했다. 이제 서버가
    **어디서 하는지**(`action`)를 함께 준다 — 화면은 이 값으로 연결 창을 연다.
    값이 화면이 아는 것 중 하나가 아니면 버튼이 생기지 않으므로, 오타 하나가
    "눌러도 아무 일이 없는 버튼" 이 된다. 그래서 여기서 고정한다.
    """

    #: 데스크톱 `PaperGoLive.tsx` 의 `ACTION_LABEL` 이 아는 값과 같아야 한다.
    KNOWN = {"connect_broker", "connect_exchange"}

    def test_supported_markets_say_where_to_connect(self, db, user):
        out = _readiness(db, user.id)
        for m in out["markets"]:
            if not m["supported"]:
                continue
            assert _req(m, "connection")["action"] in self.KNOWN

    def test_unsupported_markets_offer_no_button(self, db, user):
        """실거래 연결 수단이 없는 자산군은 **보낼 곳이 없다** — 사유만 남는다."""
        out = _readiness(db, user.id)
        for market in ("spot", "futures"):
            assert _req(_market(out, market), "connection")["action"] == ""

    def test_next_step_action_follows_the_next_step(self, db, user):
        """`next_step` 과 `next_step_action` 은 **같은 준비물**을 가리켜야 한다."""
        out = _readiness(db, user.id)
        for m in out["markets"]:
            first = next((r for r in m["requirements"] if not r["done"]), None)
            if first is None:
                assert m["next_step_action"] == ""
                continue
            assert m["next_step_action"] == first["action"]
            assert m["next_step_action"] in self.KNOWN | {""}


class TestBrokerConnection:
    def test_no_credential_is_not_connected(self, db, user):
        m = _market(_readiness(db, user.id), "kr_stock")
        assert _req(m, "connection")["done"] is False
        assert "등록된 증권사 계좌가 없습니다" in _req(m, "connection")["detail"]
        # 무엇을 해야 하는지 한 줄은 반드시 있어야 한다.
        assert _req(m, "connection")["how"]

    def test_paper_mode_key_is_not_a_live_connection(self, db, user):
        """★증권사 '모의투자' 키는 실전 연결이 아니다★"""
        _broker(db, user.id, "paper")
        m = _market(_readiness(db, user.id), "kr_stock")
        r = _req(m, "connection")
        assert r["done"] is False
        assert "모의투자 모드로 등록돼 있습니다" in r["detail"]

    def test_paper_mode_with_every_slot_filled_does_not_ask_for_the_key_again(
            self, db, user):
        """★⟪전제가 바뀌었다⟫ 종전 문장은 「실전 API 키가 따로 필요합니다」 였다★

        웹 가입 2/3 단계가 2026-10-17 부터 AppKey·AppSecret 을 저장하지만
        `trading_mode` 는 묻지 않아 기본값 `paper` 가 선다 ⇒ 키를 **이미 넣은**
        고객이 그 문장을 읽고 같은 키를 다시 넣으러 갔다. 그 거짓말이 없어야 한다.
        """
        _broker(db, user.id, "paper")  # 세 칸 다 찼고 모드만 모의다
        r = _req(_market(_readiness(db, user.id), "kr_stock"), "connection")
        assert r["done"] is False
        assert "비어 있는 칸" not in r["detail"]
        assert "API 키가 따로 필요" not in r["detail"]
        # 앱에 그 모드를 바꾸는 자리가 0곳인 것을 숨기지 않는다(§178).
        assert "실전 모드로 바꾸는 자리는 아직 없습니다" in r["detail"]

    def test_detail_names_the_empty_slot_not_an_either_or(self, db, user):
        """★⟪계좌번호 또는 실전 API 키⟫ 로 뭉뚱그리지 않는다★"""
        c = _broker(db, user.id, "real")
        c.account_no = None
        db.commit()
        r = _req(_market(_readiness(db, user.id), "kr_stock"), "connection")
        assert r["done"] is False
        assert "비어 있는 칸: 계좌번호" in r["detail"]
        # 차 있는 칸을 비었다고 말하지 않는다.
        assert "API 앱키" not in r["detail"]
        assert "또는" not in r["detail"]

    def test_detail_names_the_account_the_login_list_names(self, db, user):
        """★두 화면이 같은 계정을 같은 이름으로 부른다★"""
        from app.api.routes.broker_auth import BROKER_LIST

        c = _broker(db, user.id, "real")
        c.broker_code = "nh"
        c.encrypted_app_secret = None
        db.commit()
        name = next(b["name"] for b in BROKER_LIST if b["code"] == "nh")
        r = _req(_market(_readiness(db, user.id), "kr_stock"), "connection")
        assert name in r["detail"]
        assert "비어 있는 칸: API 시크릿" in r["detail"]

    def test_detail_points_at_the_most_prepared_account(self, db, user):
        """★계정이 여럿이면 고객이 ⟪하나만 채우면 되는⟫ 그 계정을 짚는다★"""
        bare = _broker(db, user.id, "paper")
        bare.broker_code = "samsung"
        bare.account_no = None
        bare.encrypted_app_key = None
        bare.encrypted_app_secret = None
        near = _broker(db, user.id, "real")
        near.broker_code = "nh"
        near.account_no = None
        db.commit()
        r = _req(_market(_readiness(db, user.id), "kr_stock"), "connection")
        assert "NH투자증권" in r["detail"]
        assert "삼성증권" not in r["detail"]
        assert "2개" in r["detail"]

    def test_detail_never_carries_a_secret_value(self, db, user):
        """★보안 — 값·앞자리를 한 글자도 싣지 않는다★"""
        c = _broker(db, user.id, "paper")
        c.encrypted_app_key = "SECRETKEY-ABCDEF"
        c.encrypted_app_secret = "SECRETSECRET-123456"
        db.commit()
        detail = _req(_market(_readiness(db, user.id), "kr_stock"),
                      "connection")["detail"]
        for frag in ("SECRET", "ABCDEF", "123456", "SECR"):
            assert frag not in detail

    def test_real_mode_key_connects_both_stock_markets(self, db, user):
        _broker(db, user.id, "real")
        out = _readiness(db, user.id)
        for market in ("kr_stock", "us_stock"):
            assert _req(_market(out, market), "connection")["done"] is True
        # 증권사 키는 코인 연결이 아니다 — 자산군이 새면 없는 준비를 있다고 말한다.
        assert _req(_market(out, "crypto"), "connection")["done"] is False

    def test_incomplete_real_key_is_not_connected(self, db, user):
        """계좌번호·앱키가 비어 있으면 주문이 나가지 않는다 — 연결됐다고 하면 안 된다."""
        _broker(db, user.id, "real", full=False)
        m = _market(_readiness(db, user.id), "kr_stock")
        assert _req(m, "connection")["done"] is False
        # ★무엇이 비었는지까지 적는다★ 세 칸이 다 비었으면 셋을 다 적는다.
        detail = _req(m, "connection")["detail"]
        for slot in ("API 앱키", "API 시크릿", "계좌번호"):
            assert slot in detail


class TestExchangeConnection:
    def test_upbit_key_connects_crypto_only(self, db, user):
        _exchange(db, user.id, "upbit")
        out = _readiness(db, user.id)
        assert _req(_market(out, "crypto"), "connection")["done"] is True
        assert "upbit" in _req(_market(out, "crypto"), "connection")["detail"]
        assert _req(_market(out, "kr_stock"), "connection")["done"] is False


class TestLicenseGate:
    def test_no_license_blocks_every_market(self, db, user):
        out = _readiness(db, user.id)
        assert out["license"]["done"] is False
        assert all("license" in m["blocking"] for m in out["markets"])

    def test_expired_license_blocks_and_says_the_date(self, db, user):
        _license(db, user.id, days=-3)
        out = _readiness(db, user.id)
        assert out["license"]["done"] is False
        assert "만료됐습니다" in out["license"]["detail"]

    def test_valid_license_passes(self, db, user):
        _license(db, user.id, days=30)
        assert _readiness(db, user.id)["license"]["done"] is True

    def test_soon_expiring_license_warns_while_still_valid(self, db, user):
        """오늘 연결해도 곧 끊긴다는 것을 지금 말한다."""
        _license(db, user.id, days=3)
        lic = _readiness(db, user.id)["license"]
        assert lic["done"] is True
        assert "뒤 만료됩니다" in lic["detail"]


class TestPracticeRecord:
    def test_untouched_market_is_not_zero_percent(self, db, user):
        """손대지 않은 것과 본전인 것은 다르다 — 승률을 지어내지 않는다."""
        m = _market(_readiness(db, user.id), "kr_stock")
        assert m["practice"]["started"] is False
        assert m["practice"]["win_rate"] is None
        assert m["practice"]["reliable"] is False
        assert _req(m, "practice")["done"] is False

    def test_practice_threshold_matches_reliable_sample(self, db, user):
        """연습 기준은 통계가 의미를 갖는 표본 수(`MIN_TRADES_FOR_STATS`)와 같다."""
        from app.engine.paper_account import MIN_TRADES_FOR_STATS
        from app.services import paper_trading_service as pts

        pts.reset_account(db, user.id, seed_cash=10_000_000.0, market="kr_stock")
        acc = pts.load_account(db, user.id, "kr_stock")
        acc.closed_count = MIN_TRADES_FOR_STATS
        acc.win_count = MIN_TRADES_FOR_STATS
        acc.first_trade_ts = datetime.now(timezone.utc).isoformat()
        pts.save_account(db, user.id, acc, "kr_stock")
        db.commit()

        m = _market(_readiness(db, user.id), "kr_stock")
        assert _req(m, "practice")["done"] is True
        assert m["practice"]["closed_trades"] == MIN_TRADES_FOR_STATS
        assert m["practice"]["reliable"] is True


class TestReadyAndNextStep:
    def test_next_step_points_at_the_first_missing_thing(self, db, user):
        out = _readiness(db, user.id)
        m = _market(out, "kr_stock")
        # 아무것도 없는 사람에게 라이선스부터 말한다(요구 순서 = 라이선스·연결·연습).
        assert m["blocking"][0] == "license"
        assert m["next_step"]

    def test_ready_requires_everything(self, db, user):
        from app.engine.paper_account import MIN_TRADES_FOR_STATS
        from app.services import paper_trading_service as pts

        _license(db, user.id, days=30)
        _broker(db, user.id, "real")
        pts.reset_account(db, user.id, seed_cash=10_000_000.0, market="kr_stock")
        acc = pts.load_account(db, user.id, "kr_stock")
        acc.closed_count = MIN_TRADES_FOR_STATS
        acc.first_trade_ts = datetime.now(timezone.utc).isoformat()
        pts.save_account(db, user.id, acc, "kr_stock")
        db.commit()

        out = _readiness(db, user.id)
        m = _market(out, "kr_stock")
        assert m["blocking"] == []
        assert m["ready"] is True
        assert m["next_step"] == ""
        assert "kr_stock" in out["ready_markets"]
        # 연습 기록이 없는 해외주식은 같은 키를 써도 아직 준비가 안 됐다.
        assert _market(out, "us_stock")["ready"] is False


class TestNoAdviceNoPromise:
    """★사실 보고이지 투자 판단 제안이 아니다★ 컴플라이언스 경계."""

    def test_notice_disclaims_and_never_promises(self, db, user):
        out = _readiness(db, user.id)
        assert "보장하지 않습니다" in out["notice"]

    def test_no_advice_or_automation_wording_anywhere(self, db, user):
        import json

        _license(db, user.id, days=30)
        _broker(db, user.id, "real")
        blob = json.dumps(_readiness(db, user.id), ensure_ascii=False)
        # ★부정형(`수익을 보장하지 않습니다`)은 있어야 하는 문구다★ 단정형만 막는다.
        for banned in ("자동매매", "수익보장", "보장합니다", "추천합니다",
                       "지금이 기회", "실전으로 가세요"):
            assert banned not in blob, banned
        assert "수익을 보장하지 않습니다" in blob


def _make_ready(db, user_id: int, market: str = "kr_stock"):
    """그 자산군의 준비물을 전부 갖춘 상태로 만든다(라이선스·실전 키·연습 기록)."""
    from app.engine.paper_account import MIN_TRADES_FOR_STATS
    from app.services import paper_trading_service as pts

    _license(db, user_id, days=30)
    _broker(db, user_id, "real")
    pts.reset_account(db, user_id, seed_cash=10_000_000.0, market=market)
    acc = pts.load_account(db, user_id, market)
    acc.closed_count = MIN_TRADES_FOR_STATS
    acc.first_trade_ts = datetime.now(timezone.utc).isoformat()
    pts.save_account(db, user_id, acc, market)
    db.commit()


class TestGoLiveTransitionRecord:
    """★전환을 표시하면 제품이 그것을 기억한다★

    지금까지 준비 상태는 매번 새로 계산할 뿐이라, 이미 실전으로 넘어간 고객에게도
    화면이 계속 "다음 할 일" 을 보여줬고 — 언제 넘어갔는지 몰라 CS 문의에 댈
    근거가 없었다. 여기서 막는 것:
      · 준비도 안 된 상태를 "넘어감" 으로 적는 것(거짓 기록 → 안내가 잘못 숨겨짐)
      · 두 번 눌렀을 때 **처음 넘어간 시각**이 덮어써지는 것(근거가 사라진다)
      · 표시했다는 이유로 **막힌 상태**(라이선스 만료)를 덮어 주는 것
    """

    def _mark(self, db, user_id, market="kr_stock"):
        from app.services.go_live_service import mark_went_live
        return mark_went_live(db, user_id, market)

    def _unmark(self, db, user_id, market="kr_stock"):
        from app.services.go_live_service import unmark_went_live
        return unmark_went_live(db, user_id, market)

    def test_not_marked_by_default(self, db, user):
        out = _readiness(db, user.id)
        assert all(m["went_live"] is False for m in out["markets"])
        assert out["live_markets"] == []

    def test_unready_market_cannot_be_marked(self, db, user):
        """준비물이 비었는데 넘어갔다고 적으면 그 기록이 거짓이 된다(§178)."""
        r = self._mark(db, user.id)
        assert r["ok"] is False
        assert "준비물" in r["reason"]
        assert _market(_readiness(db, user.id), "kr_stock")["went_live"] is False

    def test_unsupported_market_cannot_be_marked(self, db, user):
        _license(db, user.id, days=30)
        r = self._mark(db, user.id, "spot")
        assert r["ok"] is False
        assert "연결 수단이" in r["reason"]

    def test_unknown_market_is_rejected(self, db, user):
        assert self._mark(db, user.id, "gold_bars")["ok"] is False

    def test_marking_records_the_time_and_hides_next_step(self, db, user):
        _make_ready(db, user.id)
        r = self._mark(db, user.id)
        assert r["ok"] is True and r["already"] is False
        # 어느 시계로 읽어야 하는지 적혀 있어야 한다.
        assert "KST" in r["went_live_at"]

        m = _market(_readiness(db, user.id), "kr_stock")
        assert m["went_live"] is True
        assert "KST" in m["went_live_at"]
        assert m["next_step"] == ""
        assert "kr_stock" in _readiness(db, user.id)["live_markets"]
        # 다른 자산군까지 넘어간 것으로 새면 안 된다.
        assert _market(_readiness(db, user.id), "crypto")["went_live"] is False

    def test_marking_twice_keeps_the_first_time(self, db, user):
        _make_ready(db, user.id)
        first = self._mark(db, user.id)
        again = self._mark(db, user.id)
        assert again["ok"] is True and again["already"] is True
        assert again["went_live_at"] == first["went_live_at"]

    def test_blocked_again_brings_the_next_step_back(self, db, user):
        """넘어간 뒤 라이선스가 만료되면 실주문이 막힌다 — 그것을 덮지 않는다."""
        from app.models.models import License

        _make_ready(db, user.id)
        assert self._mark(db, user.id)["ok"] is True

        lic = db.query(License).filter(License.user_id == user.id).first()
        lic.end_date = datetime.now(timezone.utc) - timedelta(days=1)
        db.commit()

        m = _market(_readiness(db, user.id), "kr_stock")
        assert m["went_live"] is True      # 넘어간 사실은 그대로 남는다
        assert m["next_step"]              # 그래도 할 일은 다시 보인다
        assert "license" in m["blocking"]

    def test_unmark_restores_the_guidance(self, db, user):
        _make_ready(db, user.id)
        self._mark(db, user.id)
        assert self._unmark(db, user.id)["ok"] is True
        m = _market(_readiness(db, user.id), "kr_stock")
        assert m["went_live"] is False
        assert m["went_live_at"] == ""

    def test_unmark_without_mark_is_not_an_error(self, db, user):
        assert self._unmark(db, user.id)["ok"] is True

    def test_marking_adds_no_advice_wording(self, db, user):
        import json

        _make_ready(db, user.id)
        blob = json.dumps(self._mark(db, user.id), ensure_ascii=False)
        blob += json.dumps(_readiness(db, user.id), ensure_ascii=False)
        for banned in ("자동매매", "수익보장", "보장합니다", "추천합니다",
                       "지금이 기회", "실전으로 가세요"):
            assert banned not in blob, banned

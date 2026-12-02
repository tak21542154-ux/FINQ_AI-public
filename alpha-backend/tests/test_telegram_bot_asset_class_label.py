"""★고객 텔레그램 봇이 자산군·상태를 «영문 내부 키»로 말하지 않는다★
(2026-10-02 · 조각 ᵈʳᵛ-ᵗˡᵍᵃᶜᶠ)

★왜 결함인가 — 소스로 셌다(추측 0건)★ 이 봇은 **고객 채널**이다
(`process_update` 가 `telegram_chat_id` 로 본인을 찾아 그 사람 것만 돌려준다 —
운영자 채널은 `TELEGRAM_CHAT_ID` 를 쓰는 `telegram_alert` 쪽이다).
그런데 세 자리가 내부 키를 그대로 실어 보냈다 ::

  ⑴ `/잔고` 「자산군별」  — `f"  · {k}: …"` · `k` 는 `portfolio_aggregator.ASSET_CLASSES`
     **다섯 개로 고정**이라 계좌가 하나라도 있는 고객은 ★언제나★ 영문을 읽었다.
  ⑵ `/예약` 목록 자산군 칸 — `f"#{id} {상태} {종목} · {asset_class}"`.
     같은 줄의 진입 조건은 2026-09-27 에 한글로 고쳤는데 그 앞칸만 남아 있었다.
  ⑶ `/취소 {id}` 가 이미 끝난 예약에 답하는 줄 — `(status=exited)`.
     같은 상태를 예약매매 라우터의 400 사유문은 이미 「청산완료」라 부른다.

★새 어휘를 0글자 지었다★ ⑴⑵ 는 `services/asset_class_label.ASSET_CLASS_NAMES`
(PC·폰 `assetClassLabel.ts` 와 같은 글자) · ⑶ 은 엔진의 `_strategy_status_label`.
★표에 없는 값은 지어내지 않는다(§178)★ 받은 값을 그대로 적는다.
"""
import pytest

from app.services.telegram_chatbot import handle_command
from app.services.asset_class_label import ASSET_CLASS_NAMES, asset_class_label
from app.services.portfolio_aggregator import ASSET_CLASSES
from app.engine.scheduled_strategy_engine import _strategy_status_label


class FakeUser:
    def __init__(self, uid=1, username="testuser"):
        self.id = uid
        self.username = username
        self.is_active = True


class FakeStrategy:
    def __init__(self, sid=1, symbol="005930", status="pending_entry",
                 asset_class="us_stock"):
        self.id = sid
        self.symbol = symbol
        self.entry_condition_type = "market"
        self.entry_value = None
        self.status = status
        self.asset_class = asset_class
        self.take_profit_pct = 5
        self.stop_loss_pct = 3
        self.note = None


class _FakeQuery:
    def __init__(self, rows):
        self._rows = rows

    def filter(self, *a, **k):
        return self

    def order_by(self, *a, **k):
        return self

    def limit(self, *a, **k):
        return self

    def all(self):
        return self._rows

    def first(self):
        return self._rows[0] if self._rows else None


class FakeDb:
    def __init__(self, rows):
        self._rows = rows
        self.committed = False

    def query(self, *a, **k):
        return _FakeQuery(self._rows)

    def commit(self):
        self.committed = True


def _reply(rows, text):
    return handle_command(db=FakeDb(rows), user=FakeUser(), text=text)  # type: ignore


# ── ⑴ /잔고 「자산군별」 ──────────────────────────────────────────────────

def _balance_reply(monkeypatch, by_class):
    snap = {
        "summary": {
            "total_krw": 1000.0, "asset_krw": 800.0, "cash_krw": 200.0,
            "today_pnl_krw": 10.0, "today_pnl_pct": 1.0,
            "instance_count": 1, "running_count": 1,
        },
        "by_asset_class": by_class,
    }
    monkeypatch.setattr(
        "app.services.telegram_chatbot.build_user_portfolio",
        lambda db, user: snap,
    )
    return handle_command(db=None, user=FakeUser(), text="/잔고")  # type: ignore


def _cell(asset_krw=1000.0, pct=50.0, count=1, asset_known=True):
    # ★`asset_known` 은 집계가 ⟪언제나⟫ 싣는 칸이다(2026-10-08)★ 자산군 금액을
    #  단정했는지를 말한다 — 이 흉내가 그 칸을 빼면 집계가 못 내는 응답이 된다.
    #  False 인 회는 봇이 「평가 미확인」 을 적는다(`test_portfolio_class_known`).
    return {"asset_krw": asset_krw, "cash_krw": 0.0, "count": count,
            "running": 1, "pct": pct,
            "asset_known": asset_known, "cash_known": True}


def test_balance_asset_class_rows_are_korean(monkeypatch):
    """★이 회차가 고친 것★ 다섯 칸 전부 한국어 이름으로 선다."""
    r = _balance_reply(monkeypatch, {c: _cell() for c in ASSET_CLASSES})
    for c in ASSET_CLASSES:
        assert ASSET_CLASS_NAMES[c] in r, c


def test_balance_leaks_no_internal_asset_class_key(monkeypatch):
    """★고정 다섯 개라 표본이 100%다★ 영문 토큰이 한 건도 없다."""
    r = _balance_reply(monkeypatch, {c: _cell() for c in ASSET_CLASSES})
    for c in ASSET_CLASSES:
        assert c not in r, c


@pytest.mark.parametrize("ac", list(ASSET_CLASSES))
def test_balance_single_class_says_the_same_word_the_screens_say(monkeypatch, ac):
    r = _balance_reply(monkeypatch, {ac: _cell()})
    assert f"· {ASSET_CLASS_NAMES[ac]}:" in r
    assert f"· {ac}:" not in r


def test_balance_skips_empty_classes_as_before(monkeypatch):
    """★고객이 잃는 것이 0건★ 계좌 0개인 자산군은 종전대로 줄을 안 세운다."""
    r = _balance_reply(monkeypatch, {"stock": _cell(count=1),
                                     "us_stock": _cell(count=0)})
    assert "국내주식" in r
    assert "해외주식" not in r


def test_balance_rest_of_the_message_is_unchanged(monkeypatch):
    """★바뀐 것은 자산군 이름 한 칸뿐이다★ 금액·비율·머리글은 그대로다."""
    r = _balance_reply(monkeypatch, {"stock": _cell(asset_krw=12_000_000, pct=31.4)})
    assert "💼 통합 포트폴리오" in r
    assert "자산군별:" in r
    assert "1200만" in r
    assert "(31.4%)" in r


def test_balance_unknown_class_is_printed_as_is(monkeypatch):
    """★§178★ 한 벌에 없는 값은 지어내지 않고 받은 그대로 적는다."""
    r = _balance_reply(monkeypatch, {"bond_kr": _cell()})
    assert "bond_kr" in r


# ── ⑵ /예약 목록의 자산군 칸 ──────────────────────────────────────────────

def test_scheduled_list_asset_class_is_korean():
    r = _reply([FakeStrategy(asset_class="us_stock")], "/예약")
    assert "해외주식" in r
    assert "us_stock" not in r


@pytest.mark.parametrize("ac", sorted(ASSET_CLASS_NAMES))
def test_scheduled_list_every_named_class_matches_the_registry(ac):
    r = _reply([FakeStrategy(asset_class=ac)], "/예약")
    assert f"· {ASSET_CLASS_NAMES[ac]}" in r, ac
    assert ac not in r, ac


def test_scheduled_list_unknown_class_is_printed_as_is():
    """★§178★ 표에 없는 레거시 값은 그대로 간다 — 뭉개지 않는다."""
    r = _reply([FakeStrategy(asset_class="kr_stock")], "/예약")
    assert "kr_stock" in r


def test_scheduled_list_rest_of_the_line_is_unchanged():
    """★번호·상태·종목·진입조건·TP·SL 은 한 글자도 안 바뀐다★
    (`/취소 {id}` 가 그 번호를 받으므로 id 는 반드시 남아야 한다)."""
    r = _reply([FakeStrategy(sid=3, symbol="AAPL", asset_class="us_stock")], "/예약")
    assert "#3" in r
    assert "⏳대기" in r
    assert "AAPL" in r
    assert "즉시 진입" in r
    assert "TP+5% SL-3%" in r
    assert "/취소 {id}" in r


# ── ⑶ /취소 — 이미 끝난 예약 ─────────────────────────────────────────────

@pytest.mark.parametrize("status,word", [
    ("exited", "청산완료"),
    ("expired", "만료"),
    ("cancelled", "취소"),
])
def test_cancel_of_a_finished_strategy_says_the_status_in_korean(status, word):
    r = _reply([FakeStrategy(sid=7, status=status)], "/취소 7")
    assert word in r
    assert "status=" not in r
    assert status not in r


def test_cancel_of_a_finished_strategy_keeps_the_rest_of_the_sentence():
    r = _reply([FakeStrategy(sid=7, status="exited")], "/취소 7")
    assert "⚠️" in r
    assert "#7" in r
    assert "이미 종료됨" in r


def test_cancel_still_cancels_a_live_strategy():
    """★고객이 잃는 것이 0건★ 살아 있는 예약 취소는 종전 그대로 된다."""
    row = FakeStrategy(sid=9, symbol="005930", status="pending_entry")
    db = FakeDb([row])
    r = handle_command(db=db, user=FakeUser(), text="/취소 9")  # type: ignore
    assert "✅" in r and "취소 완료" in r
    assert row.status == "cancelled"
    assert db.committed is True


def test_cancel_missing_strategy_message_is_unchanged():
    r = _reply([], "/취소 404")
    assert "찾을 수 없습니다" in r


# ── 한 벌을 쓴다(두 벌로 갈리면 결함이 되돌아온다) ──────────────────────────

def test_the_bot_keeps_no_korean_copy_of_its_own():
    """★이 파일이 제 이름표 사본을 갖지 않는다★ 부르는 쪽은 한 벌이어야 한다."""
    import app.services.telegram_chatbot as mod
    src = open(mod.__file__, encoding="utf-8").read()
    body = src.split("def handle_command", 1)[1]
    code = chr(10).join(
        ln for ln in body.splitlines() if not ln.lstrip().startswith("#")
    )
    for name in ASSET_CLASS_NAMES.values():
        assert name not in code, name


def test_registries_are_the_shared_ones():
    assert asset_class_label("us_stock") == "해외주식"
    assert _strategy_status_label("exited") == "청산완료"

"""제안이 «자산군이 안 맞는 계좌» 로 해석돼 [예] 를 눌러도 한 건도 등록되지 않던 것.

★고객이 겪던 일★ 코인 계좌를 먼저 만들어 둔 고객에게 국내주식 제안이 오면,
대상 계좌가 «첫 running → 없으면 첫 인스턴스» 로만 정해져 그 코인 계좌가 잡혔다.
주식 계좌를 실제로 가지고 있어도 id 가 뒤면 안 골랐다. 그래서 [예] 를 눌러도
자산군 정합 검사(`register_from_proposal`)에 걸려 **한 건도 등록되지 않았다.**

여기서 못박는 것:
  1) 자산군이 맞는 계좌를 고른다(가동 중 우선 → 그 외).
  2) 자산군이 «어긋나는» 계좌는 아예 후보가 아니다.
  3) 계좌 자산군이 비어 있으면 후보다 — 등록 검사가 실제로 통과시킨다.
  4) 맞는 계좌가 하나도 없으면 종전 규칙 그대로다(없는 계좌를 만들어 내지 않는다).
  5) 섞인 배치는 «더 많은 종목이 등록되는» 자산군으로 정한다.
  6) `asset_class` 를 안 주면 종전 동작과 한 글자도 다르지 않다.

★실제 텔레그램도 실제 DB 도 호출하지 않는다★
"""
from __future__ import annotations

from app.services import strategy_proposal_bot as bot


KR = {"code": "005930", "name": "삼성전자", "asset": "stock", "suggested": {}}
KR2 = {"code": "000660", "name": "SK하이닉스", "asset": "stock", "suggested": {}}
COIN = {"code": "KRW-BTC", "name": "비트코인", "asset": "coin", "suggested": {}}
COIN2 = {"code": "KRW-ETH", "name": "이더리움", "asset": "crypto", "suggested": {}}


# ══════════════════════════════════════════════════════════════════════════════
# 1. 순수 규칙 — instance_pick_for_asset_class
# ══════════════════════════════════════════════════════════════════════════════
class TestInstancePickForAssetClass:
    def test_picks_matching_class_even_if_not_first(self):
        """★핵심★ 코인 계좌가 먼저 있어도 국내주식 제안은 주식 계좌로 간다."""
        rows = [(1, "running", "crypto"), (2, "running", "stock")]
        assert bot.instance_pick_for_asset_class(rows, "stock") == 2

    def test_running_beats_stopped_within_same_class(self):
        rows = [(1, "stopped", "stock"), (2, "running", "stock")]
        assert bot.instance_pick_for_asset_class(rows, "stock") == 2

    def test_stopped_match_beats_nothing(self):
        """가동 중인 계좌가 없으면 멈춰 있어도 자산군이 맞는 계좌를 고른다."""
        rows = [(1, "running", "crypto"), (2, "stopped", "stock")]
        assert bot.instance_pick_for_asset_class(rows, "stock") == 2

    def test_mismatched_class_is_never_a_candidate(self):
        """★어긋나는 계좌는 고르지 않는다★ 골라 봐야 전부 실패한다."""
        rows = [(1, "running", "us_stock"), (2, "running", "kr_futures")]
        assert bot.instance_pick_for_asset_class(rows, "stock") is None

    def test_blank_class_is_a_candidate(self):
        """계좌 자산군이 비어 있으면 등록 검사를 실제로 통과한다 — 후보다."""
        assert bot.instance_pick_for_asset_class([(1, "running", None)], "stock") == 1
        assert bot.instance_pick_for_asset_class([(1, "running", "")], "crypto") == 1

    def test_exact_match_beats_blank_class(self):
        rows = [(1, "running", None), (2, "running", "stock")]
        assert bot.instance_pick_for_asset_class(rows, "stock") == 2

    def test_running_blank_beats_stopped_exact(self):
        """가동 중이면서 등록도 통과하는 계좌가, 멈춰 있는 계좌보다 낫다."""
        rows = [(1, "running", None), (2, "stopped", "stock")]
        assert bot.instance_pick_for_asset_class(rows, "stock") == 1

    def test_ties_keep_first_by_id(self):
        rows = [(3, "running", "stock"), (7, "running", "stock")]
        assert bot.instance_pick_for_asset_class(rows, "stock") == 3

    def test_no_asset_class_means_no_opinion(self):
        """★종전 동작 보존★ 자산군을 안 주면 아무것도 고르지 않는다."""
        rows = [(1, "running", "stock")]
        assert bot.instance_pick_for_asset_class(rows, None) is None
        assert bot.instance_pick_for_asset_class(rows, "") is None

    def test_empty_rows(self):
        assert bot.instance_pick_for_asset_class([], "stock") is None
        assert bot.instance_pick_for_asset_class(None, "stock") is None


# ══════════════════════════════════════════════════════════════════════════════
# 2. 순수 규칙 — dominant_asset_class
# ══════════════════════════════════════════════════════════════════════════════
class TestDominantAssetClass:
    def test_single_class(self):
        assert bot.dominant_asset_class([KR, KR2]) == "stock"
        assert bot.dominant_asset_class([COIN, COIN2]) == "crypto"

    def test_majority_wins(self):
        """★섞인 배치★ 더 많은 종목이 실제로 등록되는 쪽을 고른다."""
        assert bot.dominant_asset_class([COIN, KR, KR2]) == "stock"
        assert bot.dominant_asset_class([KR, COIN, COIN2]) == "crypto"

    def test_tie_keeps_first_seen(self):
        """동수면 배치에 «먼저 나온» 자산군 — 같은 배치는 늘 같은 결과다."""
        assert bot.dominant_asset_class([COIN, KR]) == "crypto"
        assert bot.dominant_asset_class([KR, COIN]) == "stock"

    def test_items_without_code_are_ignored(self):
        assert bot.dominant_asset_class([{"asset": "coin"}, KR]) == "stock"

    def test_empty_means_no_opinion(self):
        assert bot.dominant_asset_class([]) is None
        assert bot.dominant_asset_class(None) is None
        assert bot.dominant_asset_class([{"name": "코드없음"}]) is None


# ══════════════════════════════════════════════════════════════════════════════
# 3. resolve_master_target — 실제로 그 규칙으로 계좌를 고르는가
# ══════════════════════════════════════════════════════════════════════════════
class _Row:
    def __init__(self, iid, status, asset_class):
        self.id = iid
        self.status = status
        self.asset_class = asset_class


class _FakeUser:
    id = 42
    is_admin = True
    is_active = True


class _FakeSession:
    """User 1회 + TradingInstance 조회에 답하는 최소 세션.

    `.all()` 을 부르면 자산군 갈래, `.first()` 를 부르면 종전 갈래다 —
    어느 쪽으로 갔는지가 그대로 드러난다.
    """

    def __init__(self, rows, raise_on_all=False):
        self._rows = rows
        self._raise_on_all = raise_on_all
        self._model = None
        self._running_only = False
        self.all_calls = 0
        self.first_calls = 0

    def query(self, model):
        self._model = getattr(model, "__name__", str(model))
        self._running_only = False
        return self

    def filter(self, *args, **_k):
        # status == "running" 필터가 걸렸는지만 문자열로 본다(종전 갈래 식별용).
        if any("running" in str(a) for a in args):
            self._running_only = True
        return self

    def order_by(self, *_a, **_k):
        return self

    def all(self):
        self.all_calls += 1
        if self._raise_on_all:
            raise RuntimeError("db down")
        return list(self._rows)

    def first(self):
        if self._model == "User":
            return _FakeUser()
        self.first_calls += 1
        rows = self._rows
        if self._running_only:
            rows = [r for r in rows if r.status == "running"]
        return rows[0] if rows else None

    def close(self):
        pass


class TestResolveMasterTarget:
    ROWS = [_Row(1, "running", "crypto"), _Row(2, "running", "stock")]

    def test_asset_class_picks_matching_account(self):
        """★핵심★ 국내주식 제안은 주식 계좌(id 2)로 간다 — 종전엔 코인(id 1)이었다."""
        db = _FakeSession(self.ROWS)
        user, inst = bot.resolve_master_target(db, "123", asset_class="stock")
        assert user is not None
        assert inst.id == 2

    def test_without_asset_class_behaviour_is_unchanged(self):
        """★종전 동작 보존★ 안 주면 첫 running(id 1) 그대로 — .all() 조차 안 부른다."""
        db = _FakeSession(self.ROWS)
        _u, inst = bot.resolve_master_target(db, "123")
        assert inst.id == 1
        assert db.all_calls == 0

    def test_no_matching_account_falls_back_to_previous_rule(self):
        """맞는 계좌가 없으면 종전 규칙으로 되돌아간다(없는 계좌를 만들어 내지 않는다)."""
        db = _FakeSession([_Row(5, "running", "kr_futures")])
        _u, inst = bot.resolve_master_target(db, "123", asset_class="stock")
        assert inst.id == 5

    def test_query_failure_falls_back_and_does_not_raise(self):
        db = _FakeSession(self.ROWS, raise_on_all=True)
        _u, inst = bot.resolve_master_target(db, "123", asset_class="stock")
        assert inst.id == 1

    def test_user_with_no_instances(self):
        db = _FakeSession([])
        user, inst = bot.resolve_master_target(db, "123", asset_class="stock")
        assert user is not None and inst is None


# ══════════════════════════════════════════════════════════════════════════════
# 4. 발송부가 실제로 자산군을 넘기는가
# ══════════════════════════════════════════════════════════════════════════════
class TestSendPassesAssetClass:
    def _capture(self, monkeypatch):
        seen = {}

        def _fake_resolve(db, chat, asset_class=None):
            seen["asset_class"] = asset_class
            return None, None

        monkeypatch.setattr(bot, "resolve_master_target", _fake_resolve)
        monkeypatch.setattr(bot, "SessionLocal", lambda: _FakeSession([]))
        monkeypatch.setattr(bot, "_tg_post", lambda *a, **k: None)
        monkeypatch.setattr(bot, "_master_chat_id", lambda: "999")
        return seen

    def test_batch_send_passes_dominant_class(self, monkeypatch):
        seen = self._capture(monkeypatch)
        bot.send_strategy_batch_proposal(None, [COIN, KR, KR2], chat_id="1")
        assert seen["asset_class"] == "stock"

    def test_single_send_passes_dominant_class(self, monkeypatch):
        seen = self._capture(monkeypatch)
        bot.send_strategy_proposal(None, [COIN, COIN2, KR], chat_id="1")
        assert seen["asset_class"] == "crypto"

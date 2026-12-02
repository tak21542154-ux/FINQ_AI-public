"""국내주식·코인이 «섞인» 배치 제안이, 고객이 맞는 계좌를 실제로 가지고 있는데도
소수 쪽 종목을 한 건도 등록하지 않던 것.

★고객이 겪던 일★ 이미지 한 장에 삼성전자와 비트코인이 같이 잡히면, 대상 계좌는
«더 많은 종목이 등록되는» 자산군 하나로 정해졌다(`dominant_asset_class`).
소수 쪽 종목은 발송 메시지에 ⚠️ 로 «등록되지 않습니다» 라고만 적히고, [예] 를
눌러도 자산군 정합 검사에 걸려 전부 빠졌다 — **그 자산군 계좌를 이미 만들어
두었어도** 마찬가지였다. 고객이 할 수 있는 일은 없었다.

여기서 못박는 것:
  1) 주 계좌로 못 받는 자산군을 «받아 줄 다른 계좌» 를 발송 시점에 잡는다.
  2) 등록도 같은 판정을 쓴다 — 메시지가 «등록됩니다» 라고 적은 것만 그리로 간다.
  3) 받아 줄 계좌가 없으면 키가 없고, 문구·등록 모두 종전 그대로다(§178).
  4) 보조 계좌 정보를 안 주면 문구도 등록도 종전과 한 글자도 다르지 않다.

★실제 텔레그램도 실제 DB 도 호출하지 않는다★
"""
from __future__ import annotations

from app.services import strategy_proposal_bot as bot


KR = {"code": "005930", "name": "삼성전자", "asset": "stock", "suggested": {}}
KR2 = {"code": "000660", "name": "SK하이닉스", "asset": "stock", "suggested": {}}
COIN = {"code": "KRW-BTC", "name": "비트코인", "asset": "coin", "suggested": {}}


# ══════════════════════════════════════════════════════════════════════════════
# 1. 순수 규칙 — blocked_asset_classes
# ══════════════════════════════════════════════════════════════════════════════
class TestBlockedAssetClasses:
    def test_lists_classes_the_primary_account_cannot_take(self):
        assert bot.blocked_asset_classes([KR, KR2, COIN], "stock") == ["crypto"]

    def test_empty_when_all_items_match(self):
        assert bot.blocked_asset_classes([KR, KR2], "stock") == []

    def test_blank_primary_class_blocks_nothing(self):
        """계좌 자산군이 비면 등록 검사 자체가 건너뛰어진다 — 막히는 것이 없다."""
        assert bot.blocked_asset_classes([KR, COIN], None) == []
        assert bot.blocked_asset_classes([KR, COIN], "") == []

    def test_keeps_batch_order_and_dedupes(self):
        assert bot.blocked_asset_classes([COIN, KR, COIN], "us_stock") == ["crypto", "stock"]

    def test_ignores_items_without_code(self):
        assert bot.blocked_asset_classes([{"asset": "coin"}], "stock") == []


# ══════════════════════════════════════════════════════════════════════════════
# 2. 순수 규칙 — alt_instance_picks
# ══════════════════════════════════════════════════════════════════════════════
class TestAltInstancePicks:
    def test_picks_an_account_for_the_minority_class(self):
        """★핵심★ 코인 계좌를 가지고 있으면 코인 종목은 그 계좌로 간다."""
        rows = [(2, "running", "crypto")]
        assert bot.alt_instance_picks(rows, [KR, KR2, COIN], "stock") == {"crypto": 2}

    def test_no_account_for_that_class_means_no_key(self):
        """★없는 계좌를 만들어 내지 않는다★ 그 종목은 종전대로 ⛔ 다."""
        rows = [(2, "running", "us_stock")]
        assert bot.alt_instance_picks(rows, [KR, COIN], "stock") == {}

    def test_uses_the_same_ranking_as_the_primary_pick(self):
        """계좌 고르기 규칙이 갈리면 안 된다 — 가동 중이 먼저다."""
        rows = [(2, "stopped", "crypto"), (3, "running", "crypto")]
        assert bot.alt_instance_picks(rows, [KR, COIN], "stock") == {"crypto": 3}

    def test_nothing_to_route_when_all_items_match(self):
        rows = [(2, "running", "crypto")]
        assert bot.alt_instance_picks(rows, [KR, KR2], "stock") == {}

    def test_blank_primary_class_routes_nothing(self):
        rows = [(2, "running", "crypto")]
        assert bot.alt_instance_picks(rows, [KR, COIN], None) == {}


# ══════════════════════════════════════════════════════════════════════════════
# 3. 순수 규칙 — batch_item_instance_id
# ══════════════════════════════════════════════════════════════════════════════
class TestBatchItemInstanceId:
    def test_matching_item_stays_on_the_primary_account(self):
        assert bot.batch_item_instance_id(KR, 1, "stock", {"crypto": 2}) == 1

    def test_mismatched_item_goes_to_the_alt_account(self):
        assert bot.batch_item_instance_id(COIN, 1, "stock", {"crypto": 2}) == 2

    def test_without_alt_map_behaviour_is_unchanged(self):
        """★안 주면 종전과 한 글자도 다르지 않다★"""
        assert bot.batch_item_instance_id(COIN, 1, "stock", None) == 1
        assert bot.batch_item_instance_id(COIN, 1, "stock", {}) == 1

    def test_blank_primary_class_keeps_primary(self):
        """계좌 자산군이 비면 전부 주 계좌로 들어간다(등록 검사가 통과시킨다)."""
        assert bot.batch_item_instance_id(COIN, 1, None, {"crypto": 2}) == 1

    def test_class_without_an_alt_account_keeps_primary(self):
        assert bot.batch_item_instance_id(COIN, 1, "stock", {"us_stock": 9}) == 1


# ══════════════════════════════════════════════════════════════════════════════
# 4. 발송 문구 — batch_target_lines
# ══════════════════════════════════════════════════════════════════════════════
ALT = {"crypto": {"name": "업비트 계좌", "is_mock": False}}


class TestBatchTargetLinesWithAlt:
    def test_says_where_the_minority_items_actually_go(self):
        lines = bot.batch_target_lines([KR, KR2, COIN], "국내주식 계좌", "stock", False, ALT)
        body = "\n".join(lines)
        assert "업비트 계좌" in body
        assert "1개" in body and "코인" in body
        assert "비트코인" in body
        # ★안 된다고 해 놓고 되게 하지 않는다★
        assert "등록되지 않습니다" not in body

    def test_marks_a_mock_alt_account_as_mock(self):
        alt = {"crypto": {"name": "코인 모의", "is_mock": True}}
        body = "\n".join(bot.batch_target_lines([KR, COIN], "주식", "stock", False, alt))
        assert "모의투자" in body

    def test_without_alt_map_the_old_warning_is_unchanged(self):
        """★보조 계좌를 못 잡았으면 문구가 종전 그대로다★"""
        old = bot.batch_target_lines([KR, KR2, COIN], "국내주식 계좌", "stock", False)
        new = bot.batch_target_lines([KR, KR2, COIN], "국내주식 계좌", "stock", False, {})
        assert old == new
        assert "1개" in "\n".join(old) and "등록되지 않습니다" in "\n".join(old)

    def test_all_items_routed_away_leaves_no_blocked_line(self):
        """주 계좌가 한 건도 못 받아도, 전부 다른 계좌가 받으면 ⛔ 는 없다."""
        body = "\n".join(bot.batch_target_lines([COIN], "국내주식 계좌", "stock", False, ALT))
        assert "한 건도 등록되지 않습니다" not in body
        assert "업비트 계좌" in body

    def test_unrouted_class_still_gets_the_blocked_line(self):
        """받아 줄 계좌가 없는 자산군은 종전대로 ⛔ 로 알린다(섞여 있어도)."""
        us = {"code": "AAPL", "name": "애플", "asset": "stock", "suggested": {}}
        body = "\n".join(bot.batch_target_lines([COIN, us], "해외주식 계좌", "us_stock", False, ALT))
        assert "업비트 계좌" in body           # 코인은 간다
        assert "등록되지 않습니다" in body      # 주식은 못 간다
        assert "애플" in body

    def test_escapes_alt_account_name(self):
        """계좌 이름에 `<`·`&` 가 섞이면 메시지가 통째로 안 간다."""
        alt = {"crypto": {"name": "a<b&c", "is_mock": False}}
        body = "\n".join(bot.batch_target_lines([KR, COIN], "주식", "stock", False, alt))
        assert "a&lt;b&amp;c" in body
        assert "a<b&c" not in body


# ══════════════════════════════════════════════════════════════════════════════
# 5. 등록 — register_batch_from_proposal 이 그 판정을 실제로 쓴다
# ══════════════════════════════════════════════════════════════════════════════
class _Strat:
    def __init__(self, sid):
        self.id = sid


class TestRegisterBatchUsesAltAccount:
    def test_each_item_goes_to_the_account_the_message_promised(self, monkeypatch):
        seen = []

        def _fake(db, single):
            seen.append((single["item"]["code"], single["instance_id"]))
            return _Strat(len(seen))

        monkeypatch.setattr(bot, "register_from_proposal", _fake)
        out = bot.register_batch_from_proposal(None, {
            "items": [KR, COIN],
            "user_id": 7,
            "instance_id": 1,
            "instance_asset_class": "stock",
            "alt_instances": {"crypto": 2},
            "chat_id": "c",
        })
        assert seen == [("005930", 1), ("KRW-BTC", 2)]
        assert len(out["registered"]) == 2 and out["failed"] == []

    def test_batch_without_alt_map_behaves_exactly_as_before(self, monkeypatch):
        """★종전 배치(보조 계좌 키 없음)는 한 글자도 다르지 않다★"""
        seen = []
        monkeypatch.setattr(
            bot, "register_from_proposal",
            lambda db, s: (seen.append(s["instance_id"]), _Strat(1))[1],
        )
        bot.register_batch_from_proposal(None, {
            "items": [KR, COIN], "user_id": 7, "instance_id": 1, "chat_id": "c",
        })
        assert seen == [1, 1]

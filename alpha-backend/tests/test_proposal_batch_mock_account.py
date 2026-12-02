"""배치 결과가 «실계좌인지 모의인지» 발송 메시지와 같은 말로 부르는지.

★2026-09-07 · BACKLOG P00 「실계좌 매매 최종 검증」 조각 ⓐ-3ᵖ³⁵★

고치기 전(실측·추측 0건):
  · 발송 메시지는 모의투자 계좌에 「· 모의투자」를 붙였다
    (`_target_account_lines` · `batch_target_lines` 의 보조 계좌 줄).
  · 결과 메시지가 쓰는 `batch_item_account_name` 은 **이름만** 돌려줬고,
    배치 dict 에는 주 계좌의 `is_mock` 을 실어 두는 키가 아예 없었다.
  → 이름이 비슷한 실계좌·모의계좌를 둘 다 가진 고객은, 결과 메시지만으로는
    전략이 **어느 쪽에 들어갔는지** 알 수 없었다. 더 나쁜 것은 `_split_by_account`
    가 이름 문자열로만 묶어, 같은 이름이면 두 계좌가 **한 줄로 합쳐졌다.**

★실제 텔레그램도 실제 DB 도 호출하지 않는다★
"""
from __future__ import annotations

from app.services import strategy_proposal_bot as bot


KR = {"code": "005930", "name": "삼성전자", "asset": "stock", "suggested": {}}
COIN = {"code": "KRW-BTC", "name": "비트코인", "asset": "coin", "suggested": {}}

ALT_MOCK = {"crypto": {"name": "업비트 계좌", "is_mock": True}}
ALT_LIVE = {"crypto": {"name": "업비트 계좌", "is_mock": False}}


# ══════════════════════════════════════════════════════════════════════════════
# 1. 계좌를 부르는 말 한 벌 — account_display_name
# ══════════════════════════════════════════════════════════════════════════════
class TestAccountDisplayName:
    def test_mock_account_carries_the_same_tag_the_send_message_uses(self):
        assert bot.account_display_name("업비트 계좌", True) == (
            "업비트 계좌" + bot.MOCK_ACCOUNT_TAG)

    def test_live_account_is_named_exactly_as_before(self):
        assert bot.account_display_name("키움 계좌", False) == "키움 계좌"

    def test_unknown_mock_flag_says_nothing(self):
        """`None` 은 «실계좌» 가 아니라 «모른다» 다 — 단정하지 않는다(§178)."""
        assert bot.account_display_name("키움 계좌", None) == "키움 계좌"

    def test_missing_name_stays_empty(self):
        assert bot.account_display_name("", True) == ""
        assert bot.account_display_name(None, True) == ""
        assert bot.account_display_name("   ", True) == ""

    def test_tag_is_the_one_the_send_message_prints(self):
        """발송 문구와 **같은 글자**여야 한다 — 갈리면 같은 계좌인지 알 수 없다."""
        head = bot._target_account_lines("키움 계좌", "stock", True)[0]
        assert head.endswith(bot.MOCK_ACCOUNT_TAG)


# ══════════════════════════════════════════════════════════════════════════════
# 2. 결과 쪽 계좌 이름 — batch_item_account_name
# ══════════════════════════════════════════════════════════════════════════════
class TestResultAccountNameCarriesMock:
    def test_primary_mock_account_is_tagged(self):
        assert bot.batch_item_account_name(KR, "stock", "키움 계좌", ALT_LIVE, True) == (
            "키움 계좌" + bot.MOCK_ACCOUNT_TAG)

    def test_alt_mock_account_is_tagged(self):
        assert bot.batch_item_account_name(COIN, "stock", "키움 계좌", ALT_MOCK) == (
            "업비트 계좌" + bot.MOCK_ACCOUNT_TAG)

    def test_alt_live_account_is_named_exactly_as_before(self):
        assert bot.batch_item_account_name(COIN, "stock", "키움 계좌", ALT_LIVE) == "업비트 계좌"

    def test_old_pending_batch_without_the_flag_is_unchanged(self):
        """예전에 보낸 배치는 주 계좌의 모의 여부를 안 실었다 — 그때는 말하지 않는다."""
        assert bot.batch_item_account_name(KR, "stock", "키움 계좌", ALT_LIVE) == "키움 계좌"

    def test_fallback_to_primary_also_carries_the_tag(self):
        """보조 계좌가 없어 주 계좌로 가는 갈래도 같은 이름으로 불러야 한다."""
        assert bot.batch_item_account_name(COIN, "stock", "키움 계좌", {}, True) == (
            "키움 계좌" + bot.MOCK_ACCOUNT_TAG)


# ══════════════════════════════════════════════════════════════════════════════
# 3. ★같은 이름의 실계좌·모의계좌가 한 줄로 합쳐지지 않는다★
# ══════════════════════════════════════════════════════════════════════════════
class TestSameNameAccountsAreNotMerged:
    def test_live_and_mock_with_the_same_name_are_two_lines(self):
        live = bot.batch_item_account_name(KR, "stock", "업비트 계좌", ALT_LIVE, False)
        mock = bot.batch_item_account_name(COIN, "stock", "업비트 계좌", ALT_MOCK, None)
        assert live != mock, "이름이 같아도 실/모의는 갈려야 한다"
        lines = bot._registered_lines([
            {"id": 1, "name": "삼성전자", "account": live},
            {"id": 2, "name": "비트코인", "account": mock},
        ])
        assert len(lines) == 2
        assert any("삼성전자" in ln and bot.MOCK_ACCOUNT_TAG not in ln for ln in lines)
        assert any("비트코인" in ln and bot.MOCK_ACCOUNT_TAG in ln for ln in lines)

    def test_failed_rows_split_the_same_way(self):
        live = bot.account_display_name("업비트 계좌", False)
        mock = bot.account_display_name("업비트 계좌", True)
        lines = bot._failed_lines([
            {"name": "삼성전자", "error": "이 계좌는 아직 연동되지 않았습니다", "account": live},
            {"name": "비트코인", "error": "이 계좌는 아직 연동되지 않았습니다", "account": mock},
        ])
        joined = "\n".join(lines)
        assert joined.count("제외 1개") == 2, joined


# ══════════════════════════════════════════════════════════════════════════════
# 4. 발송 문구는 한 글자도 바뀌지 않았다
# ══════════════════════════════════════════════════════════════════════════════
class TestSendWordingUnchanged:
    def test_primary_head_is_the_previous_sentence(self):
        assert bot._target_account_lines("키움 계좌", "stock", True) == [
            "· 대상 계좌: <b>키움 계좌</b> · 국내주식 · 모의투자"]

    def test_live_primary_head_has_no_tag(self):
        assert bot._target_account_lines("키움 계좌", "stock", False) == [
            "· 대상 계좌: <b>키움 계좌</b> · 국내주식"]

    def test_alt_line_still_puts_the_tag_after_the_account(self):
        lines = bot.batch_target_lines([KR, COIN], "키움 계좌", "stock", False, ALT_MOCK)
        alt = [ln for ln in lines if ln.startswith("↪️")]
        assert len(alt) == 1
        assert "<b>업비트 계좌</b> 계좌에 등록됩니다 · 모의투자 — 비트코인" in alt[0]


# ══════════════════════════════════════════════════════════════════════════════
# 5. 배선 — 배치 결과 행이 실제로 꼬리표를 달고 나온다
# ══════════════════════════════════════════════════════════════════════════════
class TestRegisterBatchCarriesTheTag:
    def test_registered_and_failed_rows_both_name_the_mock_account(self, monkeypatch):
        calls = {"n": 0}

        class _S:
            id = 7

        def _fake(db, single):
            calls["n"] += 1
            if calls["n"] == 1:
                return _S()
            raise RuntimeError("boom")

        monkeypatch.setattr(bot, "register_from_proposal", _fake)
        out = bot.register_batch_from_proposal(None, {
            "items": [KR, {"code": "000660", "name": "SK하이닉스",
                           "asset": "stock", "suggested": {}}],
            "user_id": 1,
            "instance_id": 3,
            "instance_asset_class": "stock",
            "instance_name": "키움 계좌",
            "instance_is_mock": True,
            "chat_id": "1",
        })
        tag = "키움 계좌" + bot.MOCK_ACCOUNT_TAG
        assert [r["account"] for r in out["registered"]] == [tag]
        assert [f["account"] for f in out["failed"]] == [tag]

    def test_old_batch_without_the_key_is_unchanged(self, monkeypatch):
        class _S:
            id = 1

        monkeypatch.setattr(bot, "register_from_proposal", lambda db, s: _S())
        out = bot.register_batch_from_proposal(None, {
            "items": [KR],
            "user_id": 1,
            "instance_id": 3,
            "instance_asset_class": "stock",
            "instance_name": "키움 계좌",
            "chat_id": "1",
        })
        assert out["registered"][0]["account"] == "키움 계좌"

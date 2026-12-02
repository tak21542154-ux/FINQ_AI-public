"""한 배치가 «두 계좌» 에 나뉘어 들어갔는데, 결과 메시지가 어느 종목이 어느
계좌로 갔는지 말하지 않던 것.

★고객이 겪던 일★ 국내주식과 코인이 섞인 배치는 소수 쪽을 «그 자산군 계좌» 로
갈라 담는다(`batch_item_instance_id`). 발송 메시지는 그것을 미리 적어 주는데
(「↪️ 이 중 1개(코인)는 «업비트 계좌» 에 등록됩니다」), [예] 를 누른 뒤의 결과는
「· 등록: 삼성전자, 비트코인」이라고만 했다 — 고객은 어느 종목이 어느 계좌에서
감시되는지 알 수 없어 계좌를 하나씩 열어 보며 찾아야 했다.

여기서 못박는 것:
  1) 계좌 이름 고르기는 계좌 고르기와 **같은 갈래**를 쓴다.
  2) 두 계좌에 나뉘어 들어갔으면 결과 문구가 계좌별로 갈라 적는다.
  3) 한 계좌로만 갔거나 이름을 모르면 **종전 문구 그대로**다(§178 — 지어내지 않는다).

★실제 텔레그램도 실제 DB 도 호출하지 않는다★
"""
from __future__ import annotations

from app.services import strategy_proposal_bot as bot


KR = {"code": "005930", "name": "삼성전자", "asset": "stock", "suggested": {}}
KR2 = {"code": "000660", "name": "SK하이닉스", "asset": "stock", "suggested": {}}
COIN = {"code": "KRW-BTC", "name": "비트코인", "asset": "coin", "suggested": {}}

ALT = {"crypto": {"name": "업비트 계좌", "is_mock": False}}


# ══════════════════════════════════════════════════════════════════════════════
# 1. 순수 규칙 — batch_item_account_name
# ══════════════════════════════════════════════════════════════════════════════
class TestBatchItemAccountName:
    def test_matching_item_gets_the_primary_account_name(self):
        assert bot.batch_item_account_name(KR, "stock", "키움 계좌", ALT) == "키움 계좌"

    def test_off_class_item_gets_the_alt_account_name(self):
        assert bot.batch_item_account_name(COIN, "stock", "키움 계좌", ALT) == "업비트 계좌"

    def test_off_class_item_without_alt_stays_on_the_primary(self):
        """보조 계좌가 없으면 그 종목은 주 계좌로 간다 — 이름도 주 계좌다."""
        assert bot.batch_item_account_name(COIN, "stock", "키움 계좌", {}) == "키움 계좌"

    def test_alt_target_without_a_name_says_nothing(self):
        """이름을 모르면 지어내지 않는다 — 빈 값."""
        assert bot.batch_item_account_name(COIN, "stock", "키움", {"crypto": {}}) == ""

    def test_unknown_primary_name_says_nothing(self):
        assert bot.batch_item_account_name(KR, "stock", None, ALT) == ""

    def test_blank_primary_class_falls_back_to_primary_name(self):
        """계좌 자산군을 모르면 갈라 담지도 않는다 — 전부 주 계좌다."""
        assert bot.batch_item_account_name(COIN, None, "키움 계좌", ALT) == "키움 계좌"

    def test_non_dict_item_is_safe(self):
        assert bot.batch_item_account_name("x", "stock", "키움 계좌", ALT) == "키움 계좌"

    def test_name_choice_follows_the_same_branch_as_instance_choice(self):
        """★같은 판정★ 계좌 id 가 보조로 갈리는 종목만 이름도 보조 계좌여야 한다."""
        for item in (KR, KR2, COIN):
            iid = bot.batch_item_instance_id(item, 1, "stock", {"crypto": 2})
            name = bot.batch_item_account_name(item, "stock", "키움 계좌", ALT)
            assert (iid == 2) == (name == "업비트 계좌")


# ══════════════════════════════════════════════════════════════════════════════
# 2. 결과 문구 — 계좌별로 갈라 적는다
# ══════════════════════════════════════════════════════════════════════════════
class TestBatchResultTextPerAccount:
    def test_split_batch_names_each_account(self):
        _toast, body = bot.batch_result_text(
            [
                {"id": 1, "code": "005930", "name": "삼성전자", "account": "키움 계좌"},
                {"id": 2, "code": "KRW-BTC", "name": "비트코인", "account": "업비트 계좌"},
            ],
            [],
            2,
        )
        assert "· <b>키움 계좌</b>에 등록: 삼성전자" in body
        assert "· <b>업비트 계좌</b>에 등록: 비트코인" in body
        # 뭉뚱그린 종전 줄은 남지 않는다.
        assert "· 등록: " not in body

    def test_single_account_keeps_the_previous_wording(self):
        """★한 계좌로만 갔으면 종전과 한 글자도 다르지 않다★"""
        _toast, body = bot.batch_result_text(
            [
                {"id": 1, "name": "삼성전자", "account": "키움 계좌"},
                {"id": 2, "name": "SK하이닉스", "account": "키움 계좌"},
            ],
            [],
            2,
        )
        assert "· 등록: 삼성전자, SK하이닉스" in body
        assert "키움 계좌" not in body

    def test_missing_account_names_keep_the_previous_wording(self):
        """이름을 모르는 것이 하나라도 섞이면 계좌를 말하지 않는다(§178)."""
        _toast, body = bot.batch_result_text(
            [
                {"id": 1, "name": "삼성전자", "account": ""},
                {"id": 2, "name": "비트코인", "account": "업비트 계좌"},
            ],
            [],
            2,
        )
        assert "· 등록: 삼성전자, 비트코인" in body
        assert "업비트" not in body

    def test_batch_without_account_key_is_unchanged(self):
        """★예전 제안(계좌 키 없음)의 문구는 그대로다★"""
        _toast, body = bot.batch_result_text(
            [{"id": 1, "name": "삼성전자"}, {"id": 2, "name": "비트코인"}], [], 2
        )
        assert "· 등록: 삼성전자, 비트코인" in body

    def test_account_name_is_html_escaped(self):
        """계좌 이름은 고객이 지은 글자다 — `<` 가 섞이면 결과가 아예 안 뜬다."""
        _toast, body = bot.batch_result_text(
            [
                {"id": 1, "name": "삼성전자", "account": "a<b & c"},
                {"id": 2, "name": "비트코인", "account": "업비트"},
            ],
            [],
            2,
        )
        assert "a&lt;b &amp; c" in body and "a<b" not in body

    def test_failures_still_listed_with_the_split(self):
        _toast, body = bot.batch_result_text(
            [
                {"id": 1, "name": "삼성전자", "account": "키움 계좌"},
                {"id": 2, "name": "비트코인", "account": "업비트 계좌"},
            ],
            [{"code": "X", "name": "테슬라", "error": "계좌 자산군이 맞지 않습니다"}],
            3,
        )
        assert body.startswith("⚠️")
        assert "· 제외 1개: 테슬라(계좌 자산군이 맞지 않습니다)" in body
        assert "키움 계좌" in body and "업비트 계좌" in body

    def test_nothing_registered_is_unchanged(self):
        toast, body = bot.batch_result_text([], [{"name": "삼성전자", "error": "e"}], 1)
        assert body.startswith("❌") and "· 등록" not in body
        assert toast == "등록된 종목이 없습니다 (1개 제외)"

    def test_group_name_list_is_capped_like_before(self):
        reg = [{"id": i, "name": f"종목{i}", "account": "키움 계좌"} for i in range(15)]
        reg.append({"id": 99, "name": "비트코인", "account": "업비트 계좌"})
        _toast, body = bot.batch_result_text(reg, [], 16)
        assert "종목11" in body and "종목12" not in body
        assert "· <b>업비트 계좌</b>에 등록: 비트코인" in body


# ══════════════════════════════════════════════════════════════════════════════
# 3. 등록 경로가 그 이름을 실제로 실어 준다
# ══════════════════════════════════════════════════════════════════════════════
class _Strat:
    def __init__(self, sid):
        self.id = sid


class TestRegisterBatchCarriesAccountName:
    def test_registered_items_carry_the_account_they_went_to(self, monkeypatch):
        monkeypatch.setattr(
            bot, "register_from_proposal", lambda db, s: _Strat(s["instance_id"])
        )
        out = bot.register_batch_from_proposal(None, {
            "items": [KR, COIN],
            "user_id": 7,
            "instance_id": 1,
            "instance_asset_class": "stock",
            "instance_name": "키움 계좌",
            "alt_instances": {"crypto": 2},
            "alt_targets": ALT,
            "chat_id": "c",
        })
        assert [(r["id"], r["account"]) for r in out["registered"]] == [
            (1, "키움 계좌"), (2, "업비트 계좌"),
        ]

    def test_batch_without_names_registers_the_same_and_says_nothing(self, monkeypatch):
        """★이름을 안 실은 배치는 등록도 문구도 종전 그대로다★"""
        seen = []
        monkeypatch.setattr(
            bot, "register_from_proposal",
            lambda db, s: (seen.append(s["instance_id"]), _Strat(1))[1],
        )
        out = bot.register_batch_from_proposal(None, {
            "items": [KR, COIN], "user_id": 7, "instance_id": 1, "chat_id": "c",
        })
        assert seen == [1, 1]
        assert all(r["account"] == "" for r in out["registered"])
        _toast, body = bot.batch_result_text(out["registered"], out["failed"], 2)
        assert "· 등록: 삼성전자, 비트코인" in body

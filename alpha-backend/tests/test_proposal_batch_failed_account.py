"""제외된 종목이 «어느 계좌에서» 걸린 것인지 결과 메시지가 말하지 않던 것.

★고객이 겪던 일★ 국내주식과 코인이 섞인 배치는 소수 쪽을 «그 자산군 계좌» 로
갈라 담는다(`batch_item_instance_id`). 등록된 쪽은 이미 계좌를 갈라 적는데
(`_registered_lines`), 제외된 쪽은 「· 제외 2개 — 이 계좌는 코인을 등록할 수
없습니다」처럼 **어느 계좌를 말하는지 안 적었다.** 계좌가 둘인 배치에서
「이 계좌」가 키움인지 업비트인지 알 수 없으니, 고객은 무엇을 고쳐야 다시
되는지(어느 계좌를 연동해야 하는지)를 알 수 없었다.

여기서 못박는 것:
  1) 제외 사유도 계좌별로 갈라 적는다 — 등록된 쪽과 **같은 판정**을 쓴다.
  2) 한 계좌에서만 걸렸거나 이름을 모르면 **종전 문구 그대로**다(§178).
  3) 등록 경로가 실패 항목에도 그 계좌 이름을 실어 준다.

★실제 텔레그램도 실제 DB 도 호출하지 않는다★
"""
from __future__ import annotations

from app.services import strategy_proposal_bot as bot


KR = {"code": "005930", "name": "삼성전자", "asset": "stock", "suggested": {}}
COIN = {"code": "KRW-BTC", "name": "비트코인", "asset": "coin", "suggested": {}}
COIN2 = {"code": "KRW-ETH", "name": "이더리움", "asset": "coin", "suggested": {}}

ALT = {"crypto": {"name": "업비트 계좌", "is_mock": False}}

NO_LINK = "이 계좌는 아직 연동되지 않았습니다"
NO_CODE = "종목코드를 찾을 수 없습니다"


def _fail(name, error, account=None):
    row = {"code": name, "name": name, "error": error}
    if account is not None:
        row["account"] = account
    return row


# ══════════════════════════════════════════════════════════════════════════════
# 1. 제외 줄이 계좌별로 갈린다
# ══════════════════════════════════════════════════════════════════════════════
class TestFailedLinesPerAccount:
    def test_two_accounts_say_where_each_item_was_blocked(self):
        _toast, body = bot.batch_result_text(
            [{"id": 1, "name": "삼성전자", "account": "키움 계좌"}],
            [
                _fail("비트코인", NO_LINK, "업비트 계좌"),
                _fail("이더리움", NO_LINK, "업비트 계좌"),
                _fail("SK하이닉스", NO_CODE, "키움 계좌"),
            ],
            4,
        )
        assert "· <b>업비트 계좌</b>에서 제외 2개 — 이 계좌는 아직 연동되지 않았습니다" in body
        assert "· 대상: 비트코인, 이더리움" in body
        assert "· <b>키움 계좌</b>에서 제외 1개: SK하이닉스(종목코드를 찾을 수 없습니다)" in body

    def test_same_reason_is_still_printed_once_per_account(self):
        """사유가 같아도 계좌가 다르면 «어느 계좌를 고쳐야 하는지» 가 달라진다."""
        _toast, body = bot.batch_result_text(
            [],
            [
                _fail("비트코인", NO_LINK, "업비트 계좌"),
                _fail("이더리움", NO_LINK, "업비트 계좌"),
                _fail("삼성전자", NO_LINK, "키움 계좌"),
            ],
            3,
        )
        assert body.count(NO_LINK) == 2          # 계좌마다 한 번씩 — 종목마다가 아니다
        assert "· <b>업비트 계좌</b>에서 제외 2개" in body
        assert "· <b>키움 계좌</b>에서 제외 1개" in body

    def test_single_account_keeps_the_previous_wording(self):
        """★한 계좌에서만 걸렸으면 종전과 한 글자도 다르지 않다★"""
        _toast, body = bot.batch_result_text(
            [],
            [_fail("비트코인", NO_LINK, "업비트 계좌"),
             _fail("이더리움", NO_LINK, "업비트 계좌")],
            2,
        )
        assert "· 제외 2개 — 이 계좌는 아직 연동되지 않았습니다" in body
        assert "· 대상: 비트코인, 이더리움" in body
        assert "업비트" not in body

    def test_missing_account_name_keeps_the_previous_wording(self):
        """이름을 모르는 것이 하나라도 섞이면 계좌를 말하지 않는다(§178)."""
        _toast, body = bot.batch_result_text(
            [],
            [_fail("비트코인", NO_LINK, ""), _fail("삼성전자", NO_CODE, "키움 계좌")],
            2,
        )
        assert "· 제외 2개: 비트코인(이 계좌는 아직 연동되지 않았습니다), 삼성전자(종목코드를 찾을 수 없습니다)" in body
        assert "키움 계좌" not in body

    def test_batch_without_account_key_is_unchanged(self):
        """★예전 제안(계좌 키 없음)의 문구는 그대로다★"""
        _toast, body = bot.batch_result_text(
            [], [_fail("A", "같은 사유"), _fail("B", "같은 사유")], 2)
        assert "· 제외 2개 — 같은 사유" in body
        assert "· 대상: A, B" in body

    def test_account_name_is_html_escaped(self):
        """계좌 이름은 고객이 지은 글자다 — `<` 하나에 결과가 아예 안 뜬다."""
        _toast, body = bot.batch_result_text(
            [],
            [_fail("A", NO_CODE, "a<b & c"), _fail("B", NO_LINK, "업비트")],
            2,
        )
        assert "a&lt;b &amp; c" in body and "a<b" not in body

    def test_per_account_name_list_is_capped_like_before(self):
        rows = [_fail(f"종목{i}", NO_LINK, "업비트 계좌") for i in range(15)]
        rows.append(_fail("삼성전자", NO_CODE, "키움 계좌"))
        _toast, body = bot.batch_result_text([], rows, 16)
        assert "· <b>업비트 계좌</b>에서 제외 15개" in body
        assert "종목11" in body and "종목12" not in body

    def test_nothing_registered_still_says_so_and_keeps_the_toast(self):
        toast, body = bot.batch_result_text(
            [],
            [_fail("비트코인", NO_LINK, "업비트 계좌"), _fail("삼성전자", NO_CODE, "키움 계좌")],
            2,
        )
        assert body.startswith("❌") and "하나도 등록되지 않았습니다" in body
        assert toast == "등록된 종목이 없습니다 (2개 제외)"
        assert "감시를 시작한 전략이 없습니다" in body

    def test_registered_and_failed_both_name_their_accounts(self):
        _toast, body = bot.batch_result_text(
            [{"id": 1, "name": "삼성전자", "account": "키움 계좌"},
             {"id": 2, "name": "비트코인", "account": "업비트 계좌"}],
            [_fail("이더리움", NO_LINK, "업비트 계좌"), _fail("SK하이닉스", NO_CODE, "키움 계좌")],
            4,
        )
        assert "· <b>키움 계좌</b>에 등록: 삼성전자" in body
        assert "· <b>업비트 계좌</b>에 등록: 비트코인" in body
        assert "· <b>업비트 계좌</b>에서 제외 1개: 이더리움" in body
        assert "· <b>키움 계좌</b>에서 제외 1개: SK하이닉스" in body


# ══════════════════════════════════════════════════════════════════════════════
# 2. 등록 경로가 실패 항목에도 계좌 이름을 실어 준다
# ══════════════════════════════════════════════════════════════════════════════
class _Strat:
    def __init__(self, sid):
        self.id = sid


class TestRegisterBatchCarriesAccountOnFailures:
    def test_failed_item_carries_the_account_it_was_tried_on(self, monkeypatch):
        def _reg(db, single):
            if single["instance_id"] == 2:
                raise bot.ProposalRegisterError(NO_LINK)
            return _Strat(single["instance_id"])

        monkeypatch.setattr(bot, "register_from_proposal", _reg)
        out = bot.register_batch_from_proposal(None, {
            "items": [KR, COIN, COIN2],
            "user_id": 7,
            "instance_id": 1,
            "instance_asset_class": "stock",
            "instance_name": "키움 계좌",
            "alt_instances": {"crypto": 2},
            "alt_targets": ALT,
            "chat_id": "c",
        })
        assert [(r["name"], r["account"]) for r in out["registered"]] == [
            ("삼성전자", "키움 계좌")]
        assert [(f["name"], f["account"], f["error"]) for f in out["failed"]] == [
            ("비트코인", "업비트 계좌", NO_LINK),
            ("이더리움", "업비트 계좌", NO_LINK),
        ]

    def test_failure_account_follows_the_same_branch_as_the_instance(self, monkeypatch):
        """★같은 판정★ 실패한 종목이 실제로 시도된 계좌와 문구의 계좌가 같아야 한다.

        갈리면 고객이 «걸리지도 않은» 계좌를 고치러 간다.
        """
        tried = {}

        def _reg(db, single):
            tried[single["item"]["code"]] = single["instance_id"]
            raise bot.ProposalRegisterError(NO_LINK)

        monkeypatch.setattr(bot, "register_from_proposal", _reg)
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
        by_id = {1: "키움 계좌", 2: "업비트 계좌"}
        for f in out["failed"]:
            assert f["account"] == by_id[tried[f["code"]]]

    def test_batch_without_names_says_nothing_about_accounts(self, monkeypatch):
        """★이름을 안 실은 배치(예전 제안)는 문구가 종전 그대로다★"""
        monkeypatch.setattr(
            bot, "register_from_proposal",
            lambda db, s: (_ for _ in ()).throw(bot.ProposalRegisterError(NO_LINK)),
        )
        out = bot.register_batch_from_proposal(None, {
            "items": [KR, COIN], "user_id": 7, "instance_id": 1, "chat_id": "c",
        })
        assert all(f["account"] == "" for f in out["failed"])
        _toast, body = bot.batch_result_text([], out["failed"], 2)
        assert "· 제외 2개 — 이 계좌는 아직 연동되지 않았습니다" in body
        assert "· 대상: 삼성전자, 비트코인" in body

    def test_developer_sentences_are_still_not_sent(self, monkeypatch):
        """★계좌를 적게 됐다고 개발자 문장이 새 나가면 안 된다★"""
        monkeypatch.setattr(
            bot, "register_from_proposal",
            lambda db, s: (_ for _ in ()).throw(RuntimeError("(psycopg2) INSERT INTO x")),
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
        assert all(f["error"] == bot.GENERIC_REGISTER_FAILURE for f in out["failed"])
        _toast, body = bot.batch_result_text([], out["failed"], 2)
        assert "psycopg2" not in body
        assert "· <b>업비트 계좌</b>에서 제외 1개" in body

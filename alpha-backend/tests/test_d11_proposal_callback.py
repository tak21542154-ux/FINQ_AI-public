"""D11 — 텔레그램 예/아니오 콜백 흐름 코드-레벨 검증 (유닛, 라이브 불요).

검증 목표(체크리스트):
  1) [예] 콜백 → register_from_proposal 등록 → "✅ 등록 완료" edit.
     [아니오] → 취소(무시), 등록 안 함.  (실 텔레그램 없이 handle_callback 직접 호출)
  2) 인가: 마스터 화이트리스트 ∪ DB-링크 사용자만 콜백 처리. 비인가 chat_id 거부.
     _recipient_ok 실동작(대상 chat 불일치 차단).
  3) 방어: 만료(TTL 경과) 제안 클릭 거부. 중복 클릭(이미 등록/처리) 무해.
  4) telegram_link 6자리 코드 발급/검증/만료/1회용 유닛테스트.

★ 이 테스트는 실제 텔레그램/이메일/SMS 를 호출하지 않는다(_tg_post mock + fake DB).★
"""
from __future__ import annotations

import time
from datetime import datetime, timezone
from types import SimpleNamespace

import pytest

from app.services import strategy_proposal_bot as bot
from app.services import telegram_link as link


# ══════════════════════════════════════════════════════════════════════════════
# 공통 헬퍼 — _tg_post 레코더, fake 세션, 콜백 페이로드
# ══════════════════════════════════════════════════════════════════════════════
class _TgRecorder:
    """bot._tg_post 대체 — 호출된 (method, payload) 기록. 실제 발송 없음."""
    def __init__(self):
        self.calls = []

    def __call__(self, method, payload, timeout=10.0):
        self.calls.append((method, payload))
        # editMessageText/answerCallbackQuery 성공 형태 흉내(발송은 안 함)
        return {"ok": True, "result": {"message_id": 1}}

    def methods(self):
        return [m for m, _ in self.calls]

    def edits(self):
        return [p.get("text", "") for m, p in self.calls if m == "editMessageText"]

    def answers(self):
        return [p.get("text", "") for m, p in self.calls if m == "answerCallbackQuery"]


class _FakeSession:
    """close() 만 필요(등록 함수는 monkeypatch 로 대체)."""
    def close(self):
        pass


def _cb(data: str, from_id="999", chat_id="999", cq_id="cq1", message_id=10):
    return {
        "id": cq_id,
        "data": data,
        "message": {"chat": {"id": chat_id}, "message_id": message_id},
        "from": {"id": from_id},
    }


@pytest.fixture(autouse=True)
def _isolate(monkeypatch):
    """각 테스트: 인메모리 제안 저장소 초기화 + 마스터 화이트리스트 고정 + 실발송 차단."""
    bot._PROPOSALS.clear()
    bot._BATCH_PROPOSALS.clear()
    # 마스터 화이트리스트 = {"999"} 로 고정(어드민 추가 목록 비움)
    monkeypatch.setenv("TELEGRAM_ALERT_CHAT_ID", "999")
    monkeypatch.setenv("TELEGRAM_ADMIN_CHAT_IDS", "")
    # 기본적으로 DB-링크 조회는 False(마스터만 인가) — 필요한 테스트에서 개별 override.
    monkeypatch.setattr(bot, "_is_linked_chat", lambda *ids: False)
    # 등록 시 DB 세션은 fake.
    monkeypatch.setattr(bot, "SessionLocal", lambda: _FakeSession())
    yield
    bot._PROPOSALS.clear()
    bot._BATCH_PROPOSALS.clear()


def _seed_proposal(chat_id="999", status="pending", age_sec=0.0, pid="pidA"):
    bot._PROPOSALS[pid] = {
        "item": {"code": "005930", "name": "삼성전자", "asset": "stock",
                 "suggested": {"drop_pct": 5.0, "tiers": 3, "multiplier": 1.0,
                               "take_profit_pct": 5.0, "stop_loss_pct": 7.0}},
        "user_id": 1,
        "instance_id": 1,
        "chat_id": chat_id,
        "created_ts": bot._now_ts() - age_sec,
        "status": status,
        "message_id": 10,
    }
    return pid


# ══════════════════════════════════════════════════════════════════════════════
# 1. [예]/[아니오] 콜백 흐름
# ══════════════════════════════════════════════════════════════════════════════
class TestYesNoCallback:
    def test_yes_registers_and_edits_done(self, monkeypatch):
        """[예] → register_from_proposal 호출 → '✅ 등록 완료' edit + 제안 소비."""
        rec = _TgRecorder()
        monkeypatch.setattr(bot, "_tg_post", rec)
        reg_calls = []

        def _fake_reg(db, prop):
            reg_calls.append(prop)
            return SimpleNamespace(id=42, expires_at=datetime(2026, 7, 20, tzinfo=timezone.utc))

        monkeypatch.setattr(bot, "register_from_proposal", _fake_reg)

        pid = _seed_proposal()
        bot.handle_callback(_cb(f"sched:{pid}:y"))

        assert len(reg_calls) == 1                      # 등록 1회
        assert pid not in bot._PROPOSALS                # 소비됨
        edits = rec.edits()
        assert any("등록 완료" in e and "#42" in e for e in edits)

    def test_done_message_says_expiry_on_customer_clock(self, monkeypatch):
        """★등록 완료 메시지의 만료 시각은 고객의 시계(KST)로 적힌다★

        `expires_at` 은 `datetime.now(timezone.utc) + N일` 이라 **등록한 시각이 그대로
        남는다.** UTC 로 그냥 찍으면 KST 새벽(00~09시)에 [예] 를 누른 사람에게 만료일이
        **하루 이르게** 간다 — 라이센스 만료 안내에서 고쳤던 것과 같은 어긋남이다.
        날짜만 적는 것도 안 된다: 실제 만료는 그날 23:59 가 아니라 등록한 시각이다.
        """
        rec = _TgRecorder()
        monkeypatch.setattr(bot, "_tg_post", rec)
        # 2026-07-20 22:30 UTC = 2026-07-21 07:30 KST — UTC 날짜와 KST 날짜가 다른 시각
        exp = datetime(2026, 7, 20, 22, 30, tzinfo=timezone.utc)
        monkeypatch.setattr(bot, "register_from_proposal",
                            lambda db, prop: SimpleNamespace(id=42, expires_at=exp))

        pid = _seed_proposal()
        bot.handle_callback(_cb(f"sched:{pid}:y"))

        done = [e for e in rec.edits() if "등록 완료" in e]
        assert done, "등록 완료 메시지가 없다"
        assert "2026-07-21 07:30 KST" in done[0]        # 옛 코드는 "2026-07-20"
        assert "2026-07-20" not in done[0]              # UTC 달력이 새어 나오면 안 된다

    def test_done_message_handles_naive_and_missing_expiry(self, monkeypatch):
        """DB 가 tz-naive 를 돌려줘도(SQLite) UTC 로 보고 KST 로 환산한다. 없으면 '-'."""
        rec = _TgRecorder()
        monkeypatch.setattr(bot, "_tg_post", rec)
        monkeypatch.setattr(bot, "register_from_proposal",
                            lambda db, prop: SimpleNamespace(
                                id=43, expires_at=datetime(2026, 7, 20, 22, 30)))
        bot.handle_callback(_cb(f"sched:{_seed_proposal(pid='pidN')}:y"))
        assert any("2026-07-21 07:30 KST" in e for e in rec.edits())

        rec2 = _TgRecorder()
        monkeypatch.setattr(bot, "_tg_post", rec2)
        monkeypatch.setattr(bot, "register_from_proposal",
                            lambda db, prop: SimpleNamespace(id=44, expires_at=None))
        bot.handle_callback(_cb(f"sched:{_seed_proposal(pid='pidM')}:y"))
        assert any("만료 -" in e for e in rec2.edits())

    def test_no_cancels_without_register(self, monkeypatch):
        """[아니오] → 등록 안 함, '취소' edit, 제안 소비."""
        rec = _TgRecorder()
        monkeypatch.setattr(bot, "_tg_post", rec)
        reg_calls = []
        monkeypatch.setattr(bot, "register_from_proposal",
                            lambda db, prop: reg_calls.append(prop))

        pid = _seed_proposal()
        bot.handle_callback(_cb(f"sched:{pid}:n"))

        assert reg_calls == []                          # 등록 없음
        assert pid not in bot._PROPOSALS
        assert any("취소" in e for e in rec.edits())

    def test_yes_registration_failure_keeps_pending(self, monkeypatch):
        """등록 예외 → 상태 pending 복원(재시도 허용), 경고 edit."""
        rec = _TgRecorder()
        monkeypatch.setattr(bot, "_tg_post", rec)

        def _boom(db, prop):
            raise ValueError("등록할 활성 인스턴스가 없습니다")

        monkeypatch.setattr(bot, "register_from_proposal", _boom)

        pid = _seed_proposal()
        bot.handle_callback(_cb(f"sched:{pid}:y"))

        assert bot._PROPOSALS[pid]["status"] == "pending"   # 복원
        assert any("실패" in a for a in rec.answers())


# ══════════════════════════════════════════════════════════════════════════════
# 2. 인가 — 마스터 화이트리스트 ∪ DB-링크, 비인가 거부, _recipient_ok
# ══════════════════════════════════════════════════════════════════════════════
class TestAuthorization:
    def test_unauthorized_chat_rejected(self, monkeypatch):
        """마스터도 아니고 DB-링크도 아닌 chat → 거부, 등록/edit 없음."""
        rec = _TgRecorder()
        monkeypatch.setattr(bot, "_tg_post", rec)
        reg_calls = []
        monkeypatch.setattr(bot, "register_from_proposal",
                            lambda db, prop: reg_calls.append(prop))
        # _is_linked_chat 는 fixture 에서 이미 False.

        pid = _seed_proposal(chat_id="123")
        bot.handle_callback(_cb(f"sched:{pid}:y", from_id="123", chat_id="123"))

        assert reg_calls == []
        assert bot._PROPOSALS[pid]["status"] == "pending"   # 미처리
        assert rec.edits() == []                            # 원본 메시지 미변경
        assert any("권한이 없습니다" in a for a in rec.answers())

    def test_linked_user_authorized(self, monkeypatch):
        """DB-링크된 사용자(비마스터)면 인가되어 등록 진행."""
        rec = _TgRecorder()
        monkeypatch.setattr(bot, "_tg_post", rec)
        monkeypatch.setattr(bot, "_is_linked_chat", lambda *ids: True)
        reg_calls = []
        monkeypatch.setattr(bot, "register_from_proposal",
                            lambda db, prop: reg_calls.append(prop) or
                            SimpleNamespace(id=7, expires_at=None))

        pid = _seed_proposal(chat_id="555")
        bot.handle_callback(_cb(f"sched:{pid}:y", from_id="555", chat_id="555"))

        assert len(reg_calls) == 1
        assert pid not in bot._PROPOSALS

    def test_recipient_mismatch_blocked(self, monkeypatch):
        """진입 인가는 통과(링크 사용자)하나, 제안 대상 chat 과 불일치 → _recipient_ok 차단."""
        rec = _TgRecorder()
        monkeypatch.setattr(bot, "_tg_post", rec)
        # from/chat "222" 는 링크된 사용자(진입 통과)지만, 제안은 "111" 대상.
        monkeypatch.setattr(bot, "_is_linked_chat", lambda *ids: True)
        reg_calls = []
        monkeypatch.setattr(bot, "register_from_proposal",
                            lambda db, prop: reg_calls.append(prop))

        pid = _seed_proposal(chat_id="111")
        bot.handle_callback(_cb(f"sched:{pid}:y", from_id="222", chat_id="222"))

        assert reg_calls == []
        assert bot._PROPOSALS[pid]["status"] == "pending"
        assert any("대상이 아닙니다" in a for a in rec.answers())

    def test_recipient_ok_direct(self):
        """_recipient_ok 단위: 대상 일치=True, 불일치=False, 마스터 대리=True."""
        prop = {"chat_id": "111"}
        assert bot._recipient_ok(prop, from_id="111", chat_id="111") is True
        assert bot._recipient_ok(prop, from_id="222", chat_id="222") is False
        # 마스터(999)는 대리 승인 허용
        assert bot._recipient_ok(prop, from_id="999", chat_id="999") is True
        # 대상 미기록(레거시)은 진입부 권한검증에 위임 → True
        assert bot._recipient_ok({"chat_id": ""}, from_id="222", chat_id="222") is True


# ══════════════════════════════════════════════════════════════════════════════
# 3. 방어 — 만료 / 중복 클릭
# ══════════════════════════════════════════════════════════════════════════════
class TestDefenses:
    def test_expired_proposal_rejected(self, monkeypatch):
        """TTL 경과 제안 클릭 → 만료 처리, 등록 없음, 제안 제거."""
        rec = _TgRecorder()
        monkeypatch.setattr(bot, "_tg_post", rec)
        reg_calls = []
        monkeypatch.setattr(bot, "register_from_proposal",
                            lambda db, prop: reg_calls.append(prop))

        pid = _seed_proposal(age_sec=bot.PROPOSAL_TTL_SEC + 100)
        bot.handle_callback(_cb(f"sched:{pid}:y"))

        assert reg_calls == []
        assert pid not in bot._PROPOSALS
        assert any("만료" in e for e in rec.edits()) or any("만료" in a for a in rec.answers())

    def test_unknown_proposal_id_rejected(self, monkeypatch):
        """존재하지 않는 pid(재시작/GC 후) → '만료/처리됨' 응답, 등록 없음."""
        rec = _TgRecorder()
        monkeypatch.setattr(bot, "_tg_post", rec)
        reg_calls = []
        monkeypatch.setattr(bot, "register_from_proposal",
                            lambda db, prop: reg_calls.append(prop))

        bot.handle_callback(_cb("sched:ghostpid:y"))
        assert reg_calls == []
        assert any("만료" in a or "처리" in a for a in rec.answers())

    def test_double_click_is_harmless(self, monkeypatch):
        """[예] 두 번 연속 클릭 → 등록은 1회만, 두 번째는 무해(재등록 없음)."""
        rec = _TgRecorder()
        monkeypatch.setattr(bot, "_tg_post", rec)
        reg_calls = []
        monkeypatch.setattr(bot, "register_from_proposal",
                            lambda db, prop: reg_calls.append(prop) or
                            SimpleNamespace(id=99, expires_at=None))

        pid = _seed_proposal()
        bot.handle_callback(_cb(f"sched:{pid}:y"))   # 1차 → 등록 + 소비
        bot.handle_callback(_cb(f"sched:{pid}:y"))   # 2차 → 제안 없음, 무해

        assert len(reg_calls) == 1                    # 딱 1회 등록
        assert pid not in bot._PROPOSALS

    def test_processing_state_blocks_reentry(self, monkeypatch):
        """상태가 pending 이 아니면(예: processing 중) 재클릭 시 등록 없이 안내."""
        rec = _TgRecorder()
        monkeypatch.setattr(bot, "_tg_post", rec)
        reg_calls = []
        monkeypatch.setattr(bot, "register_from_proposal",
                            lambda db, prop: reg_calls.append(prop))

        pid = _seed_proposal(status="processing")
        bot.handle_callback(_cb(f"sched:{pid}:y"))

        assert reg_calls == []
        assert any("이미 처리" in a for a in rec.answers())


# ══════════════════════════════════════════════════════════════════════════════
# 3b. 배치 콜백(sbatch) — 인가/만료/취소 방어 동일 규약
# ══════════════════════════════════════════════════════════════════════════════
class TestBatchCallback:
    def _seed_batch(self, chat_id="999", status="pending", age_sec=0.0, pid="bpid"):
        bot._BATCH_PROPOSALS[pid] = {
            "items": [{"code": "005930", "name": "삼성전자", "asset": "stock", "suggested": {}},
                      {"code": "000660", "name": "SK하이닉스", "asset": "stock", "suggested": {}}],
            "user_id": 1, "instance_id": 1, "chat_id": chat_id,
            "created_ts": bot._now_ts() - age_sec, "status": status, "message_id": 10,
        }
        return pid

    def test_batch_yes_registers_all(self, monkeypatch):
        rec = _TgRecorder()
        monkeypatch.setattr(bot, "_tg_post", rec)
        monkeypatch.setattr(bot, "register_batch_from_proposal", lambda db, batch: {
            "registered": [{"id": 1, "code": "005930", "name": "삼성전자"},
                           {"id": 2, "code": "000660", "name": "SK하이닉스"}],
            "failed": [],
        })
        pid = self._seed_batch()
        bot.handle_callback(_cb(f"sbatch:{pid}:y"))
        assert pid not in bot._BATCH_PROPOSALS
        assert any("등록 완료" in e for e in rec.edits())

    # ── 한 건도 안 들어갔는데 "등록 완료" 라고 말하던 것 (§178) ──────────────
    #  이미지 배치의 항목은 `_asset_class_of` 로 항상 stock/crypto 가 된다.
    #  국내 선물·옵션(kr_futures)·해외주식 계좌로 배치를 받으면 자산군 정합
    #  검사에 **전부** 걸려 하나도 등록되지 않는다. 종전 문구는 그때도
    #  "✅ 0/2개 종목 전략매매 등록 완료" 였다.
    def test_batch_all_failed_does_not_say_done(self, monkeypatch):
        rec = _TgRecorder()
        monkeypatch.setattr(bot, "_tg_post", rec)
        err = "전략 자산군(stock)이 인스턴스 자산군(kr_futures)과 다릅니다. 해당 자산군 인스턴스가 필요합니다."
        monkeypatch.setattr(bot, "register_batch_from_proposal", lambda db, batch: {
            "registered": [],
            "failed": [{"code": "005930", "name": "삼성전자", "error": err},
                       {"code": "000660", "name": "SK하이닉스", "error": err}],
        })
        pid = self._seed_batch()
        bot.handle_callback(_cb(f"sbatch:{pid}:y"))
        body = rec.edits()[-1]
        assert "등록 완료" not in body, body
        assert "하나도 등록되지 않았습니다" in body
        assert err in body
        # 감시가 시작된 것처럼 말하지 않는다.
        assert "조건 자동 실행" not in body

    def test_batch_partial_is_not_a_plain_check(self, monkeypatch):
        rec = _TgRecorder()
        monkeypatch.setattr(bot, "_tg_post", rec)
        monkeypatch.setattr(bot, "register_batch_from_proposal", lambda db, batch: {
            "registered": [{"id": 1, "code": "005930", "name": "삼성전자"}],
            "failed": [{"code": "000660", "name": "SK하이닉스", "error": "종목코드 없음"}],
        })
        pid = self._seed_batch()
        bot.handle_callback(_cb(f"sbatch:{pid}:y"))
        body = rec.edits()[-1]
        assert body.startswith("⚠")
        assert "1/2개 종목" in body
        assert "제외 1개" in body


    def test_batch_no_cancels(self, monkeypatch):
        rec = _TgRecorder()
        monkeypatch.setattr(bot, "_tg_post", rec)
        called = []
        monkeypatch.setattr(bot, "register_batch_from_proposal",
                            lambda db, batch: called.append(batch))
        pid = self._seed_batch()
        bot.handle_callback(_cb(f"sbatch:{pid}:n"))
        assert called == []
        assert pid not in bot._BATCH_PROPOSALS
        assert any("취소" in e for e in rec.edits())

    def test_batch_expired_rejected(self, monkeypatch):
        rec = _TgRecorder()
        monkeypatch.setattr(bot, "_tg_post", rec)
        called = []
        monkeypatch.setattr(bot, "register_batch_from_proposal",
                            lambda db, batch: called.append(batch))
        pid = self._seed_batch(age_sec=bot.PROPOSAL_TTL_SEC + 100)
        bot.handle_callback(_cb(f"sbatch:{pid}:y"))
        assert called == []
        assert pid not in bot._BATCH_PROPOSALS

    def test_batch_unauthorized_rejected(self, monkeypatch):
        """비마스터·비링크 chat → 진입 인가 실패로 배치 등록 차단."""
        rec = _TgRecorder()
        monkeypatch.setattr(bot, "_tg_post", rec)
        called = []
        monkeypatch.setattr(bot, "register_batch_from_proposal",
                            lambda db, batch: called.append(batch))
        pid = self._seed_batch(chat_id="123")
        bot.handle_callback(_cb(f"sbatch:{pid}:y", from_id="123", chat_id="123"))
        assert called == []
        assert bot._BATCH_PROPOSALS[pid]["status"] == "pending"


class TestBatchResultText:
    """순수 함수 — 세 갈래를 문구로 못박는다."""

    def test_all_ok_keeps_previous_wording(self):
        toast, body = bot.batch_result_text(
            [{"name": "삼성전자"}, {"name": "SK하이닉스"}], [], 2)
        assert toast == "2개 등록 완료"
        assert body.startswith("✅ <b>2/2개 종목</b> 전략매매 <b>등록 완료</b> (pending_entry)")
        assert "· 등록: 삼성전자, SK하이닉스" in body
        assert "사용자 사전동의 조건 자동 실행" in body

    def test_none_ok_says_nothing_registered(self):
        toast, body = bot.batch_result_text(
            [], [{"name": "A", "error": "X"}, {"name": "B", "error": "X"}], 2)
        assert "등록 완료" not in toast and "등록 완료" not in body
        assert toast == "등록된 종목이 없습니다 (2개 제외)"
        assert "감시를 시작한 전략이 없습니다" in body

    def test_same_reason_printed_once(self):
        _, body = bot.batch_result_text(
            [], [{"name": "A", "error": "같은 사유"}, {"name": "B", "error": "같은 사유"}], 2)
        assert body.count("같은 사유") == 1
        assert "· 대상: A, B" in body

    def test_different_reasons_are_listed_per_item(self):
        _, body = bot.batch_result_text(
            [], [{"name": "A", "error": "사유1"}, {"name": "B", "error": "사유2"}], 2)
        assert "A(사유1)" in body and "B(사유2)" in body

    def test_single_failure_keeps_item_form(self):
        _, body = bot.batch_result_text([], [{"name": "A", "error": "사유1"}], 1)
        assert "A(사유1)" in body


class TestProposalTargetLines:
    """순수 함수 — 단건 제안이 «어느 계좌에» 등록되는지 말하는 규칙.

    ★누르기 전에 말한다★ 단건도 배치와 같은 `register_from_proposal` 을 타고
    자산군 정합 검사에 걸리면 등록되지 않는다. 제안 항목은 항상 stock|crypto 로
    해석되므로(`_asset_class_of`) 선물·옵션·해외주식 계좌면 실패가 정상 동작이다.
    """

    KR = {"code": "005930", "name": "삼성전자", "asset": "stock"}
    COIN = {"code": "KRW-BTC", "name": "비트코인", "asset": "coin"}

    def test_names_the_account(self):
        lines = bot.proposal_target_lines(self.KR, "메인계좌", "stock", False)
        assert lines[0] == "· 대상 계좌: <b>메인계좌</b> · 국내주식"
        assert len(lines) == 1  # 맞는 계좌엔 경고를 붙이지 않는다

    def test_mock_account_is_said_so(self):
        lines = bot.proposal_target_lines(self.KR, "연습", "stock", True)
        assert "모의투자" in lines[0]

    def test_unknown_account_is_not_invented(self):
        lines = bot.proposal_target_lines(self.KR, None, None, None)
        assert len(lines) == 1
        assert "아직 정해지지 않았습니다" in lines[0]
        assert "계좌: <b></b>" not in lines[0]

    def test_futures_account_warns_before_the_click(self):
        lines = bot.proposal_target_lines(self.KR, "선물계좌", "kr_futures", False)
        assert "국내 선물" in lines[0]
        assert "등록되지 않습니다" in lines[1]
        assert "국내주식" in lines[1]  # 무엇이 필요한지 적는다

    def test_coin_item_on_stock_account_is_blocked(self):
        lines = bot.proposal_target_lines(self.COIN, "메인계좌", "stock", False)
        assert "등록되지 않습니다" in lines[1]
        assert "코인 KR" in lines[1]

    def test_account_without_asset_class_is_not_called_blocked(self):
        """계좌 자산군이 비면 백엔드 정합 검사가 건너뛴다 — 막힌다고 말하면 거짓이다."""
        lines = bot.proposal_target_lines(self.KR, "이름만있는계좌", "", None)
        assert len(lines) == 1
        assert "등록되지 않습니다" not in lines[0]

    def test_unknown_asset_class_is_printed_as_is(self):
        lines = bot.proposal_target_lines(self.KR, "새계좌", "someday_class", False)
        assert "someday_class" in lines[0]
        assert "등록되지 않습니다" in lines[1]

    def test_batch_and_single_call_the_account_the_same(self):
        """텔레그램이 같은 계좌를 두 가지로 부르면 고객은 같은 것인지 알 수 없다."""
        assert (bot.proposal_target_lines(self.KR, "메인계좌", "stock", True)[0]
                == bot.batch_target_lines([self.KR], "메인계좌", "stock", True)[0])


class TestProposalTextWithTarget:
    """`_fmt_proposal_text` — target 이 없으면 종전 문구와 한 글자도 다르지 않다."""

    ITEM = {"code": "005930", "name": "삼성전자", "asset": "stock", "suggested": {}}

    def test_without_target_is_unchanged(self):
        text = bot._fmt_proposal_text(self.ITEM)
        assert "대상 계좌" not in text

    def test_target_line_sits_above_the_question(self):
        text = bot._fmt_proposal_text(
            self.ITEM, bot.proposal_target_lines(self.ITEM, "선물계좌", "kr_futures", False))
        assert text.index("대상 계좌: <b>선물계좌</b>") < text.index("등록하시겠습니까?")
        assert text.index("등록되지 않습니다") < text.index("등록하시겠습니까?")
        assert "삼성전자" in text


class TestProposalSendNamesTheAccount:
    """발송 경로 배선 — 실제로 나가는 단건 본문에 계좌 줄이 실리는지."""

    class _Row:
        def __init__(self, name, ac, mock):
            self.id, self.name, self.asset_class, self.is_mock = 1, name, ac, mock

    class _Sess:
        def __init__(self, row):
            self._row = row

        def query(self, *a, **k):
            return self

        def filter(self, *a, **k):
            return self

        def first(self):
            return self._row

        def close(self):
            pass

    ITEMS = [{"code": "005930", "name": "삼성전자", "asset": "stock", "suggested": {}}]

    def _send(self, monkeypatch, row):
        rec = _TgRecorder()
        monkeypatch.setattr(bot, "_tg_post", rec)
        monkeypatch.setattr(bot, "SessionLocal", lambda: self._Sess(row))
        out = bot.send_strategy_proposal(1, self.ITEMS, chat_id="999", instance_id=1)
        assert out["sent"] == 1
        return [p.get("text", "") for m, p in rec.calls if m == "sendMessage"][0]

    def test_sent_text_names_the_account(self, monkeypatch):
        text = self._send(monkeypatch, self._Row("메인계좌", "stock", False))
        assert "대상 계좌: <b>메인계좌</b> · 국내주식" in text
        assert "등록되지 않습니다" not in text

    def test_futures_account_is_warned_before_the_click(self, monkeypatch):
        text = self._send(monkeypatch, self._Row("선물계좌", "kr_futures", False))
        assert "대상 계좌: <b>선물계좌</b> · 국내 선물" in text
        assert "등록되지 않습니다" in text

    def test_account_row_missing_does_not_block_sending(self, monkeypatch):
        """계좌를 못 읽어도 발송은 막지 않는다 — 대신 이름을 지어내지 않는다."""
        text = self._send(monkeypatch, None)
        assert "아직 정해지지 않았습니다" in text
        assert "삼성전자" in text


class TestBatchTargetLines:
    """순수 함수 — 배치 확인 메시지가 «어느 계좌에» 등록되는지 말하는 규칙.

    ★누르기 전에 말한다★ 배치 항목은 항상 stock|crypto 로 해석되므로
    (`_asset_class_of`), 국내 선물·옵션·해외주식 계좌로 받은 배치는
    자산군 정합 검사에 전부 걸려 한 건도 등록되지 않는다.
    """

    KR = [{"code": "005930", "name": "삼성전자", "asset": "stock"},
          {"code": "000660", "name": "SK하이닉스", "asset": "stock"}]
    COIN = [{"code": "KRW-BTC", "name": "비트코인", "asset": "coin"}]

    def test_names_the_account(self):
        lines = bot.batch_target_lines(self.KR, "메인계좌", "stock", False)
        assert lines[0] == "· 대상 계좌: <b>메인계좌</b> · 국내주식"
        assert len(lines) == 1  # 맞는 계좌엔 경고를 붙이지 않는다

    def test_mock_account_is_said_so(self):
        lines = bot.batch_target_lines(self.KR, "연습", "stock", True)
        assert "모의투자" in lines[0]

    def test_unknown_account_is_not_invented(self):
        lines = bot.batch_target_lines(self.KR, None, None, None)
        assert len(lines) == 1
        assert "아직 정해지지 않았습니다" in lines[0]
        assert "계좌: <b></b>" not in lines[0]

    def test_futures_account_warns_nothing_will_register(self):
        lines = bot.batch_target_lines(self.KR, "선물계좌", "kr_futures", False)
        assert "국내 선물" in lines[0]
        assert "한 건도 등록되지 않습니다" in lines[1]
        assert "국내주식" in lines[1]  # 무엇이 필요한지 적는다

    def test_us_stock_account_also_blocked(self):
        lines = bot.batch_target_lines(self.KR, "해외", "us_stock", False)
        assert "한 건도 등록되지 않습니다" in lines[1]

    def test_partial_mismatch_counts_the_blocked_ones(self):
        lines = bot.batch_target_lines(self.KR + self.COIN, "메인", "stock", False)
        assert "한 건도" not in "".join(lines)
        assert "<b>1개</b>는 등록되지 않습니다" in lines[1]
        assert "비트코인" in lines[1]

    def test_account_without_asset_class_is_not_called_blocked(self):
        """계좌 자산군이 비면 백엔드 정합 검사가 건너뛴다 — 막힌다고 말하면 거짓이다."""
        lines = bot.batch_target_lines(self.KR, "이름만있는계좌", "", None)
        assert len(lines) == 1
        assert "등록되지 않습니다" not in lines[0]

    def test_unknown_asset_class_is_printed_as_is(self):
        lines = bot.batch_target_lines(self.KR, "새계좌", "someday_class", False)
        assert "someday_class" in lines[0]


class TestBatchTextWithTarget:
    """`_fmt_batch_text` — target 이 없으면 종전 문구와 한 글자도 다르지 않다."""

    ITEMS = [{"code": "005930", "name": "삼성전자", "asset": "stock", "suggested": {}}]

    def test_without_target_is_unchanged(self):
        text = bot._fmt_batch_text(self.ITEMS)
        head, _, rest = text.partition(chr(10))
        assert head == "🤖 <b>AI 전략종목 1개 인식</b> — 전부 등록하시겠습니까?"
        assert rest.startswith(chr(10) + "• ")  # 계좌 줄이 없으면 곧바로 종목 목록

    def test_target_lines_sit_under_the_header(self):
        text = bot._fmt_batch_text(
            self.ITEMS, bot.batch_target_lines(self.ITEMS, "선물계좌", "kr_futures", False))
        head, second = text.split(chr(10))[0], text.split(chr(10))[1]
        assert "전부 등록하시겠습니까?" in head
        assert "대상 계좌: <b>선물계좌</b>" in second
        assert "한 건도 등록되지 않습니다" in text
        assert "• <b>삼성전자</b>" in text


class TestBatchSendNamesTheAccount:
    """발송 경로 배선 — 실제로 나가는 본문에 계좌 줄이 실리는지."""

    class _Row:
        def __init__(self, name, ac, mock):
            self.id, self.name, self.asset_class, self.is_mock = 1, name, ac, mock

    class _Sess:
        def __init__(self, row):
            self._row = row

        def query(self, *a, **k):
            return self

        def filter(self, *a, **k):
            return self

        def first(self):
            return self._row

        def close(self):
            pass

    ITEMS = [{"code": "005930", "name": "삼성전자", "asset": "stock", "suggested": {}}]

    def _send(self, monkeypatch, row):
        rec = _TgRecorder()
        monkeypatch.setattr(bot, "_tg_post", rec)
        monkeypatch.setattr(bot, "SessionLocal", lambda: self._Sess(row))
        out = bot.send_strategy_batch_proposal(1, self.ITEMS, chat_id="999", instance_id=1)
        assert out["ok"] is True
        return [p.get("text", "") for m, p in rec.calls if m == "sendMessage"][0]

    def test_sent_text_names_the_account(self, monkeypatch):
        text = self._send(monkeypatch, self._Row("메인계좌", "stock", False))
        assert "대상 계좌: <b>메인계좌</b> · 국내주식" in text
        assert "한 건도 등록되지 않습니다" not in text

    def test_futures_account_is_warned_before_the_click(self, monkeypatch):
        text = self._send(monkeypatch, self._Row("선물계좌", "kr_futures", False))
        assert "대상 계좌: <b>선물계좌</b> · 국내 선물" in text
        assert "한 건도 등록되지 않습니다" in text

    def test_account_row_missing_does_not_block_sending(self, monkeypatch):
        """계좌를 못 읽어도 발송은 막지 않는다 — 대신 이름을 지어내지 않는다."""
        text = self._send(monkeypatch, None)
        assert "아직 정해지지 않았습니다" in text
        assert "• <b>삼성전자</b>" in text


# ══════════════════════════════════════════════════════════════════════════════
# 4. telegram_link — 6자리 코드 발급/검증/만료/1회용
# ══════════════════════════════════════════════════════════════════════════════
class _LinkFakeSession:
    """consume_link_code 용 최소 세션 — first()=user, all()=[] (chat 중복 없음)."""
    def __init__(self, user):
        self._user = user
        self.committed = False

    def query(self, *a, **k):
        return self

    def filter(self, *a, **k):
        return self

    def first(self):
        return self._user

    def all(self):
        return []

    def commit(self):
        self.committed = True


class TestTelegramLink:
    @pytest.fixture(autouse=True)
    def _reset_codes(self):
        with link._LOCK:
            link._CODES.clear()
            link._USER_ACTIVE.clear()
        yield
        with link._LOCK:
            link._CODES.clear()
            link._USER_ACTIVE.clear()

    def test_issue_returns_6digit_code(self):
        code, ttl = link.issue_link_code(1)
        assert code.isdigit() and len(code) == 6
        assert ttl == link.LINK_CODE_TTL_SEC
        assert int(code) >= link._CODE_MIN

    def test_reissue_invalidates_previous(self):
        """재발급 시 이전 코드 폐기(사용자별 활성 1개)."""
        code1, _ = link.issue_link_code(1)
        code2, _ = link.issue_link_code(1)
        assert code1 != code2 or code1 not in link._CODES  # 이전 코드 소멸
        assert code1 not in link._CODES
        assert link._CODES.get(code2) is not None

    def test_consume_valid_links_chat(self):
        """유효 코드 → chat_id 연결, User 반환, commit."""
        code, _ = link.issue_link_code(42)
        user = SimpleNamespace(id=42, is_active=True, telegram_chat_id=None,
                               full_name="홍길동", username="hong")
        db = _LinkFakeSession(user)
        result = link.consume_link_code(db, code, "chat-777")
        assert result is user
        assert user.telegram_chat_id == "chat-777"
        assert db.committed is True

    def test_consume_invalid_code_returns_none(self):
        db = _LinkFakeSession(SimpleNamespace(id=1, is_active=True, telegram_chat_id=None))
        assert link.consume_link_code(db, "000000", "chat-1") is None
        assert db.committed is False

    def test_consume_is_one_time(self):
        """1회용 — 같은 코드 두 번째 소비는 실패."""
        code, _ = link.issue_link_code(5)
        user = SimpleNamespace(id=5, is_active=True, telegram_chat_id=None,
                               full_name=None, username="u5")
        db1 = _LinkFakeSession(user)
        assert link.consume_link_code(db1, code, "chat-5") is user
        db2 = _LinkFakeSession(user)
        assert link.consume_link_code(db2, code, "chat-5") is None  # 재사용 불가

    def test_consume_expired_code_returns_none(self):
        """TTL 경과 코드 → 무효(만료). created_ts 를 과거로 밀어 검증."""
        code, _ = link.issue_link_code(9)
        with link._LOCK:
            link._CODES[code].created_ts = link._now() - link.LINK_CODE_TTL_SEC - 10
        db = _LinkFakeSession(SimpleNamespace(id=9, is_active=True, telegram_chat_id=None))
        assert link.consume_link_code(db, code, "chat-9") is None

    def test_consume_empty_inputs(self):
        db = _LinkFakeSession(None)
        assert link.consume_link_code(db, "", "chat") is None
        assert link.consume_link_code(db, "123456", "") is None


# ══════════════════════════════════════════════════════════════════════════════
# 8. [예] 의 «결과» 문구 — 실패했을 때 고객이 읽을 수 있는 말이 뜨는가
#
# ★고친 것★ 종전엔 `str(exc)` 를 그대로 텔레그램에 실었다. 등록 경로가 스스로 낸
# 한국어 안내문은 괜찮았지만, DB·네트워크 예외는 개발자 문장이 그대로 고객
# 채팅방으로 나갔다. 게다가 그 문장은 보통 200자를 넘고 `<`/`&` 를 품어
#   · answerCallbackQuery(text 200자 상한) → 400 → 팝업이 «아예» 안 뜨고
#   · editMessageText(parse_mode=HTML) → 400(can't parse entities) → 메시지가
#     한 글자도 안 바뀐다
# 즉 고객은 [예] 를 눌러도 **아무 일도 일어나지 않는 화면**을 봤다.
# ══════════════════════════════════════════════════════════════════════════════

#: 실제 DB 장애가 내는 모양(psycopg2 원문 형태) — 길고, `<` 를 품는다.
_DB_ERROR_TEXT = (
    "(psycopg2.OperationalError) server closed the connection unexpectedly\n"
    "[SQL: INSERT INTO scheduled_strategies (user_id, instance_id, asset_class, symbol) "
    "VALUES (%(user_id)s, %(instance_id)s, %(asset_class)s, %(symbol)s)]\n"
    "[parameters: {'user_id': 1, 'instance_id': 1, 'asset_class': 'stock'}]\n"
    "(Background on this error at: <https://sqlalche.me/e/20/e3q8>)"
)


class TestRegistrationFailureMessage:
    """순수 함수 — 무엇을 고객 말로 보고, 무엇을 개발자 말로 볼지 못박는다."""

    def test_our_own_notice_passes_through(self):
        exc = bot.ProposalRegisterError("등록할 활성 인스턴스가 없습니다 (인스턴스를 먼저 생성/기동하세요).")
        assert bot.registration_failure_message(exc) == str(exc)

    def test_db_error_becomes_customer_sentence(self):
        """★핵심 회귀★ SQL·파라미터·라이브러리 이름이 한 글자도 나가면 안 된다."""
        msg = bot.registration_failure_message(RuntimeError(_DB_ERROR_TEXT))
        assert msg == bot.GENERIC_REGISTER_FAILURE
        for leak in ("psycopg2", "INSERT INTO", "parameters", "sqlalche"):
            assert leak not in msg

    def test_incidental_value_error_is_not_treated_as_a_notice(self):
        """`float('abc')` 도 ValueError 다 — 종류로 가르되 «우리 문장»만 통과시킨다."""
        try:
            float("abc")
        except ValueError as exc:
            msg = bot.registration_failure_message(exc)
        assert msg == bot.GENERIC_REGISTER_FAILURE
        assert "could not convert" not in msg

    def test_empty_notice_falls_back(self):
        assert bot.registration_failure_message(bot.ProposalRegisterError("  ")) == \
            bot.GENERIC_REGISTER_FAILURE

    def test_generic_sentence_tells_what_to_do_and_does_not_fake_success(self):
        assert "등록하지 못했습니다" in bot.GENERIC_REGISTER_FAILURE
        assert "다시 눌러" in bot.GENERIC_REGISTER_FAILURE
        assert "완료" not in bot.GENERIC_REGISTER_FAILURE


class TestToastAndEscaping:
    def test_toast_is_clamped_to_telegram_limit(self):
        out = bot._clamp_toast("가" * 500)
        assert len(out) <= bot.TOAST_MAX_LEN

    def test_short_toast_is_untouched(self):
        assert bot._clamp_toast("등록 실패: 인스턴스를 찾을 수 없습니다.") == \
            "등록 실패: 인스턴스를 찾을 수 없습니다."

    def test_esc_protects_html_parse(self):
        assert bot._esc("A&B <b>x</b>") == "A&amp;B &lt;b&gt;x&lt;/b&gt;"

    def test_esc_leaves_normal_names_alone(self):
        assert bot._esc("삼성전자") == "삼성전자"


class TestYesFailureIsReadable:
    """콜백 배선까지 — 고객 채팅방에 실제로 실리는 본문을 본다."""

    def _run_with(self, monkeypatch, exc):
        rec = _TgRecorder()
        monkeypatch.setattr(bot, "_tg_post", rec)

        def _boom(db, prop):
            raise exc

        monkeypatch.setattr(bot, "register_from_proposal", _boom)
        pid = _seed_proposal()
        bot.handle_callback(_cb(f"sched:{pid}:y"))
        return rec, pid

    def test_db_error_does_not_reach_the_customer(self, monkeypatch):
        rec, pid = self._run_with(monkeypatch, RuntimeError(_DB_ERROR_TEXT))
        body = "\n".join(rec.edits())
        toast = "\n".join(rec.answers())
        assert "psycopg2" not in body and "INSERT INTO" not in body
        assert "psycopg2" not in toast and "INSERT INTO" not in toast
        assert bot.GENERIC_REGISTER_FAILURE in body
        # 팝업·본문 둘 다 텔레그램이 받아 줄 수 있는 모양이어야 한다.
        for _m, p in rec.calls:
            if _m == "answerCallbackQuery":
                assert len(p["text"]) <= bot.TOAST_MAX_LEN
        assert "<https://" not in body
        assert bot._PROPOSALS[pid]["status"] == "pending"   # 재시도는 그대로 허용

    def test_our_notice_still_reaches_the_customer(self, monkeypatch):
        rec, _ = self._run_with(
            monkeypatch,
            bot.ProposalRegisterError("국내주식 종목인데 계좌는 국내 선물입니다. 국내주식 계좌에서 다시 받아 주세요."),
        )
        body = "\n".join(rec.edits())
        assert "국내주식 계좌에서 다시 받아 주세요" in body
        assert bot.GENERIC_REGISTER_FAILURE not in body

    def test_item_name_cannot_break_the_message(self, monkeypatch):
        """OCR 종목명은 우리가 고른 글자가 아니다 — `<` 가 섞여도 본문이 살아야 한다."""
        rec = _TgRecorder()
        monkeypatch.setattr(bot, "_tg_post", rec)
        monkeypatch.setattr(bot, "register_from_proposal",
                            lambda db, prop: SimpleNamespace(id=7, expires_at=None))
        pid = _seed_proposal()
        bot._PROPOSALS[pid]["item"]["name"] = "A&B <타이거> ETF"
        bot.handle_callback(_cb(f"sched:{pid}:y"))
        body = "\n".join(rec.edits())
        assert "&lt;타이거&gt;" in body and "A&amp;B" in body
        assert "<타이거>" not in body


class TestBatchFailureReason:
    """배치 결과 문구도 같은 규칙을 쓴다 — 항목별 사유가 개발자 말이면 안 된다."""

    def test_item_failure_reason_is_customer_language(self, monkeypatch):
        monkeypatch.setattr(bot, "register_from_proposal",
                            lambda db, single: (_ for _ in ()).throw(RuntimeError(_DB_ERROR_TEXT)))
        res = bot.register_batch_from_proposal(
            _FakeSession(), {"items": [{"code": "005930", "name": "삼성전자"}],
                             "user_id": 1, "instance_id": 1, "chat_id": "999"})
        assert res["registered"] == []
        assert res["failed"][0]["error"] == bot.GENERIC_REGISTER_FAILURE

    def test_result_body_escapes_names_and_reasons(self):
        _, body = bot.batch_result_text(
            [], [{"name": "A&B", "error": "사유 <x>"}], 1)
        assert "A&amp;B(사유 &lt;x&gt;)" in body


class TestAssetMismatchNoticeIsInKorean:
    """자산군이 안 맞아 등록되지 않을 때, 고객이 «자기 계좌 이름»으로 읽어야 한다.

    종전엔 `stock`·`kr_futures` 같은 내부 코드를 그대로 실어 보냈다.
    """

    class _Sess:
        def __init__(self, inst):
            self._inst = inst

        def query(self, *_a, **_k):
            return self

        def filter(self, *_a, **_k):
            return self

        def first(self):
            return self._inst

        def close(self):
            pass

    def test_internal_codes_are_not_shown(self):
        inst = SimpleNamespace(id=1, user_id=1, asset_class="kr_futures")
        prop = {
            "item": {"code": "005930", "name": "삼성전자", "asset": "stock", "suggested": {}},
            "user_id": 1, "instance_id": 1, "chat_id": "999",
        }
        with pytest.raises(bot.ProposalRegisterError) as ei:
            bot.register_from_proposal(self._Sess(inst), prop)
        msg = str(ei.value)
        assert "국내주식" in msg and "국내 선물" in msg
        assert "stock" not in msg and "kr_futures" not in msg
        # 고객이 «무엇을 하면 되는지» 까지 말한다.
        assert "다시 받아 주세요" in msg


class TestSendTimeEscaping:
    """★발송 시점★ 문구도 HTML 이스케이프한다 — 여기가 막히면 «제안 자체»가 안 간다.

    결과 메시지(`ea52a97b9`)는 막았지만 보내는 쪽은 그대로였다. 종목명(OCR)·근거·
    계좌 이름(고객이 직접 지은 글자)에 `<`·`&` 가 섞이면 텔레그램이
    400(can't parse entities)을 내고 `_tg_post` 는 로그만 남긴다 —
    고객은 제안이 온 줄도 모른다.
    """

    BAD = {
        "code": "005930",
        "name": "A&B <타이거> ETF",
        "asset": "stock",
        "reason": "저항 <돌파> & 거래량",
        "suggested": {},
    }

    def test_single_proposal_text_escapes_name_and_reason(self):
        text = bot._fmt_proposal_text(self.BAD)
        assert "&lt;타이거&gt;" in text and "A&amp;B" in text
        assert "&lt;돌파&gt;" in text
        assert "<타이거>" not in text and "<돌파>" not in text
        # 우리가 쓴 태그는 그대로 살아 있어야 한다(굵게가 사라지면 안 된다).
        assert "<b>AI 포착</b>" in text

    def test_batch_text_escapes_name(self):
        text = bot._fmt_batch_text([self.BAD])
        assert "&lt;타이거&gt;" in text and "A&amp;B" in text
        assert "<타이거>" not in text
        assert "<code>005930</code>" in text

    def test_account_name_is_escaped(self):
        """계좌 이름은 고객이 직접 지은 글자다 — 우리가 고른 문장이 아니다."""
        lines = bot.proposal_target_lines(self.BAD, "A&B <메인> 계좌", "stock", False)
        assert "A&amp;B &lt;메인&gt; 계좌" in lines[0]
        assert "<메인>" not in lines[0]

    def test_blocked_item_names_are_escaped(self):
        # 코인 계좌 + (주식 1 · 코인 1) → 주식 한 건만 막혀 «이름이 열거되는» 갈래로 간다.
        lines = bot.batch_target_lines(
            [self.BAD, {"code": "BTC", "name": "비트코인", "asset": "crypto", "suggested": {}}],
            "코인계좌", "crypto", False,
        )
        joined = "\n".join(lines)
        assert "&lt;타이거&gt;" in joined and "<타이거>" not in joined

    def test_normal_item_text_is_unchanged(self):
        """이스케이프가 «평범한 문구»를 한 글자도 바꾸지 않는다.

        값이 없으면 종전대로 `None` 이 찍힌다 — 이스케이프가 빈칸으로 만들지 않는다.
        """
        item = {"code": "005930", "name": "삼성전자", "asset": "stock",
                "suggested": {"drop_pct": 3, "tiers": 2, "multiplier": 1.5,
                              "take_profit_pct": 5, "stop_loss_pct": 2}}
        text = bot._fmt_proposal_text(item)
        assert "<b>삼성전자</b> <code>005930</code>" in text
        assert "· 하락 -3% · 2차 · 1.5배" in text
        assert "· 목표 +5% / 손절 -2%" in text
        empty = bot._fmt_proposal_text({"code": "005930", "name": "삼성전자", "suggested": {}})
        assert "· 하락 -None% · None차 · None배" in empty

    def test_sent_message_body_survives_a_hostile_name(self, monkeypatch):
        """발송 배선까지 — 실제로 텔레그램에 나가는 본문에 날 `<` 가 없어야 한다."""

        class _Sess:
            def query(self, *a, **k):
                return self

            def filter(self, *a, **k):
                return self

            def first(self):
                return SimpleNamespace(id=1, name="A&B <메인> 계좌",
                                       asset_class="stock", is_mock=False)

            def close(self):
                pass

        rec = _TgRecorder()
        monkeypatch.setattr(bot, "_tg_post", rec)
        monkeypatch.setattr(bot, "SessionLocal", lambda: _Sess())

        out = bot.send_strategy_proposal(1, [self.BAD], chat_id="999", instance_id=1)
        assert out["sent"] == 1
        batch = bot.send_strategy_batch_proposal(1, [self.BAD], chat_id="999", instance_id=1)
        assert batch["ok"] is True

        bodies = [p.get("text", "") for m, p in rec.calls if m == "sendMessage"]
        assert len(bodies) == 2
        for body in bodies:
            assert "<타이거>" not in body and "<메인>" not in body
            assert "&lt;타이거&gt;" in body and "&lt;메인&gt;" in body

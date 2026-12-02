"""D15 — 종목 이미지 배치 제안 → 다수 고객 브로드캐스트 발송(dry-run) 테스트.

검증 목표:
  1) resolve_recipients — 링크된 chat_id 로만 대상 선택(전체/세그먼트/특정 사용자),
     비링크(미연결) 사용자는 제외하고 정직 집계(§178).
  2) send_strategy_batch_broadcast — 1회 업로드 → 다수 대상 배치 발송 → 결과 집계.
  3) dry_run — 실제 텔레그램 발송 없이 경로/대상만 검증(발송 성공 위조 금지).
  4) 엔드포인트 POST /api/ai/image-propose — 대상선택 + dry_run 브로드캐스트 경로.

★ 이 테스트는 실제 텔레그램을 호출하지 않는다(dry-run / mock 만 사용).★
"""
from __future__ import annotations

from types import SimpleNamespace

import pytest

from app.services import strategy_proposal_bot as bot


# ── 간단한 Fake DB (query().filter()/.join()/.distinct().all()) ────────────────
class _FakeQuery:
    def __init__(self, users):
        self._users = users

    def filter(self, *a, **k):
        return self

    def join(self, *a, **k):
        return self

    def distinct(self, *a, **k):
        return self

    def order_by(self, *a, **k):
        return self

    def all(self):
        return list(self._users)


class _FakeSession:
    def __init__(self, users):
        self._users = users

    def query(self, *a, **k):
        return _FakeQuery(self._users)

    def close(self):
        pass


def _u(uid, chat, username=None, active=True):
    return SimpleNamespace(
        id=uid, telegram_chat_id=chat, username=username or f"user{uid}", is_active=active
    )


ITEMS = [
    {"code": "005930", "name": "삼성전자", "asset": "stock",
     "suggested": {"drop_pct": 5.0, "tiers": 3, "multiplier": 1.0,
                   "take_profit_pct": 5.0, "stop_loss_pct": 7.0}},
    {"code": "000660", "name": "SK하이닉스", "asset": "stock",
     "suggested": {"drop_pct": 4.0, "tiers": 2, "multiplier": 1.5,
                   "take_profit_pct": 6.0, "stop_loss_pct": 8.0}},
]


# ══════════════════════════════════════════════════════════════════════════════
# 1. resolve_recipients
# ══════════════════════════════════════════════════════════════════════════════
class TestResolveRecipients:
    def test_all_includes_only_linked(self):
        """전체 대상: 연결된 chat_id 만 포함, 비링크는 unlinked_count 로 집계."""
        db = _FakeSession([
            _u(1, "111"), _u(2, None), _u(3, "333"), _u(4, ""),
        ])
        res = bot.resolve_recipients(db, target="all")
        chats = {r["chat_id"] for r in res["recipients"]}
        assert chats == {"111", "333"}
        assert res["unlinked_count"] == 2  # user2(None) + user4("")

    def test_all_dedupes_same_chat(self):
        """동일 chat_id 중복 시 1회만 발송 대상."""
        db = _FakeSession([_u(1, "111"), _u(2, "111")])
        res = bot.resolve_recipients(db, target="all")
        assert len(res["recipients"]) == 1

    def test_users_reports_missing_and_unlinked(self):
        """특정 사용자: 미연결/미존재 요청 id 는 requested_missing 로 정직 표기."""
        # DB 에는 1(연결), 2(미연결)만 존재. 요청은 1,2,99.
        db = _FakeSession([_u(1, "111"), _u(2, None)])
        res = bot.resolve_recipients(db, target="users", user_ids=[1, 2, 99])
        assert [r["user_id"] for r in res["recipients"]] == [1]
        assert 2 in res["requested_missing"]   # 미연결
        assert 99 in res["requested_missing"]  # 미존재

    def test_users_empty_when_no_ids(self):
        db = _FakeSession([_u(1, "111")])
        res = bot.resolve_recipients(db, target="users", user_ids=[])
        assert res["recipients"] == []

    def test_segment_requires_segment_value(self):
        db = _FakeSession([_u(1, "111")])
        res = bot.resolve_recipients(db, target="segment", segment=None)
        assert res["recipients"] == []

    def test_segment_returns_linked(self):
        # Fake 는 필터를 무시하고 준 유저를 그대로 반환 → 로직상 링크만 통과.
        db = _FakeSession([_u(1, "111"), _u(2, None)])
        res = bot.resolve_recipients(db, target="segment", segment="vip")
        assert [r["chat_id"] for r in res["recipients"]] == ["111"]
        assert res["unlinked_count"] == 1

    def test_master_needs_no_db(self, monkeypatch):
        monkeypatch.setenv("TELEGRAM_ALERT_CHAT_ID", "545308521")
        res = bot.resolve_recipients(None, target="master")
        assert len(res["recipients"]) == 1
        assert res["recipients"][0]["chat_id"] == "545308521"


# ══════════════════════════════════════════════════════════════════════════════
# 2. send_strategy_batch_broadcast — 집계 + dry-run
# ══════════════════════════════════════════════════════════════════════════════
class TestBroadcast:
    def _patch_session(self, monkeypatch):
        monkeypatch.setattr(bot, "SessionLocal", lambda: _FakeSession([]))

    def test_dry_run_does_not_send(self, monkeypatch):
        """dry_run: 실제 발송 함수 미호출, planned 만 집계, sent/failed=0(위조 금지)."""
        self._patch_session(monkeypatch)
        monkeypatch.setattr(bot, "resolve_recipients", lambda *a, **k: {
            "target": "all",
            "recipients": [
                {"user_id": 1, "chat_id": "111", "username": "a"},
                {"user_id": 2, "chat_id": "222", "username": "b"},
            ],
            "unlinked_count": 3, "requested_missing": [],
        })
        called = {"n": 0}

        def _boom(*a, **k):
            called["n"] += 1
            raise AssertionError("dry_run 에서 실발송이 호출되면 안 됨")

        monkeypatch.setattr(bot, "send_strategy_batch_proposal", _boom)

        res = bot.send_strategy_batch_broadcast(ITEMS, target="all", dry_run=True)
        assert called["n"] == 0
        assert res["ok"] is True
        assert res["dry_run"] is True
        assert res["planned"] == 2
        assert res["sent"] == 0 and res["failed"] == 0
        assert res["recipients_total"] == 2
        assert res["unlinked_excluded"] == 3
        assert all(r.get("would_send") for r in res["results"])

    def test_real_send_aggregates_success_and_failure(self, monkeypatch):
        """실발송(mock): 수신자별 성공/실패를 정직하게 집계."""
        self._patch_session(monkeypatch)
        monkeypatch.setattr(bot, "resolve_recipients", lambda *a, **k: {
            "target": "all",
            "recipients": [
                {"user_id": 1, "chat_id": "111", "username": "a"},
                {"user_id": 2, "chat_id": "222", "username": "b"},
                {"user_id": 3, "chat_id": "333", "username": "c"},
            ],
            "unlinked_count": 0, "requested_missing": [],
        })

        def _fake_send(user_id, items, chat_id, instance_id=None, **_):
            if chat_id == "333":
                return {"ok": False, "reason": "텔레그램 발송 실패(토큰/네트워크)"}
            return {"ok": True, "proposal_id": f"pid-{chat_id}", "count": len(items)}

        monkeypatch.setattr(bot, "send_strategy_batch_proposal", _fake_send)

        res = bot.send_strategy_batch_broadcast(ITEMS, target="all", dry_run=False)
        assert res["ok"] is True
        assert res["dry_run"] is False
        assert res["sent"] == 2
        assert res["failed"] == 1
        oks = {r["chat_id"]: r["ok"] for r in res["results"]}
        assert oks == {"111": True, "222": True, "333": False}

    def test_no_recipients_honest_empty(self, monkeypatch):
        """대상 0명: 정직한 빈 상태(ok True, sent 0, reason 명시)."""
        self._patch_session(monkeypatch)
        monkeypatch.setattr(bot, "resolve_recipients", lambda *a, **k: {
            "target": "all", "recipients": [],
            "unlinked_count": 0, "requested_missing": [],
        })
        called = {"n": 0}
        monkeypatch.setattr(
            bot, "send_strategy_batch_proposal",
            lambda *a, **k: called.__setitem__("n", called["n"] + 1) or {"ok": True},
        )
        res = bot.send_strategy_batch_broadcast(ITEMS, target="all")
        assert called["n"] == 0
        assert res["ok"] is True
        assert res["recipients_total"] == 0
        assert res["sent"] == 0
        assert "reason" in res

    def test_empty_items_rejected(self, monkeypatch):
        self._patch_session(monkeypatch)
        res = bot.send_strategy_batch_broadcast([], target="all")
        assert res["ok"] is False
        assert res["recipients_total"] == 0


# ══════════════════════════════════════════════════════════════════════════════
# 3. 엔드포인트 POST /api/ai/image-propose — 대상선택 + dry_run 브로드캐스트
# ══════════════════════════════════════════════════════════════════════════════
class TestImageProposeEndpoint:
    @pytest.fixture
    def client(self):
        from fastapi.testclient import TestClient
        from main import app
        return TestClient(app, raise_server_exceptions=True)

    def test_symbols_broadcast_dry_run(self, client, monkeypatch):
        """텍스트 폴백 + 브로드캐스트 dry_run — 실발송 없이 대상/집계 반환."""
        from app.ai import stock_matcher, signal_scanner
        from app.services import strategy_proposal_bot as _bot

        monkeypatch.setattr(stock_matcher, "clean_name_candidates", lambda lines: lines)
        monkeypatch.setattr(
            stock_matcher, "match_names",
            lambda names: (
                [{"code": "005930", "name": "삼성전자", "query": "삼성전자"}],
                ["없는종목"],
            ),
        )
        monkeypatch.setattr(stock_matcher, "index_source", lambda: "test-index")
        # 실지표 조회(FDR) 회피 → 보수적 기본값 폴백.
        monkeypatch.setattr(signal_scanner, "_scan_stock_sync", lambda code, name: None)

        captured = {}

        def _fake_broadcast(items, **kwargs):
            captured["items"] = items
            captured["kwargs"] = kwargs
            return {
                "ok": True, "target": kwargs.get("target"), "dry_run": kwargs.get("dry_run"),
                "count_items": len(items), "recipients_total": 2, "unlinked_excluded": 1,
                "requested_missing": [], "planned": 2, "sent": 0, "failed": 0,
                "results": [
                    {"user_id": 1, "chat_id": "111", "would_send": True},
                    {"user_id": 2, "chat_id": "222", "would_send": True},
                ],
            }

        monkeypatch.setattr(_bot, "send_strategy_batch_broadcast", _fake_broadcast)

        resp = client.post(
            "/api/ai/image-propose",
            data={
                "symbols": "삼성전자, 없는종목",
                "send_telegram": "true",
                "target": "all",
                "dry_run": "true",
            },
        )
        assert resp.status_code == 200, resp.text
        body = resp.json()
        assert body["ok"] is True
        assert body["matched_count"] == 1
        tg = body["telegram"]
        assert tg["mode"] == "broadcast"
        assert tg["dry_run"] is True
        assert tg["planned"] == 2
        assert tg["sent"] == 0      # dry_run → 실발송 0(정직 집계)
        assert tg["failed"] == 0
        # 브로드캐스트에 target/dry_run 이 정확히 전달됐는지.
        assert captured["kwargs"]["target"] == "all"
        assert captured["kwargs"]["dry_run"] is True
        assert len(captured["items"]) == 1

    def test_users_target_parses_ids(self, client, monkeypatch):
        """target=users + user_ids 문자열이 int 리스트로 파싱돼 전달되는지."""
        from app.ai import stock_matcher, signal_scanner
        from app.services import strategy_proposal_bot as _bot

        monkeypatch.setattr(stock_matcher, "clean_name_candidates", lambda lines: lines)
        monkeypatch.setattr(
            stock_matcher, "match_names",
            lambda names: ([{"code": "005930", "name": "삼성전자", "query": "삼성전자"}], []),
        )
        monkeypatch.setattr(stock_matcher, "index_source", lambda: "test-index")
        monkeypatch.setattr(signal_scanner, "_scan_stock_sync", lambda code, name: None)

        captured = {}
        monkeypatch.setattr(
            _bot, "send_strategy_batch_broadcast",
            lambda items, **kw: captured.update(kw) or {
                "ok": True, "target": kw.get("target"), "dry_run": kw.get("dry_run"),
                "recipients_total": 1, "planned": 1, "sent": 0, "failed": 0,
                "unlinked_excluded": 0, "requested_missing": [], "results": [],
            },
        )

        resp = client.post(
            "/api/ai/image-propose",
            data={
                "symbols": "삼성전자",
                "send_telegram": "true",
                "target": "users",
                "user_ids": "1, 2 3",
                "dry_run": "true",
            },
        )
        assert resp.status_code == 200, resp.text
        assert captured["target"] == "users"
        assert captured["user_ids"] == [1, 2, 3]

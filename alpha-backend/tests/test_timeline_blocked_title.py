"""📜 내 기록 — ★«나가지도 않은» 주문을 「체결」로 적지 않는다★

조각 ᵈʳᵛ-ᵇˡᵏᵈᵇᵘʸ¹ ㈏ (2026-10-02).

★고치기 전에 고객이 읽던 글자(소스로 셌다 · 추측 0건)★
  `get_user_timeline` 의 파일 감사 루프는 `result` 를 **아예 안 읽어서**,
  주문이 **0건** 나간 `BLOCKED_*` 기록이 체결 줄로 섰다 ::
    · `BLOCKED_LIMIT`   :: 「005930 매수 10주 / 체결 70,000원」
      ← `qty`·`price` 는 «내려던» 값이다(`engine/scheduled_strategy_engine.py:2213`).
    · `BLOCKED_LICENSE` :: 「005930 매수 / 체결 …」 · 사유가 **0글자**
      (`qty=0`·`price=0` 이라 수량 칸만 비었다 — `:2117`).
  🔔 알림함 쪽은 조각 ᵈʳᵛ-ᵇˡᵏᵈᵇᵘʸ 가 먼저 고쳤고(`test_notification_blocked_title.py`),
  ★그 시험이 알림함만 재서 이 화면이 옆에서 살아남았다★ — 그래서 같은 꼴로 여기도 둔다.
"""
import json
import os
import sys
import uuid
from datetime import datetime, timezone, timedelta

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.db.database import SessionLocal  # noqa: E402
from app.models.models import User, UserActivityEvent  # noqa: E402
from app.services.audit_service import (  # noqa: E402
    get_user_timeline,
    is_blocked_result,
    _blocked_reason,
)

_LIMIT_REASON = "종목당 주문 한도 초과 (1,200,000원 > 1,000,000원)"


@pytest.fixture
def db_user():
    db = SessionLocal()
    suffix = uuid.uuid4().hex[:8]
    u = User(
        username=f"tlb_{suffix}",
        email=f"tlb_{suffix}@test.com",
        hashed_password="x",
        full_name=f"Timeline Blocked {suffix}",
        is_active=True,
        is_admin=False,
    )
    db.add(u)
    db.commit()
    db.refresh(u)
    yield db, u
    db.query(UserActivityEvent).filter(UserActivityEvent.user_id == u.id).delete()
    db.query(User).filter(User.id == u.id).delete()
    db.commit()
    db.close()


@pytest.fixture
def strategy_of():
    """`asset_class` 를 가진 예약매매 한 줄 — 단위·통화를 되찾을 단서다."""
    from app.models.models import ScheduledStrategy
    made = []

    def _mk(db, user_id, asset_class, symbol):
        now = datetime.now(timezone.utc)
        s = ScheduledStrategy(
            user_id=user_id, instance_id=1, asset_class=asset_class,
            symbol=symbol, symbol_name=symbol, entry_condition_type="market",
            entry_size_type="shares", entry_size_value=1,
            status="entered", expires_at=now + timedelta(days=3),
            user_consent_at=now,
        )
        db.add(s)
        db.commit()
        db.refresh(s)
        made.append(s.id)
        return s

    yield _mk
    db = SessionLocal()
    for sid in made:
        db.query(ScheduledStrategy).filter(ScheduledStrategy.id == sid).delete()
    db.commit()
    db.close()


def _audit_rec(user_id, *, result, symbol="005930", qty=10, price=70000.0,
               action="BUY", strategy="ScheduledStrategy#1 venue=auto"):
    return {
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "user_id": user_id, "action": action, "symbol": symbol,
        "qty": qty, "price": price, "order_id": None,
        "result": result, "strategy": strategy, "ip": None, "session_id": None,
    }


def _write_audit(tmp_path, monkeypatch, records):
    """오늘 자 jsonl 을 tmp 에 쓰고 `_AUDIT_LOG_DIR` 를 갈아 끼운다."""
    from pathlib import Path
    import app.services.audit_service as A
    day = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    with open(Path(tmp_path) / f"audit_{day}.jsonl", "w", encoding="utf-8") as f:
        for r in records:
            f.write(json.dumps(r, ensure_ascii=False) + chr(10))
    monkeypatch.setattr(A, "_AUDIT_LOG_DIR", Path(tmp_path))


def _rows(tmp_path, monkeypatch, user_id, records):
    """타임라인에서 파일 감사(주문) 줄만 돌려준다."""
    _write_audit(tmp_path, monkeypatch, records)
    items = get_user_timeline(user_id=user_id, days=1)
    return [it for it in items if it.get("raw")]


# ── 접두 판정 — `action` 을 안 본다 ──────────────────────────────────────────

def test_is_blocked_result_reads_only_the_prefix():
    assert is_blocked_result("BLOCKED_LICENSE")
    assert is_blocked_result(f"BLOCKED_LIMIT — {_LIMIT_REASON}")
    assert is_blocked_result("BLOCKED_SOMETHING_NEW")
    assert not is_blocked_result("SUCCESS")
    assert not is_blocked_result("FAILED msg=잔고부족")
    assert not is_blocked_result("AMBIGUOUS_DISCONNECT")
    assert not is_blocked_result(None)
    assert not is_blocked_result("")


def test_blocked_helpers_are_one_set_with_the_notification_screen():
    """★두 화면이 한 사건을 다른 말로 부르면 안 된다★ 같은 객체여야 한다."""
    from app.api.routes import notifications as N
    assert N._blocked_reason is _blocked_reason
    assert N.is_blocked_result is is_blocked_result


# ── 📜 내 기록 — 「체결」이 사라지고 「차단」과 사유가 선다 ───────────────────

def test_blocked_limit_row_is_not_a_fill_row(db_user, strategy_of, tmp_path, monkeypatch):
    """★이 한 줄이 이 고침의 핵심이다★ 「매수 10주 / 체결 70,000원」 이 섰던 자리다."""
    db, u = db_user
    s = strategy_of(db, u.id, "stock", "005930")
    rows = _rows(tmp_path, monkeypatch, u.id, [
        _audit_rec(u.id, result=f"BLOCKED_LIMIT — {_LIMIT_REASON}",
                   strategy=f"ScheduledStrategy#{s.id} venue=auto"),
    ])
    assert len(rows) == 1, rows
    row = rows[0]
    assert "체결" not in row["subtitle"]
    assert "체결" not in row["title"]
    # 수량은 체결 수량이 아니다 — 안 적는다.
    assert "10주" not in row["title"]
    assert row["title"] == "005930 매수 차단"


def test_blocked_limit_row_carries_the_reason_whole(db_user, strategy_of, tmp_path, monkeypatch):
    """사유는 기록에 적힌 한글 **그대로**다 — 지어내지도, 잘라내지도 않는다."""
    db, u = db_user
    s = strategy_of(db, u.id, "stock", "005930")
    rows = _rows(tmp_path, monkeypatch, u.id, [
        _audit_rec(u.id, result=f"BLOCKED_LIMIT — {_LIMIT_REASON}",
                   strategy=f"ScheduledStrategy#{s.id} venue=auto"),
    ])
    assert rows[0]["subtitle"] == _LIMIT_REASON
    assert rows[0]["subtitle"].endswith(")")   # 금액·괄호가 잘리지 않았다
    assert "BLOCKED" not in rows[0]["subtitle"]


def test_blocked_license_row_says_why_instead_of_a_price(db_user, tmp_path, monkeypatch):
    """`qty=0`·`price=0` 이라 종전에는 사유가 0글자였다 — 이제 까닭을 읽는다."""
    db, u = db_user
    rows = _rows(tmp_path, monkeypatch, u.id, [
        _audit_rec(u.id, result="BLOCKED_LICENSE", qty=0, price=0),
    ])
    assert rows[0]["title"] == "005930 매수 차단"
    assert "라이선스" in rows[0]["subtitle"]
    assert "0주" not in rows[0]["title"]
    assert "체결" not in rows[0]["subtitle"]


def test_unknown_blocked_token_invents_no_reason(db_user, tmp_path, monkeypatch):
    """표에도 없고 기록에 한글도 없으면 보충줄은 **빈 칸**이다(§178)."""
    db, u = db_user
    rows = _rows(tmp_path, monkeypatch, u.id, [
        _audit_rec(u.id, result="BLOCKED_SOMETHING_NEW"),
    ])
    assert rows[0]["title"] == "005930 매수 차단"
    assert rows[0]["subtitle"] == ""
    assert "BLOCKED" not in rows[0]["subtitle"]


def test_blocked_sell_would_not_say_executed_either(db_user, tmp_path, monkeypatch):
    """지금 매도에 그 문은 없지만, 생겨도 「매도 체결」이라는 거짓이 안 선다."""
    db, u = db_user
    rows = _rows(tmp_path, monkeypatch, u.id, [
        _audit_rec(u.id, result="BLOCKED_LICENSE", action="SELL"),
    ])
    assert rows[0]["title"] == "005930 매도 차단"
    assert "체결" not in rows[0]["subtitle"]


# ── 좁히기 칸은 한 칸도 안 움직였다 ─────────────────────────────────────────

def test_blocked_row_keeps_its_event_type_for_the_filter(db_user, tmp_path, monkeypatch):
    """★`type` 은 `BUY` 그대로다★ 바꾸면 「매수」 로 좁히던 칸에서 이 줄이 사라진다."""
    db, u = db_user
    rows = _rows(tmp_path, monkeypatch, u.id, [
        _audit_rec(u.id, result="BLOCKED_LICENSE"),
    ])
    assert rows[0]["type"] == "BUY"
    # 원문은 그대로 실린다 — 화면이 색을 가릴 단서다(`raw.result`).
    assert rows[0]["raw"]["result"] == "BLOCKED_LICENSE"


def test_blocked_row_still_counted_in_present_events(db_user, tmp_path, monkeypatch):
    """구분 칩도 종전 그대로 선다."""
    db, u = db_user
    _write_audit(tmp_path, monkeypatch, [_audit_rec(u.id, result="BLOCKED_LICENSE")])
    present: set = set()
    get_user_timeline(user_id=u.id, days=1, present_events=present)
    assert "BUY" in present


# ── 안 바꾼 것: 성공 줄·실패 줄은 한 글자도 안 움직였다 ─────────────────────

def test_plain_success_row_still_says_executed(db_user, strategy_of, tmp_path, monkeypatch):
    db, u = db_user
    s = strategy_of(db, u.id, "stock", "005930")
    rows = _rows(tmp_path, monkeypatch, u.id, [
        _audit_rec(u.id, result="SUCCESS",
                   strategy=f"ScheduledStrategy#{s.id} venue=auto"),
    ])
    assert rows[0]["title"] == "005930 매수 10주"
    assert rows[0]["subtitle"] == "체결 70,000원"


def test_failed_row_is_unchanged_too(db_user, strategy_of, tmp_path, monkeypatch):
    """★실패 줄은 이 조각의 대상이 아니다★ 종전 모양 그대로다(움직이면 안 된다)."""
    db, u = db_user
    s = strategy_of(db, u.id, "stock", "005930")
    rows = _rows(tmp_path, monkeypatch, u.id, [
        _audit_rec(u.id, result="FAILED msg=주문가능금액을 초과했습니다",
                   strategy=f"ScheduledStrategy#{s.id} venue=auto"),
    ])
    assert rows[0]["title"] == "005930 매수 10주"
    assert rows[0]["subtitle"] == "체결 70,000원"
    assert "차단" not in rows[0]["title"]

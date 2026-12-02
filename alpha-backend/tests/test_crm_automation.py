"""CRM 단계기반 자동화 디스패처 테스트 (2026-07-12).

대상: app/services/crm_automation.py
  - dispatch_stage_automations(): 활성 AutomationAction 을 trigger_stage 진입 +
    trigger_offset_hours 경과 고객에게 발사, CustomerTouchpoint 기록, 중복발송 방지.
  - seed_default_automations(): 기본 룰 idempotent 시드.

검증(요구 시나리오):
  1. trial 진입 고객 + welcome_trial(offset=0) 룰 → 디스패처 1회 → touchpoint 생성 확인
  2. offset 미경과(trial_d3_reminder offset=96, 방금 진입) → 미발송
  3. 중복 미발송(두 번 실행해도 touchpoint 1건)
  4. 비활성 룰(is_active=0) 스킵
  5. §178: 발송자격 없음(chat_id 없음/발송 False) → delivery="mock" 정직 기록
  6. seed idempotency

발송은 monkeypatch 로 send_telegram_message 를 가로채 검증(실 텔레그램 미호출).
인메모리 SQLite(StaticPool) — test_crm_admin.py 패턴.
"""
import json
import pytest
from datetime import datetime, timezone, timedelta

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.database import Base
from app.models.models import User, TrialRegistration
from app.models.crm import (
    CustomerLifecycle,
    CustomerTouchpoint,
    AutomationAction,
)
import app.services.crm_automation as crm_auto
from app.services.crm_automation import (
    dispatch_stage_automations,
    seed_default_automations,
    DEFAULT_AUTOMATIONS,
)


def _naive_utc(delta_hours: float = 0.0) -> datetime:
    """naive UTC 시각 (SQLite DateTime tz 혼용 회피 — _aware() 가 UTC 로 승격)."""
    return datetime.now(timezone.utc).replace(tzinfo=None) + timedelta(hours=delta_hours)


@pytest.fixture
def SessionLocal():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    Sess = sessionmaker(bind=engine)
    yield Sess
    Base.metadata.drop_all(bind=engine)
    engine.dispose()


@pytest.fixture
def captured_sends(monkeypatch):
    """send_telegram_message 를 가로채 (chat_id, text) 기록. 기본 성공(True) 반환."""
    calls = []

    def _fake(chat_id, text):
        calls.append((chat_id, text))
        return True

    monkeypatch.setattr(crm_auto, "send_telegram_message", _fake)
    return calls


# ── seed helpers ─────────────────────────────────────────────────────────────
def _seed_user(SessionLocal, uid, username, full_name=None, telegram_chat_id=None):
    s = SessionLocal()
    try:
        u = User(
            id=uid,
            username=username,
            email=f"{username}@alpha.com",
            hashed_password="x",
            full_name=full_name,
            is_active=True,
            is_admin=False,
            telegram_chat_id=telegram_chat_id,
        )
        s.add(u)
        s.commit()
    finally:
        s.close()


def _seed_lifecycle(SessionLocal, uid, stage="trial", stage_started_at=None):
    s = SessionLocal()
    try:
        lc = CustomerLifecycle(
            user_id=uid,
            current_stage=stage,
            stage_started_at=stage_started_at or _naive_utc(0),
        )
        s.add(lc)
        s.commit()
    finally:
        s.close()


def _seed_automation(SessionLocal, action_key, trigger_stage="trial", channel="telegram",
                     template="{{name}}님 안녕하세요", offset=0, is_active=1):
    s = SessionLocal()
    try:
        a = AutomationAction(
            action_key=action_key,
            trigger_stage=trigger_stage,
            trigger_offset_hours=offset,
            channel=channel,
            template=template,
            is_active=is_active,
        )
        s.add(a)
        s.commit()
        s.refresh(a)
        return a.id
    finally:
        s.close()


def _touchpoints(SessionLocal, uid=None):
    s = SessionLocal()
    try:
        q = s.query(CustomerTouchpoint)
        if uid is not None:
            q = q.filter(CustomerTouchpoint.user_id == uid)
        return q.all()
    finally:
        s.close()


# ══════════════════════════════════════════════════════════════════════════════
# 1) welcome_trial (offset=0) → 발송 + touchpoint 생성
# ══════════════════════════════════════════════════════════════════════════════
def test_welcome_trial_dispatches_and_records_touchpoint(SessionLocal, captured_sends):
    _seed_user(SessionLocal, 1, "alice", full_name="앨리스", telegram_chat_id="tg-1")
    _seed_lifecycle(SessionLocal, 1, "trial", _naive_utc(0))
    _seed_automation(SessionLocal, "welcome_trial", "trial", "telegram",
                     template="{{name}}님, 핀큐AI 무료체험을 시작하셨습니다!", offset=0)

    s = SessionLocal()
    try:
        n = dispatch_stage_automations(db=s)
    finally:
        s.close()

    assert n == 1
    # 실제 발송 가로채기 확인
    assert len(captured_sends) == 1
    assert captured_sends[0][0] == "tg-1"
    assert "앨리스님" in captured_sends[0][1]
    # touchpoint 기록(delivery=sent)
    tps = _touchpoints(SessionLocal, 1)
    assert len(tps) == 1
    tp = tps[0]
    assert tp.channel == "telegram"
    assert tp.direction == "out"
    assert tp.created_by == "crm_automation"
    meta = json.loads(tp.meta_json)
    assert meta["action_key"] == "welcome_trial"
    assert meta["delivery"] == "sent"


# ══════════════════════════════════════════════════════════════════════════════
# 2) offset 미경과 → 미발송
# ══════════════════════════════════════════════════════════════════════════════
def test_offset_not_elapsed_skips(SessionLocal, captured_sends):
    _seed_user(SessionLocal, 1, "alice", telegram_chat_id="tg-1")
    # 방금 trial 진입 → offset=96h 아직 안 지남
    _seed_lifecycle(SessionLocal, 1, "trial", _naive_utc(0))
    _seed_automation(SessionLocal, "trial_d3_reminder", "trial", "telegram", offset=96)

    s = SessionLocal()
    try:
        n = dispatch_stage_automations(db=s)
    finally:
        s.close()

    assert n == 0
    assert captured_sends == []
    assert _touchpoints(SessionLocal, 1) == []


def test_offset_elapsed_dispatches(SessionLocal, captured_sends):
    _seed_user(SessionLocal, 1, "alice", telegram_chat_id="tg-1")
    # 100시간 전 진입 → offset=96h 경과
    _seed_lifecycle(SessionLocal, 1, "trial", _naive_utc(-100))
    _seed_automation(SessionLocal, "trial_d3_reminder", "trial", "telegram", offset=96)

    s = SessionLocal()
    try:
        n = dispatch_stage_automations(db=s)
    finally:
        s.close()

    assert n == 1
    assert len(captured_sends) == 1
    assert len(_touchpoints(SessionLocal, 1)) == 1


# ══════════════════════════════════════════════════════════════════════════════
# 3) 중복 미발송 (2회 실행)
# ══════════════════════════════════════════════════════════════════════════════
def test_no_duplicate_dispatch(SessionLocal, captured_sends):
    _seed_user(SessionLocal, 1, "alice", telegram_chat_id="tg-1")
    _seed_lifecycle(SessionLocal, 1, "trial", _naive_utc(0))
    _seed_automation(SessionLocal, "welcome_trial", "trial", "telegram", offset=0)

    for _ in range(2):
        s = SessionLocal()
        try:
            dispatch_stage_automations(db=s)
        finally:
            s.close()

    # 두 번 돌려도 발송/touchpoint 는 1회뿐
    assert len(captured_sends) == 1
    assert len(_touchpoints(SessionLocal, 1)) == 1


# ══════════════════════════════════════════════════════════════════════════════
# 4) 비활성 룰 스킵
# ══════════════════════════════════════════════════════════════════════════════
def test_inactive_rule_skipped(SessionLocal, captured_sends):
    _seed_user(SessionLocal, 1, "alice", telegram_chat_id="tg-1")
    _seed_lifecycle(SessionLocal, 1, "trial", _naive_utc(0))
    _seed_automation(SessionLocal, "welcome_trial", "trial", "telegram", offset=0, is_active=0)

    s = SessionLocal()
    try:
        n = dispatch_stage_automations(db=s)
    finally:
        s.close()

    assert n == 0
    assert captured_sends == []
    assert _touchpoints(SessionLocal, 1) == []


# ══════════════════════════════════════════════════════════════════════════════
# 5) §178 — 발송자격 없음(chat_id 없음) → delivery="mock" 정직 기록(성공 위장 금지)
# ══════════════════════════════════════════════════════════════════════════════
def test_mock_when_no_send_capability(SessionLocal, captured_sends):
    # telegram_chat_id 없음 → _deliver False → mock. send 함수는 호출조차 안 됨.
    _seed_user(SessionLocal, 1, "alice", full_name="앨리스", telegram_chat_id=None)
    _seed_lifecycle(SessionLocal, 1, "trial", _naive_utc(0))
    _seed_automation(SessionLocal, "welcome_trial", "trial", "telegram", offset=0)

    s = SessionLocal()
    try:
        n = dispatch_stage_automations(db=s)
    finally:
        s.close()

    assert n == 1                      # 처리는 됨(중복방지 위해 touchpoint 남김)
    assert captured_sends == []        # 실제 발송 시도 없음(자격 없음)
    tps = _touchpoints(SessionLocal, 1)
    assert len(tps) == 1
    meta = json.loads(tps[0].meta_json)
    assert meta["delivery"] == "mock"  # 성공 위장 금지 — 정직하게 mock 기록


def test_mock_when_send_returns_false(SessionLocal, monkeypatch):
    # chat_id 는 있으나 발송 함수가 False(토큰 없음/네트워크 실패 등) → mock.
    monkeypatch.setattr(crm_auto, "send_telegram_message", lambda cid, txt: False)
    _seed_user(SessionLocal, 1, "alice", telegram_chat_id="tg-1")
    _seed_lifecycle(SessionLocal, 1, "trial", _naive_utc(0))
    _seed_automation(SessionLocal, "welcome_trial", "trial", "telegram", offset=0)

    s = SessionLocal()
    try:
        n = dispatch_stage_automations(db=s)
    finally:
        s.close()

    assert n == 1
    tps = _touchpoints(SessionLocal, 1)
    assert len(tps) == 1
    assert json.loads(tps[0].meta_json)["delivery"] == "mock"


# ══════════════════════════════════════════════════════════════════════════════
# 6) 단계 불일치 고객은 대상 아님
# ══════════════════════════════════════════════════════════════════════════════
def test_only_matching_stage_targeted(SessionLocal, captured_sends):
    _seed_user(SessionLocal, 1, "alice", telegram_chat_id="tg-1")
    _seed_lifecycle(SessionLocal, 1, "paid", _naive_utc(0))  # trial 아님
    _seed_user(SessionLocal, 2, "bob", telegram_chat_id="tg-2")
    _seed_lifecycle(SessionLocal, 2, "trial", _naive_utc(0))
    _seed_automation(SessionLocal, "welcome_trial", "trial", "telegram", offset=0)

    s = SessionLocal()
    try:
        n = dispatch_stage_automations(db=s)
    finally:
        s.close()

    assert n == 1
    assert len(captured_sends) == 1
    assert captured_sends[0][0] == "tg-2"      # bob 만
    assert _touchpoints(SessionLocal, 1) == []  # alice(paid) 미발송
    assert len(_touchpoints(SessionLocal, 2)) == 1


# ══════════════════════════════════════════════════════════════════════════════
# 7) SMS 채널 — 전화번호 조회 + 발송(monkeypatch)
# ══════════════════════════════════════════════════════════════════════════════
def test_sms_channel_uses_phone(SessionLocal, monkeypatch):
    sms_calls = []
    monkeypatch.setattr(crm_auto, "send_sms", lambda phone, msg: sms_calls.append((phone, msg)) or True)
    _seed_user(SessionLocal, 1, "alice", full_name="앨리스")
    _seed_lifecycle(SessionLocal, 1, "trial", _naive_utc(0))
    # 전화번호는 TrialRegistration 에서 조회
    s0 = SessionLocal()
    try:
        s0.add(TrialRegistration(user_id=1, full_name="앨리스", email="a@a.com",
                                 phone="01011112222", broker="키움증권"))
        s0.commit()
    finally:
        s0.close()
    _seed_automation(SessionLocal, "welcome_sms", "trial", "sms",
                     template="{{name}}님 안내", offset=0)

    s = SessionLocal()
    try:
        n = dispatch_stage_automations(db=s)
    finally:
        s.close()

    assert n == 1
    assert len(sms_calls) == 1
    assert sms_calls[0][0] == "01011112222"
    assert json.loads(_touchpoints(SessionLocal, 1)[0].meta_json)["delivery"] == "sent"


# ══════════════════════════════════════════════════════════════════════════════
# 8) seed idempotency
# ══════════════════════════════════════════════════════════════════════════════
def test_seed_default_automations_idempotent(SessionLocal):
    s = SessionLocal()
    try:
        first = seed_default_automations(db=s)
        assert first == len(DEFAULT_AUTOMATIONS)  # 최초 전부 삽입
        second = seed_default_automations(db=s)
        assert second == 0                         # 재실행 시 0(idempotent)
        # 저장 검증
        keys = {a.action_key for a in s.query(AutomationAction).all()}
        assert {"welcome_trial", "trial_d3_reminder", "winback_churned"}.issubset(keys)
        # 시드 룰 컴플라이언스 — 금지 용어 '자동매매' 미포함
        for a in s.query(AutomationAction).all():
            assert "자동매매" not in a.template
    finally:
        s.close()


def test_seed_preserves_existing_rule(SessionLocal):
    # 어드민이 수정한 룰을 시드가 덮어쓰지 않는지(존재 시 skip) 확인.
    _seed_automation(SessionLocal, "welcome_trial", "trial", "sms",
                     template="사용자 커스텀 문구", offset=5)
    s = SessionLocal()
    try:
        inserted = seed_default_automations(db=s)
        # welcome_trial 은 이미 존재 → 나머지 2개만 삽입
        assert inserted == len(DEFAULT_AUTOMATIONS) - 1
        a = s.query(AutomationAction).filter(
            AutomationAction.action_key == "welcome_trial"
        ).first()
        assert a.template == "사용자 커스텀 문구"  # 보존
        assert a.channel == "sms"
        assert a.trigger_offset_hours == 5
    finally:
        s.close()

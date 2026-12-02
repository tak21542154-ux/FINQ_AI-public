# -*- coding: utf-8 -*-
"""어드민 결제 등록이 «등급 미상(paid)» 으로 적어 체험판 한도로 떨어지던 것을 잰다 (2026-09-30).

★고객이 겪던 일★ `/api/admin/payment/register`(가계부봇 전용 경로)는 새 라이선스를
**언제나** `type="paid"` 로 적었다. 그런데 `"paid"` 는 `order_validator.DEFAULT_LIMITS`
에 없어서 `DEFAULT_LIMITS.get(lic.type, DEFAULT_LIMITS["trial"])` 이 **체험판 한도**로
떨어진다 — 1,100만원(다이아 패키지)을 낸 고객이 종목당 50만원 넘는 주문을 거부당했다.

★이 시험이 재는 것★ 「터지는가」가 아니라 ★「적힌 `type` 이 한도표에 있는 등급인가」★ 다.
되돌리면(`type=grade or ...` → `type="paid"`) 반드시 빨강이 된다.

★지어낸 짝이 0개다★ 금액→등급은 `deposit_telegram_bot.GRADE_PRICE_MANWON`
(500/800/1100만 ±10%), 이름→등급은 같은 파일 `GRADE_ALIASES` — 둘 다 **지금 운영이
쓰는 텔레그램 입금 경로가 이미 쓰는 표**다.
"""
from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock

import pytest
from fastapi import HTTPException

from app.api.routes.admin_payment import (
    PaymentRegisterRequest,
    UNGRADED_LICENSE_TYPE,
    register_payment,
)
from app.middleware.order_validator import DEFAULT_LIMITS
from app.models.models import License, User


class _FakeQuery:
    def __init__(self, session, model):
        self._session, self._model = session, model

    def filter(self, *a, **kw):
        return self

    def order_by(self, *a, **kw):
        return self

    def limit(self, *a, **kw):
        return self

    def first(self):
        return self._session.existing.get(self._model)

    def all(self):
        # 2026-10-01 — `admin_payment` 의 회원 조회가 `.first()` 에서 `.all()` 로
        # 바뀌었다(동명이인에게 라이선스가 붙던 자리). `[]` 를 그대로 두면 아래
        # 「기존 회원」 시험들이 말없이 **신규 생성** 경로를 타므로 여기서 맞춘다.
        row = self._session.existing.get(self._model)
        return [row] if row is not None else []


class _FakeSession:
    """flush 때 id 를 채워 주는 최소 세션 — 실제 DB 없이 라우트 본문을 그대로 돈다."""

    def __init__(self, existing=None):
        self.existing = existing or {}
        self.added = []
        self._next_id = 1

    def query(self, model):
        return _FakeQuery(self, model)

    def add(self, obj):
        self.added.append(obj)

    def flush(self):
        for obj in self.added:
            if getattr(obj, "id", None) is None:
                obj.id = self._next_id
                self._next_id += 1

    def commit(self):
        self.flush()

    def refresh(self, obj):
        pass


def _admin():
    admin = MagicMock(spec=User)
    admin.username = "admin"
    return admin


def _run(req, existing=None):
    db = _FakeSession(existing)
    resp = register_payment(req, admin=_admin(), db=db)
    lic = next(o for o in db.added if isinstance(o, License)) if any(
        isinstance(o, License) for o in db.added
    ) else existing[License]
    return resp, lic


# ── 새 라이선스 — 패키지 금액이면 등급이 적힌다 ────────────────────────────────

@pytest.mark.parametrize(
    "manwon,expected",
    [(1100, "diamond"), (800, "platinum"), (500, "gold"), (1050, "diamond")],
)
def test_package_amount_writes_its_grade(manwon, expected):
    resp, lic = _run(PaymentRegisterRequest(name="홍길동", amount=manwon, months=12))
    assert lic.type == expected
    assert resp.license_type == expected


@pytest.mark.parametrize("manwon", [1100, 800, 500])
def test_package_amount_is_not_trial_limits(manwon):
    """★핵심★ 돈을 낸 고객의 한도가 체험판 숫자면 안 된다."""
    _, lic = _run(PaymentRegisterRequest(name="홍길동", amount=manwon, months=12))
    limits = DEFAULT_LIMITS.get(lic.type, DEFAULT_LIMITS["trial"])
    assert limits["per_stock"] > DEFAULT_LIMITS["trial"]["per_stock"], (
        f"{manwon}만원을 낸 고객이 체험판 종목당 한도"
        f"({DEFAULT_LIMITS['trial']['per_stock']:,}원)에 묶인다."
    )


def test_explicit_grade_wins_over_amount():
    resp, lic = _run(
        PaymentRegisterRequest(name="홍길동", amount=5, months=1, grade="다이아")
    )
    assert lic.type == "diamond"
    assert resp.license_type == "diamond"


def test_unknown_grade_is_rejected_not_silently_paid():
    """모르는 등급을 조용히 `paid` 로 떨어뜨리지 않는다 — 그게 이 결함의 꼴이었다."""
    with pytest.raises(HTTPException) as e:
        _run(PaymentRegisterRequest(name="홍길동", amount=500, grade="백금"))
    assert e.value.status_code == 400


# ── 등급을 알 수 없으면 지어내지 않는다 (사람이 정할 몫) ───────────────────────

@pytest.mark.parametrize("manwon", [5, 15, 37])
def test_non_package_amount_stays_ungraded(manwon):
    """월요금·애매한 금액은 등급을 **지어내지 않는다**. 이 값의 한도는 사람이 정한다."""
    _, lic = _run(PaymentRegisterRequest(name="홍길동", amount=manwon, months=1))
    assert lic.type == UNGRADED_LICENSE_TYPE


# ── 기존 라이선스 — 끌어내리지 않는다 ──────────────────────────────────────────

def _existing_license(lic_type):
    lic = License(
        user_id=1,
        license_key="ALPHA-TEST-0000-0000",
        type=lic_type,
        start_date=datetime.now(timezone.utc),
        end_date=datetime.now(timezone.utc) + timedelta(days=30),
        status="active",
    )
    lic.id = 99
    return lic


def test_ungraded_license_is_raised_on_next_package_payment():
    """이미 `paid` 로 적힌 회원도 다음 패키지 결제에서 제 등급을 받는다."""
    lic = _existing_license(UNGRADED_LICENSE_TYPE)
    user = User(username="u1", email="u1@x.local", full_name="홍길동")
    user.id = 1
    resp, _ = _run(
        PaymentRegisterRequest(name="홍길동", amount=1100, months=12),
        existing={User: user, License: lic},
    )
    assert lic.type == "diamond"
    assert resp.license_type == "diamond"


def test_existing_grade_is_never_downgraded_by_amount():
    """★다이아 고객이 500만원을 더 내도 골드로 내려가면 안 된다★ (실계좌 한도가 걸려 있다)"""
    lic = _existing_license("diamond")
    user = User(username="u1", email="u1@x.local", full_name="홍길동")
    user.id = 1
    _run(
        PaymentRegisterRequest(name="홍길동", amount=500, months=12),
        existing={User: user, License: lic},
    )
    assert lic.type == "diamond"


def test_explicit_grade_may_change_an_existing_grade():
    """운영자가 등급을 **명시**한 것은 지시다 — 그대로 따른다."""
    lic = _existing_license("gold")
    user = User(username="u1", email="u1@x.local", full_name="홍길동")
    user.id = 1
    _run(
        PaymentRegisterRequest(name="홍길동", amount=5, months=1, grade="플래티넘"),
        existing={User: user, License: lic},
    )
    assert lic.type == "platinum"


def test_extension_still_extends_the_end_date():
    """등급을 손대면서 원래 하던 «연장» 을 깨뜨리지 않았는지."""
    lic = _existing_license("diamond")
    user = User(username="u1", email="u1@x.local", full_name="홍길동")
    user.id = 1
    before = lic.end_date
    _run(
        PaymentRegisterRequest(name="홍길동", amount=1100, months=12),
        existing={User: user, License: lic},
    )
    assert lic.end_date > before

"""주문이 라이선스 «상태»로 막힐 때 고객이 읽는 문장 — 영문 DB 키가 0건이어야 한다.

★고친 문제 (2026-10-01)★ `middleware/order_validator._step1_license` 가
`f"라이센스가 {lic.status} 상태입니다."` 한 줄이라, 주문을 내다 막힌 고객이
★「라이센스가 expired 상태입니다」★ 를 읽었다. 이 글자는
`HTTPException(400, f"[Step {n}] {reason}")` 로 그대로 나간다
(`api/routes/order.py:47`·`:187`).

★드문 갈래가 아니다★ 만료 처리는 `license_service.py:461` ·
`trial_expiry_scheduler.py:159` 가 `lic.status = "expired"` 로 적는다. 그래서
같은 함수 두 줄 아래의 한글 문장(「라이센스가 만료되었습니다.」)은 스케줄러가
아직 안 돈 틈에만 보이고, **정상적으로 만료된 고객**은 영문 키를 읽었다.

여기서 못 박는 것 ::
  ⑴ 막는 두 상태가 한글 문장을 낸다 — 영문 키 0건.
  ⑵ 만료는 `end_date` 갈래와 ★같은 문장★ 이다(한 제품이 두 글자로 부르지 않는다).
  ⑶ ★판정은 한 칸도 안 바뀐다★ — 막는 상태의 집합·거부 여부·통과 갈래 전부 종전대로.
"""
from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock

import pytest

from app.middleware.order_validator import (
    BLOCKING_LICENSE_STATUS_TEXT,
    OrderValidator,
)


def _put(mock_db, lic):
    mock_db.query.return_value.filter.return_value.order_by.return_value.first.return_value = lic


def _lic(status, *, days_left=30, type_="starter"):
    lic = MagicMock()
    lic.status = status
    lic.type = type_
    lic.end_date = datetime.now(timezone.utc) + timedelta(days=days_left)
    return lic


# ── ⑴ 영문 키가 고객에게 가지 않는다 ──────────────────────────────────────

@pytest.mark.parametrize("status", sorted(BLOCKING_LICENSE_STATUS_TEXT))
def test_막는_상태는_영문_키를_안_흘린다(mock_db, mock_user, status):
    _put(mock_db, _lic(status))
    ok, msg = OrderValidator()._step1_license(mock_db, mock_user)
    assert ok is False
    assert status not in msg, f"거부 사유에 영문 DB 키 «{status}» 가 그대로 있다: {msg}"
    assert "라이센스가" in msg and msg.endswith("다.")


def test_만료_고객이_읽는_문장(mock_db, mock_user):
    _put(mock_db, _lic("expired"))
    ok, msg = OrderValidator()._step1_license(mock_db, mock_user)
    assert (ok, msg) == (False, "라이센스가 만료되었습니다.")


def test_해지_고객이_읽는_문장(mock_db, mock_user):
    _put(mock_db, _lic("cancelled"))
    ok, msg = OrderValidator()._step1_license(mock_db, mock_user)
    assert (ok, msg) == (False, "라이센스가 해지되었습니다.")


# ── ⑵ 한 제품이 같은 사실을 두 글자로 부르지 않는다 ───────────────────────

def test_만료는_end_date_갈래와_같은_문장이다(mock_db, mock_user):
    """`status='expired'` 와 「기간이 지났는데 아직 active」 는 같은 사실이다."""
    _put(mock_db, _lic("expired"))
    _, by_status = OrderValidator()._step1_license(mock_db, mock_user)

    _put(mock_db, _lic("active", days_left=-1))
    ok, by_end_date = OrderValidator()._step1_license(mock_db, mock_user)

    assert ok is False
    assert by_status == by_end_date == "라이센스가 만료되었습니다."


def test_사유_표에_영문_키가_한_건도_없다():
    for status, text in BLOCKING_LICENSE_STATUS_TEXT.items():
        assert status not in text
        assert text.strip() == text and text


# ── ⑶ 판정은 한 칸도 안 바뀐다 (고객이 잃는 것 0건) ──────────────────────

def test_막는_상태의_집합이_종전_그대로다():
    """종전 코드의 `in ("expired", "cancelled")` 와 ★같은 두 값★ 이다."""
    assert set(BLOCKING_LICENSE_STATUS_TEXT) == {"expired", "cancelled"}


def test_유효한_라이선스는_종전처럼_통과한다(mock_db, mock_user):
    _put(mock_db, _lic("active"))
    ok, msg = OrderValidator()._step1_license(mock_db, mock_user)
    assert ok is True
    assert msg == "라이센스 유효 (starter)"


def test_잠금은_한_글자도_안_바뀐다(mock_db, mock_user):
    _put(mock_db, _lic("locked"))
    assert OrderValidator()._step1_license(mock_db, mock_user) == (
        False,
        "라이센스가 잠금 상태입니다.",
    )


def test_라이선스_없음도_한_글자도_안_바뀐다(mock_db, mock_user):
    _put(mock_db, None)
    assert OrderValidator()._step1_license(mock_db, mock_user) == (
        False,
        "라이센스가 없습니다.",
    )


def test_옛_f_문자열이_소스에_0건이다():
    """되살아나면 다시 샌다 — 글자로 못 박는다."""
    from pathlib import Path

    src = Path("app/middleware/order_validator.py").read_text(encoding="utf-8")
    # 주석은 «옛 줄이 무엇이었나» 를 적어 두므로 ★실행되는 꼴★ 로만 센다.
    assert 'return False, f"라이센스가' not in src
    assert "BLOCKING_LICENSE_STATUS_TEXT[lic.status]" in src

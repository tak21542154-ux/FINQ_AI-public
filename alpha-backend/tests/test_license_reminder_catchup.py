"""라이선스 만료 알림 — 하루 걸렀다고 경고가 영영 사라지면 안 된다.

★고친 문제★
    스캔 루프는 이랬다::

        d = _days_left(lic.end_date)
        if d not in REMIND_DAYS:      # (7, 3, 1, 0, -3)
            continue

    **정확히 그 날짜에 스캔이 돌아야만** 알림이 나갔다. 스케줄러가 그날 안 돌면
    (서버 재기동·무료티어 슬립·배포 중단) 그 경고는 **다시는 안 간다.**
    고객은 예고 없이 서비스가 끊기고, 유료 서비스에서 이건 해지 사유가 된다.

    이제 지나친 임계값을 따라잡되:
      · 밀린 게 여러 개면 **가장 급한 것 하나만** 보낸다(여러 통 = 스팸).
      · 문구는 **실제 남은 일수**로 다시 쓴다 — D-2 에 "3일 후 만료" 는 거짓이다(§178).
      · 함께 지나친 임계값은 발송 없이 닫아 뒤늦게 튀어나오지 않게 한다.
"""

from types import SimpleNamespace

import pytest

from app.services.license_reminder import (
    REMIND_DAYS,
    REMIND_MESSAGES,
    _catchup_message,
    _due_threshold,
    send_one_reminder,
)


class _FakeSent:
    """보낸 임계값 집합을 흉내내는 최소 스텁."""

    def __init__(self, sent):
        self.sent = set(sent)


@pytest.fixture
def patched_sent(monkeypatch):
    state = _FakeSent([])

    def fake_already_sent(db, user_id, days_left, license_obj=None):
        return days_left in state.sent

    monkeypatch.setattr(
        "app.services.license_reminder._already_sent", fake_already_sent
    )
    return state


class TestDueThreshold:
    def test_exact_day_is_due(self, patched_sent):
        assert _due_threshold(None, 1, 3) == 3

    def test_already_sent_is_not_resent(self, patched_sent):
        patched_sent.sent.add(3)
        assert _due_threshold(None, 1, 3) is None

    def test_missed_threshold_is_caught_up(self, patched_sent):
        """★핵심★ D-3 을 놓치고 D-2 에 스캔이 돌면 그때라도 보내야 한다."""
        assert _due_threshold(None, 1, 2) == 3

    def test_most_urgent_is_chosen_when_several_missed(self, patched_sent):
        """7·3 둘 다 밀렸으면 급한 3 을 보낸다 — 두 통 보내면 스팸이다."""
        assert _due_threshold(None, 1, 2) == 3

    def test_future_thresholds_are_not_sent_early(self, patched_sent):
        """아직 안 온 임계값을 미리 보내면 안 된다 (D-10 에 D-7 발송 금지)."""
        assert _due_threshold(None, 1, 10) is None

    def test_expired_user_gets_post_expiry_notice(self, patched_sent):
        patched_sent.sent.update({7, 3, 1})
        assert _due_threshold(None, 1, 0) == 0

    def test_nothing_left_returns_none(self, patched_sent):
        patched_sent.sent.update(REMIND_DAYS)
        assert _due_threshold(None, 1, -1) is None


class TestCatchupMessage:
    def test_exact_threshold_uses_original_wording(self):
        for d, msg in REMIND_MESSAGES.items():
            assert _catchup_message(d) == msg

    @pytest.mark.parametrize("d", [2, 4, 5, 6])
    def test_offset_day_states_actual_days(self, d):
        """★거짓 안내 금지★ D-2 에 '3일 후' 라고 쓰면 안 된다."""
        msg = _catchup_message(d)
        assert f"{d}일 후" in msg
        for other in (t for t in REMIND_DAYS if t > 0 and t != d):
            assert f"{other}일 후" not in msg

    @pytest.mark.parametrize("d", [-1, -2, -5])
    def test_expired_days_are_counted_correctly(self, d):
        msg = _catchup_message(d)
        assert f"{abs(d)}일" in msg
        assert "후 만료" not in msg, "이미 만료됐는데 미래형으로 안내하면 안 된다"


class TestScanLoopWiring:
    def test_scan_uses_due_threshold_not_exact_match(self):
        import inspect

        from app.services import license_reminder as lr

        src = inspect.getsource(lr.run_daily_reminders)
        assert "_due_threshold" in src, "따라잡기가 배선되지 않았다"
        assert "if d not in REMIND_DAYS" not in src, "정확일치 스킵이 남아 있다"

    def test_actual_days_are_passed_for_message(self):
        import inspect

        from app.services import license_reminder as lr

        src = inspect.getsource(lr.run_daily_reminders)
        assert "actual_days_left=d" in src, (
            "실제 남은 일수를 넘기지 않으면 따라잡기 문구가 거짓이 된다"
        )

    def test_stale_thresholds_are_closed(self):
        import inspect

        from app.services import license_reminder as lr

        src = inspect.getsource(lr.run_daily_reminders)
        assert "_mark_stale_thresholds" in src, (
            "지나친 임계값을 닫지 않으면 나중에 뒤늦게 발송된다"
        )

    def test_idempotency_key_still_per_threshold(self):
        """중복 발송 방지는 임계값 단위로 유지돼야 한다."""
        import inspect

        from app.services import license_reminder as lr

        src = inspect.getsource(lr._already_sent)
        # ★앞자리가 상수로 모였다(2026-09-28)★ 고객 타임라인이 이 장부를 가리려면
        #   «만드는 쪽» 과 «가리는 쪽» 이 같은 이름을 봐야 한다. 그래서 리터럴이
        #   `LICENSE_REMIND_EVENT_PREFIX` 로 바뀌었다 — 이 시험의 뜻(★키가 임계값
        #   단위인가★)은 그대로 두고 두 조각을 나눠 센다.
        assert "LICENSE_REMIND_EVENT_PREFIX" in src
        assert "{days_left}" in src, "키가 임계값에 따라 갈리지 않으면 중복 발송이 막힌다"
        # 이름 자체는 기존 기록과 같아야 한다 — 바뀌면 이미 보낸 고객에게 또 간다.
        assert lr.LICENSE_REMIND_EVENT_PREFIX == "license_remind_d"


class TestCatchupMessageIsActuallyWired:
    """★함수와 테스트는 있는데 배선이 없던 것★ (2026-08-26)

    `_catchup_message` 는 만들어 놓고 **아무도 부르지 않았다.** 본문은 계속
    임계값 문구(`REMIND_MESSAGES[days_left]`)를 썼고 실제 남은 일수는 embed 의
    "남은 일수" 칸에만 들어갔다. 그래서 따라잡기 발송은 **한 통 안에서 본문과
    칸이 서로 다른 말**을 했다 — 본문 "3일 후 만료됩니다" / 칸 "D+2".

    위 `TestCatchupMessage` 는 함수만 검사해서 이걸 못 잡는다. 여기서는
    **실제로 나가는 알림**을 붙잡아 본문을 읽는다.
    """

    @staticmethod
    def _capture(monkeypatch):
        """`notify_user` 를 가로채 실제 발송 인자를 돌려준다."""
        captured = {}

        def fake_notify_user(db, user_id, *, title, message, embed_fields):
            captured.update(title=title, message=message, embed_fields=embed_fields)
            return {"channels_tried": [], "channels_ok": []}

        monkeypatch.setattr(
            "app.services.license_reminder.notify_user", fake_notify_user
        )
        monkeypatch.setattr(
            "app.services.license_reminder._already_sent",
            lambda db, user_id, d, lic=None: False,
        )
        monkeypatch.setattr(
            "app.services.license_reminder._mark_sent",
            lambda db, user_id, d, lic=None: None,
        )
        return captured

    @staticmethod
    def _license(days):
        from datetime import datetime, timedelta, timezone

        return SimpleNamespace(
            id=1,
            type="pro",
            end_date=datetime.now(timezone.utc) + timedelta(days=days),
        )

    def test_body_states_actual_days_not_threshold(self, monkeypatch):
        """D-2 인데 D-3 임계값으로 발송 — 본문이 '2일 후' 라고 해야 한다."""
        captured = self._capture(monkeypatch)
        user = SimpleNamespace(id=1, full_name="홍길동", username="hong")

        send_one_reminder(None, user, self._license(2), 3, actual_days_left=2)

        body = captured["message"]
        assert "2일 후" in body, f"실제 남은 일수를 말하지 않는다: {body}"
        assert "3일 후" not in body, f"임계값 문구가 그대로 나갔다(거짓 안내): {body}"

    def test_body_and_field_agree(self, monkeypatch):
        """한 통 안에서 본문과 '남은 일수' 칸이 다른 말을 하면 안 된다."""
        captured = self._capture(monkeypatch)
        user = SimpleNamespace(id=1, full_name="홍길동", username="hong")

        send_one_reminder(None, user, self._license(5), 7, actual_days_left=5)

        field = next(f for f in captured["embed_fields"] if f["name"] == "남은 일수")
        # ★5일 **남았으면** `D-5` 다★ 본문 「5일 후」와 같은 말이어야 한다.
        assert field["value"] == "D-5"
        assert "5일 후" in captured["message"]

    def test_exact_threshold_keeps_original_wording(self, monkeypatch):
        """밀리지 않은 정상 발송은 기존 문구 그대로여야 한다(회귀 방지)."""
        captured = self._capture(monkeypatch)
        user = SimpleNamespace(id=1, full_name="홍길동", username="hong")

        send_one_reminder(None, user, self._license(7), 7, actual_days_left=7)

        assert REMIND_MESSAGES[7] in captured["message"]

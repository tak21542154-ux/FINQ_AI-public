"""라이선스 「남은 일수」 D-day 부호 — ★다섯 임계값 전부 거꾸로 나가고 있었다★

★고객이 겪던 것★ `license_reminder` 가 「남은 일수」 칸을 `f"D{days:+d}"` 로 적어,
한국어 D-day 관례와 **부호가 정확히 반대**로 나갔다. 가장 나쁜 칸은 만료된 쪽이다 —
라이선스가 이미 끊긴 고객이 「남은 일수: D-3」을 읽었고, 한국어에서 그것은 「3일
남았다」는 뜻이다. 그 고객은 연장하지 않는다.

★이 시험이 못 박는 것 넷★
  ⑴ 세 갈래 글자가 폰 배지와 **한 글자도 다르지 않다**(서버·화면이 한 라이선스를
     다르게 부르지 않는다).
  ⑵ 다섯 임계값(`REMIND_DAYS`)이 전부 관례대로 나온다.
  ⑶ ★본문과 칸이 같은 말을 한다★ — 2026-08-26 에 그렇게 하라고 못 박았는데
     어긋난 값이 고정돼 있었다.
  ⑷ 뒤집힌 꼴(`D+7`·`D-3` for 남음/지남)이 **다시 생기지 않는다**.
"""
import io
import os
import re

import pytest

from app.services.license_dday import license_dday_text
from app.services import license_reminder as lr

_REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
_PHONE_BADGE = os.path.join(_REPO, 'alpha-mobile', 'src', 'lib', 'licenseHeadNotice.ts')


class TestKoreanDDayConvention:
    """남았으면 `D-N` · 당일은 「오늘 만료」 · 지났으면 `D+N (만료됨)`."""

    @pytest.mark.parametrize("days,expected", [
        (7, "D-7"), (3, "D-3"), (1, "D-1"),      # 남은 쪽
        (0, "오늘 만료"),                          # 만료 당일
        (-1, "D+1 (만료됨)"), (-3, "D+3 (만료됨)"),  # 지난 쪽
    ])
    def test_sign_follows_korean_convention(self, days, expected):
        assert license_dday_text(days) == expected

    def test_remind_thresholds_all_render(self):
        """★다섯 임계값 전부★ — 종전에는 다섯 다 거꾸로였다."""
        assert lr.REMIND_DAYS == (7, 3, 1, 0, -3)
        got = [license_dday_text(d) for d in lr.REMIND_DAYS]
        assert got == ["D-7", "D-3", "D-1", "오늘 만료", "D+3 (만료됨)"]

    def test_the_old_inverted_shape_cannot_come_back(self):
        """★남은 고객에게 `D+`, 만료된 고객에게 `D-` 가 다시 가면 안 된다★"""
        for d in (1, 3, 7, 30):
            assert not license_dday_text(d).startswith("D+")
        for d in (-1, -3, -30):
            assert not license_dday_text(d).startswith("D-")

    @pytest.mark.parametrize("bad", [None, "7", 7.5, True, object()])
    def test_unknown_stays_empty(self, bad):
        """★§178★ 수가 아니면 지어내지 않는다 — '-'·'알 수 없음' 으로 안 채운다."""
        assert license_dday_text(bad) == ""


class TestServerAndPhoneAgree:
    """★새 어휘를 0글자 지었다 — 폰이 이미 쓰는 그 글자다★"""

    def test_three_branches_exist_in_phone_source(self):
        src = io.open(_PHONE_BADGE, encoding='utf-8').read()
        # 폰 `licenseDaysBadgeText` 의 세 갈래가 실제로 거기 있다(지어내지 않았다).
        assert 'return `D-${d}`' in src
        assert "return '오늘 만료'" in src
        assert 'return `D+${-d} (만료됨)`' in src

    def test_phone_uses_the_same_sign_rule(self):
        """폰도 ★양수를 `D-`★ 로 그린다 — 두 자리가 같은 규칙을 쓴다."""
        src = io.open(_PHONE_BADGE, encoding='utf-8').read()
        assert re.search(r'if \(d > 0\) return `D-\$\{d\}`', src)
        assert license_dday_text(7) == "D-7"


class TestBodyAndFieldSayTheSameThing:
    """★한 통 안에서 본문과 「남은 일수」 칸이 어긋나던 것이 결함이었다★"""

    def test_remaining_days_agree(self):
        content = lr._inbox_content(lr._catchup_message(5), "🥇 골드", "2026-10-07", 5)
        assert "5일 후 만료됩니다" in content
        assert "남은 일수: D-5" in content
        assert "D+5" not in content

    def test_expired_days_agree(self):
        """★이 줄이 이 조각의 이유다★ 끊긴 고객이 「D-3」(=3일 남음)을 읽었다."""
        content = lr._inbox_content(lr._catchup_message(-3), "🥇 골드", "2026-09-29", -3)
        assert "만료된 지 3일이 지났습니다" in content
        assert "남은 일수: D+3 (만료됨)" in content
        assert "남은 일수: D-3" not in content

    def test_expiry_day_agrees(self):
        content = lr._inbox_content(lr._catchup_message(0), "🥇 골드", "2026-10-02", 0)
        assert "남은 일수: 오늘 만료" in content
        assert "D+0" not in content and "D-0" not in content


class TestComplianceWording:
    """CLAUDE.md 절대 원칙 — 이 칸에 금지표현이 섞이지 않는다."""

    @pytest.mark.parametrize("days", [7, 3, 1, 0, -3])
    def test_no_forbidden_terms(self, days):
        text = license_dday_text(days)
        for bad in ("자동매매", "수익보장", "수익을 보장", "투자자문", "일임"):
            assert bad not in text

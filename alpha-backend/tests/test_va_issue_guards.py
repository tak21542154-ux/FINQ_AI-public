"""가상계좌 «발급» 이 안 되는 것을 됐다고 말하지 않는가 (2026-09-15)

────────────────────────────────────────────────────────────────────────────
왜 필요한가
────────────────────────────────────────────────────────────────────────────
`issue_virtual_account` 는 금액을 `LICENSE_PRICES.get(grade, 0)` 로 셈했다.
모르는 등급이 들어오면 **ok=True 에 amount=0** 이 나갔다:

    grade='starter'  ok=True  amount=0
    grade='pro'      ok=True  amount=0
    grade='vip'      ok=True  amount=0

고객에게는 「0원을 입금하세요」가 가고, 실모드에서는 세틀뱅크에 amt="0" 으로
**진짜 0원짜리 가상계좌**가 발급된다. §178 — 안 된 것을 됐다고 말하지 않는다.

★특히 위험했던 것★ 위 셋(starter·pro·vip)은 **라이선스 쪽에서 실제로 쓰는
어휘**다(`GRADE_TO_LICENSE_TYPE` 이 gold→starter 로 잇는다). 결제 등급 자리에
라이선스 어휘를 넣는 것은 누구나 할 법한 실수인데, 그게 전부 조용히 0원이 됐다.

같은 모듈의 `manual_extend` 는 이미 모르는 등급을 실패로 돌려준다
(`test_virtual_account.py::test_unknown_grade_is_failure`). **발급 쪽만** 그
규율에서 빠져 있었다 — 한 모듈 안에서 같은 개념이 정반대로 동작했다.
"""
import asyncio

import pytest

from app.services.virtual_account import (
    GRADE_TO_LICENSE_TYPE,
    LICENSE_PERIOD_DAYS,
    LICENSE_PRICES,
    issue_virtual_account,
)


def _issue(**kw):
    kw.setdefault("customer_id", "42")
    kw.setdefault("customer_name", "홍길동")
    return asyncio.run(issue_virtual_account(**kw))


# ═══════════════════════════════════════════════════════════════════════════
# 모르는 등급 — 실패라고 말한다
# ═══════════════════════════════════════════════════════════════════════════

class TestUnknownGradeIsRefused:
    @pytest.mark.parametrize("grade", ["starter", "pro", "vip"])
    def test_license_vocabulary_is_refused(self, grade):
        """★라이선스 어휘를 결제 등급 자리에 넣는 실수를 잡는다★

        이 셋이 종전에 전부 `ok=True, amount=0` 으로 통과했다 — 가장 흔할
        실수가 가장 조용히 지나갔다.
        """
        r = _issue(grade=grade)
        assert r["ok"] is False, f"{grade} 가 성공으로 통과했다 — 0원 계좌가 발급된다"
        assert r["status"] == "unknown_grade"
        assert grade in r["error"], "무엇이 잘못됐는지 말해 줘야 고칠 수 있다"

    @pytest.mark.parametrize("grade", ["", "없는등급", "GOLD", "bronze", "  gold  "])
    def test_other_unknown_grades_refused(self, grade):
        # 대소문자·공백까지 관대하게 받아 주지 않는다 — 조용히 다른 값으로
        # 해석하는 것이 거절보다 나쁘다(과금 사고).
        r = _issue(grade=grade)
        assert r["ok"] is False
        assert r["status"] == "unknown_grade"

    def test_error_lists_valid_grades(self):
        """가능한 등급을 알려 주지 않으면 부르는 쪽이 추측하게 된다."""
        r = _issue(grade="없는등급")
        for g in LICENSE_PRICES:
            assert g in r["error"]

    def test_never_returns_zero_amount_as_success(self):
        """★이 파일의 존재 이유★ 성공에 0원이 실려 나가는 일이 없어야 한다."""
        for grade in ["starter", "pro", "vip", "", "없는등급"]:
            r = _issue(grade=grade)
            assert not (r.get("ok") and r.get("amount") in (0, None, "0")), (
                f"{grade}: 0원짜리 «성공» 이 나갔다"
            )


# ═══════════════════════════════════════════════════════════════════════════
# 금액 — 0 이하는 거절한다
# ═══════════════════════════════════════════════════════════════════════════

class TestInvalidAmountIsRefused:
    @pytest.mark.parametrize("amount", [0, -1, -5_000_000])
    def test_non_positive_amount_refused(self, amount):
        r = _issue(grade="gold", amount=amount)
        assert r["ok"] is False
        assert r["status"] == "invalid_amount"

    def test_custom_positive_amount_still_allowed(self):
        """판촉가·분할입금 같은 의도적 쓰임은 막지 않는다(경고만 남긴다)."""
        r = _issue(grade="gold", amount=1_000)
        assert r["ok"] is True
        assert r["amount"] == 1_000


# ═══════════════════════════════════════════════════════════════════════════
# 아는 등급 — 종전대로 동작한다
# ═══════════════════════════════════════════════════════════════════════════

class TestKnownGradeUnchanged:
    @pytest.mark.parametrize("grade", sorted(LICENSE_PRICES))
    def test_issues_with_table_price(self, grade):
        r = _issue(grade=grade)
        assert r["ok"] is True
        assert r["amount"] == LICENSE_PRICES[grade], "요금표 금액이 그대로 나가야 한다"

    def test_explicit_amount_overrides_table(self):
        r = _issue(grade="gold", amount=7_777_777)
        assert r["ok"] is True
        assert r["amount"] == 7_777_777


# ═══════════════════════════════════════════════════════════════════════════
# ★등급 표 세 벌이 서로 맞는가★
# ═══════════════════════════════════════════════════════════════════════════
#
# 등급을 아는 표가 셋이다: 값(LICENSE_PRICES) · 기간(LICENSE_PERIOD_DAYS) ·
# 라이선스 플랜 이름(GRADE_TO_LICENSE_TYPE). 새 등급을 하나에만 넣고 나머지를
# 빠뜨리면 **그 등급은 팔리는데 기간이 없거나 라이선스가 안 나간다.**
# 지금은 셋이 맞지만 그걸 아무도 세지 않았다 — 「목록이 세 벌인데 대조가 없다」는
# 이 저장소가 여러 번 겪은 함정이다(BACKLOG ㋐-2ᵃ¹ᵃ).

class TestGradeTablesAgree:
    def test_all_three_tables_have_same_grades(self):
        prices = set(LICENSE_PRICES)
        days = set(LICENSE_PERIOD_DAYS)
        types = set(GRADE_TO_LICENSE_TYPE)
        assert prices == days, (
            f"값 표와 기간 표가 어긋난다 — 값만: {prices - days} / 기간만: {days - prices}\n"
            f"값만 있는 등급은 «팔리는데 기간이 없다»"
        )
        assert prices == types, (
            f"값 표와 플랜 표가 어긋난다 — 값만: {prices - types} / 플랜만: {types - prices}\n"
            f"값만 있는 등급은 «돈은 받고 라이센스가 안 나간다»"
        )

    def test_every_price_is_positive(self):
        bad = {g: p for g, p in LICENSE_PRICES.items() if not isinstance(p, int) or p <= 0}
        assert not bad, f"0 이하 요금: {bad}"

    def test_every_period_is_positive(self):
        bad = {g: d for g, d in LICENSE_PERIOD_DAYS.items() if not isinstance(d, int) or d <= 0}
        assert not bad, f"0 이하 기간: {bad}"

    def test_prices_are_distinct(self):
        """★금액으로 등급을 «되찾기» 때문에 겹치면 안 된다★

        `process_webhook` 은 입금액을 요금표와 대조해 등급을 정한다. 두 등급이
        같은 금액이면 먼저 걸린 쪽으로 배정돼 **고객이 산 것과 다른 등급**이 나간다.
        """
        vals = list(LICENSE_PRICES.values())
        assert len(vals) == len(set(vals)), f"금액이 겹치는 등급이 있다: {LICENSE_PRICES}"

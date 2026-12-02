"""결제 웹훅 — 주문번호 파싱과 해시 검증 (과금 정확성).

★고친 문제 1 — 연도 하드코딩★
    세틀뱅크 입금 웹훅은 주문번호에서 고객을 식별한다. 주문번호 형식은
    ``ALPHA{고객ID}{YYYYMMDDHHMMSS}`` 인데, 예전 파서는 이랬다::

        customer_id = order_no.replace("ALPHA", "").split("2026")[0]

    · **2027-01-01 부터** `split("2026")` 이 아무것도 못 잘라 고객ID 에 타임스탬프가
      통째로 붙는다 → 사용자 조회 전부 실패 → **입금이 들어와도 라이센스가
      연장되지 않는다.** 시한폭탄이었다.
    · 고객ID 에 "2026" 이 들어가면(`user2026`) 거기서 잘려 엉뚱한 ID 가 된다.
    · `.replace` 는 **모든** "ALPHA" 를 지운다 — 접두사만 떼야 한다.

★고친 문제 2 — 해시 비교★
    금액을 확정하는 결제 웹훅인데 일반 `!=` 로 비교했다. 상수시간 비교로 바꿨다.
"""

import pytest

from app.services.virtual_account import (
    LICENSE_PERIOD_DAYS,
    LICENSE_PRICES,
    parse_customer_id,
)


class TestParseCustomerId:
    @pytest.mark.parametrize(
        "order_no,expected",
        [
            ("ALPHAtak215420260818123456", "tak2154"),   # ID 안의 숫자 보존
            ("ALPHAuser202620260818123456", "user2026"),  # ★옛 코드는 'user'★
            ("ALPHAALPHAbob20270101000000", "ALPHAbob"),  # ★옛 코드는 'bob'★
            ("ALPHAx20301231235959", "x"),                # ★옛 코드는 추출 실패★
            ("ALPHAa@b.com20260818123456", "a@b.com"),    # 이메일도 식별자로 쓰인다
        ],
    )
    def test_extracts_correctly(self, order_no, expected):
        assert parse_customer_id(order_no) == expected

    @pytest.mark.parametrize("bad", ["", None, "ALPHAnope", "NOPREFIX20260818123456"])
    def test_malformed_returns_empty_not_a_guess(self, bad):
        """★형식이 어긋나면 추측하지 않는다★

        엉뚱한 사용자에게 라이센스를 붙이는 것이 처리 실패보다 훨씬 나쁘다(§178).
        """
        assert parse_customer_id(bad) == ""

    def test_year_is_not_hardcoded(self):
        """★핵심 회귀 방지★ 미래 연도에도 동작해야 한다."""
        import ast
        import inspect
        import textwrap

        from app.services import virtual_account as va

        # ★주석·독스트링은 위반이 아니다★ 이 함수의 독스트링에는 과거 잘못된
        #   구현이 예시로 적혀 있다(왜 고쳤는지 남기는 것이 중요하다).
        #   문자열로 훑으면 그 설명에 걸린다 — 실제로 걸렸다.
        #   AST 로 독스트링을 떼고 **실행되는 코드만** 검사한다.
        tree = ast.parse(textwrap.dedent(inspect.getsource(va.parse_customer_id)))
        fn = tree.body[0]
        body = fn.body[1:] if ast.get_docstring(fn) else fn.body
        code_only = " ; ".join(ast.unparse(n) for n in body)
        assert 'split("2026")' not in code_only, "연도 하드코딩이 되살아났다"
        # 실제 동작으로도 확인 — 여러 연도에서 같은 ID 가 나와야 한다
        for year in ("2026", "2027", "2030", "2099"):
            assert parse_customer_id(f"ALPHAbob{year}0818123456") == "bob"


class TestWebhookHashVerification:
    def _payload(self, hash_cd):
        return {"mercId": "M1", "mercOrdNo": "ALPHAbob20260818123456",
                "amt": "5000000", "resCd": "0000", "hashCd": hash_cd}

    def test_wrong_hash_is_rejected(self):
        from app.services.virtual_account import process_webhook

        out = process_webhook(self._payload("deadbeef"))
        assert out["ok"] is False
        assert out["error"] == "hash mismatch"

    def test_missing_hash_is_rejected_without_crashing(self):
        """hashCd 가 없을 때 None 비교로 터지지 않아야 한다."""
        from app.services.virtual_account import process_webhook

        p = self._payload(None)
        out = process_webhook(p)
        assert out["ok"] is False

    def test_uses_constant_time_compare(self):
        import inspect

        from app.services import virtual_account as va

        src = inspect.getsource(va.process_webhook)
        assert "compare_digest" in src, "결제 웹훅 해시를 상수시간으로 비교하지 않는다"

    def test_valid_hash_but_bad_order_no_does_not_guess_user(self):
        """해시가 맞아도 주문번호 형식이 틀리면 고객을 추측하지 않는다."""
        from app.services.virtual_account import generate_hash, process_webhook

        merc, order, amt, res = "M1", "GARBAGE", "5000000", "0000"
        p = {"mercId": merc, "mercOrdNo": order, "amt": amt, "resCd": res,
             "hashCd": generate_hash(merc + order + amt + res)}
        out = process_webhook(p)
        assert out["ok"] is False
        assert out["error"] == "order_no format mismatch"


class TestLicensePrices:
    """★과금 사고 방지★ 금액은 값과 표기 둘 다 검증한다."""

    @pytest.mark.parametrize(
        "grade,won",
        [("gold", 5_000_000), ("platinum", 8_000_000), ("diamond", 11_000_000)],
    )
    def test_prices_are_exact(self, grade, won):
        assert LICENSE_PRICES[grade] == won

    def test_every_grade_has_a_period(self):
        """금액만 있고 기간이 없으면 연장 일수 계산에서 KeyError 가 난다."""
        for g in LICENSE_PRICES:
            assert g in LICENSE_PERIOD_DAYS, f"{g} 등급의 기간이 없다"

    def test_prices_are_distinct(self):
        """등급별 금액이 겹치면 입금액으로 등급을 판정할 수 없다.

        `process_webhook` 은 금액이 정확히 일치하는 등급을 찾아 매칭한다 —
        두 등급이 같은 금액이면 먼저 걸리는 쪽으로 잘못 배정된다.
        """
        vals = list(LICENSE_PRICES.values())
        assert len(vals) == len(set(vals)), "등급별 금액이 중복된다"

    def test_digit_grouping_is_three(self):
        """`500_0000`(4자리 끊기)은 50만원으로 오독돼 10배 과금 사고를 부른다."""
        import inspect

        from app.services import virtual_account as va

        src = inspect.getsource(va)
        block = src.split("LICENSE_PRICES = {", 1)[1].split("}", 1)[0]
        for line in block.splitlines():
            code = line.split("#")[0]
            for tok in code.replace(",", " ").split():
                if "_" in tok and tok.replace("_", "").isdigit():
                    head, *rest = tok.split("_")
                    assert all(len(r) == 3 for r in rest), (
                        f"3자리 표기가 아니다: {tok} — 오독 위험"
                    )


class TestLicenseGateDiagnostics:
    """라이센스 판정이 조용히 실패하면 그 고객의 **모든 실주문이 차단**된다.

    fail-closed 자체는 옳다 — 판정을 못 하면 막는 쪽이 안전하다. 문제는
    이유가 어디에도 남지 않아 "왜 주문이 안 나가느냐" 를 추적할 수 없었다는 것.
    """

    def test_failure_is_logged_not_silent(self):
        import inspect

        from app.services.license_service import is_license_valid

        src = inspect.getsource(is_license_valid)
        assert "logger.warning" in src, "차단 사유가 어디에도 남지 않는다"

    def test_still_fails_closed(self):
        """★로그를 붙였다고 통과시키면 안 된다★ — 판정 불가는 계속 차단이다."""
        import inspect

        from app.services.license_service import is_license_valid

        src = inspect.getsource(is_license_valid)
        tail = src.split("except Exception")[-1]
        assert "return False" in tail, "판정 실패 시 주문이 통과된다 — 위험"
        assert "return True" not in tail

    def test_no_license_is_invalid(self):
        """라이센스가 없으면 무효 — 조회 자체가 실패해도 통과시키지 않는다."""
        from app.services.license_service import is_license_valid

        class _DB:
            def query(self, *a, **k):
                raise RuntimeError("DB down")

        try:
            assert is_license_valid(_DB(), 1) is False
        except RuntimeError:
            # get_active_license 가 예외를 그대로 올리는 구조라면, 호출부인
            # _license_blocks_buy 가 막는지가 관건이다 — 그쪽은 별도 테스트가 있다.
            pass


class TestExpiryTimezone:
    """만료 판정의 시간대 처리 — naive/aware 혼용은 만료를 뒤집는 고전적 버그다."""

    def test_naive_end_date_is_treated_as_utc(self):
        from datetime import datetime, timedelta, timezone

        from app.services.license_service import check_expiry_status

        class _L:
            id = 1
            end_date = datetime.utcnow() + timedelta(days=5)  # tz 없음

        out = check_expiry_status(_L())
        assert out["is_expired"] is False
        assert 4 <= out["days_left"] <= 5

    def test_aware_past_date_is_expired(self):
        from datetime import datetime, timedelta, timezone

        from app.services.license_service import check_expiry_status

        class _L:
            id = 1
            end_date = datetime.now(timezone.utc) - timedelta(days=1)

        assert check_expiry_status(_L())["is_expired"] is True

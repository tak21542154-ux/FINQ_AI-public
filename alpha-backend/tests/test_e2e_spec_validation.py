"""
test_e2e_spec_validation.py — Playwright E2E 스펙 파일 존재 & 구조 검증 (단위 테스트)

실제 Playwright 실행 없이:
  - E2E 스펙 파일 01~08번 존재 여부 확인
  - 각 파일의 test 케이스 수 집계
  - 총 E2E 시나리오 수 검증
"""
import os
import re
import pytest

# alpha-web-trading 프로젝트 루트 (backend 기준 상대 경로)
E2E_DIR = os.path.join(
    os.path.dirname(__file__), "..", "..", "alpha-web-trading", "e2e"
)
E2E_DIR = os.path.abspath(E2E_DIR)


def count_tests(file_path: str) -> int:
    """파일에서 `test(` 또는 `test.describe(` 내부의 `test(` 호출 수 집계"""
    try:
        with open(file_path, encoding="utf-8") as f:
            content = f.read()
        # Playwright 테스트 패턴: test('...', async ...
        return len(re.findall(r"\btest\(", content))
    except FileNotFoundError:
        return 0


SPEC_FILES = {
    "01-auth.spec.ts": 14,
    "02-trading.spec.ts": 15,
    "03-strategy.spec.ts": 14,
    "04-crypto.spec.ts": 12,
    "05-futures.spec.ts": 12,
    "06-admin.spec.ts": 12,
    "07-settings.spec.ts": 8,
    "08-mobile-admin.spec.ts": 8,
}


class TestE2ESpecFiles:
    """E2E 스펙 파일 존재 및 최소 테스트 수 검증"""

    @pytest.mark.parametrize("filename,min_tests", list(SPEC_FILES.items()))
    def test_spec_file_exists(self, filename: str, min_tests: int) -> None:
        path = os.path.join(E2E_DIR, filename)
        assert os.path.exists(path), f"E2E 스펙 파일 없음: {filename} (경로: {path})"

    @pytest.mark.parametrize("filename,min_tests", list(SPEC_FILES.items()))
    def test_spec_file_has_tests(self, filename: str, min_tests: int) -> None:
        path = os.path.join(E2E_DIR, filename)
        if not os.path.exists(path):
            pytest.skip(f"파일 없음: {filename}")
        count = count_tests(path)
        assert count >= min_tests, (
            f"{filename}: 테스트 {count}개 감지 — 최소 {min_tests}개 필요"
        )

    def test_total_scenario_count(self) -> None:
        """01~08번 스펙 파일 합산 시나리오 수 ≥ 93개"""
        total = 0
        for filename in SPEC_FILES:
            path = os.path.join(E2E_DIR, filename)
            total += count_tests(path)
        assert total >= 93, f"총 E2E 시나리오 {total}개 — 93개 이상 필요"

    def test_playwright_config_exists(self) -> None:
        config_path = os.path.join(E2E_DIR, "playwright.config.ts")
        assert os.path.exists(config_path), "playwright.config.ts 없음"

    def test_playwright_config_base_url(self) -> None:
        config_path = os.path.join(E2E_DIR, "playwright.config.ts")
        if not os.path.exists(config_path):
            pytest.skip("playwright.config.ts 없음")
        with open(config_path, encoding="utf-8") as f:
            content = f.read()
        assert "baseURL" in content, "playwright.config.ts에 baseURL 설정 없음"

    def test_no_hardcoded_production_url(self) -> None:
        """테스트 파일에 프로덕션 URL 하드코딩 없음 (localhost 또는 baseURL 변수만 사용)"""
        banned = ["alphakai.kr", "api.alphakai.kr", "wss://alphakai"]
        for filename in SPEC_FILES:
            path = os.path.join(E2E_DIR, filename)
            if not os.path.exists(path):
                continue
            with open(path, encoding="utf-8") as f:
                content = f.read()
            for url in banned:
                assert url not in content, (
                    f"{filename}에 프로덕션 URL 하드코딩 감지: {url}"
                )

    def test_spec_files_use_data_testid(self) -> None:
        """모든 스펙 파일이 data-testid 셀렉터를 사용 (best practice)"""
        for filename in SPEC_FILES:
            path = os.path.join(E2E_DIR, filename)
            if not os.path.exists(path):
                continue
            with open(path, encoding="utf-8") as f:
                content = f.read()
            assert "data-testid" in content, (
                f"{filename}에 data-testid 셀렉터가 없음 — Playwright best practice 위반"
            )


class TestE2ESpecContent:
    """스펙 파일 내용 심층 검증"""

    def test_auth_spec_covers_login_logout(self) -> None:
        path = os.path.join(E2E_DIR, "01-auth.spec.ts")
        if not os.path.exists(path):
            pytest.skip("01-auth.spec.ts 없음")
        with open(path, encoding="utf-8") as f:
            content = f.read()
        assert "로그인" in content or "login" in content.lower()
        assert "로그아웃" in content or "logout" in content.lower()
        assert "무료체험" in content or "trial" in content.lower()

    def test_trading_spec_covers_orderbook(self) -> None:
        path = os.path.join(E2E_DIR, "02-trading.spec.ts")
        if not os.path.exists(path):
            pytest.skip("02-trading.spec.ts 없음")
        with open(path, encoding="utf-8") as f:
            content = f.read()
        assert "order-book" in content or "orderbook" in content.lower()

    def test_strategy_spec_covers_backtest(self) -> None:
        path = os.path.join(E2E_DIR, "03-strategy.spec.ts")
        if not os.path.exists(path):
            pytest.skip("03-strategy.spec.ts 없음")
        with open(path, encoding="utf-8") as f:
            content = f.read()
        assert "backtest" in content.lower() or "백테스트" in content

    def test_crypto_spec_covers_exchanges(self) -> None:
        path = os.path.join(E2E_DIR, "04-crypto.spec.ts")
        if not os.path.exists(path):
            pytest.skip("04-crypto.spec.ts 없음")
        with open(path, encoding="utf-8") as f:
            content = f.read()
        assert "upbit" in content.lower() or "업비트" in content
        assert "bithumb" in content.lower() or "빗썸" in content

    def test_futures_spec_covers_leverage(self) -> None:
        path = os.path.join(E2E_DIR, "05-futures.spec.ts")
        if not os.path.exists(path):
            pytest.skip("05-futures.spec.ts 없음")
        with open(path, encoding="utf-8") as f:
            content = f.read()
        assert "leverage" in content.lower() or "레버리지" in content
        assert "long" in content.lower() and "short" in content.lower()

    def test_futures_spec_covers_4_exchanges(self) -> None:
        path = os.path.join(E2E_DIR, "05-futures.spec.ts")
        if not os.path.exists(path):
            pytest.skip("05-futures.spec.ts 없음")
        with open(path, encoding="utf-8") as f:
            content = f.read()
        for ex in ["tapbit", "bybit", "okx", "binance"]:
            assert ex in content.lower(), f"05-futures.spec.ts에 {ex} 거래소 테스트 없음"

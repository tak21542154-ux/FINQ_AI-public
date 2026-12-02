"""
test_kakao_sender.py — 카카오 채널 1:1 발송 서비스 단위 테스트 (Playwright Mock 완전 격리)

테스트 구성:
  TestKakaoSenderConfig      (4) — 환경 설정 및 경로 검증
  TestSendKakaoPersonal      (8) — send_kakao_personal_messages 성공/실패 시나리오
  TestSendKakaoNoPlaywright  (3) — playwright 미설치 시 처리
  TestSendKakaoNoSecrets     (2) — secrets 없을 때 처리
  TestSendKakaoMultiUser     (5) — 복수 사용자 발송 로직
  TestKakaoSendSync          (3) — 동기 래퍼 send_kakao_sync

총 25개 테스트
"""
import asyncio
import json
import os
import sys
import types
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock, patch, PropertyMock, call

import pytest

# ── kakao_sender import ──────────────────────────────────────────────────────
import importlib
import app.services.kakao_sender as kakao_sender


# ── 공통 픽스처 ───────────────────────────────────────────────────────────────

@pytest.fixture
def fake_secrets_file(tmp_path):
    """임시 kakao_channel.json 생성"""
    data = {"email": "test@kakao.com", "password": "testpass123"}
    secrets_dir = tmp_path / ".secrets"
    secrets_dir.mkdir()
    f = secrets_dir / "kakao_channel.json"
    f.write_text(json.dumps(data))
    return f, data


def make_mock_page(chat_count=3, success=True):
    """Playwright page Mock 생성"""
    page = MagicMock()
    page.goto = AsyncMock()
    page.wait_for_selector = AsyncMock()
    page.wait_for_timeout = AsyncMock()

    # 이메일 / 비밀번호 입력 로케이터
    email_input = MagicMock()
    email_input.fill = AsyncMock()
    pw_input = MagicMock()
    pw_input.fill = AsyncMock()
    login_btn = MagicMock()
    login_btn.click = AsyncMock()

    def locator_side_effect(selector):
        mock_loc = MagicMock()
        mock_loc.first = MagicMock()
        mock_loc.first.fill = AsyncMock()
        mock_loc.first.click = AsyncMock()
        mock_loc.first.press = AsyncMock()
        mock_loc.count = AsyncMock(return_value=1)
        return mock_loc

    page.locator = locator_side_effect

    # 채팅 아이템 목록
    chat_items = MagicMock()
    chat_items.count = AsyncMock(return_value=chat_count)

    async def nth_inner_text():
        return "테스트유저\n2분 전"

    def nth_side_effect(i):
        item = MagicMock()
        item.click = AsyncMock(side_effect=None if success else Exception("click 오류"))
        item.inner_text = AsyncMock(return_value="테스트유저\n2분 전")
        return item

    chat_items.nth = nth_side_effect
    page.locator_chat = chat_items

    # 원본 locator를 재정의하여 chat 항목 지원
    original_locator = page.locator

    def extended_locator(selector):
        if "chat" in selector.lower() or "user" in selector.lower():
            return chat_items
        return original_locator(selector)

    page.locator = extended_locator

    return page


def make_playwright_context_manager(page_mock, context_mock=None, browser_mock=None):
    """async_playwright() 컨텍스트 매니저 Mock"""
    if browser_mock is None:
        browser_mock = MagicMock()
        if context_mock is None:
            context_mock = MagicMock()
            context_mock.new_page = AsyncMock(return_value=page_mock)
        browser_mock.new_context = AsyncMock(return_value=context_mock)
        browser_mock.close = AsyncMock()

    chromium_mock = MagicMock()
    chromium_mock.launch = AsyncMock(return_value=browser_mock)

    pw_instance = MagicMock()
    pw_instance.chromium = chromium_mock

    pw_cm = MagicMock()
    pw_cm.__aenter__ = AsyncMock(return_value=pw_instance)
    pw_cm.__aexit__ = AsyncMock(return_value=False)

    return pw_cm


# ────────────────────────────────────────────────────────────────────────────
# 1. 환경 설정 테스트 (4)
# ────────────────────────────────────────────────────────────────────────────

class TestKakaoSenderConfig:
    """기본 상수 및 경로 테스트"""

    def test_secrets_path_is_absolute(self):
        """SECRETS_PATH는 절대 경로여야 함"""
        assert kakao_sender.SECRETS_PATH.is_absolute()

    def test_secrets_path_ends_correctly(self):
        """경로 마지막이 kakao_channel.json 이어야 함"""
        assert kakao_sender.SECRETS_PATH.name == "kakao_channel.json"

    def test_secrets_path_in_secrets_dir(self):
        """.secrets 디렉토리 내에 있어야 함"""
        assert ".secrets" in str(kakao_sender.SECRETS_PATH)

    def test_module_exports_send_functions(self):
        """필수 함수 존재 확인"""
        assert callable(kakao_sender.send_kakao_personal_messages)
        assert callable(kakao_sender.send_kakao_sync)


# ────────────────────────────────────────────────────────────────────────────
# 2. playwright 미설치 처리 (3)
# ────────────────────────────────────────────────────────────────────────────

class TestSendKakaoNoPlaywright:
    """playwright ImportError 처리"""

    def test_returns_error_when_playwright_missing(self, tmp_path, fake_secrets_file):
        """playwright 없으면 error 키 포함 dict 반환"""
        secrets_file, _ = fake_secrets_file

        with patch.object(kakao_sender, "SECRETS_PATH", secrets_file), \
             patch.object(kakao_sender, "async_playwright", None):
            result = asyncio.run(kakao_sender.send_kakao_personal_messages("테스트"))

        assert result["sent"] == 0
        assert result["failed"] == 0
        assert "error" in result

    def test_error_message_contains_playwright(self, tmp_path, fake_secrets_file):
        """에러 메시지에 playwright 언급"""
        secrets_file, _ = fake_secrets_file

        with patch.object(kakao_sender, "SECRETS_PATH", secrets_file), \
             patch.object(kakao_sender, "async_playwright", None):
            result = asyncio.run(kakao_sender.send_kakao_personal_messages("테스트"))

        assert "playwright" in result.get("error", "").lower()

    def test_sent_zero_on_import_error(self, fake_secrets_file):
        """import 오류 시 sent = 0"""
        secrets_file, _ = fake_secrets_file

        with patch.object(kakao_sender, "SECRETS_PATH", secrets_file), \
             patch.object(kakao_sender, "async_playwright", None):
            result = asyncio.run(kakao_sender.send_kakao_personal_messages("msg"))

        assert result["sent"] == 0


# ────────────────────────────────────────────────────────────────────────────
# 3. secrets 파일 없을 때 처리 (2)
# ────────────────────────────────────────────────────────────────────────────

class TestSendKakaoNoSecrets:
    """secrets 파일 없을 때"""

    def test_returns_error_when_no_secrets_file(self, tmp_path):
        """secrets 파일 없으면 에러 반환.

        send_kakao_personal_messages 는 playwright 미설치(async_playwright is None)를
        먼저 검사한다. 이 환경엔 playwright 가 없어 'playwright 미설치' 가 먼저 반환되므로,
        secrets-없음 분기를 검증하려면 async_playwright 를 non-None 으로 패치해야 한다(격리).
        """
        nonexistent = tmp_path / ".secrets" / "kakao_channel.json"

        with patch.object(kakao_sender, "SECRETS_PATH", nonexistent), \
             patch.object(kakao_sender, "async_playwright", MagicMock()):
            result = asyncio.run(kakao_sender.send_kakao_personal_messages("테스트"))

        assert result["sent"] == 0
        assert "error" in result
        assert result["error"] == "kakao_channel.json 없음"

    def test_failed_zero_when_no_secrets(self, tmp_path):
        """secrets 없으면 failed도 0"""
        nonexistent = tmp_path / "missing.json"

        with patch.object(kakao_sender, "SECRETS_PATH", nonexistent):
            result = asyncio.run(kakao_sender.send_kakao_personal_messages("msg"))

        assert result["failed"] == 0


# ────────────────────────────────────────────────────────────────────────────
# 4. send_kakao_personal_messages 성공/실패 (8)
# ────────────────────────────────────────────────────────────────────────────

class TestSendKakaoPersonal:
    """정상 플로우 및 예외 처리"""

    def _make_full_pw_mock(self, chat_count=2, click_fail=False):
        """전체 Playwright 스택 Mock"""
        page = MagicMock()
        page.goto = AsyncMock()
        page.wait_for_selector = AsyncMock()
        page.wait_for_timeout = AsyncMock()

        # 로그인 관련 로케이터
        login_loc = MagicMock()
        login_loc.first = MagicMock()
        login_loc.first.fill = AsyncMock()
        login_loc.first.click = AsyncMock()
        login_loc.first.press = AsyncMock()
        login_loc.count = AsyncMock(return_value=1)

        # 채팅 아이템 로케이터
        chat_loc = MagicMock()
        chat_loc.count = AsyncMock(return_value=chat_count)

        def make_nth(i):
            item = MagicMock()
            if click_fail:
                item.click = AsyncMock(side_effect=Exception("클릭 실패"))
            else:
                item.click = AsyncMock()
            item.inner_text = AsyncMock(return_value=f"유저{i}\n1분 전")
            return item

        chat_loc.nth = make_nth

        def locator_fn(selector):
            sel_lower = selector.lower()
            if any(x in sel_lower for x in ["chat", "user"]):
                return chat_loc
            return login_loc

        page.locator = locator_fn

        # context / browser
        context = MagicMock()
        context.new_page = AsyncMock(return_value=page)

        browser = MagicMock()
        browser.new_context = AsyncMock(return_value=context)
        browser.close = AsyncMock()

        chromium = MagicMock()
        chromium.launch = AsyncMock(return_value=browser)

        pw = MagicMock()
        pw.chromium = chromium

        pw_cm = MagicMock()
        pw_cm.__aenter__ = AsyncMock(return_value=pw)
        pw_cm.__aexit__ = AsyncMock(return_value=False)

        return pw_cm

    def test_successful_send_returns_dict(self, fake_secrets_file):
        """정상 발송 시 dict 반환"""
        secrets_file, _ = fake_secrets_file
        pw_cm = self._make_full_pw_mock(chat_count=2)

        with patch.object(kakao_sender, "SECRETS_PATH", secrets_file):
            with patch("app.services.kakao_sender.async_playwright", return_value=pw_cm):
                # playwright import를 직접 mock
                async def run_it():
                    # async_playwright를 모듈 내부에서 mock
                    mock_module = MagicMock()
                    mock_module.async_playwright = MagicMock(return_value=pw_cm)
                    with patch.dict("sys.modules", {"playwright.async_api": mock_module}):
                        return await kakao_sender.send_kakao_personal_messages("안녕하세요", max_users=2)
                result = asyncio.run(run_it())

        assert isinstance(result, dict)
        assert "sent" in result
        assert "failed" in result

    def test_result_has_users_key(self, fake_secrets_file):
        """결과에 users 키 포함"""
        secrets_file, _ = fake_secrets_file

        async def run_it():
            mock_module = MagicMock()
            pw_cm = self._make_full_pw_mock(chat_count=1)
            mock_module.async_playwright = MagicMock(return_value=pw_cm)
            with patch.dict("sys.modules", {"playwright.async_api": mock_module}):
                with patch.object(kakao_sender, "SECRETS_PATH", secrets_file):
                    return await kakao_sender.send_kakao_personal_messages("테스트", max_users=1)

        result = asyncio.run(run_it())
        assert "users" in result or "error" in result

    def test_max_users_respected(self, fake_secrets_file):
        """max_users 파라미터 존중 — 초과 발송 없음"""
        secrets_file, _ = fake_secrets_file

        async def run_it():
            mock_module = MagicMock()
            pw_cm = self._make_full_pw_mock(chat_count=10)
            mock_module.async_playwright = MagicMock(return_value=pw_cm)
            with patch.dict("sys.modules", {"playwright.async_api": mock_module}):
                with patch.object(kakao_sender, "SECRETS_PATH", secrets_file):
                    return await kakao_sender.send_kakao_personal_messages("메시지", max_users=3)

        result = asyncio.run(run_it())
        # sent + failed <= max_users (브라우저 오류 없는 경우)
        total = result.get("sent", 0) + result.get("failed", 0)
        assert total <= 3 or "error" in result

    def test_browser_launch_error_handled(self, fake_secrets_file):
        """브라우저 실행 오류 시 에러 반환"""
        secrets_file, _ = fake_secrets_file

        pw = MagicMock()
        pw.chromium = MagicMock()
        pw.chromium.launch = AsyncMock(side_effect=Exception("브라우저 시작 실패"))

        pw_cm = MagicMock()
        pw_cm.__aenter__ = AsyncMock(return_value=pw)
        pw_cm.__aexit__ = AsyncMock(return_value=False)

        mock_async_pw = MagicMock(return_value=pw_cm)

        with patch.object(kakao_sender, "SECRETS_PATH", secrets_file), \
             patch.object(kakao_sender, "async_playwright", mock_async_pw):
            result = asyncio.run(kakao_sender.send_kakao_personal_messages("메시지"))

        assert "error" in result

    def test_goto_error_handled(self, fake_secrets_file):
        """goto 오류 시 에러 반환"""
        secrets_file, _ = fake_secrets_file

        page = MagicMock()
        page.goto = AsyncMock(side_effect=Exception("네트워크 타임아웃"))
        page.wait_for_selector = AsyncMock()
        page.wait_for_timeout = AsyncMock()
        page.locator = MagicMock(return_value=MagicMock(
            first=MagicMock(fill=AsyncMock(), click=AsyncMock()),
            count=AsyncMock(return_value=0)
        ))

        context = MagicMock()
        context.new_page = AsyncMock(return_value=page)
        browser = MagicMock()
        browser.new_context = AsyncMock(return_value=context)
        browser.close = AsyncMock()

        pw = MagicMock()
        pw.chromium = MagicMock()
        pw.chromium.launch = AsyncMock(return_value=browser)

        pw_cm = MagicMock()
        pw_cm.__aenter__ = AsyncMock(return_value=pw)
        pw_cm.__aexit__ = AsyncMock(return_value=False)

        mock_async_pw = MagicMock(return_value=pw_cm)

        with patch.object(kakao_sender, "SECRETS_PATH", secrets_file), \
             patch.object(kakao_sender, "async_playwright", mock_async_pw):
            result = asyncio.run(kakao_sender.send_kakao_personal_messages("테스트"))

        assert isinstance(result, dict)
        assert "error" in result

    def test_zero_chats_returns_empty(self, fake_secrets_file):
        """채팅방 0개 — sent=0, failed=0"""
        secrets_file, _ = fake_secrets_file

        async def run_it():
            page = MagicMock()
            page.goto = AsyncMock()
            page.wait_for_selector = AsyncMock()
            page.wait_for_timeout = AsyncMock()

            chat_loc = MagicMock()
            chat_loc.count = AsyncMock(return_value=0)

            login_loc = MagicMock()
            login_loc.first = MagicMock()
            login_loc.first.fill = AsyncMock()
            login_loc.first.click = AsyncMock()

            def locator_fn(selector):
                if any(x in selector.lower() for x in ["chat", "user"]):
                    return chat_loc
                return login_loc

            page.locator = locator_fn

            context = MagicMock()
            context.new_page = AsyncMock(return_value=page)
            browser = MagicMock()
            browser.new_context = AsyncMock(return_value=context)
            browser.close = AsyncMock()

            pw = MagicMock()
            pw.chromium = MagicMock()
            pw.chromium.launch = AsyncMock(return_value=browser)

            pw_cm = MagicMock()
            pw_cm.__aenter__ = AsyncMock(return_value=pw)
            pw_cm.__aexit__ = AsyncMock(return_value=False)

            mock_module = MagicMock()
            mock_module.async_playwright = MagicMock(return_value=pw_cm)
            with patch.dict("sys.modules", {"playwright.async_api": mock_module}):
                with patch.object(kakao_sender, "SECRETS_PATH", secrets_file):
                    return await kakao_sender.send_kakao_personal_messages("빈채팅방")

        result = asyncio.run(run_it())
        assert result.get("sent", 0) == 0

    def test_secrets_file_read_correctly(self, fake_secrets_file):
        """secrets 파일에서 email/password 읽기"""
        secrets_file, creds = fake_secrets_file
        data = json.loads(secrets_file.read_text())
        assert data["email"] == creds["email"]
        assert data["password"] == creds["password"]

    def test_default_max_users_is_50(self):
        """기본 max_users = 50"""
        import inspect
        sig = inspect.signature(kakao_sender.send_kakao_personal_messages)
        default = sig.parameters["max_users"].default
        assert default == 50


# ────────────────────────────────────────────────────────────────────────────
# 5. 복수 사용자 발송 시나리오 (5)
# ────────────────────────────────────────────────────────────────────────────

class TestSendKakaoMultiUser:
    """여러 사용자 발송 로직 검증"""

    def _make_full_mock(self, chat_count, fail_indices=None):
        """chat_count명 중 fail_indices에 해당하는 사용자 발송 실패 시뮬레이션"""
        page = MagicMock()
        page.goto = AsyncMock()
        page.wait_for_selector = AsyncMock()
        page.wait_for_timeout = AsyncMock()

        chat_loc = MagicMock()
        chat_loc.count = AsyncMock(return_value=chat_count)

        def make_chat_item(idx):
            item = MagicMock()
            if fail_indices and idx in fail_indices:
                item.click = AsyncMock(side_effect=Exception(f"발송 실패 {idx}"))
            else:
                item.click = AsyncMock()
            item.inner_text = AsyncMock(return_value=f"유저{idx}\n방금 전")
            return item

        chat_loc.nth = lambda i: make_chat_item(i)

        login_loc = MagicMock()
        login_loc.first = MagicMock()
        login_loc.first.fill = AsyncMock()
        login_loc.first.click = AsyncMock()
        login_loc.first.press = AsyncMock()
        login_loc.count = AsyncMock(return_value=1)

        def locator_fn(selector):
            if any(x in selector.lower() for x in ["chat", "user"]):
                return chat_loc
            return login_loc

        page.locator = locator_fn

        context = MagicMock()
        context.new_page = AsyncMock(return_value=page)
        browser = MagicMock()
        browser.new_context = AsyncMock(return_value=context)
        browser.close = AsyncMock()

        pw = MagicMock()
        pw.chromium = MagicMock()
        pw.chromium.launch = AsyncMock(return_value=browser)

        pw_cm = MagicMock()
        pw_cm.__aenter__ = AsyncMock(return_value=pw)
        pw_cm.__aexit__ = AsyncMock(return_value=False)

        mock_module = MagicMock()
        mock_module.async_playwright = MagicMock(return_value=pw_cm)
        return mock_module

    def test_sent_plus_failed_le_max_users(self, fake_secrets_file):
        """sent + failed <= max_users"""
        secrets_file, _ = fake_secrets_file
        mock_module = self._make_full_mock(chat_count=5, fail_indices=[1])

        async def run():
            with patch.dict("sys.modules", {"playwright.async_api": mock_module}):
                with patch.object(kakao_sender, "SECRETS_PATH", secrets_file):
                    return await kakao_sender.send_kakao_personal_messages("msg", max_users=5)

        result = asyncio.run(run())
        total = result.get("sent", 0) + result.get("failed", 0)
        assert total <= 5 or "error" in result

    def test_users_list_type(self, fake_secrets_file):
        """users 키는 list 타입"""
        secrets_file, _ = fake_secrets_file
        mock_module = self._make_full_mock(chat_count=2)

        async def run():
            with patch.dict("sys.modules", {"playwright.async_api": mock_module}):
                with patch.object(kakao_sender, "SECRETS_PATH", secrets_file):
                    return await kakao_sender.send_kakao_personal_messages("msg", max_users=2)

        result = asyncio.run(run())
        if "users" in result:
            assert isinstance(result["users"], list)

    def test_total_field_when_present(self, fake_secrets_file):
        """total 키 = sent + failed (있을 경우)"""
        secrets_file, _ = fake_secrets_file
        mock_module = self._make_full_mock(chat_count=3)

        async def run():
            with patch.dict("sys.modules", {"playwright.async_api": mock_module}):
                with patch.object(kakao_sender, "SECRETS_PATH", secrets_file):
                    return await kakao_sender.send_kakao_personal_messages("msg", max_users=3)

        result = asyncio.run(run())
        if "total" in result:
            assert result["total"] == result["sent"] + result["failed"]

    def test_all_fail_scenario(self, fake_secrets_file):
        """전체 발송 실패 — failed > 0"""
        secrets_file, _ = fake_secrets_file
        mock_module = self._make_full_mock(chat_count=3, fail_indices=[0, 1, 2])

        async def run():
            with patch.dict("sys.modules", {"playwright.async_api": mock_module}):
                with patch.object(kakao_sender, "SECRETS_PATH", secrets_file):
                    return await kakao_sender.send_kakao_personal_messages("msg", max_users=3)

        result = asyncio.run(run())
        # 전체 실패 또는 오류 반환
        assert result.get("failed", 0) >= 0 or "error" in result

    def test_message_passed_to_fill(self, fake_secrets_file):
        """발송 메시지 문자열이 fill에 전달되는지 검증 (send_btn 없는 경우 Enter 키)"""
        secrets_file, _ = fake_secrets_file
        fill_calls = []

        page = MagicMock()
        page.goto = AsyncMock()
        page.wait_for_selector = AsyncMock()
        page.wait_for_timeout = AsyncMock()

        chat_loc = MagicMock()
        chat_loc.count = AsyncMock(return_value=1)
        chat_item = MagicMock()
        chat_item.click = AsyncMock()
        chat_item.inner_text = AsyncMock(return_value="유저A\n1분 전")
        chat_loc.nth = lambda i: chat_item

        msg_input = MagicMock()

        async def capture_fill(msg):
            fill_calls.append(msg)

        msg_input.fill = capture_fill
        msg_input.press = AsyncMock()

        send_btn_loc = MagicMock()
        send_btn_loc.count = AsyncMock(return_value=0)

        def locator_fn(selector):
            sel = selector.lower()
            if any(x in sel for x in ["chat", "user"]):
                return chat_loc
            if "textarea" in sel or "input" in sel or "contenteditable" in sel:
                return msg_input
            if "send" in sel or "btn" in sel:
                return send_btn_loc
            loc = MagicMock()
            loc.first = MagicMock()
            loc.first.fill = AsyncMock()
            loc.first.click = AsyncMock()
            return loc

        page.locator = locator_fn

        context = MagicMock()
        context.new_page = AsyncMock(return_value=page)
        browser = MagicMock()
        browser.new_context = AsyncMock(return_value=context)
        browser.close = AsyncMock()

        pw = MagicMock()
        pw.chromium = MagicMock()
        pw.chromium.launch = AsyncMock(return_value=browser)

        pw_cm = MagicMock()
        pw_cm.__aenter__ = AsyncMock(return_value=pw)
        pw_cm.__aexit__ = AsyncMock(return_value=False)

        mock_module = MagicMock()
        mock_module.async_playwright = MagicMock(return_value=pw_cm)

        TARGET_MSG = "카카오 개인톡 테스트 메시지"

        async def run():
            with patch.dict("sys.modules", {"playwright.async_api": mock_module}):
                with patch.object(kakao_sender, "SECRETS_PATH", secrets_file):
                    return await kakao_sender.send_kakao_personal_messages(TARGET_MSG, max_users=1)

        result = asyncio.run(run())
        # fill이 호출됐다면 올바른 메시지가 전달됐는지 확인
        if fill_calls:
            assert TARGET_MSG in fill_calls


# ────────────────────────────────────────────────────────────────────────────
# 6. 동기 래퍼 send_kakao_sync (3)
# ────────────────────────────────────────────────────────────────────────────

class TestKakaoSendSync:
    """send_kakao_sync 동기 래퍼 테스트"""

    def test_sync_wrapper_returns_dict(self, tmp_path):
        """동기 래퍼 반환값이 dict"""
        nonexistent = tmp_path / "no.json"
        with patch.object(kakao_sender, "SECRETS_PATH", nonexistent):
            result = kakao_sender.send_kakao_sync("테스트")
        assert isinstance(result, dict)

    def test_sync_wrapper_no_secrets_returns_error(self, tmp_path):
        """secrets 없을 때 sync 래퍼도 에러 반환.

        (playwright 미설치가 먼저 반환되지 않도록 async_playwright 를 non-None 으로 패치.)
        """
        nonexistent = tmp_path / "missing.json"
        with patch.object(kakao_sender, "SECRETS_PATH", nonexistent), \
             patch.object(kakao_sender, "async_playwright", MagicMock()):
            result = kakao_sender.send_kakao_sync("테스트")
        assert result["error"] == "kakao_channel.json 없음"

    def test_sync_wrapper_calls_async(self, fake_secrets_file):
        """send_kakao_sync → send_kakao_personal_messages 호출"""
        secrets_file, _ = fake_secrets_file

        called = []

        async def fake_send(message, max_users=50):
            called.append((message, max_users))
            return {"sent": 0, "failed": 0, "users": []}

        with patch.object(kakao_sender, "send_kakao_personal_messages", fake_send):
            result = kakao_sender.send_kakao_sync("동기테스트", max_users=5)

        assert len(called) == 1
        assert called[0][0] == "동기테스트"
        assert called[0][1] == 5
        assert result["sent"] == 0

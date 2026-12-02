#!/usr/bin/env python3
"""
카카오 채널 1:1 대화 자동 발송 — 토니 PC 전용
GUI 브라우저로 실행 (headless=False)

사용법:
  python kakao_sender_pc.py "보낼 메시지"
  python kakao_sender_pc.py --test  (테스트 1명만)
"""
import asyncio
import json
import sys
import time
import os

# playwright 설치 확인
try:
    from playwright.async_api import async_playwright
except ImportError:
    print("playwright 설치 중...")
    os.system("pip install playwright")
    os.system("python -m playwright install chromium")
    from playwright.async_api import async_playwright


# 설정
KAKAO_EMAIL = "tak2154@naver.com"
KAKAO_PW = "a5145005"
CHANNEL_URL = "http://pf.kakao.com/_ljzxhK"
BROWSER_DATA = os.path.join(os.path.dirname(__file__), ".kakao_browser")


async def send_messages(message: str, test_mode: bool = False):
    """카카오 채널 1:1 대화방에 메시지 발송"""
    
    print("=" * 50)
    print("💛 카카오 채널 1:1 메시지 발송")
    print("=" * 50)
    
    async with async_playwright() as p:
        # GUI 브라우저 (headless=False — 토니가 볼 수 있음)
        ctx = await p.chromium.launch_persistent_context(
            BROWSER_DATA,
            headless=False,  # GUI 모드
            viewport={"width": 1280, "height": 800},
        )
        page = ctx.pages[0] if ctx.pages else await ctx.new_page()
        
        # ─── 1. 카카오 채널 관리자 로그인 ───
        print("\n[1/4] 카카오 채널 관리자 로그인...")
        await page.goto("https://business.kakao.com/dashboard/", wait_until="networkidle", timeout=30000)
        await page.wait_for_timeout(2000)
        
        # 로그인 필요한지 확인
        if "accounts.kakao.com" in page.url or "login" in page.url:
            print("  로그인 필요 — 카카오 계정 입력 중...")
            try:
                await page.fill('input[name="loginId"], #loginId', KAKAO_EMAIL)
                await page.fill('input[name="password"], #password', KAKAO_PW)
                
                # "이 브라우저 기억하기" 체크
                checkboxes = await page.query_selector_all('input[type="checkbox"]')
                for cb in checkboxes:
                    try: await cb.check()
                    except: pass
                
                btn = await page.query_selector('button[type="submit"]')
                if btn: await btn.click()
                
                print("  2차 인증이 필요하면 카카오톡에서 수락해주세요...")
                
                # 로그인 완료 대기 (최대 60초)
                for i in range(12):
                    await page.wait_for_timeout(5000)
                    if "accounts" not in page.url:
                        print("  ✅ 로그인 성공!")
                        break
                    print(f"  대기 중... ({(i+1)*5}초)")
                    
            except Exception as e:
                print(f"  로그인 오류: {e}")
                print("  수동으로 로그인해주세요. 로그인 후 Enter를 누르세요.")
                input()
        else:
            print("  ✅ 이미 로그인됨")
        
        # ─── 2. 1:1 채팅 페이지 이동 ───
        print("\n[2/4] 1:1 채팅 페이지 이동...")
        
        # 채널 관리 → 1:1 채팅
        chat_urls = [
            "https://business.kakao.com/dashboard/talk/chats",
            "https://business.kakao.com/dashboard/chats",
            "https://center-pf.kakao.com/talks",
        ]
        
        chat_found = False
        for url in chat_urls:
            try:
                await page.goto(url, wait_until="networkidle", timeout=15000)
                await page.wait_for_timeout(2000)
                text = await page.inner_text("body")
                if "찾을 수 없" not in text and len(text) > 200:
                    print(f"  ✅ 채팅 페이지: {page.url}")
                    chat_found = True
                    break
            except:
                continue
        
        if not chat_found:
            print("  ❌ 채팅 페이지를 찾을 수 없습니다.")
            print("  수동으로 1:1 채팅 페이지로 이동 후 Enter를 누르세요.")
            input()
        
        # ─── 3. 대화 목록 수집 ───
        print("\n[3/4] 대화 목록 수집...")
        await page.wait_for_timeout(2000)
        
        # 대화 항목 찾기
        selectors = [
            '.chat-list-item',
            '.talk-item', 
            '[class*="chat"] li',
            '[class*="talk"] li',
            '.conversation-item',
            'ul li',
        ]
        
        chat_items = None
        for sel in selectors:
            items = await page.query_selector_all(sel)
            if len(items) > 0:
                chat_items = items
                print(f"  대화 {len(items)}개 발견 (selector: {sel})")
                break
        
        if not chat_items:
            print("  대화 항목을 자동으로 찾을 수 없습니다.")
            print("  현재 페이지에서 대화 목록이 보이는지 확인해주세요.")
            text = await page.inner_text("body")
            print(f"  페이지 내용: {text[:300]}")
            await ctx.close()
            return {"sent": 0, "error": "대화 목록 없음"}
        
        # ─── 4. 메시지 발송 ───
        max_send = 1 if test_mode else len(chat_items)
        print(f"\n[4/4] 메시지 발송 시작 ({'테스트 1명' if test_mode else f'전체 {max_send}명'})...")
        print(f"  메시지: {message[:50]}...")
        
        sent = 0
        failed = 0
        
        for i in range(min(max_send, len(chat_items))):
            try:
                # 대화방 클릭
                item = chat_items[i]
                name = (await item.inner_text()).strip().split("\n")[0][:20]
                await item.click()
                await page.wait_for_timeout(1500)
                
                # 메시지 입력
                input_sel = [
                    'textarea',
                    'input[type="text"]',
                    '[contenteditable="true"]',
                    '.message-input',
                    '.chat-input',
                ]
                
                msg_input = None
                for sel in input_sel:
                    el = await page.query_selector(sel)
                    if el:
                        msg_input = el
                        break
                
                if msg_input:
                    await msg_input.fill(message)
                    await page.wait_for_timeout(500)
                    
                    # 전송 버튼 또는 Enter
                    send_btn = await page.query_selector('button.send, .btn-send, button[type="submit"]')
                    if send_btn:
                        await send_btn.click()
                    else:
                        await msg_input.press("Enter")
                    
                    sent += 1
                    print(f"  ✅ [{sent}] {name}")
                else:
                    failed += 1
                    print(f"  ❌ [{i+1}] {name} — 입력창 없음")
                
                # 사람처럼 간격
                await page.wait_for_timeout(2000)
                
            except Exception as e:
                failed += 1
                print(f"  ❌ [{i+1}] 오류: {str(e)[:50]}")
        
        print(f"\n{'=' * 50}")
        print(f"📊 발송 결과: {sent}명 성공 / {failed}명 실패")
        print(f"{'=' * 50}")
        
        # 브라우저 유지 (닫지 않음 — 토니가 확인)
        if sent > 0:
            print("\n브라우저를 닫으려면 Enter를 누르세요...")
            input()
        
        await ctx.close()
        return {"sent": sent, "failed": failed}


def main():
    if len(sys.argv) < 2:
        print("사용법: python kakao_sender_pc.py \"메시지 내용\"")
        print("        python kakao_sender_pc.py --test")
        return
    
    if sys.argv[1] == "--test":
        msg = "안녕하세요! 한국AI투자센터입니다. 테스트 메시지입니다."
        test = True
    else:
        msg = sys.argv[1]
        test = False
    
    result = asyncio.run(send_messages(msg, test_mode=test))
    print(f"\n결과: {json.dumps(result, ensure_ascii=False)}")


if __name__ == "__main__":
    main()

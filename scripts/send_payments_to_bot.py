#!/usr/bin/env python3
"""
카톡 입금내역을 가계부봇에 일괄 전송하는 스크립트
"""
import os
import time
import requests

BOT_TOKEN = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
CHAT_ID = 545308521
API_URL = f"https://api.telegram.org/bot{BOT_TOKEN}/sendMessage"

# 카톡에서 파싱한 입금 내역들 (최근순)
payments = [
    "김종욱 5",    # 4/23
    "오진이 5",    # 4/22
    "서민교 30",   # 4/19 (300만원)
    "서원석 3",    # 4/14
    "곽병석 5",    # 4/13
    "김신중 5",    # 4/14
    "임승재 5",    # 4/14
    "최신형 5",    # 4/16
    "김지훈 5",    # 4/17
    "김두승 5",    # 4/3
    "윤면 5",      # 4/3
    "김찬섭 5",    # 4/4
    "박정수 2.5",  # 4/5
]

def send_to_bot(message):
    """텔레그램 봇에게 메시지 전송"""
    try:
        response = requests.post(API_URL, json={
            "chat_id": CHAT_ID,
            "text": message
        }, timeout=10)
        
        if response.status_code == 200:
            print(f"✅ 전송 성공: {message}")
            return True
        else:
            print(f"❌ 전송 실패: {message} - {response.text}")
            return False
    except Exception as e:
        print(f"❌ 오류 발생: {message} - {e}")
        return False

def main():
    print("🤖 카톡 입금내역을 가계부봇에 일괄 전송 시작...")
    
    success_count = 0
    
    for payment in payments:
        print(f"📤 전송 중: {payment}")
        
        if send_to_bot(payment):
            success_count += 1
        
        # 봇이 처리할 시간을 주기 위해 잠시 대기
        time.sleep(1)
    
    print(f"\n✨ 전송 완료: {success_count}/{len(payments)}건 성공")

if __name__ == "__main__":
    main()
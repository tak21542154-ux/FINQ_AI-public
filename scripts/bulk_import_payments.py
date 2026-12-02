#!/usr/bin/env python3
"""
카톡 전체 입금내역을 파싱하여 가계부봇에 일괄 등록
"""
import re
import sqlite3
from datetime import date
from pathlib import Path

# 가계부봇 DB 경로
DB_PATH = Path(__file__).resolve().parent.parent / "payment-bot" / "payment.db"

# 카톡 내역에서 추출한 모든 입금 데이터
payment_data = [
    # 2022년
    ("이석훈", 170, "2022-02-04"),
    ("박지홍", 150, "2022-02-04"),
    ("박현철", 100, "2022-02-08"),
    ("이태윤", 10, "2022-02-08"),
    ("김주성", 100, "2022-02-09"),
    ("지수현", 200, "2022-02-11"),
    ("이해준", 50, "2022-02-11"),  # 김미경 예약금
    ("김경규", 200, "2022-02-14"),
    ("정일심", 150, "2022-02-15"),
    ("신동철", 170, "2022-02-15"),  # 20 + 150 총합
    ("이나리", 10, "2022-02-15"),
    ("이영길", 10, "2022-02-16"),
    ("여정구", 10, "2022-02-16"),
    ("김미경", 300, "2022-02-17"),  # 골드 200 + 추가 100
    ("성경희", 500, "2022-02-18"),  # 대전 골드
    ("유지훈", 10, "2022-02-19"),
    ("강성모", 200, "2022-02-23"),
    ("유광열", 400, "2022-02-24"),
    ("이정우", 100, "2022-02-25"),
    ("김윤선", 120, "2022-02-25"),
    ("전성원", 100, "2022-02-26"),
    ("진옥현", 100, "2022-03-03"),
    ("여정구", 50, "2022-03-03"),  # 추가
    ("우병년", 500, "2022-03-08"),
    ("함현우", 100, "2022-03-14"),
    ("김진섭", 100, "2022-03-15"),
    ("최충", 100, "2022-03-16"),
    ("김종준", 100, "2022-03-17"),
    ("강희성", 100, "2022-03-17"),
    ("김경훈", 200, "2022-03-17"),
    ("공리원", 100, "2022-03-17"),
    ("염지호", 100, "2022-03-18"),
    ("김찬웅", 100, "2022-03-18"),  # 20 + 80 총합
    ("강성모", 100, "2022-03-18"),  # 추가
    ("권순오", 30, "2022-03-21"),
    ("강용호", 100, "2022-03-21"),
    ("박준석", 100, "2022-03-21"),  # 8 + 92 총합
    ("이영길", 54, "2022-03-21"),
    ("조일준", 100, "2022-03-21"),
    ("김찬웅", 80, "2022-03-21"),  # 총 100
    ("이종진", 8, "2022-03-22"),
    ("황대현", 140, "2022-03-22"),  # 40 + 100 총합
    ("우병년", 200, "2022-03-23"),
    ("이사라", 200, "2022-03-24"),
    ("권경옥", 200, "2022-03-25"),  # 150 + 50 총합
    ("임영범", 700, "2022-03-28"),
    ("황주성", 100, "2022-03-28"),
    ("유지훈", 30, "2022-03-29"),  # 10 + 20 총합
    ("홍영신", 200, "2022-03-29"),
    ("권순오", 300, "2022-03-31"),
    ("박정모", 100, "2022-04-01"),
    ("박지홍", 180, "2022-04-01"),
    
    # 2023년 (일부 주요 건만)
    ("서원석", 100, "2023-05-18"),
    ("김한영", 50, "2023-05-18"),
    ("나여진", 200, "2023-05-21"),
    ("이교인", 70, "2023-05-23"),
    ("김창현", 200, "2023-05-25"),
    ("이동현", 100, "2023-05-25"),
    ("김종수", 200, "2023-05-30"),
    ("이동희", 300, "2023-05-30"),
    ("김태홍", 10, "2023-05-30"),
    ("김주홍", 100, "2023-05-30"),
    ("김민재", 200, "2023-05-31"),
    ("김형권", 100, "2023-05-31"),
    ("이종진", 100, "2023-06-01"),
    
    # 2024년 (주요 건)
    ("열광한우", 100, "2024-01-05"),
    ("예지훈", 10, "2024-01-08"),
    ("김두승", 300, "2024-01-08"),
    ("윤여찬", 300, "2024-01-09"),
    ("오진이", 10, "2024-01-10"),
    ("예지훈", 300, "2024-01-10"),
    ("이을환", 10, "2024-01-10"),
    ("최해찬", 30, "2024-01-11"),
    ("열광한우", 150, "2024-01-18"),  # 추가매출
    
    # 2025년 (주요 건)
    ("서원석", 3.3, "2025-02-15"),
    ("오진이", 5, "2025-02-19"),
    ("서종우", 5, "2025-02-24"),
    ("이지상", 5, "2025-02-24"),
    ("김찬섭", 5, "2025-02-26"),
    ("강성모", 5, "2025-02-26"),
    ("김종근", 5, "2025-03-02"),
    ("오정민", 5, "2025-03-04"),
    ("박정수", 2.5, "2025-03-05"),
    ("김창현", 5, "2025-03-06"),
    ("이교인", 5, "2025-03-06"),
    ("서원석", 3.3, "2025-03-10"),
    
    # 2026년 (최근)
    ("김종욱", 5, "2026-04-23"),
    ("오진이", 5, "2026-04-22"),
    ("서민교", 300, "2026-04-19"),  # 수정됨
    ("서원석", 3, "2026-04-14"),
    ("곽병석", 5, "2026-04-13"),
    ("김신중", 5, "2026-04-14"),
    ("임승재", 5, "2026-04-14"),
    ("최신형", 5, "2026-04-16"),
    ("김지훈", 5, "2026-04-17"),
    ("김두승", 5, "2026-04-03"),
    ("윤면", 5, "2026-04-03"),
    ("김찬섭", 5, "2026-04-04"),
    ("박정수", 2.5, "2026-04-05"),
]

def init_payment_bot_db():
    """가계부봇 DB 초기화 확인"""
    conn = sqlite3.connect(DB_PATH)
    
    # payments 테이블 존재 확인
    cursor = conn.execute("""
        SELECT name FROM sqlite_master 
        WHERE type='table' AND name='payments'
    """)
    
    if not cursor.fetchone():
        print("❌ payments 테이블이 없습니다. 봇을 먼저 실행하세요.")
        conn.close()
        return False
    
    conn.close()
    return True

def insert_payment_batch(payments):
    """입금 내역 일괄 삽입"""
    conn = sqlite3.connect(DB_PATH)
    
    success_count = 0
    error_count = 0
    
    for name, amount, payment_date in payments:
        try:
            # 중복 체크 (같은 이름, 금액, 날짜)
            cursor = conn.execute("""
                SELECT id FROM payments 
                WHERE name = ? AND amount = ? AND payment_date = ?
            """, (name, amount, payment_date))
            
            if cursor.fetchone():
                print(f"⚠️ 중복: {name} {amount}만원 ({payment_date})")
                continue
            
            # 신규 삽입
            conn.execute("""
                INSERT INTO payments (name, amount, months, payment_date, created_at)
                VALUES (?, ?, 1, ?, datetime('now'))
            """, (name, amount, payment_date))
            
            print(f"✅ 등록: {name} {amount}만원 ({payment_date})")
            success_count += 1
            
        except Exception as e:
            print(f"❌ 오류: {name} {amount}만원 - {e}")
            error_count += 1
    
    conn.commit()
    conn.close()
    
    return success_count, error_count

def generate_summary():
    """매출 요약 생성"""
    conn = sqlite3.connect(DB_PATH)
    
    # 월별 매출 요약
    cursor = conn.execute("""
        SELECT strftime('%Y-%m', payment_date) as month,
               COUNT(*) as count,
               SUM(amount) as total_amount
        FROM payments
        WHERE cancelled = 0
        GROUP BY month
        ORDER BY month DESC
        LIMIT 12
    """)
    
    monthly_data = cursor.fetchall()
    
    # 전체 통계
    cursor = conn.execute("""
        SELECT COUNT(*) as total_count,
               SUM(amount) as total_amount,
               AVG(amount) as avg_amount
        FROM payments
        WHERE cancelled = 0
    """)
    
    total_stats = cursor.fetchone()
    conn.close()
    
    return monthly_data, total_stats

def main():
    print("🤖 카톡 입금내역 일괄등록 시작...")
    
    # DB 초기화 확인
    if not init_payment_bot_db():
        return
    
    # 일괄 삽입
    success_count, error_count = insert_payment_batch(payment_data)
    
    # 결과 요약
    monthly_data, total_stats = generate_summary()
    
    print(f"\n📊 처리 결과:")
    print(f"✅ 성공: {success_count}건")
    print(f"❌ 실패: {error_count}건")
    print(f"📈 총 등록: {total_stats[0]}건")
    print(f"💰 총 매출: {total_stats[1]:,.1f}만원")
    print(f"📊 평균: {total_stats[2]:.1f}만원")
    
    print(f"\n📅 최근 12개월 매출:")
    for month, count, amount in monthly_data[:6]:
        print(f"  {month}: {count}건, {amount:,.1f}만원")
    
    print(f"\n✨ 카톡 입금내역 일괄등록 완료!")

if __name__ == "__main__":
    main()
"""
Mock 데이터 시드 스크립트
실행: python scripts/seed.py
"""
import sys
import os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.db.database import engine, SessionLocal, Base
from app.models.models import User, Account, Holding, Order, Strategy, Stock, Watchlist, News, Disclosure, Message
from app.core.security import get_password_hash
from datetime import datetime, timedelta
import random
import string


def seed():
    # Create tables
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()

    try:
        # ── Users ──────────────────────────────────────────
        print("👤 사용자 생성 중...")

        admin = User(
            username="admin",
            email="admin@alphasystem.kr",
            hashed_password=get_password_hash("admin1234"),
            full_name="관리자",
            is_active=True,
            is_admin=True,
        )
        user1 = User(
            username="test",
            email="test@alphasystem.kr",
            hashed_password=get_password_hash("test1234"),
            full_name="테스트 사용자",
            is_active=True,
            is_admin=False,
        )
        user2 = User(
            username="tony",
            email="tony@alphasystem.kr",
            hashed_password=get_password_hash("tony1234"),
            full_name="Tony Stark",
            is_active=True,
            is_admin=False,
        )
        db.add_all([admin, user1, user2])
        db.flush()

        # ── Accounts ───────────────────────────────────────
        print("💰 계좌 생성 중...")

        def make_account(user_id, total, invested, profit, profit_rate, daily, daily_rate):
            return Account(
                user_id=user_id,
                account_number="".join(random.choices(string.digits, k=12)),
                total_assets=total,
                cash_balance=total - invested,
                invested_amount=invested,
                total_profit=profit,
                total_profit_rate=profit_rate,
                daily_profit=daily,
                daily_profit_rate=daily_rate,
            )

        acct_admin = make_account(admin.id, 50_000_000, 30_000_000, 2_500_000, 5.0, 150_000, 0.5)
        acct_test = make_account(user1.id, 10_000_000, 6_000_000, 850_000, 8.5, -120_000, -1.2)
        acct_tony = make_account(user2.id, 100_000_000, 75_000_000, 8_500_000, 8.5, 320_000, 0.43)
        db.add_all([acct_admin, acct_test, acct_tony])
        db.flush()

        # ── Stocks ─────────────────────────────────────────
        print("📈 종목 데이터 생성 중...")

        stocks_data = [
            ("005930", "삼성전자", "KOSPI", "반도체", 75600, 74800),
            ("000660", "SK하이닉스", "KOSPI", "반도체", 190500, 188000),
            ("035420", "NAVER", "KOSPI", "인터넷", 214500, 216000),
            ("051910", "LG화학", "KOSPI", "화학", 382000, 378000),
            ("006400", "삼성SDI", "KOSPI", "2차전지", 431000, 435000),
            ("035720", "카카오", "KOSPI", "인터넷", 51800, 52500),
            ("207940", "삼성바이오로직스", "KOSPI", "바이오", 892000, 880000),
            ("068270", "셀트리온", "KOSPI", "바이오", 196500, 194000),
            ("105560", "KB금융", "KOSPI", "금융", 67800, 67200),
            ("055550", "신한지주", "KOSPI", "금융", 42300, 41900),
            ("373220", "LG에너지솔루션", "KOSPI", "2차전지", 415000, 410000),
            ("000270", "기아", "KOSPI", "자동차", 108500, 107000),
            ("005380", "현대차", "KOSPI", "자동차", 253000, 250000),
            ("066570", "LG전자", "KOSPI", "전자", 118000, 116500),
            ("003670", "포스코홀딩스", "KOSPI", "철강", 423000, 420000),
            ("247540", "에코프로비엠", "KOSDAQ", "2차전지", 185000, 182000),
            ("086520", "에코프로", "KOSDAQ", "2차전지", 892000, 880000),
            ("091990", "셀트리온헬스케어", "KOSDAQ", "바이오", 68400, 67000),
            ("196170", "알테오젠", "KOSDAQ", "바이오", 285000, 280000),
            ("095340", "ISC", "KOSDAQ", "반도체", 42500, 41800),
        ]

        stock_objects = []
        for code, name, market, sector, curr, prev in stocks_data:
            change = curr - prev
            change_rate = round((change / prev) * 100, 2)
            s = Stock(
                code=code, name=name, market=market, sector=sector,
                current_price=curr, prev_close=prev,
                change=change, change_rate=change_rate,
                volume=random.randint(500_000, 10_000_000),
                market_cap=curr * random.randint(50_000_000, 5_000_000_000),
            )
            stock_objects.append(s)
        db.add_all(stock_objects)
        db.flush()

        # ── Holdings ───────────────────────────────────────
        print("📊 보유종목 생성 중...")

        holdings_data = [
            (acct_tony.id, "005930", "삼성전자", 200, 72000, 75600),
            (acct_tony.id, "000660", "SK하이닉스", 50, 180000, 190500),
            (acct_tony.id, "035420", "NAVER", 30, 200000, 214500),
            (acct_tony.id, "207940", "삼성바이오로직스", 5, 850000, 892000),
            (acct_test.id, "005930", "삼성전자", 50, 73000, 75600),
            (acct_test.id, "247540", "에코프로비엠", 10, 170000, 185000),
        ]

        for acct_id, code, name, qty, avg, curr in holdings_data:
            profit = (curr - avg) * qty
            profit_rate = round(((curr - avg) / avg) * 100, 2)
            h = Holding(
                account_id=acct_id, stock_code=code, stock_name=name,
                quantity=qty, avg_price=avg, current_price=curr,
                eval_amount=curr * qty, profit=profit, profit_rate=profit_rate,
            )
            db.add(h)

        # ── Orders ─────────────────────────────────────────
        print("📋 주문 내역 생성 중...")

        for user in [user1, user2]:
            for i in range(10):
                stock = random.choice(stocks_data)
                otype = random.choice(["BUY", "SELL"])
                price = stock[4] * random.uniform(0.98, 1.02)
                qty = random.randint(10, 100)
                status = random.choice(["EXECUTED", "EXECUTED", "CANCELLED", "PENDING"])
                created = datetime.now() - timedelta(days=random.randint(0, 30))
                order = Order(
                    user_id=user.id,
                    order_number="ORD" + "".join(random.choices(string.digits, k=12)),
                    stock_code=stock[0],
                    stock_name=stock[1],
                    order_type=otype,
                    order_price=round(price, 0),
                    order_quantity=qty,
                    executed_price=round(price * random.uniform(0.99, 1.01), 0) if status == "EXECUTED" else None,
                    executed_quantity=qty if status == "EXECUTED" else 0,
                    status=status,
                    created_at=created,
                    executed_at=created + timedelta(minutes=random.randint(1, 30)) if status == "EXECUTED" else None,
                )
                db.add(order)

        # ── Strategies ─────────────────────────────────────
        print("🤖 전략 생성 중...")

        strategies_data = [
            (user2.id, "모멘텀 전략", "상승 모멘텀 추종 전략", "MOMENTUM", True, {"lookback": 20, "threshold": 0.05}),
            (user2.id, "평균 회귀", "볼린저밴드 기반 평균회귀", "MEAN_REVERSION", False, {"period": 20, "std_dev": 2}),
            (user2.id, "브레이크아웃", "52주 신고가 돌파 전략", "BREAKOUT", True, {"period": 52, "volume_factor": 1.5}),
            (user1.id, "단기 추세", "5/20일 이평선 교차 전략", "MOMENTUM", True, {"fast": 5, "slow": 20}),
        ]

        for uid, name, desc, stype, active, settings in strategies_data:
            s = Strategy(
                user_id=uid, name=name, description=desc,
                strategy_type=stype, is_active=active, settings=settings,
                performance={
                    "win_rate": round(random.uniform(45, 75), 1),
                    "total_return": round(random.uniform(-5, 25), 2),
                    "max_drawdown": round(random.uniform(3, 15), 2),
                    "trade_count": random.randint(20, 200),
                },
            )
            db.add(s)

        # ── Watchlist ──────────────────────────────────────
        print("⭐ 관심종목 생성 중...")

        watchlist_stocks = [("005930", "삼성전자"), ("000660", "SK하이닉스"), ("035420", "NAVER"), ("247540", "에코프로비엠")]
        for code, name in watchlist_stocks:
            db.add(Watchlist(user_id=user2.id, stock_code=code, stock_name=name))
        db.add(Watchlist(user_id=user1.id, stock_code="005930", stock_name="삼성전자"))

        # ── News ───────────────────────────────────────────
        print("📰 뉴스 생성 중...")

        news_data = [
            ("삼성전자, 3나노 수율 개선 소식에 강세", "삼성전자가 3나노 공정 수율을 70% 이상으로 끌어올리며 반도체 경쟁력 강화", "한국경제", ["005930"]),
            ("KOSPI 2650선 돌파…외국인 순매수 지속", "코스피지수가 외국인 매수세에 힘입어 2650선을 돌파했다.", "조선비즈", []),
            ("에코프로비엠, 2차전지 수주 잔고 10조 돌파", "에코프로비엠이 글로벌 완성차 업체로부터 추가 수주 물량을 확보했다.", "매일경제", ["247540"]),
            ("SK하이닉스 HBM3E 독점 공급 계약 체결", "SK하이닉스가 엔비디아와 HBM3E 독점 공급 계약을 맺었다.", "연합뉴스", ["000660"]),
            ("NAVER, AI 검색 서비스 '클로바X' 업그레이드", "NAVER가 자사 AI 검색 서비스를 고도화해 구글과의 경쟁을 강화한다.", "IT조선", ["035420"]),
            ("카카오페이, 해외 결제 서비스 출시", "카카오페이가 일본, 동남아 지역 오프라인 결제를 지원한다.", "디지털타임스", ["035720"]),
            ("셀트리온, 바이오시밀러 유럽 승인 획득", "셀트리온의 바이오시밀러 CT-P17이 유럽의약품청 승인을 받았다.", "바이오스펙테이터", ["068270"]),
            ("코스닥 시총 상위 10종목 리밸런싱 발표", "코스닥 시가총액 상위 구성 종목이 분기 리밸런싱을 통해 조정됐다.", "연합인포맥스", []),
        ]

        for i, (title, summary, source, stocks) in enumerate(news_data):
            n = News(
                title=title, summary=summary, source=source,
                url=f"https://news.alphasystem.kr/article/{i+1}",
                related_stocks=stocks,
                published_at=datetime.now() - timedelta(hours=random.randint(1, 72)),
            )
            db.add(n)

        # ── Disclosures ────────────────────────────────────
        print("📢 공시 생성 중...")

        disclosure_data = [
            ("005930", "삼성전자", "주요사항보고서(분기보고서)", "분기보고서"),
            ("000660", "SK하이닉스", "임원·주요주주특정증권등 소유상황보고서", "소유상황"),
            ("035420", "NAVER", "주주총회소집공고", "주주총회"),
            ("247540", "에코프로비엠", "단일판매·공급계약체결", "공급계약"),
            ("068270", "셀트리온", "임상시험결과보고서", "임상결과"),
            (None, None, "[공지] 2024년 주식시장 거래 시간 변경 안내", "거래소공시"),
        ]

        for stock_code, stock_name, title, dtype in disclosure_data:
            d = Disclosure(
                stock_code=stock_code, stock_name=stock_name,
                title=title, disclosure_type=dtype,
                url=f"https://dart.fss.or.kr/dsaf001/main.do",
                submitted_at=datetime.now() - timedelta(hours=random.randint(1, 48)),
            )
            db.add(d)

        # ── Messages ───────────────────────────────────────
        print("💬 메시지 생성 중...")

        messages_data = [
            (None, "SYSTEM", "알파시스템 서비스 점검 안내", "2024년 매월 첫째 주 일요일 새벽 2시~4시 정기 점검이 있습니다."),
            (None, "INFO", "신규 전략 템플릿 추가", "모멘텀 투자, 평균회귀 등 5가지 신규 전략 템플릿이 추가되었습니다."),
            (user2.id, "ALERT", "목표가 달성 알림 - 삼성전자", "삼성전자(005930)가 설정하신 목표가 75,000원에 도달했습니다."),
            (user2.id, "ALERT", "손절가 경고 - 카카오", "카카오(035720)가 설정하신 손절가 50,000원에 근접했습니다."),
            (user1.id, "ALERT", "주문 체결 알림", "삼성전자 50주 매수 주문이 체결되었습니다. (75,600원)"),
            (None, "INFO", "공시 업데이트", "에코프로비엠 단일판매·공급계약체결 공시가 등록되었습니다."),
        ]

        for uid, mtype, title, content in messages_data:
            m = Message(user_id=uid, message_type=mtype, title=title, content=content)
            db.add(m)

        db.commit()
        print("\n✅ 시드 데이터 생성 완료!")
        print("\n📌 테스트 계정:")
        print("  admin / admin1234  (관리자)")
        print("  test  / test1234   (일반 사용자)")
        print("  tony  / tony1234   (일반 사용자)")

    except Exception as e:
        db.rollback()
        print(f"❌ 오류 발생: {e}")
        raise
    finally:
        db.close()


if __name__ == "__main__":
    seed()

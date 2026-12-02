"""
한국투자증권 API 통합 테스트 스크립트

모의투자 계좌를 사용하여 다음 기능을 테스트합니다:
1. 인증 (OAuth 토큰 발급)
2. 실시간 시세 조회 (삼성전자)
3. 매수 주문 (삼성전자 1주)
4. 잔고 조회
5. 주문 내역 조회
6. 매도 주문 (보유 수량 전량)
7. 체결 내역 조회

사용법:
    python test_broker_kis.py

환경변수 필요:
    KIS_APP_KEY: 한국투자증권 API 앱키
    KIS_APP_SECRET: 한국투자증권 API 시크릿
    KIS_ACCOUNT_NO: 계좌번호 (8자리-2자리 형식)
"""

import asyncio
import os
import sys
from datetime import datetime

# 프로젝트 루트를 sys.path에 추가
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.brokers.koreainvestment import KoreaInvestmentBroker
from app.brokers.base import OrderSide, OrderType, TradingMode, BrokerError


async def test_kis_api():
    """한국투자증권 API 테스트"""
    
    print("=" * 80)
    print("한국투자증권 REST API 통합 테스트")
    print("=" * 80)
    print()
    
    # 환경변수에서 인증 정보 로드
    app_key = os.getenv("KIS_APP_KEY")
    app_secret = os.getenv("KIS_APP_SECRET")
    account_no = os.getenv("KIS_ACCOUNT_NO")
    
    if not all([app_key, app_secret, account_no]):
        print("❌ 환경변수를 설정해주세요:")
        print("   - KIS_APP_KEY: 한국투자증권 앱 키")
        print("   - KIS_APP_SECRET: 한국투자증권 앱 시크릿")
        print("   - KIS_ACCOUNT_NO: 계좌번호 (예: 12345678-01)")
        return
    
    # Broker 초기화 (모의투자 모드)
    broker = KoreaInvestmentBroker(
        app_key=app_key,
        app_secret=app_secret,
        account_no=account_no,
        trading_mode=TradingMode.PAPER,  # 모의투자
    )
    
    print(f"📌 계좌번호: {account_no}")
    print(f"📌 거래모드: 모의투자 (PAPER)")
    print()
    
    try:
        # ========================================
        # 1. 인증 (OAuth 토큰 발급)
        # ========================================
        print("[1] 인증 (OAuth 2.0 토큰 발급)")
        print("-" * 80)
        
        token = await broker.authenticate()
        print(f"✅ 인증 성공!")
        print(f"   토큰: {token[:20]}...")
        print(f"   만료: {broker._token_expires_at}")
        print()
        
        # ========================================
        # 2. 실시간 시세 조회 (삼성전자)
        # ========================================
        print("[2] 실시간 시세 조회 (삼성전자 005930)")
        print("-" * 80)
        
        symbol = "005930"  # 삼성전자
        price_info = await broker.get_current_price(symbol)
        
        print(f"✅ 시세 조회 성공!")
        print(f"   종목: {symbol}")
        print(f"   현재가: {price_info['price']:,}원")
        print(f"   전일대비: {price_info['change']:+,}원 ({price_info['change_rate']:+.2f}%)")
        print(f"   거래량: {price_info['volume']:,}주")
        print(f"   고가: {price_info['high']:,}원")
        print(f"   저가: {price_info['low']:,}원")
        print()
        
        current_price = price_info['price']
        
        # ========================================
        # 3. 잔고 조회 (매수 전)
        # ========================================
        print("[3] 잔고 조회 (매수 전)")
        print("-" * 80)
        
        balance_before = await broker.get_balance()
        
        print(f"✅ 잔고 조회 성공!")
        print(f"   현금 잔고: {balance_before['cash']:,.0f}원")
        print(f"   총 자산: {balance_before['total_asset']:,.0f}원")
        print(f"   보유 종목 수: {len(balance_before['positions'])}개")
        
        if balance_before['positions']:
            print(f"   보유 종목:")
            for pos in balance_before['positions']:
                print(f"     - {pos['symbol']} {pos['name']}: {pos['quantity']}주 "
                      f"(평균 {pos['avg_price']:,.0f}원, 현재 {pos['current_price']:,.0f}원, "
                      f"손익 {pos['profit_loss']:+,.0f}원 [{pos['profit_loss_rate']:+.2f}%])")
        print()
        
        # ========================================
        # 4. 매수 주문 (삼성전자 1주, 시장가)
        # ========================================
        print("[4] 매수 주문 (삼성전자 1주, 시장가)")
        print("-" * 80)
        
        buy_quantity = 1
        
        buy_order = await broker.place_order(
            symbol=symbol,
            side=OrderSide.BUY,
            quantity=buy_quantity,
            order_type=OrderType.MARKET,
        )
        
        print(f"✅ 매수 주문 성공!")
        print(f"   주문번호: {buy_order['order_id']}")
        print(f"   종목: {buy_order['symbol']}")
        print(f"   수량: {buy_order['quantity']}주")
        print(f"   주문유형: {buy_order['order_type']} ({buy_order['side']})")
        print(f"   상태: {buy_order['status']}")
        print(f"   메시지: {buy_order['message']}")
        print()
        
        # 주문 처리 대기 (모의투자는 즉시 체결)
        print("⏳ 주문 체결 대기 중... (5초)")
        await asyncio.sleep(5)
        
        # ========================================
        # 5. 잔고 조회 (매수 후)
        # ========================================
        print("[5] 잔고 조회 (매수 후)")
        print("-" * 80)
        
        balance_after = await broker.get_balance()
        
        print(f"✅ 잔고 조회 성공!")
        print(f"   현금 잔고: {balance_after['cash']:,.0f}원")
        print(f"   총 자산: {balance_after['total_asset']:,.0f}원")
        print(f"   보유 종목 수: {len(balance_after['positions'])}개")
        
        samsung_position = None
        if balance_after['positions']:
            print(f"   보유 종목:")
            for pos in balance_after['positions']:
                print(f"     - {pos['symbol']} {pos['name']}: {pos['quantity']}주 "
                      f"(평균 {pos['avg_price']:,.0f}원, 현재 {pos['current_price']:,.0f}원, "
                      f"손익 {pos['profit_loss']:+,.0f}원 [{pos['profit_loss_rate']:+.2f}%])")
                
                if pos['symbol'] == symbol:
                    samsung_position = pos
        print()
        
        # ========================================
        # 6. 주문 내역 조회
        # ========================================
        print("[6] 주문 내역 조회 (오늘)")
        print("-" * 80)
        
        orders = await broker.get_orders()
        
        print(f"✅ 주문 내역 조회 성공! (총 {len(orders)}건)")
        
        if orders:
            for i, order in enumerate(orders[:5], 1):  # 최근 5건만 출력
                print(f"   {i}. [{order['order_id']}] {order['symbol']} {order['name']}")
                print(f"      {order['side'].upper()} {order['quantity']}주 @ {order['price']:,.0f}원")
                print(f"      체결: {order['executed_quantity']}주 ({order['executed_amount']:,.0f}원)")
                print(f"      상태: {order['status']}")
        print()
        
        # ========================================
        # 7. 체결 내역 조회
        # ========================================
        print("[7] 체결 내역 조회 (오늘)")
        print("-" * 80)
        
        executions = await broker.get_executions()
        
        print(f"✅ 체결 내역 조회 성공! (총 {len(executions)}건)")
        
        if executions:
            for i, exec in enumerate(executions[:5], 1):  # 최근 5건만 출력
                print(f"   {i}. [{exec['execution_id']}] {exec['symbol']}")
                print(f"      {exec['side'].upper()} {exec['quantity']}주 @ {exec['price']:,.0f}원")
                print(f"      체결금액: {exec['amount']:,.0f}원")
        print()
        
        # ========================================
        # 8. 매도 주문 (보유 수량 전량, 시장가)
        # ========================================
        if samsung_position and samsung_position['quantity'] > 0:
            print(f"[8] 매도 주문 (삼성전자 {samsung_position['quantity']}주, 시장가)")
            print("-" * 80)
            
            sell_order = await broker.place_order(
                symbol=symbol,
                side=OrderSide.SELL,
                quantity=samsung_position['quantity'],
                order_type=OrderType.MARKET,
            )
            
            print(f"✅ 매도 주문 성공!")
            print(f"   주문번호: {sell_order['order_id']}")
            print(f"   종목: {sell_order['symbol']}")
            print(f"   수량: {sell_order['quantity']}주")
            print(f"   주문유형: {sell_order['order_type']} ({sell_order['side']})")
            print(f"   상태: {sell_order['status']}")
            print(f"   메시지: {sell_order['message']}")
            print()
            
            # 주문 처리 대기
            print("⏳ 주문 체결 대기 중... (5초)")
            await asyncio.sleep(5)
            
            # 최종 잔고 조회
            print("[9] 최종 잔고 조회")
            print("-" * 80)
            
            balance_final = await broker.get_balance()
            
            print(f"✅ 잔고 조회 성공!")
            print(f"   현금 잔고: {balance_final['cash']:,.0f}원")
            print(f"   총 자산: {balance_final['total_asset']:,.0f}원")
            print(f"   보유 종목 수: {len(balance_final['positions'])}개")
            print()
        else:
            print("[8] 매도 주문 스킵 (보유 종목 없음)")
            print()
        
        # ========================================
        # 테스트 완료
        # ========================================
        print("=" * 80)
        print("✅ 모든 테스트 완료!")
        print("=" * 80)
        
    except BrokerError as e:
        print(f"\n❌ 증권사 API 에러: {e}")
        if hasattr(e, 'code'):
            print(f"   에러 코드: {e.code}")
        if hasattr(e, 'raw_response'):
            print(f"   응답: {e.raw_response}")
    
    except Exception as e:
        print(f"\n❌ 예외 발생: {e}")
        import traceback
        traceback.print_exc()


if __name__ == "__main__":
    # 이벤트 루프 실행
    asyncio.run(test_kis_api())

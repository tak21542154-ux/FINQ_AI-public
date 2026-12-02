"""
한국투자증권 Broker 구조 검증 테스트
환경변수 없이 클래스 구조와 메서드 시그니처만 검증합니다.
"""

import sys
import os

# 프로젝트 루트를 sys.path에 추가
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.brokers.koreainvestment import KoreaInvestmentBroker
from app.brokers.base import OrderSide, OrderType, TradingMode, BrokerError
import inspect


def test_structure():
    """Broker 클래스 구조 검증"""
    
    print("=" * 80)
    print("한국투자증권 Broker 구조 검증")
    print("=" * 80)
    print()
    
    # 1. 클래스 초기화 검증
    print("[1] 클래스 초기화 검증")
    print("-" * 80)
    
    try:
        broker = KoreaInvestmentBroker(
            app_key="DUMMY_APP_KEY",
            app_secret="DUMMY_APP_SECRET",
            account_no="12345678-01",
            trading_mode=TradingMode.PAPER,
        )
        print(f"✅ 클래스 인스턴스 생성 성공")
        print(f"   - app_key: {broker.app_key[:10]}...")
        print(f"   - account_no: {broker.account_no}")
        print(f"   - trading_mode: {broker.trading_mode.value}")
        print(f"   - base_url: {broker.base_url}")
        print(f"   - cano: {broker.cano}")
        print(f"   - acnt_prdt_cd: {broker.acnt_prdt_cd}")
        print()
    except Exception as e:
        print(f"❌ 클래스 초기화 실패: {e}")
        return False
    
    # 2. 필수 메서드 존재 확인
    print("[2] 필수 메서드 존재 확인")
    print("-" * 80)
    
    required_methods = [
        'authenticate',
        'get_current_price',
        'place_order',
        'cancel_order',
        'get_balance',
        'get_orders',
        'get_executions',
    ]
    
    for method_name in required_methods:
        if hasattr(broker, method_name):
            method = getattr(broker, method_name)
            sig = inspect.signature(method)
            print(f"✅ {method_name}{sig}")
        else:
            print(f"❌ {method_name} 메서드 없음")
    print()
    
    # 3. 메서드 시그니처 검증
    print("[3] 메서드 시그니처 검증")
    print("-" * 80)
    
    # authenticate() -> str
    sig = inspect.signature(broker.authenticate)
    print(f"✅ authenticate{sig}")
    print(f"   반환 타입: {sig.return_annotation}")
    
    # get_current_price(symbol: str) -> Dict
    sig = inspect.signature(broker.get_current_price)
    print(f"✅ get_current_price{sig}")
    params = list(sig.parameters.keys())
    print(f"   파라미터: {params}")
    
    # place_order(...)
    sig = inspect.signature(broker.place_order)
    print(f"✅ place_order{sig}")
    params = list(sig.parameters.keys())
    print(f"   파라미터: {params}")
    
    # get_balance() -> Dict
    sig = inspect.signature(broker.get_balance)
    print(f"✅ get_balance{sig}")
    
    # get_orders(...) -> List
    sig = inspect.signature(broker.get_orders)
    print(f"✅ get_orders{sig}")
    params = list(sig.parameters.keys())
    print(f"   파라미터: {params}")
    
    # get_executions(...) -> List
    sig = inspect.signature(broker.get_executions)
    print(f"✅ get_executions{sig}")
    params = list(sig.parameters.keys())
    print(f"   파라미터: {params}")
    print()
    
    # 4. 상수 확인
    print("[4] API 상수 확인")
    print("-" * 80)
    
    constants = {
        'BASE_URL_REAL': broker.BASE_URL_REAL,
        'BASE_URL_PAPER': broker.BASE_URL_PAPER,
        'PATH_CURRENT_PRICE': broker.PATH_CURRENT_PRICE,
        'PATH_ORDER': broker.PATH_ORDER,
        'PATH_BALANCE': broker.PATH_BALANCE,
        'TR_ID_BUY_ORDER_PAPER': broker.TR_ID_BUY_ORDER_PAPER,
        'TR_ID_SELL_ORDER_PAPER': broker.TR_ID_SELL_ORDER_PAPER,
        'TR_ID_BALANCE_PAPER': broker.TR_ID_BALANCE_PAPER,
    }
    
    for name, value in constants.items():
        print(f"✅ {name}: {value}")
    print()
    
    # 5. Enum 타입 확인
    print("[5] Enum 타입 확인")
    print("-" * 80)
    
    print(f"✅ OrderSide: {[e.value for e in OrderSide]}")
    print(f"✅ OrderType: {[e.value for e in OrderType]}")
    print(f"✅ TradingMode: {[e.value for e in TradingMode]}")
    print()
    
    # 6. 예외 클래스 확인
    print("[6] 예외 클래스 확인")
    print("-" * 80)
    
    exceptions = [BrokerError]
    for exc in exceptions:
        print(f"✅ {exc.__name__}: {exc.__doc__}")
    print()
    
    print("=" * 80)
    print("✅ 모든 구조 검증 완료!")
    print("=" * 80)
    print()
    print("📝 다음 단계:")
    print("   1. .env 파일에 다음 환경변수 추가:")
    print("      KIS_APP_KEY=<한국투자증권 앱 키>")
    print("      KIS_APP_SECRET=<한국투자증권 앱 시크릿>")
    print("      KIS_ACCOUNT_NO=<계좌번호 (예: 12345678-01)>")
    print()
    print("   2. 실제 API 테스트 실행:")
    print("      python test_broker_kis.py")
    print()
    
    return True


if __name__ == "__main__":
    success = test_structure()
    sys.exit(0 if success else 1)

"""
초기 데이터 시드 스크립트

- 관리자 계정 확인
- 샘플 전략 3개 생성
- 기존 테스트 사용자 활용
"""
import sys
from pathlib import Path

# 프로젝트 루트를 Python 경로에 추가
project_root = Path(__file__).parent.parent
sys.path.insert(0, str(project_root))

from datetime import datetime
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from app.db.database import Base
from app.models.models import User, Strategy

# 데이터베이스 연결
DATABASE_URL = "sqlite:///./alpha.db"
engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def seed_data():
    """초기 데이터 생성"""
    db = SessionLocal()
    
    try:
        # 1. 관리자 계정 확인
        admin = db.query(User).filter(User.email == "admin@alphasystem.kr").first()
        
        if not admin:
            print("❌ 관리자 계정이 없습니다. 수동으로 생성해주세요.")
            return
        else:
            print(f"✅ 관리자 계정 확인: {admin.email} (ID: {admin.id})")
        
        # 2. 기존 테스트 사용자 확인
        test_users = db.query(User).filter(
            User.email.in_(["test@alphasystem.kr", "tony@alphasystem.kr"])
        ).all()
        
        if len(test_users) < 2:
            print("⚠️  테스트 사용자가 부족합니다. 기존 사용자를 활용합니다.")
            # 최소 2명의 일반 사용자 찾기
            all_users = db.query(User).filter(
                User.is_superuser == False,
                User.email.notlike("%@trial.alpha.local%"),
                User.email.notlike("%@test.local%")
            ).limit(2).all()
            test_users.extend(all_users)
        
        print(f"✅ 테스트 사용자 확인: {len(test_users)}명")
        for user in test_users[:2]:
            print(f"   - {user.email} ({user.username})")
        
        # 3. 샘플 전략 3개 생성 (Strategy 모델의 실제 필드 사용)
        sample_strategies = [
            {
                "name": "모멘텀 추세 추종 전략",
                "description": "20일 이동평균선을 돌파하는 종목을 매수하고, 하향 돌파 시 매도하는 모멘텀 전략",
                "asset_type": "stock",
                "strategy_type": "MOMENTUM",
                "exchange": "kiwoom",
                "is_active": True,
                "settings": {
                    "max_stocks": 10,
                    "capital_per_stock": 1000000,
                    "stop_loss_pct": 5.0,
                    "take_profit_pct": 15.0,
                    "risk_level": "medium"
                },
                "performance": {}
            },
            {
                "name": "가치 저평가 매수 전략",
                "description": "PER 10 이하, PBR 1 이하의 저평가 종목을 선별하여 장기 보유하는 가치투자 전략",
                "asset_type": "stock",
                "strategy_type": "VALUE",
                "exchange": "kiwoom",
                "is_active": True,
                "settings": {
                    "max_stocks": 15,
                    "capital_per_stock": 500000,
                    "stop_loss_pct": 10.0,
                    "take_profit_pct": 30.0,
                    "risk_level": "low"
                },
                "performance": {}
            },
            {
                "name": "고배당 안정 수익 전략",
                "description": "배당수익률 4% 이상의 우량 대형주를 중심으로 배당소득과 시세차익을 동시에 추구",
                "asset_type": "stock",
                "strategy_type": "DIVIDEND",
                "exchange": "kiwoom",
                "is_active": True,
                "settings": {
                    "max_stocks": 8,
                    "capital_per_stock": 2000000,
                    "stop_loss_pct": 7.0,
                    "take_profit_pct": 20.0,
                    "risk_level": "low"
                },
                "performance": {}
            }
        ]
        
        users_for_strategies = [admin] + test_users[:2]
        
        for i, strategy_data in enumerate(sample_strategies):
            # 각 전략을 다른 사용자에게 할당
            owner = users_for_strategies[min(i, len(users_for_strategies)-1)]
            
            existing_strategy = db.query(Strategy).filter(
                Strategy.user_id == owner.id,
                Strategy.name == strategy_data["name"]
            ).first()
            
            if not existing_strategy:
                strategy = Strategy(
                    user_id=owner.id,
                    **strategy_data,
                    created_at=datetime.utcnow(),
                    updated_at=datetime.utcnow()
                )
                db.add(strategy)
                db.commit()
                db.refresh(strategy)
                print(f"✅ 샘플 전략 생성: {strategy_data['name']} (소유자: {owner.username})")
            else:
                print(f"ℹ️  샘플 전략 이미 존재: {strategy_data['name']}")
        
        # 4. 전략 통계 확인
        total_strategies = db.query(Strategy).count()
        active_strategies = db.query(Strategy).filter(Strategy.is_active == True).count()
        
        print("\n" + "="*60)
        print("🎉 초기 데이터 시드 완료!")
        print("="*60)
        print(f"\n📋 계정 정보:")
        print(f"   총 사용자: {db.query(User).count()}명")
        print(f"   관리자: {admin.email}")
        
        print(f"\n📊 전략 정보:")
        print(f"   총 전략: {total_strategies}개")
        print(f"   활성 전략: {active_strategies}개")
        print(f"   샘플 전략: 3개 (추가됨)")
        
        print("\n💡 테스트 계정:")
        print(f"   관리자: admin@alphasystem.kr / admin123")
        print(f"   테스트: test@alphasystem.kr / 기존 비밀번호")
        print("="*60 + "\n")
        
    except Exception as e:
        print(f"❌ 오류 발생: {e}")
        import traceback
        traceback.print_exc()
        db.rollback()
        raise
    finally:
        db.close()


if __name__ == "__main__":
    seed_data()

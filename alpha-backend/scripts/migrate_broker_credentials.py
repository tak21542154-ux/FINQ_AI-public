"""
증권사 API 연동을 위한 DB 마이그레이션 스크립트

BrokerCredential 테이블에 새로운 필드 추가:
- encrypted_app_key: API 앱키
- encrypted_app_secret: API 시크릿
- trading_mode: 거래 모드 (paper/real)
- updated_at: 업데이트 시각

사용법:
    python scripts/migrate_broker_credentials.py
"""

import sys
import os
from pathlib import Path

# 프로젝트 루트를 sys.path에 추가
project_root = Path(__file__).parent.parent
sys.path.insert(0, str(project_root))

from sqlalchemy import text
from app.db.database import engine


def migrate_broker_credentials():
    """BrokerCredential 테이블에 새로운 컬럼 추가"""
    
    print("=" * 80)
    print("증권사 API 연동 DB 마이그레이션")
    print("=" * 80)
    print()
    
    migrations = [
        {
            "name": "Add encrypted_app_key column",
            "check": "SELECT COUNT(*) FROM pragma_table_info('broker_credentials') WHERE name='encrypted_app_key'",
            "sql": "ALTER TABLE broker_credentials ADD COLUMN encrypted_app_key TEXT",
        },
        {
            "name": "Add encrypted_app_secret column",
            "check": "SELECT COUNT(*) FROM pragma_table_info('broker_credentials') WHERE name='encrypted_app_secret'",
            "sql": "ALTER TABLE broker_credentials ADD COLUMN encrypted_app_secret TEXT",
        },
        {
            "name": "Add trading_mode column",
            "check": "SELECT COUNT(*) FROM pragma_table_info('broker_credentials') WHERE name='trading_mode'",
            "sql": "ALTER TABLE broker_credentials ADD COLUMN trading_mode VARCHAR(10) DEFAULT 'paper'",
        },
        {
            "name": "Add updated_at column",
            "check": "SELECT COUNT(*) FROM pragma_table_info('broker_credentials') WHERE name='updated_at'",
            "sql": "ALTER TABLE broker_credentials ADD COLUMN updated_at DATETIME DEFAULT CURRENT_TIMESTAMP",
        },
    ]
    
    with engine.connect() as conn:
        for migration in migrations:
            print(f"[*] {migration['name']}...")
            
            # 컬럼이 이미 존재하는지 확인
            result = conn.execute(text(migration['check']))
            exists = result.scalar() > 0
            
            if exists:
                print(f"    ⏭️  이미 존재함 (스킵)")
            else:
                try:
                    conn.execute(text(migration['sql']))
                    conn.commit()
                    print(f"    ✅ 추가 완료")
                except Exception as e:
                    print(f"    ❌ 실패: {e}")
            
            print()
    
    print("=" * 80)
    print("마이그레이션 완료!")
    print("=" * 80)


if __name__ == "__main__":
    try:
        migrate_broker_credentials()
    except Exception as e:
        print(f"\n❌ 마이그레이션 실패: {e}")
        import traceback
        traceback.print_exc()
        sys.exit(1)

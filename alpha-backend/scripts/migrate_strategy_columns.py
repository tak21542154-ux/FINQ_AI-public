"""
Strategy 테이블 코인 확장 컬럼 마이그레이션
asset_type, exchange, market_code 추가 (이미 있으면 스킵)
"""
import sqlite3
import os

DB_PATH = os.environ.get("DATABASE_PATH", "alpha.db")

def migrate():
    conn = sqlite3.connect(DB_PATH)
    cols_to_add = [
        ("asset_type", 'VARCHAR(10) DEFAULT "stock"'),
        ("exchange", "VARCHAR(20)"),
        ("market_code", "VARCHAR(20)"),
    ]
    for name, typedef in cols_to_add:
        try:
            conn.execute(f"ALTER TABLE strategies ADD COLUMN {name} {typedef}")
            print(f"✅ Added column: {name}")
        except sqlite3.OperationalError:
            print(f"⏭️  Column already exists: {name}")
    conn.commit()
    conn.close()
    print("Migration complete!")

if __name__ == "__main__":
    migrate()

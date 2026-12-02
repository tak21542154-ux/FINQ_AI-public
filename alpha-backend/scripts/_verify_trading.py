"""실매매 경로 수정 검증 (일회성): import + 마이그레이션 + 컬럼 확인."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ.setdefault("ALPHA_SKIP_SCHEDULERS", "1")

from sqlalchemy import inspect
from app.db.database import engine, Base
import app.models.models  # noqa: F401  (모델 등록)
from app.db.runtime_migrations import apply_runtime_migrations

Base.metadata.create_all(bind=engine)
apply_runtime_migrations(engine)

insp = inspect(engine)
cols = {c["name"] for c in insp.get_columns("order_queue")}
need = {"broker_order_no", "filled_qty", "filled_price"}
print("order_queue 컬럼:", sorted(cols))
print("신규 컬럼 존재:", need.issubset(cols), "(누락:", sorted(need - cols), ")")

# 어댑터 라우팅 스모크 — is_mock 전파 확인
from app.adapters.broker_registry import broker_registry
real = broker_registry.create_adapter("hantu", is_mock=False)
mock = broker_registry.create_adapter("hantu", is_mock=True)
print("HantuBroker is_mock 전파:", (real.is_mock is False and mock.is_mock is True),
      "| real.base=", real.base)

import main
print("BACKEND IMPORT OK, routes:", len(main.app.routes))

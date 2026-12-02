"""연결 통일 후 백엔드 import/CORS 검증 (일회성)."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ.setdefault("ALPHA_SKIP_SCHEDULERS", "1")
import app.core.config as c
print("CORS count:", len(c.settings.CORS_ORIGINS))
for o in c.settings.CORS_ORIGINS:
    print("  -", o)
import main
print("BACKEND IMPORT OK, routes:", len(main.app.routes))

# CRM + 수익 집계 모듈 import + 스모크
import app.services.lifecycle_engine as le
import app.services.automation_dispatcher as ad
from app.services.profit_aggregator import recompute_all_profits
n = recompute_all_profits()
print("CRM/DISPATCHER IMPORT OK; profit recompute accounts:", n)

"""KIS 모의투자 실API 매매 검증 — 실제 한국투자증권 모의투자 서버로 주문.

환경변수 필요 (사용자 KIS 모의투자 키):
  KIS_APP_KEY, KIS_APP_SECRET, KIS_ACCOUNT_NO  (예: 5012345601  = 8자리+2자리)
선택: KIS_TEST_SYMBOL(기본 005930), KIS_TEST_QTY(기본 1)

실행:
  KIS_APP_KEY=... KIS_APP_SECRET=... KIS_ACCOUNT_NO=... \
  ALPHA_SKIP_SCHEDULERS=1 .venv/bin/python e2e_kis_mock_trade.py
"""
import sys
# Windows(cp949) 콘솔에서도 이모지/em대시 출력이 깨지지 않도록 stdout/stderr UTF-8 강제.
# 스크립트는 리눅스/WSL(UTF-8) 기준 → Windows 로컬 검증 시 UnicodeEncodeError 방지.
try:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
except Exception:
    pass

import asyncio
import os
from datetime import datetime, timezone, timedelta

MARK = f"kismock{os.getpid()}"


async def main():
    app_key = os.environ.get("KIS_APP_KEY", "").strip()
    app_secret = os.environ.get("KIS_APP_SECRET", "").strip()
    account_no = os.environ.get("KIS_ACCOUNT_NO", "").strip().replace("-", "")
    if not (app_key and app_secret and account_no):
        print("❌ KIS_APP_KEY / KIS_APP_SECRET / KIS_ACCOUNT_NO 환경변수가 필요합니다 (모의투자 키).")
        return 2
    symbol = os.environ.get("KIS_TEST_SYMBOL", "005930")
    qty = int(os.environ.get("KIS_TEST_QTY", "1"))

    from app.db.database import SessionLocal
    from app.models.models import User, TradingInstance, ScheduledStrategy
    from app.core.security import get_password_hash
    from app.services.instance_manager import _encrypt
    from app.adapters.unified_registry import UnifiedRegistry
    from app.engine.scheduled_strategy_engine import _evaluate_one

    # 0) KIS 모의투자 연결 단독 확인 (토큰 발급 + 시세)
    print("── 0) KIS 모의투자 연결 테스트 ──")
    broker = await UnifiedRegistry.get_adapter_async(
        user_id=1, broker_type="hantu", account_no=account_no, is_mock=True,
        api_key=app_key, api_secret=app_secret, connection_type="openapi")
    if broker is None:
        print("❌ 어댑터 생성 실패"); return 1
    connected = await broker.connect(app_key, app_secret, account_no)
    print(f"  connect(토큰발급) = {connected}")
    try:
        q = await broker.get_quote(symbol)
        price = float(getattr(q, "current_price", 0) or getattr(q, "price", 0) or 0)
    except Exception as e:
        price = 0; print(f"  시세조회 예외: {e}")
    print(f"  {symbol} 현재가 = {price}")
    if not connected or price <= 0:
        print("❌ KIS 모의투자 연결/시세 실패 — 키·계좌·모의투자 신청 여부 확인 필요"); return 1

    # 1) 인스턴스 + 예약전략 (사용자 사전동의 경로)
    db = SessionLocal()
    u = User(username=MARK, email=f"{MARK}@e.com", hashed_password=get_password_hash("x"), is_active=True)
    db.add(u); db.commit(); db.refresh(u)
    inst = TradingInstance(
        user_id=u.id, name="kis-mock", broker_type="hantu", asset_class="stock",
        account_no=account_no, is_mock=True, status="running", connection_type="openapi",
        api_key_enc=_encrypt(app_key), api_secret_enc=_encrypt(app_secret))
    db.add(inst); db.commit(); db.refresh(inst)
    now = datetime.now(timezone.utc)
    s = ScheduledStrategy(
        user_id=u.id, instance_id=inst.id, asset_class="stock", symbol=symbol,
        symbol_name=symbol, venue="auto", entry_condition_type="market",
        entry_size_type="shares", entry_size_value=qty, take_profit_pct=99, stop_loss_pct=99,
        status="pending_entry", expires_at=now + timedelta(days=1),
        user_consent_at=now, user_consent_text="모의투자 검증 사전동의")
    db.add(s); db.commit(); db.refresh(s)
    sid, uid, iid = s.id, u.id, inst.id
    db.expunge(s); db.close()

    # 2) 실행 — KIS 모의투자로 실제 매수 주문
    print("── 2) 예약매매 실행 (KIS 모의투자 실주문) ──")
    await _evaluate_one(s)

    db = SessionLocal()
    s2 = db.query(ScheduledStrategy).filter(ScheduledStrategy.id == sid).first()
    print(f"  status        = {s2.status} (entered 면 주문 접수 성공)")
    print(f"  entry_fill    = {s2.entry_fill_qty}주 @ {s2.entry_fill_price}")
    ok = s2.status == "entered" and s2.entry_fill_qty == qty
    db.query(ScheduledStrategy).filter(ScheduledStrategy.id == sid).delete()
    db.query(TradingInstance).filter(TradingInstance.id == iid).delete()
    db.query(User).filter(User.id == uid).delete()
    db.commit(); db.close()
    print(f"\n  {'✅ KIS 모의투자 실API 매매 PASS — 실제 KIS 서버로 주문 접수됨' if ok else '❌ FAIL (주문 미접수 — 시장시간/계좌/권한 확인)'}")
    return 0 if ok else 1


if __name__ == "__main__":
    import sys
    sys.exit(asyncio.run(main()))

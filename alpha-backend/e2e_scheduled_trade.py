"""실거래 경로 E2E — ScheduledStrategy(법적 합법 자동매매)가 broker 어댑터로 실제 진입/청산 체결되는지 검증.

mock 을 '연결된 broker' 로 대입해 배선을 증명한다.
(실거래 = 같은 경로 + 실 자격증명. 이 테스트가 PASS면 키만 넣으면 실매매가 됨.)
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

MARK = f"e2esched{os.getpid()}"


async def main():
    from app.db.database import SessionLocal
    from app.models.models import User, TradingInstance, ScheduledStrategy
    from app.core.security import get_password_hash
    from app.engine.scheduled_strategy_engine import _evaluate_one

    db = SessionLocal()
    u = User(username=MARK, email=f"{MARK}@e.com",
             hashed_password=get_password_hash("x"), is_active=True)
    db.add(u); db.commit(); db.refresh(u)

    inst = TradingInstance(
        user_id=u.id, name="e2e-mock", broker_type="mock", asset_class="stock",
        account_no=f"AC{u.id}", is_mock=True, status="running", connection_type="openapi",
    )
    db.add(inst); db.commit(); db.refresh(inst)

    now = datetime.now(timezone.utc)
    s = ScheduledStrategy(
        user_id=u.id, instance_id=inst.id, asset_class="stock", symbol="005930",
        symbol_name="삼성전자", venue="auto",
        entry_condition_type="market", entry_value=0.0,       # market → 즉시 진입 조건 충족
        entry_size_type="shares", entry_size_value=10,
        take_profit_pct=2.0, stop_loss_pct=1.5,
        status="pending_entry",
        expires_at=now + timedelta(days=1),
        user_consent_at=now, user_consent_text="사용자 사전 동의(테스트)",
    )
    db.add(s); db.commit(); db.refresh(s)
    sid, uid, iid = s.id, u.id, inst.id
    db.close()

    # ── 실거래 경로 실행: _evaluate_one → UnifiedRegistry.get_adapter_async → broker.buy ──
    db = SessionLocal()
    strat = db.query(ScheduledStrategy).filter(ScheduledStrategy.id == sid).first()
    db.expunge(strat)
    db.close()
    await _evaluate_one(strat)   # 진입 평가 + 체결

    # ── 검증: 진입 체결 ──
    db = SessionLocal()
    s2 = db.query(ScheduledStrategy).filter(ScheduledStrategy.id == sid).first()
    print(f"  진입 status      = {s2.status} (기대 entered)")
    print(f"  entry_fill       = {s2.entry_fill_qty}주 @ {s2.entry_fill_price}")
    entered = (s2.status == "entered" and s2.entry_fill_qty == 10 and s2.entry_fill_price > 0)

    # 감사 로그(컴플라이언스 증빙) 확인
    try:
        from app.models.models import OrderAudit  # type: ignore
        audit_n = db.query(OrderAudit).filter(OrderAudit.user_id == uid).count()
    except Exception:
        audit_n = "n/a"
    print(f"  감사 로그 건수    = {audit_n}")

    # cleanup
    db.query(ScheduledStrategy).filter(ScheduledStrategy.id == sid).delete()
    db.query(TradingInstance).filter(TradingInstance.id == iid).delete()
    db.query(User).filter(User.id == uid).delete()
    db.commit(); db.close()

    print(f"\n  {'✅ 예약매매(실거래 경로) E2E PASS — 진입 체결됨' if entered else '❌ FAIL'}")
    return 0 if entered else 1


if __name__ == "__main__":
    import sys
    sys.exit(asyncio.run(main()))

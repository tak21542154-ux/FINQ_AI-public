"""주문 플로우 E2E — 페이퍼(mock) 매수가 실제로 체결되는지 검증.
배포 감사 블로커 #4(EXECUTED 미설정)/#5(mock 미연결)/#11(워커 미시작) 수정 검증.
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

MARK = f"e2eord{os.getpid()}"


async def main():
    from app.db.database import SessionLocal
    from app.models.models import User, Account, Order, OrderQueue, Holding
    from app.engine.order_engine import order_engine, OrderTask
    from app.core.security import get_password_hash

    db = SessionLocal()
    # 1) 테스트 유저 + 계좌
    u = User(username=MARK, email=f"{MARK}@example.com",
             hashed_password=get_password_hash("x"), is_active=True)
    db.add(u); db.commit(); db.refresh(u)
    acct = Account(user_id=u.id, account_number=f"AC{u.id}", cash_balance=10_000_000,
                   total_assets=10_000_000)
    db.add(acct); db.commit()

    ordno = f"{MARK}-001"
    qty, px = 10, 70000
    # 2) Order(PENDING) — 라우트가 만드는 것과 동일
    od = Order(user_id=u.id, order_number=ordno, stock_code="005930", stock_name="삼성전자",
               order_type="BUY", order_price=px, order_quantity=qty,
               executed_price=None, executed_quantity=0, status="PENDING")
    db.add(od); db.commit()

    # 3) 엔진 큐 삽입 (broker_type 기본 mock)
    await order_engine.create_and_enqueue(
        db=db, order_number=ordno, user_id=u.id, stock_code="005930",
        stock_name="삼성전자", order_type="BUY", order_price=px, order_quantity=qty)

    # 4) 워커 시작 + 체결 대기
    await order_engine.start()
    filled = False
    for _ in range(20):  # 최대 ~10초
        await asyncio.sleep(0.5)
        db.expire_all()
        od2 = db.query(Order).filter(Order.order_number == ordno).first()
        if od2 and od2.status == "EXECUTED":
            filled = True
            break

    # 5) 검증
    db.expire_all()
    od2 = db.query(Order).filter(Order.order_number == ordno).first()
    oq = db.query(OrderQueue).filter(OrderQueue.order_number == ordno).first()
    hold = db.query(Holding).filter(Holding.account_id == acct.id,
                                    Holding.stock_code == "005930").first()
    print(f"  Order.status      = {od2.status} (기대 EXECUTED)")
    print(f"  Order.executed    = {od2.executed_quantity}주 @ {od2.executed_price}")
    print(f"  OrderQueue.status = {oq.status if oq else None} (기대 filled)")
    print(f"  Holding 생성       = {('있음 %d주 @ %.0f' % (hold.quantity, hold.avg_price)) if hold else '없음'}")
    ok = (od2.status == "EXECUTED" and oq and oq.status == "filled" and hold and hold.quantity == qty)
    print(f"\n  {'✅ 주문 플로우 E2E PASS — 페이퍼 매수가 실제 체결됨' if ok else '❌ FAIL'}")

    # 6) 정리
    if hold:
        db.delete(hold)
    if oq:
        db.delete(oq)
    db.query(Order).filter(Order.order_number == ordno).delete()
    db.query(Account).filter(Account.user_id == u.id).delete()
    db.query(User).filter(User.id == u.id).delete()
    db.commit()
    db.close()
    await order_engine.stop()
    return 0 if ok else 1


if __name__ == "__main__":
    import sys
    sys.exit(asyncio.run(main()))

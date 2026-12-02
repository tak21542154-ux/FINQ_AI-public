"""KIS 모의투자 장중 라이브 통합검증 (스프린트 S6, 2026-07) — 5개 시나리오 실측.

S1~S5 구현을 장중(평일 09:00~15:30 KST) KIS 모의 A/B/C 로 실검증한다:
  ① 멱등 이중실행 차단 — 같은 전략/boundary 로 _execute_entry 2회 → 브로커 주문 1회만
  ② 지정가 acked 유지 — 체결 안 될 낮은 지정가(현재가 90%) → 재폴링 후에도 acked(정상) → 취소
  ③ 시장가 fill 재폴링 — _poll_fill_confirm(3초×5회)로 filled 확정되는지(모의 반영지연 실측)
  ④ Circuit Breaker — 잘못된 종목코드 3연속 최종실패 → status=paused 실증
  ⑤ rate-limit 백오프 — 간격 없는 연속 주문 → EGW00201 백오프 재시도 후 최종 접수

정직 원칙(§178): 성공 기본 False. 실측 결과를 성공/실패 그대로 기록(위조 금지).
모의키(KIS_MOCK_*)만 사용 — 실전키 금지. 시크릿 값 출력 금지(키 이름/존재 여부만).
DB 는 인메모리 SQLite(엔진 SessionLocal 만 스크립트 프로세스 안에서 대체 — 소스 수정 아님).

실행: ALPHA_SKIP_SCHEDULERS=1 PYTHONUTF8=1 .venv/Scripts/python.exe e2e_kis_stability.py
"""
import sys, os, asyncio, time
try:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
except Exception:
    pass

BK = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, BK)
os.environ.setdefault("ALPHA_SKIP_SCHEDULERS", "1")

# ── .env 직접 파싱 (e2e_kis_mock_bulk.py 패턴) ──────────────────────────────
_env = {}
_envf = os.path.join(BK, ".env")
if os.path.exists(_envf):
    for _l in open(_envf, encoding="utf-8"):
        _l = _l.strip()
        if _l and not _l.startswith("#") and "=" in _l:
            _k, _v = _l.split("=", 1)
            _env[_k.strip()] = _v.strip().strip('"').strip("'")

SYMBOL = os.environ.get("KIS_TEST_SYMBOL", "005930")  # 삼성전자
BAD_SYMBOL = "000000"                                  # CB 유도용 잘못된 종목코드

# ── 모듈 import 는 스크립트 시작 시 1회 (장중 창 안에 완료) ─────────────────
from datetime import datetime, timezone, timedelta
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.db.database import Base
import app.models.models as m
import app.engine.scheduled_strategy_engine as eng
from app.adapters.hantu_broker import HantuBroker
from app.services.order_reservation import (
    execution_idempotency_key, reserve_execution,
)


# ── 인메모리 SQLite (테스트 파일 패턴: tests/test_s4_circuit_breaker.py) ────
_engine = create_engine("sqlite://", connect_args={"check_same_thread": False})
Base.metadata.create_all(bind=_engine)
Session = sessionmaker(bind=_engine)

# 엔진의 DB/알림/감사만 스크립트 프로세스 안에서 대체 — 브로커 호출은 전부 실호출.
eng.SessionLocal = Session
_NOTIFY_CALLS: list = []


async def _notify_stub(title, body, *, user_id=None):
    _NOTIFY_CALLS.append((title, body, user_id))

_AUDIT_CALLS: list = []


def _audit_stub(**kw):
    _AUDIT_CALLS.append(kw)

eng._notify = _notify_stub
eng._audit_real_order = _audit_stub


def _seed_strategy(symbol: str, name: str, uid_suffix: str) -> int:
    db = Session()
    try:
        u = m.User(username=f"s6_{uid_suffix}", email=f"s6_{uid_suffix}@t.com",
                   hashed_password="x", is_active=True, is_admin=False)
        db.add(u)
        db.commit()
        db.refresh(u)
        now = datetime.now(timezone.utc)
        s = m.ScheduledStrategy(
            user_id=u.id, instance_id=1, asset_class="stock",
            symbol=symbol, symbol_name=name,
            entry_condition_type="market",
            entry_size_type="shares", entry_size_value=1,
            take_profit_pct=2.0, stop_loss_pct=99.0, use_market_exit=True,
            status="pending_entry", expires_at=now + timedelta(days=1),
            user_consent_at=now,
        )
        db.add(s)
        db.commit()
        db.refresh(s)
        return s.id
    finally:
        db.close()


def _load_strategy(sid: int):
    db = Session()
    try:
        s = db.get(m.ScheduledStrategy, sid)
        _ = (s.status, s.consecutive_failures, s.exit_reason, s.note, s.user_id,
             s.entry_fill_price, s.entry_fill_qty, s.cycle_count, s.symbol)
        db.expunge(s)
        return s
    finally:
        db.close()


def _executions(sid: int):
    db = Session()
    try:
        rows = db.query(m.OrderExecution).filter(
            m.OrderExecution.strategy_id == sid).order_by(m.OrderExecution.id).all()
        out = []
        for r in rows:
            out.append(dict(id=r.id, status=r.status, boundary=r.boundary,
                            order_no=r.broker_order_no, qty=r.qty,
                            fill_qty=r.fill_qty, fill_price=r.fill_price,
                            err=(r.error_message or "")[:80]))
        return out
    finally:
        db.close()


def _exec_status(exec_id: int):
    db = Session()
    try:
        r = db.query(m.OrderExecution).filter(m.OrderExecution.id == exec_id).first()
        return (r.status, r.fill_qty, r.fill_price) if r else (None, None, None)
    finally:
        db.close()


def _reserve_row(sid: int, uid: int, boundary: str, qty: float, price: float) -> int:
    """②③ 용 수동 예약 행 — 엔진 _finalize_execution/_poll_fill_confirm 경로에 태운다."""
    day = eng._kst_trading_day()
    key = execution_idempotency_key(sid, "BUY", boundary, day, qty)
    db = Session()
    try:
        res = reserve_execution(db, key, strategy_id=sid, user_id=uid, action="BUY",
                                boundary=boundary, trading_day=day, qty=qty,
                                req_price=price)
        return res.execution.id
    finally:
        db.close()


async def _drain_tasks(timeout: float = 25.0):
    """스폰된 후처리 task(fill 재폴링·CB 알림)를 소진 — 실측 결정성."""
    pending = [t for t in asyncio.all_tasks() if t is not asyncio.current_task()]
    if pending:
        try:
            await asyncio.wait_for(asyncio.gather(*pending, return_exceptions=True),
                                   timeout=timeout)
        except asyncio.TimeoutError:
            print(f"  (경고) 후처리 task {len(pending)}개 {timeout}s 내 미종료 — 계속 진행")


async def main():
    t_start = time.time()
    kst_now = datetime.now(timezone.utc).astimezone(timezone(timedelta(hours=9)))
    print(f"=== KIS 모의 장중 라이브 통합검증 (S6) — KST {kst_now:%Y-%m-%d %H:%M:%S} ===")
    if not (kst_now.weekday() < 5 and (9, 0) <= (kst_now.hour, kst_now.minute) <= (15, 30)):
        print("⚠️ 장중(평일 09:00~15:30 KST)이 아님 — 실측 결과가 왜곡될 수 있음(계속 진행, 정직 기록)")

    results = {}   # 시나리오 → (bool|None, detail)  None=판단불가
    cleanup = []   # (tag, broker, order_no) — 끝나면 미체결 전부 취소

    # ── 0) 모의계정 A/B/C 연결 (토큰 발급 2초 간격 — 발급 rate-limit 회피) ──
    accts = {}
    for tag in ("A", "B", "C"):
        ak = _env.get(f"KIS_MOCK_APP_KEY_{tag}", "")
        sk = _env.get(f"KIS_MOCK_APP_SECRET_{tag}", "")
        no = (_env.get(f"KIS_MOCK_ACCOUNT_{tag}", "") or "").replace("-", "")
        if not (ak and sk and no):
            print(f"  계정 {tag}: .env 키 없음(KIS_MOCK_*_{tag}) — 건너뜀")
            continue
        b = HantuBroker(is_mock=True)
        ok = await b.connect(ak, sk, no)
        print(f"  계정 {tag} connect = {ok} (base={b.base})")
        if ok:
            accts[tag] = b
        await asyncio.sleep(2.0)
    if not accts:
        print("❌ 연결된 모의계정 없음 — 전 시나리오 실측 불가")
        return 2
    bA = accts.get("A") or list(accts.values())[0]
    bB = accts.get("B") or bA
    bC = accts.get("C") or bA

    q = await bA.get_quote(SYMBOL)
    px = int(float(getattr(q, "price", 0) or 0))
    print(f"\n{SYMBOL} 현재가 = {px}")
    if px <= 0:
        print("❌ 시세 0 — 장중/권한 확인 필요, 주문 시나리오 실측 불가")
        return 1

    # ══ ① 멱등 이중실행 차단 (계정 A) ═══════════════════════════════════════
    print("\n── ① 멱등 이중실행 차단: 같은 전략/boundary 로 _execute_entry 2회 ──")
    sid1 = _seed_strategy(SYMBOL, "삼성전자", "idem")
    buy_calls = []
    _orig_buyA = bA.buy

    async def _counting_buy(*a, **k):
        buy_calls.append(a)
        return await _orig_buyA(*a, **k)

    bA.buy = _counting_buy
    try:
        ok1 = await eng._execute_entry(_load_strategy(sid1), bA, float(px))
        ok2 = await eng._execute_entry(_load_strategy(sid1), bA, float(px))
    finally:
        bA.buy = _orig_buyA
    rows1 = _executions(sid1)
    order_nos1 = [r["order_no"] for r in rows1 if r["order_no"]]
    for ono in order_nos1:
        cleanup.append(("A", bA, ono))
    print(f"  1회차 접수={ok1} / 2회차 접수={ok2} / broker.buy 호출 {len(buy_calls)}회")
    print(f"  OrderExecution 행 {len(rows1)}개: {rows1}")
    s1_ok = (ok1 is True and ok2 is False and len(buy_calls) == 1
             and len(rows1) == 1 and len(order_nos1) == 1)
    results["① 멱등 이중실행 차단"] = (
        s1_ok,
        f"buy호출={len(buy_calls)}회, 예약행={len(rows1)}개, KIS order_no={len(order_nos1)}개")

    # ══ ② 지정가 acked 유지 (계정 A, 현재가 90% — 체결 안 됨이 정상) ════════
    print("\n── ② 지정가 acked 유지: 현재가 90% 지정가 → 재폴링 후에도 acked → 취소 ──")
    low_px = px * 0.90  # tick 정렬은 어댑터(_round_tick)가 함
    uid1 = _load_strategy(sid1).user_id
    res2 = await bA.buy(SYMBOL, 1, low_px, "지정가")
    print(f"  지정가 접수: success={res2.success} order_no={res2.order_no or '-'} "
          f"msg={getattr(res2, 'message', '') or '-'}")
    if res2.success and res2.order_no:
        exec2 = _reserve_row(sid1, uid1, "s6_limit_low", 1, low_px)
        eng._finalize_execution(exec2, res=res2, ok=True)  # broker 미전달 → 수동 폴링
        st0 = _exec_status(exec2)
        filled2 = await eng._poll_fill_confirm(exec2, bA, res2.order_no)
        st1 = _exec_status(exec2)
        print(f"  재폴링(3s×5) 결과: filled={filled2}, 상태 {st0[0]} → {st1[0]}")
        c2 = await bA.cancel_order(res2.order_no)
        print(f"  취소: success={c2.success} msg={getattr(c2, 'message', '') or '-'}")
        s2_ok = (filled2 is False and st1[0] == "acked")
        results["② 지정가 acked 유지"] = (
            s2_ok, f"재폴링 후 상태={st1[0]}(미체결=정상), 취소 success={c2.success}")
        if not c2.success:
            cleanup.append(("A", bA, res2.order_no))
    else:
        results["② 지정가 acked 유지"] = (False, f"지정가 접수 실패: {getattr(res2, 'message', '')}")

    # ══ ③ 시장가 fill 재폴링 (계정 A) ═══════════════════════════════════════
    print("\n── ③ 시장가 fill 재폴링: 시장가 1주 → _poll_fill_confirm(3s×5) filled 확정? ──")
    res3 = await bA.buy(SYMBOL, 1, float(px), "시장가")
    print(f"  시장가 접수: success={res3.success} order_no={res3.order_no or '-'} "
          f"msg={getattr(res3, 'message', '') or '-'}")
    if res3.success and res3.order_no:
        cleanup.append(("A", bA, res3.order_no))
        exec3 = _reserve_row(sid1, uid1, "s6_market", 1, px)
        eng._finalize_execution(exec3, res=res3, ok=True)
        t3 = time.time()
        filled3 = await eng._poll_fill_confirm(exec3, bA, res3.order_no)
        el3 = time.time() - t3
        st3 = _exec_status(exec3)
        print(f"  재폴링 결과: filled={filled3} ({el3:.1f}s), 행 상태={st3[0]} "
              f"fill_qty={st3[1]} fill_price={st3[2]}")
        if filled3:
            detail3 = f"'모의 당일체결 반영 지연'이 재폴링으로 해소됨 — {el3:.1f}s 내 filled 확정"
        else:
            # 진단: 지연이 '언제' 해소되는지 실측 — 5초 간격으로 최대 120초 추가 관찰
            # (판정은 스펙 창 3s×5 기준 그대로 FAIL — 이 관찰은 원인 규명용 데이터)
            first_seen = None
            t_diag = time.time()
            while time.time() - t_diag < 120:
                await asyncio.sleep(5.0)
                info = await bA.get_order_fills(res3.order_no)
                if info.get("found") and int(info.get("filled_qty") or 0) > 0:
                    first_seen = time.time() - t3
                    print(f"  (진단) 체결이 조회에 나타난 시점: 접수 후 {first_seen:.0f}s — "
                          f"filled {info.get('filled_qty')}주 @ {info.get('filled_price')}")
                    break
            if first_seen is None:
                print("  (진단) 접수 후 ~145s 까지도 당일체결 조회에 미노출 — 모의 반영 지연 미해소")
                # 교차 진단: 체결 자체는 됐는지 잔고로 확인 (inquire-daily-ccld 만 늦는지 분리)
                try:
                    bal3 = await bA.get_balance()
                    print(f"  (진단) 계정 A 잔고: 주식평가 {float(bal3.stock_value):,.0f}원 / "
                          f"주문가능 {float(bal3.available_cash):,.0f}원 — 주식평가>0 이면 "
                          "체결은 됐고 '당일체결 조회 TR(VTTC8001R)'만 미반영이라는 뜻")
                except Exception as e:
                    print(f"  (진단) 잔고 교차확인 실패: {type(e).__name__}: {e}")
            detail3 = (f"재폴링(3s×5={el3:.0f}s)에도 fill 미확인(상태={st3[0]}) — 스펙 창 내 미해소. "
                       + (f"진단 연장폴링에서 접수 후 {first_seen:.0f}s 에 체결 노출(창 확대로 해소 가능)"
                          if first_seen else "진단 연장폴링(+120s)에도 미노출 — 모의 지연 미해소(그대로 보고)"))
        results["③ 시장가 fill 재폴링"] = (bool(filled3), detail3)
    else:
        results["③ 시장가 fill 재폴링"] = (False, f"시장가 접수 실패: {getattr(res3, 'message', '')}")

    # ══ ④ Circuit Breaker (계정 B, 잘못된 종목코드 3연속 실패 → paused) ═════
    print(f"\n── ④ CB: 잘못된 종목코드({BAD_SYMBOL}) 3연속 주문 실패 → paused ──")
    sid4 = _seed_strategy(BAD_SYMBOL, "CB유도", "cb")
    _NOTIFY_CALLS.clear()
    reject_msgs = []
    for i in range(3):
        s4 = _load_strategy(sid4)
        ok4 = await eng._execute_entry(s4, bB, 10000.0)
        rows4 = _executions(sid4)
        last = rows4[-1] if rows4 else {}
        reject_msgs.append(f"{i+1}회차 ok={ok4} status={last.get('status')} err={last.get('err')}")
        print(f"  {reject_msgs[-1]}")
        await asyncio.sleep(0.7)  # 모의 초당 거래건수 회피(CB 는 최종실패만 세야 함)
    await asyncio.sleep(0.3)
    s4f = _load_strategy(sid4)
    cb_alerts = [c for c in _NOTIFY_CALLS if "서킷브레이커" in str(c[0])]
    print(f"  최종: status={s4f.status} consecutive_failures={s4f.consecutive_failures} "
          f"exit_reason={s4f.exit_reason} CB알림={len(cb_alerts)}회")
    rows4 = _executions(sid4)
    finals4 = [r["status"] for r in rows4]
    s4_ok = (s4f.status == "paused" and (s4f.consecutive_failures or 0) >= 3
             and s4f.exit_reason == "circuit_breaker"
             and all(st in ("rejected", "failed") for st in finals4))
    results["④ CB paused"] = (
        s4_ok,
        f"3회 최종실패({finals4}) → status={s4f.status}, failures={s4f.consecutive_failures}, "
        f"exit_reason={s4f.exit_reason}, 알림 {len(cb_alerts)}회")

    # ══ ⑤ rate-limit 백오프 (간격 없이 동시 3주문 — 잔고 충분한 계정 선택) ══
    print("\n── ⑤ rate-limit 백오프: 간격 없이 시장가 3주문 동시 → EGW00201 재시도 후 접수? ──")
    # 1차 실측(2026-07-09)에서 계정 C 가 '모의투자 주문가능금액 부족'으로 거절 —
    # 백오프가 아니라 잔고 문제였다. 3주문(3주×현재가) 가능한 계정을 실잔고로 고른다.
    need = float(px) * 3 * 1.05
    for tag in ("C", "B", "A"):
        b = accts.get(tag)
        if b is None:
            continue
        try:
            bal = await b.get_balance()
            cash = float(getattr(bal, "available_cash", 0) or 0)
        except Exception as e:
            print(f"  계정 {tag} 잔고조회 예외: {type(e).__name__}")
            continue
        print(f"  계정 {tag} 주문가능금액 = {cash:,.0f}원 (필요 ≥ {need:,.0f}원)")
        if cash >= need:
            bC = b
            print(f"  → ⑤ 는 계정 {tag} 사용")
            break
        await asyncio.sleep(0.5)
    rl_hits = {"n": 0}
    _orig_is_rl = HantuBroker._is_rate_limited

    def _counting_is_rl(data):
        hit = _orig_is_rl(data)
        if hit:
            rl_hits["n"] += 1
        return hit

    HantuBroker._is_rate_limited = staticmethod(_counting_is_rl)
    N5 = 4  # 동시 4주문 — 모의 초당 ≈2~3건 제한을 넘겨 EGW00201 유도(hashkey POST 포함 8요청 버스트)
    try:
        t5 = time.time()
        rs5 = await asyncio.gather(
            *[bC.buy(SYMBOL, 1, float(px), "시장가") for _ in range(N5)],
            return_exceptions=True,
        )
        el5 = time.time() - t5
    finally:
        HantuBroker._is_rate_limited = staticmethod(_orig_is_rl)
    acc5, det5 = 0, []
    for i, r in enumerate(rs5):
        if isinstance(r, Exception):
            det5.append(f"#{i+1} 예외:{type(r).__name__}")
        elif r.success and r.order_no:
            acc5 += 1
            det5.append(f"#{i+1} 접수 {r.order_no}")
            cleanup.append(("⑤", bC, r.order_no))
        else:
            det5.append(f"#{i+1} 거절:{(getattr(r, 'message', '') or '')[:40]}")
    print(f"  동시 {N5}주문 ({el5:.1f}s): 접수 {acc5}/{N5}, rate-limit 감지 {rl_hits['n']}회")
    print(f"  상세: {det5}")
    s5_ok = acc5 == N5
    note5 = (f"접수 {acc5}/{N5}, EGW00201(rate-limit) 감지 {rl_hits['n']}회, 소요 {el5:.1f}s"
             + ("" if rl_hits["n"] > 0 else
                " — ★rate-limit 미발동(제한에 안 걸림) — 백오프 경로 자체는 이번 실측에서 미관측★"))
    results["⑤ rate-limit 백오프"] = (s5_ok, note5)

    # ── 후처리 task(①의 fill 재폴링 등) 소진 ──
    print("\n── 후처리 task 소진(① fill 재폴링 등) ──")
    await _drain_tasks()
    rows1f = _executions(sid1)
    print(f"  ① 전략 실행행 최종: {[(r['boundary'], r['status'], r['fill_qty']) for r in rows1f]}")

    # ── 정리: 미체결 주문 전부 취소 ──
    print("\n── 정리: 미체결 주문 취소 ──")
    for tag, b, ono in cleanup:
        try:
            info = await b.get_order_fills(ono)
            fq = int(info.get("filled_qty") or 0)
            oq = int(info.get("order_qty") or 0)
            if info.get("found") and oq > 0 and fq >= oq:
                print(f"  [{tag}] {ono}: 전량체결({fq}/{oq}) — 취소 불필요")
                continue
            c = await b.cancel_order(ono)
            note = ""
            if not c.success and "수량이 없" in str(getattr(c, "message", "")):
                note = " (잔량 0 = 이미 전량체결로 추정 — 단 당일체결 조회 미노출이라 단정 불가)"
            print(f"  [{tag}] {ono}: 체결 {fq}/{oq or '?'} → 취소 success={c.success} "
                  f"msg={getattr(c, 'message', '') or '-'}{note}")
        except Exception as e:
            print(f"  [{tag}] {ono}: 정리 중 예외 {type(e).__name__}: {e}")
        await asyncio.sleep(0.7)

    # ── 결과 요약 ──
    print("\n" + "=" * 60)
    print("결과 요약 (§178 정직 — 실측 그대로):")
    n_pass = 0
    for name, (ok, detail) in results.items():
        mark = "✅ PASS" if ok else "❌ FAIL"
        n_pass += 1 if ok else 0
        print(f"  {mark} {name} — {detail}")
    print(f"\n{n_pass}/{len(results)} 시나리오 통과 · 총 소요 {time.time() - t_start:.0f}s")
    return 0 if n_pass == len(results) else 1


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))

"""고급 예약매매 전략 E2E 검증 (Fable5).

실제 scheduled_strategy_engine._evaluate_one 을 MockBroker + 통제된 가격 시퀀스로 구동해
물타기(DCA)/절반익절/반복매매/보유선/종가매도가 실제 상태전이로 작동하는지 검증한다.
(순수 헬퍼가 아니라 엔진 전체 경로 — 주문·DB커밋·감사 포함 — 을 통과시킨다.)

실행: python e2e_advanced_strategy.py   (exit 0 = 전부 통과)
"""
import os
import sys
import asyncio
import pathlib

# Windows(cp949) 콘솔에서도 이모지/em대시(—) 출력이 깨지지 않도록 stdout/stderr UTF-8 강제.
# 이 스크립트는 리눅스/WSL(UTF-8) 기준으로 작성됨 → Windows 로컬 검증 시 UnicodeEncodeError 방지.
try:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
except Exception:
    pass

os.environ["DATABASE_URL"] = "sqlite:///./_e2e_adv.db"
os.environ["ALPHA_SKIP_SCHEDULERS"] = "1"
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

_dbfile = pathlib.Path("./_e2e_adv.db")
if _dbfile.exists():
    _dbfile.unlink()

from datetime import datetime, timezone, timedelta  # noqa: E402
from app.db.database import engine, Base, SessionLocal  # noqa: E402
import app.models.models as m  # noqa: E402
from app.db.runtime_migrations import apply_runtime_migrations  # noqa: E402

Base.metadata.create_all(bind=engine)
apply_runtime_migrations(engine)

import app.engine.scheduled_strategy_engine as eng  # noqa: E402
from app.adapters.mock_broker import MockBroker  # noqa: E402
from app.adapters import unified_registry as ur  # noqa: E402

# ── 엔진 의존성 통제 (broker + 현재가) ──────────────────────────────
_STATE = {"broker": None, "price": 10000.0}


async def _fake_adapter(**kwargs):
    return _STATE["broker"]


async def _fake_price(broker, asset_class, symbol):
    return _STATE["price"]


ur.UnifiedRegistry.get_adapter_async = staticmethod(_fake_adapter)
eng._get_current_price = _fake_price

_FAILS = []


def check(name, cond, detail=""):
    mark = "PASS" if cond else "FAIL"
    print(f"  [{mark}] {name}" + (f" — {detail}" if detail else ""))
    if not cond:
        _FAILS.append(name)


def seed_user_instance():
    db = SessionLocal()
    try:
        u = m.User(username="e2e_adv", email="e2e_adv@t.com", hashed_password="x",
                   is_active=True, is_admin=False)
        db.add(u); db.commit(); db.refresh(u)
        inst = m.TradingInstance(user_id=u.id, name="mock", broker_type="mock",
                                 asset_class="stock", account_no="12345678", is_mock=True,
                                 connection_type="openapi")
        db.add(inst); db.commit(); db.refresh(inst)
        return u.id, inst.id
    finally:
        db.close()


def make_strategy(uid, iid, **over):
    db = SessionLocal()
    try:
        now = datetime.now(timezone.utc)
        base = dict(
            user_id=uid, instance_id=iid, asset_class="stock",
            symbol="005930", symbol_name="삼성전자",
            entry_condition_type="price_below", entry_value=10000,
            entry_size_type="krw", entry_size_value=1_000_000,
            take_profit_pct=2.0, stop_loss_pct=99.0, use_market_exit=True,
            status="pending_entry", expires_at=now + timedelta(days=5),
            user_consent_at=now,
        )
        base.update(over)
        s = m.ScheduledStrategy(**base)
        db.add(s); db.commit(); db.refresh(s)
        return s.id
    finally:
        db.close()


def load(sid):
    db = SessionLocal()
    try:
        s = db.get(m.ScheduledStrategy, sid)
        # 필요한 속성 미리 로드 후 detach
        _ = (s.status, s.entry_fill_price, s.entry_fill_qty, s.dca_current_tier,
             s.half_sold, s.cycle_count, s.exit_reason)
        db.expunge(s)
        return s
    finally:
        db.close()


async def tick(sid, price):
    _STATE["price"] = float(price)
    await eng._evaluate_one(load(sid))
    return load(sid)


async def scenario_dca_half_recursive(uid, iid):
    print("\n[시나리오 A] 물타기 3차 + 절반익절 + TP청산 + 반복매매")
    _STATE["broker"] = MockBroker(is_mock=True)
    eng._high_prices.clear()
    sid = make_strategy(
        uid, iid,
        dca_max_tiers=3, dca_drop_pct=5, dca_multiplier=2,
        half_sell_pct=1.0, take_profit_pct=2.0, stop_loss_pct=99.0,
        recursive=True, recursive_max_cycles=2,
    )

    s = await tick(sid, 10000)     # 진입
    check("1차 진입(entered, tier=1, 100주)", s.status == "entered" and s.dca_current_tier == 1 and abs(s.entry_fill_qty - 100) < 1,
          f"status={s.status} tier={s.dca_current_tier} qty={s.entry_fill_qty}")

    s = await tick(sid, 9500)      # -5% → 2차
    check("2차 물타기(tier=2, 평단<10000, 수량 증가)", s.dca_current_tier == 2 and s.entry_fill_price < 10000 and s.entry_fill_qty > 100,
          f"tier={s.dca_current_tier} avg={s.entry_fill_price:.1f} qty={s.entry_fill_qty}")

    s = await tick(sid, 9025)      # -5% → 3차
    check("3차 물타기(tier=3=최대)", s.dca_current_tier == 3,
          f"tier={s.dca_current_tier} avg={s.entry_fill_price:.1f} qty={s.entry_fill_qty}")

    avg = s.entry_fill_price
    qty_before_half = s.entry_fill_qty
    s = await tick(sid, avg * 1.012)   # +1.2% → 절반익절
    check("절반익절(half_sold=True, 수량 절반)", s.half_sold and s.entry_fill_qty < qty_before_half,
          f"half_sold={s.half_sold} qty {qty_before_half}->{s.entry_fill_qty}")

    s = await tick(sid, avg * 1.03)    # +3% → TP 전량청산 → 반복 재무장
    check("TP청산 후 반복 재무장(pending_entry, cycle=1)", s.status == "pending_entry" and s.cycle_count == 1,
          f"status={s.status} cycle={s.cycle_count}")

    # 2번째 사이클 (half_sell 이 재무장 시 False 로 리셋됨 → +N% 에서 절반익절이 TP보다 먼저 발동)
    s = await tick(sid, 10000)         # 재진입
    check("2사이클 재진입(entered)", s.status == "entered", f"status={s.status}")
    s = await tick(sid, 10120)         # +1.2% → 2사이클 절반익절 먼저
    check("2사이클 절반익절 재발동(half_sold=True)", s.half_sold, f"half_sold={s.half_sold}")
    s = await tick(sid, 10300)         # +3% → TP 전량청산 → 최대 사이클 도달로 재무장 중단
    check("2사이클 청산 후 최대사이클 도달(exited, cycle=2)", s.status == "exited" and s.cycle_count == 2,
          f"status={s.status} cycle={s.cycle_count}")


async def scenario_hold_line(uid, iid):
    print("\n[시나리오 B] 보유선(손절 대체)")
    _STATE["broker"] = MockBroker(is_mock=True)
    eng._high_prices.clear()
    sid = make_strategy(
        uid, iid, entry_condition_type="market",
        take_profit_pct=99.0, stop_loss_pct=3.0, hold_line_pct=10.0,
    )
    s = await tick(sid, 10000)     # 시장가 진입
    check("진입(entered)", s.status == "entered", f"status={s.status}")
    s = await tick(sid, 9500)      # -5% → 보유선(10%) 위 → 미청산(stop_loss 3% 무시)
    check("-5%에서 보유(보유선 위, 손절 안 함)", s.status == "entered", f"status={s.status}")
    s = await tick(sid, 8800)      # -12% → 보유선 이하 → 하드스탑
    check("-12%에서 보유선 하드스탑(exited, hold_line_stop)", s.status == "exited" and s.exit_reason == "hold_line_stop",
          f"status={s.status} reason={s.exit_reason}")


async def scenario_close_time(uid, iid):
    print("\n[시나리오 C] 종가매도")
    _STATE["broker"] = MockBroker(is_mock=True)
    eng._high_prices.clear()
    orig = eng._is_past_close_kst
    eng._is_past_close_kst = lambda t: True   # 장 마감 시각 도달 가정
    try:
        sid = make_strategy(
            uid, iid, entry_condition_type="market",
            take_profit_pct=99.0, stop_loss_pct=99.0,
            sell_at_close=True, close_time_kst="15:20",
        )
        s = await tick(sid, 10000)   # 진입
        check("진입(entered)", s.status == "entered", f"status={s.status}")
        s = await tick(sid, 10010)   # 마감 도달 → 종가청산
        check("종가청산(exited, close_time)", s.status == "exited" and s.exit_reason == "close_time",
              f"status={s.status} reason={s.exit_reason}")
    finally:
        eng._is_past_close_kst = orig


async def scenario_rsi_entry(uid, iid):
    print("\n[시나리오 D] RSI 진입 조건 (rsi_below)")
    _STATE["broker"] = MockBroker(is_mock=True)
    eng._high_prices.clear()
    orig = eng._recent_closes

    # 하락 시계열 → RSI 낮음(과매도) → rsi_below 30 진입 발동
    async def low_rsi(broker, ac, sym, n=40):
        return [10000 - i * 60 for i in range(40)]
    # 상승 시계열 → RSI 높음 → 미진입

    async def high_rsi(broker, ac, sym, n=40):
        return [10000 + i * 60 for i in range(40)]

    try:
        # 과매수(RSI 높음) → 진입 안 함
        eng._recent_closes = high_rsi
        sid = make_strategy(uid, iid, entry_condition_type="rsi_below", entry_value=30,
                            take_profit_pct=99, stop_loss_pct=99)
        s = await tick(sid, 9000)
        check("RSI 높음 → 미진입(pending_entry)", s.status == "pending_entry", f"status={s.status}")

        # 과매도(RSI 낮음) → 진입
        eng._recent_closes = low_rsi
        sid2 = make_strategy(uid, iid, entry_condition_type="rsi_below", entry_value=30,
                             take_profit_pct=99, stop_loss_pct=99)
        s2 = await tick(sid2, 9000)
        check("RSI 낮음(과매도) → 진입(entered)", s2.status == "entered", f"status={s2.status}")
    finally:
        eng._recent_closes = orig


async def scenario_indicator_entries(uid, iid):
    print("\n[시나리오 G] 지표 진입 (MA교차/볼린저/MACD)")
    _STATE["broker"] = MockBroker(is_mock=True)
    eng._high_prices.clear()
    orig = eng._recent_closes

    # 하락 추세(단기<장기) 끝에 마지막 봉만 급등 → MA5가 MA20을 '마지막 봉'에서 상향돌파
    async def golden_cross(broker, ac, sym, n=40):
        return [10000.0 - i * 10 for i in range(29)] + [11000.0]

    # 진동(밴드 폭 확보) — 볼린저 하단/현재가 비교용
    async def oscillate(broker, ac, sym, n=40):
        return [10000.0 + (100.0 if i % 2 else -100.0) for i in range(30)]

    async def v_shape(broker, ac, sym, n=40):
        down = [10000.0 - i * 40 for i in range(18)]
        up = [down[-1] + i * 70 for i in range(1, 13)]
        return down + up

    try:
        # MA 5/20 골든크로스(마지막 봉에서 교차) → 진입
        eng._recent_closes = golden_cross
        sid = make_strategy(uid, iid, entry_condition_type="ma_cross_up", entry_value=20,
                            take_profit_pct=99, stop_loss_pct=99)
        s = await tick(sid, 11000)
        check("MA 골든크로스 진입(entered)", s.status == "entered", f"status={s.status}")

        # 볼린저 하단 터치(현재가 < 하단밴드) → 진입
        eng._recent_closes = oscillate
        sid = make_strategy(uid, iid, entry_condition_type="bb_lower",
                            take_profit_pct=99, stop_loss_pct=99)
        s = await tick(sid, 9500)
        check("볼린저 하단 진입(entered)", s.status == "entered", f"status={s.status}")

        # 볼린저 정상가(밴드 안) → 미진입
        eng._recent_closes = oscillate
        sid = make_strategy(uid, iid, entry_condition_type="bb_lower",
                            take_profit_pct=99, stop_loss_pct=99)
        s = await tick(sid, 10000)
        check("볼린저 정상가 → 미진입(pending)", s.status == "pending_entry", f"status={s.status}")

        # MACD 진입 판정이 에러 없이 동작(V자) → entered 또는 pending
        eng._recent_closes = v_shape
        sid = make_strategy(uid, iid, entry_condition_type="macd_cross_up",
                            take_profit_pct=99, stop_loss_pct=99)
        s = await tick(sid, 11500)
        check("MACD 진입 판정 동작(entered/pending)", s.status in ("entered", "pending_entry"),
              f"status={s.status}")
    finally:
        eng._recent_closes = orig


async def scenario_split(uid, iid):
    print("\n[시나리오 H] 분할매수(3회) → 분할매도(2회)")
    _STATE["broker"] = MockBroker(is_mock=True)
    eng._high_prices.clear()
    sid = make_strategy(
        uid, iid, entry_condition_type="market",
        entry_size_type="krw", entry_size_value=900000,
        take_profit_pct=2.0, stop_loss_pct=99.0,
        split_buy_count=3, split_buy_interval_sec=0,
        split_sell_count=2, split_sell_interval_sec=0,
    )
    s = await tick(sid, 100)   # 매수 1/3 → entering
    check("분할매수 1조각(entering, done=1)", s.status == "entering" and s.split_buy_done == 1,
          f"status={s.status} done={s.split_buy_done}")
    s = await tick(sid, 100)   # 매수 2/3
    s = await tick(sid, 100)   # 매수 3/3 → entered
    check("분할매수 완료(entered, done=3, 수량=9000)", s.status == "entered" and s.split_buy_done == 3 and abs(s.entry_fill_qty - 9000) < 1,
          f"status={s.status} done={s.split_buy_done} qty={s.entry_fill_qty}")
    s = await tick(sid, 103)   # +3% TP → 분할매도 1/2 → exiting
    check("분할매도 1조각(exiting, done=1)", s.status == "exiting" and s.split_sell_done == 1,
          f"status={s.status} sell_done={s.split_sell_done} qty={s.entry_fill_qty}")
    s = await tick(sid, 103)   # 분할매도 2/2 → exited
    check("분할매도 완료(exited, done=2)", s.status == "exited" and s.split_sell_done == 2,
          f"status={s.status} sell_done={s.split_sell_done} qty={s.entry_fill_qty}")


async def scenario_tp_sl_priority(uid, iid):
    print("\n[시나리오 I] TP·SL 동시 근접 시 우선순위(TP 먼저) + 경계(>=)")
    _STATE["broker"] = MockBroker(is_mock=True)
    eng._high_prices.clear()
    # TP=2% / SL=2% 동시 설정 — 상승으로 TP 경계 도달 시 take_profit 이 발동해야 함
    sid = make_strategy(
        uid, iid, entry_condition_type="market",
        take_profit_pct=2.0, stop_loss_pct=2.0,
    )
    s = await tick(sid, 10000)     # 시장가 진입(평단 10000)
    check("진입(entered)", s.status == "entered", f"status={s.status}")
    s = await tick(sid, 10199)     # +1.99% → TP 경계 미달 → 보유
    check("+1.99% TP 경계 미달(entered, 미청산)", s.status == "entered",
          f"status={s.status} reason={s.exit_reason}")
    s = await tick(sid, 10200)     # +2.00% → TP 경계 도달(>=) → take_profit
    check("+2.00% TP 경계 도달 → take_profit 발동(SL 아님)",
          s.status == "exited" and s.exit_reason == "take_profit",
          f"status={s.status} reason={s.exit_reason}")


async def scenario_half_then_trailing(uid, iid):
    print("\n[시나리오 J] 절반매도 후 잔량 트레일링 발동")
    _STATE["broker"] = MockBroker(is_mock=True)
    eng._high_prices.clear()
    # half_sell +2% / 트레일링 arm +3% · distance 2% (TP/SL 은 비활성 수준)
    sid = make_strategy(
        uid, iid, entry_condition_type="market",
        take_profit_pct=99.0, stop_loss_pct=99.0,
        half_sell_pct=2.0, trailing_arm_pct=3.0, trailing_distance_pct=2.0,
    )
    s = await tick(sid, 10000)     # 진입(100주)
    check("진입(entered, 100주)", s.status == "entered" and abs(s.entry_fill_qty - 100) < 1,
          f"status={s.status} qty={s.entry_fill_qty}")
    s = await tick(sid, 10200)     # +2% → 절반매도(잔량 50, 트레일링 아직 미무장)
    check("절반매도(half_sold, 잔량 50, 미청산)",
          s.half_sold and s.status == "entered" and abs(s.entry_fill_qty - 50) < 1,
          f"half_sold={s.half_sold} status={s.status} qty={s.entry_fill_qty}")
    s = await tick(sid, 10350)     # 고점 +3.5% → 트레일링 무장(arm 3%), 아직 하락 전 → 보유
    check("고점 +3.5% 트레일링 무장 후 보유(entered)", s.status == "entered",
          f"status={s.status} reason={s.exit_reason}")
    s = await tick(sid, 10100)     # 고점 10350 대비 2% 이상 하락 → trailing_stop
    check("잔량 트레일링 발동(exited, trailing_stop)",
          s.status == "exited" and s.exit_reason == "trailing_stop",
          f"status={s.status} reason={s.exit_reason}")


async def scenario_exit_during_entering(uid, iid):
    print("\n[시나리오 K] 분할매수 진행 중 청산신호 도착 → 진입 완료 후에만 청산")
    _STATE["broker"] = MockBroker(is_mock=True)
    eng._high_prices.clear()
    # 분할매수 3회 · SL 5% — 분할 진행(entering) 중 급락해도 매도 평가 안 함(엔진: entering 은 매수 조각만)
    sid = make_strategy(
        uid, iid, entry_condition_type="market",
        entry_size_type="krw", entry_size_value=900000,
        take_profit_pct=2.0, stop_loss_pct=5.0,
        split_buy_count=3, split_buy_interval_sec=0,
    )
    s = await tick(sid, 100)   # 매수 1/3 → entering
    check("분할매수 1조각(entering, done=1)", s.status == "entering" and s.split_buy_done == 1,
          f"status={s.status} done={s.split_buy_done}")
    s = await tick(sid, 80)    # 급락(-20%) — 청산신호 상당하나 entering 중이므로 무시, 매수 조각만
    check("entering 중 급락 → 청산 무시(entering 유지, done=2)",
          s.status == "entering" and s.split_buy_done == 2 and s.status != "exited",
          f"status={s.status} done={s.split_buy_done}")
    s = await tick(sid, 80)    # 매수 3/3 → entered(진입 완료)
    check("분할매수 완료(entered, done=3)", s.status == "entered" and s.split_buy_done == 3,
          f"status={s.status} done={s.split_buy_done}")
    s = await tick(sid, 80)    # 진입 완료 후 비로소 SL 평가 → 평단 대비 -5% 이하 → stop_loss
    check("진입 완료 후 손절 발동(exited, stop_loss)",
          s.status == "exited" and s.exit_reason == "stop_loss",
          f"status={s.status} reason={s.exit_reason} avg-priced qty={s.entry_fill_qty}")


async def scenario_recursive_rearm(uid, iid):
    print("\n[시나리오 L] 반복매매 재무장(청산→pending_entry 복귀 + 런타임 상태 리셋)")
    _STATE["broker"] = MockBroker(is_mock=True)
    eng._high_prices.clear()
    sid = make_strategy(
        uid, iid, entry_condition_type="market",
        take_profit_pct=2.0, stop_loss_pct=99.0,
        recursive=True, recursive_max_cycles=3,
    )
    s = await tick(sid, 10000)     # 1사이클 진입
    check("1사이클 진입(entered)", s.status == "entered", f"status={s.status}")
    s = await tick(sid, 10200)     # +2% TP 청산 → 재무장
    check("청산 후 재무장(pending_entry, cycle=1, 체결상태 리셋)",
          s.status == "pending_entry" and s.cycle_count == 1
          and s.entry_fill_price == 0 and s.dca_current_tier == 0 and not s.half_sold,
          f"status={s.status} cycle={s.cycle_count} avg={s.entry_fill_price} tier={s.dca_current_tier}")
    s = await tick(sid, 10000)     # 2사이클 재진입
    check("2사이클 재진입(entered)", s.status == "entered", f"status={s.status}")
    s = await tick(sid, 10200)     # +2% TP 청산 → 재무장(cycle=2)
    check("2사이클 청산 후 재무장(pending_entry, cycle=2)",
          s.status == "pending_entry" and s.cycle_count == 2,
          f"status={s.status} cycle={s.cycle_count}")


async def scenario_close_priority(uid, iid):
    print("\n[시나리오 M] 종가매도 최우선(sell_at_close 가 TP/절반보다 먼저)")
    _STATE["broker"] = MockBroker(is_mock=True)
    eng._high_prices.clear()
    orig = eng._is_past_close_kst
    eng._is_past_close_kst = lambda t: True   # 장 마감 시각 도달 가정
    try:
        # 절반매도(+1%)·TP(+2%) 도 충족될 가격에서 종가매도가 최우선으로 발동해야 함
        sid = make_strategy(
            uid, iid, entry_condition_type="market",
            take_profit_pct=2.0, stop_loss_pct=99.0, half_sell_pct=1.0,
            sell_at_close=True, close_time_kst="15:20",
        )
        s = await tick(sid, 10000)   # 진입(진입틱엔 종가체크 안 함 → entered)
        check("진입(entered)", s.status == "entered", f"status={s.status}")
        s = await tick(sid, 10200)   # +2% (절반·TP 모두 충족) 이나 종가매도 최우선
        check("종가매도 최우선 발동(exited, close_time, 절반매도 미실행)",
              s.status == "exited" and s.exit_reason == "close_time" and not s.half_sold,
              f"status={s.status} reason={s.exit_reason} half_sold={s.half_sold}")
    finally:
        eng._is_past_close_kst = orig


async def scenario_holdline_vs_stop_boundary(uid, iid):
    print("\n[시나리오 N] 보유선 vs 손절 동시(hold_line 설정 시 손절 대체) + 경계")
    _STATE["broker"] = MockBroker(is_mock=True)
    eng._high_prices.clear()
    # hold_line 5% · stop_loss 2% — hold_line 설정 시 stop_loss(2%) 는 무시되고 보유선(-5%)만 하드스탑
    sid = make_strategy(
        uid, iid, entry_condition_type="market",
        take_profit_pct=99.0, stop_loss_pct=2.0, hold_line_pct=5.0,
    )
    s = await tick(sid, 10000)     # 진입(평단 10000)
    check("진입(entered)", s.status == "entered", f"status={s.status}")
    s = await tick(sid, 9800)      # -2% → stop_loss(2%)면 청산이나 hold_line 이 대체 → 보유
    check("-2%에서 손절 대체(hold_line 설정 → stop_loss 무시, entered)", s.status == "entered",
          f"status={s.status} reason={s.exit_reason}")
    s = await tick(sid, 9501)      # -4.99% → 보유선 경계 미달 → 보유
    check("-4.99% 보유선 경계 미달(entered)", s.status == "entered",
          f"status={s.status} reason={s.exit_reason}")
    s = await tick(sid, 9500)      # -5.00% → 보유선 경계 도달 → hold_line_stop
    check("-5.00% 보유선 하드스탑(exited, hold_line_stop)",
          s.status == "exited" and s.exit_reason == "hold_line_stop",
          f"status={s.status} reason={s.exit_reason}")


def scenario_performance(uid):
    print("\n[시나리오 E] 전략 성과 집계 API")
    from types import SimpleNamespace
    from app.api.routes.scheduled_strategy import my_scheduled_performance
    db = SessionLocal()
    try:
        perf = my_scheduled_performance(current_user=SimpleNamespace(id=uid), db=db)
    finally:
        db.close()
    check("성과 집계 반환(closed_trades>0, win_rate 존재)",
          perf.get("closed_trades", 0) > 0 and "win_rate" in perf,
          f"closed={perf.get('closed_trades')} win_rate={perf.get('win_rate')} pnl={perf.get('total_realized_pnl')}")


async def scenario_all_asset_classes(uid, iid):
    print("\n[시나리오 F] 전 자산군 연동 (crypto/spot/futures/us_stock)")
    from app.adapters.crypto_base import CryptoTicker, CryptoOrderResult, CryptoBalance
    from app.adapters.broker_base import OrderResult, StockQuote, AccountBalance

    class FakeCrypto:  # 업비트/빗썸/코인원 형태 (get_ticker→CryptoTicker.trade_price)
        async def get_ticker(self, market):
            return CryptoTicker(market=market, trade_price=_STATE["price"])
        async def buy_limit(self, market, price, volume):
            return CryptoOrderResult(success=True, order_id="c-buy", price=price, volume=volume)
        async def sell_market(self, market, volume):
            return CryptoOrderResult(success=True, order_id="c-sell")
        async def sell_limit(self, market, price, volume):
            return CryptoOrderResult(success=True, order_id="c-sell")
        async def get_balance(self, currency=None):
            return [CryptoBalance(currency="KRW", balance=10_000_000)]

    class FakeCCXT:  # spot/futures (get_ticker→dict, create_order→dict.id)
        async def get_ticker(self, symbol):
            return {"last": _STATE["price"]}
        async def create_order(self, symbol, side, amount, price=None, order_type="limit", params=None):
            return {"id": "ccxt-1", "symbol": symbol, "side": side, "amount": amount, "price": price}
        async def get_balance(self):
            return {"USDT": {"free": 50000.0, "used": 0, "total": 50000.0}}

    class FakeUS:  # 해외주식 (get_quote→object.current_price, buy/sell→OrderResult)
        async def get_quote(self, symbol):
            return StockQuote(code=symbol, name=symbol, price=_STATE["price"])
        async def buy(self, code, qty, price, order_type="limit"):
            return OrderResult(success=True, order_no="us-buy", filled_qty=qty, filled_price=price)
        async def sell(self, code, qty, price, order_type="limit"):
            return OrderResult(success=True, order_no="us-sell", filled_qty=qty, filled_price=price)
        async def get_balance(self):
            return AccountBalance(total_asset=100000, available_cash=100000, stock_value=0, total_pnl=0, pnl_rate=0)

    cases = [
        ("crypto", "KRW-BTC", "usdt", 1_000_000, FakeCrypto()),
        ("spot",   "BTC/USDT", "usdt", 1000, FakeCCXT()),
        ("futures", "BTCUSDT", "usdt", 1000, FakeCCXT()),
        ("us_stock", "AAPL", "shares", 10, FakeUS()),
    ]
    for ac, sym, size_type, size_val, broker in cases:
        _STATE["broker"] = broker
        eng._high_prices.clear()
        sid = make_strategy(uid, iid, asset_class=ac, symbol=sym, symbol_name=sym,
                            entry_condition_type="market", entry_size_type=size_type,
                            entry_size_value=size_val, take_profit_pct=2.0, stop_loss_pct=99.0)
        s = await tick(sid, 100.0)      # 시장가 진입
        entered = s.status == "entered" and s.entry_fill_qty > 0
        s = await tick(sid, 103.0)      # +3% → TP 청산
        exited = s.status == "exited"
        check(f"{ac} 진입→청산 (현재가 인식 + 주문 체결)", entered and exited,
              f"entered={entered} exited={exited} qty={s.entry_fill_qty}")

    # kis_us 실브로커 타입 인스턴스 경로 — broker_type=kis_us 인스턴스로도 엔진이
    # 어댑터 조회→진입→청산 전 경로를 통과하는지 검증 (FakeUS 주입 — 실 네트워크 호출 없음)
    db = SessionLocal()
    try:
        kis_inst = m.TradingInstance(user_id=uid, name="kis_us_e2e", broker_type="kis_us",
                                     asset_class="us_stock", account_no="87654321", is_mock=True,
                                     connection_type="openapi")
        db.add(kis_inst); db.commit(); db.refresh(kis_inst)
        kis_iid = kis_inst.id
    finally:
        db.close()
    _STATE["broker"] = FakeUS()
    eng._high_prices.clear()
    sid = make_strategy(uid, kis_iid, asset_class="us_stock", symbol="TSLA", symbol_name="TSLA",
                        entry_condition_type="market", entry_size_type="shares",
                        entry_size_value=10, take_profit_pct=2.0, stop_loss_pct=99.0)
    s = await tick(sid, 100.0)      # 시장가 진입
    entered = s.status == "entered" and s.entry_fill_qty > 0
    s = await tick(sid, 103.0)      # +3% → TP 청산
    exited = s.status == "exited"
    check("kis_us 인스턴스(broker_type=kis_us, us_stock) 진입→청산", entered and exited,
          f"entered={entered} exited={exited} qty={s.entry_fill_qty}")


async def main():
    uid, iid = seed_user_instance()
    await scenario_dca_half_recursive(uid, iid)
    await scenario_hold_line(uid, iid)
    await scenario_close_time(uid, iid)
    await scenario_rsi_entry(uid, iid)
    await scenario_indicator_entries(uid, iid)
    await scenario_split(uid, iid)
    await scenario_all_asset_classes(uid, iid)
    # ── 청산 규칙 충돌·경계 케이스 (회귀 보호) ──
    await scenario_tp_sl_priority(uid, iid)
    await scenario_half_then_trailing(uid, iid)
    await scenario_exit_during_entering(uid, iid)
    await scenario_recursive_rearm(uid, iid)
    await scenario_close_priority(uid, iid)
    await scenario_holdline_vs_stop_boundary(uid, iid)
    scenario_performance(uid)
    print("\n" + ("=" * 50))
    if _FAILS:
        print(f"❌ 실패 {len(_FAILS)}건: {_FAILS}")
        sys.exit(1)
    print("✅ 고급 전략 E2E 전부 통과 (물타기/절반익절/반복매매/보유선/종가매도)")


if __name__ == "__main__":
    asyncio.run(main())

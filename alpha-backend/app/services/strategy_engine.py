"""
알파시스템 전략매매 핵심 엔진 (services layer)

원본 KW.db 로직 기반 정확한 구현:
- dgap: 기준가에서 N% 하락 시 다음 차수 매수 트리거
- 분할매수: bsec초 간격으로 bcnt회 나눠서 매수
- target: 평균매수가 대비 N% 상승 시 매도
- target_gravity: 50이면 목표가 50% 도달 시 절반 먼저 매도
- cut: 평균매수가 대비 N% 하락 시 전량 손절
- holdv: 차수 진입 후 N% 하락 시 다음 차수 진행
- multi: 3차부터 4배수 (투자금 4배)

이 파일은 bridge_server.py가 받은 실시간 체결가를 처리하여
매수/매도 신호를 생성하는 상태머신이다.
"""

from __future__ import annotations

import asyncio
import logging
import json
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Optional, Callable, Awaitable

from ..db.local_strategy import LocalStrategyDB, get_local_db

logger = logging.getLogger(__name__)


# ── 설정 타입 ──────────────────────────────────────────────────────────────────

@dataclass
class StepStrategy:
    """차수별 전략 파라미터 (원본 step_stg 항목)"""
    step: int
    bsec: int = 10          # 분할매수 간격(초)
    bcnt: int = 10          # 분할매수 횟수
    ssec: int = 10          # 분할매도 간격(초)
    scnt: int = 5           # 분할매도 횟수
    target: float = 5.0     # 목표수익률 %
    target_gravity: int = 50 # 절반매도 기준 %
    holdtp: int = 3
    holdop: int = 0
    holdv: float = 0.0      # N% 하락 시 다음 차수
    sgap: float = 0.0       # 다음 차수 진입 gap
    smulti: int = 1         # 배수 (3차부터 4)

    @classmethod
    def from_dict(cls, d: dict[str, Any]) -> "StepStrategy":
        return cls(
            step=int(d.get("step", 1)),
            bsec=int(d.get("bsec", 10)),
            bcnt=int(d.get("bcnt", 10)),
            ssec=int(d.get("ssec", 10)),
            scnt=int(d.get("scnt", 5)),
            target=float(d.get("target", 5.0)),
            target_gravity=int(d.get("target_gravity", 50)),
            holdtp=int(d.get("holdtp", 3)),
            holdop=int(d.get("holdop", 0)),
            holdv=float(d.get("holdv", 0.0) or 0.0),
            sgap=float(d.get("sgap", 0.0)),
            smulti=int(d.get("smulti", 1)),
        )


@dataclass
class MultiConfig:
    """전략매매 종목 설정 (원본 tb_multi 구조)"""
    shcode: str
    hname: str = ""
    pd_amt: int = 500_000       # 1회 매수금액
    dgap: float = 5.0           # 기준가 대비 하락% (차수 진입 트리거)
    limit_step: int = 3         # 최대 차수
    target: float = 5.0         # 목표수익률 %
    target_gravity: int = 50    # 절반매도 기준 (50 = 목표 50% 도달 시 절반)
    cut: float = -7.0           # 손절선 %
    bsec: int = 10              # 분할매수 간격(초)
    bcnt: int = 10              # 분할매수 횟수
    ssec: int = 10              # 분할매도 간격(초)
    scnt: int = 5               # 분할매도 횟수
    holdv: float = 0.0          # 차수 진입 후 N% 하락 시 다음 차수
    step_stg: list[StepStrategy] = field(default_factory=list)

    @classmethod
    def from_db_row(cls, row: dict[str, Any]) -> "MultiConfig":
        stg_raw = row.get("step_stg", "[]")
        if isinstance(stg_raw, str):
            try:
                stg_raw = json.loads(stg_raw)
            except Exception:
                stg_raw = []

        return cls(
            shcode=row["shcode"],
            hname=row.get("hname", ""),
            pd_amt=int(row.get("pd_amt", 500_000)),
            dgap=float(row.get("dgap", 5.0)),
            limit_step=int(row.get("limit_step", 3)),
            target=float(row.get("target", 5.0)),
            target_gravity=int(row.get("target_gravity", 50)),
            cut=float(row.get("cut", -7.0)),
            bsec=int(row.get("bsec", 10)),
            bcnt=int(row.get("bcnt", 10)),
            ssec=int(row.get("ssec", 10)),
            scnt=int(row.get("scnt", 5)),
            holdv=float(row.get("holdv", 0.0) or 0.0),
            step_stg=[StepStrategy.from_dict(s) for s in stg_raw],
        )


# ── 종목별 런타임 상태 ────────────────────────────────────────────────────────

@dataclass
class StepInfo:
    """차수별 매수 기록"""
    step: int
    bprc: int = 0       # 매수가
    kprc: int = 0       # 기준가 (당시)
    buyamt: int = 0     # 매수금액
    buyqty: int = 0     # 매수수량
    start_dt: str = ""
    end_dt: str = ""
    dgap: float = 5.0
    cur_multi: int = 1
    sellamt: int = 0
    sellqty: int = 0


@dataclass
class MultiState:
    """종목별 전략매매 런타임 상태"""
    shcode: str
    config: MultiConfig

    # 현재 상태
    step: int = 0               # 현재 차수 (0 = 미시작)
    step_kprc: int = 0          # 현재 차수 기준가
    step_startdt: str = ""
    buyqty: int = 0             # 총 매수수량
    buyamt: int = 0             # 총 매수금액
    sellqty: int = 0
    sellamt: int = 0
    step_data: list[StepInfo] = field(default_factory=list)
    latest_price: int = 0       # 최근 체결가 (실시간 가격 갱신용)

    # 분할매수 진행 상태
    split_buy_task: Optional[asyncio.Task] = field(default=None, repr=False)
    split_buy_count: int = 0    # 현재 차수에서 분할매수 완료 횟수
    split_buy_target: int = 0   # 현재 차수 목표 분할횟수

    # 분할매도 진행 상태
    split_sell_task: Optional[asyncio.Task] = field(default=None, repr=False)
    split_sell_count: int = 0
    split_sell_target: int = 0

    # 목표가 절반매도 완료 여부
    gravity_sold: bool = False

    # 손절 완료
    is_cut: bool = False

    @property
    def buyprc(self) -> int:
        """평균매수가 계산"""
        if self.buyqty == 0:
            return 0
        return int(self.buyamt / self.buyqty)

    @property
    def target_price(self) -> int:
        """목표가 계산"""
        if self.buyprc == 0:
            return 0
        stg = self._get_step_stg()
        t = stg.target if stg else self.config.target
        return int(self.buyprc * (1 + t / 100))

    @property
    def cut_price(self) -> int:
        """손절가 계산"""
        if self.buyprc == 0:
            return 0
        return int(self.buyprc * (1 + self.config.cut / 100))

    @property
    def gravity_price(self) -> int:
        """절반매도 기준가 (목표가 X% 도달 시)"""
        if self.buyprc == 0:
            return 0
        stg = self._get_step_stg()
        gravity = stg.target_gravity if stg else self.config.target_gravity
        target = stg.target if stg else self.config.target
        # target_gravity = 50이면 목표가의 50% 지점
        partial_rate = target * gravity / 100
        return int(self.buyprc * (1 + partial_rate / 100))

    def _get_step_stg(self) -> Optional[StepStrategy]:
        if self.step <= 0 or not self.config.step_stg:
            return None
        idx = self.step - 1
        if idx < len(self.config.step_stg):
            return self.config.step_stg[idx]
        return self.config.step_stg[-1]

    def next_step_trigger_price(self) -> int:
        """다음 차수 매수 트리거 가격 계산"""
        if self.step_kprc == 0:
            return 0
        stg = self._get_step_stg()
        gap = stg.sgap if stg and stg.sgap > 0 else self.config.dgap
        return int(self.step_kprc * (1 - gap / 100))

    def cur_step_multi(self) -> int:
        """현재 차수 배수"""
        stg = self._get_step_stg()
        return stg.smulti if stg and stg.smulti > 0 else 1

    def cur_buy_amount(self) -> int:
        """현재 차수 실제 매수금액 (배수 반영)"""
        return self.config.pd_amt * self.cur_step_multi()


# ── 주문 콜백 타입 ────────────────────────────────────────────────────────────

OrderCallback = Callable[
    [str, str, int, int, int],  # shcode, gbn(1:buy/2:sell), price, qty, step
    Awaitable[bool]
]


# ── 핵심 엔진 ─────────────────────────────────────────────────────────────────

class MultiStrategyEngine:
    """
    원본 알파시스템 전략매매 엔진

    브릿지 서버(bridge_server.py)로부터 실시간 체결가를 받아
    전략 조건을 체크하고 매수/매도 주문을 생성한다.
    """

    def __init__(
        self,
        db: Optional[LocalStrategyDB] = None,
        order_callback: Optional[OrderCallback] = None,
    ) -> None:
        self.db = db or get_local_db()
        self.order_callback = order_callback
        # 종목별 런타임 상태 {shcode: MultiState}
        self._states: dict[str, MultiState] = {}
        # 기준가 캐시 {shcode: 전일종가}
        self._base_prices: dict[str, int] = {}

    # ── 외부 인터페이스 ──────────────────────────────────────────────────────

    def load_from_db(self) -> None:
        """DB에서 전략 종목 로드"""
        rows = self.db.get_all_multi()
        for row in rows:
            if not row.get("IsRUN"):
                continue
            try:
                config = MultiConfig.from_db_row(row)
                state = self._build_state(config, row)
                self._states[config.shcode] = state
                logger.info(f"[Engine] 종목 로드: {config.shcode} {config.hname} (step={state.step})")
            except Exception as e:
                logger.error(f"[Engine] 종목 로드 오류 {row.get('shcode')}: {e}", exc_info=True)
        logger.info(f"[Engine] {len(self._states)}개 종목 로드 완료")

    def add_stock(self, config: MultiConfig, base_price: int = 0) -> None:
        """전략 종목 추가"""
        state = MultiState(shcode=config.shcode, config=config)
        if base_price > 0:
            self._base_prices[config.shcode] = base_price
            state.step_kprc = base_price
        self._states[config.shcode] = state
        # DB 저장
        self.db.upsert_multi({
            "shcode": config.shcode,
            "hname": config.hname,
            "pd_amt": config.pd_amt,
            "dgap": config.dgap,
            "limit_step": config.limit_step,
            "target": config.target,
            "target_gravity": config.target_gravity,
            "cut": config.cut,
            "bsec": config.bsec,
            "bcnt": config.bcnt,
            "ssec": config.ssec,
            "scnt": config.scnt,
            "holdv": config.holdv,
            "IsRUN": 1,
            "step_stg": [vars(s) for s in config.step_stg],
        })
        logger.info(f"[Engine] 종목 추가: {config.shcode} {config.hname}")

    def remove_stock(self, shcode: str) -> None:
        """전략 종목 제거"""
        if shcode in self._states:
            state = self._states[shcode]
            if state.split_buy_task:
                state.split_buy_task.cancel()
            if state.split_sell_task:
                state.split_sell_task.cancel()
            del self._states[shcode]
        self.db.delete_multi(shcode)
        logger.info(f"[Engine] 종목 제거: {shcode}")

    def set_base_price(self, shcode: str, price: int) -> None:
        """기준가(전일종가) 설정"""
        self._base_prices[shcode] = price
        if shcode in self._states:
            state = self._states[shcode]
            if state.step == 0:
                state.step_kprc = price

    async def on_price_update(self, shcode: str, price: int) -> None:
        """
        실시간 체결가 업데이트 — 메인 진입점

        bridge_server.py에서 매 체결 시 호출한다.
        """
        state = self._states.get(shcode)
        if state is None:
            return

        # 실시간 가격 캐시 업데이트
        state.latest_price = price

        try:
            # 1. 최초 진입 (step=0): 기준가 기준 1차 매수 체크
            if state.step == 0:
                await self._check_initial_entry(state, price)
                return

            # 2. 보유 중: 매도 조건 체크
            if state.buyqty > state.sellqty:
                await self._check_sell_conditions(state, price)

            # 3. 다음 차수 진입 체크
            if state.step < state.config.limit_step and not state.is_cut:
                await self._check_next_step(state, price)

        except Exception as e:
            logger.error(f"[Engine] 가격 처리 오류 {shcode}: {e}", exc_info=True)

    async def trigger_buy(self, shcode: str, step: int, price: int = 0) -> None:
        """
        강제 매수 트리거 (차수 지정)
        분할매수: bsec초 간격으로 bcnt회 나눠서 매수
        """
        state = self._states.get(shcode)
        if state is None:
            logger.warning(f"[Engine] 종목 없음: {shcode}")
            return

        # 가격이 제공되면 최신 가격으로 업데이트
        if price > 0:
            state.latest_price = price

        stg = state.config.step_stg[step - 1] if (
            state.config.step_stg and step <= len(state.config.step_stg)
        ) else None

        bsec = stg.bsec if stg else state.config.bsec
        bcnt = stg.bcnt if stg else state.config.bcnt
        buy_amount = state.cur_buy_amount()
        unit_amount = buy_amount // bcnt

        logger.info(
            f"[Engine] {shcode} {step}차 분할매수 시작: "
            f"{bcnt}회 x {unit_amount:,}원 ({bsec}초 간격)"
        )

        state.step = step
        state.step_startdt = datetime.now().strftime("%Y%m%d%H%M%S")
        state.split_buy_count = 0
        state.split_buy_target = bcnt

        # 기존 분할매수 태스크 취소
        if state.split_buy_task and not state.split_buy_task.done():
            state.split_buy_task.cancel()

        state.split_buy_task = asyncio.create_task(
            self._run_split_buy(state, price, unit_amount, bsec, bcnt, step)
        )
        self.db.write_log("INFO", f"{state.config.hname} {step}차 분할매수 시작", {
            "shcode": shcode, "step": step, "bcnt": bcnt, "bsec": bsec,
            "unit_amount": unit_amount, "price": price
        })

    async def trigger_sell(self, shcode: str, reason: str = "강제매도", qty: int = 0) -> None:
        """
        매도 트리거 (분할매도)
        ssec초 간격으로 scnt회 나눠서 매도
        """
        state = self._states.get(shcode)
        if state is None:
            return

        remaining_qty = state.buyqty - state.sellqty
        if remaining_qty <= 0:
            logger.warning(f"[Engine] {shcode} 매도할 수량 없음")
            return

        sell_qty = qty if qty > 0 else remaining_qty
        stg = state._get_step_stg()
        ssec = stg.ssec if stg else state.config.ssec
        scnt = min(stg.scnt if stg else state.config.scnt, sell_qty)
        unit_qty = max(1, sell_qty // scnt)

        logger.info(f"[Engine] {shcode} 분할매도: {scnt}회 x {unit_qty}주 ({reason})")

        if state.split_sell_task and not state.split_sell_task.done():
            state.split_sell_task.cancel()

        state.split_sell_task = asyncio.create_task(
            self._run_split_sell(state, unit_qty, scnt, ssec, reason)
        )
        self.db.write_log("INFO", f"{state.config.hname} 매도 트리거: {reason}", {
            "shcode": shcode, "qty": sell_qty, "reason": reason
        })

    async def check_cut(self, shcode: str, price: int) -> bool:
        """
        손절 조건 체크 및 실행
        평균매수가 대비 cut% 하락 시 전량 손절
        """
        state = self._states.get(shcode)
        if state is None or state.buyqty == 0:
            return False

        cut_price = state.cut_price
        if cut_price > 0 and price <= cut_price:
            logger.info(
                f"[Engine] {shcode} 손절 트리거! "
                f"현재가:{price:,} 손절가:{cut_price:,} ({state.config.cut}%)"
            )
            state.is_cut = True
            await self.trigger_sell(shcode, reason=f"손절({state.config.cut}%)")
            self.db.write_log("WARN", f"{state.config.hname} 손절 실행", {
                "shcode": shcode, "price": price, "cut_price": cut_price,
                "buyprc": state.buyprc, "step": state.step
            })
            return True
        return False

    def update_step_data(self, shcode: str, step_info: dict[str, Any]) -> None:
        """차수 정보 업데이트 (체결 콜백에서 호출)"""
        state = self._states.get(shcode)
        if state is None:
            return

        si = StepInfo(
            step=step_info.get("step", state.step),
            bprc=step_info.get("bprc", 0),
            kprc=step_info.get("kprc", state.step_kprc),
            buyamt=step_info.get("buyamt", 0),
            buyqty=step_info.get("buyqty", 0),
            start_dt=step_info.get("start_dt", ""),
            end_dt=step_info.get("end_dt", ""),
        )

        # 기존 차수 갱신 또는 추가
        found = False
        for i, existing in enumerate(state.step_data):
            if existing.step == si.step:
                state.step_data[i] = si
                found = True
                break
        if not found:
            state.step_data.append(si)

        # DB 저장
        self.db.update_step(
            shcode=shcode,
            step=state.step,
            step_data=[vars(s) for s in state.step_data],
            step_kprc=state.step_kprc,
        )

    def get_status(self, shcode: str) -> Optional[dict[str, Any]]:
        """종목 현재 상태 반환"""
        state = self._states.get(shcode)
        if state is None:
            return None

        return {
            "shcode": shcode,
            "hname": state.config.hname,
            "step": state.step,
            "limit_step": state.config.limit_step,
            "buyqty": state.buyqty,
            "buyamt": state.buyamt,
            "sellqty": state.sellqty,
            "buyprc": state.buyprc,
            "target_price": state.target_price,
            "cut_price": state.cut_price,
            "gravity_price": state.gravity_price,
            "next_step_price": state.next_step_trigger_price(),
            "gravity_sold": state.gravity_sold,
            "is_cut": state.is_cut,
            "step_data": [vars(s) for s in state.step_data],
        }

    def get_all_status(self) -> list[dict[str, Any]]:
        return [self.get_status(s) for s in self._states if self.get_status(s)]

    # ── 내부 로직 ────────────────────────────────────────────────────────────

    async def _check_initial_entry(self, state: MultiState, price: int) -> None:
        """1차 매수 진입 체크: 기준가에서 dgap% 하락 시"""
        base = self._base_prices.get(state.shcode, 0)
        if base <= 0:
            return

        trigger_price = int(base * (1 - state.config.dgap / 100))
        if price <= trigger_price:
            logger.info(
                f"[Engine] {state.shcode} 1차 진입: "
                f"기준가:{base:,} 트리거:{trigger_price:,} 현재가:{price:,}"
            )
            state.step_kprc = base
            await self.trigger_buy(state.shcode, step=1, price=price)

    async def _check_next_step(self, state: MultiState, price: int) -> None:
        """다음 차수 진입 체크"""
        if state.step >= state.config.limit_step:
            return
        if state.split_buy_task and not state.split_buy_task.done():
            return  # 분할매수 진행 중

        next_step = state.step + 1
        trigger_price = state.next_step_trigger_price()
        if trigger_price <= 0:
            return

        # holdv 체크: 차수 진입 후 N% 추가 하락 시 다음 차수
        stg = state._get_step_stg()
        holdv = stg.holdv if stg else state.config.holdv
        if holdv < 0:
            # holdv = -3이면 현재 차수 기준가 대비 -3% 하락 시
            hold_trigger = int(state.step_kprc * (1 + holdv / 100))
            if price > hold_trigger:
                return  # holdv 조건 미달

        if price <= trigger_price:
            logger.info(
                f"[Engine] {state.shcode} {next_step}차 진입: "
                f"트리거:{trigger_price:,} 현재가:{price:,}"
            )
            state.step_kprc = price  # 새 기준가 갱신
            await self.trigger_buy(state.shcode, step=next_step, price=price)

    async def _check_sell_conditions(self, state: MultiState, price: int) -> None:
        """매도 조건 체크 (목표가/절반매도/손절)"""
        if state.buyqty <= state.sellqty:
            return

        # 손절 체크 (최우선)
        if await self.check_cut(state.shcode, price):
            return

        # 절반매도 체크 (target_gravity)
        if not state.gravity_sold and state.config.target_gravity > 0:
            gravity_price = state.gravity_price
            if gravity_price > 0 and price >= gravity_price:
                half_qty = (state.buyqty - state.sellqty) // 2
                if half_qty > 0:
                    logger.info(
                        f"[Engine] {state.shcode} 절반매도: "
                        f"현재가:{price:,} 기준가:{gravity_price:,} ({half_qty}주)"
                    )
                    state.gravity_sold = True
                    await self.trigger_sell(state.shcode, reason="목표도달_절반매도", qty=half_qty)
                    return

        # 목표가 도달 → 잔량 전량 매도
        target_price = state.target_price
        if target_price > 0 and price >= target_price:
            remaining = state.buyqty - state.sellqty
            if remaining > 0:
                logger.info(
                    f"[Engine] {state.shcode} 목표가 도달: "
                    f"현재가:{price:,} 목표가:{target_price:,} ({remaining}주)"
                )
                await self.trigger_sell(state.shcode, reason="목표가_전량매도", qty=remaining)

    async def _run_split_buy(
        self,
        state: MultiState,
        price: int,
        unit_amount: int,
        bsec: int,
        bcnt: int,
        step: int,
    ) -> None:
        """분할매수 실행: bsec초 간격으로 bcnt회"""
        total_qty = 0
        total_amt = 0

        for i in range(bcnt):
            if state.is_cut:
                logger.info(f"[Engine] {state.shcode} 분할매수 중단 (손절)")
                break

            # 현재 가격 기준 수량 계산 (단주 기준)
            buy_price = state.latest_price
            if buy_price <= 0:
                continue

            qty = max(1, unit_amount // buy_price)
            amt = qty * buy_price

            success = await self._execute_order(
                state.shcode, "1", buy_price, qty, step
            )
            if success:
                total_qty += qty
                total_amt += amt
                state.split_buy_count += 1
                state.buyqty += qty
                state.buyamt += amt
                logger.debug(
                    f"[Engine] {state.shcode} 분할매수 {i+1}/{bcnt}: "
                    f"{qty}주 @{buy_price:,}원"
                )

            # 마지막 회차가 아니면 대기
            if i < bcnt - 1:
                await asyncio.sleep(bsec)

        # 차수 기록 저장
        if total_qty > 0:
            self.update_step_data(state.shcode, {
                "step": step,
                "bprc": state.buyprc,
                "kprc": state.step_kprc,
                "buyamt": total_amt,
                "buyqty": total_qty,
                "start_dt": state.step_startdt,
                "end_dt": datetime.now().strftime("%Y%m%d%H%M%S"),
            })
            logger.info(
                f"[Engine] {state.shcode} {step}차 분할매수 완료: "
                f"{total_qty}주 합계 {total_amt:,}원"
            )

    async def _run_split_sell(
        self,
        state: MultiState,
        unit_qty: int,
        scnt: int,
        ssec: int,
        reason: str,
    ) -> None:
        """분할매도 실행: ssec초 간격으로 scnt회"""
        total_qty = 0
        total_amt = 0

        for i in range(scnt):
            remaining = state.buyqty - state.sellqty
            if remaining <= 0:
                break

            sell_qty = min(unit_qty, remaining)
            sell_price = 0  # 시장가

            success = await self._execute_order(
                state.shcode, "2", sell_price, sell_qty, state.step
            )
            if success:
                total_qty += sell_qty
                state.sellqty += sell_qty
                logger.debug(
                    f"[Engine] {state.shcode} 분할매도 {i+1}/{scnt}: {sell_qty}주"
                )

            if i < scnt - 1:
                await asyncio.sleep(ssec)

        # 전량 매도 완료 시 리셋
        if state.sellqty >= state.buyqty:
            self._reset_state(state)

        self.db.write_log("INFO", f"{state.config.hname} 매도 완료: {reason}", {
            "shcode": state.shcode, "total_qty": total_qty, "reason": reason
        })

    async def _execute_order(
        self,
        shcode: str,
        gbn: str,  # "1":매수, "2":매도
        price: int,
        qty: int,
        step: int,
    ) -> bool:
        """주문 실행 (콜백 호출)"""
        if self.order_callback:
            try:
                result = await self.order_callback(shcode, gbn, price, qty, step)
                if result:
                    # 체결 내역 DB 저장
                    now = datetime.now().strftime("%Y%m%d%H%M%S")
                    self.db.insert_trade({
                        "ymd_ordno": f"{now[:8]}_{now[8:]}_{shcode}_{gbn}",
                        "ltc": now,
                        "shcode": shcode,
                        "mmgbn": gbn,
                        "prc": price,
                        "qty": qty,
                        "buyprc": self._states[shcode].buyprc if shcode in self._states else 0,
                    })
                return result
            except Exception as e:
                logger.error(f"[Engine] 주문 실행 오류 {shcode}: {e}", exc_info=True)
                return False
        else:
            # Dry-run (콜백 없음)
            logger.info(
                f"[Engine][DRY-RUN] 주문: {shcode} {'매수' if gbn=='1' else '매도'} "
                f"{qty}주 @{price:,}원 (step={step})"
            )
            return True

    def _reset_state(self, state: MultiState) -> None:
        """매도 완료 후 상태 리셋 (반복매매)"""
        shcode = state.shcode
        config = state.config
        self._states[shcode] = MultiState(shcode=shcode, config=config)
        if shcode in self._base_prices:
            self._states[shcode].step_kprc = self._base_prices[shcode]
        logger.info(f"[Engine] {shcode} 상태 리셋 (반복매매 대기)")

    def _build_state(self, config: MultiConfig, row: dict[str, Any]) -> MultiState:
        """DB 행에서 런타임 상태 복원"""
        state = MultiState(shcode=config.shcode, config=config)
        state.step = int(row.get("step", 0))
        state.step_kprc = int(row.get("step_kprc", 0))
        state.step_startdt = str(row.get("step_startdt", ""))
        state.buyqty = int(row.get("buyqty", 0))
        state.buyamt = int(row.get("buyamt", 0))
        state.sellqty = int(row.get("sellqty", 0))
        state.sellamt = int(row.get("sellamt", 0))

        step_data_raw = row.get("step_data", "[]")
        if isinstance(step_data_raw, str):
            try:
                step_data_raw = json.loads(step_data_raw)
            except Exception:
                step_data_raw = []
        state.step_data = [
            StepInfo(
                step=int(d.get("step", 0)),
                bprc=int(d.get("bprc", 0)),
                kprc=int(d.get("kprc", 0)),
                buyamt=int(d.get("buyamt", 0)),
                buyqty=int(d.get("buyqty", 0)),
                start_dt=str(d.get("start_dt", "")),
                end_dt=str(d.get("end_dt", "")),
            )
            for d in step_data_raw
        ]
        return state


# ── 전역 싱글톤 ───────────────────────────────────────────────────────────────

_engine_instance: Optional[MultiStrategyEngine] = None


def get_strategy_engine() -> MultiStrategyEngine:
    global _engine_instance
    if _engine_instance is None:
        _engine_instance = MultiStrategyEngine()
    return _engine_instance


# ── 테스트 ────────────────────────────────────────────────────────────────────
if __name__ == "__main__":
    import tempfile
    from pathlib import Path

    async def test():
        # 임시 DB
        with tempfile.NamedTemporaryFile(suffix=".db", delete=False) as f:
            test_db_path = Path(f.name)

        from ..db.local_strategy import LocalStrategyDB
        db = LocalStrategyDB(test_db_path)

        orders_executed: list[dict] = []

        async def mock_order(shcode: str, gbn: str, price: int, qty: int, step: int) -> bool:
            orders_executed.append({"shcode": shcode, "gbn": gbn, "price": price, "qty": qty, "step": step})
            return True

        engine = MultiStrategyEngine(db=db, order_callback=mock_order)

        config = MultiConfig(
            shcode="005930",
            hname="삼성전자",
            pd_amt=500_000,
            dgap=5.0,
            limit_step=3,
            target=5.0,
            target_gravity=50,
            cut=-7.0,
            bsec=0,   # 테스트: 대기 없음
            bcnt=3,
            ssec=0,
            scnt=2,
        )
        engine.add_stock(config, base_price=80_000)

        # 1차 진입 (기준가 80000, dgap=5% → 76000 이하)
        await engine.on_price_update("005930", 76_000)
        await asyncio.sleep(0.1)  # 분할매수 완료 대기

        status = engine.get_status("005930")
        print(f"1차 진입 후 - step:{status['step']} buyqty:{status['buyqty']} buyprc:{status['buyprc']}")
        print(f"목표가: {status['target_price']:,} 손절가: {status['cut_price']:,}")
        print(f"주문 실행 횟수: {len(orders_executed)}")
        assert status["step"] == 1, "step should be 1"
        assert status["buyqty"] > 0, "buyqty should be > 0"

        # 목표가 도달 테스트
        target_price = status["target_price"]
        await engine.on_price_update("005930", target_price + 100)
        await asyncio.sleep(0.1)

        print("✅ MultiStrategyEngine 테스트 통과")
        test_db_path.unlink()

    asyncio.run(test())

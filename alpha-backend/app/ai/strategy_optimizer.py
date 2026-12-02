"""
AI 전략 자동 최적화 (auto-research 패턴)

매일 장 마감 후 자동 실행:
  1. 현재 파라미터 읽기
  2. Grid / Random Search로 파라미터 탐색
  3. 백테스트 실행
  4. 샤프 개선 시 업데이트 + 로그 저장
  5. 성과 하락 시 롤백

LLM 불필요 — 순수 Python 파라미터 탐색
"""

import json
import random
import logging
import os
import re
from datetime import datetime, timezone
from dataclasses import dataclass, asdict
from typing import Iterable, List, Dict, Any, Optional, Tuple

logger = logging.getLogger(__name__)

# ── 이력 파일이름 — ★이름이 아니라 ⟪시각⟫ 으로 늘어놓는다★ ───────────────────
# ★지어낸 문제가 아니다 — 소스로 셌다(§178 · 2026-10-15)★
#   `_save_log` 는 파일을 `{strategy_id}_{YYYYmmdd_HHMMSS}.json` 으로 짓는다.
#   종전의 `get_history` 는 그 ⟪파일이름 전체⟫ 를 문자열 내림순으로 정렬했고,
#   그러면 ★전략 ID 가 시각보다 앞에 선다★. 전략 ID 는 `str(strategy.id)`(숫자)다
#   (`ai_scheduler.py:680`).
#   ⇒ ① `9_20260101_...` 가 `12_20261015_...` 보다 앞에 서고(문자열 정렬),
#      `limit` 이 그 순서로 자르니 ★가장 늦게 돈 기록이 응답에서 통째로
#      잘릴 수 있었다★ — 화면은 받은 것 가운데서만 고를 수 있어 되살릴 길이 없다
#      (`alpha-web-trading/src/lib/aiReportShape.ts` 의 `aiOptimizerView`).
#      ② `strategy_id` 필터가 `fname.startswith(...)` 여서 ★`strategy_id=1` 이
#      `10_*`·`12_*`·`123_*` 까지 다 끌어왔다★ — ⟪1번 전략의 이력⟫ 을 물었는데
#      남의 전략 기록을 받았고, 라우트는 그것을 `strategy_id: "1"` 로 돌려줬다
#      (§178 — 1번 것이 아닌 기록을 ⟪1번 것⟫ 이라고 단정했다).
#   ★새로 재는 값은 0개다★ 새 칸·새 라우트·새 조회 0개 — 정렬과 필터를 한 벌로
#   모으고 시험이 그 한 벌을 직접 부른다.
_LOG_NAME_RE = re.compile(r"^(?P<sid>.+)_(?P<ts>\d{8}_\d{6})\.json$")


def parse_log_filename(fname: str) -> Optional[Tuple[str, str]]:
    """`{strategy_id}_{YYYYmmdd_HHMMSS}.json` → `(strategy_id, ts)`. 그 꼴이 아니면 `None`.

    ★전략 ID 에 `_` 가 있어도 가른다★ 시각 꼬리가 맨 뒤라 탐욕 매칭(`.+`)이
    앞의 이름 전부를 가진다 (`my_strat_20260324_220000.json`
    → `("my_strat", "20260324_220000")`).
    """
    m = _LOG_NAME_RE.match(fname)
    if m is None:
        return None
    return m.group("sid"), m.group("ts")


def history_order(files: Iterable[str], strategy_id: Optional[str] = None) -> List[str]:
    """이력 파일이름을 ★저장 시각이 늦은 것부터★ 늘어놓는다.

    `strategy_id` 를 주면 ★정확히 그 전략★ 만 남긴다(종전 `startswith` 가 아니다).
    ★시각을 읽을 수 없는 이름은 버리지 않고 맨 뒤에 둔다(§178)★ — 다만 그 이름에서는
    ⟪어느 전략 것인지⟫ 를 알 수 없으니, 전략을 집어 물은 회에는 ⟪그 전략 것이다⟫ 라고
    단정하지 않고 뺀다(남의 기록을 돌려주는 편이 더 나쁘다).
    """
    dated: List[Tuple[str, str]] = []
    undated: List[str] = []
    for fname in files:
        if not fname.endswith(".json"):
            continue
        parsed = parse_log_filename(fname)
        if parsed is None:
            if strategy_id is None:
                undated.append(fname)
            continue
        sid, ts = parsed
        if strategy_id is not None and sid != strategy_id:
            continue
        dated.append((ts, fname))
    # 같은 초에 쌓인 두 기록은 이름으로 가른다(새 기준을 짓지 않고 ⟪확정적⟫ 이기만 하면 된다).
    dated.sort(reverse=True)
    return [fname for _, fname in dated] + sorted(undated, reverse=True)


# ── 로그 저장 경로 ──────────────────────────────────────────────────────────────
LOG_DIR = os.path.join(os.path.dirname(__file__), "..", "..", "logs", "ai_optimizer")


@dataclass
class OptimParams:
    """최적화 대상 파라미터 범위 정의"""
    drop_rate: float = 5.0        # 하락폭 % (매수 트리거)
    multiplier: float = 1.0       # 배수
    max_rounds: int = 4           # 최대 차수
    target_rate: float = 5.0      # 목표선 %
    stop_loss: float = -20.0      # 손절선 %
    hold_ratio: float = 50.0      # 보유비율 %
    split_count: int = 10         # 분할 횟수


@dataclass
class BacktestScore:
    sharpe_ratio: float = 0.0
    total_return_pct: float = 0.0
    win_rate: float = 0.0
    max_drawdown: float = 0.0
    total_trades: int = 0


@dataclass
class OptimizationLog:
    strategy_id: str
    run_at: str
    method: str            # grid_search | random_search
    iteration: int
    params_before: Dict[str, Any]
    params_after: Dict[str, Any]
    score_before: Dict[str, Any]
    score_after: Dict[str, Any]
    improved: bool
    delta_sharpe: float
    note: str = ""
    # ★그 회차에 ⟪그 전략이 불린 이름⟫★ 고객은 전략을 DB 번호로 부르지 않는다 —
    #   웹 「⚙ AI 전략 최적화 결과」 머리가 `전략 1`(옛 기록은 `전략 default`)만 적어
    #   ⟪내 전략 가운데 어느 것의 결과인지⟫ 를 고를 길이 0개였다.
    #   ★돈 때의 이름을 적는다 — 지금 이름을 다시 읽지 않는다★ 나중에 이름을 바꾼
    #   전략에 새 이름을 붙이면 ⟪그 회차에 없던 사실⟫ 을 적는 것이 된다(§178).
    #   옛 기록에는 이 칸이 없다 — 그때는 번호만 적는다(지어내지 않는다).
    strategy_name: Optional[str] = None


# ── 파라미터 탐색 공간 ──────────────────────────────────────────────────────────

PARAM_GRID = {
    "drop_rate":   [3.0, 4.0, 5.0, 6.0, 7.0, 8.0, 10.0],
    "multiplier":  [1.0, 1.5, 2.0, 2.5, 3.0],
    "max_rounds":  [3, 4, 5, 6],
    "target_rate": [3.0, 4.0, 5.0, 6.0, 7.0, 8.0],
    "stop_loss":   [-10.0, -15.0, -20.0, -25.0, -30.0],
    "hold_ratio":  [30.0, 40.0, 50.0, 60.0, 70.0],
    "split_count": [5, 8, 10, 12, 15],
}

PARAM_RANDOM_RANGES = {
    "drop_rate":   (2.0, 12.0),
    "multiplier":  (1.0, 4.0),
    "max_rounds":  (2, 8),
    "target_rate": (2.0, 12.0),
    "stop_loss":   (-35.0, -5.0),
    "hold_ratio":  (20.0, 80.0),
    "split_count": (3, 20),
}


# ── 내부 백테스트 (Mock — 실 데이터 없을 때 시뮬레이션) ────────────────────────

def _simulate_backtest(
    params: OptimParams, price_data: Optional[List[Dict]] = None
) -> Optional[BacktestScore]:
    """파라미터 백테스트 점수. **실 가격 데이터가 없으면 ``None``.**

    ★§178★ 과거엔 `_heuristic_score()` 로 폴백했는데, 그 함수는
      sharpe   = 파라미터 휴리스틱 + `random.gauss(0, 0.3)`
      win_rate = 40 + drop_score*20 + `random.gauss(0, 5.0)`
      수익률·MDD·거래수도 전부 `random.gauss` / `random.randint(30, 200)`
    였다. 즉 **한 번도 실행된 적 없는 매매의 샤프지수·승률·수익률**이 만들어져
    최적화 로그(JSON)에 저장되고 `/api/ai/optimization/history` 로 서빙됐으며,
    22:00 스케줄러가 텔레그램으로 "✅ 최적화 완료"라고 보고했다.
    백테스트할 데이터가 없으면 점수는 **없는 것**이다.
    """
    if price_data:
        return _real_backtest(params, price_data)
    return None


def _real_backtest(params: OptimParams, price_data: List[Dict]) -> Optional[BacktestScore]:
    """실 가격 데이터 기반 단순화된 매매 시뮬레이션. 종가가 없으면 ``None``."""
    capital = 1_000_000.0
    cash = capital * (params.hold_ratio / 100.0)
    invested = 0.0
    round_count = 0
    buy_price: Optional[float] = None
    trades = []

    prices = [d["close"] for d in price_data if "close" in d]
    if not prices:
        # 난수 점수로 폴백하지 않는다 — 데이터가 없으면 결과도 없다(§178).
        return None

    for i in range(1, len(prices)):
        price = prices[i]
        prev = prices[i - 1]
        change_pct = (price - prev) / prev * 100

        # 매수 조건
        if buy_price is None and change_pct <= -params.drop_rate and round_count < params.max_rounds:
            buy_amount = min(cash / params.split_count, cash)
            qty = int(buy_amount / price)
            if qty > 0:
                buy_price = price
                invested += qty * price
                cash -= qty * price
                round_count += 1

        # 매도 조건
        elif buy_price is not None:
            profit_pct = (price - buy_price) / buy_price * 100
            if profit_pct >= params.target_rate or profit_pct <= params.stop_loss:
                trades.append(profit_pct)
                cash += invested * (1 + profit_pct / 100)
                invested = 0.0
                buy_price = None
                round_count = 0

    total_value = cash + invested
    total_return_pct = (total_value - capital) / capital * 100
    win_rate = (sum(1 for t in trades if t > 0) / len(trades) * 100) if trades else 0.0

    # 간이 샤프 계산
    if len(trades) > 1:
        avg = sum(trades) / len(trades)
        variance = sum((t - avg) ** 2 for t in trades) / len(trades)
        std = variance ** 0.5
        sharpe = avg / std if std > 0 else 0.0
    else:
        sharpe = 0.0

    return BacktestScore(
        sharpe_ratio=round(sharpe, 4),
        total_return_pct=round(total_return_pct, 2),
        win_rate=round(win_rate, 2),
        max_drawdown=0.0,
        total_trades=len(trades),
    )


# ── 메인 옵티마이저 ─────────────────────────────────────────────────────────────

class AIStrategyOptimizer:
    """
    매일 22:00 자동 실행 전략 최적화기.
    Grid Search + Random Search 조합으로 최적 파라미터 탐색.
    """

    def __init__(self, log_dir: str = LOG_DIR):
        self.log_dir = log_dir
        os.makedirs(log_dir, exist_ok=True)

    # ── Grid Search ──────────────────────────────────────────────────────────

    def _grid_search(
        self,
        current_params: OptimParams,
        price_data: Optional[List[Dict]],
        max_iter: int = 30,
    ) -> Tuple[OptimParams, Optional[BacktestScore]]:
        """현재 파라미터 근방 Grid 탐색. 채점 불가면 score 는 None."""
        best_params = current_params
        best_score = _simulate_backtest(current_params, price_data)
        iter_count = 0

        for key, values in PARAM_GRID.items():
            if iter_count >= max_iter:
                break
            for val in values:
                if iter_count >= max_iter:
                    break
                candidate = OptimParams(**{**asdict(current_params), key: val})
                score = _simulate_backtest(candidate, price_data)
                iter_count += 1
                if score is None:
                    continue
                if best_score is None or score.sharpe_ratio > best_score.sharpe_ratio:
                    best_params = candidate
                    best_score = score

        if best_score is None:
            logger.info("Grid Search — 채점 가능한 후보 없음(실 가격 데이터 부재)")
            return best_params, None
        logger.info(f"Grid Search {iter_count}회 — 최고 Sharpe: {best_score.sharpe_ratio:.4f}")
        return best_params, best_score

    # ── Random Search ────────────────────────────────────────────────────────

    def _random_search(
        self,
        price_data: Optional[List[Dict]],
        max_iter: int = 50,
    ) -> Tuple[OptimParams, Optional[BacktestScore]]:
        """랜덤 파라미터 탐색.

        ★여기의 `random` 은 정당하다★ — Random Search 는 **탐색 알고리즘**이라
        후보 파라미터를 무작위로 뽑는 게 본질이다. 금지되는 것은 성과지표(샤프·
        승률·수익률)를 난수로 **만들어내는** 것이며, 그건 `_heuristic_score` 를
        제거해 없앴다. 두 가지를 혼동해 이 샘플링까지 지우면 안 된다.
        """
        best_params = OptimParams()
        best_score: Optional[BacktestScore] = None

        for _ in range(max_iter):
            candidate = OptimParams(
                drop_rate=round(random.uniform(*PARAM_RANDOM_RANGES["drop_rate"]), 1),
                multiplier=round(random.uniform(*PARAM_RANDOM_RANGES["multiplier"]), 1),
                max_rounds=random.randint(*PARAM_RANDOM_RANGES["max_rounds"]),
                target_rate=round(random.uniform(*PARAM_RANDOM_RANGES["target_rate"]), 1),
                stop_loss=round(random.uniform(*PARAM_RANDOM_RANGES["stop_loss"]), 1),
                hold_ratio=round(random.uniform(*PARAM_RANDOM_RANGES["hold_ratio"]), 1),
                split_count=random.randint(*PARAM_RANDOM_RANGES["split_count"]),
            )
            score = _simulate_backtest(candidate, price_data)
            if score is None:
                continue
            if best_score is None or score.sharpe_ratio > best_score.sharpe_ratio:
                best_params = candidate
                best_score = score

        if best_score is None:
            logger.info("Random Search — 채점 가능한 후보 없음(실 가격 데이터 부재)")
            return best_params, None
        logger.info(f"Random Search {max_iter}회 — 최고 Sharpe: {best_score.sharpe_ratio:.4f}")
        return best_params, best_score

    # ── 메인 최적화 실행 ──────────────────────────────────────────────────────

    def optimize(
        self,
        strategy_id: str,
        current_params: Dict[str, Any],
        price_data: Optional[List[Dict]] = None,
        grid_iter: int = 30,
        random_iter: int = 50,
        strategy_name: Optional[str] = None,
    ) -> Dict[str, Any]:
        """
        Args:
            strategy_id: 전략 ID
            strategy_name: 그 회차에 그 전략이 불린 이름(없으면 `None` — 지어내지 않는다)
            current_params: 현재 파라미터 dict
            price_data: 최근 90일 가격 데이터 [{close, open, high, low, volume, date}, ...]
            grid_iter: Grid Search 반복 수
            random_iter: Random Search 반복 수

        Returns:
            {
                "improved": bool,
                "params_before": dict,
                "params_after": dict,
                "score_before": dict,
                "score_after": dict,
                "delta_sharpe": float,
                "method": str,
                "log_path": str,
            }
        """
        # ★시간대를 붙여 내보낸다★ 종전에는 `datetime.now()`(naive) 라 꼬리표 없는
        #   문자열이 나갔고, 웹 「AI 분석 리포트」 의 「⚙ AI 전략 최적화 결과」 가
        #   `new Date(run_at).toLocaleString("ko-KR")` 로 그것을 ⟪브라우저의 지역 시각⟫ 으로
        #   읽었다 ⇒ 컨테이너가 UTC 인 운영에서는 22:00 KST 에 돌아도
        #   고객은 「오후 1:00 실행」 을 읽는다(9시간 어긋남).
        #   `ai_scheduler` 도 같은 사유로 `_kst_now()` 를 두고 있고(:19~32),
        #   `signal_scanner.scan`·`api/routes/ai.py`·`ai/condition_engine.py` 는
        #   이미 UTC 를 못 박고 있다 — 그 한 벌을 그대로 따른다.
        run_at = datetime.now(timezone.utc).isoformat()
        # ★빈 이름은 ⟪이름이 없는 것⟫ 으로 둔다★ 공백만 적힌 이름을 그대로 실으면
        #   화면이 「전략 「」」 를 적는다 — 번호를 적는 쪽이 정직하다.
        _name = strategy_name.strip() if isinstance(strategy_name, str) else ""
        strategy_name = _name or None
        logger.info(f"[{strategy_id}] AI 전략 최적화 시작 — {run_at}")

        # 현재 파라미터 로드
        try:
            cur_p = OptimParams(**{k: v for k, v in current_params.items() if k in OptimParams.__dataclass_fields__})
        except Exception:
            cur_p = OptimParams()

        cur_score = _simulate_backtest(cur_p, price_data)
        if cur_score is None:
            # ★§178★ 실 가격 데이터가 없으면 백테스트를 수행하지 않는다.
            #   로그도 남기지 않는다 — 남기면 /api/ai/optimization/history 가
            #   '최적화가 수행됐다'는 인상을 준다.
            reason = "실 가격 데이터 없음 — 백테스트를 수행하지 않았습니다(추정치 대체 안 함)."
            logger.warning("[%s] 최적화 건너뜀 — %s", strategy_id, reason)
            return {
                "available": False,
                "reason": reason,
                "improved": False,
                "strategy_id": strategy_id,
                "strategy_name": strategy_name,
                "run_at": run_at,
            }

        logger.info(f"현재 Sharpe: {cur_score.sharpe_ratio:.4f}")

        # Grid + Random 병렬 탐색
        grid_params, grid_score = self._grid_search(cur_p, price_data, max_iter=grid_iter)
        rand_params, rand_score = self._random_search(price_data, max_iter=random_iter)

        if grid_score is None and rand_score is None:
            return {
                "available": False,
                "reason": "후보 파라미터를 채점하지 못했습니다.",
                "improved": False,
                "strategy_id": strategy_id,
                "strategy_name": strategy_name,
                "run_at": run_at,
            }
        if rand_score is None:
            best_params, best_score, method = grid_params, grid_score, "grid_search"
        elif grid_score is None:
            best_params, best_score, method = rand_params, rand_score, "random_search"
        elif grid_score.sharpe_ratio >= rand_score.sharpe_ratio:
            best_params, best_score, method = grid_params, grid_score, "grid_search"
        else:
            best_params, best_score, method = rand_params, rand_score, "random_search"

        improved = best_score.sharpe_ratio > cur_score.sharpe_ratio
        delta = round(best_score.sharpe_ratio - cur_score.sharpe_ratio, 4)

        if improved:
            final_params = best_params
            note = f"Sharpe {cur_score.sharpe_ratio:.4f} → {best_score.sharpe_ratio:.4f} (+{delta:.4f}) 개선"
            logger.info(f"[{strategy_id}] ✅ {note}")
        else:
            final_params = cur_p  # 롤백
            note = f"개선 없음 (현재 {cur_score.sharpe_ratio:.4f} >= 후보 {best_score.sharpe_ratio:.4f}) — 롤백"
            logger.info(f"[{strategy_id}] ↩️ {note}")

        # 로그 저장
        log = OptimizationLog(
            strategy_id=strategy_id,
            strategy_name=strategy_name,
            run_at=run_at,
            method=method,
            iteration=grid_iter + random_iter,
            params_before=asdict(cur_p),
            params_after=asdict(final_params),
            score_before=asdict(cur_score),
            score_after=asdict(best_score),
            improved=improved,
            delta_sharpe=delta,
            note=note,
        )
        log_path = self._save_log(log)

        return {
            "available": True,
            "improved": improved,
            "strategy_id": strategy_id,
            "strategy_name": strategy_name,
            "params_before": asdict(cur_p),
            "params_after": asdict(final_params),
            "score_before": asdict(cur_score),
            "score_after": asdict(best_score),
            "delta_sharpe": delta,
            "method": method,
            "note": note,
            "log_path": log_path,
            "run_at": run_at,
        }

    # ── 로그 저장 / 조회 ──────────────────────────────────────────────────────

    def _save_log(self, log: OptimizationLog) -> str:
        ts = datetime.now().strftime("%Y%m%d_%H%M%S")
        filename = f"{log.strategy_id}_{ts}.json"
        path = os.path.join(self.log_dir, filename)
        try:
            with open(path, "w", encoding="utf-8") as f:
                json.dump(asdict(log), f, ensure_ascii=False, indent=2)
            logger.info(f"최적화 로그 저장: {path}")
        except Exception as e:
            logger.error(f"로그 저장 실패: {e}")
            path = ""
        return path

    def get_history(self, strategy_id: Optional[str] = None, limit: int = 20) -> List[Dict[str, Any]]:
        """최적화 이력 조회 — ★저장 시각이 늦은 것부터★ `limit` 건.

        종전에는 ⟪파일이름 문자열 내림순⟫ 이라 전략 ID 가 시각보다 앞에 서고,
        `strategy_id` 필터는 접두 일치(`startswith`)여서 남의 전략 기록이 섞여 왔다
        (사유는 `history_order` 위 주석). 정렬·필터 잡는 일은 그 한 벌에 있다.

        ★한 파일이 깨졌다고 이력 전부를 버리지 않는다★ 종전에는 `json.load` 가
        한 번 던지면 바깥의 `except` 로 떨어지고 `[]` 를 돌려주었다 — 상자가 통째로
        사라진다. 이제 그 한 건만 건너뛰고 사유를 로그로 남긴다.
        """
        try:
            names = history_order(os.listdir(self.log_dir), strategy_id)
        except Exception as e:
            logger.error(f"이력 조회 실패: {e}")
            return []

        results: List[Dict[str, Any]] = []
        for fname in names:
            if len(results) >= limit:
                break
            fpath = os.path.join(self.log_dir, fname)
            try:
                with open(fpath, "r", encoding="utf-8") as f:
                    results.append(json.load(f))
            except Exception as e:
                logger.error(f"이력 파일 읽기 실패({fname}): {e}")
        return results

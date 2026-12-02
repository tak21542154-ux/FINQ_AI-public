/**
 * aiOptimizerView.contract.test.mjs — 「⚙ AI 전략 최적화 결과」 상자가 ★난수로 만든
 * 점수★ 를 실적처럼 적지 않는다는 계약(§178).
 *
 * 실행: node --test "__tests__/aiOptimizerView.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 운영 응답 실물(2026-10-15 · `?limit=3`) 을 먹이면 ★숫자가 0자★ 이고 사유가 선다.
 *  ⑵ 백엔드 대조 — `max_drawdown` 에 값이 드는 자리가 ⟪0.0 두 곳뿐⟫ 임을 ★소스로★
 *     센다. 백엔드가 낙폭을 실제로 재기 시작하면 이 시험이 ★빨강★ 으로, 이 한 벌의
 *     판정(0 이 아닌 낙폭 = 난수 기록)도 같이 고치라고 알려 준다.
 *  ⑶ 부호를 손으로 박지 않는다 — 음수 수익률이 `+-12.34%` 가 되지 않는다.
 *  ⑷ 「이력」 은 파일명 순이라 시간순이 아니다 — `run_at` 이 가장 늦은 것을 고른다.
 *  ⑸ 배선 — 화면이 그 한 벌을 부르고, 없어진 칸을 제가 읽지 않는다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import { aiOptimizerView } from "../src/lib/aiReportShape.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const SCREEN = read("src", "components", "AIReport.tsx");
const OPTIMIZER = read("..", "alpha-backend", "app", "ai", "strategy_optimizer.py");

/** 2026-10-15 운영 응답(`/api/ai/optimization/history?limit=3`) 실물 — 2건 전부. */
const PROD = {
  total: 2,
  strategy_id: null,
  history: [
    {
      strategy_id: "test",
      run_at: "2026-03-22T22:33:03.382861",
      method: "grid_search",
      iteration: 15,
      score_before: { sharpe_ratio: 5.8998, total_return_pct: 29.21, win_rate: 65.18, max_drawdown: 13.66, total_trades: 189 },
      score_after: { sharpe_ratio: 6.2112, total_return_pct: 33.48, win_rate: 59.17, max_drawdown: 14.04, total_trades: 67 },
      improved: true,
      delta_sharpe: 0.3114,
      note: "Sharpe 5.8998 → 6.2112 (+0.3114) 개선",
    },
    {
      strategy_id: "default",
      run_at: "2026-03-24T22:00:00.026234",
      method: "grid_search",
      iteration: 80,
      score_before: { sharpe_ratio: 5.8088, total_return_pct: 28.74, win_rate: 48.71, max_drawdown: 8.99, total_trades: 84 },
      score_after: { sharpe_ratio: 6.3092, total_return_pct: 32.34, win_rate: 53.64, max_drawdown: 11.48, total_trades: 77 },
      improved: true,
      delta_sharpe: 0.5004,
      note: "Sharpe 5.8088 → 6.3092 (+0.5004) 개선",
    },
  ],
};

/** 지금 백엔드가 만드는 꼴 — `_real_backtest` 는 `max_drawdown=0.0` 을 못박는다. */
const REAL_LOG = {
  history: [
    {
      strategy_id: "default",
      run_at: "2026-10-15T22:00:00.000000",
      method: "grid_search",
      iteration: 80,
      score_after: { sharpe_ratio: 0.8123, total_return_pct: 4.21, win_rate: 52.5, max_drawdown: 0.0, total_trades: 12 },
      improved: true,
      note: "Sharpe 0.7000 → 0.8123 (+0.1123) 개선",
    },
  ],
};

// ── ⑴ 운영 응답 실물 — 숫자가 0자여야 한다 ──────────────────────────────────

test("운영 이력(난수 기록)을 먹이면 숫자 네 칸이 전부 null 이다", () => {
  const v = aiOptimizerView(PROD);
  assert.ok(v, "상자는 선다(전략·시각은 정말로 있는 것이다)");
  assert.equal(v.sharpeText, null);
  assert.equal(v.returnText, null);
  assert.equal(v.winRateText, null);
  assert.equal(v.mddText, null);
  assert.equal(v.tradesText, null);
});

test("난수 기록이면 `note`·`improved` 도 비운다 — 그 문장이 같은 난수를 되쓴다", () => {
  const v = aiOptimizerView(PROD);
  assert.equal(v.note, null);
  assert.equal(v.improved, null);
});

test("사유는 ⟪잰 값이 아니다⟫ 를 말하고 숫자를 담지 않는다", () => {
  const v = aiOptimizerView(PROD);
  assert.ok(v.blockNote, "사유가 있어야 한다");
  assert.match(v.blockNote, /잰 값이 아닙니다/);
  assert.ok(!/6\.21|33\.48|59\.17|14\.04/.test(v.blockNote), "사유에 그 난수를 되쓰지 않는다");
});

test("전략 이름과 실행 시각은 그대로 적는다 — 고객이 ⟪언제 것인지⟫ 를 봐야 한다", () => {
  const v = aiOptimizerView(PROD);
  assert.equal(v.strategyId, "default");
  // ★이 기록에는 시간대 꼬리표가 0개다★ 그래서 `runAt`(= 화면이 `toLocaleString` 으로
  //   고객 벽시계로 그리는 칸)에는 담지 않고, ⟪적힌 그대로⟫ 를 따로 낸다.
  assert.equal(v.runAt, null, "꼬리표 없는 글자를 지역 시간으로 그리게 넘기면 안 된다");
  assert.equal(v.runAtPlain, "2026-03-24 22:00:00");
  assert.ok(v.runAtNote && v.runAtNote.includes("시간대"), "모르는 사유를 적는다");
});

// ── 시간대 꼬리표 ───────────────────────────────────────────────────────────

test("꼬리표가 붙은 기록은 종전처럼 `runAt` 으로 간다 — 고객 벽시계로 그린다", () => {
  const v = aiOptimizerView({
    history: [{ run_at: "2026-10-15T13:00:00.123456+00:00", score_after: { max_drawdown: 0.0, sharpe_ratio: 1.2 } }],
  });
  assert.equal(v.runAt, "2026-10-15T13:00:00.123456+00:00");
  assert.equal(v.runAtPlain, null, "꼴을 두 번 적지 않는다");
  assert.equal(v.runAtNote, null, "아는 것을 모른다고 하지 않는다");
});

test("꼬리표 세 꼴(`Z`·`+00:00`·`-0500`)을 전부 ⟪안다⟫ 고 센다", () => {
  for (const tag of ["Z", "+00:00", "-0500"]) {
    const v = aiOptimizerView({
      history: [{ run_at: `2026-10-15T13:00:00${tag}`, score_after: { max_drawdown: 0.0 } }],
    });
    assert.equal(v.runAt, `2026-10-15T13:00:00${tag}`, `꼬리표 ${tag} 를 놓쳤다`);
    assert.equal(v.runAtPlain, null, `꼬리표 ${tag} 를 꼬리표 없는 것으로 봤다`);
  }
});

test("`+09`(ES 가 못 읽는 꼴)은 ⟪읽을 수 없는 시각⟫ 으로 간다 — 종전과 같다", () => {
  // 읽을 수 있는가를 먼저 묻는 문(`Date.parse`)이 이 꼴을 걸러 왔고 그 답이 0건 바뀐다.
  const v = aiOptimizerView({
    history: [{ run_at: "2026-10-15T13:00:00+09", score_after: { max_drawdown: 0.0 } }],
  });
  assert.equal(v.runAt, null);
  assert.equal(v.runAtPlain, null, "읽을 수 없는 글자를 화면에 흘리지 않는다");
});

test("날짜의 `-` 를 꼬리표로 착각하지 않는다 — `T` 뒤만 본다", () => {
  const v = aiOptimizerView({
    history: [{ run_at: "2026-03-24T22:00:00.026234", score_after: { max_drawdown: 0.0 } }],
  });
  assert.equal(v.runAt, null, "`2026-03-24` 의 `-` 를 시간대로 읽었다");
  assert.equal(v.runAtPlain, "2026-03-24 22:00:00");
});

test("초가 없는 꼴도 ⟪적힌 그대로⟫ 적는다 — 없는 초를 지어내지 않는다", () => {
  const v = aiOptimizerView({
    history: [{ run_at: "2026-03-24T22:00", score_after: { max_drawdown: 0.0 } }],
  });
  assert.equal(v.runAtPlain, "2026-03-24 22:00");
});

test("백엔드가 ⟪꼬리표를 붙인다⟫ 는 사실을 소스로 잠근다", () => {
  // 이 한 벌의 ⟪꼬리표 없음 = 옛 기록⟫ 전제가 깨지는 날 빨강이 된다.
  assert.match(OPTIMIZER, /run_at = datetime\.now\(timezone\.utc\)\.isoformat\(\)/);
});

// ── ⑵ 백엔드 대조 — 판정의 근거가 ⟪소스⟫ 임을 잠근다 ────────────────────────

test("백엔드 `max_drawdown` 에 값이 드는 자리는 ⟪0.0 두 곳⟫ 뿐이다", () => {
  const assigns = OPTIMIZER.match(/max_drawdown[:=]\s*[^,\n)]+/g) ?? [];
  assert.equal(assigns.length, 2, `자리 수가 변했다: ${JSON.stringify(assigns)}`);
  for (const a of assigns) {
    assert.match(a, /0\.0/, `★낙폭을 실제로 재기 시작했다★ 이 한 벌의 판정도 고쳐라: ${a}`);
  }
});

test("백엔드는 난수 폴백을 쓰지 않는다 — 옛 기록만 난수다", () => {
  assert.ok(!/def _heuristic_score/.test(OPTIMIZER), "`_heuristic_score` 가 되살아났다");
});

test("`score_after` 는 ⟪후보⟫ 점수이고 저장 칸 이름이 그대로다", () => {
  assert.match(OPTIMIZER, /score_after=asdict\(best_score\)/);
  assert.match(OPTIMIZER, /sharpe_ratio: float = 0\.0/);
});

// ── ⑶ 지금 백엔드가 만드는 기록 — 적되 ⟪안 잰 칸⟫ 만 비운다 ─────────────────

test("실측 기록이면 세 칸을 적고, 최대 낙폭만 `—`(사유 포함) 이다", () => {
  const v = aiOptimizerView(REAL_LOG);
  assert.equal(v.sharpeText, "0.81");
  assert.equal(v.returnText, "+4.21%");
  assert.equal(v.winRateText, "52.5%");
  assert.equal(v.tradesText, "12건");
  assert.equal(v.mddText, null, "안 잰 값을 -0.00% 로 적지 않는다");
  assert.match(v.mddNote, /아직 재지 않습니다/);
  assert.equal(v.blockNote, null);
  assert.equal(v.improved, true);
});

test("음수 수익률에 `+` 를 박지 않는다 — 종전 `+-12.34%` 가 사라진다", () => {
  const neg = {
    history: [
      {
        strategy_id: "default",
        run_at: "2026-10-15T22:00:00",
        score_after: { sharpe_ratio: -0.44, total_return_pct: -12.34, win_rate: 25.0, max_drawdown: 0.0, total_trades: 4 },
        improved: false,
        note: "개선 없음 — 롤백",
      },
    ],
  };
  const v = aiOptimizerView(neg);
  assert.equal(v.returnText, "-12.34%");
  assert.equal(v.sharpeText, "-0.44");
  assert.equal(v.improved, false);
});

test("0% 수익률에는 부호를 붙이지 않는다", () => {
  const z = {
    history: [{ run_at: "2026-10-15T22:00:00", score_after: { sharpe_ratio: 0, total_return_pct: 0, win_rate: 0, max_drawdown: 0, total_trades: 0 } }],
  };
  assert.equal(aiOptimizerView(z).returnText, "0.00%");
});

// ── ⑷ 「이력」 은 시간순이 아니다 ────────────────────────────────────────────

test("`run_at` 이 가장 늦은 기록을 고른다(파일명 순이 아니다)", () => {
  const v = aiOptimizerView({
    history: [
      { strategy_id: "test", run_at: "2026-03-22T22:33:03", score_after: { max_drawdown: 0.0, sharpe_ratio: 1 } },
      { strategy_id: "default", run_at: "2026-10-15T22:00:00", score_after: { max_drawdown: 0.0, sharpe_ratio: 2 } },
    ],
  });
  assert.equal(v.strategyId, "default");
  assert.equal(v.sharpeText, "2.00");
});

test("화면이 `limit=1` 로 묻지 않는다 — 그 머리는 ⟪최신⟫ 이 아니다", () => {
  assert.ok(!/optimization\/history\?limit=1"/.test(SCREEN), "`limit=1` 이 남아 있다");
  assert.match(SCREEN, /optimization\/history\?limit=20/);
});

// ── ⑸ §178 — 모르면 말하지 않는다 ───────────────────────────────────────────

test("기록이 0건이거나 꼴이 아니면 상자를 세우지 않는다", () => {
  assert.equal(aiOptimizerView({ history: [] }), null);
  assert.equal(aiOptimizerView({ total: 0 }), null);
  assert.equal(aiOptimizerView(null), null);
  assert.equal(aiOptimizerView(undefined), null);
  assert.equal(aiOptimizerView("nope"), null);
  assert.equal(aiOptimizerView({ history: [null, 7] }), null);
});

test("`score_after` 가 없으면 사유를 내고 터지지 않는다", () => {
  const v = aiOptimizerView({ history: [{ strategy_id: "default", run_at: "2026-10-15T22:00:00", improved: true, note: "x" }] });
  assert.match(v.blockNote, /score_after/);
  assert.equal(v.sharpeText, null);
  assert.equal(v.note, null);
});

test("읽을 수 없는 시각은 지어내지 않는다", () => {
  const v = aiOptimizerView({ history: [{ run_at: "어제", score_after: { max_drawdown: 0.0, sharpe_ratio: 1 } }] });
  assert.equal(v.runAt, null);
  assert.equal(v.runAtPlain, null, "읽을 수 없는 글자를 화면에 흘리지 않는다");
  assert.equal(v.runAtNote, null, "적을 것이 0글자면 사유도 적지 않는다");
  assert.equal(v.strategyId, null);
});

test("수가 아닌 칸은 비운다(문자열·NaN·null)", () => {
  const v = aiOptimizerView({
    history: [{ run_at: "2026-10-15T22:00:00", score_after: { sharpe_ratio: "1.2", total_return_pct: null, win_rate: NaN, max_drawdown: 0, total_trades: -3 } }],
  });
  assert.equal(v.sharpeText, null);
  assert.equal(v.returnText, null);
  assert.equal(v.winRateText, null);
  assert.equal(v.tradesText, null);
  assert.equal(v.blockNote, null, "낙폭이 0 이면 난수 기록이 아니다");
});

// ── ⑸ 배선 ──────────────────────────────────────────────────────────────────

test("화면이 그 한 벌을 부르고, 없어진 칸을 제가 읽지 않는다", () => {
  assert.match(SCREEN, /aiOptimizerView\(optData\)/);
  assert.ok(!/score_after\./.test(SCREEN), "화면이 `score_after.` 를 직접 읽는다");
  assert.ok(!/interface OptimizerLog/.test(SCREEN), "낡은 타입이 남아 있다");
});

test("화면이 부호를 손으로 박지 않는다", () => {
  assert.ok(!/>\+\{/.test(SCREEN), "`+{` 가 남아 있다");
  assert.ok(!/>-\{optimLog/.test(SCREEN), "`-{optimLog` 가 남아 있다");
});

test("화면이 ⟪꼬리표 없는 시각⟫ 을 지역 시간으로 그리지 않는다", () => {
  assert.match(SCREEN, /optimLog\.runAtPlain/, "적힌 그대로의 글자가 배선돼 있지 않다");
  assert.match(SCREEN, /optimLog\.runAtNote/, "모르는 사유가 배선돼 있지 않다");
  // `toLocaleString` 에 넘기는 칸이 ★`runAt` 하나★ 여야 한다.
  const locales = SCREEN.match(/new Date\(optimLog\.[A-Za-z]+\)\.toLocaleString/g) ?? [];
  assert.deepEqual(locales, ["new Date(optimLog.runAt).toLocaleString"]);
});

test("사유 줄과 `—` 가 화면에 배선돼 있다", () => {
  assert.match(SCREEN, /optimLog\.blockNote/);
  assert.match(SCREEN, /optimLog\.mddText \?\? "—"/);
  assert.match(SCREEN, /optimLog\.mddNote/);
});

// ── ⑹ ⟪어느 전략의 결과인가⟫ 를 고객의 낱말로 ────────────────────────────────
//
// 2026-10-15 운영 실측에서 그 머리줄은 `전략 default`·`전략 test` 였고, 22:00
// 스케줄러가 쌓는 새 기록은 `str(strategy.id)` 라 `전략 1`·`전략 12` 가 된다 —
// 전략이 여럿인 고객은 ⟪내 어느 전략의 결과인지⟫ 를 고를 길이 0개였다.
// 백엔드가 이제 ⟪돈 때의 이름⟫ 을 기록에 싣는다(`OptimizationLog.strategy_name`).

const NAMED = {
  history: [
    {
      strategy_id: "7",
      strategy_name: "급등주 단기",
      run_at: "2026-10-15T13:00:00+00:00",
      method: "grid_search",
      score_after: { sharpe_ratio: 1.2, total_return_pct: -12.34, win_rate: 51.2, max_drawdown: 0.0, total_trades: 9 },
      improved: true,
      note: "Sharpe 1.0 → 1.2 (+0.2) 개선",
    },
  ],
};

test("이름이 실린 기록은 ★그 이름★ 으로 적고 번호를 지우지 않는다", () => {
  const v = aiOptimizerView(NAMED);
  assert.equal(v.strategyName, "급등주 단기");
  assert.equal(v.strategyText, "전략 「급등주 단기」 · #7");
  assert.equal(v.strategyId, "7", "번호를 지우면 같은 이름 두 전략을 가를 수 없다");
});

test("이름 칸이 ⟪없는⟫ 옛 기록은 종전 그대로 번호만 적는다(§178)", () => {
  const v = aiOptimizerView(PROD);
  assert.equal(v.strategyName, null, "없는 이름을 지어냈다");
  assert.equal(v.strategyText, "전략 default");
});

test("빈 이름·공백 이름은 번호로 물러난다", () => {
  for (const name of ["", "   ", null, 7]) {
    const v = aiOptimizerView({ history: [{ ...NAMED.history[0], strategy_name: name }] });
    assert.equal(v.strategyName, null, `${JSON.stringify(name)} 를 이름으로 실었다`);
    assert.equal(v.strategyText, "전략 7");
  }
});

test("번호를 모르면 이름만, 둘 다 모르면 `null`", () => {
  const onlyName = aiOptimizerView({ history: [{ ...NAMED.history[0], strategy_id: null }] });
  assert.equal(onlyName.strategyText, "전략 「급등주 단기」");
  const neither = aiOptimizerView({ history: [{ ...NAMED.history[0], strategy_id: null, strategy_name: null }] });
  assert.equal(neither.strategyText, null, "화면이 「전략 미표기」 를 적을 수 있어야 한다");
});

test("화면이 그 토막을 ⟪제 사본으로⟫ 짓지 않는다", () => {
  assert.match(SCREEN, /optimLog\.strategyText \?\? "전략 미표기"/);
  assert.ok(
    !/전략 \$\{optimLog\.strategyId\}/.test(SCREEN),
    "화면이 번호로 머리줄을 다시 짓는다 — 짜임이 두 벌이 된다",
  );
});

test("백엔드 대조 — 기록에 그 칸이 있고 스케줄러가 넘긴다", () => {
  assert.match(OPTIMIZER, /strategy_name: Optional\[str\] = None/, "기록에 이름 칸이 없다");
  assert.match(OPTIMIZER, /strategy_name=strategy_name/, "저장되는 로그에 안 실린다");
  const SCHED = read("..", "alpha-backend", "app", "ai", "ai_scheduler.py");
  assert.match(SCHED, /strategy_name=getattr\(strategy, "name", None\)/, "스케줄러가 안 넘긴다");
});

// ── 긴 이름이 상자를 넘지 않는다 ────────────────────────────────────────────

test("머리줄이 ⟪접을 자리 없는 긴 이름⟫ 을 상자 밖으로 내보내지 않는다", () => {
  // 전략 이름은 고객이 손으로 짓는 100자 칸이다(`models.py:137` `String(100)`).
  // 공백·한글이 0개인 이름(`KOSPI200_futures_...`)은 ★접을 자리가 없어★ 이 9px 줄이
  // 우측 패널(360px · 최소 300px) 밖으로 나갔다 — 실측(`_measure_optimhdr.cjs`,
  // Electron 오프스크린 · 패널폭 4종 × 이름 4종 × 2벌) ::
  //   300px 라틴60자 ★가로 32px★ · 라틴100자 ★205px★ / 330px ★2px·175px★ /
  //   360px(기본) 라틴100자 ★145px★ / 420px ★85px★  →  `break-words` 로 ★전부 0px★.
  //   한글 100자는 종전에도 0px 이다(음절마다 접힌다) — 그 꼴은 한 픽셀도 안 바뀐다.
  const line = SCREEN.match(/<div className="([^"]*)">\s+\{optimLog\.strategyText/);
  assert.ok(line, "머리줄을 찾지 못했다 — 짜임이 바뀌면 이 시험도 같이 고쳐라");
  assert.ok(
    /(^|\s)break-words(\s|$)/.test(line[1]),
    `머리줄에 줄바꿈 제어가 0글자다 — 긴 이름이 상자를 넘친다: ${line[1]}`,
  );
});

test("긴 이름을 ⟪감추지⟫ 않는다 — 자르거나 한 줄로 묶지 않는다", () => {
  // §178 — 넘치는 것을 `truncate`(=`overflow:hidden`)로 덮으면 고객은 ⟪어느 전략인지⟫
  // 를 여전히 못 읽는다. 답은 ★접어서 다 보여 주는 것★ 이다.
  const line = SCREEN.match(/<div className="([^"]*)">\s+\{optimLog\.strategyText/);
  for (const bad of ["truncate", "whitespace-nowrap", "line-clamp"]) {
    assert.ok(!line[1].includes(bad), `머리줄이 이름을 감춘다(${bad})`);
  }
});

// ── 컴플라이언스 ────────────────────────────────────────────────────────────

test("새 글자에 금지표현이 0건이다", () => {
  const SHAPE = read("src", "lib", "aiReportShape.ts");
  const strings = (SHAPE.match(/'[^']*'/g) ?? []).concat(SHAPE.match(/"[^"]*"/g) ?? []);
  const banned = ["자동매매", "수익보장", "보장", "일임", "자문", "추천", "원금", "안전"];
  for (const s of strings) {
    if (!/최적화|낙폭|점수|기록|실제 가격/.test(s)) continue;
    for (const w of banned) {
      assert.ok(!s.includes(w), `금지표현 「${w}」: ${s}`);
    }
  }
});

/**
 * scheduledStrategyExitOrderType.contract.test.mjs — 「전략」 탭의 줄이
 * ★⟪이 전략은 어떻게 파는가 — 청산 주문이 시장가인가 지정가인가⟫★ 를 스스로
 * 말한다는 계약(§178).
 *
 * 실행: node --test "__tests__/scheduledStrategyExitOrderType.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 근거 — 엔진의 청산 네 자리가 ★전부★ 그 칸으로 주문 종류를 가른다.
 *  ⑵ 근거 — 목록 응답이 그 칸을 진작부터 싣는다(새 조회 0회).
 *  ⑶ ★문이 PC·폰과 같은 다섯이다★ — 두 소스를 읽어 견준다.
 *  ⑷ ★글자가 PC·폰과 한 글자도 같다★ — 두 소스에서 뽑아 견준다.
 *  ⑸ ★위험한 쪽만 적고, 모르면 침묵한다★ — 시장가·`undefined`·`"false"`·0 은 0픽셀.
 *  ⑹ 배선 — 줄에 실리고 화면이 신용융자 줄 위·고지 묶음 위에 그린다.
 *  ⑺ ★더하기만 했다★ — 종전 칸이 한 글자도 안 바뀐다.
 *  ⑻ 실자금 — 이 한 벌에 `fetch`·주문·`pause`/`resume` 가 0건이다.
 *  ⑼ 컴플라이언스 — 이 자리 글자에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  STRATEGY_EXIT_ORDER_TYPE_LABEL,
  STRATEGY_EXIT_ORDER_LIMIT_VALUE,
  STRATEGY_EXIT_ORDER_LIMIT_NOTE,
  STRATEGY_EXIT_ORDER_MARK,
  STRATEGY_CREDIT_MARK,
  STRATEGY_LIVE_STATUSES,
  strategyExitOrderTypeText,
  scheduledStrategyRows,
} from "../src/lib/scheduledStrategyList.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const readRepo = (...p) => readFileSync(join(HERE, "..", "..", ...p), "utf8");

const LIB = read("src", "lib", "scheduledStrategyList.ts");
const SCREEN = read("src", "components", "OrderPanel.tsx");
const ENGINE = readRepo(
  "alpha-backend", "app", "engine", "scheduled_strategy_engine.py",
);
const ROUTE = readRepo(
  "alpha-backend", "app", "api", "routes", "scheduled_strategy.py",
);
/** 글자의 출처 한 벌 — PC·폰이 이 줄에 쓰는 바로 그 파일들이다. */
const PC_ROW = readRepo("alpha-desktop", "src", "lib", "marketplaceMarketExitRow.ts");
const PHONE_ROW = readRepo("alpha-mobile", "src", "lib", "marketplaceMarketExitRow.ts");
const PC_SAVED = readRepo("alpha-desktop", "src", "lib", "exitOrderTypeSaved.ts");
const PHONE_SAVED = readRepo("alpha-mobile", "src", "lib", "exitOrderTypeSaved.ts");
const PC_SCREEN = readRepo(
  "alpha-desktop", "src", "components", "trading", "ScheduledStrategyPanel.tsx",
);
const PC_GROUP = readRepo(
  "alpha-desktop", "src", "lib", "strategyRunPausedSummary.ts",
);

const NL = String.fromCharCode(10);

/** 주석을 뺀 ★실행되는 줄★ 만 — 머리말이 근거로 적은 글자를 결함으로 세지 않는다. */
const codeOnly = (src) =>
  src
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .split(NL)
    .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
    .join(NL);

/** 이 한 벌의 본문만 — 머리말을 결함으로 세지 않는다. */
const BODY = /export function strategyExitOrderTypeText\([\s\S]*?\n}/.exec(LIB)[0];

const ROW = (over = {}) => ({
  id: 1,
  symbol_name: "삼성전자",
  status: "entered",
  use_market_exit: false,
  ...over,
});

const LIMIT_LINE = strategyExitOrderTypeText("entered", false);

// ── ⑴⑵ 근거 — 엔진이 그 칸으로 주문 종류를 가르고 · 응답에 이미 있다 ──────

test("엔진의 청산 네 자리가 ★전부★ 그 칸으로 주문 종류를 가른다", () => {
  const hits = ENGINE.match(/"market" if strategy\.use_market_exit else "limit"/g) ?? [];
  assert.ok(
    hits.length >= 4,
    `엔진의 그 문이 ${hits.length}건이다 — 이 줄의 근거가 사라졌다`,
  );
});

test("지정가 쪽은 ⟪그 시점의 조회가⟫ 에 건다 — 그래서 안 채워질 수 있다", () => {
  assert.ok(
    /sell_limit[\s\S]{0,120}current_price/.test(ENGINE),
    "엔진이 지정가를 현재가로 걸던 자리가 바뀌었다 — 이 줄의 근거를 다시 세라",
  );
});

test("목록 응답은 그 칸을 진작부터 싣는다 — 새 조회 0회", () => {
  assert.ok(/"use_market_exit":\s*s\.use_market_exit/.test(ROUTE));
  assert.ok(/use_market_exit:\s*bool/.test(ROUTE), "스키마의 그 칸이 사라졌다");
});

test("이 한 벌은 새 조회를 0회 한다 — `fetch` 가 0건이다", () => {
  assert.equal(/\bfetch\s*\(/.test(codeOnly(LIB)), false);
});

// ── ⑶ 문이 PC·폰과 같은 다섯 ─────────────────────────────────────────────

test("PC·폰이 이 줄에 쓰는 문은 ⟪살아 있는 다섯⟫ 이다", () => {
  assert.ok(
    /ACTIVE_STATUSES = \['pending_entry', 'entered', 'entering', 'exiting', 'paused'\]/
      .test(PC_GROUP),
    "PC 의 그 다섯이 바뀌었다 — 세 기기가 갈린다",
  );
  for (const [name, src] of [["PC", PC_SAVED], ["폰", PHONE_SAVED]]) {
    assert.ok(
      /scheduledGroup\(input\.status\) !== 'active'/.test(src),
      `${name} 가 이 줄에 쓰는 문이 바뀌었다`,
    );
  }
  assert.ok(
    /exitOrderTypeSavedNote\(\{ useMarketExit: s\.use_market_exit, status: s\.status \}\)/
      .test(PC_SCREEN),
    "PC 예약매매 패널이 이 줄을 그리던 자리가 바뀌었다",
  );
});

test("이 한 벌의 문도 그 다섯이다 — 새 판정 0개", () => {
  assert.deepEqual(
    [...STRATEGY_LIVE_STATUSES],
    ["pending_entry", "entered", "entering", "exiting", "paused"],
  );
  assert.ok(BODY.includes("STRATEGY_LIVE_STATUSES"));
});

test("일시정지된 줄에도 적는다 — 보유분은 그대로 남아 재개하면 그 방식으로 팔린다", () => {
  for (const st of ["pending_entry", "entered", "entering", "exiting", "paused"]) {
    assert.equal(strategyExitOrderTypeText(st, false), LIMIT_LINE, `status: ${st}`);
  }
});

// ── ⑷ 글자가 PC·폰과 한 글자도 같다 ──────────────────────────────────────

/** PC·폰 소스에서 그 글자를 ★뽑아 온다★ — 베낀 것이 아니라 ⟪같은 것⟫ 임을 센다. */
const pick = (src, head) => {
  const m = new RegExp("'(" + head + "[^']*)'").exec(src);
  assert.ok(m, `소스에서 「${head}…」 를 못 찾았다 — 기기가 갈렸다`);
  return m[1];
};

test("값 칸이 전략마켓 상세 표의 그 글자다 — PC·폰 둘 다", () => {
  for (const [name, src] of [["PC", PC_ROW], ["폰", PHONE_ROW]]) {
    assert.equal(
      STRATEGY_EXIT_ORDER_LIMIT_VALUE,
      pick(src, "지정가 \\(체결되지"),
      `${name} 쪽 값 칸이 갈렸다`,
    );
  }
});

test("고지 한 문단이 PC·폰 한 벌과 한 글자도 같다", () => {
  for (const [name, src] of [["PC", PC_ROW], ["폰", PHONE_ROW]]) {
    assert.equal(
      STRATEGY_EXIT_ORDER_LIMIT_NOTE,
      pick(src, "이 전략은 청산 주문을"),
      `${name} 쪽 고지가 갈렸다`,
    );
  }
});

test("행 이름이 PC·폰 `EXIT_ORDER_TYPE_LABEL` 과 같다", () => {
  assert.equal(STRATEGY_EXIT_ORDER_TYPE_LABEL, "청산 주문");
  for (const [name, src] of [["PC", PC_SAVED], ["폰", PHONE_SAVED]]) {
    assert.ok(
      /EXIT_ORDER_TYPE_LABEL = '청산 주문'/.test(src),
      `${name} 쪽 행 이름이 갈렸다`,
    );
  }
});

test("한 줄의 꼴이 PC·폰 `exitOrderTypeSavedNote` 와 같다 — `이름 — 값. 고지`", () => {
  for (const [name, src] of [["PC", PC_SAVED], ["폰", PHONE_SAVED]]) {
    assert.ok(
      /\$\{EXIT_ORDER_TYPE_LABEL\} — \$\{row\.value\}\. \$\{row\.note\}/.test(src),
      `${name} 쪽 한 줄의 꼴이 갈렸다`,
    );
  }
  assert.equal(
    LIMIT_LINE,
    `${STRATEGY_EXIT_ORDER_MARK} ${STRATEGY_EXIT_ORDER_TYPE_LABEL} — ` +
      `${STRATEGY_EXIT_ORDER_LIMIT_VALUE}. ${STRATEGY_EXIT_ORDER_LIMIT_NOTE}`,
  );
});

test("★새 표식 0개★ — 기호가 이 줄의 이웃(신용융자)이 쓰는 그 하나다", () => {
  assert.equal(STRATEGY_EXIT_ORDER_MARK, STRATEGY_CREDIT_MARK);
  assert.equal(STRATEGY_EXIT_ORDER_MARK, "⚠️");
  assert.ok(/⚠️ \{note\}/.test(PC_SCREEN), "PC 가 이 줄에 붙이던 기호가 바뀌었다");
});

test("★금액·수익률을 한 글자도 말하지 않는다★ — 어떻게 파는가만 적는다", () => {
  for (const bad of ["원", "수익", "손익", "%"]) {
    assert.equal(LIMIT_LINE.includes(bad), false, `금액·수익 낱말: ${bad}`);
  }
});

test("날짜·시각을 겹쳐 적지 않는다 — 이웃 줄들의 몫이다", () => {
  assert.equal(/\d{2}\/\d{2}|KST|\d{2}:\d{2}/.test(LIMIT_LINE), false);
});

// ── ⑸ 위험한 쪽만 적고, 모르면 침묵한다 ──────────────────────────────────

test("시장가(기본값)에는 ★0픽셀★ 이다 — 적을 위험이 없다", () => {
  assert.equal(strategyExitOrderTypeText("entered", true), "");
});

test("구버전 서버가 칸을 안 주면 0픽셀이다 — 기본값으로 단정하지 않는다", () => {
  for (const v of [undefined, null]) {
    assert.equal(strategyExitOrderTypeText("entered", v), "", `값: ${String(v)}`);
  }
});

test("`false` 를 흉내낸 값들은 ⟪지정가⟫ 가 아니다 — PC·폰과 같은 잣대", () => {
  for (const v of ["false", 0, "", {}, [], NaN]) {
    assert.equal(
      strategyExitOrderTypeText("entered", v),
      "",
      `값: ${JSON.stringify(v)}`,
    );
  }
});

test("끝난 줄에는 ★0픽셀★ 이다 — 더 팔 것이 없다", () => {
  for (const st of ["exited", "expired", "cancelled", "", "뭔지모름"]) {
    assert.equal(strategyExitOrderTypeText(st, false), "", `status: ${st}`);
  }
  assert.equal(strategyExitOrderTypeText(null, false), "");
  assert.equal(strategyExitOrderTypeText(undefined, false), "");
});

// ── ⑹ 배선 — 줄에 실리고 화면이 그린다 ───────────────────────────────────

test("줄이 그 칸을 들고 온다", () => {
  const [row] = scheduledStrategyRows([ROW()]);
  assert.equal(row.exitOrderTypeText, LIMIT_LINE);
  assert.ok(row.exitOrderTypeText.includes("지정가 (체결되지 않을 수 있음)"));
});

test("시장가 전략·옛 행의 줄은 ★빈 글자★ 다", () => {
  assert.equal(scheduledStrategyRows([ROW({ use_market_exit: true })])[0].exitOrderTypeText, "");
  assert.equal(
    scheduledStrategyRows([ROW({ use_market_exit: undefined })])[0].exitOrderTypeText,
    "",
  );
});

test("줄 만드는 자리가 그 한 벌을 부른다 — 글자를 다시 짓지 않는다", () => {
  assert.ok(
    /exitOrderTypeText: strategyExitOrderTypeText\(status, o\.use_market_exit\)/.test(LIB),
  );
});

test("화면이 그 칸을 그린다", () => {
  assert.ok(/\{!!s\.exitOrderTypeText && \(/.test(SCREEN));
  assert.ok(/\{s\.exitOrderTypeText\}/.test(SCREEN));
});

test("화면은 문장을 짓지 않는다 — 손으로 적은 JSX 가 0건이다", () => {
  const code = codeOnly(SCREEN);
  assert.equal(code.includes("지정가"), false);
  assert.equal(code.includes("청산 주문"), false);
});

test("★새 색 0개★ — 아래 신용융자 줄과 같은 경고색이다", () => {
  const code = codeOnly(SCREEN);
  assert.ok(
    /text-\[#f59e0b\][\s\S]{0,200}?\{s\.exitOrderTypeText\}/.test(code),
    "이 줄의 색이 이웃 경고 줄과 갈렸다",
  );
  assert.ok(code.split("text-[#f59e0b]").length > 2, "그 색이 이 화면에 이미 있었다");
});

test("자리 — 신용융자 줄 ★위★ · 고지 묶음 ★위★ 다(PC 예약매매 패널의 그 차례)", () => {
  const exit = SCREEN.indexOf("{s.exitOrderTypeText}");
  const credit = SCREEN.indexOf("{s.creditText}");
  const notices = SCREEN.indexOf("s.notices.map(");
  assert.ok(exit > 0 && credit > 0 && notices > 0);
  assert.ok(exit < credit, "신용융자 줄보다 아래에 섰다");
  assert.ok(exit < notices, "고지 묶음보다 아래에 섰다");
  // PC 도 그 차례다 — `ExitOrderTypeRowNote` 가 `CreditRowNote` 위다.
  assert.ok(
    PC_SCREEN.indexOf("function ExitOrderTypeRowNote") <
      PC_SCREEN.indexOf("function CreditRowNote"),
    "PC 의 두 줄 차례가 바뀌었다",
  );
});

// ── ⑺⑻⑼ 더하기만 · 실자금 0줄 · 컴플라이언스 ────────────────────────────

test("종전 칸들이 그대로 있다 — 더하기만 했다", () => {
  const [row] = scheduledStrategyRows([ROW()]);
  for (const k of [
    "id", "name", "status", "statusLabel", "watching", "notices",
    "exitReasonLabel", "entryFillHint", "exitFillHint", "circuit", "checkNote",
    "enginePulse", "expiresLabel", "expiredHoldingText", "creditText",
    "sellAtCloseText", "splitNextAtLabel", "recursiveCycle",
  ]) {
    assert.ok(k in row, `사라진 칸: ${k}`);
  }
});

test("이웃 칸의 글자가 한 글자도 안 바뀐다", () => {
  const [row] = scheduledStrategyRows([
    ROW({
      use_credit: true,
      sell_at_close: true,
      asset_class: "stock",
      close_time_kst: "15:20",
      recursive: true,
      recursive_max_cycles: 3,
      cycle_count: 1,
    }),
  ]);
  assert.ok(row.creditText.includes("신용융자"));
  assert.ok(row.sellAtCloseText.includes("종가청산"));
  assert.ok(row.recursiveCycle.text.includes("반복매매"));
  assert.ok(row.statusLabel.length > 0);
});

test("이 한 벌에 주문·멈춤/재개 호출이 0건이다", () => {
  for (const bad of ["fetch", "order", "pause", "resume", "POST"]) {
    assert.equal(BODY.includes(bad), false, `실자금 낱말: ${bad}`);
  }
});

test("컴플라이언스 — 이 자리 글자에 금지표현이 0건이다", () => {
  for (const bad of ["자동매매", "자동 매매", "수익보장", "투자자문", "일임", "원금보장"]) {
    assert.equal(LIMIT_LINE.includes(bad), false, `금지표현: ${bad}`);
  }
});

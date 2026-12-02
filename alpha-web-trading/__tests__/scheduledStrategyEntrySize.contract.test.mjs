/**
 * scheduledStrategyEntrySize.contract.test.mjs — 「전략」 탭의 줄이
 * ★⟪내 돈이 한 번에 얼마 나가는가⟫★ 를 스스로 말한다는 계약(§178).
 *
 * 실행: node --test "__tests__/scheduledStrategyEntrySize.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 근거 — 엔진이 그 두 칸으로 ★실제 주문 수량·금액★ 을 만든다(표시용이 아니다).
 *  ⑵ 근거 — 목록 응답이 둘을 진작부터 싣는다(새 조회 0회 · 새 라우트 0개).
 *  ⑶ ★단위 갈림이 PC 한 벌(`scheduledSizeText`)과 같다★ — PC 시험의 그 답을 견준다.
 *  ⑷ ★계약 수·잔고 %에 금액을 한 글자도 붙이지 않는다★(§178).
 *  ⑸ ★문이 형제 줄들과 같다★ — ⟪살아 있는 다섯⟫ 뿐.
 *  ⑹ ★모르면 침묵한다★ — 0·음수·못 읽는 값은 0픽셀.
 *  ⑺ 배선 — 줄에 실리고 화면이 「매도조건 …」 ★바로 아래★ 에 그린다.
 *  ⑻ ★더하기만 했다★ — 종전 칸이 한 글자도 안 바뀐다.
 *  ⑼ 실자금 0줄 · 컴플라이언스 — 이 자리 글자에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  STRATEGY_ENTRY_SIZE_LABEL,
  STRATEGY_EXIT_GATE_LABEL,
  STRATEGY_LIVE_STATUSES,
  strategyEntrySizeText,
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
const PC_API = readRepo("alpha-desktop", "src", "api", "backend.ts");
const PC_SIZE_TEST = readRepo(
  "alpha-desktop", "src", "api", "scheduledSizeText.test.ts",
);
const PC_LIST = readRepo(
  "alpha-desktop", "src", "components", "trading", "StrategyRunList.tsx",
);
const PC_TEMPLATE = readRepo(
  "alpha-desktop", "src", "components", "marketplace", "TemplateDetailModal.tsx",
);

const NL = String.fromCharCode(10);

/** 주석을 뺀 ★실행되는 줄★ 만 — 머리말이 근거로 적은 글자를 결함으로 세지 않는다. */
const codeOnly = (src) =>
  src
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .split(NL)
    .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
    .join(NL);

/** 이 한 벌의 ★본문만★ — 머리말을 결함으로 세지 않는다. */
const bodyOf = (src, name) => {
  const at = src.indexOf("export function " + name);
  assert.ok(at > 0, name + " 한 벌이 없다");
  return codeOnly(src.slice(at, src.indexOf(NL + "}", at)));
};

const BODY = bodyOf(LIB, "strategyEntrySizeText");

const say = (o) =>
  strategyEntrySizeText(o.status ?? "pending_entry", o.type, o.value, o.ac);

// ── ⑴⑵ 근거 — 엔진의 주문 수량이고, 응답은 이미 싣고 있었다 ────────────────

test("엔진의 진입은 `entry_size_value` 를 `_calc_qty` 에 그대로 넘긴다", () => {
  assert.ok(
    /_calc_qty\(strategy,\s*broker,\s*ac,\s*current_price,\s*strategy\.entry_size_value\)/.test(
      ENGINE,
    ),
    "엔진의 진입 수량 산정이 바뀌었다 — 이 줄의 근거를 다시 세라",
  );
});

test("`_calc_qty` 가 `entry_size_type` 네 갈래로 수량을 만든다", () => {
  const at = ENGINE.indexOf("async def _calc_qty(");
  assert.ok(at > 0, "`_calc_qty` 가 사라졌다");
  const blk = ENGINE.slice(at, at + 2600);
  assert.ok(/st\s*=\s*strategy\.entry_size_type/.test(blk));
  for (const t of ['"usdt", "krw"', '"shares"', '"percent_balance"']) {
    assert.ok(blk.includes(t), t + " 갈래가 사라졌다");
  }
});

test("차수 물타기는 ★같은 값에 배수를 곱해 추가로★ 산다", () => {
  assert.ok(
    /size_value\s*=\s*strategy\.entry_size_value\s*\*\s*mult/.test(ENGINE),
    "물타기가 이 칸을 안 쓰게 바뀌었다 — 칸 이름 「1회 투입」 의 까닭을 다시 세라",
  );
});

test("분할매수 조각들의 ⟪합⟫ 이 이 값이다 — 「1회 투입」 이 거짓이 아니다", () => {
  assert.ok(
    /tranche_size\s*=\s*\(strategy\.entry_size_value\s+or\s+0\)\s*\/\s*count/.test(
      ENGINE,
    ),
    "분할매수 조각 셈이 바뀌었다 — 칸 이름을 다시 세라",
  );
});

test("목록 응답이 두 칸을 진작부터 싣는다 — 새 조회 0회 · 새 라우트 0개", () => {
  const at = ROUTE.indexOf("def _to_dict(");
  const blk = ROUTE.slice(at, ROUTE.indexOf(NL + NL + NL, at));
  for (const k of ["entry_size_type", "entry_size_value"]) {
    assert.ok(blk.includes('"' + k + '"'), k + " 가 응답에서 사라졌다");
  }
  // ★0 은 ⟪0원⟫ 이 아니라 ⟪모른다⟫ 다★ — 서버가 `or 0` 으로 내려주는 그 자리다.
  assert.ok(
    /"entry_size_value":\s*s\.entry_size_value\s+or\s+0/.test(ROUTE),
    "서버가 0 으로 채우던 자리가 바뀌었다 — 이 줄의 침묵 조건을 다시 세라",
  );
});

test("이 탭은 그 두 칸을 ⟪이 줄 말고는⟫ 한 곳도 안 읽는다 — 0글자였다는 근거", () => {
  const others = codeOnly(LIB)
    .split(NL)
    .filter((l) => /entry_size_(type|value)|entrySize(Type|Value)/.test(l));
  // 한 벌의 서명·배선 그 자리뿐이다(새 조회를 만들지 않았다).
  //
  // ★셀 수가 6 → 14 로 는 까닭(2026-10-17 · §178)★ 같은 칸을 읽는
  //   ⟪둘째 한 벌⟫ 이 섬다 — `strategyDcaPlanText`(「3차까지 다 채우면 최대
  //   700,000원…」) 이다. 내역은 이렇게 여뎉이다 ::
  //     · `strategyEntrySizeText` 서명 2 · 본부 2 · 줄 배선 2  = 6 (진작부터 그 여섯)
  //     · `strategyDcaAmountKnown` 서명 1 · 본부 1              = 2
  //     · `StrategyDcaPlanInput` 칸 2                          = 2
  //     · `strategyDcaPlanText` 본부 2 · 줄 배선 2             = 4
  //   ★이 수가 말하는 것은 여전히 ⟪새 조회·새 라우트가 0개⟫ 라는 것이다 —
  //   두 한 벌은 같은 목록 응답의 같은 칸을 읽는다(그 사슬은 위·아래 시험과
  //   `scheduledStrategyDcaPlan.contract.test.mjs` 가 따로 못 박는다).
  assert.ok(others.length <= 14, "이 칸을 읽는 자리가 늘었다: " + others.length);
});

// ── ⑶ 단위 갈림이 PC 한 벌과 같다 ─────────────────────────────────────────

test("PC 한 벌 `scheduledSizeText` 가 가르는 그 세 갈래 그대로다", () => {
  const pc = bodyOf(PC_API, "scheduledSizeText");
  assert.ok(pc.includes("percent_balance"), "PC 의 잔고 % 갈래가 바뀌었다");
  assert.ok(pc.includes("'shares'") || pc.includes('"shares"'));
  assert.ok(pc.includes("잔고 "), "PC 의 「잔고 N%」 글자가 바뀌었다");
  for (const t of ["percent_balance", "shares"]) {
    assert.ok(BODY.includes(t), t + " 갈래가 이 한 벌에서 사라졌다");
  }
});

test("PC 시험이 못 박은 답과 ★한 글자도 같다★", () => {
  // PC `scheduledSizeText.test.ts` 가 그 답을 문자열로 못 박아 두었다.
  const pairs = [
    ["krw", 100000, "stock", "100,000원"],
    ["krw", 50000, "crypto", "50,000원"],
    ["usdt", 1000, "us_stock", "$1,000.00"],
    ["usdt", 250.5, "spot", "$250.50"],
    ["usdt", 100, "futures", "$100.00"],
    ["shares", 3, "kr_futures", "3계약"],
    ["shares", 1, "kr_options", "1계약"],
    ["shares", 10, "stock", "10주"],
    ["shares", 0.0001, "crypto", "0.0001개"],
    ["percent_balance", 20, "us_stock", "잔고 20%"],
    ["percent_balance", 12.5, "stock", "잔고 12.5%"],
  ];
  for (const [type, value, ac, want] of pairs) {
    assert.ok(
      PC_SIZE_TEST.includes("'" + want + "'"),
      "PC 시험에서 「" + want + "」 가 사라졌다",
    );
    assert.equal(say({ type, value, ac }), want);
  }
});

test("타입을 안 주는 회(구버전)는 PC 와 같이 ⟪정산 통화 금액⟫ 이다", () => {
  assert.equal(say({ type: undefined, value: 100000, ac: "stock" }), "100,000원");
  assert.equal(say({ type: null, value: 1000, ac: "us_stock" }), "$1,000.00");
});

test("칸 이름 「1회 투입」 은 PC 전략마켓 상세 표의 그 낱말이다 — 새 낱말 0글자", () => {
  assert.equal(STRATEGY_ENTRY_SIZE_LABEL, "1회 투입");
  assert.ok(PC_TEMPLATE.includes("'1회 투입'"), "PC 표에서 그 낱말이 사라졌다");
  // PC 목록도 같은 칸을 그린다(이 탭이 0글자였다는 그 비교 상대).
  assert.ok(
    /scheduledSizeText\(s\.entry_size_type,\s*s\.entry_size_value,\s*s\.asset_class\)/.test(
      PC_LIST,
    ),
    "PC 목록의 「투입금」 칸이 사라졌다",
  );
  assert.ok(PC_LIST.includes("투입금"), "PC 목록의 그 칸 이름이 사라졌다");
});

// ── ⑷ 계약 수·잔고 %에 금액을 한 글자도 붙이지 않는다(§178) ────────────────

test("`shares`·`percent_balance` 는 ⟪원·$⟫ 를 한 글자도 안 적는다", () => {
  for (const ac of [
    "kr_futures",
    "kr_options",
    "stock",
    "crypto",
    "us_stock",
    "spot",
  ]) {
    for (const type of ["shares", "percent_balance"]) {
      const out = say({ type, value: 3, ac });
      assert.ok(out.length > 0, type + "/" + ac + " 가 침묵했다");
      assert.ok(!out.includes("원"), type + "/" + ac + " 에 '원' 이 붙었다: " + out);
      assert.ok(!out.includes("$"), type + "/" + ac + " 에 '$' 가 붙었다: " + out);
    }
  }
});

test("승수·증거금률·잔고를 이 한 벌이 ⟪한 번도 쓰지 않는다⟫", () => {
  for (const bad of ["250000", "250_000", "승수", "증거금", "레버리지"]) {
    assert.ok(
      !BODY.includes(bad),
      "이 한 벌이 「" + bad + "」 를 쓴다 — 지어내는 것이다",
    );
  }
});

test("달러와 원을 ⟪한 줄에 겹쳐⟫ 적지 않는다", () => {
  for (const ac of ["stock", "crypto", "us_stock", "spot", "futures", "kr_futures"]) {
    const out = say({ type: "krw", value: 12345, ac });
    assert.ok(!(out.includes("원") && out.includes("$")), out);
  }
});

// ── ⑸ 문이 형제 줄들과 같다 — ⟪살아 있는 다섯⟫ ────────────────────────────

test("살아 있는 다섯에만 글자가 있다", () => {
  assert.equal(STRATEGY_LIVE_STATUSES.length, 5);
  for (const st of STRATEGY_LIVE_STATUSES) {
    assert.equal(
      say({ status: st, type: "krw", value: 100000, ac: "stock" }),
      "100,000원",
    );
  }
});

test("끝난 줄은 ★0픽셀★ 이다 — 그 줄에서 나갈 돈은 0원이다", () => {
  for (const st of ["exited", "expired", "cancelled", "failed", "", "뭔지모름"]) {
    assert.equal(say({ status: st, type: "krw", value: 100000, ac: "stock" }), "");
  }
});

test("판정을 새로 짓지 않았다 — 이 한 벌의 문은 `STRATEGY_LIVE_STATUSES` 하나다", () => {
  assert.ok(BODY.includes("STRATEGY_LIVE_STATUSES"));
  for (const st of ["pending_entry", "entered", "entering", "exiting", "paused"]) {
    assert.ok(
      !BODY.includes(st),
      "상태 글자(" + st + ")를 이 한 벌이 따로 비교한다 — 형제 줄들과 문이 갈린다",
    );
  }
});

// ── ⑹ 모르면 침묵한다 ─────────────────────────────────────────────────────

test("0·음수·못 읽는 값은 ★0픽셀★ 이다 — 「0원을 넣는 전략」 을 지어내지 않는다", () => {
  for (const v of [0, -1, -0.5, null, undefined, NaN, "", "abc", {}, []]) {
    assert.equal(say({ type: "krw", value: v, ac: "stock" }), "", String(v));
  }
});

test("PC 의 `—` 를 베끼지 않았다 — 전폭 한 줄이라 줄을 아예 세우지 않는다", () => {
  assert.ok(!BODY.includes("—"), "이 한 벌이 `—` 를 찍는다");
});

test("숫자를 문자열로 주는 회도 PC 와 같이 읽는다", () => {
  assert.equal(say({ type: "krw", value: "100000", ac: "stock" }), "100,000원");
});

// ── ⑺ 배선 — 줄에 실리고 화면이 「매도조건 …」 바로 아래에 그린다 ───────────

test("줄에 `entrySizeText` 가 실린다", () => {
  const rows = scheduledStrategyRows([
    {
      id: 1,
      symbol_name: "삼성전자",
      status: "pending_entry",
      entry_size_type: "krw",
      entry_size_value: 100000,
      asset_class: "stock",
    },
  ]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].entrySizeText, "100,000원");
});

test("배선이 서버 칸 이름 그대로다 — camelCase 를 지어내지 않았다", () => {
  const wire = codeOnly(LIB);
  assert.ok(
    /entrySizeText:\s*strategyEntrySizeText\(\s*status,\s*o\.entry_size_type,\s*o\.entry_size_value,\s*o\.asset_class,?\s*\)/.test(
      wire,
    ),
    "배선이 바뀌었다",
  );
});

test("화면이 「매도조건 …」 ★바로 아래★ 에 그린다", () => {
  const exitAt = SCREEN.indexOf("{STRATEGY_EXIT_GATE_LABEL} {s.exitGateText}");
  const sizeAt = SCREEN.indexOf("{STRATEGY_ENTRY_SIZE_LABEL} {s.entrySizeText}");
  assert.ok(exitAt > 0 && sizeAt > exitAt, "이 줄이 매도조건 줄 아래가 아니다");
  // 그 사이에 ⟪다른 줄⟫ 이 끼지 않았다 — PC 목록이 고른 그 차례다.
  const between = codeOnly(SCREEN.slice(exitAt, sizeAt));
  assert.ok(
    !/\{s\.[a-zA-Z]+(Text|Label|View)\s*&&/.test(between),
    "두 줄 사이에 다른 줄이 끼었다",
  );
});

test("화면이 ⟪빈 글자면 0픽셀⟫ 로 둔다 — 빈 칸을 세우지 않는다", () => {
  assert.ok(SCREEN.includes("{!!s.entrySizeText && ("), "이 줄이 `!!` 문 없이 선다");
});

test("색이 형제 두 줄과 같다 — 새 색 0개", () => {
  const at = SCREEN.indexOf("{STRATEGY_ENTRY_SIZE_LABEL} {s.entrySizeText}");
  const blk = SCREEN.slice(at - 260, at);
  assert.ok(blk.includes("text-[#9999bb]"), "새 색을 썼다");
  assert.ok(!blk.includes("text-[#f59e0b]"), "경고색을 썼다 — 경고가 아니다");
});

// ── ⑻ 더하기만 했다 ──────────────────────────────────────────────────────

test("형제 두 줄의 글자가 한 글자도 안 바뀌었다", () => {
  assert.equal(STRATEGY_EXIT_GATE_LABEL, "매도조건");
  assert.ok(SCREEN.includes("{STRATEGY_EXIT_GATE_LABEL} {s.exitGateText}"));
  assert.ok(LIB.includes("export function strategyExitGateText("));
  assert.ok(LIB.includes("export function strategyEntryConditionText("));
});

// ── ⑼ 실자금 0줄 · 컴플라이언스 ───────────────────────────────────────────

test("실자금 주문 경로를 한 줄도 건드리지 않았다", () => {
  // ★이 회차가 ⟪새로 적은 글자⟫ 만 센다★ `LIB` 머리말에는 종전 줄
  //   (`strategyRowNotices`)이 근거로 적어 둔 그 이름이 이미 있다 — 그것을
  //   이 회차의 결함으로 세면 거짓이 된다(§178).
  const at = SCREEN.indexOf("{STRATEGY_ENTRY_SIZE_LABEL} {s.entrySizeText}");
  const mine = BODY + SCREEN.slice(at - 1600, at + 200);
  for (const bad of ["_LIVE_ORDER_ENABLED", "place_order", "sendOrder"]) {
    assert.ok(!mine.includes(bad), "이 회차가 " + bad + " 를 적었다");
  }
});

test("이 자리 글자에 금지표현이 0건이다", () => {
  const outs = [
    STRATEGY_ENTRY_SIZE_LABEL,
    say({ type: "krw", value: 100000, ac: "stock" }),
    say({ type: "shares", value: 3, ac: "kr_futures" }),
    say({ type: "percent_balance", value: 20, ac: "stock" }),
  ];
  for (const o of outs) {
    for (const bad of ["자동매매", "수익보장", "원금보장", "투자자문", "일임"]) {
      assert.ok(!o.includes(bad), "금지표현: " + bad);
    }
  }
});

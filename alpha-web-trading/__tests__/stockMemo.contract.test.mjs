/**
 * stockMemo.contract.test.mjs — 「메모」 탭의 ⟪종목별 투자 노트⟫ 계약(§178).
 *
 * 실행: node --test "__tests__/stockMemo.contract.test.mjs"
 *
 * ★종전 결함(소스로 셌다 · 추측 0건)★
 *  ⑴ `InfoTabs.tsx` 의 `memo` 초기값이 ★손박음 글★ 이었다 — 「삼성전자 매매 노트 …
 *     목표가 78,000원 / 손절가 68,000원」. 고객이 한 글자도 쓰지 않았는데 ⟪고객의
 *     메모⟫ 칸에 남의 매매 판단이 적혀 있었다(목표가·손절가는 투자 판단 문구다).
 *  ⑵ 칸 이름은 「종목별」 인데 상태가 ★하나★ 였다 — 종목을 바꿔도 같은 글이 남았다.
 *  ⑶ `[저장]` 버튼에 `onClick` 이 ★0개★ 였다 — 눌러도 아무 일이 없었고, 새로 고치면
 *     고객이 쓴 글이 사라지고 ⑴ 의 손박음 글이 되돌아왔다.
 *
 * ★무엇을 지키는가★
 *  ㉠ 되찾기 — 적어 둔 것이 없으면 ★빈 글자★ 다(남의 노트를 세우지 않는다).
 *  ㉡ 종목별 — 칸이 종목코드마다 갈린다.
 *  ㉢ 저장 — 적히면 ⟪저장했습니다⟫, 비우면 ⟪지웠습니다⟫, 거절당하면 ★성공이라고
 *     적지 않는다★.
 *  ㉣ 배선 — 화면이 그 한 벌을 부르고, 손박음 노트·onClick 0개가 사라졌다.
 *  ㉤ 서버 — 메모를 담을 백엔드 칸이 ★0개★ 임을 센다(생기는 날 빨강 → 다시 보라).
 *  ㉥ 실자금·컴플라이언스 — 이 조각에 주문 경로 0줄 · 금지표현 0건.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  STOCK_MEMO_CLEARED_TEXT,
  STOCK_MEMO_FAILED_TEXT,
  STOCK_MEMO_SAVED_TEXT,
  STOCK_MEMO_STORAGE_PREFIX,
  STOCK_MEMO_WHERE_NOTE,
  loadStockMemo,
  saveStockMemo,
  stockMemoKey,
} from "../src/lib/stockMemo.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const SCREEN = read("src", "components", "InfoTabs.tsx");
const LIB = read("src", "lib", "stockMemo.ts");

/** 시험용 저장소. `fail: true` 면 브라우저가 거절하는 회를 흉내 낸다. */
function memStore(fail = false) {
  const m = new Map();
  return {
    m,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => {
      if (fail) throw new Error("denied");
      m.set(k, v);
    },
    removeItem: (k) => {
      if (fail) throw new Error("denied");
      m.delete(k);
    },
  };
}

// ── ㉠ 되찾기 ────────────────────────────────────────────────────────────────

test("적어 둔 것이 ★0건★ 이면 빈 글자다 — 남의 노트를 세우지 않는다", () => {
  assert.equal(loadStockMemo(memStore(), "005930"), "");
});

test("저장소가 없어도(서버 렌더 등) 던지지 않고 빈 글자다", () => {
  assert.equal(loadStockMemo(null, "005930"), "");
  assert.equal(loadStockMemo(undefined, "005930"), "");
});

test("종목코드가 없으면 칸이 ★없다★ — 어느 종목인지 모르면 적지 않는다", () => {
  assert.equal(stockMemoKey(""), null);
  assert.equal(stockMemoKey("   "), null);
  assert.equal(stockMemoKey(null), null);
  assert.equal(loadStockMemo(memStore(), ""), "");
});

test("저장소가 던지는 회에도 화면을 멈추지 않는다(빈 글자)", () => {
  const bad = { getItem: () => { throw new Error("x"); }, setItem() {}, removeItem() {} };
  assert.equal(loadStockMemo(bad, "005930"), "");
});

// ── ㉡ 종목별 ────────────────────────────────────────────────────────────────

test("★칸이 종목코드마다 갈린다★ — 종목을 바꾸면 그 종목의 글이 나온다", () => {
  const s = memStore();
  saveStockMemo(s, "005930", "가");
  saveStockMemo(s, "035720", "나");
  assert.equal(loadStockMemo(s, "005930"), "가");
  assert.equal(loadStockMemo(s, "035720"), "나");
  assert.equal(loadStockMemo(s, "000660"), "");
});

test("칸 이름이 종목코드를 품는다 — 앞머리 한 벌에서 난다", () => {
  assert.equal(stockMemoKey("005930"), `${STOCK_MEMO_STORAGE_PREFIX}005930`);
  assert.equal(stockMemoKey(" 005930 "), `${STOCK_MEMO_STORAGE_PREFIX}005930`);
});

// ── ㉢ 저장 ──────────────────────────────────────────────────────────────────

test("적히면 ⟪저장했습니다⟫ 이고 그대로 되찾힌다", () => {
  const s = memStore();
  const r = saveStockMemo(s, "005930", "1차 2,000주\n2차 보류");
  assert.deepEqual(r, { ok: true, note: STOCK_MEMO_SAVED_TEXT, cleared: false });
  assert.equal(loadStockMemo(s, "005930"), "1차 2,000주\n2차 보류");
});

test("비우고 저장하면 ⟪지웠습니다⟫ 이고 칸이 남지 않는다", () => {
  const s = memStore();
  saveStockMemo(s, "005930", "가");
  const r = saveStockMemo(s, "005930", "   \n  ");
  assert.equal(r.ok, true);
  assert.equal(r.cleared, true);
  assert.equal(r.note, STOCK_MEMO_CLEARED_TEXT);
  assert.equal(s.m.has(stockMemoKey("005930")), false);
  assert.equal(loadStockMemo(s, "005930"), "");
});

test("★브라우저가 거절한 회를 ⟪저장했습니다⟫ 라고 적지 않는다★", () => {
  const r = saveStockMemo(memStore(true), "005930", "가");
  assert.equal(r.ok, false);
  assert.equal(r.note, STOCK_MEMO_FAILED_TEXT);
  assert.notEqual(r.note, STOCK_MEMO_SAVED_TEXT);
});

test("종목코드가 없는 회도 ⟪저장했습니다⟫ 라고 적지 않는다", () => {
  const r = saveStockMemo(memStore(), "", "가");
  assert.equal(r.ok, false);
  assert.equal(r.note, STOCK_MEMO_FAILED_TEXT);
});

test("적을 곳이 없으면(저장소 null) 거절을 숨기지 않는다", () => {
  assert.equal(saveStockMemo(null, "005930", "가").ok, false);
});

test("⟪어디에 적히는지⟫ 를 밝히는 한 줄이 ⟪서버가 아님⟫ 을 적는다", () => {
  assert.match(STOCK_MEMO_WHERE_NOTE, /브라우저/);
  assert.match(STOCK_MEMO_WHERE_NOTE, /서버로 보내지 않습니다/);
});

// ── ㉣ 배선 ──────────────────────────────────────────────────────────────────

test("화면이 그 한 벌을 부른다", () => {
  assert.match(SCREEN, /from "@\/lib\/stockMemo"/);
  assert.match(SCREEN, /loadStockMemo\(memoStore\(\), code\)/);
  assert.match(SCREEN, /saveStockMemo\(memoStore\(\), code, memo\)/);
});

test("★손박음 노트가 0건이다★ — 「삼성전자 매매 노트」·목표가·손절가·HBM4", () => {
  for (const bad of ["HBM4", "엔비디아", "목표가 78,000", "손절가 68,000", "삼성전자 매매 노트"]) {
    assert.equal(SCREEN.includes(bad), false, `손박음 글이 남았다: ${bad}`);
  }
  assert.match(SCREEN, /const \[memo, setMemo\] = useState\(""\)/);
});

test("★[저장] 버튼에 onClick 이 걸렸다★ — 종전엔 0개였다", () => {
  const i = SCREEN.indexOf("handleMemoSave");
  assert.ok(i > 0);
  // 버튼 바로 앞에 onClick 이 붙어 있는지 — 「저장」 글자와 같은 태그 안이다.
  assert.match(SCREEN, /onClick=\{handleMemoSave\}[\s\S]{0,400}저장\s*\n\s*<\/button>/);
});

test("종목이 바뀌면 되찾는 효과가 돈다(의존 칸이 code 다)", () => {
  assert.match(SCREEN, /setMemo\(loadStockMemo\(memoStore\(\), code\)\);[\s\S]{0,120}\}, \[code\]\)/);
});

test("⟪어디에 적히는지⟫ 한 줄을 화면이 그린다 — 손박음 문장 0건", () => {
  assert.match(SCREEN, /\{STOCK_MEMO_WHERE_NOTE\}/);
  assert.equal(SCREEN.includes("서버로 보내지 않습니다"), false);
});

test("칸 이름은 ⟪종목별⟫ 이라고 적은 그대로 종목을 적는다", () => {
  assert.match(SCREEN, /종목별 투자 노트 — \{code\}/);
});

// ── ㉤ 서버 ──────────────────────────────────────────────────────────────────

test("★메모를 담을 백엔드 칸이 0개★ 임을 센다 — 생기면 이 줄이 빨개진다", () => {
  const dir = join(HERE, "..", "..", "alpha-backend", "app", "api", "routes");
  let hits = 0;
  for (const f of readdirSync(dir)) {
    if (!f.endsWith(".py")) continue;
    const src = readFileSync(join(dir, f), "utf8");
    for (const m of src.matchAll(/@router\.(get|post|put|patch|delete)\(\s*"([^"]*)"/g)) {
      if (/memo/i.test(m[2])) hits += 1;
    }
  }
  assert.equal(hits, 0, "서버에 메모 라우트가 생겼다 — 그러면 이 메모는 서버로 올려야 한다");
});

// ── ㉥ 실자금·컴플라이언스 ──────────────────────────────────────────────────

test("이 조각에 ★주문 경로 0줄★ 이다", () => {
  for (const bad of ["_LIVE_ORDER_ENABLED", "/order", "order/buy", "order/sell"]) {
    assert.equal(LIB.includes(bad), false, `주문 경로가 들어왔다: ${bad}`);
  }
});

test("새 글자에 ★금지표현 0건★ 이다", () => {
  const texts = [
    STOCK_MEMO_WHERE_NOTE,
    STOCK_MEMO_SAVED_TEXT,
    STOCK_MEMO_CLEARED_TEXT,
    STOCK_MEMO_FAILED_TEXT,
  ].join(" ");
  for (const bad of ["자동매매", "수익보장", "보장", "추천", "자문", "일임", "원금", "안전"]) {
    assert.equal(texts.includes(bad), false, `금지표현: ${bad}`);
  }
});

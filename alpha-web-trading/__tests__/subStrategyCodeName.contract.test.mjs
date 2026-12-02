/**
 * subStrategyCodeName.contract.test.mjs — 웹 트레이딩 「보조전략」 화면에서
 * ★6자리 종목코드를 치면 종목명이 되찾아진다★ 는 계약(§178).
 *
 * 실행: node --test "__tests__/subStrategyCodeName.contract.test.mjs"
 *
 * ★종전 결함(2026-10-15 에 소스로 셌다 · 추측 0건)★
 *  직전 조각(`6e23d6fe9`)이 「종목명」 칸을 ⟪이름으로 찾는 칸⟫ 으로 만들었는데
 *  ★반대 방향이 0줄★ 이었다 — 고객이 아는 것이 6자리 코드뿐이면(증권사 HTS·앱이
 *  코드로 적는다) 이름을 손으로 적거나 ⟪비워 둬야⟫ 했다. 비우면 서버가 그대로
 *  받고(`strategy_main_sub.py` `"hname": data.hname or ""`) 좌측 목록에
 *  ⟪이름 없는 전략 카드⟫(`{item.hname}` 가 빈 줄)가 섰다.
 *
 * ★무엇을 지키는가★
 *  ⑴ 배선 — 화면이 한 벌을 부르고, 새 라우트·손박음 종목표가 0개다.
 *  ⑵ 되찾기 — 코드가 상장목록에 있으면 ⟪빈 이름 칸⟫ 을 그 이름으로 채운다.
 *  ⑶ ★덮지 않는다★ 고객이 적어 둔 이름은 그대로 두고, 어긋나면 ⟪상장 종목명⟫ 만 적는다.
 *  ⑷ 지어내지 않는다 — 못 받은 회·없는 코드는 ★사유만★ 적고 0글자도 채우지 않는다.
 *  ⑸ 묻는 횟수 — 6자리 아님·타이핑 중·목록 선택 회는 ★0회★.
 *  ⑹ 어제 되던 것을 안 줄인다 — 두 칸을 손으로 적는 길·이름 검색이 그대로다.
 *  ⑺ 백엔드가 ⟪코드 질의⟫ 를 실제로 받는다(백엔드 소스를 읽어 잠근다).
 *  ⑻ 컴플라이언스·실자금 — 금지표현 0건 · 주문 경로 0줄.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import { SEARCH_UNREACHED_NOTE, SERVER_IDLE } from "../src/lib/stockSearch.ts";
import {
  CODE_UNKNOWN_NOTE,
  isStockCode,
  stockCodeNameView,
} from "../src/lib/stockCodeName.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = readFileSync(join(HERE, "..", "src", "components", "SubStrategy.tsx"), "utf-8");
const LIB = readFileSync(join(HERE, "..", "src", "lib", "stockCodeName.ts"), "utf-8");
const BE = readFileSync(
  join(HERE, "..", "..", "alpha-backend", "app", "services", "kr_stock_search.py"), "utf-8");

const hit = (code, name) => ({ code, name, market: "KOSPI", caution: "", local: false });
const answered = (items) => ({ kind: "ok", items, available: true, reason: "" });

// ── ⑴ 배선 ────────────────────────────────────────────────────────────────
test("⑴ 화면이 한 벌을 부른다 — 제 판정·제 글자를 따로 만들지 않는다", () => {
  assert.match(SRC, /from\s+["']@\/lib\/stockCodeName["']/);
  for (const fn of ["isStockCode", "stockCodeNameView"]) {
    assert.ok(SRC.includes(fn), fn + " 을 안 부른다");
  }
});

test("⑴ 새 라우트 0개 — 이름 검색과 ★같은 경로★ 를 쓴다", () => {
  assert.match(SRC, /authFetch\(krStockSearchPath\(c,\s*1\)/);
  // 한 벌에 경로 문자열을 따로 박아 두지 않았다.
  assert.ok(!LIB.includes("/api/"), "한 벌이 경로를 따로 박았다");
});

test("⑴ 손박음 종목표가 0개다 — 상장목록만 본다", () => {
  const hardCoded = LIB.match(/["'](\d{6})["']\s*:/g) || [];
  assert.equal(hardCoded.length, 0, "손박음 코드표가 있다: " + hardCoded);
});

// ── ⑵ 되찾기 ──────────────────────────────────────────────────────────────
test("⑵ 코드가 상장목록에 있으면 ⟪빈 이름 칸⟫ 을 채운다", () => {
  const v = stockCodeNameView({
    code: "005930", name: "", server: answered([hit("005930", "삼성전자")]),
  });
  assert.equal(v.fill, "삼성전자");
  assert.equal(v.note, "");
});

test("⑵ 공백만 적어 둔 칸도 ⟪빈 칸⟫ 으로 본다", () => {
  const v = stockCodeNameView({
    code: "005930", name: "   ", server: answered([hit("005930", "삼성전자")]),
  });
  assert.equal(v.fill, "삼성전자");
});

test("⑵ 화면이 ★빈 칸에만★ 채워 넣는다(덮어쓰기 금지가 화면에도 있다)", () => {
  const eff = SRC.match(/if \(!codeView\.fill\) return;[\s\S]{0,300}?\}, \[codeView\.fill\]\);/);
  assert.ok(eff, "채우는 효과가 없다");
  assert.match(eff[0], /!prev\.hname\.trim\(\)/);
});

// ── ⑶ 덮지 않는다 ────────────────────────────────────────────────────────
test("⑶ 적어 둔 이름이 상장 종목명과 같으면 ★아무 말도 안 한다★(0픽셀)", () => {
  const v = stockCodeNameView({
    code: "005930", name: "삼성전자", server: answered([hit("005930", "삼성전자")]),
  });
  assert.equal(v.fill, "");
  assert.equal(v.note, "");
  assert.equal(v.listedName, "");
});

test("⑶ 어긋나면 ⟪상장 종목명⟫ 을 적고 ★채우지 않는다★", () => {
  const v = stockCodeNameView({
    code: "005930", name: "삼송전자", server: answered([hit("005930", "삼성전자")]),
  });
  assert.equal(v.fill, "", "고객이 적은 이름을 덮었다");
  assert.ok(v.note.includes("삼성전자") && v.note.includes("005930"));
  assert.equal(v.listedName, "삼성전자");
});

test("⑶ 고칠지는 고객이 누른다 — [종목명 채우기] 가 그 이름을 쓴다", () => {
  assert.match(SRC, /onClick=\{\(\) => updateField\("hname", codeView\.listedName\)\}/);
  assert.ok(SRC.includes("종목명 채우기"));
});

// ── ⑷ 지어내지 않는다 ────────────────────────────────────────────────────
test("⑷ 상장목록을 못 받은 회 — 사유만 적고 0글자도 채우지 않는다", () => {
  const v = stockCodeNameView({
    code: "005930",
    name: "",
    server: {
      kind: "ok", items: [], available: false,
      reason: "거래소(KRX) 상장목록을 가져오지 못해 검색할 수 없습니다.",
    },
  });
  assert.equal(v.fill, "");
  assert.ok(v.note.includes("상장목록"));
});

test("⑷ 사유를 한 글자도 못 받은 회에만 한 벌의 기본 사유를 쓴다", () => {
  const v = stockCodeNameView({
    code: "005930", name: "", server: { kind: "fail", items: [], available: false, reason: "" },
  });
  assert.equal(v.note, SEARCH_UNREACHED_NOTE);
  assert.equal(v.fill, "");
});

test("⑷ 없는 코드 — 사유를 적고 채우지 않는다", () => {
  const v = stockCodeNameView({ code: "999999", name: "", server: answered([]) });
  assert.equal(v.fill, "");
  assert.equal(v.note, CODE_UNKNOWN_NOTE);
});

test("⑷ 다른 코드 줄이 섞여 와도 ⟪그 코드⟫ 가 아니면 안 채운다", () => {
  const v = stockCodeNameView({
    code: "005930", name: "", server: answered([hit("000660", "SK하이닉스")]),
  });
  assert.equal(v.fill, "");
  assert.equal(v.note, CODE_UNKNOWN_NOTE);
});

// ── ⑸ 묻는 횟수 ──────────────────────────────────────────────────────────
test("⑸ 6자리가 아니면 ★0회 묻는다★", () => {
  assert.equal(isStockCode("00593"), false);
  assert.equal(isStockCode("0059301"), false);
  assert.equal(isStockCode("00593A"), false);
  assert.equal(isStockCode(""), false);
  assert.equal(isStockCode(" 005930 "), true);
  assert.match(SRC, /if \(!isStockCode\(c\)\) \{ setCodeServer\(SERVER_IDLE\); return; \}/);
});

test("⑸ 타이핑이 멈춘 뒤 한 번만 묻고, 떠난 요청은 끊는다", () => {
  const eff = SRC.match(/if \(!codeTouched\) return;[\s\S]{0,1500}?\}, \[codeQuery, codeTouched\]\);/);
  assert.ok(eff, "코드 조회 효과가 없다");
  assert.match(eff[0], /setTimeout\(/);
  assert.match(eff[0], /\}, 250\);/);
  assert.match(eff[0], /new AbortController\(\)/);
  assert.match(eff[0], /ctl\.abort\(\)/);
});

test("⑸ 묻고 있는 회·시작 회에는 아무 말도 안 한다(경고 0픽셀)", () => {
  for (const kind of ["idle", "loading"]) {
    const v = stockCodeNameView({ code: "005930", name: "", server: { ...SERVER_IDLE, kind } });
    assert.equal(v.fill, "");
    assert.equal(v.note, "");
  }
});

test("⑸ 목록에서 전략을 고르거나 새로 만들 때는 ★0회 묻는다★", () => {
  for (const h of ["handleEdit", "handleNew"]) {
    const m = SRC.match(new RegExp("const " + h + " = useCallback\\([\\s\\S]{0,400}?\\}, \\["));
    assert.ok(m, h + " 가 없다");
    assert.match(m[0], /setCodeTouched\(false\)/);
    assert.match(m[0], /setCodeServer\(SERVER_IDLE\)/);
  }
  // 고객이 ⟪치는⟫ 회에만 켜진다.
  assert.match(SRC, /updateField\("shcode", e\.target\.value\); setCodeTouched\(true\);/);
});

test("⑸ 드롭다운에서 고른 뒤에도 0회 묻는다(두 칸이 이미 맞다)", () => {
  const pick = SRC.match(/const pickSymbol[\s\S]{0,600}?\}, \[\]\);/);
  assert.ok(pick, "pickSymbol 이 없다");
  assert.match(pick[0], /setCodeTouched\(false\)/);
});

// ── ⑹ 어제 되던 것 ───────────────────────────────────────────────────────
test("⑹ 두 칸을 손으로 적는 길이 그대로다", () => {
  assert.match(SRC, /value=\{editing\.shcode\}/);
  assert.match(SRC, /value=\{editing\.hname\}/);
});

test("⑹ 이름으로 찾는 길(직전 조각)이 0글자도 안 바뀌었다", () => {
  assert.ok(SRC.includes("종목명 (이름으로 찾기)"));
  assert.match(SRC, /authFetch\(krStockSearchPath\(q\)/);
  assert.match(SRC, /localScope:\s*false/);
});

// ── ⑺ 백엔드가 코드 질의를 받는다 ────────────────────────────────────────
test("⑺ 백엔드 검색이 6자리 질의를 ⟪코드 정확일치⟫ 로 받는다", () => {
  assert.match(BE, /if _CODE_RE\.match\(q\):/);
  assert.match(BE, /hit = \[r for r in rows if r\[0\] == q\]/);
});

test("⑺ 그 응답이 종목명을 함께 준다 — 이 조각이 이름을 지어내지 않는 근거다", () => {
  const seg = BE.match(/if _CODE_RE\.match\(q\):[\s\S]{0,420}/);
  assert.ok(seg);
  assert.match(seg[0], /"name": n/);
});

// ── ⑻ 컴플라이언스·실자금 ───────────────────────────────────────────────
test("⑻ 이 조각이 넣은 글자에 금지표현 0건", () => {
  for (const bad of ["자동매매", "수익보장", "원금보장", "투자자문", "일임", "수익공증", "추천", "안전"]) {
    assert.ok(!LIB.includes(bad), "한 벌에 " + bad + " 가 있다");
  }
});

test("⑻ 실자금 주문 경로를 0줄 건드렸다 — 읽어서 ⟪되찾는⟫ 일만 했다", () => {
  assert.ok(!LIB.includes("_LIVE_ORDER_ENABLED"));
  assert.ok(!LIB.includes("order"));
  assert.ok(!SRC.includes("_LIVE_ORDER_ENABLED"));
});

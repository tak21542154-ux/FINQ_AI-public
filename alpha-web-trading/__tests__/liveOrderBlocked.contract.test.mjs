/**
 * liveOrderBlocked.contract.test.mjs — 웹 트레이딩 ⟪왼쪽 기둥 계좌 목록⟫ 이
 * ★주문이 한 건도 전송되지 않는 계좌★ 를 그 사실과 함께 적는다는 계약(§178).
 *
 * 실행: node --test "__tests__/liveOrderBlocked.contract.test.mjs"
 *
 * ★종전 결함(2026-10-16 에 소스로 셌다 · 추측 0건)★
 *  ⑴ 국내 선물·옵션은 주문이 증권사까지 나가지 않는다 —
 *    `app/adapters/kis_derivatives_broker.py:42` `_LIVE_ORDER_ENABLED = False`
 *    가 `_place()` 의 POST 앞에서 막고 `"…(주문 미전송)"` 을 돌려준다(모의도 같다).
 *  ⑵ 그 사실이 웹에 ⟪0글자⟫ 였다 — `kr_futures`·`kr_options`·`미전송` 이
 *    `alpha-web-trading/src` 에 0건이었다. PC 는 계좌 표·탭줄에서, 폰은 계좌
 *    카드에서 이미 말하고 있었다(같은 `GET /api/instances` 한 라우트다).
 *  ⑶ 게다가 이 패널의 이름표 표가 ★다섯 칸★ 이라 그 계좌 뱃지에 내부 코드
 *    `kr_futures` 가 영문 그대로 찍혔다.
 *  ⇒ 웹만 쓰는 고객은 초록 「실행중」 과 평가금액만 보고 전략이 돈다고 읽었다.
 *
 * ★무엇을 지키는가★
 *  ⑴ 판정 — 두 자산군에서만 말하고, 나머지에서는 `null`(없는 경고를 만들지 않는다).
 *  ⑵ 상태·모의 여부가 판정을 바꾸지 않는다 — 계좌의 «성질» 이다.
 *  ⑶ 이름표 — 일곱 칸이고 모르면 받은 값을 그대로 적는다(지어내지 않는다).
 *  ⑷ 글자 — PC `liveOrderBlockedNotice` 의 전문·표식과 ★한 글자도 같다★(사본 0개).
 *  ⑸ 배선 — 패널이 제 이름표 표를 갖지 않고, 전문을 ⟪줄 아래⟫ 에 편다.
 *  ⑹ ★[시작] 을 막지 않는다★ 토글에 이 판정이 0회 닿는다(되는 일까지 막지 않는다).
 *  ⑺ 백엔드 대조 — `_LIVE_ORDER_ENABLED` 가 ⟪실제로⟫ `False` 다.
 *  ⑻ 컴플라이언스 — 이 한 벌의 글자에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  ASSET_CLASS_NAMES,
  LIVE_ORDER_BLOCKED_MARK,
  assetClassLabel,
  isLiveOrderBlockedAssetClass,
  liveOrderBlockedNotice,
} from "../src/lib/liveOrderBlockedNotice.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const PANEL = read("src", "components", "MultiInstancePanel.tsx");
const PC_LIB = read(
  "..",
  "alpha-desktop",
  "src",
  "lib",
  "liveOrderBlockedNotice.ts",
);
const BACKEND = read(
  "..",
  "alpha-backend",
  "app",
  "adapters",
  "kis_derivatives_broker.py",
);

const NL = String.fromCharCode(10);

/** 인스턴스 줄 묶음만 떼어 본다 — 위 머리줄과 섞어 세지 않는다. */
function rowBlock(src) {
  const i = src.indexOf("{/* 인스턴스 목록 */}");
  assert.ok(i > 0, "인스턴스 목록 묶음이 있어야 한다");
  return src.slice(i);
}

/** 주석을 걷어낸다 — ⟪종전 결함을 적어 둔 글⟫ 과 ⟪그리는 코드⟫ 를 섞어 세지 않는다. */
function codeOnly(block) {
  return block
    .replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split(NL)
    .filter((l) => !l.trim().startsWith("//"))
    .join(NL);
}

// ── ⑴ 판정 ────────────────────────────────────────────────────────────────
test("주문이 전송되지 않는 자산군은 둘뿐이다 — 넓혀 말하지 않는다", () => {
  for (const ac of ["kr_futures", "kr_options", "KR_FUTURES", " kr_options "]) {
    assert.equal(isLiveOrderBlockedAssetClass(ac), true, ac);
    assert.ok(liveOrderBlockedNotice(ac), ac);
  }
  for (const ac of ["stock", "us_stock", "crypto", "spot", "futures", "", null, undefined, "unknown"]) {
    assert.equal(isLiveOrderBlockedAssetClass(ac), false, String(ac));
    assert.equal(liveOrderBlockedNotice(ac), null, String(ac));
  }
});

// ── ⑶ 이름표 ──────────────────────────────────────────────────────────────
test("이름표는 일곱 칸이고, 모르면 받은 값을 그대로 적는다(§178)", () => {
  assert.deepEqual(Object.keys(ASSET_CLASS_NAMES).sort(), [
    "crypto",
    "futures",
    "kr_futures",
    "kr_options",
    "spot",
    "stock",
    "us_stock",
  ]);
  assert.equal(assetClassLabel("kr_futures"), "국내 선물");
  assert.equal(assetClassLabel("kr_options"), "국내 옵션");
  // 모르는 값을 '기타'·'주식' 으로 뭉개지 않는다.
  assert.equal(assetClassLabel("nasdaq_micro"), "nasdaq_micro");
  // 값이 아예 없으면 빈 문자열 — 부르는 쪽이 뱃지를 안 세울 수 있어야 한다.
  assert.equal(assetClassLabel(""), "");
  assert.equal(assetClassLabel(null), "");
});

test("이름표 일곱 칸이 PC 와 같은 글자다 — 같은 계좌를 두 앱이 다르게 부르지 않는다", () => {
  const pcTable = read("..", "alpha-desktop", "src", "lib", "assetClassLabel.ts");
  for (const [key, label] of Object.entries(ASSET_CLASS_NAMES)) {
    const re = new RegExp(`${key}:\\s*'${label}'`);
    assert.match(pcTable, re, `${key} 가 PC 와 같은 글자여야 한다`);
  }
});

// ── ⑷ 글자 ────────────────────────────────────────────────────────────────
test("표식·전문이 PC 한 벌과 한 글자도 같다 — 사본을 새로 쓰지 않았다", () => {
  assert.match(PC_LIB, new RegExp(`LIVE_ORDER_BLOCKED_MARK = '${LIVE_ORDER_BLOCKED_MARK}'`));
  const text = liveOrderBlockedNotice("kr_futures").text;
  // PC 쪽은 문장을 여러 줄로 이어 붙여 두었다 — 공백을 한 칸으로 눌러 견준다.
  const flat = (s) => s.replace(/\s+/g, " ");
  const pcJoined = flat(
    PC_LIB.slice(PC_LIB.indexOf("'국내 선물·옵션은 지금 주문이 증권사로 전송되지 않습니다"))
      .split("}")[0]
      .replace(/'\s*\+\s*'/g, "")
      .replace(/'/g, ""),
  ).trim();
  assert.ok(
    pcJoined.startsWith(flat(text).trim()),
    "전문이 PC 와 같아야 한다",
  );
});

test("문장이 ⟪되는 일⟫ 과 ⟪안 되는 일⟫ 을 갈라 적는다", () => {
  const text = liveOrderBlockedNotice("kr_options").text;
  for (const must of [
    "전송되지 않습니다",
    "모의투자로 켜셔도 같습니다",
    "시세·잔고 조회와 전략 가동",
    "체결내역에도 아무것도 남지 않습니다",
  ]) {
    assert.ok(text.includes(must), must);
  }
});

// ── ⑻ 컴플라이언스 ────────────────────────────────────────────────────────
test("금지표현이 0건이다", () => {
  const text = liveOrderBlockedNotice("kr_futures").text;
  for (const banned of ["자동매매", "수익보장", "투자자문", "일임", "원금보장"]) {
    assert.ok(!text.includes(banned), banned);
  }
});

// ── ⑸⑹ 배선 ──────────────────────────────────────────────────────────────
test("패널이 제 이름표 표를 갖지 않는다 — 다섯 칸 표가 0곳이다", () => {
  const code = codeOnly(PANEL);
  assert.ok(!code.includes("ASSET_LABELS"), "종전 다섯 칸 표가 남아 있으면 안 된다");
  assert.match(PANEL, /import \{ assetClassLabel, liveOrderBlockedNotice \} from "@\/lib\/liveOrderBlockedNotice"/);
});

test("줄마다 판정을 부르고, 전문을 ⟪줄 아래⟫ 에 편다", () => {
  const code = codeOnly(rowBlock(PANEL));
  assert.match(code, /liveOrderBlockedNotice\(inst\.asset_class\)/);
  assert.match(code, /\{noOrder\.text\}/, "전문이 화면에 서야 한다");
  assert.match(code, /\{noOrder \? `\$\{noOrder\.mark\} ` : ""\}/, "뱃지에 표식이 서야 한다");
  assert.match(code, /\{assetClassLabel\(inst\.asset_class\)\}/);
  // title(마우스 올림)만으로 숨기지 않는다 — 줄 아래 문단이 조건부로 그려진다.
  assert.match(code, /\{noOrder && \(/);
});

test("★[시작] 을 막지 않는다★ 토글에 이 판정이 0회 닿는다", () => {
  // ★2026-10-17 — 전제가 하나 바뀌었다★ 이 시험이 「`disabled` 가 0건」 으로 세던
  //   그 자리에, ⟪다른 판정⟫(`instanceStartLock` — 증권사 자체에 닿을 곳이 없는
  //   계좌)이 들어섰다. 이 시험이 지키는 것은 ⟪`noOrder` 가 토글을 막지 않는다⟫
  //   하나이므로, 그 하나만 그대로 세고 ⟪누가 막는가⟫ 를 함께 못박는다.
  //   (국내 선물·옵션은 broker 가 붙어 시세·잔고·전략 가동이 실제로 된다 —
  //    주문만 안 나간다. 막으면 되는 일까지 못 하게 된다.)
  const code = codeOnly(rowBlock(PANEL));
  const i = code.indexOf("toggleStatus(inst.id)");
  assert.ok(i > 0, "토글이 있어야 한다");
  const around = code.slice(Math.max(0, i - 400), i + 400);
  assert.ok(!around.includes("noOrder"), "토글 자리에 이 판정이 끼면 안 된다");
  // 잠그는 손은 ⟪한 벌⟫ 이고 그것이 `noOrder` 가 아니다.
  for (const m of around.match(/disabled=\{[^}]*\}/g) ?? []) {
    assert.equal(m, "disabled={startLock.locked}", `토글을 막는 다른 판정이 있다: ${m}`);
  }
});

// ── ⑺ 백엔드 대조 ─────────────────────────────────────────────────────────
test("백엔드가 ⟪실제로⟫ 주문을 막고 있다 — 근거가 사라지면 이 시험이 깨진다", () => {
  assert.match(BACKEND, /^_LIVE_ORDER_ENABLED = False$/m);
  assert.match(BACKEND, /주문 미전송/);
});

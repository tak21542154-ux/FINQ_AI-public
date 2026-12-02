/**
 * statusBarSupport.contract.test.mjs — 하단 상태바의 ⟪원격지원⟫·⟪고객센터⟫ 두
 * 손잡이가 **정말로 대답하는가**, 그리고 **없는 것을 가리키지 않는가**.
 *
 * 실행: node --test __tests__/statusBarSupport.contract.test.mjs
 *
 * ★이 시험이 지키는 것★
 *   ⑴ 두 손잡이가 다시 `onClick` 0개로 돌아가지 않는 것(종전 결함 그 자체).
 *   ⑵ 번호·주소를 이 파일들이 **스스로 짓지 않는** 것 — 제품 한 벌만 쓴다.
 *   ⑶ 원격지원 절차가 PC 앱이 고객에게 하는 말과 **같은 글자**인 것.
 *   ⑷ 컴플라이언스 — 수익보장·투자자문·일임·'자동매매' 어휘 0단어.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  statusBarSupportGuide,
} from "../src/lib/statusBarSupport.ts";
import {
  SUPPORT_PHONE,
  RECOVERY_TALK_URL,
  RECOVERY_CONSULT_URL,
} from "../src/lib/loginRecoveryGuide.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const STATUSBAR_TSX = join(HERE, "..", "src", "components", "StatusBar.tsx");
const LIB_TS = join(HERE, "..", "src", "lib", "statusBarSupport.ts");
const PC_REMOTE_TSX = join(
  HERE, "..", "..", "alpha-desktop", "src", "components", "modals", "RemoteSupportModal.tsx",
);

const statusSrc = readFileSync(STATUSBAR_TSX, "utf-8");
const libSrc = readFileSync(LIB_TS, "utf-8");
const pcRemoteSrc = readFileSync(PC_REMOTE_TSX, "utf-8");

const REMOTE = statusBarSupportGuide("remote");
const CENTER = statusBarSupportGuide("center");

// ── ⑴ 두 손잡이가 대답한다 ───────────────────────────────────────────────
test("「원격지원」이 안내를 연다", () => {
  assert.match(statusSrc, /setDesk\("remote"\)/);
});

test("「고객센터」가 안내를 연다", () => {
  assert.match(statusSrc, /setDesk\("center"\)/);
});

test("상태바 오른쪽 손잡이에 onClick 이 0개인 <button> 이 남지 않았다", () => {
  const right = statusSrc.slice(statusSrc.indexOf("{/* 우측: 링크 */}"));
  const body = right.slice(0, right.indexOf("{desk &&"));
  const opens = (body.match(/<button[\s>]/g) ?? []).length;
  const clicks = (body.match(/onClick=/g) ?? []).length;
  assert.equal(opens, 2, "오른쪽 손잡이는 둘이다(원격지원·고객센터)");
  assert.equal(clicks, 2, "누르면 아무 일도 없는 단추가 남아 있다");
});

test("창을 닫을 길이 있다", () => {
  assert.match(statusSrc, /setDesk\(null\)/);
});

// ── ⑵ 번호·주소를 짓지 않는다 ───────────────────────────────────────────
test("이 lib 에 전화번호 리터럴이 0글자다 — 제품 한 벌만 쓴다", () => {
  assert.equal(/\d{4}-\d{4}/.test(libSrc), false);
  assert.ok(REMOTE.phoneText.includes(SUPPORT_PHONE));
  assert.equal(REMOTE.telHref, `tel:${SUPPORT_PHONE}`);
  assert.equal(CENTER.telHref, `tel:${SUPPORT_PHONE}`);
});

test("자리표시자 `1588-0000` 이 이 두 파일에 0곳이다", () => {
  // 형제 시험(`loginRecoveryGuide.contract`)이 앱 전체를 세는 그 잣대와 같다.
  assert.equal(statusSrc.includes("1588-0000"), false);
  assert.equal(libSrc.includes("1588-0000"), false);
});

test("톡톡·1:1 상담은 이 앱이 이미 쓰는 그 주소다", () => {
  for (const g of [REMOTE, CENTER]) {
    assert.equal(g.talk.url, RECOVERY_TALK_URL);
    assert.equal(g.consult.url, RECOVERY_CONSULT_URL);
    assert.match(g.talk.url, /^https:\/\//);
    assert.match(g.consult.url, /^https:\/\//);
  }
});

test("lib 에 새 주소 리터럴이 0개다", () => {
  assert.equal(/https?:\/\//.test(libSrc), false);
});

// ── ⑶ PC 앱과 같은 절차를 말한다 ────────────────────────────────────────
test("원격지원 절차가 PC 앱 창의 세 단계와 같은 글자다", () => {
  const steps = [
    "상담원이 안내하는 원격 지원 프로그램을 실행합니다.",
    "화면에 표시되는 접속 코드를 상담원에게 알려주면 원격으로 설정을 도와드립니다.",
  ];
  for (const s of steps) {
    assert.ok(pcRemoteSrc.includes(s), `PC 앱에 없는 문장: ${s}`);
    assert.ok(REMOTE.steps.includes(s), `웹에 없는 문장: ${s}`);
  }
  // 번호가 든 첫 단계는 상수를 끼워 넣으므로 글자로 견준다.
  assert.ok(REMOTE.steps[0].includes("원격 지원을 요청합니다"));
  assert.ok(pcRemoteSrc.includes("로 전화해 원격 지원을 요청합니다."));
});

test("상담 시간은 PC 앱이 적는 그 시간이다", () => {
  assert.match(REMOTE.hoursNote, /평일 09:00 ~ 18:00/);
  assert.ok(pcRemoteSrc.includes("평일 09:00 ~ 18:00"));
  assert.equal(CENTER.hoursNote, REMOTE.hoursNote);
});

test("두 갈래의 제목은 누른 손잡이의 글자와 같다", () => {
  assert.equal(REMOTE.heading, "원격지원");
  assert.equal(CENTER.heading, "고객센터");
  assert.ok(statusSrc.includes("원격지원"));
  assert.ok(statusSrc.includes("고객센터"));
});

test("두 갈래 모두 할 일이 비어 있지 않다", () => {
  for (const g of [REMOTE, CENTER]) {
    assert.ok(g.steps.length >= 3);
    assert.ok(g.title.length > 10);
    for (const s of g.steps) assert.ok(s.trim().length > 0);
  }
});

// ── ⑷ 없는 것을 약속하지 않는다 · 컴플라이언스 ──────────────────────────
test("「지금 원격으로 연결됩니다」 같은 약속을 하지 않는다", () => {
  const all = [REMOTE, CENTER].flatMap((g) => [g.title, ...g.steps]).join(" ");
  for (const word of ["즉시 연결", "바로 연결", "자동으로 연결"]) {
    assert.equal(all.includes(word), false, `약속 어휘: ${word}`);
  }
});

test("컴플라이언스 금지 어휘가 0단어다", () => {
  const all = [REMOTE, CENTER]
    .flatMap((g) => [g.title, g.hoursNote, g.phoneText, ...g.steps])
    .join(" ");
  for (const word of ["자동매매", "수익보장", "수익 보장", "투자자문", "일임", "원금"]) {
    assert.equal(all.includes(word), false, `금지 어휘: ${word}`);
  }
});

test("실자금 주문 경로를 건드리지 않았다 — 상태바에 주문 호출이 0건이다", () => {
  for (const word of ["_LIVE_ORDER_ENABLED", "/api/trading/order", "placeOrder"]) {
    assert.equal(statusSrc.includes(word), false, `상태바에 주문 경로: ${word}`);
  }
});

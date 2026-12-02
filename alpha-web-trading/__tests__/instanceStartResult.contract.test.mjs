/**
 * instanceStartResult.contract.test.mjs — 웹 트레이딩 ⟪계좌 목록⟫ 의 [시작] 이
 * ★서버가 HTTP 200 으로 내려보내는 「안 켜졌다」·「키가 거절됐다」·「곧 스스로
 * 중지된다」 를 ⟪버리지 않는다⟫★ 는 계약(§178).
 *
 * 실행: node --test "__tests__/instanceStartResult.contract.test.mjs"
 *
 * 무엇을 세는가 ::
 *  ⑴ 판정 — `started`·`already_running`·`error`·⟪모름⟫ 네 갈래의 `running`·`ok`·`unknown`.
 *  ⑵ 쪽지 — `auth_note`·`market_note` 를 ⟪둘 다⟫ 옮기고, 인증 쪽지가 앞선다.
 *  ⑶ 글자 — PC `alpha-desktop/src/lib/instanceStartResult.ts` 의 네 문장과
 *    ★한 글자도 같다★(사본 0개 — PC 소스를 읽어 견준다).
 *  ⑷ 백엔드 대조 — 라우트가 실패를 ⟪HTTP 200 본문⟫ 으로 낸다는 사실이 아직 참인가.
 *  ⑸ 배선 — 패널이 본문을 읽어 한 벌에 넘기고, 그 글자를 줄 아래에 편다.
 *  ⑹ 지어내지 않음 — 재조회 실패 갈래가 ⟪실행중⟫ 을 멋대로 적지 않는다.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  INSTANCE_START_FAIL_LEAD,
  instanceStartVerdict,
} from "../src/lib/instanceStartResult.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const PANEL = read("src", "components", "MultiInstancePanel.tsx");
const PC_LIB = read("..", "alpha-desktop", "src", "lib", "instanceStartResult.ts");
const ROUTE = read("..", "alpha-backend", "app", "api", "routes", "instances.py");

/** 주석을 걷어낸다 — ⟪종전 결함을 적어 둔 글⟫ 과 ⟪그리는 코드⟫ 를 섞어 세지 않는다. */
function codeOnly(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .split(/\r?\n/)
    .filter((l) => !/^\s*\/\//.test(l))
    .join("\n");
}

// ── ⑴ 판정 ────────────────────────────────────────────────────────────────
test("`started` 는 ⟪돌고 있다⟫ 고, 쪽지가 없으면 초록이다", () => {
  const v = instanceStartVerdict({ status: "started" });
  assert.deepEqual(v, {
    running: true,
    ok: true,
    unknown: false,
    text: "인스턴스를 시작했습니다.",
  });
});

test("`already_running` 도 ⟪돌고 있다⟫ 다 — 거짓이 아니다", () => {
  const v = instanceStartVerdict({ status: "already_running" });
  assert.equal(v.running, true);
  assert.equal(v.ok, true);
  assert.equal(v.unknown, false);
  assert.equal(v.text, "이미 가동 중인 인스턴스입니다.");
});

test("★`error` 는 HTTP 200 이어도 ⟪안 켜졌다⟫ 다 — 사유를 그대로 옮긴다★", () => {
  const v = instanceStartVerdict({ status: "error", reason: "API 키가 올바르지 않습니다" });
  assert.equal(v.running, false, "목록을 '실행중' 으로 바꾸면 안 된다");
  assert.equal(v.ok, false);
  assert.equal(v.unknown, false);
  assert.ok(v.text.startsWith(INSTANCE_START_FAIL_LEAD), v.text);
  assert.ok(v.text.includes("사유: API 키가 올바르지 않습니다"), v.text);
});

test("사유가 없거나 빈 문자열이면 ⟪지어내지 않는다⟫", () => {
  for (const res of [
    { status: "error" },
    { status: "error", reason: "   " },
    { status: "error", reason: 7 },
    { status: "error", reason: null },
  ]) {
    assert.ok(!instanceStartVerdict(res).text.includes("사유:"), JSON.stringify(res));
  }
});

test("모르는 응답·빈 응답을 ⟪성공으로 읽지 않는다⟫(§178)", () => {
  for (const res of [null, undefined, {}, { status: "" }, { status: 7 }]) {
    const v = instanceStartVerdict(res);
    assert.equal(v.running, false, JSON.stringify(res));
    assert.equal(v.ok, false);
    assert.equal(v.unknown, true);
    assert.equal(v.text, "시작 결과를 알 수 없습니다.");
  }
  // 서버가 아는 낱말을 보냈지만 이 한 벌이 모르는 갈래 — 그 낱말을 적어 둔다.
  const locked = instanceStartVerdict({ status: "account_locked" });
  assert.equal(locked.unknown, true);
  assert.equal(locked.text, "시작 결과를 알 수 없습니다(서버 응답: account_locked).");
});

// ── ⑵ 쪽지 ────────────────────────────────────────────────────────────────
test("★켜졌어도 쪽지가 붙으면 초록이 아니다 — 둘 다 옮기고 인증이 앞선다★", () => {
  const v = instanceStartVerdict({
    status: "started",
    auth_note: "증권사 인증 확인에 실패했습니다.",
    market_note: "지금은 장이 닫혀 곧 중지됩니다.",
  });
  assert.equal(v.running, true, "켠 것은 켰다");
  assert.equal(v.ok, false, "초록으로 적으면 사실보다 넓게 말한다");
  assert.equal(
    v.text,
    "인스턴스를 시작했습니다. 증권사 인증 확인에 실패했습니다. 지금은 장이 닫혀 곧 중지됩니다.",
  );
});

test("쪽지가 하나뿐이거나 빈칸이면 그 하나만 적는다", () => {
  assert.equal(
    instanceStartVerdict({ status: "started", market_note: "장이 닫혔습니다." }).text,
    "인스턴스를 시작했습니다. 장이 닫혔습니다.",
  );
  assert.equal(
    instanceStartVerdict({ status: "started", auth_note: "   ", market_note: null }).text,
    "인스턴스를 시작했습니다.",
  );
});

// ── ⑶ PC 글자 대조 (사본이 아니라 ★못질★) ───────────────────────────────
test("★네 문장이 PC 소스와 한 글자도 같다★", () => {
  for (const s of [
    "인스턴스를 시작했습니다.",
    "이미 가동 중인 인스턴스입니다.",
    "시작 결과를 알 수 없습니다.",
    "시작하지 못했습니다",
    "증권사/거래소에 연결되지 않아 매매가 시작되지 않았습니다.",
    "API 키·시크릿·계좌번호와 거래소 IP 허용 설정을 확인해 주세요.",
  ]) {
    assert.ok(PC_LIB.includes(s), `PC 에 없는 글자를 웹이 새로 지었다: ${s}`);
  }
  assert.ok(PC_LIB.includes(`'${INSTANCE_START_FAIL_LEAD}'`), "머리 글자가 PC 와 달라졌다");
  // 실패 전문 전체가 PC 와 같은 꼴인가 — 조각을 이어 붙인 결과로 센다.
  const v = instanceStartVerdict({ status: "error" });
  assert.equal(
    v.text,
    "시작하지 못했습니다 — 증권사/거래소에 연결되지 않아 매매가 시작되지 않았습니다." +
      " API 키·시크릿·계좌번호와 거래소 IP 허용 설정을 확인해 주세요.",
  );
});

// ── ⑷ 백엔드 대조 ─────────────────────────────────────────────────────────
test("★라우트가 아직 ⟪실패를 HTTP 200 본문⟫ 으로 낸다★ — 이 한 벌이 필요한 까닭", () => {
  const i = ROUTE.indexOf('@router.post("/{instance_id}/start"');
  assert.ok(i > 0, "시작 라우트가 있어야 한다");
  const block = ROUTE.slice(i, i + 700);
  assert.match(block, /result = await instance_manager\.start_instance\(/);
  // 400 은 `ValueError` 갈래뿐이고, 그 밖의 결과는 그대로 200 으로 나간다.
  assert.match(block, /return result/);
});

// ── ⑸ 배선 ────────────────────────────────────────────────────────────────
test("패널이 본문을 읽어 한 벌에 넘기고, 그 글자를 줄 아래에 편다", () => {
  const code = codeOnly(PANEL);
  assert.match(PANEL, /import \{ instanceStartVerdict \} from "@\/lib\/instanceStartResult"/);
  assert.match(code, /await res\.json\(\)/, "본문을 읽어야 한다");
  assert.match(code, /instanceStartVerdict\(/);
  assert.match(code, /\{startNote\.text\}/, "글자가 화면에 서야 한다");
  assert.match(code, /startNote\.id === inst\.id/, "그 줄에 적어야 한다");
  // ★화면이 문장을 짓지 않는다★ 한 벌이 내는 글자 말고 손박음 문장이 없어야 한다.
  assert.ok(
    !code.includes("시작했습니다") && !code.includes("시작하지 못했습니다"),
    "패널이 제 문장을 지으면 두 벌이 되어 한쪽이 낡는다",
  );
});

test("★성공만 한 회에는 0픽셀★ — `ok` 인 회는 쪽지를 세우지 않는다", () => {
  const code = codeOnly(PANEL);
  assert.match(code, /if \(!verdict\.ok\) setStartNote\(/);
});

// ── ⑹ 지어내지 않음 ──────────────────────────────────────────────────────
test("★재조회가 실패한 회에 ⟪실행중⟫ 을 지어내지 않는다★", () => {
  const code = codeOnly(PANEL);
  // 종전: `status: action === "start" ? "running" : "paused"` — 언제나 'running' 을 적었다.
  assert.ok(
    !/action === "start" \? "running"/.test(code),
    "서버가 「안 켜졌다」 고 답한 계좌까지 초록으로 세우던 갈래가 남아 있다",
  );
  assert.match(code, /if \(startRunning\)/, "한 벌의 판정으로만 'running' 을 적어야 한다");
});

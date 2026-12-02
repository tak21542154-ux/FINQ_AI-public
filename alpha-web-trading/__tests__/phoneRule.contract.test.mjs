/**
 * phoneRule.contract.test.mjs — 화면의 전화번호 규칙이 서버와 «같은 답» 을 내는가.
 *
 * 실행: node --test __tests__/phoneRule.contract.test.mjs   (tsconfig include 밖이다)
 * Node 24 가 .ts 의 타입만 걷어내고 그대로 불러온다.
 *
 * ★이 테스트가 지키는 것★ 규칙을 두 곳에 적었다는 사실 자체다. 서버가 문구나
 * 정규식을 바꾸면 화면이 조용히 다른 말을 하게 되므로, 두 파일을 읽어 견준다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  PHONE_RE,
  PHONE_FORMAT_NOTICE,
  PHONE_NON_MOBILE_NOTICE,
  phoneOk,
  phoneFieldNotice,
} from "../src/lib/phoneRule.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const GUARD_PY = join(HERE, "..", "..", "alpha-backend", "app", "services", "lead_spam_guard.py");
const FORM_TSX = join(HERE, "..", "src", "components", "FreeTrialForm.tsx");

const guardSrc = readFileSync(GUARD_PY, "utf-8");
const formSrc = readFileSync(FORM_TSX, "utf-8");

// ── 서버와 한 벌인가 ──────────────────────────────────────────────────────
test("정규식이 서버 PHONE_RE 와 글자까지 같다", () => {
  const m = guardSrc.match(/^PHONE_RE = re\.compile\(r"(.+)"\)$/m);
  assert.ok(m, "lead_spam_guard.py 에서 PHONE_RE 를 찾지 못했다");
  assert.equal(PHONE_RE.source, m[1]);
});

test("안내 문장이 서버 422 detail 을 그대로 쪼갠 것이다", () => {
  const body = guardSrc.slice(guardSrc.indexOf("def enforce_phone"));
  const detail = body.slice(body.indexOf("detail=("), body.indexOf("\n        ),"));
  const joined = [...detail.matchAll(/"([^"]*)"/g)].map((x) => x[1]).join("");
  assert.ok(joined.length > 0, "서버 detail 문자열을 뽑지 못했다");
  assert.equal(joined, `${PHONE_FORMAT_NOTICE} ${PHONE_NON_MOBILE_NOTICE}`);
});

// ── 판정 ──────────────────────────────────────────────────────────────────
test("서버가 받는 번호만 통과한다", () => {
  assert.equal(phoneOk("010-1234-5678"), true);
  assert.equal(phoneOk("  010-1234-5678  "), true, "앞뒤 공백은 서버도 턴다");
  // 종전에 [신청] 이 열렸다가 서버가 422 를 내던 바로 그 값
  assert.equal(phoneOk("010-1234-567"), false);
  assert.equal(phoneOk("010-123-4567"), false);
  assert.equal(phoneOk("01012345678"), false, "서버는 하이픈을 요구한다");
  assert.equal(phoneOk("011-1234-5678"), false);
  assert.equal(phoneOk(""), false);
});

// ── 안내 한 줄 ────────────────────────────────────────────────────────────
test("맞는 번호·빈 칸·치는 중에는 아무 말도 하지 않는다", () => {
  assert.equal(phoneFieldNotice("010-1234-5678"), null);
  assert.equal(phoneFieldNotice(""), null);
  assert.equal(phoneFieldNotice("01"), null, "010 인지 아직 가를 수 없다");
  assert.equal(phoneFieldNotice("010"), null);
  assert.equal(phoneFieldNotice("010-123"), null);
  assert.equal(phoneFieldNotice("010-1234-5"), null, "9자리 — 덜 친 것이다");
});

test("10자리에서 알려 준다 — 다 채우고 누른 뒤가 아니라", () => {
  assert.equal(phoneFieldNotice("010-1234-567"), PHONE_FORMAT_NOTICE);
});

test("010 이 아니면 빠져나갈 길을 함께 적는다(§178)", () => {
  const notice = phoneFieldNotice("02-1234-5678");
  assert.equal(notice, `${PHONE_FORMAT_NOTICE} ${PHONE_NON_MOBILE_NOTICE}`);
  assert.ok(notice.includes("고객센터로 문의"));
  assert.ok(!notice.includes("1833-2018"), "옛 대표번호가 남아 있다(2026-10-18 치웠다)");
  assert.equal(phoneFieldNotice("011-1234-5678"), `${PHONE_FORMAT_NOTICE} ${PHONE_NON_MOBILE_NOTICE}`);
});

test("길어도 이어 붙이거나 지어내지 않는다", () => {
  // formatPhone 이 11자리로 자르지만, 붙여넣기 등으로 들어온 값도 판정은 같다
  assert.equal(phoneOk("010-1234-56789"), false);
  assert.equal(phoneFieldNotice("010-1234-56789"), PHONE_FORMAT_NOTICE);
});

// ── 배선 — 화면이 실제로 이 규칙을 쓰는가 ────────────────────────────────
test("폼의 느슨한 옛 검사가 사라졌다", () => {
  assert.ok(
    !/phone\.replace\(\/-\/g, ""\)\.length >= 10/.test(formSrc),
    "「하이픈 뺀 자릿수 ≥ 10」이 아직 남아 있다"
  );
});

test("폼이 phoneOk 로 [신청] 을 열고 phoneFieldNotice 를 그린다", () => {
  assert.ok(/from "@\/lib\/phoneRule"/.test(formSrc));
  assert.ok(/phoneOk\(phone\)/.test(formSrc), "isValid 가 서버와 같은 규칙을 본다");
  assert.ok(/phoneFieldNotice\(phone\)/.test(formSrc));
  assert.ok(/\{phoneNotice && \(/.test(formSrc), "안내를 화면에 그리는 자리가 없다");
});

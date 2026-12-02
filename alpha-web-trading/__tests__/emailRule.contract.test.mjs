/**
 * emailRule.contract.test.mjs — 화면의 이메일 규칙이 서버와 «같은 답» 을 내는가.
 *
 * 실행: node --test __tests__/emailRule.contract.test.mjs   (tsconfig include 밖이다)
 * Node 24 가 .ts 의 타입만 걷어내고 그대로 불러온다.
 * (★디렉터리 모드 `node --test __tests__/` 는 이 저장소에서 원래 깨져 있다 —
 *  BACKLOG `ᵈʳᵛ-ⁿᵒᵈᵉᵈⁱʳᵗᵉˢᵗ`. 파일을 하나씩 주면 초록이다.)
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
  EMAIL_RE,
  EMAIL_MAX_LEN,
  EMAIL_FORMAT_NOTICE,
  EMAIL_TOO_LONG_NOTICE,
  EMAIL_WHY_NOTICE,
  emailOk,
  emailBlank,
  emailFieldNotice,
} from "../src/lib/emailRule.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const GUARD_PY = join(HERE, "..", "..", "alpha-backend", "app", "services", "lead_spam_guard.py");
const FORM_TSX = join(HERE, "..", "src", "components", "FreeTrialForm.tsx");

const guardSrc = readFileSync(GUARD_PY, "utf-8");
const formSrc = readFileSync(FORM_TSX, "utf-8");

// ── 서버와 한 벌인가 ──────────────────────────────────────────────────────
test("정규식이 서버 EMAIL_RE 와 글자까지 같다", () => {
  const block = guardSrc.slice(
    guardSrc.indexOf("EMAIL_RE = re.compile("),
    guardSrc.indexOf("EMAIL_FORMAT_NOTICE"),
  );
  assert.ok(block.includes("re.compile("), "lead_spam_guard.py 에서 EMAIL_RE 를 찾지 못했다");
  const joined = [...block.matchAll(/r"([^"]*)"/g)].map((x) => x[1]).join("");
  assert.ok(joined.length > 0, "서버 EMAIL_RE 조각을 뽑지 못했다");
  // 파이썬 소스의 `\\s` 는 실제 정규식에서 `\s` 다 — 이 파일이 heredoc 로 쓰였는지와
  // 무관하게 «같은 정규식인가» 만 본다.
  assert.equal(EMAIL_RE.source, joined.replace(/\\\\/g, "\\"));
});

test("자릿수 상한이 서버 EMAIL_MAX_LEN 과 같다", () => {
  const m = guardSrc.match(/^EMAIL_MAX_LEN = (\d+)$/m);
  assert.ok(m, "lead_spam_guard.py 에서 EMAIL_MAX_LEN 을 찾지 못했다");
  assert.equal(EMAIL_MAX_LEN, Number(m[1]));
});

test("자릿수 상한이 User.email 컬럼(String(100))을 넘지 않는다", () => {
  // 넘으면 저장 단계에서 DB 가 터져 고객은 「서버 오류」 만 본다.
  assert.ok(EMAIL_MAX_LEN <= 100);
});

test("안내 문장 세 줄이 서버 상수와 글자까지 같다", () => {
  const pick = (name) => {
    // 괄호로 줄을 나눠 적은 상수도 같이 집는다. 줄끝은 CRLF 다(이 저장소 전부).
    const m = guardSrc.match(new RegExp(`^${name} = \\(?\\s*"([^"]*)"`, "m"));
    assert.ok(m, `lead_spam_guard.py 에서 ${name} 을 찾지 못했다`);
    return m[1];
  };
  assert.equal(EMAIL_FORMAT_NOTICE, pick("EMAIL_FORMAT_NOTICE"));
  assert.equal(EMAIL_WHY_NOTICE, pick("EMAIL_WHY_NOTICE"));
  // TOO_LONG 은 서버가 f-string 으로 짓는다 — 자릿수를 끼운 결과가 같아야 한다.
  const m = guardSrc.match(/^EMAIL_TOO_LONG_NOTICE = f"([^"]*)"$/m);
  assert.ok(m, "lead_spam_guard.py 에서 EMAIL_TOO_LONG_NOTICE 를 찾지 못했다");
  assert.equal(EMAIL_TOO_LONG_NOTICE, m[1].replace("{EMAIL_MAX_LEN}", String(EMAIL_MAX_LEN)));
});

// ── 판정이 옳은가 ─────────────────────────────────────────────────────────
test("멀쩡한 주소는 통과한다", () => {
  for (const v of [
    "hong@gmail.com",
    "Hong@Example.co.kr",
    "a@b.io",
    "hong.gil.dong+finq@naver.com",
    "hong_123@my-domain.example.com",
    "  hong@gmail.com  ", // 앞뒤 공백은 서버가 턴다
  ]) {
    assert.equal(emailOk(v), true, `막히면 안 되는 주소: ${v}`);
  }
});

test("★닿지 않는 글자를 막는다 — 종전에는 이것들이 그대로 계정 이메일이 됐다★", () => {
  for (const v of [
    "hong.gmail.com", // @ 를 빠뜨림
    "hong@", // 도메인 없음
    "hong@gmail", // 점이 없음
    "@gmail.com", // 로컬부 없음
    "hong @gmail.com", // 공백
    "hong@gmail..com",
    "hong@-gmail.com",
    "hong@gmail.c", // TLD 한 글자
    "hong@@gmail.com",
  ]) {
    assert.equal(emailOk(v), false, `막혀야 하는 글자: ${v}`);
  }
});

test("100자를 넘으면 막는다 (DB 컬럼이 100자다)", () => {
  const long = "x".repeat(EMAIL_MAX_LEN - 7) + "@ab.com"; // 딱 EMAIL_MAX_LEN
  assert.equal(long.length, EMAIL_MAX_LEN);
  assert.equal(emailOk(long), true);
  assert.equal(emailOk("x" + long), false);
});

test("★비워 두는 길은 종전 그대로 열려 있다 — 선택 칸이다★", () => {
  assert.equal(emailOk(""), true);
  assert.equal(emailOk("   "), true); // 공백만 친 회도 «안 적은 것»
  assert.equal(emailBlank(""), true);
  assert.equal(emailBlank("   "), true);
  assert.equal(emailBlank("hong@gmail.com"), false);
});

// ── 화면이 말을 하는가 ────────────────────────────────────────────────────
test("★잠긴 단추와 적힌 이유가 항상 짝이다★", () => {
  // 통과 못 하는 값이면 반드시 이유가 적힌다 — 말 없이 잠기는 회가 0건이어야 한다.
  for (const v of ["hong.gmail.com", "hong@", "hong@gmail", "h", "x".repeat(200)]) {
    if (!emailOk(v)) {
      assert.ok(emailFieldNotice(v), `말 없이 잠긴다: ${v}`);
    }
  }
});

test("통과하는 값·빈 칸에는 아무 말도 하지 않는다", () => {
  assert.equal(emailFieldNotice(""), null);
  assert.equal(emailFieldNotice("   "), null);
  assert.equal(emailFieldNotice("hong@gmail.com"), null);
});

test("말이 두 문장이다 — 형식과 «이 칸이 무엇에 쓰이는가»", () => {
  assert.equal(
    emailFieldNotice("hong@gmail"),
    `${EMAIL_FORMAT_NOTICE} ${EMAIL_WHY_NOTICE}`,
  );
  assert.equal(
    emailFieldNotice("x".repeat(200) + "@a.com"),
    `${EMAIL_TOO_LONG_NOTICE} ${EMAIL_WHY_NOTICE}`,
  );
});

// ── 폼이 실제로 이 규칙에 물려 있는가 ─────────────────────────────────────
test("FreeTrialForm 이 emailOk 로 [신청] 을 잠근다", () => {
  assert.ok(formSrc.includes('from "@/lib/emailRule"'), "emailRule 을 안 쓴다");
  assert.ok(/isValid =[\s\S]{0,400}?emailOk\(email\)/.test(formSrc), "isValid 에 emailOk 가 없다");
});

test("FreeTrialForm 이 이메일 칸 아래에 이유를 그린다", () => {
  assert.ok(formSrc.includes("emailFieldNotice(email)"));
  assert.ok(formSrc.includes("{emailNotice}"));
});

test("★폼에 <form> 이 없다 — 그래서 브라우저 검사에 기댈 수 없다(이 규칙의 근거)★", () => {
  // 이 사실이 바뀌면(<form> 을 넣으면) 위 규칙의 근거 설명을 다시 읽어야 한다.
  // ★주석에 적힌 `<form>` 글자에 걸리지 않게 «닫는 태그» 로 센다★
  assert.equal(formSrc.includes("</form>"), false);
  assert.ok(formSrc.includes('type="email"')); // 있는데 한 번도 안 돌던 그 칸
});

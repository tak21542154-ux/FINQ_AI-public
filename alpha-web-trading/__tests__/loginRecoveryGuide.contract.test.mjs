/**
 * loginRecoveryGuide.contract.test.mjs — 로그인 화면의 두 손잡이가 **정말로 대답하는가**,
 * 그리고 **없는 것을 가리키지 않는가**.
 *
 * 실행: node --test __tests__/loginRecoveryGuide.contract.test.mjs   (tsconfig include 밖이다)
 * Node 24 가 .ts 의 타입만 걷어내고 그대로 불러온다.
 *
 * ★이 시험이 지키는 것★
 *   ⑴ 「아이디 찾기」·「비밀번호 찾기」가 다시 죽은 `href="#"` 로 돌아가지 않는 것.
 *   ⑵ 고객센터 번호가 **제품 한 벌**(백엔드 상수)과 같은 것 — 그리고 자리표시자
 *      `1588-0000` 이 이 앱 어디에도 다시 안 생기는 것.
 *   ⑶ 이 앱에 **없는 손잡이**(소셜 로그인)를 문구가 가리키지 않는 것.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  SUPPORT_PHONE,
  RECOVERY_CONSULT_URL,
  RECOVERY_TALK_URL,
  loginRecoveryGuide,
} from "../src/lib/loginRecoveryGuide.ts";
import { LOGIN_ID_LABEL } from "../src/lib/loginIdInput.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const LOGIN_TSX = join(HERE, "..", "src", "components", "LoginScreen.tsx");
const STATUSBAR_TSX = join(HERE, "..", "src", "components", "StatusBar.tsx");
const APP_TSX = join(HERE, "..", "src", "App.tsx");
const INSTANCE_PY = join(
  HERE, "..", "..", "alpha-backend", "app", "services", "instance_manager.py",
);

const loginSrc = readFileSync(LOGIN_TSX, "utf-8");
const statusSrc = readFileSync(STATUSBAR_TSX, "utf-8");
const appSrc = readFileSync(APP_TSX, "utf-8");
const instanceSrc = readFileSync(INSTANCE_PY, "utf-8");

const ID = loginRecoveryGuide("id");
const PW = loginRecoveryGuide("password");

// ── ⑴ 두 손잡이가 대답한다 ───────────────────────────────────────────────
test("「아이디 찾기」가 안내를 연다", () => {
  assert.match(loginSrc, /setRecovery\("id"\)/);
});

test("「비밀번호 찾기」가 안내를 연다", () => {
  assert.match(loginSrc, /setRecovery\("password"\)/);
});

test("두 손잡이 모두 기본 이동을 막는다 — `#` 이 화면을 튕기지 않는다", () => {
  const block = loginSrc.slice(loginSrc.indexOf("{/* 하단 링크 */}"));
  const foot = block.slice(0, block.indexOf("{/* 버전 */}"));
  // 화살표 함수의 `=>` 때문에 여는 태그를 정규식으로 잘라낼 수 없다 — 개수로 센다.
  const anchors = (foot.match(/<a[\s>]/g) ?? []).length;
  const guards = (foot.match(/e\.preventDefault\(\)/g) ?? []).length;
  assert.equal(anchors, 3, "하단 링크는 셋이다(아이디·비밀번호·무료체험)");
  assert.equal(guards, 3, '기본 이동(href="#")을 안 막는 링크가 남아 있다');
});

test("화면이 문구를 직접 만들지 않는다 — 안내 한 벌만 그린다", () => {
  assert.match(loginSrc, /loginRecoveryGuide\(kind\)/);
  for (const line of [...ID.lines, ...PW.lines, ID.title, PW.title]) {
    assert.ok(
      !loginSrc.includes(line),
      `문구가 화면에 베껴져 있다(두 곳이 갈린다): ${line.slice(0, 24)}…`,
    );
  }
});

// ── ⑵ 번호가 제품 한 벌이다 ──────────────────────────────────────────────
test("고객센터 번호가 백엔드 상수와 글자까지 같다", () => {
  const m = instanceSrc.match(/^SUPPORT_PHONE = "(.+)"$/m);
  assert.ok(m, "instance_manager.py 에서 SUPPORT_PHONE 을 찾지 못했다");
  assert.equal(SUPPORT_PHONE, m[1]);
});

test("자리표시자 `1588-0000` 이 이 앱 소스에 0곳이다", () => {
  for (const [name, src] of [
    ["StatusBar.tsx", statusSrc],
    ["LoginScreen.tsx", loginSrc],
    ["App.tsx", appSrc],
  ]) {
    assert.ok(!src.includes("1588-0000"), `${name} 에 없는 번호가 남아 있다`);
  }
});

test("StatusBar 가 번호를 직접 적지 않고 상수를 쓴다", () => {
  assert.match(statusSrc, /\{SUPPORT_PHONE\}/);
  assert.ok(
    !statusSrc.includes(SUPPORT_PHONE),
    "번호가 StatusBar 에 또 하드코딩돼 있다",
  );
});

test("전화 손잡이가 그 번호 그대로다", () => {
  assert.equal(ID.telHref, `tel:${SUPPORT_PHONE}`);
  assert.equal(PW.telHref, `tel:${SUPPORT_PHONE}`);
  assert.equal(ID.phoneText, `고객센터 ${SUPPORT_PHONE}`);
});

// ── ⑶ 없는 것을 가리키지 않는다(§178 · `ᵈʳᵛ-n` 규약) ────────────────────
test("이 앱에 없는 소셜 로그인을 문구가 가리키지 않는다", () => {
  for (const line of [...ID.lines, ...PW.lines, ID.title, PW.title]) {
    assert.doesNotMatch(line, /카카오|소셜|Google|구글/, `없는 손잡이를 가리킨다: ${line}`);
  }
});

// ── ⑷ «되던 일을 안 된다고» 말하지 않는다(2026-10-01 · 조각 `ᵈʳᵛ-ʳᶜᵛᵉᵐᵃⁱˡ`) ────
// ★앞 시험을 지우지 않고 뒤집었다★ 이 자리는 2026-09-25 에 「로그인은 이메일이
// 아니라 아이디로만 됩니다 — 이메일 주소로는 들어오실 수 없습니다.」 라고 적고
// 있었다. 그 뒤 `eff8c4297`(서버)·`25a875046`(이 앱의 이름표)이 그것을 **뒤집었고**
// 안내만 옛말로 남아 있었다. 되돌아가는 날 여기서 걸린다.
test("아이디를 잊은 고객에게 «이메일로 들어오실 수 있습니다» 를 맨 먼저 말한다", () => {
  assert.match(ID.lines[0], /이메일/);
  assert.match(ID.lines[0], /로그인하실 수 있습니다/);
});

test("이제는 거짓인 옛 문장이 두 갈래 어디에도 없다", () => {
  for (const line of [...ID.lines, ...PW.lines, ID.title, PW.title]) {
    assert.doesNotMatch(
      line,
      /이메일 주소로는 들어오실 수 없습니다|이메일이 아니라 아이디로만/,
      `서버가 이미 받는 것을 «안 된다» 고 말한다: ${line}`,
    );
    assert.doesNotMatch(
      line,
      /아이디를 모르시면 그 길도 막힙니다/,
      `재설정도 이메일을 받는다(da233ea78) — 막히지 않는다: ${line}`,
    );
  }
});

test("안내가 칸에 실제로 그려진 이름표로 가리킨다 — 없는 칸을 찾게 하지 않는다", () => {
  // 로그인 화면이 그리는 그 글자(`LoginScreen.tsx:164`)와 **같은 상수**를 쓴다.
  assert.equal(LOGIN_ID_LABEL, "아이디 또는 이메일");
  assert.ok(
    ID.lines.some((l) => l.includes(`「${LOGIN_ID_LABEL}」`)),
    "아이디 갈래가 로그인 칸의 이름표를 그대로 가리키지 않는다",
  );
  assert.ok(
    PW.lines.some((l) => l.includes(`「${LOGIN_ID_LABEL}」`)),
    "비밀번호 갈래가 재설정 칸이 받는 것을 그대로 적지 않는다",
  );
});

test("환영 안내에 아이디가 있다고 약속하지 않는다 — 운영에서 본 적이 0회다", () => {
  const idText = ID.lines.join(" ");
  assert.match(idText, /확인해 주세요/);
  assert.ok(
    !/적혀 있습니다\./.test(idText),
    "단정하는 문장이 생겼다 — 「확인해 보세요」로 적는다",
  );
});

test("톡톡 주소가 이 앱이 이미 쓰는 그 주소다 — 새 주소를 짓지 않았다", () => {
  assert.ok(appSrc.includes(RECOVERY_TALK_URL), "App.tsx 의 톡톡 주소와 다르다");
});

test("상담 주소는 계정 문의 칩(`cat=other`)이다", () => {
  assert.match(RECOVERY_CONSULT_URL, /consult\.php\?cat=other$/);
});

// ── 두 갈래가 서로 다른 말을 한다 ────────────────────────────────────────
test("아이디 갈래와 비밀번호 갈래가 다른 것을 말한다", () => {
  assert.notEqual(ID.title, PW.title);
  assert.equal(ID.heading, "아이디 찾기");
  assert.equal(PW.heading, "비밀번호 찾기");
});

test("비밀번호 갈래는 폰 앱의 실재하는 길을 가리킨다", () => {
  assert.match(PW.lines.join(" "), /비밀번호 찾기/);
  assert.match(PW.lines.join(" "), /휴대폰 본인확인/);
});

test("두 갈래 모두 창구 셋(상담·톡톡·전화)이 있다", () => {
  for (const g of [ID, PW]) {
    assert.ok(g.cta.url.startsWith("https://"));
    assert.ok(g.talk.url.startsWith("https://"));
    assert.ok(g.telHref.startsWith("tel:"));
    assert.ok(g.lines.length >= 2);
  }
});

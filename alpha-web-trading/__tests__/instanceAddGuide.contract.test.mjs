/**
 * instanceAddGuide.contract.test.mjs — 웹 「새 인스턴스 추가」 창이 ★가짜 성공 화면이
 * 아니다★ 는 계약(§178), 그리고 그 창이 짚는 자리가 ★PC·폰에 실재한다★ 는 계약.
 *
 * 실행: node --test "__tests__/instanceAddGuide.contract.test.mjs"
 *
 * ★종전 결함(2026-10-17 에 소스로 셌다)★ 그 창은 증권사 `<select>` 하나와 `<input>`
 *  셋을 세워 두고 [추가] 가 `setShowAddModal(false)` **하나**였다 — [취소] 와 글자만
 *  다른 같은 동작이다. 웹 `src/` 전체에 `POST /api/instances` 가 ★0건★ 이라 고객이
 *  칸을 다 채우고 눌러도 ⟪창만 닫히고⟫ 목록에 한 줄도 늘지 않았고, 실패 메시지도
 *  0글자였다.
 *
 * ★무엇을 지키는가★
 *  ⑴ 그 창에 ⟪무언가를 적어 넣는 칸⟫ 이 0개다 — 보낼 길이 없으면 칸도 없어야 한다.
 *  ⑵ ⟪만든다⟫ 고 읽히는 단추가 0개이고, 단추는 하나다.
 *  ⑶ 짚는 자리가 ★PC·폰의 그 상수와 글자까지 같다★(두 기기 소스를 읽어 견준다).
 *  ⑷ 그 자리가 ⟪정말 계좌를 만드는 길⟫ 이다 — PC·폰 소스에서 그 호출을 센다.
 *  ⑸ 화면이 글자를 갖지 않고 한 벌을 부른다(손박음 0건).
 *  ⑹ 웹에 `POST /api/instances` 가 0건이다 — 서는 날 ★빨강★(안내를 다시 읽게 한다).
 *  ⑺ 컴플라이언스 — 이 자리 글자에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  instanceAddGuide,
  INSTANCE_ADD_OPEN_BUTTON_LABEL,
  INSTANCE_ADD_WHERE_DESKTOP,
  INSTANCE_ADD_WHERE_MOBILE,
} from "../src/lib/instanceAddGuide.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const LIST = read("src", "components", "MultiInstancePanel.tsx");
const PC_GUIDE = read("..", "alpha-desktop", "src", "lib", "instanceStartGuide.ts");
const MOBILE_GUIDE = read("..", "alpha-mobile", "src", "lib", "instanceStartGuide.ts");
const MOBILE_SCHED = read("..", "alpha-mobile", "src", "lib", "scheduledResumeGuide.ts");
const PC_ADD_MODAL = read("..", "alpha-desktop", "src", "components", "modals", "InstanceAddModal.tsx");
const PC_DASHBOARD = read("..", "alpha-desktop", "src", "components", "trading", "UnifiedDashboard.tsx");
const MOBILE_SYSTEM = read("..", "alpha-mobile", "app", "(tabs)", "system.tsx");
const MOBILE_ADD = read("..", "alpha-mobile", "app", "instance-add.tsx");

/** `export const NAME = '값'` 한 줄에서 값을 읽어 온다(따옴표 두 꼴 다). */
function constOf(src, name) {
  const m = src.match(new RegExp("export const " + name + "\\s*=\\s*['\"]([^'\"]+)['\"]"));
  assert.ok(m, "`" + name + "` 을 못 찾았다 — 상수가 옮겨졌다면 이 시험부터 고쳐라");
  return m[1];
}

/** 주석을 뺀 코드(주석에는 ⟪종전에 이랬다⟫ 는 기록이 남아 거짓 양성이 난다). */
const codeOf = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

/** 「새 인스턴스 추가」 창 묶음 — 코드에서 그 창의 조건부 뒤쪽만 떼어 온다. */
function addModalCode() {
  const code = codeOf(LIST);
  const at = code.indexOf("{showAddModal && (");
  assert.ok(at >= 0, "그 창의 조건부를 못 찾았다");
  return code.slice(at);
}

// ─────────────────────────────────────────────────────────────────────────────
// ⑴ 적어 넣는 칸이 0개다 — 보낼 길이 없으면 칸도 없다
// ─────────────────────────────────────────────────────────────────────────────

test("그 창에 고객이 적어 넣는 칸이 0개다(종전에는 `<select>`1 + `<input>`3 이었다)", () => {
  const add = addModalCode();
  assert.equal(/<select/.test(add), false, "증권사 고르는 열이 다시 섰다 — 보낼 길이 없다");
  assert.equal(/<input/.test(add), false, "적어 넣는 칸이 다시 섰다 — 보낼 길이 없다");
  assert.equal(/<option/.test(add), false, "손박은 증권사 이름이 다시 섰다");
  // ★계좌번호 칸은 특히 두지 않는다★ 보내지지도 않는 자리에 고객이 제 계좌번호를
  //   적게 하는 것은 ⟪받아 둘 데도 없는 값⟫ 을 묻는 것이다.
  assert.equal(add.includes("계좌번호"), false, "계좌번호를 묻는 칸이 다시 섰다");
});

// ─────────────────────────────────────────────────────────────────────────────
// ⑵ ⟪만든다⟫ 고 읽히는 단추가 0개이고, 단추는 하나다
// ─────────────────────────────────────────────────────────────────────────────

test("그 창의 단추는 ⟪하나⟫ 이고 ⟪만든다⟫ 고 읽히지 않는다", () => {
  const add = addModalCode();
  const buttons = add.match(/<button/g) ?? [];
  assert.equal(buttons.length, 1, "단추가 " + buttons.length + "개다 — 고를 것이 없으면 하나다");
  assert.equal(add.includes(">추가<"), false, "[추가] 가 다시 섰다 — 아무것도 만들지 않는다");
  assert.equal(add.includes(">취소<"), false, "[취소] 가 남았다 — 고를 것이 없으면 둘을 두지 않는다");
  assert.equal(instanceAddGuide().confirmLabel, "확인");
});

test("창을 여는 단추의 글자는 한 벌에서 난다(두 자리가 갈라지지 않는다)", () => {
  assert.ok(
    LIST.includes("{INSTANCE_ADD_OPEN_BUTTON_LABEL}"),
    "단추가 그 한 벌을 그리지 않는다",
  );
  assert.equal(INSTANCE_ADD_OPEN_BUTTON_LABEL, "새 인스턴스 추가");
});

// ─────────────────────────────────────────────────────────────────────────────
// ⑶ 짚는 자리가 PC·폰의 그 상수와 ⟪글자까지⟫ 같다
// ─────────────────────────────────────────────────────────────────────────────

test("PC 를 짚는 글자가 PC `INSTANCE_ADD_WHERE` 와 한 글자도 같다", () => {
  const tab = constOf(PC_GUIDE, "DASHBOARD_MAIN_TAB_LABEL");
  const panel = constOf(PC_GUIDE, "PORTFOLIO_PANEL_TITLE");
  const button = constOf(PC_GUIDE, "INSTANCE_ADD_BUTTON_LABEL");
  const expected = "상단 「" + tab + "」 탭 「" + panel + "」의 [" + button + "]";
  assert.equal(
    INSTANCE_ADD_WHERE_DESKTOP, expected,
    "PC 쪽 자리 이름이 바뀌었다 — 웹이 ⟪없는 이름⟫ 을 짚고 있다",
  );
  // PC 가 그 글자를 조립하는 꼴 자체도 바뀌지 않았는지 센다.
  assert.ok(
    PC_GUIDE.includes("상단 「${DASHBOARD_MAIN_TAB_LABEL}」 탭 「${PORTFOLIO_PANEL_TITLE}」의 [${INSTANCE_ADD_BUTTON_LABEL}]"),
    "PC `INSTANCE_ADD_WHERE` 의 조립 꼴이 바뀌었다 — 웹 글자를 다시 견주어라",
  );
});

test("폰을 짚는 글자가 폰 `INSTANCE_ADD_WHERE` 와 한 글자도 같다", () => {
  const tab = constOf(MOBILE_SCHED, "SYSTEM_TAB_LABEL");
  const card = constOf(MOBILE_GUIDE, "INSTANCE_ADD_CARD_TITLE");
  const expected = "「" + tab + "」 탭 › 「" + card + "」";
  assert.equal(
    INSTANCE_ADD_WHERE_MOBILE, expected,
    "폰 쪽 자리 이름이 바뀌었다 — 웹이 ⟪없는 이름⟫ 을 짚고 있다",
  );
  assert.ok(
    MOBILE_GUIDE.includes("`「${SYSTEM_TAB_LABEL}」 탭 › 「${INSTANCE_ADD_CARD_TITLE}」`"),
    "폰 `INSTANCE_ADD_WHERE` 의 조립 꼴이 바뀌었다 — 웹 글자를 다시 견주어라",
  );
});

// ─────────────────────────────────────────────────────────────────────────────
// ⑷ 그 자리가 ⟪정말 계좌를 만드는 길⟫ 이다
// ─────────────────────────────────────────────────────────────────────────────

test("PC 의 그 자리는 실제로 계좌를 만든다(단추 → 결제화면 → 등록 호출)", () => {
  const button = constOf(PC_GUIDE, "INSTANCE_ADD_BUTTON_LABEL");
  assert.ok(
    PC_DASHBOARD.includes(">" + button + "</button>"),
    "PC 통합 대시보드에 그 단추가 0건이다 — 웹이 없는 자리를 짚고 있다",
  );
  assert.ok(PC_ADD_MODAL.includes("createInstance({"), "PC 연동창이 계좌를 만들지 않는다");
});

test("폰의 그 자리는 실제로 계좌를 만든다(카드 → `/instance-add` → 등록 호출)", () => {
  assert.ok(
    MOBILE_SYSTEM.includes("INSTANCE_ADD_CARD_TITLE") && MOBILE_SYSTEM.includes("/instance-add"),
    "폰 「시스템」 탭에 그 카드가 0건이다 — 웹이 없는 자리를 짚고 있다",
  );
  assert.ok(
    /\/api\/instances/.test(MOBILE_ADD),
    "폰 계좌 추가 화면이 등록 라우트를 부르지 않는다",
  );
});

// ─────────────────────────────────────────────────────────────────────────────
// ⑸ 화면이 글자를 갖지 않고 한 벌을 부른다
// ─────────────────────────────────────────────────────────────────────────────

test("창의 글자는 전부 한 벌에서 난다(화면 손박음 0건)", () => {
  const g = instanceAddGuide();
  assert.ok(LIST.includes('from "@/lib/instanceAddGuide"'), "화면이 그 한 벌을 부르지 않는다");
  const add = addModalCode();
  for (const key of ["title", "body", "note", "confirmLabel"]) {
    assert.ok(add.includes("addGuide." + key), "화면이 `" + key + "` 을 그리지 않는다");
  }
  assert.ok(add.includes("addGuide.steps.map"), "기기별 자리를 그리지 않는다");
  // 한 벌의 문장이 화면에 ⟪손으로⟫ 박혀 있지 않다(둘이 갈라지면 또 갈린다).
  for (const text of [g.title, g.note, INSTANCE_ADD_WHERE_DESKTOP, INSTANCE_ADD_WHERE_MOBILE]) {
    assert.equal(codeOf(LIST).includes(text), false, "화면이 그 문장을 손으로 박았다: " + text);
  }
  assert.equal(g.steps.length, 2);
  assert.deepEqual(g.steps.map((s) => s.device), ["PC 앱", "모바일 앱"]);
  assert.equal(g.steps[0].where, INSTANCE_ADD_WHERE_DESKTOP);
  assert.equal(g.steps[1].where, INSTANCE_ADD_WHERE_MOBILE);
});

test("그 전문은 서버를 0회 부른다(순수 한 벌이다)", () => {
  const src = read("src", "lib", "instanceAddGuide.ts");
  for (const p of [/fetch\s*\(/, /authFetch/, /useState/, /Date\s*\.\s*now/]) {
    assert.equal(p.test(src), false, "그 한 벌이 순수하지 않다: " + p);
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// ⑹ 웹에 계좌를 만드는 길이 0건이다 — 서는 날 ★빨강★
// ─────────────────────────────────────────────────────────────────────────────

test("웹 `src/` 전체에 `POST /api/instances` 가 0건이다 — 이 안내의 근거다", () => {
  // 서는 날 이 시험이 빨강이 되어, ⟪안내⟫ 를 ⟪되는 창⟫ 으로 바꾸게 한다.
  const files = [];
  (function walk(dir) {
    for (const e of readdirSync(dir)) {
      const full = join(dir, e);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.(ts|tsx)$/.test(e)) files.push(full);
    }
  })(join(HERE, "..", "src"));
  assert.ok(files.length > 50, "웹 소스를 너무 적게 읽었다: " + files.length);
  const hits = [];
  for (const f of files) {
    const code = codeOf(readFileSync(f, "utf8"));
    // ★계좌를 ⟪만드는⟫ 호출만 센다★ 같은 파일에 `POST /api/instances/{id}/start`
    //   (계좌 ⟪켜기⟫)가 있으므로 ⟪그 끝이 `/api/instances` 인 POST⟫ 하나만 짚는다.
    if (/["`]\/api\/instances["`]\s*,\s*\{[^{}]*method:\s*["']POST["']/.test(code)) hits.push(f);
  }
  assert.deepEqual(hits, [], "계좌를 만드는 길이 웹에 섰다 — 이 안내와 BACKLOG 조각을 다시 세라");
});

// ─────────────────────────────────────────────────────────────────────────────
// ⑺ 컴플라이언스
// ─────────────────────────────────────────────────────────────────────────────

test("이 자리 글자에 금지표현이 0건이다", () => {
  const g = instanceAddGuide();
  const all = [g.title, g.body, g.note, g.confirmLabel, ...g.steps.map((s) => s.device + " " + s.where)].join(" ");
  for (const bad of ["자동매매", "수익보장", "투자자문", "일임", "원금보장"]) {
    assert.equal(all.includes(bad), false, "금지표현이 있다: " + bad);
  }
});

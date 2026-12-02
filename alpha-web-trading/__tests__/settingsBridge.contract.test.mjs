/**
 * settingsBridge.contract.test.mjs — 웹 환경설정이 ⟪PC·폰과 같은 서버 레코드⟫ 를
 * 읽고 쓰는 계약.
 *
 * 실행: node --test __tests__/settingsBridge.contract.test.mjs
 *
 * ★이 테스트가 지키는 것★
 *  ⑴ PC·폰이 적어 둔 `roundSettings`(`{"1차":…}` 객체)를 받아도 ★10개 배열★ 이
 *     나온다 — `[0]` 이 `undefined` 라서 창이 하얗게 죽던 자리를 막는다.
 *  ⑵ 겹치는 여섯 칸의 이름 대응이 ★PC 소스와 한 글자도 다르지 않다★.
 *  ⑶ 웹이 저장하는 본문은 PC 가 읽는 `"N차"` 객체 꼴이다(왕복 무손실).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  roundKey,
  defaultRounds,
  roundsFromServer,
  roundsToServer,
  settingsFromServer,
  settingsLoadFailText,
  settingsSaveFailText,
  settingsToServerPatch,
  WEB_ROUND_COUNT,
} from "../src/lib/settingsBridge.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const PC_SYNC = join(HERE, "..", "..", "alpha-desktop", "src", "lib", "settingsSync.ts");
const MODAL = join(HERE, "..", "src", "components", "SettingsModal.tsx");

/** PC 가 실제로 올리는 모양 그대로. 근거: alpha-desktop settingsSync.ts toServerCommon */
const PC_PAYLOAD = {
  maxBuyTotal: "3000000",
  maxBuyPerStock: "500000",
  defaultBuyRatio: "-3%",
  defaultMultiplier: "2배수",
  consecutiveBuyBlock: true,
  strategyMode: "자동",
  aiMode: "균형",
  recommendLimit: "5",
  alarmSound: "무음",
  defaultRound: "6차",
  holdQtyPct: "70",
  recursiveMode: "사용",
  recursiveMaxCycles: "3",
  holdLineMode: "손절선사용",
  holdLineDone: true,
  roundSettings: {
    "1차": {
      targetPct: "7",
      splitBuyN: "4",
      splitBuyInterval: "30",
      splitSellN: "2",
      splitSellInterval: "15",
      stopLossPct: "5",
    },
  },
};

test("PC 가 적어 둔 roundSettings 객체를 받아도 10개 배열이 나온다 (창이 죽지 않는다)", () => {
  const rounds = roundsFromServer(PC_PAYLOAD.roundSettings);
  assert.equal(rounds.length, WEB_ROUND_COUNT);
  for (let i = 0; i < WEB_ROUND_COUNT; i++) {
    assert.ok(rounds[i], `rounds[${i}] 가 undefined 면 「매도전략」 칸이 렌더에서 터진다`);
    assert.equal(rounds[i].round, i + 1);
    assert.equal(typeof rounds[i].targetPct, "string");
  }
});

test("겹치는 여섯 칸의 이름 대응 — PC 이름으로 들어온 값이 웹 칸에 그대로 선다", () => {
  const r1 = roundsFromServer(PC_PAYLOAD.roundSettings)[0];
  assert.equal(r1.targetPct, "7");
  assert.equal(r1.splitBuyCount, "4");
  assert.equal(r1.splitBuySec, "30");
  assert.equal(r1.splitSellCount, "2");
  assert.equal(r1.splitSellSec, "15");
  assert.equal(r1.stopLossPct, "5");
});

test("PC 가 안 적은 2차~10차는 웹 기본값이 남는다 (빈칸·undefined 가 아니다)", () => {
  const rounds = roundsFromServer(PC_PAYLOAD.roundSettings);
  const d = defaultRounds()[1];
  assert.equal(rounds[1].splitBuyCount, d.splitBuyCount);
  assert.equal(rounds[1].holdLine, d.holdLine);
  assert.equal(rounds[1].complete, false);
});

test("웹이 제 배열을 적어 둔 레코드도 그대로 읽는다 (옛 PUT 이 남긴 레코드)", () => {
  const webShaped = defaultRounds().map((r, i) =>
    i === 0 ? { ...r, targetPct: "9", splitBuyCount: "7" } : r,
  );
  const rounds = roundsFromServer(webShaped);
  assert.equal(rounds[0].targetPct, "9");
  assert.equal(rounds[0].splitBuyCount, "7");
  assert.equal(rounds.length, WEB_ROUND_COUNT);
});

test("꼴이 깨진 값(null·문자열·숫자)에도 10개 배열이 나온다", () => {
  for (const junk of [null, undefined, "x", 3, true]) {
    const rounds = roundsFromServer(junk);
    assert.equal(rounds.length, WEB_ROUND_COUNT);
    assert.ok(rounds[0]);
  }
});

test("웹이 저장하는 roundSettings 는 PC 가 읽는 \"N차\" 객체 꼴이다", () => {
  const body = roundsToServer(defaultRounds());
  assert.equal(roundKey(1), "1차");
  assert.ok(!Array.isArray(body));
  for (let i = 1; i <= WEB_ROUND_COUNT; i++) {
    assert.ok(body[roundKey(i)], `${roundKey(i)} 칸이 없으면 PC·폰이 못 읽는다`);
  }
  assert.deepEqual(Object.keys(body["1차"]).sort(), [
    "complete",
    "holdLine",
    "holdQtyPct",
    "repeatMode",
    "splitBuyInterval",
    "splitBuyN",
    "splitSellInterval",
    "splitSellN",
    "stopLossPct",
    "targetPct",
  ]);
});

test("왕복이 무손실이다 — 웹→서버→웹 에서 열 칸 전부 살아 돌아온다", () => {
  const before = defaultRounds().map((r, i) => ({
    ...r,
    targetPct: String(i + 1),
    stopLossPct: String(i + 2),
    holdQtyPct: "70",
    holdLine: "손절선사용",
    complete: i % 2 === 0,
    repeatMode: "사용",
    splitBuyCount: "4",
    splitBuySec: "30",
    splitSellCount: "2",
    splitSellSec: "15",
  }));
  const after = roundsFromServer(roundsToServer(before));
  assert.deepEqual(after, before);
});

test("settingsFromServer — 서버에 없는 칸은 기본값이 남는다 (undefined 가 아니다)", () => {
  const defaults = { maxBuyTotal: "", theme: "다크", autoSave: true, roundSettings: defaultRounds() };
  const out = settingsFromServer(PC_PAYLOAD, defaults);
  assert.equal(out.maxBuyTotal, "3000000");
  // PC 는 theme·autoSave 를 올리지 않는다 → 웹 기본값이 남아야 한다.
  assert.equal(out.theme, "다크");
  assert.equal(out.autoSave, true);
  assert.equal(out.roundSettings.length, WEB_ROUND_COUNT);
});

test("settingsFromServer — 꼴이 다른 값은 얹지 않는다", () => {
  const defaults = { maxBuyTotal: "", autoSave: true, roundSettings: defaultRounds() };
  const out = settingsFromServer({ maxBuyTotal: 123, autoSave: "예" }, defaults);
  assert.equal(out.maxBuyTotal, "");
  assert.equal(out.autoSave, true);
});

test("PATCH 본문은 이 창이 모르는 칸을 ★0개★ 싣는다 (그래서 서버에서 안 지워진다)", () => {
  const body = settingsToServerPatch({
    maxBuyTotal: "100",
    roundSettings: defaultRounds(),
  });
  for (const pcOnly of [
    "holdLineMode",
    "holdLineDone",
    "recursiveMode",
    "recursiveMaxCycles",
  ]) {
    assert.ok(!(pcOnly in body), `${pcOnly} 가 본문에 있으면 PC 값을 덮어쓴다`);
  }
  assert.equal(body.maxBuyTotal, "100");
  assert.ok(!Array.isArray(body.roundSettings));
});

test("창은 PUT 을 쓰지 않는다 — 전체 교체로 다른 기기 칸을 지우던 길이다", () => {
  const src = readFileSync(MODAL, "utf-8");
  assert.ok(!/method:\s*"PUT"/.test(src), "SettingsModal 이 아직 PUT 을 쓴다");
  assert.ok(/method:\s*"PATCH"/.test(src));
  assert.ok(/settingsToServerPatch\(settings\)/.test(src));
});

test("못 읽은 회에는 [적용] 이 잠긴다", () => {
  const src = readFileSync(MODAL, "utf-8");
  assert.ok(/disabled=\{saving \|\| loading \|\| loadFailed\}/.test(src));
  assert.ok(/setLoadFailed\(true\)/.test(src), "로드 실패를 기억하는 자리가 있어야 한다");
});

test("여섯 칸 이름이 PC 소스와 같다 — PC 가 이름을 바꾸면 이 테스트가 깨진다", () => {
  const pc = readFileSync(PC_SYNC, "utf-8");
  for (const name of [
    "targetPct",
    "splitBuyN",
    "splitBuyInterval",
    "splitSellN",
    "splitSellInterval",
    "stopLossPct",
  ]) {
    assert.ok(
      new RegExp(`r1\.${name}`).test(pc),
      `PC 가 roundSettings["1차"].${name} 를 더 이상 읽지 않는다 — 웹 번역표를 고쳐야 한다`,
    );
  }
  assert.ok(/const ROUND1_KEY = '1차'/.test(pc), "PC 의 열 키가 바뀌었다");
});

/* ──────────────────────────────────────────────────────────────────────
 * ★이 창이 ⟪서버에⟫ 물어보는가★ — 2026-10-15
 *   종전엔 ⑴ 상대주소 `fetch("/api/settings")` 라 Electron(`file://`)·정적호스트에서
 *   API 가 아닌 ⟪제 자신⟫ 에게 갔고 ⑵ 토큰을 이 앱이 쓰지 않는 칸
 *   (`localStorage["token"]` — 앱 전체에서 ★0번 쓰인다★)에서 읽었다.
 *   둘 중 하나만 틀려도 조회는 영원히 실패하고, 실패하면 [적용] 이 잠긴다
 *   ⇒ ★고객은 이 창에서 아무것도 저장할 수 없었다★.
 * ────────────────────────────────────────────────────────────────────── */

test("창은 설정을 authFetch 로 부른다 — 맨 fetch 가 0건이다", () => {
  const src = readFileSync(MODAL, "utf-8");
  assert.match(src, /import \{ authFetch \} from "@\/lib\/auth"/);
  const bare = src.match(/[^h]fetch\(\s*["'`]/g) ?? [];
  assert.equal(bare.length, 0, `맨 fetch 가 남았다: ${JSON.stringify(bare)}`);
  // 조회·저장 두 자리 다 authFetch 다.
  assert.equal((src.match(/authFetch\(SETTINGS_PATH/g) ?? []).length, 2);
});

test("창은 상대주소를 쓰지 않는다 — 주소 한 벌만 적는다", () => {
  const src = readFileSync(MODAL, "utf-8");
  assert.match(src, /const SETTINGS_PATH = "\/api\/settings"/);
  // 상대주소 리터럴이 호출 자리에 직접 박혀 있으면 안 된다.
  assert.equal((src.match(/fetch\(\s*"\/api\/settings"/g) ?? []).length, 0);
});

test("창은 이 앱이 쓰지 않는 토큰 칸을 읽지 않는다", () => {
  const src = readFileSync(MODAL, "utf-8");
  assert.equal(src.includes('localStorage.getItem("token")'), false);
  // Authorization 을 손으로 붙이지 않는다 — authFetch 가 싣는다.
  assert.equal(src.includes("Authorization"), false);
});

test("auth.ts 가 실제로 쓰는 토큰 칸이 alpha_access_token 이다 (위 테스트의 근거)", () => {
  const auth = readFileSync(join(HERE, "..", "src", "lib", "auth.ts"), "utf-8");
  assert.match(auth, /const ACCESS_KEY = "alpha_access_token"/);
});

/* ── 못 읽은 사유를 갈라 적는가 (§178) ── */

test("사유가 갈라진다 — 로그인 끊김·서버 없음·서버 오류·못 닿음이 다른 글자다", () => {
  const texts = [
    settingsLoadFailText(401),
    settingsLoadFailText(403),
    settingsLoadFailText(404),
    settingsLoadFailText(500),
    settingsLoadFailText(null),
  ];
  assert.match(texts[0], /로그인/);
  assert.equal(texts[0], texts[1], "401·403 은 고객이 할 일이 같다");
  assert.match(texts[2], /404/);
  assert.match(texts[3], /HTTP 500/);
  assert.match(texts[4], /닿지 못/);
  // 넷은 서로 다른 문장이어야 한다 (401·403 은 같은 한 칸).
  assert.equal(new Set(texts).size, 4);
});

test("사유 넷 다 ⟪저장을 막았다⟫ 를 말한다 — 고객이 빈칸을 제 설정으로 믿지 않게", () => {
  for (const st of [401, 404, 500, null]) {
    assert.match(settingsLoadFailText(st), /저장을 막았습니다/);
  }
});

test("저장 실패도 사유를 갈라 적는다", () => {
  assert.match(settingsSaveFailText(null), /닿지 못/);
  assert.match(settingsSaveFailText(401), /로그인/);
  assert.match(settingsSaveFailText(500), /HTTP 500/);
  assert.notEqual(settingsSaveFailText(500), settingsSaveFailText(401));
});

test("화면이 그 사유를 그대로 적는다 — 박아 둔 한 문장이 0건이다", () => {
  const src = readFileSync(MODAL, "utf-8");
  assert.match(src, /loadFailed \? loadFailText/);
  assert.equal(src.includes("창을 닫고 다시 열어주세요."), false, "박아 둔 문장이 남았다");
  // 저장 실패도 박아 둔 글자가 아니다.
  assert.equal(src.includes('setSaveMsg("❌ 저장 실패")'), false);
});

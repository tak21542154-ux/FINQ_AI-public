/**
 * scheduledStrategyList.contract.test.mjs — 「전략」 탭이 ★손박음 가짜 전략⟫ 이 아니라
 * ⟪서버가 준 내 전략⟫ 을 그리고, 단추 셋이 ⟪하지 않는 일⟫ 을 말하지 않는다는 계약(§178).
 *
 * 실행: node --test "__tests__/scheduledStrategyList.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 판정 — 서버 날값을 줄로 고르고, 모양이 아닌 것은 뺀다.
 *  ⑵ ⟪빈칸⟫ 0건 — 로그인 전·받는 중·실패·0건이 ★서로 다른 사유⟫ 로 적힌다.
 *  ⑶ 어휘 — 상태 낱말 여덟이 ★데스크톱 표와 한 글자도 같다★(PC·웹이 다른 말을 쓰지 않는다).
 *  ⑷ 배선 — 화면이 그 한 벌을 부르고, 글자·색을 제가 짓지 않는다.
 *  ⑸ ⟪가짜 데이터⟫ 0건 — 손박음 넷과 「● 실행중」 단정이 화면에서 사라졌다.
 *  ⑹ 근거 — 백엔드에 그 라우트가 실재하고, 이 앱이 ⟪쓸 수 있는 토큰⟫ 을 쥔다.
 *  ⑺ 실자금 — 이 한 벌에 `fetch`·pause·resume 이 0건이고, 화면도 전략을 바꾸지 않는다.
 *  ⑻ 컴플라이언스 — 이 글자들에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  STRATEGY_STATUS_LABEL,
  STRATEGY_WATCHING_STATUSES,
  STRATEGY_STATUS_UNKNOWN,
  STRATEGY_NOTE_ANONYMOUS,
  STRATEGY_NOTE_LOADING,
  STRATEGY_NOTE_FAILED,
  STRATEGY_NOTE_EMPTY,
  STRATEGY_CONFIG_LABEL,
  STRATEGY_STOP_LABEL,
  STRATEGY_START_LABEL,
  STRATEGY_ADD_LABEL,
  STRATEGY_CONTROL_UNAVAILABLE_NOTE,
  STRATEGY_ADD_UNAVAILABLE_NOTE,
  STRATEGY_CONFIG_LIVE_CLASS,
  STRATEGY_STOP_LIVE_CLASS,
  STRATEGY_START_LIVE_CLASS,
  STRATEGY_ADD_LIVE_CLASS,
  STRATEGY_DEAD_CLASS,
  STRATEGY_ADD_DEAD_CLASS,
  SCHEDULED_STRATEGY_LIST_PATH,
  scheduledStrategyRows,
  scheduledStrategyListView,
  strategyConfigAction,
  strategyToggleAction,
  strategyAddAction,
  strategySplitNextAtText,
} from "../src/lib/scheduledStrategyList.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const NL = String.fromCharCode(10);
const SCREEN = read("src", "components", "OrderPanel.tsx");
/** 주석을 뺀 ★실행되는 줄★ 만 — 머리말이 근거로 적은 이름을 결함으로 세지 않는다. */
const codeOnly = (src) =>
  src
    .split(NL)
    .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
    .join(NL);
/** 「전략」 탭 JSX 만 — 머리글 `div` 부터 끝까지다. */
const STRATEGY_TAB_MARK = ">내 시스템 트레이딩 전략<";
const LIB = read("src", "lib", "scheduledStrategyList.ts");
const AUTH = read("src", "lib", "auth.ts");
const BACKEND = read("..", "alpha-backend", "app", "api", "routes", "scheduled_strategy.py");
const PC_PANEL = read(
  "..",
  "alpha-desktop",
  "src",
  "components",
  "trading",
  "ScheduledStrategyPanel.tsx",
);

const row = (over = {}) => ({
  id: 1,
  symbol: "005930",
  symbol_name: "삼성전자",
  status: "pending_entry",
  ...over,
});

// ── ⑴ 판정 ───────────────────────────────────────────────────────────────

test("서버 줄을 그대로 옮긴다 — 이름·상태·색 몫이 한 벌에서 나온다", () => {
  const [r] = scheduledStrategyRows([row()]);
  assert.equal(r.id, 1);
  assert.equal(r.name, "삼성전자");
  assert.equal(r.status, "pending_entry");
  assert.equal(r.statusLabel, "진입 대기");
  assert.equal(r.watching, true);
});

test("종목명이 빈 글자면 ⟪종목코드⟫ 를 적는다 — 이름을 지어내지 않는다", () => {
  const [r] = scheduledStrategyRows([row({ symbol_name: "" })]);
  assert.equal(r.name, "005930");
});

test("배열이 아니면 0건이다 — 모양이 아닌 응답에 줄을 짓지 않는다", () => {
  for (const bad of [null, undefined, {}, "", 0, { items: [row()] }]) {
    assert.deepEqual(scheduledStrategyRows(bad), []);
  }
});

test("그릴 것이 없는 줄은 뺀다 — id 가 수가 아니거나 종목이 통째로 비면 0건", () => {
  assert.deepEqual(scheduledStrategyRows([{ ...row(), id: "1" }]), []);
  assert.deepEqual(scheduledStrategyRows([row({ symbol: "", symbol_name: "  " })]), []);
  assert.deepEqual(scheduledStrategyRows([null, 7, "x"]), []);
});

test("모르는 상태는 ★서버가 준 그 글자★ 를 적는다 — 새 말을 짓지 않는다", () => {
  const [r] = scheduledStrategyRows([row({ status: "halted_buy" })]);
  assert.equal(r.statusLabel, "halted_buy");
  assert.equal(r.watching, false);
});

test("상태가 빈 글자면 ⟪모름⟫ 글자다 — 「대기중」 같은 단정을 적지 않는다", () => {
  const [r] = scheduledStrategyRows([row({ status: "" })]);
  assert.equal(r.statusLabel, STRATEGY_STATUS_UNKNOWN);
  assert.equal(r.watching, false);
});

test("⟪보고 있는 상태⟫ 넷만 색을 받는다", () => {
  for (const s of STRATEGY_WATCHING_STATUSES) {
    assert.equal(scheduledStrategyRows([row({ status: s })])[0].watching, true, s);
  }
  for (const s of ["paused", "exited", "expired", "cancelled"]) {
    assert.equal(scheduledStrategyRows([row({ status: s })])[0].watching, false, s);
  }
});

// ── ⑵ ⟪빈칸⟫ 0건 ────────────────────────────────────────────────────────

test("로그인 전·받는 중·실패·0건이 ★서로 다른 사유⟫ 로 적힌다", () => {
  const base = { loggedIn: true, loading: false, failed: false, raw: [] };
  assert.equal(scheduledStrategyListView({ ...base, loggedIn: false }).note, STRATEGY_NOTE_ANONYMOUS);
  assert.equal(scheduledStrategyListView({ ...base, loading: true }).note, STRATEGY_NOTE_LOADING);
  assert.equal(scheduledStrategyListView({ ...base, failed: true }).note, STRATEGY_NOTE_FAILED);
  assert.equal(scheduledStrategyListView(base).note, STRATEGY_NOTE_EMPTY);
  const notes = [
    STRATEGY_NOTE_ANONYMOUS,
    STRATEGY_NOTE_LOADING,
    STRATEGY_NOTE_FAILED,
    STRATEGY_NOTE_EMPTY,
  ];
  assert.equal(new Set(notes).size, 4);
  for (const n of notes) assert.ok(n.length > 0);
});

test("★못 받아 온 것을 ⟪0건⟫ 이라고 적지 않는다★ — 실패가 「없습니다」 로 새지 않는다", () => {
  const v = scheduledStrategyListView({ loggedIn: true, loading: false, failed: true, raw: null });
  assert.equal(v.kind, "note");
  assert.equal(v.note, STRATEGY_NOTE_FAILED);
  assert.equal(v.note.includes("없습니다"), false);
});

test("줄이 있으면 사유는 빈 글자이고 줄만 온다", () => {
  const v = scheduledStrategyListView({
    loggedIn: true,
    loading: false,
    failed: false,
    raw: [row(), row({ id: 2, symbol_name: "카카오", status: "paused" })],
  });
  assert.equal(v.kind, "rows");
  assert.equal(v.note, "");
  assert.equal(v.rows.length, 2);
  assert.equal(v.rows[1].statusLabel, "일시정지");
});

test("사유를 적는 회에는 줄이 0건이다", () => {
  const v = scheduledStrategyListView({
    loggedIn: false,
    loading: false,
    failed: false,
    raw: [row()],
  });
  assert.equal(v.kind, "note");
  assert.deepEqual(v.rows, []);
});

// ── ⑶ 어휘 — 데스크톱 표와 같다 ─────────────────────────────────────────

test("상태 낱말 여덟이 ★데스크톱 `STATUS_LABEL` 과 한 글자도 같다★", () => {
  const expected = {
    pending_entry: "진입 대기",
    entered: "진입 완료",
    entering: "분할매수 중",
    exiting: "분할매도 중",
    paused: "일시정지",
    exited: "청산 완료",
    expired: "만료",
    cancelled: "취소",
  };
  assert.deepEqual(STRATEGY_STATUS_LABEL, expected);
  for (const [k, v] of Object.entries(expected)) {
    assert.match(PC_PANEL, new RegExp(`${k}: '${v}'`), `PC 표에 ${k}: '${v}' 가 0건이다`);
  }
});

test("⟪보고 있는 상태⟫ 넷이 PC 의 `RUNNING_STATUSES` 와 같다", () => {
  assert.deepEqual([...STRATEGY_WATCHING_STATUSES], [
    "pending_entry",
    "entered",
    "entering",
    "exiting",
  ]);
  assert.match(
    PC_PANEL,
    /RUNNING_STATUSES = \['pending_entry', 'entered', 'entering', 'exiting'\]/,
  );
});

// ── ⑷ 배선 — 화면이 한 벌을 부른다 ──────────────────────────────────────

test("화면이 그 한 벌을 import 해서 부른다", () => {
  assert.match(SCREEN, /from "@\/lib\/scheduledStrategyList"/);
  assert.match(SCREEN, /scheduledStrategyListView\(\{/);
  assert.match(SCREEN, /strategyConfigAction\(STRATEGY_CONTROL_WIRED\)/);
  assert.match(SCREEN, /strategyToggleAction\(s\.watching, STRATEGY_CONTROL_WIRED\)/);
  assert.match(SCREEN, /strategyAddAction\(STRATEGY_CONTROL_WIRED\)/);
});

test("지금은 ⟪꺼짐⟫ 이다 — 전략을 바꾸는 자리가 0건이므로 거짓을 넘긴다", () => {
  assert.match(SCREEN, /const STRATEGY_CONTROL_WIRED = false;/);
});

test("화면이 그 라우트를 ⟪한 자리 상수⟫ 로만 부른다 — URL 손박음 0건", () => {
  assert.match(SCREEN, /authFetch\(SCHEDULED_STRATEGY_LIST_PATH\)/);
  assert.equal(SCREEN.includes('"/api/strategies/scheduled"'), false);
  assert.equal(SCHEDULED_STRATEGY_LIST_PATH, "/api/strategies/scheduled");
});

test("단추 셋의 글자·색·잠금이 전부 그 한 벌에서 온다", () => {
  const tab = SCREEN.slice(SCREEN.indexOf(STRATEGY_TAB_MARK));
  for (const v of ["config", "toggle", "addAction"]) {
    assert.match(tab, new RegExp(`disabled=\\{!${v}\\.enabled\\}`), `${v} 잠금이 0건이다`);
    assert.match(tab, new RegExp(`title=\\{${v}\\.note \\|\\| undefined\\}`), `${v} 사유가 0건이다`);
    assert.match(tab, new RegExp(`\\$\\{${v}\\.className\\}`), `${v} 모양이 0건이다`);
    assert.match(tab, new RegExp(`\\{${v}\\.label\\}`), `${v} 글자가 0건이다`);
  }
  // 화면이 글자를 제가 짓지 않는다 — 단추 안에 날글자가 0건이다.
  for (const raw of [">설정<", ">중지<", ">시작<", "+ 전략 추가"]) {
    assert.equal(tab.includes(raw), false, `단추에 날글자 ${raw} 가 있다`);
  }
});

test("사유를 보조기기도 읽는다", () => {
  assert.match(SCREEN, /aria-label=\{config\.note \?/);
  assert.match(SCREEN, /aria-label=\{toggle\.note \?/);
  assert.match(SCREEN, /aria-label=\{addAction\.note \?/);
});

test("상태 글자를 화면이 제가 짓지 않는다 — `statusLabel` 만 찍는다", () => {
  assert.match(SCREEN, /\{s\.statusLabel\}/);
});

test("전략 탭을 ⟪펼친 회에만⟫ 조회한다 — 안 보는 탭에 요청 0건", () => {
  assert.match(SCREEN, /if \(activeTab !== "strategy"\) return;/);
  assert.match(SCREEN, /\}, \[activeTab\]\);/);
});

// ── ⑸ ⟪가짜 데이터⟫ 0건 ────────────────────────────────────────────────

test("★손박음 전략 넷이 화면에서 0건이다★", () => {
  for (const fake of ["RSI 역추세", "이평선 돌파", "볼밴 전략", "MACD 크로스"]) {
    assert.equal(SCREEN.includes(fake), false, `화면에 ${fake} 가 남아 있다`);
  }
  assert.equal(/const strategies = \[/.test(SCREEN), false);
});

test("★「● 실행중」 단정이 0건이다★ — 돌지 않는 것을 돈다고 적지 않는다", () => {
  const code = SCREEN.split(NL)
    .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
    .join(NL);
  assert.equal(code.includes("● 실행중"), false);
  assert.equal(code.includes("○ 대기중"), false);
  for (const banned of ["실행중", "대기중"]) {
    assert.equal(
      Object.values(STRATEGY_STATUS_LABEL).some((v) => v.includes(banned)),
      false,
      `상태 표에 ${banned} 가 있다`,
    );
  }
});

test("⟪할 수 있다⟫ 고 읽히던 머리글도 바뀌었다", () => {
  // 종전: 「전략 선택 후 시스템 트레이딩 적용」 — 이 화면은 그 둘 다 못 한다.
  assert.equal(SCREEN.includes("전략 선택 후 시스템 트레이딩 적용"), false);
  assert.match(SCREEN, /내 시스템 트레이딩 전략/);
});

// ── ⑹ 근거 — 라우트가 실재하고 토큰을 쥔다 ──────────────────────────────

test("백엔드에 「내 예약 매매 목록」 라우트가 실재한다", () => {
  assert.match(BACKEND, /router = APIRouter\(prefix="\/api\/strategies\/scheduled"/);
  assert.match(BACKEND, /@router\.get\("", summary="내 예약 매매 목록"\)/);
});

test("서버가 `symbol_name`·`status` 를 실어 보낸다 — 이 한 벌이 읽는 두 칸이다", () => {
  assert.match(BACKEND, /"symbol_name": s\.symbol_name or ""/);
  assert.match(BACKEND, /"status": s\.status/);
});

test("이 앱이 Bearer 를 붙여 부를 수 있다 — `authFetch` 가 실재한다", () => {
  assert.match(AUTH, /export async function authFetch\(/);
  assert.match(AUTH, /Bearer \$\{accessToken\}/);
  assert.match(SCREEN, /import \{ authFetch, loadTokens \} from "@\/lib\/auth"/);
});

test("refresh 까지 실패한 401 을 ⟪불러오기 실패⟫ 가 아니라 ⟪로그인 필요⟫ 로 센다", () => {
  assert.match(SCREEN, /res\.status === 401 \|\| res\.status === 403/);
  assert.match(SCREEN, /setLoggedIn\(false\)/);
});

// ── ⑺ 실자금 — 이 조각은 전략을 바꾸지 않는다 ───────────────────────────

test("한 벌에 `fetch`·pause·resume 이 0건이다", () => {
  const code = codeOnly(LIB);
  for (const banned of ["fetch(", "/pause", "/resume", "method:", "BRIDGE_URL"]) {
    assert.equal(code.includes(banned), false, `한 벌에 ${banned} 가 있다`);
  }
});

test("화면이 전략 탭에서 보내는 ⟪바꾸는⟫ 요청이 0건이다", () => {
  const tab = codeOnly(SCREEN.slice(SCREEN.indexOf(STRATEGY_TAB_MARK)));
  for (const banned of ["/pause", "/resume", 'method: "POST"', "POST"]) {
    assert.equal(tab.includes(banned), false, `전략 탭에 ${banned} 가 있다`);
  }
});

test("목록 조회는 ⟪읽기⟫ 뿐이다 — 이 화면의 전략 요청에 본문이 0건이다", () => {
  assert.match(SCREEN, /authFetch\(SCHEDULED_STRATEGY_LIST_PATH\)\s*$/m);
});

// ── ⑻ 컴플라이언스 ─────────────────────────────────────────────────────

test("금지표현이 0건이다", () => {
  const texts = [
    ...Object.values(STRATEGY_STATUS_LABEL),
    STRATEGY_NOTE_ANONYMOUS,
    STRATEGY_NOTE_LOADING,
    STRATEGY_NOTE_FAILED,
    STRATEGY_NOTE_EMPTY,
    STRATEGY_CONFIG_LABEL,
    STRATEGY_STOP_LABEL,
    STRATEGY_START_LABEL,
    STRATEGY_ADD_LABEL,
    STRATEGY_CONTROL_UNAVAILABLE_NOTE,
    STRATEGY_ADD_UNAVAILABLE_NOTE,
  ];
  for (const t of texts) {
    for (const banned of ["자동매매", "수익보장", "원금보장", "투자자문", "일임", "수익공증"]) {
      assert.equal(t.includes(banned), false, `「${t}」 에 ${banned} 가 있다`);
    }
  }
});

test("사유는 ⟪어디서 하면 되는지⟫ 까지 적는다", () => {
  for (const n of [STRATEGY_CONTROL_UNAVAILABLE_NOTE, STRATEGY_ADD_UNAVAILABLE_NOTE]) {
    assert.match(n, /전략매매/);
  }
  // 「전략매매」 는 이 앱이 이미 쓰는 글자다 — 새 말을 짓지 않았다.
  assert.match(read("src", "components", "StrategyPanel.tsx"), /전략매매/);
});

// ── 단추 세 벌의 판정 ──────────────────────────────────────────────────

test("바꾸는 자리가 없으면 단추 셋이 꺼지고 사유를 쥔다", () => {
  const c = strategyConfigAction(false);
  assert.equal(c.enabled, false);
  assert.equal(c.label, STRATEGY_CONFIG_LABEL);
  assert.equal(c.note, STRATEGY_CONTROL_UNAVAILABLE_NOTE);
  assert.equal(c.className, STRATEGY_DEAD_CLASS);

  const stop = strategyToggleAction(true, false);
  assert.equal(stop.enabled, false);
  assert.equal(stop.label, STRATEGY_STOP_LABEL);
  assert.equal(stop.className, STRATEGY_DEAD_CLASS);

  const start = strategyToggleAction(false, false);
  assert.equal(start.label, STRATEGY_START_LABEL);
  assert.equal(start.enabled, false);

  const add = strategyAddAction(false);
  assert.equal(add.enabled, false);
  assert.equal(add.label, STRATEGY_ADD_LABEL);
  assert.equal(add.note, STRATEGY_ADD_UNAVAILABLE_NOTE);
  assert.equal(add.className, STRATEGY_ADD_DEAD_CLASS);
});

test("바꾸는 자리가 생기면 ★종전 모양 그대로★ 돌아오고 사유는 빈 글자다", () => {
  assert.deepEqual(strategyConfigAction(true), {
    enabled: true,
    label: STRATEGY_CONFIG_LABEL,
    note: "",
    className: STRATEGY_CONFIG_LIVE_CLASS,
  });
  assert.deepEqual(strategyToggleAction(true, true), {
    enabled: true,
    label: STRATEGY_STOP_LABEL,
    note: "",
    className: STRATEGY_STOP_LIVE_CLASS,
  });
  assert.deepEqual(strategyToggleAction(false, true), {
    enabled: true,
    label: STRATEGY_START_LABEL,
    note: "",
    className: STRATEGY_START_LIVE_CLASS,
  });
  assert.deepEqual(strategyAddAction(true), {
    enabled: true,
    label: STRATEGY_ADD_LABEL,
    note: "",
    className: STRATEGY_ADD_LIVE_CLASS,
  });
});

test("꺼진 모양에 ⟪눌릴 색⟫ 이 0건이고, 새 색을 짓지 않았다", () => {
  for (const hex of ["#007AFF", "#FF231F", "#cc1a17", "#3a3a6a", "#e94560"]) {
    assert.equal(STRATEGY_DEAD_CLASS.includes(hex), false, `꺼짐에 ${hex} 가 있다`);
    assert.equal(STRATEGY_ADD_DEAD_CLASS.includes(hex), false, `꺼짐에 ${hex} 가 있다`);
  }
  assert.match(STRATEGY_DEAD_CLASS, /cursor-not-allowed/);
  assert.match(STRATEGY_ADD_DEAD_CLASS, /cursor-not-allowed/);
  // `#555577` 은 형제 한 벌들이 이미 쓰는 ⟪꺼짐⟫ 색이다.
  for (const f of ["orderInputReset.ts", "pendingCancelAction.ts"]) {
    assert.match(read("src", "lib", f), /#555577/, `${f} 에 #555577 가 0건이다`);
  }
});
// ── ⑼ 픽셀 — ⟪고객이 손으로 짓는 이름⟫ 이 카드 밖으로 나가지 않는다 ──────────
// 실측(`_measure_stgnamewrap.cjs` · Electron 오프스크린 · 열폭 3종 × 이름 4종 × 2벌):
// 공백 없는 라틴 60자 이름이 이름줄을 ★118~223px★, 그 옆 두 단추를 ★218~323px★
// 카드 밖으로 밀어내 좌측 열에 ⟪가로 스크롤 201~534px⟫ 이 생겼다(100자는 최대
// 451px·551px). 한글 이름은 음절마다 접혀 종전에도 0px 이다.
test("전략 이름줄이 ⟪접히고⟫, 그 옆 두 단추가 ⟪밀리지 않는다⟫", () => {
  const code = codeOnly(SCREEN);
  const nameLine = code
    .split(NL)
    .find((l) => l.includes("{s.name}"));
  assert.ok(nameLine, "「전략」 탭에 이름줄이 0건이다");
  // ⒜ 접는 칸 — `break-words`(=overflow-wrap:break-word)
  assert.match(nameLine, /break-words/);
  // ⒝ ⟪감추는 칸⟫ 0건 — 덮으면 고객은 제 전략 이름을 여전히 못 읽는다(§178)
  for (const hide of ["truncate", "whitespace-nowrap", "line-clamp", "overflow-hidden"]) {
    assert.equal(nameLine.includes(hide), false, `이름줄에 ${hide} 가 있다`);
  }
  // ⒞ 그 줄을 쥔 flex 항목이 ⟪줄어들 수 있어야⟫ 접힘이 듣는다(min-width:auto 가 기본)
  const nameIdx = code.indexOf("{s.name}");
  const wrapper = code.lastIndexOf('<div className="min-w-0">', nameIdx);
  assert.ok(wrapper > 0 && nameIdx - wrapper < 1200, "이름줄을 쥔 묶음에 min-w-0 가 0건이다");
  // ⒟ 두 단추 묶음은 글자 때문에 줄어들지 않는다
  assert.match(code, /flex gap-1 shrink-0/);
});

// ── ⑽ 분할매수·분할매도의 다음 조각 시각 ─────────────────────────────────

test("분할매수 중이면 다음 조각 시각을 적는다", () => {
  // ★유효기간은 ⟪상대 시각⟫ 으로 짓는다(2026-10-17 에 고쳤다)★ 종전에는
  //   `"2026-10-17T06:30:00+00:00"` 을 손박아 두었는데, `splitBuyExpired` 가
  //   `Date.now()` 와 견주므로 ★그 시각이 지나는 날부터 이 시험이 영영 빨강★
  //   이었다(2026-10-17 15:30 KST 에 지났다). ⟪제품은 옳다⟫ — 만료된 분할매수는
  //   엔진이 영영 내지 않으므로 0픽셀이 맞고, 아래 두 시험이 그 쪽을 못박는다.
  //   이 시험이 재려는 것은 ⟪만료되지 ★않은⟫ 회⟫ 라 형제들과 같은 꼴로 짓는다.
  const notExpired = new Date(Date.now() + 86_400_000).toISOString();
  const label = strategySplitNextAtText(
    "entering",
    "2026-10-16T06:30:00+00:00",
    1,
    3,
    0,
    1,
    notExpired,
  );
  assert.match(label, /남은 분할매수 조각\(2\/3\)/);
  assert.match(label, /10\/16 15:30 KST/);
  assert.match(label, /부터 이어집니다/);
});

test("분할매도 중이면 다음 조각 시각을 적는다", () => {
  const label = strategySplitNextAtText(
    "exiting",
    "2026-10-16T07:00:00+00:00",
    0,
    1,
    1,
    4,
    "2026-10-17T06:30:00+00:00",
  );
  assert.match(label, /남은 분할매도 조각\(2\/4\)/);
});

test("분할을 안 쓰면 0픽셀이다", () => {
  assert.equal(
    strategySplitNextAtText("entering", "2026-10-16T06:30:00+00:00", 0, 1, 0, 1, null),
    "",
  );
});

test("남은 조각이 없으면 0픽셀이다", () => {
  assert.equal(
    strategySplitNextAtText("entering", "2026-10-16T06:30:00+00:00", 3, 3, 0, 1, null),
    "",
  );
});

test("만료된 분할매수는 영영 나가지 않으므로 0픽셀이다", () => {
  const past = new Date(Date.now() - 86_400_000).toISOString();
  assert.equal(
    strategySplitNextAtText("entering", "2026-10-16T06:30:00+00:00", 1, 3, 0, 1, past),
    "",
  );
});

test("분할매도는 만료돼도 계속 적는다", () => {
  const past = new Date(Date.now() - 86_400_000).toISOString();
  const label = strategySplitNextAtText(
    "exiting",
    "2026-10-16T07:00:00+00:00",
    0,
    1,
    1,
    4,
    past,
  );
  assert.ok(label.length > 0);
});

test("화면이 `splitNextAtLabel` 을 그린다", () => {
  const tab = codeOnly(SCREEN.slice(SCREEN.indexOf(STRATEGY_TAB_MARK)));
  assert.match(tab, /s\.splitNextAtLabel/);
  assert.match(tab, /text-\[#38bdf8\]/);
});

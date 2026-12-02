/**
 * scheduledStrategyExpires.contract.test.mjs — 「전략」 탭의 줄이
 * ★⟪이 전략이 언제 끝나는가⟫★ 를 스스로 말한다는 계약(§178).
 *
 * 실행: node --test "__tests__/scheduledStrategyExpires.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 근거 — 서버가 조회마다 `expires_at` 을 ⟪줄마다⟫ 싣는다(새 조회 0회).
 *  ⑵ ★등록된 전략에는 언제나 있다★ — 컬럼이 `nullable=False` 임을 소스로 센다.
 *  ⑶ ★그 날은 실제로 전략을 끝낸다★ — `exit_reason='expired'` 자리를 소스로 센다.
 *  ⑷ 꼴을 새로 짓지 않았다 — PC `scheduledExpiresLabel` 과 같은 규약임을 견준다.
 *  ⑸ ★살아 있는 다섯에만 적는다★ — PC `ACTIVE_STATUSES` 와 같은 다섯을 소스로 센다.
 *  ⑹ ★모르면 침묵하고 못 읽으면 원문이다★ — 빈 값·날값·`-` 금지.
 *  ⑺ 배선 — 줄에 실리고 화면이 상태 줄 ★바로 아래★ 에 그린다.
 *  ⑻ ★더하기만 했다★ — 종전 칸(상태·고지·서킷·점검·엔진)이 한 글자도 안 바뀐다.
 *  ⑼ 실자금 — 이 한 벌에 `fetch`·주문·`pause`/`resume` 가 0건이다.
 *  ⑽ 컴플라이언스 — 이 자리 글자에 금지표현이 0건이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  STRATEGY_EXPIRES_LABEL,
  STRATEGY_LIVE_STATUSES,
  strategyExpiresText,
  scheduledStrategyRows,
} from "../src/lib/scheduledStrategyList.ts";
import { kstShortStamp, kstShortStampOrRaw } from "../src/lib/kstStamp.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const readRepo = (...p) => readFileSync(join(HERE, "..", "..", ...p), "utf8");

const LIB = read("src", "lib", "scheduledStrategyList.ts");
const STAMP = read("src", "lib", "kstStamp.ts");
const SCREEN = read("src", "components", "OrderPanel.tsx");
const ROUTE = readRepo(
  "alpha-backend", "app", "api", "routes", "scheduled_strategy.py",
);
const MODELS = readRepo("alpha-backend", "app", "models", "models.py");
const LICENSE = readRepo("alpha-backend", "app", "services", "license_service.py");
const ENGINE = readRepo(
  "alpha-backend",
  "app",
  "engine",
  "scheduled_strategy_engine.py",
);
const PC_FAILAT = readRepo("alpha-desktop", "src", "lib", "scheduledFailAt.ts");
const PC_GROUP = readRepo(
  "alpha-desktop", "src", "lib", "strategyRunPausedSummary.ts",
);
const PC_RUNLIST = readRepo(
  "alpha-desktop", "src", "components", "trading", "StrategyRunList.tsx",
);
const PHONE = readRepo("alpha-mobile", "app", "(tabs)", "scheduled.tsx");

const ROW = (over = {}) => ({
  id: 1,
  symbol_name: "삼성전자",
  status: "entered",
  expires_at: "2026-09-30T06:30:00+00:00",
  ...over,
});

/** 주석을 뺀 ★실행되는 줄★ 만 — 머리말이 근거로 적은 글자를 결함으로 세지 않는다. */
const NL = String.fromCharCode(10);
const codeOnly = (src) =>
  src
    .split(NL)
    .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
    .join(NL);

// ── ⑴⑵⑶ 근거 — 서버가 싣고 · 언제나 있고 · 그 날은 전략을 끝낸다 ──────────

test("서버가 줄마다 `expires_at` 을 싣는다 — 새 조회 0회 · 새 라우트 0개", () => {
  assert.ok(
    ROUTE.includes('"expires_at": iso(s.expires_at)'),
    "_to_dict 가 그 칸을 안 싣는다 — 전제가 깨졌다",
  );
  assert.ok(
    /def list_scheduled\(/.test(ROUTE),
    "목록 라우트가 사라졌다 — 전제가 깨졌다",
  );
  // 이 앱은 그 목록 하나만 부른다(새 라우트 0개).
  assert.ok(
    LIB.includes("/api/strategies/scheduled"),
    "이 한 벌이 부르는 길이 바뀌었다",
  );
});

test("등록된 전략에는 언제나 있다 — 컬럼이 `nullable=False` 다", () => {
  const cls = MODELS.slice(MODELS.indexOf("class ScheduledStrategy(Base):"));
  const body = cls.slice(0, cls.indexOf(NL + "class "));
  assert.ok(
    /expires_at = Column\(DateTime\(timezone=True\), nullable=False\)/.test(body),
    "유효기간 컬럼이 nullable 로 바뀌었다 — ⟪`-` 를 쓰지 않는다⟫ 의 근거가 깨졌다",
  );
});

test("`exit_reason='expired'` 는 ⟪계정⟫ 사정이다 — 전략의 유효기간이 아니다", () => {
  // ★2026-10-15 — 이 시험은 ⟪그 날이 전략을 끝낸다⟫ 를 못박고 있었고 그것이 거짓이었다★
  //   `license_service.py:273` 은 전략의 `expires_at` 을 ★한 줄도 보지 않는다★ —
  //   같은 줄에서 `status = "cancelled"` 로 바꾸는 ⟪계정 잠금⟫ 갈래다.
  assert.ok(
    LICENSE.includes('s.exit_reason = "expired"'),
    "그 사유를 적는 자리가 사라졌다 — 이 글자를 적는 까닭이 깨졌다",
  );
  assert.ok(
    LICENSE.includes('s.status = "cancelled"'),
    "그 자리가 더는 ⟪취소⟫ 가 아니다 — 사유 글자를 다시 재야 한다",
  );
  // 전략의 유효기간 갈래는 그 칸을 ★안 적는다★(상태 글자 「만료」 로 되돌아간다).
  assert.ok(
    !/exit_reason\s*=\s*"expired"/.test(ENGINE),
    "엔진이 유효기간 만료에도 그 사유를 적기 시작했다 — 사유 글자가 두 사건을 함께 가리킨다",
  );
  // 화면 글자는 ⟪계정⟫ 사정을 말해야 한다(새 낱말 0단어 — 서버 안내문의 그 말이다).
  assert.ok(
    LIB.includes('expired: "라이선스 만료·계정 정지"'),
    "끝난 줄의 사유 글자가 갈렸다",
  );
});

// ── ⑷ 꼴을 새로 짓지 않았다 — PC 와 같은 규약 ─────────────────────────────

test("꼴을 내는 자리가 `kstShortStamp` ★한 곳뿐★ 이다 — 화면·이 한 벌에 사본 0개", () => {
  assert.ok(
    !codeOnly(LIB).includes("Intl.DateTimeFormat"),
    "이 한 벌이 제 손으로 꼴을 짓는다",
  );
  // ★화면에 ⟪시각을 짓는 자리⟫ 가 0건이다★ (`toLocaleString` 다섯은 ⟪수⟫ 의 천단위
  //  이고 시각이 아니다 — 이 앱이 한 번 틀린 그 손버릇은 `new Date(...)` 쪽이었다).
  for (const banned of [
    "new Date(", "Asia/Seoul", "toLocaleTimeString", "toLocaleDateString",
  ]) {
    assert.ok(
      !codeOnly(SCREEN).includes(banned),
      `화면이 제 손으로 시각을 적는다 — ${banned}`,
    );
  }
  assert.ok(
    LIB.includes("kstShortStampOrRaw("),
    "폴백 한 벌을 안 쓴다",
  );
});

test("PC `kstStampOrRaw` 와 ★같은 규약★ 이다 — 읽히면 꼴, 못 읽히면 원문, 없으면 빈 글자", () => {
  // PC 소스가 그 세 갈래로 적혀 있음을 센다(갈라지면 여기서 빨강이 된다).
  const pc = PC_FAILAT.slice(PC_FAILAT.indexOf("function kstStampOrRaw("));
  const body = pc.slice(0, pc.indexOf(NL + "}"));
  assert.ok(body.includes("if (!raw) return ''"), "PC 의 ⟪없으면 빈 글자⟫ 가 바뀌었다");
  assert.ok(
    body.includes("scheduledFailAtLabel(raw) || raw"),
    "PC 의 ⟪못 읽히면 원문⟫ 이 바뀌었다",
  );
  assert.ok(
    PC_FAILAT.includes("export function scheduledExpiresLabel("),
    "PC 의 만료 한 벌이 사라졌다",
  );
  // 이 앱 한 벌도 같은 세 갈래다.
  assert.equal(kstShortStampOrRaw(null), "");
  assert.equal(kstShortStampOrRaw("   "), "");
  assert.equal(kstShortStampOrRaw("나중"), "나중");
  assert.equal(
    kstShortStampOrRaw("2026-09-30T06:30:00+00:00"),
    kstShortStamp("2026-09-30T06:30:00+00:00"),
  );
});

test("PC·폰이 내는 그 글자다 — `09/30 15:30 KST`", () => {
  // 06:30 UTC = 15:30 KST.
  assert.equal(strategyExpiresText("entered", "2026-09-30T06:30:00+00:00"), "09/30 15:30 KST");
  // ★꼬리표가 없어도 UTC 로 읽는다★ 컬럼에 offset 이 없을 수 있다.
  assert.equal(strategyExpiresText("entered", "2026-09-30 06:30:00"), "09/30 15:30 KST");
  assert.ok(
    PC_RUNLIST.includes("scheduledExpiresLabel(s.expires_at)"),
    "PC 목록이 그 한 벌을 안 쓴다 — 같은 전략이 기기마다 다른 시각을 적는다",
  );
  assert.ok(
    PHONE.includes("scheduledExpiresText"),
    "폰 카드가 만료를 안 적는다 — 전제가 깨졌다",
  );
});

test("낱말이 PC·폰과 한 글자도 같다 — 「만료」", () => {
  assert.equal(STRATEGY_EXPIRES_LABEL, "만료");
  assert.ok(PC_RUNLIST.includes(">만료<"), "PC 목록의 낱말이 갈렸다");
  assert.ok(PHONE.includes("만료"), "폰 카드의 낱말이 갈렸다");
});

// ── ⑸ 살아 있는 다섯에만 적는다 ──────────────────────────────────────────

test("판정이 PC `ACTIVE_STATUSES` 와 ★같은 다섯★ 이다", () => {
  const pc = /const ACTIVE_STATUSES = \[([^\]]+)\]/
    .exec(PC_GROUP)[1]
    .split(",")
    .map((s) => s.trim().replace(/^['"]|['"]$/g, ""))
    .filter(Boolean);
  assert.deepEqual(
    [...STRATEGY_LIVE_STATUSES].sort(),
    [...pc].sort(),
    "PC 와 다섯이 갈렸다 — 같은 전략이 기기마다 다른 줄을 받는다",
  );
  assert.equal(STRATEGY_LIVE_STATUSES.length, 5);
});

test("살아 있는 다섯에는 적고 · 끝난 셋에는 ★0픽셀★ 이다", () => {
  const at = "2026-09-30T06:30:00+00:00";
  for (const st of ["pending_entry", "entered", "entering", "exiting", "paused"]) {
    assert.equal(strategyExpiresText(st, at), "09/30 15:30 KST", `${st} 에 0글자다`);
  }
  for (const st of ["exited", "expired", "cancelled"]) {
    assert.equal(
      strategyExpiresText(st, at), "",
      `${st} 에 「만료 …」 를 적었다 — 아직 남은 날이 있는 것처럼 읽힌다`,
    );
  }
});

test("모르는 상태에는 적지 않는다 — 서버가 새 상태를 내도 거짓을 말하지 않는다", () => {
  for (const st of ["", null, undefined, "deleted", "   ", 7, {}]) {
    assert.equal(
      strategyExpiresText(st, "2026-09-30T06:30:00+00:00"), "",
      `${String(st)} 에 말을 지어냈다`,
    );
  }
});

// ── ⑹ 모르면 침묵하고 · 못 읽으면 원문이다 ────────────────────────────────

test("값이 없는 옛 행은 ★0픽셀★ 이다 — ★폰의 `-` 를 베끼지 않았다★", () => {
  for (const v of [null, undefined, "", "   ", 0, 123, {}, [], true]) {
    assert.equal(
      strategyExpiresText("entered", v), "",
      `${String(v)} 에 글자를 지어냈다`,
    );
  }
  // `-` 는 ⟪만료가 없다⟫ 로 읽히는데 컬럼이 `nullable=False` 라 그것은 사실이 아니다.
  assert.ok(
    !/expiresLabel[\s\S]{0,200}"-"/.test(LIB),
    "없는 값에 `-` 를 적는다",
  );
});

test("날짜로 못 읽히면 ★서버가 준 그 글자★ 다 — 빈칸으로 덮지 않는다", () => {
  assert.equal(strategyExpiresText("entered", "나중에"), "나중에");
  // 이 폴백이 일부러 있는 것임을 PC 가 적어 둔 그대로다(위 규약 시험이 센다).
  assert.ok(
    STAMP.includes("export function kstShortStampOrRaw("),
    "폴백 한 벌이 사라졌다",
  );
});

// ── ⑺ 배선 ──────────────────────────────────────────────────────────────

test("줄에 `expiresLabel` 이 실린다", () => {
  const [row] = scheduledStrategyRows([ROW()]);
  assert.equal(row.expiresLabel, "09/30 15:30 KST");
  const [closed] = scheduledStrategyRows([ROW({ status: "exited" })]);
  assert.equal(closed.expiresLabel, "", "끝난 줄에 글자가 실렸다");
  const [old] = scheduledStrategyRows([ROW({ expires_at: null })]);
  assert.equal(old.expiresLabel, "", "값이 없는 줄에 글자가 실렸다");
  assert.ok(
    LIB.includes("strategyExpiresText(status, o.expires_at)"),
    "한 벌 배선이 없다",
  );
});

test("화면이 상태 줄 ★바로 아래★ 에 그린다 — 값이 없으면 0픽셀이다", () => {
  assert.ok(SCREEN.includes("{!!s.expiresLabel && ("), "화면이 그 칸을 안 읽는다");
  assert.ok(
    SCREEN.includes("{STRATEGY_EXPIRES_LABEL} {s.expiresLabel}"),
    "낱말을 화면이 다시 적는다 — 한 벌을 쓰지 않는다",
  );
  const status = SCREEN.indexOf("{s.exitReasonLabel ?");
  const mine = SCREEN.indexOf("{!!s.expiresLabel && (");
  const notices = SCREEN.indexOf("{s.notices.map((n) => (");
  assert.ok(status > 0 && mine > status, "상태 줄보다 위에 섰다");
  assert.ok(notices > 0 && mine < notices, "경고 줄들보다 아래에 섰다");
});

test("라벨이 값과 ★한 텍스트★ 다 — PC 예약매매 패널·폰 카드와 같은 꼴", () => {
  // PC 목록은 반폭 격자 칸이라 ⟪원문 폴백⟫ 이 라벨을 쪼갠 적이 있다(조각 ᵈʳᵛ-ᵉˣᵖᵃᵗˡˢᵗ ㊂).
  // 이 줄은 전폭 한 텍스트라 라벨이 값과 따로 줄어들 자리가 없다 — 픽셀을 새로 잴 것이 없다.
  const at = SCREEN.indexOf("{STRATEGY_EXPIRES_LABEL} {s.expiresLabel}");
  const before = SCREEN.slice(Math.max(0, at - 220), at);
  assert.ok(!before.includes("justify-between"), "반폭 격자 칸에 넣었다 — 폭을 재야 한다");
  assert.ok(!before.includes("<span"), "라벨·값을 따로 쪼갰다");
});

// ── ⑻ 더하기만 했다 ─────────────────────────────────────────────────────

test("종전 칸이 한 글자도 안 바뀐다", () => {
  const [row] = scheduledStrategyRows([
    ROW({ status: "pending_entry", last_check_note: "진입 대기" }),
  ]);
  assert.equal(row.statusLabel, "진입 대기");
  assert.equal(row.watching, true);
  assert.deepEqual(row.notices, []);
  assert.equal(row.circuit, null);
  assert.equal(row.checkNote.text, "🔍 진입 대기");
  assert.equal(row.exitReasonLabel, "");
  assert.equal(row.enginePulse, null);
});

test("끝난 줄은 ⟪왜 끝났는지⟫ 를 그대로 적는다 — 이 조각이 그 줄을 덮지 않는다", () => {
  const [row] = scheduledStrategyRows([
    ROW({ status: "exited", exit_reason: "expired" }),
  ]);
  assert.equal(row.statusLabel, "청산 완료");
  assert.equal(row.exitReasonLabel, "라이선스 만료·계정 정지");
  assert.equal(row.expiresLabel, "", "같은 사실을 두 번 말한다");
});

// ── ⑼ 실자금 ────────────────────────────────────────────────────────────

test("이 한 벌에 `fetch`·주문·`pause`/`resume` 가 0건이다", () => {
  for (const banned of [
    "fetch(", "/pause", "/resume", "method:", "_LIVE_ORDER_ENABLED",
  ]) {
    assert.ok(!codeOnly(LIB).includes(banned), `한 벌에 ${banned} 가 들어왔다`);
    assert.ok(!codeOnly(STAMP).includes(banned), `시각 한 벌에 ${banned} 가 들어왔다`);
  }
});

// ── ⑽ 컴플라이언스 ──────────────────────────────────────────────────────

test("이 자리 글자에 금지표현이 0건이다", () => {
  const words = [
    "자동매매", "수익보장", "원금보장", "보장", "추천", "투자자문", "일임", "안전", "공증",
  ];
  const texts = [
    STRATEGY_EXPIRES_LABEL,
    strategyExpiresText("entered", "2026-09-30T06:30:00+00:00"),
  ].join(" ");
  for (const w of words) {
    assert.ok(!texts.includes(w), `금지표현 「${w}」 가 들어 있다`);
  }
});

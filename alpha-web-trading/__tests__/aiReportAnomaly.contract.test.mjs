/**
 * aiReportAnomaly.contract.test.mjs — 「🔍 이상 감지 알림」 상자가 ★서버가 정말로
 * 보내는 칸★ 을 읽고, ★모르는 것은 지어내지 않는다★ 는 계약(§178).
 *
 * 실행: node --test "__tests__/aiReportAnomaly.contract.test.mjs"
 *
 * ★무엇을 지키는가★
 *  ⑴ 칸 이름 — `stock_code`·`message`·`anomaly_type` 을 읽는다(운영 응답 실물).
 *  ⑵ 백엔드 대조 — 그 이름이 `anomaly_detector.py` 가 만드는 칸과 같고,
 *     종전에 읽던 `code`·`description` 은 백엔드에 ★0건★ 이다.
 *  ⑶ §178 — 모르는 심각도를 `LOW` 로 바꿔 적지 않고, 적을 것이 0글자인 원소는
 *     ★상자를 세우지 않는다★ (그 빈 상자가 이 조각이 없앤 결함이다).
 *  ⑷ 배선 — 화면이 그 한 벌을 부르고, 없는 칸을 제가 읽지 않는다.
 *  ⑸ 홈페이지와 ⟪같은 칸⟫ 을 읽는다 — 돈 낸 고객이 방문자보다 덜 보면 안 된다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import { aiAnomalyRows } from "../src/lib/aiReportShape.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const SCREEN = read("src", "components", "AIReport.tsx");
const DETECTOR = read("..", "alpha-backend", "app", "ai", "anomaly_detector.py");
const HOMEPAGE = read("..", "_homepage_cafe24", "finqai.php");

/** 2026-10-15 운영 응답에서 그대로 떠 온 원소(칸 이름·값 모두 실물). */
const PROD_ITEM = {
  anomaly_type: "PRICE_SPIKE",
  stock_code: "005930",
  severity: "HIGH",
  message: "005930 가격 급락 — 5봉 내 -19.61%",
  details: { base_price: 269000.0, current_price: 216250.0, change_pct: -19.61 },
  detected_at: "2026-10-15T00:33:14.352526",
};

// ── ⑴ 운영 응답을 그대로 먹이면 네 칸이 다 선다 ────────────────────────────

test("운영 응답 실물 — 종목코드·사유·종류·심각도가 모두 읽힌다", () => {
  const rows = aiAnomalyRows({ anomalies: [PROD_ITEM] });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].code, "005930");
  assert.equal(rows[0].message, "005930 가격 급락 — 5봉 내 -19.61%");
  assert.equal(rows[0].type, "PRICE_SPIKE");
  assert.equal(rows[0].severity, "HIGH");
  assert.equal(rows[0].detectedAt, "2026-10-15T00:33:14.352526");
});

test("응답 전체를 넘겨도, 배열만 넘겨도 같은 줄이 나온다", () => {
  const a = aiAnomalyRows({ anomalies: [PROD_ITEM] });
  const b = aiAnomalyRows([PROD_ITEM]);
  assert.deepEqual(a, b);
});

test("종전 결함 재현 — 화면이 읽던 `code`·`description` 은 운영 원소에 0개다", () => {
  assert.equal(PROD_ITEM.code, undefined);
  assert.equal(PROD_ITEM.description, undefined);
  // 그래서 종전 화면은 두 칸이 `undefined` → 심각도 한 글자만 남은 빈 상자였다.
});

test("낡은 서버가 `code`·`description` 을 보내면 그것도 읽는다(폴백)", () => {
  const rows = aiAnomalyRows({
    anomalies: [{ code: "000660", description: "거래량 급증", type: "VOLUME_SURGE", severity: "MEDIUM" }],
  });
  assert.equal(rows[0].code, "000660");
  assert.equal(rows[0].message, "거래량 급증");
  assert.equal(rows[0].type, "VOLUME_SURGE");
});

// ── ⑵ 백엔드와 칸 이름을 직접 견준다 ──────────────────────────────────────

test("백엔드가 만드는 칸이 여섯이고 그 이름으로 읽는다", () => {
  for (const key of ["anomaly_type", "stock_code", "severity", "message", "details", "detected_at"]) {
    assert.match(DETECTOR, new RegExp(`"${key}":`), `백엔드가 ${key} 를 안 만든다`);
  }
});

test("★내보내는 원소★ 에는 `code`·`description` 칸이 0개다", () => {
  // 이 파일의 `"code"` 는 ⟪들어오는⟫ 칸(peer_stocks·stocks)과 `details.correlated[]`
  // 안에만 있다 — ⟪이상 원소⟫ 를 만드는 자리는 `to_dicts` 의 그 한 블록이다.
  const block = DETECTOR.slice(DETECTOR.indexOf('"anomaly_type": e.anomaly_type'));
  const emitted = block.slice(0, block.indexOf("})"));
  assert.match(emitted, /"stock_code": e\.stock_code/);
  assert.match(emitted, /"message": e\.message/);
  assert.equal(/"code":/.test(emitted), false);
  assert.equal(/"description":/.test(emitted), false);
  // 데이터클래스 자체에도 그 두 이름이 없다.
  const dc = DETECTOR.slice(DETECTOR.indexOf("class AnomalyEvent"), DETECTOR.indexOf("class AnomalyDetector"));
  assert.equal(/^\s*code\s*:/m.test(dc), false);
  assert.equal(/^\s*description\s*:/m.test(dc), false);
});

test("심각도 세 값은 백엔드가 적은 그대로다", () => {
  assert.match(DETECTOR, /LOW \| MEDIUM \| HIGH/);
  for (const s of ["HIGH", "MEDIUM", "LOW"]) {
    assert.equal(aiAnomalyRows([{ stock_code: "A", message: "m", severity: s }])[0].severity, s);
  }
});

// ── ⑶ §178 — 모르면 말하지 않는다 ─────────────────────────────────────────

test("모르는 심각도는 `LOW` 가 아니라 `null` 이다", () => {
  for (const bad of ["CRITICAL", "high", "", 3, null, undefined]) {
    const rows = aiAnomalyRows([{ stock_code: "A", message: "m", severity: bad }]);
    assert.equal(rows[0].severity, null, `${JSON.stringify(bad)} 가 통과했다`);
  }
});

test("종목코드가 없으면 지어내지 않고 `null` 이다 — 사유는 그대로 적는다", () => {
  const rows = aiAnomalyRows([{ message: "시장 전체 급변", severity: "HIGH" }]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].code, null);
  assert.equal(rows[0].message, "시장 전체 급변");
});

test("★적을 것이 0글자인 원소는 상자를 세우지 않는다★", () => {
  const rows = aiAnomalyRows([
    { severity: "HIGH" },                       // 코드·사유 둘 다 없다
    { stock_code: "   ", message: "  " },       // 공백뿐이다
    { severity: "MEDIUM", details: { a: 1 } },  // 심각도만 있다
  ]);
  assert.deepEqual(rows, []);
});

test("배열이 아닌 것·원소가 아닌 것에 터지지 않고 0줄이다", () => {
  for (const bad of [null, undefined, 0, "x", {}, { anomalies: "x" }, [1, "a", null]]) {
    assert.deepEqual(aiAnomalyRows(bad), []);
  }
});

// ── ⑷ 배선 — 화면이 그 한 벌을 부른다 ─────────────────────────────────────

test("화면이 `aiAnomalyRows` 로 담고, 없는 칸을 제가 읽지 않는다", () => {
  assert.match(SCREEN, /setAnomalies\(aiAnomalyRows\(anomalyData\.value\)\)/);
  const jsx = SCREEN.slice(SCREEN.indexOf("anomalies.slice(0, 8)"));
  assert.equal(/\{a\.description\}/.test(jsx), false, "`a.description` 을 아직 그린다");
  assert.equal(/anomalies: AnomalyItem\[\]/.test(SCREEN), false, "낡은 캐스팅이 남아 있다");
  assert.match(SCREEN, /\{a\.message \?/);
  assert.match(SCREEN, /\{a\.code \?/);
});

test("심각도를 모르는 회에도 상자 색이 터지지 않는다(회색으로 떨어진다)", () => {
  assert.match(SCREEN, /severityColor\(a\.severity \?\? ""\)/);
});

// ── ⑸ 돈 낸 고객이 방문자보다 덜 보지 않는다 ───────────────────────────────

test("공개 홈페이지가 읽는 칸(`message`)을 이 화면도 읽는다", () => {
  assert.match(HOMEPAGE, /it\.message/);
  assert.match(SCREEN, /a\.message/);
});

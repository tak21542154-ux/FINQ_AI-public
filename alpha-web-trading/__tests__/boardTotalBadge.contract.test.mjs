/**
 * boardTotalBadge.contract.test.mjs — 웹 「홈페이지」 패널의 탭 건수가
 * ★글자로 박힌 「1,924건」★ 으로 되돌아가지 않는다는 계약.
 *
 * 실행: node --test __tests__/boardTotalBadge.contract.test.mjs
 *
 * ★이 테스트가 지키는 것★
 *  ⑴ ⟪지어낸 수⟫ 가 소스에서 사라졌다 — `InfoTabs.tsx` 에 `1,924` 가 0건이다.
 *  ⑵ 모르는 회(못 받은 회·이상한 답·불러오는 중)에는 ★0픽셀★ 이다.
 *  ⑶ 잰 값만 적는다 — 음수·소수·`NaN`·문자열은 ⟪센 값⟫ 이 아니다.
 *  ⑷ 0 건은 「0건」 이다(그것도 잰 값이다).
 *  ⑸ ⟪못 받은 회⟫ 에는 전에 기억한 수도 지운다.
 *  ⑹ 네 탭 전부가 그 한 벌을 쓴다 — 하나만 수를 다는 자리로 돌아가면 깨진다.
 *  ⑺ 꼴은 종전과 같다 — 1924 는 「1,924건」 으로 적힌다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  BOARD_TOTAL_SUFFIX,
  EMPTY_BOARD_TOTALS,
  boardTotalBadge,
  forgetBoardTotal,
  isMeasuredTotal,
  rememberBoardTotal,
} from "../src/lib/boardTotalBadge.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");

/** 주석을 걷어낸 ⟪실제로 도는 줄⟫ 만 본다 — 머리말이 종전 결함을 그 이름대로 적는다. */
const code = (...p) =>
  read(...p)
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((l) => !l.trim().startsWith("//"))
    .join("\n");

test("⑴ 화면에서 ⟪지어낸 수⟫ 가 사라졌다 — `1,924` 가 0건", () => {
  const src = code("src", "components", "InfoTabs.tsx");
  assert.equal(src.includes("1,924"), false);
  assert.equal(src.includes("1924"), false);
});

test("⑵ 모르는 회에는 수를 적지 않는다 — 0픽셀", () => {
  for (const unknown of [undefined, null]) {
    assert.equal(boardTotalBadge(unknown), null);
  }
  // 아무 탭도 받아내지 못한 회 — 그릇이 비어 있으므로 네 탭 다 0픽셀이다.
  for (const tab of ["strategy", "notice", "review", "profit"]) {
    assert.equal(boardTotalBadge(EMPTY_BOARD_TOTALS[tab]), null);
  }
});

test("⑶ 잰 값이 아닌 것은 적지 않는다", () => {
  for (const bad of [-1, -1924, 1.5, NaN, Infinity, -Infinity, "1924", {}, []]) {
    assert.equal(isMeasuredTotal(bad), false, String(bad));
    assert.equal(boardTotalBadge(bad), null, String(bad));
  }
});

test("⑷ 0 건도 ⟪잰 값⟫ 이다 — 「0건」", () => {
  assert.equal(isMeasuredTotal(0), true);
  assert.equal(boardTotalBadge(0), `0${BOARD_TOTAL_SUFFIX}`);
});

test("⑸ 못 받은 회에는 전에 기억한 수도 지운다", () => {
  const seen = rememberBoardTotal(EMPTY_BOARD_TOTALS, "strategy", 1924);
  assert.equal(boardTotalBadge(seen["strategy"]), "1,924건");

  const lost = forgetBoardTotal(seen, "strategy");
  assert.equal(boardTotalBadge(lost["strategy"]), null);

  // 서버가 이상한 답을 준 회도 같다 — 기억을 덮지 않고 지운다.
  const garbage = rememberBoardTotal(seen, "strategy", null);
  assert.equal(boardTotalBadge(garbage["strategy"]), null);

  // 다른 탭의 기억은 건드리지 않는다.
  const two = rememberBoardTotal(seen, "notice", 7);
  assert.equal(boardTotalBadge(forgetBoardTotal(two, "strategy")["notice"]), "7건");

  // 바뀐 것이 없는 회에는 ★같은 그릇★ 을 돌려준다(헛 그림 0회).
  assert.equal(rememberBoardTotal(seen, "strategy", 1924), seen);
  assert.equal(forgetBoardTotal(seen, "notice"), seen);
});

test("⑹ 네 탭 전부가 그 한 벌을 쓴다 — 탭 하나만 수를 다는 자리가 아니다", () => {
  const src = code("src", "components", "InfoTabs.tsx");
  assert.ok(src.includes('from "@/lib/boardTotalBadge"'));
  assert.ok(src.includes("boardTotalBadge(totals[tab])"));
  // 종전의 ⟪한 탭만⟫ 조건이 사라졌다.
  assert.equal(src.includes('tab === "strategy" &&'), false);
  // 받아낸 회에만 기억하고, 못 받은 회에는 지운다 — 두 배선이 다 서 있다.
  assert.ok(src.includes("rememberBoardTotal(t, tab"));
  assert.ok(src.includes("forgetBoardTotal(t, tab)"));
  // 네 탭이 한 목록에서 그려진다(그 한 줄이 배지를 낸다).
  for (const tab of ["strategy", "notice", "review", "profit"]) {
    assert.ok(src.includes(`${tab}:`), tab);
  }
});

test("⑺ 꼴은 종전과 같다 — 세 자리 쉼표 + 「건」", () => {
  assert.equal(boardTotalBadge(1924), "1,924건");
  assert.equal(boardTotalBadge(999), "999건");
  assert.equal(boardTotalBadge(1234567), "1,234,567건");
  assert.equal(BOARD_TOTAL_SUFFIX, "건");
});

test("⑻ 백엔드는 그 수를 ★매 회 센다★ — 글자로 박힌 값이 아니다", () => {
  const src = read("..", "alpha-backend", "app", "api", "routes", "content_sync.py");
  // `total` 은 COUNT(*) 결과이고 응답 계약에 들어 있다.
  assert.ok(src.includes("SELECT COUNT(*)"));
  assert.ok(src.includes("BoardListResponse(total=total"));
});

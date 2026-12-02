/**
 * brokerGuideUnsupported.contract.test.mjs — 「📋 증권사 API 신청 가이드」 모달이
 * ★앱키를 받으러 가라고 적기 ⟪전에⟫★ 붙지 않는다는 사실을 적는다는 계약(§178).
 *
 * 실행: node --test "__tests__/brokerGuideUnsupported.contract.test.mjs"
 *
 * ★왜 있는가(2026-10-17 에 소스로 셌다 · 추측 0건)★
 *  `BrokerGuide.tsx` 는 `daishin`·`nh`·`samsung`·`mirae` 를 앱키 발급 ⟪안내 카드⟫ 로
 *  세우고 `applyUrl`·`docUrl` 에 ★이름 조회조차 안 되는 주소★(`openapi.samsungpop.com`
 *  따위)를 「API 신청하기 →」 단추로 걸어 두었다. 백엔드는 그 넷을
 *  `unified_registry.STOCK_NO_ENDPOINT` 에 못박아 ⟪어댑터를 안 만든다⟫.
 *  ⇒ 고객은 그 단추를 눌러 헛걸음을 하고, 키를 만들어 넣고도 시세·잔고·주문이
 *    한 건도 되지 않는다. 이 시험은 ★그 단추보다 위에 사실이 선다⟫ 를 잠근다.
 *
 * ★무엇을 지키는가★
 *  ⑴ 판정을 ⟪제가 짓지 않는다⟫ — `lib/brokerConnectSupport` 한 벌에서만 받는다.
 *  ⑵ 자리 — 고지가 「API 신청하기 →」·「신청 절차」 보다 ★앞★ 이다.
 *  ⑶ 꼬리표 — 왼쪽 목록(REST·COM 두 묶음)에서 ⟪누르기 전에⟫ 보인다.
 *  ⑷ 막지 않았다 — 안내 카드 열이 한 줄도 줄지 않았다(그것은 소유자 판단이다).
 *  ⑸ 붙는 증권사에서는 0픽셀이다.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  brokerConnectSupport,
  OCX_KIWOOM_ONLY_BROKER_IDS,
  OCX_KIWOOM_ONLY_NOTE,
} from "../src/lib/brokerConnectSupport.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(HERE, "..", ...p), "utf8");
const GUIDE = read("src", "components", "BrokerGuide.tsx");
const SETUP = read("src", "components", "BrokerSetup.tsx");

/** 안내 카드의 `id:` 들 — 소스에서 ⟪세어⟫ 쓴다(손으로 베껴 적지 않는다). */
const GUIDE_IDS = [...GUIDE.matchAll(/^\s{4}id: '([a-z0-9_]+)',$/gm)].map(m => m[1]);

// ── ⑴ 판정을 제가 짓지 않는다 ─────────────────────────────────────────────────

test("이 화면은 판정을 ⟪한 벌⟫ 에서만 받는다", () => {
  assert.ok(GUIDE.includes("from '@/lib/brokerConnectSupport'"));
  assert.ok(GUIDE.includes("brokerConnectSupport(brokerId)"));
  assert.ok(GUIDE.includes("brokerConnectSupport(brokerId, brokerName)"));
});

test("글자를 ⟪베껴 적지⟫ 않았다 — 사유 문장·id 목록이 이 파일에 0건이다", () => {
  assert.ok(!GUIDE.includes(OCX_KIWOOM_ONLY_NOTE));
  assert.ok(!GUIDE.includes("키움 OpenAPI+ 에만 붙습니다"));
  assert.ok(!GUIDE.includes("STOCK_NO_ENDPOINT"));
  // 못 붙는 id 를 화면이 ⟪제 손으로⟫ 묶는 배열이 없다
  assert.ok(!/\['samsung'|\["samsung"/.test(GUIDE.slice(GUIDE.indexOf("메인 컴포넌트"))));
});

// ── ⑵ 자리 — 헛걸음을 시작하기 ⟪전⟫ 이어야 뜻이 있다 ─────────────────────────

/** 자리는 ⟪그려지는 곳⟫ 에서만 센다 — 머리말·주석은 세지 않는다. */
const RENDER = GUIDE.slice(GUIDE.indexOf("// ─── 메인 컴포넌트"));

test("고지가 「API 신청하기 →」 단추보다 ★위★ 다", () => {
  const notice = RENDER.indexOf("<BrokerUnsupportedNotice");
  const apply = RENDER.indexOf("href={guide.applyUrl}");
  assert.ok(notice > 0, "고지가 걸려 있지 않다");
  assert.ok(apply > 0);
  assert.ok(notice < apply, `고지(${notice})가 신청 단추(${apply}) 뒤에 있다`);
});

test("고지가 「신청 절차」·「공식 문서」 보다도 앞이다", () => {
  const notice = RENDER.indexOf("<BrokerUnsupportedNotice");
  assert.ok(notice < RENDER.indexOf("📝 신청 절차"));
  assert.ok(notice < RENDER.indexOf("href={guide.docUrl}"));
});

test("고지는 고른 증권사의 ⟪이름⟫ 을 넘겨 받는다", () => {
  assert.ok(GUIDE.includes("<BrokerUnsupportedNotice brokerId={guide.id} brokerName={guide.name} />"));
});

// ── ⑶ 꼬리표 — 누르기 전에 보인다 ────────────────────────────────────────────

test("왼쪽 목록 ⟪두 묶음⟫(REST·COM) 에 꼬리표가 선다", () => {
  const hits = [...GUIDE.matchAll(/<BrokerUnsupportedBadge brokerId=\{b\.id\} \/>/g)];
  assert.equal(hits.length, 2, `꼬리표가 ${hits.length}곳이다(REST·COM 두 곳이어야 한다)`);
  // 종전 REST/COM 꼬리표 바로 뒤여야 한다 — 묶음 하나씩
  const rest = GUIDE.indexOf("}}>REST</span>");
  const com = GUIDE.indexOf("}}>COM</span>");
  assert.ok(rest > 0 && com > rest);
  assert.ok(hits[0].index > rest && hits[0].index < com);
  assert.ok(hits[1].index > com);
});

// ── ⑷ 막지 않았다 ───────────────────────────────────────────────────────────

test("안내 카드 열이 ⟪한 줄도⟫ 줄지 않았다 — 넷이 그대로 있다", () => {
  for (const id of ["daishin", "nh", "samsung", "mirae"]) {
    assert.ok(GUIDE_IDS.includes(id), `${id} 카드가 사라졌다`);
  }
  assert.ok(GUIDE_IDS.length >= 8, `카드가 ${GUIDE_IDS.length}장뿐이다`);
});

test("단추를 ⟪잠그지⟫ 않았다 — 고지 때문에 못 누르게 된 곳이 0건이다", () => {
  assert.ok(!GUIDE.includes("connectable &&"));
  assert.ok(!GUIDE.includes("!s.connectable ?"));
  assert.ok(!GUIDE.includes("disabled={"));
});

// ── ⑸ 붙는 증권사에서는 0픽셀 ───────────────────────────────────────────────

test("붙는 증권사에서는 두 조각이 ⟪그려지지 않는다⟫", () => {
  const badge = GUIDE.slice(GUIDE.indexOf("function BrokerUnsupportedBadge"));
  assert.ok(badge.slice(0, 400).includes("if (s.connectable) return null;"));
  const notice = GUIDE.slice(GUIDE.indexOf("function BrokerUnsupportedNotice"));
  assert.ok(notice.slice(0, 400).includes("if (s.note === '') return null;"));
});

test("카드 열의 ⟪어느 id 가⟫ 고지를 받는지를 한 벌이 정한다", () => {
  const flagged = GUIDE_IDS.filter(id => !brokerConnectSupport(id).connectable);
  assert.deepEqual(flagged.sort(), ["daishin", "mirae", "nh", "samsung"]);
  for (const id of GUIDE_IDS.filter(i => !flagged.includes(i))) {
    assert.equal(brokerConnectSupport(id, "이름").note, "", id);
  }
});

// ── 색·컴플라이언스 ─────────────────────────────────────────────────────────

test("새 색을 만들지 않았다 — 「증권사 API 연결」 상자와 같은 글자다", () => {
  for (const c of ["rgba(245,158,11,0.10)", "rgba(245,158,11,0.45)", "#f59e0b", "#e8c07d"]) {
    assert.ok(GUIDE.includes(c), c);
    assert.ok(SETUP.includes(c), `${c} 가 BrokerSetup 에 없다`);
  }
});

test("이 두 조각에 금지표현이 0건이다", () => {
  const i = GUIDE.indexOf("function BrokerUnsupportedBadge");
  const block = GUIDE.slice(i, GUIDE.indexOf("// ─── 메인 컴포넌트"));
  for (const banned of ["자동매매", "수익보장", "수익 보장", "투자자문", "일임", "추천", "원금", "확정"]) {
    assert.ok(!block.includes(banned), banned);
  }
});

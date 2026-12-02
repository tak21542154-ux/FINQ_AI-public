import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  homeAccountChipLabel,
  allAccountsChip,
  HOME_ACCOUNT_CHIP_NONE,
  HOME_NO_ACCOUNT_NOTE,
} from './homeAccountChip';
import { HOME_ASSET_FAIL_CHIP } from './homeAssetFailNote';
import {
  INSTANCE_ADD_WHERE, INSTANCE_ADD_CARD_TITLE, SYSTEM_TAB_LABEL,
} from './instanceStartGuide';
import { STOCK_ACCOUNT_CREATE_WHERE } from './phoneOrderAccount';

// ★store 가 실제로 넘기는 모양으로 쓴다★ 홈은 `instances.length`(합계를 만든 목록)와
// `activeInstance?.name`, 그리고 `!!error && instances.length === 0` 셋만 쥔다.

describe('homeAccountChipLabel — 칩이 카드의 숫자와 같은 것을 말한다', () => {
  it('계좌가 둘 이상이면 한 계좌 이름을 세우지 않는다 — 이것이 틀려 있던 자리다', () => {
    // 고치기 전: 「코인봇1」. 그런데 금액은 세 계좌의 합이었다.
    const label = homeAccountChipLabel({
      instanceCount: 3,
      activeName: '코인봇1',
      offline: false,
    });
    expect(label).toBe('전체 3개 계좌');
    expect(label).not.toContain('코인봇1');
  });

  it('둘일 때도 마찬가지다 — 경계는 2다', () => {
    expect(homeAccountChipLabel({ instanceCount: 2, activeName: '국내주식봇', offline: false }))
      .toBe('전체 2개 계좌');
  });

  it('계좌가 하나면 종전과 한 글자도 같다 — 그 고객에게는 합계가 곧 그 계좌다', () => {
    expect(homeAccountChipLabel({ instanceCount: 1, activeName: '코인봇1', offline: false }))
      .toBe('코인봇1');
  });

  it('목록이 비었는데 활성 이름이 남은 순간에는 수를 지어내지 않는다', () => {
    // 삭제 직후처럼 두 값이 잠깐 어긋날 수 있다. 「전체 0개 계좌」는 거짓말이다.
    expect(homeAccountChipLabel({ instanceCount: 0, activeName: '코인봇1', offline: false }))
      .toBe('코인봇1');
  });

  it('연결된 계좌가 없으면 종전 문구 그대로다', () => {
    expect(homeAccountChipLabel({ instanceCount: 0, activeName: null, offline: false }))
      .toBe(HOME_ACCOUNT_CHIP_NONE);
  });

  it('목록 조회가 막힌 갈래는 실패 칩을 그대로 쓴다 — 사유는 카드 본문이 말한다', () => {
    expect(homeAccountChipLabel({ instanceCount: 0, activeName: null, offline: true }))
      .toBe(HOME_ASSET_FAIL_CHIP);
  });

  it('계좌 수는 지어낸 값이 아니라 합계를 만든 목록의 수다', () => {
    expect(allAccountsChip(7)).toBe('전체 7개 계좌');
  });

  it('컴플라이언스 — 칩에 수익·자동매매 표현이 없다', () => {
    for (const n of [2, 5, 12]) {
      const label = allAccountsChip(n);
      expect(label).not.toMatch(/자동매매|수익|보장|추천/);
    }
  });
});

// ── 계좌가 0개인 회의 카드 본문 (조각 ᵈʳᵛ-o¹ᵇ¹⁵ᵃ¹ᵃ) ─────────────────────
//
// 고치기 전: 「계좌를 연결하면 실시간 자산이 표시됩니다」 — 어디서 연결하는지를
// 한 곳도 안 짚었다. 그 회에 홈이 그리는 계좌 쪽 길은 칩 하나뿐인데 그 글자는
// 상태 낱말(「연결된 계좌 없음」)이라 «가서 만들라»고 읽히지 않는다.
describe('HOME_NO_ACCOUNT_NOTE — 계좌가 0개인 회에 «어디서 만드는지»를 짚는다', () => {
  it('실재하는 자리를 짚는다 — 「시스템」 탭 › 「새 인스턴스」', () => {
    expect(HOME_NO_ACCOUNT_NOTE).toContain(INSTANCE_ADD_WHERE);
    expect(HOME_NO_ACCOUNT_NOTE).toContain(SYSTEM_TAB_LABEL);
    expect(HOME_NO_ACCOUNT_NOTE).toContain(INSTANCE_ADD_CARD_TITLE);
  });

  it('자리 이름을 손으로 적은 사본이 0개다 — 주문 화면과 같은 한 벌을 쓴다', () => {
    // `phoneOrderAccount` 의 같은 갈래도 `INSTANCE_ADD_WHERE` 를 가져다 쓴다.
    // 둘이 같은 자리를 짚어야 한 제품이 두 곳을 가리키지 않는다.
    expect(STOCK_ACCOUNT_CREATE_WHERE).toContain(INSTANCE_ADD_WHERE);
  });

  it('없는 자리(「계좌」 탭)를 짚지 않는다 — 그 탭은 잔고 화면이라 만들 자리가 0개다', () => {
    expect(HOME_NO_ACCOUNT_NOTE).not.toContain('「계좌」 탭');
    expect(HOME_NO_ACCOUNT_NOTE).not.toContain('계좌 화면');
  });

  it('★전제★ 칩 글자는 상태 낱말이라 자리를 안 짚는다 — 그래서 본문이 짚어야 한다', () => {
    expect(HOME_ACCOUNT_CHIP_NONE).not.toContain(INSTANCE_ADD_CARD_TITLE);
    expect(HOME_ACCOUNT_CHIP_NONE).not.toContain(SYSTEM_TAB_LABEL);
  });

  it('홈 화면이 이 한 벌을 쓴다 — 손으로 적은 사본이 0건이다', () => {
    const home = fs.readFileSync(
      path.join(__dirname, '..', '..', 'app', '(tabs)', 'index.tsx'), 'utf8',
    );
    expect(home).toContain('HOME_NO_ACCOUNT_NOTE');
    // 종전의 «자리를 안 짚는» 한 줄이 화면에 남아 있지 않다.
    expect(home).not.toContain("'계좌를 연결하면 실시간 자산이 표시됩니다'");
  });

  it('컴플라이언스 — 자동매매·수익보장 표현이 없다', () => {
    expect(HOME_NO_ACCOUNT_NOTE).not.toMatch(/자동매매|수익 ?보장|일임|투자자문/);
  });
});

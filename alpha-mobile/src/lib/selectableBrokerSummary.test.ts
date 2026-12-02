/**
 * 자산군 칸에 적는 「여기서 고를 수 있는 증권사」 한 줄.
 *
 * ★이 시험이 막는 것(2026-09-25 실측 · 소스로 셌다)★ 「인스턴스 추가」 첫 화면은
 * 증권사 이름을 손으로 적어 두어 다음 화면의 목록과 어긋나 있었다 — 칸은
 * 「미래에셋」을 권하는데 다음 화면이 그것을 막고(「미연동」), 실제로 고를 수 있는
 * 「한국투자 해외주식」·「DB증권」·「탭비트」·「KuCoin」은 칸에 없었다.
 * 그래서 여기서는 **소스 문자열이 아니라 나오는 값**을 못박는다.
 */
import { describe, it, expect } from 'vitest';
import { BROKERS, type AssetClass } from '../api/client';
import { brokerSupport, selectableBrokerSummary } from './brokerSupport';

const summaryFor = (ac: AssetClass) =>
  selectableBrokerSummary(BROKERS.filter((b) => b.assetClass === ac));

describe('selectableBrokerSummary', () => {
  it('막힌 증권사는 칸에 적지 않는다 — 다음 화면이 거절하는 이름을 권하지 않는다', () => {
    const blocked = BROKERS.filter((b) => !brokerSupport(b.id).selectable);
    // 실제로 막힌 것이 있어야 이 시험이 뜻을 갖는다(삼성·미래에셋·NXT 등).
    expect(blocked.length).toBeGreaterThan(0);
    for (const ac of ['stock', 'us_stock', 'crypto', 'spot', 'futures'] as AssetClass[]) {
      const line = summaryFor(ac);
      for (const b of blocked) expect(line).not.toContain(b.name);
    }
  });

  it('고를 수 있는 것의 «수» 를 줄이지 않는다 — 넘치는 만큼은 수로 말한다', () => {
    for (const ac of ['stock', 'us_stock', 'crypto', 'spot', 'futures'] as AssetClass[]) {
      const rows = BROKERS.filter((b) => b.assetClass === ac);
      const n = rows.filter((b) => brokerSupport(b.id).selectable).length;
      const line = summaryFor(ac);
      if (n > 2) expect(line).toContain(`외 ${n - 2}곳`);
      else expect(line).not.toContain('외 ');
    }
  });

  it('한국투자 해외주식 — 기본값으로 세워지는 그 증권사가 칸에 적힌다', () => {
    // 종전엔 「Alpaca (미국 NASDAQ/NYSE)」 하나만 적혀서, 한투 계좌로 미국 주식을
    // 하려는 고객은 이 칸을 읽고 「안 된다」고 판단했다.
    expect(summaryFor('us_stock')).toBe('한국투자 해외주식·Alpaca (미국)');
  });

  it('국내주식 — 고를 수 있는 것부터 적고 나머지는 수로 말한다', () => {
    expect(summaryFor('stock')).toBe('키움증권·한국투자증권 외 3곳');
  });

  it('이름을 지어내지 않는다 — 고를 수 있는 것이 0건이면 빈 줄이다', () => {
    expect(selectableBrokerSummary([])).toBe('');
    expect(selectableBrokerSummary([{ id: 'nxt', name: '넥스트레이드 (NXT)' }])).toBe('');
  });

  it('max 를 넘지 않으면 전부 적고 「외 N곳」을 붙이지 않는다', () => {
    expect(
      selectableBrokerSummary([{ id: 'upbit', name: '업비트' }, { id: 'bithumb', name: '빗썸' }]),
    ).toBe('업비트·빗썸');
  });
});

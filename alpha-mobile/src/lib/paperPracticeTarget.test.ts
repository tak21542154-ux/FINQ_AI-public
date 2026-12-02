import { describe, it, expect } from 'vitest';
import { PAPER_MARKETS, type PaperMarket } from '../api/client';
import {
  asPaperMarket,
  paperMarketForAssetClass,
  paperPracticeNote,
  paperPracticeTargets,
  paperAccountLinkLabel,
  paperAccountPathFor,
  practiceButtonLabel,
  practiceButtonPath,
  showsPracticeLink,
  PAPER_ACCOUNT_PATH,
  PAPER_ACCOUNT_TITLE,
} from './paperPracticeTarget';

describe('paperMarketForAssetClass', () => {
  it('국내주식만 이름이 갈린다(stock → kr_stock)', () => {
    expect(paperMarketForAssetClass('stock')).toBe('kr_stock');
  });

  it('나머지 네 자산군은 같은 글자를 그대로 쓴다', () => {
    expect(paperMarketForAssetClass('us_stock')).toBe('us_stock');
    expect(paperMarketForAssetClass('crypto')).toBe('crypto');
    expect(paperMarketForAssetClass('spot')).toBe('spot');
    expect(paperMarketForAssetClass('futures')).toBe('futures');
  });

  it('★돌려주는 값은 반드시 실제 칸이다★ 없는 칸을 지어내지 않는다', () => {
    for (const ac of ['stock', 'us_stock', 'crypto', 'spot', 'futures']) {
      const m = paperMarketForAssetClass(ac);
      expect(m).not.toBeNull();
      expect(Object.keys(PAPER_MARKETS)).toContain(m as string);
    }
  });

  it('간편 모의투자에 칸이 없는 자산군은 null (없는 길을 있다고 하지 않는다)', () => {
    expect(paperMarketForAssetClass('kr_futures')).toBeNull();
    expect(paperMarketForAssetClass('kr_options')).toBeNull();
    expect(paperMarketForAssetClass('')).toBeNull();
    expect(paperMarketForAssetClass(null)).toBeNull();
    expect(paperMarketForAssetClass(undefined)).toBeNull();
    expect(paperMarketForAssetClass('wat')).toBeNull();
  });

  it('대소문자·공백은 서버가 준 그대로여도 걸린다', () => {
    expect(paperMarketForAssetClass(' CRYPTO ')).toBe('crypto');
  });

  it('★프로토타입 키를 자산군으로 착각하지 않는다★ 함수가 칸으로 새어 나가면 화면이 undefined 를 그린다', () => {
    expect(paperMarketForAssetClass('toString')).toBeNull();
    expect(paperMarketForAssetClass('constructor')).toBeNull();
    expect(paperMarketForAssetClass('hasOwnProperty')).toBeNull();
  });
});

describe('asPaperMarket (라우트 파라미터)', () => {
  it('실제 칸이면 그 칸', () => {
    for (const m of Object.keys(PAPER_MARKETS) as PaperMarket[]) {
      expect(asPaperMarket(m)).toBe(m);
    }
  });

  it('배열로 와도 첫 값을 본다(expo-router 가 같은 키를 두 번 받으면 배열이다)', () => {
    expect(asPaperMarket(['crypto', 'spot'])).toBe('crypto');
  });

  it('모르는 값·값 없음은 null → 화면은 종전 기본값으로 간다', () => {
    expect(asPaperMarket('stock')).toBeNull(); // 인스턴스 키는 칸 이름이 아니다
    expect(asPaperMarket('')).toBeNull();
    expect(asPaperMarket(undefined)).toBeNull();
    expect(asPaperMarket(null)).toBeNull();
    expect(asPaperMarket(7)).toBeNull();
    expect(asPaperMarket([])).toBeNull();
  });

  it('Object.prototype 키를 칸으로 착각하지 않는다', () => {
    expect(asPaperMarket('toString')).toBeNull();
    expect(asPaperMarket('constructor')).toBeNull();
  });
});

describe('paperPracticeTargets', () => {
  it('빠진 것이 없으면 칸도 0개', () => {
    const r = paperPracticeTargets([]);
    expect(r.targets).toEqual([]);
    expect(r.unavailable).toBe(0);
    expect(r.unavailableBreakdown).toBe('');
  });

  it('자산군별로 세고 처음 나온 차례를 지킨다', () => {
    const r = paperPracticeTargets([
      { asset_class: 'us_stock' },
      { asset_class: 'crypto' },
      { asset_class: 'us_stock' },
    ]);
    expect(r.targets.map((t) => t.market)).toEqual(['us_stock', 'crypto']);
    expect(r.targets.map((t) => t.count)).toEqual([2, 1]);
  });

  it('버튼 이름은 간편 모의투자 화면의 칸 이름 그대로다', () => {
    const r = paperPracticeTargets([{ asset_class: 'crypto' }]);
    expect(r.targets[0].label).toBe(PAPER_MARKETS.crypto.label);
  });

  it('칸이 없는 자산군은 따로 세고 이름을 지어내지 않는다', () => {
    const r = paperPracticeTargets([
      { asset_class: 'kr_futures' },
      { asset_class: 'crypto' },
      { asset_class: null },
    ]);
    expect(r.targets.map((t) => t.market)).toEqual(['crypto']);
    expect(r.unavailable).toBe(2);
    expect(r.unavailableBreakdown).toBe('국내 선물 1개 · 자산군 미상 1개');
  });

  it('null/undefined 목록에도 죽지 않는다', () => {
    expect(paperPracticeTargets(null).targets).toEqual([]);
    expect(paperPracticeTargets(undefined).unavailable).toBe(0);
  });
});

describe('paperPracticeNote', () => {
  it('빠진 것이 없으면 null — 덧붙일 사실이 없다', () => {
    expect(paperPracticeNote([])).toBeNull();
  });

  it('★칸이 하나도 없으면 null★ 갈 수 없는 곳을 가리키지 않는다', () => {
    expect(paperPracticeNote([{ asset_class: 'kr_futures' }])).toBeNull();
    expect(paperPracticeNote([{ asset_class: null }])).toBeNull();
  });

  it('칸 이름을 세어 적고, 별개의 계좌라는 것을 함께 말한다(§178)', () => {
    const note = paperPracticeNote([{ asset_class: 'crypto' }, { asset_class: 'us_stock' }]);
    expect(note).toContain(PAPER_ACCOUNT_TITLE);
    expect(note).toContain(PAPER_MARKETS.crypto.label);
    expect(note).toContain(PAPER_MARKETS.us_stock.label);
    expect(note).toContain('별개의 연습 계좌');
    // 「같은 계좌로 된다」는 말은 한 글자도 없어야 한다.
    expect(note).not.toContain('같은 계좌');
  });

  it('칸이 없는 몫이 섞여 있으면 그것도 있는 그대로 적는다', () => {
    const note = paperPracticeNote([{ asset_class: 'crypto' }, { asset_class: 'kr_options' }]);
    expect(note).toContain('국내 옵션 1개');
    expect(note).toContain('거기에도 칸이 없습니다');
  });
});

describe('버튼', () => {
  it('경로는 그 칸이 골라진 채 열린다', () => {
    const t = paperPracticeTargets([{ asset_class: 'spot' }]).targets[0];
    expect(practiceButtonPath(t)).toBe(`${PAPER_ACCOUNT_PATH}?market=spot`);
    // 그 경로의 파라미터는 화면이 다시 읽어 같은 칸으로 돌아온다(왕복이 맞는다).
    const back = asPaperMarket(practiceButtonPath(t).split('=')[1]);
    expect(back).toBe('spot');
  });

  it('글자에 칸 이름이 들어간다', () => {
    const t = paperPracticeTargets([{ asset_class: 'futures' }]).targets[0];
    expect(practiceButtonLabel(t)).toContain(PAPER_MARKETS.futures.label);
    expect(practiceButtonLabel(t)).toContain(PAPER_ACCOUNT_TITLE);
  });
});

// 「모의투자 성과」의 이동 버튼이 쓰는 한 벌 (조각 ㋐-2ᵃ¹ᵃ‴¹ᵐ³ᵃ³ᵈ⁴ᵃ²)
describe('보고 있던 칸으로 가는 경로·글자', () => {
  it('다섯 칸 전부 왕복이 맞는다 — 보낸 칸으로 되읽힌다', () => {
    for (const m of Object.keys(PAPER_MARKETS) as PaperMarket[]) {
      const path = paperAccountPathFor(m);
      expect(path.startsWith(`${PAPER_ACCOUNT_PATH}?market=`)).toBe(true);
      expect(asPaperMarket(path.split('=')[1])).toBe(m);
    }
  });

  it('다섯 칸 전부 버튼 글자가 «도착해서 보는 칸 이름» 을 담는다', () => {
    for (const m of Object.keys(PAPER_MARKETS) as PaperMarket[]) {
      const label = paperAccountLinkLabel(m);
      expect(label).toContain(PAPER_ACCOUNT_TITLE);
      expect(label).toContain(PAPER_MARKETS[m].label);
    }
  });

  // 모르는 칸이면 주소에 거짓 칸 이름을 남기지 않는다(§178). 프로토타입 속성도 칸이 아니다.
  it('표에 없는 값은 칸을 안 고르고, 글자도 지어내지 않는다', () => {
    for (const bogus of ['toString', 'hasOwnProperty', 'kr_futures', '']) {
      expect(paperAccountPathFor(bogus as PaperMarket)).toBe(PAPER_ACCOUNT_PATH);
      expect(paperAccountLinkLabel(bogus as PaperMarket)).toBe(PAPER_ACCOUNT_TITLE);
    }
  });

  it('「모의투자 매매」의 [빠진 계좌] 버튼과 같은 한 벌을 쓴다', () => {
    const t = paperPracticeTargets([{ asset_class: 'crypto' }]).targets[0];
    expect(practiceButtonPath(t)).toBe(paperAccountPathFor('crypto'));
    expect(practiceButtonLabel(t)).toBe(paperAccountLinkLabel('crypto'));
  });
});

// ── showsPracticeLink — 조회가 실패해도 연습으로 가는 길이 남는가 (조각 ㋐-2ᵃ¹ᵃ‴¹ᵐ³ᵃ³ᵈ⁴ᵃ²¹)
describe('showsPracticeLink', () => {
  it('성과를 받아 왔으면 보인다 (종전과 같은 자리)', () => {
    expect(showsPracticeLink({ loading: false, hasData: true, loadError: '' })).toBe(true);
  });

  // ★이 회차가 고친 자리★ 종전에는 `{!loading && data && …}` 안이라 여기서 false 였다.
  it('★조회가 실패해도 보인다★ — 그때가 오히려 연습하러 갈 자리다', () => {
    expect(
      showsPracticeLink({ loading: false, hasData: false, loadError: '네트워크 오류' }),
    ).toBe(true);
  });

  it('조회 중에는 안 보인다 — 스켈레톤 옆에서 깜빡이게 하지 않는다', () => {
    expect(showsPracticeLink({ loading: true, hasData: false, loadError: '' })).toBe(false);
    // 되받아 오는 중(앞 회차 숫자가 남아 있어도) 마찬가지다.
    expect(showsPracticeLink({ loading: true, hasData: true, loadError: '' })).toBe(false);
  });

  it('끝났는데 숫자도 사유도 없으면 안 보인다 (§178)', () => {
    expect(showsPracticeLink({ loading: false, hasData: false, loadError: '' })).toBe(false);
    // 공백뿐인 사유는 「사유가 있다」가 아니다.
    expect(showsPracticeLink({ loading: false, hasData: false, loadError: '   ' })).toBe(false);
  });

  it('실패 회차에도 [다시 시도] 의 자리를 뺏지 않는다 — 두 길이 함께 선다', () => {
    // EmptyState 는 액션을 한 자리만 받는다. 그 자리는 [다시 시도] 가 갖고,
    // 연습 링크는 그 밖에 선다 — 그래서 실패 상태에서 둘 다 true 여야 한다.
    const failed = { loading: false, hasData: false, loadError: '502 Bad Gateway' };
    expect(showsPracticeLink(failed)).toBe(true);
    expect(failed.loadError !== '').toBe(true); // EmptyState 가 뜨는 조건 그대로
  });

  it('실패해도 데려갈 칸은 보고 있던 칸이다 — 경로·글자가 같은 한 벌이다', () => {
    expect(paperAccountPathFor('crypto')).toBe('/paper-account?market=crypto');
    expect(paperAccountLinkLabel('crypto')).toContain('모의투자 (간편)');
  });
});

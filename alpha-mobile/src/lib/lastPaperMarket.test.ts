/**
 * lastPaperMarket — 간편 모의투자가 마지막 자산군을 기억하는가 (조각 ㋐-2ᵃ¹ᵃ‴¹ᵐ³ᵃ³ᵈ⁴)
 *
 * 못박는 것 셋:
 *  ⑴ `?market=` 이 기억을 **이긴다**(부른 쪽이 방금 가리킨 칸이다).
 *  ⑵ 기기에 깨진 글자가 남아 있어도 화면이 없는 칸으로 열리지 않는다.
 *  ⑶ 저장이 터져도 던지지 않는다 — 연습은 그대로 된다.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const store = new Map<string, string>();
let failRead = false;
let failWrite = false;

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (k: string) => {
      if (failRead) throw new Error('read failed');
      return store.has(k) ? store.get(k)! : null;
    },
    setItem: async (k: string, v: string) => {
      if (failWrite) throw new Error('write failed');
      store.set(k, v);
    },
  },
}));

import {
  DEFAULT_PAPER_MARKET,
  getLastPaperMarket,
  initialPaperMarket,
  rememberLastPaperMarket,
  restoredMarketNote,
  restoredPaperMarket,
  restoredPracticeMarketNote,
} from './lastPaperMarket';
import { PAPER_MARKETS, type PaperMarket } from '../api/client';

const ALL = Object.keys(PAPER_MARKETS) as PaperMarket[];

beforeEach(() => {
  store.clear();
  failRead = false;
  failWrite = false;
});

describe('initialPaperMarket — 처음 열 칸 (순수)', () => {
  it('`?market=` 이 있으면 그 칸으로 열고, 기억은 읽지 않는다', () => {
    for (const m of ALL) {
      expect(initialPaperMarket(m)).toEqual({ market: m, restore: false });
    }
  });

  it('expo-router 가 배열을 주면 첫 값을 쓴다', () => {
    expect(initialPaperMarket(['futures', 'crypto'])).toEqual({
      market: 'futures',
      restore: false,
    });
  });

  it('파라미터가 없거나 모르는 값이면 기본 칸 + 기억을 읽는다', () => {
    for (const v of [undefined, null, '', 'stock', 'toString', 42, {}]) {
      expect(initialPaperMarket(v)).toEqual({
        market: DEFAULT_PAPER_MARKET,
        restore: true,
      });
    }
  });

  it('기본 칸은 종전 화면과 같은 국내주식이다', () => {
    expect(DEFAULT_PAPER_MARKET).toBe('kr_stock');
  });
});

describe('기억하기 · 되살리기', () => {
  it('적은 칸을 그대로 되살린다 — 5자산군 전부', async () => {
    for (const m of ALL) {
      await rememberLastPaperMarket(m);
      expect(await getLastPaperMarket()).toBe(m);
    }
  });

  it('아무것도 안 적혔으면 null (기본 칸으로 간다)', async () => {
    expect(await getLastPaperMarket()).toBeNull();
  });

  it('지금은 없는 칸이 적혀 있으면 null — 빈 글자를 그리게 두지 않는다', async () => {
    store.set('paper_last_market', 'kr_bond');
    expect(await getLastPaperMarket()).toBeNull();
  });

  it('프로토타입 이름이 적혀 있어도 칸으로 통과하지 않는다', async () => {
    store.set('paper_last_market', 'toString');
    expect(await getLastPaperMarket()).toBeNull();
  });

  it('읽기가 터지면 null 이고 던지지 않는다', async () => {
    await rememberLastPaperMarket('crypto');
    failRead = true;
    await expect(getLastPaperMarket()).resolves.toBeNull();
  });

  it('쓰기가 터져도 던지지 않는다', async () => {
    failWrite = true;
    await expect(rememberLastPaperMarket('spot')).resolves.toBeUndefined();
  });

  it('칸이 아닌 값은 적지도 않는다 — 다음에 읽을 때 걸러야 할 것을 안 만든다', async () => {
    await rememberLastPaperMarket('toString' as PaperMarket);
    expect(store.has('paper_last_market')).toBe(false);
    expect(await getLastPaperMarket()).toBeNull();
  });
});

/**
 * restoredPaperMarket — 되살린 답이 «늦게» 왔을 때 지금 적용해도 되는가
 * (조각 ㋐-2ᵃ¹ᵃ‴¹ᵐ³ᵃ³ᵈ⁴ᵃ). 부르는 쪽은 이 답이 `null` 이 아닐 때만 칸을 바꾸고,
 * 그때 딸린 상태(입력한 수량 · 이미 받아 둔 성과)를 함께 되돌린다.
 */
describe('restoredPaperMarket', () => {
  it('기억이 없으면(못 읽었어도) 그냥 둔다', () => {
    expect(restoredPaperMarket({ remembered: null, current: 'kr_stock', picked: false }))
      .toBeNull();
  });

  it('고객이 이미 칸을 골랐으면 기억을 버린다 — 방금 누른 칸이 되돌아가면 안 된다', () => {
    expect(restoredPaperMarket({ remembered: 'crypto', current: 'us_stock', picked: true }))
      .toBeNull();
  });

  it('★되살릴 칸이 지금 칸과 같으면 «아무것도 하지 않는다»★ 같은 값이라 무해한 것이 아니다 — 부르는 쪽이 딸린 상태까지 되돌린다', () => {
    expect(restoredPaperMarket({ remembered: 'kr_stock', current: 'kr_stock', picked: false }))
      .toBeNull();
  });

  it('다른 칸이면 그 칸을 돌려준다', () => {
    expect(restoredPaperMarket({ remembered: 'crypto', current: 'kr_stock', picked: false }))
      .toBe('crypto');
  });

  it('기본값이 아닌 칸에서 열렸어도 같은 규칙이다 — 다섯 칸 전부', () => {
    for (const a of ALL) {
      for (const b of ALL) {
        expect(restoredPaperMarket({ remembered: a, current: b, picked: false }))
          .toBe(a === b ? null : a);
      }
    }
  });

  it('기기에 남은 글자를 거른 뒤 바로 이어 붙는다 — 없는 칸이면 그냥 둔다', async () => {
    store.set('paper_last_market', 'toString');
    const remembered = await getLastPaperMarket();
    expect(remembered).toBeNull();
    expect(restoredPaperMarket({ remembered, current: DEFAULT_PAPER_MARKET, picked: false }))
      .toBeNull();
  });
});

/**
 * 되살린 칸으로 열렸을 때 그 «이유»를 말하는가 (조각 ㋐-2ᵃ¹ᵃ‴¹ᵐ³ᵃ³ᵈ⁴ᵃ¹)
 *
 * 종전에는 「모의투자 성과」가 언제나 국내주식으로 열렸으므로 「내가 안 골랐는데
 * 왜 이 칸인가」가 생길 수 없었다. 기억을 되살리기 시작한 지금은 생긴다.
 */
describe('restoredMarketNote', () => {
  it('되살린 것이 없으면 «아무 말도 하지 않는다» — 고객이 직접 고른 칸을 설명하면 되레 시끄럽다', () => {
    expect(restoredMarketNote(null)).toBe('');
  });

  it('되살린 칸의 «이름»을 말한다 — 다섯 칸 전부, 빈 글자 0건', () => {
    for (const m of ALL) {
      const note = restoredMarketNote(m);
      expect(note).not.toBe('');
      expect(note).toContain(PAPER_MARKETS[m].label);
    }
  });

  it('기기에 남은 «지금은 없는 칸» 글자로 불려도 이름 없는 문장을 만들지 않는다', () => {
    expect(restoredMarketNote('gone_market' as PaperMarket)).toBe('');
    expect(restoredMarketNote('toString' as PaperMarket)).toBe('');
  });

  it('★되살릴 칸이 없다고 판정한 자리와 말이 맞는다★ restoredPaperMarket 이 null 이면 할 말도 없다', () => {
    for (const a of ALL) {
      const next = restoredPaperMarket({ remembered: a, current: a, picked: false });
      expect(next).toBeNull();
      expect(restoredMarketNote(next)).toBe('');
    }
  });
});

/**
 * 같은 물음을 «모의투자 (간편)» 연습 화면에서 (조각 ㋐-2ᵃ¹ᵃ‴¹ᵐ³ᵃ³ᵈ⁴ᵃ¹ᵇ)
 *
 * 성과 화면과 달리 칸이 되살아나면 **주문창까지 함께 새로 잡힌다** — 수량은 `1` 로
 * 돌아가고 종목은 그 자산군의 것으로 바뀐다. 그래서 문장이 한 마디 더 길다.
 */
describe('restoredPracticeMarketNote', () => {
  it('되살린 것이 없으면 아무 말도 하지 않는다', () => {
    expect(restoredPracticeMarketNote(null)).toBe('');
  });

  it('되살린 칸의 «이름»을 말한다 — 다섯 칸 전부, 빈 글자 0건', () => {
    for (const m of ALL) {
      const note = restoredPracticeMarketNote(m);
      expect(note).not.toBe('');
      expect(note).toContain(PAPER_MARKETS[m].label);
    }
  });

  it('★종목·수량이 함께 바뀐 사실을 말한다★ 이걸 빼면 고객은 「내가 적어 둔 수량이 왜 사라졌나」를 따로 묻는다', () => {
    for (const m of ALL) {
      expect(restoredPracticeMarketNote(m)).toContain('종목·수량');
    }
  });

  it('성과 화면 문장은 그 말을 «하지 않는다» — 그쪽은 보는 숫자만 바뀐다', () => {
    for (const m of ALL) {
      expect(restoredMarketNote(m)).not.toContain('종목·수량');
    }
  });

  it('지금은 없는 칸 글자로 불려도 이름 없는 문장을 만들지 않는다', () => {
    expect(restoredPracticeMarketNote('gone_market' as PaperMarket)).toBe('');
    expect(restoredPracticeMarketNote('toString' as PaperMarket)).toBe('');
  });

  it('★두 화면이 같은 잣대로 말한다★ 한쪽이 말하면 다른 쪽도 말하고, 침묵도 함께한다', () => {
    for (const v of [null, 'gone_market', 'toString', ...ALL]) {
      const m = v as PaperMarket | null;
      expect(restoredPracticeMarketNote(m) === '').toBe(restoredMarketNote(m) === '');
    }
  });

  it('restoredPaperMarket 이 null 이면 연습 화면도 할 말이 없다', () => {
    for (const a of ALL) {
      expect(restoredPracticeMarketNote(
        restoredPaperMarket({ remembered: a, current: a, picked: false }),
      )).toBe('');
    }
  });
});

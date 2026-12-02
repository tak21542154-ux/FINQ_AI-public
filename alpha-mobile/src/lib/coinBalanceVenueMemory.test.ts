/**
 * coinBalanceVenueMemory — 코인 홈이 고른 거래소를 기억하는가 (조각 ᵃ⁴-①′ᵐ¹ᶜ³ᵇ²)
 *
 * 못박는 것 넷:
 *  ⑴ 되살린 값은 **그대로 `?exchange=` 에 실린다** — 빗썸만 쓰는 고객이 매번 안 누른다.
 *  ⑵ 기기에 깨진 글자가 남아도 그것을 URL 에 싣지 않는다.
 *  ⑶ 끊긴 거래소는 잊는다 — 단 **잰 회차에만**(§178).
 *  ⑷ 저장/읽기가 터져도 던지지 않는다 — 잔고 조회는 그대로 된다.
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
    removeItem: async (k: string) => {
      if (failWrite) throw new Error('remove failed');
      store.delete(k);
    },
  },
}));

import {
  asVenueCode,
  forgetVenue,
  getRememberedVenue,
  rememberVenue,
  restoredVenueNote,
  staleRememberedVenue,
} from './coinBalanceVenueMemory';
// ★같은 수를 두 곳이 따로 세지 않는지 못박으려고 부른다★ 화면이 칩을 세우는 판정
//   그대로다 — 이 시험이 쓰는 것과 화면이 쓰는 것이 갈리면 못박는 뜻이 없다.
import { balanceVenueChoices } from './coinBalanceVenueChoices';

beforeEach(() => {
  store.clear();
  failRead = false;
  failWrite = false;
});

describe('asVenueCode — URL 에 실어도 되는 것만 통과시킨다', () => {
  it('거래소 코드는 소문자로 좁혀 통과한다', () => {
    expect(asVenueCode('bithumb')).toBe('bithumb');
    expect(asVenueCode('  Upbit ')).toBe('upbit');
    expect(asVenueCode('binance_spot')).toBe('binance_spot');
  });

  it('코드 생김새가 아닌 것은 전부 null 이다', () => {
    for (const bad of ['', '   ', 'a', '../../etc', 'up bit', 'UP*BIT', '한글', '9upbit', 'x'.repeat(33)]) {
      expect(asVenueCode(bad)).toBeNull();
    }
    for (const bad of [null, undefined, 3, {}, ['upbit']]) {
      expect(asVenueCode(bad)).toBeNull();
    }
  });
});

describe('기억하고 되살린다', () => {
  it('고른 곳을 적고 그대로 되살린다 — 다음에 안 눌러도 된다', async () => {
    await rememberVenue('bithumb');
    expect(await getRememberedVenue()).toBe('bithumb');
  });

  it('적을 때도 좁힌다 — 깨진 글자는 기기에 남지 않는다', async () => {
    await rememberVenue('../../etc');
    expect(await getRememberedVenue()).toBeNull();
  });

  it('예전 버전이 남긴 깨진 글자는 되살리지 않는다', async () => {
    store.set('coin_balance_venue', 'up bit');
    expect(await getRememberedVenue()).toBeNull();
  });

  it('기억이 없으면 null — 종전 동작(서버가 고름)으로 간다', async () => {
    expect(await getRememberedVenue()).toBeNull();
  });

  it('읽기·쓰기·지우기가 터져도 던지지 않는다', async () => {
    failRead = true;
    await expect(getRememberedVenue()).resolves.toBeNull();
    failRead = false;
    failWrite = true;
    await expect(rememberVenue('upbit')).resolves.toBeUndefined();
    await expect(forgetVenue()).resolves.toBeUndefined();
  });

  it('잊으면 다시 서버가 고르게 둔다', async () => {
    await rememberVenue('coinone');
    await forgetVenue();
    expect(await getRememberedVenue()).toBeNull();
  });
});

describe('staleRememberedVenue — 끊긴 거래소는 잊는다(잰 회차에만)', () => {
  it('연결 목록에 없으면 잊는다', () => {
    expect(staleRememberedVenue({ venue: 'bithumb', load: 'ok', linked: ['upbit'] })).toBe(true);
  });

  it('아직 연결돼 있으면 그대로 둔다', () => {
    expect(staleRememberedVenue({ venue: 'bithumb', load: 'ok', linked: ['upbit', 'bithumb'] })).toBe(false);
  });

  it('목록의 대소문자·공백이 달라도 같은 곳으로 본다', () => {
    expect(staleRememberedVenue({ venue: 'bithumb', load: 'ok', linked: [' Bithumb '] })).toBe(false);
  });

  it('★안 잰 회차에는 잊지 않는다★ — 조회 실패·예전 서버·빈 목록', () => {
    expect(staleRememberedVenue({ venue: 'bithumb', load: 'failed', linked: ['upbit'] })).toBe(false);
    expect(staleRememberedVenue({ venue: 'bithumb', load: 'ok', linked: null })).toBe(false);
    expect(staleRememberedVenue({ venue: 'bithumb', load: 'ok', linked: undefined })).toBe(false);
    expect(staleRememberedVenue({ venue: 'bithumb', load: 'ok', linked: [] })).toBe(false);
  });

  it('기억이 없으면 잊을 것도 없다', () => {
    expect(staleRememberedVenue({ venue: null, load: 'ok', linked: ['upbit'] })).toBe(false);
  });
});

describe('restoredVenueNote — 왜 이 계좌로 열렸는지 말한다', () => {
  it('서버가 그곳에서 읽었을 때만 말한다', () => {
    expect(restoredVenueNote('bithumb', 'bithumb')).toContain('지난번에 고른');
    expect(restoredVenueNote('bithumb', 'bithumb')).toContain('빗썸');
  });

  it('★어긋나면 아무 말도 안 한다★ 서버가 정한 곳을 보고 있는 것이다', () => {
    expect(restoredVenueNote('bithumb', 'upbit')).toBe('');
    expect(restoredVenueNote('bithumb', null)).toBe('');
    expect(restoredVenueNote('bithumb', undefined)).toBe('');
  });

  it('되살린 것이 없으면(고객이 직접 눌렀거나 기억이 없음) 빈 문자열', () => {
    expect(restoredVenueNote(null, 'bithumb')).toBe('');
    expect(restoredVenueNote('  ', 'bithumb')).toBe('');
  });

  /**
   * ★고를 칸이 없는데 「아래에서 고르세요」라고 하지 않는다★ (BACKLOG ᵈʳᵛ-o¹ᵇ⁸)
   * 아래 칩은 `balanceVenueChoices(...).length > 0` 일 때만 선다. 그 수를 안 보고
   * 길안내를 붙이면, 연결이 하나만 남은 고객은 **아무것도 없는 아래쪽**을 훑는다.
   */
  it('★아래에 설 칩이 0개면 길안내를 붙이지 않는다★', () => {
    const t = restoredVenueNote('bithumb', 'bithumb', 0);
    expect(t).toContain('지난번에 고른');
    expect(t).toContain('빗썸');
    expect(t).not.toContain('아래');
    expect(t).not.toContain('고르세요');
  });

  it('칩이 하나라도 서면 그때만 「아래에서 고르세요」를 붙인다', () => {
    expect(restoredVenueNote('bithumb', 'bithumb', 1)).toContain('다른 거래소는 아래에서 고르세요.');
    expect(restoredVenueNote('bithumb', 'bithumb', 2)).toContain('다른 거래소는 아래에서 고르세요.');
  });

  it('★안 잰 회차에는 가리키지 않는다★ 수를 안 넘기면 길안내가 없다', () => {
    expect(restoredVenueNote('bithumb', 'bithumb')).not.toContain('아래');
  });

  /**
   * ★전제 자체를 못박는다★ 「연결이 하나만 남았는데 기억은 살아 있는 회」가 실재한다 —
   * `staleRememberedVenue` 는 그 한 곳이 기억해 둔 그곳이면 기억을 **안 지우고**,
   * `balanceVenueChoices` 는 지금 보고 있는 곳을 빼므로 **0개**가 된다.
   */
  it('★전제★ 연결 하나만 남은 회 — 기억은 살아 있고 고를 칩은 0개다', () => {
    const balance = { exchange: 'bithumb', linked_exchanges: ['bithumb'] };
    expect(staleRememberedVenue({ venue: 'bithumb', load: 'ok', linked: balance.linked_exchanges })).toBe(false);
    expect(balanceVenueChoices(balance)).toHaveLength(0);
    expect(restoredVenueNote('bithumb', balance.exchange, balanceVenueChoices(balance).length)).not.toContain('아래');
  });

  it('★전제★ 예전 서버(목록 없음)도 칩이 0개다 — 그 회에도 길안내가 없다', () => {
    const balance = { exchange: 'bithumb' };
    expect(balanceVenueChoices(balance)).toHaveLength(0);
    expect(restoredVenueNote('bithumb', balance.exchange, balanceVenueChoices(balance).length)).not.toContain('고르세요');
  });
});

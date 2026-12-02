// 조각 ⓑ-1″ — 사라진 오류 배너를 게시판에서 다시 꺼내는 규칙(폰)
//
// ★PC(`alpha-desktop/src/lib/recentErrors.test.ts`)와 같은 규칙을 못박는다★
// 갈리는 것은 어디에 담긴 것인지 말하는 머리글 하나뿐이다.
import { describe, it, expect, vi } from 'vitest';
// 앱 공용 `recentErrors` 가 잡는 저장소. node 에는 RN 모듈이 없으므로 갈아 끼운다.
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn(async () => null),
    setItem: vi.fn(async () => {}),
    removeItem: vi.fn(async () => {}),
  },
}));

import type { RecentError } from './recentErrors';
import {
  createRecentErrorLog,
  mergeRecentErrorsByText,
  recentErrorSummary,
  recentErrorBlock,
  recentErrorStoredValue,
  recentErrorSettingsBody,
  RECENT_ERRORS_NONE,
  appendRecentErrorBlock,
  RECENT_ERRORS_HEADING,
  RECENT_ERRORS_WHERE,
  recentErrorClearConfirm,
  recentErrorClearedNote,
  upgradeStoredErrorText,
} from './recentErrors';

/** 시각 표기는 기기·로케일에 흔들리므로 테스트에서는 넣어 준다(규칙만 못박는다). */
const fmt = (ms: number) => `T${ms}`;

describe('createRecentErrorLog — 담는 규칙', () => {
  it('같은 사유는 줄을 늘리지 않고 횟수와 마지막 시각만 올린다', () => {
    const log = createRecentErrorLog();
    log.record('k1', '서버에 연결하지 못했습니다', 1_000);
    log.record('k1', '서버에 연결하지 못했습니다', 5_000);
    expect(log.list()).toHaveLength(1);
    expect(log.list()[0].count).toBe(2);
    expect(log.list()[0].firstAtMs).toBe(1_000);
    expect(log.list()[0].lastAtMs).toBe(5_000);
  });

  it('최근 것이 먼저 온다 — 길이에 걸려 잘릴 때 최근 것을 지키려는 순서다', () => {
    const log = createRecentErrorLog();
    log.record('a', 'A', 1);
    log.record('b', 'B', 2);
    expect(log.list().map((it) => it.key)).toEqual(['b', 'a']);
  });

  it('되풀이된 사유는 다시 앞으로 온다', () => {
    const log = createRecentErrorLog();
    log.record('a', 'A', 1);
    log.record('b', 'B', 2);
    log.record('a', 'A', 3);
    expect(log.list().map((it) => it.key)).toEqual(['a', 'b']);
  });

  it('넘치면 오래된 것부터 버린다', () => {
    const log = createRecentErrorLog(2);
    log.record('a', 'A', 1);
    log.record('b', 'B', 2);
    log.record('c', 'C', 3);
    expect(log.list().map((it) => it.key)).toEqual(['c', 'b']);
  });

  // ── 조각 ⓐ-1ᵃ¹′ᵃ — 한도 20칸의 세는 단위가 「열쇠」가 아니라 「고객이 읽는 문장」이다
  it('열쇠가 갈려도 고객이 읽는 문장이 같으면 한 줄이고 횟수가 는다', () => {
    const log = createRecentErrorLog();
    // 폰은 네트워크 실패가 네이티브·웹에서 서로 다른 글자로 오는데 문장은 하나로 모인다.
    log.record('crash:TypeError: Network request failed', '서버에 연결하지 못했습니다', 1_000);
    log.record('crash:Error: Failed to fetch', '서버에 연결하지 못했습니다', 5_000);
    const list = log.list();
    expect(list).toHaveLength(1);
    expect(list[0].count).toBe(2);
    expect(list[0].firstAtMs).toBe(1_000);
    expect(list[0].lastAtMs).toBe(5_000);
    // 담긴 줄의 열쇠는 **처음 담을 때 것 그대로** — 이미 담아 둔 7일치가 딴 줄이 되지 않는다.
    expect(list[0].key).toBe('crash:TypeError: Network request failed');
  });

  it('갈린 줄이 한도를 두 칸 먹지 않는다 — 다른 오류가 먼저 밀려나지 않는다', () => {
    const log = createRecentErrorLog(2);
    log.record('k1', '서버에 연결하지 못했습니다', 1);
    log.record('k2', '서버에 연결하지 못했습니다', 2);
    log.record('b', '어제 겪은 다른 오류', 3);
    expect(log.list().map((e) => e.text)).toEqual([
      '어제 겪은 다른 오류',
      '서버에 연결하지 못했습니다',
    ]);
  });

  it('문장이 다르면 모으지 않는다', () => {
    const log = createRecentErrorLog();
    log.record('k1', 'A', 1);
    log.record('k2', 'B', 2);
    expect(log.list()).toHaveLength(2);
  });

  it('모인 줄도 최근 자리로 온다', () => {
    const log = createRecentErrorLog();
    log.record('k1', 'A', 1);
    log.record('b', 'B', 2);
    log.record('k2', 'A', 3);
    expect(log.list().map((e) => e.text)).toEqual(['A', 'B']);
  });

  // ── 조각 ⓐ-1ᵃ¹′ᵃ²′ — 앱을 올려 다듬는 규칙이 바뀌면 담긴 줄이 옛 글자로 남았다
  it('★앱을 올려 문장이 바뀌면 목록도 고객이 방금 본 글자를 보여 준다★', () => {
    const log = createRecentErrorLog();
    // 멈춘 화면의 열쇠는 다듬기 전 원문이라 앱을 올려도 그대로인데, `text` 는 새 규칙으로 바뀐다.
    log.record('crash:TypeError: Network request failed', '서버에 연결하지 못했습니다', 1_000);
    log.record(
      'crash:TypeError: Network request failed',
      '서버에 연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요',
      5_000,
    );
    const list = log.list();
    expect(list).toHaveLength(1);
    expect(list[0].text).toBe('서버에 연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요');
    // ★§178★ 없던 되풀이를 만들지 않는다 — 거둘 줄이 없으면 종전과 한 글자도 다르지 않다.
    expect(list[0].count).toBe(2);
    expect(list[0].firstAtMs).toBe(1_000);
    expect(list[0].lastAtMs).toBe(5_000);
    expect(list[0].key).toBe('crash:TypeError: Network request failed');
  });

  it('★바뀐 문장을 이미 다른 줄이 갖고 있으면 거둬들여 한 줄로 만든다★', () => {
    const log = createRecentErrorLog();
    // 배너는 새 규칙 문장으로 이미 한 줄을 갖고 있고, 멈춘 화면은 옛 규칙 문장으로 담겨 있다.
    log.record('k-new', '서버에 연결하지 못했습니다', 1_000);
    log.record('crash:X', '서버에 연결할 수 없습니다', 2_000);
    // 앱을 올린 뒤 같은 오류가 또 났다 — 열쇠는 그대로인데 문장이 배너 쪽과 같아진다.
    log.record('crash:X', '서버에 연결하지 못했습니다', 3_000);
    const list = log.list();
    expect(list).toHaveLength(1);
    expect(list[0].text).toBe('서버에 연결하지 못했습니다');
    // 더하는 것은 두 줄에 실제로 적혀 있던 횟수와 이번 한 번뿐이다.
    expect(list[0].count).toBe(3);
    expect(list[0].firstAtMs).toBe(1_000);
    expect(list[0].lastAtMs).toBe(3_000);
    // 살아남는 열쇠는 **이번 실행이 실제로 담는 열쇠**다.
    expect(list[0].key).toBe('crash:X');
  });

  it('clear 뒤에 같은 문장을 다시 담으면 지운 횟수가 되살아나지 않는다', () => {
    const log = createRecentErrorLog();
    log.record('k1', 'A', 1);
    log.record('k2', 'A', 2);
    log.clear();
    log.record('k3', 'A', 3);
    const list = log.list();
    expect(list).toHaveLength(1);
    expect(list[0].count).toBe(1);
    expect(list[0].key).toBe('k3');
  });

  it('clear 하면 비워진다', () => {
    const log = createRecentErrorLog();
    log.record('a', 'A', 1);
    log.clear();
    expect(log.list()).toEqual([]);
  });
});

describe('recentErrorSummary — 없는 것은 말하지 않는다', () => {
  it('담긴 것이 없으면 null 이다(화면은 그 줄을 안 그린다)', () => {
    expect(recentErrorSummary([])).toBeNull();
  });

  it('되풀이가 없으면 건수만 적는다', () => {
    const log = createRecentErrorLog();
    log.record('a', 'A', 1);
    log.record('b', 'B', 2);
    expect(recentErrorSummary(log.list())).toBe('최근 오류 2건');
  });

  it('배너가 문지기에 막혀 안 떴어도 일어난 횟수를 센다', () => {
    const log = createRecentErrorLog();
    log.record('a', 'A', 1);
    log.record('a', 'A', 2);
    log.record('a', 'A', 3);
    expect(recentErrorSummary(log.list())).toBe('최근 오류 1건 · 모두 3번 일어났습니다');
  });
});

describe('recentErrorBlock — 본문에 붙일 원문', () => {
  it('담을 게 없으면 빈 문자열이다', () => {
    expect(recentErrorBlock([], 2_000, fmt)).toEqual({ text: '', omitted: 0 });
  });

  it('머리글은 「이 폰에서」라고 적는다 — PC 것을 그대로 베끼지 않는다', () => {
    expect(RECENT_ERRORS_HEADING).toBe('--- 이 폰에서 최근에 뜬 오류 ---');
    expect(RECENT_ERRORS_HEADING).not.toContain('PC');
  });

  it('한 번만 난 오류에는 횟수를 적지 않는다', () => {
    const log = createRecentErrorLog();
    log.record('a', '서버에 연결하지 못했습니다', 7);
    const block = recentErrorBlock(log.list(), 2_000, fmt);
    expect(block.text).toBe(`${RECENT_ERRORS_HEADING}\n- [T7] 서버에 연결하지 못했습니다`);
    expect(block.omitted).toBe(0);
  });

  it('되풀이된 오류에는 횟수와 처음 시각을 적는다', () => {
    const log = createRecentErrorLog();
    log.record('a', '실패', 7);
    log.record('a', '실패', 9);
    const block = recentErrorBlock(log.list(), 2_000, fmt);
    expect(block.text).toContain('- [T9] 실패 (2번 일어남, 처음 T7)');
  });

  it('길이에 걸려 뺀 것이 있으면 뺐다고 적는다 — 조용히 자르지 않는다', () => {
    const log = createRecentErrorLog();
    log.record('a', 'A'.repeat(60), 1);
    log.record('b', 'B'.repeat(60), 2);
    const block = recentErrorBlock(log.list(), 120, fmt);
    expect(block.omitted).toBe(1);
    expect(block.text).toContain('길이 제한으로 오래된 1건은 빠졌습니다');
    // ★지키는 것은 최근 것이다★
    expect(block.text).toContain('B'.repeat(60));
    expect(block.text).not.toContain('A'.repeat(60));
  });

  it('만든 원문은 주어진 길이를 넘지 않는다', () => {
    const log = createRecentErrorLog();
    // 서로 다른 오류 스무 가지다 — 문장이 같으면 이제 한 줄로 모인다(조각 ⓐ-1ᵃ¹′ᵃ).
    for (let i = 0; i < 20; i += 1) log.record(`k${i}`, `오류 ${i} ${'가'.repeat(40)}`, i);
    const block = recentErrorBlock(log.list(), 300, fmt);
    expect(block.text.length).toBeLessThanOrEqual(300);
    expect(block.omitted).toBeGreaterThan(0);
  });

  it('자리가 아예 없으면 아무것도 붙이지 않고 전부 뺐다고 센다', () => {
    const log = createRecentErrorLog();
    log.record('a', 'A'.repeat(100), 1);
    const block = recentErrorBlock(log.list(), 10, fmt);
    expect(block).toEqual({ text: '', omitted: 1 });
  });
});

describe('appendRecentErrorBlock — 고객이 적어 둔 글은 한 글자도 안 지운다', () => {
  it('뒤에 잇기만 한다', () => {
    expect(appendRecentErrorBlock('버튼이 안 눌려요', 'BLOCK')).toBe('버튼이 안 눌려요\n\nBLOCK\n');
  });

  it('본문이 비어 있으면 덩어리만 남는다', () => {
    expect(appendRecentErrorBlock('   \n', 'BLOCK')).toBe('BLOCK\n');
  });

  it('붙일 것이 없으면 원문 그대로다', () => {
    expect(appendRecentErrorBlock('그대로', '')).toBe('그대로');
  });
});

describe('RECENT_ERRORS_WHERE — 어디에 있는 기록인지 그대로 적는다(§178)', () => {
  it('서버로 보내진 적이 없다는 사실과, 어디에 얼마나 남는지를 적는다', () => {
    expect(RECENT_ERRORS_WHERE).toContain('서버로 보내진 적이 없어');
    expect(RECENT_ERRORS_WHERE).toContain('이 폰에만 7일간 남습니다');
  });

  it('거짓이 된 옛 문구를 남겨 두지 않는다 — 이제 앱을 꺼도 안 사라진다', () => {
    expect(RECENT_ERRORS_WHERE).not.toContain('앱을 끄면 사라집니다');
  });

  it('접수되었다고 말하지 않는다', () => {
    expect(RECENT_ERRORS_WHERE).not.toContain('접수되었');
  });
});

describe('hydrate — 앱을 껐다 켜도 지난 실행의 오류가 그대로 있다(조각 ⓑ-1‴)', () => {
  /** 폰의 저장소처럼 **비동기**인 가짜. 읽기를 일부러 늦출 수 있다. */
  function fakeStore(seed: RecentError[] = [], delayMs = 0) {
    let saved = [...seed];
    return {
      saved: () => saved,
      store: {
        load: async () => {
          if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
          return [...saved];
        },
        save: async (items: RecentError[]) => {
          saved = items.map((i) => ({ ...i }));
        },
      },
    };
  }

  const AT = 1_800_000_000_000;
  const seed = (over: Partial<RecentError> = {}): RecentError => ({
    key: 'k', text: '연결이 끊겼습니다', firstAtMs: AT, lastAtMs: AT, count: 1, ...over,
  });

  it('저장소를 안 주면 예전과 한 글자도 다르지 않다', async () => {
    const log = createRecentErrorLog();
    await log.hydrate();
    expect(log.list()).toEqual([]);
    log.record('a', 'ㄱ', 1);
    expect(log.list()).toHaveLength(1);
  });

  // ── 조각 ⓐ-1ᵃ¹′ᵃ — 이미 갈린 채로 담겨 있던 7일치도 읽어 올 때 한 줄로 모인다
  it('이미 갈린 채 담겨 있던 줄은 읽어 올 때 한 줄로 모이고, 저장소에도 한 줄로 남는다', async () => {
    const { store, saved } = fakeStore([
      seed({ key: 'crash:TypeError: Network request failed', lastAtMs: AT - 2_000, firstAtMs: AT - 2_000 }),
      seed({ key: 'crash:Error: Failed to fetch', firstAtMs: AT - 1_000, lastAtMs: AT - 1_000, count: 3 }),
    ]);
    const log = createRecentErrorLog(20, { store, now: () => AT });
    await log.hydrate();
    const got = log.list();
    expect(got).toHaveLength(1);
    expect(got[0].count).toBe(4); // 1 + 3 — 지어내지 않고 담긴 값만 더한다
    expect(got[0].firstAtMs).toBe(AT - 2_000);
    expect(got[0].lastAtMs).toBe(AT - 1_000);
    expect(saved()).toHaveLength(1); // 갈린 줄이 계속 칸을 먹지 않는다
  });

  it('읽어 오는 사이에 같은 문장이 다른 열쇠로 나도 줄이 갈리지 않는다', async () => {
    const { store } = fakeStore([seed({ key: 'crash:Error: Failed to fetch', count: 2 })], 10);
    const log = createRecentErrorLog(20, { store, now: () => AT });
    const p = log.hydrate();
    log.record('crash:TypeError: Network request failed', '연결이 끊겼습니다', AT + 5);
    await p;
    const got = log.list();
    expect(got).toHaveLength(1);
    expect(got[0].count).toBe(3); // 지난 실행 2번 + 방금 1번
    expect(got[0].lastAtMs).toBe(AT + 5);
  });

  it('지난 실행에 담긴 것을 읽어 온다', async () => {
    const { store } = fakeStore([seed({ key: 'a', text: '지난 오류' })]);
    const log = createRecentErrorLog(20, { store, now: () => AT });
    expect(log.list()).toEqual([]); // 아직 안 읽었다 — 없는 것을 있는 척하지 않는다
    await log.hydrate();
    expect(log.list().map((i) => i.text)).toEqual(['지난 오류']);
  });

  it('두 번 불러도 한 번만 읽는다', async () => {
    const { store } = fakeStore([seed({ key: 'a' })]);
    const spy = vi.spyOn(store, 'load');
    const log = createRecentErrorLog(20, { store, now: () => AT });
    await Promise.all([log.hydrate(), log.hydrate()]);
    await log.hydrate();
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('읽어 오는 사이에 난 오류를 읽어 온 것이 덮지 않는다', async () => {
    const { store } = fakeStore([seed({ key: 'old', text: '지난 오류' })], 10);
    const log = createRecentErrorLog(20, { store, now: () => AT });
    const p = log.hydrate();
    log.record('new', '방금 오류', AT + 5);
    await p;
    expect(log.list().map((i) => i.key).sort()).toEqual(['new', 'old']);
  });

  it('읽어 오는 사이에 같은 오류가 또 나면 횟수를 더한다 — 줄이 둘로 갈리지 않는다', async () => {
    const { store } = fakeStore([seed({ key: 'a', text: '옛 문장', firstAtMs: AT - 9999, lastAtMs: AT - 9999, count: 2 })], 10);
    const log = createRecentErrorLog(20, { store, now: () => AT });
    const p = log.hydrate();
    log.record('a', '이번 문장', AT);
    await p;
    const got = log.list();
    expect(got).toHaveLength(1);
    expect(got[0].count).toBe(3);
    expect(got[0].firstAtMs).toBe(AT - 9999);
    expect(got[0].lastAtMs).toBe(AT);
    // 고객이 방금 화면에서 본 글자를 쓴다.
    expect(got[0].text).toBe('이번 문장');
  });

  // ── 조각 ⓐ-1ᵃ¹′ᵃ² — 덮어쓸 문장을 이미 다른 줄이 갖고 있으면 그 줄을 거둬들인다
  it('앱을 올려 다듬는 규칙이 바뀌어도 같은 문장이 두 줄로 남지 않는다', async () => {
    const { store, saved } = fakeStore(
      [
        // 지난 실행(옛 버전)이 이 열쇠로 담아 둔 줄 — 문장은 옛 규칙으로 다듬어졌다.
        seed({
          key: 'crash:TypeError: Network request failed',
          text: '옛 문장',
          firstAtMs: AT - 9_000,
          lastAtMs: AT - 9_000,
          count: 2,
        }),
        // 다른 열쇠로 담겨 있던, 이번 버전이 쓰는 바로 그 문장.
        seed({
          key: 'crash:Error: Failed to fetch',
          firstAtMs: AT - 5_000,
          lastAtMs: AT - 5_000,
          count: 3,
        }),
      ],
      10,
    );
    const log = createRecentErrorLog(20, { store, now: () => AT });
    const p = log.hydrate();
    // 이번 실행은 같은 열쇠를 **새 문장**으로 담는다(다듬는 규칙이 바뀌었다).
    log.record('crash:TypeError: Network request failed', '연결이 끊겼습니다', AT);
    await p;
    const got = log.list();
    expect(got).toHaveLength(1);
    expect(got[0].text).toBe('연결이 끊겼습니다');
    expect(got[0].count).toBe(6); // 2 + 3 + 방금 1 — 담겨 있던 값만 더한다(§178)
    expect(got[0].firstAtMs).toBe(AT - 9_000);
    expect(got[0].lastAtMs).toBe(AT);
    // 저장소도 한 줄 — 같은 문장이 스무 칸 중 두 칸을 먹지 않는다.
    expect(saved()).toHaveLength(1);
    expect(saved()[0].count).toBe(6);
  });

  it('거둬들일 줄이 없으면 종전과 같다 — 없던 횟수를 만들지 않는다', async () => {
    const { store } = fakeStore(
      [seed({ key: 'a', text: '옛 문장', firstAtMs: AT - 9_000, lastAtMs: AT - 9_000, count: 2 })],
      10,
    );
    const log = createRecentErrorLog(20, { store, now: () => AT });
    const p = log.hydrate();
    log.record('a', '이번 문장', AT);
    await p;
    const got = log.list();
    expect(got).toHaveLength(1);
    expect(got[0].count).toBe(3);
    expect(got[0].text).toBe('이번 문장');
  });

  it('읽어 오는 사이에 지웠으면 되살리지 않는다', async () => {
    const { store } = fakeStore([seed({ key: 'a' })], 10);
    const log = createRecentErrorLog(20, { store, now: () => AT });
    const p = log.hydrate();
    log.clear();
    await p;
    expect(log.list()).toEqual([]);
  });

  it('읽다가 던져도 앱이 멈추지 않는다 — 이번 실행 기록은 그대로다', async () => {
    const log = createRecentErrorLog(20, {
      store: { load: async () => { throw new Error('저장소 차단'); }, save: async () => {} },
      now: () => AT,
    });
    log.record('a', 'ㄱ', AT);
    await expect(log.hydrate()).resolves.toBeUndefined();
    expect(log.list()).toHaveLength(1);
  });

  it('담을 때마다 저장소에 남는다 — 앱을 끄면 사라지던 것이 사라졌다', async () => {
    const f = fakeStore();
    const log = createRecentErrorLog(20, { store: f.store, now: () => AT });
    log.record('a', 'ㄱ', AT);
    log.record('a', 'ㄱ', AT + 1);
    await Promise.resolve();
    expect(f.saved()).toHaveLength(1);
    expect(f.saved()[0].count).toBe(2);
  });

  it('지우면 저장소에서도 비운다 — 되살아나면 「안 지워졌다」고 본다', async () => {
    const f = fakeStore([seed({ key: 'a' })]);
    const log = createRecentErrorLog(20, { store: f.store, now: () => AT });
    await log.hydrate();
    log.clear();
    await Promise.resolve();
    expect(f.saved()).toEqual([]);
  });

  it('읽어 온 것까지 합쳐 한도(20건)를 넘기지 않는다', async () => {
    // 서로 다른 문장 스물다섯 가지 — 한도가 세는 단위가 문장이다(조각 ⓐ-1ᵃ¹′ᵃ).
    const many = Array.from({ length: 25 }, (_, i) =>
      seed({ key: `k${i}`, text: `오류 ${i}`, lastAtMs: AT + i }),
    );
    const { store } = fakeStore(many);
    const log = createRecentErrorLog(20, { store, now: () => AT });
    await log.hydrate();
    expect(log.list()).toHaveLength(20);
    // 오래된 것부터 버린다 — 최근 것이 남는다.
    expect(log.list()[0].key).toBe('k24');
  });

  // ★앱이 켜지며 바로 멈춘 회★ 그때 서는 것은 오류 화면(`AppErrorBoundary`)이고,
  //   `hydrate` 를 부르는 배너(`GlobalErrorToast`)는 그 화면에 없다. 그래서 담아 둔
  //   7일치를 **아직 한 줄도 안 읽은 채** `record` 가 먼저 돈다. `persist` 는 지금
  //   메모리에 있는 것으로 저장소를 통째로 덮어쓰므로, 담는 일이 곧 지우는 일이 됐다.
  it('읽어 오기 전에 담아도 저장소의 7일치를 지우지 않는다', async () => {
    const f = fakeStore([
      seed({ key: 'old1', text: '지난주 오류 ㄱ' }),
      seed({ key: 'old2', text: '지난주 오류 ㄴ' }),
    ]);
    const log = createRecentErrorLog(20, { store: f.store, now: () => AT });

    // `hydrate` 를 부른 자리가 0곳인 채로 멈춘 오류를 담는다.
    log.record('crash', '앱이 멈췄습니다 — 새로 고침', AT + 1);

    // 담는 것만으로 저장소가 이번 한 건이 되어 버리면 안 된다.
    await log.hydrate();
    const texts = f.saved().map((i) => i.text).sort();
    expect(texts).toEqual(['앱이 멈췄습니다 — 새로 고침', '지난주 오류 ㄱ', '지난주 오류 ㄴ']);
    expect(log.list()).toHaveLength(3);
  });

  // ★지운 것은 되살아나지 않는다★ 위 고침이 `clear` 와 부딪히지 않는 것을 못박는다.
  it('담은 뒤 지우면 저장소도 빈다', async () => {
    const f = fakeStore([seed({ key: 'old1', text: '지난주 오류 ㄱ' })]);
    const log = createRecentErrorLog(20, { store: f.store, now: () => AT });
    log.record('crash', '앱이 멈췄습니다', AT + 1);
    log.clear();
    await log.hydrate();
    expect(log.list()).toEqual([]);
    expect(f.saved()).toEqual([]);
  });
});

describe('recentErrorClearConfirm — 지우기는 되묻는다', () => {
  const item = (key: string): RecentError => ({ key, text: key, firstAtMs: 1, lastAtMs: 1, count: 1 });

  it('지울 것이 없으면 null — 손잡이 자체를 안 그린다', () => {
    expect(recentErrorClearConfirm([])).toBeNull();
  });

  it('건수와 함께, 되돌릴 수 없다는 사실을 적는다', () => {
    const text = recentErrorClearConfirm([item('a'), item('b')]);
    expect(text).toContain('2건');
    expect(text).toContain('다시 볼 수 없습니다');
  });

  it('서버에 있는 기록인 척하지 않는다', () => {
    const text = recentErrorClearConfirm([item('a')]) || '';
    expect(text).toContain('서버에 없는 기록');
    expect(text).not.toContain('휴지통');
  });

  it('★PC 가 아니라 이 폰이라고 적는다★ 같은 사실을 기기에 맞는 말로 한다', () => {
    const text = recentErrorClearConfirm([item('a')]) || '';
    expect(text).toContain('이 폰');
    expect(text).not.toContain('PC');
  });
});

describe('recentErrorClearedNote — 지운 뒤에 남기는 한 줄', () => {
  it('지운 것이 없으면 null', () => {
    expect(recentErrorClearedNote(0, false)).toBeNull();
    expect(recentErrorClearedNote(-1, false)).toBeNull();
  });

  it('몇 건을 어디에서 지웠는지 적는다', () => {
    const text = recentErrorClearedNote(3, false) || '';
    expect(text).toContain('3건');
    expect(text).toContain('이 폰');
  });

  it('본문에 안 붙였으면 본문 이야기를 꺼내지 않는다', () => {
    expect(recentErrorClearedNote(3, false)).not.toContain('본문');
  });

  it('★본문에 이미 붙였으면 그것까지 지웠다고 하지 않는다★', () => {
    const text = recentErrorClearedNote(3, true) || '';
    expect(text).toContain('본문에 이미 붙인 내용은 그대로 있습니다');
    expect(text).toContain('본문에서 지워 주세요');
  });
});

describe('clear() — 담아 둔 곳이 실제로 비고, 저장소에서 되살아나지 않는다', () => {
  it('지우면 목록이 비고 저장소에도 빈 것이 담긴다', async () => {
    const saved: string[] = [];
    const store = {
      load: async () => [] as RecentError[],
      save: async (items: RecentError[]) => { saved.push(JSON.stringify(items)); },
    };
    const log = createRecentErrorLog(20, { store, now: () => 1_000 });
    log.record('a', '가', 1_000);
    log.record('b', '나', 1_000);
    expect(log.list()).toHaveLength(2);
    log.clear();
    expect(log.list()).toHaveLength(0);
    // ★되살아나면 고객은 「안 지워졌다」고 본다★ 마지막으로 담긴 것이 빈 목록이어야 한다.
    await Promise.resolve();
    expect(saved[saved.length - 1]).toBe('[]');
  });
});

// ── 조각 ⓑ-3ᵇ — 설정 화면에서 「이 폰에 무엇이 담겨 있나」를 보고 지우는 규칙 ──
describe('recentErrorStoredValue — 설정 줄의 오른쪽 값', () => {
  const at = (n: number): RecentError =>
    ({ key: `k${n}`, text: `오류${n}`, firstAtMs: 1_000, lastAtMs: 1_000, count: 1 });

  it('★담긴 것이 없어도 적는다★ 「없다」와 「안 보여 준다」는 다르다', () => {
    expect(recentErrorStoredValue([])).toBe('없음');
  });

  it('담겨 있으면 건수를 적는다', () => {
    expect(recentErrorStoredValue([at(1), at(2)])).toBe('2건');
  });
});

describe('recentErrorSettingsBody — 설정에서 열어 볼 본문', () => {
  const one = (text: string): RecentError =>
    ({ key: text, text, firstAtMs: 1_000, lastAtMs: 1_000, count: 1 });

  it('없으면 「없다」로 끝내지 않고 무엇이 담기게 되는지까지 적는다', () => {
    const body = recentErrorSettingsBody([]);
    expect(body).toBe(RECENT_ERRORS_NONE);
    expect(body).toContain('7일');
    // ★§178★ 서버에 있는 기록인 것처럼 읽히면 안 된다.
    expect(body).toContain('서버로 보내지 않습니다');
  });

  it('★건수가 아니라 무엇이 담겼는지를 보여 준다★', () => {
    const body = recentErrorSettingsBody([one('통신이 끊겼습니다')], 1_200, () => '');
    expect(body).toContain('통신이 끊겼습니다');
    expect(body).toContain(RECENT_ERRORS_HEADING);
    // 어디에 있는 기록인지도 같이 적는다.
    expect(body).toContain(RECENT_ERRORS_WHERE);
  });

  it('길이에 걸려 뺀 것이 있으면 뺐다고 적는다(조용히 자르지 않는다)', () => {
    const items = Array.from({ length: 5 }, (_, i) => one(`아주아주 긴 오류 문장 ${i}`));
    const body = recentErrorSettingsBody(items, 90, () => '');
    expect(body).toContain('빠졌습니다');
  });

  it('★한 줄도 못 담아도 「없다」고 하지 않는다★', () => {
    const body = recentErrorSettingsBody([one('가'.repeat(300))], 40, () => '');
    expect(body).not.toContain(RECENT_ERRORS_NONE);
    expect(body).toContain('1건이 담겨 있습니다');
    expect(body).toContain('오류신고·건의');
  });
});

describe('mergeRecentErrorsByText — 같은 문장은 한 줄로 모아 보여 준다 (조각 ⓐ-1ᵃ¹′)', () => {
  /** 담기는 꼴 그대로 만든다 — 열쇠는 다듬기 전 원문, 문장은 다듬은 것. */
  const row = (
    key: string,
    text: string,
    count: number,
    firstAtMs: number,
    lastAtMs = firstAtMs,
  ): RecentError => ({ key, text, count, firstAtMs, lastAtMs });

  it('★실측 ①★ 폰에서 실제로 겹치는 꼴 — 네이티브·웹의 네트워크 실패가 한 문장이 된다', () => {
    // `NETWORK_FAIL_TEXT` 가 `Network request failed`(네이티브)·`Failed to fetch`(웹)를
    // 하나로 모으므로 열쇠는 갈리는데 고객이 읽는 문장은 같다.
    const items = [
      row('crash:TypeError: Network request failed', '화면을 그리다가 오류가 나서 멈췄습니다 — 통신이 원활하지 않습니다', 1, 5_000),
      row('crash:Error: Failed to fetch', '화면을 그리다가 오류가 나서 멈췄습니다 — 통신이 원활하지 않습니다', 1, 1_000),
    ];
    const merged = mergeRecentErrorsByText(items);
    expect(merged).toHaveLength(1);
    expect(merged[0].count).toBe(2);
    expect(merged[0].firstAtMs).toBe(1_000);
    expect(merged[0].lastAtMs).toBe(5_000);
  });

  it('모인 줄은 그 문장을 가장 최근에 본 자리에 선다(최근 것이 먼저인 순서를 지킨다)', () => {
    const items = [row('k3', 'C', 1, 30), row('k1', 'A', 1, 20), row('k2', 'A', 1, 10)];
    expect(mergeRecentErrorsByText(items).map((e) => e.text)).toEqual(['C', 'A']);
  });

  it('원본을 고치지 않는다 — 담긴 줄은 그대로 남는다', () => {
    const items = [row('k1', 'A', 1, 20), row('k2', 'A', 2, 10)];
    mergeRecentErrorsByText(items);
    expect(items[0].count).toBe(1);
    expect(items[1].count).toBe(2);
  });

  it('★§178★ 횟수가 숫자가 아닌 줄을 1로 세지 않는다', () => {
    const bad = { key: 'k2', text: 'A', count: undefined as unknown as number, firstAtMs: 10, lastAtMs: 10 };
    const merged = mergeRecentErrorsByText([row('k1', 'A', 3, 20), bad]);
    expect(merged).toHaveLength(1);
    expect(merged[0].count).toBe(3);
  });

  it('★§178★ 쓸 수 있는 횟수가 하나도 없으면 0 이라고 우기지 않고 원래 값을 둔다', () => {
    const bad = (key: string): RecentError => ({ key, text: 'A', count: NaN, firstAtMs: 10, lastAtMs: 10 });
    const merged = mergeRecentErrorsByText([bad('k1'), bad('k2')]);
    expect(merged).toHaveLength(1);
    expect(Number.isNaN(merged[0].count)).toBe(true);
  });

  it('★§178★ 시각이 숫자가 아니면 읽을 수 있는 쪽을 남긴다', () => {
    const merged = mergeRecentErrorsByText([
      { key: 'k1', text: 'A', count: 1, firstAtMs: NaN, lastAtMs: NaN },
      row('k2', 'A', 1, 1_000, 2_000),
    ]);
    expect(merged[0].firstAtMs).toBe(1_000);
    expect(merged[0].lastAtMs).toBe(2_000);
  });

  it('줄이 하나뿐이면 종전과 같은 값이다 — 없는 되풀이를 만들지 않는다', () => {
    const items = [row('k1', 'A', 1, 10)];
    expect(mergeRecentErrorsByText(items)).toEqual(items);
  });

  it('서로 다른 문장은 모으지 않는다 — 배너 기록과도 섞이지 않는다', () => {
    const items = [
      row('통신이 원활하지 않습니다', '오류가 발생했습니다 — 통신이 원활하지 않습니다', 1, 20),
      row('crash:TypeError: Network request failed', '화면을 그리다가 오류가 나서 멈췄습니다 — 통신이 원활하지 않습니다', 1, 10),
    ];
    expect(mergeRecentErrorsByText(items)).toHaveLength(2);
  });

  it('빈 목록·없는 값에도 터지지 않는다', () => {
    expect(mergeRecentErrorsByText([])).toEqual([]);
    expect(mergeRecentErrorsByText(null)).toEqual([]);
    expect(mergeRecentErrorsByText(undefined)).toEqual([]);
  });

  it('한 번 더 모아도 값이 달라지지 않는다(화면이 두 번 불러도 안전하다)', () => {
    const once = mergeRecentErrorsByText([row('k1', 'A', 1, 20), row('k2', 'A', 2, 10)]);
    expect(mergeRecentErrorsByText(once)).toEqual(once);
  });
});

describe('모아 읽은 목록이 화면 문장에 어떻게 나타나나 (조각 ⓐ-1ᵃ¹′)', () => {
  const dup: RecentError[] = [
    { key: 'crash:TypeError: Network request failed', text: '화면을 그리다가 오류가 나서 멈췄습니다 — 통신이 원활하지 않습니다', count: 1, firstAtMs: 5_000, lastAtMs: 5_000 },
    { key: 'crash:Error: Failed to fetch', text: '화면을 그리다가 오류가 나서 멈췄습니다 — 통신이 원활하지 않습니다', count: 1, firstAtMs: 1_000, lastAtMs: 1_000 },
  ];

  it('종전 — 같은 문장이 두 줄로 붙었고 되풀이라고 적히지 않았다', () => {
    const before = recentErrorBlock(dup, 2_000, fmt).text;
    expect(before.match(/통신이 원활하지 않습니다/g)).toHaveLength(2);
    expect(before).not.toContain('번 일어남');
    expect(recentErrorSummary(dup)).toBe('최근 오류 2건');
  });

  it('모아 읽으면 한 줄이 되고 되풀이라고 적힌다 — 멈춘 화면의 「2번째」와 같은 숫자다', () => {
    const merged = mergeRecentErrorsByText(dup);
    const after = recentErrorBlock(merged, 2_000, fmt).text;
    expect(after.match(/통신이 원활하지 않습니다/g)).toHaveLength(1);
    expect(after).toContain('2번 일어남');
    expect(after).toContain('처음 T1000');
    expect(recentErrorSummary(merged)).toBe('최근 오류 1건 · 모두 2번 일어났습니다');
    expect(recentErrorSettingsBody(merged, 1_200, fmt)).toContain('2번 일어남');
  });

  it('지우기 되묻는 문장도 고객이 읽은 줄 수로 센다', () => {
    expect(recentErrorClearConfirm(mergeRecentErrorsByText(dup))).toContain('오류 1건');
  });

  it('설정 줄의 값도 고객이 읽은 줄 수다', () => {
    expect(recentErrorStoredValue(mergeRecentErrorsByText(dup))).toBe('1건');
  });
});

/**
 * 조각 ⓐ-1ᵃ¹′ᵃ²′ᵃ — 앱을 올린 뒤 **다시 안 나는** 오류의 글자.
 * ★PC 와 같은 규칙을 못박는다★ 돌려주는 글자가 양쪽이 같다.
 */
describe('담아 둔 옛 글자를 지금 글자로 올린다 (조각 ⓐ-1ᵃ¹′ᵃ²′ᵃ)', () => {
  const CRASH_OLD = '화면을 그리다가 오류가 나서 멈췄습니다 — (500)';
  const CRASH_NEW = '화면을 그리다가 오류가 나서 멈췄습니다 — 서버에서 오류가 돌아왔습니다 (500)';
  const BANNER_OLD = '작업 중 오류가 나서 멈췄습니다 — (503)';
  const BANNER_NEW = '작업 중 오류가 나서 멈췄습니다 — 서버에서 오류가 돌아왔습니다 (503)';

  const logOf = async (rows: RecentError[]) => {
    const log = createRecentErrorLog(20, {
      store: { load: async () => rows.map((r) => ({ ...r })), save: async () => {} },
      now: () => 9_000,
    });
    await log.hydrate();
    return log;
  };

  it('멈춘 화면 갈래 — 담긴 줄이 지금 글자로 읽힌다', async () => {
    const log = await logOf([
      { key: 'crash:Error: /api/a → 500: ', text: CRASH_OLD, firstAtMs: 1_000, lastAtMs: 2_000, count: 1 },
    ]);
    expect(log.list()[0].text).toBe(CRASH_NEW);
  });

  it('배너 갈래도 같다 — 숫자는 그대로 남긴다', async () => {
    const log = await logOf([{ key: '(503)', text: BANNER_OLD, firstAtMs: 1_000, lastAtMs: 2_000, count: 1 }]);
    expect(log.list()[0].text).toBe(BANNER_NEW);
  });

  it('올린 뒤 한 번 더 난 오류와 한 줄로 모인다 — 스무 칸을 두 번 먹지 않는다', async () => {
    const log = await logOf([
      { key: '(503)', text: BANNER_OLD, firstAtMs: 1_000, lastAtMs: 2_000, count: 1 },
      { key: '서버에서 오류가 돌아왔습니다 (503)', text: BANNER_NEW, firstAtMs: 3_000, lastAtMs: 4_000, count: 2 },
    ]);
    const got = log.list();
    expect(got).toHaveLength(1);
    expect(got[0].text).toBe(BANNER_NEW);
    // ★§178★ 더하는 것은 담겨 있던 횟수뿐이고, 처음/마지막은 실제로 있던 값이다.
    expect(got[0].count).toBe(3);
    expect(got[0].firstAtMs).toBe(1_000);
    expect(got[0].lastAtMs).toBe(4_000);
  });

  it('서버가 준 사유는 한 글자도 안 바꾼다', () => {
    const kept = '작업 중 오류가 나서 멈췄습니다 — 한도 초과 (일일 100건)';
    expect(upgradeStoredErrorText(kept)).toBe(kept);
    const year = '작업 중 오류가 나서 멈췄습니다 — (2026)';
    expect(upgradeStoredErrorText(year)).toBe(year);
    expect(upgradeStoredErrorText('(500)')).toBe('(500)');
  });

  it('올릴 것이 없으면 종전과 한 글자도 다르지 않다', () => {
    expect(upgradeStoredErrorText(CRASH_NEW)).toBe(CRASH_NEW);
    expect(upgradeStoredErrorText('서버에 연결하지 못했습니다')).toBe('서버에 연결하지 못했습니다');
  });
});

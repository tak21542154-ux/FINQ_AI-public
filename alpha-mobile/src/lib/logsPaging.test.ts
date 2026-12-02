import { describe, it, expect } from 'vitest';
import { applyLogsPage } from './logsPaging';
import { appendTradeLogs } from './tradeLogView';

type Row = { id: number };

describe('applyLogsPage — 다음 offset 은 「서버가 준 줄의 끝자리」다', () => {
  const merge = (prev: Row[], incoming: Row[]) => appendTradeLogs(prev, incoming);

  it('겹친 줄이 없으면 손에 든 줄 수와 같다 — 평소에는 종전과 한 줄도 안 바뀐다', () => {
    const prev = [{ id: 9 }, { id: 8 }];
    const out = applyLogsPage({ prev, offset: 2, incoming: [{ id: 7 }, { id: 6 }], merge });
    expect(out.items.map((r) => r.id)).toEqual([9, 8, 7, 6]);
    expect(out.served).toBe(4);
    expect(out.items.length).toBe(4);
  });

  it('★겹친 줄이 걸러져도 offset 은 안 줄어든다★ 손에 든 줄 수보다 크다', () => {
    const prev = [{ id: 9 }, { id: 8 }];
    // 읽는 사이 새 줄이 붙어 서버가 앞 쪽의 끝줄(8)을 다시 줬다.
    const out = applyLogsPage({ prev, offset: 2, incoming: [{ id: 8 }, { id: 7 }], merge });
    expect(out.items.map((r) => r.id)).toEqual([9, 8, 7]);
    expect(out.served).toBe(4); // 종전 규칙이라면 3 — 그래서 8 을 또 받으러 갔다.
    expect(out.lastPageCount).toBe(2); // 「끝인가」 판정은 **서버가 준 줄 수**로 센다(종전 그대로).
  });

  it('한 줄도 못 받았으면 offset 은 그대로다 — 끝을 지나 더 건너뛰지 않는다', () => {
    const prev = [{ id: 9 }];
    const out = applyLogsPage({ prev, offset: 1, incoming: [], merge });
    expect(out.served).toBe(1);
    expect(out.lastPageCount).toBe(0);
    expect(out.items.map((r) => r.id)).toEqual([9]);
  });
});

// ── 서버를 그대로 흉내 내어 여러 쪽을 넘겨 본다 ────────────────────────────────
//
// ★가짜 «응답»을 지어내지 않는다(§178)★ 여기서 재는 것은 서버의 말이 아니라 **화면의
// 셈**이다. 서버는 `created_at desc, id desc` 로 offset 페이징한다는, 소스로 확인된
// 성질만 흉내 낸다(`app/api/routes/trade_logs.py`·`access_logs.py`).

const PAGE = 100;

/** 새 줄이 머리에 붙는 offset 페이징 서버. `top` 이 가장 새 줄의 id 다. */
function makeServer(initial: number) {
  let top = initial;
  return {
    /** 읽는 사이 새 줄이 `k` 개 생겼다 — 머리에 붙으므로 뒤가 전부 밀린다. */
    grow(k: number) { top += k; },
    total() { return top; },
    page(offset: number, limit = PAGE): Row[] {
      const out: Row[] = [];
      for (let i = 0; i < limit; i += 1) {
        const id = top - offset - i;
        if (id < 1) break;
        out.push({ id });
      }
      return out;
    },
  };
}

/**
 * [더 보기] 를 `presses` 번 누른다. 쪽을 넘길 때마다 새 줄이 `k` 개 붙는다.
 * `rule` 이 다음 `offset` 을 무엇으로 셀지다.
 */
function run(rule: 'shown' | 'served', k: number, presses: number) {
  const server = makeServer(5000);
  let items: Row[] = server.page(0);
  let served = items.length;
  let wasted = 0;      // 받아 놓고 이미 손에 있어 버린 줄
  let deadPress = 0;   // 눌렀는데 한 줄도 안 늘어난 횟수
  for (let n = 0; n < presses; n += 1) {
    server.grow(k);
    const offset = rule === 'served' ? served : items.length;
    const incoming = server.page(offset);
    const before = items.length;
    const out = applyLogsPage({ prev: items, offset, incoming, merge: appendTradeLogs });
    items = out.items;
    served = rule === 'served' ? out.served : items.length;
    wasted += incoming.length - (items.length - before);
    if (incoming.length > 0 && items.length === before) deadPress += 1;
  }
  return { shown: items.length, wasted, deadPress };
}

describe('★여러 쪽을 넘겨 재 본다 — 눌러도 아무 일도 안 나는 [더 보기] 가 사라진다★', () => {
  it('새 줄이 없으면(K=0) 두 규칙의 결과가 완전히 같다 — 평소에는 아무것도 안 바뀐다', () => {
    expect(run('shown', 0, 20)).toEqual(run('served', 0, 20));
  });

  it.each([3, 10, 25])('K=%i — 종전은 버리는 줄이 쌓이고, 지금은 그 쪽 몫만 버린다', (k) => {
    const before = run('shown', k, 20);
    const after = run('served', k, 20);
    // 지금은 매 쪽 딱 K 줄만 겹친다 — 쌓이지 않는다.
    expect(after.wasted).toBe(k * 20);
    expect(before.wasted).toBeGreaterThan(after.wasted);
    // 그만큼 고객이 실제로 더 본다.
    expect(after.shown).toBeGreaterThan(before.shown);
    expect(after.deadPress).toBe(0);
  });

  it('★K 가 커지면 종전에는 눌러도 목록이 안 늘었다 — 지금은 안 그렇다★', () => {
    // (n-1)K 가 한 쪽(100)을 넘는 순간 받은 줄이 **전부** 겹친 줄이 된다.
    const before = run('shown', 25, 20);
    expect(before.deadPress).toBeGreaterThan(0);
    expect(run('served', 25, 20).deadPress).toBe(0);
  });
});

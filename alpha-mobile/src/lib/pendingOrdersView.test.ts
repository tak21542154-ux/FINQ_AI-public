// 조각 ㋿¹⁹⁵′ᵃ — 폰 정정/취소 탭 미체결 표.
// 이 표가 앓던 병은 "재지 않고 없다고 말한 것" 이다. 그 자리를 못박는다.

import { describe, it, expect } from 'vitest';
import {
  pendingRows,
  pendingListState,
  pendingRowFor,
  PENDING_ROUTE,
  PENDING_EMPTY_NOTE,
  PENDING_SCOPE_NOTE,
  PENDING_IDLE_NOTE,
  PENDING_LOADING_NOTE,
  shouldShowPendingScopeNote,
  pendingScopeNote,
  orderTabOpenOrdersTarget,
  pendingScopeText,
  pendingScopeOnsiteTail,
  pendingScopeAskingTail,
  pendingScopePanelFor,
  PENDING_SCOPE_TAIL_OFFSITE,
} from './pendingOrdersView';
import { coinOpenOrdersAskable, openOrdersTitle } from './coinOpenOrders';

const ROW = {
  order_number: '0001234',
  stock_code: '005930',
  stock_name: '삼성전자',
  order_type: 'buy',
  order_price: 71500,
  order_quantity: 10,
  executed_quantity: 3,
};

describe('pendingRows — 서버가 준 것만 옮긴다', () => {
  it('평범한 한 줄을 표 줄로 옮긴다', () => {
    const [r] = pendingRows([ROW]);
    expect(r.key).toBe('0001234');
    expect(r.orderNumber).toBe('0001234');
    expect(r.side).toBe('매수');
    expect(r.name).toBe('삼성전자');
    expect(r.unfilled).toBe('7'); // 10 - 3
    expect(r.price).toBe('71,500');
    expect(r.quantity).toBe('10');
  });

  it('매도도 우리 말로 옮긴다 (대소문자·한글 원문 모두)', () => {
    expect(pendingRows([{ ...ROW, order_type: 'SELL' }])[0].side).toBe('매도');
    expect(pendingRows([{ ...ROW, order_type: '매도' }])[0].side).toBe('매도');
  });

  it('★모르는 구분은 지어내지 않고 받은 말을 그대로 낸다★', () => {
    // '매수' 로 단정하면 반대 방향 주문을 잘못 읽힌다.
    expect(pendingRows([{ ...ROW, order_type: 'short' }])[0].side).toBe('short');
    expect(pendingRows([{ ...ROW, order_type: null }])[0].side).toBe('-');
  });

  it('★체결량 칸이 없으면 빼기를 하지 않는다 — 0 은 "다 체결됐다" 는 없는 사실이다★', () => {
    const [r] = pendingRows([{ ...ROW, executed_quantity: undefined }]);
    expect(r.unfilled).toBe('-');
  });

  it('주문가가 없으면(시장가 등) 숫자를 채우지 않는다', () => {
    expect(pendingRows([{ ...ROW, order_price: null }])[0].price).toBe('-');
  });

  it('종목명이 없으면 종목코드로, 그것도 없으면 -', () => {
    expect(pendingRows([{ ...ROW, stock_name: '' }])[0].name).toBe('005930');
    expect(pendingRows([{ ...ROW, stock_name: '', stock_code: '' }])[0].name).toBe('-');
  });

  it('주문번호가 없어도 표는 그린다 — key 만 순번으로 대신한다', () => {
    const [r] = pendingRows([{ ...ROW, order_number: null }]);
    expect(r.key).toBe('row-0');
    expect(r.orderNumber).toBeNull();
  });

  it('배열이 아니면 빈 배열 — 지어내지 않는다', () => {
    expect(pendingRows(null)).toEqual([]);
    expect(pendingRows({ items: [ROW] })).toEqual([]);
  });
});

describe('pendingListState — 재기 전에 "없다" 고 말하지 않는다', () => {
  it('★조회 전에는 "없습니다" 가 아니라 "아직 조회하지 않았습니다" 다★', () => {
    // 이 화면이 앓던 그 병이다 — 조회 0줄인데 표는 없다고 단정했다(§178).
    const s = pendingListState({ loading: false, loaded: false, error: null, raw: null });
    expect(s.kind).toBe('empty');
    expect(s.kind === 'empty' && s.note).toBe(PENDING_IDLE_NOTE);
    expect(s.kind === 'empty' && s.note).not.toBe(PENDING_EMPTY_NOTE);
  });

  it('도는 중에도 "없다" 고 말하지 않는다', () => {
    const s = pendingListState({ loading: true, loaded: false, error: null, raw: null });
    expect(s).toEqual({ kind: 'loading', note: PENDING_LOADING_NOTE });
  });

  it('★실제로 조회해서 0건일 때만 종전 문구를 쓴다 — 첫 문장은 글자까지 그대로다★', () => {
    const s = pendingListState({ loading: false, loaded: true, error: null, raw: [] });
    expect(s.kind).toBe('empty');
    // 종전 문구는 **첫 줄에 그대로** 남는다. 틀렸던 것은 문구가 아니라 범위를 안 밝힌 것이다.
    expect(s.kind === 'empty' && s.note.startsWith('미체결 주문이 없습니다.')).toBe(true);
    expect(s.kind === 'empty' && s.queried).toBe(true);
  });

  // ── 조각 ㋿¹⁹⁵ᵈ — 「없습니다」가 **어느 장부에 대해** 참인지 말한다 ──────────
  describe('재 본 장부의 범위(PENDING_SCOPE_NOTE)', () => {
    it('★조회해서 0건이면, 이 앱에서 낸 주문은 이 장부에 없다는 사실을 함께 말한다★', () => {
      // 근거는 소스다 — `/api/instances/{id}/order` 는 `Order` 행을 만들지 않고,
      // 폰은 `/api/order/buy|sell` 을 한 번도 부르지 않는다. 그래서 「없습니다」만
      // 읽은 고객이 방금 낸 주문을 한 번 더 낸다(실자금 이중주문).
      const s = pendingListState({ loading: false, loaded: true, error: null, raw: [] });
      expect(s.kind === 'empty' && s.note).toContain(PENDING_SCOPE_NOTE);
      // ★고객 화면에는 «이름» 만 적는다(2026-09-17)★ 경로는 고객이 할 수 있는
      //   일이 하나도 없는 글자다. 경로를 적는 자리는 실패 안내(「요청: …」)뿐이고,
      //   그건 아래 `failed` 갈래에서 그대로 못질한다.
      expect(PENDING_SCOPE_NOTE).toContain('미체결 주문');
      expect(PENDING_SCOPE_NOTE).not.toContain('/api/account/pending');
      expect(PENDING_SCOPE_NOTE).toContain('여기 없다고 해서 그 주문이 없는 것은 아닙니다');
    });

    it('조회하기 전에는 범위를 말하지 않는다 — 잰 것이 없으니 할 말도 없다', () => {
      const s = pendingListState({ loading: false, loaded: false, error: null, raw: null });
      expect(s.kind === 'empty' && s.note).not.toContain(PENDING_SCOPE_NOTE);
      expect(s.kind === 'empty' && s.queried).toBe(false);
    });

    it('줄이 있으면 범위 문구를 끼워 넣지 않는다 — 표가 이미 무엇을 잰지 보여 준다', () => {
      const s = pendingListState({ loading: false, loaded: true, error: null, raw: [ROW] });
      expect(s.kind).toBe('rows');
    });

    it('★[취소]·[정정] 의 판정은 문구가 아니라 `queried` 를 본다★', () => {
      // 종전에는 `note === PENDING_EMPTY_NOTE` 로 갈랐다 — 문구를 한 글자만 고쳐도
      // '재 봤는데 없다'(null)가 '아직 못 쟀다'(undefined)로 조용히 뒤집혔다.
      const queried = pendingListState({ loading: false, loaded: true, error: null, raw: [] });
      expect(pendingRowFor(queried, 'ORD000123456789')).toBeNull();
      const idle = pendingListState({ loading: false, loaded: false, error: null, raw: null });
      expect(pendingRowFor(idle, 'ORD000123456789')).toBeUndefined();
    });
  });

  it('줄이 있으면 표를 낸다', () => {
    const s = pendingListState({ loading: false, loaded: true, error: null, raw: [ROW] });
    expect(s.kind).toBe('rows');
    expect(s.kind === 'rows' && s.rows[0].name).toBe('삼성전자');
  });

  it('실패하면 사유와 라우트를 적고, 없다고 단정하지 않는다', () => {
    const s = pendingListState({
      loading: false,
      loaded: false,
      error: new Error('인증 만료'),
      raw: null,
    });
    if (s.kind !== 'failed') throw new Error(`failed 가 아니다: ${s.kind}`);
    expect(s.note).toContain('인증 만료');
    expect(s.note).toContain(PENDING_ROUTE.path);
    expect(s.note).toContain('미체결 주문이 없다고 단정하지 않습니다.');
    expect(s.note).not.toContain(PENDING_EMPTY_NOTE);
  });

  it('★한 번 성공한 뒤 실패하면 낡은 표가 아니라 실패를 말한다★', () => {
    const s = pendingListState({
      loading: false,
      loaded: true,
      error: new Error('서버가 응답하지 않습니다 (110초 대기)'),
      raw: [ROW],
    });
    if (s.kind !== 'failed') throw new Error(`failed 가 아니다: ${s.kind}`);
    expect(s.note).toContain('110초');
  });

  it('사유를 한 마디도 못 얻어도 라우트는 남는다', () => {
    const s = pendingListState({ loading: false, loaded: false, error: {}, raw: null });
    if (s.kind !== 'failed') throw new Error(`failed 가 아니다: ${s.kind}`);
    expect(s.note).toContain('/api/account/pending');
  });
});

// ── 조각 ㋿¹⁹⁵ᵈ¹ — 줄이 **있을 때도** 재 본 장부를 말한다 ────────────────────
//
// 앞 회차(㋿¹⁹⁵ᵈ)는 0건일 때만 범위를 말하게 하고 이 자리를 남겼다. 미체결 3건이
// 보여도 이 앱에서 낸 주문은 그중에 없다 — 같은 오해가 그대로 남는다.
describe('미체결 표의 범위 고지 — 줄이 있을 때', () => {
  it('★조회에 성공했고 줄이 있으면 붙인다★', () => {
    expect(shouldShowPendingScopeNote(true, true)).toBe(true);
  });

  it('★재 본 적 없는 것에 범위를 말하지 않는다(§178)★ — 조회 전·조회 중·실패', () => {
    expect(shouldShowPendingScopeNote(false, true)).toBe(false);
    expect(shouldShowPendingScopeNote(false, false)).toBe(false);
  });

  it('0건은 이 함수가 아니라 `note` 가 말한다 — 같은 말을 두 번 내지 않는다', () => {
    expect(shouldShowPendingScopeNote(true, false)).toBe(false);
  });

  it('줄이 있는 표에 붙는 문장은 0건일 때와 **글자 그대로 같다**', () => {
    const rows = pendingListState({ loading: false, loaded: true, error: null, raw: [ROW] });
    if (rows.kind !== 'rows') throw new Error(`rows 가 아니다: ${rows.kind}`);
    expect(pendingScopeNote(rows)).toBe(PENDING_SCOPE_NOTE);

    const empty = pendingListState({ loading: false, loaded: true, error: null, raw: [] });
    if (empty.kind !== 'empty') throw new Error(`empty 가 아니다: ${empty.kind}`);
    // 0건 갈래는 `note` 안에 이미 같은 문장을 담고 있다.
    expect(empty.note).toContain(PENDING_SCOPE_NOTE);
    expect(pendingScopeNote(empty)).toBeNull();
  });

  it('조회 전·조회 중·실패에는 아무것도 안 낸다', () => {
    const idle = pendingListState({ loading: false, loaded: false, error: null, raw: null });
    const loading = pendingListState({ loading: true, loaded: false, error: null, raw: null });
    const failed = pendingListState({ loading: false, loaded: true, error: new Error('끊김'), raw: [ROW] });
    expect(pendingScopeNote(idle)).toBeNull();
    expect(pendingScopeNote(loading)).toBeNull();
    expect(pendingScopeNote(failed)).toBeNull();
  });

  it('★[취소]·[정정]·[전량] 판정은 한 글자도 안 바뀐다★ — `note` 를 안 늘렸다', () => {
    const rows = pendingListState({ loading: false, loaded: true, error: null, raw: [ROW] });
    // 줄이 있는 갈래에는 `note` 자체가 없다(있으면 문구 대조 사고가 다시 날 자리다).
    expect('note' in rows).toBe(false);
    expect(pendingRowFor(rows, '0001234')?.orderNumber).toBe('0001234');
  });
});

// ── 조각 ᶜᵖⁿ-b⁶ᵃ — 「증권사·거래소 미체결」 칸을 물어볼 대상 ─────────────────────
//
// 이 판정이 틀리면 둘 중 하나가 난다: 물을 수 없는 계좌를 매번 두드리거나(고객에게는
// 「확인하지 못했습니다」만 늘어난다), 물을 수 있는 계좌를 안 두드려 방금 낸 주문이
// 여전히 안 보인다(그대로 한 번 더 내면 실자금 이중주문이다).

describe('orderTabOpenOrdersTarget — 정정/취소 탭의 어댑터 미체결 조회 대상', () => {
  it('정정/취소 탭 + 물어볼 수 있는 자산군이면 그 인스턴스를 낸다', () => {
    expect(orderTabOpenOrdersTarget('modify', 7, 'stock')).toBe(7);
    expect(orderTabOpenOrdersTarget('modify', 7, 'us_stock')).toBe(7);
    expect(orderTabOpenOrdersTarget('modify', 7, 'crypto')).toBe(7);
    expect(orderTabOpenOrdersTarget('modify', 7, 'spot')).toBe(7);
    expect(orderTabOpenOrdersTarget('modify', 7, 'futures')).toBe(7);
  });

  it('★안 보이는 탭은 안 두드린다★ 매수·매도 탭에서는 이 칸이 0픽셀이다', () => {
    expect(orderTabOpenOrdersTarget('buy', 7, 'stock')).toBeNull();
    expect(orderTabOpenOrdersTarget('sell', 7, 'stock')).toBeNull();
  });

  it('★계좌를 모르면 안 묻는다★ 활성 계좌가 없으면 물을 곳 자체가 없다', () => {
    expect(orderTabOpenOrdersTarget('modify', null, 'stock')).toBeNull();
    expect(orderTabOpenOrdersTarget('modify', undefined, 'stock')).toBeNull();
    expect(orderTabOpenOrdersTarget('modify', Number.NaN, 'stock')).toBeNull();
  });

  it('★자산군을 모르면 안 묻는다(§178)★ 빈 값·모르는 말은 «없다» 로 읽히면 안 된다', () => {
    expect(orderTabOpenOrdersTarget('modify', 7, null)).toBeNull();
    expect(orderTabOpenOrdersTarget('modify', 7, '')).toBeNull();
    expect(orderTabOpenOrdersTarget('modify', 7, 'kospi_futures')).toBeNull();
  });

  it('★목록은 `coinOpenOrdersAskable` 한 벌이다★ 여기서 다시 적지 않는다', () => {
    // 그 함수가 참이라고 한 자산군은 전부 대상이어야 한다 — 두 곳이 갈라지면
    // 인스턴스 탭에서는 보이고 주문 화면에서는 안 보이는 계좌가 생긴다.
    for (const ac of ['crypto', 'spot', 'futures', 'us_stock', 'stock']) {
      expect(coinOpenOrdersAskable(ac)).toBe(true);
      expect(orderTabOpenOrdersTarget('modify', 3, ac)).toBe(3);
    }
  });
});

// ── 범위 고지의 뒷문장 (조각 ᶜᵖⁿ-b⁶ᵃ¹) ──────────────────────────────────────
//
// 「증권사·거래소 앱에서 확인해 주세요」는 바로 아래 칸이 그 주문을 보여 주기 전까지는
// 유일한 길이었다. 이제 길이 둘이므로 **있는 길을 가리킨다** — 다만 그 칸이 실제로
// 받은 목록을 세운 회에만이다(못 물어본 회에 가리키면 고객을 빈손으로 보낸다).
describe('범위 고지는 뒷문장만 갈린다', () => {
  it('★못 물어본 회는 종전 문장 그대로다★ PENDING_SCOPE_NOTE 가 한 글자도 안 바뀐다', () => {
    expect(PENDING_SCOPE_NOTE).toBe(pendingScopeText(null));
    expect(PENDING_SCOPE_NOTE.endsWith(PENDING_SCOPE_TAIL_OFFSITE)).toBe(true);
    // 계좌 「수익현황」 탭은 이 칸이 없다 — 거기 문장이 달라지면 안 된다.
    expect(PENDING_SCOPE_NOTE).toContain('증권사·거래소 앱에서 확인해 주세요.');
  });

  it('★빈손으로 보내지 않는다(§178)★ 제목이 없거나 공백이면 바깥 앱을 가리킨다', () => {
    for (const v of [null, undefined]) {
      expect(pendingScopeText(v)).toBe(PENDING_SCOPE_NOTE);
    }
    for (const title of ['', '   ']) {
      expect(pendingScopeText({ kind: 'ready', title })).toBe(PENDING_SCOPE_NOTE);
      expect(pendingScopeText({ kind: 'asking', title })).toBe(PENDING_SCOPE_NOTE);
    }
  });

  it('★아래 칸이 서면 그 칸을 가리킨다★ 바깥 앱 문장은 사라진다', () => {
    const title = openOrdersTitle('stock'); // 「증권사 미체결 주문」
    const note = pendingScopeText({ kind: 'ready', title });
    expect(note).toContain(pendingScopeOnsiteTail(title));
    expect(note).not.toContain(PENDING_SCOPE_TAIL_OFFSITE);
    // 앞부분(재 본 장부의 범위)은 그대로다 — 갈리는 것은 뒷문장뿐이다.
    expect(note).toContain('이 장부에는 적히지 않으므로');
  });

  it('★화면에 선 제목을 그대로 가리킨다★ 이름을 여기서 다시 짓지 않는다', () => {
    // 자산군마다 제목이 갈린다(코인=거래소 / 주식=증권사). 고지가 다른 이름을
    // 가리키면 고객은 화면에서 그 칸을 못 찾는다.
    for (const ac of ['crypto', 'spot', 'futures', 'us_stock', 'stock']) {
      const title = openOrdersTitle(ac);
      expect(pendingScopeText({ kind: 'ready', title })).toContain(`아래 「${title}」 칸에서`);
    }
  });

  it('★0건 갈래와 줄 있는 갈래가 같은 곳을 가리킨다★ 한 화면에서 말이 갈리면 안 된다', () => {
    const title = openOrdersTitle('crypto');
    const panel = { kind: 'ready', title } as const;
    const empty = pendingListState({
      loading: false, loaded: true, error: null, raw: [], openOrdersPanel: panel,
    });
    const rows = pendingListState({
      loading: false, loaded: true, error: null, raw: [ROW], openOrdersPanel: panel,
    });
    expect(empty.kind === 'empty' ? empty.note : '').toContain(pendingScopeOnsiteTail(title));
    expect(pendingScopeNote(rows, panel)).toContain(pendingScopeOnsiteTail(title));
  });

  it('★갈래는 뒷문장으로 안 바뀐다★ [취소]·[정정]·[전량] 이 조용히 뒤집히던 자리다', () => {
    const base = { loading: false, loaded: true, error: null, raw: [] };
    const off = pendingListState(base);
    const on = pendingListState({
      ...base,
      openOrdersPanel: { kind: 'ready', title: '거래소 미체결 주문' },
    });
    expect(off.kind).toBe('empty');
    expect(on.kind).toBe('empty');
    expect(off.kind === 'empty' && off.queried).toBe(true);
    expect(on.kind === 'empty' && on.queried).toBe(true);
    // 첫 줄(「미체결 주문이 없습니다.」)도 그대로여야 한다.
    expect(on.kind === 'empty' ? on.note : '').toContain(PENDING_EMPTY_NOTE);
  });

  // ── 조각 ᶜᵖⁿ-b⁶ᵃ¹ˣ — 답을 기다리는 동안 앱 밖으로 내보내지 않는다 ──────────
  //
  // 종전에는 아래 칸이 `loading` 인 동안 뒷문장이 「증권사·거래소 앱에서 확인해
  // 주세요」였다가 목록이 도착하면 「아래 「…」 칸에서 확인하세요」로 **한 번
  // 바뀌었다.** 먼저 읽고 나간 고객은 바로 아래에 답이 서는 것을 못 본다.
  it('★조회 중에는 바깥 앱을 가리키지 않는다★ 기다리라고 말한다', () => {
    const title = openOrdersTitle('stock');
    const note = pendingScopeText({ kind: 'asking', title });
    expect(note).toContain(pendingScopeAskingTail(title));
    expect(note).not.toContain(PENDING_SCOPE_TAIL_OFFSITE);
    // ★있다고는 안 한다(§178)★ 아직 물어보는 중이므로 「확인하세요」가 아니다.
    expect(note).not.toContain(pendingScopeOnsiteTail(title));
    // 앞부분(재 본 장부의 범위)은 갈래와 무관하게 그대로다.
    expect(note).toContain('이 장부에는 적히지 않으므로');
  });

  it('★같은 칸 제목을 쓴다★ 조회 중과 도착 뒤가 다른 칸을 가리키면 안 된다', () => {
    for (const ac of ['crypto', 'spot', 'futures', 'us_stock', 'stock']) {
      const title = openOrdersTitle(ac);
      expect(pendingScopeText({ kind: 'asking', title })).toContain(`아래 「${title}」 칸`);
    }
  });

  it('★0건 갈래도 같이 기다린다★ 표가 비었을 때만 말이 갈리면 안 된다', () => {
    const title = openOrdersTitle('crypto');
    const panel = { kind: 'asking', title } as const;
    const empty = pendingListState({
      loading: false, loaded: true, error: null, raw: [], openOrdersPanel: panel,
    });
    const rows = pendingListState({
      loading: false, loaded: true, error: null, raw: [ROW], openOrdersPanel: panel,
    });
    expect(empty.kind === 'empty' ? empty.note : '').toContain(pendingScopeAskingTail(title));
    expect(pendingScopeNote(rows, panel)).toContain(pendingScopeAskingTail(title));
    // 갈래는 뒷문장으로 안 바뀐다 — [취소]·[정정]·[전량] 이 이 값을 보면 안 된다.
    expect(empty.kind === 'empty' && empty.queried).toBe(true);
  });

  describe('pendingScopePanelFor — 화면 상태를 고지가 쓸 값으로 옮긴다', () => {
    it('★칸이 없으면 가리킬 것도 없다★', () => {
      expect(pendingScopePanelFor(null, 'stock')).toBeNull();
      expect(pendingScopePanelFor(undefined, 'stock')).toBeNull();
    });

    it('★받은 목록은 «가리킨다» — 0건이어도 물어본 것은 사실이다★', () => {
      expect(pendingScopePanelFor({ kind: 'list', rows: [] }, 'stock')).toEqual({
        kind: 'ready',
        title: openOrdersTitle('stock'),
      });
    });

    it('★조회 중은 «기다린다»★', () => {
      expect(pendingScopePanelFor({ kind: 'loading' }, 'crypto')).toEqual({
        kind: 'asking',
        title: openOrdersTitle('crypto'),
      });
    });

    it('★못 물어본 회는 가리키지 않는다(§178)★ 그 칸에 선 것은 사유 문장이다', () => {
      // 모의 계좌·키 없음·키움 OCX 브리지·조회 실패가 모두 이 갈래다.
      const off = pendingScopePanelFor({ kind: 'unknown', note: '…' }, 'stock');
      expect(off).toBeNull();
      expect(pendingScopeText(off)).toBe(PENDING_SCOPE_NOTE);
    });

    it('★제목을 여기서 다시 짓지 않는다★ 화면이 그리는 그 함수를 쓴다', () => {
      for (const ac of ['crypto', 'spot', 'futures', 'us_stock', 'stock']) {
        expect(pendingScopePanelFor({ kind: 'loading' }, ac)?.title).toBe(openOrdersTitle(ac));
        expect(pendingScopePanelFor({ kind: 'list', rows: [] }, ac)?.title).toBe(
          openOrdersTitle(ac),
        );
      }
    });
  });

  it('★안 넘기면 종전 그대로다★ 이 값을 모르는 호출부는 0줄도 안 바뀐다', () => {
    const list = pendingListState({ loading: false, loaded: true, error: null, raw: [] });
    expect(list.kind === 'empty' ? list.note : '').toContain(PENDING_SCOPE_NOTE);
    const rows = pendingListState({ loading: false, loaded: true, error: null, raw: [ROW] });
    expect(pendingScopeNote(rows)).toBe(PENDING_SCOPE_NOTE);
  });
});

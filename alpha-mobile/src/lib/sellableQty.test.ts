import { describe, it, expect } from 'vitest';
import {
  sellableState,
  holdingRowsFor,
  HOLDINGS_ROUTE,
  SELLABLE_IDLE_NOTE,
  SELLABLE_LOADING_NOTE,
  SELLABLE_NO_INSTANCE_NOTE,
  SELLABLE_SCOPE_NOTE,
  SELLABLE_LOCKED_NOTE,
} from './sellableQty';

const base = { loading: false, loaded: true, error: null, raw: [], code: '005930', instanceId: 7 };
const mine = (over: Record<string, unknown> = {}) => ({
  stock_code: '005930',
  quantity: 3,
  source: 'instance',
  instance_id: 7,
  asset_class: 'stock',
  ...over,
});

describe('holdingRowsFor', () => {
  it('배열이 아니면 빈 배열 — 화면이 깨지지 않는다', () => {
    expect(holdingRowsFor(null, '005930')).toEqual([]);
    expect(holdingRowsFor({ items: [] }, '005930')).toEqual([]);
  });
  it('종목 코드가 다른 줄은 안 고른다', () => {
    expect(holdingRowsFor([mine(), mine({ stock_code: '000660' })], '005930')).toHaveLength(1);
  });
  it('대소문자·공백은 무시한다 (KRW-BTC·AAPL 이 섞여 온다)', () => {
    expect(holdingRowsFor([{ stock_code: ' aapl ' }], 'AAPL')).toHaveLength(1);
  });
});

describe('sellableState — 갈래를 섞지 않는다', () => {
  it('계좌가 없으면 조회하지 않았다고 말한다', () => {
    const s = sellableState({ ...base, instanceId: null });
    expect(s.kind).toBe('idle');
    expect(s.note).toBe(SELLABLE_NO_INSTANCE_NOTE);
  });
  it('조회 전에는 「없다」 고 말하지 않는다', () => {
    const s = sellableState({ ...base, loaded: false, raw: null });
    expect(s.kind).toBe('idle');
    expect(s.note).toBe(SELLABLE_IDLE_NOTE);
  });
  it('읽는 중에는 「없다」 고 말하지 않는다', () => {
    const s = sellableState({ ...base, loading: true, loaded: false, raw: null });
    expect(s.kind).toBe('loading');
    expect(s.note).toBe(SELLABLE_LOADING_NOTE);
  });
  it('실패는 사유·라우트와 함께 말하고 없다고 단정하지 않는다', () => {
    const s = sellableState({ ...base, error: new Error('인증이 만료되었습니다'), raw: [mine()] });
    expect(s.kind).toBe('failed');
    expect(s.note).toContain('인증이 만료되었습니다');
    expect(s.note).toContain(HOLDINGS_ROUTE.path);
    expect(s.note).toContain('없다고 단정하지 않습니다');
  });
  it('실패가 최우선이다 — 한 번 성공했어도 지금 실패면 수를 안 낸다', () => {
    const s = sellableState({ ...base, loaded: true, error: new Error('x'), raw: [mine()] });
    expect(s.kind).toBe('failed');
  });
});

describe('sellableState — 이 계좌의 보유만 근거로 삼는다', () => {
  it('활성 인스턴스의 줄을 읽으면 수와 단위를 낸다', () => {
    const s = sellableState({ ...base, raw: [mine()] });
    expect(s).toMatchObject({ kind: 'have', qty: 3 });
    expect(s.note).toBe('이 계좌 보유 3주');
  });
  it('같은 인스턴스의 여러 줄은 더한다', () => {
    const s = sellableState({ ...base, raw: [mine(), mine({ quantity: 2 })] });
    expect(s).toMatchObject({ kind: 'have', qty: 5 });
  });
  it('다른 인스턴스의 줄은 이 주문의 근거가 아니다', () => {
    const s = sellableState({ ...base, raw: [mine({ instance_id: 9 })] });
    expect(s.kind).toBe('none');
    expect(s.note).toContain('이 주문으로 팔 수 있는 수량이 아닙니다');
  });
  it('DB 누적 장부(source=account) 도 이 주문의 근거가 아니다', () => {
    const s = sellableState({
      ...base,
      raw: [{ stock_code: '005930', quantity: 10, source: 'account', instance_id: null }],
    });
    expect(s.kind).toBe('none');
    expect(s.note).toContain('다른 계좌·누적 장부');
  });
  it('조회했는데 이 종목 줄이 아예 없으면 범위를 함께 말한다', () => {
    const s = sellableState({ ...base, raw: [] });
    expect(s.kind).toBe('none');
    expect(s.note).toContain('조회 결과에 이 종목 보유가 없습니다');
    expect(s.note).toContain(SELLABLE_SCOPE_NOTE);
  });
});

describe('sellableState — 재지 않은 수를 만들지 않는다(§178)', () => {
  it('수량이 숫자가 아닌 줄뿐이면 0 을 만들지 않는다', () => {
    const s = sellableState({ ...base, raw: [mine({ quantity: null })] });
    expect(s.kind).toBe('none');
  });
  it('읽은 줄만 더한다 — 못 읽은 줄이 섞여도 합을 낸다', () => {
    const s = sellableState({ ...base, raw: [mine(), mine({ quantity: undefined })] });
    expect(s).toMatchObject({ kind: 'have', qty: 3 });
  });
  it('문자열로 온 수도 읽는다', () => {
    const s = sellableState({ ...base, raw: [mine({ quantity: '4' })] });
    expect(s).toMatchObject({ kind: 'have', qty: 4 });
  });
  it('instance_id 가 숫자가 아니면 이 계좌 줄로 치지 않는다', () => {
    const s = sellableState({ ...base, raw: [mine({ instance_id: '7' })] });
    expect(s.kind).toBe('none');
  });
});

describe('sellableState — 단위는 서버가 말한 자산군에서만 나온다', () => {
  it('자산군을 안 준 줄에는 단위를 안 붙인다', () => {
    const s = sellableState({ ...base, raw: [mine({ asset_class: null })] });
    expect(s.note).toBe('이 계좌 보유 3');
  });
  it('코인은 「개」다 — 「주」를 하드코딩하지 않는다', () => {
    const s = sellableState({
      ...base,
      code: 'KRW-BTC',
      raw: [mine({ stock_code: 'KRW-BTC', quantity: 0.5, asset_class: 'crypto' })],
    });
    expect(s.note).toBe('이 계좌 보유 0.5개');
  });
  it('소수를 0 으로 깎지 않는다', () => {
    const s = sellableState({
      ...base,
      code: 'KRW-BTC',
      raw: [mine({ stock_code: 'KRW-BTC', quantity: 0.00012345, asset_class: 'crypto' })],
    });
    expect(s.note).toContain('0.00012345');
  });
  it('한 종목에 자산군이 둘 섞이면 어느 쪽으로도 단정하지 않는다', () => {
    const s = sellableState({
      ...base,
      raw: [mine(), mine({ quantity: 1, asset_class: 'crypto' })],
    });
    expect(s.note).toBe('이 계좌 보유 4');
  });
});

describe('sellableState — 매도가능(주문에 묶이지 않은 몫)', () => {
  it('서버가 그 칸을 안 주면 아무 말도 안 한다 — 화면이 종전과 같다', () => {
    const s = sellableState({ ...base, raw: [mine()] });
    expect(s).toMatchObject({ kind: 'have', qty: 3, orderable: null, orderableText: null });
    expect(s.note).toBe('이 계좌 보유 3주');
  });
  it('총 보유보다 적으면 매도가능을 함께 적고 원인을 단정하지 않는다', () => {
    const s = sellableState({ ...base, raw: [mine({ quantity: 10, orderable_quantity: 4 })] });
    expect(s).toMatchObject({ kind: 'have', qty: 10, orderable: 4, orderableText: '4주' });
    expect(s.note).toContain('이 계좌 보유 10주 · 매도가능 4주');
    expect(s.note).toContain(SELLABLE_LOCKED_NOTE);
  });
  it('총 보유와 같으면 같은 수를 두 번 적지 않는다', () => {
    const s = sellableState({ ...base, raw: [mine({ quantity: 10, orderable_quantity: 10 })] });
    expect(s).toMatchObject({ kind: 'have', orderable: 10 });
    expect(s.note).toBe('이 계좌 보유 10주');
  });
  it('여러 줄이면 매도가능도 더한다', () => {
    const s = sellableState({
      ...base,
      raw: [
        mine({ quantity: 10, orderable_quantity: 4 }),
        mine({ quantity: 5, orderable_quantity: 5 }),
      ],
    });
    expect(s).toMatchObject({ kind: 'have', qty: 15, orderable: 9 });
  });
  it('한 줄이라도 그 칸이 없으면 매도가능을 모른다고 둔다 — 0 으로도 총 보유로도 안 센다', () => {
    const s = sellableState({
      ...base,
      raw: [mine({ quantity: 10, orderable_quantity: 4 }), mine({ quantity: 5 })],
    });
    expect(s).toMatchObject({ kind: 'have', qty: 15, orderable: null });
    expect(s.note).toBe('이 계좌 보유 15주');
  });
  it('숫자가 아닌 값은 읽지 않는다', () => {
    const s = sellableState({ ...base, raw: [mine({ quantity: 10, orderable_quantity: '알수없음' })] });
    expect(s).toMatchObject({ orderable: null });
  });
  it('문자열로 온 수는 읽는다', () => {
    const s = sellableState({ ...base, raw: [mine({ quantity: 10, orderable_quantity: '4' })] });
    expect(s).toMatchObject({ orderable: 4 });
  });
  it('전부 묶였으면 0 을 그대로 말한다 — 보유가 없다고는 안 한다', () => {
    const s = sellableState({ ...base, raw: [mine({ quantity: 10, orderable_quantity: 0 })] });
    expect(s).toMatchObject({ kind: 'have', qty: 10, orderable: 0 });
    expect(s.note).toContain('매도가능 0주');
  });
});

import { describe, it, expect } from 'vitest';
import {
  orderTarget,
  orderBlockReason,
  initialPriceSeed,
  nextOrderPrice,
  DAILY_PRICE_SEED_NOTE,
  DELAYED_PRICE_SEED_NOTE,
} from './phoneOrderTarget';

describe('orderTarget — 주문 대상은 시세 화면과 같은 store 를 따른다', () => {
  it('국내주식 + 실시세가 있으면 그 종목·그 가격으로 채운다', () => {
    const t = orderTarget({ code: '005930', name: '삼성전자', assetClass: 'stock', price: 71900 });
    expect(t).toEqual({
      code: '005930',
      name: '삼성전자',
      priceSeed: '71900',
      canOrder: true,
      note: null,
      priceNote: null,
      priceDelayed: false,
      // ★칸이 하나 늘었다 — 뜻은 그대로다★ 이 폼이 «무엇으로 보고 주문을 받는가» 를
      //   내보낸다(`lib/orderSessionAssetClass.test.ts` — 장 상태를 묻는 자리가 이
      //   값을 읽는다). 받은 자산군을 바꾸지 않는다는 것을 여기서도 함께 못박는다.
      assetClass: 'stock',
    });
  });

  it('★고쳐진 병★ 하드코딩된 삼화페인트·10550 이 나오지 않는다', () => {
    const t = orderTarget({ code: '066570', name: 'LG전자', assetClass: 'stock', price: 92000 });
    expect(t.code).not.toBe('000390');
    expect(t.name).not.toBe('삼화페인트');
    expect(t.priceSeed).not.toBe('10550');
  });

  it('실시세가 0 이면 가격 칸을 비우고 왜 비었는지 말한다(가짜 가격 금지)', () => {
    const t = orderTarget({ code: '005930', name: '삼성전자', assetClass: 'stock', price: 0 });
    expect(t.priceSeed).toBe('');
    expect(t.canOrder).toBe(true);
    expect(t.note).toContain('현재가를 아직 받지 못했습니다');
  });

  it.each([undefined, null, NaN, -1, Infinity])('가격이 %s 면 채우지 않는다', (p) => {
    expect(orderTarget({ code: '005930', assetClass: 'stock', price: p as number }).priceSeed).toBe('');
  });

  it('지수표기 가격은 지수로 새지 않는다', () => {
    expect(orderTarget({ code: '005930', assetClass: 'stock', price: 1e-7 }).priceSeed).toBe('0.0000001');
  });

  it('이름을 모르면 코드를 보여 준다 — 이름을 지어내지 않는다', () => {
    expect(orderTarget({ code: '005930', name: '  ', assetClass: 'stock', price: 100 }).name).toBe('005930');
  });

  it('종목코드가 없으면 주문 대상이 없다 — 막고 무엇을 해야 하는지 말한다', () => {
    const t = orderTarget({ code: '  ', name: '삼성전자', assetClass: 'stock', price: 71900 });
    expect(t.canOrder).toBe(false);
    expect(t.code).toBe('');
    expect(t.priceSeed).toBe('');
    expect(t.note).toContain('시세 화면에서 종목을 먼저');
  });

  it.each(['crypto', 'spot', 'futures', 'us_stock'] as const)(
    '%s 는 이 폼(국내주식)으로 낼 수 없다 — 막고 이유를 말한다',
    (cls) => {
      const t = orderTarget({ code: 'BTC', name: '비트코인', assetClass: cls, price: 91000000 });
      expect(t.canOrder).toBe(false);
      expect(t.note).toContain('국내주식 주문 폼');
      // 종목은 그대로 보여 준다 — 무엇을 보고 있었는지까지 감추면 더 헷갈린다.
      expect(t.code).toBe('BTC');
    },
  );

  it('assetClass 가 없으면 국내주식으로 본다(store 기본값과 같다)', () => {
    expect(orderTarget({ code: '005930', price: 100 }).canOrder).toBe(true);
  });
});

describe('orderBlockReason — 누르기 전에 막는다', () => {
  const ok = orderTarget({ code: '005930', name: '삼성전자', assetClass: 'stock', price: 71900 });

  it('정상 지정가는 막지 않는다', () => {
    expect(
      orderBlockReason({ target: ok, qty: '1', price: '71900', isMarket: false, hasInstance: true }),
    ).toBeNull();
  });

  it('계좌가 없으면 막는다', () => {
    expect(
      orderBlockReason({ target: ok, qty: '1', price: '71900', isMarket: false, hasInstance: false }),
    ).toContain('계좌');
  });

  it('주문할 수 없는 대상이면 그 사유를 그대로 쓴다 — 새 문장을 만들지 않는다', () => {
    const coin = orderTarget({ code: 'BTC', assetClass: 'crypto', price: 91000000 });
    expect(
      orderBlockReason({ target: coin, qty: '1', price: '1', isMarket: false, hasInstance: true }),
    ).toBe(coin.note);
  });

  it.each(['0', '', '-3', 'abc'])('수량이 %s 면 막는다', (q) => {
    expect(
      orderBlockReason({ target: ok, qty: q, price: '71900', isMarket: false, hasInstance: true }),
    ).toContain('수량');
  });

  it('지정가인데 가격이 비면 막는다', () => {
    expect(
      orderBlockReason({ target: ok, qty: '1', price: '', isMarket: false, hasInstance: true }),
    ).toContain('지정가');
  });

  it('시장가면 가격이 비어도 낼 수 있다', () => {
    expect(
      orderBlockReason({ target: ok, qty: '1', price: '', isMarket: true, hasInstance: true }),
    ).toBeNull();
  });
});

describe('nextOrderPrice — 채울 때만 채우고, 고객 입력은 덮지 않는다', () => {
  const t = (code: string, price: number) => orderTarget({ code, assetClass: 'stock', price });

  it('종목이 바뀌면 이전 종목의 가격을 남기지 않는다', () => {
    const a = t('005930', 71900);
    let memo = initialPriceSeed(a);
    const r = nextOrderPrice(memo, t('066570', 92000));
    expect(r.next).toBe('92000');
    expect(r.memo).toEqual({ code: '066570', seeded: true });
  });

  it('★새 종목의 시세를 아직 못 받았으면 이전 가격을 지우고 비운다★', () => {
    const memo = initialPriceSeed(t('005930', 71900));
    const r = nextOrderPrice(memo, t('066570', 0));
    expect(r.next).toBe('');
    expect(r.memo).toEqual({ code: '066570', seeded: false });
  });

  it('같은 종목의 첫 실시세는 한 번 채운다', () => {
    const memo = initialPriceSeed(t('005930', 0));
    expect(memo).toEqual({ code: '005930', seeded: false });
    const r = nextOrderPrice(memo, t('005930', 71900));
    expect(r.next).toBe('71900');
    expect(r.memo.seeded).toBe(true);
  });

  it('이미 채운 뒤 틱이 더 와도 건드리지 않는다 — 고객이 고쳐 둔 값을 덮지 않는다', () => {
    const memo = initialPriceSeed(t('005930', 71900));
    const r = nextOrderPrice(memo, t('005930', 72500));
    expect(r.next).toBeNull();
    expect(r.memo).toBe(memo);
  });

  it('종목 없음(코드 빈 칸)도 하나의 상태로 다룬다', () => {
    const memo = initialPriceSeed(orderTarget({ code: '', price: 0 }));
    expect(memo).toEqual({ code: '', seeded: false });
    const r = nextOrderPrice(memo, t('005930', 71900));
    expect(r.next).toBe('71900');
  });
});

// ── 채운 가격이 실시간 값이 아닐 때 (조각 ㉠-8′) ─────────────────────────────
// 국내주식은 현재가도 호가 라우트에서 온다. 그게 막히면 시세 탭이 일봉 오늘 행의
// 종가로 대신 채우는데(`stockQuoteFallback` · 조각 ㉠-8), 그 사실이 주문 화면까지
// 오지 않아 폼이 지연된 가격을 지정가 칸에 말없이 미리 채웠다.
describe('orderTarget — 대체된 현재가를 실시세인 척 채우지 않는다', () => {
  const stock = { code: '005930', name: '삼성전자', assetClass: 'stock' as const };

  it('일봉 종가로 채운 회차에는 그 사실을 말한다', () => {
    const t = orderTarget({ ...stock, price: 71900, priceSource: 'daily' });
    // 값은 그대로 채운다 — 실제로 받은 값이고, 비우면 고객이 처음부터 쳐야 한다.
    expect(t.priceSeed).toBe('71900');
    expect(t.canOrder).toBe(true);
    expect(t.priceDelayed).toBe(true);
    expect(t.priceNote).toBe(DAILY_PRICE_SEED_NOTE);
    expect(t.priceNote).toContain('일봉 종가');
    expect(t.priceNote).toContain('실시간');
  });

  it('실시세 회차에는 아무 말도 하지 않는다 — 화면이 안 바뀐다', () => {
    const t = orderTarget({ ...stock, price: 71900, priceSource: 'realtime' });
    expect(t.priceNote).toBeNull();
    expect(t.priceDelayed).toBe(false);
  });

  it('★출처를 모르면 침묵한다(§178)★ 지연됐다고 단정하지 않는다', () => {
    const t = orderTarget({ ...stock, price: 71900 });
    expect(t.priceNote).toBeNull();
    expect(t.priceDelayed).toBe(false);
  });

  it('칸이 비어 있으면 붙일 숫자가 없어 할 말도 없다', () => {
    const t = orderTarget({ ...stock, price: 0, priceSource: 'daily' });
    expect(t.priceSeed).toBe('');
    expect(t.priceNote).toBeNull();
    expect(t.priceDelayed).toBe(false);
  });

  it('주문 대상이 없으면 가격 단서도 없다', () => {
    const t = orderTarget({ code: '  ', price: 71900, priceSource: 'daily' });
    expect(t.priceNote).toBeNull();
    expect(t.priceDelayed).toBe(false);
  });

  it('막힌 자산군이어도 채운 값의 출처는 그대로 말한다(막는 사유를 가리지 않는다)', () => {
    const t = orderTarget({ code: 'BTC', assetClass: 'crypto', price: 91000000, priceSource: 'daily' });
    expect(t.canOrder).toBe(false);
    expect(t.note).toContain('국내주식 주문 폼');
    expect(t.priceNote).toBe(DAILY_PRICE_SEED_NOTE);
  });

  it('주문을 막는 사유와 가격 단서는 다른 칸이다 — 하나가 다른 하나를 가리지 않는다', () => {
    const t = orderTarget({ ...stock, price: 71900, priceSource: 'daily' });
    expect(t.note).toBeNull();
    expect(t.priceNote).not.toBeNull();
  });
});

// ── 호출은 «성공했는데» 그 값이 원래 실시간이 아닌 회 (조각 ᵒᵇᵏ-c¹ᶜ²ᵇ) ────────
// `'daily'` 는 호가 호출이 **실패해서** 일봉으로 대신 채운 회의 어휘다. 그런데
// 2026-09-17 에 생긴 `'delayed'`(백엔드 `price_source === 'fdr_daily'` · 해외주식
// 장마감 최근가)는 호출이 **성공한** 회라, 그 문장을 쓰면 「지금 호가를 받지 못해」가
// 거짓이 된다. 그렇다고 아무 말도 안 하면 시세 탭은 「실시간 아님」이라 하는데
// 주문 폼만 말없이 미리 채운다 — 고객이 지연된 값으로 지정가를 낸다.
describe('orderTarget — 호출이 성공한 회의 지연된 값에도 말한다', () => {
  const stock = { code: '005930', name: '삼성전자', assetClass: 'stock' as const };

  it('`delayed` 회차에도 채운 값이 실시간이 아니라고 말한다', () => {
    const t = orderTarget({ ...stock, price: 71900, priceSource: 'delayed' });
    // 값은 그대로 채운다 — 실제로 받은 값이고, 비우면 고객이 처음부터 쳐야 한다.
    expect(t.priceSeed).toBe('71900');
    expect(t.canOrder).toBe(true);
    expect(t.priceDelayed).toBe(true);
    expect(t.priceNote).toBe(DELAYED_PRICE_SEED_NOTE);
  });

  it('★거짓말을 하지 않는다(§178)★ 호가를 못 받았다고 하지 않는다', () => {
    // 이 회는 호가가 KIS 로 멀쩡히 왔을 수 있다 — `'daily'` 문장을 재사용하면 거짓이다.
    expect(DELAYED_PRICE_SEED_NOTE).not.toContain('호가를 받지 못해');
    expect(DELAYED_PRICE_SEED_NOTE).not.toContain('대신 표시');
  });

  it('★대체한 것이 무엇인지 단정하지 않는다(§178)★ 「일봉 종가」라고 적지 않는다', () => {
    // 국내주식은 일봉 종가지만 해외주식(`lib/usStockQuote`)은 장마감 최근가일 수 있다.
    expect(DELAYED_PRICE_SEED_NOTE).not.toContain('일봉');
  });

  it('시세 탭과 같은 말을 쓴다 — 두 화면이 다른 말을 하면 안 된다', () => {
    // 시세 탭 배지: 「실시간 아님 · hh:mm 갱신」 · 호가 꼬리: 「현재가는 실시간 값이 아닙니다.」
    expect(DELAYED_PRICE_SEED_NOTE).toContain('실시간');
    expect(DELAYED_PRICE_SEED_NOTE).toContain('가격을 확인');
  });

  it('두 문장은 서로 다른 문장이어야 한다 — 같으면 한쪽이 거짓이다', () => {
    expect(DELAYED_PRICE_SEED_NOTE).not.toBe(DAILY_PRICE_SEED_NOTE);
  });

  it('칸이 비어 있으면 `delayed` 회차여도 할 말이 없다', () => {
    const t = orderTarget({ ...stock, price: 0, priceSource: 'delayed' });
    expect(t.priceSeed).toBe('');
    expect(t.priceNote).toBeNull();
    expect(t.priceDelayed).toBe(false);
  });

  it('주문 대상이 없으면 가격 단서도 없다', () => {
    const t = orderTarget({ code: '  ', price: 71900, priceSource: 'delayed' });
    expect(t.priceNote).toBeNull();
    expect(t.priceDelayed).toBe(false);
  });

  it('막힌 자산군(해외주식)이어도 채운 값의 출처는 그대로 말한다', () => {
    const t = orderTarget({ code: 'AAPL', name: 'Apple', assetClass: 'us_stock', price: 232.1, priceSource: 'delayed' });
    expect(t.canOrder).toBe(false);
    expect(t.note).toContain('국내주식 주문 폼');
    expect(t.priceNote).toBe(DELAYED_PRICE_SEED_NOTE);
    expect(t.priceDelayed).toBe(true);
  });

  it('주문을 막는 사유와 가격 단서는 다른 칸이다', () => {
    const t = orderTarget({ ...stock, price: 71900, priceSource: 'delayed' });
    expect(t.note).toBeNull();
    expect(t.priceNote).not.toBeNull();
  });

  it('`realtime` 은 여전히 침묵한다 — 이 변경이 실시세 회를 건드리지 않았다', () => {
    const t = orderTarget({ ...stock, price: 71900, priceSource: 'realtime' });
    expect(t.priceNote).toBeNull();
    expect(t.priceDelayed).toBe(false);
  });
});

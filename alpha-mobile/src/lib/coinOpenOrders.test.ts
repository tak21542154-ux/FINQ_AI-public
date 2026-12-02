import { describe, it, expect } from 'vitest';
import {
  COIN_OPEN_ORDERS_EMPTY_TEXT,
  COIN_OPEN_ORDERS_READONLY_NOTE,
  COIN_OPEN_ORDERS_TITLE,
  coinOpenOrdersAskable,
  coinOpenOrdersState,
  coinOpenOrdersStateOf,
  openOrdersThrownNote,
  openOrderPriceText,
  openOrderQtyText,
  openOrderSideLabel,
  openOrdersReasonNote,
  openOrdersEmptyText,
  openOrdersReadonlyNote,
  openOrdersTitle,
  openOrdersVenueLabel,
  type CoinOpenOrderRow,
} from './coinOpenOrders';

// ★이 파일이 지키는 것★ 「물어봤고 없다(`[]`)」와 「못 물어봤다(`null`)」를 뭉치지
// 않는 것. 뭉치면 거래소에 걸려 있는 주문을 고객이 없는 것으로 읽고, 그대로 한 번
// 더 내면 실자금 이중주문이다. 백엔드 계약은 `app/services/instance_open_orders.py`.

const row = (o: Partial<CoinOpenOrderRow> = {}): CoinOpenOrderRow => ({
  order_id: 'a-1',
  symbol: 'KRW-BTC',
  side: 'bid',
  order_type: 'limit',
  price: 90_000_000,
  quantity: 0.5,
  remaining_quantity: 0.5,
  created_at: '2026-09-17T01:00:00+09:00',
  state: 'wait',
  ...o,
});

describe('coinOpenOrdersAskable — 물어볼 계좌만 두드린다', () => {
  it('코인·현물 계좌는 묻는다', () => {
    expect(coinOpenOrdersAskable('crypto')).toBe(true);
    expect(coinOpenOrdersAskable('spot')).toBe(true);
    expect(coinOpenOrdersAskable(' CRYPTO ')).toBe(true);
  });

  it('글로벌 선물도 묻는다 — 어댑터에 조회가 생겼다(2026-09-17 ᵒᵐᶜ-b¹ᵇ²)', () => {
    // 종전에는 `CCXTAdapter` 에 미체결 조회가 없어 묻지 않았다. 이제 `get_orders`
    // 가 있어 서버가 답한다 — 여기서 안 물으면 폰만 그 답을 못 받는다.
    expect(coinOpenOrdersAskable('futures')).toBe(true);
    expect(coinOpenOrdersAskable(' Futures ')).toBe(true);
  });

  it('어댑터에 미체결 조회가 없는 자산군은 묻지 않는다', () => {
    // ★`us_stock` 은 2026-09-17 조각 ᵒᵐᶜ-b¹ᵇ²ᵇ 로, `stock`(국내주식)은 같은 날
    //   조각 ᵒᵐᶜ-b¹ᵇ²ᶜ 로 빠져나갔다★ 남은 것은 국내 선물옵션뿐이다 —
    //   `kis_derivatives_broker` 에 미체결 조회가 여전히 0개다.
    // ★국내 선물옵션은 «글로벌 선물»과 다른 자산군이다★ 이름이 닮았다고 함께
    //   넓히면 증권사 어댑터가 답할 수 없는 것을 묻게 된다.
    expect(coinOpenOrdersAskable('kr_futures')).toBe(false);
    expect(coinOpenOrdersAskable('kr_options')).toBe(false);
  });

  it('자산군을 모르면 묻지 않는다 — 서버는 그때 국내주식으로 취급한다', () => {
    expect(coinOpenOrdersAskable(null)).toBe(false);
    expect(coinOpenOrdersAskable(undefined)).toBe(false);
    expect(coinOpenOrdersAskable('')).toBe(false);
  });
});

describe('coinOpenOrdersState — [] 와 null 을 가른다', () => {
  it('빈 배열은 「물어봤고 없다」다', () => {
    const s = coinOpenOrdersState({ supported: true, items: [], reason: null });
    expect(s).toEqual({ kind: 'list', rows: [] });
  });

  it('줄이 오면 그대로 싣는다', () => {
    const r = row();
    const s = coinOpenOrdersState({ supported: true, items: [r], reason: null });
    expect(s).toEqual({ kind: 'list', rows: [r] });
  });

  it('items 가 null 이면 「없다」가 아니라 「못 물어봤다」다', () => {
    const s = coinOpenOrdersState({ supported: true, items: null, reason: 'no_keys' });
    expect(s.kind).toBe('unknown');
    expect(s.kind === 'unknown' && s.note).toContain('API 키');
    // ★없다고 말하지 않는다★
    expect(s.kind === 'unknown' && s.note).not.toContain(COIN_OPEN_ORDERS_EMPTY_TEXT);
  });

  it('응답 자체를 못 받았으면(구버전 백엔드 404·통신 실패) 못 물어본 것이다', () => {
    const s = coinOpenOrdersState(null);
    expect(s.kind).toBe('unknown');
    expect(s.kind === 'unknown' && s.note).toBe('미체결 주문을 확인하지 못했습니다.');
  });
});

describe('openOrdersReasonNote — 다시 눌러 될 일과 안 될 일을 가른다', () => {
  it('미지원 자산군은 「다시 해 보라」고 하지 않는다', () => {
    const n = openOrdersReasonNote('unsupported_asset_class');
    expect(n).toContain('아직 여기서 확인할 수 없습니다');
    expect(n).not.toContain('실패');
  });

  it('모의 계좌는 거래소에 걸린 주문이 없다는 사실을 적는다', () => {
    expect(openOrdersReasonNote('mock_adapter')).toContain('실계좌에서만');
  });

  it('조회 실패는 거래소가 말한 사유를 그대로 달고 온다', () => {
    expect(openOrdersReasonNote('error: RuntimeError: timeout')).toContain('timeout');
  });

  it('모르는 사유를 지어내지 않고 그대로 옮긴다', () => {
    expect(openOrdersReasonNote('something_new')).toContain('something_new');
  });
});

describe('줄 칸 — 부분 체결과 시장가를 숨기지 않는다', () => {
  it('남은 수량이 주문 수량과 다르면 둘 다 적는다', () => {
    expect(openOrderQtyText(row({ quantity: 10, remaining_quantity: 7 }))).toBe('7 / 10');
  });

  it('부분 체결이 아니면 하나만 적는다', () => {
    expect(openOrderQtyText(row({ quantity: 10, remaining_quantity: 10 }))).toBe('10');
  });

  it('시장가(가격 0)는 0 원이라고 적지 않는다', () => {
    expect(openOrderPriceText(row({ price: 0 }))).toBe('시장가');
  });

  it('국내 거래소와 ccxt 의 매수·매도 표기를 둘 다 읽는다', () => {
    expect(openOrderSideLabel('bid')).toBe('매수');
    expect(openOrderSideLabel('sell')).toBe('매도');
    expect(openOrderSideLabel('weird')).toBe('');
  });
});

describe('꼬리말 — 되돌릴 곳을 접수 문구와 같은 말로 적는다', () => {
  it('취소·정정은 거래소 앱이라고 말한다(이 칸은 조회만 한다)', () => {
    expect(COIN_OPEN_ORDERS_READONLY_NOTE).toContain('거래소 앱');
    expect(COIN_OPEN_ORDERS_READONLY_NOTE).toContain('조회만');
  });
});

describe('해외주식도 이 칸을 채운다 — 조각 ᵒᵐᶜ-b¹ᵇ²ᵇ', () => {
  it('us_stock 을 물어본다 — 종전에는 안 물었다', () => {
    expect(coinOpenOrdersAskable('us_stock')).toBe(true);
    expect(coinOpenOrdersAskable(' US_STOCK ')).toBe(true);
  });

  it('국내 선물옵션은 여전히 안 묻는다 — 어댑터에 조회가 없다', () => {
    expect(coinOpenOrdersAskable('kr_futures')).toBe(false);
    expect(coinOpenOrdersAskable('kr_options')).toBe(false);
  });

  it('해외주식은 증권사, 코인은 거래소 — 엉뚱한 앱으로 보내지 않는다', () => {
    expect(openOrdersVenueLabel('us_stock')).toBe('증권사');
    expect(openOrdersVenueLabel('crypto')).toBe('거래소');
    expect(openOrdersVenueLabel('futures')).toBe('거래소');
    expect(openOrdersVenueLabel(null)).toBe('거래소');
  });

  it('코인 문구는 한 글자도 안 바뀐다 — 종전 상수와 같다', () => {
    expect(openOrdersTitle('crypto')).toBe(COIN_OPEN_ORDERS_TITLE);
    expect(openOrdersEmptyText('crypto')).toBe(COIN_OPEN_ORDERS_EMPTY_TEXT);
    expect(openOrdersReadonlyNote('crypto')).toBe(COIN_OPEN_ORDERS_READONLY_NOTE);
  });

  it('해외주식 문구는 증권사로 말한다', () => {
    expect(openOrdersTitle('us_stock')).toBe('증권사 미체결 주문');
    expect(openOrdersEmptyText('us_stock')).toContain('증권사에 걸려 있는');
    expect(openOrdersReadonlyNote('us_stock')).toContain('증권사 앱');
  });

  it('사유 문구도 서버가 실어 준 자산군을 따른다', () => {
    const resp = { supported: true, items: null, reason: 'error: timeout',
                   asset_class: 'us_stock' };
    const s = coinOpenOrdersState(resp);
    expect(s.kind).toBe('unknown');
    expect(s.kind === 'unknown' && s.note).toContain('증권사 조회가 실패');
  });

  it('자산군을 안 주면 종전 그대로 거래소라고 말한다', () => {
    expect(openOrdersReasonNote('error: timeout')).toContain('거래소 조회가 실패');
    expect(openOrdersReasonNote('no_keys')).toContain('거래소 API 키');
  });
});

describe('국내주식도 이 칸을 채운다 — 조각 ᵒᵐᶜ-b¹ᵇ²ᶜ (2026-09-17)', () => {
  it('stock 을 물어본다 — 종전에는 안 물었다', () => {
    // `HantuBroker.get_open_orders`(KIS `inquire-daily-ccld` · CCLD_DVSN=02)가 나서
    // 서버가 답한다. 여기서 안 물으면 폰만 그 답을 못 받는다.
    expect(coinOpenOrdersAskable('stock')).toBe(true);
    expect(coinOpenOrdersAskable(' Stock ')).toBe(true);
  });

  it('국내주식도 증권사라고 말한다 — 거래소 앱으로 보내지 않는다', () => {
    expect(openOrdersVenueLabel('stock')).toBe('증권사');
    expect(openOrdersTitle('stock')).toBe('증권사 미체결 주문');
    expect(openOrdersEmptyText('stock')).toContain('증권사에 걸려 있는');
    expect(openOrdersReadonlyNote('stock')).toContain('증권사 앱');
  });

  it('자산군을 «못 받은» 회까지 증권사라고 단정하지 않는다', () => {
    // 서버는 빈 자산군을 국내주식으로 읽지만, 이 라벨은 코인 화면도 함께 쓰는
    // 한 벌이다 — 모르는 회에 「증권사」라고 적으면 코인 고객을 엉뚱한 앱으로 보낸다.
    expect(openOrdersVenueLabel('')).toBe('거래소');
    expect(openOrdersVenueLabel(undefined)).toBe('거래소');
  });

  it('키움 OCX 계좌는 「걸린 주문이 없다」가 아니라 「여기서는 못 본다」다', () => {
    // 서버가 `adapter_no_open_orders` 로 답하는 갈래. 이 둘을 뭉치면 걸려 있는
    // 주문을 없는 것으로 읽고 그대로 한 번 더 내서 실자금 이중주문이 된다.
    const n = openOrdersReasonNote('adapter_no_open_orders', 'stock');
    expect(n).toContain('증권사 앱');
    expect(n).not.toContain('없습니다 —');
    expect(n).not.toBe(openOrdersEmptyText('stock'));
  });

  it('국내주식 조회 실패도 증권사로 말한다', () => {
    expect(openOrdersReasonNote('error: timeout', 'stock')).toContain('증권사 조회가 실패');
  });

  it('코인 문구는 여전히 한 글자도 안 바뀐다', () => {
    expect(openOrdersTitle('crypto')).toBe(COIN_OPEN_ORDERS_TITLE);
    expect(openOrdersEmptyText('crypto')).toBe(COIN_OPEN_ORDERS_EMPTY_TEXT);
    expect(openOrdersReadonlyNote('crypto')).toBe(COIN_OPEN_ORDERS_READONLY_NOTE);
  });
});

// ★조회가 깨진 회의 사유는 «거래소가 말한 것»을 옮긴다★ (2026-09-19)
// 종전에는 서버가 `error: RuntimeError` 만 보냈고 이 줄은 그것을 괄호에 넣어
// 「… 확인하지 못했습니다 (RuntimeError).」 라고 적었다 — 고객은 왜 못 봤는지
// (키 만료·IP 미등록·호출 제한) 읽을 수 없어 같은 주문을 한 번 더 냈다.
describe('openOrdersReasonNote — 거래소 원문', () => {
  it('원문이 실려 오면 그것을 적는다 (예외 이름은 안 적는다)', () => {
    const note = openOrdersReasonNote(
      'error: RuntimeError: Coinone open orders error: error_code=4 잘못된 API 키입니다',
    );
    expect(note).toContain('거래소 조회가 실패해 미체결 주문을 확인하지 못했습니다 —');
    expect(note).toContain('error_code=4 잘못된 API 키입니다');
    expect(note).not.toContain('RuntimeError');
  });

  // ★2026-09-19 조각 ᵝ¹ᵅ¹ᵃ¹ — 예외 이름을 버린다★ PC 가 먼저 버렸다(`93976991d`).
  //   「TimeoutError」·「RuntimeError」 는 고객에게 뜻이 없고, 읽은 고객은 제품이
  //   깨진 줄 안다. 사유가 없으면 사유 자리를 통째로 빼고 «어디서 볼지» 만 적는다.
  it('원문이 없으면 예외 이름을 한 글자도 안 내보낸다', () => {
    const note = openOrdersReasonNote('error: RuntimeError');
    expect(note).toBe(
      '거래소 조회가 실패해 미체결 주문을 확인하지 못했습니다 — ' +
        '걸린 주문은 거래소 앱에서 확인해 주세요.',
    );
    expect(note).not.toContain('RuntimeError');
    expect(note).not.toContain('(');
  });

  it('타임아웃도 마찬가지다 — 「TimeoutError」 가 고객 화면에 안 선다', () => {
    const note = openOrdersReasonNote('error: TimeoutError');
    expect(note).not.toContain('TimeoutError');
    expect(note).toContain('걸린 주문은 거래소 앱에서 확인해 주세요');
  });

  it('곳 이름은 원문이 없는 회에도 자산군을 따른다', () => {
    const note = openOrdersReasonNote('error: TimeoutError', 'us_stock');
    expect(note).toBe(
      '증권사 조회가 실패해 미체결 주문을 확인하지 못했습니다 — ' +
        '걸린 주문은 증권사 앱에서 확인해 주세요.',
    );
  });

  // ★모르는 사유는 손대지 않는다(§178)★ `error:` 꼴이 아닌 값은 우리 서버의 갈래
  //   이름이라 종전과 한 글자도 다르지 않다.
  it('`error:` 꼴이 아닌 사유는 종전 그대로 괄호에 옮긴다', () => {
    expect(openOrdersReasonNote('something_new')).toBe(
      '미체결 주문을 확인하지 못했습니다 (something_new).',
    );
  });

  it('곳 이름은 자산군을 따른다 — 해외주식은 「증권사」다', () => {
    const note = openOrdersReasonNote('error: RuntimeError: 토큰이 만료되었습니다', 'us_stock');
    expect(note).toContain('증권사 조회가 실패해');
    expect(note).toContain('토큰이 만료되었습니다');
  });
});

// ★이 묶음이 지키는 것(2026-09-19 조각 ᵝ¹ᵅ¹ᵃ¹ᵝ)★ 「서버가 거절했다」와 「서버에
//   닿지도 못했다」를 **같은 글자로 말하지 않는 것**. 종전에는 `api/client` 가 예외를
//   통째로 삼켜 둘 다 사유 없는 한 줄이 됐고, 고객은 어느 쪽인지 알 수 없어 할 수
//   있는 일도 없었다.
describe('openOrdersThrownNote — 던져진 예외를 고객 말로 옮긴다(PC 와 같은 한 벌)', () => {
  it('서버에 닿지 못한 회는 그 사실을 적는다 — 영어 원문을 안 보인다', () => {
    const note = openOrdersThrownNote(new Error('Network request failed'));
    expect(note.startsWith('미체결 주문을 확인하지 못했습니다 — ')).toBe(true);
    expect(note).not.toContain('Network request failed');
  });

  // ★폰의 throw 형식은 `API Error: <status> — <사유>` 다(`src/api/client.ts`).
  //   접두사·상태코드는 고객이 읽을 말이 아니라 `apiErrorText` 가 걷어낸다.
  it('서버가 사유를 준 회는 그 사유만 적는다 — 접두사를 안 보인다', () => {
    const note = openOrdersThrownNote(new Error('API Error: 503 — 거래소 점검 중입니다'));
    expect(note).toBe('미체결 주문을 확인하지 못했습니다 — 거래소 점검 중입니다');
  });

  // 사유 없이 상태코드만 온 회 — 숫자는 남긴다(고객 문의의 유일한 단서다).
  it('사유 없이 상태코드만 온 회는 그 숫자를 남긴다', () => {
    expect(openOrdersThrownNote(new Error('API Error: 500'))).toBe(
      '미체결 주문을 확인하지 못했습니다 — (500)',
    );
  });

  it('사유를 못 찾으면 사유 자리를 통째로 뺀다(빈 꼬리를 안 남긴다)', () => {
    expect(openOrdersThrownNote(null)).toBe('미체결 주문을 확인하지 못했습니다.');
    expect(openOrdersThrownNote(new Error(''))).toBe('미체결 주문을 확인하지 못했습니다.');
  });

  // ★곳 이름을 안 붙인다★ 우리 서버·고객 인터넷 쪽 실패에 「거래소 조회가 실패해」를
  //   붙이면 거래소가 거절한 것처럼 읽힌다(거짓이다).
  it('거래소가 거절한 것처럼 말하지 않는다', () => {
    const note = openOrdersThrownNote(new Error('Network request failed'));
    expect(note).not.toContain('거래소 조회가 실패해');
    expect(note).not.toContain('증권사 조회가 실패해');
  });
});

describe('coinOpenOrdersStateOf — 답과 예외를 한 자리에서 가른다', () => {
  it('예외가 있으면 그것이 사실이다 — 서버 사유를 안 본다', () => {
    const s = coinOpenOrdersStateOf(null, new Error('Network request failed'));
    expect(s.kind).toBe('unknown');
    if (s.kind === 'unknown') {
      expect(s.note).toBe(openOrdersThrownNote(new Error('Network request failed')));
      expect(s.note).not.toBe('미체결 주문을 확인하지 못했습니다.');
    }
  });

  it('예외가 없으면 종전 그대로다 — 목록도 사유도 한 글자 안 바뀐다', () => {
    const row: CoinOpenOrderRow = {
      order_id: 'a', symbol: 'BTC/KRW', side: 'bid', order_type: 'limit',
      price: 1, quantity: 1, remaining_quantity: 1, created_at: '', state: 'wait',
    };
    expect(coinOpenOrdersStateOf({ supported: true, items: [row], reason: null }, null))
      .toEqual(coinOpenOrdersState({ supported: true, items: [row], reason: null }));
    expect(coinOpenOrdersStateOf({ supported: true, items: null, reason: 'no_keys' }))
      .toEqual(coinOpenOrdersState({ supported: true, items: null, reason: 'no_keys' }));
    expect(coinOpenOrdersStateOf(null, null)).toEqual(coinOpenOrdersState(null));
  });
});

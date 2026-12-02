import { describe, it, expect } from 'vitest';
import {
  apiErrorReason,
  orderbookEmptyHint,
  STOCK_ORDERBOOK_HINT,
  DEFAULT_ORDERBOOK_HINT,
  orderbookFailReason,
  ORDERBOOK_EMPTY_NOTE,
  ORDERBOOK_FAILED_NOTE,
} from './orderbookFailNote';
import { NETWORK_FAIL_TEXT } from './apiErrorText';
import { US_ORDERBOOK_NOTE } from './usStockQuote';

describe('apiErrorReason', () => {
  // 백엔드 `crypto.py` 가 실제로 만드는 detail 들 (`_orderbook_unavailable`)
  it('상장 폐지 사유를 꺼낸다 — detail 안의 " — " 는 살린다', () => {
    const e = new Error(
      'API Error: 503 — 코인 호가 연결 안 됨 (업비트) — 업비트에 KRW-BTT 종목이 없습니다 (상장 폐지·거래 지원 종료).',
    );
    expect(apiErrorReason(e)).toBe(
      '코인 호가 연결 안 됨 (업비트) — 업비트에 KRW-BTT 종목이 없습니다 (상장 폐지·거래 지원 종료).',
    );
  });

  it('요청 제한(429) 사유를 꺼낸다', () => {
    const e = new Error('API Error: 503 — 코인 호가 연결 안 됨 (업비트) — 업비트가 요청 수를 제한했습니다 (HTTP 429).');
    expect(apiErrorReason(e)).toBe('코인 호가 연결 안 됨 (업비트) — 업비트가 요청 수를 제한했습니다 (HTTP 429).');
  });

  it('사유 없이 상태코드만 온 옛 서버는 null — 지어내지 않는다', () => {
    expect(apiErrorReason(new Error('API Error: 503'))).toBeNull();
  });

  it('네트워크 자체 실패는 null', () => {
    expect(apiErrorReason(new Error('Network request failed'))).toBeNull();
    expect(apiErrorReason(new Error('요청 시간 초과'))).toBeNull();
  });

  it('Error 가 아닌 값도 안전하게 처리한다', () => {
    expect(apiErrorReason(undefined)).toBeNull();
    expect(apiErrorReason(null)).toBeNull();
    expect(apiErrorReason({ detail: '무언가' })).toBeNull();
    expect(apiErrorReason('API Error: 503 — 문자열로 던진 경우')).toBe('문자열로 던진 경우');
  });
});

describe('orderbookEmptyHint', () => {
  it('사유를 알면 그대로 전하고 현재가 상태를 잇는다', () => {
    expect(orderbookEmptyHint('crypto', '업비트가 요청 수를 제한했습니다 (HTTP 429).')).toBe(
      '업비트가 요청 수를 제한했습니다 (HTTP 429). 현재가는 실시세로 표시 중입니다.',
    );
  });

  it('사유를 모르면 갈래별 기존 문구 그대로다', () => {
    expect(orderbookEmptyHint('stock', null)).toBe(STOCK_ORDERBOOK_HINT);
    expect(orderbookEmptyHint('crypto', null)).toBe(DEFAULT_ORDERBOOK_HINT);
    expect(orderbookEmptyHint('futures', null)).toBe(DEFAULT_ORDERBOOK_HINT);
    expect(orderbookEmptyHint('spot', null)).toBe(DEFAULT_ORDERBOOK_HINT);
  });

  it('사유가 있으면 갈래와 무관하게 사유가 이긴다', () => {
    const r = '업비트가 KRW-BTC 호가를 빈 채로 보냈습니다.';
    expect(orderbookEmptyHint('stock', r)).toContain(r);
  });
});

describe('orderbookFailReason — 서버에 닿지도 못한 실패', () => {
  // ★고치기 전의 실제 동작★ 이 갈래는 전부 null 이었고, 화면은
  // 「호가는 준비 중입니다」라고 말했다 — 인터넷이 끊긴 것을 미구현 기능이라 한 것이다.
  it('런타임이 던지는 영어를 한국어 한 벌로 바꾼다', () => {
    for (const m of ['Network request failed', 'TypeError: Network request failed', 'Failed to fetch', 'Load failed']) {
      expect(orderbookFailReason(new Error(m))).toBe(NETWORK_FAIL_TEXT);
    }
  });

  it('문자열로 던져도 같다', () => {
    expect(orderbookFailReason('Network request failed')).toBe(NETWORK_FAIL_TEXT);
  });

  it('빈상태 둘째 줄이 「준비 중」이 아니라 연결 실패를 말한다', () => {
    const note = orderbookFailReason(new Error('Network request failed'));
    const hint = orderbookEmptyHint('crypto', note);
    expect(hint).toContain('서버에 연결하지 못했습니다');
    expect(hint).not.toContain('준비 중');
  });

  // ★부분 일치로 잡지 않는다★ 서버가 준 사유 안에 그 영어가 들어 있으면
  // 그건 **서버에 닿은 것**이라 「연결하지 못했습니다」는 거짓이 된다.
  it('서버가 준 사유가 있으면 그 말이 이긴다', () => {
    expect(orderbookFailReason(new Error('API Error: 503 — 업비트 Network request failed 라고 함'))).toBe(
      '업비트 Network request failed 라고 함',
    );
  });

  it('그 밖의 알 수 없는 실패는 여전히 null — 지어내지 않는다', () => {
    expect(orderbookFailReason(new Error('API Error: 503'))).toBeNull();
    expect(orderbookFailReason(new Error('boom'))).toBeNull();
    expect(orderbookFailReason(undefined)).toBeNull();
    expect(orderbookFailReason(null)).toBeNull();
    expect(orderbookFailReason({ detail: '무언가' })).toBeNull();
  });

  // 우리 클라이언트가 이미 한국어로 바꿔 둔 타임아웃은 이 갈래가 아니다(닿았을 수도 있다).
  it('클라이언트가 지은 한국어 메시지는 건드리지 않는다', () => {
    expect(orderbookFailReason(new Error('요청 시간 초과'))).toBeNull();
  });
});

// ── 국내주식 현재가가 일봉 종가로 «대체된» 회차 (2026-09-07) ──────────────────
describe('orderbookEmptyHint — priceSource', () => {
  it('기본값은 예전 그대로다 (부르는 자리를 안 고쳐도 뜻이 안 바뀐다)', () => {
    expect(orderbookEmptyHint('stock', null)).toBe(orderbookEmptyHint('stock', null, 'realtime'));
    expect(orderbookEmptyHint('crypto', '사유')).toBe(orderbookEmptyHint('crypto', '사유', 'realtime'));
  });

  it('대체된 현재가에 「실시세로 표시 중」이라고 하지 않는다', () => {
    const hint = orderbookEmptyHint('stock', 'API 게이트웨이 오류 (HTTP 502).', 'daily');
    expect(hint).toContain('API 게이트웨이 오류 (HTTP 502).');
    expect(hint).not.toContain('실시세로 표시');
    expect(hint).toContain('일봉 종가');
    expect(hint).toContain('실시간 값이 아닙니다');
  });

  it('사유를 몰라도 「호가 소스 미연결」로 돌아가지 않는다 — 막혔다는 것은 안다', () => {
    const hint = orderbookEmptyHint('stock', null, 'daily');
    expect(hint).toBe(`${ORDERBOOK_FAILED_NOTE} 현재가는 일봉 종가로 대신 표시 중입니다 — 실시간 값이 아닙니다.`);
    expect(hint).not.toContain('미연결');
  });
});

describe('ORDERBOOK_EMPTY_NOTE', () => {
  it('글로벌 갈래와 같은 문장이다 — 문구를 두 벌로 두지 않는다', () => {
    expect(ORDERBOOK_EMPTY_NOTE).toBe('거래소 호가가 비어 있습니다.');
  });

  it('빈 호가를 「미연결」이라 하지 않는다', () => {
    expect(orderbookEmptyHint('stock', ORDERBOOK_EMPTY_NOTE)).toBe(
      '거래소 호가가 비어 있습니다. 현재가는 실시세로 표시 중입니다.',
    );
  });
});

describe("'delayed' — 해외주식처럼 원래 실시간이 아닌 값", () => {
  it('「대신 표시 중」이 아니라 「실시간 값이 아닙니다」로 적는다', () => {
    // 해외주식은 무엇으로 대체한 게 아니라 그 갈래가 주는 값이 장마감 최근가·
    // 일봉 종가다(`lib/usStockQuote`). 대체 꼬리를 붙이면 무엇이 막혔다는 뜻이 된다.
    const hint = orderbookEmptyHint('us_stock', US_ORDERBOOK_NOTE, 'delayed');
    expect(hint).toContain(US_ORDERBOOK_NOTE);
    expect(hint).toContain('현재가는 실시간 값이 아닙니다.');
    expect(hint).not.toContain('대신 표시 중');
  });

  it('실시세로 받은 회차에는 종전 꼬리 그대로다', () => {
    const hint = orderbookEmptyHint('us_stock', US_ORDERBOOK_NOTE, 'realtime');
    expect(hint).toContain('현재가는 실시세로 표시 중입니다.');
  });
});

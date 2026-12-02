import { describe, it, expect } from 'vitest';
import {
  judgeGlobalOrderbook, globalOrderbookFailNote, expectedMarketType,
  ORDERBOOK_NOT_DEPLOYED_TEXT, type GlobalOrderbookResp,
} from './globalOrderbook';
import { NETWORK_FAIL_TEXT } from './apiErrorText';
import { orderbookEmptyHint } from './orderbookFailNote';

const ok = (over: Partial<GlobalOrderbookResp> = {}): GlobalOrderbookResp => ({
  exchange: 'binance', symbol: 'BTC/USDT:USDT', market_type: 'future', source: 'public',
  asks: [{ price: 80100, quantity: 1.2 }],
  bids: [{ price: 80090, quantity: 0.8 }],
  ...over,
});

describe('expectedMarketType — 백엔드와 같은 잣대(콜론 유무)', () => {
  it('무기한 선물', () => expect(expectedMarketType('BTC/USDT:USDT')).toBe('future'));
  it('현물', () => expect(expectedMarketType('BTC/USDT')).toBe('spot'));
});

describe('judgeGlobalOrderbook', () => {
  it('공개 실호가는 그대로 그린다', () => {
    const v = judgeGlobalOrderbook('BTC/USDT:USDT', ok());
    expect(v.ok).toBe(true);
    if (v.ok) {
      expect(v.asks).toEqual([{ price: 80100, qty: 1.2 }]);
      expect(v.bids).toEqual([{ price: 80090, qty: 0.8 }]);
    }
  });

  it('현물 심볼에 현물 응답도 그린다', () => {
    const v = judgeGlobalOrderbook('BTC/USDT', ok({ symbol: 'BTC/USDT', market_type: 'spot' }));
    expect(v.ok).toBe(true);
  });

  it('source 가 public 이 아니면 그리지 않고 백엔드 사유를 그대로 전한다', () => {
    const v = judgeGlobalOrderbook('BTC/USDT:USDT', ok({
      source: 'none', asks: [], bids: [], reason: '공개 호가 조회 실패: 요청 제한',
    }));
    expect(v).toEqual({ ok: false, note: '공개 호가 조회 실패: 요청 제한' });
  });

  it('사유 없는 실패는 지어내지 않고 우리 문장 한 줄만 말한다', () => {
    const v = judgeGlobalOrderbook('BTC/USDT:USDT', ok({ source: 'none', asks: [], bids: [] }));
    expect(v).toEqual({ ok: false, note: '거래소 공개 호가를 받지 못했습니다.' });
  });

  it('★현물 자리에 선물 호가가 오면 그리지 않는다★', () => {
    const v = judgeGlobalOrderbook('BTC/USDT', ok({ market_type: 'future' }));
    expect(v.ok).toBe(false);
    if (!v.ok) {
      expect(v.note).toContain('무기한 선물');
      expect(v.note).toContain('서버 업데이트');
    }
  });

  it('선물 자리에 현물 호가가 와도 그리지 않는다', () => {
    const v = judgeGlobalOrderbook('BTC/USDT:USDT', ok({ market_type: 'spot' }));
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.note).toContain('현물');
  });

  it('★200 + 빈 배열을 실호가처럼 그리지 않는다★', () => {
    const v = judgeGlobalOrderbook('BTC/USDT:USDT', ok({ asks: [], bids: [] }));
    expect(v).toEqual({ ok: false, note: '거래소 호가가 비어 있습니다.' });
  });

  it('값이 0 이하인 줄은 버린다 — 한쪽만 남아도 그린다', () => {
    const v = judgeGlobalOrderbook('BTC/USDT:USDT', ok({
      asks: [{ price: 0, quantity: 1 }], bids: [{ price: 80090, quantity: 0.8 }],
    }));
    expect(v.ok).toBe(true);
    if (v.ok) {
      expect(v.asks).toEqual([]);
      expect(v.bids).toHaveLength(1);
    }
  });

  it('응답이 없으면 아는 척하지 않는다', () => {
    expect(judgeGlobalOrderbook('BTC/USDT:USDT', null)).toEqual({
      ok: false, note: '호가 응답을 읽지 못했습니다.',
    });
  });

  it('market_type 이 없는 옛 서버 응답은 시장 판정을 하지 않는다(값은 그린다)', () => {
    const v = judgeGlobalOrderbook('BTC/USDT:USDT', ok({ market_type: undefined }));
    expect(v.ok).toBe(true);
  });
});

describe('globalOrderbookFailNote', () => {
  it('★404 는 영어 "Not Found" 를 흘리지 않고 서버 갱신이 필요하다고 말한다★', () => {
    expect(globalOrderbookFailNote(new Error('API Error: 404 — Not Found')))
      .toBe(ORDERBOOK_NOT_DEPLOYED_TEXT);
    expect(globalOrderbookFailNote(new Error('API Error: 404'))).toBe(ORDERBOOK_NOT_DEPLOYED_TEXT);
  });

  it('서버가 준 사유는 그대로 전한다', () => {
    expect(globalOrderbookFailNote(new Error('API Error: 503 — 거래소 응답 없음')))
      .toBe('거래소 응답 없음');
  });

  it('서버에 닿지 못한 실패는 한 벌뿐인 네트워크 문장을 쓴다', () => {
    expect(globalOrderbookFailNote(new Error('Network request failed')))
      .toBe(NETWORK_FAIL_TEXT);
  });

  it('알 수 없는 실패는 null — 화면이 기존 문구로 돌아간다', () => {
    expect(globalOrderbookFailNote(new Error('API Error: 500'))).toBeNull();
  });
});

describe('빈상태 둘째 줄에 그대로 실린다', () => {
  it('사유가 있으면 「준비 중」이라고 말하지 않는다', () => {
    const v = judgeGlobalOrderbook('BTC/USDT:USDT', ok({ source: 'none', asks: [], bids: [] }));
    const note = v.ok ? null : v.note;
    const hint = orderbookEmptyHint('futures', note);
    expect(hint).toContain('거래소 공개 호가를 받지 못했습니다.');
    expect(hint).not.toContain('준비 중');
  });
});

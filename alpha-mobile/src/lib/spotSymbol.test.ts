import { describe, it, expect } from 'vitest';
import { toSpotCcxtSymbol } from './spotSymbol';
import { CRYPTO_SPOT } from '../data/symbols';

describe('toSpotCcxtSymbol', () => {
  it('★콜론을 절대 붙이지 않는다★ — 붙으면 백엔드가 선물 마켓을 읽는다', () => {
    for (const s of CRYPTO_SPOT) {
      const sym = toSpotCcxtSymbol(s.code);
      expect(sym).not.toBeNull();
      expect(sym!.includes(':')).toBe(false);
    }
  });

  it('종목 목록의 현물 코드는 그대로 ccxt 현물 심볼이다', () => {
    expect(toSpotCcxtSymbol('BTC/USDT')).toBe('BTC/USDT');
    expect(toSpotCcxtSymbol('PEPE/USDT')).toBe('PEPE/USDT');
  });

  it('선물 형식으로 들어와도 정산통화 꼬리를 떼고 현물로 되돌린다', () => {
    expect(toSpotCcxtSymbol('BTC/USDT:USDT')).toBe('BTC/USDT');
    expect(toSpotCcxtSymbol('SOL/USDT:USDT')).toBe('SOL/USDT');
  });

  it('붙여쓴 표기·베이스만·업비트 원화 표기도 USDT 마켓으로 옮긴다', () => {
    expect(toSpotCcxtSymbol('BTCUSDT')).toBe('BTC/USDT');
    expect(toSpotCcxtSymbol('BTC')).toBe('BTC/USDT');
    expect(toSpotCcxtSymbol('KRW-BTC')).toBe('BTC/USDT');
    expect(toSpotCcxtSymbol('BTC/KRW')).toBe('BTC/USDT');
    expect(toSpotCcxtSymbol('BTCKRW')).toBe('BTC/USDT');
  });

  it('USDT 가 아닌 견적통화는 보존한다 — 있는 마켓을 다른 마켓으로 바꾸지 않는다', () => {
    expect(toSpotCcxtSymbol('ETH/BTC')).toBe('ETH/BTC');
    expect(toSpotCcxtSymbol('BTC/USDC')).toBe('BTC/USDC');
  });

  it('공백·대소문자를 정규화한다', () => {
    expect(toSpotCcxtSymbol('  btc/usdt  ')).toBe('BTC/USDT');
    expect(toSpotCcxtSymbol('sol')).toBe('SOL/USDT');
  });

  it('읽을 수 없으면 null — 아무 심볼이나 지어내 물어보지 않는다', () => {
    expect(toSpotCcxtSymbol('')).toBeNull();
    expect(toSpotCcxtSymbol('   ')).toBeNull();
    expect(toSpotCcxtSymbol('/USDT')).toBeNull();
    expect(toSpotCcxtSymbol('KRW-')).toBeNull();
    expect(toSpotCcxtSymbol(':USDT')).toBeNull();
  });
});

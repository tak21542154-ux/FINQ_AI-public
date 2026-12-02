/**
 * loginMethodHost — 앱키(OpenAPI) 주소가 실재하지 않는 증권사에는 그 방식을
 * 내주지 않는다 (BACKLOG ㋐-4′ᵃ · PC 쪽 같은 판정은 `alpha-desktop` `3e255404d`)
 */
import { describe, it, expect } from 'vitest';
import {
  OPENAPI_HOST_MISSING_BROKER_IDS,
  connectionTypesForBroker,
  connectionTypeIsMoot,
  CONNECTION_TYPE_MOOT_BROKER_IDS,
  resolveConnectionType,
  connectionNotice,
} from './loginMethodHost';
import { BROKERS } from '../api/client';

describe('앱키 주소가 없는 증권사는 앱키 방식을 못 고른다', () => {
  it('삼성·미래에셋은 국내주식에서 OCX 하나만 준다', () => {
    for (const id of OPENAPI_HOST_MISSING_BROKER_IDS) {
      expect(connectionTypesForBroker(id, 'stock')).toEqual(['ocx']);
    }
  });

  it('그 둘은 폰 증권사 목록에 실제로 있다 — 없는 id 를 막고 있는 게 아니다', () => {
    for (const id of OPENAPI_HOST_MISSING_BROKER_IDS) {
      expect(BROKERS.some((b) => b.id === id && b.assetClass === 'stock')).toBe(true);
    }
  });

  it('나머지 국내주식은 두 방식 그대로다', () => {
    const others = BROKERS.filter(
      (b) =>
        b.assetClass === 'stock' &&
        !OPENAPI_HOST_MISSING_BROKER_IDS.includes(b.id) &&
        !CONNECTION_TYPE_MOOT_BROKER_IDS.includes(b.id),
    );
    expect(others.length).toBeGreaterThan(0);
    for (const b of others) {
      expect(connectionTypesForBroker(b.id, 'stock')).toEqual(['openapi', 'ocx']);
    }
  });

  describe('연결 방식을 고를 일이 없는 곳은 고르라고 시키지 않는다 (모의투자)', () => {
    it('그 id 들은 폰 국내주식 목록에 실제로 있다 — 없는 id 를 다루고 있는 게 아니다', () => {
      for (const id of CONNECTION_TYPE_MOOT_BROKER_IDS) {
        expect(BROKERS.some((b) => b.id === id && b.assetClass === 'stock')).toBe(true);
      }
    });

    it('방식은 서버 기본값 한 벌뿐이다 — OCX 를 내주지 않는다', () => {
      for (const id of CONNECTION_TYPE_MOOT_BROKER_IDS) {
        expect(connectionTypesForBroker(id, 'stock')).toEqual(['openapi']);
        expect(connectionTypeIsMoot(id, 'stock')).toBe(true);
      }
    });

    it('OCX 가 골라져 있어도 openapi 로 되돌아온다 — 화면과 서버가 갈리지 않는다', () => {
      for (const id of CONNECTION_TYPE_MOOT_BROKER_IDS) {
        expect(resolveConnectionType(id, 'stock', 'ocx')).toBe('openapi');
      }
    });

    it('앱키 주소가 없는 증권사까지 숨기지는 않는다 — 그쪽은 «왜 하나뿐인지» 를 말해야 한다', () => {
      for (const id of OPENAPI_HOST_MISSING_BROKER_IDS) {
        expect(connectionTypeIsMoot(id, 'stock')).toBe(false);
      }
      expect(connectionTypeIsMoot('kiwoom', 'stock')).toBe(false);
    });

    it('국내주식이 아니면 이 판정은 걸리지 않는다', () => {
      for (const ac of ['us_stock', 'crypto', 'spot', 'futures'] as const) {
        expect(connectionTypeIsMoot('mock', ac)).toBe(false);
      }
    });
  });

  it('국내주식이 아니면 토글 자체가 없다 — 앱키 한 벌', () => {
    for (const ac of ['us_stock', 'crypto', 'spot', 'futures'] as const) {
      expect(connectionTypesForBroker('samsung', ac)).toEqual(['openapi']);
    }
  });
});

describe('고른 값이 그 증권사에 없으면 있는 것으로 바꿔 준다', () => {
  it('삼성에 openapi 가 남아 있어도 ocx 로 나간다', () => {
    expect(resolveConnectionType('samsung', 'stock', 'openapi')).toBe('ocx');
    expect(resolveConnectionType('mirae', 'stock', 'openapi')).toBe('ocx');
  });

  it('고를 수 있는 값은 그대로 둔다', () => {
    expect(resolveConnectionType('kiwoom', 'stock', 'openapi')).toBe('openapi');
    expect(resolveConnectionType('kiwoom', 'stock', 'ocx')).toBe('ocx');
  });

  it('대소문자·공백이 섞여도 같은 판정이다', () => {
    expect(resolveConnectionType(' Samsung ', 'stock', 'openapi')).toBe('ocx');
  });
});

describe('왜 앱키 칸이 없는지 적는다 — 없으면 아무 말도 하지 않는다(§178)', () => {
  it('삼성·미래에셋에만 사유가 붙는다', () => {
    for (const id of OPENAPI_HOST_MISSING_BROKER_IDS) {
      const n = connectionNotice(id, 'stock');
      expect(n).not.toBeNull();
      expect(n!.text).toContain('HTS 로그인(OCX)');
    }
  });

  it('고를 수 있는 증권사에는 아무 말도 하지 않는다', () => {
    expect(connectionNotice('kiwoom', 'stock')).toBeNull();
    expect(connectionNotice('korea', 'stock')).toBeNull();
    expect(connectionNotice('', 'stock')).toBeNull();
    expect(connectionNotice(null, 'stock')).toBeNull();
  });

  it('증권사 자체를 「미연동」이라고 말하지 않는다 — 막은 것은 앱키 방식뿐이다', () => {
    for (const id of OPENAPI_HOST_MISSING_BROKER_IDS) {
      expect(connectionNotice(id, 'stock')!.text).not.toContain('연동되지 않았습니다');
    }
  });
});

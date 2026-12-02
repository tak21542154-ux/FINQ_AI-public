import { describe, it, expect } from 'vitest';
import { BROKERS } from '../api/client';
import {
  brokerSupport,
  firstSelectable,
  unselectableIn,
  unselectableNote,
} from './brokerSupport';

describe('brokerSupport — 증권사 칸에 거래소가 섞여 있던 것', () => {
  it('nxt 는 고를 수 없고, 왜 못 고르는지와 어디서 쓰는지를 말한다', () => {
    const s = brokerSupport('nxt');
    expect(s.selectable).toBe(false);
    expect(s.badge).toBe('거래소');
    expect(s.text).toContain('증권사가 아니라 대체거래소');
    expect(s.text).toContain('거래소');
  });

  it('대소문자·공백이 섞여도 같은 판정이다', () => {
    expect(brokerSupport(' NXT ').selectable).toBe(false);
  });

  it('실제로 붙는 증권사·거래소는 그대로 고를 수 있다', () => {
    // 2026-09-10: samsung·mirae 가 여기서 빠졌다 — 두 접속 방식이 모두 벽이라
    // 못 고르게 막았다(㋐-4′ᵇ). 아래 별도 describe 가 그 판정을 못박는다.
    for (const id of ['kiwoom', 'korea', 'ebest', 'mock',
                      'upbit', 'bithumb', 'coinone', 'binance', 'bybit', 'okx',
                      'tapbit', 'kis_us', 'alpaca', 'binance_spot', 'bybit_spot',
                      'coinbase', 'kraken', 'kucoin']) {
      expect(brokerSupport(id).selectable, id).toBe(true);
    }
  });

  it('모르는 id 는 막지 않는다 — 근거 없이 못 쓴다고 말하지 않는다', () => {
    expect(brokerSupport('처음보는증권사').selectable).toBe(true);
    expect(brokerSupport('').selectable).toBe(true);
    expect(brokerSupport(null).selectable).toBe(true);
    expect(brokerSupport(undefined).selectable).toBe(true);
  });
});

describe('화면 목록과의 대조 — 여기가 어긋나면 죽은 인스턴스가 만들어진다', () => {
  it('국내주식 목록에서 못 고르는 것은 셋이다 — nxt·삼성·미래에셋', () => {
    const stock = BROKERS.filter((b) => b.assetClass === 'stock');
    expect(unselectableIn(stock).map((b) => b.id).sort())
      .toEqual(['mirae', 'nxt', 'samsung']);
  });

  it('그 밖의 자산군에는 못 고르는 것이 없다', () => {
    for (const ac of ['us_stock', 'crypto', 'spot', 'futures'] as const) {
      const list = BROKERS.filter((b) => b.assetClass === ac);
      expect(unselectableIn(list), ac).toEqual([]);
    }
  });

  it('자산군마다 기본값이 고를 수 있는 것으로 잡힌다', () => {
    for (const ac of ['stock', 'us_stock', 'crypto', 'spot', 'futures'] as const) {
      const first = firstSelectable(BROKERS.filter((b) => b.assetClass === ac));
      expect(first, ac).not.toBeNull();
      expect(brokerSupport(first!.id).selectable, ac).toBe(true);
    }
  });
});

describe('안내 문단', () => {
  it('막힌 것이 없으면 아무 말도 하지 않는다', () => {
    expect(unselectableNote([{ id: 'kiwoom', name: '키움증권' }])).toBeNull();
    expect(unselectableNote([])).toBeNull();
  });

  it('막힌 것이 있으면 이름을 적어 목록에서 찾을 수 있게 한다', () => {
    const note = unselectableNote(BROKERS.filter((b) => b.assetClass === 'stock'));
    expect(note).not.toBeNull();
    expect(note!.label).toContain('넥스트레이드');
    expect(note!.label).toContain('증권사가 아닙니다');
    expect(note!.text.length).toBeGreaterThan(0);
  });
});

describe('해외주식인데 어댑터가 0건인 셋 (2026-09-10 · BACKLOG ㋐-3′ᵃ¹ᵖ)', () => {
  it('IBKR·Schwab·TD 는 붙을 수 없다고 판정한다 — 폰은 이 셋을 여태 «지원» 으로 셌다', () => {
    for (const id of ['ibkr', 'schwab', 'tdameritrade']) {
      const s2 = brokerSupport(id);
      expect(s2.selectable, id).toBe(false);
      expect(s2.kind, id).toBe('no_adapter_us');
      expect(s2.badge, id).toBe('미연동');
      expect(s2.text, id).toContain('아직 연동되지 않은 해외 증권사입니다');
    }
  });

  it('★해외주식 문장에 OCX 를 한 글자도 적지 않는다(§178)★ 국내주식 전용 경로다', () => {
    // 유안타·KB 문장을 그대로 쓰면 「HTS 로그인(OCX) 두 방식 모두」가 딸려 온다 —
    // 해외주식에는 그 경로 자체가 없으므로 없는 방식을 두고 거짓말을 하는 셈이다.
    for (const id of ['ibkr', 'schwab', 'tdameritrade']) {
      expect(brokerSupport(id).text, id).not.toContain('OCX');
      expect(brokerSupport(id).text, id).not.toContain('OpenAPI');
    }
  });

  it('갈 곳을 지어내지 않는다 — 폰 목록에 실제로 있는 해외주식 둘을 적는다', () => {
    const t = brokerSupport('ibkr').text!;
    const usNames = BROKERS.filter((b) => b.assetClass === 'us_stock').map((b) => b.name);
    for (const name of usNames) expect(t, name).toContain(name);
  });

  it('국내 미연동(유안타·KB)과 문장이 갈려 있다 — 뭉뚱그리면 한쪽이 거짓이 된다', () => {
    expect(brokerSupport('yuanta').kind).toBe('no_adapter');
    expect(brokerSupport('ibkr').text).not.toBe(brokerSupport('yuanta').text);
  });

  it('대소문자·공백이 섞여도 같은 판정이다', () => {
    expect(brokerSupport(' IBKR ').selectable).toBe(false);
  });

  it('★「인스턴스 추가」 화면은 한 픽셀도 안 바뀐다★ 폰 `BROKERS` 에 이 셋은 0건이다', () => {
    // 이 조각은 「목록에서 뺀다」가 아니라 **이미 만들어져 있는 계좌를 볼 때 사실을
    // 말하게 한다」는 뜻이다. 고르는 화면에 영향이 가면 그건 다른 일이다.
    const ids = new Set(BROKERS.map((b) => b.id.toLowerCase()));
    for (const id of ['ibkr', 'schwab', 'tdameritrade']) expect(ids.has(id), id).toBe(false);
    // 2026-09-10: 이 목록에 삼성·미래에셋이 늘었지만 **이 셋 때문이 아니다**(㋐-4′ᵇ).
    const blocked = unselectableIn(BROKERS).map((b) => b.id);
    expect(blocked.sort()).toEqual(['mirae', 'nxt', 'samsung']);
    for (const id of ['ibkr', 'schwab', 'tdameritrade']) expect(blocked).not.toContain(id);
    for (const ac of ['us_stock', 'crypto', 'spot', 'futures'] as const) {
      expect(unselectableIn(BROKERS.filter((b) => b.assetClass === ac)), ac).toEqual([]);
    }
  });
});

describe('어댑터는 있는데 닿는 곳이 없는 둘 (2026-09-10 · BACKLOG ㋐-4′ᵇ)', () => {
  it('삼성증권·미래에셋은 고를 수 없다 — 앱키 주소가 없고 OCX 는 키움 전용이다', () => {
    for (const id of ['samsung', 'mirae']) {
      const s = brokerSupport(id);
      expect(s.selectable, id).toBe(false);
      expect(s.kind, id).toBe('ocx_kiwoom_only');
      expect(s.badge, id).toBe('미연동');
    }
  });

  it('★유안타·KB 문장을 그대로 쓰지 않는다(§178)★ 이 둘은 어댑터가 «있다»', () => {
    const t = brokerSupport('samsung').text ?? '';
    expect(t).not.toBe(brokerSupport('yuanta').text);
    expect(t).toContain('OpenAPI');
    expect(t).toContain('OCX');
    expect(t).toContain('키움');
  });

  it('가장 무거운 사실을 숨기지 않는다 — 주문이 키움 계좌로 나갈 수 있다고 적는다', () => {
    expect(brokerSupport('mirae').text ?? '').toContain('키움 계좌로 나갈 수 있습니다');
  });

  it('대소문자·공백이 섞여도 같은 판정이다', () => {
    expect(brokerSupport(' SAMSUNG ').selectable).toBe(false);
    expect(brokerSupport('Mirae').selectable).toBe(false);
  });

  it('★목록을 넘겨 짚지 않는다★ 앱키 호스트가 살아 있는 국내주식은 한 곳도 막지 않는다', () => {
    // 토스(`toss`)도 여기다 — 호스트는 살아 있고 어댑터가 헤더·경로를 틀린다(㋐-2ᵃ³).
    for (const id of ['kiwoom', 'korea', 'ebest', 'db', 'toss', 'mock']) {
      expect(brokerSupport(id).selectable, id).toBe(true);
    }
  });

  it('★2026-09-10 재실측(㋐-2ᵃ¹)★ 대신증권·NH투자증권도 같은 벽이다 — 별칭까지 막는다', () => {
    // 백엔드가 같은 실측으로 «생성» 을 막았다(`STOCK_NO_ENDPOINT` · 조각 4b9239644).
    // 폰은 그 계좌를 새로 만들 수 없지만, `GET /api/instances` 한 벌로 **이미
    // 만들어져 있는** 계좌를 그린다 — 거기서 초록이면 앱이 거짓을 말한다.
    for (const id of ['daishin', 'cybos', 'nh', 'nhqv', 'samsungpop', 'miraeasset']) {
      const s = brokerSupport(id);
      expect(s.selectable, id).toBe(false);
      expect(s.kind, id).toBe('ocx_kiwoom_only');
      expect(s.badge, id).toBe('미연동');
      expect(s.text, id).toContain('키움 계좌로 나갈 수 있습니다');
    }
    expect(brokerSupport(' Daishin ').selectable).toBe(false);
    expect(brokerSupport('NH').selectable).toBe(false);
  });

  it('폰 증권사 목록에는 대신·NH 가 애초에 없다 — 「인스턴스 추가」 화면은 한 픽셀도 안 바뀐다', () => {
    for (const id of ['daishin', 'cybos', 'nh', 'nhqv', 'samsungpop', 'miraeasset']) {
      expect(BROKERS.some((b) => b.id === id), id).toBe(false);
    }
  });

  it('국내주식 기본값이 여전히 고를 수 있는 것으로 잡힌다 — 죽은 계좌를 기본으로 세우지 않는다', () => {
    const first = firstSelectable(BROKERS.filter((b) => b.assetClass === 'stock'));
    expect(first).not.toBeNull();
    expect(brokerSupport(first!.id).selectable).toBe(true);
    expect(['samsung', 'mirae', 'nxt']).not.toContain(first!.id);
  });

  it('안내 문단이 사유를 뭉뚱그리지 않고, 같은 문장을 두 번 적지 않는다', () => {
    const note = unselectableNote([
      { id: 'samsung', name: '삼성증권' },
      { id: 'mirae', name: '미래에셋증권' },
    ])!;
    expect(note.label).toBe('삼성증권 · 미래에셋증권 는 붙을 수 있는 접속 방식이 없습니다');
    expect(note.text.split('키움 OpenAPI+ 에만 붙습니다').length - 1).toBe(1);
  });
});

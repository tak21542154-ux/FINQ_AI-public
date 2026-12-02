import { describe, it, expect } from 'vitest';
import {
  cryptoToggleConfirm,
  cryptoAccountPhrase,
  CRYPTO_TOGGLE_CANCEL_LABEL,
} from './cryptoToggleConfirm';
import type { CryptoStrategyType } from './cryptoStrategyList';

const ALL: CryptoStrategyType[] = ['grid', 'dca', 'breakout', 'momentum', 'unknown'];

describe('cryptoToggleConfirm — 시작', () => {
  it('실계좌라는 사실을 제목과 본문에 모두 적는다', () => {
    const c = cryptoToggleConfirm({ enabled: false, type: 'grid', name: '그리드1', symbol: 'KRW-BTC' });
    expect(c.title).toContain('실계좌');
    expect(c.body).toContain('실계좌');
    expect(c.confirmLabel).toBe('시작');
    expect(c.cancelLabel).toBe(CRYPTO_TOGGLE_CANCEL_LABEL);
  });

  it('모의 경로가 없다는 사실을 말한다 — 실측이다(start_strategy 에 is_mock 0건)', () => {
    for (const type of ALL) {
      const c = cryptoToggleConfirm({ enabled: false, type, name: 'n', symbol: 'KRW-ETH' });
      expect(c.body).toContain('모의 실행 경로가 없습니다');
    }
  });

  it('이름과 종목을 함께 적어 어느 줄을 눌렀는지 알 수 있다', () => {
    const c = cryptoToggleConfirm({ enabled: false, type: 'dca', name: '적립식', symbol: 'KRW-XRP' });
    expect(c.body).toContain('「적립식」');
    expect(c.body).toContain('KRW-XRP');
  });

  it('종목을 모르면 종목을 말하지 않는다 — 빈 칸을 그리지 않는다', () => {
    const c = cryptoToggleConfirm({ enabled: false, type: 'dca', name: '적립식', symbol: '' });
    // 첫 줄이 「이름 · 종목」 자리다 — 종목이 없으면 구분점도 없어야 한다.
    expect(c.body.split('\n')[0]).toBe('「적립식」 을(를) 시작합니다.');
  });

  it('그리드는 시작 즉시 주문이 걸린다고 적는다 (GridStrategy.run_cycle 첫 틱)', () => {
    const c = cryptoToggleConfirm({ enabled: false, type: 'grid', name: 'g', symbol: 'KRW-BTC' });
    expect(c.body).toContain('시작 직후');
  });

  it('DCA 는 «즉시» 라고 하지 않는다 — 설정한 시각에 나간다', () => {
    const c = cryptoToggleConfirm({ enabled: false, type: 'dca', name: 'd', symbol: 'KRW-BTC' });
    expect(c.body).not.toContain('시작 직후');
    expect(c.body).toContain('주기');
  });

  it('유형을 모르면 어떤 주문이 나가는지 «지어내지 않는다»(§178)', () => {
    const c = cryptoToggleConfirm({ enabled: false, type: 'unknown', name: 'x', symbol: 'KRW-BTC' });
    expect(c.body).toContain('알아보지 못해');
    expect(c.body).not.toContain('시작 직후');
  });
});

describe('cryptoToggleConfirm — 중지', () => {
  it('그리드는 «취소» 라고 말한다 — 매도가 아니다', () => {
    const c = cryptoToggleConfirm({ enabled: true, type: 'grid', name: 'g', symbol: 'KRW-BTC' });
    expect(c.title).toContain('취소');
    expect(c.body).toContain('전부 취소');
    expect(c.body).not.toContain('시장가');
    expect(c.confirmLabel).toBe('중지');
  });

  it('DCA 는 중지해도 주문이 안 나간다고 말한다 (on_stop 은 로그만 남긴다)', () => {
    const c = cryptoToggleConfirm({ enabled: true, type: 'dca', name: 'd', symbol: 'KRW-BTC' });
    expect(c.body).toContain('주문은 나가지 않습니다');
    expect(c.body).not.toContain('시장가');
  });

  it.each(['breakout', 'momentum'] as const)(
    '%s 는 보유분 시장가 매도를 제목에서부터 말한다 (on_stop → sell_market)',
    (type) => {
      const c = cryptoToggleConfirm({ enabled: true, type, name: 's', symbol: 'KRW-BTC' });
      expect(c.title).toContain('시장가');
      expect(c.body).toContain('시장가로 전부 매도');
    },
  );

  it('러너가 사라진 줄에는 «매도합니다» 라고 하지 않는다 — stop_strategy 가 None 을 돌려준다', () => {
    for (const type of ALL) {
      const c = cryptoToggleConfirm({ enabled: true, type, name: 's', symbol: 'KRW-BTC', engineLost: true });
      expect(c.body).toContain('주문은 나가지 않고');
      expect(c.body).not.toContain('시장가');
    }
  });

  it('러너 상태를 모르면(null) 유형별 사실을 그대로 적는다 — 모른다고 덮지 않는다', () => {
    const c = cryptoToggleConfirm({ enabled: true, type: 'momentum', name: 's', symbol: 'KRW-BTC', engineLost: null });
    expect(c.body).toContain('시장가로 전부 매도');
  });

  it('유형을 모르면 중지 결과도 지어내지 않는다', () => {
    const c = cryptoToggleConfirm({ enabled: true, type: 'unknown', name: 'x', symbol: 'KRW-BTC' });
    expect(c.body).toContain('알아보지 못해');
    expect(c.body).not.toContain('시장가');
  });
});

describe('cryptoToggleConfirm — 공통', () => {
  it('모든 갈래가 취소 버튼을 준다 — 물러날 길이 없는 확인은 확인이 아니다', () => {
    for (const type of ALL) {
      for (const enabled of [true, false]) {
        for (const engineLost of [true, false, null]) {
          const c = cryptoToggleConfirm({ enabled, type, name: 'n', symbol: 'KRW-BTC', engineLost });
          expect(c.cancelLabel).toBe('취소');
          expect(c.title.length).toBeGreaterThan(0);
          expect(c.body.length).toBeGreaterThan(0);
          expect(c.confirmLabel).toBe(enabled ? '중지' : '시작');
        }
      }
    }
  });
});

describe('cryptoToggleConfirm — 어느 계좌인가 (BACKLOG ᵃ⁴-①′ᵐ¹ᶜ)', () => {
  it('거래소를 알면 정식 이름으로 적는다 — 이름표는 폰의 한 벌(BROKERS)이다', () => {
    expect(cryptoAccountPhrase('upbit')).toBe('업비트 실계좌');
    expect(cryptoAccountPhrase('bithumb')).toBe('빗썸 실계좌');
    expect(cryptoAccountPhrase('coinone')).toBe('코인원 실계좌');
  });

  it('★모르면 지어내지 않는다(§178)★ 빈 값이면 거래소를 말하지 않는다', () => {
    for (const v of ['', '   ', undefined, null]) {
      expect(cryptoAccountPhrase(v)).toBe('실계좌');
    }
  });

  it('모르는 코드는 코드 그대로 — 틀린 이름을 적는 것보다 낫다', () => {
    // 폰 이름표(`BROKERS`·`EXTRA_BROKER_NAMES`)에 0건인 코드. 백엔드가 나중에
    // 거래소를 늘리면 이름표가 따라오기 전까지 코드가 그대로 적힌다(§178).
    expect(cryptoAccountPhrase('gopax')).toBe('gopax 실계좌');
  });

  it('시작 확인창은 제목·본문·API 키 문장 셋 다 그 거래소를 말한다', () => {
    const c = cryptoToggleConfirm({
      enabled: false, type: 'grid', name: '그리드1', symbol: 'KRW-BTC', exchange: 'bithumb',
    });
    expect(c.title).toContain('빗썸 실계좌');
    expect(c.body).toContain('빗썸 API 키');
    expect(c.body).toContain('빗썸 실계좌');
    // 다른 거래소를 섞어 말하지 않는다.
    expect(c.body).not.toContain('업비트');
  });

  it('중지 확인창도 «어디서» 주문이 나가는지 말한다 — 취소·시장가 매도 둘 다', () => {
    const grid = cryptoToggleConfirm({
      enabled: true, type: 'grid', name: 'g', symbol: 'KRW-BTC', exchange: 'upbit',
    });
    expect(grid.body).toContain('업비트 실계좌에 아직 체결되지 않은 주문');

    const mom = cryptoToggleConfirm({
      enabled: true, type: 'momentum', name: 'm', symbol: 'KRW-BTC', exchange: 'coinone',
    });
    expect(mom.body).toContain('코인원 실계좌에서 보유 중인 물량');
  });

  it('★주문이 0건인 갈래에는 계좌를 적지 않는다★ DCA 중지는 주문이 안 나간다', () => {
    const c = cryptoToggleConfirm({
      enabled: true, type: 'dca', name: 'd', symbol: 'KRW-BTC', exchange: 'upbit',
    });
    expect(c.body).toContain('주문은 나가지 않습니다');
    expect(c.body).not.toContain('업비트 실계좌');
  });

  it('러너가 사라진 줄은 거래소를 알아도 「주문이 나간다」고 말하지 않는다', () => {
    const c = cryptoToggleConfirm({
      enabled: true, type: 'momentum', name: 'm', symbol: 'KRW-BTC',
      exchange: 'upbit', engineLost: true,
    });
    expect(c.body).toContain('주문은 나가지 않고');
    expect(c.body).not.toContain('시장가');
  });

  it('거래소를 안 줘도 종전 문장 그대로 선다 — 옛 백엔드에서도 확인창이 산다', () => {
    for (const type of ALL) {
      for (const enabled of [true, false]) {
        const c = cryptoToggleConfirm({ enabled, type, name: 'n', symbol: 'KRW-BTC' });
        expect(c.title.length).toBeGreaterThan(0);
        expect(c.body.length).toBeGreaterThan(0);
        expect(c.body).not.toContain('undefined');
        expect(c.body).not.toContain('null');
      }
    }
  });
});

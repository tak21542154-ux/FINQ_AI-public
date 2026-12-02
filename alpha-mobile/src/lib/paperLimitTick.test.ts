/**
 * paperLimitTick — 내장 모의투자 지정가 호가 안내 (BACKLOG ⓡ-1ᵇ¹ᵇ‴)
 *
 * ★이 테스트가 못박는 것★ 백엔드 모의체결이 실제로 하는 일과 화면의 말이 같은가다.
 *   · `paper_trading_service.py` — `kr_stock` 만 `round_to_tick`, 나머지는 `no_tick`.
 *   · `paper_fill.round_to_tick` — 매수 `int(p // t * t)`(내림) · 매도 `ceil`(올림).
 * 여기 숫자들은 그 두 파일을 보고 손으로 계산한 값이다.
 */
import { describe, it, expect } from 'vitest';
import {
  paperMarketIsKrwCrypto,
  paperMarketSnapsToTick,
  paperTickHint,
  paperOffTickWarning,
  paperPendingTickNote,
} from './paperLimitTick';

describe('paperMarketSnapsToTick — 어느 마켓이 지정가를 바꾸는가', () => {
  it('국내주식만 바꾼다', () => {
    expect(paperMarketSnapsToTick('kr_stock')).toBe(true);
  });

  it('코인·해외·글로벌은 넣은 값 그대로다(no_tick)', () => {
    for (const m of ['crypto', 'us_stock', 'spot', 'futures']) {
      expect(paperMarketSnapsToTick(m)).toBe(false);
    }
  });
});

describe('paperTickHint — 이 가격대의 호가 단위', () => {
  it('국내주식에서 가격대별 단위를 적는다', () => {
    expect(paperTickHint('kr_stock', '1500')).toBe('이 가격대의 호가 단위: 1원');
    expect(paperTickHint('kr_stock', '5001')).toBe('이 가격대의 호가 단위: 10원');
    expect(paperTickHint('kr_stock', '70000')).toBe('이 가격대의 호가 단위: 100원');
  });

  it('★모르는 것은 말하지 않는다★ 호가 체계를 잰 적 없는 마켓엔 아무 말도 안 한다', () => {
    // ★코인(원화)이 이 목록에서 빠졌다(ⓡ-1ᵇ¹ᵇ‴ᵇ)★ 종전에는 「모의가 안 맞추니
    // 할 말이 없다」로 묶여 있었으나, 실전 거래소는 맞춘다는 것을 재고 나서
    // 할 말이 생겼다. 해외·글로벌은 그 표를 여전히 잰 적이 없어 침묵한다.
    expect(paperTickHint('us_stock', '310')).toBeNull();
    expect(paperTickHint('spot', '65000')).toBeNull();
    expect(paperTickHint('futures', '65000')).toBeNull();
  });

  it('코인(원화)은 단위를 적되 «모의는 안 맞춘다» 를 같은 줄에 적는다', () => {
    expect(paperTickHint('crypto', '85000000')).toBe(
      '이 가격대의 원화 마켓 호가 단위: 1,000원 — 모의체결은 이 단위를 맞추지 않습니다',
    );
    expect(paperTickHint('crypto', '4321')).toBe(
      '이 가격대의 원화 마켓 호가 단위: 1원 — 모의체결은 이 단위를 맞추지 않습니다',
    );
    // 소수 단위도 반올림해 되읽지 않는다(0.1 을 「0」으로 적지 않는다).
    expect(paperTickHint('crypto', '500')).toBe(
      '이 가격대의 원화 마켓 호가 단위: 0.1원 — 모의체결은 이 단위를 맞추지 않습니다',
    );
  });

  it('빈 칸·0·글자에는 아무 말도 안 한다', () => {
    expect(paperTickHint('kr_stock', '')).toBeNull();
    expect(paperTickHint('kr_stock', '0')).toBeNull();
    expect(paperTickHint('kr_stock', '-5')).toBeNull();
    expect(paperTickHint('kr_stock', 'abc')).toBeNull();
  });
});

describe('paperOffTickWarning — 무슨 값으로 판정되는지 미리 말한다', () => {
  it('호가에 맞으면 아무 말도 하지 않는다', () => {
    expect(paperOffTickWarning('kr_stock', '5000', 'buy')).toBeNull();
    expect(paperOffTickWarning('kr_stock', '70100', 'sell')).toBeNull();
    expect(paperOffTickWarning('kr_stock', '1501', 'buy')).toBeNull(); // 2,000원 미만 = 1원 단위
  });

  it('매수는 내림으로 판정된다고 적는다(round_to_tick buy)', () => {
    const t = paperOffTickWarning('kr_stock', '5001', 'buy');
    expect(t).toContain('5,001원은 호가 단위(10원)에 맞지 않습니다');
    expect(t).toContain('매수라 내림해 5,000원으로 판정합니다');
  });

  it('매도는 올림으로 판정된다고 적는다(round_to_tick sell)', () => {
    const t = paperOffTickWarning('kr_stock', '5001', 'sell');
    expect(t).toContain('매도라 올림해 5,010원으로 판정합니다');
  });

  it('★대기 목록에는 넣은 값이 남는다는 사실을 같이 적는다★', () => {
    // 화면(대기 주문)이 그리는 것은 `paper_account.py:569` 의 원래 limit_price 다.
    expect(paperOffTickWarning('kr_stock', '70150', 'buy')).toContain(
      '대기 목록에는 넣으신 값이 그대로 남습니다',
    );
  });

  it('대역 경계 위쪽 값도 그 대역의 단위로 센다', () => {
    // 70,150 → 단위 100원 · 매수 내림 70,100 · 매도 올림 70,200
    expect(paperOffTickWarning('kr_stock', '70150', 'buy')).toContain('70,100원으로 판정');
    expect(paperOffTickWarning('kr_stock', '70150', 'sell')).toContain('70,200원으로 판정');
    // 250,000원대 → 단위 500원
    expect(paperOffTickWarning('kr_stock', '250100', 'buy')).toContain('250,000원으로 판정');
    // 500,000원 이상 → 단위 1,000원
    expect(paperOffTickWarning('kr_stock', '700500', 'sell')).toContain('701,000원으로 판정');
  });

  it('소수 지정가도 어긋난 값이다 — 소수부를 반올림해 되읽지 않는다(§178)', () => {
    const t = paperOffTickWarning('kr_stock', '5000.5678', 'buy');
    expect(t).toContain('5,000.5678원은');
    expect(t).not.toContain('5,000.568');
    expect(t).toContain('5,000원으로 판정');
  });

  it('내림하면 0원이 되는 값은 «거절된다»고 적는다(백엔드도 거절한다)', () => {
    const t = paperOffTickWarning('kr_stock', '0.5', 'buy');
    expect(t).toContain('0원이 되어 주문을 거절합니다');
    expect(t).not.toContain('판정합니다');
  });

  it('★호가 체계를 잰 적 없는 마켓에는 경고 자체가 없다★', () => {
    expect(paperOffTickWarning('us_stock', '310.73', 'buy')).toBeNull();
    expect(paperOffTickWarning('futures', '65123.45', 'sell')).toBeNull();
    expect(paperOffTickWarning('spot', '65123.45', 'buy')).toBeNull();
  });

  it('빈 칸·0·글자에는 아무 말도 안 한다', () => {
    expect(paperOffTickWarning('kr_stock', '', 'buy')).toBeNull();
    expect(paperOffTickWarning('kr_stock', '0', 'buy')).toBeNull();
    expect(paperOffTickWarning('kr_stock', 'abc', 'sell')).toBeNull();
  });
});

describe('paperPendingTickNote — 이미 걸려 있는 대기 주문의 판정가 (ⓡ-1ᵇ¹ᵇ‴ᵃ¹ᵃ)', () => {
  it('★목록에 적힌 값과 판정하는 값이 다르면 그 사실을 적는다★', () => {
    // 5,001원 매수 → 단위 10원(5,000 이상 20,000 미만) · 내림 5,000
    const t = paperPendingTickNote('kr_stock', 5001, 'buy');
    expect(t).toContain('체결 판정은 5,000원 기준입니다');
    expect(t).toContain('매수라');
    expect(t).toContain('내림');
  });

  it('매도는 올림이다 — 방향을 «이 주문 기준으로» 적는다', () => {
    const t = paperPendingTickNote('kr_stock', 5001, 'sell');
    expect(t).toContain('체결 판정은 5,010원 기준입니다');
    expect(t).toContain('매도라');
    expect(t).toContain('올림');
  });

  it('호가에 맞는 주문에는 아무 말도 하지 않는다 — 할 말이 없다', () => {
    expect(paperPendingTickNote('kr_stock', 5000, 'buy')).toBeNull();
    expect(paperPendingTickNote('kr_stock', 70100, 'sell')).toBeNull();
  });

  it('대역별 단위를 그대로 쓴다 — 주문 칸 배너와 같은 표다', () => {
    expect(paperPendingTickNote('kr_stock', 70150, 'buy')).toContain('70,100원 기준');
    expect(paperPendingTickNote('kr_stock', 250100, 'buy')).toContain('250,000원 기준');
    expect(paperPendingTickNote('kr_stock', 700500, 'sell')).toContain('701,000원 기준');
  });

  it('내림해서 0원이 되는 주문은 «영영 안 채워진다»고 적는다 — 곧 될 것처럼 말하지 않는다', () => {
    const t = paperPendingTickNote('kr_stock', 0.5, 'buy');
    expect(t).toContain('0원이 되어 체결되지 않습니다');
    expect(t).not.toContain('기준입니다');
  });

  it('★호가 체계를 잰 적 없는 마켓에는 한 줄도 붙이지 않는다★', () => {
    expect(paperPendingTickNote('us_stock', 310.73, 'buy')).toBeNull();
    expect(paperPendingTickNote('futures', 65123.45, 'sell')).toBeNull();
    expect(paperPendingTickNote('global_futures', 1234.567, 'buy')).toBeNull();
  });

  it('값이 없거나 0·음수·NaN 이면 아무 말도 안 한다', () => {
    expect(paperPendingTickNote('kr_stock', 0, 'buy')).toBeNull();
    expect(paperPendingTickNote('kr_stock', -100, 'buy')).toBeNull();
    expect(paperPendingTickNote('kr_stock', Number.NaN, 'sell')).toBeNull();
  });

  it('★PC 와 같은 문장이다★ 같은 주문을 기기마다 다르게 말하지 않는다', () => {
    // alpha-desktop/src/lib/paperLimitTick.test.ts 의 같은 케이스와 글자까지 같다.
    expect(paperPendingTickNote('kr_stock', 5001, 'buy')).toBe(
      '체결 판정은 5,000원 기준입니다 — 매수라 호가 단위(10원)에 맞춰 내림합니다.',
    );
  });
});

describe('paperMarketIsKrwCrypto — 실전 거래소가 호가를 강제하는 마켓', () => {
  it('원화 코인만이다 — 글로벌(USDT)은 호가 체계가 달라 해당 없다', () => {
    expect(paperMarketIsKrwCrypto('crypto')).toBe(true);
    for (const m of ['kr_stock', 'us_stock', 'spot', 'futures', '']) {
      expect(paperMarketIsKrwCrypto(m)).toBe(false);
    }
  });

  it('★모의가 맞추는가와 다른 물음이다★ 코인은 모의는 안 맞추고 실전은 맞춘다', () => {
    expect(paperMarketSnapsToTick('crypto')).toBe(false);
    expect(paperMarketIsKrwCrypto('crypto')).toBe(true);
  });
});

describe('paperOffTickWarning(코인 원화) — 실계좌에서 반려될 값을 미리 말한다', () => {
  it('호가에 맞으면 아무 말도 하지 않는다', () => {
    expect(paperOffTickWarning('crypto', '85000000', 'buy')).toBeNull(); // 1,000원 단위
    expect(paperOffTickWarning('crypto', '4321', 'sell')).toBeNull(); // 1원 단위
    expect(paperOffTickWarning('crypto', '500.1', 'buy')).toBeNull(); // 0.1원 단위
  });

  it('어긋난 값은 «모의는 그대로 · 실계좌는 반려» 를 갈라 적는다', () => {
    const t = paperOffTickWarning('crypto', '85000123', 'buy');
    expect(t).toContain('85,000,123원은 원화 마켓 호가 단위(1,000원)에 맞지 않습니다');
    expect(t).toContain('모의투자는 이 값 그대로 체결 판정하지만');
    expect(t).toContain('실계좌에서는 거래소가 반려할 수 있습니다');
  });

  it('★판정가를 지어내지 않는다★ 모의가 바꾼다는 말(「판정합니다」)은 쓰지 않는다', () => {
    const t = paperOffTickWarning('crypto', '85000123', 'buy') ?? '';
    expect(t).not.toContain('원으로 판정합니다');
    expect(t).not.toContain('내림');
    expect(t).not.toContain('올림');
  });

  it('가까운 호가를 «둘 다» 적는다 — 한쪽으로 유도하지 않는다', () => {
    const t = paperOffTickWarning('crypto', '85000123', 'buy') ?? '';
    expect(t).toContain('85,000,000원 또는 85,001,000원이 가까운 호가입니다');
  });

  it('매수·매도가 같은 말을 한다 — 모의는 방향으로 바꾸지 않기 때문이다', () => {
    expect(paperOffTickWarning('crypto', '85000123', 'buy')).toBe(
      paperOffTickWarning('crypto', '85000123', 'sell'),
    );
  });

  it('★막지 않는다★ 거래소마다 다를 수 있다는 것을 같이 적는다', () => {
    expect(paperOffTickWarning('crypto', '4321.5', 'buy')).toContain(
      '거래소마다 호가 단위가 달라 모의 주문을 막지는 않습니다',
    );
  });

  it('가장 낮은 대역 아래로 내려가면 «가까운 호가» 를 하나만 적는다', () => {
    const t = paperOffTickWarning('crypto', '0.00005', 'buy') ?? '';
    expect(t).toContain('0.0001원이 가장 가까운 호가입니다');
    expect(t).not.toContain('또는');
  });

  it('빈 칸·0·글자에는 아무 말도 안 한다', () => {
    expect(paperOffTickWarning('crypto', '', 'buy')).toBeNull();
    expect(paperOffTickWarning('crypto', '0', 'buy')).toBeNull();
    expect(paperOffTickWarning('crypto', '-5', 'buy')).toBeNull();
    expect(paperOffTickWarning('crypto', 'abc', 'buy')).toBeNull();
  });
});

describe('paperPendingTickNote(코인 원화) — 걸어 둔 주문에도 말한다', () => {
  it('호가에 맞는 주문에는 한 줄도 붙이지 않는다', () => {
    expect(paperPendingTickNote('crypto', 85000000, 'buy')).toBeNull();
    expect(paperPendingTickNote('crypto', 500.1, 'sell')).toBeNull();
  });

  it('어긋난 주문에는 «실계좌에서는 반려» 를 적는다', () => {
    const t = paperPendingTickNote('crypto', 85000123, 'buy');
    expect(t).toContain('원화 마켓 호가 단위(1,000원)에 맞지 않는 값입니다');
    expect(t).toContain('실계좌에서는 반려될 수 있습니다');
  });

  it('★모의가 바꾼다고 말하지 않는다★ 국내주식 쪽 문구를 재활용하지 않았다', () => {
    const t = paperPendingTickNote('crypto', 85000123, 'buy') ?? '';
    expect(t).not.toContain('기준입니다');
    expect(t).not.toContain('체결되지 않습니다');
  });

  it('매수·매도가 같은 말을 한다', () => {
    expect(paperPendingTickNote('crypto', 4321.5, 'buy')).toBe(
      paperPendingTickNote('crypto', 4321.5, 'sell'),
    );
  });

  it('0·음수·NaN 이면 아무 말도 안 한다', () => {
    expect(paperPendingTickNote('crypto', 0, 'buy')).toBeNull();
    expect(paperPendingTickNote('crypto', -100, 'buy')).toBeNull();
    expect(paperPendingTickNote('crypto', Number.NaN, 'buy')).toBeNull();
  });
});

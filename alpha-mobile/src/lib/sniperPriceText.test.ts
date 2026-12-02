import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import { sniperPriceText, sniperQtyText, sniperQuoteCurrency, sniperSectionTitle } from './sniperPriceText';

/** 고치기 전 화면이 쓰던 한 벌 — 이 테스트가 무엇이 달라졌는지 못박는다. */
const oldPrice = (v: number) => v.toFixed(4)

describe('sniperPriceText — 0 이 아닌 가격을 「0」이라 쓰지 않는다', () => {
  it('저가 코인의 진입가를 지우지 않는다 (옛 식은 0.0000 이었다)', () => {
    expect(oldPrice(0.00004509)).toBe('0.0000')
    expect(sniperPriceText(0.00004509)).toBe('0.00004509')
  })

  it('TP·SL 이 같은 값으로 보이던 것이 갈린다', () => {
    // 옛 식으로는 셋 다 `0.0000` — 익절선과 손절선을 구별할 수 없었다.
    expect([0.00004509, 0.00004735, 0.00004283].map(oldPrice)).toEqual([
      '0.0000', '0.0000', '0.0000',
    ])
    expect([0.00004509, 0.00004735, 0.00004283].map(sniperPriceText)).toEqual([
      '0.00004509', '0.00004735', '0.00004283',
    ])
  })

  it('받은 소수점을 지우지 않고, 없는 자리를 채우지도 않는다', () => {
    expect(sniperPriceText(82150.5)).toBe('82,150.5')   // 옛 식: 82150.5000
    expect(sniperPriceText(109.18)).toBe('109.18')      // 옛 식: 109.1800
    expect(sniperPriceText(80250)).toBe('80,250')
  })

  it('8자리로도 0 이 되는 값은 숫자를 지어내지 않는다', () => {
    expect(sniperPriceText(1e-10)).toBe('<0.00000001')
    expect(sniperPriceText(-1e-10)).toBe('>-0.00000001')
  })

  it('진짜 0 과 모르는 값은 갈라 적는다', () => {
    expect(sniperPriceText(0)).toBe('0')
    expect(sniperPriceText(null)).toBe('-')
    expect(sniperPriceText(undefined)).toBe('-')
    expect(sniperPriceText(Number.NaN)).toBe('-')
  })
})

describe('sniperQuoteCurrency — 모르면 지어내지 않는다(§178)', () => {
  it('스냅샷이 알려 준 값만 쓴다', () => {
    expect(sniperQuoteCurrency({ config: { quote_currency: 'USDT' } })).toBe('USDT')
    expect(sniperQuoteCurrency({ config: { quote_currency: ' busd ' } })).toBe('BUSD')
  })

  it('봇이 멈춰 스냅샷이 없거나 설정이 비면 null', () => {
    expect(sniperQuoteCurrency(null)).toBeNull()
    expect(sniperQuoteCurrency(undefined)).toBeNull()
    expect(sniperQuoteCurrency({})).toBeNull()
    expect(sniperQuoteCurrency({ config: null })).toBeNull()
    expect(sniperQuoteCurrency({ config: { quote_currency: '' } })).toBeNull()
    expect(sniperQuoteCurrency({ config: { quote_currency: null } })).toBeNull()
  })
})

describe('sniperSectionTitle — 단위는 제목에 한 번만', () => {
  it('통화를 알면 적는다', () => {
    expect(sniperSectionTitle('진행 포지션', 2, 'USDT')).toBe('진행 포지션 (2) · 가격 단위 USDT')
    expect(sniperSectionTitle('최근 거래', 17, 'USDT')).toBe('최근 거래 (17) · 가격 단위 USDT')
  })

  it('모르면 종전 그대로 — 없는 단위를 붙이지 않는다', () => {
    expect(sniperSectionTitle('진행 포지션', 0, null)).toBe('진행 포지션 (0)')
  })
})

describe('sniperQtyText — 수량을 세지 않고 읽을 수 있게 한다 (ⓐ-2‴ᵖᶜ⁷⁗)', () => {
  // 고치기 전 화면이 쓰던 식. 이 봇은 금액(min 30 USDT)으로 진입하므로 단가가
  // 0.00001 USDT 대인 종목에 붙으면 수량이 백만 단위로 나온다.
  const oldQty = (v: number) => v.toFixed(6)

  it('백만 단위 수량에 자릿수 구분을 넣는다', () => {
    expect(oldQty(3_000_000)).toBe('3000000.000000')
    expect(sniperQtyText(3_000_000)).toBe('3,000,000')
    expect(sniperQtyText(20_000_000)).toBe('20,000,000')
  })

  it('작은 수량은 자릿수를 지우지 않는다', () => {
    // BTC 30 USDT 어치 ≈ 0.000365 — 옛 식으로도 맞았다. 그대로여야 한다.
    expect(sniperQtyText(0.000365)).toBe('0.000365')
    expect(sniperQtyText(0.00004509)).toBe('0.00004509')
  })

  it('0 이 아닌 수량을 「0」이라 쓰지 않는다(§178)', () => {
    expect(oldQty(4e-9)).toBe('0.000000')      // ← 있는 값을 없다고 말했다
    expect(sniperQtyText(4e-9)).toBe('<0.00000001')
    expect(sniperQtyText(-4e-9)).toBe('>-0.00000001')
  })

  it('진짜 0 과 모르는 값은 갈라 적는다', () => {
    expect(sniperQtyText(0)).toBe('0')
    expect(sniperQtyText(null)).toBe('-')
    expect(sniperQtyText(undefined)).toBe('-')
    expect(sniperQtyText(Number.NaN)).toBe('-')
  })
})

describe('sniperSectionTitle — 무엇의 단위인지 갈라 적는다 (ⓐ-2‴ᵖᶜ⁷⁵)', () => {
  it('최근 거래 칸은 가격과 손익이 같은 통화다', () => {
    expect(sniperSectionTitle('최근 거래', 17, 'USDT', '가격·손익')).toBe(
      '최근 거래 (17) · 가격·손익 단위 USDT',
    )
  })

  it('통화를 몰라도 없는 단위를 지어내지 않는다', () => {
    expect(sniperSectionTitle('최근 거래', 17, null, '가격·손익')).toBe('최근 거래 (17)')
  })

  it('봇이 USDT 가 아닌 통화로 돌면 그 통화를 적는다', () => {
    // 폰 KPI 는 `sub="USDT"` 로 못박혀 있었다 — 그 고객에겐 틀린 통화였다.
    expect(sniperQuoteCurrency({ config: { quote_currency: 'BUSD' } })).toBe('BUSD')
    expect(sniperSectionTitle('최근 거래', 3, 'BUSD', '가격·손익')).toBe(
      '최근 거래 (3) · 가격·손익 단위 BUSD',
    )
  })
})


// ─────────────────────────────────────────────────────────────────────────────
// ★사본이 또 갈리지 않게★ PC(`alpha-desktop`)에 같은 파일이 한 벌 있다.
// 조각 20 이 백테스트 가격에서 겪은 것과 같다 — 한쪽만 고치면 같은 값이
// 화면마다 다르게 보인다. 두 파일의 **판정 규칙**이 같은지 소스로 대조한다.
describe('PC 사본과 갈리지 않는다', () => {
  const desktopSrc = readFileSync(
    resolve(__dirname, '../../../alpha-desktop/src/lib/sniperPriceText.ts'),
    'utf-8',
  );

  it('세 함수가 PC 에도 그대로 있다', () => {
    expect(desktopSrc).toContain('export function sniperPriceText');
    expect(desktopSrc).toContain('export function sniperQuoteCurrency');
    expect(desktopSrc).toContain('export function sniperSectionTitle');
  });

  it('자릿수 한 벌(글로벌 마켓 USDT)과 0 가드가 같다', () => {
    expect(desktopSrc).toContain("formatCoinPriceIn(value, 'USDT')");
    expect(desktopSrc).toContain("return value > 0 ? '<0.00000001' : '>-0.00000001'");
  });

  it('단위 문구가 같다', () => {
    expect(desktopSrc).toContain('${unitOf} 단위 ${quote}');
    expect(desktopSrc).toContain("unitOf: string = '가격'");
  });

  it('수량 표기도 PC 에 그대로 있고 같은 잔량 한 벌을 쓴다', () => {
    expect(desktopSrc).toContain('export function sniperQtyText');
    expect(desktopSrc).toContain('return formatCoinQty(value)');
  });
});

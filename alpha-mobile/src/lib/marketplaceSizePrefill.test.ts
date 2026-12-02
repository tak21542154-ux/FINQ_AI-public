import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  marketplaceSizePrefill,
  marketplaceSizePrefillShort,
  scheduledFormSizeValue,
  sizeTypeForAsset,
} from './marketplaceSizePrefill';

describe('sizeTypeForAsset — 호가통화를 따른다', () => {
  it('국내주식·원화마켓 코인은 원', () => {
    expect(sizeTypeForAsset('stock')).toBe('krw');
    expect(sizeTypeForAsset('crypto')).toBe('krw');
  });
  it('해외주식·글로벌 현물/선물은 usdt', () => {
    expect(sizeTypeForAsset('us_stock')).toBe('usdt');
    expect(sizeTypeForAsset('spot')).toBe('usdt');
    expect(sizeTypeForAsset('futures')).toBe('usdt');
  });
  it('대소문자·빈 값', () => {
    expect(sizeTypeForAsset('STOCK')).toBe('krw');
    expect(sizeTypeForAsset(null)).toBe('usdt');
  });
  // ★폰은 이 계좌를 만들지 못하지만 목록에는 뜬다(PC 에서 만든다)★ 금액이 아니라
  //   계약 수이므로 `shares` 다 — 데스크톱 원본과 같은 갈래. 없으면 「USDT」가 찍히고
  //   엔진이 계약 수를 금액으로 나눈다.
  it('국내 선물·옵션은 금액이 아니라 계약 수(shares)다', () => {
    expect(sizeTypeForAsset('kr_futures')).toBe('shares');
    expect(sizeTypeForAsset('kr_options')).toBe('shares');
    expect(sizeTypeForAsset('KR_FUTURES')).toBe('shares');
  });
  it('데스크톱 원본과 한 글자도 갈리지 않는다', () => {
    // 두 앱이 같은 전략을 다르게 등록하면 안 된다 — PC `sizeTypeForAsset` 와 같은 표.
    const table: Array<[string | null, string]> = [
      ['stock', 'krw'], ['crypto', 'krw'],
      ['us_stock', 'usdt'], ['spot', 'usdt'], ['futures', 'usdt'],
      ['kr_futures', 'shares'], ['kr_options', 'shares'],
      [null, 'usdt'], ['', 'usdt'], ['unknown_class', 'usdt'],
    ];
    for (const [ac, want] of table) expect(sizeTypeForAsset(ac)).toBe(want);
  });
});

describe('국내 선물·옵션 계좌로 복제하면 원화 템플릿을 넣지 않는다', () => {
  // 등록 전에 갈라야 한다 — 「100,000 원」 을 계약 칸에 그대로 넣으면 10만 계약이다.
  it('원화 템플릿 → 계약 폼: 넣지 않고 무엇이 달라서인지 말한다', () => {
    const r = marketplaceSizePrefill({
      templateSizeType: 'krw',
      templateAssetClass: 'stock',
      templateSizeValue: 100000,
      formSizeType: sizeTypeForAsset('kr_futures'),
      formAssetClass: 'kr_futures',
    });
    expect(r.value).toBeNull();
    expect(r.note).toContain('계약');
    expect(r.note).toContain('원');
  });
  it('단위가 같으면(계약 → 계약) 넣는다', () => {
    const r = marketplaceSizePrefill({
      templateSizeType: 'shares',
      templateAssetClass: 'kr_futures',
      templateSizeValue: 2,
      formSizeType: sizeTypeForAsset('kr_options'),
      formAssetClass: 'kr_options',
    });
    expect(r).toEqual({ value: '2', note: null });
  });
});

describe('marketplaceSizePrefill — 단위가 같을 때만 넣는다', () => {
  it('단위가 같으면 넣고 아무 말도 하지 않는다', () => {
    const r = marketplaceSizePrefill({
      templateSizeType: 'krw',
      templateAssetClass: 'stock',
      templateSizeValue: 100000,
      formSizeType: 'krw',
      formAssetClass: 'stock',
    });
    expect(r).toEqual({ value: '100000', note: null });
  });

  it('★단위가 다르면 넣지 않고 무엇이 달라서인지 말한다★ — 10만원이 10만 USDT 로 읽히던 자리', () => {
    const r = marketplaceSizePrefill({
      templateSizeType: 'krw',
      templateAssetClass: 'stock',
      templateSizeValue: 100000,
      formSizeType: 'usdt',
      formAssetClass: 'futures',
    });
    expect(r.value).toBeNull();
    expect(r.note).toContain('100,000 원');
    expect(r.note).toContain('USDT');
    expect(r.note).toContain('직접 입력');
  });

  it('해외주식 계좌의 단위 이름은 USDT 가 아니라 USD($)', () => {
    const r = marketplaceSizePrefill({
      templateSizeType: 'krw',
      templateAssetClass: 'stock',
      templateSizeValue: 50000,
      formSizeType: 'usdt',
      formAssetClass: 'us_stock',
    });
    expect(r.note).toContain('USD($)');
  });

  it('`entry_size_type` 이 비어 있으면 템플릿 자산군에서 유도한다(레거시 행)', () => {
    const same = marketplaceSizePrefill({
      templateSizeType: null,
      templateAssetClass: 'spot',
      templateSizeValue: 50,
      formSizeType: 'usdt',
      formAssetClass: 'spot',
    });
    expect(same.value).toBe('50');
    const diff = marketplaceSizePrefill({
      templateSizeType: '',
      templateAssetClass: 'spot',
      templateSizeValue: 50,
      formSizeType: 'krw',
      formAssetClass: 'stock',
    });
    expect(diff.value).toBeNull();
    expect(diff.note).toContain('USDT');
  });

  it('단위도 자산군도 없으면 «알 수 없다» 고 말하고 안 넣는다', () => {
    const r = marketplaceSizePrefill({
      templateSizeType: null,
      templateAssetClass: null,
      templateSizeValue: 100000,
      formSizeType: 'krw',
    });
    expect(r.value).toBeNull();
    expect(r.note).toContain('알 수 없어');
  });

  it('잔고 비율은 폼에 칸이 없다 — 숫자만 옮기면 «잔고 10%» 가 «10원» 이 된다', () => {
    const r = marketplaceSizePrefill({
      templateSizeType: 'percent_balance',
      templateAssetClass: 'stock',
      templateSizeValue: 10,
      formSizeType: 'krw',
      formAssetClass: 'stock',
    });
    expect(r.value).toBeNull();
    expect(r.note).toContain('잔고 10%');
    expect(r.note).toContain('비율 칸이 없어');
  });

  it('옮길 값이 없으면 아무 말도 하지 않는다 — 없는 것을 «못 옮겼다» 고 하면 거짓이다', () => {
    for (const v of [null, undefined, '', 0, -1, 'abc', NaN]) {
      const r = marketplaceSizePrefill({
        templateSizeType: 'krw',
        templateSizeValue: v as never,
        formSizeType: 'usdt',
      });
      expect(r).toEqual({ value: null, note: null });
    }
  });

  it('문자열로 온 값도 숫자로 읽는다', () => {
    const r = marketplaceSizePrefill({
      templateSizeType: 'usdt',
      templateSizeValue: '50',
      formSizeType: 'usdt',
      formAssetClass: 'spot',
    });
    expect(r.value).toBe('50');
  });

  it('계약(shares) 단위끼리는 넣는다', () => {
    const r = marketplaceSizePrefill({
      templateSizeType: 'shares',
      templateSizeValue: 3,
      formSizeType: 'shares',
    });
    expect(r.value).toBe('3');
  });
});

describe('marketplaceSizePrefillShort — 복제 결과 카드가 말하는 한 줄', () => {
  it('넣었으면 아무 말도 하지 않는다', () => {
    expect(
      marketplaceSizePrefillShort({
        templateSizeType: 'krw',
        templateSizeValue: 100000,
        formSizeType: 'krw',
        formAssetClass: 'stock',
      }),
    ).toBeNull();
  });

  it('옮길 값이 아예 없으면 아무 말도 하지 않는다 — 없는 것을 못 옮겼다고 하면 거짓이다', () => {
    expect(
      marketplaceSizePrefillShort({
        templateSizeType: 'krw',
        templateSizeValue: null,
        formSizeType: 'usdt',
        formAssetClass: 'spot',
      }),
    ).toBeNull();
  });

  it('단위가 달라 못 넣으면 그 사실을 말한다', () => {
    expect(
      marketplaceSizePrefillShort({
        templateSizeType: 'krw',
        templateSizeValue: 100000,
        formSizeType: 'usdt',
        formAssetClass: 'spot',
      }),
    ).toBe('1회 투입금 — 폼에서 사유를 확인하고 직접 입력하세요');
  });

  it('잔고 비율도 못 넣는 것으로 말한다 — 폼에 비율 칸이 없다', () => {
    expect(
      marketplaceSizePrefillShort({
        templateSizeType: 'percent_balance',
        templateSizeValue: 10,
        formSizeType: 'krw',
        formAssetClass: 'stock',
      }),
    ).not.toBeNull();
  });

  it('폼의 판정과 갈리지 않는다 — 같은 입력이면 note 가 있을 때만 말한다', () => {
    const input = {
      templateSizeType: '',
      templateAssetClass: null,
      templateSizeValue: 7,
      formSizeType: 'krw' as const,
      formAssetClass: 'stock',
    };
    expect(marketplaceSizePrefill(input).note).not.toBeNull();
    expect(marketplaceSizePrefillShort(input)).not.toBeNull();
  });
});

describe('scheduledFormSizeValue — 폼을 그 계좌로 처음 열 때 미리 채우는 사이즈', () => {
  /* ★지어낸 숫자 0개★ 세 값은 폼 제 입의 placeholder 그대로다
     (`app/scheduled-new.tsx` ‹진입 사이즈› — `'예: 100000'`·`'예: 1'`·`'예: 50'`). */
  it('원화로 세는 계좌는 100000 — 종전 고정값이 맞던 유일한 갈래다', () => {
    expect(scheduledFormSizeValue('stock')).toBe('100000');
    expect(scheduledFormSizeValue('crypto')).toBe('100000');
  });

  it('계약 수로 세는 국내 선물·옵션은 1 — 100000계약을 권하지 않는다', () => {
    expect(scheduledFormSizeValue('kr_futures')).toBe('1');
    expect(scheduledFormSizeValue('kr_options')).toBe('1');
    expect(scheduledFormSizeValue('KR_FUTURES')).toBe('1');
  });

  it('달러로 세는 계좌는 50 — $100,000(≈1.4억원)을 권하지 않는다', () => {
    expect(scheduledFormSizeValue('us_stock')).toBe('50');
    expect(scheduledFormSizeValue('spot')).toBe('50');
    expect(scheduledFormSizeValue('futures')).toBe('50');
  });

  it('★단위에서 끌어낸다 — 자산군 이름으로 고르지 않는다★', () => {
    // 이 표가 바뀔 때 한쪽만 조용히 갈리는 일이 구조적으로 안 생기는지 전수로 묶는다.
    const byUnit = { krw: '100000', shares: '1', usdt: '50' } as const;
    for (const ac of [
      'stock', 'crypto', 'us_stock', 'spot', 'futures', 'kr_futures', 'kr_options',
    ]) {
      expect(scheduledFormSizeValue(ac)).toBe(byUnit[sizeTypeForAsset(ac)]);
    }
  });

  it('데스크톱 같은 폼과 한 글자도 갈리지 않는다', () => {
    // 두 앱이 같은 계좌에 다른 금액을 미리 채우면 안 된다.
    const desktop = readFileSync(
      join(__dirname, '..', '..', '..', 'alpha-desktop', 'src', 'lib', 'scheduledAssetSwitch.ts'),
      'utf8',
    );
    const body = desktop.slice(desktop.indexOf('export function scheduledFormSizeValue'));
    expect(body).toContain("case 'shares': return '1'");
    expect(body).toContain("case 'krw': return '100000'");
    expect(body).toContain("default: return '50'");
  });

  it('폼이 실제로 이 한 벌을 부른다 — 순수함수만 초록인 일을 막는다', () => {
    const form = readFileSync(join(__dirname, '..', '..', 'app', 'scheduled-new.tsx'), 'utf8');
    expect(form).toMatch(/scheduledFormSizeValue\s*\(/);
    expect(form).toMatch(/from\s+['"]\.\.\/src\/lib\/marketplaceSizePrefill['"]/);
    // ★«고른 계좌의 원값»으로 판정한다★ 'stock' 으로 떨어지는 `assetClass` 상수를
    //   넣으면 계좌를 못 읽은 회에 원화를 단정한다.
    expect(form).not.toMatch(/scheduledFormSizeValue\s*\(\s*assetClass\s*\)/);
  });
});

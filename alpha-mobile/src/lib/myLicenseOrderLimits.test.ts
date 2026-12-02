/**
 * 폰 「내 라이선스」가 **주문 한도**를 말하는지 잰다 (2026-10-01 · `ᵈʳᵛ-ᵘⁿᵍʳᵈⁿᵒᵗᵉ¹` ㈐ⓑ).
 *
 * ★고객이 겪던 일★ 앞 조각 `7d52c115f` 는 **주문 거부 사유**를, `4d55935d1` 은 **PC**
 * 화면을 고쳤다. 폰에는 이 칸이 **0곳**이라, 앱만 쓰는 고객은 여전히 ⑴ 주문을 내고
 * ⑵ 막힌 뒤에야 자기 한도를 알았다.
 *
 * ★§178★ 서버가 안 준 칸은 줄을 만들지 않는다 — 이 앱이 한도표를 들고 있지 않다.
 */
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  licenseOrderLimitRows,
  licenseUnknownGradeNote,
  SCHEDULED_ONLY_SCOPE_NOTE,
  type LicenseOrderLimitsHolder,
} from './myLicenseOrderLimits';

const NOTE =
  '결제 등급이 «paid» 로만 적혀 있어 등급별 한도를 찾지 못했습니다.' +
  ' 체험판 한도가 적용된 상태입니다. 결제하신 등급으로 맞추려면 고객센터에 문의해 주세요.';

/** 서버(`account.py` 의 `limits.order_limits`)가 실제로 보내는 꼴. */
const withOrderLimits = (extra: Record<string, unknown> = {}): LicenseOrderLimitsHolder => ({
  order_limits: {
    per_stock: 500_000,
    daily: 1_000_000,
    max_stocks: 3,
    daily_loss: 100_000,
    unknown_grade: 'paid',
    unknown_grade_note: NOTE,
    ...extra,
  },
});

describe('licenseOrderLimitRows', () => {
  it('★네 줄을 서버가 준 수 그대로 그린다 — 고객이 막히기 전에 읽는다★', () => {
    const rows = licenseOrderLimitRows(withOrderLimits());
    expect(rows.map((r) => r.key)).toEqual(['per_stock', 'daily', 'max_stocks', 'daily_loss']);
    expect(rows.map((r) => r.label)).toEqual([
      '종목당 주문 한도', '일일 매수 한도', '동시 보유 종목', '일일 손실 한도',
    ]);
    expect(rows[0].valueText).toBe('500,000원');
    expect(rows[1].valueText).toBe('1,000,000원');
    expect(rows[2].valueText).toBe('3종목');
    expect(rows[3].valueText).toBe('100,000원');
  });

  it('★낡은 백엔드(칸이 0개)에는 줄을 0개 만든다 — 화면이 종전과 같다★', () => {
    expect(licenseOrderLimitRows({})).toEqual([]);
    expect(licenseOrderLimitRows({ order_limits: null })).toEqual([]);
    expect(licenseOrderLimitRows(null)).toEqual([]);
    expect(licenseOrderLimitRows(undefined)).toEqual([]);
  });

  it('★서버가 안 준 칸 하나는 그 줄만 빠진다 — 나머지를 지어내지 않는다★', () => {
    const rows = licenseOrderLimitRows(withOrderLimits({ daily_loss: null }));
    expect(rows.map((r) => r.key)).toEqual(['per_stock', 'daily', 'max_stocks']);
  });

  it('수가 아닌 값은 줄을 만들지 않는다(문자·NaN — 「무제한」으로도 「0」으로도 안 읽는다)', () => {
    const rows = licenseOrderLimitRows(
      withOrderLimits({ per_stock: '500000', daily: Number.NaN } as Record<string, unknown>),
    );
    expect(rows.map((r) => r.key)).toEqual(['max_stocks', 'daily_loss']);
  });

  it('0원도 숨기지 않는다 — 「0원」은 «모름»이 아니라 ★한 주도 못 산다★는 뜻이다', () => {
    const rows = licenseOrderLimitRows(withOrderLimits({ per_stock: 0 }));
    expect(rows[0]).toEqual({
      key: 'per_stock',
      label: '종목당 주문 한도',
      valueText: '0원',
      scopeNote: SCHEDULED_ONLY_SCOPE_NOTE,
    });
  });

  it('★한도 값이 이 파일에 0곳이다 — 서버가 준 것만 그린다(§178)★', () => {
    const rows = licenseOrderLimitRows(withOrderLimits({ per_stock: 11_000_000 }));
    expect(rows[0].valueText).toBe('11,000,000원');
  });
});

describe('licenseUnknownGradeNote', () => {
  it('★«등급이 안 적혀 체험판 한도가 걸렸다»를 서버 문장 그대로 싣는다★', () => {
    expect(licenseUnknownGradeNote(withOrderLimits())).toBe(NOTE);
  });

  it('표에 있는 등급(다이아 등)에는 아무 말도 붙이지 않는다 — 새로 시끄러워지지 않는다', () => {
    const clean = licenseUnknownGradeNote(
      withOrderLimits({ unknown_grade: null, unknown_grade_note: null }),
    );
    expect(clean).toBeNull();
  });

  it('★`unknown_grade` 만 오고 문장이 없으면 우리가 지어 붙이지 않는다(§178)★', () => {
    expect(licenseUnknownGradeNote(withOrderLimits({ unknown_grade_note: null }))).toBeNull();
    expect(licenseUnknownGradeNote(withOrderLimits({ unknown_grade_note: '   ' }))).toBeNull();
  });

  it('낡은 백엔드·못 읽은 회에는 `null`', () => {
    expect(licenseUnknownGradeNote({})).toBeNull();
    expect(licenseUnknownGradeNote(null)).toBeNull();
    expect(licenseUnknownGradeNote(undefined)).toBeNull();
  });
});

/**
 * ★그 판정을 화면이 실제로 부르는가 — 배선이 빠지면 고객 화면은 한 픽셀도 안 바뀐다★
 * 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면 «통과» 로 넘기지
 * 않고 던진다(§178 — 이 화면 `myLicenseLineHeight.test.ts` 가 쓰는 같은 규율).
 *
 * ★통짜 경로를 적지 않는다★ `scripts/check_tracked_imports.py` 가 tracked 소스의
 * `from '…'` 꼴을 이 파일의 import 로 읽는다 — 그래서 조각으로 조립한다.
 */
const SCREEN = ['app', 'my-license.tsx'].join('/');
const LIB_MODULE = 'myLicenseOrderLimits';

function src(rel: string): string {
  const path = resolve(__dirname, '..', '..', rel);
  if (!existsSync(path)) throw new Error(`소스를 못 찾았다: ${rel}`);
  return readFileSync(path, 'utf8');
}

describe('폰 「내 라이선스」 화면 배선', () => {
  it('★화면이 lib 두 함수를 들여와 그 결과만 그린다 — 판정이 화면에 흩어지지 않는다★', () => {
    const code = src(SCREEN);
    expect(code).toContain(LIB_MODULE);
    expect(code).toContain('licenseOrderLimitRows(lic.limits)');
    expect(code).toContain('licenseUnknownGradeNote(lic.limits)');
  });

  it('★줄이 0개면 칸 전체가 서지 않는다 — 낡은 백엔드에서 빈 표를 그리지 않는다(§178)★', () => {
    expect(src(SCREEN)).toContain('orderLimitRows.length > 0');
  });

  it('★사유 문장은 있을 때만 선다 — 표에 있는 등급에는 아무 말도 안 붙는다★', () => {
    expect(src(SCREEN)).toContain('!!unknownGradeNote');
  });

  it('★사유 줄 높이가 글씨 배율을 따라간다 — 큰글씨 고객에게 3~4줄이 붙어 버린다★', () => {
    const code = src(SCREEN);
    expect(code).toContain(
      'MY_LICENSE_ORDER_LIMIT_NOTE_LINE_HEIGHTS.unknownGradeNote, fontScale,',
    );
    expect(code).toContain('[styles.unknownGradeNote, unknownGradeNoteLH]');
  });

  it('★한도 값이 화면에도 lib 에도 0곳이다 — 서버가 준 것만 그린다★', () => {
    // 종목당 체험판 한도(50만원)를 앱이 적어 두면, 서버가 한도를 바꾼 날
    // 화면과 주문 판정이 서로 다른 수를 말한다(그 순간 상담이 갈라진다).
    for (const rel of [SCREEN, ['src', 'lib', `${LIB_MODULE}.ts`].join('/')]) {
      const code = src(rel);
      expect(code).not.toContain('500_000');
      expect(code).not.toContain('500000');
    }
  });

  it('★폭 310 의 근거 — 조상이 바뀌면 이 시험이 먼저 깨진다★', () => {
    const code = src(SCREEN);
    // 336 = 360 − ScrollView padding 12×2.
    expect(code).toContain('contentContainerStyle={{ padding: Spacing.lg, paddingBottom: 80 }}');
    // 310 = 336 − limitCard padding 12×2 − borderWidth 1×2 (★둘이 같이 깎는다★).
    const decl = code.match(/\n {2}limitCard: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).toContain('padding: Spacing.lg');
    expect(decl![0]).toContain('borderWidth: 1');
    // 맨 값으로 적으면 배율을 못 따라간다 — 줄 높이는 화면에서 얹는다.
    const noteDecl = code.match(/\n {2}unknownGradeNote: \{[^}]*\}/);
    expect(noteDecl).not.toBeNull();
    expect(noteDecl![0]).not.toContain('lineHeight');
    expect(noteDecl![0]).toContain('fontSize: FontSize.xs');
  });
});

describe('scopeNote — 한도가 실제로 어디에 걸리는지(조각 ᵈʳᵛ-ˡᵛᵐⁿᵏᵐᵗ, 2026-10-11)', () => {
  it('종목당·일일 한도는 「예약매매(전략)만」 꼬리말이다', () => {
    const rows = licenseOrderLimitRows(withOrderLimits());
    const perStock = rows.find((r) => r.key === 'per_stock')!;
    const daily = rows.find((r) => r.key === 'daily')!;
    expect(perStock.scopeNote).toContain('예약매매(전략) 주문에만');
    expect(daily.scopeNote).toBe(perStock.scopeNote);
  });

  it('동시보유종목·일일손실 한도는 「지금은 어떤 주문에도 안 걸린다」 꼬리말이다', () => {
    const rows = licenseOrderLimitRows(withOrderLimits());
    const maxStocks = rows.find((r) => r.key === 'max_stocks')!;
    const dailyLoss = rows.find((r) => r.key === 'daily_loss')!;
    expect(maxStocks.scopeNote).toBe('지금은 어떤 주문에도 적용되지 않습니다.');
    expect(dailyLoss.scopeNote).toBe(maxStocks.scopeNote);
  });

  it('★PC 와 글자까지 같다★ — 같은 사실을 두 기기가 다르게 말하면 상담이 갈라진다', () => {
    // PC 소스(`alpha-desktop/src/lib/myLicenseView.ts`)를 직접 읽어 맞댄다 —
    // 통짜 import 경로를 적지 않으려고(tracked-import 스캐너 규칙) 조각으로 조립한다.
    const pcPath = ['..', 'alpha-desktop', 'src', 'lib', 'myLicenseView.ts'].join('/');
    const pcSrc = src(pcPath);
    const perStock = licenseOrderLimitRows(withOrderLimits()).find((r) => r.key === 'per_stock')!;
    const maxStocks = licenseOrderLimitRows(withOrderLimits()).find((r) => r.key === 'max_stocks')!;
    expect(pcSrc).toContain(perStock.scopeNote);
    expect(pcSrc).toContain(maxStocks.scopeNote);
  });

  it('화면이 r.scopeNote 를 실제로 그린다 — 배선이 빠지면 고객 화면은 0픽셀이다', () => {
    const code = src(SCREEN);
    expect(code).toContain('r.scopeNote');
  });
});

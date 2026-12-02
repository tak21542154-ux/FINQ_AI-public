import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  PHONE_SCHEDULED_SWITCH_FIELD_LABEL,
  phoneScheduledAssetSwitchPlan,
} from './phoneScheduledAssetSwitch';
import { entryPriceUnit } from './entryPriceUnit';
import { sizeTypeForAsset } from './marketplaceSizePrefill';
import { sizeUnitText } from './sizeUnitText';

/** 폼이 미리 채워 두는 값 — `app/scheduled-new.tsx:125 DEFAULT_ENTRY_SIZE`. */
const PREFILLED = '100000';
/** 국내주식 계좌에서 고객이 적어 둘 만한 값(삼성전자). */
const KR_PRICE = '70000';

const typed = (entryValue: string, entrySize: string) => ({ entryValue, entrySize });

describe('phoneScheduledAssetSwitchPlan — 계좌를 바꾸면 뜻이 달라진 돈 칸을 비운다', () => {
  it('국내주식 → 해외주식: 가격·사이즈 둘 다 비우고 한 줄로 말한다', () => {
    const plan = phoneScheduledAssetSwitchPlan('stock', 'us_stock', 'price_below',
      typed(KR_PRICE, PREFILLED));
    expect(plan.clearEntryValue).toBe(true);
    expect(plan.clearEntrySize).toBe(true);
    expect(plan.notice).toBe(
      '계좌를 바꿨습니다 — 자산군 국내주식 → 해외주식. '
      + '자산군마다 코드 형식과 금액 단위가 다릅니다 — '
      + '진입 가격·진입 사이즈 칸을 비웠습니다. 다시 입력해 주세요.',
    );
  });

  it('★아무것도 안 친 고객에게도 일어난다★ 가격은 비어 있고 프리필된 사이즈만 비운다', () => {
    const plan = phoneScheduledAssetSwitchPlan('stock', 'us_stock', 'price_below',
      typed('', PREFILLED));
    expect(plan.clearEntryValue).toBe(false);
    expect(plan.clearEntrySize).toBe(true);
    // 비우지 않은 칸 이름은 안내에 ★안 적힌다★
    expect(plan.notice).toContain('진입 사이즈 칸을 비웠습니다');
    expect(plan.notice).not.toContain('진입 가격');
  });

  it('국내주식 → 국내 선물: 「원」 → 「계약」·「pt」 라 둘 다 비운다', () => {
    const plan = phoneScheduledAssetSwitchPlan('stock', 'kr_futures', 'price_above',
      typed(KR_PRICE, PREFILLED));
    expect(plan.clearEntryValue).toBe(true);
    expect(plan.clearEntrySize).toBe(true);
    expect(plan.notice).toContain('국내주식 → 국내 선물');
  });

  it('해외주식 → 코인 현물: USD($) → USDT 라 둘 다 비운다', () => {
    const plan = phoneScheduledAssetSwitchPlan('us_stock', 'spot', 'price_below',
      typed('185.32', '100'));
    expect(plan.clearEntryValue).toBe(true);
    expect(plan.clearEntrySize).toBe(true);
  });

  it('★국내주식 ↔ 코인 KR 은 한 칸도 안 비운다★ 둘 다 원화 정산이다', () => {
    for (const [a, b] of [['stock', 'crypto'], ['crypto', 'stock']] as const) {
      const plan = phoneScheduledAssetSwitchPlan(a, b, 'price_below', typed(KR_PRICE, PREFILLED));
      expect(plan.clearEntryValue).toBe(false);
      expect(plan.clearEntrySize).toBe(false);
      expect(plan.notice).toBeNull();
    }
  });

  it('★코인 현물 ↔ 코인 선물도 한 칸도 안 비운다★ 둘 다 USDT 다', () => {
    const plan = phoneScheduledAssetSwitchPlan('spot', 'futures', 'price_below',
      typed('82150.5', '50'));
    expect(plan.notice).toBeNull();
  });

  it('같은 자산군 계좌끼리 옮기면 아무 일도 안 한다', () => {
    const plan = phoneScheduledAssetSwitchPlan('us_stock', 'us_stock', 'price_below',
      typed('185.32', '100'));
    expect(plan.notice).toBeNull();
  });

  it('★이름을 모르는 자산군에서는 고객이 적은 값을 날리지 않는다(§178)★', () => {
    for (const [a, b] of [['stock', 'weird_new'], ['weird_new', 'stock'], ['', 'stock'],
      ['stock', ''], [null, 'stock'], ['stock', undefined]] as const) {
      const plan = phoneScheduledAssetSwitchPlan(a, b, 'price_below', typed(KR_PRICE, PREFILLED));
      expect(plan.clearEntryValue).toBe(false);
      expect(plan.clearEntrySize).toBe(false);
      expect(plan.notice).toBeNull();
    }
  });

  it('★RSI 임계·MA 기간은 가격이 아니라 안 비운다★ 사이즈만 비운다', () => {
    for (const et of ['rsi_below', 'ma_cross_up', 'macd_cross_up', 'bollinger_lower']) {
      const plan = phoneScheduledAssetSwitchPlan('stock', 'us_stock', et, typed('30', PREFILLED));
      expect(plan.clearEntryValue).toBe(false);
      expect(plan.clearEntrySize).toBe(true);
      expect(plan.notice).not.toContain('진입 가격');
    }
  });

  it('진입 조건을 모르면 가격 칸은 안 비운다(통화를 지어내지 않는다)', () => {
    const plan = phoneScheduledAssetSwitchPlan('stock', 'us_stock', null, typed(KR_PRICE, ''));
    expect(plan.clearEntryValue).toBe(false);
    expect(plan.notice).toBeNull();
  });

  it('공백만 적힌 칸은 비울 것이 없다', () => {
    const plan = phoneScheduledAssetSwitchPlan('stock', 'us_stock', 'price_below',
      typed('   ', '  '));
    expect(plan.notice).toBeNull();
  });
});

describe('판정 근거가 폼이 화면에 찍는 단위와 ★같은 한 벌★ 인가 — 일곱 자산군 전수', () => {
  const ALL = ['stock', 'crypto', 'us_stock', 'spot', 'futures', 'kr_futures', 'kr_options'];

  it('가격 단위가 같은 두 자산군 사이에서는 가격 칸을 ★절대★ 안 비운다', () => {
    for (const a of ALL) for (const b of ALL) {
      if (a === b) continue;
      const plan = phoneScheduledAssetSwitchPlan(a, b, 'price_below', typed('1', '1'));
      expect(plan.clearEntryValue).toBe(entryPriceUnit(a) !== entryPriceUnit(b));
    }
  });

  it('사이즈 단위가 같은 두 자산군 사이에서는 사이즈 칸을 ★절대★ 안 비운다', () => {
    const unit = (ac: string) => sizeUnitText(sizeTypeForAsset(ac), ac);
    for (const a of ALL) for (const b of ALL) {
      if (a === b) continue;
      const plan = phoneScheduledAssetSwitchPlan(a, b, 'price_below', typed('1', '1'));
      expect(plan.clearEntrySize).toBe(unit(a) !== unit(b));
    }
  });

  it('칸 이름표는 지어낸 글자가 아니라 ★폼이 제 입으로 쓰는 말★ 이다', () => {
    const form = readFileSync(join(__dirname, '..', '..', 'app', 'scheduled-new.tsx'), 'utf8');
    expect(form).toContain(`'${PHONE_SCHEDULED_SWITCH_FIELD_LABEL.entryValue}'`);
    expect(form).toContain(`${PHONE_SCHEDULED_SWITCH_FIELD_LABEL.entrySize} *`);
    // 폼이 실제로 이 한 벌을 부르는가 — 순수함수만 초록이고 화면은 그대로인 일을 막는다.
    expect(form).toMatch(/phoneScheduledAssetSwitchPlan\s*\(/);
    expect(form).toMatch(/from\s+['"]\.\.\/src\/lib\/phoneScheduledAssetSwitch['"]/);
  });
});

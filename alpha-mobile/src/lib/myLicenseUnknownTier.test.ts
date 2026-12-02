/**
 * 폰 「내 라이선스」가 **돈을 낸 고객에게 «업그레이드하세요» 라고 말하지 않는지** 잰다
 * (2026-10-01 · 조각 `ᵈʳᵛ-ᵘⁿᵍʳᵈᵗⁱᵉʳ²` ㈒).
 *
 * ★고객이 겪던 일★ 커밋 `fab6f9924` 는 **인스턴스 생성 거부 사유**에서, `12a166c08` 은
 * **PC 「내 라이선스」**에서 「유료 등급 (스타터 이상) 으로 업그레이드하세요」를 없앴다.
 * 폰만 그 말을 그대로 했다 — 화면이 `limits.mock_only` 한 가지만 보고
 * `liveUpgradeHint`(「실계좌 매매가 되는 등급 — …」)를 그렸다. 월요금을 **이미 낸**
 * 회원(`License.type="paid"`)이 읽는 것은 ★낸 돈을 또 내라는 말★ 이었다.
 *
 * ★두 칸을 섞지 않는다★ `order_limits.unknown_grade` 는 주문 **금액** 한도표
 * (`DEFAULT_LIMITS`)고, 이 시험이 보는 `limits.unknown_grade` 는 **권한표**
 * (`LICENSE_TIERS`)다. 한쪽을 다른 쪽의 근거로 쓰면 표가 갈라지는 날 거짓이 된다.
 *
 * ★§178★ 서버가 안 준 칸은 아무 말도 만들지 않는다 — 우리가 문장을 짓지 않는다.
 */
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  licenseUnknownTierNote,
  type LicenseUnknownTierHolder,
} from './myLicenseUnknownTier';

/** 서버(`instance_manager.unknown_grade_tier_note`)가 실제로 보내는 문장. */
const TIER_NOTE =
  ' 결제 등급이 «paid» 로만 적혀 있어 등급별 권한표에서 찾지 못했습니다.' +
  ' 그래서 체험 기준이 적용된 상태입니다 — 결제하신 등급으로 맞추려면' +
  ' 고객센터에 문의해 주세요.';

/** 주문 **금액** 한도 쪽 문장 — 다른 표다. */
const ORDER_NOTE =
  '결제 등급이 «paid» 로만 적혀 있어 등급별 한도를 찾지 못했습니다.' +
  ' 체험판 한도가 적용된 상태입니다. 결제하신 등급으로 맞추려면 고객센터에 문의해 주세요.';

/** 서버(`account.py`)가 실제로 보내는 꼴. 이 시험이 지어낸 모양이 아니다. */
const paidLimits = (
  over: Record<string, unknown> = {},
): LicenseUnknownTierHolder => ({
  unknown_grade: 'paid',
  unknown_grade_note: TIER_NOTE,
  ...over,
} as LicenseUnknownTierHolder);

describe('licenseUnknownTierNote', () => {
  it('등급이 권한표에 없으면 서버가 준 그 문장을 그대로 싣는다', () => {
    expect(licenseUnknownTierNote(paidLimits())).toBe(TIER_NOTE.trim());
  });

  it('★돈을 낸 고객에게 «업그레이드» 를 말하지 않는다★', () => {
    const note = licenseUnknownTierNote(paidLimits()) ?? '';
    for (const forbidden of ['업그레이드', '스타터', '올려', '상향', '즉시', '자동으로']) {
      expect(note).not.toContain(forbidden);
    }
  });

  it('★표에 있는 등급은 아무 말도 안 붙는다 — 종전 그대로다★', () => {
    expect(licenseUnknownTierNote({ unknown_grade: null, unknown_grade_note: null })).toBeNull();
  });

  it('★낡은 백엔드(칸이 아예 없다)는 종전 그대로다(§178)★', () => {
    expect(licenseUnknownTierNote({})).toBeNull();
    expect(licenseUnknownTierNote(null)).toBeNull();
    expect(licenseUnknownTierNote(undefined)).toBeNull();
  });

  it('★`unknown_grade` 만 오고 문장이 없으면 우리가 지어 붙이지 않는다(§178)★', () => {
    expect(licenseUnknownTierNote(paidLimits({ unknown_grade_note: null }))).toBeNull();
    expect(licenseUnknownTierNote(paidLimits({ unknown_grade_note: '   ' }))).toBeNull();
    expect(licenseUnknownTierNote(paidLimits({ unknown_grade_note: 123 }))).toBeNull();
  });

  it('★주문 **금액** 한도 쪽 칸을 근거로 쓰지 않는다 — 두 표는 갈라질 수 있다★', () => {
    const onlyOrderTable = {
      order_limits: { unknown_grade: 'paid', unknown_grade_note: ORDER_NOTE },
    } as unknown as LicenseUnknownTierHolder;
    expect(licenseUnknownTierNote(onlyOrderTable)).toBeNull();
  });
});

/**
 * ★그 판정을 화면이 실제로 부르는가 — 배선이 빠지면 고객 화면은 한 픽셀도 안 바뀐다★
 * 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면 «통과» 로 넘기지
 * 않고 던진다(이 화면 `myLicenseOrderLimits.test.ts` 와 같은 규율).
 *
 * ★통짜 경로를 적지 않는다★ `scripts/check_tracked_imports.py` 가 tracked 소스의
 * `from '…'` 꼴을 이 파일의 import 로 읽는다 — 그래서 조각으로 조립한다.
 */
const SCREEN = ['app', 'my-license.tsx'].join('/');
const LIB_MODULE = 'myLicenseUnknownTier';

function src(rel: string): string {
  const path = resolve(__dirname, '..', '..', rel);
  if (!existsSync(path)) throw new Error(`소스를 못 찾았다: ${rel}`);
  return readFileSync(path, 'utf8');
}

describe('폰 「내 라이선스」 「모의투자만 가능합니다」 상자 배선', () => {
  it('★화면이 lib 를 들여와 그 결과만 그린다 — 판정이 화면에 흩어지지 않는다★', () => {
    const code = src(SCREEN);
    expect(code).toContain(LIB_MODULE);
    expect(code).toContain('licenseUnknownTierNote(lic.limits)');
  });

  it('★사유가 있으면 «살 것 권하기»를 **대신한다** — 두 말을 같이 하지 않는다★', () => {
    const code = src(SCREEN);
    // 갈래가 사라지면(= 다시 무조건 권하면) 이 시험이 먼저 깨진다.
    expect(code).toContain('{unknownTierNote ? (');
    const box = code.slice(code.indexOf('{unknownTierNote ? ('));
    const branch = box.slice(0, box.indexOf(') : ('));
    expect(branch).toContain('{unknownTierNote}');
    expect(branch).not.toContain('liveUpgradeHint');
  });

  it('★표에 있는 등급은 종전 갈래 그대로다 — 살 것의 이름을 서버에서 읽는다★', () => {
    const code = src(SCREEN);
    expect(code).toContain('liveUpgradeHint(plans).text');
    expect(code).toContain('실계좌를 쓸 수 있는 등급을 확인하는 중…');
  });

  it('★줄 높이가 글씨 배율을 따라간다 — 큰글씨 고객에게 줄이 붙어 버린다★', () => {
    const code = src(SCREEN);
    const box = code.slice(code.indexOf('{unknownTierNote ? ('));
    const branch = box.slice(0, box.indexOf(') : ('));
    // 사유 줄도 종전 두 번째 줄과 **같은 style·같은 줄 높이**를 쓴다(폭·글씨 그대로).
    expect(branch).toContain('[styles.warnText, warnLH, { marginTop: 4 }]');
  });

  it('★문구를 화면에도 lib 에도 박아 두지 않는다 — 서버가 준 것만 그린다★', () => {
    for (const rel of [SCREEN, ['src', 'lib', `${LIB_MODULE}.ts`].join('/')]) {
      const code = src(rel);
      // 주석에 «종전에 이렇게 적혀 있었다» 를 남기는 것은 허용하되, 고객에게 나가는
      // 문구로 되살아나면 안 된다 — JSX 문자열 자리에 이 낱말이 서면 깨진다.
      expect(code).not.toContain("'실계좌 사용을 위해서는");
      expect(code).not.toContain('스타터 이상 등급으로 업그레이드하세요</Text>');
    }
  });
});

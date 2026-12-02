/**
 * 폰 「인스턴스 추가」가 ★고객이 치기 전에★ 등급 제약을 말하는지 못질한다.
 * (2026-10-04 · 조각 `ᵈʳᵛ-ⁱⁿˢᵗᵃᵈᵈᵍᵃᵗᵉ` ㊁ — PC 는 `4e345e2b7`)
 *
 * ★무엇이 거짓이면 이 시험이 빨개지나★
 *   ⑴ 라이선스를 못 읽은 회에 상자가 ★0픽셀★ 이 아니게 되면
 *   ⑵ 「무제한」을 서버가 말하지 않은 회에 우리가 지어내면
 *   ⑶ 「내 라이선스」와 다른 낱말·다른 판정으로 갈라지면
 *   ⑷ 한도를 다 쓴 회에 상자가 ⟪등록이 거절됩니다⟫ 를 예고하거나 ⟪등급을 올리세요⟫ 를
 *      권하면 (이미 돈을 낸 회원에게 또 내라는 말이 된다)
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  instanceAddLicenseNotice,
  instanceAddAssetLabels,
  instanceAddMockOnlyText,
  ASSET_LABELS,
  LICENSE_ASSET_CLASSES,
  INSTANCE_USAGE_LABEL,
  INSTANCE_LIMIT_REACHED_TEXT,
  INSTANCE_ADD_LICENSE_HEAD,
  MOCK_ASSET_SUFFIX,
} from './instanceAddLicenseNotice';
import { assetAccess, mockOnlyAssetsNote, ASSET_ACCESS_BADGE } from './licenseAssetAccess';

/** 운영에서 실제로 받은 무료체험 응답 꼴(`GET /api/account/license`). */
const TRIAL = {
  limits: {
    max_instances: 1,
    asset_classes: ['stock', 'crypto'],
    asset_classes_mock: ['stock', 'us_stock', 'crypto', 'spot', 'futures'],
    mock_only: false,
  },
  usage: { instances_used: 0 },
};

/** 권한표에 없는 등급(`License.type="paid"` · 이관 유료회원) — `mock_only` 가 참이다. */
const PAID = {
  limits: {
    max_instances: 2,
    asset_classes: ['stock', 'crypto'],
    asset_classes_mock: ['stock', 'us_stock', 'crypto', 'spot', 'futures'],
    mock_only: true,
    unknown_grade: 'paid',
    unknown_grade_note: '등급 정보가 확인되지 않아 체험 기준이 적용되었습니다.',
  },
  usage: { instances_used: 2 },
};

describe('§178 — 모르면 아무 말도 하지 않는다', () => {
  it('라이선스를 못 읽은 회는 null 이다 (화면은 0픽셀)', () => {
    expect(instanceAddLicenseNotice(null)).toBeNull();
    expect(instanceAddLicenseNotice(undefined)).toBeNull();
  });

  it('칸이 전부 비면 null 이다', () => {
    expect(instanceAddLicenseNotice({ limits: {}, usage: {} })).toBeNull();
    expect(instanceAddLicenseNotice({ limits: null, usage: null })).toBeNull();
  });

  it('자산군을 배열로 주지 않은 회는 그 줄이 0개다', () => {
    expect(instanceAddAssetLabels({ asset_classes: null })).toBeNull();
    expect(instanceAddAssetLabels({})).toBeNull();
    expect(instanceAddAssetLabels(null)).toBeNull();
  });

  it('`max_instances` 칸이 **아예 없는** 회는 「무제한」이 아니라 모름이다', () => {
    const n = instanceAddLicenseNotice({ limits: { asset_classes: ['stock'] }, usage: {} });
    expect(n).not.toBeNull();
    expect(n!.instanceText).toBeNull();
    expect(n!.instanceReached).toBe(false);
  });

  it('`max_instances: null` 은 서버가 **명시한** 무제한이다', () => {
    const n = instanceAddLicenseNotice({
      limits: { max_instances: null, asset_classes: ['stock'] },
      usage: { instances_used: 3 },
    });
    expect(n!.instanceText).toBe('3개 / 무제한');
    expect(n!.instanceReached).toBe(false);
  });

  it('사용량만 아는 회·한도만 아는 회는 아는 쪽만 적는다', () => {
    const usedOnly = instanceAddLicenseNotice({ limits: {}, usage: { instances_used: 1 } });
    expect(usedOnly!.instanceText).toBe('1개');
    const limitOnly = instanceAddLicenseNotice({ limits: { max_instances: 5 }, usage: {} });
    expect(limitOnly!.instanceText).toBe('5개');
    expect(limitOnly!.instanceReached).toBe(false);
  });

  it('`mock_only` 가 불리언이 아니면 그 줄이 0개다', () => {
    expect(instanceAddMockOnlyText({ asset_classes: ['stock'] })).toBeNull();
    expect(instanceAddMockOnlyText({ asset_classes: ['stock'], mock_only: null })).toBeNull();
  });

  it('수가 아닌 값은 수로 읽지 않는다', () => {
    const n = instanceAddLicenseNotice({
      limits: { max_instances: '2' as never, asset_classes: ['stock'] },
      usage: { instances_used: 'many' as never },
    });
    expect(n!.instanceText).toBeNull();
  });
});

describe('「내 라이선스」와 같은 한 벌·같은 글자', () => {
  it('자산군 이름과 순서가 다섯 칸 그대로다', () => {
    expect([...LICENSE_ASSET_CLASSES]).toEqual(['stock', 'us_stock', 'crypto', 'spot', 'futures']);
    for (const ac of LICENSE_ASSET_CLASSES) expect(ASSET_LABELS[ac]).toBeTruthy();
  });

  it('「모의」 꼬리표는 `ASSET_ACCESS_BADGE` 그 글자다 (새 낱말 0개)', () => {
    expect(MOCK_ASSET_SUFFIX).toBe(` (${ASSET_ACCESS_BADGE['mock-only']})`);
  });

  it('세 갈래 판정은 `assetAccess` 한 벌이다 — 전수로 견준다', () => {
    for (const dto of [TRIAL, PAID]) {
      const labels = instanceAddAssetLabels(dto.limits) ?? [];
      const live = LICENSE_ASSET_CLASSES.filter((ac) => assetAccess(dto.limits, ac) === 'live');
      const mock = LICENSE_ASSET_CLASSES.filter((ac) => assetAccess(dto.limits, ac) === 'mock-only');
      expect(labels).toEqual([
        ...live.map((ac) => ASSET_LABELS[ac]),
        ...mock.map((ac) => ASSET_LABELS[ac] + MOCK_ASSET_SUFFIX),
      ]);
    }
  });

  it('뜻풀이 한 줄은 `mockOnlyAssetsNote` 그 문장이다', () => {
    const n = instanceAddLicenseNotice(TRIAL);
    expect(n!.mockAssetsNote).toBe(mockOnlyAssetsNote(TRIAL.limits, LICENSE_ASSET_CLASSES));
  });

  it('인스턴스 줄 이름이 「동시 인스턴스」다', () => {
    expect(INSTANCE_USAGE_LABEL).toBe('동시 인스턴스');
    expect(instanceAddLicenseNotice(TRIAL)!.instanceLabel).toBe(INSTANCE_USAGE_LABEL);
  });

  it('「모의투자 전용 (실전 주문 불가)」·「실전 매매 가능」 두 글자 그대로다', () => {
    expect(instanceAddMockOnlyText({ mock_only: true })).toBe('모의투자 전용 (실전 주문 불가)');
    expect(instanceAddMockOnlyText({ mock_only: false })).toBe('실전 매매 가능');
  });
});

describe('무료체험 계정이 고르기 전에 읽는 것', () => {
  const n = instanceAddLicenseNotice(TRIAL)!;

  it('실계좌로 되는 둘이 먼저, 모의에서만 되는 셋이 꼬리표를 달고 뒤에 선다', () => {
    expect(n.assetLabels).toEqual([
      ASSET_LABELS.stock,
      ASSET_LABELS.crypto,
      ASSET_LABELS.us_stock + MOCK_ASSET_SUFFIX,
      ASSET_LABELS.spot + MOCK_ASSET_SUFFIX,
      ASSET_LABELS.futures + MOCK_ASSET_SUFFIX,
    ]);
  });

  it('「0개 / 1개」 와 「실전 매매 가능」 을 적고 한도 줄은 안 선다', () => {
    expect(n.instanceText).toBe('0개 / 1개');
    expect(n.mockOnlyText).toBe('실전 매매 가능');
    expect(n.instanceReached).toBe(false);
    expect(n.instanceReachedText).toBeNull();
  });
});

describe('한도를 다 쓴 회 — 사실만 적는다', () => {
  const n = instanceAddLicenseNotice(PAID)!;

  it('다 쓴 것을 말한다', () => {
    expect(n.instanceText).toBe('2개 / 2개');
    expect(n.instanceReached).toBe(true);
    expect(n.instanceReachedText).toBe(INSTANCE_LIMIT_REACHED_TEXT);
  });

  it('한도를 넘긴 회(운영자 면제 등)도 다 쓴 것으로 말한다', () => {
    const over = instanceAddLicenseNotice({
      limits: { max_instances: 2, asset_classes: ['stock'] },
      usage: { instances_used: 5 },
    })!;
    expect(over.instanceReached).toBe(true);
  });

  it('★예고하지 않는다★ 「거절」·「실패」·「등록할 수 없」 이 0건이다', () => {
    for (const w of ['거절', '실패', '등록할 수 없', '불가능']) {
      expect(INSTANCE_LIMIT_REACHED_TEXT).not.toContain(w);
    }
  });

  it('★이미 낸 돈을 또 내라고 하지 않는다★ 「업그레이드」·「등급을 올리」 가 0건이다', () => {
    const lines = [INSTANCE_LIMIT_REACHED_TEXT, INSTANCE_ADD_LICENSE_HEAD, n.mockAssetsNote ?? ''];
    for (const line of lines) {
      expect(line).not.toContain('업그레이드');
      expect(line).not.toContain('등급을 올리');
      expect(line).not.toContain('구매');
    }
  });

  it('한도 줄 문장이 인스턴스 줄 이름과 **한 벌**이다 (사본 0개)', () => {
    expect(INSTANCE_LIMIT_REACHED_TEXT).toContain(INSTANCE_USAGE_LABEL);
  });
});

describe('화면 배선 — 글자가 이 한 벌에서 나간다', () => {
  it('머리말이 PC 와 같은 글자다', () => {
    expect(INSTANCE_ADD_LICENSE_HEAD).toBe('내 등급으로 할 수 있는 것');
  });

  it('추가 화면이 이 한 벌을 읽고, 손박음 사본을 두지 않는다', () => {
    const src = readFileSync(join(__dirname, '../../app/instance-add.tsx'), 'utf8');
    expect(src).toContain("from '../src/lib/instanceAddLicenseNotice'");
    expect(src).toContain('instanceAddLicenseNotice(license)');
    expect(src).toContain('INSTANCE_ADD_LICENSE_HEAD');
    // ★상자가 서는 조건은 ⟪말할 것이 있는가⟫ 하나다★ 다른 꼴로 감싸면 빨개진다.
    expect(src).toContain('{licenseNotice && (');
    // ★상자가 자산군 버튼 «위» 에 선다★ 고르기도 치기도 전에 읽는 자리다.
    expect(src.indexOf('{licenseNotice && (')).toBeLessThan(src.indexOf('자산군 *'));
    // ★다섯 줄이 전부 이 한 벌에서 나간다★
    for (const field of [
      'licenseNotice.assetLabels',
      'licenseNotice.mockAssetsNote',
      'licenseNotice.mockOnlyText',
      'licenseNotice.instanceText',
      'licenseNotice.instanceReachedText',
      'licenseNotice.instanceLabel',
    ]) {
      expect(src, `${field} 를 화면이 안 그린다`).toContain(field);
    }
    // ★단추를 잠그지 않는다★ 등록·연결 단추의 disabled 에 이 값이 0건 쓰인다.
    expect(src).not.toContain('licenseNotice.instanceReached ||');
    expect(src).not.toContain('|| licenseNotice');
  });

  it('「내 라이선스」가 같은 한 벌의 낱말을 되읽는다 (사본 0개)', () => {
    const src = readFileSync(join(__dirname, '../../app/my-license.tsx'), 'utf8');
    expect(src).toContain("from '@/src/lib/instanceAddLicenseNotice'");
    expect(src).toContain('label={INSTANCE_USAGE_LABEL}');
    // 손박음 사본이 남아 있지 않다.
    expect(src).not.toContain('const ASSET_LABELS: Record<string, string>');
    expect(src).not.toContain('label="동시 인스턴스"');
  });
});

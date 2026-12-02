/**
 * ★「실전 주문 불가」라고 적어 놓고 자산군은 「실계좌로 된다」고 적던 것을 멈춘다★
 * (2026-10-01 · BACKLOG `ᵈʳᵛ-ᵘⁿᵍʳᵈᵃˢˢᵉᵗ¹`)
 *
 * 아래 `PAID` 는 **지어낸 꼴이 아니다** — 백엔드를 직접 불러 받은 값 그대로다 ::
 *   `instance_manager.get_allowed_asset_classes('paid')`            → ['stock','crypto']
 *   `instance_manager.get_allowed_asset_classes('paid', is_mock=1)` → 다섯 자산군
 *   `instance_manager.is_mock_only('paid')`                         → True
 *   `instance_manager.unknown_grade_tier('paid')`                   → 'paid'
 * 곧 월요금 결제·이관 유료회원(`License.type="paid"`)이 받는 응답이다.
 *
 * ★2026-10-01 — 둘째 줄이 ['stock','crypto'] 에서 다섯으로 바뀌었다
 * (`ᵈʳᵛ-ᵘⁿᵍʳᵈᵐᶜᵏᵃᶜ`)★ 백엔드 `get_allowed_asset_classes` 의 `is_mock` 갈래가
 * «표에 없는 등급은 체험 기준» 이라는 제 기본값을 안 보고 있었다. 그 고객은
 * `mock_only=true` 라 **모의밖에 못 하는데** 무료체험보다 셋(해외주식·코인 현물·
 * 코인 선물)을 적게 받았고, 같은 창의 서버 사유 문장은 「체험 기준이 적용된
 * 상태입니다」 라고 말하고 있었다(§178 — 말과 동작이 어긋났다). 서버가 고쳐져
 * 이 세 칸의 자물쇠가 「모의」 꼬리표로 바뀐다 — fixture 는 운영 응답이라 함께 옮긴다.
 * ★실계좌 목록(`asset_classes`)·`mock_only` 는 0줄 그대로다 — live 칸은 여전히 0개.★
 */
import { describe, it, expect } from 'vitest';
import {
  assetAccess,
  hasMockOnlyAssets,
  hasUnknownGradeTier,
  mockOnlyAssetsNote,
  ASSET_ACCESS_BADGE,
} from './licenseAssetAccess';

const ALL = ['stock', 'us_stock', 'crypto', 'spot', 'futures'] as const;

/** 돈을 낸 회원 — 등급이 권한표에 없어 `mock_only=true` 로 떨어진 꼴. */
const PAID = {
  asset_classes: ['stock', 'crypto'],
  asset_classes_mock: ['stock', 'us_stock', 'crypto', 'spot', 'futures'],
  mock_only: true,
  unknown_grade: 'paid',
  unknown_grade_note:
    ' 결제 등급이 «paid» 로만 적혀 있어 등급별 권한을 찾지 못했습니다.',
};

/** 표에 있는 등급(무료체험) — `mock_only:false`. 이 조각이 건드리면 안 되는 쪽. */
const TRIAL = {
  asset_classes: ['stock', 'crypto'],
  asset_classes_mock: ['stock', 'us_stock', 'crypto', 'spot', 'futures'],
  mock_only: false,
};

describe('mock_only=true 인 회는 어느 자산군도 live 가 아니다', () => {
  it('실계좌 목록에 있던 것이 「모의」로 바뀐다 — 두 줄 위의 「실전 주문 불가」와 같은 말이 된다', () => {
    expect(assetAccess(PAID, 'stock')).toBe('mock-only');
    expect(assetAccess(PAID, 'crypto')).toBe('mock-only');
  });

  it('모의 목록에만 있는 셋도 「모의」다 — 엔진이 그 셋을 모의로 열어 준다', () => {
    // ★`ᵈʳᵛ-ᵘⁿᵍʳᵈᵐᶜᵏᵃᶜ` 전에는 셋 다 'locked' 였다★ 서버가 모의 목록을 체험
    //   기준으로 돌려주므로, `_check_license_limit` 도 같은 목록으로 통과시킨다.
    expect(assetAccess(PAID, 'us_stock')).toBe('mock-only');
    expect(assetAccess(PAID, 'spot')).toBe('mock-only');
    expect(assetAccess(PAID, 'futures')).toBe('mock-only');
  });

  it('실계좌·모의 둘 다 없는 것은 그대로 자물쇠다 — 엔진도 그렇게 막는다', () => {
    const narrow = { asset_classes: ['stock'], asset_classes_mock: ['stock'], mock_only: true };
    expect(assetAccess(narrow, 'us_stock')).toBe('locked');
    expect(assetAccess(narrow, 'futures')).toBe('locked');
  });

  it('★live 로 그려지는 칸이 0개다★ — 이것이 이 조각의 전부다', () => {
    expect(ALL.map((ac) => assetAccess(PAID, ac))).toEqual([
      'mock-only', 'mock-only', 'mock-only', 'mock-only', 'mock-only',
    ]);
    expect(ALL.filter((ac) => assetAccess(PAID, ac) === 'live')).toEqual([]);
  });

  it('「모의」 꼬리표가 켜지므로 설명 줄도 켜진다', () => {
    expect(hasMockOnlyAssets(PAID, ALL)).toBe(true);
    expect(ASSET_ACCESS_BADGE[assetAccess(PAID, 'stock')]).toBe('모의');
  });

  it('모의 목록에만 있는 것도 모의다(실계좌 목록이 비어도 같다)', () => {
    const onlyMock = { asset_classes: [], asset_classes_mock: ['spot'], mock_only: true };
    expect(assetAccess(onlyMock, 'spot')).toBe('mock-only');
    expect(assetAccess(onlyMock, 'stock')).toBe('locked');
  });
});

describe('★돈을 낸 고객에게 «등급을 올리셔야 합니다» 라고 말하지 않는다★', () => {
  it('등급이 권한표에 없는 회에는 둘째 문장이 사라진다', () => {
    const note = mockOnlyAssetsNote(PAID, ALL);
    expect(note).toBe('「모의」 표시가 붙은 자산군은 모의투자로 지금 바로 써 보실 수 있습니다.');
    expect(note).not.toContain('등급을 올리');
  });

  it('★사라진 것은 둘째 문장 하나뿐이다★ — 첫 문장은 글자 그대로 남는다', () => {
    expect(mockOnlyAssetsNote(PAID, ALL)).toContain('모의투자로 지금 바로 써 보실 수 있습니다');
  });

  it('올려 준다는 약속도, 파는 등급 이름도 0글자다(§178)', () => {
    const note = mockOnlyAssetsNote(PAID, ALL);
    for (const w of ['업그레이드', '올려', '상향', '즉시', '자동으로', '스타터', '골드', '결제']) {
      expect(note).not.toContain(w);
    }
  });

  it('같은 말을 두 번 하지 않는다 — 서버 사유 문장을 이 줄이 다시 적지 않는다', () => {
    expect(mockOnlyAssetsNote(PAID, ALL)).not.toContain('찾지 못했습니다');
  });
});

describe('★고객이 잃는 것이 0건이다 — 종전 갈래를 하나씩 못 박는다★', () => {
  it('표에 있는 등급(무료체험)은 글자 하나까지 종전과 같다', () => {
    expect(ALL.map((ac) => assetAccess(TRIAL, ac))).toEqual([
      'live', 'mock-only', 'live', 'mock-only', 'mock-only',
    ]);
    expect(mockOnlyAssetsNote(TRIAL, ALL)).toBe(
      '「모의」 표시가 붙은 자산군은 모의투자로 지금 바로 써 보실 수 있습니다. 실계좌 매매는 등급을 올리셔야 합니다.',
    );
  });

  it('낡은 백엔드(`mock_only` 칸 없음)는 종전 그대로다', () => {
    const old = { asset_classes: ['stock', 'crypto'], asset_classes_mock: ['stock', 'crypto', 'spot'] };
    expect(assetAccess(old, 'stock')).toBe('live');
    expect(assetAccess(old, 'spot')).toBe('mock-only');
    expect(mockOnlyAssetsNote(old, ALL)).toContain('실계좌 매매는 등급을 올리셔야 합니다.');
  });

  it('★불리언 `true` 일 때만 갈린다★ — 문자열·숫자·null 은 종전 그대로다(§178)', () => {
    for (const bad of ['true', 1, null, undefined, {}]) {
      const dto = { asset_classes: ['stock'], asset_classes_mock: ['stock'], mock_only: bad } as never;
      expect(assetAccess(dto, 'stock')).toBe('live');
    }
  });

  it('`mock_only:false` 는 종전 그대로다', () => {
    expect(assetAccess({ asset_classes: ['stock'], mock_only: false }, 'stock')).toBe('live');
  });
});

describe('hasUnknownGradeTier — 근거는 서버가 준 칸 하나뿐이다', () => {
  it('공백 아닌 문자열일 때만 참이다', () => {
    expect(hasUnknownGradeTier({ unknown_grade: 'paid' })).toBe(true);
    expect(hasUnknownGradeTier({ unknown_grade: '  paid  ' })).toBe(true);
  });

  it('없음·빈 문자열·공백·불리언·null 은 거짓이다 — 모르면 단정하지 않는다', () => {
    expect(hasUnknownGradeTier({})).toBe(false);
    expect(hasUnknownGradeTier({ unknown_grade: '' })).toBe(false);
    expect(hasUnknownGradeTier({ unknown_grade: '   ' })).toBe(false);
    expect(hasUnknownGradeTier({ unknown_grade: null })).toBe(false);
    expect(hasUnknownGradeTier({ unknown_grade: true } as never)).toBe(false);
    expect(hasUnknownGradeTier(null)).toBe(false);
    expect(hasUnknownGradeTier(undefined)).toBe(false);
  });

  it('★두 표를 섞지 않는다★ 주문 금액 한도표(`order_limits`)를 근거로 쓰지 않는다', () => {
    const orderOnly = { order_limits: { unknown_grade: 'paid' } } as never;
    expect(hasUnknownGradeTier(orderOnly)).toBe(false);
  });
});

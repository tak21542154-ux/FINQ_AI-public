/**
 * 「내 라이선스 › 허용 자산군」이 **가진 것을 없다고 말하지 않는지** 못질한다.
 *
 * 2026-09-16 에뮬레이터 실측 — 무료체험 계정으로 열었더니 해외주식·코인 현물·
 * 코인 선물에 자물쇠가 걸려 있었다. 그 셋은 모의투자에서 실제로 열려 있고
 * (`LICENSE_TIERS['trial']['asset_classes_mock']`), 홈페이지는 「무료체험
 * (모의투자)에서도 5개 자산군을 모두 사용해 보실 수 있습니다」라고 약속한다.
 */
import { describe, it, expect } from 'vitest';
import {
  assetAccess,
  hasMockOnlyAssets,
  mockOnlyAssetsNote,
  ASSET_ACCESS_BADGE,
} from './licenseAssetAccess';

/** 화면이 그리는 다섯 칸. */
const ALL = ['stock', 'us_stock', 'crypto', 'spot', 'futures'] as const;

/** 운영에서 실제로 받은 무료체험 한도(2026-09-16 `/api/account/license`). */
const TRIAL = {
  asset_classes: ['stock', 'crypto'],
  asset_classes_mock: ['stock', 'us_stock', 'crypto', 'spot', 'futures'],
};

/** 모의 확장이 없는 등급 — 백엔드가 같은 목록을 두 번 준다. */
const GOLD = {
  asset_classes: ['stock'],
  asset_classes_mock: ['stock'],
};

describe('무료체험 — ★모의에서 되는 것을 «잠김» 으로 그리지 않는다★', () => {
  it('실계좌로 되는 것은 live', () => {
    expect(assetAccess(TRIAL, 'stock')).toBe('live');
    expect(assetAccess(TRIAL, 'crypto')).toBe('live');
  });

  it('★고쳐진 그 자리★ 실계좌엔 없고 모의엔 있으면 mock-only', () => {
    expect(assetAccess(TRIAL, 'us_stock')).toBe('mock-only');
    expect(assetAccess(TRIAL, 'spot')).toBe('mock-only');
    expect(assetAccess(TRIAL, 'futures')).toBe('mock-only');
  });

  it('다섯 칸 어디에도 locked 가 없다 — 체험은 모의로 전부 써 볼 수 있다', () => {
    expect(ALL.map((ac) => assetAccess(TRIAL, ac))).toEqual([
      'live', 'mock-only', 'live', 'mock-only', 'mock-only',
    ]);
  });

  it('안내 한 줄이 켜진다', () => {
    expect(hasMockOnlyAssets(TRIAL, ALL)).toBe(true);
    expect(mockOnlyAssetsNote(TRIAL, ALL)).toContain('모의투자');
  });
});

describe('모의 확장이 없는 등급 — ★없는 말을 만들지 않는다★', () => {
  it('두 목록이 같으면 안 되는 것은 그냥 locked', () => {
    expect(assetAccess(GOLD, 'stock')).toBe('live');
    expect(assetAccess(GOLD, 'us_stock')).toBe('locked');
    expect(assetAccess(GOLD, 'futures')).toBe('locked');
  });

  it('「모의」가 하나도 없으면 안내 줄도 없다(빈 문자열)', () => {
    expect(hasMockOnlyAssets(GOLD, ALL)).toBe(false);
    expect(mockOnlyAssetsNote(GOLD, ALL)).toBe('');
  });
});

describe('★실계좌로 되는 것을 «모의에서만» 이라고 말하지 않는다★', () => {
  it('둘 다 들어 있으면 live 다 — mock-only 가 이기지 않는다', () => {
    const both = { asset_classes: ['futures'], asset_classes_mock: ['futures'] };
    expect(assetAccess(both, 'futures')).toBe('live');
  });

  it('모의 목록이 실계좌보다 «좁아도» 실계좌가 이긴다(있을 수 없는 꼴이지만 안전하게)', () => {
    const odd = { asset_classes: ['stock', 'crypto'], asset_classes_mock: ['stock'] };
    expect(assetAccess(odd, 'crypto')).toBe('live');
  });
});

describe('§178 — ★모르면 지어내지 않는다★ (낡은 백엔드)', () => {
  const OLD = { asset_classes: ['stock', 'crypto'] };   // asset_classes_mock 칸 자체가 없다

  it('모의 목록이 아예 없으면 종전 그대로 — 잠긴 것은 잠긴 것이다', () => {
    expect(assetAccess(OLD, 'stock')).toBe('live');
    expect(assetAccess(OLD, 'us_stock')).toBe('locked');
    expect(assetAccess(OLD, 'futures')).toBe('locked');
  });

  it('그때는 안내 줄도 안 그린다 — 「모의로 됩니다」를 지어내지 않는다', () => {
    expect(hasMockOnlyAssets(OLD, ALL)).toBe(false);
    expect(mockOnlyAssetsNote(OLD, ALL)).toBe('');
  });

  it('null 로 와도 같다', () => {
    const nulled = { asset_classes: ['stock'], asset_classes_mock: null };
    expect(assetAccess(nulled, 'futures')).toBe('locked');
    expect(mockOnlyAssetsNote(nulled, ALL)).toBe('');
  });

  it('배열이 아닌 것이 와도 터지지 않고 잠금으로 본다', () => {
    const junk = { asset_classes: 'stock' as any, asset_classes_mock: 42 as any };
    expect(assetAccess(junk, 'stock')).toBe('locked');
    expect(mockOnlyAssetsNote(junk, ALL)).toBe('');
  });

  it('한도 자체가 없으면(로딩 전) 전부 잠금 — 열렸다고 먼저 말하지 않는다', () => {
    expect(assetAccess(null, 'stock')).toBe('locked');
    expect(assetAccess(undefined, 'futures')).toBe('locked');
    expect(mockOnlyAssetsNote(null, ALL)).toBe('');
  });
});

describe('꼬리표 — ★잠김과 모의가 같은 글자면 고친 뜻이 없다★', () => {
  it('셋이 서로 다르다', () => {
    expect(ASSET_ACCESS_BADGE.live).toBe('');
    expect(ASSET_ACCESS_BADGE['mock-only']).toBe('모의');
    expect(ASSET_ACCESS_BADGE.locked).toBe('🔒');
    expect(new Set(Object.values(ASSET_ACCESS_BADGE)).size).toBe(3);
  });

  it('허용된 칸에는 아무 꼬리표도 안 붙는다', () => {
    expect(ASSET_ACCESS_BADGE[assetAccess(TRIAL, 'stock')]).toBe('');
  });
});

describe('이 시험이 실제로 무엇을 잡는지(변이 확인)', () => {
  it('모의 목록을 무시하는 옛 판정이면 세 칸이 locked 가 된다', () => {
    // 종전 코드와 똑같은 판정을 손으로 재현한다.
    const old = (ac: string) => (TRIAL.asset_classes.includes(ac) ? 'live' : 'locked');
    expect(ALL.map(old)).toEqual(['live', 'locked', 'live', 'locked', 'locked']);
    // 지금 판정은 그것과 달라야 한다 — 같아지면 되돌아간 것이다.
    expect(ALL.map((ac) => assetAccess(TRIAL, ac))).not.toEqual(ALL.map(old));
  });
});

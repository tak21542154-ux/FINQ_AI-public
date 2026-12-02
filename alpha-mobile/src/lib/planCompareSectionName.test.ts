import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LIVE_UPGRADE_UNKNOWN_TEXT, PLAN_COMPARE_SECTION_NAME } from './planCompare';

/**
 * ᵈʳᵛ-o¹ᵃ — ★실계좌 안내가 두 기기에 한 벌로 나가면서 «폰의 이름» 만 적었다★
 *
 * 폰에는 「🏆 등급 비교」가 실재하지만 PC 에는 없다. 게다가 이 갈래는 **표가 답을
 * 못 주는 회**(표를 못 읽었거나 「실전 매매」 줄이 없다)라 표를 가리켜도 소용이 없다.
 * 그래서 두 기기 모두 표를 안 가리키고 각자 실재하는 문의 통로를 적는다.
 */
const ROOT = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf-8');

function code(raw: string): string {
  return raw
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
}

describe('ᵈʳᵛ-o¹ᵃ — 실계좌 안내는 표를 가리키지 않는다', () => {
  it('안내가 표 이름을 가리키지 않는다', () => {
    expect(LIVE_UPGRADE_UNKNOWN_TEXT).not.toContain('등급 비교');
    expect(LIVE_UPGRADE_UNKNOWN_TEXT).not.toContain('아래');
  });

  it('폰에 실재하는 문의 통로를 적는다', () => {
    expect(LIVE_UPGRADE_UNKNOWN_TEXT).toContain('고객 지원');
    const settings = code(read('app/settings.tsx'));
    expect(settings).toContain('고객 지원');
  });

  it('★전제★ 폰 표의 머리글은 이 상수 한 벌로 그린다', () => {
    const screen = code(read('app/my-license.tsx'));
    expect(screen).toContain('PLAN_COMPARE_SECTION_NAME');
    expect(screen).not.toContain('🏆 등급 비교');
    expect(PLAN_COMPARE_SECTION_NAME).toBe('🏆 등급 비교');
  });
});

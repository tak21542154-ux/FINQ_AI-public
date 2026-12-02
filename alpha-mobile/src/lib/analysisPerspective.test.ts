import { describe, expect, it } from 'vitest';
import { PERSPECTIVE_OPTIONS, perspectiveParam } from './analysisPerspective';

/**
 * 분석 관점(렌즈) 목록 — 모달 선택칸의 재료. PC `alpha-desktop/src/lib/analysisPerspective.test.ts`
 * 와 같은 잣대(id 8개가 백엔드 PERSPECTIVES 와 짝)를 폰 쪽에도 그대로 댄다.
 */
describe('analysisPerspective — 관점(렌즈) 목록', () => {
  it('백엔드 PERSPECTIVES 와 같은 id 8개를 싣는다', () => {
    expect(PERSPECTIVE_OPTIONS.map((o) => o.id)).toEqual([
      'buffett', 'lynch', 'munger', 'livermore', 'soros', 'bogle', 'graham', 'marks',
    ]);
  });

  it('라벨은 「이름 · 테마」 꼴이고 서로 겹치지 않는다', () => {
    const labels = PERSPECTIVE_OPTIONS.map((o) => o.label);
    for (const l of labels) {
      expect(l).toContain(' · ');
      expect(l.trim()).toBe(l);
    }
    expect(new Set(labels).size).toBe(labels.length);
  });

  it("빈값은 싣지 않는다 — '' 는 기본 종합분석이다", () => {
    expect(perspectiveParam('')).toBeUndefined();
    expect(perspectiveParam('   ')).toBeUndefined();
    expect(perspectiveParam('buffett')).toBe('buffett');
  });
});

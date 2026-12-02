import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * ★배선이 조용히 빠지는 것을 여기서 깨뜨린다★
 * `app/(tabs)/scheduled.tsx` 는 vitest 대상이 아니고(렌더 테스트가 없다) 폰은
 * `expo export` 를 안 돌려 번들 문자열 대조도 못 한다. 순수 함수만 재면
 * `scheduledFailAtLabel` 이 화면에서 **한 번도 안 불려도** 전부 초록이다 —
 * 그게 이 조각이 고치려는 바로 그 꼴(만들어 두고 안 부르는 것)이다.
 * 그래서 소스를 읽어 일시정지 카드 블록에 배선이 있는지 센다. 블록을 못 가르면
 * «통과» 로 넘기지 않고 **던진다** — 못 잰 것을 잰 척하지 않는다(§178).
 */
const SCREEN = resolve(__dirname, '../../app/(tabs)/scheduled.tsx');

function pauseBlock(): string {
  if (!existsSync(SCREEN)) throw new Error(`화면 소스를 못 찾았다: ${SCREEN}`);
  const src = readFileSync(SCREEN, 'utf8');
  const start = src.indexOf('{pausedView.paused && (');
  if (start < 0) throw new Error('일시정지 카드 블록(`{pausedView.paused && (`)을 못 찾았다');
  const end = src.indexOf('{/* 액션 */}', start);
  if (end < 0) throw new Error('일시정지 블록의 끝(`{/* 액션 */}`)을 못 찾았다');
  return src.slice(start, end);
}

describe('일시정지 카드가 마지막 실패 사유·거절 시각을 실제로 그린다', () => {
  it('⛔ 연속실패로 죽은 전략을 ⏸ 와 갈라 적는다', () => {
    const b = pauseBlock();
    expect(b).toContain("pausedView.cause === 'circuit_breaker'");
    expect(b).toContain('⛔ 긴급정지(연속실패)');
  });

  it('서버가 준 `last_fail_reason` 을 그린다', () => {
    expect(pauseBlock()).toContain('s.last_fail_reason');
  });

  it('거절 시각을 `scheduledFailAtLabel` 로 KST 로 되돌려 적는다', () => {
    const b = pauseBlock();
    expect(b).toContain('scheduledFailAtLabel(s.last_fail_at)');
    expect(b).toContain('거절)');
  });

  it('★서버가 안 준 것은 안 적는다★ 사유·시각 둘 다 있을 때만 그린다 (§178)', () => {
    const b = pauseBlock();
    expect(b).toContain('!!s.last_fail_reason');
    expect(b).toContain('!!scheduledFailAtLabel(s.last_fail_at)');
  });

  it('화면이 그 함수를 실제로 들여온다', () => {
    const src = readFileSync(SCREEN, 'utf8');
    expect(src).toContain("import { scheduledFailAtLabel } from '../../src/lib/scheduledFailAt'");
  });
});

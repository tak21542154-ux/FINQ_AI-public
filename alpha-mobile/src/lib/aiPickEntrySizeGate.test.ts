import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scheduledEntrySizeError } from './scheduledEntrySize';

/**
 * ★「AI 포착」 간편등록의 ‹진입 금액› 칸이 ⟪등록조차 안 되는 값⟫ 을 누르기 전에 막는다★
 * (조각 `ᵈʳᵛ-ᵃⁱᵖᵏˢᶻⁿᵃⁿ`)
 *
 * ★왜 이 시험이 있나(2026-10-16 · 소스·실행으로 셌다 · 추측 0건)★
 * 종전 이 창의 앞문은 `!entrySize || Number(entrySize) <= 0` 한 줄이라
 * ⟪숫자로 안 읽히는 값⟫ 이 그냥 지나갔다 — `Number('2..5')` 는 `NaN` 이고
 * `NaN <= 0` 은 ★false★ 다. `JSON.stringify` 가 그 `NaN` 을 `null` 로 싣고
 * (`src/api/client.ts`) 서버 `ScheduledStrategyCreate.entry_size_value: float` 는
 * 기본값이 0개라 ★422★ 로 떨어진다 — `.venv` 로 돌려 `float_type`
 * (`Input should be a valid number`)을 확인했다.
 *
 * 재는 것은 셋이다 ::
 *   ⑴ 한 벌이 이 창이 싣는 두 자산군·금액 단위에서 ⟪막아야 할 것⟫ 을 막는가.
 *   ⑵ ⟪제대로 넣은 고객⟫ 의 화면이 0픽셀인가(기본값 100,000원은 그대로 지나가야 한다).
 *   ⑶ ★화면이 그 한 벌을 실제로 부르는가★ — 배선이 빠지면 순수함수만 초록이고
 *      고객 화면은 한 픽셀도 안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다.
 *      소스를 못 찾으면 «통과» 로 넘기지 않고 던진다(§178).
 */

const SCREEN = 'app/ai-picks.tsx';

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

/** 이 창이 실제로 싣는 조합 — `submitRegister` 의 `entry_size_type: 'krw'` 그대로. */
const gate = (raw: string, ac: 'stock' | 'crypto') => scheduledEntrySizeError('krw', raw, ac);

describe('AI 포착 간편등록 ‹진입 금액› — 422 로 떨어질 값을 누르기 전에 막는다', () => {
  it('★숫자로 안 읽히는 값★ 은 막는다 — 종전 한 줄이 통과시킨 바로 그 값들이다', () => {
    // 종전 문(`Number(v) <= 0`)이 전부 false 를 돌려 통과시켰다.
    for (const bad of ['2..5', '.', '-', '10만', '100,000', '1e', ' . ']) {
      expect(Number(bad) <= 0, `종전 한 줄은 ${bad} 를 통과시켰다`).toBe(false);
      expect(gate(bad, 'stock'), `${bad} 가 막히지 않았다`).toBeTruthy();
    }
  });

  it('빈칸·0 은 ★종전과 같은 사유 한 마디★ 를 돌려준다 — 화면이 종전 문장을 그대로 쓴다', () => {
    expect(gate('', 'stock')).toBe('사이즈 입력');
    expect(gate('   ', 'stock')).toBe('사이즈 입력');
    expect(gate('0', 'stock')).toBe('사이즈 입력');
  });

  it('음수는 사유를 적는다 — 서버 400 을 누른 뒤에야 듣지 않는다', () => {
    expect(gate('-100000', 'stock')).toMatch(/0보다 커야/);
  });

  it('★코인은 거래소 최소 주문금액 5,000원까지 함께 본다★ — 서버 등록 라우트에 그 그물이 0줄이다', () => {
    const note = gate('3000', 'crypto');
    expect(note).toMatch(/5,000원/);
    expect(note).toMatch(/거부/);
    // 국내주식은 그 규정이 없어 ★0픽셀★ 이다 — 지어낸 문턱으로 막지 않는다(§178).
    expect(gate('3000', 'stock')).toBeNull();
  });

  it('★제대로 넣은 고객은 0픽셀★ — 이 창의 기본값(100,000원)은 두 자산군 다 지나간다', () => {
    expect(gate('100000', 'stock')).toBeNull();
    expect(gate('100000', 'crypto')).toBeNull();
  });
});

describe('배선 — 화면이 그 한 벌을 실제로 부른다', () => {
  const screen = src(SCREEN);

  it('한 벌을 import 한다', () => {
    expect(screen).toMatch(/import \{ scheduledEntrySizeError \} from '\.\.\/src\/lib\/scheduledEntrySize'/);
  });

  it("제출 경로가 ⟪싣는 그 단위⟫ 로 부른다 — `'krw'` 와 그 회의 자산군", () => {
    expect(screen).toContain("scheduledEntrySizeError('krw', entrySize, ac)");
    // 요청 본문이 그 단위를 싣는다는 것도 같은 소스에서 센다 — 갈라지면 거짓말이 된다.
    expect(screen).toContain("entry_size_type: 'krw'");
  });

  /* ★머리말이 아니라 ⟪살아 있는 문⟫ 을 센다★ 바로 위 import 머리말은 종전 한 줄을
     ⟪왜 못 막았나⟫ 를 적으려고 그 글자를 그대로 인용한다 — 그것까지 금지하면 근거가
     지워진다. 그래서 `if (` 가 붙은 ⟪실제로 도는 꼴⟫ 만 없음을 센다. */
  it('★종전 NaN 맹점 문이 살아 있지 않다★', () => {
    expect(screen).not.toMatch(/if \(!entrySize \|\| Number\(entrySize\) <= 0\)/);
  });

  it('빈칸 갈래는 ⟪종전 그 문장⟫ 을 그대로 쓴다(0글자 바뀜)', () => {
    expect(screen).toContain("'진입 금액을 올바르게 입력하세요.'");
  });
});

/**
 * ★조각 `ᵈʳᵛ-ᵖʰⁿˢᵛᶠᵃⁱˡ` — 폰 「시스템」 탭 [적용] 이 ⟪써지지 않은 회에도 성공을 띄웠다⟫★
 *
 * 재는 것은 넷이다 ::
 *   ⑴ `saveSystemSettings` 가 ★썼는가를 돌려주는가★ — 종전 `Promise<void>` 로는
 *      부르는 자리가 알 길이 0곳이었다(그리고 여전히 던지지 않아야 한다).
 *   ⑵ 실패 알림이 ⟪지금 참인 것⟫ 만 말하는가 — 못 저장했다 · 값은 아직 화면에 있다 ·
 *      나가면 사라진다 · 되돌릴 길. ★사유를 추측하지 않는다★(§178).
 *   ⑶ 성공 알림의 ⟪유일한 약속⟫ 이 실패 알림에 ★한 글자도 섞이지 않는가★.
 *   ⑷ ★화면이 그것을 실제로 쓰는가★ — 배선이 빠지면 고객 화면은 한 픽셀도 안 바뀐다.
 *      폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면 «통과» 로
 *      넘기지 않고 던진다(§178).
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const store = new Map<string, string>();
let failWrite = false;

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: async (k: string, v: string) => {
      if (failWrite) throw new Error('database or disk is full');
      store.set(k, v);
    },
  },
}));

import { DEFAULT_SETTINGS, loadSystemSettings, saveSystemSettings } from '../store/settings';
import { systemApplyResultText, systemApplySaveFailedText } from './systemFormScope';

const SCREEN = 'app/(tabs)/system.tsx';

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

beforeEach(() => {
  store.clear();
  failWrite = false;
});

describe('⑴ 저장은 ⟪썼는가⟫ 를 돌려준다', () => {
  it('써졌으면 true — 그리고 정말 들어가 있다', async () => {
    const s = { ...DEFAULT_SETTINGS, totalCap: '1000000' };
    expect(await saveSystemSettings(s)).toBe(true);
    expect((await loadSystemSettings()).totalCap).toBe('1000000');
  });

  it('★쓰기가 넘어지면 false★ — 종전에는 삼키고 정상 종료했다', async () => {
    failWrite = true;
    expect(await saveSystemSettings({ ...DEFAULT_SETTINGS, totalCap: '7' })).toBe(false);
  });

  it('넘어져도 던지지 않는다 — [적용] 이 빨간 화면으로 죽으면 더 나쁘다', async () => {
    failWrite = true;
    await expect(saveSystemSettings(DEFAULT_SETTINGS)).resolves.toBe(false);
  });

  it('★못 썼으면 저장소가 종전 값 그대로다★ 반쯤 쓰인 한 벌이 남지 않는다', async () => {
    await saveSystemSettings({ ...DEFAULT_SETTINGS, totalCap: '100' });
    failWrite = true;
    await saveSystemSettings({ ...DEFAULT_SETTINGS, totalCap: '999' });
    expect((await loadSystemSettings()).totalCap).toBe('100');
  });
});

describe('⑵ 실패 알림은 지금 참인 것만 말한다', () => {
  const f = systemApplySaveFailedText();

  it('저장하지 못했다고 말한다', () => {
    expect(f.title).toContain('저장하지 못');
  });

  it('★값이 아직 화면에 있다고 말한다★ — 화면은 지우지 않는다', () => {
    expect(f.message).toContain('이 화면에');
  });

  it('★나가면 사라진다고 말한다★ 이것을 안 말하면 고객이 그냥 나간다', () => {
    expect(f.message).toContain('사라집니다');
  });

  it('되돌릴 길을 적는다 — 「적용」 을 다시 누르라고', () => {
    expect(f.message).toContain('적용');
  });

  it('★사유를 단정하지 않는다★ 화면은 저장소가 왜 거절했는지 모른다(§178)', () => {
    for (const word of ['오류 코드', 'SQLite', 'SQLITE_FULL', '알 수 없는 오류']) {
      expect(f.message).not.toContain(word);
    }
  });
});

describe('⑶ 실패 알림에 성공의 약속이 섞이지 않는다', () => {
  const ok = systemApplyResultText();
  const f = systemApplySaveFailedText();

  it('성공 알림은 종전 그대로다 — 이 조각이 그 문구를 바꾸지 않았다', () => {
    expect(ok.message).toContain('그대로 남아 있습니다');
    expect(ok.message).toContain('매매 엔진');
  });

  it('★실패 알림에 「남아 있습니다」 가 0건★ — 그 한 마디가 거짓이던 자리다', () => {
    expect(f.message).not.toContain('남아 있습니다');
    expect(f.title).not.toContain('저장했습니다');
  });

  it('두 알림의 제목이 서로 다르다 — 고객이 한눈에 가린다', () => {
    expect(f.title).not.toBe(ok.title);
  });
});

describe('⑷ 화면이 실제로 그 결과를 본다', () => {
  const code = src(SCREEN);

  it('★[적용] 이 돌려받은 값을 받는다★', () => {
    expect(code).toMatch(/const\s+saved\s*=\s*await\s+saveSystemSettings\(/);
  });

  it('★못 썼으면 거기서 멈춘다★ — 성공 알림이 그 뒤에 서 있다', () => {
    const fail = code.indexOf('systemApplySaveFailedText()');
    const ret = code.indexOf('return;', fail);
    const ok = code.indexOf('systemApplyResultText()');
    expect(fail).toBeGreaterThan(0);
    expect(ret).toBeGreaterThan(fail);
    expect(ok).toBeGreaterThan(ret);
    expect(code).toContain('if (!saved)');
  });

  it('실패 알림을 띄우는 자리가 그 한 벌을 쓴다 — 문구를 화면에 다시 적지 않는다', () => {
    // ★`import` 줄로 통과하지 않는다★ 부르는 자리(`()` 가 붙은 꼴)를 센다.
    expect(code).toContain('systemApplySaveFailedText()');
    expect(code).toMatch(/Alert\.alert\(failed\.title,\s*failed\.message/);
    expect(code).not.toContain('저장하지 못했습니다');
  });

  it('★실패 알림에는 「예약 매매로 가기」 를 붙이지 않는다★ 지금 할 일은 값을 지키는 것이다', () => {
    const fail = code.indexOf('const failed = systemApplySaveFailedText()');
    expect(fail).toBeGreaterThan(0);
    const ret = code.indexOf('return;', fail);
    expect(ret).toBeGreaterThan(fail);
    expect(code.slice(fail, ret)).not.toContain('REAL_STRATEGY_ROUTE');
  });

  it('★적던 값을 화면에서까지 지우지 않는다★ 섞인 열 벌은 그대로 둔다', () => {
    const save = code.indexOf('const saved = await saveSystemSettings(');
    const fail = code.indexOf('if (!saved)');
    expect(code.slice(save, fail)).toContain('setRoundsDraft(rounds)');
  });
});

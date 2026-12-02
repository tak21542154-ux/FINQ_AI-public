/**
 * ★조각 `ᵈʳᵛ-ᵖʰⁿˡᵈᶠᵃⁱˡ` — 폰 「시스템」 탭이 ⟪저장해 둔 값을 못 읽은 회⟫ 에 빈 폼을
 * 열고, 그 위에 [적용] 이 ★아직 남아 있을 수 있는 열 벌을 덮어 지웠다★★
 *
 * 재는 것은 넷이다 ::
 *   ⑴ 읽기가 ★⟪못 읽었다⟫ 를 돌려주는가★ — 그리고 ⟪아직 안 적었다⟫ 를 그것과
 *      섞지 않는가(처음 열어 본 고객은 잃을 값이 0건이다).
 *   ⑵ 띠가 ⟪지금 참인 것⟫ 만 말하는가 — 못 읽었다 · 화면 값은 저장본이 아니다 ·
 *      지금 저장하면 덮인다 · 되돌릴 길. ★사유를 추측하지 않는다★(§178).
 *   ⑶ 덮어쓰기 확인이 ★무엇을 잃는지★ 말하고 기본이 ⟪취소⟫ 인가.
 *   ⑷ ★화면이 실제로 그것을 쓰는가★ — 배선이 빠지면 고객 화면은 한 픽셀도 안 바뀐다.
 *      폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면 «통과» 로
 *      넘기지 않고 던진다(§178).
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const store = new Map<string, string>();
let failRead = false;

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (k: string) => {
      if (failRead) throw new Error('database disk image is malformed');
      return store.has(k) ? store.get(k)! : null;
    },
    setItem: async (k: string, v: string) => { store.set(k, v); },
  },
}));

import {
  DEFAULT_SETTINGS, loadSystemSettings, loadSystemSettingsResult, saveSystemSettings,
} from '../store/settings';
import {
  SYSTEM_LOAD_FAILED_TITLE, SYSTEM_LOAD_FAILED_BODY,
  systemLoadFailedApplyConfirmText,
} from './systemLoadFailGuard';

const SCREEN = 'app/(tabs)/system.tsx';
const KEY = 'alpha_system_settings_v1';

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

beforeEach(() => {
  store.clear();
  failRead = false;
});

describe('⑴ 읽기는 ⟪못 읽었다⟫ 를 돌려준다', () => {
  it('★아무것도 저장 안 된 고객은 실패가 아니다★ 잃을 값이 0건이다', async () => {
    const r = await loadSystemSettingsResult();
    expect(r.readFailed).toBe(false);
    expect(r.settings.totalCap).toBe(DEFAULT_SETTINGS.totalCap);
  });

  it('읽히면 false — 적어 둔 값이 그대로 온다', async () => {
    await saveSystemSettings({ ...DEFAULT_SETTINGS, totalCap: '1000000' });
    const r = await loadSystemSettingsResult();
    expect(r.readFailed).toBe(false);
    expect(r.settings.totalCap).toBe('1000000');
  });

  it('★저장소가 거절하면 true★ — 종전에는 기본값만 돌려주고 삼켰다', async () => {
    await saveSystemSettings({ ...DEFAULT_SETTINGS, totalCap: '1000000' });
    failRead = true;
    const r = await loadSystemSettingsResult();
    expect(r.readFailed).toBe(true);
    expect(r.settings.totalCap).toBe('');
  });

  it('★깨진 글자도 true★ — `JSON.parse` 가 던지는 갈래', async () => {
    store.set(KEY, '{"totalCap":"100');
    expect((await loadSystemSettingsResult()).readFailed).toBe(true);
  });

  it('★해석은 됐는데 객체가 아니면 true★ — 그 꼴을 폼에 펼치면 쓰레기 칸이 생긴다', async () => {
    for (const raw of ['null', '"abc"', '[1,2]', '7']) {
      store.set(KEY, raw);
      expect((await loadSystemSettingsResult()).readFailed).toBe(true);
    }
  });

  it('던지지 않는다 — 폼이 빨간 화면으로 죽으면 더 나쁘다', async () => {
    failRead = true;
    await expect(loadSystemSettingsResult()).resolves.toBeTruthy();
  });

  it('★종전 자리는 종전대로 돈다★ 읽기전용 호출자(`ai-picks`)를 깨지 않는다', async () => {
    failRead = true;
    expect(await loadSystemSettings()).toEqual(DEFAULT_SETTINGS);
  });
});

describe('⑵ 띠는 지금 참인 것만 말한다', () => {
  it('못 읽었다고 말한다', () => {
    expect(SYSTEM_LOAD_FAILED_TITLE).toContain('읽지 못');
  });

  it('★화면 값이 저장본이 아니라고 말한다★ — 이것이 「0개」 가 거짓이던 자리다', () => {
    expect(SYSTEM_LOAD_FAILED_BODY).toContain('기본값');
  });

  it('★남아 있을 수 있다고 말한다★ 「없습니다」 라고 단정하지 않는다', () => {
    expect(SYSTEM_LOAD_FAILED_BODY).toContain('남아 있을 수 있');
    expect(SYSTEM_LOAD_FAILED_BODY).not.toContain('없습니다');
  });

  it('★지금 저장하면 덮인다고 말한다★ 이것을 안 말하면 고객이 그대로 누른다', () => {
    expect(SYSTEM_LOAD_FAILED_BODY).toContain('덮어');
  });

  it('되돌릴 길을 적는다 — 앱을 닫고 다시 열기', () => {
    expect(SYSTEM_LOAD_FAILED_BODY).toContain('다시 열');
  });

  it('★사유를 단정하지 않는다★ 화면은 저장소가 왜 거절했는지 모른다(§178)', () => {
    for (const w of ['SQLite', 'malformed', '오류 코드', '저장공간이 부족']) {
      expect(SYSTEM_LOAD_FAILED_BODY).not.toContain(w);
    }
  });
});

describe('⑶ 덮어쓰기 확인', () => {
  const c = systemLoadFailedApplyConfirmText();

  it('★무엇을 잃는지 말한다★ 되돌릴 수 없다는 것까지', () => {
    expect(c.message).toContain('덮');
    expect(c.message).toContain('되돌릴 수 없');
  });

  it('고를 두 길의 이름이 서로 다르고, 취소가 있다', () => {
    expect(c.confirm).not.toBe(c.cancel);
    expect(c.cancel).toContain('취소');
  });

  it('★막지 않는다★ 저장으로 가는 길이 남아 있다', () => {
    expect(c.confirm).toContain('저장');
  });
});

describe('⑷ 화면이 실제로 그것을 쓴다', () => {
  const code = src(SCREEN);

  it('★읽기 결과를 보는 자리로 바꿨다★ — 종전 `loadSystemSettings()` 는 못 읽음을 안 말한다', () => {
    expect(code).toContain('loadSystemSettingsResult()');
    expect(code).toContain('readFailed');
  });

  it('못 읽었음을 화면이 기억한다', () => {
    expect(code).toContain('setLoadFailed(readFailed)');
  });

  it('★읽힌 회에는 0픽셀이다★ 띠가 `loadFailed` 에만 선다', () => {
    expect(code).toContain('{loadFailed && (');
    expect(code).toContain('SYSTEM_LOAD_FAILED_TITLE');
    expect(code).toContain('SYSTEM_LOAD_FAILED_BODY');
  });

  it('★[적용] 이 못 읽은 회에 한 번 더 묻는다★ — 그냥 덮지 않는다', () => {
    expect(code).toContain('if (loadFailed) {');
    expect(code).toContain('systemLoadFailedApplyConfirmText()');
  });

  it('★묻고 나서야 쓴다★ 확인 단추가 같은 저장 길을 부른다', () => {
    expect(code).toContain('writeSettings');
  });

  it('★써졌으면 띠를 걷는다★ 덮을 값이 더는 없다', () => {
    expect(code).toContain('setLoadFailed(false)');
  });

  it('★문구를 화면에 다시 적지 않았다★ 한 벌에서만 온다(§178)', () => {
    expect(code).not.toContain('저장해 두신 값을 읽지 못했습니다');
  });

  it('★실자금 주문 경로 0줄★ 이 조각은 저장소만 만진다', () => {
    expect(code).not.toContain('_LIVE_ORDER_ENABLED');
  });
});

import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve, join, extname, sep } from 'node:path';
import {
  mobileAlertSoundNote,
  MOBILE_ALERT_SOUND_CHANNEL_PATH,
  MOBILE_ALERT_SOUND_CHANNEL_ROUTE,
} from './mobileAlertSoundNote';
import { DEFAULT_SETTINGS } from '../store/settings';

/**
 * ★조각 `ᵈʳᵛ-ᵐᵒᵇᵃˡʳᵗˢⁿᵈ` — 폰 「기본 설정 › 알림설정 [소리]」 가 ⟪켜진 채⟫ 서 있는데
 *   이 앱에는 소리를 내는 자리가 0곳이었다★
 *
 * 재는 것은 넷이다 ::
 *   ⑴ 켠 고객에게만 말하는가(끈 고객·모르는 회에는 0픽셀).
 *   ⑵ ★근거를 소스로 다시 센다★ — 기본값이 켜짐인가 · 이 값을 읽는 자리가 토글 밖에
 *      0곳인가 · ⟪소리⟫ 자체가 폰 전체에 0건인가. 이 셋 중 하나라도 바뀌면(소리가
 *      생기면·값이 읽히기 시작하면) 이 시험이 ★먼저 빨개져★ 문장을 고치게 만든다.
 *   ⑶ ★없는 길을 가리키지 않는가★ — 안내가 가리키는 화면과 그 문이 둘 다 있는가.
 *   ⑷ ★화면이 그 판정을 실제로 부르는가★ — 배선이 빠지면 고객 화면은 0픽셀이다.
 *      폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면 «통과» 로
 *      넘기지 않고 던진다(§178).
 */

const SCREEN = 'app/(tabs)/system.tsx';
const STORE = 'src/store/settings.ts';
// ★2026-10-11 — PC·서버 동기화가 생기며 세 번째 자리가 늘었다★ 소리를 내는
//   자리가 생긴 게 아니라, `alertMode` 를 서버 공통 이름(`alarmSound`)으로
//   옮겨 적는 자리가 하나 더 생겼을 뿐이다 — 이 칸의 핵심 사실(소리를 내는
//   코드가 0곳)은 그대로다. 파일을 하나 더 세는 것으로 이 시험의 "다시 세어
//   확인" 역할은 유지한다.
const SYNC = 'src/lib/settingsSync.ts';
const CHANNELS_SCREEN = 'app/alert-channels.tsx';
const HOME_SCREEN = 'app/(tabs)/index.tsx';
const ROOT = resolve(__dirname, '../..');

function src(rel: string): string {
  const p = resolve(ROOT, rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

/** `app/`·`src/` 아래 폰 소스 전부(node_modules·빌드 산출물 제외). */
function walk(rel: string, exts: string[]): string[] {
  const out: string[] = [];
  const base = resolve(ROOT, rel);
  if (!existsSync(base)) throw new Error(`폴더를 못 찾았다: ${base}`);
  const stack = [base];
  while (stack.length) {
    const dir = stack.pop()!;
    for (const name of readdirSync(dir)) {
      if (name === 'node_modules' || name.startsWith('.')) continue;
      const p = join(dir, name);
      if (statSync(p).isDirectory()) stack.push(p);
      else if (exts.includes(extname(p))) out.push(p);
    }
  }
  return out;
}

describe('⑴ 켠 고객에게만 말한다', () => {
  it('켜져 있으면 ⟪무엇이 실제로 일어나는가⟫ 와 ⟪갈 곳⟫ 을 준다', () => {
    const n = mobileAlertSoundNote({ alertMode: true });
    expect(n).not.toBeNull();
    expect(n!.body).toContain('소리를 내는 자리가 0곳');
    // 「화면을 보고 있지 않을 때」가 이 거짓말이 아픈 자리다 — 그 말이 빠지면 안 된다.
    expect(n!.body).toContain('화면을 보고 있지 않을 때');
    expect(n!.cta).toContain(MOBILE_ALERT_SOUND_CHANNEL_PATH);
  });

  it('★끈 고객에게는 0픽셀이다★ — 조용한 앱이 맞는 사실이다', () => {
    expect(mobileAlertSoundNote({ alertMode: false })).toBeNull();
  });

  it('모르는 회(`undefined`·`null`)에도 한 글자도 말하지 않는다', () => {
    expect(mobileAlertSoundNote({})).toBeNull();
    expect(mobileAlertSoundNote({ alertMode: null })).toBeNull();
  });

  it('★거짓을 보태지 않는다★ — 서버가 쓴다고도, 소리가 곧 생긴다고도 말하지 않는다', () => {
    const n = mobileAlertSoundNote({ alertMode: true })!;
    const all = `${n.body} ${n.cta}`;
    expect(all).not.toContain('서버');
    expect(all).not.toContain('곧');
    expect(all).not.toContain('예정');
  });
});

describe('⑵ 근거를 소스로 다시 센다 — 사실이 바뀌면 이 시험이 먼저 빨개진다', () => {
  it('저장소 기본값이 ★켜짐★ 이다 — 그래서 안 고친 고객 전원이 이 줄을 본다', () => {
    expect(DEFAULT_SETTINGS.alertMode).toBe(true);
    expect(mobileAlertSoundNote({ alertMode: DEFAULT_SETTINGS.alertMode })).not.toBeNull();
  });

  it('★`alertMode` 를 읽는 자리가 토글 밖에 0곳이다★ — 화면·저장소 두 파일뿐이다', () => {
    const hits = walk('app', ['.tsx', '.ts'])
      .concat(walk('src', ['.tsx', '.ts']))
      .filter((p) => !p.endsWith('mobileAlertSoundNote.ts'))
      .filter((p) => !p.endsWith('mobileAlertSoundNote.test.ts'))
      .filter((p) => !p.endsWith('settingsSync.test.ts'))
      .filter((p) => /alertMode|alert_mode/.test(readFileSync(p, 'utf8')));
    const rel = hits.map((p) => p.slice(ROOT.length + 1).split(sep).join('/')).sort();
    expect(rel).toEqual([SCREEN, STORE, SYNC].sort());
  });

  it('★⟪소리⟫ 자체가 폰 전체에 0건이다★ — 토글의 병이 아니라 기능이 없는 것이다', () => {
    const 소리 = /expo-av|expo-audio|Audio\.Sound|playAsync|new Audio\(|Vibration|expo-haptics|Haptics\./;
    const code = walk('app', ['.tsx', '.ts'])
      .concat(walk('src', ['.tsx', '.ts']))
      .filter((p) => !p.endsWith('mobileAlertSoundNote.ts'))
      .filter((p) => !p.endsWith('mobileAlertSoundNote.test.ts'))
      .filter((p) => 소리.test(readFileSync(p, 'utf8')));
    expect(code).toEqual([]);
    // 울릴 에셋도 0개다(소리를 넣는 회에는 둘 다 같이 생긴다).
    const assets = walk('assets', ['.mp3', '.wav', '.ogg', '.m4a']);
    expect(assets).toEqual([]);
  });
});

describe('⑶ 없는 길을 가리키지 않는다', () => {
  it('가리키는 화면이 실제로 있고 ⟪그 화면 이름 그대로⟫ 다', () => {
    expect(src(CHANNELS_SCREEN)).toContain("title: '알림 채널 관리'");
    expect(MOBILE_ALERT_SOUND_CHANNEL_PATH).toContain('알림 채널 연결');
  });

  it('고객이 거기로 들어가는 문이 홈 탭에 실제로 있다', () => {
    expect(src(HOME_SCREEN)).toContain('label="알림 채널 연결"');
    expect(src(HOME_SCREEN)).toContain("router.push('/alert-channels' as any)");
  });

  it('손잡이가 ★그 라우트로★ 간다', () => {
    expect(MOBILE_ALERT_SOUND_CHANNEL_ROUTE).toBe('/alert-channels');
  });
});

describe('⑷ 화면이 그 판정을 실제로 부른다', () => {
  const code = src(SCREEN);

  it('한 벌을 들여와 `alertMode` 로 묻는다', () => {
    expect(code).toContain("from '../../src/lib/mobileAlertSoundNote'");
    expect(code).toContain('mobileAlertSoundNote({ alertMode })');
  });

  it('★말이 없으면 0픽셀이다★ — 빈 상자를 그리지 않는다', () => {
    expect(code).toContain('if (!soundNote) return null;');
  });

  it('본문과 손잡이를 둘 다 그리고, 손잡이가 그 라우트로 간다', () => {
    expect(code).toContain('{soundNote.body}');
    expect(code).toContain('{soundNote.cta}');
    expect(code).toContain('router.push(MOBILE_ALERT_SOUND_CHANNEL_ROUTE as any)');
  });

  it('★토글은 한 글자도 안 건드렸다★ — 고객이 고른 값을 버리지 않는다', () => {
    expect(code).toContain('onPress={() => setAlertMode(!alertMode)}');
    expect(code).toContain('strategyMode, aiMode, recommendLimit, alertMode,');
  });

  it('★맨 `lineHeight` 를 안 적는다★ — 네 배율 다 여러 줄인 글이다', () => {
    const sheet = code.slice(code.indexOf('StyleSheet.create('));
    expect(sheet).toContain('soundNoteBody: {');
    expect((sheet.match(/lineHeight: *[0-9]/g) || [])).toEqual([]);
  });
});

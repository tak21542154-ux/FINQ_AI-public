/**
 * 생체인증 세 조회 판정 — 못질.
 *
 * ★되돌아오면 여기서 걸린다★ 이 자리에 시험이 **0개**였고, 그래서
 * `loadSettings()` 의 `Promise.all`(try 0개)이 오래 남아 있었다.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  BIOMETRIC_CLEAR_DONE_NOTE,
  BIOMETRIC_CLEAR_LABEL,
  BIOMETRIC_FALLBACK_LABEL,
  BIOMETRIC_RELOAD_LABEL,
  biometricClearFailNote,
  biometricSettingsState,
  biometricWriteFailNote,
  signOutCleanupNote,
} from './biometricSettingsState';
import { biometricSetupResultNote } from './biometricSetupOffer';

const ok = <T,>(data: T) => ({ data, err: null }) as { data: T; err: null };
const bad = (err: unknown) => ({ data: null, err }) as { data: null; err: unknown };

const base = { available: ok(true), enabled: ok(false), type: ok('Face ID'), reloading: false };

describe('다 읽힌 회 — 종전과 한 글자도 다르지 않다', () => {
  it('지원하고 꺼져 있으면 줄이 한 글자도 안 선다', () => {
    const s = biometricSettingsState(base);
    expect(s).toMatchObject({
      label: 'Face ID', value: false, disabled: false, failed: false,
      note: null, offerReload: false, reloadValue: undefined,
    });
  });

  it('켜 두었으면 토글이 켜진다', () => {
    expect(biometricSettingsState({ ...base, enabled: ok(true) }).value).toBe(true);
  });

  it('지원하지 «않는다»고 확인된 회에만 종전 문장을 적는다', () => {
    const s = biometricSettingsState({ ...base, available: ok(false) });
    expect(s.note).toBe('이 기기는 생체인증을 지원하지 않습니다.');
    expect(s.disabled).toBe(true);
    expect(s.offerReload).toBe(false);   // 못 읽은 것이 아니다 — 다시 읽을 것이 없다
  });
});

describe('★못 읽은 것을 «지원 안 함» 으로 단정하지 않는다(§178)★', () => {
  it('지원 여부 조회가 던지면 그 사실과 사유를 적고 다시 읽기를 낸다', () => {
    const s = biometricSettingsState({
      ...base,
      available: bad(new Error('Cannot find native module ExpoLocalAuthentication')),
    });
    expect(s.failed).toBe(true);
    expect(s.disabled).toBe(true);
    expect(s.offerReload).toBe(true);
    expect(s.note).toContain('이 기기가 생체인증을 지원하는지 확인하지 못했습니다');
    expect(s.note).toContain('Cannot find native module ExpoLocalAuthentication');
    expect(s.note).toContain(BIOMETRIC_RELOAD_LABEL);
    // ★거짓말이 되돌아오지 않게★
    expect(s.note).not.toContain('지원하지 않습니다');
  });

  it('켜짐 조회가 던지면 «꺼짐» 을 주장하지 않는다 — 토글을 잠근다', () => {
    const s = biometricSettingsState({
      ...base,
      enabled: bad(new Error('Could not decrypt the item in SecureStore')),
    });
    expect(s.value).toBe(false);
    expect(s.disabled).toBe(true);        // 못 읽은 저장소에 되쓰지 않는다
    expect(s.note).toContain('켜 두셨는지 확인하지 못했습니다');
    expect(s.note).toContain('Could not decrypt the item in SecureStore');
  });

  it('둘 다 던지면 한 줄에 모아 적고, 같은 사유는 한 번만 적는다', () => {
    const e = new Error('keystore unavailable');
    const s = biometricSettingsState({ ...base, available: bad(e), enabled: bad(e) });
    expect(s.note).toContain('이 기기가 생체인증을 지원하는지 확인하지 못했습니다');
    expect(s.note).toContain('켜 두셨는지 확인하지 못했습니다');
    expect(s.note!.match(/keystore unavailable/g)).toHaveLength(1);
  });

  it('사유를 지어내지 않는다 — Error 도 문자열도 아니면 자리표시자다', () => {
    const s = biometricSettingsState({ ...base, enabled: bad({ weird: 1 }) });
    expect(s.note).toContain('알 수 없는 오류');
  });

  it('이름만 못 읽은 것은 «실패» 가 아니다 — 기본 낱말로 적고 토글은 산다', () => {
    const s = biometricSettingsState({ ...base, type: bad(new Error('nope')) });
    expect(s.label).toBe(BIOMETRIC_FALLBACK_LABEL);
    expect(s.failed).toBe(false);
    expect(s.disabled).toBe(false);
    expect(s.note).toBeNull();
  });
});

describe('아직 안 물어본 회 · 다시 읽는 중', () => {
  it('셋 다 null 이면 «지원 안 함» 이라 말하지 않는다 — 다만 토글은 잠근다', () => {
    const s = biometricSettingsState({ available: null, enabled: null, type: null, reloading: false });
    expect(s.failed).toBe(false);
    expect(s.disabled).toBe(true);
    expect(s.label).toBe(BIOMETRIC_FALLBACK_LABEL);
  });

  it('다시 읽는 중에는 잠근 이유를 그 줄이 적는다', () => {
    const s = biometricSettingsState({ ...base, available: bad(new Error('x')), reloading: true });
    expect(s.note).toContain('다시 읽는 중입니다');
    expect(s.disabled).toBe(true);
    expect(s.reloadValue).toBe('다시 읽는 중…');
    expect(s.offerReload).toBe(true);   // 눌러 둔 버튼이 사라지면 안 된다
  });
});

/* ── 토글을 «쓰다가» 멎은 회 ───────────────────────────────────────────────
   ★되돌아오면 여기서 걸린다★ 이 자리에는 시험이 0개였고, 그래서 끄기 갈래의
   `catch` 가 사유를 **인자로 받지도 않은 채** 오래 남아 있었다. */
describe('★쓰기 실패도 사유를 적는다 — 조회 쪽과 같은 규칙★', () => {
  const err = new Error('SecureStore 에 쓰지 못했습니다');

  it('끄기 앞 걸음이 멎으면 «아직 켜져 있다» 고 적는다', () => {
    const note = biometricWriteFailNote('disable', err, 'Face ID');
    expect(note).toContain('SecureStore 에 쓰지 못했습니다');
    expect(note).toContain('아직 켜져 있습니다');
    // ★껐다고 말하지 않는다(§178)★ 아무것도 안 바뀐 회다.
    expect(note).not.toContain('껐습니다');
  });

  it('토큰만 못 지운 회는 «껐지만 남았다» 고 갈라 적는다', () => {
    const note = biometricWriteFailNote('clear-token', err, 'Face ID');
    expect(note).toContain('껐습니다');
    expect(note).toContain('지우지 못했습니다');
    expect(note).toContain('SecureStore 에 쓰지 못했습니다');
    // 앞 걸음이 멎은 회와 **같은 말이면 안 된다** — 고객이 할 일이 다르다.
    expect(note).not.toBe(biometricWriteFailNote('disable', err, 'Face ID'));
  });

  it('켜기가 멎은 회는 로그인 화면과 한 벌인 문장에 사유만 붙인다', () => {
    const note = biometricWriteFailNote('enable', err, 'Face ID');
    expect(note).toBe(
      biometricSetupResultNote('store-failed', 'Face ID', 'SecureStore 에 쓰지 못했습니다'),
    );
    expect(note).toContain('켜지 않았습니다');
  });

  it('사유를 못 뽑으면 조회 쪽과 «같은» 자리표시자를 쓴다 — 지어내지 않는다', () => {
    for (const step of ['disable', 'clear-token', 'enable'] as const) {
      expect(biometricWriteFailNote(step, {})).toContain('알 수 없는 오류');
    }
  });

  it('이름을 못 읽은 회에도 문장이 선다', () => {
    expect(biometricWriteFailNote('disable', err)).toContain(BIOMETRIC_FALLBACK_LABEL);
  });

  it('사유를 안 준 회에는 `biometricSetupResultNote` 가 종전과 한 글자도 다르지 않다', () => {
    expect(biometricSetupResultNote('store-failed', 'Face ID')).toBe(
      '이 기기에 안전하게 저장하지 못해 켜지 않았습니다. 잠시 뒤 다시 시도해 주세요.',
    );
  });
});

/**
 * 설정 화면의 끄기·켜기 갈래 (소스 대조).
 * ★왜 소스인가★ `app/settings.tsx` 는 vitest 렌더 대상이 아니다. 문구는 위에서
 * 순수 함수로 재지만 «그 답을 실제로 쓰는가» 는 화면 파일에만 있다.
 */
describe('설정 화면의 생체 토글 쓰기 갈래 (소스 대조)', () => {
  const src = readFileSync(join(__dirname, '..', '..', 'app', 'settings.tsx'), 'utf-8');
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  it('★사유를 버리는 `catch {` 가 이 세 자리에 없다★', () => {
    expect(code).not.toContain("'끄지 못했습니다. 잠시 뒤 다시 시도해 주세요.'");
    expect(code).toContain("biometricWriteFailNote('disable', e, bio.label)");
    expect(code).toContain("biometricWriteFailNote('clear-token', e, bio.label)");
    expect(code).toContain("biometricWriteFailNote('enable', e, bio.label)");
  });

  it('끄기 두 걸음을 한 `try` 로 묶지 않는다', () => {
    // 묶여 있으면 어느 걸음이 멎었는지 알 수 없어 위 갈래를 못 고른다.
    expect(code).not.toMatch(/setEnabled\(false\);\s*\n\s*await biometricService\.deleteRefreshToken\(\);/);
  });

  it('토큰만 못 지운 회에도 화면을 «꺼짐» 으로 맞춘다', () => {
    const branch = code.slice(code.indexOf("biometricWriteFailNote('clear-token'") - 200,
                              code.indexOf("biometricWriteFailNote('clear-token'"));
    expect(branch).toContain('setBioEnabled({ data: false, err: null })');
  });
});


/**
 * ── 꺼져 있는데 «남은» 로그인 정보 (조각 ᵖᵖʳᶠ-a¹ᵃ¹′) ────────────────────────
 * 끄기 뒤 걸음(`deleteRefreshToken`)이 멎으면 자격증명이 이 기기에 남는다.
 * 종전에 적어 둔 길은 「잠시 뒤 다시 한 번 켰다 꺼 주시면 지웁니다」 였는데,
 * 그대로 하려면 **켜기부터** 인증창(`biometricService.authenticate()`)을 지나야
 * 했다 — 남은 것만 지우는 길이 화면에 **0곳**이었다.
 */
describe('★꺼져 있는데 남은 로그인 정보 — 지우는 길★', () => {
  const off = { ...base, enabled: ok(false) };

  it('평소에는 한 글자도 늘지 않는다 — 남은 것이 없으면 줄도 버튼도 없다', () => {
    const s = biometricSettingsState({ ...off, leftover: ok(false) });
    expect(s.leftoverNote).toBeNull();
    expect(s.offerClear).toBe(false);
    expect(s.clearValue).toBeUndefined();
  });

  it('★안 주면 종전과 한 글자도 다르지 않다★ — 모르는 것은 말하지 않는다(§178)', () => {
    const s = biometricSettingsState(off);          // leftover 없음
    expect(s.leftoverNote).toBeNull();
    expect(s.offerClear).toBe(false);
  });

  it('꺼져 있는데 토큰이 남았으면 그 사실을 적고 지우기를 낸다', () => {
    const s = biometricSettingsState({ ...off, leftover: ok(true) });
    expect(s.offerClear).toBe(true);
    expect(s.leftoverNote).toContain('꺼져 있는데');
    expect(s.leftoverNote).toContain('남아 있습니다');
    expect(s.leftoverNote).toContain(BIOMETRIC_CLEAR_LABEL);
    // ★이름을 읽었으면 그 이름으로 적는다★ 토글 라벨과 같은 낱말이어야 한다.
    expect(s.leftoverNote).toContain('Face ID');
  });

  it('★켜 둔 사람의 기기에 토큰이 있는 것은 정상이다★ — 그때는 아무 말도 안 한다', () => {
    const s = biometricSettingsState({ ...base, enabled: ok(true), leftover: ok(true) });
    expect(s.offerClear).toBe(false);
    expect(s.leftoverNote).toBeNull();
  });

  it('★켜짐을 못 읽은 회에는 «남았다» 고 단정하지 않는다(§178)★', () => {
    const s = biometricSettingsState({
      ...base,
      enabled: bad(new Error('keystore')),
      leftover: ok(true),
    });
    expect(s.offerClear).toBe(false);
    expect(s.leftoverNote).toBeNull();
    // 못 읽었다는 사실은 위 줄이 이미 적는다.
    expect(s.note).toContain('켜 두셨는지 확인하지 못했습니다');
  });

  it('저장처를 못 읽은 회에도 단정하지 않는다', () => {
    const s = biometricSettingsState({ ...off, leftover: bad(new Error('keystore')) });
    expect(s.offerClear).toBe(false);
    expect(s.leftoverNote).toBeNull();
  });

  it('지우는 중에는 재탭을 막고 있음을 알린다 — 줄과 버튼은 남는다', () => {
    const s = biometricSettingsState({ ...off, leftover: ok(true), clearing: true });
    expect(s.offerClear).toBe(true);
    expect(s.clearValue).toBe('지우는 중…');
    expect(s.leftoverNote).toContain('지우는 중입니다');
  });

  it('또 멎으면 사유를 적는다 — 조회 쪽과 같은 어휘다', () => {
    const note = biometricClearFailNote(new Error('SecureStore 에 쓰지 못했습니다'));
    expect(note).toContain('지우지 못했습니다');
    expect(note).toContain('SecureStore 에 쓰지 못했습니다');
    expect(biometricClearFailNote({})).toContain('알 수 없는 오류');
    // ★지웠다고 말하지 않는다(§178)★
    expect(note).not.toContain('지웠습니다');
  });

  it('끄기 뒤 걸음이 멎은 회의 문구가 «그 버튼» 을 가리킨다 — 닿지 않는 길을 적지 않는다', () => {
    const note = biometricWriteFailNote('clear-token', new Error('x'), 'Face ID');
    expect(note).toContain(BIOMETRIC_CLEAR_LABEL);
    // 종전 길(켜기부터 인증창을 다시 지나는 것)이 되돌아오면 걸린다.
    expect(note).not.toContain('켰다 꺼 주시면');
  });

  it('지워진 회에 적는 말이 «지웠다» 고 분명히 적는다', () => {
    expect(BIOMETRIC_CLEAR_DONE_NOTE).toContain('지웠습니다');
  });
});

describe('설정 화면이 그 길을 실제로 붙였는가 (소스 대조)', () => {
  const src = readFileSync(join(__dirname, '..', '..', 'app', 'settings.tsx'), 'utf-8');
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  it('저장처를 실제로 읽는다 — «이번 회에 멎었나» 가 아니라 사실을 본다', () => {
    expect(code).toContain('settle(biometricService.getRefreshToken()');
    expect(code).toContain('leftover: bioLeftover');
  });

  it('버튼이 화면에 붙어 있다 — 함수만 있고 안 부르면 헛것이다', () => {
    expect(code).toContain('label={BIOMETRIC_CLEAR_LABEL}');
    expect(code).toContain('onPress={handleClearStoredLogin}');
    expect(code).toContain('{bio.leftoverNote ?');
    expect(code).toContain('{bio.offerClear ?');
  });

  it('★지우기가 인증창을 다시 지나지 않는다★ 접근을 줄이는 일이다', () => {
    const at = code.indexOf('async function handleClearStoredLogin()');
    expect(at).toBeGreaterThan(-1);
    const body = code.slice(at, code.indexOf('async function', at + 1));
    expect(body).toContain('biometricService.deleteRefreshToken()');
    expect(body).not.toContain('biometricService.authenticate');
    expect(body).toContain('if (bioClearing) return;');     // 재탭 가드
    expect(body).toContain('biometricClearFailNote(e)');    // 사유를 버리지 않는다
  });

  it('끄기 뒤 걸음이 멎은 회에 그 줄이 «그 자리에서» 선다', () => {
    const at = code.indexOf("biometricWriteFailNote('clear-token'");
    const branch = code.slice(at - 300, at);
    expect(branch).toContain('setBioLeftover({ data: true, err: null })');
  });
});

describe('나가는 길의 뒷정리가 멎은 회 (signOutCleanupNote)', () => {
  it('다 됐으면 한 글자도 늘지 않는다', () => {
    expect(signOutCleanupNote({})).toBeNull();
    expect(signOutCleanupNote({ session: null, storedLogin: null })).toBeNull();
  });

  it('뒤 걸음만 멎으면 «저장해 둔 로그인 정보» 만 말한다 — 사유를 싣는다', () => {
    const note = signOutCleanupNote({ storedLogin: new Error('keystore invalidated') }, false);
    expect(note).toContain('저장해 둔 로그인 정보를 지우지 못했습니다');
    expect(note).toContain('keystore invalidated');
    expect(note).not.toContain('로그인 기록과');
  });

  it('앞 걸음만 멎으면 «저장된 로그인 기록» 을 말한다', () => {
    const note = signOutCleanupNote({ session: new Error('AsyncStorage full') }, false);
    expect(note).toContain('저장된 로그인 기록을 지우지 못했습니다');
    expect(note).toContain('AsyncStorage full');
  });

  it('둘 다 멎으면 둘 다 적고, 사유는 «먼저 멎은» 걸음 것을 쓴다', () => {
    const note = signOutCleanupNote(
      { session: new Error('앞 걸음'), storedLogin: new Error('뒤 걸음') },
      false,
    );
    expect(note).toContain('로그인 기록과');
    expect(note).toContain('앞 걸음');
    expect(note).not.toContain('뒤 걸음');
  });

  it('★닿는 길만 안내한다★ 켜 둔 사람에게는 서지도 않는 버튼을 가리키지 않는다', () => {
    const on = signOutCleanupNote({ storedLogin: new Error('x') }, true)!;
    expect(on).toContain('생체인증을 끄면');
    expect(on).not.toContain(BIOMETRIC_CLEAR_LABEL);

    const off = signOutCleanupNote({ storedLogin: new Error('x') }, false)!;
    expect(off).toContain(BIOMETRIC_CLEAR_LABEL);
  });

  it('켜짐을 못 읽은 회에는 어느 쪽도 단정하지 않는다(§178)', () => {
    const note = signOutCleanupNote({ storedLogin: new Error('x') }, null)!;
    expect(note).not.toContain('생체인증을 끄면');
    expect(note).not.toContain(BIOMETRIC_CLEAR_LABEL);
    expect(note).toContain('설정 > 보안에서 확인해 주세요');
  });

  it('★탈퇴는 «다시 로그인» 이 없는 길이다★ 닿지 않는 안내를 적지 않는다', () => {
    const note = signOutCleanupNote(
      { storedLogin: new Error('x') },
      true,
      'delete-account',
    )!;
    expect(note).not.toContain('다시 로그인');
    expect(note).toContain('계정 삭제는 끝났습니다');
    expect(note).toContain('로그인할 수 없으며');
  });

  it('서버 쪽이 끝났다는 사실을 같이 적는다 — 같은 버튼을 다시 누르지 않게', () => {
    expect(signOutCleanupNote({ storedLogin: new Error('x') }, false)).toContain(
      '서버 쪽 로그아웃은 끝났습니다',
    );
  });

  it('사유가 없어도 «알 수 없는 오류» 로 적고 삼키지 않는다', () => {
    expect(signOutCleanupNote({ storedLogin: {} })).toContain('알 수 없는 오류');
  });
});

describe('로그아웃·탈퇴가 뒷정리에 걸려 멈추지 않는가 (소스 대조)', () => {
  const src = readFileSync(join(__dirname, '..', '..', 'app', 'settings.tsx'), 'utf-8');
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  it('★맨몸 호출이 한 곳도 없다★ 되돌아오면 여기서 걸린다', () => {
    // 종전: `await auth.logout();` 다음 줄에 `await biometricService.deleteRefreshToken();`
    // 둘 다 try 밖이라, 하나만 멎어도 router.replace 에 닿지 못했다.
    expect(code).not.toContain('await auth.logout();\n      await biometricService.deleteRefreshToken();');
    expect(code).not.toContain('await auth.logout();\n            await biometricService.deleteRefreshToken();');
  });

  /* ★2026-09-30 조각 ᵈʳᵛ-ʰᵈʳˢᵘᵖ¹ 이 이 두 걸음을 `src/lib/signOut.ts` 로 옮겼다★
     상단줄 [로그아웃] 도 같은 것을 부르게 하려고 한 벌로 뗀 것이다. 지키는 것은
     똑같으므로, 세는 자리만 그 파일로 옮긴다(설정 화면의 동작은 0회 바뀐다). */
  const signOutCode = readFileSync(join(__dirname, 'signOut.ts'), 'utf-8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');

  it('뒷정리 두 걸음이 «각자» try 로 잡혀 값으로 돌아온다', () => {
    const at = signOutCode.indexOf('export async function runSignOutCleanup(');
    expect(at).toBeGreaterThan(-1);
    const body = signOutCode.slice(at, signOutCode.indexOf('export async function resolveBiometricEnabled(', at));
    expect(body).toContain('try { await steps.endSession(); } catch');
    expect(body).toContain('await steps.clearStoredLogin();');
    expect(body).toContain('failed.session =');
    expect(body).toContain('failed.storedLogin =');
    // ★앞이 멎어도 뒤 걸음은 한다★ 같은 try 로 되묶이면(사이에 catch 가 없으면) 걸린다.
    const between = body.slice(
      body.indexOf('steps.endSession()'),
      body.indexOf('steps.clearStoredLogin()'),
    );
    expect(between).toContain('catch');
  });

  it('★걸음의 배선은 한 곳뿐이다★ 두 벌로 갈리면 접속기록 한 줄이 조용히 빠진다', () => {
    const steps = readFileSync(join(__dirname, 'appSignOutSteps.ts'), 'utf-8');
    expect(steps).toContain('endSession: () => auth.logout()');
    expect(steps).toContain('clearStoredLogin: () => biometricService.deleteRefreshToken()');
    // 설정 화면·헤더 어느 쪽도 `auth.logout()` 을 직접 부르지 않는다.
    expect(code).not.toContain('auth.logout()');
  });

  it('로그아웃은 무슨 일이 있어도 로그인 화면으로 간다', () => {
    const at = signOutCode.indexOf('export function confirmSignOut(');
    const body = signOutCode.slice(at);
    expect(body).toContain('await runSignOutCleanup(deps)');
    expect(body).toContain('signOutCleanupNote(failed, await resolveBiometricEnabled(deps))');
    expect(body).toContain('deps.goToLogin()');
    // 알림이 있어도 이동을 막지 않는다 — Alert 는 콜백 없이 뜨고 이동은 그 뒤 줄이다.
    expect(body.indexOf('deps.alert(SIGN_OUT_TITLE, note')).toBeLessThan(body.indexOf('deps.goToLogin()'));
  });

  it('설정 화면은 그 한 벌을 부르고, 아는 값(생체인증)은 그대로 넘긴다', () => {
    const at = code.indexOf('function handleLogout()');
    const body = code.slice(at, code.indexOf('function handleDeleteAccount()', at));
    expect(body).toContain('confirmSignOut({');
    expect(body).toContain('...appSignOutSteps');
    expect(body).toContain('biometricEnabled: bio.value');
    expect(body).toContain('router.replace(LOGIN_PATH');
  });

  it('★탈퇴가 «지워졌는데» 삭제 실패라고 말하지 않는다(§178)★', () => {
    const at = code.indexOf('async function confirmDeleteAccount()');
    const body = code.slice(at, code.indexOf('function handleBrokerManagement()', at));
    // 뒷정리는 바깥 try 를 건드리지 않는 «값» 으로 받는다.
    expect(body).toContain("signOutCleanupNote(await runSignOutCleanup(appSignOutSteps), bio.value, 'delete-account')");
    // 못 한 뒷정리는 «삭제 완료» 본문에 덧붙는다 — 버려지지 않는다.
    expect(body).toContain('cleanupNote ?');
    expect(body).toContain('deleteBody');
  });
});

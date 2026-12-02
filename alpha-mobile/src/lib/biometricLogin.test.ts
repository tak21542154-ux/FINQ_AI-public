/**
 * 「지문/Face ID 로그인을 켰는데 반드시 실패한다」를 못질하는 시험.
 *
 * 실측(2026-09-16): 저장하는 곳이 0곳이라 SecureStore 는 늘 비어 있었고,
 * 로그인 화면은 열리자마자 인증창을 띄운 뒤 그 빈 값을 읽고 「인증 실패」라고
 * 적었다. 고객은 자기 지문이 안 먹는 줄 알았다.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  biometricReadiness,
  shouldAutoPromptBiometric,
  biometricFailNote,
  classifyRefreshFailure,
  shouldShowBiometricButton,
  biometricButtonLabel,
  shouldRetryBiometricProbe,
} from './biometricLogin';
// 「서버에 닿지도 못했다」의 문장 한 벌 — 여기서 베껴 적으면 고친 날 갈라진다.
import { NETWORK_FAIL_TEXT } from './apiErrorText';

describe('biometricReadiness', () => {
  it('켜져 있고 기기도 되고 토큰도 있으면 ready', () => {
    expect(biometricReadiness({ available: true, enabled: true, hasStoredToken: true })).toBe('ready');
  });

  it('★켜 뒀지만 저장된 토큰이 없으면 ready 가 아니다★ — 여태 반드시 실패하던 그 상태', () => {
    expect(biometricReadiness({ available: true, enabled: true, hasStoredToken: false })).toBe('no-token');
  });

  it('꺼 뒀으면 off — 토큰이 남아 있어도 시도하지 않는다', () => {
    expect(biometricReadiness({ available: true, enabled: false, hasStoredToken: true })).toBe('off');
  });

  it('기기가 못 하면 나머지와 상관없이 unavailable', () => {
    expect(biometricReadiness({ available: false, enabled: true, hasStoredToken: true })).toBe('unavailable');
  });
});

describe('shouldAutoPromptBiometric', () => {
  it('ready 일 때만 저절로 인증창을 띄운다', () => {
    expect(shouldAutoPromptBiometric('ready')).toBe(true);
  });

  it('★토큰이 없으면 창을 띄우지 않는다★ 뜨자마자 실패하는 창은 안 뜨는 것만 못하다', () => {
    expect(shouldAutoPromptBiometric('no-token')).toBe(false);
    expect(shouldAutoPromptBiometric('off')).toBe(false);
    expect(shouldAutoPromptBiometric('unavailable')).toBe(false);
  });
});

describe('biometricFailNote', () => {
  it('멎은 자리마다 다른 말을 한다 — 종전에는 넷이 같은 문장 하나였다', () => {
    const notes = (['no-token', 'cancelled', 'expired', 'network', 'off', 'unavailable'] as const)
      .map((f) => biometricFailNote(f, '지문 인식'));
    expect(new Set(notes).size).toBe(notes.length);
  });

  it('토큰이 없을 때는 «아이디/비밀번호로 한 번 로그인하라»고 길을 알려 준다', () => {
    const note = biometricFailNote('no-token', 'Face ID');
    expect(note).toContain('아이디와 비밀번호');
    expect(note).toContain('Face ID');
  });

  it('만료는 다시 로그인하라고, 불통은 다시 시도하라고 적는다', () => {
    expect(biometricFailNote('expired')).toContain('다시 로그인');
    expect(biometricFailNote('network')).toContain('다시 시도');
  });

  /**
   * ★`network` 갈래는 «서버에 닿지 못한 회» 만이 아니다★
   *
   * `classifyRefreshFailure` 가 5xx 와 «모르는 사유» 까지 이쪽으로 떨어뜨린다
   * (바로 아래 describe 가 그것을 못박고 있다). 그래서 이 갈래의 문장은
   * **사유를 보고 갈라져야** 한다 — 안 그러면 둘 중 한쪽에 거짓말이 된다.
   */
  it('★고객 탓으로 단정하지 않는다★ — 서버가 내려간 날 제 와이파이만 붙잡게 하던 그 문장', () => {
    for (const err of [undefined, new Error('Network request failed'), new Error('API Error: 502')]) {
      expect(biometricFailNote('network', '지문 인식', err)).not.toContain('네트워크 상태를 확인');
    }
  });

  it('서버에 닿지도 «못한» 회에만 제품 한 벌(NETWORK_FAIL_TEXT)을 쓴다', () => {
    expect(biometricFailNote('network', '지문 인식', new Error('Network request failed')))
      .toBe(NETWORK_FAIL_TEXT);
  });

  it('서버가 «답한» 회에는 원인을 고르지 않는다 — 「인터넷 연결이 끊겼거나」는 그때 거짓이다', () => {
    const note = biometricFailNote('network', '지문 인식', new Error('API Error: 502'));
    expect(note).not.toContain('인터넷 연결이 끊겼거나');
    expect(note).toContain('아이디와 비밀번호');
  });

  it('서버가 사유를 «준» 회에는 그 말을 그대로 싣는다(broken 과 같은 꼴)', () => {
    const note = biometricFailNote('network', '지문 인식', new Error('API Error: 503 — 점검 중입니다'));
    expect(note).toContain('사유: 점검 중입니다');
  });

  it('사유를 한 마디도 «못 얻은» 회에는 사유 줄을 짓지 않는다(§178)', () => {
    expect(biometricFailNote('network', '지문 인식', new Error('API Error: 502'))).not.toContain('사유:');
    expect(biometricFailNote('network')).not.toContain('사유:');
  });

  it('생체 종류를 안 주면 «생체인증» 으로 적는다', () => {
    expect(biometricFailNote('cancelled')).toContain('생체인증');
  });
});

describe('classifyRefreshFailure', () => {
  it('401/403 은 만료다', () => {
    expect(classifyRefreshFailure(new Error('API Error: 401'))).toBe('expired');
    expect(classifyRefreshFailure(new Error('API Error: 403 — forbidden'))).toBe('expired');
  });

  it('네트워크 오류는 만료가 아니다 — 멀쩡한 세션을 버리게 하지 않는다', () => {
    expect(classifyRefreshFailure(new Error('Network request failed'))).toBe('network');
    expect(classifyRefreshFailure(new Error('요청 시간이 초과되었습니다'))).toBe('network');
  });

  it('서버 오류(5xx)·모르는 사유는 «다시 시도하면 되는 쪽»으로 적는다', () => {
    expect(classifyRefreshFailure(new Error('API Error: 502'))).toBe('network');
    expect(classifyRefreshFailure(undefined)).toBe('network');
  });
});

/**
 * ★고객이 [지문으로 로그인] 을 눌렀는데 «아무 말도 없이» 멎던 자리★
 *   (2026-09-19, 조각 ᵖᵖʳᶠ-a¹ᵃ¹′ᵅ¹ — 소스로 셌다)
 *
 * `src/services/biometric.ts` 는 실패를 하나도 삼키지 않는다(native 를 그대로
 * 올린다). 그런데 `app/login.tsx` 의 `runBiometricLogin` 은 `authenticate()`·
 * `getRefreshToken()` 을 **try 밖에서** 불렀고, 만료 갈래의 `deleteRefreshToken()`
 * 도 `Alert.alert` 앞에 맨몸으로 서 있었다. 셋 중 하나만 던지면 알림이 한 줄도
 * 안 뜨고 화면이 그대로 있었다 — 버튼이 죽은 것처럼 보였다.
 */
describe('biometricFailNote — broken(물어보다 멎은 회)', () => {
  it('다른 갈래와 겹치지 않는 «제 말»을 한다', () => {
    const notes = (['no-token', 'cancelled', 'expired', 'network', 'off', 'unavailable', 'broken'] as const)
      .map((f) => biometricFailNote(f, '지문 인식'));
    expect(new Set(notes).size).toBe(notes.length);
  });

  it('★「실패했다」고 단정하지 않는다★ 여기서 아는 것은 «물어보지 못했다» 하나다', () => {
    const note = biometricFailNote('broken', 'Face ID');
    expect(note).toContain('Face ID');
    expect(note).toContain('확인하지 못했습니다');
    // 「지문이 안 맞았다」로 읽히면 고객은 될 때까지 지문만 다시 댄다.
    expect(note).not.toContain('인증에 실패');
    expect(note).not.toContain('취소');
  });

  it('막히지 않는 길을 알려 준다 — 아이디/비밀번호', () => {
    expect(biometricFailNote('broken')).toContain('아이디와 비밀번호');
  });

  it('사유를 알면 그대로 덧붙인다(§178 — 아는 만큼만)', () => {
    const note = biometricFailNote('broken', '지문 인식', new Error('Keychain is locked'));
    expect(note).toContain('사유: Keychain is locked');
  });

  it('★사유를 모르면 지어내지 않는다★ 「사유:」 줄 자체가 안 붙는다', () => {
    expect(biometricFailNote('broken', '지문 인식')).not.toContain('사유:');
    expect(biometricFailNote('broken', '지문 인식', new Error(''))).not.toContain('사유:');
    expect(biometricFailNote('broken', '지문 인식', {})).not.toContain('사유:');
  });

  it('사유 문장 규칙은 `apiErrorText` 한 벌을 쓴다 — 여기 베껴 두지 않았다', () => {
    // 닿지 못한 갈래는 영어를 그대로 싣지 않는다(그 판정은 apiErrorText 에만 있다).
    const note = biometricFailNote('broken', '지문 인식', new Error('Network request failed'));
    expect(note).not.toContain('Network request failed');
    expect(note).toContain('서버에 연결하지 못했습니다');
  });
});

describe('생체 로그인이 맨몸으로 멎지 않는가 (app/login.tsx 소스 대조)', () => {
  const src = readFileSync(join(__dirname, '..', '..', 'app', 'login.tsx'), 'utf-8');
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  /** `runBiometricLogin` 의 본문만 잘라 본다 — 범위를 먼저 잰다. */
  const at = code.indexOf('const runBiometricLogin = async (');
  const body = code.slice(at, code.indexOf('useEffect(() => {', at));

  it('★뽑개가 실제로 그 함수를 읽었다★ (범위를 먼저 잰다)', () => {
    expect(at).toBeGreaterThan(-1);
    expect(body).toContain('biometricService.authenticate()');
    expect(body).toContain('biometricService.getRefreshToken()');
    expect(body).toContain('biometricService.deleteRefreshToken()');
  });

  it('★맨몸 호출이 한 곳도 없다★ 되돌아오면 여기서 걸린다', () => {
    // 종전: `const passed = await biometricService.authenticate();` 가 try 밖이었다.
    expect(body).not.toMatch(/\n\s*const passed = await biometricService\.authenticate\(\);/);
    expect(body).not.toMatch(/\n\s*const token = await biometricService\.getRefreshToken\(\);/);
    // 종전: 만료 갈래에서 지우기가 Alert 앞에 맨몸으로 서 있었다.
    expect(body).not.toMatch(/\n\s*await biometricService\.deleteRefreshToken\(\);\n\s*setReadiness/);
  });

  it('인증창·저장처가 멎은 회는 «broken» 으로 사유까지 말한다', () => {
    expect(body).toContain("note('broken', e)");
    // 사유를 버리지 않는다 — note 가 err 를 받아 문구에 싣는다.
    expect(body).toMatch(/const note = \([^)]*err\?: unknown\)/s);
    expect(body).toContain('biometricFailNote(f, type, err)');
  });

  it('★뒷정리가 멎어도 «왜 다시 로그인해야 하는지»는 나간다★', () => {
    const catchAt = body.indexOf('const kind = classifyRefreshFailure(e)');
    expect(catchAt).toBeGreaterThan(-1);
    const tail = body.slice(catchAt);
    const del = tail.indexOf('deleteRefreshToken()');
    const alert = tail.indexOf('biometricFailNote(kind, type, e)');
    expect(del).toBeGreaterThan(-1);
    expect(alert).toBeGreaterThan(del);
    // 지우기와 안내 사이에 catch 가 있어야 한다 — 없으면 같은 try 에 묶여 건너뛴다.
    expect(tail.slice(del, alert)).toContain('catch');
  });
});

/**
 * 「준비 걸음이 멎으면 지문 버튼이 통째로 사라진다」를 못질하는 시험.
 *
 * 실측(2026-09-19 · 소스로 셌다): `app/login.tsx` 의 준비 `useEffect` 안 IIFE 에
 * catch 가 **0개**였다. `isAvailable()`·`getType`·`isEnabled`·`getRefreshToken`
 * 중 하나만 던지면 `setBiometricAvailable`·`setReadiness` 가 한 번도 안 불려
 * `biometricAvailable` 이 `false` 에 멈췄고, 버튼을 그리는 줄이 그 값 하나로
 * 갈렸다 — 생체인증을 켜 둔 고객에게 **버튼이 아예 안 보이고** 사유도 없었다.
 */
describe('shouldShowBiometricButton', () => {
  it('기기가 된다고 답하면 내놓는다(종전 그대로)', () => {
    expect(shouldShowBiometricButton({ available: true, readiness: 'ready' })).toBe(true);
    expect(shouldShowBiometricButton({ available: true, readiness: 'no-token' })).toBe(true);
  });

  it('★못 물어본 회에도 내놓는다★ — 여태 버튼이 통째로 사라지던 그 상태', () => {
    expect(shouldShowBiometricButton({ available: false, readiness: 'broken' })).toBe(true);
  });

  it('기기가 «안 된다»고 답한 회에는 그대로 감춘다 — 아는 것과 못 물어본 것은 다르다', () => {
    expect(shouldShowBiometricButton({ available: false, readiness: 'unavailable' })).toBe(false);
    expect(shouldShowBiometricButton({ available: false, readiness: 'off' })).toBe(false);
  });
});

describe('shouldRetryBiometricProbe', () => {
  it('broken 일 때만 다시 물어본다 — 「안 된다」가 아니라 「못 물어봤다」이므로', () => {
    expect(shouldRetryBiometricProbe('broken')).toBe(true);
  });

  it('답을 이미 아는 상태는 다시 묻지 않는다', () => {
    for (const r of ['ready', 'unavailable', 'off', 'no-token'] as const) {
      expect(shouldRetryBiometricProbe(r)).toBe(false);
    }
  });
});

describe('shouldAutoPromptBiometric — broken', () => {
  it('★못 물어본 회에는 저절로 창을 띄우지 않는다★ 뜨자마자 멎는 창은 안 뜨는 것만 못하다', () => {
    expect(shouldAutoPromptBiometric('broken')).toBe(false);
  });
});

describe('준비 걸음도 맨몸이 아니다 (app/login.tsx 소스 대조)', () => {
  const src = readFileSync(join(__dirname, '..', '..', 'app', 'login.tsx'), 'utf-8');
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  /** 준비 걸음 본문만 잘라 본다 — 범위를 먼저 잰다. */
  const at = code.indexOf('const probeBiometric = async (');
  const body = code.slice(at, code.indexOf('useEffect(() => {', at));

  it('★뽑개가 실제로 그 함수를 읽었다★ (범위를 먼저 잰다)', () => {
    expect(at).toBeGreaterThan(-1);
    expect(body).toContain('biometricService.isAvailable()');
    expect(body).toContain('biometricService.getRefreshToken()');
  });

  it('★물어보는 셋이 전부 try 안에 있다★ 되돌아오면 여기서 걸린다', () => {
    // 종전: `const available = await biometricService.isAvailable();` 이 try 밖이었다.
    expect(body).not.toMatch(new RegExp('\\n\\s*const available = await biometricService\\.isAvailable\\(\\);'));
    const tryAt = body.indexOf('try {');
    const probeAt = body.indexOf('biometricService.isAvailable()');
    expect(tryAt).toBeGreaterThan(-1);
    expect(probeAt).toBeGreaterThan(tryAt);
    expect(body.indexOf('biometricService.getRefreshToken()')).toBeGreaterThan(tryAt);
  });

  it('멎은 회는 «broken» 으로 두고 사유를 들고 있는다 — 조용히 넘기지 않는다', () => {
    expect(body).toMatch(new RegExp('catch \\(e\\) \\{[\\s\\S]*setReadiness\\(\'broken\'\\)'));
    expect(body).toContain('setReadinessError(e)');
    expect(body).toContain("return { readiness: 'broken', type, error: e }");
  });

  it('★버튼을 «available» 하나로 가르지 않는다★ 그 값이 멎은 회엔 안 바뀐다', () => {
    expect(code).not.toContain('{biometricAvailable && (');
    expect(code).toContain('shouldShowBiometricButton({ available: biometricAvailable, readiness })');
  });

  it('누른 회에는 다시 물어보고, 그래도 멎으면 사유를 알림에 싣는다', () => {
    const hAt = code.indexOf('const handleBiometricLogin = async ()');
    expect(hAt).toBeGreaterThan(-1);
    const h = code.slice(hAt, code.indexOf('const handleSnsLogin', hAt));
    expect(h).toContain('shouldRetryBiometricProbe(readiness)');
    expect(h).toContain('await probeBiometric()');
    expect(h).toContain('readinessError: again.error');
  });
});

/**
 * 「멎은 회에도 버튼이 «…으로 로그인» 이라고 적는다」를 못질하는 시험.
 *
 * 실측(2026-09-19 · 소스로 셌다): 버튼 글자가 `biometricType` 하나로만 갈렸고
 * `readiness` 를 **안 봤다.** 준비 걸음이 `getType()` 에 닿기 전에 멎으면 그
 * 값은 초깃값 `'생체인증'` 에 멈추므로, Face ID 폰의 고객도 **지문 그림(👆)에
 * 「생체인증으로 로그인」** 이라 적힌 버튼을 봤다. 게다가 그 버튼이 그 회에
 * 하는 일은 로그인이 아니라 다시 물어보기였다 — 눌러 봐야 알 수 있었다.
 */
describe('biometricButtonLabel', () => {
  it('될 때는 종전 그대로다 — 수단과 그림을 같이 적는다', () => {
    expect(biometricButtonLabel({ readiness: 'ready', biometricType: 'Face ID' }))
      .toBe('\u{1F511} Face ID으로 로그인');
    expect(biometricButtonLabel({ readiness: 'ready', biometricType: '지문' }))
      .toBe('\u{1F446} 지문으로 로그인');
  });

  it('★멎은 회에는 «로그인» 이라고 적지 않는다★ 그 회에 하는 일은 다시 물어보기다', () => {
    const label = biometricButtonLabel({ readiness: 'broken', biometricType: '생체인증' });
    expect(label).not.toContain('으로 로그인');
    expect(label).toContain('다시 확인하기');
  });

  it('★멎은 회에는 수단 그림을 «고르지» 않는다(§178)★ 어느 수단인지 못 물어봤다', () => {
    const label = biometricButtonLabel({ readiness: 'broken', biometricType: '생체인증' });
    expect(label).not.toContain('\u{1F446}');
    expect(label).not.toContain('\u{1F511}');
    expect(label).toContain('\u{1F504}');
  });

  it('답을 «아는» 나머지 상태는 종전대로 로그인이라고 적는다 — 눌러야 사유가 나오는 자리다', () => {
    for (const r of ['unavailable', 'off', 'no-token'] as const) {
      expect(biometricButtonLabel({ readiness: r, biometricType: '지문' })).toBe('\u{1F446} 지문으로 로그인');
    }
  });

  it('수단을 안 주면 «생체인증» 으로 적는다 — biometricFailNote 와 같은 말', () => {
    expect(biometricButtonLabel({ readiness: 'ready' })).toContain('생체인증으로 로그인');
    expect(biometricButtonLabel({ readiness: 'broken' })).toContain('생체인증 다시 확인하기');
  });
});

describe('버튼 글자가 «readiness» 를 본다 (app/login.tsx 소스 대조)', () => {
  const src = readFileSync(join(__dirname, '..', '..', 'app', 'login.tsx'), 'utf-8');
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  /** 버튼을 그리는 토막만 잘라 본다 — 범위를 먼저 잰다. */
  const at = code.indexOf('shouldShowBiometricButton({ available: biometricAvailable, readiness })');
  const body = code.slice(at, code.indexOf('snsRow', at));

  it('★뽑개가 실제로 그 버튼을 읽었다★ (범위를 먼저 잰다)', () => {
    expect(at).toBeGreaterThan(-1);
    expect(body).toContain('styles.biometricBtnText');
    expect(body).toContain('onPress={handleBiometricLogin}');
  });

  it('★글자를 화면이 직접 짓지 않는다★ 되돌아오면 여기서 걸린다', () => {
    // 종전: {biometricType === 'Face ID' ? '🔑' : '👆'} {biometricType}으로 로그인
    expect(body).not.toContain('으로 로그인');
    expect(body).not.toMatch(/biometricType === 'Face ID'/);
    expect(body).toContain('biometricButtonLabel({ readiness, biometricType })');
  });
});

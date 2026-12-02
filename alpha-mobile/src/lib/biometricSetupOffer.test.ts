import { describe, it, expect } from 'vitest';
import {
  biometricSetupOffer,
  shouldOfferBiometricSetup,
  biometricSetupOfferText,
  biometricSetupResultNote,
  secureRefreshPushOutcome,
} from './biometricSetupOffer';
import { readFileSync } from 'fs';
import { join } from 'path';

const base = { available: true, enabled: false, alreadyAsked: false, hasRefreshToken: true };

describe('biometricSetupOffer', () => {
  it('처음 로그인한 사람에게는 물어본다', () => {
    expect(biometricSetupOffer(base)).toBe('offer');
    expect(shouldOfferBiometricSetup(base)).toBe(true);
  });

  it('기기가 못 하면 묻지 않는다', () => {
    expect(biometricSetupOffer({ ...base, available: false })).toBe('unavailable');
  });

  it('이미 켜 둔 사람에게는 두 번 묻지 않는다', () => {
    expect(biometricSetupOffer({ ...base, enabled: true })).toBe('already-on');
  });

  it('한 번 「나중에」를 고른 사람에게는 다시 묻지 않는다', () => {
    expect(biometricSetupOffer({ ...base, alreadyAsked: true })).toBe('already-asked');
  });

  it('★넣어 줄 refresh 토큰이 없으면 묻지 않는다★ 켜 봐야 다음 로그인에서 멎는다', () => {
    expect(biometricSetupOffer({ ...base, hasRefreshToken: false })).toBe('no-token');
    expect(shouldOfferBiometricSetup({ ...base, hasRefreshToken: false })).toBe(false);
  });

  it('토큰이 없는 회는 「이미 물어봤다」보다 먼저 걸러진다 — 한 번뿐인 기회를 태우지 않는다', () => {
    expect(biometricSetupOffer({ ...base, hasRefreshToken: false, alreadyAsked: true }))
      .toBe('no-token');
  });

  it('기기가 못 하는 것이 다른 모든 사유보다 앞선다', () => {
    expect(biometricSetupOffer({ available: false, enabled: true, alreadyAsked: true, hasRefreshToken: false }))
      .toBe('unavailable');
  });
});

describe('biometricSetupOfferText', () => {
  it('기기가 부르는 이름을 그대로 쓴다', () => {
    expect(biometricSetupOfferText('Face ID').title).toBe('Face ID으로 로그인');
    expect(biometricSetupOfferText('지문 인식').message).toContain('지문 인식');
  });

  it('★나중에도 켤 수 있다고 적는다★ 마지막 기회처럼 보이면 모르는 채 켜게 된다', () => {
    expect(biometricSetupOfferText().message).toContain('언제든');
  });

  it('이 기기에만 저장된다는 것을 밝힌다', () => {
    expect(biometricSetupOfferText().message).toContain('이 기기에만');
  });

  it('두 단추의 말이 서로 다르다', () => {
    const t = biometricSetupOfferText();
    expect(t.enable).not.toBe(t.later);
  });

  it('기본 이름은 「생체인증」이다', () => {
    expect(biometricSetupOfferText().title).toBe('생체인증으로 로그인');
  });
});

describe('biometricSetupResultNote', () => {
  it('네 결말이 서로 다른 말을 한다', () => {
    const notes = (['saved', 'auth-failed', 'no-token', 'store-failed'] as const).map((o) =>
      biometricSetupResultNote(o, '지문 인식'),
    );
    expect(new Set(notes).size).toBe(4);
  });

  it('★「넣지 못했다」를 「다시 로그인하라」로 적지 않는다(§178)★', () => {
    // 다시 로그인해도 같은 곳에서 또 멎는다 — 고객이 할 일이 다르다.
    expect(biometricSetupResultNote('store-failed')).not.toContain('로그인');
    expect(biometricSetupResultNote('no-token')).toContain('로그인');
  });

  it('저장에 실패한 회도 「켰습니다」로 적지 않는다', () => {
    expect(biometricSetupResultNote('store-failed')).not.toContain('켰습니다');
  });

  it('★켜지지 않은 회를 「켰습니다」로 적지 않는다(§178)★', () => {
    expect(biometricSetupResultNote('auth-failed')).not.toContain('켰습니다');
    expect(biometricSetupResultNote('no-token')).not.toContain('켰습니다');
    expect(biometricSetupResultNote('saved')).toContain('켰습니다');
  });

  it('안 된 회에는 어디서 다시 켜는지를 말해 준다', () => {
    expect(biometricSetupResultNote('auth-failed')).toContain('설정');
    expect(biometricSetupResultNote('no-token')).toContain('설정');
  });
});

/**
 * 민 결과 → 고객에게 적는 말.
 *
 * ★왜 생겼나(2026-09-16, 조각 ᵇⁱᵒ-c²)★ `auth.pushSecureRefreshNow()` 가 참/거짓
 * 하나만 돌려줘서, 로그인 화면은 「밀 토큰이 아예 없다」와 「들고는 있는데 못
 * 넣었다」를 못 갈라 **둘 다** 「다시 로그인한 뒤 설정 화면에서 켜 주세요」로
 * 적었다. 키체인이 잠겨 못 넣은 회에 그 말대로 한 고객은 멀쩡한 세션을 버리고
 * 같은 자리에서 또 멎는다.
 */
describe('secureRefreshPushOutcome — 민 결과를 고객의 말로', () => {
  it('넣었으면 「켰습니다」로 간다', () => {
    expect(secureRefreshPushOutcome('stored')).toBe('saved');
    expect(biometricSetupResultNote(secureRefreshPushOutcome('stored'))).toContain('켰습니다');
  });

  it('★못 넣은 회를 「다시 로그인하라」고 하지 않는다★', () => {
    const note = biometricSetupResultNote(secureRefreshPushOutcome('store-failed'));
    expect(secureRefreshPushOutcome('store-failed')).toBe('store-failed');
    expect(note).not.toContain('로그인');
    expect(note).not.toContain('켰습니다');
  });

  it('토큰이 아예 없는 회에는 다시 로그인하라고 한다 — 그때는 그 말이 맞다', () => {
    const note = biometricSetupResultNote(secureRefreshPushOutcome('no-token'));
    expect(note).toContain('로그인');
  });

  it('★두 사유의 문구가 서로 다르다★ 같은 말이면 가른 보람이 없다', () => {
    expect(biometricSetupResultNote(secureRefreshPushOutcome('no-token'))).not.toBe(
      biometricSetupResultNote(secureRefreshPushOutcome('store-failed')),
    );
  });
});

/**
 * 로그인 화면의 「켜기」 갈래 (소스 대조).
 * ★왜 소스인가★ `app/login.tsx` 는 vitest 렌더 대상이 아니다. 판정·문구는 위에서
 * 순수 함수로 재지만, «그 답을 실제로 쓰는가» 는 화면 파일에만 있다 — 이 결함이
 * 바로 그 자리였다(사유를 받아 놓고 `no-token` 으로 뭉갰다).
 */
describe('로그인 화면의 생체 켜기 갈래 (소스 대조)', () => {
  const login = readFileSync(join(__dirname, '..', '..', 'app', 'login.tsx'), 'utf-8');
  const code = login.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  it('민 사유를 그대로 문구로 옮긴다 — 뭉개지 않는다', () => {
    expect(code).toContain('secureRefreshPushOutcome(push)');
    expect(code).toContain("push !== 'stored'");
  });

  it('★사유를 받고도 `no-token` 으로 못박지 않는다★', () => {
    expect(code).not.toContain("biometricSetupResultNote('no-token'");
  });
});

/**
 * 「켜기」를 눌렀는데 **아무 말도 안 나오던** 자리 — 조각 ᵖᵖʳᶠ-a¹ᵃ¹′ᵅ¹ᵇ.
 *
 * ★근거(2026-09-19 · 소스로 셌다)★ `offerBiometricSetup` 의 바깥 `try` 는
 * `Alert.alert(…)` 을 부르고 **끝난다** — `onPress` 는 그 뒤에 RN 이 따로
 * 부르므로 그 try 에 **안 잡혀 있었다.** 그 안의 `authenticate()` ·
 * `setEnabled(true)` · `pushSecureRefreshNow()` 가 던지면 고객은 [켜기] 를
 * 눌렀는데 아무 말도 못 들었고, `setEnabled(true)` 뒤에 멎은 회에는
 * **켜진 채 저장처가 비어** 다음 로그인의 인증창이 반드시 실패했다.
 * 설정 화면의 토글도 `authenticate()` 만은 같은 병이었다(`Switch.onToggle`
 * 이라 던져도 아무도 안 받는다).
 */
describe('auth-failed 에 사유를 실을 수 있다 — 「안 맞았다」와 「물어보다 멎었다」', () => {
  it('★사유를 안 준 회에는 종전과 한 글자도 다르지 않다(§178)★', () => {
    expect(biometricSetupResultNote('auth-failed', 'Face ID')).toBe(
      'Face ID 확인이 되지 않아 켜지 않았습니다. 설정 화면에서 다시 켤 수 있습니다.',
    );
    expect(biometricSetupResultNote('auth-failed', 'Face ID', '')).toBe(
      biometricSetupResultNote('auth-failed', 'Face ID'),
    );
    expect(biometricSetupResultNote('auth-failed', 'Face ID', null)).toBe(
      biometricSetupResultNote('auth-failed', 'Face ID'),
    );
  });

  it('사유를 준 회에는 그 한 줄이 그대로 붙는다 — 문의할 때 유일한 단서다', () => {
    const note = biometricSetupResultNote('auth-failed', 'Face ID', 'LocalAuthentication 모듈 없음');
    expect(note).toContain('LocalAuthentication 모듈 없음');
    expect(note).toContain('설정');
    expect(note).not.toContain('켰습니다');
  });

  it('★멎은 회와 안 맞은 회가 서로 다른 말을 한다★ 같으면 가른 보람이 없다', () => {
    expect(biometricSetupResultNote('auth-failed', 'Face ID', '키스토어 잠김')).not.toBe(
      biometricSetupResultNote('auth-failed', 'Face ID'),
    );
  });
});

describe('「켜기」를 눌렀을 때 멎어도 말이 나온다 (소스 대조)', () => {
  const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const login = strip(readFileSync(join(__dirname, '..', '..', 'app', 'login.tsx'), 'utf-8'));
  const settings = strip(readFileSync(join(__dirname, '..', '..', 'app', 'settings.tsx'), 'utf-8'));

  /** ★뽑개가 실제로 그 자리를 읽는지부터 잰다★ 범위를 안 재면 조용히 통과한다. */
  const onPress = login.slice(login.indexOf('text: text.enable'), login.indexOf('const handleLogin'));
  const toggle = settings.slice(
    settings.indexOf('async function handleBiometricToggle'),
    settings.indexOf('async function runSignOutCleanup'),
  );

  it('뽑개 범위가 실제로 그 갈래를 담는다', () => {
    expect(onPress.length).toBeGreaterThan(200);
    expect(onPress).toContain('biometricService.authenticate()');
    expect(onPress).toContain('pushSecureRefreshNow()');
    expect(toggle.length).toBeGreaterThan(200);
    expect(toggle).toContain('biometricService.authenticate()');
  });

  it('★로그인 화면: 세 걸음이 전부 try 안에 있다★ 하나라도 맨몸이면 침묵이다', () => {
    // `authenticate()` 는 자기 try 를, 나머지 둘은 뒤 try 를 함께 쓴다.
    expect(onPress).toMatch(/try\s*\{\s*passed = await biometricService\.authenticate\(\)/);
    expect(onPress).toMatch(/try\s*\{[\s\S]*await biometricService\.setEnabled\(true\)/);
    expect(onPress).toMatch(/\}\s*catch\s*\(e\)\s*\{[\s\S]*biometricWriteFailNote\('enable', e/);
  });

  it('★켠 뒤에 멎은 회는 도로 끈다★ 안 되는 것을 켜졌다고 두지 않는다(§178)', () => {
    const tail = onPress.slice(onPress.lastIndexOf('catch (e)'));
    expect(tail).toContain('setEnabled(false)');
  });

  it('로그인 화면: 물어보다 멎은 회는 사유를 싣는다', () => {
    expect(onPress).toMatch(/biometricSetupResultNote\('auth-failed', type, biometricFailReason\(e\)\)/);
  });

  it('★설정 토글도 같은 벌이다★ `onToggle` 이 던지면 아무도 안 받는다', () => {
    expect(toggle).toMatch(/try\s*\{\s*passed = await biometricService\.authenticate\(\)/);
    expect(toggle).toMatch(/biometricSetupResultNote\('auth-failed', bio\.label, biometricFailReason\(e\)\)/);
  });

  it('두 화면이 «같은 문구 한 벌»을 쓴다 — 따로 짓지 않는다', () => {
    expect(onPress).not.toMatch(/Alert\.alert\([^)]*'[^']*켜지 않았습니다/);
    expect(toggle).not.toMatch(/Alert\.alert\([^)]*'[^']*켜지 않았습니다/);
  });
});

describe('biometricSetupOfferText — 「물어봤다」를 못 찍은 회', () => {
  it('★안 준 회에는 한 글자도 안 바뀐다★ 종전과 같은 말이다', () => {
    expect(biometricSetupOfferText('Face ID', {}).message).toBe(
      biometricSetupOfferText('Face ID').message,
    );
    expect(biometricSetupOfferText('Face ID', { askedMarkFailed: false }).message).toBe(
      biometricSetupOfferText('Face ID').message,
    );
  });

  it('못 찍은 회에는 «또 여쭐 수 있다»를 적는다 — 잔소리로 보이지 않게', () => {
    const msg = biometricSetupOfferText('Face ID', { askedMarkFailed: true }).message;
    expect(msg).toContain('또 여쭐 수 있습니다');
    expect(msg).toContain('Face ID');
    // 앞의 두 줄은 그대로 살아 있다 — 덧붙이는 것이지 갈아치우는 것이 아니다.
    expect(msg).toContain('이 기기에만');
    expect(msg.startsWith(biometricSetupOfferText('Face ID').message)).toBe(true);
  });

  it('머리글과 버튼 글자는 그대로다', () => {
    const t = biometricSetupOfferText('지문', { askedMarkFailed: true });
    expect(t.title).toBe('지문으로 로그인');
    expect(t.enable).toBe('켜기');
    expect(t.later).toBe('나중에');
  });
});

describe('「물어봤다」를 못 찍어도 팝업은 뜬다 (소스 대조)', () => {
  const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const login = strip(readFileSync(join(__dirname, '..', '..', 'app', 'login.tsx'), 'utf-8'));

  /** ★뽑개가 실제로 «묻는 자리»를 담는지부터 잰다★ 범위를 안 재면 조용히 통과한다. */
  const offer = login.slice(
    login.indexOf('const offerBiometricSetup'),
    login.indexOf('const handleLogin'),
  );

  it('뽑개 범위가 실제로 묻는 자리를 담는다', () => {
    expect(offer.length).toBeGreaterThan(400);
    expect(offer).toContain('biometricService.markSetupAsked()');
    expect(offer).toContain('Alert.alert(text.title, text.message');
  });

  it('★찍기가 멎어도 묻기는 간다★ 바깥 try 가 삼키면 팝업이 아예 안 뜬다', () => {
    expect(offer).toMatch(
      /try\s*\{\s*await biometricService\.markSetupAsked\(\);\s*\}\s*catch\s*\{\s*askedMarkFailed = true;/,
    );
    expect(offer.indexOf('markSetupAsked')).toBeLessThan(
      offer.indexOf('Alert.alert(text.title, text.message'),
    );
  });

  it('★수단 이름을 못 물어봐도 묻기는 간다★ 그 회는 총칭으로 적는다(§178)', () => {
    expect(offer).toMatch(/try\s*\{\s*type = await biometricService\.getType\(\);\s*\}\s*catch/);
    expect(offer).toMatch(/let type = '생체인증';/);
  });

  it('못 찍은 사실이 실제로 팝업 문구까지 간다 — 안 쓰면 적어도 소용없다', () => {
    expect(offer).toContain('biometricSetupOfferText(type, { askedMarkFailed })');
  });
});

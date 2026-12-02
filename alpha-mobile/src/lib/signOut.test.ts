/**
 * signOut — 「나가는 길」 한 벌 (조각 ᵈʳᵛ-ʰᵈʳˢᵘᵖ¹ · 2026-09-30)
 *
 * ★이 시험이 왜 생겼나★ 상단줄 [로그아웃] 은 다섯 탭 전부에서 죽어 있었고, 살리려면
 * 설정 화면의 나가는 길을 **한 벌로** 떼어야 했다. 뗀 뒤에 달라지면 안 되는 것 —
 * ⑴ 확인 물음 문구 ⑵ 뒷정리 두 걸음이 각자 잡힌다 ⑶ 멎어도 로그인 화면으로 간다.
 */
import { describe, it, expect } from 'vitest';
import {
  LOGIN_PATH,
  SIGN_OUT_TITLE,
  SIGN_OUT_CONFIRM_BODY,
  SIGN_OUT_CANCEL_LABEL,
  SIGN_OUT_OK_LABEL,
  confirmSignOut,
  runSignOutCleanup,
  resolveBiometricEnabled,
  type SignOutButton,
} from './signOut';

type AlertCall = { title: string; message?: string; buttons?: SignOutButton[] };

function harness(opts: {
  endSession?: () => Promise<unknown>;
  clearStoredLogin?: () => Promise<unknown>;
  readBiometricEnabled?: () => Promise<boolean | null>;
  biometricEnabled?: boolean | null;
}) {
  const alerts: AlertCall[] = [];
  const gone: number[] = [];
  const calls: string[] = [];
  const deps = {
    endSession: opts.endSession ?? (async () => { calls.push('endSession'); }),
    clearStoredLogin: opts.clearStoredLogin ?? (async () => { calls.push('clearStoredLogin'); }),
    ...(opts.readBiometricEnabled ? { readBiometricEnabled: opts.readBiometricEnabled } : {}),
    ...(opts.biometricEnabled !== undefined ? { biometricEnabled: opts.biometricEnabled } : {}),
    alert: (title: string, message?: string, buttons?: SignOutButton[]) =>
      alerts.push({ title, message, buttons }),
    goToLogin: () => { gone.push(1); },
  };
  return { deps, alerts, gone, calls };
}

/** 확인 물음에서 [로그아웃] 을 누른다. */
async function pressOk(h: ReturnType<typeof harness>) {
  const ok = h.alerts[0].buttons!.find((b) => b.style === 'destructive')!;
  await ok.onPress!();
}

describe('확인 물음 — ★새 어휘 0글자★ 설정 화면이 쓰던 글자 그대로다', () => {
  it('제목·본문·버튼 두 개', () => {
    const h = harness({});
    confirmSignOut(h.deps);
    expect(h.alerts).toHaveLength(1);
    expect(h.alerts[0].title).toBe(SIGN_OUT_TITLE);
    expect(h.alerts[0].message).toBe(SIGN_OUT_CONFIRM_BODY);
    expect(h.alerts[0].buttons!.map((b) => b.text)).toEqual([SIGN_OUT_CANCEL_LABEL, SIGN_OUT_OK_LABEL]);
  });

  it('글자가 종전 그대로다', () => {
    expect(SIGN_OUT_TITLE).toBe('로그아웃');
    expect(SIGN_OUT_CONFIRM_BODY).toBe('로그아웃하시겠습니까?');
    expect(SIGN_OUT_CANCEL_LABEL).toBe('취소');
    expect(SIGN_OUT_OK_LABEL).toBe('로그아웃');
    expect(LOGIN_PATH).toBe('/login');
  });

  it('★묻기만 해서는 아무것도 안 한다★ [취소] 갈래는 나가지 않는다', () => {
    const h = harness({});
    confirmSignOut(h.deps);
    const cancel = h.alerts[0].buttons!.find((b) => b.style === 'cancel')!;
    expect(cancel.onPress).toBeUndefined();
    expect(h.calls).toEqual([]);
    expect(h.gone).toHaveLength(0);
  });
});

describe('평소 회 — 두 걸음 다 되면 한 글자도 안 늘어난다', () => {
  it('걸음을 «순서대로» 밟고, 덧붙는 알림 0건, 로그인 화면으로 1회', async () => {
    const h = harness({});
    confirmSignOut(h.deps);
    await pressOk(h);
    expect(h.calls).toEqual(['endSession', 'clearStoredLogin']);
    expect(h.alerts).toHaveLength(1);   // 확인 물음 하나뿐
    expect(h.gone).toHaveLength(1);
  });
});

describe('★뒷정리가 멎어도 나가는 길은 막지 않는다★', () => {
  it('앞 걸음이 멎어도 뒤 걸음을 하고, 사실대로 한 줄 적고, 나간다', async () => {
    const seen: string[] = [];
    const h = harness({
      endSession: async () => { throw new Error('AsyncStorage full'); },
      clearStoredLogin: async () => { seen.push('clearStoredLogin'); },
      biometricEnabled: false,
    });
    confirmSignOut(h.deps);
    await pressOk(h);
    expect(seen).toEqual(['clearStoredLogin']);   // 앞이 멎어도 뒤는 했다
    expect(h.alerts).toHaveLength(2);
    expect(h.alerts[1].title).toBe(SIGN_OUT_TITLE);
    expect(h.alerts[1].message).toContain('로그인 기록을 지우지 못했습니다');
    expect(h.alerts[1].message).toContain('AsyncStorage full');
    expect(h.gone).toHaveLength(1);
  });

  it('뒤 걸음이 멎은 회도 똑같이 나간다', async () => {
    const h = harness({
      clearStoredLogin: async () => { throw new Error('keystore invalidated'); },
      biometricEnabled: true,
    });
    confirmSignOut(h.deps);
    await pressOk(h);
    expect(h.alerts[1].message).toContain('저장해 둔 로그인 정보를 지우지 못했습니다');
    // 켜 둔 사람에게는 없는 버튼을 가리키지 않는다(`signOutCleanupNote` 가 가른다).
    expect(h.alerts[1].message).toContain('생체인증을 끄면');
    expect(h.gone).toHaveLength(1);
  });

  it('둘 다 멎어도 나간다 — ★이동이 0회가 되는 회는 없다★', async () => {
    const h = harness({
      endSession: async () => { throw new Error('boom'); },
      clearStoredLogin: async () => { throw new Error('bang'); },
    });
    confirmSignOut(h.deps);
    await pressOk(h);
    expect(h.gone).toHaveLength(1);
  });
});

describe('생체인증을 켜 두었는가 — 아는 쪽이 이긴다', () => {
  it('넘어온 값이 있으면 읽지 않는다(설정 화면 갈래)', async () => {
    let read = 0;
    const v = await resolveBiometricEnabled({
      endSession: async () => {},
      clearStoredLogin: async () => {},
      readBiometricEnabled: async () => { read += 1; return true; },
      biometricEnabled: false,
    });
    expect(v).toBe(false);
    expect(read).toBe(0);
  });

  it('안 넘어오면 읽는다(상단줄 갈래)', async () => {
    const v = await resolveBiometricEnabled({
      endSession: async () => {},
      clearStoredLogin: async () => {},
      readBiometricEnabled: async () => true,
    });
    expect(v).toBe(true);
  });

  it('★못 읽으면 `null` 이다 — 모르는 것을 아는 척하지 않는다(§178)★', async () => {
    const v = await resolveBiometricEnabled({
      endSession: async () => {},
      clearStoredLogin: async () => {},
      readBiometricEnabled: async () => { throw new Error('no keystore'); },
    });
    expect(v).toBeNull();
  });

  it('읽을 길조차 없으면 `null` 이다', async () => {
    const v = await resolveBiometricEnabled({
      endSession: async () => {},
      clearStoredLogin: async () => {},
    });
    expect(v).toBeNull();
  });
});

describe('runSignOutCleanup — 값으로 돌아오고, 던지지 않는다', () => {
  it('다 되면 빈 값', async () => {
    const failed = await runSignOutCleanup({
      endSession: async () => {},
      clearStoredLogin: async () => {},
    });
    expect(failed).toEqual({});
  });

  it('던진 것이 `undefined` 여도 사유를 만들어 둔다', async () => {
    const failed = await runSignOutCleanup({
      // eslint-disable-next-line no-throw-literal
      endSession: async () => { throw undefined; },
      clearStoredLogin: async () => {},
    });
    expect(failed.session).toBeInstanceOf(Error);
  });
});

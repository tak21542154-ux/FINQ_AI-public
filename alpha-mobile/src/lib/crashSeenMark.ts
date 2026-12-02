/**
 * crashSeenMark(폰) — 「오류 화면이 **떴다**」는 쪽지 (2026-09-24, 조각 ᵈʳᵛ-h⁴ᵐ⁶¹)
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다★
 * · 폰 오류 화면의 되풀이 줄(`crashRepeatNote`)이 고객에게 시키는 길은
 *   [다시 시도] → **앱을 완전히 껐다 다시 열기** → 「오류신고·건의」 셋이다.
 * · 그런데 그 길로 돌아온 고객에게 할 말이 **0줄**이었다. 다시 뜬 앱의 경계는
 *   메모리가 비어 있고, 담아 둔 것은 횟수(`recentErrorsStore` 의 7일치)뿐이라
 *   **무엇 때문에 올랐는지**를 모른다 — 어제 두 번 터진 것과 「방금 앱을 껐다
 *   켰는데 또 터진 것」이 똑같이 2다. 그래서 화면은 처음과 한 글자도 다르지 않게
 *   또 「앱을 완전히 껐다 다시 열어 주세요」라고 적었다. 방금 그것을 해 본 사람에게다.
 * · ★PC 는 이미 말한다★ `alpha-desktop/src/lib/crashSeenMark.ts`(조각 ⓐ-1ᵃ²′) —
 *   같은 규칙·같은 판정이다. 「한쪽이 이미 고친 자국」 부류다.
 *
 * ★왜 「앱 시작」을 쪽지로 삼지 않았나★ 앱이 뜨는 것은 오류와 무관한 일이 훨씬
 * 많다 — 그것을 쪽지로 삼으면 어제 잘 쓰고 끈 고객이 오늘 처음 만난 오류에까지
 * 「다시 열어도 안 풀렸다」가 붙는다. 담는 때는 **오류 화면이 뜬 그때**다.
 *
 * ★같은 앱이 켜져 있는 동안은 «다시 뜬 것»이 아니다★ [다시 시도] 는 expo-router 의
 * `retry` 라 같은 실행 안에서 경계가 두 번 잡을 수 있다. 그때 「앱이 다시 뜬 뒤에도」
 * 라고 적으면 **일어나지 않은 일**이다. 그래서 쪽지에 이 실행 한 판의 id
 * (`appSessionId`)를 함께 담고, **담을 때와 다른 판에서 읽혔을 때만** 참이다.
 *
 * ★§178 — 지어내지 않는다★
 * · 담는 것은 **열쇠·판 id·시각**뿐이다. 스택·계좌·종목을 여기 담지 않는다.
 * · **열쇠가 같을 때만** 참이다 — 다시 열어 «다른» 오류가 났다면 그것은 다시 열어도
 *   안 풀린 것이 아니라 다른 사고다.
 * · 읽는 즉시 지운다(한 번 쓰고 버린다). 안 지우면 나중에 우연히 같은 열쇠가 났을 때
 *   「다시 열어도」를 지어낸다.
 * · 저장소가 막혀 못 남기면 **없던 일**이다(조용히 false).
 * · **7일**이 지난 쪽지는 버린다 — 「최근 오류」 보관기간(`RECENT_ERRORS_MAX_AGE_MS`)과
 *   같은 자다. 그보다 오래된 것을 인과로 읽지 않는다.
 */

/** `AsyncStorage` 중 우리가 쓰는 것만. 테스트가 가짜를 넣을 수 있게 좁게 잡았다. */
export type AsyncStorageLike = {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
};

/** 버전을 붙인다 — 모양이 바뀌면 옛 값을 오해하지 않고 그냥 버린다. */
export const CRASH_SEEN_MARK_KEY = 'finq.crashSeenMark.v1';

/** 7일. `RECENT_ERRORS_MAX_AGE_MS` 와 같은 자다. */
export const CRASH_SEEN_MARK_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * 앱 한 판(= 앱을 완전히 껐다 다시 열면 갈리는 단위)을 가리키는 id.
 *
 * ★모듈이 한 번만 평가되는 것에 기댄다★ `import` 한 쪽이 몇 곳이든 값은 하나다.
 * Hermes 에는 `crypto.randomUUID` 가 없을 수 있어 돌아갈 자리를 남긴다 —
 * 여기서 터지면 마지막 화면이 죽는다.
 */
const SESSION_ID: string = (() => {
  try {
    const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
    if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  } catch {
    /* 아래로 */
  }
  return `s${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
})();

export function appSessionId(): string {
  return SESSION_ID;
}

/**
 * 저장된 글자 → 「이 열쇠의 오류 화면을 **다른 판에서** 봤는가」.
 * 못 읽거나·열쇠가 다르거나·같은 판이거나·오래됐으면 **false**.
 *
 * ★미래 시각은 봐 준다★ 고객이 폰 시계를 바꿨을 수 있다. 본 것은 본 것이라 시계
 * 때문에 방금 남긴 쪽지를 버리지 않는다 — 반대쪽(오래된 것)만 버린다
 * (`supportOpenRequest`·PC `crashSeenMark` 와 같은 규칙이다).
 */
export function parseCrashSeenMark(
  raw: string | null | undefined,
  key: string,
  sessionId: string,
  nowMs: number,
  opts: { maxAgeMs?: number } = {},
): boolean {
  const maxAgeMs = opts.maxAgeMs ?? CRASH_SEEN_MARK_MAX_AGE_MS;
  if (!raw || !key) return false;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return false;
  }
  if (!parsed || typeof parsed !== 'object') return false;
  const o = parsed as Record<string, unknown>;
  if (typeof o.key !== 'string' || o.key !== key) return false;
  // ★판 id 를 못 읽으면 false★ 같은 판에서 본 것인지 아닌지를 **모르는** 것이므로,
  //   「앱이 다시 떴다」고 말하지 않는다(§178 — 모르는 것을 참으로 세지 않는다).
  if (typeof o.sessionId !== 'string' || !o.sessionId) return false;
  if (o.sessionId === sessionId) return false;
  const atMs = o.atMs;
  if (typeof atMs !== 'number' || !Number.isFinite(atMs)) return false;
  return nowMs - atMs <= maxAgeMs;
}

export function serializeCrashSeenMark(key: string, sessionId: string, nowMs: number): string {
  return JSON.stringify({ v: 1, key, sessionId, atMs: nowMs });
}

/**
 * 「이 오류 화면을 봤다」를 남긴다. **남기지 못하면 `false`** — 부른 쪽이 거짓말을
 * 안 하게. 남기든 못 남기든 화면은 그대로 뜬다(쪽지는 부수적이다).
 */
export async function markCrashSeen(
  storage: AsyncStorageLike | null | undefined,
  key: string,
  nowMs: number,
  sessionId: string = SESSION_ID,
): Promise<boolean> {
  if (!storage || !key) return false;
  try {
    await storage.setItem(CRASH_SEEN_MARK_KEY, serializeCrashSeenMark(key, sessionId, nowMs));
    return true;
  } catch {
    // 용량 초과·저장 차단.
    return false;
  }
}

/**
 * 쪽지를 **집어 가며 지운다**. 열쇠가 달라도 지운다 — 다시 열어 다른 오류가 났다면
 * 그 쪽지는 쓸모를 잃었고, 남겨 두면 나중에 우연히 같은 열쇠가 났을 때 「다시
 * 열어도」를 지어낸다(PC `takeCrashSeenMark` 와 같은 규칙).
 */
export async function takeCrashSeenMark(
  storage: AsyncStorageLike | null | undefined,
  key: string,
  nowMs: number,
  opts: { maxAgeMs?: number; sessionId?: string } = {},
): Promise<boolean> {
  if (!storage) return false;
  let raw: string | null = null;
  try {
    raw = await storage.getItem(CRASH_SEEN_MARK_KEY);
  } catch {
    return false;
  }
  if (raw === null) return false;
  try {
    await storage.removeItem(CRASH_SEEN_MARK_KEY);
  } catch {
    // 못 지워도 판정은 그대로 한다(다음 번에 오래돼서 걸러진다).
  }
  return parseCrashSeenMark(raw, key, opts.sessionId ?? SESSION_ID, nowMs, opts);
}

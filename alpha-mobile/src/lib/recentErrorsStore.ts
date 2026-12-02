/**
 * recentErrorsStore — 「최근 오류」를 **앱을 껐다 켜도** 남게 담아 두는 자리 — 폰
 * (2026-09-10, 조각 ⓑ-1‴)
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다★ 앞 조각들(`7f2f4306a`·`7a35838a2`)이 오류를
 * 담게 만들었지만 담는 곳이 **메모리뿐**이었다(`recentErrors` 의 `new Map()` 하나).
 * 그런데 앱이 통째로 멈췄을 때 폰에서 고객이 하는 일은 **앱을 끄는 것**이다 — PC 처럼
 * [앱 새로고침] 버튼조차 없다(`AppErrorBoundary`, 폰 판). 끄는 순간 게시판에 적으려고
 * 담아 둔 오류가 통째로 사라졌다. 이 파일이 생기기 전 폰에서 오류를 `AsyncStorage`
 * 에 남기는 곳 grep **0건**.
 *
 * ★PC 와 갈리는 자리는 하나뿐★ PC 는 `localStorage`(동기), 폰은 `AsyncStorage`
 * (비동기)다. **보관 규칙은 PC 에서 정한 것을 그대로 따른다**(`alpha-desktop/src/lib/
 * recentErrorsStore.ts`, 조각 ⓑ-2‴) — 같은 사실을 기기마다 다르게 정하지 않는다.
 * · **이 폰 안에만 둔다.** 서버로 보내지 않는다(보내는 코드는 이 앱에 아직 0건).
 * · **7일** 지난 줄은 읽을 때 버린다.
 * · 개수 한도는 **여기서 정하지 않는다** — 담는 규칙(`recentErrors` 의 20건)이 하나여야
 *   저장한 것과 화면에 있는 것이 갈리지 않는다.
 * · 담는 것은 **이미 고객 화면에 떴던 문장**과 시각·횟수뿐이다. 종목명·금액·계좌를
 *   따로 담지 않는다(§178 개인정보 최소화).
 *
 * ★§178 — 못 읽으면 지어내지 않는다★ 저장된 값이 깨졌거나 모양이 다르면 **빈 목록**
 * 으로 시작한다. 반쯤 읽어서 있는 것처럼 꾸미지 않는다. 저장에 실패해도(용량 초과·
 * 저장소 차단) 앱은 한 군데도 안 멈춘다 — 기록은 부수적이다.
 */

import type { RecentError } from './recentErrors';

/** 버전을 붙인다 — 모양이 바뀌면 옛 값을 조용히 오해하지 않고 그냥 버린다. PC 와 같은 이름이다. */
export const RECENT_ERRORS_STORAGE_KEY = 'finq.recentErrors.v1';

/** 7일. 게시판에 옮겨 적으려고 두는 것이라 그보다 길게 쥐지 않는다. */
export const RECENT_ERRORS_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/** 한 줄 문장의 상한. 넘으면 잘라 담는다(무한히 커지는 것을 막는다). */
export const RECENT_ERROR_TEXT_MAX = 500;

/** `AsyncStorage` 중 우리가 쓰는 것만. 테스트가 가짜를 넣을 수 있게 좁게 잡았다. */
export type AsyncStorageLike = {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
};

export type RecentErrorStore = {
  /** 담아 둔 것을 **오래된 것부터** 돌려준다. 보관기간이 지난 줄은 여기서 버린다. */
  load: (nowMs: number) => Promise<RecentError[]>;
  /** 오래된 것부터 받은 목록을 그대로 담는다. 빈 목록이면 저장소에서 지운다. */
  save: (items: RecentError[]) => Promise<void>;
};

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

/** 한 줄을 검사해 온전한 것만 돌려준다. 조금이라도 모양이 다르면 `null`(버린다). */
function parseOne(raw: unknown): RecentError | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const key = typeof o.key === 'string' ? o.key : '';
  const text = typeof o.text === 'string' ? o.text : '';
  if (!key || !text) return null;
  if (!isFiniteNumber(o.lastAtMs)) return null;
  const lastAtMs = o.lastAtMs;
  // 처음 시각이 없거나 나중보다 크면 나중 시각으로 맞춘다(뒤집힌 값을 그대로 적으면
  // 「처음 …」 이 마지막보다 늦게 찍힌다).
  const firstRaw = isFiniteNumber(o.firstAtMs) ? o.firstAtMs : lastAtMs;
  const firstAtMs = firstRaw > lastAtMs ? lastAtMs : firstRaw;
  // 횟수는 **줄이지 않는다** — 모르면 1번으로 본다(일어난 것은 일어났다).
  const count = isFiniteNumber(o.count) && o.count >= 1 ? Math.floor(o.count) : 1;
  return {
    key,
    text: text.length > RECENT_ERROR_TEXT_MAX ? text.slice(0, RECENT_ERROR_TEXT_MAX) : text,
    firstAtMs,
    lastAtMs,
    count,
  };
}

/**
 * 저장된 글자 → 목록(**오래된 것부터**). 못 읽으면 빈 목록이다.
 *
 * ★미래 시각은 버리지 않는다★ 고객이 폰 시계를 바꾼 것일 수 있고, 실제로 일어난 일을
 * 시계 때문에 지우면 게시판에 적을 재료가 사라진다. 개수는 담는 쪽이 한도로 막는다.
 */
export function parseStoredErrors(
  raw: string | null | undefined,
  nowMs: number,
  opts: { maxAgeMs?: number } = {},
): RecentError[] {
  const maxAgeMs = opts.maxAgeMs ?? RECENT_ERRORS_MAX_AGE_MS;
  if (!raw) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!parsed || typeof parsed !== 'object') return [];
  const items = (parsed as Record<string, unknown>).items;
  if (!Array.isArray(items)) return [];

  const kept: RecentError[] = [];
  const seen = new Set<string>();
  for (const one of items) {
    const it = parseOne(one);
    if (!it) continue;
    if (nowMs - it.lastAtMs > maxAgeMs) continue;
    // 같은 열쇠가 두 번 적혀 있으면 **나중 것**을 남긴다(뒤가 최신이다).
    if (seen.has(it.key)) {
      const at = kept.findIndex((k) => k.key === it.key);
      if (at >= 0) kept.splice(at, 1);
    }
    seen.add(it.key);
    kept.push(it);
  }
  return kept;
}

export function serializeStoredErrors(items: RecentError[]): string {
  return JSON.stringify({
    v: 1,
    items: items.map((it) => ({
      key: it.key,
      text:
        it.text.length > RECENT_ERROR_TEXT_MAX ? it.text.slice(0, RECENT_ERROR_TEXT_MAX) : it.text,
      firstAtMs: it.firstAtMs,
      lastAtMs: it.lastAtMs,
      count: it.count,
    })),
  });
}

/**
 * `AsyncStorage` 에 담는 자리. 저장소가 없거나 던지면 **아무 일도 안 하고 조용히 산다**
 * (기록 때문에 앱이 멈추면 고치려던 것보다 나쁘다).
 *
 * ★쓰기는 겹치지 않게 줄 세운다★ 폰의 저장은 비동기라 오류가 잇달아 나면 `setItem`
 * 이 서로 앞지를 수 있다 — 나중 것이 먼저 끝나면 **옛 목록이 최신을 덮는다**.
 * 마지막 것만 남기고 이어서 쓴다.
 */
export function createAsyncRecentErrorStore(
  storage: AsyncStorageLike | null,
  opts: { key?: string; maxAgeMs?: number } = {},
): RecentErrorStore {
  const key = opts.key ?? RECENT_ERRORS_STORAGE_KEY;
  let chain: Promise<void> = Promise.resolve();

  return {
    async load(nowMs) {
      if (!storage) return [];
      try {
        return parseStoredErrors(await storage.getItem(key), nowMs, opts);
      } catch {
        return [];
      }
    },
    save(items) {
      if (!storage) return Promise.resolve();
      // 넘겨받은 목록을 그 자리에서 글자로 굳힌다 — 줄 서서 기다리는 동안 원본이
      // 바뀌면 저장된 것과 화면에 있는 것이 갈린다.
      const body = items.length === 0 ? null : serializeStoredErrors(items);
      chain = chain.then(async () => {
        try {
          if (body === null) await storage.removeItem(key);
          else await storage.setItem(key, body);
        } catch {
          // 용량 초과·저장 차단. 담긴 것은 메모리에 그대로 있다.
        }
      });
      return chain;
    },
  };
}

/**
 * marketIndicesStore.ts — 코스피·코스닥 두 수를 ★앱 전체에서 한 번만★ 묻는다.
 *
 * ★왜 가게(store)인가 — 같은 화면에 그 두 칸이 ⟪둘⟫ 있기 때문이다★
 * `App.tsx` 는 상단 툴바(`TopToolbar:196`)와 하단 상태바(`StatusBar:355`)를 ★동시에★
 * 세운다. 두 곳이 제각기 폴링하면 ⑴ 같은 화면의 위·아래가 ★서로 다른 수★ 를 적는
 * 회가 생기고(묻는 시각이 다르다) ⑵ 1분에 두 번 묻는다. 그래서 ⟪묻는 쪽⟫ 을 이
 * 한 벌로 모으고, 그리는 쪽 둘은 ★같은 답★ 을 본다(§178 — 한 화면이 두 말을 하지
 * 않는다).
 *
 * ★모르는 것을 수로 적지 않는다★ 판정·글자는 전부 `statusBarView` 한 벌이 낸다.
 * 이 파일은 ⟪묻고 받은 것⟫(`MarketIndicesFetch`)만 들고 있고 해석은 0줄이다.
 */
import { authFetch } from "./auth";
import { MARKET_INDICES_ROUTE, type MarketIndicesFetch } from "./statusBarView";

/** 서버가 TTL 로 캐시한다 — 그보다 자주 물을 이유가 없다(하단 바가 쓰던 그 주기). */
export const MARKET_INDICES_POLL_MS = 60_000;
/** 한 번 묻는 데 기다리는 한도. 넘으면 ⟪답을 0글자 받은 회⟫ 다. */
export const MARKET_INDICES_TIMEOUT_MS = 6_000;

type Listener = (f: MarketIndicesFetch) => void;

/** ★아직 물어보지 않은 회를 『모른다』 로 시작한다★ 씨앗값 0 은 0개다(§178). */
let current: MarketIndicesFetch = { kind: "idle" };
const listeners = new Set<Listener>();
let timer: ReturnType<typeof setInterval> | null = null;
let inFlight = false;

function emit(next: MarketIndicesFetch): void {
  current = next;
  for (const cb of listeners) cb(next);
}

/** 지금 쥐고 있는 답. 새로 그리는 쪽이 ⟪처음 한 회⟫ 에 읽는다. */
export function marketIndicesSnapshot(): MarketIndicesFetch {
  return current;
}

/**
 * 한 번 묻는다. ★겹쳐 묻지 않는다★ — 앞 요청이 아직 안 끝났으면 그대로 둔다.
 */
export async function pollMarketIndices(): Promise<void> {
  if (inFlight) return;
  inFlight = true;
  try {
    const res = await authFetch(MARKET_INDICES_ROUTE, {
      signal: AbortSignal.timeout(MARKET_INDICES_TIMEOUT_MS),
    });
    let body: unknown;
    try {
      body = await res.json();
    } catch {
      body = undefined;
    }
    emit({ kind: "http", status: res.status, body });
  } catch {
    // ★못 물어봤음을 『보합』 으로 적지 않는다★
    emit({ kind: "network" });
  } finally {
    inFlight = false;
  }
}

/**
 * 그리는 쪽이 붙는다. ★첫 구독자가 폴링을 켜고 마지막 구독자가 끈다★ —
 * 두 바가 다 사라진 뒤에도 타이머가 도는 일이 없다.
 */
export function subscribeMarketIndices(cb: Listener): () => void {
  listeners.add(cb);
  cb(current);
  if (!timer) {
    timer = setInterval(() => void pollMarketIndices(), MARKET_INDICES_POLL_MS);
    void pollMarketIndices();
  }
  return () => {
    listeners.delete(cb);
    if (listeners.size === 0) {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
      // ★마지막 구독자가 사라질 때 ⟪물어보는 중⟫ 표시도 같이 내린다★
      // 안 내리면 재구독 첫 폴이 이 표시에 막혀 네트워크 호출 0건으로 조용히
      // 삼켜진다(Q-158) — 끝나지 않은 요청을 끊지는 않는다, 표시만 리셋.
      inFlight = false;
    }
  };
}

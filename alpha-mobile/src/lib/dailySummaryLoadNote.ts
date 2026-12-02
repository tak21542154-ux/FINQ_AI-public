// dailySummaryLoadNote — 홈 「오늘의 요약」 카드가 **일부만 못 불러온 회**에 적을 한 줄.
//
// ★고치기 전에는 그 회에 사유도 다시 시도할 자리도 0줄이었다(2026-09-24 · 조각 ᵈʳᵛ-o¹ᵇ¹⁵ᵃ¹ᵃ¹)★
// `components/DailySummaryCard.tsx` 는 조회 셋(`/api/account/summary` ·
// `/api/account/executed` · `/api/account/profit`)을 `Promise.allSettled` 로 같이 내고,
// **셋이 다 실패했을 때만**(`allCoreError`) 「요약을 불러오지 못했습니다 · 다시 시도」를
// 그린다. 하나·둘만 실패한 회에는 그 타일이 `—` 로 서는데(`executedCountScope.UNKNOWN` ·
// `—원`) 그 옆에 아무 말도 없다:
//  · 「오늘 날짜가 집계에 없습니다」는 `shouldShowTodayMissingNote` 가 `state === 'ready'`
//    일 때만 낸다(에러에 그 말을 겹치면 원인을 잘못 짚게 하므로 — 그 판정은 옳다).
//  · 집계 범위·환산·연습분 줄도 전부 `ready` 갈래에만 붙는다.
//  · 다시 시도 줄(`onPress={load}`)은 `allCoreError` 갈래 안에 있다.
// 그래서 고객은 `—` 하나를 보고 **왜 비었는지도, 어디를 눌러야 다시 부르는지도** 못 읽는다.
// 셋 중 하나만 죽는 것은 드문 일이 아니다 — 라우트가 서로 다르고
// (`/summary` 는 `Account` 표 · `/profit` 은 집계기) 실패 이유도 각각이다.
//
// ★말을 새로 짓지 않는다★ 이 한 줄이 쓰는 낱말은 둘 다 그 카드가 이미 그리는 글자다:
//  · 주어 — 타일 라벨 그대로(「오늘 체결」·「오늘 실현손익」·「평가손익」).
//  · 서술 — `SUMMARY_OFFLINE_TEXT` 의 그 문장(「…을 불러오지 못했습니다 · 다시 시도」).
// 라벨을 여기서 한 벌로 뽑아 카드가 그것을 쓰게 했다 — 손으로 적은 사본이 남으면
// 타일 이름을 고칠 때 이 줄만 옛 이름을 가리키게 된다.

// 사유 문장을 짓는 규칙은 한 벌뿐이다(아래 `summaryFailReasonText` 머리말).
import { apiErrorText } from './apiErrorText';

// 두 줄이 **한 문장을 나눠 쓴다** — 주어만 갈리고 서술은 같은 글자다.
// ★조사는 늘 「을」이다★ 주어가 되는 세 라벨이 전부 받침으로 끝난다
// (체결·손익·손익). 둘을 잇는 회도 끝 낱말이 그중 하나라 마찬가지다.
const OFFLINE_TAIL = '을 불러오지 못했습니다 · 다시 시도';

/** 셋 다 실패한 회의 줄 — 종전 문구 그대로다(`DailySummaryCard` 가 쓰던 그것). */
export const SUMMARY_OFFLINE_TEXT = `요약${OFFLINE_TAIL}`;

/** 타일 라벨 한 벌 — 카드도 이 값을 그린다(사본 0개). */
export const TILE_LABEL_EXECUTED = '오늘 체결';
export const TILE_LABEL_TODAY_REALIZED = '오늘 실현손익';
export const TILE_LABEL_EVAL = '평가손익';
export const TILE_LABEL_LIFETIME = '누적 실현손익';

/** 세 조회의 적재 상태. `DailySummaryCard` 의 `Load` 와 같은 말이다. */
export type LoadState = 'loading' | 'ready' | 'error';

/**
 * 「누적 실현손익」 조회(`GET /api/account/profit/lifetime`)의 적재 상태.
 *
 * ★왜 갈래가 하나 더인가(2026-09-26 · 소스로 셌다 · 추측 0건)★ 이 타일은 **못 받으면
 * 아예 안 그려진다**(`lifetimeRealizedCard.lifetimeCardView(null)` → `absent`). 그것은
 * 일부러 그렇게 둔 것이다 — 구버전 백엔드에 그 라우트가 없으면(404·405) 0원을 그리는
 * 쪽이 거짓이기 때문이다. 그런데 `DailySummaryCard` 는 **실패한 회도 같은 `null`** 로
 * 뭉갰다. 그래서 어제까지 서 있던 타일이 오늘 조용히 사라지고, 카드가 다른 세 타일에는
 * 붙여 주는 「…을 불러오지 못했습니다 · 다시 시도」 줄도 이 칸에는 0줄이었다 —
 * 고객은 누적 실현손익이 «없어진 것» 인지 «못 불러온 것» 인지 읽을 수 없었다(§178).
 *
 * ★그래서 둘을 가른다★ `absent` 는 그 라우트가 없는 서버라 **아무 말도 안 한다**
 * (종전과 한 글자도 같다). `error` 는 닿지 못했거나 서버가 거절한 회라 **말한다.**
 */
export type LifetimeLoadState = LoadState | 'absent';

/**
 * 누적 실현손익 조회가 **거절된 회**의 갈래. 부르는 자리는 그 회에만 쓴다.
 *
 * ★404·405 를 「못 불러왔다」로 말하지 않는다★ 그 둘은 서버에 그 라우트가 **없는**
 * 것이라(구버전 백엔드) 고객이 다시 눌러도 같은 답이 온다 — 없는 칸을 못 불러왔다고
 * 하면 그것이 거짓이고, 고객은 풀리지 않을 것을 몇 번이고 누른다.
 * 같은 문턱을 `backendReadyNote` 가 이미 쓴다(`status === 404 || status === 405`).
 *
 * ★상태코드가 없는 회는 `error` 다★ 서버에 닿지도 못한 갈래(`Network request failed`)는
 * `apiErrorStatus` 가 `null` 을 준다. 그 회는 다시 눌러 풀릴 수 있으므로 말해야 한다.
 */
export function lifetimeRejectedState(status: number | null): LifetimeLoadState {
  return status === 404 || status === 405 ? 'absent' : 'error';
}

export interface DailySummaryLoadInput {
  /** `GET /api/account/summary` — 평가손익 타일. */
  summary: LoadState;
  /** `GET /api/account/executed` — 오늘 체결 타일. */
  executed: LoadState;
  /** `GET /api/account/profit` — 오늘 실현손익 타일. */
  profit: LoadState;
  /**
   * `GET /api/account/profit/lifetime` — 누적 실현손익 타일.
   *
   * ★없어도 된다★ 안 넘기면 종전과 한 글자도 같다 — 이 칸을 모르는 부르는 자리가
   * 조용히 뜻이 바뀌지 않게 한다.
   */
  lifetime?: LifetimeLoadState;
}

/**
 * 못 불러온 타일의 이름들. **카드에 그려지는 차례**(오늘 체결 → 오늘 실현손익 →
 * 평가손익)로 낸다 — 고객이 `—` 를 본 순서와 줄의 순서가 어긋나면 어느 칸 이야기인지
 * 다시 세어야 한다.
 */
export function failedTileLabels(input: DailySummaryLoadInput): string[] {
  const out: string[] = [];
  if (input.executed === 'error') out.push(TILE_LABEL_EXECUTED);
  if (input.profit === 'error') out.push(TILE_LABEL_TODAY_REALIZED);
  // 「누적 실현손익」은 격자에서 **오늘 실현손익 다음·평가손익 앞**에 그려진다
  // (`DailySummaryCard` 의 타일 순서 그대로). `absent` 는 그 라우트가 없는 서버라
  // 말할 것이 없다 — 못 받은 것이 아니라 애초에 없는 칸이다.
  if (input.lifetime === 'error') out.push(TILE_LABEL_LIFETIME);
  if (input.summary === 'error') out.push(TILE_LABEL_EVAL);
  return out;
}

/**
 * 셋이 **다** 실패했는가. 이 회는 종전처럼 카드 전체가 한 줄로 갈린다.
 *
 * ★누적 실현손익은 여기 안 센다★ 그 타일은 없는 서버도 있어(`absent`) 「카드 전체가
 * 죽었다」의 근거가 될 수 없다. 핵심 셋이 다 산 회에 그것만 실패하면 아래
 * `partialLoadFailText` 가 그 한 칸만 말한다.
 */
export function isAllCoreError(input: DailySummaryLoadInput): boolean {
  return input.summary === 'error' && input.executed === 'error' && input.profit === 'error';
}

/**
 * 일부만 못 불러온 회에 격자 아래 붙일 한 줄. 붙일 것이 없으면 빈 문자열이라
 * 줄이 0픽셀이다.
 *
 * ★안 내는 회★
 *  · 실패 0건 — 말할 것이 없다.
 *  · 셋 다 실패 — 종전의 `SUMMARY_OFFLINE_TEXT` 줄이 이미 카드 전체를 대신한다.
 *    거기에 이 줄을 겹치면 같은 말을 두 번 한다.
 *  · 아직 부르는 중(`loading`) — 스켈레톤이 그 자리를 이미 말한다.
 */
export function partialLoadFailText(input: DailySummaryLoadInput): string {
  if (isAllCoreError(input)) return '';
  const labels = failedTileLabels(input);
  if (labels.length === 0) return '';
  return `${labels.map((l) => `「${l}」`).join('·')}${OFFLINE_TAIL}`;
}

/* ── 왜 못 불러왔는지 ─────────────────────────────────────────────────────
   ★지어낸 문제가 아니다 — 소스로 셌다(2026-09-26 · 조각 ᵈʳᵛ-ᵐᵉᵃˢ-ᶜᵖ)★
   위 두 줄(`SUMMARY_OFFLINE_TEXT`·`partialLoadFailText`)은 **어느 칸이** 비었는지만
   말하고 **왜** 비었는지는 한 글자도 안 말한다. 그런데 사유는 손안에 있었다 —
   `DailySummaryCard.load()` 는 `Promise.allSettled` 로 다섯을 같이 내고
   거절된 항목의 `.reason` 을 **누적 실현손익 하나 말고는 한 번도 안 읽었다**
   (그것도 상태코드만 본다). 계좌 탭이 2026-08-28 에 고친 것과 **같은 결함**이다
   (`accountFailNote` 머리말 — 거기서는 `{ s: 'error', d: [] }` 로 접었다).

   ★왜 홈 카드에만 남아 있었나★ 이 레인의 census 들이 폰을 셀 때
   `alpha-mobile/src`·`app` 만 봤다 — 이 카드는 `alpha-mobile/components/` 에 있어
   **한 번도 안 세어졌다**(그 측정 결함이 조각 `ᵈʳᵛ-ᵐᵉᵃˢ-ᶜᵖ` 다). 홈은 고객이 앱을
   열면 가장 먼저 보는 자리라, 세션이 만료된 날에도 「불러오지 못했습니다 · 다시
   시도」만 떠서 다시 로그인하면 풀릴 일에 새로고침만 반복하게 된다.

   ★사유를 해석하지 않는다★ 말을 짓는 규칙은 `apiErrorText` 한 벌을 그대로 쓴다
   (인증 만료 → 「다시 로그인」 · 닿지 못한 회 → 통신 확인 · 그 밖 → 서버가 지은 말).

   ★§178 — 한 사유로 뭉개지 않는다★ 실패한 조회가 **전부 같은 말**을 줄 때만 적는다.
   하나라도 사유를 못 얻었거나 서로 다른 말을 주면 **아무 말도 안 한다**(종전 그대로) —
   그 회에 무엇이 공통 원인인지 우리가 모르기 때문이다. 셋이 같이 죽는 흔한 갈래
   (통신 두절·세션 만료·서버 500)는 세 사유가 한 글자도 같으므로 이 문턱을 넘는다. */

/**
 * 못 불러온 조회들이 **입을 모아** 말한 사유 한 문장. 없으면 빈 문자열이라 줄이 0픽셀이다.
 *
 * @param reasons 거절된 조회의 `.reason` 들. ★말할 것이 없는 갈래는 넣지 않는다★ —
 *   라우트가 없는 서버의 「누적 실현손익」(`lifetimeRejectedState` 가 `absent`)과
 *   원래 조용한 「활성 시그널」은 부르는 쪽이 빼고 넘긴다.
 */
export function summaryFailReasonText(reasons: readonly unknown[]): string {
  if (reasons.length === 0) return '';
  const texts = reasons.map((r) => apiErrorText(r, '').trim());
  // 하나라도 사유를 못 얻었으면 침묵한다 — 나머지의 말을 그 회 전체의 원인으로
  // 옮기면, 우리가 모르는 것을 아는 것처럼 말하는 것이 된다(§178).
  if (texts.some((t) => t === '')) return '';
  return texts.every((t) => t === texts[0]) ? texts[0] : '';
}

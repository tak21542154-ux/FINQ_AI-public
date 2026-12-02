// 폰 조건검색 — '이미 등록한 종목인지 표시하지 못했습니다' 줄의 사유 (2026-09-04, 조각 ㊳′)
//
// ★왜 이 파일이 생겼나★ `app/condition-search.tsx` 의 `loadRegistered()` 는
// `catch { setRegistered({}); setRegKnown(false) }` 로 예외를 **인자로 받지도 않았다.**
// 화면은 '모른다' 는 사실까지는 옳게 말했지만(§178) **왜 모르는지**는 한 마디도 없었다.
// 그래서 아래가 전부 같은 한 줄로 뭉개졌다(`src/api/client.ts`):
//   · `인증 만료`(`:158`·`:161`) — refresh 까지 실패해 세션이 끊긴 상태다.
//     ★이 줄에 적혀 있던 「거기 가도 못 본다」 는 이제 낡았다(2026-09-23)★ 그 뒤
//     `app/_layout.tsx` 가 `sessionExpiredHref` 로 **앱 전체를 로그인으로 보낸다** —
//     어느 화면으로 가든 같은 자리에 선다. 그래서 할 일 문장은 갈래를 안 가린다.
//   · `API Error: {status} — {detail}`(`:173`) — 연결은 됐고 서버가 거절했다.
//     detail 은 백엔드가 고객에게 하라고 지은 말인데 버려지고 있었다.
//   · `서버가 응답하지 않습니다 (110초 대기) … 절전에서 깨어나는 중`(`:95`) — 기다리면 풀린다.
//
// ★이 자리가 왜 중요한가★ 조건식은 **같은 종목을 계속 잡는다.** 「예약 매매에 등록됨」
// 배지가 안 보이면 고객은 이미 건 예약을 한 번 더 건다 — 사유를 알면 (세션이 끊긴
// 것이라면) 다시 로그인해서 배지를 되살리고 이중 등록을 피할 수 있다.
//
// ★규칙을 두 벌로 두지 않는다★ 사유를 문장으로 만드는 일은 `quoteFailNote` 한 벌이
// 이미 한다(시세·호가·알림·감사 로그가 그것을 쓴다). 여기서 새로 짓는 글자는 라우트
// 한 줄뿐이다. 사유를 해석하지도 않는다 — 받은 말을 그대로 전한다.

import { quoteFailNote, DEFAULT_QUOTE_FAIL_HINT, type QuoteRoute } from './quoteFailNote';
import {
  SCHEDULED_ACTION_LABEL,
  SCHEDULED_OPEN_ACTION,
  SCHEDULED_WHERE,
  type ScheduledAction,
} from './scheduledResumeGuide';

/** 이 화면이 두드리는 라우트(`src/api/client.ts:554` `listScheduled`). */
export const SCHEDULED_LIST_ROUTE: QuoteRoute = {
  label: '예약 매매 목록',
  path: '/api/strategies/scheduled',
};

/**
 * 관측한 사실 — 어느 갈래에서도 참이라 그대로 둔다. 원인을 단정하지 않는다.
 * (배지가 없는 것이 '등록 안 됨' 을 뜻하지 않는다는 §178 고지가 이 문장이다.)
 */
const OBSERVED = '내 예약 매매 목록을 불러오지 못해, 이미 등록한 종목인지 표시하지 못했습니다.';

/**
 * 고객이 할 일 — 사유를 가리지 않고 늘 남긴다(해석해서 숨기지 않는다).
 *
 * ★종전에는 폰 탭줄에 없는 자리를 가리켰다(2026-09-23 · 조각 ᵈʳᵛ-o¹ᵇ⁹)★
 * 「등록 전에 **예약 매매 탭**에서 확인해 주세요.」 였는데, `app/(tabs)/_layout.tsx` 의
 * 탭 다섯(「홈 · 시스템 · 계좌 · 정보 · 시세」)에 그 글자가 **0건**이다 —
 * `scheduled` 는 `href: null` 이라 탭바에 뜨지도 않는다. 고객은 조건검색 결과를 보며
 * 탭줄에서 「예약 매매」 를 찾다 못 찾고, 이미 건 예약을 한 번 더 걸게 된다.
 *
 * ★«가서 찾아라» 가 아니라 «여기서 눌러라» 로 맺는다★ 고객은 이미 등록하려는 결과를
 * 보고 있다 — 그 자리에서 곧장 보내고, 다시 찾아올 자리(`SCHEDULED_WHERE`)는
 * 탭 한 걸음까지 적어 덧붙인다.
 */
const ACTION =
  `등록 전에 아래 [${SCHEDULED_ACTION_LABEL}] 를 눌러 확인해 주세요. `
  + `나중에는 ${SCHEDULED_WHERE} 에서도 볼 수 있습니다.`;

/**
 * 사유를 한 마디도 못 얻었을 때(그리고 아직 한 번도 안 받아 본 첫 화면에서) 쓰는 문구.
 * ★종전 그대로다★ JSX 가 두 문장을 공백 하나로 잇던 것과 글자까지 같다.
 */
export const REG_UNKNOWN_DEFAULT_NOTE = `${OBSERVED} ${ACTION}`;

/**
 * 조건검색 결과 아래에 적을 '등록 여부를 모른다' 안내문.
 *
 * 관측 사실 → (사유 + 요청 라우트) → 할 일 순서다. 사유를 못 얻으면 종전 문구 그대로.
 */
export function regUnknownNote(err: unknown): string {
  // ★'사유가 하나도 없다' 를 여기서 다시 판정하지 않는다★ 라우트 없이 한 번 물어보면
  // `quoteFailNote` 가 자기 기본 문구만 돌려주는 것으로 답이 난다 — 문구 조립 규칙을
  // 두 벌로 두지 않으려고 이렇게 묻는다.
  if (quoteFailNote(null, err) === DEFAULT_QUOTE_FAIL_HINT) return REG_UNKNOWN_DEFAULT_NOTE;
  return `${OBSERVED}
${quoteFailNote(SCHEDULED_LIST_ROUTE, err)}
${ACTION}`;
}

/* ────────────────────────────────────────────────────────────────────────────
   조각 ㊳″ — '아직 읽는 중' 과 '못 읽었다' 는 다른 말이다.

   ★근거(소스)★ 화면은 `regKnown` 한 값으로 둘을 겸했고 초기값이 `false` 였다
   (`app/condition-search.tsx:248`). `loadRegistered()` 는 화면에 올 때 뜨지만
   `listScheduled` 는 절전 기상 직후 최대 110초까지 매달릴 수 있어
   (`src/api/client.ts:95`), 그 사이 스캔 결과가 먼저 그려지면 화면이
   「불러오지 못해 …표시하지 못했습니다」 라고 **틀린 말**을 했다 — 못 받은 게
   아니라 아직 받는 중이다(§178). 조회 실패 뒤 재진입해 다시 받는 동안에도
   지난번 실패 사유가 그대로 서 있었다.
   ──────────────────────────────────────────────────────────────────────────── */

/** 예약 매매 목록을 어디까지 아는가. `known` 일 때만 배지를 그대로 믿어도 된다. */
export type RegLoadState = 'loading' | 'known' | 'failed';

/**
 * 아직 받는 중일 때 적는 말. 사유를 지어내지 않고 **관측한 것만** 말한다 —
 * 등록 여부를 아직 모른다는 사실과, 곧 표시된다는 것.
 */
export const REG_LOADING_NOTE =
  '내 예약 매매 목록을 읽는 중입니다. 등록 여부는 잠시 뒤에 표시됩니다.';

/**
 * 조건검색 결과 아래에 적을 줄. 아무 말도 안 할 자리면 `null`.
 *
 * `failNote` 는 화면이 `regUnknownNote(e)` 로 만들어 쥐고 있는 사유 문장이다.
 * 사유를 못 얻었으면 종전 문구를 쓴다 — 글자 하나 안 바뀐다.
 */
export function regStateNote(state: RegLoadState, failNote: string): string | null {
  if (state === 'known') return null;
  if (state === 'loading') return REG_LOADING_NOTE;
  return failNote || REG_UNKNOWN_DEFAULT_NOTE;
}

/**
 * 그 줄 아래에 **누를 것을 둘 회인가**. 둘 자리가 없으면 `null` — 화면은 글만 그린다.
 *
 * ★«못 읽었다» 회에만 둔다(§178)★ 아직 읽는 중(`loading`)에는 가라고 하지 않는다 —
 * 잠시 뒤 이 화면이 스스로 답을 준다. 다 읽은 회(`known`)에는 배지가 답이라
 * 애초에 줄 자체가 안 선다.
 */
export function regStateAction(state: RegLoadState): ScheduledAction | null {
  return state === 'failed' ? SCHEDULED_OPEN_ACTION : null;
}

// PC 「오늘의 매매 시작」 창의 **법적 사전 동의 문구** 판정 (2026-09-10, 조각 ㋐-3′ᵃ¹ᵖ¹ˢ¹ᵈ²¹¹¹ᵃ¹)
//
// ★실측 — 지어낸 문제가 아니다★ 폰 쪽을 고친 직전 조각이 "PC 는 같은 자리를 안 쟀다"
// 를 남겼다. 재어 보니 PC 는 폰보다 **더** 비어 있었다.
//
//  · `getScheduledConsent()`(`api/backend.ts:1496` → `/api/strategies/scheduled/consent-text`)
//    의 **호출자가 앱 전체에 0건**이다. 즉 PC 는 감사기록에 남을 그 문장을
//    **한 번도 화면에 그린 적이 없다.**
//  · 그런데 `consent_accepted: true` 를 보내는 자리는 **다섯 곳**이다 —
//    `RegisterConfirmModal.tsx:141` · `ImageProposeModal.tsx:244` ·
//    `AIRecommendations.tsx:183` · `ScheduledStrategyPanel.tsx:479` ·
//    `StrategyForm.tsx:733`.
//  · 백엔드는 그 등록마다 `LEGAL_CONSENT_TEXT`(`scheduled_strategy.py:38`)를
//    서명·시각과 묶어 `user_consent_text` 로 **영속**한다(`:1086`).
//
// 즉 **PC 고객은 자기가 한 글자도 못 본 문장에 동의한 기록을 남기고 있었다.**
// 폰은 직전 조각으로 「읽어야 동의한다」가 됐으므로, 그대로 두면 같은 감사기록에
// 들어가는 두 기기가 갈린다.
//
// ★PC 의 동의 자리는 이 창 하나다★ 회장님 지시로 PC 는 등록마다 동의를 받지 않고
// 하루 한 번 `DailyLaunchModal` 에서만 받는다(그 파일 머리주석). 그러니 서버 문구를
// 읽어야 할 자리도 여기 하나다 — 등록 다섯 곳은 **0줄 건드리지 않는다.**
//
// ★폰과 같은 세 가지를 정한다★ (a) 문서 칸에는 **문서만** 넣는다, (b) 못 읽었으면
// **동의할 수 없다**, (c) 못 읽었으면 **다시 읽을 수 있다**.
// 판정 문장은 폰(`alpha-mobile/src/lib/scheduledConsentGate.ts`)과 같은 뜻으로 두되,
// PC 는 이 창이 앱 진입을 막는 자리라 **[아니오] 로 빠져나갈 길이 항상 열려 있다** —
// 문구를 못 읽어도 고객이 창에 갇히지 않는다.
//
// ★이 창이 원래 보여 주던 다섯 줄 안내는 그대로 둔다★ 그것은 우리가 쓴 이용 안내이고,
// 여기서 더하는 것은 **감사기록에 실제로 적히는 문장**이다. 둘은 다른 글이라 합치지 않는다.

import { apiErrorText } from './apiErrorText'

export interface DailyConsentInput {
  /** 서버에서 받은 동의 문구. `null` 은 **아직 못 받았다** — 빈 문구와 다르다(§178). */
  text: string | null
  /** 조회가 실패했으면 그 사유(고객 말). 실패 안 했으면 `null`. */
  loadError?: string | null
}

export interface DailyConsentView {
  /** 문서 칸에 그릴 글. 문서를 못 받았으면 `''` — **사유를 문서 칸에 넣지 않는다.** */
  body: string
  /** 문서 칸 **밖에** 따로 그릴 사유. 문서를 받았으면 `null`. */
  failNote: string | null
  /** [동의하고 실행하기] 를 누를 수 있는가. 문서를 못 봤으면 못 한다. */
  canAccept: boolean
  /** 누를 수 없을 때 왜 못 하는지. 누를 수 있으면 `null`. */
  blockReason: string | null
  /** [다시 읽기] 를 띄워야 하는가. 아직 읽는 중이면 띄우지 않는다(누를 것이 없다). */
  canRetry: boolean
}

/** 문구를 못 읽었을 때 동의를 막는 이유 — [동의하고 실행하기] 옆 안내와 한 벌로 쓴다. */
export const DAILY_CONSENT_UNREAD_BLOCK_NOTE =
  '동의 문구를 아직 불러오지 못했습니다. 읽지 않은 문서에는 동의하실 수 없습니다 — '
  + '[다시 읽기] 를 눌러 주세요.'

/** 아직 읽는 중일 때. 이때는 실패가 아니므로 «다시 읽기» 를 권하지 않는다. */
export const DAILY_CONSENT_LOADING_BLOCK_NOTE = '동의 문구를 불러오는 중입니다. 잠시만 기다려 주세요.'

/** 서버가 문구를 **비워서** 준 경우. 망 실패와 사실이 다르므로 말을 따로 둔다. */
export const DAILY_CONSENT_EMPTY_NOTE =
  '서버가 동의 문구를 비워서 보냈습니다. 읽으실 문서가 없어 동의를 받을 수 없습니다.'

/**
 * 동의 문구 조회가 실패했을 때 **고객이 읽을 문장**.
 * ★상태코드 갈래를 만들지 않는다★ 이 엔드포인트는 인증도 파라미터도 없는 상수 반환이라
 * (`get_consent_text` → `LEGAL_CONSENT_TEXT`) 실패는 망이거나 서버가 안 뜬 것뿐이다.
 * 날것(`/api/... → 500: {...}` · `Failed to fetch`)을 싣지 않도록 `apiErrorText` 한 벌로 옮긴다.
 */
export function dailyConsentFailNote(err: unknown): string {
  return apiErrorText(err, '동의 문구를 불러오지 못했습니다.')
}

/** 창이 그릴 것을 한 번에 정한다. 화면에는 판정이 0줄 남지 않게 한다. */
export function dailyConsentView(input: DailyConsentInput): DailyConsentView {
  const { text, loadError } = input

  if (loadError) {
    return {
      body: '',
      failNote: loadError,
      canAccept: false,
      blockReason: DAILY_CONSENT_UNREAD_BLOCK_NOTE,
      canRetry: true,
    }
  }
  if (text === null || text === undefined) {
    return {
      body: '',
      failNote: null,
      canAccept: false,
      blockReason: DAILY_CONSENT_LOADING_BLOCK_NOTE,
      canRetry: false,
    }
  }
  if (text.trim() === '') {
    // 200 을 받았지만 읽을 것이 없다. **«받았으니 됐다» 로 읽지 않는다.**
    return {
      body: '',
      failNote: DAILY_CONSENT_EMPTY_NOTE,
      canAccept: false,
      blockReason: DAILY_CONSENT_UNREAD_BLOCK_NOTE,
      canRetry: true,
    }
  }
  return { body: text, failNote: null, canAccept: true, blockReason: null, canRetry: false }
}

// ── [아니오] 가 어디로 보내는가 — 창이 «어떻게 열렸는가» 로 갈린다 (조각 ㋐-3′ᵃ¹ᵖ¹ˢ¹ᵈ²¹¹¹ᵃ¹ᐟᐟᵍ″¹) ──
//
// ★실측 — 지어낸 문제가 아니다★ 직전 조각(`bdc729672`)이 이 창을 **매매 도중에도**
// 열리게 만들었다. 등록을 막은 자리(`AIRecommendations` · `StrategyForm`)가
// `askDailyConsent()` 로 부른다. 그런데 `handleNo` 는 종전 그대로 `setScreen('login')`
// 이라, 전략을 걸려다 창을 받은 고객이 [아니오] 를 누르면 **매매화면 밖으로 나갔다.**
// 그 창은 고객이 «등록» 을 누른 데 대한 **응답**으로 뜬 것이라 [아니오] 는 「이 창을
// 닫는다」로 읽힌다 — 같은 글자가 두 뜻을 갖고, 한쪽은 조용히 로그아웃이었다.
//
// ★회장님의 「동의 없이는 매매화면 미사용」 규칙을 깨지 않는다★ 그 규칙을 실제로
// 집행하는 곳은 **화면이 아니라 등록 게이트**다(`consentedToday` 가 false 면 등록이
// 거절된다 — 이 조각은 그 판정을 0줄 건드리지 않는다). 하루의 첫 화면에서 [아니오] 는
// 그대로 로그인으로 돌린다. 반대로 매매 도중 쫓아내는 것은 얻는 것이 없다 —
// 인스턴스는 백엔드에서 돌고 있어 화면을 닫아도 멈추지 않으므로, 고객은 가동 중인
// 계좌를 **보지 못하게** 될 뿐이다.
//
// ★그래서 닫기만 할 때는 반드시 사유를 남긴다(§178)★ 「닫았으니 됐다」로 읽히면
// 고객은 다음 등록에서 같은 거절을 또 받는다.

/** 창이 열린 이유. `launch` = 하루의 첫 화면 · `ask` = 막힌 자리가 불러서. */
export type DailyConsentOpenReason = 'launch' | 'ask'

export interface DailyConsentDeclineView {
  /** 거절 버튼에 쓸 글자. */
  label: string
  /** 눌렀을 때 로그인 화면으로 돌려보내는가. */
  toLogin: boolean
  /** 닫기만 할 때 창 안에 함께 적을 사유. 로그인으로 갈 때는 `null`. */
  note: string | null
}

/** 닫기만 하는 경우에 남길 사유 — 「동의를 안 해도 된다」로 읽히지 않게 한다. */
export const DAILY_CONSENT_DECLINE_LATER_NOTE =
  '[나중에] 를 누르면 이 창만 닫힙니다. 동의 전에는 전략 등록·AI 추천 매매가 계속 거절됩니다.'

/** 거절 버튼이 무엇을 할지 한 곳에서 정한다. 화면에는 판정이 0줄 남지 않게 한다. */
export function dailyConsentDeclineView(reason: DailyConsentOpenReason): DailyConsentDeclineView {
  if (reason === 'ask') {
    return { label: '나중에', toLogin: false, note: DAILY_CONSENT_DECLINE_LATER_NOTE }
  }
  return { label: '아니오', toLogin: true, note: null }
}

/**
 * 창을 열려는 요청이 왔을 때 **다음 상태**. 이유를 덮어쓸지 말지가 여기서 갈린다.
 *
 * ★사람이 부른 것만 이유를 덮어쓴다★ 첫 화면 판정(`shouldShowDailyConsent`)은 1분마다
 * 돌고 동의하기 전에는 계속 참이다. 그것이 이유를 덮어쓰면, 막힌 자리가 열어 준 창이
 * 60초 뒤 조용히 「첫 화면 창」으로 바뀌어 [나중에] 가 **다시 로그아웃 버튼**이 된다.
 */
export function nextConsentOpen(
  current: DailyConsentOpenReason | null,
  opener: DailyConsentOpenReason,
): DailyConsentOpenReason {
  if (opener === 'ask') return 'ask' // 사람이 방금 눌렀다 — 가장 최근 뜻이 이긴다
  return current ?? 'launch' // 주기 확인은 «이미 열린» 창의 이유를 건드리지 않는다
}

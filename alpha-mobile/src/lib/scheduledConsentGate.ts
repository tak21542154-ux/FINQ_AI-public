// 폰 예약매매 **등록 폼**의 「법적 사전 동의」 칸 판정 (2026-09-10)
//
// ★실측 — 지어낸 문제가 아니다★ 이 화면은 동의 문구를 **마운트 때 딱 한 번**
// 읽었고(`app/scheduled-new.tsx:276` 의 `useEffect(..., [])`), 실패하면
// `setConsentText('동의 문구를 가져올 수 없습니다.')` 로 **그 사유를 문서 칸에
// 그대로 넣었다.** 그래서 두 가지가 한꺼번에 일어났다:
//
//  1. **못 읽은 것이 문서처럼 보였다.** 사유가 `consentText` 에 들어앉으니
//     "동의 문구 로딩 중..." 자리대체도 사라지고, 「📜 법적 사전 동의」 상자 안에
//     문서와 같은 글꼴로 한 줄이 놓였다.
//  2. **그 상태로도 동의가 됐다.** 체크박스는 `consentText` 를 한 번도 안 본다
//     (`:1628`). 체크하면 등록 버튼이 열리고, 폰은 `consent_accepted: true` 와
//     서명을 보내며, 백엔드는 그것을 `user_consent_text` 로 **감사 추적에 영속**
//     한다(`scheduled_strategy.py:1056`). **고객이 한 글자도 못 본 문서에
//     서명한 기록이 남는다.**
//
// 문구는 서버 상수 한 벌이라(`get_consent_text` → `LEGAL_CONSENT_TEXT`,
// 인증도 필요 없다) 실패는 사실상 **망 장애·백엔드 콜드스타트**다. 즉 잠깐 뒤면
// 읽히는데, 옛 코드에는 **다시 읽을 길이 없었다** — expo-router 는 화면을
// 언마운트하지 않으므로 나갔다 돌아와도 그 한 줄 그대로였다.
//
// ★그래서 여기서 정하는 것★ (a) 문서 칸에는 **문서만** 넣는다, (b) 못 읽었으면
// **동의할 수 없다**, (c) 못 읽었으면 **다시 읽을 수 있다**. 서버 장애가 곧 등록
// 장애가 되는 것은 원래 이 화면이 피하는 바이지만(종목 대조는 실패해도 안 막는다),
// 동의는 다르다 — 대조는 「우리가 아는 사실」이고 동의는 「고객이 한 행위」다.
// 안 보여 준 문서에 동의했다고 적는 것은 §178 이 금하는 위장이다.

import { apiErrorText } from './apiErrorText';

export interface ScheduledConsentInput {
  /** 서버에서 받은 동의 문구. `null` 은 **아직 못 받았다** — 빈 문구와 다르다(§178). */
  text: string | null;
  /** 조회가 실패했으면 그 사유(고객 말). 실패 안 했으면 `null`. */
  loadError?: string | null;
}

export interface ScheduledConsentView {
  /** 문서 칸에 그릴 글. 문서를 못 받았으면 `''` — **사유를 문서 칸에 넣지 않는다.** */
  body: string;
  /** 문서 칸 **밖에** 따로 그릴 사유. 문서를 받았으면 `null`. */
  failNote: string | null;
  /** 고객이 동의에 체크할 수 있는가. 문서를 못 봤으면 못 한다. */
  canAccept: boolean;
  /** 체크할 수 없을 때 왜 못 하는지. 체크할 수 있으면 `null`. */
  blockReason: string | null;
  /** [다시 읽기] 를 띄워야 하는가. 아직 읽는 중이면 띄우지 않는다(누를 것이 없다). */
  canRetry: boolean;
}

/** 문구를 못 읽었을 때 동의를 막는 이유 — 등록 버튼 옆 안내와 한 벌로 쓴다. */
export const CONSENT_UNREAD_BLOCK_NOTE =
  '동의 문구를 아직 불러오지 못했습니다. 읽지 않은 문서에는 동의하실 수 없습니다 — '
  + '[다시 읽기] 를 눌러 주세요.';

/** 아직 읽는 중일 때. 이때는 실패가 아니므로 «다시 읽기» 를 권하지 않는다. */
export const CONSENT_LOADING_BLOCK_NOTE = '동의 문구를 불러오는 중입니다. 잠시만 기다려 주세요.';

/** 서버가 문구를 **비워서** 준 경우. 망 실패와 사실이 다르므로 말을 따로 둔다. */
export const CONSENT_EMPTY_NOTE =
  '서버가 동의 문구를 비워서 보냈습니다. 읽으실 문서가 없어 동의를 받을 수 없습니다.';

/**
 * 동의 문구 조회가 실패했을 때 **고객이 읽을 문장**.
 * ★새 어휘를 만들지 않는다★ 상태코드 갈래가 없다 — 이 엔드포인트는 인증도
 * 파라미터도 없는 상수 반환이라, 실패는 망이거나 서버가 안 뜬 것뿐이다.
 * 날것(`Network request failed`)을 싣지 않도록 `apiErrorText` 한 벌로 옮긴다.
 */
export function scheduledConsentFailNote(err: unknown): string {
  return apiErrorText(err, '동의 문구를 불러오지 못했습니다.');
}

/** 화면이 그릴 것을 한 번에 정한다. 화면에는 판정이 0줄 남지 않게 한다. */
export function scheduledConsentView(input: ScheduledConsentInput): ScheduledConsentView {
  const { text, loadError } = input;

  if (loadError) {
    return {
      body: '',
      failNote: loadError,
      canAccept: false,
      blockReason: CONSENT_UNREAD_BLOCK_NOTE,
      canRetry: true,
    };
  }
  if (text === null || text === undefined) {
    return {
      body: '',
      failNote: null,
      canAccept: false,
      blockReason: CONSENT_LOADING_BLOCK_NOTE,
      canRetry: false,
    };
  }
  if (text.trim() === '') {
    // 200 을 받았지만 읽을 것이 없다. **«받았으니 됐다» 로 읽지 않는다.**
    return {
      body: '',
      failNote: CONSENT_EMPTY_NOTE,
      canAccept: false,
      blockReason: CONSENT_UNREAD_BLOCK_NOTE,
      canRetry: true,
    };
  }
  return { body: text, failNote: null, canAccept: true, blockReason: null, canRetry: false };
}

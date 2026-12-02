/**
 * sessionEndNotice — 「왜 갑자기 로그인 화면인가」를 말하는 **한 번 쓰는 쪽지** (2026-09-23, 조각 ᵈʳᵛ-f¹ᵃ)
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다★ PC 는 화면 전체가 로그인 뒤에만 열린다
 * (`App.tsx:87` — `screen === 'login' ? <LoginScreen/> : <TradingScreen/>`). 그래서
 * 매매 중에 세션이 끝나면 화면이 **통째로** 로그인 화면으로 바뀐다:
 *   `api/backend.ts` `tryRefreshToken()` 이 refresh 를 거절당하면 `clearAuth()` →
 *   `alpha:auth-expired` → `App.tsx:71` 이 `setScreen('login')`.
 * 그런데 그 로그인 화면은 그 일을 **한 글자도 말하지 않았다**(`git grep '세션'` 으로
 * `screens/LoginScreen.tsx`·`components/login/**` 을 셌다 — 만료를 말하는 자리 0곳).
 * 보고 있던 호가·잔고·전략이 사라지고 로그인 폼만 남으니, 고객이 구별할 수 없는 것이
 *   ⑴ 세션이 끝난 것  ⑵ 앱이 죽었다 다시 뜬 것  ⑶ 누가 내 계정을 끊은 것
 * 셋이다. §178 — 화면이 아는 것을 말하지 않고 버리면 고객이 원인을 지어낸다.
 *
 * ★«만료» 만 말한다★ `clearAuth()` 를 부르는 자리는 셋인데 나머지 둘은 **고객이
 * 시켜서** 로그인 화면이 된 것이다(`TitleBar.tsx` 의 [로그아웃] · `DeleteAccountModal`
 * 의 탈퇴 확인). 그 회에 「세션이 만료되었습니다」를 띄우면 그것이 거짓말이다 —
 * 부른 쪽이 사유를 넘기고, 이 파일은 **모르는 회에 한 글자도 안 적는다.**
 *
 * ★저장소에 담지 않는다(일부러 그렇다)★ 쪽지는 **모듈 변수**다. 앱을 껐다 켠 것은
 * 「튕겨 나온 것」이 아니므로 그 회에 이 말이 뜨면 또 거짓이 된다. 같은 이유로
 * **읽는 즉시 지운다** — 다음 로그인 화면에 두 번 뜨지 않는다.
 * (`supportOpenRequest` 는 `location.reload()` 를 건너야 해서 `localStorage` 를 쓴다 —
 *  여기는 건널 것이 없다. 자리마다 필요한 만큼만 담는다.)
 *
 * ★넓혀 말하지 않는다★ 이 갈래에 들어왔다는 것은 **서버가 refresh 토큰을 거절했다**는
 * 뜻이다(네트워크 오류는 `tryRefreshToken` 의 `catch` 가 로그아웃 없이 false 만 돌린다 —
 * `api/backend.ts:134`). 그래서 「인터넷을 확인하라」고 하지 않는다. 반대로 계좌·전략이
 * 어떻게 됐는지는 이 자리에서 **알 수 없으므로** 한 글자도 적지 않는다.
 */

/** `clearAuth()` 를 부르는 세 자리. 「고객이 시켰나」로 갈린다. */
export type SessionEndReason =
  /** refresh 거절 — 고객이 시키지 않았는데 로그인 화면이 됐다. */
  | 'expired'
  /** [로그아웃] 을 눌렀다. */
  | 'logout'
  /** 회원 탈퇴를 마쳤다. */
  | 'account_deleted'

export interface SessionEndNotice {
  /** 무슨 일이 있었나. */
  head: string
  /** 무엇이 아니고, 무엇을 하면 되나. */
  detail: string
}

/**
 * ★새 말을 최소로 짓는다★ `NOT_LOGGED_IN_ACTION_TEXT`(「로그인이 필요합니다 — 다시
 * 로그인한 뒤 시도해 주세요.」)를 그대로 쓰지 않는 이유는 그것이 «하려던 일이 막혔을 때»
 * 의 말이기 때문이다 — 여기서는 누르던 것이 없고 **화면이 바뀐 것**이 사건이다.
 * 「다시 시도해 주세요」는 시도할 것이 없는 고객에게 틀린 지시다.
 */
export const SESSION_EXPIRED_HEAD = '로그인 세션이 만료되어 로그인 화면으로 돌아왔습니다.'

/** ★아는 것만 적는다★ 앱이 죽은 것이 아니라는 사실은 이 갈래에서 확실하다. */
export const SESSION_EXPIRED_DETAIL =
  '앱 오류나 강제 종료가 아닙니다 — 다시 로그인해 주세요.'

/** 사유 → 할 말. 「고객이 시킨」 회와 모르는 회는 **null**(한 글자도 안 적는다). */
export function sessionEndNoticeFor(
  reason: SessionEndReason | null | undefined,
): SessionEndNotice | null {
  if (reason !== 'expired') return null
  return { head: SESSION_EXPIRED_HEAD, detail: SESSION_EXPIRED_DETAIL }
}

let pendingReason: SessionEndReason | null = null

/** `clearAuth()` 가 부른다. 마지막 사유만 든다(연달아 일어날 수 있는 자리가 아니다). */
export function markSessionEnd(reason: SessionEndReason): void {
  pendingReason = reason
}

/** 로그인 화면이 부른다. **읽는 즉시 지운다** — 두 번 뜨지 않는다. */
export function takeSessionEndNotice(): SessionEndNotice | null {
  const reason = pendingReason
  pendingReason = null
  return sessionEndNoticeFor(reason)
}

/** 시험 전용 — 담긴 쪽지를 지우지 않고 본다. */
export function peekSessionEndReason(): SessionEndReason | null {
  return pendingReason
}

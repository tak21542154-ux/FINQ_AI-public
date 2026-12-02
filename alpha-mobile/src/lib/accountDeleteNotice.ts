// 탈퇴 응답 → 고객에게 할 말. PC·폰 공통 규칙(같은 파일이 alpha-desktop/src/lib 에도 있다).
//
// 배경 — 백엔드 `DELETE /api/auth/me` 는 계정을 지운 뒤 **매매 엔진 런타임을 실제로
// 끊는다**(`halt_runtime_sync`). 끊지 못한 인스턴스가 하나라도 있으면 응답에
// `trading_halted:false` 와 `warning` 문구를 싣는다 — 그 계정의 주문이 증권사·거래소로
// 계속 나갈 수 있다는 뜻이다.
//
// ★§178 — 화면이 사실이 아닌 말을 하지 않는다★
//  · `trading_halted:false` 인데 「탈퇴 완료」라고만 하고 토스트로 흘려보내면, 고객은
//    자기 돈이 아직 시장에 나가고 있다는 것을 모른 채 앱을 떠난다.
//  · 반대로 이 필드가 **없는** 응답(구버전 백엔드)에 대고 「매매가 모두 중단됐습니다」
//    라고 말해서도 안 된다 — 우리는 모른다. 모르면 그 문장을 하지 않는다.

export interface AccountDeleteResponse {
  deleted: boolean
  /** 매매 엔진을 전부 끊었는지. 구버전 백엔드는 이 필드를 주지 않는다(=모름). */
  trading_halted?: boolean
  /** 못 끊었을 때 백엔드가 준 안내 문구. */
  warning?: string
}

// ★고객센터 — 로그인 없이 닿는 채널만 적는다★
//  탈퇴가 끝나면 토큰이 폐기돼 앱 안의 문의 게시판·1:1 문의는 못 쓴다. 그런데 경고 문구는
//  「고객센터로 즉시 알려주시고」라고 말한다 — 가는 길이 화면에 없으면 그 말은 할 일을
//  주고 방법은 안 주는 문장이다. 그래서 전화번호를 문구 옆에 박는다.
//  ★옛 대표번호(1533-3151)를 치웠다(2026-10-18 · 토니 지시)★ 제품 전역의 대표번호를
//  전부 없애면서, 백엔드 `instance_manager.SUPPORT_PHONE` 이 먼저 바뀐 그 번호로
//  맞춘다 — 여기는 매매가 계속 나갈 수 있는 자리라 «꼭 번호가 있어야 하는» 곳이다.
export const SUPPORT_PHONE = '010-4694-5203'

export interface AccountDeleteContact {
  /** 화면에 적을 이름. */
  label: string
  /** 번호 그 자체(누르지 못하는 환경에서 눈으로 읽고 걸 수 있게). */
  phone: string
  /** 걸기 링크. */
  telHref: string
  /** 왜 전화여야 하는지 — 앱 안에서 문의할 방법이 사라졌다는 사실. */
  note: string
}

const SUPPORT_CONTACT: AccountDeleteContact = {
  label: `고객센터 ${SUPPORT_PHONE}`,
  phone: SUPPORT_PHONE,
  telHref: `tel:${SUPPORT_PHONE}`,
  note:
    '탈퇴하면 앱에 로그인할 수 없어 앱 안의 문의 게시판을 쓸 수 없습니다 — 전화로 알려 주세요.',
}

export interface AccountDeleteNotice {
  /** danger = 고객이 지금 할 일이 있다(주문이 계속 나갈 수 있다). */
  level: 'success' | 'danger'
  title: string
  message: string
  /** true 면 토스트로 흘려보내면 안 된다 — 고객이 읽고 누를 때까지 화면에 남긴다. */
  mustAcknowledge: boolean
  /**
   * 지금 연락해야 할 곳. 고객이 «할 일이 있는» 경우에만 채운다.
   * 할 일이 없는데 연락처를 띄우면 아무 일도 없는 탈퇴를 사고처럼 보이게 한다.
   */
  contact: AccountDeleteContact | null
}

const HALT_FAILED_FALLBACK =
  '계정은 삭제됐지만 매매 엔진을 끊지 못했습니다. ' +
  '증권사/거래소에서 주문이 계속 나갈 수 있으니 고객센터로 즉시 알려주시고, ' +
  '증권사 앱에서 미체결 주문을 확인해 주세요.'

/**
 * 탈퇴 성공 응답(`deleted === true`)을 화면 문구로 바꾼다.
 * `deleted` 가 true 가 아니면 이건 성공이 아니므로 `null` — 호출부가 실패로 다룬다.
 */
export function accountDeleteNotice(res: unknown): AccountDeleteNotice | null {
  const r = (res ?? {}) as Partial<AccountDeleteResponse>
  if (r.deleted !== true) return null

  // ★못 끊었다★ 백엔드가 명시적으로 false 를 준 경우에만 경고한다(없음 ≠ false).
  if (r.trading_halted === false) {
    const fromServer = typeof r.warning === 'string' ? r.warning.trim() : ''
    return {
      level: 'danger',
      title: '탈퇴는 됐지만 매매가 계속될 수 있습니다',
      // 서버가 사유를 줬으면 그 문장을 그대로 쓴다(건수 등 우리가 모르는 사실이 들어 있다).
      message: fromServer || HALT_FAILED_FALLBACK,
      mustAcknowledge: true,
      contact: SUPPORT_CONTACT,
    }
  }

  if (r.trading_halted === true) {
    return {
      level: 'success',
      title: '탈퇴 완료',
      message:
        '회원 탈퇴가 완료되었고 실행 중이던 매매 엔진도 모두 중단되었습니다. 이용해주셔서 감사합니다.',
      mustAcknowledge: false,
      contact: null,
    }
  }

  // 필드 없음 — 매매 엔진이 어떻게 됐는지 **모른다**. 아는 것(계정 삭제)만 말한다.
  return {
    level: 'success',
    title: '탈퇴 완료',
    message: '회원 탈퇴가 완료되었습니다. 이용해주셔서 감사합니다.',
    mustAcknowledge: false,
    contact: null,
  }
}

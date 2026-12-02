/**
 * PC 커뮤니티 상세(`CommunityDetailModal`)의 **신고 결과** 판정 (§178)
 *
 * 왜 필요한가(2026-09-02 실측, `CommunityDetailModal.tsx` 수정 전 소스):
 * `onReport` 가 `const r = await reportCommunityPost(postId)` 뒤에 `r.hidden` 만 보고
 * 나머지는 전부 「신고가 접수됐습니다」로 흘려보냈다. 두 가지가 틀렸다.
 *
 * 1. **`ok` 를 안 본다.** 2xx 이기만 하면 접수됐다고 단정한다. 서버가 접수를 못 박지
 *    않아도(프록시가 200 을 만들었거나 응답이 다른 모양이어도) 고객은 됐다는 말을 듣는다
 *    — 못 물어본 것을 됐다고 말하는 자리다(§178 성공 위장).
 * 2. **서버가 주는 것을 버린다.** 응답은 `{ ok, hidden, reports }`(`api/backend.ts:2022`)로
 *    누적 신고 수를 이미 주는데 화면이 버렸다. 백엔드의 `_report_counts` 는
 *    **user_id 집합**이라(`app/api/routes/community.py:319`) 같은 사람이 다시 눌러도 수가
 *    늘지 않는다 — 그런데 화면은 누를 때마다 똑같은 말을 해서, 고객은 자기가 이미 신고한
 *    글인지 알 방법이 없어 계속 누른다.
 *
 * 폰 짝 `alpha-mobile/src/lib/communityReportState.ts`(㋓⁹ `7da09e59`)가 고친 그 병이다.
 * 어휘를 그대로 가져오되 PC 는 알림이 토스트 한 줄이라 `kind`·`text` 로 좁혔다.
 * 형제: `communityListLoadState.ts`(화면㉜ `582d08f6`), `aiScanLoadState.ts`(㋏ `1b8be710`).
 */

import { apiErrorText } from './apiErrorText'

/** 신고 요청의 응답 봉투(`api/backend.ts:2022`). 모양이 어긋날 수 있으니 전부 optional 이다. */
export type ReportReply = { ok?: boolean; hidden?: boolean; reports?: number } | null | undefined

export type CommunityReportView = {
  /** 서버가 접수를 **못 박았다**. 실패했거나 확인 못 했으면 false. */
  accepted: boolean
  /**
   * 서버가 **확인해 준** 누적 신고 수. 확인 못 했으면 null —
   * ★null 을 1 이나 '이전 값 +1' 로 메우지 마라★ 그건 지어내는 것이다.
   */
  reports: number | null
  /** 누적 신고로 이 글이 자동 숨김됐다고 서버가 못 박았다. */
  hidden: boolean
  /** 접수되지 않았다 — 사유와 [다시 시도] 를 낼 자리. */
  failed: boolean
  /** 토스트 색. 실패는 error(길게 뜬다), 숨김은 info, 접수는 success. */
  kind: 'success' | 'info' | 'error'
  /** 토스트 문구. 성공·실패 양쪽 다 있다. */
  text: string
  /** 신고 버튼 옆에 남길 흔적. 토스트는 사라지지만 이건 모달이 열려 있는 동안 남는다. */
  trace: string
}

/**
 * 사유를 사람 말로. 서버·네트워크가 준 메시지가 있으면 그대로 쓴다(지어내지 않는다).
 *
 * ★원문을 그대로 돌려주면 안 된다★ 이 자리의 호출자는 `apiFetch`(`src/api/backend.ts:248`)라
 * 던져지는 것이 `` `<경로> → <상태코드>: <본문>` `` 이다. 그대로 실으면 고객이 읽는 것은
 * `신고를 보내지 못했습니다(/api/community/posts/12/report → 500: {"detail":"…"})` 이고
 * 정작 사유는 그 JSON 안에 묻힌다.
 * 조각 ㋕ᵃ 의 `apiErrorText` 로 **표시 직전에만** 걷어낸다 — `backend.ts` 의 throw 형식은
 * 건드리지 않는다(그 형식으로 분기하는 코드가 넷 있다). 서버가 준 사유가 없으면
 * 상태코드를 괄호로 남긴다(`알 수 없는 오류 (500)`) — 문의할 때 그 숫자가 유일한 단서다.
 */
export function reportReason(err: unknown): string {
  return apiErrorText(err, '알 수 없는 오류')
}

/**
 * @param err  요청이 던진 것(성공했으면 `null`)
 * @param data 서버 응답(요청이 던졌으면 `null`)
 *
 * ★판정 순서★ 던진 것이 먼저다. 그 다음이 `ok !== true` — 2xx 를 받았다는 것과
 * 서버가 접수를 못 박았다는 것은 다른 사실이라 문구도 다르다.
 */
export function communityReportView(err: unknown, data: ReportReply): CommunityReportView {
  if (err !== null && err !== undefined) {
    return {
      accepted: false,
      reports: null,
      hidden: false,
      failed: true,
      kind: 'error',
      text: `신고를 보내지 못했습니다(${reportReason(err)}) — 접수되지 않았습니다. 다시 시도해 주세요.`,
      trace: '신고 실패',
    }
  }

  // ★2xx 를 받았다고 접수된 것이 아니다★ 서버가 `ok` 를 못 박지 않았으면 못 박지 않은 대로 말한다.
  if (!data || data.ok !== true) {
    return {
      accepted: false,
      reports: null,
      hidden: false,
      failed: true,
      kind: 'error',
      text:
        '서버가 신고를 접수했다고 확인해 주지 않았습니다 — 접수됐는지 알 수 없습니다. ' +
        '다시 시도해 주세요(같은 글을 두 번 신고해도 신고 수는 늘지 않습니다).',
      trace: '접수 확인 안 됨',
    }
  }

  // 접수는 확인됐다. 숫자는 서버가 준 것만 쓴다 — 없으면 **모른다**(null).
  const n = typeof data.reports === 'number' && Number.isFinite(data.reports) ? data.reports : null
  const hidden = data.hidden === true

  if (hidden) {
    return {
      accepted: true,
      reports: n,
      hidden: true,
      failed: false,
      kind: 'info',
      text:
        (n === null ? '누적 신고' : `누적 신고 ${n}건`) +
        '으로 이 글이 자동 숨김됐습니다. 목록에서도 더 이상 보이지 않습니다.',
      trace: n === null ? '신고함 · 숨김 처리됨' : `신고함 · 누적 ${n}건 · 숨김 처리됨`,
    }
  }

  return {
    accepted: true,
    reports: n,
    hidden: false,
    failed: false,
    kind: 'success',
    text:
      (n === null ? '신고가 접수됐습니다.' : `신고가 접수됐습니다 — 이 글의 누적 신고는 ${n}건입니다.`) +
      ' 같은 글을 다시 신고해도 신고 수는 늘지 않습니다.',
    trace: n === null ? '신고함' : `신고함 · 누적 ${n}건`,
  }
}

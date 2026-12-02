/**
 * PC 커뮤니티 상세(`CommunityDetailModal`)의 **삭제 결과** 판정 (§178)
 *
 * 왜 필요한가(2026-09-02 실측, `CommunityDetailModal.tsx` 수정 전 소스):
 * `onDelete` 가 `await deleteCommunityPost(postId)` 뒤에 응답을 **아예 받지도 않고**
 * 곧바로 `removeMyCommunityPostId(postId)` → 「글을 삭제했습니다」 → `onClose()` 했다.
 * 어댑터(`api/backend.ts:2029`)는 `{ ok: boolean }` 을 주는데 그 `ok` 를 안 본다.
 *
 * ★좋아요·신고보다 되돌리기 어렵다★ 2xx 인데 `ok !== true` 인 경우
 * (프록시가 200 을 만들었거나 응답 모양이 달라진 경우) 백엔드는 `is_hidden` 을 못 세웠고
 * (`app/api/routes/community.py:328~337` — 소프트 삭제 뒤 `{"ok": True}`)
 * **글은 그대로 남는다.** 그런데 화면은
 *
 *   ① 「삭제했습니다」 라고 말하고 모달을 닫으며,
 *   ② **이 기기의 '내 글' 목록에서 글 번호를 지운다**(`api/backend.ts:2082`).
 *
 * ②가 결정적이다. `isMine = getMyCommunityPostIds().includes(postId)` 이므로
 * 표식이 지워지면 그 글을 다시 열어도 **삭제 버튼이 다시는 안 뜬다** —
 * 고객은 지웠다고 믿고, 실제로는 남아 있고, 다시 지울 방법도 잃는다.
 * ★그래서 `ok !== true` 갈래에서는 `removeMyCommunityPostId` 를 부르면 안 된다★
 *
 * 형제 `communityLikeState.ts`(㉜⁗ `fb4bfba2f`)·`communityReportState.ts`(㉜‴ `49c41b659`)
 * 와 같은 모양이다 — 판정을 값으로 떼고, 화면은 그것만 말한다.
 */

import {
  apiErrorText,
  isNetworkFailMessage,
  isServerNoAnswerMessage,
  NETWORK_FAIL_REASON,
} from './apiErrorText'

/** 삭제 요청의 응답 봉투(`api/backend.ts:2029`). 모양이 어긋날 수 있으니 optional 이다. */
export type DeleteReply = { ok?: boolean } | null | undefined

export type CommunityDeleteView = {
  /** 서버가 삭제를 **못 박았다**. 실패했거나 확인 못 했으면 false. */
  deleted: boolean
  /** 삭제되지 않았다 — 사유와 [다시 시도] 를 낼 자리. */
  failed: boolean
  /**
   * 이 기기의 '내 글' 표식(`removeMyCommunityPostId`)을 지워도 되는가.
   * ★`deleted` 일 때만 true★ 확인 못 한 채 지우면 고객이 삭제 버튼을 영영 잃는다.
   */
  forgetMine: boolean
  /** 모달을 닫아도 되는가. 글이 남아 있을 수 있으면 닫지 않는다 — 고객이 다시 시도해야 한다. */
  close: boolean
  /** 토스트 색. */
  kind: 'success' | 'error'
  /** 토스트 문구. */
  text: string
  /**
   * 삭제 버튼 옆에 남길 흔적. 토스트는 사라지지만 이건 모달이 열려 있는 동안 남는다.
   * ★성공은 null★ 모달이 곧 닫히므로 남길 자리가 없다.
   */
  trace: string | null
}

/**
 * 사유를 사람 말로. 서버·네트워크가 준 메시지가 있으면 그대로 쓴다(지어내지 않는다).
 *
 * ★원문을 그대로 돌려주면 안 된다★ 이 자리의 호출자는 `apiFetch`(`src/api/backend.ts:248`)라
 * 던져지는 것이 `` `<경로> → <상태코드>: <본문>` `` 이다. 그대로 실으면 고객이 읽는 것은
 * `글을 삭제하지 못했습니다(/api/community/posts/12 → 403: {"detail":"…"})` 이고
 * 정작 사유는 그 JSON 안에 묻힌다.
 * 조각 ㋕ᵃ 의 `apiErrorText` 로 **표시 직전에만** 걷어낸다 — `backend.ts` 의 throw 형식은
 * 건드리지 않는다(그 형식으로 분기하는 코드가 넷 있다). 서버가 준 사유가 없으면
 * 상태코드를 괄호로 남긴다(`알 수 없는 오류 (500)`) — 문의할 때 그 숫자가 유일한 단서다.
 */
export function deleteReason(err: unknown): string {
  return apiErrorText(err, '알 수 없는 오류')
}

/**
 * 서버가 **받았는지 우리가 모르는** 회인가 (2026-09-25, 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᶜᵈ).
 *
 * ★지어낸 문제가 아니다 — 한 문장이 스스로와 어긋났다★ `timedFetch`(`api/backend.ts:215`)는
 * DELETE 를 **재시도하지 않고** `서버가 20초 안에 응답하지 않았습니다. 요청이 처리됐을 수도
 * 있으니 …` 를 던진다. 그런데 이 파일의 던진-것 갈래는 그 말 뒤에
 * `— 글은 그대로 남아 있습니다.` 를 붙였다 — 「처리됐을 수도 있다」와 「그대로 남아 있다」가
 * **같은 토스트 안에서** 부딪혔다(§178). 닿지 못한 회(`Failed to fetch`)도 같다: 요청이
 * 서버까지 갔는지조차 모른다.
 *
 * ★왜 중요한가★ 백엔드 삭제는 소프트 삭제이고(`community.py:331~340`) 숨긴 글도 그대로
 * 찾으므로 **다시 눌러도 `{ok:true}`** 다 — 즉 위험한 쪽은 재시도가 아니라 **거짓 단언**이다.
 * 익명 UGC 라 고객센터가 '본인 글' 임을 확인해 줄 수도 없어(폰 판정 머리말이 적어 뒀다),
 * 「남아 있다」고 읽은 고객은 이미 지운 글이 공개돼 있다고 믿은 채 물어볼 곳이 없다.
 *
 * ★새 판정 0건★ 가르는 자는 PC 가 이미 쓰는 둘이다 — 정규식을 베끼지 않는다.
 *
 * @returns 이 회에 실을 **사유**. «모름» 이 아니면 `null`.
 *
 * ★닿지 못한 회만 사유를 갈아 낀다★ `deleteReason` 은 그 회에 `NETWORK_FAIL_TEXT`
 * (= 사유 + 「잠시 후 다시 시도해 주세요.」)를 주는데, 이 자리에서는 **확인이 먼저**다 —
 * 그래서 `NETWORK_FAIL_REASON` 만 떼어 쓴다(그 상수를 쪼개 둔 바로 그 까닭이다).
 * 타임아웃 회는 던져진 문장이 이미 「다시 시도하기 전에 결과를 먼저 확인해 주세요」라
 * 그대로 싣는다(`api/backend.ts:233`).
 */
function deleteReachUnknownReason(err: unknown): string | null {
  const msg = err instanceof Error ? err.message : typeof err === 'string' ? err : ''
  if (msg === '') return null
  if (isNetworkFailMessage(msg)) return NETWORK_FAIL_REASON
  if (isServerNoAnswerMessage(msg)) return deleteReason(err)
  return null
}

/**
 * @param err  요청이 던진 것(성공했으면 `null`)
 * @param data 서버 응답(요청이 던졌으면 `null`)
 *
 * ★판정 순서★ 던진 것이 먼저다(백엔드가 본인 글이 아니면 403, 없으면 404 를 던진다).
 * 그 다음이 `ok !== true` — 2xx 를 받았다는 것과 서버가 삭제를 못 박았다는 것은 다른 사실이다.
 */
export function communityDeleteView(err: unknown, data: DeleteReply): CommunityDeleteView {
  if (err !== null && err !== undefined) {
    // ★닿지 못했거나 답을 못 받은 회는 «실패» 가 아니다★ 아래 `ok !== true` 와 같은 «모름» 이다.
    const unknownReason = deleteReachUnknownReason(err)
    if (unknownReason !== null) {
      return {
        deleted: false,
        failed: true,
        forgetMine: false,
        close: false,
        kind: 'error',
        text:
          `삭제됐는지 알 수 없습니다(${unknownReason}) — ` +
          '글이 그대로 남아 있을 수 있으니 목록을 새로고침해 확인하고, 남아 있으면 다시 삭제해 주세요.',
        trace: '삭제 확인 안 됨',
      }
    }
    return {
      deleted: false,
      failed: true,
      forgetMine: false,
      close: false,
      kind: 'error',
      text: `글을 삭제하지 못했습니다(${deleteReason(err)}) — 글은 그대로 남아 있습니다.`,
      trace: '삭제 실패',
    }
  }

  // ★2xx 를 받았다고 삭제된 것이 아니다★ 서버가 `ok` 를 못 박지 않았으면 못 박지 않은 대로 말한다.
  if (!data || data.ok !== true) {
    return {
      deleted: false,
      failed: true,
      forgetMine: false,
      close: false,
      kind: 'error',
      text:
        '서버가 글을 삭제했다고 확인해 주지 않았습니다 — 삭제됐는지 알 수 없습니다. ' +
        '글이 그대로 남아 있을 수 있으니 목록을 새로고침해 확인하고, 남아 있으면 다시 삭제해 주세요.',
      trace: '삭제 확인 안 됨',
    }
  }

  return {
    deleted: true,
    failed: false,
    forgetMine: true,
    close: true,
    kind: 'success',
    text: '글을 삭제했습니다.',
    trace: null,
  }
}

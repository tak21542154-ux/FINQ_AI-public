// 폰 '커뮤니티 상세' 의 **내 글 삭제** 판정 (§178)
//
// 왜 있나 — 2026-09-02 실측: `alpha-mobile/` 전체에 `deleteCommunityPost` 가
// **한 번도 나오지 않는다.** 백엔드는 `DELETE /api/community/posts/{id}` 를
// 2026-07 부터 열어 두었고(`app/api/routes/community.py:328~337`, 본인/어드민만,
// 소프트 삭제 뒤 `{"ok": true}`), PC 는 그것을 쓴다
// (`alpha-desktop/src/components/community/CommunityDetailModal.tsx`).
// 즉 **폰으로 글을 쓴 고객은 그 글을 폰에서 지울 길이 없었다** — PC 를 깔지 않으면
// 영영 못 지운다. 익명 UGC 라 고객센터도 '본인 글' 임을 확인해 줄 방법이 없다.
//
// 삭제는 좋아요·신고보다 되돌리기 어렵다. 그래서 PC 가 조각 ㉜⁵(`d68079436`,
// `alpha-desktop/src/lib/communityDeleteState.ts`)에서 못 박은 판정을 그대로 가져온다:
// **2xx 를 받은 것과 서버가 삭제를 못 박은 것은 다른 사실이다.** `ok !== true` 인데
// 지웠다고 말하면, 글은 남아 있는데 이 기기의 '내 글' 표식만 사라져
// **다시 열어도 삭제 버튼이 안 뜬다** — 고객은 지웠다고 믿고, 다시 지울 방법도 잃는다.
//
// 형제 판정과 같은 모양이다 — `communityLikeState.ts`·`communityReportState.ts`·
// `communityDetailLoadState.ts`: 판정을 값으로 떼고, 화면은 그것만 말한다.

import { apiErrorText, isNetworkFailMessage, NETWORK_FAIL_REASON } from './apiErrorText';
import { isServerNoAnswerMessage } from './orderSendReach';

/** 삭제 요청의 응답 봉투(`api/client.ts` `deleteCommunityPost`). 모양이 어긋날 수 있으니 optional 이다. */
export type DeleteReply = { ok?: boolean } | null | undefined;

export type CommunityDeleteView = {
  /** 서버가 삭제를 **못 박았다**. 실패했거나 확인 못 했으면 false. */
  deleted: boolean;
  /** 삭제되지 않았다 — 사유와 [다시 시도] 를 낼 자리. */
  failed: boolean;
  /**
   * 이 기기의 '내 글' 표식(`forgetMyCommunityPostId`)을 지워도 되는가.
   * ★`deleted` 일 때만 true★ 확인 못 한 채 지우면 고객이 삭제 버튼을 영영 잃는다.
   */
  forgetMine: boolean;
  /** 목록으로 돌아가도 되는가. 글이 남아 있을 수 있으면 돌아가지 않는다 — 다시 시도해야 한다. */
  goBack: boolean;
  /** 결과 제목. */
  title: string;
  /** 결과 본문. 무엇이 어떻게 됐는지 사실만 적는다. */
  desc: string;
};

/**
 * 사유를 **고객이 읽을 말**로. (2026-09-07, 조각 ㉠³)
 *
 * ★지어낸 문제가 아니다★ `api/client.ts` 는 `API Error: <상태코드> — <사유>` 로 던지고,
 * 서버까지 못 갔으면 React Native 가 `Network request failed` 를 던진다. 예전 이 함수는
 * 그것을 **날것 그대로** 돌려줬고 삭제 실패 문장 앞머리에 그대로 박혔다.
 * 형제 판정 일곱 벌과 같은 규칙 한 벌을 쓴다(`lib/apiErrorText`).
 *
 * ★사유를 지어내지 않는다(§178)★ Error 도 문자열도 아니면 예전과 같은 자리표시자다.
 */
export function deleteReason(err: unknown): string {
  if (err instanceof Error && err.message) return apiErrorText(err, '알 수 없는 오류');
  if (typeof err === 'string' && err !== '') return apiErrorText(err, '알 수 없는 오류');
  return '알 수 없는 오류';
}

/**
 * 서버가 **받았는지 우리가 모르는** 회인가 (2026-09-25, 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᶜᵈ · PC 와 같은 자).
 *
 * ★지어낸 문제가 아니다 — 한 문장이 스스로와 어긋났다★ DELETE 는 `isResendSafe` 가
 * **아니라고** 하는 요청이라(`requestResend.ts:25` — SAFE 는 GET·HEAD 뿐) 타임아웃이면
 * `noResendTimeoutText` 가 `서버가 20초 안에 응답하지 않았습니다. 요청이 처리됐을 수도
 * 있으니 …` 를 던진다. 그런데 이 파일의 던진-것 갈래는 그 뒤에
 * `— 글은 그대로 남아 있습니다. 다시 시도해 주세요.` 를 붙였다 — 「처리됐을 수도 있다」와
 * 「그대로 남아 있다」가 **같은 카드 안에서** 부딪혔다(§178). 닿지 못한 회
 * (`Network request failed`)도 같다: 요청이 서버까지 갔는지조차 모른다.
 *
 * ★왜 중요한가★ 백엔드 삭제는 소프트 삭제이고(`community.py:331~340`) 숨긴 글도 그대로
 * 찾으므로 **다시 눌러도 `{ok:true}`** 다 — 위험한 쪽은 재시도가 아니라 **거짓 단언**이다.
 * 익명 UGC 라 고객센터가 '본인 글' 임을 확인해 줄 수도 없다(이 파일 머리말) — 「남아 있다」고
 * 읽은 고객은 이미 지운 글이 공개돼 있다고 믿은 채 물어볼 곳이 없다.
 *
 * ★새 판정 0건★ 가르는 자는 폰이 이미 쓰는 둘이다 — 정규식을 베끼지 않는다.
 *
 * @returns 이 회에 실을 **사유**. «모름» 이 아니면 `null`.
 *
 * ★닿지 못한 회만 사유를 갈아 낀다★ `deleteReason` 은 그 회에 `NETWORK_FAIL_TEXT`
 * (= 사유 + 「잠시 후 다시 시도해 주세요.」)를 주는데, 이 자리에서는 **확인이 먼저**다 —
 * 그래서 `NETWORK_FAIL_REASON` 만 떼어 쓴다(그 상수를 쪼개 둔 바로 그 까닭이다).
 * 타임아웃 회는 던져진 문장이 이미 「다시 시도하기 전에 결과를 먼저 확인해 주세요」라
 * 그대로 싣는다(`requestResend.noResendTimeoutText`).
 */
function deleteReachUnknownReason(err: unknown): string | null {
  const msg = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  if (msg === '') return null;
  if (isNetworkFailMessage(msg)) return NETWORK_FAIL_REASON;
  if (isServerNoAnswerMessage(msg)) return deleteReason(err);
  return null;
}

/**
 * @param err  요청이 던진 것(성공했으면 `null`)
 * @param data 서버 응답(요청이 던졌으면 `null`)
 *
 * ★판정 순서★ 던진 것이 먼저다(백엔드는 본인 글이 아니면 403, 없으면 404 를 던진다).
 * 그 다음이 `ok !== true` 다.
 */
export function communityDeleteView(err: unknown, data: DeleteReply): CommunityDeleteView {
  if (err !== null && err !== undefined) {
    // ★닿지 못했거나 답을 못 받은 회는 «실패» 가 아니다★ 아래 `ok !== true` 와 같은 «모름» 이다.
    const unknownReason = deleteReachUnknownReason(err);
    if (unknownReason !== null) {
      return {
        deleted: false,
        failed: true,
        forgetMine: false,
        goBack: false,
        title: '삭제됐는지 확인하지 못했습니다',
        desc:
          `${unknownReason} — 글이 그대로 남아 있을 수 있습니다. ` +
          '목록을 새로고침해 확인하고, 남아 있으면 다시 삭제해 주세요.',
      };
    }
    return {
      deleted: false,
      failed: true,
      forgetMine: false,
      goBack: false,
      title: '글을 삭제하지 못했습니다',
      desc: `${deleteReason(err)} — 글은 그대로 남아 있습니다. 다시 시도해 주세요.`,
    };
  }

  // ★2xx 를 받았다고 삭제된 것이 아니다★ 서버가 `ok` 를 못 박지 않았으면 못 박지 않은 대로 말한다.
  if (!data || data.ok !== true) {
    return {
      deleted: false,
      failed: true,
      forgetMine: false,
      goBack: false,
      title: '삭제됐는지 확인하지 못했습니다',
      desc:
        '서버가 글을 삭제했다고 확인해 주지 않았습니다 — 글이 그대로 남아 있을 수 있습니다. ' +
        '목록을 새로고침해 확인하고, 남아 있으면 다시 삭제해 주세요.',
    };
  }

  return {
    deleted: true,
    failed: false,
    forgetMine: true,
    goBack: true,
    title: '글을 삭제했습니다',
    desc: '이 글은 더 이상 커뮤니티 목록에 보이지 않습니다.',
  };
}

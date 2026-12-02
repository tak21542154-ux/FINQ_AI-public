// 폰 '커뮤니티 상세' 화면의 **신고 결과**를 판정한다 (§178)
//
// 왜 있나 — 화면(`app/community-detail.tsx:78`)이
// `await api.reportCommunityPost(postId); Alert.alert('접수', '신고가 접수됐어요.')` 였다.
// 세 가지가 틀렸다:
//
// 1. **`ok` 를 안 본다.** 2xx 이기만 하면 무조건 '접수됐다' 고 말한다 — 서버가 접수를
//    못 박지 않아도 그렇다. 못 물어본 것을 됐다고 말하는 자리다(§178 성공 위장).
// 2. **서버가 주는 것을 버린다.** 응답은 `{ ok, hidden, reports }`(`client.ts:590`)로
//    누적 신고 수와 자동 숨김 여부를 이미 주는데 화면이 둘 다 버렸다.
// 3. **화면에 흔적이 없다.** `Alert` 는 닫으면 끝이다. 그런데 백엔드
//    (`community.py:319` `s = _report_counts.setdefault(post_id, set()); s.add(user.id)`)는
//    **user_id 집합**이라 같은 사람이 다시 눌러도 수가 늘지 않는다 — 고객은 자기가 이미
//    신고한 글인지 알 방법이 없어 계속 누르고, 매번 똑같은 '접수' 를 본다.
//
// 처방은 형제들과 같다 — 판정을 값으로 분리한다: `communityLikeState.ts`(㋓⁸ `c1f16a25`),
// `communityDetailLoadState.ts`(㋓⁷ `2349c945`), `communityLoadState.ts`(㋓⁶ `0c3384d1`).

import { type Settled } from './communityLoadState';

export { settle, type Settled } from './communityLoadState';

import { apiErrorText } from './apiErrorText';

/**
 * 사유를 **고객이 읽을 말**로. (2026-09-07, 조각 ㉠³)
 *
 * ★지어낸 문제가 아니다★ 여기 들어오는 `err` 는 `api/client.ts` 가 던진 것이고,
 * 그 형식은 `API Error: <상태코드> — <사유>` 다. 서버까지 못 갔으면 React Native 가
 * 던지는 `Network request failed` 가 그대로 온다. 예전 이 함수는 `err.message` 를
 * **날것 그대로** 돌려줬고, 그 값이 화면 문장 안에 괄호로 박혔다 —
 * 「…조회에 실패했습니다(Network request failed)」.
 * PC 의 형제 판정은 이미 `lib/apiErrorText` 를 거친다
 * (`alpha-desktop/src/lib/communityBlockState.ts:65`) — 폰만 안 거쳤다.
 *
 * ★`client.ts` 의 throw 형식은 건드리지 않는다★ `app/login.tsx` 등이 그 문자열로
 * 분기하고 있다. **표시 직전에만** 걷어낸다.
 *
 * ★사유를 지어내지 않는다(§178)★ Error 도 문자열도 아니면 예전과 똑같이
 * 자리표시자('알 수 없는 오류')다 — 없는 사유를 만들지 않는다.
 */
function reason(err: unknown): string {
  if (err instanceof Error && err.message) return apiErrorText(err, '알 수 없는 오류');
  if (typeof err === 'string' && err !== '') return apiErrorText(err, '알 수 없는 오류');
  return '알 수 없는 오류';
}

/** 신고 요청의 응답 봉투(`client.ts:590`). */
export type ReportReply = { ok?: boolean; hidden?: boolean; reports?: number } | null;

export type CommunityReportState = {
  /** 접수됐다 — 화면에 남길 자리. 실패했거나 확인 못 했으면 false. */
  accepted: boolean;
  /**
   * 서버가 **확인해 준** 누적 신고 수. 확인 못 했으면 null —
   * ★null 을 1 이나 '이전 값 +1' 로 메우지 마라★ 그건 지어내는 것이다.
   * 서버가 user_id 집합으로 세므로 같은 사람이 다시 눌러도 이 값은 그대로다.
   */
  reports: number | null;
  /** 누적 신고로 이 글이 자동 숨김됐다고 서버가 못 박았다. */
  hidden: boolean;
  /** 접수되지 않았다 — 화면에 사유와 [다시 시도] 를 낼 자리. */
  failed: boolean;
  /** 화면에 낼 제목. 성공/실패 양쪽 다 있다(성공도 흔적을 남겨야 한다). */
  title: string | null;
  /** 화면에 낼 본문. 무엇을 못 했는지 / 무엇이 됐는지 이름으로 말한다. */
  desc: string | null;
};

export function communityReportState(input: { result: Settled<ReportReply> }): CommunityReportState {
  if (input.result.err !== null) {
    const why = reason(input.result.err);
    return {
      accepted: false,
      reports: null,
      hidden: false,
      failed: true,
      title: '신고를 접수하지 못했습니다',
      desc: `신고를 보내는 데 실패했습니다(${why}) — 접수되지 않았습니다. 다시 시도해 주세요.`,
    };
  }

  const data = input.result.data;

  // ★2xx 를 받았다고 접수된 것이 아니다★ 서버가 `ok` 를 못 박지 않았으면 못 박지 않은 대로 말한다.
  if (!data || data.ok !== true) {
    return {
      accepted: false,
      reports: null,
      hidden: false,
      failed: true,
      title: '신고가 접수됐는지 확인되지 않았습니다',
      desc:
        '서버가 신고를 접수했다고 확인해 주지 않았습니다 — 접수됐는지 알 수 없습니다. ' +
        '다시 시도해 주세요(같은 글을 두 번 신고해도 신고 수는 늘지 않습니다).',
    };
  }

  // 접수는 확인됐다. 숫자는 서버가 준 것만 쓴다 — 없으면 **모른다**(null).
  const n =
    typeof data.reports === 'number' && Number.isFinite(data.reports) ? data.reports : null;
  const hidden = data.hidden === true;

  if (hidden) {
    return {
      accepted: true,
      reports: n,
      hidden: true,
      failed: false,
      title: '신고가 접수됐고, 이 글은 숨김 처리됐습니다',
      desc:
        (n === null ? '누적 신고' : `누적 신고 ${n}건`) +
        '으로 이 글이 자동 숨김됐습니다. 목록에서도 더 이상 보이지 않습니다.',
    };
  }

  return {
    accepted: true,
    reports: n,
    hidden: false,
    failed: false,
    title: '신고가 접수됐습니다',
    desc:
      (n === null
        ? '이 글의 신고가 접수됐습니다.'
        : `이 글의 누적 신고는 ${n}건입니다.`) +
      ' 같은 글을 다시 신고해도 신고 수는 늘지 않습니다.',
  };
}

// 폰 '커뮤니티 상세' 화면의 **좋아요 결과**를 판정한다 (§178)
//
// 왜 있나 — 화면(`app/community-detail.tsx:51`)이
// `try { await api.likeCommunityPost(postId); load(); } catch {}` 였다. **빈 `catch`** 다.
// 좋아요가 실패하면 화면에 아무 일도 일어나지 않는다 — 숫자도 안 올라가고 사유도 없다.
// 고객은 먹혔는지 알 방법이 없어 **계속 누른다.** 그런데 백엔드
// (`community.py:308` `p.like_count = (p.like_count or 0) + 1`)는 **토글이 아니라
// 누를 때마다 +1** 이라, 사실은 성공했는데 화면 갱신만 늦은 경우 그 반복 탭이
// 그대로 중복 증가가 된다. 조용한 실패가 조용한 오작동으로 이어지는 자리다.
//
// 둘째 — 서버 응답이 `{ ok, like_count }`(`client.ts:587`)로 **새 좋아요 수를 이미
// 주는데** 화면이 그것을 버리고 `load()` 전체 재조회만 기다렸다. 서버가 확인해 준
// 숫자이므로 그대로 쓰는 것이 §178 에 맞다(지어내는 것이 아니다).
//
// 조각 ㋓⁷(`2349c945`)은 이 화면의 **첫 조회 갈래만** 고쳤다. 판정을 값으로 분리하는
// 방식은 그 형제들을 그대로 따른다 — `communityDetailLoadState.ts`(㋓⁷),
// `communityLoadState.ts`(㋓⁶ `0c3384d1`).

import { type Settled } from './communityLoadState';
import {
  apiErrorText,
  isNetworkFailMessage,
  NETWORK_FAIL_RETRY_ADVICE,
} from './apiErrorText';
import { isServerNoAnswerMessage } from './orderSendReach';

export { settle, type Settled } from './communityLoadState';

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

/** 좋아요 요청의 응답 봉투(`client.ts:587`). */
export type LikeReply = { ok?: boolean; like_count?: number } | null;

export type CommunityLikeState = {
  /**
   * 서버가 **확인해 준** 새 좋아요 수. 확인 못 했으면 null —
   * ★null 을 0 이나 '이전 값 +1' 로 메우지 마라★ 그건 성공 위장이다.
   */
  likeCount: number | null;
  /** 반영되지 않았다(또는 반영됐는지 모른다) — 화면에 사유를 낼 자리. */
  failed: boolean;
  /**
   * **다시 눌러도 되는가.** `failed` 와 따로 두는 까닭이 있다 (2026-09-24, 조각 ㎓⁸ᵐᵒᵇ).
   *
   * ★지어낸 문제가 아니다 — 소스로 셀다★ 화면(`app/community-detail.tsx:301`)은
   * 이 카드에 **[다시 시도] 버튼을 그려 놓고** `failed` 하나로만 갈랐다. 그런데
   * 백엔드의 좋아요는 토글이 아니라 **누를 때마다 +1**
   * (`app/api/routes/community.py:308` `p.like_count = (p.like_count or 0) + 1`)이고,
   * 아래 「답을 못 받은」 갈래는 요청이 **이미 서버에 닿아 +1 된 뒤**일 수 있다.
   * 그 회에 그 버튼을 누른 고객의 좋아요는 그대로 **두 번** 올라간다 —
   * 이 파일이 애초에 생긴 까닭인 바로 그 중복 증가다.
   *
   * ★참일 때만 켜다(§178)★ 서버가 **답을 준** 회 — 즉 사유가 실린 실패 — 만 `true` 다.
   * 답을 못 받은 회(닿지 못함·타임아웃)와 2xx 인데 `ok` 를 못 박은 회는
   * 반영됐는지 우리가 **모르므로** 권하지 않는다. PC 짝이 같은 칸을 같은 잣대로 쓴다
   * (`alpha-desktop/src/lib/communityLikeState.ts` · `ᵈʳᵛ-h⁴ᵐ⁶³` `39e47337b`).
   */
  retry: boolean;
  /** 사유 제목. 성공했으면 null. */
  errorTitle: string | null;
  /** 사유 본문. 무엇을 못 했는지 이름으로 말한다. */
  errorDesc: string | null;
};

const OK = (likeCount: number): CommunityLikeState => ({
  likeCount,
  failed: false,
  retry: false,
  errorTitle: null,
  errorDesc: null,
});

/**
 * 반영됐는지 **모르는** 회에 하는 말. 종전 「확인 안 됨」 갈래가 쓰던 꼬리 그대로고,
 * 떼어 둔 것은 아래 「답을 못 받은」 갈래가 **같은 말**을 해야 하기 때문이다.
 *
 * ★괄호 한 마디만 늘었다★ 그 회에는 [다시 시도] 버튼이 사라지므로, 왜 그냥 다시
 * 누르면 안 되는지를 말해 줄 자리가 여기밖에 없다. 낱말은 PC 짝이 쓰는 그것 그대로다
 * (`alpha-desktop/src/lib/communityLikeState.ts` 의 `UNKNOWN_TAIL`).
 */
const UNKNOWN_TAIL =
  '반영됐는지 알 수 없습니다. 글을 다시 불러온 뒤 숫자를 확인해 주세요' +
  '(확인 없이 다시 누르면 두 번 반영될 수 있습니다).';

/** 던져진 값에서 사람이 읽을 문자열만 꺼낸다. 없으면 빈 문자열 — 지어내지 않는다. */
function messageOf(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'string') return err;
  return '';
}

/** 그 실패가 **서버가 답을 안 준** 회인가 — 닿지 못했거나 기다리다 끊긴 회. */
function noAnswer(err: unknown): boolean {
  const msg = messageOf(err).trim();
  if (!msg) return false;
  return isNetworkFailMessage(msg) || isServerNoAnswerMessage(msg);
}

/**
 * 「답을 못 받은」 갈래의 괄호 안에 실을 사유.
 *
 * ★꼬리의 권유 한 절만 뗀다★ 이 갈래에 오는 두 문장은 끝이 똑같이
 * 「잠시 후 다시 시도해 주세요.」다(`apiErrorText.NETWORK_FAIL_TEXT` ·
 * `api/client.ts:157` 의 타임아웃 문장). 그것을 그대로 괄호에 실으면 **같은 카드가
 * 「다시 누르지 마라」와 「다시 시도해라」를 동시에** 말한다. 앞의 관측 사실
 * (무엇이 끊겼는지 · 몇 초를 기다렸는지)은 참이므로 한 글자도 건드리지 않는다.
 * ★판정을 두 벌로 짓지 않는다★ 떼는 기준은 이미 있는 상수
 * `NETWORK_FAIL_RETRY_ADVICE` 한 벌이고, 그 상수가 바뀌면 여기도 같이 바뀐다.
 */
function noAnswerReason(err: unknown): string {
  const why = reason(err);
  const t = why.trimEnd();
  if (!t.endsWith(NETWORK_FAIL_RETRY_ADVICE)) return why;
  return t.slice(0, -NETWORK_FAIL_RETRY_ADVICE.length).replace(/[\s—–-]+$/, '');
}

export function communityLikeState(input: { result: Settled<LikeReply> }): CommunityLikeState {
  if (input.result.err !== null) {
    /* ★답을 못 받은 회에 「아직 이 좋아요가 빠진 값입니다」는 거짓이다(§178)★ 닿지
       못했거나 기다리다 끊긴 회에 우리가 아는 것은 「서버의 답을 못 받았다」 하나뿐이다 —
       요청이 이미 서버에 닿아 `like_count` 가 +1 된 뒤일 수 있다(`apiErrorText` 의
       2026-09-18 실측: `Network request failed` 는 **헤더·본문 일부를 받은 뒤 끊긴 회**도
       같이 뭉친다). 그 회에 [다시 시도] 를 권하면 좋아요가 **두 번** 올라간다. */
    if (noAnswer(input.result.err)) {
      return {
        likeCount: null,
        failed: true,
        retry: false,
        errorTitle: '좋아요를 반영했는지 확인하지 못했습니다',
        errorDesc: `서버의 답을 받지 못했습니다(${noAnswerReason(input.result.err)}) — ${UNKNOWN_TAIL}`,
      };
    }
    const why = reason(input.result.err);
    return {
      likeCount: null,
      failed: true,
      retry: true,
      errorTitle: '좋아요를 반영하지 못했습니다',
      errorDesc:
        `좋아요를 보내는 데 실패했습니다(${why}) — 아래 숫자는 아직 이 좋아요가 빠진 값입니다. ` +
        '다시 시도해 주세요.',
    };
  }

  const data = input.result.data;

  // ★2xx 를 받았다고 반영된 것이 아니다★ 서버가 `ok` 를 못 박지 않았으면 못 박지 않은 대로 말한다.
  if (!data || data.ok !== true) {
    return {
      likeCount: null,
      failed: true,
      // 본문이 「확인 없이 다시 누르면 두 번 반영될 수 있습니다」라고 말하는 회다 —
      // 같은 카드가 [다시 시도] 를 권하면 제 본문과 반대되는 말을 한다.
      retry: false,
      errorTitle: '좋아요가 확인되지 않았습니다',
      errorDesc: `서버가 좋아요를 반영했다고 확인해 주지 않았습니다 — ${UNKNOWN_TAIL}`,
    };
  }

  // 응답은 왔는데 숫자가 없거나 숫자가 아니다 — 반영 자체는 확인됐으므로 실패로 보지 않되,
  // 숫자는 **모른다**(null). 화면은 재조회가 가져오는 값을 쓴다.
  if (typeof data.like_count !== 'number' || !Number.isFinite(data.like_count)) {
    return { likeCount: null, failed: false, retry: false, errorTitle: null, errorDesc: null };
  }

  return OK(data.like_count);
}

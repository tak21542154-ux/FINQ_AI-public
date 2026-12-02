// 폰 '커뮤니티 상세' 화면의 **작성자 차단 결과**를 판정한다 (§178)
//
// 왜 있나 — 화면(`app/community-detail.tsx:105~124`)이
// `try { const r = await api.blockCommunityAuthor(postId);
//        if (!r.data?.blocked) throw ...;
//        Alert.alert('차단 완료', ..., [{ onPress: () => router.back() }]) }
//  catch (e) { Alert.alert('차단 실패', e?.message ?? '...') }` 였다. 셋이 틀렸다:
//
// 1. **성공한 흔적이 화면에 안 남는다.** 알림을 닫는 순간 `router.back()` 으로 목록에
//    튕긴다 — 차단이 실제로 됐는지, 목록이 그 작성자 글을 걷어냈는지 확인할 자리가 없다.
// 2. **실패도 흔적이 안 남는다.** `Alert('차단 실패')` 는 닫으면 끝이고 [다시 시도] 가
//    없다. 백엔드(`app/api/routes/community.py:345~363`)는 자기 자신 차단 400·AI 글
//    400·없는 글 404 로 **사유를 이름으로 주는데**(`client.ts:158` 이 그 사유를 메시지에
//    실어 준다) 그 한 번의 알림 말고는 볼 자리가 없었다.
// 3. **요청 중 재탭 가드가 없다.** 응답이 느리면 고객은 됐는지 몰라 다시 누른다.
//
// 처방은 형제들과 같다 — 판정을 값으로 분리한다: `communityReportState.ts`(㋓⁹ `7da09e59`),
// `communityLikeState.ts`(㋓⁸ `c1f16a25`), `communityDetailLoadState.ts`(㋓⁷ `2349c945`).

import { type Settled } from './communityLoadState';
import { apiErrorText } from './apiErrorText';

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

/** 차단 요청의 응답 봉투(`client.ts:594`). */
export type BlockReply = { blocked?: boolean } | null;

export type CommunityBlockState = {
  /** 서버가 차단됐다고 못 박았다 — 화면에 남길 자리. 실패했거나 확인 못 했으면 false. */
  blocked: boolean;
  /** 차단되지 않았다 — 화면에 사유와 [다시 시도] 를 낼 자리. */
  failed: boolean;
  /**
   * 목록으로 돌아가도 되는가. 차단이 **확인된 뒤에만** true —
   * ★확인 못 한 채로 목록에 튕기지 마라★ 그러면 됐는지 못 됐는지 모른 채 화면이 사라진다.
   */
  canLeave: boolean;
  /** 화면에 낼 제목. 성공/실패 양쪽 다 있다(성공도 흔적을 남겨야 한다). */
  title: string | null;
  /** 화면에 낼 본문. 무엇이 됐는지 / 무엇을 못 했는지 이름으로 말한다. */
  desc: string | null;
};

export function communityBlockState(input: { result: Settled<BlockReply> }): CommunityBlockState {
  if (input.result.err !== null) {
    const why = reason(input.result.err);
    return {
      blocked: false,
      failed: true,
      canLeave: false,
      title: '작성자를 차단하지 못했습니다',
      desc: `차단 요청이 실패했습니다(${why}) — 이 작성자는 아직 차단되지 않았습니다. 다시 시도해 주세요.`,
    };
  }

  const data = input.result.data;

  // ★2xx 를 받았다고 차단된 것이 아니다★ 서버가 `blocked` 를 못 박지 않았으면 그대로 말한다.
  if (!data || data.blocked !== true) {
    return {
      blocked: false,
      failed: true,
      canLeave: false,
      title: '차단됐는지 확인되지 않았습니다',
      desc:
        '서버가 차단됐다고 확인해 주지 않았습니다 — 이 작성자의 글이 목록에서 빠졌는지 알 수 없습니다. ' +
        '다시 시도해 주세요(이미 차단된 작성자를 다시 차단해도 문제되지 않습니다).',
    };
  }

  return {
    blocked: true,
    failed: false,
    canLeave: true,
    title: '이 작성자를 차단했습니다',
    desc:
      '이 작성자의 글과 댓글은 목록에서 빠집니다. 차단 수는 설정 > 커뮤니티에서 확인할 수 있습니다.',
  };
}

// ── 되돌리기 ─────────────────────────────────────────────────────────────
// 왜 있나 — `client.ts:600` 의 `unblockCommunityAuthor(postId)`(DELETE, 멱등 `{"blocked":false}`)를
// **화면에서 한 번도 부르지 않았다.** 폰 고객은 잘못 눌러도 되돌릴 길이 없었고,
// 설정 > 커뮤니티는 개수만 알려주고 "차단은 커뮤니티 글 상세 화면에서" 라고만 했다.
// ★되돌릴 수 있는 자리는 한 곳뿐이다★ 차단하면 그 글은 상세가 404 로 은닉하므로
// (`community.py:200`) 다시 열 수 없다 — 단서는 **방금 차단한 그 화면의 글 번호**다.
// 폰은 차단 성공 뒤에도 상세에 머무르므로(성공 카드 + [목록으로]) 그 카드가 그 자리다.

export type CommunityUnblockState = {
  /** 서버가 해제됐다고 못 박았다. 확인 못 했으면 false — 지어내지 않는다. */
  unblocked: boolean;
  /** 해제되지 않았다 — 사유와 [다시 시도] 를 낼 자리. */
  failed: boolean;
  title: string;
  desc: string;
};

export function communityUnblockState(input: { result: Settled<BlockReply> }): CommunityUnblockState {
  if (input.result.err !== null) {
    const why = reason(input.result.err);
    return {
      unblocked: false,
      failed: true,
      title: '차단을 해제하지 못했습니다',
      desc: `해제 요청이 실패했습니다(${why}) — 이 작성자는 아직 차단된 상태입니다. 다시 시도해 주세요.`,
    };
  }

  const data = input.result.data;

  // ★2xx 를 받았다고 해제된 것이 아니다★ 서버가 `blocked: false` 를 못 박아야 해제다.
  if (!data || data.blocked !== false) {
    return {
      unblocked: false,
      failed: true,
      title: '해제됐는지 확인되지 않았습니다',
      desc:
        '서버가 해제됐다고 확인해 주지 않았습니다 — 이 작성자의 글이 목록으로 돌아왔는지 알 수 없습니다. ' +
        '다시 시도해 주세요(이미 해제된 작성자를 다시 해제해도 문제되지 않습니다).',
    };
  }

  return {
    unblocked: true,
    failed: false,
    title: '차단을 해제했습니다',
    desc: '이 작성자의 글과 댓글이 목록에 다시 나옵니다.',
  };
}


// ── 전부 해제 ────────────────────────────────────────────────────────────
// 왜 있나 — 위의 `communityUnblockState` 는 **글 번호가 손에 있을 때만** 쓸 수 있다
// (`DELETE /posts/{id}/block-author`). 그런데 차단하면 그 글은 상세가 404 로 은닉되므로
// (`community.py:200`) 화면을 나간 고객은 번호를 잃고 **영영 못 푼다.**
// 익명 원칙상 차단 '목록' 은 서버가 내주지 않으니(상대 정보 미노출) 목록 없이 되는
// `DELETE /api/community/blocks`(전부 해제, `community.py:392`)가 유일한 되돌림이다.
// 설정 > 커뮤니티는 이미 개수를 읽고 있다 — 그 자리에 붙인다.

/** 전부 해제 응답 봉투(`client.ts` — `{"removed": n, "count": 남은 개수}`). */
export type ClearBlocksReply = { removed?: number; count?: number } | null;

export type CommunityClearBlocksState = {
  /** 서버가 '남은 차단 0' 을 못 박았다. 확인 못 했으면 false — 지어내지 않는다. */
  cleared: boolean;
  /** 해제되지 않았다 — 사유와 [다시 시도] 를 낼 자리. */
  failed: boolean;
  /** 화면에 다시 그릴 차단 개수. 확인 못 했으면 null(=조회 불가로 두고 다시 읽는다). */
  count: number | null;
  title: string;
  desc: string;
};

export function communityClearBlocksState(
  input: { result: Settled<ClearBlocksReply> },
): CommunityClearBlocksState {
  if (input.result.err !== null) {
    const why = reason(input.result.err);
    return {
      cleared: false,
      failed: true,
      count: null,
      title: '차단을 해제하지 못했습니다',
      desc: `해제 요청이 실패했습니다(${why}) — 차단은 그대로 남아 있습니다. 다시 시도해 주세요.`,
    };
  }

  const data = input.result.data;

  // ★2xx 를 받았다고 풀린 것이 아니다★ 서버가 `count: 0` 을 못 박아야 전부 해제다.
  if (!data || typeof data.count !== 'number') {
    return {
      cleared: false,
      failed: true,
      count: null,
      title: '해제됐는지 확인되지 않았습니다',
      desc:
        '서버가 남은 차단 수를 알려주지 않았습니다 — 풀렸는지 알 수 없습니다. ' +
        '다시 시도해 주세요(이미 해제됐어도 문제되지 않습니다).',
    };
  }

  if (data.count > 0) {
    // 일부만 풀렸다 — 성공이라 말하지 않는다.
    return {
      cleared: false,
      failed: true,
      count: data.count,
      title: '일부가 해제되지 않았습니다',
      desc: `아직 ${data.count}명이 차단된 상태입니다. 다시 시도해 주세요.`,
    };
  }

  const removed = typeof data.removed === 'number' && data.removed > 0 ? data.removed : 0;
  return {
    cleared: true,
    failed: false,
    count: 0,
    title: removed > 0 ? '차단을 모두 해제했습니다' : '해제할 차단이 없었습니다',
    desc:
      removed > 0
        ? `${removed}명의 차단을 해제했습니다. 그 작성자들의 글과 댓글이 커뮤니티 목록에 다시 나옵니다.`
        : '차단 중인 작성자가 없습니다.',
  };
}


// ── 차단 수를 «읽지 못한» 회 ──────────────────────────────────────────────
// 왜 있나 — 설정 > 커뮤니티의 「차단한 작성자」 줄은 `getCommunityBlocks()` 를
// `try { setBlockCount(blocks.data.count) } catch { setBlockCount(null) }` 로만 읽었다.
// 셋이 틀렸다:
//
// 1. **사유를 버린다.** `catch` 가 예외를 인자로 받지도 않는다. 고객이 그 줄을 눌러도
//    「로그인 및 네트워크 상태를 확인하세요」 한 줄뿐이라, 로그인이 풀린 것인지
//    서버가 500 인지 전화가 끊긴 것인지 알 길이 없다.
// 2. **그 자리에서 다시 물어볼 길이 없다.** 이 조회는 `loadSettings()` 안에만 있고
//    그것은 화면을 열 때 한 번 돈다 — 한 번 넘어지면 되읽는 길이 «화면을 나갔다
//    오는 것» 뿐이다(형제 `handleReloadPush` 는 이미 그 길을 냈다, `fab7c9b85`).
// 3. **서버가 수를 안 줘도 그것을 «내 차단 수» 로 그린다.** `blocks.data.count` 가
//    없으면 `undefined` 가 담기고 `blockCount !== null` 이 참이라 화면은
//    「undefined명」 을 적는다 — 확인 못 한 것을 확인한 척한다(§178).
//
// 그래서 판정을 값으로 뽑는다 — 형제들과 같은 꼴이다.

/** 차단 수 조회의 응답 봉투(`client.ts:785` — `{"count": n}`). */
export type BlocksCountReply = { count?: number } | null;

export type CommunityBlockCountState = {
  /** 서버가 못 박은 차단 수. 확인 못 했으면 null — 지어내지 않는다. */
  count: number | null;
  /** 읽지 못했다 — 사유와 [다시 시도] 를 낼 자리. */
  failed: boolean;
  /** 「차단한 작성자」 줄 오른쪽에 적을 값. */
  value: string;
  title: string;
  desc: string;
  /** 알림에 [다시 시도] 를 낼 것인가 — 못 읽은 회에만. */
  canRetry: boolean;
  /** 알림에 [모두 해제] 를 낼 것인가 — 차단이 실제로 있다고 확인된 회에만. */
  canClear: boolean;
};

/**
 * 차단 수 조회 결과를 화면이 쓸 값으로 바꾼다.
 *
 * ★아직 안 읽은 회(`result: null`)와 못 읽은 회를 가른다★ 열자마자 뜨는 줄이
 * 「조회 불가」 라고 단정하면 안 된다 — 그때는 아직 묻는 중이다.
 */
export function communityBlockCountState(input: {
  /** 조회 결과. null = 아직 안 읽었다(화면을 여는 중). */
  result: Settled<BlocksCountReply> | null;
  /** 지금 다시 읽는 중인가 — 진행 중임을 줄에 적는다. */
  reloading?: boolean;
  /** 지금 전부 해제 중인가 — 그 표시가 먼저다. */
  clearing?: boolean;
}): CommunityBlockCountState {
  const known =
    input.result !== null &&
    input.result.err === null &&
    typeof input.result.data?.count === 'number'
      ? (input.result.data as { count: number }).count
      : null;

  // 줄에 적을 값 — 진행 중인 일이 먼저다.
  const value = input.clearing
    ? '해제 중…'
    : input.reloading
      ? '다시 읽는 중…'
      : input.result === null
        ? '읽는 중…'
        : known !== null
          ? `${known}명`
          : '조회 불가';

  if (input.result === null) {
    return {
      count: null,
      failed: false,
      value,
      title: '차단한 작성자',
      desc: '차단한 작성자 수를 읽는 중입니다. 잠시 뒤 다시 눌러 주세요.',
      canRetry: false,
      canClear: false,
    };
  }

  if (known === null) {
    // ★사유를 이름으로 말한다★ 요청이 넘어졌으면 그 사유를, 2xx 인데 수가 없으면
    //   그것을 그대로 — 둘은 고객이 할 일이 다르다(하나는 재시도, 하나는 문의).
    //
    // ★원인을 «고르지» 않는다(2026-09-20, 조각 ᵈʳᵛ-g⁵)★ 여기 붙던 꼬리말은
    //   「로그인 및 네트워크 상태를 확인한 뒤 다시 시도해 주세요.」 였는데, 그 말은
    //   `why` 가 이미 이름으로 말한 사유와 어긋난다:
    //     · 401 은 `deps.py:33` 이 「세션이 만료되었습니다. 다시 로그인해주세요.」를
    //       주고, 인증 헤더가 없으면 `apiErrorText` 가 `NOT_LOGGED_IN_ACTION_TEXT`
    //       (「로그인이 필요합니다 — 다시 로그인한 뒤 시도해 주세요.」)로 바꾼다 —
    //       거기에 «네트워크도 의심하라» 를 덧붙이면 고객이 멀쩡한 와이파이를 붙잡는다.
    //     · 닿지 못한 회는 `NETWORK_FAIL_TEXT` 가 이미 「…잠시 후 다시 시도해 주세요.」
    //       까지 말한다 — 거기에 «로그인도 의심하라» 를 덧붙이면 멀쩡한 세션을 끊는다.
    //     · `/blocks`(`community.py:386`)가 500 으로 넘어진 회는 본문이 평문이라
    //       사유가 「알 수 없는 오류 (500)」 다 — 그때 둘 다 단정하면 **둘 다 거짓**이다.
    //   이 파일의 형제 셋(`communityBlockState`·`communityUnblockState`·
    //   `communityClearBlocksState`)은 이미 사유 뒤에 「다시 시도해 주세요.」만 적는다.
    //   이 갈래만 갈라져 있었다 — 형제들과 같은 말로 맞춘다(§178).
    const why = input.result.err !== null ? reason(input.result.err) : null;
    return {
      count: null,
      failed: true,
      value,
      title: '차단 수를 읽지 못했습니다',
      desc:
        why !== null
          ? `차단한 작성자 수를 서버에서 읽지 못했습니다(${why}) — 지금 몇 명을 차단 중인지 알 수 없습니다. ` +
            '다시 시도해 주세요.'
          : '서버가 차단 수를 알려주지 않았습니다 — 지금 몇 명을 차단 중인지 알 수 없습니다. 다시 시도해 주세요.',
      canRetry: true,
      canClear: false,
    };
  }

  if (known === 0) {
    return {
      count: 0,
      failed: false,
      value,
      title: '차단한 작성자',
      desc: '차단 중인 작성자가 없습니다.\n커뮤니티 글 상세 화면에서 작성자를 차단할 수 있습니다.',
      canRetry: false,
      canClear: false,
    };
  }

  // ★익명 커뮤니티라 누구를 차단했는지는 서버가 알려주지 않는다★
  // (상대 정보 미노출) — 그래서 목록이 아니라 '모두 해제' 만 낸다.
  return {
    count: known,
    failed: false,
    value,
    title: '차단한 작성자',
    desc:
      `현재 ${known}명의 작성자를 차단 중입니다.\n` +
      '차단한 작성자의 글과 댓글은 목록에 표시되지 않습니다.\n\n' +
      '익명 커뮤니티라 누구를 차단했는지는 표시할 수 없습니다. ' +
      '개별 해제는 차단한 직후 그 글 화면에서만 되므로, 되돌리려면 모두 해제하세요.',
    canRetry: false,
    canClear: true,
  };
}

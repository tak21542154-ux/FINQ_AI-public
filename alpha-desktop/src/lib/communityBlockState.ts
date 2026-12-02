/**
 * PC 커뮤니티 상세(`CommunityDetailModal`)의 **작성자 차단 결과** 판정 (§178)
 *
 * ★왜 새로 필요한가 — PC 에는 차단이 통째로 없었다★
 * 백엔드는 2026-07-12(스토어 UGC 요건)부터
 * `POST/DELETE /api/community/posts/{id}/block-author` 와 `GET /api/community/blocks` 를
 * 주고 있고(`app/api/routes/community.py:345~390`), 목록·상세 조회는
 * `_exclude_blocked_posts`/`_exclude_blocked_comments` 로 차단한 작성자의 글과 댓글을
 * 실제로 걷어낸다(`:89~110`·`:185`·`:200`). 폰은 `client.ts:598` +
 * `src/lib/communityBlockState.ts` 로 붙어 있는데, PC 는
 * `grep -n 'block-author' alpha-desktop/src/api/*.ts` 가 **0건**이었다 —
 * PC 고객은 스팸·욕설 작성자를 만나도 신고밖에 못 했고, 그 작성자의 글을
 * 목록에서 걷어낼 방법이 없었다.
 *
 * ★폰의 판정을 그대로 옮기되 PC 어휘로 좁힌다★ 폰(`communityBlockState.ts`)은
 * `Alert` 두 줄(title/desc)이라 문구가 둘이고, PC 는 형제들과 같이 토스트 한 줄 +
 * 버튼 옆 흔적이다 — `communityReportState.ts`(㉜‴)·`communityDeleteState.ts`(㉜⁵)
 * 와 같은 `kind`/`text`/`trace` 모양으로 맞췄다.
 *
 * ★2xx 를 받은 것과 차단을 못 박은 것은 다른 사실이다★ 백엔드는 성공 시
 * `{"blocked": True}` 를 준다(멱등 — 이미 차단돼 있어도 같은 응답). `blocked !== true`
 * 면 이 작성자의 글이 목록에서 빠졌는지 **알 수 없으므로** 차단됐다고 말하지 않는다.
 */

import { apiErrorText } from './apiErrorText'

/** 차단 요청의 응답 봉투(`api/backend.ts` `blockCommunityPostAuthor`). 모양이 어긋날 수 있다. */
export type BlockReply = { blocked?: boolean } | null | undefined

export type CommunityBlockView = {
  /** 서버가 차단을 **못 박았다**. 실패했거나 확인 못 했으면 false. */
  blocked: boolean
  /** 차단되지 않았다 — 사유와 [다시 시도] 를 낼 자리. */
  failed: boolean
  /**
   * 모달을 닫아도 되는가. ★`blocked` 일 때만 true★
   * 차단이 확인되면 이 글은 이 고객에게 더 이상 보이지 않는다
   * (`get_post` 가 차단 작성자의 글을 404 로 은닉한다 — `community.py:200`).
   * 확인 못 했으면 닫지 않는다 — 그러면 됐는지 모른 채 화면이 사라진다.
   */
  close: boolean
  /** 토스트 색. */
  kind: 'success' | 'error'
  /** 토스트 문구 — 무엇이 됐는지 / 무엇을 못 했는지 이름으로 말한다. */
  text: string
  /**
   * 차단 버튼 옆에 남길 흔적. 토스트는 사라지지만 이건 모달이 열려 있는 동안 남는다.
   * ★성공은 null★ 모달이 곧 닫히므로 남길 자리가 없다.
   */
  trace: string | null
}

/**
 * 사유를 사람 말로. 서버·네트워크가 준 메시지가 있으면 그대로 쓴다(지어내지 않는다).
 *
 * ★원문을 그대로 돌려주면 안 된다★ 이 자리의 호출자는 `apiFetch`(`src/api/backend.ts:248`)라
 * 던져지는 것이 `` `<경로> → <상태코드>: <본문>` `` 이다. 그대로 실으면 고객이 읽는 것은
 * `차단하지 못했습니다 (/api/community/posts/12/block-author → 500: {"detail":"…"})` 이고
 * 정작 사유는 그 JSON 안에 묻힌다.
 * 조각 ㋕ᵃ 의 `apiErrorText` 로 **표시 직전에만** 걷어낸다 — `backend.ts` 의 throw 형식은
 * 건드리지 않는다(그 형식으로 분기하는 코드가 넷 있다). 서버가 준 사유가 없으면
 * 상태코드를 괄호로 남긴다(`알 수 없는 오류 (500)`) — 문의할 때 그 숫자가 유일한 단서다.
 */
export function blockReason(err: unknown): string {
  return apiErrorText(err, '알 수 없는 오류')
}

/**
 * @param err  요청이 던진 것(성공했으면 `null`)
 * @param data 2xx 응답 본문(던졌으면 `null`)
 */
export function communityBlockView(err: unknown, data: BlockReply): CommunityBlockView {
  if (err !== null && err !== undefined) {
    // 백엔드가 사유를 이름으로 준다 — 없는 글 404 · AI 글 400 · 자기 자신 400.
    const why = blockReason(err)
    return {
      blocked: false,
      failed: true,
      close: false,
      kind: 'error',
      text: `작성자를 차단하지 못했습니다 (${why})`,
      trace: '차단 실패',
    }
  }

  if (!data || data.blocked !== true) {
    return {
      blocked: false,
      failed: true,
      close: false,
      kind: 'error',
      text:
        '서버가 차단됐다고 확인해 주지 않았습니다 — 이 작성자의 글이 목록에서 빠졌는지 알 수 없습니다. ' +
        '다시 시도해 주세요(이미 차단된 작성자를 다시 차단해도 문제되지 않습니다).',
      trace: '차단 확인 안 됨',
    }
  }

  return {
    blocked: true,
    failed: false,
    close: true,
    kind: 'success',
    text: '이 작성자를 차단했습니다 — 이 작성자의 글과 댓글이 목록에서 빠집니다.',
    trace: null,
  }
}

/* ────────────────────────────────────────────────────────────────────────────
 * 조각 ㉝′ — **해제**와 **내 차단 개수**
 *
 * ★왜 필요한가★ 위 `communityBlockView` 로 PC 에 차단이 생겼지만 되돌릴 길이 없었다.
 * 잘못 눌러 차단한 작성자의 글은 그 순간부터 목록·상세에서 빠지므로
 * (`community.py:185`·`:200`) **그 글을 다시 열어 해제할 수 없다** — 해제는 상세가 아니라
 * 목록 쪽에 자리가 있어야 하고, 방금 차단한 글 번호를 기억하고 있어야 가능하다.
 * 백엔드의 `DELETE .../block-author` 는 차단 필터를 타지 않고 글을 id 로 바로 찾으므로
 * (`community.py:367~383`) 기억해 둔 번호로 해제된다.
 * ──────────────────────────────────────────────────────────────────────────── */

export type CommunityUnblockView = {
  /** 서버가 **해제를 못 박았다**(`blocked === false`). 확인 못 했으면 false. */
  unblocked: boolean
  /** 실패했거나 확인하지 못했다 — [다시 시도] 를 낼 자리. */
  failed: boolean
  kind: 'success' | 'error'
  text: string
}

/**
 * 해제 응답 판정. 성공 응답은 `{"blocked": false}` 이고 멱등이다
 * (차단돼 있지 않아도 같은 응답 — 두 번 눌러도 문제되지 않는다).
 *
 * ★`blocked !== false` 면 해제됐다고 말하지 않는다★ 2xx 를 받은 것과 이 작성자의 글이
 * 목록에 돌아온 것은 다른 사실이다(§178).
 */
export function communityUnblockView(err: unknown, data: BlockReply): CommunityUnblockView {
  if (err !== null && err !== undefined) {
    const why = blockReason(err)
    return {
      unblocked: false,
      failed: true,
      kind: 'error',
      text: `차단을 해제하지 못했습니다 (${why})`,
    }
  }
  if (!data || data.blocked !== false) {
    return {
      unblocked: false,
      failed: true,
      kind: 'error',
      text:
        '서버가 해제됐다고 확인해 주지 않았습니다 — 이 작성자의 글이 목록으로 돌아왔는지 알 수 없습니다. ' +
        '다시 시도해 주세요(이미 해제된 작성자를 다시 해제해도 문제되지 않습니다).',
    }
  }
  return {
    unblocked: true,
    failed: false,
    kind: 'success',
    text: '차단을 해제했습니다 — 이 작성자의 글과 댓글이 목록에 다시 나옵니다.',
  }
}

/** `GET /api/community/blocks` 응답 봉투 — 익명 커뮤니티라 **개수뿐**이다. */
export type BlockCountReply = { count?: unknown } | null | undefined

export type CommunityBlockCountView = {
  /** 서버가 준 숫자를 실제로 읽었는가. */
  known: boolean
  /** 읽었을 때의 값(못 읽었으면 0 — 표시에 쓰지 마라, `label` 로 판단한다). */
  count: number
  /**
   * 화면에 낼 문구. **`null` 이면 자리를 내지 않는다** —
   * 못 읽었을 때(숫자를 지어내지 않는다, §178)와 0명일 때(낼 것이 없다) 둘 다 `null`.
   */
  label: string | null
  /** 툴팁 — 서버가 상대 정보를 주지 않는다는 사실을 여기서 말한다. */
  title: string
  /**
   * 이 값이 **방금 읽은 것이 아니라 마지막으로 읽어 둔 값**인가(조각 ㉝⁶).
   * 조용한 갱신이 실패했을 때만 true — 툴팁이 그 사실을 밝힌다(§178).
   */
  stale?: boolean
}

/**
 * 차단 개수 판정.
 * ★목록 UI 를 지어내지 마라★ 서버는 상대의 닉네임·id 를 주지 않는다(익명 원칙,
 * `community.py:386~390`). 그러므로 "누구를 차단했는지" 는 PC 도 폰도 보여 줄 수 없고,
 * 낼 수 있는 것은 개수와 '되돌리는 길' 뿐이다.
 */
export function communityBlockCountView(
  err: unknown,
  data: BlockCountReply,
): CommunityBlockCountView {
  const miss = (title: string): CommunityBlockCountView => ({
    known: false,
    count: 0,
    label: null,
    title,
  })
  if (err !== null && err !== undefined) return miss(`차단 수를 읽지 못했습니다 (${blockReason(err)})`)
  const raw = data?.count
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0) {
    return miss('차단 수를 읽지 못했습니다 (응답을 이해할 수 없습니다)')
  }
  const count = Math.floor(raw)
  return {
    known: true,
    count,
    label: count > 0 ? `차단 ${count}명` : null,
    title:
      count > 0
        ? `이 계정이 차단한 작성자 ${count}명 — 익명 커뮤니티라 누구인지는 서버도 알려주지 않습니다. ` +
          '차단 직후라면 아래 줄의 [차단 해제] 로 되돌릴 수 있습니다.'
        : '차단한 작성자가 없습니다',
  }
}

/* ── 조용한 갱신 판정 (조각 ㉝⁶) ──────────────────────────────────────────────
 * 왜 있나 — 차단 수는 **다른 기기에서도 바뀐다.** 폰 설정의 [N명 모두 해제] 를 누르면
 * 서버 숫자는 0 이 되는데, PC 패널은 열릴 때 한 번만 읽으므로 칩이 옛 숫자로 남아 있었다.
 * 그래서 이제 창이 다시 보일 때(포커스·가시성 복귀 — 목록을 이미 다시 읽는 자리)
 * 차단 수도 함께 맞춘다.
 *
 * ★그 갱신이 실패했다고 이미 읽어 둔 숫자를 빼앗으면 안 된다★ `communityBlockCountView`
 * 는 실패를 `label: null` 로 내므로 그대로 쓰면 **칩이 통째로 사라진다** — 목록이
 * `communityListLoadView` 로 피한 병(조용한 갱신 실패가 읽던 것을 지운다)이 칩에 그대로
 * 난다. 마지막으로 읽은 값을 남기되 **새로 읽은 값인 척하지 않는다**: `stale: true` 로
 * 표시하고 툴팁에 실패 사유를 붙인다(§178).
 * ──────────────────────────────────────────────────────────────────────────── */

/**
 * 조용한 갱신 결과를 화면에 반영할지 판정한다.
 *
 * - 새로 읽었으면(`next.known`) 그대로 쓴다 — 0명이 되어 칩이 사라지는 것도 **사실**이다.
 * - 못 읽었는데 앞서 읽어 둔 숫자가 있으면 그것을 남기고 `stale` 로 표시한다.
 * - 앞서도 못 읽었으면 새 실패를 그대로 쓴다(낼 자리가 없다).
 */
export function communityBlockCountRefresh(
  prev: CommunityBlockCountView | null | undefined,
  next: CommunityBlockCountView,
): CommunityBlockCountView {
  if (next.known) return next
  if (!prev?.known || prev.label === null) return next
  return {
    known: false,
    stale: true,
    count: prev.count,
    label: prev.label,
    title: `${prev.title} (${next.title} — 마지막으로 읽은 값입니다)`,
  }
}

/* ── 못 읽은 회에 말하는 자리 (조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵇˡ) ────────────────────────────────
 * ★지어낸 문제가 아니다 — 소스로 셌다(2026-09-25). 추측 0건.★
 * `communityBlockCountView` 는 **못 읽은 회**를 `label: null` 로 낸다. 그런데
 * `CommunityPanel.tsx` 는 칩·[모두 해제]·확인 세 자리를 모두 `blockCount?.label` 로
 * 걸어 두었다(`:401`·`:414`·`:423`) — 즉 못 읽은 회에 ::
 *   ⑴ 이 함수가 이미 만들어 둔 사유(`title` = 「차단 수를 읽지 못했습니다 (…)」)를
 *      **읽는 자리가 0곳**이다. 툴팁은 칩에 붙어 있고 그 칩이 안 그려진다.
 *   ⑵ **차단을 되돌릴 손잡이가 0개**가 된다. 개별 [차단 해제] 는 `justBlockedId` 가
 *      살아 있는 동안만 뜨고(패널을 닫으면 사라진다) 차단된 글은 상세가 404 로
 *      숨으므로(`community.py:200`), [모두 해제] 가 유일한 되돌림이다.
 *   ⑶ 다시 읽을 길이 **창을 다시 띄우는 것**뿐이다 — 조용한 갱신은 포커스 복귀에만 돈다.
 * 「0명이라 자리가 안 난다」와 「못 읽어서 자리가 안 난다」는 **고객이 할 일이 다르다.**
 *
 * ★폰은 이 병을 이미 고쳤다★ `alpha-mobile/src/lib/communityBlockState.ts` 의
 * `communityBlockCountState` 는 못 읽은 회에 줄 값을 「조회 불가」로 적고
 * `failed`·`canRetry` 를 세워 사유와 [다시 시도] 를 낸다. PC 만 남아 있었다.
 *
 * ★새 어휘를 지어내지 않는다★ 사유 문장은 위 `communityBlockCountView` 가 만든
 * `title` 그대로이고, 가운데 한 절(「지금 몇 명을 차단 중인지 알 수 없습니다」)은
 * 폰 `communityBlockCountState` 의 실패 문장에 있는 그 말이다.
 * ★`stale` 은 여기 오지 않는다★ 그때는 마지막으로 읽은 값이 칩에 그려지고 사유가
 * 이미 그 툴팁에 붙어 있다(`communityBlockCountRefresh`) — 두 번 말하지 않는다.
 * ★[모두 해제] 를 여기에 달지 않는다★ 차단이 있는지조차 모르는 회다. 폰도 그 회에
 * `canClear: false` 다 — 모르는 것을 근거로 지우는 버튼을 내놓지 않는다(§178).
 * ──────────────────────────────────────────────────────────────────────────── */

/** 못 읽은 회에 칩에 적는 말. 폰 줄 값(「조회 불가」)과 같은 낱말이다. */
export const BLOCK_COUNT_FAIL_CHIP = '차단 수 조회 불가'

/** 다시 읽는 손잡이의 이름. */
export const BLOCK_COUNT_FAIL_RETRY = '다시 읽기'

export type CommunityBlockCountFailNotice = {
  /** 칩에 적을 말. */
  chip: string
  /** 툴팁 — 사유와, 되돌릴 손잡이가 왜 안 보이는지. */
  title: string
  /** 손잡이 이름. */
  retry: string
}

/**
 * 「차단 수를 못 읽었다」를 말할 자리가 필요한 회인가.
 *
 * - `null`(비로그인·아직 안 읽음) → `null`. 묻는 중인 것을 「못 읽었다」고 하지 않는다.
 * - 읽었으면 → `null`. 0명이어도 낼 것이 없다(칩이 없는 것이 사실이다).
 * - `stale`(마지막으로 읽은 값을 들고 있다) → `null`. 그 칩이 이미 사유를 말한다.
 */
export function communityBlockCountFailNotice(
  v: CommunityBlockCountView | null | undefined,
): CommunityBlockCountFailNotice | null {
  if (!v) return null
  if (v.known) return null
  if (v.label !== null) return null
  return {
    chip: BLOCK_COUNT_FAIL_CHIP,
    title:
      `${v.title} — 지금 몇 명을 차단 중인지 알 수 없습니다. ` +
      `[${BLOCK_COUNT_FAIL_RETRY}] 를 눌러 주세요. ` +
      '차단을 되돌리는 [모두 해제] 는 차단 수를 읽은 뒤에 뜹니다.',
    retry: BLOCK_COUNT_FAIL_RETRY,
  }
}

/* ── 전부 해제 (조각 ㉝⁵) ─────────────────────────────────────────────────────
 * 왜 있나 — 위 `communityUnblockView` 는 **글 번호가 손에 있을 때만** 쓸 수 있다.
 * PC 의 [차단 해제] 는 방금 차단한 글 번호(`justBlockedId`)를 패널이 들고 있는 동안만
 * 뜨는데, 패널을 닫으면 그 번호가 사라지고 차단된 글은 상세가 404 로 은닉되므로
 * (`community.py:200`) 되돌릴 수단이 0 이 된다.
 * 익명 원칙상 차단 '목록' 은 서버가 내주지 않으니(상대 정보 미노출) 목록 없이 되는
 * `DELETE /api/community/blocks`(전부 해제, `community.py:392`)가 유일한 되돌림이다.
 * 패널 헤더는 이미 개수를 읽고 있다(`communityBlockCountView`) — 그 칩 옆에 붙인다.
 * ──────────────────────────────────────────────────────────────────────────── */

/** 전부 해제 응답 봉투 — `{"removed": n, "count": 남은 개수}`. */
export type ClearBlocksReply = { removed?: unknown; count?: unknown } | null | undefined

export type CommunityClearBlocksView = {
  /** 서버가 **남은 차단 0 을 못 박았다.** 확인 못 했으면 false — 지어내지 않는다(§178). */
  cleared: boolean
  /** 풀리지 않았다/확인 못 했다 — 사유와 [다시 시도] 를 낼 자리. */
  failed: boolean
  kind: 'success' | 'error'
  text: string
}

/**
 * 전부 해제 판정.
 *
 * ★2xx 를 받은 것과 차단이 풀린 것은 다른 사실이다★ 서버가 `count: 0` 을 못 박아야만
 * '모두 해제했다' 고 말한다. 숫자를 못 읽으면 확인되지 않았다고 하고, 남은 수가 0 보다
 * 크면 **일부만 풀렸다는 사실을 그대로 밝힌다**(성공으로 위장하지 않는다, §178).
 */
export function communityClearBlocksView(
  err: unknown,
  data: ClearBlocksReply,
): CommunityClearBlocksView {
  if (err !== null && err !== undefined) {
    return {
      cleared: false,
      failed: true,
      kind: 'error',
      text: `차단을 해제하지 못했습니다 (${blockReason(err)}) — 차단은 그대로 남아 있습니다.`,
    }
  }
  const left = data?.count
  if (typeof left !== 'number' || !Number.isFinite(left) || left < 0) {
    return {
      cleared: false,
      failed: true,
      kind: 'error',
      text:
        '서버가 남은 차단 수를 알려주지 않아 해제됐는지 확인하지 못했습니다. ' +
        '다시 시도해 주세요(이미 해제됐어도 문제되지 않습니다).',
    }
  }
  if (left > 0) {
    return {
      cleared: false,
      failed: true,
      kind: 'error',
      text: `아직 ${Math.floor(left)}명이 차단된 상태입니다 — 다시 시도해 주세요.`,
    }
  }
  const raw = data?.removed
  const removed = typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0
  return {
    cleared: true,
    failed: false,
    kind: 'success',
    text:
      removed > 0
        ? `차단 ${removed}명을 모두 해제했습니다 — 그 작성자들의 글과 댓글이 목록에 다시 나옵니다.`
        : '해제할 차단이 없었습니다.',
  }
}

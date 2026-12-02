import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { communityLikeView, likeReason, noAnswerLikeReason } from './communityLikeState'

describe('communityLikeView — PC 커뮤니티 상세 좋아요 (§178)', () => {
  it('요청이 던지면 사유를 그대로 말하고 반영되지 않았다고 못 박는다', () => {
    const v = communityLikeView(new Error('네트워크 연결 없음'), null)
    expect(v.failed).toBe(true)
    expect(v.accepted).toBe(false)
    expect(v.likeCount).toBeNull()
    expect(v.kind).toBe('error')
    expect(v.text).toContain('네트워크 연결 없음')
    expect(v.text).toContain('반영되지 않았습니다')
    expect(v.trace).toBe('좋아요 실패')
  })

  it('사유가 없어도 지어내지 않는다', () => {
    expect(communityLikeView(new Error(''), null).text).toContain('알 수 없는 오류')
  })

  it('★2xx 인데 ok 가 없으면 반영됐다고 말하지 않는다★', () => {
    const v = communityLikeView(null, { like_count: 12 })
    expect(v.accepted).toBe(false)
    expect(v.failed).toBe(true)
    expect(v.text).toContain('확인해 주지 않았습니다')
    // ok 를 못 박지 않은 응답의 숫자는 화면에 올리지 않는다.
    expect(v.likeCount).toBeNull()
    expect(v.trace).toBe('반영 확인 안 됨')
  })

  it('ok:false 도 같은 갈래다', () => {
    expect(communityLikeView(null, { ok: false, like_count: 3 }).failed).toBe(true)
  })

  it('응답이 통째로 없으면 실패다', () => {
    expect(communityLikeView(null, null).failed).toBe(true)
    expect(communityLikeView(null, undefined).failed).toBe(true)
  })

  it('반영되면 서버가 준 수를 그대로 말한다', () => {
    const v = communityLikeView(null, { ok: true, like_count: 7 })
    expect(v.accepted).toBe(true)
    expect(v.failed).toBe(false)
    expect(v.likeCount).toBe(7)
    expect(v.kind).toBe('success')
    expect(v.text).toContain('7건')
    // 숫자가 하트 옆에서 이미 올라가므로 흔적은 남기지 않는다.
    expect(v.trace).toBeNull()
  })

  it('0 건도 그대로 쓴다(없는 값과 구별한다)', () => {
    const v = communityLikeView(null, { ok: true, like_count: 0 })
    expect(v.likeCount).toBe(0)
    expect(v.accepted).toBe(true)
  })

  it('★ok 는 맞는데 수가 없으면 숫자를 지어내지 않는다★', () => {
    const v = communityLikeView(null, { ok: true })
    expect(v.accepted).toBe(true)
    expect(v.failed).toBe(false)
    expect(v.likeCount).toBeNull()
    expect(v.kind).toBe('info')
    expect(v.text).toContain('화면 숫자는 그대로입니다')
    expect(v.trace).toBe('좋아요함 · 수 확인 안 됨')
  })

  it('수가 숫자가 아니거나 NaN 이면 모르는 것으로 본다', () => {
    expect(communityLikeView(null, { ok: true, like_count: NaN }).likeCount).toBeNull()
    expect(
      communityLikeView(null, { ok: true, like_count: '12' } as unknown as { ok: boolean }).likeCount,
    ).toBeNull()
  })
})

// 조각 ㋕ᵉ⁴ — 사유가 `apiFetch` 의 `<경로> → <상태코드>: <본문>` 으로 와도 고객은 사유만 읽는다.
describe('likeReason — 내부 API 경로·상태코드·JSON 껍데기를 고객에게 보이지 않는다', () => {
  it('경로와 JSON 을 걷어내고 서버가 준 사유만 남긴다', () => {
    const raw = '/api/community/posts/12/like → 400: {"detail":"이미 공감한 글입니다."}'
    expect(likeReason(new Error(raw))).toBe('이미 공감한 글입니다.')
    const v = communityLikeView(new Error(raw), null)
    expect(v.text).toContain('이미 공감한 글입니다.')
    expect(v.text).not.toContain('/api/')
    expect(v.text).not.toContain('detail')
  })

  it('사유가 없으면 상태코드만 괄호로 남긴다 — 숫자는 지우지 않는다', () => {
    expect(likeReason(new Error('/api/community/posts/12/like → 500: '))).toBe('알 수 없는 오류 (500)')
  })

  it('그 밖의 말은 받은 그대로 싣는다(§178)', () => {
    expect(likeReason(new Error('네트워크 연결 없음'))).toBe('네트워크 연결 없음')
    expect(likeReason('401 Unauthorized')).toBe('401 Unauthorized')
    expect(likeReason({})).toBe('알 수 없는 오류')
  })
})

/* 조각 ㋓⁸ᵖᶜ — ★반영됐는지 «모르는» 회에 「다시 시도」를 권하지 않는다★
   백엔드의 좋아요는 토글이 아니라 누를 때마다 +1(`community.py:308`)이라,
   모르는 회의 「다시 시도」는 그대로 중복 증가가 된다. */
describe('communityLikeView.retry — 다시 눌러도 되는 회만 권한다 (§178)', () => {
  it('★닿지 못한 회는 「반영되지 않았습니다」라고 단정하지 않는다★', () => {
    const v = communityLikeView(new Error('Failed to fetch'), null)
    expect(v.failed).toBe(true)
    expect(v.accepted).toBe(false)
    expect(v.retry).toBe(false)
    expect(v.text).not.toContain('반영되지 않았습니다')
    expect(v.text).toContain('반영됐는지 알 수 없습니다')
    expect(v.text).toContain('두 번 반영될 수 있습니다')
    expect(v.trace).toBe('반영 확인 안 됨')
  })

  it('★타임아웃도 같은 «모름» 이다 — `backend.ts` 가 던지는 두 문장★', () => {
    const post = new Error('서버가 20초 안에 응답하지 않았습니다. 요청이 처리됐을 수도 있으니 잠시 후 확인해 주세요.')
    const get = new Error('서버가 응답하지 않습니다(140초 대기). 잠시 후 다시 시도해 주세요.')
    for (const e of [post, get]) {
      const v = communityLikeView(e, null)
      expect(v.retry).toBe(false)
      expect(v.text).toContain('반영됐는지 알 수 없습니다')
    }
  })

  /* ★한 토스트가 앞뒤로 반대되는 말을 하던 자리 (2026-09-25)★
     닿지 못한 회의 사유는 `apiErrorText` 가 `NETWORK_FAIL_TEXT` 로 바꿔 주는데 그
     꼬리가 「잠시 후 다시 시도해 주세요.」다. 그것을 괄호에 그대로 넣으면 바로 뒤
     꼬리말(「확인 없이 다시 누르면 두 번 반영될 수 있습니다」)과 정면으로 부딪힌다.
     백엔드 좋아요는 누를 때마다 +1 이라(`community.py:311`) 그 권유가 곧 중복 증가다. */
  it('★닿지 못한 회의 괄호 안에 「다시 시도해 주세요」가 남지 않는다★', () => {
    const v = communityLikeView(new Error('Failed to fetch'), null)
    expect(v.retry).toBe(false)
    // 사유 자체는 그대로 실린다 — 지우는 것은 «권유» 한 토막뿐이다.
    expect(v.text).toContain('서버에 연결하지 못했습니다')
    expect(v.text).toContain('인터넷 연결이 끊겼거나 서버가 잠시 내려가 있습니다')
    expect(v.text).toContain('두 번 반영될 수 있습니다')
    // ★모순이 사라졌다★ 이 문장 어디에도 「다시 시도해 주세요」가 없다.
    expect(v.text).not.toContain('다시 시도해 주세요')
    expect(v.text).toBe(
      '좋아요를 반영했는지 확인하지 못했습니다(서버에 연결하지 못했습니다 — ' +
        '인터넷 연결이 끊겼거나 서버가 잠시 내려가 있습니다.) — 반영됐는지 알 수 없습니다. ' +
        '글을 다시 열어 숫자를 확인해 주세요(확인 없이 다시 누르면 두 번 반영될 수 있습니다).',
    )
  })

  it('★GET 타임아웃 문장도 같은 꼬리를 지고 있었다 — 같이 뗀다★', () => {
    const v = communityLikeView(new Error('서버가 응답하지 않습니다(140초 대기). 잠시 후 다시 시도해 주세요.'), null)
    expect(v.text).toContain('서버가 응답하지 않습니다(140초 대기)')
    expect(v.text).not.toContain('다시 시도해 주세요')
    expect(v.text).toContain('두 번 반영될 수 있습니다')
  })

  it('★POST 타임아웃 문장은 한 글자도 안 바뀐다★ — 그 꼬리는 권유가 아니다', () => {
    const v = communityLikeView(
      new Error('서버가 20초 안에 응답하지 않았습니다. 요청이 처리됐을 수도 있으니 잠시 후 확인해 주세요.'),
      null,
    )
    expect(v.text).toContain('요청이 처리됐을 수도 있으니 잠시 후 확인해 주세요.')
  })

  it('★사유를 뽑는 쪽은 그대로다★ `likeReason` 은 꼬리를 안 뗀다 — 「반영되지 않았다」 갈래가 쓴다', () => {
    expect(likeReason(new Error('Failed to fetch'))).toContain('잠시 후 다시 시도해 주세요.')
    expect(noAnswerLikeReason(new Error('Failed to fetch'))).not.toContain('잠시 후 다시 시도해 주세요.')
    // 꼬리가 없는 사유는 두 함수가 같은 값을 준다.
    const plain = new Error('/api/community/posts/12/like → 400: {"detail":"이미 공감한 글입니다."}')
    expect(noAnswerLikeReason(plain)).toBe(likeReason(plain))
  })

  it('서버가 **사유를 준** 실패는 종전 그대로 — 글자도 안 바뀐다', () => {
    const v = communityLikeView(new Error('/api/community/posts/12/like → 400: {"detail":"이미 공감한 글입니다."}'), null)
    expect(v.retry).toBe(true)
    expect(v.text).toBe('좋아요를 반영하지 못했습니다(이미 공감한 글입니다.) — 반영되지 않았습니다. 다시 시도해 주세요.')
    expect(v.trace).toBe('좋아요 실패')
  })

  it('★2xx 인데 ok 를 못 박지 않은 회도 권하지 않는다 — 제 본문과 반대되기 때문이다★', () => {
    const v = communityLikeView(null, { like_count: 12 })
    expect(v.failed).toBe(true)
    expect(v.retry).toBe(false)
    // 종전 문장이 한 글자도 안 바뀐다.
    expect(v.text).toBe(
      '서버가 좋아요를 반영했다고 확인해 주지 않았습니다 — 반영됐는지 알 수 없습니다. ' +
        '글을 다시 열어 숫자를 확인해 주세요(확인 없이 다시 누르면 두 번 반영될 수 있습니다).',
    )
  })

  it('성공한 회는 권할 일이 없다', () => {
    expect(communityLikeView(null, { ok: true, like_count: 7 }).retry).toBe(false)
    expect(communityLikeView(null, { ok: true }).retry).toBe(false)
  })
})

/* ★부르는 자리까지 잇는다★ 판정만 고치고 화면이 종전처럼 `failed` 로 가르면
   고객 화면은 한 글자도 안 바뀐다. 이 저장소에 `@testing-library/react` 가 0건이라
   (`AppErrorBoundary.test.tsx` 머리말) 렌더 대신 **소스의 꼴**을 본다. */
describe('CommunityDetailModal — 하트 옆 「다시 시도」는 `retry` 가 켠 회에만 선다', () => {
  it('흔적 줄이 `failed` 가 아니라 `retry` 로 갈린다', () => {
    // ★못 재면 «통과» 로 넘기지 않는다(§178)★ 파일이 없으면 `readFileSync` 가 던진다.
    const src = readFileSync(
      resolve(__dirname, '../components/community/CommunityDetailModal.tsx'),
      'utf-8',
    )
    expect(src).toMatch(/likeView\.retry\s*\?\s*`\$\{likeView\.trace\}\s*·\s*다시 시도`/)
    expect(src).not.toMatch(/likeView\.failed\s*\?\s*`\$\{likeView\.trace\}/)
  })
})

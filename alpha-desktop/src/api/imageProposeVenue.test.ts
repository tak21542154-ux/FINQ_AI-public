/**
 * `postImagePropose` 가 **고른 접수 시간대를 실제로 요청에 싣는지** 못박는다.
 * (BACKLOG ㋐-2ᵃ¹ᵃᵛ³ᵃ¹ᵃ³ᵃ¹ᵃ¹ — 2026-09-11)
 *
 * ★왜 소스 대조가 아니라 «불러» 보나★ 형제 파일(`lib/imageProposeVenueSource.test.ts`)은
 * 화면이 값을 «넘기는지» 까지만 잰다. 그 값이 multipart 에 실려 나가는지는 이 함수가
 * 정하고, 여기는 순수 함수가 아니라 FormData 를 만드는 자리라 실제로 불러 봐야 안다.
 * 화면이 넘기는데 이 함수가 조용히 버리면 텔레그램 [예] 는 여전히 `auto` 로 등록된다.
 *
 * ★못 재면 «통과» 로 넘기지 않는다(§178)★ 요청 본문이 FormData 가 아니면 깨뜨린다.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { postImagePropose } from './backend'

let originalFetch: typeof globalThis.fetch

/** 마지막 요청의 FormData 를 잡아 두는 fetch 스텁. */
function captureFetch() {
  const seen: FormData[] = []
  const f = vi.fn((_url: string, init?: RequestInit) => {
    if (!(init?.body instanceof FormData)) {
      throw new Error('image-propose 요청이 FormData 가 아니다 — 잰 척하지 않는다')
    }
    seen.push(init.body)
    return Promise.resolve(new Response('{"ok":true}', { status: 200 }))
  })
  return { f, seen }
}

beforeEach(() => {
  originalFetch = globalThis.fetch
})

afterEach(() => {
  globalThis.fetch = originalFetch
  vi.restoreAllMocks()
})

describe('postImagePropose — 주문 접수 시간대(venue)', () => {
  it('고른 값을 multipart 에 실어 보낸다', async () => {
    const { f, seen } = captureFetch()
    globalThis.fetch = f as unknown as typeof fetch

    await postImagePropose(null, { symbols: '삼성전자', venue: 'krx' })

    expect(seen).toHaveLength(1)
    expect(seen[0].get('venue')).toBe('krx')
  })

  it('`auto` 도 그대로 싣는다 — 고른 값을 지우지 않는다', async () => {
    const { f, seen } = captureFetch()
    globalThis.fetch = f as unknown as typeof fetch

    await postImagePropose(null, { symbols: '삼성전자', venue: 'auto' })

    expect(seen[0].get('venue')).toBe('auto')
  })

  it('안 고르면 아예 안 싣는다 — 백엔드 기본값(`auto`)에 맡긴다', async () => {
    const { f, seen } = captureFetch()
    globalThis.fetch = f as unknown as typeof fetch

    await postImagePropose(null, { symbols: '삼성전자' })

    expect(seen[0].has('venue')).toBe(false)
    // 옛 호출이 한 글자도 달라지지 않았는지 — 같이 가던 칸들은 그대로다.
    expect(seen[0].get('symbols')).toBe('삼성전자')
    expect(seen[0].get('send_telegram')).toBe('true')
  })

  it('계좌와 접수 시간대가 «같은» 요청에 실린다 — 텔레그램 [예] 가 둘을 같이 쓴다', async () => {
    const { f, seen } = captureFetch()
    globalThis.fetch = f as unknown as typeof fetch

    await postImagePropose(null, { symbols: '삼성전자', instanceId: 7, venue: 'krx' })

    expect(seen[0].get('instance_id')).toBe('7')
    expect(seen[0].get('venue')).toBe('krx')
  })
})

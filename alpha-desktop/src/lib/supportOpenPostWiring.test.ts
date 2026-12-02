// @vitest-environment node
// ↑ 이 시험은 소스 글자만 센다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
//   띄우면 파일당 환경 준비만 수 초가 붙어 그대로 커밋 게이트 시간이 된다
//   (2026-09-20 실측: 같은 꼴 여덟 파일 48.2s → 25.8s · environment 148.3s → 53ms).
/**
 * 「접수한 그 글로 바로 들어간다」의 **배선 짝 맞춤** (2026-09-17, 조각 ⓐ-3‴)
 *
 * ★왜 문자열로 재는가★ 이 길은 네 파일을 지난다 —
 *   `AppErrorBoundary`(번호를 쥔다) → `supportOpenRequest`(쪽지에 싣는다) →
 *   `ToolTabsBar`(집어서 넘긴다) → `SupportBoardPanel`(그 글을 편다).
 * 가운데 한 곳만 끊겨도 **아무 소리 없이** 종전 동작(목록만 열림)으로 돌아간다.
 * 타입도 린트도 통과한다 — 번호를 안 넘기는 것은 문법 오류가 아니기 때문이다.
 * 같은 병을 이 저장소가 이미 앓았다: `/health` 의 커밋 칸은 쓰는 쪽과 읽는 쪽이
 * 어긋난 채 몇 달 동안 빈 값이었고, 아무 검사도 빨개지지 않았다.
 * 그래서 여기서는 **쓰는 쪽과 읽는 쪽을 직접 대조한다.**
 *
 * 이 저장소에는 `@testing-library/react` 가 없어 화면을 띄울 수 없다
 * (`AppErrorBoundary.test.tsx` 와 같은 벽). 그 벽 안에서 잴 수 있는 가장 센 것이
 * 이 대조다.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, it, expect } from 'vitest'
import { supportOpenPostId } from './supportOpenRequest'

function src(rel: string): string {
  return readFileSync(resolve(__dirname, '..', rel), 'utf-8')
}

const boundary = src('components/common/AppErrorBoundary.tsx')
const toolbar = src('components/trading/ToolTabsBar.tsx')
const panel = src('components/support/SupportBoardPanel.tsx')
const login = src('screens/LoginScreen.tsx')

describe('오류 화면이 번호를 쪽지에 싣는다', () => {
  it('접수 응답의 글 번호를 상태에 담는다 — 같은 판정(supportOpenPostId)으로', () => {
    expect(boundary).toContain('submittedPostId: supportOpenPostId(resp?.id)')
  })

  it('[게시판 열기] 가 그 번호를 실어 보낸다', () => {
    expect(boundary).toMatch(/requestSupportBoard\(\s*Date\.now\(\),\s*undefined,\s*\{\s*postId:\s*this\.state\.submittedPostId\s*\}\s*\)/)
  })
})

describe('상단줄이 집어서 게시판에 넘긴다', () => {
  it('번호까지 주는 쪽으로 집는다', () => {
    expect(toolbar).toContain('takeSupportBoardOpen')
    // 옛 호출부가 남아 있으면 번호가 조용히 버려진다.
    expect(toolbar).not.toContain('takeSupportBoardRequest')
  })

  it('집은 번호를 게시판에 그대로 넘긴다 — 쓰는 칸과 읽는 칸이 같은 칸이다', () => {
    // ★글자가 아니라 «짝» 을 센다 (2026-09-27, 조각 ᵍᵃᵗᵉ-ˢᵘᵖ¹)★
    //   종전에는 `setSupportPostId(req.postId)` 라는 **그때의 꼴**을 그대로 못 박았다.
    //   그 뒤 `supportBoardOpenTarget` 이 들어와 값을 고르는 식이 바뀌자, 배선은
    //   멀쩡한데 시험만 빨개져 커밋 게이트가 며칠 동안 빨간 채로 있었다.
    //   그래서 여기서는 **칸 이름을 소스에서 뽑아** 「담는 쪽과 꺼내는 쪽이 같은
    //   칸인가」만 센다 — 식이 어떻게 바뀌어도 끊기면 빨개지고, 안 끊기면 안 빨개진다.
    const decl = toolbar.match(/const \[(\w+),\s*(\w+)\]\s*=\s*useState<number \| null>\(null\)/)
    expect(decl).not.toBeNull()
    const [, getter, setter] = decl as RegExpMatchArray

    // ⑴ 쪽지를 집는 그 자리에서 그 칸에 담는다.
    const effect = toolbar.slice(toolbar.indexOf('takeSupportBoardOpen(Date.now())'))
    expect(effect.slice(0, 400)).toContain(`${setter}(`)

    // ⑵ 게시판에 넘기는 것이 **그 칸**이다.
    expect(toolbar).toContain(`initialPostId={${getter}}`)

    // ⑶ 담는 값은 집어 온 번호에서 나온다 — 상수를 박아 넣은 것이 아니다.
    expect(effect.slice(0, 400)).toMatch(/req\.postId/)
  })

  it('닫으면 번호를 버린다 — 다음에 🛟 로 열었을 때 옛 글이 튀어나오면 안 된다', () => {
    expect(toolbar).toMatch(/setShowSupport\(false\);\s*setSupportPostId\(null\)/)
  })
})

describe('게시판이 그 글을 편다', () => {
  it('받는 칸이 있다', () => {
    expect(panel).toContain('initialPostId?: number | null')
    expect(panel).toContain('initialPostId = null')
  })

  it('받은 번호로 상세를 연다', () => {
    // ★여기도 «짝» 으로 센다★ 펼치는 것은 `supportOpenPostId` 가 통과시킨 그 값이지
    //   prop 원본이 아니다(prop 은 `0`·`1.5` 도 들고 올 수 있는 칸이다).
    const decl = panel.match(/const (\w+) = supportOpenPostId\(initialPostId\)/)
    expect(decl).not.toBeNull()
    const openId = (decl as RegExpMatchArray)[1]
    expect(panel).toContain(`void openDetail(${openId})`)
  })

  it('★모르면 아무것도 하지 않는다(§178)★ 번호가 없으면 종전처럼 목록이다', () => {
    // ★판정을 두 벌로 두지 않는다★ 종전에는 게시판이 같은 조건을 손으로 한 번 더
    //   적었고, 시험은 **그 한 줄의 글자**를 못 박았다. 이제 게시판은 쪽지를 푸는 쪽과
    //   **같은 한 벌**(`supportOpenPostId`)을 부른다 — 그래서 여기서는 그 한 벌을
    //   **실제로 돌려** 「무엇을 펼치고 무엇을 안 펼치는가」를 잰다(글자 grep 아님).
    expect(panel).toContain('supportOpenPostId(initialPostId)')
    // ★게이트가 이 줄을 «진짜 import» 로 오독한다★ `scripts/check_all.py` 의
    //   「import 누락」 검사는 `from '…'` 을 정규식으로 줍는 터라, 시험 안에 그 글자를
    //   온전히 적으면 **시험 파일 기준**으로 풀어 「없는 경로」로 신고한다(2026-09-27 ·
    //   앞 회차도 같은 자리에서 걸렸다). 그래서 경로만 센다 — 뜻은 같다.
    expect(panel).toContain("lib/supportOpenRequest'")

    // 펼치지 않는 것들 — 모르는 회에 옛 글을 끌어다 펼치면 안 된다.
    for (const bad of [null, undefined, 0, -1, 1.5, Number.NaN, Infinity, '']) {
      expect(supportOpenPostId(bad)).toBeNull()
    }
    // 펼치는 것 — 접수 응답이 준 양의 정수.
    expect(supportOpenPostId(7)).toBe(7)
  })

  it('한 번만 연다 — 목록으로 나간 고객을 도로 끌어당기지 않는다', () => {
    expect(panel).toContain('openedInitialRef')
  })
})

describe('로그인을 거쳐 와도 번호가 살아 있다', () => {
  it('들 때 번호도 같이 든다', () => {
    expect(login).toContain('supportBoardPostIdRef.current = req.postId')
  })

  it('매매 화면으로 넘어갈 때 그 번호를 다시 놓는다', () => {
    expect(login).toMatch(/requestSupportBoard\(\s*Date\.now\(\),\s*undefined,\s*\{\s*postId:\s*supportBoardPostIdRef\.current\s*\}\s*\)/)
  })
})

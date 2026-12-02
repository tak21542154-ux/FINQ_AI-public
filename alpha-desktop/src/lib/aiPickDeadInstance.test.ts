// @vitest-environment node
// ↑ 이 시험은 소스 글자만 센다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다
//   (`aiPickVenueSource.test.ts` 와 같은 규약).
/**
 * AI 포착 「간편 등록」이 **붙을 수 없는 증권사 계좌에는 등록하지 않는지** 소스로
 * 못박는다. (BACKLOG ᵈʳᵛ-a¹ — 2026-09-20)
 *
 * ★왜 있나 — 지어낸 문제가 아니다★ 등록 폼(`StrategyForm`)은 2026-09-10 에 이 문을
 * 달았는데(`㋐-3′ᵃ¹ᵖ¹ˢ¹ᶜ`) **이 팝오버만 0건**이었고, 백엔드도 안 본다
 * (`register_scheduled_strategy` 에 broker 대조 0줄 — 2026-09-20 에 소스로 셌다).
 * 그래서 ⛔ 계좌가 활성인 채로 [예] 를 누르면 200 이 오고 「전략 등록 완료」가 떴다.
 *
 * ★왜 소스를 읽나★ `AIRecommendations.tsx` 는 vitest 렌더 대상이 아니다. 판정 자체는
 * 순수 함수(`deadInstanceRegisterBlock.test.ts`)가 재고, 여기서는 **그 판정이 실제로
 * 버튼과 등록 경로에 걸려 있는지** 를 잰다.
 *
 * ★못 재면 «통과» 로 넘기지 않는다(§178)★ 파일이 없거나 블록을 못 가르면 깨뜨린다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const SRC = readFileSync(
  resolve(__dirname, '../components/trading/AIRecommendations.tsx'),
  'utf-8',
)

function slice(a: string, b: string): string {
  const i = SRC.indexOf(a)
  const j = SRC.indexOf(b, i + a.length)
  if (i < 0 || j < 0) {
    throw new Error(`AIRecommendations.tsx 의 블록을 못 갈랐다: ${a} → ${b}`)
  }
  return SRC.slice(i, j)
}

/** [예] 를 눌렀을 때 도는 곳 — 등록 요청 직전까지. */
const REGISTER = slice('const handleRegister = async (item: AIScanItem)', 'await createScheduled({')
/** 확인 팝오버 — [예]·[아니오] 버튼까지 담는다(`'아니오'` 는 그 위 주석에 먼저 나온다). */
const MODAL = slice('{confirmItem && confirmItem.suggested && (', "onClick={() => setConfirmItem(null)}")

describe('AI 포착 간편 등록 — 붙을 수 없는 증권사 계좌', () => {
  it('판정을 화면에서 다시 짜지 않는다 — 탭줄 ⛔ · 등록 폼과 같은 한 벌을 부른다', () => {
    // 잘 import 됐는지는 `tsc` 가 본다. 여기서는 **그 한 벌을 실제로 부르는지**만 잰다
    // (import 경로 글자를 이 파일에 적으면 `scripts/check_all.py` 가 그것을 이 파일의
    //  import 로 읽어 «깨진 경로» 로 센다 — 2026-09-20 에 실제로 그랬다).
    expect(SRC).toContain('const deadActive = deadInstanceNotice(activeInst)')
    // 막는 증권사 id 를 이 화면에 베껴 적으면 `brokerSupport` 와 조용히 갈린다.
    for (const id of ['yuanta', 'schwab', 'tdameritrade']) {
      expect(SRC.includes(`'${id}'`), id).toBe(false)
    }
  })

  it('[예] 버튼이 잠긴다', () => {
    expect(SRC).toContain(
      'const canRegister = !!getAuthToken() && !!activeInst?.backendId && !deadActive',
    )
    expect(MODAL).toContain('disabled={submitting || !canRegister}')
  })

  it('왜 못 누르는지를 팝오버 안에 적는다 — 잠그기만 하지 않는다', () => {
    expect(MODAL).toContain('{deadReason && (')
    expect(MODAL).toContain('{deadReason}')
    // 문구를 이 화면에서 짓지 않는다 — 등록 폼 버튼 위 사유와 같은 함수에서 뽑는다.
    expect(SRC).toContain('strategySubmitGate({')
    expect(SRC).not.toContain('주문이 나가지 않습니다')
  })

  it('미연결·미로그인 안내가 그 자리를 가로채지 않는다', () => {
    // 둘 다 뜨면 같은 상자 두 장이 서로 다른 이유를 말한다.
    expect(MODAL).toContain('{!canRegister && !deadActive && (')
  })

  it('등록 직전에 한 번 더 본다 — 팝오버를 연 뒤 활성 계좌가 바뀔 수 있다', () => {
    expect(REGISTER).toContain('const deadNow = deadInstanceRegisterBlock(activeInst)')
    expect(REGISTER).toContain('if (deadNow) { toastError(deadNow); return }')
  })
})

/**
 * holdoutCqParity 시험 — 「앞 구간 / 뒤 구간」 2열 상자의 ⟪1열 내림⟫ 안전장치가
 * ★두 그리는 자리와 CSS 세 곳에 함께 서 있는가★.
 *
 * ★왜 소스를 읽어 세는가★ 이 고침은 ⟪CSS 컨테이너 쿼리⟫ 라 순수함수가 0개다.
 * jsdom 은 레이아웃을 재지 않으므로(`@container` 를 평가하지 않는다) 폭은
 * `_measure_holdoutcell.cjs`(Chromium 오프스크린)가 재고, 이 시험은 그 고침이
 * ★다시 빠지지 않는지⟫ 와 ⟪두 사본이 갈라지지 않는지⟫ 만 본다.
 *
 * ★무엇이 걸려 있나(실측 · `_holdoutcell_measured.json` 945행)★
 * 트레이닝 시스템을 `ToolWindow` 최소폭(358px)까지 끌어 쓰고 큰글씨를 켜면 칸이
 * 69~78px 이 되는데 `-100.00%`·`-1234.56%` 는 안에 줄바꿈 자리가 0개라 접지 못하고
 * 칸 밖으로 샜다(145% 6~16px · 160% 12~35px). 칸 사이 `gap-2` 는 160% 에서
 * 12.80px 뿐이라 ★앞 구간 숫자가 뒤 구간 상자 안으로 들어갔다★ — 그 상자가 겨눈
 * ⟪앞/뒤 비교⟫ 가 통째로 뜻을 잃는 자리다.
 *
 * ★두 벌인 이유★ 공용 `HoldoutBlock`(매매화면 백테스트 모달 · 트레이닝 시스템)과
 * `BacktestPreviewModal`(과거 성과 미리보기)이 같은 그림을 ★따로★ 그린다. 한쪽만
 * 고치면 같은 값을 두 화면이 다르게 그린다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const read = (p: string) => readFileSync(resolve(__dirname, p), 'utf8')

const CSS = read('../index.css')
const BLOCK = read('../components/common/HoldoutBlock.tsx')
const PREVIEW = read('../components/trading/BacktestPreviewModal.tsx')

/** 컨테이너(상자)에 붙는 클래스. */
const CQ = 'finq-holdout-cq'
/** 그 안의 2열 그리드에 붙는 클래스. */
const GRID = 'finq-holdout-grid'

describe('index.css — 1열 내림 규칙', () => {
  it('상자를 컨테이너로 선언한다', () => {
    expect(CSS).toContain(`.${CQ} { container-type: inline-size; }`)
  })

  it('★문턱은 rem 이다★ — 병의 뿌리가 ⟪글자는 rem 으로 커지는데 창은 px 고정⟫ 이라, px 문턱이면 큰글씨에서 다시 샌다', () => {
    const m = CSS.match(/@container \(max-width: ([\d.]+)rem\) \{\s*\.finq-holdout-grid \{ grid-template-columns: minmax\(0, 1fr\); \}/)
    expect(m).not.toBeNull()
    // 10rem 은 재고 고른 값이다 — 못 접는 가장 긴 토막 `-100.00%`(모노 8자 = 3.6rem)
    // + `px-2`(1rem) + 테두리 2px ⇒ 칸 ≥ 4.6rem · 2열이면 상자 ≥ 9.7rem.
    // 실측에서 새던 두 회는 9.40rem·8.05rem 이고 안 새던 가장 좁은 회는 11.15rem 이다.
    const rem = Number(m![1])
    expect(rem).toBeGreaterThanOrEqual(9.7)
    expect(rem).toBeLessThan(11.15)
  })

  it('px 문턱으로 되돌리지 않았다', () => {
    expect(CSS).not.toMatch(/max-width: [\d.]+px\)[^}]*\.finq-holdout-grid/)
  })
})

describe('그리는 자리 둘 — 배선', () => {
  for (const [name, src] of [['HoldoutBlock', BLOCK], ['BacktestPreviewModal', PREVIEW]] as const) {
    it(`${name} 의 상자가 컨테이너다`, () => {
      expect(src).toContain(CQ)
    })

    it(`${name} 의 2열 그리드에 1열 내림 클래스가 붙어 있다`, () => {
      // ★`grid-cols-2` 와 ⟪같은 요소⟫ 에 붙어야 한다★ 다른 줄에 붙으면 안 듣는다.
      // (두 파일에는 홀드아웃이 아닌 `grid-cols-2` 도 있다 — 미리보기 모달의
      //  요약 카드 `grid-cols-2 sm:grid-cols-5`. 그래서 홀드아웃 줄 꼴로 못박는다.)
      expect(src).toContain(`grid grid-cols-2 gap-2 ${GRID}`)
    })
  }

  it('★두 사본이 갈라지지 않았다★ — 같은 클래스 한 쌍을 쓴다', () => {
    const pair = (src: string) => [src.includes(CQ), src.includes(GRID)]
    expect(pair(BLOCK)).toEqual(pair(PREVIEW))
  })
})

describe('§178 — 값을 빼거나 줄이지 않았다', () => {
  it('낙폭·샤프·누적 줄이 그대로 있다', () => {
    for (const src of [BLOCK, PREVIEW]) {
      expect(src).toContain('낙폭 ')
      expect(src).toContain('샤프 ')
      expect(src).toContain('누적 ')
    }
  })

  it('★글자를 자르거나 가리지 않았다★ — 좁다고 `truncate`·`overflow-hidden` 으로 숫자를 숨기면 §178 위반이다', () => {
    // 칸(`rounded-md bg-navy-900 border border-navy-700 px-2 py-1.5`)에 자르개가 없어야 한다.
    for (const src of [BLOCK, PREVIEW]) {
      const cell = src.split('\n').filter((l) => l.includes('border-navy-700 px-2 py-1.5'))
      expect(cell.length).toBeGreaterThan(0)
      for (const l of cell) {
        expect(l).not.toContain('truncate')
        expect(l).not.toContain('overflow-hidden')
      }
    }
  })
})

/**
 * ★조각 ㊁″ — 「삐져나가지는 않는데 ⟪이름표와 그 숫자가 다른 줄에 앉던⟫ 자리」★
 *
 * 위 블록이 막은 것은 ⟪칸 밖으로 새는가⟫ 하나다. 그 아래에서도 칸이 좁으면
 * 「낙폭」/「-18.75%」/「· 샤프」/「-0.44」 처럼 ★쌍이 갈라져★ 숫자가 제 이름표가
 * 아닌 다른 이름표와 나란히 앉았다 — 그 줄을 읽어서는 어느 수가 무엇인지 고를 수 없다.
 *
 * ★잣대(이 회차가 세웠다)★ ⟪몇 줄인가⟫ 가 아니라 ★「이름표와 그 숫자가 한 줄에
 * 있는가」★ 다. 줄 수는 좁은 창에서 늘 수밖에 없다(값을 한 개도 안 뺀다).
 *
 * ★실측(`_measure_holdoutpair.cjs` · Chromium 오프스크린 · 2,240행 · 2026-10-15)★
 *   쌍갈라짐 ★96행 → 0행★ · 삐져나감 4행 → 0행 · 옆칸침범 4행 → 0행
 *   nowrap 쌍이 안 삐져나가려면 칸 ≥ 5.61rem · 2열로 남는 가장 좁은 회가 7.81rem
 */
describe('조각 ㊁″ — 이름표와 숫자를 한 줄에 둔다', () => {
  /** 칸 폭에 걸린 1열 내림 문턱(`rem`). */
  const trackRe = /\.finq-holdout-grid \{ grid-template-columns: repeat\(auto-fit, minmax\(([\d.]+)rem, 1fr\)\); \}/

  it('★문턱이 ⟪칸⟫ 에 걸려 있다★ — 상자 폭으로는 ⟪칸이 몇 rem 인지⟫ 를 고를 수 없다(패딩 세 겹)', () => {
    const m = CSS.match(trackRe)
    expect(m).not.toBeNull()
    const rem = Number(m![1])
    // 아래: nowrap 쌍이 삐져나가지 않으려면 칸 ≥ 5.61rem(실측 — 칸 5.32rem 에서 6px 샜다).
    expect(rem).toBeGreaterThanOrEqual(5.61)
    // 위: 2열로 남는 가장 좁은 회가 7.81rem(358px 창 100%) — 그 위로 올리면
    //     ★기본 배율의 2열이 1열로 내려간다★(종전과 한 픽셀도 같아야 한다).
    expect(rem).toBeLessThan(7.81)
  })

  it('★min 트랙은 rem 이다★ — px 이면 큰글씨에서 칸이 안 넓어져 다시 갈라진다', () => {
    expect(CSS).not.toMatch(/\.finq-holdout-grid \{ grid-template-columns: repeat\(auto-fit, minmax\([\d.]+px/)
  })

  it('★줄 순서 — 칸 문턱이 10rem 컨테이너 쿼리보다 ⟪앞⟫ 에 있다★ 같은 명시도라 뒤가 이긴다', () => {
    const base = CSS.search(trackRe)
    const cq = CSS.indexOf('@container (max-width: 10rem)')
    expect(base).toBeGreaterThan(-1)
    expect(cq).toBeGreaterThan(-1)
    expect(base).toBeLessThan(cq)
  })

  for (const [name, src] of [['HoldoutBlock', BLOCK], ['BacktestPreviewModal', PREVIEW]] as const) {
    it(`${name} — 평균 줄의 이름표와 숫자가 갈라지지 않는다`, () => {
      expect(src).toMatch(/className="text-xxs text-slate-500 whitespace-nowrap">\s*평균 \{/)
    })

    it(`${name} — 누적 줄의 이름표와 숫자가 갈라지지 않는다`, () => {
      expect(src).toContain('text-xxs font-mono whitespace-nowrap')
    })

    it(`${name} — 낙폭·샤프는 ⟪쌍마다⟫ 묶는다(줄바꿈은 · 앞뒤에서만)`, () => {
      expect(src).toMatch(/<span className="whitespace-nowrap">\s*낙폭 \{/)
      expect(src).toMatch(/<span className="whitespace-nowrap">\s*샤프 \{/)
    })
  }

  it('★두 사본이 갈라지지 않았다★ — 같은 수의 쌍을 묶는다', () => {
    const count = (src: string) => (src.match(/whitespace-nowrap/g) ?? []).length
    expect(count(BLOCK)).toBe(count(PREVIEW))
    expect(count(BLOCK)).toBeGreaterThanOrEqual(4)
  })

  it('★§178 — 접지 못하게 한 대신 숨기지는 않았다★ nowrap 줄에 자르개가 0개다', () => {
    for (const src of [BLOCK, PREVIEW]) {
      const lines = src.split(/\r?\n/).filter((l) => l.includes('whitespace-nowrap'))
      expect(lines.length).toBeGreaterThan(0)
      for (const l of lines) {
        expect(l).not.toContain('truncate')
        expect(l).not.toContain('overflow-hidden')
        expect(l).not.toContain('text-ellipsis')
      }
    }
  })
})

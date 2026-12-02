/**
 * 조각 ᵈʳᵛ-ʰˡᵈˢᵉˡʷⁱᵈᵉ — PC 「전략 등록」 [상세설정] 의 ★「보유선」 칸★ 이 고른 값을
 * ⟪0글자⟫ 보여 주던 것을 닫는다.
 *
 * ★근거는 실측이다(추측 0건 · `alpha-desktop/_measure_holdlinesel.cjs` 128회)★
 *   주문열 260·240·220px + 모달 720px × 큰글씨 100·115·130·145% × 모드 두 갈래
 *   (`목표가보유선` = 입력칸이 함께 서는 회 · `손절선사용` = 안 서는 회) × 안 네 가지.
 *   ⑴ ★이 행은 셀렉트 혼자가 아니다★ `StrategyForm.tsx:1599~` 는 셀렉트 뒤에
 *     ⟪보유선 %⟫ 입력칸(`w-[4rem]`, `목표가보유선` 모드) 과 ⟪완⟫ 버튼(`shrink-0`,
 *     늘 선다)을 ★같은 줄에★ 세운다. 셀렉트는 `flex-1`(= `flex-basis:0%`)이라
 *     ⟪남은 폭⟫ 만 받는다 ⟹ 31.81~97.63px.
 *   ⑵ ★그래서 고른 값이 안 보였다★ 폼 기본 모드(`목표가보유선`)에서 주문열 12회 중
 *     ★8회가 0글자★(col260·130%/145% · col240·115~145% · col220·115~145%) ·
 *     나머지도 6글자 중 1~4글자다. 세 갈래(목표가보유선/손절선사용/자동보유선)는
 *     ⟪손절선이 아예 안 걸리는가⟫ 를 가르는 칸인데 화면이 그걸 말하지 않았다.
 *   ⑶ ★주문열 220px·145% 는 거기에 행 밖으로 10.97px 삐져나갔다★ — 형제 조각
 *     (ᵈʳᵛ-ᵐᵏᵗᵉˣᶜˡⁿ ㊂)이 「청산 주문」 칸에서 닫은 그 병과 같은 자리다
 *     (라벨이 위로 올라간 회의 `.finq-row` 는 column flex + `items-start` 라
 *     컨트롤칸 가로가 shrink-to-fit → 가장 긴 선택지 폭으로 벌어진다).
 *   ⑷ ★`fill` 하나로는 안 된다 — 그래서 재 보고 골랐다★ `fill`(컨트롤칸 `w-full`)만
 *     주면 셀렉트가 입력칸·버튼에 밀려 되레 ⟪더⟫ 눌린다(col220·145% 51.70 → 40.73px).
 *     `basis-[max-content]` 를 같이 주면 ⟪가장 긴 선택지가 다 보이는 폭⟫ 이 줄바꿈
 *     기준이 되어, 좁으면 입력칸·버튼이 다음 줄로 내려가고 셀렉트가 행 폭을 통째로
 *     받는다 ⟹ ★삐져나감 0px(32회 전부) · 12회 중 11회 6글자 전부 · 최악
 *     (220px·145%) 도 5글자★(세 갈래가 앞 5글자로 전부 구별된다).
 *   ⑸ ★넓은 회는 한 픽셀도 안 바뀐다★ 모달 720px 8회 전부 종전과 같은 셀렉트 폭
 *     (457.63/420.77/383.80/346.81 · 527.63/501.25/474.78/448.30) 이고, 입력칸이
 *     없는 회도 여유가 있으면 한 줄 그대로다(col260·100% 행높이 49px 그대로).
 *
 * 여기서 세는 것은 ⟪그 두 손잡이가 그 행에 그대로 있는가⟫ 다 — 픽셀은 위 하네스가
 * 쟀고, 손잡이가 떨어지면 그 실측이 조용히 무효가 된다.
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

const form = fs.readFileSync(
  path.join(__dirname, '..', 'components', 'trading', 'StrategyForm.tsx'),
  'utf8',
)

describe('보유선 칸의 폭 — 고른 값이 0글자가 되지 않는다', () => {
  it('`Row` 가 `fill` 손잡이를 갖는다(없으면 조용히 무시된다)', () => {
    expect(form).toContain("fill ? ' w-full' : ''")
  })

  it('「보유선」 행이 `fill` 을 쓴다 — 컨트롤칸이 행 밖으로 안 벌어진다', () => {
    expect(form).toContain('<Row label="보유선" fill')
  })

  it('그 행의 셀렉트가 `basis-[max-content]` 를 쓴다 — 좁으면 제 줄을 받는다', () => {
    const row = form.slice(form.indexOf('<Row label="보유선" fill'))
    const sel = row.slice(0, row.indexOf('</select>'))
    expect(sel).toContain('selCls} flex-1 basis-[max-content]')
    // 같은 행의 ⟪보유선 %⟫ 입력칸·⟪완⟫ 버튼이 여전히 같은 컨트롤칸에 있다 —
    // 이 둘이 폭을 다투는 것이 ⑴ 의 원인이고, 줄을 접어 공존시킨 것이 이 고침이다.
    expect(row.slice(0, row.indexOf('</Row>'))).toContain('inputCls} w-[4rem]')
  })

  it('이웃 셀렉트에 번지지 않았다 — 이 폼에서 `basis-[max-content]` 는 한 곳이다', () => {
    // 주석에도 그 낱말이 나오므로 ★실제로 입히는 자리★ 만 센다.
    expect(form.match(/className=\{`[^`]*basis-\[max-content\][^`]*`\}/g)).toHaveLength(1)
  })

  it('선택지 세 갈래의 글말은 종전 그대로다 — 등록되는 값도 그 글자다', () => {
    for (const label of ['목표가보유선', '손절선사용', '자동보유선']) {
      expect(form).toContain(`<option value="${label}">${label}</option>`)
    }
  })
})

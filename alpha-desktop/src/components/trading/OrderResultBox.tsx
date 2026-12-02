/**
 * OrderResultBox — 주문 결과 상자 한 벌 (PC · 2026-10-16 · 조각 ᵈʳᵛ-ᵒʳᵈʳˢᵇᵒˣ)
 *
 * ★왜 한 벌로 묶나 — 같은 라우트를 부르는 세 패널이 ⟪갈려 있었다⟫(실측 · 추측 0건)★
 *   `placeInstanceOrder` 를 부르는 주문 패널은 셋이다(`grep -l`) ::
 *     · `OrderPanel`(국내·미국주식) · `CoinOrderPanel`(코인 현물·선물) ·
 *       `DerivativesOrderPanel`(국내 선물옵션)
 *   그 셋 다 실패 문구를 같은 한 벌(`backendOrderFailText`·`backendOrderRejectText`)로
 *   만드는데, ⟪결과를 그리는 자리⟫ 는 `OrderPanel` 하나만 `orderResultParts` 를
 *   거쳐 「다시 누르기 전에 … 확인해주세요(이중 주문이 될 수 있습니다)」 를 ⚠️ 줄로
 *   갈라 세웠다(조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵉ″). 나머지 둘은 `{feedback.msg}` ★통짜★ 였다 —
 *   `text-xxs` 한 덩어리 안에, 바로 위에 다시 누를 수 있는 주문 버튼을 두고서.
 *
 * ★그 한 벌을 만든 쪽이 ⟪결과창이 갈라 그린다⟫ 를 전제로 적어 두었다★
 *   `lib/backendOrderFailText.ts:377` 머리말 :: 「문장 모양은
 *   `orderResultWarning.ACTION_CLAUSE` 가 물어 결과창에서 ⚠️ 한 줄로 갈라 그려진다」.
 *   코인·파생 패널에서는 그 전제가 ★거짓★ 이었다.
 *
 * ★문구·판정·모양을 새로 만들지 않는다★ 이 파일은 `OrderPanel.tsx` 에 있던 그 JSX
 *   그대로다(클래스 한 글자도 안 바꿨다). 세 벌로 베껴 두면 또 갈린다 —
 *   백로그가 같은 까닭을 적어 둔 자리가 있다(「세 벌로 두면 또 갈린다」).
 *
 * ★못 가른 회에는 아무것도 강조하지 않는다(§178)★ `orderResultParts` 가
 *   `warning: null` 을 주면 종전과 ⟪0픽셀⟫ 차이다 — 증권사가 분명히 거절한 회에까지
 *   「확인해 보라」고 말하면 없는 불확실을 지어내는 것이다.
 */
import { orderResultParts } from '../../lib/orderResultWarning'

export interface OrderResultBoxProps {
  /** 패널의 `feedback` 그대로. */
  feedback: { kind: 'ok' | 'err'; msg: string }
}

export default function OrderResultBox({ feedback }: OrderResultBoxProps) {
  const parts = orderResultParts(feedback.msg)
  return (
    <div className={`text-xxs px-2 py-1.5 rounded-md ${
      feedback.kind === 'ok'
        ? 'bg-profit/10 text-profit border border-profit/30'
        : 'bg-loss/10 text-loss border border-loss/30'
    }`}>
      {parts.body}
      {/* 못 가른 회에는 아무것도 안 그린다 — 거절이 확실한 주문에까지
          「확인해 보라」고 하면 없는 불확실을 지어내는 것이다(§178). */}
      {parts.warning && (
        <div role="alert" className="mt-1.5 flex items-start gap-1 rounded border border-warn/60 bg-warn/15 px-1.5 py-1 font-bold text-warn">
          <span aria-hidden="true">⚠️</span>
          <span>{parts.warning}</span>
        </div>
      )}
    </div>
  )
}

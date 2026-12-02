/**
 * strategyFormAssetSwitch — PC 「전략 등록」 폼(`StrategyForm`)에서 **활성 계좌(탭줄)를
 * 바꿨을 때** 이미 적어 둔 값 중 «뜻이 달라진 칸» 을 가려내고, 왜 비웠는지 한 줄로
 * 말한다 (순수 · PC).
 *
 * ★고객이 겪던 것 (2026-10-02 · 소스로 셌다 · 추측 0건)★
 *   이 폼도 계좌 셀렉트가 **없다** — 자산군을 활성 인스턴스가 정한다
 *   (`StrategyForm.tsx:155` `activeInst ? (activeInst.assetClass ?? brokerAssetClass(…)) : 'stock'`).
 *   그래서 고객은 폼을 **열어 둔 채** 탭줄에서 계좌를 바꿀 수 있는데, 자산군이 바뀔 때
 *   되돌아가는 칸은 ‹매수상한› 하나뿐이었다(`:212` — 「인스턴스를 바꾸면 상한의 통화가
 *   바뀐다」). 네 칸은 그대로 남았다 ::
 *     ‹종목명›(`hname`) · ‹종목코드›(`shcode`) · ‹1차매수가›(`entryPrice`)
 *     · ‹1회 투입금›(`pdAmt`)
 *   ‹사이즈 기준› 은 state 가 아니라 `sizeTypeFor(assetClass)` 파생이라 멈춤이 0건이다 —
 *   즉 **단위 라벨만 바뀌고 숫자는 그대로** 남는 꼴이었다.
 *
 * ★여기도 비어 있지 않다 — 아무것도 안 친 고객에게 일어났다★ 이 폼은 ‹1회 투입금› 을
 *   미리 채워 준다(`:462` `isStock ? '500000' : '100'`). 국내주식 계좌에서 폼을 연 고객은
 *   한 글자도 안 쳐도 `500000` 을 들고 있고, 탭줄에서 **해외주식** 계좌로 옮기면 옆
 *   단위가 `USD($)` 로 바뀌어 그 숫자가 ★$500,000(≈7억원)★ 이 된다. **국내 선물**로
 *   옮기면 단위가 「계약」 이라 ★500,000계약★ 이다(`dcaSizeUnit`).
 * ★다섯째 칸 — ‹매수상한› 은 이미 비우지만 «비웠다» 고 말하지 않았다★ `:240~242` 의
 *   효과는 `capPrefills`(`dcaCapPrefillApplies`) 가 **참→거짓**(원화 계좌 → 해외 통화
 *   계좌)으로 바뀔 때 고객이 적어 둔 숫자를 조용히 `''` 로 되돌린다(환율이 없어 그
 *   숫자가 다른 통화로 그대로 넘어가면 안 되기 때문이다 — 비우는 동작 자체는 맞다).
 *   하지만 그 사실을 말하는 줄은 0건이었다. 이 조각은 그 효과와 이 판정을 한 벌로
 *   모아 ‹매수상한› 도 다른 네 칸과 같은 안내 문장에 실리게 한다(값 자체를 비우는
 *   셈은 **0줄도 안 바꾼다** — `:240~242` 가 여전히 그 몫이다).
 * ★거꾸로(거짓→참) — 2026-10-24 닫음★ 그 방향은 `env.perStockBuyLimit`(환경설정
 *   기본값)로 **덮어쓴다** — 「비웠습니다」 라고 하면 거짓말이 된다(§178). 그래서
 *   `notice`(비움 안내)와는 **별도 문장** `buyCapOverwriteNotice` 로 "되돌렸습니다"를
 *   말한다 — 덮어쓰기 전 값이 있고, 덮어쓸 값과 실제로 다를 때만 선다(같은 값으로
 *   «덮어써도» 고객이 보는 글자는 안 바뀌므로 말하지 않는다).
 * ★‹1차매수가› 는 더 조용히 실패하지 않는다 — 즉시 진입한다★ 이 폼은 값이 있으면
 *   `price_below`, 비면 시장가다(`:218` `Number(entryPrice) > 0 ? 'price_below' : 'market'`).
 *   국내주식에서 적어 둔 `70000` 을 들고 해외주식 계좌로 넘어가면 AAPL($200)은 언제나
 *   그 아래라 **조건이 곧바로 충족**된다.
 * ★placeholder 로는 못 막는다★ placeholder 는 칸이 **빈 회에만** 보인다 — 이 경로는
 *   프리필된 값·고객이 타자한 값 **위**를 지나간다.
 * ★서버도 안 막는다 — 세었다★ 이 폼은 `asset_class: assetClass` 를 **고른 계좌에서
 *   그대로 뽑아** 보내므로(`:794`) 백엔드의 「전략 자산군 == 인스턴스 자산군」 가드가 이
 *   경로에서 영영 안 터진다. 숫자의 자릿수를 보는 검사는 0건이다.
 *
 * ★새 표를 짓지 않는다 — 형제 두 벌에 되묻는다★ 네 칸의 «뜻이 달라졌나» 판정은
 *   예약매매 폼과 **완전히 같다**(종목 코드 형식·종목명·가격 통화·사이즈 단위가 근거다).
 *   그래서 `scheduledAssetSwitchPlan` 을 그대로 부르고, 이 폼에만 있는 두 가지만 덧댄다 ::
 *     ⑴ ‹1차매수가› 는 **늘 가격이다** — 이 폼의 진입 조건은 「값이 있으면 지정가 이하」
 *        한 가지뿐이라 RSI·MA 갈래가 없다. 그래서 `'price_below'` 로 묻는다.
 *     ⑵ 안내에 적는 칸 이름은 **이 폼이 제 입으로 쓰는 말**이다(아래 라벨 표).
 *   ★단위 판정이 이 폼의 라벨과 어긋나지 않는다 — 소스로 견줬다★
 *     사이즈: `webhookSizeOptions(ac)[0]` === `sizeTypeForAsset(ac)` (세 갈래가 글자
 *       그대로 같다) · `webhookSizeUnitLabel('krw', ·)` 은 자산군을 안 타므로
 *       국내주식 ↔ 코인에서 ★한 칸도 안 비운다★(이 폼의 `dcaSizeUnit('krw', ·)` = '원' 과
 *       같은 쪽) · `usdt` 만 해외주식(`USD($)`) ↔ 글로벌(`USDT`) 로 갈린다.
 *     가격: `WEBHOOK_PRICE_HINT` 의 네 갈래(원·USD $·USDT·pt)가 이 폼의
 *       `dcaPriceUnit` 네 갈래와 ★자산군별로 같다★ — 글로벌 현물 ↔ 선물은 둘 다 같아
 *       한 칸도 안 비운다.
 */
import { assetClassLabelOrNull } from './assetClassLabel'
import { scheduledAssetSwitchPlan } from './scheduledAssetSwitch'
import { assetSwitchNotice } from './webhookAssetSwitch'
import { dcaCapPrefillApplies } from './dcaPreviewText'

/** 계좌를 바꾸는 순간 폼이 들고 있던 다섯 칸의 값. */
export interface StrategyFormTypedValues {
  /** ‹종목코드› — `shcode` */
  symbol: string
  /** ‹종목명› — `hname` */
  symbolName: string
  /** ‹1차매수가› — `entryPrice`. 비면 시장가라 이 폼에서는 **늘 가격**이다. */
  entryPrice: string
  /** ‹1회 투입금› — `pdAmt`(`entry_size_value`). */
  perTierAmount: string
  /** ‹매수상한› — `buyCap`. `:240~242` 가 `capPrefills` 바뀔 때 이미 되돌린다. */
  buyCap: string
}

export interface StrategyFormAssetSwitchPlan {
  clearSymbol: boolean
  clearSymbolName: boolean
  clearEntryPrice: boolean
  clearPerTierAmount: boolean
  /** ‹매수상한› 이 「비워졌다」고 안내에 실을지 — `capPrefills` 참→거짓 방향에서만
   *  참이다(값 자체는 `:240~242` 가 비운다). */
  clearBuyCap: boolean
  /** ‹매수상한› 이 env 기본값으로 「덮어써졌다」고 안내에 실을지 — `capPrefills`
   *  거짓→참 방향에서만 참이다(값 자체는 여전히 `:240~242` 가 되쓴다 — 이 조각은
   *  0줄도 안 바꾼다). */
  overwroteBuyCap: boolean
  /** 왜 비웠는지 — ★비운 칸이 0개면 `null`★ (아무 일도 안 했는데 말하지 않는다). */
  notice: string | null
  /** 왜 되쓰였는지 — `notice` 와 별도 문장(§178, "비웠습니다"는 거짓이 된다).
   *  `overwroteBuyCap` 이 거짓이면 `null`. */
  buyCapOverwriteNotice: string | null
}

const NOTHING: StrategyFormAssetSwitchPlan = {
  clearSymbol: false,
  clearSymbolName: false,
  clearEntryPrice: false,
  clearPerTierAmount: false,
  clearBuyCap: false,
  overwroteBuyCap: false,
  notice: null,
  buyCapOverwriteNotice: null,
}

/**
 * 안내문에 적을 칸 이름 — ★이 폼이 **제 입으로 이미 쓰는 말** 그대로다★
 * 글자를 지어내지 않고 폼의 `Row label`·거절 문구에서 그대로 가져온다 ::
 *   「종목명」     = `Row label="종목명"`(`:1022`) · `toastError('종목명을 입력해주세요')`
 *   「종목코드」   = `toastError('종목코드를 입력해주세요')`(`:767`)
 *   「1차매수가」  = `Row label="1차매수가"`(`:1169`)
 *   「1회 투입금」 = `Row label="1회 투입금"`(`:1220`) · `toastError('1회 투입금은 …')`
 */
export const STRATEGY_FORM_SWITCH_FIELD_LABEL = {
  symbolName: '종목명',
  symbol: '종목코드',
  buyCap: '매수상한',
  entryPrice: '1차매수가',
  perTierAmount: '1회 투입금',
} as const

/**
 * ‹매수상한› 되쓰기(`capPrefills` 거짓→참) 안내 — ★`notice`(비움 안내)와 별도
 * 문장★ 「비웠습니다」 를 쓰면 거짓말이 된다(§178) — 값은 비는 게 아니라
 * `env.perStockBuyLimit` 로 **되쓰여진다**.
 */
export function strategyFormBuyCapOverwriteNotice(toName: string): string {
  return (
    `계좌를 바꿨습니다 — ${toName} 계좌(원화 정산)로 전환되며 `
    + `${STRATEGY_FORM_SWITCH_FIELD_LABEL.buyCap}에 적어 두신 값을 환경설정 기본값으로 `
    + `되돌렸습니다. 필요하면 다시 입력해 주세요.`
  )
}

/**
 * 활성 계좌(자산군)가 `from` → `to` 로 바뀔 때 무엇을 비우고 무엇을 말할 것인가.
 *
 * 같은 자산군 계좌끼리 옮기는 회에는 ★한 칸도 비우지 않는다★ · 이름을 모르는
 * 자산군에서도 ★한 칸도 비우지 않는다★(§178 — 고객이 적은 값을 추측으로 날리지 않는다).
 *
 * @param envPerStockBuyLimit 환경설정 '종목당 매수금액 제한'(`env.perStockBuyLimit`) —
 *   `capPrefills` 거짓→참 방향에서 `:240~242` 가 ‹매수상한› 을 되쓸 값. 안내 여부를
 *   가르는 데만 쓰고, 값 자체는 이 함수가 0줄도 안 바꾼다.
 */
export function strategyFormAssetSwitchPlan(
  from: string | null | undefined,
  to: string | null | undefined,
  typed: StrategyFormTypedValues,
  envPerStockBuyLimit?: string | null,
): StrategyFormAssetSwitchPlan {
  const fromKey = (from ?? '').trim().toLowerCase()
  const toKey = (to ?? '').trim().toLowerCase()
  const fromName = assetClassLabelOrNull(fromKey)
  const toName = assetClassLabelOrNull(toKey)
  if (!fromName || !toName) return NOTHING

  // 네 칸의 판정은 예약매매 폼과 **같은 근거**다. ‹1차매수가› 는 늘 가격이므로
  // 가격 조건으로 묻는다(이 폼에는 RSI·MA 갈래가 없다).
  const base = scheduledAssetSwitchPlan(from, to, 'price_below', {
    symbol: typed.symbol,
    symbolName: typed.symbolName,
    entryValue: typed.entryPrice,
    entrySize: typed.perTierAmount,
  })

  // ‹매수상한› 은 네 칸과 판정 근거가 다르다 — 형식·단위가 아니라 `capPrefills`
  // (원화 정산 계좌인가)가 바뀌는 **방향**으로 갈린다.
  const fromPrefills = dcaCapPrefillApplies(fromKey)
  const toPrefills = dcaCapPrefillApplies(toKey)

  // 참→거짓: `:240~242` 가 값을 `''` 로 비운다 — 비움 안내에 싣는다.
  const clearBuyCap = fromPrefills && !toPrefills && typed.buyCap.trim() !== ''

  // 거짓→참: `:240~242` 가 값을 `env.perStockBuyLimit` 로 되쓴다 — 비우는 게
  // 아니라 덮어쓰는 것이라 다른 문장(`buyCapOverwriteNotice`)이 필요하다. 덮어쓸
  // 값이 지금 값과 ★글자 그대로 같으면★ 고객이 보는 건 안 바뀌므로 말하지 않는다.
  const nextBuyCap = (envPerStockBuyLimit ?? '').trim()
  const overwroteBuyCap = !fromPrefills && toPrefills
    && typed.buyCap.trim() !== '' && typed.buyCap.trim() !== nextBuyCap

  // 화면에 선 순서 그대로 적는다 — ‹종목명›·‹종목코드›·‹매수상한›·‹1차매수가›·
  // ‹1회 투입금› 순(`StrategyForm.tsx` Row 순서).
  const fields: string[] = []
  if (base.clearSymbolName) fields.push(STRATEGY_FORM_SWITCH_FIELD_LABEL.symbolName)
  if (base.clearSymbol) fields.push(STRATEGY_FORM_SWITCH_FIELD_LABEL.symbol)
  if (clearBuyCap) fields.push(STRATEGY_FORM_SWITCH_FIELD_LABEL.buyCap)
  if (base.clearEntryValue) fields.push(STRATEGY_FORM_SWITCH_FIELD_LABEL.entryPrice)
  if (base.clearEntrySize) fields.push(STRATEGY_FORM_SWITCH_FIELD_LABEL.perTierAmount)

  if (fields.length === 0 && !overwroteBuyCap) return NOTHING

  return {
    clearSymbol: base.clearSymbol,
    clearSymbolName: base.clearSymbolName,
    clearEntryPrice: base.clearEntryValue,
    clearPerTierAmount: base.clearEntrySize,
    clearBuyCap,
    overwroteBuyCap,
    notice: fields.length > 0 ? assetSwitchNotice(fromName, toName, fields) : null,
    buyCapOverwriteNotice: overwroteBuyCap ? strategyFormBuyCapOverwriteNotice(toName) : null,
  }
}

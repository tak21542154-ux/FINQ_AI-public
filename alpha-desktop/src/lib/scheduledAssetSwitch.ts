/**
 * scheduledAssetSwitch — PC 「예약 매매」 등록 폼에서 **활성 계좌(탭줄)를 바꿨을 때**
 * 이미 적어 둔 값 중 «뜻이 달라진 칸» 을 가려내고, 왜 비웠는지 한 줄로 말한다 (순수 · PC).
 *
 * ★고객이 겪던 것 (2026-10-02 · 소스로 셌다 · 추측 0건)★
 *   이 폼은 계좌 셀렉트가 **없다** — 탭줄에서 고른 활성 인스턴스로 그냥 등록한다
 *   (`ScheduledStrategyPanel.tsx:408` `const ac = active ? … : 'stock'`). 그래서
 *   고객은 폼을 **열어 둔 채** 탭줄에서 계좌를 바꿀 수 있고, 그때 도는 것은
 *   `useEffect(…, [ac, isDeriv])` **한 벌뿐**이었다(`:606`) ::
 *     `setSizeType(isDeriv ? 'shares' : ac === 'stock' ? 'krw' : 'usdt')`
 *   ‹종목 코드›·‹종목명›·‹진입 가격›·‹사이즈› **네 칸의 값은 그대로 남았다.**
 *   웹훅 폼에서 고친 것과 ★같은 구멍★ 이다(`lib/webhookAssetSwitch` · `1cc76a2fd`).
 *
 * ★여기가 더 깊다 — 사이즈 칸은 ★비어 있지도 않다★★ 웹훅 폼은 빈 칸으로 시작하지만
 *   이 폼은 ‹사이즈› 를 **미리 채워 준다**(`:466` `isDeriv ? '1' : ac === 'stock' ?
 *   '100000' : '50'`). 즉 국내주식 계좌에서 폼을 연 고객은 아무것도 안 쳐도 `100000`
 *   을 들고 있고, 탭줄에서 해외주식 계좌로 옮기면 그 숫자가 ★$100,000(≈1.4억원)★ 이
 *   된다. 국내 선물 계좌로 옮기면 ★100,000계약★ 이다.
 *
 * ★placeholder 로는 못 막는다★ placeholder 는 칸이 **빈 회에만** 보인다 — 이 경로는
 *   프리필된 값·고객이 타자한 값 **위**를 지나간다.
 * ★서버도 안 막는다 — 세었다★ 이 폼은 `asset_class: ac` 를 **고른 계좌에서 그대로
 *   뽑아** 보낸다(`:679`·`:734`). 백엔드는 그 값과 사이즈 단위의 정합만 보고
 *   (`us_stock`/`spot`/`futures` 가 `krw` 를 거절하는 가드), ★숫자의 자릿수★ 는 안 본다.
 *
 * ★새 표를 짓지 않는다 — 웹훅 한 벌에 되묻는다★ ‹종목 코드›·‹종목명›·‹진입 가격› 세
 *   칸의 «뜻이 달라졌나» 판정은 두 화면이 **완전히 같다**(같은 네 hint 함수가 근거다).
 *   그래서 `webhookAssetSwitchPlan` 을 그대로 부르고, 이 폼에만 있는 두 가지만 덧댄다 ::
 *     ⑴ ‹값› 칸은 **가격일 때만** 비운다 — 이 폼의 진입 조건은 일곱 가지라 그 칸이
 *        RSI 임계값(30)·MA 기간(20)일 수 있고, 그건 자산군을 타지 않는다.
 *        (`scheduledEntryValueIsPrice` — 폼의 `pickEntryType` 과 같은 한 벌)
 *     ⑵ ‹사이즈› 단위는 **이 폼의 기본 단위 규칙**으로 견준다(아래 `scheduledFormSizeType`).
 */
import { assetClassLabelOrNull } from './assetClassLabel'
import { scheduledEntryValueIsPrice } from './scheduledEntry'
import { assetSwitchNotice, webhookAssetSwitchPlan } from './webhookAssetSwitch'
import { webhookSizeOptions, webhookSizeUnitLabel, type WebhookSizeType } from './webhookSizeUnit'

/** 계좌를 바꾸는 순간 폼이 들고 있던 네 칸의 값. */
export interface ScheduledTypedValues {
  symbol: string
  symbolName: string
  /** 진입 조건의 값칸 — 조건에 따라 가격일 수도, RSI·MA 기간일 수도 있다. */
  entryValue: string
  entrySize: string
}

export interface ScheduledAssetSwitchPlan {
  clearSymbol: boolean
  clearSymbolName: boolean
  clearEntryValue: boolean
  clearEntrySize: boolean
  /** 왜 비웠는지 — ★비운 칸이 0개면 `null`★ (아무 일도 안 했는데 말하지 않는다). */
  notice: string | null
}

const NOTHING: ScheduledAssetSwitchPlan = {
  clearSymbol: false,
  clearSymbolName: false,
  clearEntryValue: false,
  clearEntrySize: false,
  notice: null,
}

/**
 * 안내문에 적을 칸 이름 — ★이 폼이 **제 입으로 이미 쓰는 말** 그대로다★
 * 이 폼의 네 칸에는 라벨이 없고 placeholder 뿐이라, 글자를 지어내지 않고
 * 폼의 거절 문구·placeholder 에서 그대로 가져온다 ::
 *   「종목 코드」 = `toastError('종목 코드 입력')`(`:667`·`:725`)
 *   「종목명」   = placeholder 「종목명 (선택)」(`:1059`)
 *   「진입 가격」 = `scheduledEntrySpec('price_below').valuePlaceholder`
 *   「사이즈」   = `toastError('사이즈 입력')`(`:728`) · placeholder 「사이즈 (…)」(`:1143`)
 */
export const SCHEDULED_SWITCH_FIELD_LABEL = {
  symbol: '종목 코드',
  symbolName: '종목명',
  entryValue: '진입 가격',
  entrySize: '사이즈',
} as const

/**
 * ★원화마켓 코인 계좌에서 ‹사이즈 기준› 이 «화면에 없는 값» 으로 선택돼 있었다
 *   (2026-10-02 · BACKLOG `ᵈʳᵛ-ˢᶜʰᶜʳʸᵖᵏʳʷ`)★
 *
 * 종전 규칙은 `ac === 'stock' ? 'krw' : 'usdt'` 라 **`crypto` 가 `usdt`** 였다. 그런데
 * 같은 폼이 그리는 금액 버튼은 `isKrwQuoted` 에 `crypto` 를 넣어 「KRW」 였다
 * (`ScheduledStrategyPanel.tsx:468`·`:1177`). ⇒ 원화마켓 코인 계좌에서 폼을 연 고객은
 *   ⑴ **어느 단위 버튼도 파랗게 켜지지 않는 화면**(`sizeType === 'usdt'` 인데 그 버튼이
 *      화면에 없다)과
 *   ⑵ 옆 뱃지가 「USDT」 라고 말하는데 누를 수 있는 금액 버튼은 「KRW」 뿐인 어긋남
 * 을 봤다. 그리고 **그대로 등록하면 숫자가 그대로 원화로 읽힌다** — 엔진은 `krw`·`usdt`
 * 를 환산 없이 같게 다루고(`scheduled_strategy_engine.py:1786` `size_value / 현재가`),
 * 업비트 호가는 원화다. 아래 프리필 `'50'` 은 **50원** 주문이 되고, 코인은 최소 주문금액
 * 5,000원이 있어(저장소가 제 입으로 적어 둔다 — `mock_broker.py:359`) 체결은커녕
 * 주문이 선다. 고객은 조건이 도달할 때까지 그걸 모른다.
 *
 * ★새 표를 짓지 않는다 — 웹훅 한 벌에 되묻는다★ `webhookSizeOptions` 가 자산군마다
 *   «금액으로 넣게 해 주는 단위» 를 이미 들고 있고 그 첫 칸이 곧 기본 단위다
 *   (`kr_futures|kr_options → shares` · `stock|crypto → krw` · 그 밖 → `usdt`).
 *   종전 세 벌(`sizeTypeForAsset`·`webhookSizeOptions`·이 함수) 중 이 함수만 갈려
 *   있었으므로 ★여기를 그 한 벌에 붙인다★ — 자산군이 늘 때 한 곳만 고치면 된다.
 *   `stock`·국내 파생·`us_stock`·`spot`·`futures`·자산군 미확인(`null`)의 답은
 *   ★한 글자도 바뀌지 않는다★(`crypto` 한 칸만 `usdt` → `krw`).
 * ★백엔드 정합★ `krw` 를 거절하는 자산군은 `us_stock`/`spot`/`futures` 셋뿐이고
 *   (`routes/scheduled_strategy.py:1124`) `crypto` 는 거기 없다.
 */
export function scheduledFormSizeType(assetClass?: string | null): WebhookSizeType {
  return webhookSizeOptions(assetClass)[0]
}

/**
 * ‹사이즈 기준› **버튼 세 개**에 그릴 단위 한 벌 — 금액 칸만 호가통화에 따라 갈린다.
 *
 * ★왜 여기로 왔나★ 패널이 제 손으로 쓴 `[isKrwQuoted ? 'krw' : 'usdt', 'shares',
 *   'percent_balance']` 과 위 `scheduledFormSizeType` 이 **두 벌로 갈려 있던 것**이 이
 *   결함이었다. 둘을 한 파일에 두고 ★기본값이 반드시 이 한 벌 안에 있다★ 를 테스트로
 *   묶는다(`scheduledAssetSwitch.test.ts`).
 * ★`shares`·`percent_balance` 는 자산군을 안 탄다★ 종전 화면 그대로 늘 세 칸이다 —
 *   국내 파생도 「KRW/수량(주)/잔고 %」 셋을 그렸고 그 중 `shares` 가 기본이었다.
 */
export function scheduledFormSizeChoices(
  assetClass?: string | null,
): [WebhookSizeType, WebhookSizeType, WebhookSizeType] {
  const amount = webhookSizeOptions(assetClass)[0] === 'usdt' ? 'usdt' : 'krw'
  return [amount, 'shares', 'percent_balance']
}

/**
 * 폼을 **열 때 ‹사이즈› 칸에 미리 채워 둘 숫자** — ★단위에서 끌어낸다★.
 *
 * ★왜 단위에서 끌어내는가★ 종전 패널은 `isDeriv ? '1' : ac === 'stock' ? '100000' : '50'`
 *   이라 **자산군 이름으로** 숫자를 골랐다. 그래서 단위 표가 `crypto` 를 `krw` 로
 *   바로잡히면 그 `'50'` 이 **50원** 으로 남는다(위 머리주석 ⑵). 숫자의 뜻은 자산군이
 *   아니라 ★단위★ 가 정하므로 단위로 고른다 — 한쪽만 고치는 일이 구조적으로 안 생긴다.
 * ★지어낸 값 0개(§178)★ 세 숫자는 모두 저장소가 이미 쓰던 값 그대로다 ::
 *   `shares`(계약·주) `'1'` · `usdt`(달러·USDT 금액) `'50'` — 둘 다 종전 패널 값 ·
 *   `krw`(원화 금액) `'100000'` — 종전 패널의 국내주식 값이자 **폰의 같은 폼**이 쓰는
 *   값이다(`alpha-mobile/app/scheduled-new.tsx:125 DEFAULT_ENTRY_SIZE = '100000'`,
 *   거기서도 `sizeTypeForAsset` 이 `crypto → krw` 라 코인 계좌에 그 값이 선다).
 *   ⇒ `crypto` 만 `'50'` → `'100000'` 으로 바뀌고 나머지 자산군은 그대로다.
 */
export function scheduledFormSizeValue(assetClass?: string | null): string {
  switch (scheduledFormSizeType(assetClass)) {
    case 'shares': return '1'
    case 'krw': return '100000'
    default: return '50'
  }
}

/** 그 자산군에서 ‹사이즈› 가 **무엇을 세는지**. */
function sizeUnitOf(assetClass: string): string {
  return webhookSizeUnitLabel(scheduledFormSizeType(assetClass), assetClass)
}

/**
 * 활성 계좌(자산군)가 `from` → `to` 로 바뀔 때 무엇을 비우고 무엇을 말할 것인가.
 *
 * 같은 자산군 계좌끼리 옮기는 회에는 ★한 칸도 비우지 않는다★ · 이름을 모르는
 * 자산군에서도 ★한 칸도 비우지 않는다★(§178 — 고객이 적은 값을 추측으로 날리지 않는다).
 */
export function scheduledAssetSwitchPlan(
  from: string | null | undefined,
  to: string | null | undefined,
  entryType: string,
  typed: ScheduledTypedValues,
): ScheduledAssetSwitchPlan {
  const a = (from ?? '').trim().toLowerCase()
  const b = (to ?? '').trim().toLowerCase()
  if (!a || !b || a === b) return NOTHING

  const fromName = assetClassLabelOrNull(a)
  const toName = assetClassLabelOrNull(b)
  if (!fromName || !toName) return NOTHING

  // 세 칸(종목 코드·종목명·진입 가격)의 판정은 웹훅 폼과 **같은 근거**다.
  const base = webhookAssetSwitchPlan(a, b, {
    symbol: typed.symbol,
    symbolName: typed.symbolName,
    entryValue: typed.entryValue,
    // 사이즈는 아래에서 이 폼의 기본 단위 규칙으로 따로 본다 — 빈 값으로 넘겨
    // 웹훅 쪽 판정이 끼어들지 않게 한다.
    sizeValue: '',
  })

  const filled = (v: string) => (v ?? '').trim() !== ''
  const plan = {
    clearSymbol: base.clearSymbol,
    clearSymbolName: base.clearSymbolName,
    // ★가격일 때만★ — RSI 임계값·MA 기간은 자산군을 타지 않는다.
    clearEntryValue: base.clearEntryValue && scheduledEntryValueIsPrice(entryType),
    clearEntrySize: filled(typed.entrySize) && sizeUnitOf(a) !== sizeUnitOf(b),
  }

  // 화면에 선 순서 그대로 적는다.
  const fields: string[] = []
  if (plan.clearSymbol) fields.push(SCHEDULED_SWITCH_FIELD_LABEL.symbol)
  if (plan.clearSymbolName) fields.push(SCHEDULED_SWITCH_FIELD_LABEL.symbolName)
  if (plan.clearEntryValue) fields.push(SCHEDULED_SWITCH_FIELD_LABEL.entryValue)
  if (plan.clearEntrySize) fields.push(SCHEDULED_SWITCH_FIELD_LABEL.entrySize)
  if (fields.length === 0) return NOTHING

  return { ...plan, notice: assetSwitchNotice(fromName, toName, fields) }
}

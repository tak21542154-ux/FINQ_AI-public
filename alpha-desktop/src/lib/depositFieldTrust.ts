/**
 * depositFieldTrust — 브리지가 보낸 `deposit` 숫자를 **「매수가능」이라 불러도 되는가**.
 *
 * 왜 있나(2026-09-05 조각 ㋿¹⁹⁵ᶠ′³ᶜ¹, BACKLOG 의 ㋿¹⁹⁵ᶠ′³ᶜ 가 「데스크톱은 안 건드렸다」로
 * 열어 둔 자리):
 *
 * 직전 조각(㋿¹⁹⁵ᶠ′³ᶜ `24c0a29de`)이 브리지에서 고친 것은 **새 브리지뿐**이다.
 * · 새 브리지: `deposit` = 키움 **「주문가능금액」**(opw00001) + `deposit_field` 표식 동봉.
 *   (`broker_bridge/balance_cache.py` `DEPOSIT_FIELD_ORDERABLE` · `bridge_server.py:336`
 *   `:698` `:988` `:1446` — `deposit` 을 실을 때 **언제나** 함께 싣는다.)
 * · 옛 브리지: `deposit` = 키움 **「추정예탁자산」**(opw00018 = 현금 + 보유주식 평가금액,
 *   즉 **계좌 총액**). 표식은 안 싣는다.
 *
 * 그런데 브리지는 exe 로 따로 깔리고 **자동 업데이트가 없다**
 * (`broker_bridge/AlphaSystemBridge_Installer.bat`·`build_bridge.bat`). 즉 옛 exe 를 쓰는
 * 고객은 오늘도 계좌 총액을 받고 있고, 데스크톱 `bridgeBalance.ts` 는 아직 `num(bal.deposit)`
 * 만 봐서 그 숫자를 「매수가능 (예수금)」이라 **단정해서** 그린다. 현금이 0원이고 주식만
 * 1,000만원 든 계좌에 「매수가능 10,000,000원」이 찍힌다.
 *
 * ★숫자를 조용히 지우지 않는다★ 지우면 고객은 프로그램이 고장 난 줄 안다. 값은 그대로
 * 보여 주고 **이름을 단정하지 않으며**, 무엇을 하면 제 이름을 받는지 한 줄로 말한다.
 *
 * ★없는 것을 지어내지 않는다(§178)★
 * · 표식이 없다고 「이건 계좌 총액입니다」라고 **단정하지 않는다.** 우리가 실제로 아는 것은
 *   「브리지가 이 숫자가 어느 칸인지 알려주지 않았다」와 「옛 브리지는 계좌 총액을 보낸다」
 *   두 가지뿐이다. 그대로 말한다.
 * · 브리지 다운로드 링크·버전 번호를 만들지 않는다. 데스크톱에 브리지 배포 UI 는 0곳이라
 *   (`grep AlphaSystemBridge src` → 0건) 걸 곳이 없다. 할 일만 말한다.
 */

/** 브리지가 「주문가능금액」을 실었을 때 붙이는 표식. `balance_cache.DEPOSIT_FIELD_ORDERABLE` 과 같은 글자. */
export const DEPOSIT_FIELD_ORDERABLE = '주문가능금액'

export type DepositFieldTrust =
  /** 브리지가 「주문가능금액」이라고 밝혔다 — 종전 그대로 부른다. */
  | 'orderable'
  /** 표식이 아예 없다(옛 브리지) — 이 숫자가 무슨 칸인지 모른다. */
  | 'unnamed'
  /** 표식은 있는데 우리가 모르는 이름이다 — 아는 척하지 않는다. */
  | 'other'

/** 브리지가 함께 실어 보낸 이름표를 판정한다. */
export function depositFieldTrust(field: string | null | undefined): DepositFieldTrust {
  if (typeof field !== 'string' || field.length === 0) return 'unnamed'
  return field === DEPOSIT_FIELD_ORDERABLE ? 'orderable' : 'other'
}

/**
 * 이 숫자를 「매수가능 (예수금)」이라 불러도 되는가.
 * ★모르면 부르지 않는다★ 이름을 확인한 값에만 그 이름을 쓴다.
 */
export function isOrderableDeposit(field: string | null | undefined): boolean {
  return depositFieldTrust(field) === 'orderable'
}

/**
 * 이름을 모르는 값의 라벨. 「매수가능」이라고도, 「계좌 총액」이라고도 단정하지 않는다 —
 * 우리가 아는 것은 「증권사 잔고에서 온 숫자인데 어느 칸인지 못 들었다」뿐이다.
 */
export const DEPOSIT_FIELD_UNNAMED_LABEL = '증권사 잔고 (항목 미확인)'

/** 표식이 없을 때(옛 브리지). 무엇이 문제인지와 **무엇을 하면 되는지**를 함께 낸다. */
export const DEPOSIT_FIELD_UNNAMED_NOTE =
  '브리지가 이 숫자가 어느 칸인지 알려주지 않았습니다. 옛 브리지는 이 자리에 주문가능금액이 아니라 계좌 총액(현금+주식 평가금액)을 보내므로, 실제로 살 수 있는 금액보다 클 수 있습니다. 키움 브리지를 최신 버전으로 다시 설치한 뒤 확인해 주세요.'

/** 표식은 왔는데 우리가 모르는 이름일 때. 받은 이름을 **그대로** 옮긴다(바꿔 부르지 않는다). */
export function depositFieldOtherNote(field: string): string {
  return `브리지가 이 숫자를 「${field}」라고 알려왔습니다. 이 화면이 아는 항목이 아니라 주문가능금액인지 확인하지 못했습니다 — 프로그램과 브리지를 최신 버전으로 맞춰 주세요.`
}

/**
 * 이름표에 따른 한 줄. 확인된 값이면 **아무 말도 만들지 않는다**(종전 화면 그대로).
 */
export function depositFieldNote(field: string | null | undefined): string | null {
  switch (depositFieldTrust(field)) {
    case 'orderable':
      return null
    case 'unnamed':
      return DEPOSIT_FIELD_UNNAMED_NOTE
    case 'other':
      return depositFieldOtherNote(field as string)
  }
}

/**
 * 이 숫자를 **문장 안에서** 부를 이름(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹′).
 * 확인된 값이면 종전 그대로 「예수금」이고, 아니면 이름을 단정하지 않는다 —
 * 라벨은 화면 상자(`stockOrderBasis`)가 쓰는 그것 **한 벌**이라 위아래가 갈리지 않는다.
 */
export function depositBudgetWord(field: string | null | undefined): string {
  return isOrderableDeposit(field) ? '예수금' : DEPOSIT_FIELD_UNNAMED_LABEL
}

/**
 * % 버튼이 **채운 주수**가 이름을 확인하지 못한 값에서 나왔을 때 한 줄(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹′).
 * 확인된 값이면 `null` — 종전 화면이 한 픽셀도 안 바뀐다.
 *
 * ★막지 않고 채우되 말한다★ 수량이 안 채워지면 고객은 버튼이 고장 난 줄 안다.
 * 이 화면은 같은 갈림길에서 이미 두 번 「채우되 말한다」를 골랐다(조각 ㋿¹⁹⁵′ᶜ²·㋿¹⁹⁵ᶠ′³ᶜ¹).
 *
 * ★새 문장을 짓지 않는다★ 뒷문장은 `depositFieldNote` 한 벌 **그대로**이고,
 * 앞에 「이 수량이 무엇에서 나왔는지」를 잇는 한 마디만 얹는다. 그 한 마디가 부르는
 * 이름도 화면 상자의 라벨과 같은 글자다.
 */
export function depositFieldQtyNote(field: string | null | undefined): string | null {
  const note = depositFieldNote(field)
  if (note === null) return null
  return `이 수량은 위 「${DEPOSIT_FIELD_UNNAMED_LABEL}」 값을 기준으로 계산했습니다. ${note}`
}

/**
 * webhookCreateDiscard — 「🔗 새 웹훅 만들기」 폼이 ★배경을 한 번 클릭하면★ 적던 것을
 *   통째로 버리던 것을 막는 판정 (조각 ᵈʳᵛ-ʷʰᵏᶜʳᵉᵈʳᵗ)
 *
 * ★고치기 전에 있던 것 — 같은 컴포넌트 안에서 두 화면의 약속이 갈렸다★
 *   `WebhookCreateModal` 은 화면 둘을 그린다 ::
 *     · ★생성 성공(1회 노출)★ 화면 — 그 위 주석이 「배경 클릭으로 닫히지 않음:
 *       ★분실 방지★」 라고 적고, 실제로 그 분기는 폼보다 앞에서 `return` 하므로
 *       배경 핸들러에 닿지 않는다.
 *     · ★폼★ 화면 — 바로 그 아래 `<div className="fixed inset-0 …"
 *       onClick={() => !submitting && onClose()}>` 이다. 즉 ★적는 중의 13칸★ 은
 *       배경 한 번 클릭으로 ★확인 한 글자 없이★ 통째로 사라졌다.
 *   그리고 되찾을 자리가 0곳이다 — 폼은 아직 서버에 아무것도 만들지 않았으므로
 *   「다시 적는 것」 하나뿐이고, 칸 전부가 모달의 `useState` 라 패널이 언마운트되는
 *   길들(창 닫기 · 다른 부가서비스로 갈아타기 · 매매 화면 웹훅 탭↔플로팅 오가기)에서도
 *   함께 비워진다. ★종목 코드를 확인하러 매매 탭에 다녀오는 길★ 이 그 중 하나다 —
 *   이 폼에는 종목 검색이 0개이고 칸은 자유 입력이다.
 *   이 한 벌은 그 중 ★고객이 닫으려 한 적조차 없는 길★ 하나(배경 클릭)를 막는다.
 *
 * ★조용히 아무 일도 안 하지 않는다(§178)★ 막기만 하면 「클릭이 먹지 않는 창」 이 된다.
 *   그래서 ★무엇이 남아 있어 닫지 않았는지★ 를 칸 이름으로 세어 말한다. 칸 이름은
 *   화면 라벨 그대로다 — 고객이 글자를 맞춰 찾을 수 있어야 한다.
 *
 * ★[취소] 버튼은 0줄 건드리지 않는다★ 그건 글자가 적힌 버튼을 고객이 ★고른★ 것이다.
 *   배경 클릭만이 「닫으려 한 적 없는」 길이다.
 *
 * ★세지 않는 것 두 개 — 적어 둔다(§178)★
 *   · ★단위 셀렉트(`sizeType`)·연결 인스턴스(`instId`)★ — 기본값이 자산군마다 다르고,
 *     계좌를 바꾸면 `webhookAssetSwitchPlan` 이 네 칸을 비우며 그 사실을 따로 말한다.
 *     고객이 ★적은 글자★ 가 아니므로 세지 않는다.
 *   · ★DCA 세 칸★ 은 「차수 물타기 사용」 을 켠 회에만 센다 — 꺼 둔 회에는 그 숫자가
 *     생성 본문에 ★담기지 않는다★(`handleSubmit` 의 `...(useDca ? {…} : {})`).
 */

/** 폼 `useState` 의 기본값 한 벌. ★폼과 이 판정이 같은 글자를 쓴다★(어긋나면 0곳이 된다). */
export const WEBHOOK_CREATE_DEFAULTS = {
  takeProfit: '5',
  stopLoss: '7',
  dcaTiers: '3',
  dcaDrop: '5',
  dcaMulti: '1',
} as const

export interface WebhookCreateFormSnapshot {
  name: string
  symbol: string
  symbolName: string
  entryType: 'market' | 'price_below' | 'price_above'
  entryValue: string
  sizeValue: string
  takeProfit: string
  stopLoss: string
  useDca: boolean
  dcaTiers: string
  dcaDrop: string
  dcaMulti: string
  /** ★앞뒤 공백도 값이다★ 「앞뒤 공백까지 같아야 발화」 하므로 `trim()` 하지 않고 센다. */
  passphrase: string
  consent: boolean
}

/** 제출 때 `trim()` 되는 칸들 — 공백만 적힌 것은 「적은 것」 이 아니다. */
const typed = (v: string | undefined): boolean => !!(v ?? '').trim()

/**
 * 고객이 ★실제로 손댄 칸★ 의 이름을 화면 라벨 그대로 돌려준다(화면 순서).
 * 하나도 없으면 빈 배열 — 그 회는 종전처럼 배경 클릭으로 닫힌다.
 */
export function webhookCreateFormFilled(f: Partial<WebhookCreateFormSnapshot>): string[] {
  const out: string[] = []
  if (typed(f.name)) out.push('웹훅 이름')
  if (typed(f.symbol)) out.push('종목 코드')
  if (typed(f.symbolName)) out.push('종목명')
  // 기본값은 'market'(시장가) — 조건을 고른 회만 손댄 것이다.
  if (f.entryType !== undefined && f.entryType !== 'market') out.push('진입 조건')
  if (typed(f.entryValue)) out.push('진입 가격')
  if (typed(f.sizeValue)) out.push('1회 투입 사이즈')
  if (f.takeProfit !== undefined && f.takeProfit !== WEBHOOK_CREATE_DEFAULTS.takeProfit) out.push('익절 (목표선) %')
  if (f.stopLoss !== undefined && f.stopLoss !== WEBHOOK_CREATE_DEFAULTS.stopLoss) out.push('손절선 %')
  if (f.useDca) {
    out.push('차수 물타기(DCA)')
    if (f.dcaTiers !== undefined && f.dcaTiers !== WEBHOOK_CREATE_DEFAULTS.dcaTiers) out.push('차수')
    if (f.dcaDrop !== undefined && f.dcaDrop !== WEBHOOK_CREATE_DEFAULTS.dcaDrop) out.push('하락 %')
    if (f.dcaMulti !== undefined && f.dcaMulti !== WEBHOOK_CREATE_DEFAULTS.dcaMulti) out.push('배수')
  }
  if ((f.passphrase ?? '').length > 0) out.push('passphrase')
  if (f.consent) out.push('사전 동의')
  return out
}

/** 적은 것이 하나라도 있는가. */
export function webhookCreateFormDirty(f: Partial<WebhookCreateFormSnapshot>): boolean {
  return webhookCreateFormFilled(f).length > 0
}

/** 토스트 한 줄에 칸 이름을 몇 개까지 적을지. 나머지는 「외 N곳」 으로 센다. */
export const WEBHOOK_CREATE_KEEP_NAME_MAX = 3

/**
 * 배경을 클릭한 회에 무슨 말을 할지.
 * ★`null` 이면 종전과 똑같이 닫는다★ — 빈 폼을 들고 창을 막지 않는다.
 */
export function webhookCreateBackdropKeepToast(
  f: Partial<WebhookCreateFormSnapshot>,
  opts?: { max?: number },
): string | null {
  const filled = webhookCreateFormFilled(f)
  if (filled.length === 0) return null
  const max = Math.max(1, opts?.max ?? WEBHOOK_CREATE_KEEP_NAME_MAX)
  const head = filled.slice(0, max).join('·')
  const rest = filled.length - Math.min(max, filled.length)
  const names = rest > 0 ? `${head} 외 ${rest}곳` : head
  return `적은 내용 ${filled.length}곳(${names})이 있어 배경 클릭으로는 닫지 않았습니다 — 닫으려면 아래 [취소] 를 누르세요.`
}

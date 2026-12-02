/**
 * webhookCreateDraft — 「🔗 새 웹훅 만들기」 폼이 ★언마운트되는 길 셋★ 에서 적던 것을
 *   한 글자도 묻지 않고 버리던 것을 막는 판정 (조각 ᵈʳᵛ-ʷʰᵏᶜʳᵉᵈʳᶠᵗ)
 *
 * ★고치기 전에 있던 것 — 배경 클릭 하나만 막혀 있었다★
 *   앞 회차(`lib/webhookCreateDiscard` · `a94d22572`)가 막은 것은 ★배경 한 번 클릭★
 *   하나다. 칸 열넷은 전부 `WebhookCreateModal` 의 `useState` 이고 모달을 그리는
 *   주체는 `WebhookPanel` 의 `createOpen` 이므로, 패널이 언마운트되면 ★둘이 함께★
 *   사라진다. 그 길이 셋이고 전부 고객이 평범하게 하는 일이다 ::
 *     ⑴ 웹훅 **창을 닫는다**(`system/ToolWindowHost` — `openTool` 이 null 이면
 *        `return null` 이라 패널이 통째로 빠진다)
 *     ⑵ 다른 부가서비스로 **갈아탄다**(`openTool` 은 하나다)
 *     ⑶ 매매 화면의 웹훅 탭(`screens/TradingScreen:463`)과 플로팅 창을 ★오간다★
 *   ★종목 코드를 확인하러 매매 탭에 다녀오는 길★ 이 그 중 하나다 — 이 폼에는 종목
 *   검색이 0개이고 칸은 손으로 적는 자유 입력이다. 서버에는 아직 아무것도 만들어지지
 *   않았으므로 되찾는 길은 「같은 값을 처음부터 다시 적는 것」 하나였다.
 *
 * ★자리를 스토어로 옮긴다 — 1회 노출 둘과 같은 꼴★
 *   `store/useWebhookCreateDraftStore`(디스크 0바이트 · 세션 끝에 버린다).
 *   `store/useWebhookCreatedStore`·`useWebhookSavedBodyStore` 와 같은 한 벌이다.
 *
 * ★모달을 저절로 띄우지 않는다 — 1회 노출과 급이 다르다★
 *   `reveal` 은 ★되찾을 길이 0곳★ 이라 패널이 다시 설 때 모달부터 세운다. 초안은
 *   다시 적을 수 있는 것이고, 목록을 보러 창을 연 고객 앞에 모달이 저절로 뜨는 것은
 *   ★고객이 시킨 일이 아니다★. 그래서 ★고객이 「+ 새 웹훅」 을 다시 누른 회에만★
 *   되살리고, 되살린 사실을 한 줄로 말한다(§178 — 조용히 채워 넣지 않는다).
 *
 * ★되살리지 않는 둘 — 적어 둔다(§178)★
 *   · ★passphrase★ — 서버에 간 적이 없는 비밀이다. 초안은 다른 부가서비스를 쓰는
 *     동안 ★얼마든지 오래★ 메모리에 남으므로, 다시 적으면 되는 값을 그만큼 들고
 *     있지 않는다. `reveal` 쪽이 passphrase 를 드는 것은 ★서버가 이미 받은 뒤★ 이고
 *     그건 다시 볼 자리가 0곳이기 때문이다 — 범위가 다르다.
 *   · ★사전 동의 체크박스★ — 고객이 ★직접★ 켜야 하는 동의다. 앱이 미리 켜 두면
 *     「동의했다」 를 앱이 대신 말하는 것이 된다.
 *   둘 중 켜 뒀던 것이 있으면 ★되살리지 않았다고 말한다★ — 가린 칸이라 비어 있는
 *   것이 눈에 띄지 않고, 그대로 [웹훅 만들기] 를 누르면 사유 한 줄만 뜬다.
 *
 * ★연결 인스턴스가 없어진 회에는 되살리지 않는다★ 금액·종목 칸의 ★뜻★ 이 자산군마다
 *   다르다(`lib/webhookAssetSwitch` — 국내주식 「500000」 을 해외주식 칸에 두면
 *   $500,000 이다). 저장해 둔 계좌가 더 이상 고를 수 없으면 그 네 칸을 어디에
 *   붙일지 정할 수 없으므로 ★초안 전체를 버린다★ — 반만 되살려 어긋난 값을 남기지
 *   않는다. (그 회에 아무 말도 하지 않는 것은 ★초안이 있다고 말한 적이 없기★
 *   때문이다 — 지키지 못한 약속이 0개다.)
 *
 * ★★계좌를 «고를 수 없던» 회에 적은 초안은 버리지 않는다 (조각 ᵈʳᵛ-ʷʰᵏᶜʳᵉᵈʳⁿᵃᶜ)★★
 *   위 단락과 ★다른 길★ 이다 — 「골라 둔 계좌가 없어졌다」가 아니라 ★처음부터 고를
 *   것이 0개였다★ 는 회다. 그 회는 실제로 난다 ::
 *     · `useInstanceHydrate` 는 앱을 켤 때마다 `instances=[]`·`instancesLoaded=false`
 *       에서 시작한다(`useAppStore` persist 의 `partialize` 는 인스턴스를 담지 않는다).
 *     · 목록 조회가 ★실패하면★ 재시도를 소진한 뒤 ★빈 채로 굳는다★(로컬 상태 그대로 —
 *       가짜 주입 0건). 고객이 부팅 토스트의 [다시 시도] 를 눌러 되살릴 수 있다.
 *     · 그 사이에도 「+ 웹훅 만들기」 버튼은 ★열린다★(`disabled={!loggedIn}` 하나다)
 *       — 폼의 입력 칸도 잠기지 않는다. 잠긴 것은 [웹훅 만들기] 버튼뿐이다.
 *   즉 고객은 ★계좌 없이 폼을 적을 수 있었고★, 그 회에 적은 것은 `instId` 가 빈 값인
 *   초안이다. 종전에는 `!d.instId` 로 ★무조건 버렸다★ — 목록이 살아난 뒤 「+ 새 웹훅」
 *   을 눌러도 ★한 글자도★ 서지 않았고, 그 빈 폼을 닫는 회에 cleanup 이 스토어의 초안까지
 *   ★지웠다★(아래 `webhookCreateDraftUnmountAction`).
 *   ★그런데 그 회에 어긋날 값이 없다★ 계좌를 고른 적이 0번이면 폼이 쓰던 자산군은
 *   ★기본값★ 이다(`activeAssetClassOf(undefined) ?? 'stock'` — 라벨도 「예: 005930」·
 *   「원」 꼴이었다). 그래서 ★되살릴 회에 폼이 세울 자산군이 그 회와 같을 때만★
 *   되살린다 — 다르면 종전처럼 통째로 버린다.
 *   ★계좌를 앱이 골라 주지 않는다★ 되살리든 안 되살리든 폼은 ★같은 기본 계좌★ 로
 *   선다(`defaultInst`) — 이 판정이 바꾸는 것은 「칸을 채우는가」 하나다.
 */
import type { AssetClass } from '../types'
import {
  WEBHOOK_CREATE_KEEP_NAME_MAX,
  webhookCreateFormFilled,
  type WebhookCreateFormSnapshot,
} from './webhookCreateDiscard'

/** 초안이 들고 가는 칸 — ★passphrase·사전 동의는 0줄★ 이다(머리주석). */
export interface WebhookCreateDraft {
  /** 어느 계좌에 적던 것인가 — 금액·종목 칸의 뜻이 여기에 매여 있다. */
  instId: string
  /**
   * 적던 회에 폼이 쓰던 자산군 — 금액·종목 칸의 ★뜻★ 이 이것에 매여 있다.
   * 계좌를 고를 것이 0개였던 회에는 ★기본값★ 이고(머리주석), 그 회의 초안을 되살릴지는
   * 이 값과 ★되살릴 회에 폼이 세울 자산군★ 이 같은지로 가른다.
   */
  assetClass: AssetClass
  name: string
  symbol: string
  symbolName: string
  entryType: WebhookCreateFormSnapshot['entryType']
  entryValue: string
  /** 사이즈 단위 셀렉트 — 자산군마다 고를 것이 다르다(`sizeOptionsFor`). */
  sizeType: string
  sizeValue: string
  takeProfit: string
  stopLoss: string
  useDca: boolean
  dcaTiers: string
  dcaDrop: string
  dcaMulti: string
  /** 적어 뒀던 passphrase 가 있었나 — ★값은 담지 않는다★(되살리지 않았다고 말하려고 센다). */
  hadPassphrase: boolean
  /** 사전 동의를 켜 뒀었나 — 같은 까닭으로 ★참·거짓만★ 담는다. */
  hadConsent: boolean
}

/** 되살릴 수 있는 칸만 남긴 한 벌 — 이걸로 「몇 곳」 을 센다. */
const restorablePart = (f: Partial<WebhookCreateFormSnapshot>): Partial<WebhookCreateFormSnapshot> =>
  ({ ...f, passphrase: '', consent: false })

/** 초안에 담긴 칸 이름(화면 라벨 그대로 · 화면 순서). */
export function webhookCreateDraftFilled(d: WebhookCreateDraft): string[] {
  return webhookCreateFormFilled(restorablePart(d))
}

/**
 * 지금 폼으로 초안을 짓는다.
 * ★`null` 이면 적어 둘 것이 0곳이다★ — 되살릴 수 있는 칸을 하나도 손대지 않은 회
 * (passphrase 만 적은 회도 여기다 — 그 값은 들고 가지 않으므로 돌려줄 것이 없다).
 */
export function webhookCreateDraftOf(
  f: Partial<WebhookCreateFormSnapshot> & {
    instId?: string
    sizeType?: string
    assetClass?: AssetClass
  },
): WebhookCreateDraft | null {
  if (webhookCreateFormFilled(restorablePart(f)).length === 0) return null
  return {
    instId: f.instId ?? '',
    // 폼이 고를 계좌가 0개인 회에도 라벨은 기본 자산군 꼴이었다(`?? 'stock'`).
    assetClass: f.assetClass ?? 'stock',
    name: f.name ?? '',
    symbol: f.symbol ?? '',
    symbolName: f.symbolName ?? '',
    entryType: f.entryType ?? 'market',
    entryValue: f.entryValue ?? '',
    sizeType: f.sizeType ?? '',
    sizeValue: f.sizeValue ?? '',
    takeProfit: f.takeProfit ?? '',
    stopLoss: f.stopLoss ?? '',
    useDca: !!f.useDca,
    dcaTiers: f.dcaTiers ?? '',
    dcaDrop: f.dcaDrop ?? '',
    dcaMulti: f.dcaMulti ?? '',
    hadPassphrase: (f.passphrase ?? '').length > 0,
    hadConsent: !!f.consent,
  }
}

/** 되살린 회에 무슨 말을 할지. ★되살린 것이 0곳이면 `null`★ 이라 그 줄은 0픽셀이다. */
export function webhookCreateDraftRestoreNotice(
  d: WebhookCreateDraft,
  opts?: { max?: number },
): string | null {
  const filled = webhookCreateDraftFilled(d)
  if (filled.length === 0) return null
  const max = Math.max(1, opts?.max ?? WEBHOOK_CREATE_KEEP_NAME_MAX)
  const head = filled.slice(0, max).join('·')
  const rest = filled.length - Math.min(max, filled.length)
  const names = rest > 0 ? `${head} 외 ${rest}곳` : head
  const dropped: string[] = []
  if (d.hadPassphrase) dropped.push('passphrase')
  if (d.hadConsent) dropped.push('사전 동의')
  const tail = dropped.length > 0
    ? ` ${dropped.join('·')}는 되살리지 않았습니다 — 다시 적어 주세요.`
    : ''
  return `앞서 적던 내용 ${filled.length}곳(${names})을 그대로 되살렸습니다.${tail}`
}

/**
 * 모달이 열리는 회에 ★초안을 쓸 수 있는가★ 를 정한다.
 * `null` 이면 종전과 똑같이 ★빈 폼★ 이다(0픽셀 · 안내 0줄).
 */
export function webhookCreateDraftRestore(
  d: WebhookCreateDraft | null,
  usableInstanceIds: readonly string[],
  opts?: {
    /** 되살릴 회에 폼이 세울 자산군(`activeAssetClassOf(defaultInst) ?? 'stock'`). */
    formAssetClass?: AssetClass
  },
): { draft: WebhookCreateDraft; notice: string } | null {
  if (!d) return null
  if (d.instId) {
    // ★골라 둔 계좌가 없어졌으면 반만 되살리지 않는다★ 머리주석 참조.
    if (!usableInstanceIds.includes(d.instId)) return null
  } else {
    /* ★계좌를 «고를 수 없던» 회에 적은 초안★ (머리주석) — 어긋날 값이 없으므로
       버리지 않는다. 단 ★폼이 세울 자산군이 그 회와 같을 때만★ 되살린다. */
    if (usableInstanceIds.length === 0) return null
    if (!opts?.formAssetClass || opts.formAssetClass !== d.assetClass) return null
  }
  const notice = webhookCreateDraftRestoreNotice(d)
  if (!notice) return null
  return { draft: d, notice }
}

/**
 * 모달이 ★언마운트되는 회★ 에 스토어의 초안을 어떻게 할지 (조각 ᵈʳᵛ-ʷʰᵏᶜʳᵉᵈʳⁿᵃᶜ).
 *
 * ★고치기 전에 있던 것 — 빈 폼이 멀쩡한 초안을 지웠다★ cleanup 은 「버리는 길을 골랐나」
 *   하나만 보고 `setDraft(지금 폼)` 을 불렀고, 지금 폼이 비면 그 값은 `null` 이라
 *   ★스토어의 초안이 통째로 지워졌다★. 그런데 ★이 회에 되살리지 못한 초안★ 이 바로
 *   「빈 폼」 의 까닭이다 — 고객은 아무것도 지우지 않았는데 지워졌다.
 *
 * ★그래서 «고객이 지웠다» 와 «되살리지 못했다» 를 가른다★
 *   · `'clear'`      — 고객이 버리는 길을 골랐다([취소]·생성 성공·[완료]) ·
 *                      또는 ★되살려 준 칸을 고객이 손으로 전부 비웠다★.
 *   · `'write'`      — 지금 폼에 적어 둘 것이 있다(되살렸든 새로 적었든).
 *   · `'keep-stored'`— ★되살리지 못한 회에 새로 적은 것도 0곳★ 이다 —
 *                      ★스토어를 건드리지 않는다★(빈 폼으로 밀어내지 않는다).
 */
export type WebhookCreateDraftUnmountAction = 'clear' | 'write' | 'keep-stored'

export function webhookCreateDraftUnmountAction(input: {
  /** 고객이 ★고른★ 버리는 길인가([취소]·생성 성공·[완료]). */
  discarded: boolean
  /** 이 회에 초안을 되살렸나(`webhookCreateDraftRestore` 가 돌려준 것이 있나). */
  restored: boolean
  /** 지금 폼으로 지은 초안. `null` 이면 적어 둘 것이 0곳이다. */
  snapshot: WebhookCreateDraft | null
}): WebhookCreateDraftUnmountAction {
  if (input.discarded) return 'clear'
  if (input.snapshot) return 'write'
  // 되살려 줬는데 비었다 = 고객이 손으로 비운 것이다. 되살린 적이 없으면 ★남겨 둔다★.
  return input.restored ? 'clear' : 'keep-stored'
}

/**
 * 계좌를 바꿔 ★앱이 비운 칸★ 을 되살림 안내의 셈에서 뺀다 (조각 ᵈʳᵛ-ʷʰᵏᶜʳᵉᵈʳˢʷ).
 *
 * ★고치기 전에 있던 것 — 두 줄이 같은 칸을 두고 서로 어긋났다★
 *   ✎ 줄은 모달이 열리는 회의 `useState` 초기값 하나다(`WebhookCreateModal`) — 그 뒤
 *   무슨 일이 나도 ★한 글자도 바뀌지 않았다★. 그런데 고객이 ‹연결 인스턴스› 를
 *   자산군이 다른 계좌로 바꾸면 `webhookAssetSwitchPlan` 이 ★되살려 준 그 칸들★ 을
 *   비우고 ↺ 줄로 「종목 코드·1회 투입 사이즈 칸을 비웠습니다」 라고 말한다. 그래서
 *   화면에 ★↺「비웠습니다」 바로 아래 ✎「그대로 되살렸습니다」★ 가 함께 섰다 —
 *   같은 칸 이름을 적은 채로. 비운 쪽이 참이다.
 *
 * ★그래서 비워진 칸을 뺀 나머지로 ✎ 줄을 다시 짓는다★ 남은 것이 0곳이면
 *   `webhookCreateDraftRestoreNotice` 가 `null` 을 돌려주므로 그 줄은 ★0픽셀★ 이고,
 *   무엇이 비워졌는지는 ↺ 줄이 이미 말한다.
 *
 * ★되살리지 않은 둘(passphrase·사전 동의)은 0줄 건드리지 않는다★ 계좌를 바꾸는 것이
 *   그 둘을 비우지 않는다 — 애초에 되살린 적이 없다.
 */
export function webhookCreateDraftAfterAssetClear(
  d: WebhookCreateDraft,
  cleared: {
    clearSymbol?: boolean
    clearSymbolName?: boolean
    clearEntryValue?: boolean
    clearSizeValue?: boolean
  },
): WebhookCreateDraft {
  if (
    !cleared.clearSymbol && !cleared.clearSymbolName
    && !cleared.clearEntryValue && !cleared.clearSizeValue
  ) return d
  return {
    ...d,
    symbol: cleared.clearSymbol ? '' : d.symbol,
    symbolName: cleared.clearSymbolName ? '' : d.symbolName,
    entryValue: cleared.clearEntryValue ? '' : d.entryValue,
    sizeValue: cleared.clearSizeValue ? '' : d.sizeValue,
  }
}

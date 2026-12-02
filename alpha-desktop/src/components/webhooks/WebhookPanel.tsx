/**
 * WebhookPanel — Phase D2 오픈 트리거 웹훅 (목록 + 생성 모달)
 *
 * 회원이 트레이딩뷰 등 외부 시그널로 '사전 등록·동의한' 전략 설정을 트리거하는
 * 웹훅을 만들고 관리하는 화면. 데이터는 전부 백엔드 /api/webhooks 실응답.
 *
 * ⚠️ 컴플라이언스:
 *   - 웹훅은 방아쇠일 뿐 — 외부 신호가 종목·수량·가격을 바꿀 수 없다(서버가 본문 무시).
 *   - 실행은 기존 사전동의 ScheduledStrategy(시스템 트레이딩) 경로만. '자동매매' 표기 금지.
 *   - 수익보장 뉘앙스 금지 — 투자 판단·결과 책임은 투자자 본인.
 * §178 정직 원칙:
 *   - url_token 은 생성 응답에서 1회만 전체 노출(서버가 이후 마스킹) — UI 도 그대로 1회만 표시.
 *   - 오류는 서버 detail 그대로(레이트리밋 429 등), 가짜 데이터·낙관적 위장 없음.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  createWebhook, deleteWebhook, getAuthToken, listWebhooks, patchWebhook,
  patchWebhookPassphrase, webhookFireUrl,
  type WebhookCreateBody, type WebhookDto, type WebhookStrategyConfig,
} from '../../api/backend'
import { useAppStore } from '../../store/useAppStore'
import { activeAssetClassOf, type AssetClass, type TradingInstance } from '../../types'
import { toastError, toastSuccess, toastWarn } from '../Toast'
import { apiErrorText } from '../../lib/apiErrorText'
import { copyFailReason } from '../../lib/copyFailText'
import { marketAssetLabel } from '../../lib/assetClassLabel'
import { webhookInstancePickerView } from '../../lib/webhookInstancePicker'
import { webhookCreateBackdropKeepToast } from '../../lib/webhookCreateDiscard'
import {
  webhookCreateDraftAfterAssetClear, webhookCreateDraftOf, webhookCreateDraftRestore,
  webhookCreateDraftRestoreNotice, webhookCreateDraftUnmountAction,
  type WebhookCreateDraft,
} from '../../lib/webhookCreateDraft'
import { useWebhookCreateDraftStore } from '../../store/useWebhookCreateDraftStore'
import { webhookEntryValueError } from '../../lib/webhookEntryValue'
import { webhookSizeOptions, webhookSizeUnitLabel } from '../../lib/webhookSizeUnit'
import { webhookAssetSwitchPlan } from '../../lib/webhookAssetSwitch'
import { webhookSizeUnitSwitchPlan } from '../../lib/webhookSizeUnitSwitch'
import { webhookSizeHint } from '../../lib/webhookSizeHint'
//: ★서버가 422 로 거절할 사이즈를 누르기 전에 말한다★ 판정·문장은 예약매매 등록 폼과
//:   ★같은 한 벌★ 이다(`lib/webhookSizeFloor` 머리말 · 조각 ᵈʳᵛ-ʷʰᵏˢᶻᶠˡᵒᵒʳ).
import { webhookSizeFloorNote } from '../../lib/webhookSizeFloor'
import { webhookSymbolHint } from '../../lib/webhookSymbolHint'
import { webhookSymbolNameHint } from '../../lib/webhookSymbolNameHint'
import { webhookPriceHint } from '../../lib/webhookPriceHint'
import {
  webhookDcaDropGateApplies, webhookDcaDropGateNote, webhookDcaPlanNote,
  webhookDcaListGateApplies, webhookDcaListGateNote, webhookDcaListGateShort,
  webhookDcaListTotalApplies, webhookDcaListTotalNote, webhookDcaListTotalShort,
} from '../../lib/webhookDcaPlan'
import { liveOrderNotice } from '../../lib/liveOrderSupport'
import { deadInstanceNotice } from '../../lib/deadInstanceNotice'
import { webhookActiveCapBlocked, webhookActiveCapNote, webhookActiveCapShort } from '../../lib/webhookActiveCap'
import { webhookEntryLineNote, webhookEntryLineShort } from '../../lib/webhookEntryLine'
import { webhookLimitsNote, webhookLimitsNotice } from '../../lib/webhookLimitsNotice'
import {
  webhookDeleteWarnNote, webhookDeleteWarnShort, webhookDeleteWarnToastSuffix,
} from '../../lib/webhookDeleteWarn'
import {
  webhookDisableWarnStandingNote, webhookDisableWarnStandingShort,
  webhookDisableWarnTitle, webhookDisableWarnToastSuffix,
} from '../../lib/webhookDisableWarn'
import {
  webhookDeadInstanceLabel, webhookDeadInstanceNote, webhookDeadInstanceShort,
} from '../../lib/webhookDeadInstance'
import {
  DEAD_INSTANCE_MARK, webhookDeadBrokerNote, webhookDeadBrokerShort,
} from '../../lib/webhookDeadBroker'
import { webhookSizeLineNote, webhookSizeLineShort } from '../../lib/webhookSizeLine'
import {
  webhookPassphraseButtonLabel, webhookPassphraseButtonTitle, webhookPassphraseCanClear,
  webhookPassphraseClearWarn, webhookPassphraseError, webhookPassphraseFormNote,
  webhookPassphraseSavedToast, webhookPassphraseCreateWarn,
  WEBHOOK_PASSPHRASE_CREATE_LABEL,
} from '../../lib/webhookPassphraseEdit'
import {
  webhookFireBody, webhookFireBodyEscapeNote,
  webhookFireBodyEditPreview, webhookFireBodySlotsAfter, WEBHOOK_FIRE_BODY_EDIT_LABEL,
  WEBHOOK_FIRE_BODY_SAVED_LABEL,
  webhookSavedBodyPendingNote, webhookSavedBodyCloseLabel, webhookSavedBodyHiddenNote,
} from '../../lib/webhookFireBody'
import {
  webhookCreatedOnceWarn, webhookCreatedCopyPendingNote,
  webhookCreatedDoneLabel, webhookCreatedBodyLostNote,
} from '../../lib/webhookCreatedCopy'
// ★저장된 발화 본문의 자리는 패널 밖이다★ 창을 닫거나 다른 부가서비스로 갈아타면
// 패널이 언마운트되는데, 그때 들고 있던 본문이 통째로 사라지던 것을 막는다
// (조각 ᵈʳᵛ-ʷʰᵏˢᵛᵈʷⁱⁿ — 디스크에는 0바이트 · 세션이 끝나면 전부 버린다).
import { useWebhookSavedBodyStore } from '../../store/useWebhookSavedBodyStore'
import { useWebhookCreatedStore } from '../../store/useWebhookCreatedStore'
// ★문장·판정을 새로 짓지 않는다★ 예약매매 목록이 이미 쓰는 한 벌을 그대로 부른다
// (`ScheduledStrategyPanel.tsx:1534` 와 같은 함수) — 같은 사실을 두 화면이 다르게
// 말하지 않게 한다.
import { exitSavedCutText, exitSavedGateNote, exitSavedGateShort, exitSavedTpText } from '../../lib/exitGate'
import AutoHoldBadge from '../trading/AutoHoldBadge'

// ── 고지문 (상시 노출 — 하드코딩 기본, 서버 notice 는 생성 성공 화면에서 추가 표기) ──
const WEBHOOK_NOTICE =
  '웹훅은 회원 본인이 사전 등록·동의한 설정만 실행합니다. 외부 신호가 종목·수량을 바꿀 수 없습니다. '
  + '조건 도달 시 시스템 트레이딩으로 예약 실행되며, 투자 판단과 결과(수익·손실)의 책임은 투자자 본인에게 있습니다.'

// 헤더 부제 — 이 패널이 무엇을 하는지 한 줄로 말하는 유일한 자리다.
// `truncate` 인데 상자가 플로팅 창 폭을 따라간다(`ToolWindow.tsx:27` 최소 360px, 기본 900px).
// 창을 최소폭까지 줄이면 115%에서 '리거', 145%에서 '설정을 트리거' 가 잘려 나가는데
// `title` 이 없어 hover 로도 못 읽었다 — 문구를 한 벌로 두고 그대로 title 에 건다.
const WEBHOOK_SUBTITLE = "트레이딩뷰 등 외부 신호로 '사전 등록·동의한' 전략 설정을 트리거"

// 자산군 표기 — PC 한 벌(`lib/assetClassLabel`).
// ★여기 있던 표는 전략마켓 표를 그대로 베낀 것이었고 같은 칸이 틀려 있었다★
//   `futures: '해외선물'` — 이 코드베이스의 `futures` 는 코인 선물이다(백엔드
//   `unified_registry.py:94,310` 이 CCXT 거래소로 보낸다). 웹훅은 **계좌를 고르는**
//   자리라(:361) 이름이 틀리면 트리거를 엉뚱한 계좌에 건다.
//   빈 값에 `-` 를 적던 종전 동작은 `marketAssetLabel` 이 그대로 유지한다
//   (조건식 universe 값은 여기 안 오지만, 와도 지어내지 않고 그대로 적는다).
const assetLabel = marketAssetLabel

// 자산군별 허용 사이즈 단위 — 한 벌(`lib/webhookSizeUnit.webhookSizeOptions`).
// ★여기 있던 표를 그 파일로 옮겼다★ 단위 글자를 적는 `webhookSizeUnitLabel` 과,
//   계좌를 바꿀 때 사이즈 숫자의 뜻이 달라졌는지 보는 `webhookAssetSwitchPlan` 이
//   같은 표를 봐야 한다 — 두 벌로 두면 갈린다. 백엔드 가드(us_stock/spot/futures 는
//   KRW 금액 거절)와의 정합은 그대로다.
const sizeOptionsFor = webhookSizeOptions
//: 단위 글자는 한 벌(`lib/webhookSizeUnit`) — 종전엔 이 표가 자산군을 안 봐서
//: 해외주식 계좌의 **달러** 금액을 「USDT」라고 적었다.

// 실패 문구는 `lib/apiErrorText` 한 벌을 쓴다 (2026-09-02, 조각 ㋕ᶠ¹⁵).
// ★여기 있던 로컬 `errDetail` 은 사유를 못 뽑으면 `return raw` 로 apiFetch 원문
//   (`/api/webhooks → 422: [{…}]`)을 통째로 실었다★ 그래서 고객이 실제로 읽은 것은
//   내부 API 경로와 JSON 껍데기였다. `apiErrorText` 는 그 두 경우를 이미 다룬다 —
//   `detail` 이 문자열이 아닌 422 검증 배열도, `Not Found` 같은 평문 본문도.
// 접두사와 fallback 은 형제 화면들(`trading/ScheduledStrategyPanel`,
// `dashboard/TransferHistoryPanel`)이 쓰는 말 그대로다 — 새 문구를 만들지 않는다.

function fmtTime(iso: string | null): string {
  if (!iso) return '-'
  const d = new Date(iso)
  if (isNaN(d.getTime())) return iso
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

// ── 생성 모달 ────────────────────────────────────────────────────────────────
interface CreateModalProps {
  instances: TradingInstance[]
  /** 인스턴스 목록을 한 번이라도 받아 봤는가 — 「없습니다」와 「아직 못 읽었습니다」를 가른다. */
  instancesLoaded: boolean
  defaultInstanceId: string | null
  onClose: () => void
  onCreated: () => void   // 목록 리로드 (모달이 닫힐 때)
}

function WebhookCreateModal({ instances, instancesLoaded, defaultInstanceId, onClose, onCreated }: CreateModalProps) {
  // backendId 있는 인스턴스만 선택 가능 (웹훅은 백엔드 인스턴스에 연결됨)
  const usable = useMemo(() => instances.filter((i) => !!i.backendId), [instances])
  // 고를 것이 없을 때 **무슨 말을 할지**는 순수 함수가 정한다(조각 ㋿⁹⁵).
  const pickerView = webhookInstancePickerView({
    usableCount: usable.length,
    totalCount: instances.length,
    loaded: instancesLoaded,
  })
  const defaultInst = usable.find((i) => i.id === defaultInstanceId) ?? usable[0]

  /* ★적던 것을 언마운트로 버리지 않는다(조각 ᵈʳᵛ-ʷʰᵏᶜʳᵉᵈʳᶠᵗ)★ 이 모달을 그리는 주체는
     패널의 `createOpen` 이고 패널은 창 닫기·부가서비스 갈아타기·매매 탭↔플로팅
     오가기로 ★언마운트★ 된다 — 그때 아래 칸들이 토스트 한 글자 없이 비워졌고
     되찾을 자리는 0곳이었다(서버에는 아직 아무것도 없다). 초안은 ★모달이 열리는
     이 회에 한 번만★ 읽는다(`useState` 초기값) — 적는 중에 스토어가 끼어들지
     않는다. 무엇을 되살리고 무엇을 되살리지 않는지는 한 벌이 정한다
     (`lib/webhookCreateDraft` — passphrase·사전 동의는 ★되살리지 않는다★). */
  const [restored] = useState(() =>
    webhookCreateDraftRestore(
      useWebhookCreateDraftStore.getState().draft,
      usable.map((i) => i.id),
      // ★계좌를 고를 것이 0개였던 회에 적은 초안★ 은 폼이 세울 자산군이 그 회와 같을
      //   때만 되살린다(`lib/webhookCreateDraft` 머리주석 — ᵈʳᵛ-ʷʰᵏᶜʳᵉᵈʳⁿᵃᶜ).
      { formAssetClass: activeAssetClassOf(defaultInst) ?? 'stock' },
    ),
  )
  const draft = restored?.draft ?? null
  /* ★✎ 줄은 «지금 남아 있는 것» 을 센다(조각 ᵈʳᵛ-ʷʰᵏᶜʳᵉᵈʳˢʷ)★ 종전엔 열리는 회의
     초기값 하나라 그 뒤 ★한 글자도★ 바뀌지 않았다 — 고객이 자산군이 다른 계좌로
     바꿔 `webhookAssetSwitchPlan` 이 ★되살려 준 칸★ 을 비운 회에도 「그대로
     되살렸습니다」 가 그대로 서서, ↺「…칸을 비웠습니다」 바로 아래에서 ★같은 칸
     이름을 두고 서로 어긋났다★. 비워진 칸을 빼고 다시 센다(§178). */
  const [restoreDraft, setRestoreDraft] = useState<WebhookCreateDraft | null>(draft)
  const restoreNotice = restoreDraft ? webhookCreateDraftRestoreNotice(restoreDraft) : null

  /* ★`||` 다★ 계좌를 고를 것이 0개였던 회의 초안은 `instId` 가 ★빈 문자열★ 이므로
     `??` 로는 기본 계좌로 떨어지지 않는다 — 고른 계좌 0개인 폼이 선다(ᵈʳᵛ-ʷʰᵏᶜʳᵉᵈʳⁿᵃᶜ). */
  const [instId, setInstId] = useState<string>(draft?.instId || defaultInst?.id || '')
  const inst = usable.find((i) => i.id === instId)
  /* ★고른 계좌가 «백엔드에 붙을 수 없는 증권사» 면 만들기 전에 말한다 (조각 ᵈʳᵛ-ʷʰᵏᵈᵈⁱⁿˢᵗ)★
     위 `usable` 은 ★`backendId` 하나만★ 본다 — 유안타·KB·nxt·IBKR·Schwab·TD 계좌가
     그대로 고를 수 있는 것으로 선다. 그 계좌에 웹훅을 걸면 발화는 ★성공하고★
     (`register_scheduled_strategy` 는 broker 를 만들지 않는다) 엔진이 그 전략을 점검할 때
     `broker is None` 으로 떨어져 「증권사/거래소 연결이 없어 점검할 수 없습니다.」 만
     남긴다 — ★주문은 한 건도 안 나간다★(`deadInstanceNotice` 머리말의 실측).
     ★웹훅은 다른 폼보다 늦게 들킨다★ 예약매매는 등록한 그 자리에서 조건을 기다리지만,
     웹훅은 ★걸어 두고 자리를 뜨는 트리거★ 라 고객이 보는 것은 트레이딩뷰가 쏜 뒤
     「⚡ 발화 N회」 가 올라가는 것뿐이다(발화는 성공으로 세어진다) — 주문이 0건인 것을
     알 자리가 ★0곳★ 이었다.
     ★`webhookDeadInstance`(🏦 칸)와 다른 사실이다★ 저쪽은 ⟪계좌 행이 지워졌다⟫ 라
     발화 자체가 409 로 거절되지만, 여기는 ⟪행은 있고 어댑터가 없다⟫ 다.
     ★판정을 두 벌로 만들지 않는다★ 탭줄 ⛔ · 첫 화면 배너 · 예약매매 등록 폼
     (`ScheduledStrategyPanel`)·`StrategyForm`·`OrderPanel` 과 ★같은 한 벌★ 이다 —
     백엔드에 어댑터가 생겨 그 목록에서 빠지면 이 폼도 같이 열린다.
     모르는 broker_type 은 막지 않는다(§178). */
  const dead = deadInstanceNotice(inst)
  const assetClass: AssetClass = activeAssetClassOf(inst) ?? 'stock'
  const sizeOptions = sizeOptionsFor(assetClass)

  const [name, setName] = useState(draft?.name ?? '')
  const [symbol, setSymbol] = useState(draft?.symbol ?? '')
  const [symbolName, setSymbolName] = useState(draft?.symbolName ?? '')
  const [entryType, setEntryType] = useState<'market' | 'price_below' | 'price_above'>(draft?.entryType ?? 'market')
  const [entryValue, setEntryValue] = useState(draft?.entryValue ?? '')
  // ★단위는 «그 자산군이 고를 수 있는 것» 일 때만 되살린다★ 아니면 종전 기본값이다.
  const [sizeType, setSizeType] = useState<WebhookStrategyConfig['entry_size_type']>(() => {
    const d = draft?.sizeType as WebhookStrategyConfig['entry_size_type'] | undefined
    return d && sizeOptions.includes(d) ? d : sizeOptions[0]
  })
  const [sizeValue, setSizeValue] = useState(draft?.sizeValue ?? '')
  const [takeProfit, setTakeProfit] = useState(draft?.takeProfit ?? '5')
  const [stopLoss, setStopLoss] = useState(draft?.stopLoss ?? '7')
  // (선택) 차수 물타기 — DCA
  const [useDca, setUseDca] = useState(draft?.useDca ?? false)
  const [dcaTiers, setDcaTiers] = useState(draft?.dcaTiers ?? '3')
  const [dcaDrop, setDcaDrop] = useState(draft?.dcaDrop ?? '5')
  const [dcaMulti, setDcaMulti] = useState(draft?.dcaMulti ?? '1')
  /* ★물타기 두 줄은 «폼이 지금 들고 있는 값» 그대로 센다★ 판정·침묵 조건은
     `lib/webhookDcaPlan.ts` 한 벌(폰 `dcaPlan` 과 같은 규칙)이고, 여기서는 칸을
     넘겨 주기만 한다 — 화면이 제 표를 지으면 세 화면이 갈린다. */
  const dcaPlanArgs = {
    enabled: useDca,
    sizeType,
    sizeValue,
    tiers: dcaTiers,
    dropPct: dcaDrop,
    multiplier: dcaMulti,
    assetClass,
  }
  const dcaPlanNote = webhookDcaPlanNote(dcaPlanArgs)
  const dcaDropGate = webhookDcaDropGateApplies(dcaPlanArgs)
  /* ★서버가 어차피 422 로 거절하는 사이즈는 누르기 전에 말한다★ (조각 ᵈʳᵛ-ʷʰᵏˢᶻᶠˡᵒᵒʳ)
     종전 문은 `!(Number(sizeValue) > 0)` ★한 줄★ 이라 ⟪0 보다 크지만 발화 때 0주가
     되는 값⟫ 을 0회 셌다 — 국내 선물·옵션의 「0.5계약」(그 계좌의 ★유일한★ 단위다)과
     국내·해외주식의 ⟪‹가격이상› × 금액 사이즈 < 진입 가격⟫ 이 그것이다. 판정·문장은
     `lib/webhookSizeFloor` 한 벌(→ 예약매매 등록 폼과 같은 두 함수)이다. */
  const sizeFloorNote = webhookSizeFloorNote({
    sizeType, sizeValue, entryType, entryValue, assetClass,
  })
  // 보안/동의
  const [passphrase, setPassphrase] = useState('')
  const [consent, setConsent] = useState(false)

  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  /** 계좌를 바꿔 어떤 칸을 비웠는지 — 비운 것이 없으면 `null` 이라 아무것도 그리지 않는다. */
  const [switchNotice, setSwitchNotice] = useState<string | null>(null)
  /* ★언마운트되는 회에 ★한 번★ 적어 둔다(조각 ᵈʳᵛ-ʷʰᵏᶜʳᵉᵈʳᶠᵗ)★
     React 는 언마운트 까닭을 알려주지 않으므로 ★버리는 길을 고른 회★ 를 여기 플래그로
     센다 — [취소](고객이 ★고른★ 길) · 생성 성공(서버에 만들어졌다) · [완료] 다.
     그 셋이 아니면 ★고객이 닫으려 한 적 없는 길★ 이므로 적어 둔다. */
  const draftSnapRef = useRef<WebhookCreateDraft | null>(null)
  const keepDraftRef = useRef(true)
  draftSnapRef.current = webhookCreateDraftOf({
    instId, name, symbol, symbolName, entryType, entryValue, sizeType, sizeValue,
    takeProfit, stopLoss, useDca, dcaTiers, dcaDrop, dcaMulti, passphrase, consent,
    // 금액·종목 칸의 뜻이 매여 있는 자산군 — 되살릴지를 이것으로 가른다.
    assetClass,
  })
  /* ★빈 폼이 멀쩡한 초안을 지우지 않는다(조각 ᵈʳᵛ-ʷʰᵏᶜʳᵉᵈʳⁿᵃᶜ)★ 종전에는 플래그 하나만
     보고 `setDraft(지금 폼)` 을 불렀고, 되살리지 못한 회의 빈 폼이 `null` 이라 ★스토어의
     초안이 통째로 지워졌다★ — 고객은 아무것도 지우지 않았는데. 무엇을 할지는 한 벌이
     정한다(`lib/webhookCreateDraft.webhookCreateDraftUnmountAction`). */
  useEffect(() => () => {
    const store = useWebhookCreateDraftStore.getState()
    const action = webhookCreateDraftUnmountAction({
      discarded: !keepDraftRef.current,
      restored: restored !== null,
      snapshot: draftSnapRef.current,
    })
    if (action === 'write') store.setDraft(draftSnapRef.current)
    else if (action === 'clear') store.clearDraft()
    // 'keep-stored' — ★스토어를 건드리지 않는다★
  }, [restored])
  /* ★생성 성공 — url_token 은 이 화면에서 1회만 전체 표시된다★
     ★이 자리는 `useState` 가 아니다(조각 ᵈʳᵛ-ʷʰᵏᶜʳᵉᵃᵛ)★ 이 모달을 그리는 주체는
     패널의 `createOpen` 이고, 패널은 창 닫기·부가서비스 갈아타기·매매 탭↔플로팅
     오가기로 ★언마운트★ 된다 — 그때 `created` 가 함께 사라져 [완료] 를 한 번도
     누르지 않았는데 ★URL(토큰)과 메시지 본문이 둘 다 영영★ 없어졌다. 둘 다
     되찾을 자리가 0곳이다(목록은 토큰 전체를 주지 않고, 서버는 passphrase 를
     어떤 응답에도 담지 않는다). 그래서 `store/useWebhookCreatedStore` 로 옮겼다 —
     디스크에는 0바이트이고 로그아웃·앱 끄기에는 종전처럼 사라진다. */
  const reveal = useWebhookCreatedStore((s) => s.reveal)
  const setReveal = useWebhookCreatedStore((s) => s.setReveal)
  const markCopied = useWebhookCreatedStore((s) => s.markCopied)
  const clearReveal = useWebhookCreatedStore((s) => s.clearReveal)
  const created: WebhookDto | null = reveal?.webhook ?? null
  /* ★본문은 «적힌 그대로의 passphrase» 로만 지어진다★ 폼의 입력 칸은 언마운트로
     비므로 그걸 읽으면 다시 그린 화면의 본문이 `{"passphrase":""}` 가 된다. */
  const revealPassphrase = reveal?.passphrase ?? ''
  const copied = reveal?.urlCopied ?? false
  // 메시지 본문(passphrase JSON)은 URL 과 **따로** 복사한다 — 둘 다 맞아야 발화한다.
  const copiedBody = reveal?.bodyCopied ?? false

  // ★계좌를 바꾸면 «뜻이 달라진 칸» 도 비운다★ 종전에는 사이즈 **단위** 셀렉트만
  //   되돌리고 네 칸의 값은 그대로 남겼다 — 국내주식으로 「005930 / 70000 / 500000」 을
  //   적어 둔 뒤 해외주식 계좌로 바꾸면 라벨만 「(USD $)」 로 바뀌고 값은 원화 숫자
  //   그대로 등록됐다(서버는 그 어긋남을 안 본다 — `webhookAssetSwitch` 머리주석).
  //   placeholder 네 벌은 ★칸이 빈 회에만★ 보이므로 이 경로를 못 막는다.
  //   무엇을 비울지·무슨 말을 할지는 순수함수가 정한다(`lib/webhookAssetSwitch`).
  const changeInstance = (id: string) => {
    const next = usable.find((i) => i.id === id)
    const nextAc = activeAssetClassOf(next) ?? 'stock'
    const plan = webhookAssetSwitchPlan(assetClass, nextAc, {
      // ★고객이 고른 ‹단위› 를 같이 넘긴다(조각 ᵈʳᵛ-ʷʰᵏˢᶻᵏᵉᵖ)★ 그래야 ⑴ 새 자산군이
      //   그 단위를 고를 수 있는 회에 ★그대로 두고★ ⑵ 사이즈 숫자를 비울지를
      //   ★기본 단위★ 가 아니라 ★실제로 설 단위★ 로 잰다.
      symbol, symbolName, entryValue, sizeValue, sizeType,
    })
    setInstId(id)
    /* ★말없이 되돌리지 않는다★ 종전엔 `sizeOptionsFor(nextAc)[0]` 무조건이라, 같은
       자산군 계좌끼리 바꾸는 회(이 함수가 ★아무 말도 안 하는 회★)에도 ‹잔고 %› 가
       ‹원 (KRW)› 으로 돌아가고 적어 둔 숫자는 그대로 남았다 — 「잔고의 20%」 가
       「20원」 이 된 채 그대로 서버로 갔다(`entry_size_type: sizeType`). */
    setSizeType(plan.sizeType)
    if (plan.clearSymbol) setSymbol('')
    if (plan.clearSymbolName) setSymbolName('')
    if (plan.clearEntryValue) setEntryValue('')
    if (plan.clearSizeValue) setSizeValue('')
    // 비울 것이 0개인 회에는 `null` 이라 종전 안내도 함께 사라진다.
    setSwitchNotice(plan.notice)
    /* ★✎ 줄에서 비워진 칸을 뺀다(ᵈʳᵛ-ʷʰᵏᶜʳᵉᵈʳˢʷ)★ 비울 것이 0개인 회에는 같은 객체가
       돌아오므로 상태가 바뀌지 않는다(두 번 바꿔도 셈이 누적된다). */
    setRestoreDraft((d) => (d ? webhookCreateDraftAfterAssetClear(d, plan) : d))
  }

  /* ★‹단위› 를 손으로 바꾸는 회도 «뜻이 달라진 숫자» 를 비운다 (조각 ᵈʳᵛ-ʷʰᵏˢᶻᵘⁿˢʷ)★
     종전 배선은 `setSizeType(…)` ★한 줄★ 이라 적어 둔 숫자가 그대로 남았다 — 한
     자산군이 고를 수 있는 단위는 늘 ★금액 ↔ 잔고 %★ 두 쪽이므로(`webhookSizeOptions`)
     이 셀렉트를 움직이는 회는 ★언제나 숫자의 뜻이 바뀌는 회★ 다. 「원 500000」 이
     ★「잔고의 500,000%」★ 가 되고 「잔고 20%」 가 ★「20원」★ 이 된 채 그대로 서버로
     갔다(`validate` 는 `Number(sizeValue) > 0` 하나만 본다 · 서버에 상한 0건).
     무엇을 비울지·무슨 말을 할지는 순수함수가 정한다(`lib/webhookSizeUnitSwitch`). */
  const changeSizeType = (next: WebhookStrategyConfig['entry_size_type']) => {
    const plan = webhookSizeUnitSwitchPlan(sizeType, next, assetClass, sizeValue)
    setSizeType(next)
    if (plan.clearSizeValue) setSizeValue('')
    /* ★참인 줄을 지우지 않는다★ 비울 것이 0개인 회에는 `null` 인데, 그때 ↺ 자리에
       서 있는 것은 ★계좌를 바꿔 비웠다는 (여전히 참인) 줄★ 일 수 있다 — 그래서
       말할 것이 있는 회에만 갈아 끼운다. */
    if (plan.notice) setSwitchNotice(plan.notice)
    /* ★✎ 줄에서 비워진 칸을 뺀다★ 되살려 준 칸을 앱이 비운 회에 「그대로 되살렸다」
       고 말하지 않는다(조각 ᵈʳᵛ-ʷʰᵏᶜʳᵉᵈʳˢʷ 와 같은 한 벌). */
    setRestoreDraft((d) => (d ? webhookCreateDraftAfterAssetClear(d, plan) : d))
  }

  // 제출 가능 여부 검증 — 이유를 정직하게 표기
  const validate = (): string | null => {
    if (!name.trim()) return '웹훅 이름을 입력하세요.'
    if (!inst?.backendId) return '연결할 증권사/거래소 인스턴스를 선택하세요.'
    //: ★붙을 수 없는 증권사 계좌에는 웹훅을 만들지 않는다★ 만들면 발화는 성공으로
    //:   세어지고 주문만 0건이다 — 문장은 아래 ⛔ 상자와 ★같은 한 벌★ 이다.
    if (dead) return `${dead.mark} 이 계좌로는 주문이 나가지 않습니다 — ${dead.text}`
    if (!symbol.trim()) return '종목 코드를 입력하세요.'
    //: 진입 가격 사유는 한 벌(`lib/webhookEntryValue`) — 종전엔 이 줄이
    //: 「진입 가격 + 괄호 안 백엔드 칸 이름」 을 고객에게 그대로 보여줬다.
    const entryValueErr = webhookEntryValueError(entryType, entryValue)
    if (entryValueErr) return entryValueErr
    if (!(Number(sizeValue) > 0)) return '1회 투입(진입 사이즈)은 0보다 커야 합니다.'
    //: ★0 보다 커도 발화 때 0주가 되는 값★ 서버가 422 로 거절하는 그 둘을 같은
    //:   문장으로 막는다(위 `sizeFloorNote` 주석 · `lib/webhookSizeFloor`).
    if (sizeFloorNote) return sizeFloorNote
    if (!(Number(takeProfit) > 0)) return '익절(목표선) % 는 0보다 커야 합니다.'
    if (!(Number(stopLoss) > 0)) return '손절선 % 는 0보다 커야 합니다.'
    if (useDca) {
      const t = Number(dcaTiers)
      if (!(t >= 1 && t <= 10)) return 'DCA 차수는 1~10 사이여야 합니다.'
      if (!(Number(dcaDrop) >= 0 && Number(dcaDrop) <= 50)) return 'DCA 하락%는 0~50 사이여야 합니다.'
      if (!(Number(dcaMulti) >= 1 && Number(dcaMulti) <= 10)) return 'DCA 배수는 1~10 사이여야 합니다.'
    }
    // ★만들기도 고치기와 ★같은 한 벌★ 로 잰다★ 종전엔 이 줄이 「4자 이상」 만 보고
    //: 상한(서버 `max_length=200`)을 ★0회★ 셌다 — 칸의 `maxLength` 가 붙여넣기를
    //: 조용히 200자로 잘라 회원이 적은 것과 ★다른 값★ 이 저장됐고, 트레이딩뷰에는
    //: 원본을 붙여넣으므로 발화가 영원히 403 이었다(`lib/webhookPassphraseEdit`).
    if (passphrase) {
      const passErr = webhookPassphraseError(passphrase)
      if (passErr) return passErr
    }
    if (!consent) return '사전 동의 체크박스에 동의해야 웹훅을 만들 수 있습니다.'
    return null
  }

  const handleSubmit = async () => {
    const problem = validate()
    if (problem) { setError(problem); return }
    if (!inst?.backendId) return
    setSubmitting(true)
    setError('')
    try {
      const strategy_config: WebhookStrategyConfig = {
        asset_class: assetClass,
        symbol: symbol.trim(),
        symbol_name: symbolName.trim(),
        entry_condition_type: entryType,
        entry_value: entryType === 'market' ? 0 : Number(entryValue),
        entry_size_type: sizeType,
        entry_size_value: Number(sizeValue),
        take_profit_pct: Number(takeProfit),
        stop_loss_pct: Number(stopLoss),
        ...(useDca
          ? {
              dca_max_tiers: Math.round(Number(dcaTiers)),
              dca_drop_pct: Number(dcaDrop),
              dca_multiplier: Number(dcaMulti),
            }
          : {}),
      }
      const body: WebhookCreateBody = {
        name: name.trim(),
        instance_id: inst.backendId,
        strategy_config,
        ...(passphrase ? { passphrase } : {}),
      }
      const resp = await createWebhook(body)
      // → 1회 노출 화면으로 전환. ★[완료] 로만 끝난다★ — 이제 그 약속이 참이다
      //   (자리를 스토어로 옮겨 언마운트가 화면을 지우지 못한다).
      setReveal(resp, passphrase)
      // ★초안은 쓸 데가 없어졌다★ 서버에 만들어졌으므로 다시 적을 것이 0곳이다.
      keepDraftRef.current = false
      useWebhookCreateDraftStore.getState().clearDraft()
      toastSuccess(`웹훅 생성됨 — ${resp.name}`)
    } catch (e) {
      // 상자에 고정 제목이 없다 — 사유가 없을 때 무엇이 실패했는지는 접두사가 말한다
      setError(`등록 실패: ${apiErrorText(e, '잠시 후 다시 시도해주세요')}`)
    } finally {
      setSubmitting(false)
    }
  }

  const fullUrl = created ? webhookFireUrl(created.url_token) : ''

  // 트레이딩뷰 얼럿의 **메시지(Message) 본문**에 그대로 들어가야 하는 문자열.
  // ★비어 있으면 null 이다★ 화면에는 `설정한 값` 이라는 자리표시자를 띄우는데,
  //   그건 고객이 넣을 값이 아니다 — 그걸 복사시키면 붙여넣은 그대로 발화가
  //   막힌다(§178: 값이 없으면 되는 척하지 않는다). 그래서 복사 버튼도 안 낸다.
  // ★이어 붙이지 않는다★ 종전엔 `{"passphrase":"` + 값 + `"}` 라 값에 따옴표나
  //   역슬래시가 섞이면 JSON 이 깨진 문자열을 화면이 보여 주고 [복사] 버튼이
  //   클립보드에까지 담았다 — 그대로 붙여넣은 얼럿은 본문 파싱에서 거절되고(422)
  //   그 회에는 `fire_count` 가 늘지 않아 카드는 「발화 0회 · 활성」 으로 멀쩡했다.
  //   이제 `JSON.stringify` 한 벌이 짓는다(`lib/webhookFireBody`).
  const passphraseBody = created?.has_passphrase ? webhookFireBody(revealPassphrase) : null
  // 본문 글자가 적은 값과 달라 보이는 회에만 서는 한 줄 — 평상시 `null`(0픽셀).
  const passphraseEscapeNote = created?.has_passphrase ? webhookFireBodyEscapeNote(revealPassphrase) : null

  // ★다시 볼 수 없는 것은 ★둘★ 이다 — URL 과 (passphrase 를 건 회의) 메시지 본문★
  //   종전 맨 위 빨간 상자는 URL 하나만 셌고, 완료 버튼 글자는 「URL을 복사했습니다 —
  //   완료」 라 ★[복사] 를 한 번도 누르지 않은 회에도★ 똑같이 섰다. 본문을 복사하지
  //   않고 그 버튼을 누른 회원은 창을 닫는 순간 본문을 볼 자리가 0곳이 된다 —
  //   서버는 passphrase 를 어떤 응답에도 담지 않는다(`_to_dict` 는 `has_passphrase`
  //   불리언만). 본문이 틀린 발화는 403/422 로 거절되는데 그 분기가 `fire_count` ·
  //   `last_fired_at` 대입보다 앞이라 카드는 「⚡ 발화 0회 · 활성」 으로 멀쩡하다.
  //   글자·셈은 전부 순수함수 한 벌이 정한다(`lib/webhookCreatedCopy`).
  const createdCopyState = {
    hasPassphrase: !!created?.has_passphrase,
    bodyAvailable: passphraseBody !== null,
    urlCopied: copied,
    bodyCopied: copiedBody,
  }
  const createdPendingNote = webhookCreatedCopyPendingNote(createdCopyState)
  const createdBodyLostNote = webhookCreatedBodyLostNote(createdCopyState)

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(fullUrl)
      markCopied('url')
      toastSuccess('웹훅 URL이 클립보드에 복사되었습니다')
    } catch (e) {
      toastError(`복사 실패: ${copyFailReason(e)} — URL을 직접 드래그해 복사하세요`)
    }
  }

  const handleCopyBody = async () => {
    if (!passphraseBody) return
    try {
      await navigator.clipboard.writeText(passphraseBody)
      markCopied('body')
      toastSuccess('메시지 본문이 클립보드에 복사되었습니다')
    } catch (e) {
      toastError(`복사 실패: ${copyFailReason(e)} — 본문을 직접 드래그해 복사하세요`)
    }
  }

  // ── 생성 성공 화면 — URL 1회 노출 (배경 클릭으로 닫히지 않음: 분실 방지) ──
  if (created) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
        <div className="w-[520px] max-w-[94vw] max-h-[90vh] overflow-y-auto rounded-lg border border-alpha-500/40 bg-navy-900 shadow-xl p-4">
          <div className="text-xs font-bold text-alpha-400 mb-2">🔗 웹훅 생성 완료 — {created.name}</div>

          <div className="rounded-md border border-loss/40 bg-loss/10 px-2.5 py-2 mb-2">
            <p className="text-[0.6875rem] font-bold text-loss leading-relaxed">
              ⚠️ {webhookCreatedOnceWarn(createdCopyState)}
            </p>
            <p className="text-[0.625rem] text-slate-400 leading-relaxed mt-0.5">
              보안을 위해 토큰은 이 화면에서 1회만 전체가 표시되고, 이후 목록에서는 마스킹됩니다.
              분실 시 웹훅을 삭제하고 다시 만들어야 합니다.
            </p>
            {/* ★그 윗줄은 «토큰» 의 이야기다 — 본문에는 틀리다★ 본문을 놓친 회원이
                그 줄을 읽고 삭제하면 ⒜ 재등록으로 `url_token` 이 새로 발급돼 트레이딩뷰
                얼럿을 전부 고쳐야 하고 ⒝ 삭제해도 그 웹훅이 만든 전략은 그대로 돈다
                (`lib/webhookDeleteWarn`). 「🔒 passphrase 변경」 은 토큰을 그대로 둔 채
                새 본문을 세우므로 둘 다 겪을 필요가 없다. passphrase 를 걸고 본문이
                실제로 선 회에만 나고, 아니면 `null` 이라 ★0픽셀★ 이다. */}
            {createdBodyLostNote && (
              <p className="text-[0.625rem] text-sky-300 leading-relaxed mt-1 break-words">
                🔒 {createdBodyLostNote}
              </p>
            )}
          </div>

          <div className="flex items-stretch gap-1 mb-2">
            <div className="flex-1 min-w-0 bg-navy-950 border border-navy-600 rounded px-2 py-1.5 font-mono text-[0.625rem] text-alpha-200 break-all select-all">
              {fullUrl}
            </div>
            <button
              type="button"
              onClick={handleCopy}
              className={`shrink-0 px-3 rounded text-xxs font-bold transition-colors ${
                copied
                  ? 'bg-profit/20 border border-profit/40 text-profit'
                  : 'bg-alpha-500 hover:bg-alpha-600 text-white'
              }`}
            >
              {copied ? '복사됨 ✓' : '복사'}
            </button>
          </div>

          {/* 트레이딩뷰 연동 안내 */}
          <div className="rounded-md border border-navy-600 bg-navy-800/60 px-2.5 py-2 mb-2">
            <div className="text-[0.625rem] font-bold text-slate-300 mb-1">📺 트레이딩뷰 연동 방법</div>
            <ol className="text-[0.625rem] text-slate-400 leading-relaxed list-decimal list-inside space-y-0.5">
              <li>트레이딩뷰에서 얼럿(Alert)을 만들고 <b className="text-slate-300">알림(Notifications) 탭 → Webhook URL</b> 칸에 위 URL을 붙여넣으세요.</li>
              {created.has_passphrase ? (
                <li>
                  passphrase 를 설정했으므로 <b className="text-slate-300">메시지(Message) 본문</b>에 아래 JSON 을 넣어야 발화됩니다:
                  {/* ★넘침을 가로 스크롤로 덮지 않는다★ 종전 `overflow-x-auto` 는
                      passphrase 가 길면 JSON 의 뒤쪽(닫는 따옴표·중괄호까지)을
                      감췄다. 이 프로젝트의 스크롤바는 `index.css:96-99` 기준
                      높이 4px·navy-700 썸이라 navy-950 위에서 거의 안 보인다 —
                      즉 고객은 **뒤가 더 있다는 것조차** 모른 채 보이는 만큼만
                      옮겨 적고, 트레이딩뷰 얼럿이 조용히 인증에 막혔다.
                      줄을 접어(`whitespace-pre-wrap break-all`) 폭 안에 전부 넣는다. */}
                  <div className="mt-1 flex items-stretch gap-1">
                    <pre className="flex-1 min-w-0 bg-navy-950 border border-navy-600 rounded px-2 py-1 font-mono text-[0.625rem] text-alpha-200 whitespace-pre-wrap break-all select-all">{passphraseBody ?? `{"passphrase":"설정한 값"}`}</pre>
                    {/* ★URL 옆에만 있던 복사 버튼을 여기에도 둔다★ 발화에는 URL 과
                        이 본문이 **둘 다** 맞아야 하는데, 종전에는 본문만 손으로
                        옮겨 적어야 했다 — 따옴표·중괄호가 섞인 문자열이라 오타
                        한 글자면 그대로 인증 실패다. */}
                    {passphraseBody && (
                      <button
                        type="button"
                        onClick={handleCopyBody}
                        className={`shrink-0 self-start px-2 py-1 rounded text-[0.625rem] font-bold transition-colors ${
                          copiedBody
                            ? 'bg-profit/20 border border-profit/40 text-profit'
                            : 'bg-navy-700 hover:bg-navy-600 border border-navy-500 text-slate-200'
                        }`}
                      >
                        {copiedBody ? '복사됨 ✓' : '복사'}
                      </button>
                    )}
                  </div>
                  {/* ★이 본문은 일부러 내가 적은 값과 글자가 다르다★ 따옴표·역슬래시는
                      JSON 에서 역슬래시로 감싸야 한다 — 그걸 「화면이 잘못 적었다」고
                      읽고 손으로 고치면 그 순간 본문이 다시 깨진다. 말할 것이 없는
                      회엔 `null` 이라 이 줄은 0픽셀이다. */}
                  {passphraseEscapeNote && (
                    <div className="mt-1 text-[0.625rem] leading-relaxed text-warn break-words">
                      ⚠️ {passphraseEscapeNote}
                    </div>
                  )}
                </li>
              ) : (
                <li>passphrase 를 설정하지 않았으므로 메시지 본문은 비워 두어도 됩니다.</li>
              )}
              <li>외부 신호는 방아쇠일 뿐 — 본문에 다른 값(종목·수량·가격)을 넣어도 서버가 전부 무시하고, 위에서 등록한 설정만 실행됩니다.</li>
            </ol>
          </div>

          {/* 서버 notice (생성 응답 원문) */}
          {created.notice && (
            <p className="text-[0.5625rem] text-slate-500 leading-relaxed mb-2">ℹ️ {created.notice}</p>
          )}

          {/* ★닫기 전에 «아직 안 누른 것» 의 이름을 읽는다★ 남은 것이 없는 회에는
              `null` 이라 0픽셀이다(§178 — 이 앱이 아는 것은 [복사] 를 눌렀는지 하나다). */}
          {createdPendingNote && (
            <p className="text-[0.625rem] text-warn leading-relaxed mb-1 break-words">
              ⚠️ {createdPendingNote}
            </p>
          )}
          <button
            type="button"
            onClick={() => { keepDraftRef.current = false; clearReveal(); onCreated(); onClose() }}
            className={`w-full py-2 border text-sm font-bold rounded-lg transition-colors ${
              createdPendingNote
                ? 'bg-navy-800 hover:bg-navy-700 border-warn/40 text-warn'
                : 'bg-navy-800 hover:bg-navy-700 border-navy-600 text-slate-200'
            }`}
          >
            {webhookCreatedDoneLabel(createdCopyState)}
          </button>
        </div>
      </div>
    )
  }

  // ── 생성 폼 ──
  const inputCls = 'w-full bg-navy-800 border border-navy-600 rounded px-2 py-1 text-xs text-slate-200 placeholder:text-slate-600'
  const labelCls = 'text-[0.625rem] text-slate-400 mb-0.5'

  /* ★배경 한 번 클릭으로 적던 것을 통째로 버리지 않는다(조각 ᵈʳᵛ-ʷʰᵏᶜʳᵉᵈʳᵗ)★
     여기 칸들은 전부 이 모달의 `useState` 라 되찾을 자리가 0곳이다 — 서버에는
     아직 아무것도 만들어지지 않았으므로 「같은 값을 처음부터 다시 적는 것」 하나다.
     무엇을 적어 두었는지는 `lib/webhookCreateDiscard` 한 벌이 ★화면 라벨 그대로★
     세어 말한다(§178 — 조용히 아무 일도 안 하면 「클릭이 먹지 않는 창」 이 된다).
     ★[취소] 버튼은 0줄 건드리지 않는다★ — 그건 고객이 ★고른★ 길이다. */
  const handleBackdrop = () => {
    if (submitting) return
    const keep = webhookCreateBackdropKeepToast({
      name, symbol, symbolName, entryType, entryValue, sizeValue,
      takeProfit, stopLoss, useDca, dcaTiers, dcaDrop, dcaMulti, passphrase, consent,
    })
    if (keep) { toastWarn(keep); return }
    onClose()
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60"
      onClick={handleBackdrop}
    >
      <div
        className="w-[520px] max-w-[94vw] max-h-[90vh] overflow-y-auto rounded-lg border border-alpha-500/40 bg-navy-900 shadow-xl p-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="text-xs font-bold text-alpha-400 mb-1">🔗 새 웹훅 만들기</div>
        <p className="text-[0.625rem] text-slate-500 leading-relaxed mb-3">
          아래 설정이 그대로 저장되며, 외부 신호(트레이딩뷰 얼럿 등) 수신 시 이 설정만으로
          예약 전략이 등록됩니다. 외부 신호는 종목·수량·가격을 바꿀 수 없습니다.
        </p>

        {/* 이름 + 인스턴스 */}
        <div className="grid grid-cols-2 gap-2 mb-2">
          <div>
            <div className={labelCls}>웹훅 이름 *</div>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="예: TV 골든크로스 → 삼성전자" className={inputCls} maxLength={100} />
          </div>
          <div>
            <div className={labelCls}>연결 인스턴스 *</div>
            {pickerView.kind !== 'ready' ? (
              <div className={`text-[0.625rem] leading-relaxed pt-1 ${pickerView.kind === 'empty' ? 'text-warn' : 'text-slate-400'}`}>
                {pickerView.text}
              </div>
            ) : (
              <select value={instId} onChange={(e) => changeInstance(e.target.value)} className={inputCls}>
                {usable.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.brokerName} {i.accountNo ? `(${i.accountNo})` : ''} — {assetLabel(activeAssetClassOf(i))}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {/* ★계좌를 바꿔 비운 칸은 «비웠다»고 말한다 (§178)★ 조용히 지우면 고객은
            자기가 적은 값이 아직 있다고 믿고 [웹훅 만들기] 를 누른다 — 그러면
            「1회 투입(진입 사이즈)은 0보다 커야 합니다」 만 떠서 ★왜 비었는지★ 를
            끝까지 모른다. 색은 이 파일이 이미 쓰는 알림 색 한 벌이다(passphrase 뱃지). */}
        {switchNotice && (
          <div className="mb-2 px-2 py-1.5 rounded border border-sky-500/30 bg-sky-500/15 text-[0.625rem] leading-relaxed text-sky-300">
            ↺ {switchNotice}
          </div>
        )}

        {/* ★되살린 회에는 «되살렸다»고 말한다 (§178 · 조각 ᵈʳᵛ-ʷʰᵏᶜʳᵉᵈʳᶠᵗ)★ 조용히
            채워 넣으면 고객은 ★앞서 적은 값인지 앱이 미리 채운 기본값인지★ 를 구별할
            수 없다 — 금액 칸은 그 구별이 곧 주문 크기다. 되살리지 않은 둘
            (passphrase·사전 동의)이 있었으면 그 한 줄이 같이 말한다. 되살린 것이
            0곳인 회에는 `null` 이라 ★종전과 0픽셀 같다★. */}
        {restoreNotice && (
          <div className="mb-2 px-2 py-1.5 rounded border border-sky-500/30 bg-sky-500/15 text-[0.625rem] leading-relaxed text-sky-300">
            ✎ {restoreNotice}
          </div>
        )}

        {/* ★붙을 수 없는 증권사 계좌는 **만들기 전에** 말하고 만들지 못하게 한다 (§178)★
            아래 ⚠ 와 다른 사실이다 — 저쪽은 증권사가 ★붙고★ 조건 감시·시세가 실제로
            돌며 막히는 것이 주문 전송 하나지만, 여기는 broker 가 ★아예 안 붙어★ 점검
            자체를 못 한다. 그래서 저쪽은 [웹훅 만들기] 를 막지 않고 여기는 막는다.
            폭이 있으므로 표식만 두지 않고 사유 전문을 펼친다(마우스를 올려야만 보이면
            못 본다 · `deadInstanceNotice` 머리말 규약). 문구는 예약매매 등록 폼과
            ★같은 한 벌★ 이고, 마지막 한 줄만 ★이 화면에 실재하는 손잡이★ 를 가리킨다 —
            웹훅은 계좌를 탭줄이 아니라 ★이 창의 계좌 칸★ 에서 고른다(조각 ᵈʳᵛ-ⁿ 규약). */}
        {dead && (
          <div className="mb-2 px-2 py-1.5 rounded border border-loss/30 bg-loss/10 text-[0.625rem] leading-relaxed text-slate-300">
            <span className="text-loss font-bold">{dead.mark} 이 계좌로는 주문이 나가지 않습니다</span>
            <div className="mt-0.5">{dead.text}</div>
            <div className="mt-0.5 text-slate-400">
              웹훅을 만들어도 발화할 때 이 증권사로 주문이 나가지 않으므로 만들기를 막아 두었습니다 —
              위 계좌 칸에서 다른 계좌를 고르시면 그대로 만드실 수 있습니다.
            </div>
          </div>
        )}

        {/* ★실주문이 나가지 않는 자산군은 **만들기 전에** 말한다 (§178)★
            웹훅은 걸어 두고 자리를 뜨는 트리거다. 국내 선물·옵션 계좌에 연결하면
            신호가 와도 주문은 한 건도 나가지 않는데(어댑터
            `kis_derivatives_broker._LIVE_ORDER_ENABLED=False`), 이 화면은 그 사실을
            어디에서도 말하지 않았다 — 고객은 발화 횟수만 늘어나는 것을 보게 된다.
            문구는 백엔드 `LIVE_ORDER_UNSUPPORTED` 와 같은 한 벌이다. */}
        {liveOrderNotice(assetClass) && (
          <div className="mb-2 px-2 py-1.5 rounded border border-warn/40 bg-warn/10 text-[0.625rem] leading-relaxed text-warn">
            ⚠️ {liveOrderNotice(assetClass)}
            <div className="text-slate-400 mt-0.5">
              웹훅 등록·발화·조건 감시는 그대로 동작합니다. 실주문 전송만 아직 켜지지 않았습니다.
            </div>
          </div>
        )}

        {/* 종목 */}
        <div className="grid grid-cols-2 gap-2 mb-2">
          <div>
            <div className={labelCls}>종목 코드 * <span className="text-slate-600">({assetLabel(assetClass)})</span></div>
            <input value={symbol} onChange={(e) => setSymbol(e.target.value)} placeholder={webhookSymbolHint(assetClass)} className={inputCls} />
          </div>
          <div>
            <div className={labelCls}>종목명 (표시용, 선택)</div>
            <input value={symbolName} onChange={(e) => setSymbolName(e.target.value)} placeholder={webhookSymbolNameHint(assetClass)} className={inputCls} />
          </div>
        </div>

        {/* 진입 조건 */}
        <div className="grid grid-cols-2 gap-2 mb-2">
          <div>
            <div className={labelCls}>진입 조건 *</div>
            <select
              value={entryType}
              onChange={(e) => setEntryType(e.target.value as typeof entryType)}
              className={inputCls}
            >
              <option value="market">시장가 (발화 즉시 감시 진입)</option>
              <option value="price_below">지정가 이하 도달 시</option>
              <option value="price_above">지정가 이상 도달 시</option>
            </select>
          </div>
          {entryType !== 'market' && (
            <div>
              <div className={labelCls}>진입 가격 *</div>
              <input type="number" min="0" value={entryValue} onChange={(e) => setEntryValue(e.target.value)} placeholder={webhookPriceHint(assetClass)} className={inputCls} />
            </div>
          )}
        </div>

        {/* 투입 사이즈 */}
        <div className="grid grid-cols-2 gap-2 mb-2">
          <div>
            <div className={labelCls}>1회 투입 사이즈 *</div>
            <input type="number" min="0" value={sizeValue} onChange={(e) => setSizeValue(e.target.value)} placeholder={webhookSizeHint(sizeType, assetClass)} className={inputCls} />
          </div>
          <div>
            <div className={labelCls}>단위</div>
            <select
              value={sizeType}
              onChange={(e) => changeSizeType(e.target.value as WebhookStrategyConfig['entry_size_type'])}
              className={inputCls}
            >
              {sizeOptions.map((o) => <option key={o} value={o}>{webhookSizeUnitLabel(o, assetClass)}</option>)}
            </select>
          </div>
        </div>
        {/* ★등록은 되지만 발화해도 영영 0주인 사이즈를 ⟪누르기 전에⟫ 말한다★
            (조각 ᵈʳᵛ-ʷʰᵏˢᶻᶠˡᵒᵒʳ) 서버는 같은 값을 422 로 거절하는데(`webhooks.py`
            `_check_config_semantics`) 이 폼은 [웹훅 생성] 을 누른 뒤에야 그 말을
            옮겼다 — 웹훅은 걸어 두고 자리를 뜨는 트리거라 형제 폼보다 더 늦게 들킨다.
            상자 꼴·색은 바로 아래 물타기 두 줄과 ★같은 한 벌★ 이다. */}
        {sizeFloorNote && (
          <div className="mb-2 px-2 py-1.5 rounded border border-warn/40 bg-warn/10 text-[0.625rem] leading-relaxed text-warn break-words">
            ⚠️ {sizeFloorNote}
          </div>
        )}

        {/* 익절/손절 */}
        <div className="grid grid-cols-2 gap-2 mb-2">
          <div>
            <div className={labelCls}>익절 (목표선) % *</div>
            <input type="number" min="0" step="0.1" value={takeProfit} onChange={(e) => setTakeProfit(e.target.value)} className={inputCls} />
          </div>
          <div>
            <div className={labelCls}>손절선 % *</div>
            <input type="number" min="0" step="0.1" value={stopLoss} onChange={(e) => setStopLoss(e.target.value)} className={inputCls} />
          </div>
        </div>

        {/* (선택) DCA 차수 물타기 */}
        <label className="flex items-center gap-1.5 mb-1 cursor-pointer select-none">
          <input type="checkbox" checked={useDca} onChange={(e) => setUseDca(e.target.checked)} className="accent-alpha-500" />
          <span className="text-[0.625rem] text-slate-400">차수 물타기(DCA) 사용 — 선택</span>
        </label>
        {useDca && (
          <div className="grid grid-cols-3 gap-2 mb-2">
            <div>
              <div className={labelCls}>차수 (1~10)</div>
              <input type="number" min="1" max="10" value={dcaTiers} onChange={(e) => setDcaTiers(e.target.value)} className={inputCls} />
            </div>
            <div>
              <div className={labelCls}>하락 % (차수 간)</div>
              <input type="number" min="0" max="50" step="0.1" value={dcaDrop} onChange={(e) => setDcaDrop(e.target.value)} className={inputCls} />
            </div>
            <div>
              <div className={labelCls}>배수 (1~10)</div>
              <input type="number" min="1" max="10" step="0.1" value={dcaMulti} onChange={(e) => setDcaMulti(e.target.value)} className={inputCls} />
            </div>
          </div>
        )}
        {/* ★‹1회 투입 사이즈› 는 1차 투입금일 뿐이다★ 엔진은 차수마다 배수를 곱해
            **추가로** 매수하는데(`scheduled_strategy_engine.py` 물타기 갈래) 이 화면에는
            그 총액을 적는 자리가 0곳이었다 — 기본값 그대로 「1회 500,000원·3차·배수1」
            이면 실제로는 1,500,000원이다. 웹훅은 걸어 두고 자리를 뜨는 트리거라 고객은
            신호가 올 때 비로소 알게 된다. 예약매매 등록 폼(PC 예상필요금액 · 폰
            `dcaPlanNote`)은 이미 같은 자리에서 말하고 있었다 — 계산·침묵 조건은
            `lib/webhookDcaPlan.ts` 한 벌이다. */}
        {dcaPlanNote && (
          <div className="mb-2 px-2 py-1.5 rounded border border-warn/40 bg-warn/10 text-[0.625rem] leading-relaxed text-warn">
            ⚠️ {dcaPlanNote}
          </div>
        )}
        {/* ★총액 줄이 조용히 사라지면 '화면이 안 뜨네' 로 읽힌다★ 하락 %가 0 이면 엔진은
            2차 이후를 평가조차 하지 않는데(`:2981` 즉시 return) 이 폼의 `validate()` 는
            그 값을 허용한다(`>= 0`) — 3차로 적은 웹훅이 조용히 1차짜리가 됐다. */}
        {dcaDropGate && (
          <div className="mb-2 px-2 py-1.5 rounded border border-warn/40 bg-warn/10 text-[0.625rem] leading-relaxed text-warn">
            ⚠️ {webhookDcaDropGateNote(dcaTiers)}
          </div>
        )}

        {/* passphrase */}
        <div className="mb-2">
          <div className={labelCls}>{WEBHOOK_PASSPHRASE_CREATE_LABEL}</div>
          {/* ★`maxLength` 를 뗐다★ 종전엔 200자에서 붙여넣기가 ★조용히 잘려★ 회원이
              고른 것과 다른 값이 저장됐다 — 트레이딩뷰에는 원본을 붙여넣으므로 발화가
              매번 403 이고, 그 회에는 `fire_count`·`last_fired_at` 이 늘지 않아
              (403 분기가 두 대입보다 앞이다) 카드는 「⚡ 발화 0회 · 활성」 으로
              멀쩡해 보였다. 이제 ★고치기 행과 똑같이★ 값을 그대로 두고 사유를
              글자로 말한다(`webhookPassphraseError` — 서버와 같은 4~200). */}
          <input
            type="password"
            value={passphrase}
            onChange={(e) => setPassphrase(e.target.value)}
            placeholder="비워두면 URL 토큰만으로 발화"
            className={inputCls}
          />
          {/* ★가린 칸은 공백을 보여주지 않는다★ 말할 것이 없는 회에는 `null` 이라
              평상시 모달 세로는 0픽셀도 안 바뀐다(§178 · 판정은 순수 함수 한 벌). */}
          {webhookPassphraseCreateWarn(passphrase) && (
            <div className="mt-0.5 text-[0.625rem] leading-relaxed text-warn break-words">
              ⚠️ {webhookPassphraseCreateWarn(passphrase)}
            </div>
          )}
        </div>

        {/* ★사전 동의 — 미체크 시 생성 불가 */}
        <label className="flex items-start gap-1.5 rounded-md border border-warn/30 bg-warn/5 px-2.5 py-2 mb-2 cursor-pointer select-none">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="accent-alpha-500 mt-0.5" />
          <span className="text-[0.625rem] text-slate-300 leading-relaxed">
            위 설정 그대로 외부 신호 수신 시 예약 전략이 등록됨에 동의합니다.
            외부 신호는 종목·수량·가격을 바꿀 수 없으며, 실행은 사전 동의된 시스템 트레이딩 경로로만 이루어집니다.
          </span>
        </label>

        {/* 오류 — 서버 detail 그대로 정직 표기 */}
        {error && (
          <div className="mb-2 rounded-md border border-loss/40 bg-loss/10 px-2.5 py-1.5 text-[0.625rem] text-loss break-words">
            {error}
          </div>
        )}

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={submitting || !consent || usable.length === 0 || !!dead}
            onClick={handleSubmit}
            className="flex-1 py-2 bg-alpha-500 hover:bg-alpha-600 text-white text-sm font-bold rounded-lg transition-colors disabled:opacity-50"
            title={consent ? '웹훅을 생성합니다' : '사전 동의 체크 후 생성할 수 있습니다'}
          >
            {submitting ? '생성 중...' : '웹훅 만들기'}
          </button>
          <button
            type="button"
            disabled={submitting}
            // ★[취소] 는 고객이 ★고른★ 길이다★ 종전에도 적던 것을 버리는 길이었으므로
            //   초안도 남기지 않는다 — 다시 열면 ★빈 폼★ 이다(= 새로 적기).
            onClick={() => { keepDraftRef.current = false; onClose() }}
            className="flex-1 py-2 bg-navy-800 hover:bg-navy-700 border border-navy-600 text-slate-300 text-sm rounded-lg transition-colors disabled:opacity-50"
          >
            취소
          </button>
        </div>
      </div>
    </div>
  )
}

// ── 메인 패널 (목록) ─────────────────────────────────────────────────────────
export default function WebhookPanel() {
  const instances = useAppStore((s) => s.instances)
  const instancesLoaded = useAppStore((s) => s.instancesLoaded)
  const activeInstanceId = useAppStore((s) => s.activeInstanceId)
  const loggedIn = !!getAuthToken()

  const [items, setItems] = useState<WebhookDto[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  const [createOpen, setCreateOpen] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)   // 토글/삭제 진행 중인 행
  // ★passphrase 를 다시 정하는 행★ — 열린 행에만 입력 칸이 선다(평상시 0픽셀).
  const [passEditId, setPassEditId] = useState<number | null>(null)
  const [passInput, setPassInput] = useState('')
  // 발화 본문 [복사] 눌림 표시 — ★무엇이 클립보드에 들었는지★ 를 담는다(참·거짓이
  //   아니다). 종전은 불리언 하나여서, 저장된 본문 블록(카드 A)과 다른 카드의 고치기
  //   미리보기(카드 B)가 ★한 화면에 같이 설 수 있게 된 뒤★ 로는 B 의 [복사] 를 누르면
  //   ★누른 적 없는 A 의 버튼까지 「복사됨 ✓」★ 로 바뀐다 — 그걸 읽고 넘어간 회원의
  //   얼럿은 옛 본문 그대로라 발화마다 403 이다(§178 — 안 한 일을 했다고 말하지 않는다).
  //   문자열로 재면 ★그 문자열이 든 버튼만★ 「복사됨 ✓」 이고, 두 본문이 글자까지 같은
  //   회에 둘 다 서는 것은 ★사실★ 이다(클립보드에 그 문자열이 들어 있다).
  const [copiedFireBody, setCopiedFireBody] = useState<string | null>(null)
  // ★저장이 끝난 뒤에도 남는 새 발화 본문★ — 고치기 행은 저장에 성공하면 닫히고
  //   입력 칸이 비워지므로, 그 순간 미리보기가 사라져 ★본문을 볼 자리가 다시 0곳★
  //   이 됐다(passphrase 는 어떤 응답에도 없어 서버가 지어 줄 수도 없다). 저장된
  //   값의 본문을 [닫기] 를 누를 때까지 그 카드에 남긴다 — 생성 성공 화면이
  //   ★서버가 받은 뒤★ 본문을 띄우는 것과 같은 범위다. 글자는 `lib/webhookFireBody`.
  // ★자리는 카드마다 하나다 — 화면 전체에 한 칸이 아니다★ 종전은 슬롯 하나여서,
  //   웹훅 둘의 비밀을 ★차례로★ 바꾸면 B 를 저장하는 순간 A 의 본문이 그 자리에서
  //   밀려났고, B 에서 ‹없애기› 를 누르기만 해도 A 의 본문이 지워졌다. A 의 값은
  //   어떤 응답에도 없어 서버가 다시 지어 줄 수 없으므로 되찾는 길은 ★같은 값을
  //   처음부터 다시 적는 것★ 하나였고, 그 사이 A 의 얼럿은 발화마다 403 이면서
  //   카드는 「⚡ 발화 0회 · 활성」 으로 멀쩡해 보인다. 웹훅 id 로 갈라 담는다.
  // ★이 자리는 패널 밖에 있다(조각 ᵈʳᵛ-ʷʰᵏˢᵛᵈʷⁱⁿ)★ 종전은 여기 `useState` 였고,
  //   그래서 ★웹훅 창을 닫거나★ 다른 부가서비스로 갈아타거나 매매 화면 탭과 플로팅
  //   창을 오가면 — 전부 패널이 언마운트되는 길이다(`system/ToolWindowHost` 는
  //   `openTool` 이 null 이면 `return null`) — 들고 있던 본문이 ★한 글자도 묻지 않고★
  //   통째로 사라졌다. 바로 아래 블록 맨 윗줄이 「이 본문은 **[닫기] 뒤에는** 다시 볼
  //   수 없습니다」 라고 ★[닫기] 까지는 남는다고 약속하는데★ 그랬다. 되찾을 자리는
  //   0곳이다(passphrase 는 어떤 응답에도 없어 서버가 다시 지어 줄 수 없다) — 그 사이
  //   고객의 얼럿은 발화마다 403 인데 카드는 「⚡ 발화 0회 · 활성」 으로 멀쩡하다.
  //   ★비우는 길은 늘지 않았다★ 아래 셋([닫기]·저장 성공·‹없애기›)이 그대로 전부이고,
  //   스토어가 더하는 것은 ★세션이 끝나는 회★ 하나다. 디스크에는 0바이트다.
  /** 아직 [완료] 를 누르지 않은 1회 노출이 남아 있는가 — 있으면 모달을 다시 세운다. */
  const pendingReveal = useWebhookCreatedStore((s) => s.reveal)
  const savedBodies = useWebhookSavedBodyStore((s) => s.savedBodies)
  const setSavedBodies = useWebhookSavedBodyStore((s) => s.setSavedBodies)

  /**
   * ★그 카드의 자리만★ 채우거나(`v`) 비운다(`null`) — 다른 카드는 0건 건드린다.
   * 판정은 ★한 벌★ 이다(`lib/webhookFireBody` — 테스트가 실제로 돌려 센다).
   */
  const setSavedBodyFor = (
    id: number,
    v: { body: string; note: string | null } | null,
  ) => setSavedBodies((prev) => webhookFireBodySlotsAfter(prev, id, v))

  useEffect(() => {
    if (!loggedIn) { setLoading(false); setItems([]); return }
    let cancelled = false
    setLoading(true)
    setError('')
    listWebhooks()
      .then((rows) => { if (!cancelled) setItems(rows) })
      .catch((e) => {
        // 빈 상태 첫 줄이 이미 '웹훅 목록을 불러오지 못했습니다' 라 여기엔 **왜** 만 싣는다
        if (!cancelled) { setItems([]); setError(apiErrorText(e, '잠시 후 다시 시도해주세요')) }
      })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [loggedIn, reloadKey])

  const reload = () => setReloadKey((k) => k + 1)

  // `backendId` 가 채워진 계좌 수 — «하이드레이트 전» 과 «정말 지워졌다» 를 가르는 유일한
  // 단서다(§178 · 판정은 `lib/webhookDeadInstance`). 못 가르면 아무 말도 하지 않는다.
  const linkedCount = useMemo(
    () => instances.filter((i) => typeof i.backendId === 'number').length,
    [instances],
  )

  const deadInstanceInput = (backendInstanceId: number) => ({
    found: instances.some((i) => i.backendId === backendInstanceId),
    loaded: instancesLoaded,
    linkedCount,
  })

  /* ★이미 만들어진 웹훅도 «연결 계정의 증권사가 비붙는다» 는 사실을 말해야 한다 (조겁 ᵈʳᵛ-ʷʰᵏᵈᵇʳᵏ)★
     진전 조겁(`3fcdfedc6`)은 ⟪만드는 자리⟫ 하나만 닫았다 — 그 게이트 ★이전에★
     만들어진 웹훅 행은 그대로 남아 있고, 이 쪽 카드는 그것을 여느 웹훅과 똑같이 그렸다.
     ★바로 위 `deadInstanceInput`(🏦 칸)과 다른 사실이다★ 저켕은 ⟪계정 행이 지워졌다⟫
     라 발화 자체가 409 로 거절되지만, 여기는 ⟪행은 있고 어댑터가 없다⟫ 다 —
     발화는 ★성공하고★ `fire_count` 까지 올라가며 주번만 0건이다.
     표정·문장은 `lib/webhookDeadBroker` 한 벌(→ `deadInstanceNotice` → `brokerSupport`)이다. */
  const deadBrokerInst = (backendInstanceId: number) =>
    instances.find((i) => i.backendId === backendInstanceId) ?? null

  const instanceLabel = (backendInstanceId: number): string => {
    const inst = instances.find((i) => i.backendId === backendInstanceId)
    // ★DB 행 번호를 고객에게 보여주지 않는다★ 종전에는 못 찾으면 언제나
    //   `인스턴스 #12` 였는데, 그 숫자는 ⑴ 내부 값이고 ⑵ 「이 웹훅은 발화해도
    //   전략이 만들어지지 않는다」는 뜻이라는 말은 0글자였다. 목록을 믿을 수 있는
    //   회에만 그 사실을 적고, 그렇지 않으면 종전 글자 그대로 둔다.
    if (!inst) return webhookDeadInstanceLabel(deadInstanceInput(backendInstanceId))
      ?? `인스턴스 #${backendInstanceId}`
    return `${inst.brokerName}${inst.accountNo ? ` (${inst.accountNo})` : ''}`
  }

  const handleToggle = async (w: WebhookDto) => {
    setBusyId(w.id)
    try {
      const updated = await patchWebhook(w.id, !w.is_active)
      setItems((prev) => prev.map((x) => (x.id === w.id ? { ...x, ...updated } : x)))
      // ★비활성화는 «멈춤» 이 아니다★ 꺼지는 것은 이 URL 로 오는 **새 신호**뿐이고
      //   (`patch_webhook` 은 `is_active` 한 줄 · 전략을 건드리는 줄 0개), 이미
      //   만들어진 전략은 그대로 돈다 — 그 사실을 적는 꼬리를 붙인다. 서버가 센
      //   수를 못 읽은 회·0개인 회에는 빈 글자라 종전 문장 그대로다(§178 ·
      //   판정·낱말 출처는 `lib/webhookDisableWarn`).
      toastSuccess(
        `${w.name} — ${updated.is_active ? '활성화됨' : '비활성화됨 (발화 거절)'}`
        + webhookDisableWarnToastSuffix({
          isActive: updated.is_active,
          activeStrategyCount: updated.active_strategy_count,
        }),
      )
    } catch (e) {
      toastError(`상태 변경 실패: ${apiErrorText(e, '잠시 후 다시 시도해주세요')}`)
    } finally {
      setBusyId(null)
    }
  }

  // ★열린 고치기 행이 적는 중인 값의 발화 본문★ — 한 번에 한 행만 열리므로
  //   (`passEditId`) 값도 하나다. 서버가 거절할 값(4자 미만·200자 초과)에는
  //   `null` 이라 ★본문도 복사 버튼도 서지 않는다★(§178 — 저장되지 않을 본문을
  //   클립보드에 담지 않는다). 판정·문장은 `lib/webhookFireBody`.
  const passEditPreview = webhookFireBodyEditPreview(passInput)

  // ★고치기 행에서 새 발화 본문을 그대로 옮기는 자리★ 종전에는 본문을 보여 주는
  //   곳이 ★생성 1회★ 뿐이라, passphrase 를 바꾼 회원은 따옴표·역슬래시가 섞인
  //   본문을 손으로 지어야 했다 — 이어 붙이면 깨진 JSON 이고 발화는 422 다.
  const handleCopyEditBody = async (body: string) => {
    try {
      await navigator.clipboard.writeText(body)
      setCopiedFireBody(body)
      toastSuccess('새 메시지 본문이 클립보드에 복사되었습니다')
    } catch (e) {
      toastError(`복사 실패: ${copyFailReason(e)} — 본문을 직접 드래그해 복사하세요`)
    }
  }

  // ★URL 을 그대로 둔 채 방아쇠의 비밀만 다시 정한다★ 종전엔 passphrase 를 잊으면
  //   발화가 매번 403 이고(그 회에는 `fire_count` 가 늘지 않아 카드가 멀쩡해 보인다)
  //   고칠 길이 삭제·재등록 하나였다 — 재등록하면 `url_token` 이 새로 발급돼
  //   트레이딩뷰 얼럿을 전부 고쳐야 했다. 문장·판정은 `lib/webhookPassphraseEdit`.
  const handlePassphrase = async (w: WebhookDto, clear: boolean) => {
    if (!clear) {
      const err = webhookPassphraseError(passInput)
      if (err) { toastError(err); return }
    }
    setBusyId(w.id)
    try {
      const updated = await patchWebhookPassphrase(w.id, clear ? null : passInput)
      setItems((prev) => prev.map((x) => (x.id === w.id ? { ...x, ...updated } : x)))
      toastSuccess(webhookPassphraseSavedToast(w.name, { cleared: clear }))
      // ★행은 닫지만 본문은 남긴다★ 토스트는 「트레이딩뷰 얼럿 본문의 값을 새 값으로
      //   고치세요」 라고 말하는데, 종전에는 그 본문이 바로 이 줄에서 사라졌다.
      //   미리보기와 ★같은 한 벌★ 이 짓는다(두 벌로 갈리지 않는다). 없앤 회에는
      //   발화에 본문이 필요 없으므로 `null` 이라 0픽셀이다.
      const savedPreview = clear ? null : webhookFireBodyEditPreview(passInput)
      // ★그 카드의 자리만 바꾼다★ 종전은 슬롯 하나를 통째로 대입해 ⑴ 카드 B 를
      //   저장하면 카드 A 의 본문이 밀려났고 ⑵ 카드 B 의 ‹없애기› 는(이 회에
      //   `savedPreview` 가 `null` 이다) A 의 본문까지 지웠다. 없앤 카드는 발화에
      //   본문이 필요 없으므로 ★그 카드의 자리만★ 비운다.
      setSavedBodyFor(w.id, savedPreview)
      setPassEditId(null)
      setPassInput('')
    } catch (e) {
      toastError(`passphrase 변경 실패: ${apiErrorText(e, '잠시 후 다시 시도해주세요')}`)
    } finally {
      setBusyId(null)
    }
  }

  const handleDelete = async (w: WebhookDto) => {
    setBusyId(w.id)
    try {
      await deleteWebhook(w.id)
      // ★URL 무효화만 말하면 절반이다★ 이 웹훅이 만든 전략은 삭제와 무관하게 계속 돈다
      //   (엔진은 웹훅을 보지 않는다 — 판정·낱말 출처는 `lib/webhookDeleteWarn`).
      //   서버가 센 수를 못 읽은 회에는 꼬리가 빈 글자라 종전 문장 그대로다(§178).
      toastSuccess(
        `웹훅 삭제됨 — ${w.name} (해당 URL은 즉시 무효화`
        + `${webhookDeleteWarnToastSuffix({ activeStrategyCount: w.active_strategy_count })})`,
      )
      setConfirmDeleteId(null)
      reload()
    } catch (e) {
      toastError(`삭제 실패: ${apiErrorText(e, '잠시 후 다시 시도해주세요')}`)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="panel h-full overflow-hidden flex flex-col p-2 gap-1.5">
      {/* ── 헤더 ── */}
      <div className="flex items-center gap-2 shrink-0">
        <div className="leading-tight min-w-0">
          <div className="text-xs font-bold text-alpha-400">🔗 오픈 트리거 웹훅</div>
          {/* ㋿⁴⁰ 실측: 이 부제는 `px` 현행에서도 145% 에서 84.8% 만 보인다 — 오른쪽
              [+ 웹훅 만들기]가 `text-xxs`(이미 rem)라 배율에 커지며 밀기 때문이다.
              rem 을 주면 58.5% 로 준다. ★`title` 이 있어 hover 로 전문이 읽힌다★
              그래서 9px 고정 대신 13.05px 로 커지는 쪽을 택했다. 헤더 가로 넘침은
              96케이스(6×4배율×px/rem×상자 358/1264) 전부 0건이다. */}
          <div className="text-[0.5625rem] text-slate-500 truncate" title={WEBHOOK_SUBTITLE}>
            {WEBHOOK_SUBTITLE}
          </div>
        </div>
        <button
          type="button"
          disabled={!loggedIn}
          onClick={() => setCreateOpen(true)}
          className="ml-auto shrink-0 px-3 py-1.5 rounded-md bg-alpha-500 hover:bg-alpha-600 text-xxs font-bold text-white disabled:opacity-50 transition-colors"
          title={loggedIn ? '새 웹훅을 만듭니다' : '로그인 후 만들 수 있습니다'}
        >
          + 웹훅 만들기
        </button>
      </div>

      {/* ── 고지문 (상시 노출) ── */}
      <div className="shrink-0 rounded-md border border-warn/25 bg-warn/5 px-2.5 py-1.5">
        <p className="text-[0.5625rem] text-slate-400 leading-relaxed">⚠️ {WEBHOOK_NOTICE}</p>
        {/* ★제한 숫자는 서버가 보낸 것만 적는다★ 두 값 다 `.env` 로 바뀌고, 발화
            거절은 트레이딩뷰 쪽에서 일어나 고객 화면엔 아무것도 뜨지 않는다 —
            몇 초·몇 개인지 읽을 유일한 자리가 이 줄이다(§178 · 문장 출처는
            `lib/webhookLimitsNotice`. 못 읽은 회엔 종전 문장 그대로). */}
        <p
          className="text-[0.5625rem] text-slate-500 leading-relaxed mt-0.5"
          title={webhookLimitsNote(items) ?? undefined}
        >
          {webhookLimitsNotice(items)}
        </p>
      </div>

      {/* ── 트레이딩뷰 연동 안내 ── */}
      <div className="shrink-0 rounded-md border border-navy-600 bg-navy-800/60 px-2.5 py-1.5">
        <p className="text-[0.5625rem] text-slate-400 leading-relaxed">
          📺 <b className="text-slate-300">트레이딩뷰 연동:</b> 얼럿 만들기 → 알림(Notifications) 탭 →
          <b className="text-slate-300"> Webhook URL</b> 칸에 생성 시 복사한 URL을 붙여넣으세요.
          passphrase 를 설정한 웹훅은 메시지 본문에 <code className="font-mono text-alpha-200">{'{"passphrase":"내 암호"}'}</code> JSON 이 있어야 발화됩니다.
          본문의 다른 값(종목·수량·가격)은 서버가 전부 무시합니다.
        </p>
      </div>

      {/* ── 목록 본문 ── */}
      <div className="flex-1 overflow-y-auto min-h-0">
        {/* 미로그인 정직 안내 */}
        {!loggedIn && (
          <div className="min-h-full flex flex-col items-center justify-center gap-1.5 text-center py-10">
            <div className="text-3xl">🔒</div>
            <div className="text-xs font-semibold text-slate-300">로그인이 필요합니다</div>
            <div className="text-[0.625rem] text-slate-500">웹훅은 회원 본인 계정에만 등록·조회됩니다.</div>
          </div>
        )}

        {/* 로딩 스켈레톤 */}
        {loggedIn && loading && (
          <div className="flex flex-col gap-1.5">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="rounded-lg border border-navy-700 bg-navy-900/50 p-2.5 animate-pulse">
                <div className="h-3.5 w-1/3 bg-navy-700 rounded mb-1.5" />
                <div className="h-2.5 w-2/3 bg-navy-800 rounded" />
              </div>
            ))}
          </div>
        )}

        {/* 오류 — 정직 표기 */}
        {loggedIn && !loading && error && (
          <div className="min-h-full flex flex-col items-center justify-center gap-2 text-center py-10">
            <div className="text-2xl">⚠️</div>
            <div className="text-xs font-semibold text-loss">웹훅 목록을 불러오지 못했습니다</div>
            <div className="text-[0.625rem] text-slate-500 max-w-[80%] break-words">{error}</div>
            <button
              type="button"
              onClick={reload}
              className="mt-1 px-3 py-1 rounded bg-navy-800 border border-navy-600 text-xxs text-slate-300 hover:bg-navy-700"
            >
              다시 시도
            </button>
          </div>
        )}

        {/* 빈 상태 */}
        {loggedIn && !loading && !error && items.length === 0 && (
          <div className="min-h-full flex flex-col items-center justify-center gap-1.5 text-center py-10">
            <div className="text-3xl">🔗</div>
            <div className="text-xs font-semibold text-slate-300">아직 등록된 웹훅이 없습니다</div>
            <div className="text-[0.625rem] text-slate-500 max-w-[360px] leading-relaxed">
              [+ 웹훅 만들기]로 종목·투입·익절/손절 설정을 사전 등록하면 발화용 URL이 발급됩니다.
              트레이딩뷰 얼럿 등 외부 신호가 그 URL을 호출하면, 등록해 둔 설정 그대로 예약 전략이 만들어집니다.
            </div>
          </div>
        )}

        {/* 웹훅 행 목록 */}
        {loggedIn && !loading && !error && items.length > 0 && (
          <div className="flex flex-col gap-1.5">
            {items.map((w) => {
              const cfg = w.strategy_config || ({} as WebhookDto['strategy_config'])
              const busy = busyId === w.id
              // ★이 카드가 든 저장된 발화 본문★ — 없으면 `null` 이라 0픽셀이다.
              const saved = savedBodies[w.id] ?? null
              return (
                <div
                  key={w.id}
                  className={`rounded-lg border p-2.5 flex flex-col gap-1 transition-colors ${
                    w.is_active
                      ? 'border-navy-700 bg-navy-900/50'
                      : 'border-navy-800 bg-navy-900/25 opacity-70'
                  }`}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    {/* 이름은 고객이 짓는 값이라 상한이 `:334` 의 100자뿐인데, 이 줄의 형제
                        셋(passphrase 뱃지·활성 뱃지·토큰)은 전부 `shrink-0` 이라 배율을 올리면
                        이름칸만 좁아진다. 플로팅 창은 드래그로 360px 까지 줄어든다
                        (`system/ToolWindow.tsx:27`) — 거기서 `TV 골든크로스 → KODEX 코스닥150선물인버스`
                        같은 이름이 잘리는데, `title` 이 있어 hover 로 전문을 읽는다.
                        ★㋿⁴⁰ 이 그 맞바꿈을 실제로 쟀다 — 뱃지·토큰을 rem 으로 돌린 대가다★
                        상자 358(=플로팅 최소 360 − 창 테두리 2) · 96케이스 실측:
                        · 줄1 가로 넘침 **전 케이스 0건**(이름칸 `truncate` 가 전부 흡수한다).
                        · 대신 이름이 더 잘린다 — 145% 플레이스홀더 이름(`:339`)은 71.4% → 42.3%,
                          130% 는 85.9% → 65.2%. 100% 는 px/rem 이 완전히 동일(기존 고객 0픽셀 변화).
                        · 탭 모드(상자 1264 = 앱 최소폭 1280 − `TradingScreen:420` px-2)는
                          **어느 배율·어느 케이스도 이름 100% 표시**라 이 손해가 없다.
                        `title` 로 읽히는 칸이라 「9px 로 못 읽히는 뱃지」쪽을 고쳤다(㋿²²·㋿²²ʳ 과 같은 기준).
                        폭·`truncate`·`title` 은 안 건드렸다. */}
                    <span className="text-xs font-semibold text-slate-200 truncate" title={w.name}>{w.name}</span>
                    {w.has_passphrase && (
                      <span className="shrink-0 px-1 rounded-sm border border-sky-500/30 bg-sky-500/15 text-[0.5rem] font-bold text-sky-300" title="passphrase 설정됨 — 발화 본문에 동일 값 필요">
                        🔒 passphrase
                      </span>
                    )}
                    <span
                      className={`shrink-0 px-1 rounded-sm border text-[0.5rem] font-bold ${
                        w.is_active
                          ? 'border-profit/40 bg-profit/15 text-profit'
                          : 'border-navy-600 bg-navy-800 text-slate-500'
                      }`}
                    >
                      {w.is_active ? '활성' : '비활성'}
                    </span>
                    <span className="ml-auto shrink-0 font-mono text-[0.5625rem] text-slate-600" title="토큰은 생성 시 1회만 전체 노출 — 목록에서는 마스킹됩니다">
                      {w.url_token}
                    </span>
                  </div>

                  {/* ★㋿⁴⁰ 이 「rem 은 여기서 새 병을 만든다」로 닫았고, ㋿⁶¹ 이 그 회차가
                      같이 적어 둔 답대로 **구조를 고쳐서** 열었다★
                      옛 진단은 맞았다 — `flex-wrap` 이 있어도 📌 종목칸이 `shrink-0` 이라
                      자기 자연폭이 상자보다 넓어지면 줄을 바꿔도 안 들어간다. 그래서
                      📌 칸을 바로 위 🏦 칸이 이미 쓰는 한 벌(`truncate` + `title`)로 맞췄다.
                      `truncate` 의 `overflow:hidden` 이 flex `min-width:auto` 를 0 으로 풀어
                      줄바꿈이 제 일을 한다.
                      ㋿⁶¹ 실측(192케이스 = 상자 4 × 배율 4 × 글자 px/rem × 구조 전후 × 내용 3,
                      SANITY 폰트 192/192):
                      · **구조만 바꾼 것은 현행 px 글자에서 48/48 전 필드 0픽셀 동일** —
                        큰글씨를 안 켠 고객 화면은 한 픽셀도 안 변한다.
                      · 100% 에서 네 조합(px/rem × 구조 전후)이 소수점까지 전부 동일.
                      · 옛 결함 재현: rem + 옛 구조는 상자 358(플로팅 최소 360 − border)
                        145% 최악 내용에서 가로 **20.14px 넘침**. 구조를 고치면 **0/48**.
                      · 잘림은 그 한 자리뿐이고(플로팅최소 145% 최악, 종목명 93.7% 표시)
                        `title` 로 전문을 읽는다. 종목칸이 0px 로 찌부러진 케이스 **0/192**.
                      · 비용은 세로다 — 같은 자리에서 행이 5줄 134px → 6줄 187.6px.
                        탭 모드(1264·1904)는 전 배율 **1줄 · 종목명 100% 표시**다. */}
                  <div className="flex items-center gap-2 flex-wrap text-[0.625rem] text-slate-400">
                    <span className="truncate">🏦 {instanceLabel(w.instance_id)}</span>
                    <span
                      className="truncate"
                      title={`${String(cfg.symbol_name || cfg.symbol || '-')}${
                        cfg.symbol_name && cfg.symbol ? ` (${cfg.symbol})` : ''
                      }${cfg.asset_class ? ` · ${assetLabel(String(cfg.asset_class))}` : ''}`}
                    >
                      📌 {String(cfg.symbol_name || cfg.symbol || '-')}
                      {cfg.symbol_name && cfg.symbol ? ` (${cfg.symbol})` : ''}
                      {cfg.asset_class ? ` · ${assetLabel(String(cfg.asset_class))}` : ''}
                    </span>
                    {/* 이미 만들어 둔 웹훅도 같은 사실을 말해야 한다 — 만든 뒤에
                        자산군이 실주문 미지원임을 알 방법이 목록에 없었다. */}
                    {liveOrderNotice(String(cfg.asset_class || '')) && (
                      <span
                        className="shrink-0 text-warn"
                        title={liveOrderNotice(String(cfg.asset_class || '')) ?? ''}
                      >
                        ⚠️ 주문 미전송
                      </span>
                    )}
                    {/* ★만들기 폼의 **필수칸** 둘이 목록에서 0글자였다★ 익절·손절은
                        `useState('5')`·`useState('7')` 로 미리 채워져 있어 한 글자도
                        안 고치고 만든 웹훅에도 반드시 값이 있는데(`validate()` 가 둘 다
                        >0 을 요구한다), 카드에 ‹수정›이 0개라 저장된 뒤 그 숫자를 볼
                        화면이 어디에도 없었다. 백엔드는 이미 내려준다 — 둘 다
                        `STRATEGY_SETTING_FIELDS` 안이고 `webhooks.py:97` 이
                        `strategy_config` 를 통째로 돌려준다.
                        ★표기 한 벌은 예약매매 목록과 같은 함수다★ 보유선이 켜진 회에
                        엔진이 손절선을 **평가조차 하지 않는** 사실(`보유선 -N%` 로 갈아
                        찍기)·음수 부호 겹침(`SL --1.5%`)·서버가 안 내려준 값(`-?`)이
                        이미 그 안에서 처리된다. */}
                    <span className="shrink-0">
                      🎯 {exitSavedTpText({ takeProfitPct: cfg.take_profit_pct })}
                      {' / '}
                      {exitSavedCutText({ stopLossPct: cfg.stop_loss_pct, holdLinePct: cfg.hold_line_pct as number | null | undefined })}
                    </span>
                    <span className="shrink-0">⚡ 발화 {w.fire_count}회</span>
                    <span className="shrink-0">🕒 최근 발화 {fmtTime(w.last_fired_at)}</span>
                  </div>

                  {/* ★바로 위 두 숫자가 «얼어 있는» 또 한 까닭 — 연결 계좌가 지워진 웹훅★
                      계좌 삭제(`instances.py:delete_instance`)는 `WebhookTrigger` 를 ★0건★
                      보고, 발화는 `register_scheduled_strategy` 의 404(인스턴스 없음)를
                      409 로 바꿔 **매번** 거절한다. 거절된 회에는 `fire_count`·
                      `last_fired_at` 이 안 늘어 카드는 「⚡ 발화 0회」 로 얼어 있고
                      뱃지는 초록 「활성」 이다 — 트레이딩뷰 얼럿이 전부 버려지는데
                      읽을 자리가 0곳이었다. ★목록을 못 믿는 회(미조회·하이드레이트 전)에는
                      한 글자도 안 뜬다★(§178 · 판정·문장 출처는 `lib/webhookDeadInstance`). */}
                  {webhookDeadInstanceShort(deadInstanceInput(w.instance_id)) && (
                    <div
                      className="text-loss text-[0.625rem] leading-relaxed break-words"
                      title={webhookDeadInstanceNote(deadInstanceInput(w.instance_id)) ?? ''}
                    >
                      ⛔ {webhookDeadInstanceShort(deadInstanceInput(w.instance_id))}
                    </div>
                  )}

                  {/* ★바로 위 줄과 ★다른 사실★ — 계정은 ★있는데★ 그 증권사가 백엔드에 붙지 않는다
                      (조겁 ᵈʳᵛ-ʷʰᵏᵈᵇʳᵏ · 지전 `3fcdfedc6` 는 ⟪만드는 자리⟫ 하나만 닫았다).
                      위 줄은 발화가 409 로 거절되어 「⚡ 발화」가 ★얼어 있는★ 자리지만,
                      이 줄은 발화가 ★성공해서 숫자가 올라가는★ 자리다 — 주번만 0건이다.
                      둘은 ★같은 회에 서지 않는다★(이쪽은 계정을 찾은 회만, 위는 못 찾은 회만).
                      붙는 증권사·모르는 id 에는 `null` 이라 ★종전과 0픽셀 같다★(§178). */}
                  {webhookDeadBrokerShort(deadBrokerInst(w.instance_id)) && (
                    <div
                      className="text-loss text-[0.625rem] leading-relaxed break-words"
                      title={webhookDeadBrokerNote(deadBrokerInst(w.instance_id)) ?? ''}
                    >
                      {DEAD_INSTANCE_MARK} {webhookDeadBrokerShort(deadBrokerInst(w.instance_id))}
                    </div>
                  )}

                  {/* ★바로 위 두 숫자가 «얼어 있는» 까닭 — 상한에 닿은 웹훅은 조용히 죽는다★
                      발화 경로는 이 웹훅이 만든 전략 중 아직 살아있는 것이 서버 상한
                      (`WEBHOOK_MAX_ACTIVE_STRATEGIES`, 기본 3)에 닿으면 409 로 거절하고,
                      그 회에는 `fire_count` 도 `last_fired_at` 도 **바뀌지 않는다**
                      (`webhooks.py:fire_webhook` — 둘은 성공 발화에서만 갱신된다).
                      즉 「⚡ 발화 3회」 가 멀쩡히 서 있는 채로 트레이딩뷰 얼럿이 전부
                      거절되는데, 그 사실을 읽을 자리가 목록에 0곳이었다. 특히 지정가
                      웹훅은 가격에 닿기 전까지 `pending_entry` 로 서 있어 진입도 안 된
                      전략 셋만으로 영구히 막힌다. 패널 고지문은 「제한이 있다」고만
                      적고 **이 웹훅이 지금 걸렸는지**는 말하지 않았다.
                      숫자는 둘 다 서버가 센 값이고, 못 읽은 회에는 `null` 이라 줄이
                      서지 않는다 — 살아있는 전략이 0개인 카드도 침묵한다
                      (§178 · 판정·문장 출처는 `lib/webhookActiveCap`). */}
                  {webhookActiveCapShort({
                    activeStrategyCount: w.active_strategy_count,
                    maxActiveStrategies: w.max_active_strategies,
                  }) && (
                    <div
                      className={`text-[0.625rem] leading-relaxed break-words ${
                        webhookActiveCapBlocked({
                          activeStrategyCount: w.active_strategy_count,
                          maxActiveStrategies: w.max_active_strategies,
                        })
                          ? 'text-warn'
                          : 'text-slate-400'
                      }`}
                      title={webhookActiveCapNote({
                        activeStrategyCount: w.active_strategy_count,
                        maxActiveStrategies: w.max_active_strategies,
                      }) ?? ''}
                    >
                      {webhookActiveCapBlocked({
                        activeStrategyCount: w.active_strategy_count,
                        maxActiveStrategies: w.max_active_strategies,
                      })
                        ? '⚠️ '
                        : '🧯 '}
                      {webhookActiveCapShort({
                        activeStrategyCount: w.active_strategy_count,
                        maxActiveStrategies: w.max_active_strategies,
                      })}
                    </div>
                  )}

                  {/* ★「비활성」 뱃지와 위 줄이 서로 어긋나는 한 경우★ 꺼 둔 웹훅의
                      카드는 뱃지가 「비활성」 이고 행 전체가 흐려지는데(`opacity-70`),
                      바로 위 🧯 줄은 「활성 전략 N/3」 이라고 적는다 — 둘을 같이 읽고
                      「꺼졌으니 그 전략도 멎었다」로 가는 길이 열려 있었다. 꺼지는 것은
                      이 URL 로 오는 새 신호뿐이다(`webhooks.py:patch_webhook` 은
                      `is_active` 한 줄 · 전략을 건드리는 줄 0개 · 엔진은 웹훅을 보지
                      않는다). ★활성 카드와 전략 0개 카드는 0픽셀도 안 바뀐다★ —
                      꺼 둔 채 전략이 남은 행에만 선다(§178 · 판정·문장 출처는
                      `lib/webhookDisableWarn`). */}
                  {webhookDisableWarnStandingShort({
                    isActive: w.is_active,
                    activeStrategyCount: w.active_strategy_count,
                  }) && (
                    <div
                      className="text-warn text-[0.625rem] leading-relaxed break-words"
                      title={webhookDisableWarnStandingNote({
                        isActive: w.is_active,
                        activeStrategyCount: w.active_strategy_count,
                      }) ?? ''}
                    >
                      ⚠️ {webhookDisableWarnStandingShort({
                        isActive: w.is_active,
                        activeStrategyCount: w.active_strategy_count,
                      })}
                    </div>
                  )}

                  {/* ★위 줄의 숫자가 멀쩡해 보여도 안 도는 두 경우★ 둘 다 위 표기만으로는
                      읽을 수 없어서 바로 아래에 붙인다 — 예약매매 목록의
                      `ExitGateBadge`(`ScheduledStrategyPanel.tsx:235`)·`AutoHoldBadge` 와
                      **같은 한 벌**이다.
                      ⑴ 0·음수로 저장된 익절·손절 — 엔진의 `or 999` 로 그 조건이 영원히
                        평가되지 않는다(`SL -0%` 는 '본전에서 끊는다'가 아니다). PC 폼은
                        둘 다 >0 을 요구하지만 이 칸들은 화이트리스트 안이라 폼을 거치지
                        않고 만든 웹훅에는 0 이 들어갈 수 있다. 제대로 저장된 웹훅
                        (기본값 5·7)에는 ★한 글자도 안 뜬다★ — `null` 이다.
                        ★자동보유선이 켜진 회에는 ⟪목표⟫ 쪽을 말하지 않는다★ 그 전략은
                        정규 익절 분기에 한 번도 닿지 않아 「0보다 크게 다시 등록하라」가
                        거짓이 된다 — 아래 ⑵ 가 실제로 도는 것을 적는다. ★손절 쪽은
                        그대로 선다★ 그 가지 안의 급락 안전장치가 같은 값을 쓴다.
                      ⑵ 자동보유선이 켜진 회 — `TP +5%` 가 제대로 저장돼 있어도 엔진이
                        그 분기에서 매 폴링 `return` 하므로 정규 익절이 한 번도 평가되지
                        않는다(손절만 병행, `scheduled_strategy_engine.py:4655~4683`).
                        PC 웹훅 폼은 이 넷을 보내지 않아 평소엔 침묵하고, 구버전 응답
                        (`undefined`)도 침묵한다 — 안 쓰는 고객 화면은 0픽셀도 안 바뀐다. */}
                  {exitSavedGateShort({
                    takeProfitPct: cfg.take_profit_pct,
                    stopLossPct: cfg.stop_loss_pct,
                    holdLinePct: cfg.hold_line_pct as number | null | undefined,
                    autoHoldEnabled: cfg.auto_hold_enabled as boolean | null | undefined,
                  }) && (
                    <div
                      className="text-warn text-[0.625rem] leading-relaxed break-words"
                      title={exitSavedGateNote({
                        takeProfitPct: cfg.take_profit_pct,
                        stopLossPct: cfg.stop_loss_pct,
                        holdLinePct: cfg.hold_line_pct as number | null | undefined,
                        autoHoldEnabled: cfg.auto_hold_enabled as boolean | null | undefined,
                      }) ?? undefined}
                    >
                      ⚠️ {exitSavedGateShort({
                        takeProfitPct: cfg.take_profit_pct,
                        stopLossPct: cfg.stop_loss_pct,
                        holdLinePct: cfg.hold_line_pct as number | null | undefined,
                        autoHoldEnabled: cfg.auto_hold_enabled as boolean | null | undefined,
                      })}
                    </div>
                  )}
                  <AutoHoldBadge
                    s={{
                      auto_hold_enabled: cfg.auto_hold_enabled as boolean | null | undefined,
                      auto_hold_first_pct: cfg.auto_hold_first_pct as number | null | undefined,
                      auto_hold_step_pct: cfg.auto_hold_step_pct as number | null | undefined,
                      auto_hold_scale_pct: cfg.auto_hold_scale_pct as number | null | undefined,
                      auto_hold_level: cfg.auto_hold_level as number | null | undefined,
                    }}
                  />

                  {/* 만들기 모달이 말하는 것을 **만든 뒤에도** 볼 곳 — 하락 % 0 으로 저장된
                      웹훅은 차수를 몇으로 적어 뒀든 1차만 매수된다. 그 사실을 목록에서
                      읽을 자리가 0곳이었다(엔진 판정·문장 출처는 `lib/webhookDcaPlan`).
                      예약매매 목록과 같은 꼴이다 — 한 줄 요약 + 전문을 `title` 로
                      (`ScheduledStrategyPanel.tsx` 의 `dcaDropGateListShort` 자리). */}
                  {webhookDcaListGateApplies(cfg) && (
                    <div
                      className="text-warn text-[0.625rem] leading-relaxed break-words"
                      title={webhookDcaListGateNote(cfg.dca_max_tiers)}
                    >
                      ⚠️ {webhookDcaListGateShort(cfg.dca_max_tiers)}
                    </div>
                  )}

                  {/* ★언제 진입하는지★ — 「신호는 갔는데 왜 안 샀나」의 가장 흔한 까닭인데
                      저장된 뒤 그 조건을 볼 화면이 0곳이었다(카드에 ‹수정›이 0개다).
                      `price_below 70000` 으로 저장된 웹훅은 발화해도 전략이
                      `pending_entry` 로 서 있을 뿐이고, 매수는 엔진의
                      `_check_entry_condition`(`current_price <= v`)이 참이 된 폴링에서
                      일어난다. 조건 글자는 예약매매 목록·전략마켓과 **같은 한 벌**
                      (`scheduledEntryLabel`)이라 화면마다 다른 글자가 안 생긴다.
                      구버전 응답·값 없는 가격 조건·표에 없는 조건 이름에는 `null` 이라
                      줄이 서지 않는다(§178 — 판정·문장 출처는 `lib/webhookEntryLine`). */}
                  {webhookEntryLineShort(cfg) && (
                    <div
                      className="text-slate-400 text-[0.625rem] leading-relaxed break-words"
                      title={webhookEntryLineNote(cfg) ?? ''}
                    >
                      🚦 {webhookEntryLineShort(cfg)}
                    </div>
                  )}

                  {/* ★한 신호에 얼마가 들어가는지★ — 폼의 **필수칸**인데(`validate()` 가
                      0 보다 큰 값을 요구한다) 저장된 뒤 그 숫자를 볼 화면이 0곳이었다.
                      바로 아래 🪜 줄은 물타기가 **도는** 웹훅에만 서므로, 물타기를 안 쓴
                      웹훅(체크박스 기본값은 **끔**)의 카드는 나가는 돈이 0글자였다.
                      금액·수량·잔고 % 글자는 앱 공용 한 벌(`scheduledSizeText`)이고,
                      물타기가 도는 회에는 「1회」가 아니라 「1차」라고 적는다 —
                      그 회의 전부가 아니기 때문이다(판정·낱말 출처는 `lib/webhookSizeLine`).
                      서버가 안 내려준 값·0·음수에는 `null` 이라 줄이 서지 않는다(§178). */}
                  {webhookSizeLineShort(cfg) && (
                    <div
                      className="text-slate-400 text-[0.625rem] leading-relaxed break-words"
                      title={webhookSizeLineNote(cfg) ?? ''}
                    >
                      💵 {webhookSizeLineShort(cfg)}
                    </div>
                  )}

                  {/* 하락 %를 제대로 넣어 물타기가 **도는** 웹훅은 1회 투입의 몇 배를 쓴다.
                      그 총액을 적는 자리가 목록에 0곳이었다 — 모달에만 있었고, 카드에
                      ‹수정›이 0개라 저장된 뒤 그 숫자를 다시 보는 화면이 여기뿐이다.
                      문장·계산은 모달 한 벌(`webhookDcaPlanNote`)을 저장값으로 그대로
                      부른다. 게이트가 걸린 회(하락 % 0)에는 `null` 이라 위 줄과
                      같이 서지 않는다. 계약 수·잔고 % 계좌에서는 침묵한다(§178). */}
                  {webhookDcaListTotalApplies(cfg) && (
                    <div
                      className="text-slate-400 text-[0.625rem] leading-relaxed break-words"
                      title={webhookDcaListTotalNote(cfg) ?? ''}
                    >
                      🪜 {webhookDcaListTotalShort(cfg)}
                    </div>
                  )}

                  {/* ★삭제는 «멈춤» 이 아니다★ `DELETE /api/webhooks/{id}` 는 `WebhookTrigger`
                      행 하나만 지운다 — 발화로 만들어진 전략은 FK 가 아니라 note 의
                      `[webhook#N]` 마커로만 묶여 있고(`webhooks.py:_webhook_marker`),
                      엔진은 웹훅을 **한 번도 보지 않는다**(`scheduled_strategy_engine.py`
                      에서 `webhook` 은 주석 2줄 · 판정 0줄). 그래서 웹훅을 지워도
                      `pending_entry` 는 가격에 닿으면 매수되고 `entered` 는 익절·손절까지
                      간다. 그런데 이 흐름이 말한 것은 「이 웹훅 URL은 즉시 무효화됩니다」
                      뿐이라 ★남아서 도는 돈에 대해 0글자★ 였다.
                      ★삭제 확인을 누른 행에만 선다★ 평상시 카드 세로는 0픽셀도 안 바뀐다
                      (이 목록은 이미 빠듯하다). 살아있는 전략이 0개인 회 · 서버가 센 수를
                      못 읽은 회에는 `null` 이라 서지 않는다
                      (§178 — 판정·문장 출처는 `lib/webhookDeleteWarn`). */}
                  {confirmDeleteId === w.id
                    && webhookDeleteWarnShort({ activeStrategyCount: w.active_strategy_count }) && (
                    <div
                      className="text-warn text-[0.625rem] leading-relaxed break-words"
                      title={webhookDeleteWarnNote({ activeStrategyCount: w.active_strategy_count }) ?? ''}
                    >
                      ⚠️ {webhookDeleteWarnShort({ activeStrategyCount: w.active_strategy_count })}
                    </div>
                  )}

                  {/* ★passphrase 를 다시 정하는 칸★ 생성 때 받은 값은 어떤 응답에도
                      담기지 않는다(`_to_dict` 는 `has_passphrase` 불리언만) — 잊으면
                      발화가 매번 403 이고 그 회에는 `fire_count` 가 늘지 않아 카드는
                      「⚡ 발화 0회 · 활성」 으로 멀쩡해 보였다. 되찾을 길이 0개여서
                      삭제·재등록이 유일했고, 재등록하면 `url_token` 이 새로 발급돼
                      트레이딩뷰 얼럿을 전부 고쳐야 했다. ★열린 행에만 선다★ —
                      평상시 카드 세로는 0픽셀도 안 바뀐다(이 목록은 이미 빠듯하다).
                      글자·판정·길이 기준(서버와 같은 4~200)은 `lib/webhookPassphraseEdit`. */}
                  {passEditId === w.id && (
                    <div className="flex flex-col gap-1 rounded border border-navy-700 bg-navy-900/60 p-1.5">
                      {/* ★가려진 것일 뿐이라고 말한다★ 이 칸이 열리면 저장된 본문
                          블록이 가려진다(두 본문이 겹쳐 서면 어느 것이 지금 값인지
                          흐려진다). 종전에는 그 본문이 ★지워졌고★ 되찾을 자리가
                          0곳이었다 — 이제 남아 있으므로 ‹취소› 로 되돌아갈 수 있다는
                          것을 적는다. ★들고 있는 본문이 없는 회·이미 복사한 회에는
                          `null` 이라 0픽셀★ 이다(글자·판정은 `lib/webhookFireBody`). */}
                      {webhookSavedBodyHiddenNote({
                        hasSaved: saved !== null,
                        copied: saved !== null && copiedFireBody === saved.body,
                      }) && (
                        <div className="text-[0.625rem] leading-relaxed break-words text-warn">
                          ⚠️ {webhookSavedBodyHiddenNote({
                            hasSaved: saved !== null,
                            copied: saved !== null && copiedFireBody === saved.body,
                          })}
                        </div>
                      )}
                      <input
                        type="password"
                        value={passInput}
                        onChange={(e) => setPassInput(e.target.value)}
                        placeholder="새 passphrase (4~200자)"
                        autoComplete="new-password"
                        className="w-full rounded bg-navy-950 border border-navy-700 px-1.5 py-0.5 text-[0.625rem] text-slate-200 placeholder:text-slate-600"
                      />
                      {/* 고치기 칸도 ★같은 한 벌★ 로 공백·상한을 그 자리에서 말한다. */}
                      {webhookPassphraseCreateWarn(passInput) && (
                        <div className="text-[0.625rem] leading-relaxed break-words text-warn">
                          ⚠️ {webhookPassphraseCreateWarn(passInput)}
                        </div>
                      )}
                      {/* ★새 발화 본문을 ‹여기에서› 본다★ 종전에는 본문을 보여 주는
                          자리가 ★생성 성공 화면 1회★ 뿐이었다 — passphrase 를 ‹변경›
                          으로 다시 정한 회원은 새 본문을 어디에서도 못 봤다(값은
                          어떤 응답에도 없어 서버가 지어 줄 수도 없다). 따옴표·
                          역슬래시가 섞인 값에서 본문을 손으로 이어 붙이면 ★깨진
                          JSON★ 이고 발화는 본문 파싱에서 거절되며(422) 그 회에는
                          `fire_count` 가 늘지 않아 카드가 「⚡ 발화 0회 · 활성」 로
                          멀쩡해 보인다. 이제 생성 화면과 ★같은 한 벌★ 이 짓는다.
                          ★적는 중(1~3자)·200자 초과에는 `null` 이라 0픽셀★ 이고
                          행이 닫히면 당연히 0픽셀이다 — 카드 세로는 안 바뀐다. */}
                      {passEditPreview && (
                        <div className="flex flex-col gap-1">
                          <div className="text-[0.625rem] leading-relaxed break-words text-slate-400">
                            📺 {WEBHOOK_FIRE_BODY_EDIT_LABEL}
                          </div>
                          <div className="flex items-stretch gap-1">
                            <pre className="flex-1 min-w-0 rounded border border-navy-600 bg-navy-950 px-1.5 py-1 font-mono text-[0.625rem] text-alpha-200 whitespace-pre-wrap break-all select-all">{passEditPreview.body}</pre>
                            <button
                              type="button"
                              onClick={() => handleCopyEditBody(passEditPreview.body)}
                              className={`shrink-0 self-start whitespace-nowrap rounded px-2 py-1 text-[0.625rem] font-bold transition-colors ${
                                copiedFireBody === passEditPreview.body
                                  ? 'border border-profit/40 bg-profit/20 text-profit'
                                  : 'border border-navy-500 bg-navy-700 text-slate-200 hover:bg-navy-600'
                              }`}
                            >
                              {copiedFireBody === passEditPreview.body ? '복사됨 ✓' : '복사'}
                            </button>
                          </div>
                          {/* 본문 글자가 적은 값과 달라 보이는 회에만 서는 한 줄. */}
                          {passEditPreview.note && (
                            <div className="text-[0.625rem] leading-relaxed break-words text-warn">
                              ⚠️ {passEditPreview.note}
                            </div>
                          )}
                        </div>
                      )}
                      <div className="text-[0.625rem] leading-relaxed break-words text-slate-400">
                        {webhookPassphraseFormNote({ hasPassphrase: w.has_passphrase })}
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handlePassphrase(w, false)}
                          className="px-2 py-0.5 rounded bg-sky-500/20 border border-sky-500/40 text-[0.625rem] font-semibold text-sky-300 hover:bg-sky-500/30 disabled:opacity-50"
                        >
                          {busy ? '저장 중...' : '저장'}
                        </button>
                        {webhookPassphraseCanClear({ hasPassphrase: w.has_passphrase }) && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handlePassphrase(w, true)}
                            className="px-2 py-0.5 rounded bg-navy-800 border border-navy-600 text-[0.625rem] text-slate-400 hover:text-warn hover:border-warn/40 disabled:opacity-50"
                            title={webhookPassphraseClearWarn({ hasPassphrase: w.has_passphrase }) ?? ''}
                          >
                            없애기
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => { setPassEditId(null); setPassInput('') }}
                          className="ml-auto px-2 py-0.5 rounded bg-navy-800 border border-navy-600 text-[0.625rem] text-slate-400 hover:text-slate-200 disabled:opacity-50"
                        >
                          취소
                        </button>
                      </div>
                    </div>
                  )}

                  {/* ★저장이 끝난 뒤 본문을 볼 자리★ 고치기 행은 저장에 성공하면
                      닫히고 입력 칸이 비워진다 — 종전에는 그 순간 미리보기가 사라져
                      ★새 발화 본문을 볼 자리가 다시 0곳★ 이 됐다. 그런데 성공
                      토스트는 「트레이딩뷰 얼럿 본문의 값을 새 값으로 고치세요」 라고
                      말하고, 안내 한 줄도 「★저장 뒤★ … 아래 본문으로 바꿔야」 라고
                      적는다 — 하라고 시킨 다음 보여 주던 것을 치웠다. passphrase 는
                      어떤 응답에도 담기지 않으므로(`_to_dict` 는 `has_passphrase`
                      불리언만) 서버가 다시 지어 줄 수도 없고, 되찾는 길은 ★같은 값을
                      처음부터 다시 적는 것★ 하나다. 손으로 이어 붙이면 따옴표·
                      역슬래시가 든 값에서 깨진 JSON(422)이고, 그 회에는 `fire_count`
                      가 늘지 않아 카드는 「⚡ 발화 0회 · 활성」 으로 멀쩡해 보인다.
                      ★방금 저장한 그 카드에만 선다★ — 평상시·다른 카드 세로는
                      0픽셀도 안 바뀌고, 없앤 회에는 `null` 이라 서지 않는다
                      (글자·본문 출처는 `lib/webhookFireBody` — 미리보기와 같은 한 벌). */}
                  {saved && passEditId !== w.id && (
                    <div className="flex flex-col gap-1 rounded border border-sky-500/30 bg-navy-900/60 p-1.5">
                      <div className="text-[0.625rem] leading-relaxed break-words text-sky-300">
                        📺 {WEBHOOK_FIRE_BODY_SAVED_LABEL}
                      </div>
                      <div className="flex items-stretch gap-1">
                        <pre className="flex-1 min-w-0 rounded border border-navy-600 bg-navy-950 px-1.5 py-1 font-mono text-[0.625rem] text-alpha-200 whitespace-pre-wrap break-all select-all">{saved.body}</pre>
                        <button
                          type="button"
                          onClick={() => handleCopyEditBody(saved.body)}
                          className={`shrink-0 self-start whitespace-nowrap rounded px-2 py-1 text-[0.625rem] font-bold transition-colors ${
                            copiedFireBody === saved.body
                              ? 'border border-profit/40 bg-profit/20 text-profit'
                              : 'border border-navy-500 bg-navy-700 text-slate-200 hover:bg-navy-600'
                          }`}
                        >
                          {copiedFireBody === saved.body ? '복사됨 ✓' : '복사'}
                        </button>
                      </div>
                      {/* 본문 글자가 적은 값과 달라 보이는 회에만 서는 한 줄. */}
                      {saved.note && (
                        <div className="text-[0.625rem] leading-relaxed break-words text-warn">
                          ⚠️ {saved.note}
                        </div>
                      )}
                      {/* ★한 번 누르면 영구히 사라지는 자리가 그걸 묻는다★ 바로 위
                          안내가 스스로 「이 본문은 [닫기] 뒤에는 다시 볼 수 없습니다」
                          라고 말하는데, 종전 [닫기] 는 글자가 언제나 「닫기」 · 색도
                          중립 · 남은 것을 적는 줄 0개였다. ★같은 본문★ 을 주는 생성
                          성공 화면은 이미 묻는다(`webhookCreatedCopyPendingNote`).
                          게다가 ★여기는 더 나쁘다★ — 이 블록이 선 시점에 passphrase 는
                          이미 서버에 저장됐으므로 고객의 얼럿은 그 순간부터 옛 본문이고
                          발화마다 403 인데(거절 분기가 `fire_count` 대입보다 앞이라)
                          카드는 「⚡ 발화 0회 · 활성」 으로 멀쩡하다.
                          ★복사한 회에는 `null` 이라 0픽셀★ 이고 막지도 않는다
                          (§178 — `<pre>` 는 `select-all` 이라 드래그로 복사한 회도 있다). */}
                      {webhookSavedBodyPendingNote({ copied: copiedFireBody === saved.body }) && (
                        <div className="text-[0.625rem] leading-relaxed break-words text-warn">
                          ⚠️ {webhookSavedBodyPendingNote({ copied: copiedFireBody === saved.body })}
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => setSavedBodyFor(w.id, null)}
                        className={`w-full rounded border px-2 py-0.5 text-[0.625rem] font-semibold leading-relaxed break-words transition-colors ${
                          copiedFireBody === saved.body
                            ? 'border-navy-600 bg-navy-800 text-slate-400 hover:text-slate-200'
                            : 'border-warn/40 bg-navy-800 text-warn hover:bg-navy-700'
                        }`}
                      >
                        {webhookSavedBodyCloseLabel({ copied: copiedFireBody === saved.body })}
                      </button>
                    </div>
                  )}

                  {/* ★버튼은 줄을 바꿔도 되지만 글자는 쪼개지면 안 된다★
                      이 줄은 조각 ᵈʳᵛ-ʷʰᵏᵖᵃˢˢ 에서 칸이 셋으로 늘었고, 삭제 확인을
                      누르면 넷이 된다. 측정기(`_measure_whbtnrow.cjs`)로 재니
                      ★플로팅 최소(358) 130%·145% 에서 삭제 확인 중 네 버튼이 전부★
                      자연폭보다 좁아져 「삭제 / 확인」 처럼 두 줄로 접혔다
                      (145%: 필요 380.31 > 가능 302). `flex-wrap` 으로 줄을 바꾸고
                      버튼마다 `shrink-0 whitespace-nowrap` 을 걸어 글자를 지킨다 —
                      100% 네 폭·여섯 상태 전부 ★0픽셀 동일★ 이다(측정). */}
                  <div className="flex flex-wrap items-center gap-1.5 gap-y-1">
                    {/* ★누르기 전에 읽는 자리는 이 버튼의 `title` 하나다★ 삭제는
                        ‹삭제 → 삭제 확인› 두 번이라 그 사이에 경고가 서지만,
                        비활성화는 확인 없이 **한 번**이다. 살아있는 전략이 1개 이상인
                        회에만 「새 신호만 거절됩니다 · 전략 N개는 그 뒤에도 …」 로
                        바뀌고, 못 읽은 회·0개인 회·켜는 방향에는 종전 글자 그대로다. */}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleToggle(w)}
                      className={`shrink-0 whitespace-nowrap px-2 py-0.5 rounded border text-[0.625rem] font-semibold transition-colors disabled:opacity-50 ${
                        w.is_active
                          ? 'bg-navy-800 border-navy-600 text-slate-400 hover:text-warn hover:border-warn/40'
                          : 'bg-profit/15 border-profit/40 text-profit hover:bg-profit/25'
                      }`}
                      title={webhookDisableWarnTitle({
                        isActive: w.is_active,
                        activeStrategyCount: w.active_strategy_count,
                      })}
                    >
                      {busy ? '처리 중...' : w.is_active ? '비활성화' : '활성화'}
                    </button>
                    {/* ★토큰을 지키면서 비밀만 바꾸는 유일한 자리★ 글자는 걸려 있는
                        회(「변경」)·없는 회(「걸기」)·못 읽은 회(중립)로 갈린다. */}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        // ★저장된 본문을 ‹여기에서› 지우지 않는다★ 종전 이 자리는
                        // `setSavedBodyFor(w.id, null)` 을 ★무조건★ 불렀다 — 즉 아직
                        // [복사] 를 누르지 않은 본문이 선 카드에서 이 버튼을 ★한 번
                        // 누르기만 해도★ 그 본문이 영구히 사라졌고, 곧바로 ‹취소› 로
                        // 닫아도 되찾을 자리가 0곳이었다(서버는 passphrase 를 돌려주지
                        // 않는다 — `_to_dict` 는 `has_passphrase` 불리언만). 그 사이
                        // 고객의 얼럿은 옛 본문 그대로라 발화마다 403 인데, 거절 분기가
                        // `fire_count`·`last_fired_at` 대입보다 앞이라 카드는 「⚡ 발화
                        // 0회 · 활성」 으로 멀쩡해 보인다. 바로 옆 [닫기] 는 이 사실을
                        // 이미 묻는데(`webhookSavedBodyPendingNote`) 이 길은 0글자였다.
                        // ★이제 열린 동안만 가린다★ 두 본문(미리보기·저장된 본문)이 한
                        // 카드에 겹쳐 서면 어느 것이 지금 값인지 흐려지므로 렌더에서
                        // `passEditId !== w.id` 로 가리고, 열린 칸이 ★가려진 것일 뿐★
                        // 이라는 사실과 되돌리는 길을 한 줄로 적는다
                        // (`webhookSavedBodyHiddenNote` — 복사한 회에는 0픽셀).
                        setPassEditId(passEditId === w.id ? null : w.id)
                        setPassInput('')
                      }}
                      className="shrink-0 whitespace-nowrap px-2 py-0.5 rounded bg-navy-800 border border-navy-600 text-[0.625rem] text-slate-400 hover:text-sky-300 hover:border-sky-500/40 disabled:opacity-50"
                      title={webhookPassphraseButtonTitle({ hasPassphrase: w.has_passphrase })}
                    >
                      {webhookPassphraseButtonLabel({ hasPassphrase: w.has_passphrase })}
                    </button>
                    <div className="ml-auto shrink-0 flex items-center gap-1">
                      {confirmDeleteId === w.id ? (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleDelete(w)}
                            className="shrink-0 whitespace-nowrap px-2 py-0.5 rounded bg-loss/20 border border-loss/40 text-[0.625rem] font-semibold text-loss hover:bg-loss/30 disabled:opacity-50"
                          >
                            {busy ? '삭제 중...' : '삭제 확인'}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setConfirmDeleteId(null)}
                            className="shrink-0 whitespace-nowrap px-2 py-0.5 rounded bg-navy-800 border border-navy-600 text-[0.625rem] text-slate-400 hover:text-slate-200"
                          >
                            취소
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(w.id)}
                          className="shrink-0 whitespace-nowrap px-2 py-0.5 rounded bg-navy-800 border border-navy-600 text-[0.625rem] text-slate-500 hover:text-loss hover:border-loss/40"
                          title="삭제하면 이 웹훅 URL은 즉시 무효화됩니다"
                        >
                          삭제
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* ── 생성 모달 ── */}
      {/* ★`createOpen` 하나로는 못 연다(조각 ᵈʳᵛ-ʷʰᵏᶜʳᵉᵃᵛ)★ 패널이 언마운트되면
          `createOpen` 도 false 로 돌아간다 — 그래서 창을 닫았다 다시 열면 아직
          [완료] 를 누르지 않은 1회 노출 화면이 ★서지 않았다★. 스토어에 노출이
          남아 있는 회에는 ★그 화면부터★ 다시 세운다(모달은 `reveal` 이 있으면
          폼보다 앞에서 성공 화면을 `return` 한다). */}
      {(createOpen || pendingReveal) && (
        <WebhookCreateModal
          instances={instances}
          instancesLoaded={instancesLoaded}
          defaultInstanceId={activeInstanceId}
          onClose={() => setCreateOpen(false)}
          onCreated={reload}
        />
      )}
    </div>
  )
}

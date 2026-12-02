/**
 * StrategyForm — 전략매매(구 알파 '환경설정') 공용 폼
 *
 * 2026-07 재구성(회장님 지시): 레이아웃을 구 알파시스템 PC 폼(file_117/file_116)에 맞춰
 *   컴팩트 단일열 + '상세설정' 펼침 구조로 정돈. 색/브랜드는 핀큐AI 유지(크림슨 alpha-*).
 *   ⚠️ 로직/배선은 기존과 동일 — createScheduled(사전동의 예약매매) 필드 매핑 그대로 보존.
 *
 * 매핑(구 환경설정 → ScheduledStrategy 엔진):
 *   하락폭→dca_drop_pct · 배수→dca_multiplier · 회차→dca_max_tiers
 *   목표선→take_profit · 보유선→hold_line · 손절→stop_loss · 절반매도→half_sell
 *   분할매수/매도→split_buy/sell_count·interval
 * 자본시장법: 동의는 매일 1회 DailyLaunchModal 로 일원화(폼 내 개별 사전동의 제거).
 *   자동매매 아님 — 사용자 버튼 + 사전동의로만 등록.
 *
 * mode:
 *   'modal'  — 팝업 안(등록 후 onDone()으로 모달 닫기).
 *   'inline' — 주문 패널 전략매매 탭(등록 후 폼 유지).
 */
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { useAppStore } from '../../store/useAppStore'
import { useEnvSettingsStore } from '../../store/useEnvSettingsStore'
import { createScheduled, emitStrategyRefresh, fetchMyLicense, fetchVenuesMeta, getAuthToken, scheduledPriceText, type ScheduledStrategyCreateBody, type BacktestSimRequest, type VenueHoursRowDto } from '../../api/backend'
import { strategyDailyOrderLimitNote, strategyOrderLimitNote } from '../../lib/strategyOrderLimitNote'
import { strategyDepositNote } from '../../lib/strategyDepositNote'
import { consentSignature, getDailyConsent } from '../../lib/consent'
import {
  SCHEDULED_VENUE_DEFAULT,
  scheduledVenueChoiceLabel,
  scheduledVenueFormChoices,
  scheduledVenueFormValue,
  scheduledSplitBuySessionNote,
  scheduledVenueTodayNote,
  type ScheduledVenueFormChoice,
} from '../../lib/scheduledVenue'
import { autoHoldFirstFloorNote, autoHoldFloorPct } from '../../lib/autoHoldNote'
import { leverageEntryNote } from '../../lib/leverageEntryNote'
import { nxtVenueNote } from '../../lib/nxtVenueNote'
import { nxtVenueLabel } from '../../lib/nxtVenueLabel'
import { trailingTemplateCloneShort } from '../../lib/trailingGate'
import { closeTimeTemplateCloneShort } from '../../lib/closeTimeClone'
import { marketExitTemplateClone, marketExitFieldNote, MARKET_EXIT_CLONE_FALLBACK, MARKET_EXIT_FORM_CHOICES } from '../../lib/marketExitClone'
import { strategyFormCloseTimeNote } from '../../lib/strategyFormCloseTimeNote'
import { listConditions, scanCondition, type ConditionDto } from '../condition/conditionApi'
import {
  finqConditionSymbolCheckBlock,
  finqConditionCheckGate,
  FINQ_CONDITION_LOGIN_NOTE,
  finqConditionRequestFailNote,
  finqConditionSymbolScopeNote,
  finqConditionSymbolVerdict,
  type FinqSymbolVerdict,
} from '../../lib/finqConditionSymbolCheck'
import {
  finqConditionAssetBlockNote,
  finqConditionEntryAvailable,
  finqConditionEntryOptionLabel,
  finqConditionPreviewBlockNote,
} from '../../lib/finqConditionEntryScope'
import {
  FINQ_CONDITION_RETRY_LABEL,
  finqConditionRetryReset,
  finqConditionRetryShown,
} from '../../lib/finqConditionListRetry'
import { backtestPreviewBlockNote } from '../../lib/backtestPreviewScope'
import { backtestExchange } from '../../lib/backtestExchange'
import { scheduledFormLiveOrderBlockedNotice, strategyCreatedText } from '../../lib/liveOrderBlockedNotice'
import { marketplaceSizePrefill, sizeTypeForAsset, strategyFormSizeValue } from '../../lib/marketplaceSizePrefill'
import { strategyFormAssetSwitchPlan } from '../../lib/strategyFormAssetSwitch'
import { strategySubmitGate } from '../../lib/strategySubmitGate'
import { deadInstanceNotice } from '../../lib/deadInstanceNotice'
import { deadInstanceRegisterBlock } from '../../lib/deadInstanceRegisterBlock'
import { strategyPreviewGate } from '../../lib/strategyPreviewGate'
import { strategySubmitFailNote } from '../../lib/strategySubmitFail'
import { registerTargetView } from '../../lib/registerTargetView'
import { brokerAssetClass, type AssetClass } from '../../types'
import { computeDcaPreview, dcaTiersExecutable, dcaTiersUnderCap } from '../../lib/dcaPreview'
import {
  DCA_CAP_PREFILL_NOTE, DCA_CONTRACT_AMOUNT_NOTE, dcaAmountApplies, dcaAmountText, dcaDropGateNote,
  dcaCapLimitNote, dcaCapPrefillApplies, dcaCapUnit, dcaPriceUnit, dcaQtyText, dcaSizeUnit,
} from '../../lib/dcaPreviewText'
import { envSentHalfSellPct } from '../../lib/envHalfSellEntry'
import { envHoldQtyFractionNotes } from '../../lib/envHoldQtyFractionNote'
import { formHalfSellQtyFloorNotes } from '../../lib/formHalfSellQtyFloor'
import { FORM_AUTO_HOLD_DEFAULTS, FORM_SAVE_RECURSIVE_MAX, FORM_SIM_DEFAULT_EXIT, autoHoldSentPct, autoHoldSentScalePct, formHoldSummaryLabel, formSaveNormalizeNotes, formSentExpiresInDays, formSentRecursiveMaxCycles, formSentSplitCount, formServerRejectNotes, formSimApproxNotes, scheduledAutoHoldMinOrderNote, scheduledExitMinOrderNote, scheduledHalfSellMinOrderNote, splitBoldParts, splitIntervalSentSec } from '../../lib/scheduledEntry'
import { toastSuccess, toastError, toastInfo } from '../Toast'
import BacktestPreviewModal from './BacktestPreviewModal'

// 폼 자산군(7종) → 백테스트 엔진 자산군(stock|crypto|futures) 매핑.
// 백엔드 _VALID_ASSET_CLASSES = {stock, crypto, futures} 에 맞춰 보수적으로 좁힌다.
function backtestAssetClass(ac: AssetClass): 'stock' | 'crypto' | 'futures' {
  if (ac === 'crypto' || ac === 'spot') return 'crypto'
  if (ac === 'futures' || ac === 'kr_futures' || ac === 'kr_options') return 'futures'
  return 'stock' // stock, us_stock
}

// 물음표 도움말 — hover 시 설명
// ★export — 모의투자 전략매매 폼(PaperStrategyForm.tsx)이 같은 레이아웃을 쓴다★
//   (2026-11-02) 실자금 제출 경로(아래 handleSave·payload)는 이 export 로 한 글자도
//   안 바뀐다 — 그대로 내부에서 쓰던 함수를 밖에서도 쓸 수 있게 열었을 뿐이다.
export function Help({ text }: { text: string }) {
  return (
    <span
      title={text}
      className="ml-1 inline-flex w-3.5 h-3.5 rounded-full bg-navy-700 text-slate-300 text-[0.5625rem] font-bold items-center justify-center cursor-help align-middle"
    >?</span>
  )
}

// 라벨(고정폭) + 컨트롤(오른쪽) 한 행 — 구 알파 폼 정렬 재현.
// 컨트롤이 패널 폭을 넘치면 잘리지 않고 다음 줄로 줄바꿈(flex-wrap)한다 — 좁은/큰 화면
// 어디서도 메뉴가 화면 밖으로 벗어나지 않도록.
// ★행이 240px 이하로 좁아지면 라벨을 위로 올린다(`.finq-row-cq`/`.finq-row`, index.css)★
// 그 아래에서는 라벨 열이 행 폭의 45% 를 먹어 컨트롤이 눌려 잘렸다(조각 ㋸⁗³ᵉ 실측).
// 컨테이너는 이 행 하나로 가둔다 — 폼 바깥 레이아웃에 영향을 주지 않는다.
// ★`fill` — 라벨이 위로 올라간 회에 컨트롤칸이 ⟪행 폭⟫ 을 받게 한다(2026-10-14 실측)★
// 그 회의 `.finq-row` 는 `flex-direction:column` 이고 `items-start` 라, 컨트롤칸의
// 가로(= 교차축)는 ★stretch 가 아니라 shrink-to-fit★ 이다 ⟹ 안의 `<select>` 가
// `flex-1 min-w-0` 이어도 줄지 않고 ⟪가장 긴 선택지의 max-content⟫ 로 벌어져
// **행 밖으로 삐져나간다**(`_measure_mktexitsel.cjs`: 260px열·100% 에서 209 vs 202 ·
// 220px열·145% 에서 292 vs 142 — 150px 초과). `w-full` 은 ⟪세로로 쌓인 회⟫ 에서만
// 듣는다 — 가로로 선 회(모달 등)에서는 `flex-1` 의 `flex-basis:0%` 가 주축 크기를
// 정하므로 `width` 가 ★무시되어 한 픽셀도 바뀌지 않는다★.
export function Row({ label, help, children, fill }: { label: string; help?: string; children: React.ReactNode; fill?: boolean }) {
  return (
    <div className="finq-row-cq">
      <div className="finq-row flex items-start gap-2 min-h-[30px]">
        <label className="w-[4.25rem] shrink-0 text-xxs text-slate-400 leading-tight pt-1.5">
          {label}{help && <Help text={help} />}
        </label>
        <div className={`flex-1 min-w-0 flex flex-wrap items-center gap-1.5 py-0.5${fill ? ' w-full' : ''}`}>{children}</div>
      </div>
    </div>
  )
}

export const inputCls =
  'min-w-0 bg-navy-800 border border-navy-600 rounded-md px-2 py-1 text-xs font-mono text-slate-100 focus:outline-none focus:border-alpha-500'
export const selCls =
  'min-w-0 bg-navy-800 border border-navy-600 rounded-md px-2 py-1 text-xs text-slate-100 focus:outline-none focus:border-alpha-500'

// 자산군별 금액 사이즈 단위 (백엔드 정합: stock/crypto=krw, us_stock/spot/futures=usdt)
// ★규칙은 `marketplaceSizePrefill.sizeTypeForAsset` 한 곳에만 둔다★ 마켓 프리필이
// 템플릿 자산군으로 같은 판정을 하는데, 두 벌이면 자산군이 늘 때 조용히 갈린다.
function sizeTypeFor(ac: AssetClass): 'krw' | 'usdt' | 'shares' {
  return sizeTypeForAsset(ac)
}

export interface StrategyFormProps {
  mode: 'modal' | 'inline'
  onDone?: () => void   // 등록 완료(또는 취소) 시 호출 — 모달 모드에서 닫기용
}

export default function StrategyForm({ mode, onDone }: StrategyFormProps) {
  // `instancesLoaded` — 목록을 한 번이라도 받아 봤는지. 못 읽은 것을 '없다' 고 말하지
  // 않으려면 이 값이 있어야 한다(조각 ㋿⁹⁸).
  // ★선택자로 읽는다 — 통째로 읽으면 호가 한 틱마다 이 패널이 통째로 다시 그려진다★
  //   (2026-09-05 조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶‴ˣ¹⁗⁗⁗ᵃ‴) `useAppStore()` 는 선택자가 없어 스토어의
  //   **아무 값이나** 바뀌면 깨어난다. 실시간 호가는 `setOrderBook`(`useBackendWS.ts:228` ·
  //   `useBridgeWS.ts:125`)으로 매 푸시마다 들어오고, 그 두 훅은 `TradingScreen.tsx:114·116`
  //   에서 `mainTab` 과 무관하게 돌아간다 — 전략 탭에 머무는 동안에도 틱은 계속 들어온다.
  //   이 폼은 `orderBook` 을 한 번도 안 읽는다 — 호가 틱의 깨움은 헛것이었다.
  //   실측: 호가 100 틱에 통째 **100 회** → 선택자 **0 회**.
  //   ★시세 틱의 깨움은 그대로다★ `selectedStock` 은 이 폼이 진입가 프리필에 실제로 쓰는
  //   값이라 선택자로도 시세 100 틱에 **100 회**다 — 줄었다고 말하지 않는다(§178).
  const selectedStock         = useAppStore((s) => s.selectedStock)
  const instances             = useAppStore((s) => s.instances)
  const instancesLoaded       = useAppStore((s) => s.instancesLoaded)
  const activeInstanceId      = useAppStore((s) => s.activeInstanceId)
  const strategyEntryPrice    = useAppStore((s) => s.strategyEntryPrice)
  // ★예수금 넷 — 「이 계좌로 이 전략이 다 안 들어간다」 를 등록 전에 말하려고 읽는다★
  //   (조각 `ᵈʳᵛ-ˢᵗʳᵈᵉᵖ`) 주문 패널 기준 상자가 보는 **그 값 그대로**다 —
  //   새 조회를 0회 더하지 않는다(브리지 `/balance` 가 이미 스토어에 채워 둔 값).
  //   선택자로 읽는 까닭은 위와 같다 — 통째로 읽으면 호가 틱마다 폼이 다시 그려진다.
  const deposit               = useAppStore((s) => s.deposit)
  const depositLoaded         = useAppStore((s) => s.depositLoaded)
  const depositField          = useAppStore((s) => s.depositField)
  const bridgeAccountNo       = useAppStore((s) => s.bridgeAccountNo)
  const setStrategyEntryPrice = useAppStore((s) => s.setStrategyEntryPrice)
  const env = useEnvSettingsStore((s) => s.settings)   // 환경설정 값 = 전략폼 기본값
  const inline = mode === 'inline'

  const activeInst = useMemo(
    () => instances.find((i) => i.id === activeInstanceId) ?? instances[0],
    [instances, activeInstanceId],
  )
  const assetClass: AssetClass = activeInst
    ? (activeInst.assetClass ?? brokerAssetClass(activeInst.brokerType))
    : 'stock'
  /**
   * ★이 계좌로는 전략이 «등록만» 되고 주문은 한 건도 안 나간다 (2026-09-10 · BACKLOG ㋐-3′ᵃ¹ᵖ¹ˢ¹ᶜ)★
   * 이 폼도 예약매매 폼과 같이 계좌 칸이 없고 **활성 인스턴스**로 그냥 등록한다
   * (`instance_id: activeInst.backendId`, 아래 `handleSave`). 탭줄은 붙을 수 없는
   * 증권사 계좌에 ⛔ 만 달고 **고르는 것은 막지 않으므로**(`InstanceTabBar` — 막으면
   * 제 계좌를 못 본다) 그 계좌가 활성인 채로 이 폼이 열린다.
   *
   * ★여기로 오는 길이 하나 더 있다★ 전략마켓 [복제] 는 설정을 담아 **이 폼을 연다**
   * (`TemplateDetailModal` → `setPendingStrategyTemplate` → `setShowStrategyModal`).
   * 폰 쪽은 그 미리보기를 이미 같은 판정으로 갈랐다(`a39deadfa`).
   *
   * 백엔드까지는 직전 조각(`f4afffe15`)이 따라갔고 결론이 같다 — 이 폼이 부르는
   * `createScheduled` 도 `run_scheduled_strategy_loop` 가 맡고, 조건이 도달하면 그때
   * `UnifiedRegistry.get_adapter_async(broker_type=inst.broker_type, ...)` 로 어댑터를
   * 집는다(`scheduled_strategy_engine.py:2844`). IBKR·Schwab·TD·유안타·KB·NXT 는 그 표에
   * **0건**이라 `broker is None` 으로 떨어져 `_record_check("증권사/거래소 연결이 없어
   * 점검할 수 없습니다.")` 만 남고 돌아간다(`:2859`). 등록은 200 이고 토스트는
   * 「등록되었습니다」다 — 등록 시점에는 아무도 그 사실을 말하지 않았다(§178).
   *
   * ★판정을 두 벌로 만들지 않는다★ 탭줄 ⛔ · 첫 화면 배너 · 좌상단 패널 · 예약매매 폼과
   * **같은 한 벌**(`deadInstanceNotice` → `brokerSupport`). 백엔드에 어댑터가 생겨 그
   * 목록에서 빠지면 이 폼도 같이 열린다. 모르는 broker_type 은 막지 않는다(§178).
   */
  const deadActive = deadInstanceNotice(activeInst)
  const isStock = assetClass === 'stock'
  // 1회 투입이 무엇을 세는지 — 예상 테이블·요약의 단위가 전부 여기서 갈린다.
  const sizeType = sizeTypeFor(assetClass)
  const sizeUnit = dcaSizeUnit(sizeType, assetClass)
  // ★가격·상한은 사이즈 단위가 아니다★ 셋을 한 변수로 쓰면 국내 선물·옵션에서
  // 1차매수가(지수 포인트)와 매수상한(원 금액)이 둘 다 '계약' 으로 찍힌다.
  const priceUnit = dcaPriceUnit(assetClass)
  const capUnit = dcaCapUnit(assetClass)
  const capPrefills = dcaCapPrefillApplies(assetClass)
  const amountApplies = dcaAmountApplies(sizeType)

  // 종목
  const [shcode, setShcode] = useState(selectedStock?.code ?? '')
  const [hname, setHname] = useState(selectedStock?.name ?? '')

  // selectedStock 변경 시 종목 자동 반영 (인라인 탭에서 종목을 바꾸면 폼도 따라오도록)
  useEffect(() => {
    if (selectedStock?.code) setShcode(selectedStock.code)
    if (selectedStock?.name) setHname(selectedStock.name)
  }, [selectedStock?.code, selectedStock?.name])

  // 표시용 — 전략실행/정지 (구 알파 '전략모드'). 등록엔 영향 없음(표시 상태).
  const [strategyMode, setStrategyMode] = useState<'전략실행' | '정지'>('전략실행')
  // 전략유형 — 사용안함 / AI포착 (표시용 AI 모드)
  const [aiType, setAiType] = useState<'사용안함' | 'AI포착'>('사용안함')
  // 매수상한 — 종목당 총 매수 상한 금액(환경설정 종목당 제한을 기본값으로)
  // ★기본값은 원화 정산 계좌에만 옮긴다★ 환경설정 값은 원 금액이라 해외 계좌에
  // 그대로 넣으면 500,000원이 '500,000 USD($)' 상한이 된다(환율을 지어낼 수 없다).
  const [buyCap, setBuyCap] = useState(capPrefills ? (env.perStockBuyLimit || '') : '')
  // 인스턴스를 바꾸면 상한의 **통화가 바뀐다** — 남아 있던 숫자는 다른 통화의 값이다.
  useEffect(() => {
    setBuyCap(capPrefills ? (env.perStockBuyLimit || '') : '')
  }, [capPrefills, env.perStockBuyLimit])

  // 진입 (1차매수가) — 값 있으면 price_below, 비면 market
  const [entryPrice, setEntryPrice] = useState('')
  const entryMode: 'market' | 'price_below' = Number(entryPrice) > 0 ? 'price_below' : 'market'

  // S9 진입 신호원 — 가격(기존) / 조건검색식(핀큐AI, entry_value=조건식 ID).
  // 영웅문 조건식(키움)은 실연동(키움 모의 앱키, 블로커 B-A) 전까지 '연동 준비중' 비활성 — 정직 표기.
  const [entrySource, setEntrySource] = useState<'price' | 'finq_condition'>('price')
  const [finqConds, setFinqConds] = useState<ConditionDto[] | null>(null)
  const [finqCondId, setFinqCondId] = useState<number | ''>('')
  const [finqLoadError, setFinqLoadError] = useState('')
  // ★로그인은 폼 맨 위에서 한 번만 읽는다★ 조건식 목록·판정도 로그인을 요구하므로
  // 아래 `finqBlockNote` 가 이 값을 쓴다 — [등록]·[미리보기] 게이트와 같은 값이다.
  const loggedIn = !!getAuthToken()

  // 계좌가 없어 등록할 수 없을 때 **무슨 말을 하는가** — 조건검색 확인창
  // (`RegisterConfirmModal`)·AI 포착종목 팝오버(`AIRecommendations`)가 쓰는 판정 한 벌을
  // 그대로 쓴다. 새 문구를 만들지 않는다(조각 ㋿⁹⁸).
  //
  // ★고치기 전에 있던 것★ 아래 `notConnected` 는 로그인은 가르지만 `instancesLoaded` 를
  //  보지 않아, 인스턴스 목록이 **아직 도착하지 않았거나 조회에 실패한** 동안에도
  //  「증권사/거래소 인스턴스를 먼저 연결하세요 (우측 상단 인스턴스 추가).」 라고 단정했다.
  //  `backendId` 를 채우는 곳은 `useInstanceHydrate`(`/api/instances`) 하나뿐이고
  //  persist `partialize` 는 `instanceOrder`·`favoriteInstanceIds` 만 담으므로 앱은 켤 때마다
  //  `instances=[]`·`instancesLoaded=false` 에서 시작한다 — 계좌를 걸어 둔 고객이 매매 화면을
  //  열자마자 **거짓 단정 + 계좌 추가 유도**를 한 문장으로 읽었다(㋿⁹³·㋿⁹⁵·㋿⁹⁶·㋿⁹⁷ 과
  //  같은 사건 · §178).
  //
  // ★`marketLabel` 은 넘기지 않는다★ 이 폼의 자산군은 활성 인스턴스가 정하므로
  //  (위 `assetClass`) '시장이 안 맞는다'(`mismatch`) 갈래가 애초에 없다.
  const targetView = registerTargetView({
    authed: loggedIn,
    hasTarget: !!activeInst?.backendId,
    totalCount: instances.length,
    linkedCount: instances.filter((i) => !!i.backendId).length,
    loaded: instancesLoaded,
    itemName: '',
  })

  useEffect(() => {
    if (entrySource !== 'finq_condition' || finqConds !== null) return
    listConditions()
      .then((res) => { setFinqConds(res.items); setFinqLoadError('') })
      .catch((e) => {
        // 못 읽은 것을 '조건식이 없다' 로 단정하지 않는다 — 사유는 고객 말로 옮긴다(§178).
        setFinqConds([])
        setFinqLoadError(finqConditionRequestFailNote(e))
      })
  }, [entrySource, finqConds])

  // ── 조건검색식 진입 — 등록할 **그 종목 하나**를 지금 판정한다 (폰 `0ebdb215` 와 한 벌)
  // 조건식이 잡는 종목을 사 주는 게 아니라 위에 적은 종목만 본다는 사실을 등록 전에
  // 말하고, 그 종목으로 판정이 되기는 하는지 엔진과 같은 길로 확인시킨다.
  const [finqSymVerdict, setFinqSymVerdict] = useState<FinqSymbolVerdict | null>(null)
  const [finqSymChecking, setFinqSymChecking] = useState(false)
  const [finqSymError, setFinqSymError] = useState('')

  // ★이 자산군에서 아예 못 쓰는가★ 서버 `_finq_condition_guard` 가 `stock`·`us_stock`·
  // `crypto` 가 아니면 400 을 낸다. PC 는 이걸 안 봐서, 선물·옵션 인스턴스에서도 고르게
  // 두고 다 채운 뒤 [등록] 에서야 400 을 보여 줬다 — 폰은 등록 전에 말한다.
  const finqAssetNote = finqConditionAssetBlockNote(assetClass)
  const finqAssetOk = finqConditionEntryAvailable(assetClass)
  // 미리보기(백테스트)도 같은 잣대로 막는다 — 사유는 같고 '다음에 할 일' 만 다르다.
  const finqPreviewNote = finqConditionPreviewBlockNote(assetClass)
  // ★진입 방식과 무관하게, 일봉 소스가 아예 없는 자산군★ 국내 선물·옵션은 가격 진입
  // 전략이 **등록도 되고 운용도 되는데** 미리보기만 '데이터 부족' 으로 뜬다 — 고객은
  // 종목 탓으로 읽고 다른 월물로 몇 번씩 다시 누른다. 두 사유가 겹치면(국내선물 +
  // 조건검색식) '등록 자체가 안 된다' 가 더 큰 사실이라 finq 쪽을 앞세운다.
  const previewBlockNote =
    (entrySource === 'finq_condition' ? finqPreviewNote : null) ??
    backtestPreviewBlockNote(assetClass)

  // 고른 계좌가 «주문이 전송되지 않는» 자산군인지 — 등록하기 **전에** 말한다.
  // ★고른 계좌의 자산군 한 벌로 판정한다★ 폼이 등록에 실어 보내는 값(`asset_class:
  //   assetClass`)과 같은 값이라, 화면이 말한 것과 서버로 가는 것이 갈리지 않는다.
  // ★막지 않는다★ 등록도 조건 감시·기록도 실제로 되는 일이다(§178 — 넓혀 말하지 않는다).
  const liveOrderBlocked = scheduledFormLiveOrderBlockedNotice(assetClass)

  // 확인을 막아야 하는 조건식 쪽 사유 — 화면이 이미 아는 것만 본다(목록·선택).
  // ★문구는 폰과 같은 말을 쓴다★ 같은 제품을 두 기기로 쓰는 고객이 다른 말을 읽으면 안 된다.
  const finqBlockNote: string | null =
    entrySource !== 'finq_condition'
      ? null
      : finqAssetNote
        ? finqAssetNote
        // ★로그인을 목록 조회 실패보다 앞에 둔다★ 로그아웃이면 `finqLoadError` 가
        // `401: {"detail":"Not authenticated"}` 라 그대로 앞세우면 고객이 백엔드 응답을
        // 읽는다. 고객이 할 일은 하나뿐이다 — 로그인.
        : !loggedIn
        ? FINQ_CONDITION_LOGIN_NOTE
        : finqLoadError
        ? `조건식 목록을 읽지 못했습니다: ${finqLoadError}`
        : finqConds === null
          ? '조건식 목록을 아직 읽는 중입니다 — 잠시 뒤에 다시 눌러 주세요.'
          : finqConds.length === 0
            ? '저장된 조건식이 없습니다 — 조건검색 탭에서 조건식을 먼저 만들어 주세요.'
            : !(Number(finqCondId) > 0)
              ? '진입에 쓸 조건검색식을 선택해 주세요.'
              : null

  // 로그아웃이면 목록 상자(아래 `finqListNoteShown`)가 이미 같은 말을 하고 있으므로
  // 버튼 위에 한 번 더 적지 않는다 — 사유는 화면에 한 번만 있어야 읽힌다.
  const finqListNoteShown =
    entrySource === 'finq_condition' && finqConds !== null && finqConds.length === 0
  /* ★못 읽은 회에 «다시 부를 자리»★ 조회 effect 의 가드가 `finqConds !== null` 이고
     `.catch` 가 `[]` 로 눕히므로, 한 번 실패하면 탭을 통째로 떠나지 않는 한 되살아날
     길이 0곳이었다(폰은 화면에 다시 들어오면 다시 읽는다 — `lib/finqConditionListRetry`
     머리말의 실측). 판정은 그 한 벌이 쥔다. */
  const finqRetryShown = finqConditionRetryShown({
    isFinqEntry: entrySource === 'finq_condition',
    assetOk: finqAssetOk,
    loggedIn,
    loadError: finqLoadError,
  })
  const retryFinqConds = () => {
    const r = finqConditionRetryReset()
    setFinqConds(r.conditions)
    setFinqLoadError(r.loadError)
  }
  // [지금 이 종목으로 확인] 도 [등록]·[미리보기] 와 같은 병을 앓고 있었다 —
  // `disabled={finqSymChecking}` 뿐이라 로그아웃에서도 눌렸고, 눌러 봐야 백엔드 401 을
  // 날것으로 한 번 더 읽을 뿐이었다. 판정은 [미리보기] 쪽이다(로그인만 — 스캔은 읽기 전용).
  const finqCheckGate = finqConditionCheckGate({
    loggedIn,
    checking: finqSymChecking,
    loginNoteShown: finqListNoteShown,
  })

  // ★판정은 그 순간의 것이다★ 종목·조건식·자산군 중 하나라도 바뀌면 직전 판정은
  // 다른 조합의 답이다. 그대로 두면 바뀐 조합의 답인 척하게 된다(§178) — 지운다.
  useEffect(() => {
    setFinqSymVerdict(null)
    setFinqSymError('')
  }, [shcode, finqCondId, assetClass, entrySource])

  // [지금 이 종목으로 확인] — 눌렀을 때만 1회 돈다(스캔은 일봉을 받아 지표를 내는 무거운 호출).
  // ★엔진과 같은 길★ `symbols` 로 한 종목만 보내면 서버는 `get_symbol_candles` →
  // `evaluate_symbol` 을 탄다 — 엔진 `_finq_condition_met` 이 장중에 하는 것과 같은 평가다.
  const onCheckFinqSymbol = async () => {
    const block = finqConditionSymbolCheckBlock({ symbol: shcode, entryBlockNote: finqBlockNote, loggedIn })
    if (block) { toastError(block); return }
    setFinqSymChecking(true)
    setFinqSymError('')
    setFinqSymVerdict(null)
    try {
      const res = await scanCondition({
        condition_id: Number(finqCondId),
        symbols: [{ code: shcode.trim(), name: hname.trim() || undefined }],
      })
      setFinqSymVerdict(finqConditionSymbolVerdict(shcode, res))
    } catch (e) {
      // 조회 실패를 '조건이 안 맞는다' 로 옮기지 않는다 — 사유를 고객 말로 적는다(§178).
      setFinqSymError(finqConditionRequestFailNote(e))
    } finally {
      setFinqSymChecking(false)
    }
  }

  // 호가창 클릭 → 1차매수가 프리필
  useEffect(() => {
    if (strategyEntryPrice != null && strategyEntryPrice > 0) {
      setEntryPrice(String(strategyEntryPrice))
    }
  }, [strategyEntryPrice])

  // Phase C1 — 전략마켓 템플릿 프리필: 마켓 '내 것으로 복제'가 넣은 pendingStrategyTemplate
  // 을 폼 초기값으로 1회 주입 후 소비(null). 값 적용만 하며 등록은 사용자가 직접 [등록].
  const pendingTemplate = useAppStore((s) => s.pendingStrategyTemplate)
  useEffect(() => {
    // 폼이 2곳에 동시 마운트돼도(인라인+모달) 한 번만 적용되도록 getState 로 재확인.
    const t = useAppStore.getState().pendingStrategyTemplate
    if (!t) return
    if (t.symbol) setShcode(t.symbol)
    if (t.symbol_name) setHname(t.symbol_name)
    // 진입 — 폼이 지원하는 price_below/market 만 매핑(그 외는 기본값 유지, 사용자가 확인)
    if (t.entry_condition_type === 'price_below' && Number(t.entry_value) > 0) {
      setEntryPrice(String(t.entry_value))
    } else if (t.entry_condition_type === 'market') {
      setEntryPrice('')
    }
    /* ★1회 투입금은 단위가 같을 때만 넣는다★ 폼의 단위는 템플릿이 아니라 **지금 고른
       계좌**가 정하는데(`sizeTypeFor(assetClass)` → 등록 시 `entry_size_type`), 이 복제
       경로는 인스턴스를 바꾸지 않는다. 값만 옮기면 글로벌 선물 계좌가 활성인 고객의
       폼에 국내주식 템플릿의 `100000` 이 **'100000 USDT'** 로 앉는다.
       못 넣었으면 칸 아래에서 무엇이 달라서인지 말한다 — 뭉뚱그리지 않는다(§178). */
    const sizePre = marketplaceSizePrefill({
      templateSizeType: t.entry_size_type,
      templateAssetClass: t.asset_class,
      templateSizeValue: t.entry_size_value,
      formSizeType: sizeTypeFor(assetClass),
      formAssetClass: assetClass,
    })
    if (sizePre.value !== null) setPdAmt(sizePre.value)
    setSizePrefillNote(sizePre.note)
    if (t.take_profit_pct != null) setTarget(String(t.take_profit_pct))
    if (t.stop_loss_pct != null) setCut(String(t.stop_loss_pct))
    if (t.dca_drop_pct != null) setDgap(Number(t.dca_drop_pct).toFixed(1))
    if (t.dca_multiplier != null) setMulti(String(Math.max(1, Math.round(Number(t.dca_multiplier)))))
    if (t.dca_max_tiers != null) setLimitStep(Math.max(1, Number(t.dca_max_tiers) || 1))
    if (t.hold_line_pct != null && Number(t.hold_line_pct) > 0) {
      setHoldLineMode('목표가보유선')
      setHoldv(String(t.hold_line_pct))
    }
    // #8 자동보유선 — ★보유선 매핑보다 뒤에 둔다★ 엔진은 auto_hold 가 켜져 있으면 그
    // 분기에서 매도를 전담하고 정규 TP/절반매도/트레일링/보유선을 평가조차 하지 않는다
    // (`scheduled_strategy_engine.py:3002~3030`). 보유선 셀렉트는 셋 중 하나뿐이라
    // 원본이 실제로 도는 규칙이 이겨야 한다.
    // 2026-09-03 이전 템플릿은 이 칸이 아예 없다(`undefined`) — 그때는 폼 기본값을
    // 그대로 두고 침묵한다. 없는 것을 켜지 않는다(§178).
    if (t.auto_hold_enabled === true) {
      setHoldLineMode('자동보유선')
      if (t.auto_hold_first_pct != null) setAutoFirst(String(t.auto_hold_first_pct))
      if (t.auto_hold_step_pct != null) setAutoStep(String(t.auto_hold_step_pct))
      if (t.auto_hold_scale_pct != null) setAutoScale(String(t.auto_hold_scale_pct))
    }
    // 절반매도 매핑: half_sell_pct 가 있으면 보유수량<100(절반익절), 명시적 null 이면 100(전량)
    if (t.half_sell_pct !== undefined) {
      setHoldQty(t.half_sell_pct != null && Number(t.half_sell_pct) > 0 ? '50' : '100')
    }
    if (t.split_buy_count != null) setBcnt(String(t.split_buy_count))
    if (t.split_buy_interval_sec != null) setBsec(String(t.split_buy_interval_sec))
    if (t.split_sell_count != null) setScnt(String(t.split_sell_count))
    if (t.split_sell_interval_sec != null) setSsec(String(t.split_sell_interval_sec))
    if (t.recursive != null) setRecursive(!!t.recursive)
    // 템플릿이 한도를 들고 있으면 그것도 칸에 채운다 — 여태 이 칸이 ⟪0개⟫ 여서
    // ⟪반복 3회⟫ 로 걸어 공유한 전략을 복제하면 그 한도를 버리고 ★무제한★ 으로
    // 등록됐다(백엔드는 `STRATEGY_SETTING_FIELDS:79` 로 진작부터 내려 주고 있었다).
    if (t.recursive_max_cycles != null) setRmax(String(t.recursive_max_cycles))
    if (t.sell_at_close != null) setSellAtClose(!!t.sell_at_close)
    if (t.buy_at_close != null) setBuyAtClose(!!t.buy_at_close)
    // ★청산 주문 — 복제한 값을 버리지 않는다★ 종전에는 이 칸이 프리필에 0줄이라
    // 「매도는 시장가」 를 끈 채 공유된 템플릿도 PC 에서는 전부 시장가로 등록됐다.
    // `true`·칸 없는 옛 게시본은 종전과 한 글자도 다르지 않다(침묵 · `sent === true`).
    const mktExit = marketExitTemplateClone({ useMarketExit: t.use_market_exit })
    setMarketExit(mktExit.sent)
    setMarketExitNote(mktExit.note)
    useAppStore.getState().setPendingStrategyTemplate(null)  // 소비 — 재적용 방지
    // ★이 폼에는 트레일링 입력칸이 없다★ 마켓 상세에 트레일링이 적힌 템플릿을 복제해도
    // 위 매핑에 트레일링은 없으므로 등록되는 전략에는 들어가지 않는다 — '적용했다'로
    // 뭉뚱그리지 않고 빠진 것을 말한다(§178). 판정은 마켓 상세와 같은 게이트를 쓴다.
    const trailLost = trailingTemplateCloneShort({ armPct: t.trailing_arm_pct, distancePct: t.trailing_distance_pct })
    // ★종가 청산 마감 시각도 같은 부류다★ 위 프리필은 `sell_at_close`·`buy_at_close`
    // 토글까지 옮겼는데 **몇 시에 청산하는지는 안 옮겼다** — 이 폼에 그 입력칸이 없어
    // 서버 기본값 15:20 으로 등록된다. NXT(20:00) 템플릿이면 네 시간 이르게 청산된다.
    // 값이 갈리는 때만 말한다(`closeTimeClone.ts` 가 판정한다).
    const closeLost = closeTimeTemplateCloneShort({
      sellAtClose: t.sell_at_close, buyAtClose: t.buy_at_close, closeTimeKst: t.close_time_kst,
    })
    // ★이 한 줄은 «빠진 것» 이 아니라 «그대로 들어간 것» 이다★ 다만 이 폼에 칸이
    //   없어 고객이 화면에서 확인할 길이 없으므로 같은 자리에서 함께 말한다 —
    //   글자 자체가 무엇이 어떻게 등록되는지 적는다.
    const lost = [trailLost, closeLost, mktExit.short].filter(Boolean)
    toastInfo(
      lost.length
        ? `마켓 템플릿 설정을 폼에 적용했습니다 — ${lost.join(' · ')}`
        : '마켓 템플릿 설정을 폼에 적용했습니다 — 값을 확인한 뒤 [등록]을 눌러주세요',
    )
  }, [pendingTemplate])

  // 매수전략 (차수 물타기) — 기본값 = 환경설정
  // 1회(차수당) 투입금 — ★자산군 이름이 아니라 ‹단위› 로 고른다★
  // 종전 `isStock ? '500000' : '100'` 은 코인(단위 `krw`)에 ★100원★ ·
  // 국내 선물·옵션(단위 「계약」)에 ★100계약★ 을 세웠다. 판정은
  // `strategyFormSizeValue` 한 곳에 둔다 — 단위를 정하는 `sizeTypeForAsset` 옆이다.
  const [pdAmt, setPdAmt] = useState(strategyFormSizeValue(assetClass))
  /* 마켓 복제가 넘긴 1회 투입금을 **못 넣었을 때** 그 사유. 값을 직접 고치면 지운다. */
  const [sizePrefillNote, setSizePrefillNote] = useState<string | null>(null)

  /* ★청산을 시장가로 던지는가 지정가로 거는가(`use_market_exit`)★ 등록 본문은 여태
     `true` 를 **못박았다** — 그래서 ⟪지정가 청산⟫ 으로 공유된 템플릿을 PC 로 복제하면
     **시장가 전략**이 등록됐다(폰은 그 값을 살린다 · `marketplacePrefill.ts`).
     ★이제 고칠 칸이 섰다★ [상세설정] 의 「청산 주문」 셀렉트가 이 상태를 쥔다 —
     그때까지 PC 로 등록한 전략은 ⟪전부⟫ 시장가 청산이었고 고객이 그것을 지정가로
     두거나 복제해 온 지정가를 시장가로 바꿀 자리가 이 앱에 0곳이었다.
     기본값은 종전 그 값이라 ★복제가 아닌 등록의 요청 본문은 어제와 같다★.
     복제가 지정가를 들고 온 회에는 그 사실을 「1회 투입금」 아래 한 줄로 적는다 —
     화면에 0픽셀인 설정이 등록되게 두지 않는다(§178). 칸을 직접 고치면 그 줄을
     지운다(고객이 읽고 판단한 뒤이므로 · `sizePrefillNote` 와 같은 규칙).
     판정·글자는 `marketExitClone.ts` 한 곳이고 토스트도 같은 벌로 말한다. */
  const [marketExit, setMarketExit] = useState(MARKET_EXIT_CLONE_FALLBACK)
  const [marketExitNote, setMarketExitNote] = useState<string | null>(null)

  /**
   * ★활성 계좌를 바꾸면 «뜻이 달라진 칸» 도 비운다 (2026-10-02)★
   *
   * 종전에는 자산군이 바뀔 때 되돌아가는 칸이 위 ‹매수상한› **하나뿐**이었고
   * ‹종목명›·‹종목코드›·‹1차매수가›·‹1회 투입금› 네 칸의 값은 그대로 남았다.
   * 이 폼은 계좌 칸이 없어 **폼을 열어 둔 채** 탭줄에서 계좌가 바뀌므로, 국내주식
   * 계좌에서 적어 둔 「005930 / 70000 / 500000」 이 해외주식 계좌의
   * 「$70,000 / $500,000」 으로 조용히 넘어갔다. ★‹1회 투입금› 은 비어 있지도 않다★ —
   * 이 폼이 `500000`(국내주식)을 미리 채워 주므로 **아무것도 안 친 고객**에게도 일어났다.
   * 무엇을 비울지·무슨 말을 할지는 순수함수가 정한다(`lib/strategyFormAssetSwitch` —
   * 예약매매 폼 `lib/scheduledAssetSwitch`·웹훅 폼 `lib/webhookAssetSwitch` 와 같은
   * 근거·같은 문장).
   *
   * ★첫 렌더에는 아무것도 비우지 않는다★ `prevAc` 가 아직 없으면 «바뀐 것» 이
   * 아니다 — 폼을 처음 그리면서 프리필·호가창 프리필을 날려 버리지 않게 한다.
   */
  const prevAcRef = useRef<string | null>(null)
  const [switchNotice, setSwitchNotice] = useState<string | null>(null)
  /** ‹매수상한› 되쓰기(capPrefills 거짓→참) 안내 — `switchNotice` 와 별도 문장이다
   *  (§178 — 비운 게 아니라 env 기본값으로 덮어쓴 것이라 「비웠습니다」는 거짓말이 된다). */
  const [buyCapOverwriteNotice, setBuyCapOverwriteNotice] = useState<string | null>(null)
  useEffect(() => {
    const prev = prevAcRef.current
    prevAcRef.current = assetClass
    if (prev === null || prev === assetClass) return
    const plan = strategyFormAssetSwitchPlan(prev, assetClass, {
      symbol: shcode, symbolName: hname, entryPrice, perTierAmount: pdAmt, buyCap,
    }, env.perStockBuyLimit)
    if (plan.clearSymbolName) setHname('')
    if (plan.clearSymbol) setShcode('')
    if (plan.clearEntryPrice) setEntryPrice('')
    /* 투입금을 비웠으면 마켓 복제 사유도 함께 내린다 — 그 문장은 «비우기 전» 숫자에
       대한 설명이라 그대로 두면 지금 빈 칸을 설명하는 척하게 된다(§178). */
    if (plan.clearPerTierAmount) { setPdAmt(''); setSizePrefillNote(null) }
    // ★매수상한은 여기서 비우지도 되쓰지도 않는다★ `:240~242` 가 이미 양쪽 방향을
    // 다 한다 — 이 효과는 그 사실을 ⟪말만⟫ 거든다(`plan.clearBuyCap`·
    // `plan.overwroteBuyCap` 은 안내 문구에만 실린다).
    // 비울 것이 0개인 회에는 `null` 이라 종전 안내도 함께 사라진다.
    setSwitchNotice(plan.notice)
    setBuyCapOverwriteNotice(plan.buyCapOverwriteNotice)
    // ★`assetClass` 가 바뀐 회에만 돈다★ 폼 값들을 의존성에 넣으면 고객이 타자하는
    //   동안 매 글자마다 돌아 제 값을 지운다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assetClass])
  const [dgap, setDgap] = useState(env.dropPct)      // 하락폭(dca_drop_pct)
  const [multi, setMulti] = useState(env.multiplier) // 배수(dca_multiplier)
  const [limitStep, setLimitStep] = useState(env.maxTiers)  // 회차(dca_max_tiers)
  const [optAi, setOptAi] = useState(false)   // 매수전략 행 'AI' 토글(표시용)
  /* '연' 토글(연속차수 매수허용) — ★뒱록 페이로드에 들어가지 않는다(표시용)★
     예약전략 엔진은 다음 차수를 ⟪직전 제결가 대보 `dca_drop_pct` 하락⟫ 하나로만
     가른다(`scheduled_strategy_engine.py:3108 _dca_should_add`) — 「연속 차수」 를 막는 칸이
     엔진에 0개다. 환경설정에서 「연속 차수 매수금지 [사용]」 을 킨 고객에겐
     그 사실을 그 창이 말한다(조각 `ᵈʳᵛ-ᵉⁿᵛᶜᵒⁿˢᵉᶜ` · `lib/envConsecutiveTierEntry.ts`). */
  const [optCont, setOptCont] = useState(!env.blockConsecutive)
  const [bcnt, setBcnt] = useState(env.splitBuyCount)       // 분할매수 횟수(split_buy_count)
  const [bsec, setBsec] = useState(env.splitBuyInterval)    // 분할매수 간격(split_buy_interval_sec)

  // 매도전략 — 기본값 = 환경설정
  const [target, setTarget] = useState(env.targetPct)   // 목표선(take_profit)
  const [holdQty, setHoldQty] = useState(env.holdQty)   // 보유수량(100/50/…) — 100미만이면 절반익절
  const [holdLineMode, setHoldLineMode] = useState<'목표가보유선' | '손절선사용' | '자동보유선'>(env.holdLineMode)
  // #8 자동보유선 설정 — 첫 목표가% / 상향 스텝% / 레벨별 남은비중 매도%
  // 기본값은 경고 문구가 「지금 실리는 값」을 적을 때 쓰는 것과 **같은 상수**에서 나온다.
  const [autoFirst, setAutoFirst] = useState(String(FORM_AUTO_HOLD_DEFAULTS.firstPct))
  const [autoStep, setAutoStep] = useState(String(FORM_AUTO_HOLD_DEFAULTS.stepPct))
  const [autoScale, setAutoScale] = useState(String(FORM_AUTO_HOLD_DEFAULTS.scalePct))
  const [holdDone, setHoldDone] = useState(env.holdLineDone) // [완]
  const [holdv, setHoldv] = useState('')        // 보유선 값(hold_line) — 목표가보유선일 때 사용
  const [cut, setCut] = useState(env.stopLossPct)         // 손절(stop_loss)
  const [scnt, setScnt] = useState(env.splitSellCount)     // 분할매도 횟수(split_sell_count)
  const [ssec, setSsec] = useState(env.splitSellInterval)  // 분할매도 간격
  const [sellAtClose, setSellAtClose] = useState(false)
  const [buyAtClose, setBuyAtClose] = useState(false)   // #42 종가매수
  const [recursive, setRecursive] = useState(env.recursive === '사용')
  /* 반복매매를 **몇 바퀴까지** 돌릴지(`recursive_max_cycles`).
     ★빈칸이 기본이다 — 그것이 어제까지의 등록과 ⟪한 바이트도 같은 값⟫ 이다★
     이 폼은 여태 이 값을 **아예 안 보냈고** 백엔드 기본값이 0 이라, PC 로 등록한
     반복 전략은 전부 ⟪청산할 때마다 만료일까지 무제한 재진입⟫ 이었다. 빈칸이
     `formSentRecursiveMaxCycles` 를 지나면 그 0 이 그대로 실린다 — 즉 아무것도
     만지지 않은 고객의 전략은 오늘도 어제와 똑같이 등록된다(§178).
     ⟹ 달라지는 것은 ★한도를 걸 길이 생긴 것★ 하나다.
     ★2026-10-08 (조각 `ᵈʳᵛ-ʳᶜʸᶜᵉⁿᵛ`) — 이제 환경설정에서 가져온다★ 형제 칸들
     (`dgap`·`target`·`cut`·`bcnt`…)과 같은 꼴이다. 여태 이 한 칸만 저장소를 안 거쳐
     ⟪폼을 열 때마다 빈칸(=0=무제한)으로 돌아갔다⟫ — 늘 「3회」 로 쓰는 고객이 매번
     다시 적어야 했다. 환경설정 기본값은 여전히 빈칸이라 ★안 고친 고객의 등록은
     어제와 한 바이트도 같다★(§178). */
  const [rmax, setRmax] = useState(env.recursiveMaxCycles ?? '')
  const [expireDays, setExpireDays] = useState('5')
  // 국내주식 전략이 **몇 시까지 주문을 낼지**. 기본값은 여태와 같은 `auto` 다.
  const [venue, setVenue] = useState<ScheduledVenueFormChoice>(SCHEDULED_VENUE_DEFAULT)
  /* 서버가 준 넥스트레이드 회원 증권사 id 목록(`GET /api/venues`).
     ★`null` 은 「비회원」이 아니라 **아직 모른다**★ — 그동안은 한 글자도 안 그린다(§178).
     기본값 `auto`(SOR)는 20:00 까지 주문을 내는데, 회원이 아닌 증권사에서 15:30 이후
     거절이 3연속 쌓이면 서킷브레이커가 전략을 영구 정지시킨다 — 그래서 대조해서 말한다. */
  const [nxtMembers, setNxtMembers] = useState<string[] | null>(null)
  /* 그 조회가 **실패로 끝났는가.** 「아직 오는 중」과 가르기 위한 칸이다 —
     둘 다 `nxtMembers === null` 이라 종전에는 구별할 수 없었다. */
  const [nxtMembersFailed, setNxtMembersFailed] = useState(false)
  /* ★그 날만 다른 시간표를 ⟪서버에게⟫ 묻는다 — 셀렉트의 숫자는 평소 표다★
     `scheduledVenueChoiceLabel` 이 적는 「평일 09:00~15:30」·「08:00~20:00」 은
     `lib/scheduledVenue` 의 `VENUE` 표, 곧 **평소 표**다. 특례일(수능)에는 엔진이
     보는 그 날 표와 갈린다 — 판정·문장은 `scheduledVenueTodayNote` 한 벌이 쥐고
     (폰 「🏛 거래소 정보」·PC 전략 카드 셋과 같은 함수·같은 문장) 조회는 이미 치던
     `GET /api/venues` **그 한 번**이다(`fetchVenuesMeta` — 새 라우트 0개). */
  const [venueRows, setVenueRows] = useState<VenueHoursRowDto[] | null>(null)

  /* 넥스트레이드 회원 목록을 한 번만 받아 둔다 — 국내주식 계좌를 고른 동안에만.
     ★실패하면 등록을 막지는 않는다★ 이 폼의 본 일(등록)을 막을 이유가 없다. 다만
     실패했다는 사실은 버리지 않고 화면이 말한다(아래 `membersFailed`) — 「확인하지
     못했습니다」 까지다. 있지도 않은 사실을 「없다」로 바꿔 적지는 않는다(§178). */
  useEffect(() => {
    if (!isStock || nxtMembers !== null) return
    let alive = true
    /* ★`null` 은 «실패» 다 — 그 사실을 버리지 않는다★ `fetchNxtMemberBrokers` 는
       성공하면 (빈 배열이라도) 배열을 주고 실패하면 `null` 이다. 종전에는 그 `null` 을
       버려서 「아직 오는 중」과 구별할 수 없었고, 재시도가 없으니 폼이 닫힐 때까지
       아무 말도 안 했다. 성공하면 다시 `false` 로 내린다. */
    fetchVenuesMeta().then(({ nxtMemberBrokers: rows, venues }) => {
      if (!alive) return
      if (rows) setNxtMembers(rows)
      setNxtMembersFailed(rows === null)
      // 두 칸은 서로 독립이다 — 회원 목록이 반쯤 와도 시간표는 버리지 않는다.
      setVenueRows(venues)
    })
    return () => { alive = false }
  }, [isStock, nxtMembers])

  /* 고르게 해 줄 접수 시간대 세 칸은 **회원 여부와 무관하게 언제나** 선다
     (`scheduledVenueFormChoices` docstring ⓐⓑⓒ — 회원 목록은 백엔드가 «정보용»
     이라 적어 둔 것이라, 그것으로 칸을 숨기면 목록에 안 뜨는 회원 고객과 조회가
     한 번 실패한 고객까지 막는다). 위험은 막는 대신 **칸 아래 `nxtVenueNote` 경고**
     로 말한다.
     `venuePick` 은 «화면에 서 있는 값» 을 돌려준다 — 표에 없는 값이 state 에 남아
     그대로 등록되는 일을 막는다. */
  const venueChoices = scheduledVenueFormChoices()
  const venuePick = scheduledVenueFormValue(venue, venueChoices)

  // 회차 탭(상세설정) — UI 재현. 백엔드는 회차별 개별 매도 미지원 → 전 회차 공통값 편집.
  const [detailOpen, setDetailOpen] = useState(false)
  const [activeTier, setActiveTier] = useState(1)

  const [submitting, setSubmitting] = useState(false)

  // 과거 성과 미리보기(읽기 전용) — 등록과 별개. /api/backtest/simulate 호출.
  const [previewOpen, setPreviewOpen] = useState(false)
  const [previewReq, setPreviewReq] = useState<BacktestSimRequest | null>(null)
  // 미리보기가 폼 설정과 다르게 돌린 부분(§178) — [미리보기] 누른 그 순간의 입력으로 굳힌다.
  // 모달이 열려 있는 동안 폼을 만져도 경고가 결과와 갈라지면 안 된다.
  const [previewNotes, setPreviewNotes] = useState<string[]>([])

  // ★라이선스 종목당 주문 한도 — 등록 «전에» 읽는다(조각 `ᵈʳᵛ-ˢᵗʳᵒʳᵈˡⁱᵐ`)★
  //   엔진은 실계좌 전략 주문마다 이 한도로 막는다(`_blocked_by_license_limit`).
  //   이 폼은 그 수를 한 글자도 안 적어 체험판 고객이 100만원 전략을 그냥 등록했고,
  //   그 사실을 읽는 자리는 막힌 **뒤** 카드의 점검 한 줄뿐이었다.
  //   ★읽기 한 칸뿐이다★ 저장되는 값 0글자 · 등록을 막지 않는다 · 못 읽으면 침묵한다.
  // ★한도는 둘이다 — 「일일 매수 한도」도 같은 응답에서 함께 읽는다(조각 `ᵈʳᵛ-ᵈˡʸˡⁱᵐᶜᵘᵐ`)★
  //   엔진은 종목당을 통과한 주문을 `used + amount > limits["daily"]` 로 한 번 더 막는다.
  //   분할매수는 차수마다 따로 주문이라 ★차수별로는 종목당을 한 번도 안 넘으면서★
  //   같은 날 누계로는 일일 한도를 넘을 수 있다(체험판: 종목당 50만 · 일일 100만).
  // ★「오늘 이미 쓴 금액」도 같은 응답에서 함께 읽는다 (2026-10-09 · `ᵈˡʸˡⁱᵐᶜᵘᵐ` ㊀)★
  //   종전엔 그 칸이 서버에 ★0개★ 여서 아래 줄이 «오늘 다른 주문이 0원이어도» 라는
  //   ⟪바닥⟫ 에서만 말했다 — 오늘 이미 80만원을 쓴 체험판 고객은 1차부터 막히는데도
  //   「3차부터 막힙니다」를 읽었다. 그 수는 엔진이 막을 때 세는 `used` 와 **같은
  //   함수**에서 온다(`services/daily_buy_usage`).
  //   ★`null` 로 둔다★ 못 쟀거나 낡은 백엔드면 `null` 이고, 그때 아래 줄은 종전
  //   ⟪바닥⟫ 문장 그대로다 — 0 으로 떨어뜨리면 ⟪재 보니 0원⟫ 이라는 거짓이 된다.
  const [perStockLimit, setPerStockLimit] = useState<number | null>(null)
  const [dailyLimit, setDailyLimit] = useState<number | null>(null)
  const [usedTodayKrw, setUsedTodayKrw] = useState<number | null>(null)
  useEffect(() => {
    let alive = true
    fetchMyLicense()
      .then((r) => {
        if (!alive) return
        setPerStockLimit(r?.limits?.order_limits?.per_stock ?? null)
        setDailyLimit(r?.limits?.order_limits?.daily ?? null)
        setUsedTodayKrw(r?.limits?.order_limits?.used_today ?? null)
      })
      .catch(() => {
        if (alive) { setPerStockLimit(null); setDailyLimit(null); setUsedTodayKrw(null) }
      })
    return () => { alive = false }
  }, [])

  // 절반매도 매핑 — 보유수량 < 100% 면 절반익절을 **켜고**, 트리거는 목표선 값이다.
  // ★이 칸은 ⟪켜짐/꺼짐⟫ 만 가른다★ 25·75 를 골라도 엔진은 보유의 절반을 판다
  // (`_execute_half_sell`) — 그 어긋남은 아래 `saveNotes` 가 말한다(`ᵈʳᵛ-ʰˢᶠʳᵃᶜ`).
  const holdQtyNum = Number(holdQty) || 100
  const halfSellPct = holdQtyNum < 100 ? Number(target) : null  // 목표 도달 시 절반 익절 트리거

  // ── 예상 테이블/요약 (client 계산, 미리보기 전용) ─────────────────────────
  const preview = useMemo(() => computeDcaPreview({
    basePrice: Number(entryPrice) || 0,
    dropPct: Number(dgap) || 0,
    multiplier: Number(multi) || 1,
    tiers: limitStep,
    perTierAmount: Number(pdAmt) || 0,
    capAmount: Number(buyCap) || 0,
    stopLossPct: Number(cut) || 0,
    // 국내 선물·옵션의 1회 투입은 계약 수다 — 금액으로 놓으면 수량·평단·손절가가 전부 틀린다.
    sizeIsQuantity: !amountApplies,
  }), [entryPrice, dgap, multi, limitStep, pdAmt, buyCap, cut, amountApplies])

  // ── 매수상한을 실제로 지키는 자리 ─────────────────────────────────────────
  // ★백엔드에는 상한 컬럼이 없다★ `ScheduledStrategy` 모델·등록 바디 어디에도
  // 상한이 없어 지금까지 이 입력칸은 **저장조차 되지 않았다** — 고객이 500,000원
  // 상한을 걸고 1회 500,000·3차·배수2 를 등록하면 엔진은 3,500,000원을 사들였다.
  // 차수별 투입금은 등록 시점에 전부 정해지므로(엔진: entry_size × 배수^(차수-1)),
  // **상한을 넘는 차수를 등록하지 않으면** 총액이 상한을 넘을 수 없다.
  // 가격과 무관한 계산이라 1차매수가를 비운 시장가 진입에서도 그대로 걸린다.
  const capNum = amountApplies ? (Number(buyCap) || 0) : 0
  const plannedTiers = dcaTiersUnderCap({
    perTierAmount: Number(pdAmt) || 0,
    multiplier: Number(multi) || 1,
    tiers: limitStep,
    capAmount: capNum,
  })
  // 등록·미리보기·예상 테이블이 **같은 회차 수**를 본다 — 갈라지면 화면이 등록될
  // 전략과 다른 계획을 보여 준다(이 파일의 보유선 판정과 같은 이유).
  const effectiveTiers = capNum > 0 ? plannedTiers : limitStep

  // ── 하락 트리거가 없으면 2차 이후는 실행되지 않는다 ───────────────────────
  // 엔진은 `dca_drop_pct` 가 0 이면 2차 이후를 평가조차 하지 않는다
  // (`scheduled_strategy_engine.py:2097`). 하락폭을 비운 채 3회차로 등록해도
  // 실제로 나가는 돈은 1차뿐이므로 상한 경고도 **실행되는 회차 위에서** 세야
  // 한다 — 안 그러면 상한이 넉넉한데도 "상한에 걸려 3회차 중 1회차까지만" 이라며
  // 엉뚱한 사유를 대게 된다. 등록되는 회차(`effectiveTiers`)는 건드리지 않는다 —
  // 고객이 고른 회차를 화면이 몰래 바꾸지 않는다(하락폭을 채우면 그대로 돈다).
  const execTiers = dcaTiersExecutable(limitStep, Number(dgap) || 0)
  const capPlanned = dcaTiersUnderCap({
    perTierAmount: Number(pdAmt) || 0,
    multiplier: Number(multi) || 1,
    tiers: execTiers,
    capAmount: capNum,
  })
  // 표 아래 안내에도 같은 판정을 쓴다 — 표가 짧아진 이유를 그 자리에서 말한다.
  const dcaGated = execTiers < limitStep
  const capBlocks = capNum > 0 && capPlanned <= 0
  const capNote = capNum > 0 && capPlanned < execTiers
    ? dcaCapLimitNote(capPlanned, execTiers, capNum, sizeType, assetClass)
    : null

  // ★이 전략이 실계좌에서 «한도에 걸려 안 나가는가»★ 판정은 `lib/strategyOrderLimitNote`
  //   한 벌이고, 비교는 엔진과 같은 **주문 단위**(회차별 매입금액)다. 합계로 견주지
  //   않는다. 모의계좌·계약 수 입력·달러 계좌·한도 칸 없음은 전부 0픽셀이다(§178).
  const limitNoteInput = {
    tierAmounts: preview.rows.map((r) => r.amount),
    amountKnown: preview.amountKnown,
    sizeType,
    perStockLimit,
    dailyLimit,
    usedTodayKrw,
    isMock: activeInst ? activeInst.isMock : null,
  }
  const orderLimitNote = strategyOrderLimitNote(limitNoteInput)
  // ★두 줄은 서로를 가리지 않는다★ 위 줄은 ⟪그 차수 하나가 종목당 한도를 넘는다⟫ 를,
  //   이 줄은 ⟪차수별로는 넘지 않는데 같은 날 누계가 일일 한도를 넘는다⟫ 를 말한다.
  //   둘이 함께 서는 회도 있다(종목당에 막히는 차수를 뺀 나머지만으로도 누계가 넘을 때).
  const dailyLimitNote = strategyDailyOrderLimitNote(limitNoteInput)

  // ── ★예수금으로 차수를 다 못 채우는가 (조각 `ᵈʳᵛ-ˢᵗʳᵈᵉᵖ`)★ ───────────────────
  // ★엔진은 이것을 ⟪한 번도⟫ 보지 않는다★ `scheduled_strategy_engine.py` 전수에
  //   `deposit`·「예수금」 grep ★0건★ — 돈이 없으면 ⟪증권사가 거절할 때⟫ 알게 된다.
  //   같은 앱의 ⟪수동 주문⟫ 확인창은 이미 말한다(`orderConfirmCapacity`) — 전략
  //   등록만 0글자여서 이 줄로 고른다. ★말만 하고 막지 않는다★
  const depositNote = strategyDepositNote({
    tierAmounts: preview.rows.map((r) => r.amount),
    amountKnown: preview.amountKnown,
    sizeType,
    assetClass,
    deposit: depositLoaded ? deposit : null,
    depositLoaded,
    depositField,
    accountNo: activeInst?.accountNo ?? null,
    bridgeAccountNo,
  })

  // ★등록이 입력칸과 다른 값을 실어 보내는 자리★ `handleSave` 는 매도선 두 칸을
  // `Math.abs(...) || 기본값` 으로 바꿔 보내는데(아래 `take_profit_pct`·`stop_loss_pct`),
  // 위 요약 줄은 `목표: {target || 0}%` 로 **입력한 그대로** 찍는다 — 목표선을 비우고
  // 등록하면 화면은 `목표: 0%` 인데 서버에는 +2% 익절 전략이 저장됐다.
  // 상한에 걸려 회차가 줄 때 `capNote` 로 말하는 것과 같은 자리·같은 약속이다.
  // ★등록이 보내는 값은 한 줄도 바꾸지 않는다★ 무엇으로 바뀌어 등록되는지만 적는다.
  const saveNotes = formSaveNormalizeNotes({
    targetPct: target,
    stopLossPct: cut,
    holdQtyPct: holdQty,
    holdLineMode,
    // 자동보유선 세 칸도 같은 자리다 — `Math.max(하한, Math.abs(..) || 기본값)` 으로
    // 고쳐서 실리는데 폼이 0글자였고, 바로 아래 ⚠ 고지는 **원값**으로 셈해 다른 선을
    // 적고 있었다. 고지는 이제 실리는 값으로 셈하고(`autoHoldFloorIn`), 값이 바뀌어
    // 실린다는 사실은 여기서 말한다.
    autoHoldFirstPct: autoFirst,
    autoHoldStepPct: autoStep,
    autoHoldScalePct: autoScale,
    // 「만료」 칸도 같은 자리다 — `min`·`max` 가 0개라 「45」·「7.5」 를 적을 수 있고
    // 등록은 30·8 로 **고쳐서** 싣는다. 이 수가 그대로 만료 시각이 되므로 적은 날수보다
    // 짧게 실리면 고객이 아직 돈다고 믿는 동안 전략이 끝나 있다.
    expiresInDays: expireDays,
    // 분할매수/분할매도 「회」 두 칸도 같은 자리다 — `min`·`max` 가 0개라 「50」·「3.5」 를
    // 적을 수 있고 등록은 20·4 로 **고쳐서** 싣는다. 바로 옆 미리보기 사유는 원값으로
    // 「분할매도 50회」 라 적어 등록되지 않는 횟수를 고객의 전략으로 가리키고 있었다.
    splitBuyCount: bcnt,
    splitSellCount: scnt,
    // 분할 「초」(간격) 두 칸도 같은 자리다 — `min`·`max` 가 0개라 「7.5」·「0.3」·「-5」 를
    // 적을 수 있고 등록은 8·0·0 으로 **고쳐서** 싣는다. 0 으로 눌리면 나눠 낸 조각이
    // 쉼 없이 이어 나가 ⟪나누지 않은 것과 같은 체결⟫ 이 된다.
    // 상한(3600초)을 넘긴 값은 이 상자가 아니라 아래 `rejectNotes` 의 몫이다.
    splitBuyIntervalSec: bsec,
    splitSellIntervalSec: ssec,
    // 「최대 반복 횟수」 칸도 같은 자리다 — `min`·`max` 가 0개라 「101」·「2.5」·「-5」 를
    // 적을 수 있고 등록은 100·3·0 으로 **고쳐서** 싣는다. ★0 으로 눌리는 갈래가 특히
    // 사납다★ 그건 「반복 안 함」이 아니라 ⟪청산할 때마다 만료일까지 무제한 재진입⟫
    // 이라, 한도를 걸었다고 믿는 고객의 전략이 끝없이 다시 들어간다.
    // 반복매매가 꺼져 있으면 등록이 0 을 고정으로 실으므로 이 상자는 침묵한다.
    recursive,
    recursiveMaxCycles: rmax,
  })

  // ★조각 `ᵈʳᵛ-ʰˢᶠʳᵃᶜ`(2026-10-09)★ 위 「보유수량」 셀렉트의 네 값 중 ⟪25·75⟫ 는
  // **엔진이 지키지 않는다** — 이 폼은 그 칸으로 `half_sell_pct` 의 켜짐/꺼짐만 가르고
  // (`halfSellPct` 위 두 줄) 엔진 `_execute_half_sell` 은 언제나 `int(total / 2)` 를 판다.
  // ⟹ 「25%」 로 둔 고객은 ⟪75% 가 나간다⟫ 고 읽는데 실제로는 절반이 나갔고, 그 사실을
  // 적는 자리가 0곳이었다. 수는 **등록이 싣는 그 트리거**(목표선 원값)로 묻는다 —
  // 폼은 `halfSellPct >= 0.1` 일 때만 보내므로 같은 판정이다.
  // ★엔진을 여기서 고치지 않는다★ `total / 2` 는 ⟪실계좌에서 나가는 수량⟫ 이라
  // 사람이 정할 몫이다(근거는 `lib/envHoldQtyFractionNote.ts` 맨 앞).
  // ★`saveNotes` 선언에 섞지 않는다★ 그 선언은 네 시험이 ⟪그 꼴로⟫ 박아 두었다
  // (`formSaveExpireDays.test.ts:205` 등) — 같은 상자에 ⟪붙여서⟫ 그린다.
  const holdQtyFracNotes = envHoldQtyFractionNotes({ holdQty, holdLineMode }, Number(target))

  // ★조각 `ᵈʳᵛ-ʰˢᶜᵗ¹ᑫᵗʸ`(2026-10-09)★ 바로 위 형제는 ⟪파는 비율⟫ 이 적어 둔 것과 다르다는
  // 말이고, 이것은 ⟪절반매도가 아예 한 번도 안 나간다⟫ 는 말이다 — 국내 선물·옵션 계좌의
  // ‹1회 투입금› 은 단위가 **계약 수**이고 `strategyFormSizeValue` 가 **`1` 을 미리 채운다**.
  // 보유 1계약의 절반은 엔진 `int(total / 2)` 에서 **0** 이 되어 절반매도가 영영 보류된다
  // (근거·침묵 규칙은 `lib/formHalfSellQtyFloor.ts` 맨 앞 · 폰 짝은 `f79722bd0`).
  // ★보유가 늘 수 있는 회는 침묵한다★ 차수 물타기 판정은 `buildBacktestRequest` 의
  // `useDca` 와 **같은 식**이다 — 하락폭이 0 이면 엔진이 2차를 평가조차 하지 않는다.
  const holdQtyFloorNotes = formHalfSellQtyFloorNotes({
    holdQty,
    holdLineMode,
    takeProfitPctSent: Number(target),
    sizeType,
    sizeValue: pdAmt,
    assetClass,
    dcaAdds: effectiveTiers > 1 && (Number(dgap) || 0) > 0,
    splitAdds: formSentSplitCount(bcnt) > 1,
  })

  //: ★청산 조각이 거래소 최소 주문금액에 못 미치면 ⟪익절·손절이 걸려도 안 팔린다⟫★
  //:   (2026-10-15 · 조각 `ᵈʳᵛ-ᵉˣᵗᵐⁿᵒʳᵈ`) 형제 조각 `ᵈʳᵛ-ᵐⁿᵒʳᵈᵉⁿᵗ` 이 ⟪사는 쪽⟫ 문턱을
  //:   앞문으로 세웠고 그 ㊂ 가 「★청산 쪽 문턱은 아직 0곳이다★ — 다음 회차가 집을
  //:   자리」 로 적어 둔 그 자리다. 판정·문장은 PC·폰 ⟪한 벌⟫ 이고 근거(엔진 네 줄)는
  //:   `lib/scheduledEntry.scheduledExitMinOrderNote` 머리말에 있다.
  //: ★막지 않는다★ 서버가 거절하는 값이 아니라 ⟪청산이 거부되는⟫ 값이다 — 위
  //:   `rejectNotes` 상자가 아니라 아래 ⚠ 상자(값이 적어 둔 대로 돌지 않는 자리)에 선다.
  const exitMinOrderNote = scheduledExitMinOrderNote(
    sizeType,
    pdAmt,
    assetClass,
    // ★등록이 싣는 그 수로 센다★ `split_sell_count: formSentSplitCount(scnt)`(아래 payload)와
    //   같은 한 벌이다 — 원값으로 셈하면 「50회」 를 적은 고객에게 20회로 센 문장을 읽힌다.
    formSentSplitCount(scnt),
    // ★차수 물타기가 실제로 도는 회는 침묵한다★ 바로 위 형제가 쓰는 그 식이다(보유가 늘면
    //   조각도 커져 「거부된다」 고 적을 수 없다 · 하락폭 0 이면 엔진이 2차를 평가조차 않는다).
    effectiveTiers > 1 && (Number(dgap) || 0) > 0,
    // ★자동보유선이 켜진 회는 ⟪분할매도가 아예 안 돈다⟫ — 그 회는 침묵하고 아래
    //   형제가 ⟪계단⟫ 으로 말한다(엔진이 정규 청산을 통째로 건너뛴다 · `engine:4819`).
    //   판정은 payload 의 `auto_hold_enabled` 와 ⟪같은 식⟫ 이다.
    holdLineMode === '자동보유선',
  )
  const exitMinOrderNotes = exitMinOrderNote ? [exitMinOrderNote] : []

  //: ★자동보유선 ⟪계단⟫ 한 단계가 문턱에 못 미치면 그 단계에서 계단이 멈춘다★
  //:   (2026-10-15 · 조각 `ᵈʳᵛ-ᵉˣᵗᵐⁿᵒʳᵈ ㊂`) 바로 위 형제가 ⟪분할매도⟫ 를 말하는데
  //:   자동보유선을 켠 회에는 그 갈래가 안 돈다 — 그 회의 실패는 ⟪계단⟫ 이다.
  //:   ⟪랜딩은 그 셈을 가입 전부터 적는데⟫(`finqai.php:8178`) 앱은 0곳이었다.
  //: ★막지 않는다★ 서버가 거절하는 값이 아니라 ⟪이익 실현이 안 되는⟫ 값이다.
  const autoHoldMinOrderNote = scheduledAutoHoldMinOrderNote(
    sizeType,
    pdAmt,
    assetClass,
    holdLineMode === '자동보유선',
    // ★등록이 싣는 그 수로 센다★ 아래 payload 의 세 칸과 ⟪같은 한 벌⟫ 이다 — 원값으로
    //   셈하면 「150%」 를 적은 고객에게 서버가 받지도 않는 수로 센 문장을 읽힌다.
    autoHoldSentPct(autoFirst, FORM_AUTO_HOLD_DEFAULTS.firstPct),
    autoHoldSentPct(autoStep, FORM_AUTO_HOLD_DEFAULTS.stepPct),
    autoHoldSentScalePct(autoScale),
    effectiveTiers > 1 && (Number(dgap) || 0) > 0,
  )
  const autoHoldMinOrderNotes = autoHoldMinOrderNote ? [autoHoldMinOrderNote] : []

  //: ★절반익절이 파는 ⟪보유의 절반⟫ 이 문턱에 못 미치면 ⟪목표선에 닿아도 익절이 안 나간다⟫★
  //:   (2026-10-16 · 조각 `ᵈʳᵛ-ʰˢᵐⁿᵒʳᵈ`) 형제 둘은 ⟪분할매도 조각⟫ 과 ⟪자동보유선 계단⟫ 을
  //:   말하는데, 그 셋째인 ⟪절반익절⟫ 은 `ᵈʳᵛ-ᵉˣᵗᵐⁿᵒʳᵈ ㊂` 가 「아직 0곳이다」 로 적어 둔
  //:   자리였다. ★이쪽이 형제 둘보다 사납다★ — 거부된 회에는 엔진이 ⟪3) 청산⟫ 블록에
  //:   닿지 못해 ★익절·트레일링이 평가조차 되지 않는다★(근거는 그 함수 머리말 ⑷).
  //: ★막지 않는다★ 서버가 거절하는 값이 아니라 ⟪익절이 안 나가는⟫ 값이다 — 아래 ⚠ 상자에 선다.
  const halfSellMinOrderNote = scheduledHalfSellMinOrderNote(
    sizeType,
    pdAmt,
    assetClass,
    // ★등록이 싣는 그 트리거로 센다★ 아래 payload 의 `half_sell_pct` 와 ⟪같은 한 벌⟫ 이다
    //   (보유수량 100%·자동보유선·목표선이 서버 범위 밖이면 `null` → 0픽셀).
    envSentHalfSellPct({ holdQty, holdLineMode }, Number(target)),
    // ★차수 물타기가 실제로 도는 회는 침묵한다★ 형제 둘이 쓰는 그 식이다(보유가 늘면
    //   절반도 커져 「거부된다」 고 적을 수 없다 · 하락폭 0 이면 엔진이 2차를 평가조차 않는다).
    effectiveTiers > 1 && (Number(dgap) || 0) > 0,
  )
  const halfSellMinOrderNotes = halfSellMinOrderNote ? [halfSellMinOrderNote] : []

  //: ★분할매수 ⟪횟수 × 간격⟫ 이 그 날 접수 창보다 길면 ⟪하루에 다 안 나간다⟫★
  //:   (2026-10-15 · 조각 `ᵈʳᵛ-ˢᵖˡᵇᵘʸˢᵉˢˢ`) 랜딩은 그 셈을 가입 전부터 적는데
  //:   (`finqai.php:8210`) 앱은 0곳이었다 — 서버 `Field` 상한(간격 ≤3600초 · 횟수 ≤20)
  //:   안에서 ★19시간짜리 설정이 422 없이 등록된다★. 그 동안 전략은 `entering` 에
  //:   머물러 ⟪익절·손절이 평가조차 안 된다⟫(`engine:4694` 가 언제나 `return`).
  //: ★막지 않는다★ 서버가 거절하는 값이 아니라 ⟪적어 둔 대로 안 도는⟫ 값이다 —
  //:   위 형제들과 같은 ⚠ 상자에 선다.
  //: ★접수 창은 서버가 이미 준 그 날 표를 쓴다★ `venueRows`(`GET /api/venues` —
  //:   이 폼이 종전부터 치던 그 한 번) · 새 조회 0회 · 손으로 적은 시각 0글자.
  const splitBuySessionNote = scheduledSplitBuySessionNote(
    assetClass,
    venuePick,
    venueRows,
    // ★등록이 싣는 그 수·그 초로 센다★ 아래 payload 의 두 칸과 ⟪같은 한 벌⟫ 이다.
    formSentSplitCount(bcnt),
    splitIntervalSentSec(bsec),
  )
  const splitBuySessionNotes = splitBuySessionNote ? [splitBuySessionNote] : []

  // ★증거금(레버리지) 자산군이라는 사실★ 랜딩은 ⟪가입 전부터⟫ 말하는데
  //   (`trial.py:243` `_RULE_WARN_TEXT['leverage']` · `trial.php:1418`) 정작 돈을 거는
  //   이 폼은 0글자였다. 엔진의 하방 보호는 손절선 하나인데 거래소는 그 선에 닿기
  //   전에 강제청산할 수 있다 — 판정·문구·배수를 단정하지 않는 사유는
  //   `lib/leverageEntryNote.ts` 한 벌에 있다. 다른 자산군에서는 `null`(0픽셀).
  const leverageNote = leverageEntryNote(assetClass)
  const leverageNotes = leverageNote ? [leverageNote] : []

  // ★서버가 어차피 거절할 값★ 보유선(0.1~90%)·절반익절(0.1~100%)·자동보유선의
  // 첫 목표가·상향 스텝(0.1~100%)·분할매수/매도 간격(0~3600초)은 백엔드에
  // `Field` 제약이 걸려 있는데 이 폼은 상·하한을 안 본다 — 그대로 누르면 422 가 나고
  // 고객은 영어 pydantic JSON 이 붙은 '등록 실패' 토스트만 본다. 누르기 전에
  // 어느 칸을 몇으로 고쳐야 하는지 적고, 그대로면 `handleSave` 에서 막는다.
  const rejectNotes = formServerRejectNotes({
    holdLineMode,
    holdLinePct: holdv,
    targetPct: target,
    holdQtyPct: holdQty,
    // 자동보유선 두 칸도 상한이 열려 있다 — 150 을 적으면 서버가 422 로 거절한다.
    autoHoldFirstPct: autoFirst,
    autoHoldStepPct: autoStep,
    // 분할 「초」 칸도 상한이 열려 있다 — 7200 을 적으면 서버가 422 로 거절한다.
    // 분할 횟수가 1 이어도 이 값은 그대로 실린다.
    splitBuyIntervalSec: bsec,
    splitSellIntervalSec: ssec,
    // ★‹1회 투입금› 이 ⟪계약 수⟫ 인 계좌 — 1 미만은 서버가 **400** 이다★
    // (2026-10-09 · 조각 `ᵈʳᵛ-ˢᵖˡᵇᵘʏᑫᵗʸᶠˡʳ` ㉢) 이 폼은 앞문이 **통째로 0개**였다 —
    // `handleSave` 의 문은 `!(pdAmtNum > 0)` 하나라 `0.5계약` 도, `1계약 ÷ 분할 3회`
    // 도 그대로 서버까지 가서 붉은 토스트로 돌아왔다(폰·「➕ 새 전략 등록」 은 같은
    // 값을 누르기 전에 막는다 — `scheduledEntrySizeError`). 근거·침묵 규칙은
    // `lib/scheduledEntry.formServerRejectNotes` 의 그 갈래 주석에 있다.
    sizeType,
    sizeValue: pdAmt,
    assetClass,
    // ★등록이 싣는 그 수를 넘긴다★ `split_buy_count: formSentSplitCount(bcnt)`
    // (아래 payload) 와 **같은 한 벌**이다 — 원값으로 셈하면 「50회」 를 적은 고객에게
    // 20회로 센 문장을 읽히게 된다(등록은 20 으로 고쳐서 싣는다).
    splitBuyCount: formSentSplitCount(bcnt),
  })

  // 보유선(목표가보유선)이 실제로 켜졌을 때의 값. 미리보기 요청·경고 문구·등록이
  // **같은 판정**을 쓰게 한 곳에 둔다 — 갈라지면 미리보기가 등록될 전략과 다른
  // 보유선으로 돌아가고 화면은 그걸 모른다(`handleSave` 의 useHoldLine 과 같은 식).
  const simHoldLinePct = holdLineMode === '목표가보유선' && holdv.trim() && Math.abs(Number(holdv) || 0) > 0
    ? Math.abs(Number(holdv))
    : 0
  // ★요약 줄의 `보유:` 는 실제로 등록되는 것을 적는다★ 보유선은 목표가보유선 모드에서
  // 값이 있을 때만 실린다(아래 `useHoldLine`). 값을 비우면 `hold_line_pct: null` 이라
  // 엔진이 손절선으로 끊는데 예전에는 `목표가보유` 라고만 찍어 걸린 것처럼 읽혔다 —
  // 이 폼의 기본값이 바로 그 상태다(보유선 모드 기본 = 목표가보유선, 보유선 칸은 빈칸).
  const holdLabel = formHoldSummaryLabel({ holdLineMode, holdLinePct: holdv, stopLossPct: cut, holdDone })

  // 자동보유선 고지가 읽는 입력 — ★`level: 1` 은 「첫 목표에 닿은 직후」다★ 그 순간
  // 생기는 되밀림 전량청산선(`first - step`)을 고객이 등록 전에 보게 한다. 색·문장이
  // **같은 한 벌**(`lib/autoHoldNote.ts`)에서 나오게 여기 한 번만 만든다 — 갈라지면
  // 빨간 글씨와 문장이 서로 다른 선을 말한다.
  // ★입력칸 원값이 아니라 ⟪등록에 실리는 값⟫ 으로 셈한다(2026-10-08)★ `handleSave` 는
  // 두 칸을 `Math.max(0.1, Math.abs(..) || 기본값)` 으로 고쳐 싣는다 — 원값으로 셈하면
  // `-5` 를 적은 고객에게 고지는 「첫 목표 +3% · 선은 본전(0%)」 이라 적는데 등록되는
  // 전략은 「첫 목표 +5% · 선은 +2%」 였다. ★남은 전량이 청산되는 수익률★ 을 말하는
  // 줄이라 숫자가 갈라지면 고객이 제 손실 한도를 잘못 읽는다. 실리는 값은 등록과
  // **같은 한 벌**(`lib/scheduledEntry.autoHoldSentPct`)에서 받는다.
  const autoHoldFloorIn = {
    enabled: true,
    firstPct: autoHoldSentPct(autoFirst, FORM_AUTO_HOLD_DEFAULTS.firstPct),
    stepPct: autoHoldSentPct(autoStep, FORM_AUTO_HOLD_DEFAULTS.stepPct),
    level: 1,
  }

  // 현재 입력값으로 백테스트 요청(rule)을 구성 — handleSave 의 등록 파라미터와 동일 매핑.
  // 진입신호가 조건검색식이면 type='condition'(선택 조건식 규칙), 아니면 type='strategy'.
  const buildBacktestRequest = (): BacktestSimRequest => {
    // 기본값은 경고 문구와 **같은 상수**에서 나온다 — 한쪽만 바뀌면 화면이 거짓말을 한다.
    const tp = Math.abs(Number(target)) || FORM_SIM_DEFAULT_EXIT.takeProfitPct
    const sl = Math.abs(Number(cut)) || FORM_SIM_DEFAULT_EXIT.stopLossPct
    const useDca = effectiveTiers > 1 && (Number(dgap) || 0) > 0
    const dca = useDca
      ? {
          max_tiers: Math.max(1, Math.min(10, effectiveTiers)),
          drop_pct: Math.max(0, Math.min(50, Number(dgap) || 0)),
          multiplier: Math.max(1, Math.min(10, Number(multi) || 1)),
        }
      : undefined

    // 보유선은 엔진에서 손절선을 **대체**한다 — 실엔진과 같은 배타 규칙이라
    // 둘을 같이 보내도 실제로 잘리는 선은 보유선 하나뿐이다.
    const holdLine = simHoldLinePct > 0 ? { hold_line_pct: simHoldLinePct } : {}

    const rule: BacktestSimRequest['rule'] =
      entrySource === 'finq_condition'
        ? {
            type: 'condition',
            rules: (finqConds ?? []).find((c) => c.id === Number(finqCondId))?.rules ?? [],
            target_profit_pct: tp,
            stop_loss_pct: sl,
            ...holdLine,
            dca,
          }
        : {
            type: 'strategy',
            entry: entryMode === 'price_below'
              ? { type: 'price_below', value: Number(entryPrice) || 0 }
              : { type: 'market' },
            target_profit_pct: tp,
            stop_loss_pct: sl,
            ...holdLine,
            dca,
          }

    // ★어느 거래소 캔들로 돌릴지를 «적어» 보낸다 (2026-09-11)★ 비워 보내면 백엔드가
    // upbit 으로 둬서, 빗썸에만 있는 197종(APE·ACE·AR …)이 0봉 → 「종목코드 오타·
    // 상장폐지」라는 **거짓 사유**로 돌아왔다. 근거·실측은 `lib/backtestExchange.ts`.
    const btAsset = backtestAssetClass(assetClass)
    const btExchange = backtestExchange(btAsset, activeInst?.brokerType)
    return {
      symbol: shcode.trim(),
      asset_class: btAsset,
      interval: '1d',
      ...(btExchange ? { exchange: btExchange } : {}),
      rule,
    }
  }

  const handlePreview = () => {
    if (!getAuthToken()) { toastError('로그인이 필요합니다'); return }
    const code = shcode.trim()
    if (!code) { toastError('종목코드를 입력해주세요'); return }
    // ★등록이 거절할 조합의 성과표를 보여 주지 않는다★ 등록은 `finqAssetNote` 로 막았지만
    // 미리보기는 자산군을 안 봐서 그대로 갔다 — 글로벌 선물·현물은 캔들이 실제로 와서
    // 승률·수익률이 멀쩡히 찍히고(등록은 400), 국내선물·옵션은 '데이터 부족' 으로만
    // 보여 종목 탓으로 읽힌다. 둘 다 §178 위반이라 여기서 같은 잣대로 멈춘다.
    // 국내 선물·옵션은 여기에도 걸린다 — 진입 방식과 무관하게 일봉 소스가 없다.
    if (previewBlockNote) { toastError(previewBlockNote); return }
    if (entrySource === 'finq_condition' && !(Number(finqCondId) > 0)) { toastError('조건검색식을 선택해주세요'); return }
    // 등록이 받는 범위(0.1~90%)를 벗어난 보유선은 엔진도 거절한다 — 모달에서
    // 알 수 없는 오류로 실패하기 전에 어디를 고쳐야 하는지 여기서 말해 준다.
    if (simHoldLinePct > 0 && (simHoldLinePct < 0.1 || simHoldLinePct > 90)) {
      toastError('보유선은 0.1 ~ 90% 사이로 입력해주세요'); return
    }
    setPreviewReq(buildBacktestRequest())
    setPreviewNotes(formSimApproxNotes({
      targetPct: Number(target),
      stopLossPct: Number(cut),
      holdLineMode,
      holdLinePct: Number(holdv),
      holdQtyPct: holdQtyNum,
      dcaTiers: effectiveTiers,
      dcaDropPct: Number(dgap),
      splitBuyCount: Number(bcnt),
      splitSellCount: Number(scnt),
      // 종가매수/매도는 국내주식일 때만 등록에 실린다(handleSave) — 그 조건 그대로 본다.
      buyAtClose: isStock && buyAtClose,
      sellAtClose: isStock && sellAtClose,
      expiresInDays: Number(expireDays),
      recursive,
      // ★미리보기 엔진에는 사이클 한도가 0건이다★ 「3바퀴」 로 둔 고객이 ⟪횟수 제한
      //   없이 돈⟫ 성적을 제 전략의 성적으로 읽던 자리다 — 등록이 싣는 그 수를
      //   그대로 넘긴다(`formSentRecursiveMaxCycles` 한 벌 · 아래 `handleSave`).
      recursiveMaxCycles: rmax,
    }))
    setPreviewOpen(true)
  }

  const handleSave = async () => {
    if (!getAuthToken()) { toastError('로그인이 필요합니다'); return }
    // 배너와 **같은 말**을 한다 — 못 읽은 동안 '먼저 연결하세요'로 추가하러 보내지 않는다.
    // (`authed: true` — 바로 위 줄에서 토큰을 이미 확인했다. 렌더 시점의 `loggedIn` 이
    //  아니라 **누른 시점**의 사실을 쓴다.)
    if (!activeInst?.backendId) {
      toastError(
        registerTargetView({
          authed: true,
          hasTarget: false,
          totalCount: instances.length,
          linkedCount: instances.filter((i) => !!i.backendId).length,
          loaded: instancesLoaded,
          itemName: '',
        }).text,
      )
      return
    }
    // 전략(주문)을 만들기 직전 마지막 문 — 인스턴스 목록은 폴링이라 폼을 연 뒤에
    // 활성 계좌가 바뀌었을 수 있다. 버튼을 잠그는 것과 **같은 판정**을 한 번 더 본다.
    // 문구는 버튼 위 사유(`strategySubmitGate`)와 **한 벌**이다 — 여기서 베껴 적지 않는다.
    const deadNow = deadInstanceRegisterBlock(activeInst)
    if (deadNow) { toastError(deadNow); return }
    // #I-6: 오늘 매매 동의(DailyLaunchModal)가 없으면 실계좌 전략 등록 차단(사전동의 증적 확보)
    // ★거절만 하고 끝내지 않는다★ 창은 스스로 오지만 **최대 60초** 걸린다
    //   (`DailyLaunchModal` 의 1분 타이머). 막은 그 자리에서 바로 부른다 — 고객이
    //   프로그램을 껐다 켜거나 1분을 기다릴 이유가 없다(조각 ㋐-3′ᵃ¹ᵖ¹ˢ¹ᵈ²¹¹¹ᵃ¹ᐟᐟᵍ″).
    if (!getDailyConsent().consentedToday) {
      useAppStore.getState().askDailyConsent()
      toastError('오늘의 매매 동의가 필요합니다 — 방금 연 「오늘의 매매 시작」 창에서 동의한 뒤 다시 등록하세요')
      return
    }
    const code = shcode.trim()
    if (!code) { toastError('종목코드를 입력해주세요'); return }
    if (!hname.trim()) { toastError('종목명을 입력해주세요'); return }
    if (entrySource === 'price' && entryMode === 'price_below' && !(Number(entryPrice) > 0)) { toastError('1차매수가(진입가)를 입력해주세요'); return }
    // 서버 `_finq_condition_guard` 가 이 자산군에 낼 400 을 **누르기 전에** 같은 말로 낸다.
    // (드롭다운에서 못 고르게 했지만, 고른 뒤 인스턴스를 바꾸면 여기로 온다.)
    if (entrySource === 'finq_condition' && finqAssetNote) { toastError(finqAssetNote); return }
    if (entrySource === 'finq_condition' && !(Number(finqCondId) > 0)) { toastError('조건검색식을 선택해주세요'); return }
    const pdAmtNum = Number(pdAmt) || 0
    if (!(pdAmtNum > 0)) { toastError('1회 투입금은 0보다 커야 합니다'); return }
    // 1차부터 상한을 넘으면 지킬 방법이 없다 — 상한을 무시하고 등록하지 않는다.
    if (capBlocks) { toastError(capNote ?? '1회 투입금이 매수상한을 넘습니다'); return }
    // 서버가 거절할 값이면 여기서 멈춘다 — 눌러도 422 다. 다른 점은 고객이 무엇을
    // 고칠지 아는 것뿐이다(문구는 화면에 뜬 것과 **같은 함수**에서 나온다).
    if (rejectNotes.length > 0) {
      toastError(splitBoldParts(rejectNotes[0]).map((part) => part.text).join(''))
      return
    }

    const num = (v: string) => Number(v)
    const multiNum = Math.max(1, Number(multi) || 1)
    const holdvN = num(holdv)
    const useHoldLine = holdLineMode === '목표가보유선' && holdv.trim() && Math.abs(holdvN) > 0

    setSubmitting(true)
    try {
      await createScheduled({
        instance_id: activeInst.backendId,
        asset_class: assetClass,
        symbol: code,
        symbol_name: hname.trim(),
        // S9: finq_condition = 조건검색식 진입 신호원 — entry_value 에 조건식 ID(기존 컬럼 재사용).
        // backend.ts 의 entry_condition_type 유니언이 백엔드 실제 허용값보다 좁아(스테일) 캐스트.
        entry_condition_type: (entrySource === 'finq_condition'
          ? 'finq_condition'
          : entryMode) as ScheduledStrategyCreateBody['entry_condition_type'],
        entry_value: entrySource === 'finq_condition'
          ? Number(finqCondId)
          : (entryMode === 'price_below' ? num(entryPrice) : 0),
        entry_size_type: sizeTypeFor(assetClass),
        entry_size_value: pdAmtNum,
        // 매도
        take_profit_pct: Math.abs(num(target)) || 2,
        stop_loss_pct: Math.abs(num(cut)) || 1.5,
        hold_line_pct: useHoldLine ? Math.abs(holdvN) : null,
        // #8 자동보유선 — 계단식 트레일링 익절(활성 시 백엔드가 정규 TP/절반매도 대체)
        auto_hold_enabled: holdLineMode === '자동보유선',
        // ★식을 폼 고지와 한 벌로 묶었다★ 종전에는 여기에만 적혀 있어 고지가
        // 원값으로 갈라졌다 — 보내는 수는 한 글자도 바뀌지 않는다(§178).
        auto_hold_first_pct: autoHoldSentPct(autoFirst, FORM_AUTO_HOLD_DEFAULTS.firstPct),
        auto_hold_step_pct: autoHoldSentPct(autoStep, FORM_AUTO_HOLD_DEFAULTS.stepPct),
        auto_hold_scale_pct: autoHoldSentScalePct(autoScale),
        half_sell_pct: halfSellPct != null && halfSellPct >= 0.1 ? halfSellPct : null,
        // ★여태 `true` 를 못박고 있었다★ 이제 [상세설정] 의 「청산 주문」 칸과 복제가
        //   이 값을 정한다. 칸의 기본값이 `true` 라 ⟪그 칸을 안 건드린 등록⟫ ·시장가
        //   템플릿·칸 없는 옛 게시본의 요청 본문은 어제와 한 바이트도 같다.
        use_market_exit: marketExit,
        // 차수 물타기
        // ★상한이 걸리면 회차가 줄어든 채로 등록된다★ 줄었다는 사실은 폼이
        // `capNote` 로 이미 화면에 적어 두었다(몰래 줄이지 않는다).
        dca_max_tiers: Math.max(1, Math.min(10, effectiveTiers)),
        dca_drop_pct: Math.max(0, Math.min(50, num(dgap) || 0)),
        dca_multiplier: Math.max(1, Math.min(10, multiNum)),
        // 분할
        // ★식을 폼 고지와 한 벌로 묶었다★ 종전에는 여기에만 적혀 있어 ⑴ 깎여 실리는
        // 사실을 적는 자리가 0곳이고 ⑵ 미리보기 사유가 원값으로 「분할매도 50회 는
        // 미리보기 엔진에 없습니다」 를 적었다 — 보내는 수는 한 글자도 바뀌지 않는다(§178).
        split_buy_count: formSentSplitCount(bcnt),
        split_buy_interval_sec: splitIntervalSentSec(bsec),
        split_sell_count: formSentSplitCount(scnt),
        split_sell_interval_sec: splitIntervalSentSec(ssec),
        // 기타
        recursive,
        // ★반복 한도 — 2026-10-08 부터 이 폼이 보낸다(종전에는 ⟪안 보냈다⟫)★
        //   백엔드 기본값이 0 이라 여태 PC 로 등록한 반복 전략은 전부 ⟪만료까지 무제한⟫
        //   이었다. 반복매매가 꺼져 있을 때는 0 을 고정으로 싣는다 — 꺼진 전략에서는
        //   엔진이 이 수를 보지 않으므로 칸에 무엇이 적혀 있든 등록이 달라지지 않는다.
        //   ★빈칸도 0 이다★ 그래서 아무것도 만지지 않은 고객의 요청 본문은 어제와 같다.
        //   식은 `formSentRecursiveMaxCycles` 한 벌이고 `saveNotes` 가 같은 벌로 말한다.
        recursive_max_cycles: recursive ? formSentRecursiveMaxCycles(rmax) : 0,
        sell_at_close: isStock && sellAtClose,
        buy_at_close: isStock && buyAtClose,
        // ★국내주식일 때만 보낸다★ 다른 자산군에서는 `undefined` 라 JSON 에 아예
        //   실리지 않고, 백엔드가 종전대로 기본값 `auto` 를 넣는다 — 코인·미국주식
        //   전략의 요청 본문은 오늘과 한 바이트도 달라지지 않는다.
        venue: isStock ? venuePick : undefined,
        // ★식을 폼 고지와 한 벌로 묶었다★ 종전에는 여기에만 적혀 있어 ⑴ 깎여 실리는
        // 사실을 적는 자리가 0곳이고 ⑵ 미리보기 사유가 원값으로 「실제 전략은 …일이
        // 지나면 끝납니다」 를 적었다 — 보내는 수는 한 글자도 바뀌지 않는다(§178).
        expires_in_days: formSentExpiresInDays(expireDays),
        // 동의는 매일 1회 DailyLaunchModal 로 일원화 — 백엔드 거절 방지용으로 항상 동의 전송.
        consent_accepted: true,
        consent_signature: consentSignature(),
        note: '전략매매(환경설정)',
      })
      // ★된 일만 됐다고 말한다(§178)★ 국내 선물·옵션은 조건이 맞아도 주문이 증권사로
      //   나가지 않는다(`_LIVE_ORDER_ENABLED=False`) — 그 자산군에서만 「조건 도달 시
      //   시스템트레이딩 실행」을 빼고 갈라 적는다. 나머지 자산군은 종전 문장 그대로다.
      toastSuccess(strategyCreatedText(`${hname.trim()}(${code})`, assetClass))
      emitStrategyRefresh()
      setStrategyEntryPrice(null)   // 프리필 신호 소비
      onDone?.()
    } catch (e) {
      // ★서버가 준 한국어 사유를 고객에게 그대로 보여 준다★ 여태 `apiFetch` 가 던지는
      // `` `${path} → ${status}: ${body}` `` 를 그대로 실어서, 화면에는
      // `등록 실패: /api/strategies/scheduled → 400: {"detail":"진입 사이즈는 0보다
      // 커야 합니다."}` 가 떴다 — 고칠 칸이 어디인지 JSON 안에서 찾아 읽어야 했다.
      toastError(`등록 실패: ${strategySubmitFailNote(e)}`)
    } finally {
      setSubmitting(false)
    }
  }

  // 로그인이 없는 것과 계좌가 안 붙은 것은 ★고객이 할 일이 다르다★ — 앞은 로그인, 뒤는 계좌 연결.
  // `backendId` 는 `InstanceAddModal` 의 `createInstance`(백엔드 호출) 성공에서만 생기므로,
  // 로그아웃 상태에서 「인스턴스를 먼저 연결하세요」만 말하면 고객은 막다른 길로 간다
  // (시키는 대로 추가해도 「백엔드 등록 실패」로 끝나고 배너는 그대로다).
  // 같은 파일의 `handleSave` 는 이미 로그인을 먼저 보므로, 배너도 같은 순서로 말한다.
  const notConnected = !loggedIn || !activeInst?.backendId

  // [등록] 버튼도 배너와 **같은 판정**을 쓴다. 예전엔 `!activeInst` 하나였는데,
  // 로그아웃에서 만든 `backendId` 없는 로컬 인스턴스로도 참이라 버튼이 눌렸다 —
  // 고객은 폼을 다 채우고 누른 뒤에야 `handleSave` 의 토스트로 튕겼다.
  const submitGate = strategySubmitGate({
    loggedIn, hasAccount: !!activeInst?.backendId, submitting,
    // ★③ 번째 갈래★ 계좌는 붙어 있는데 그 증권사로는 주문이 안 나가는 경우.
    //    사유 전문은 버튼 바로 위에 그대로 펼쳐진다(기존 `submitGate.reason` 자리) —
    //    탭줄 ⛔ 는 툴팁뿐이라 마우스를 올려야만 보였다.
    deadNotice: deadActive,
  })

  // [📊 과거 성과 미리보기] 도 같은 병을 앓고 있었다 — `disabled` 가 아예 없어서
  // 로그아웃 고객이 다 채우고 누른 뒤에야 `handlePreview` 의 토스트로 튕겼다.
  // ★단 판정은 [등록]과 다르다★ 미리보기는 읽기 전용(`/api/backtest/simulate`)이라
  // 계좌 연결이 필요 없다 — `submitGate` 를 재사용하면 과잉 차단이 된다.
  const previewGate = strategyPreviewGate({ loggedIn, blockNoteShown: previewBlockNote })

  // 예상 테이블 — 상세설정/기본 공용
  //
  // ★왜 두 줄인가★ 예전엔 한 칸에 `187,800 (187,800)` 처럼 그 차수 값과 누적을
  //   괄호로 붙였다. 칸이 넓어져 4열이 패널 폭을 넘었고, 넘친 값을 살리려고
  //   가로 스크롤(overflow-x-auto)을 달았다. 그게 곧 회장님이 지적하신
  //   "글자가 벗어나고 칸이 안 맞는" 화면이다(2026-08-27).
  //   차수마다 윗줄=그 차수, 아랫줄=누적으로 나누면 각 칸에 숫자가 하나씩만
  //   들어가 스크롤 없이 폭 안에 들어온다.
  //
  // ★왜 비워 두나★ 1차매수가를 정하기 전에는 계산할 것이 없다. 예전엔 `-` 행을
  //   깔아 두어 "표는 있는데 값이 안 나온다"처럼 보였다. 지금은 무엇을 해야
  //   값이 나오는지 한 줄로 말한다.
  // ★숫자칸이 옆 칸을 침범하지 않게 한다(조각 ㋿⁴⁴ 실측)★ `table-fixed` 24% 수량 열에
  //   「0.00012345개」처럼 **끊을 지점이 없는 한 덩어리**가 오면 줄바꿈이 안 돼 그대로 넘쳐
  //   옆 「매입금액」 칸 위로 겹쳤다 — 두 값이 한 숫자처럼 읽힌다. 기본 주문열(260px)에서
  //   **배율 100% 부터** 10px, 145% 에서 15px 넘쳤다(큰글씨와 무관하게 오늘 깨져 있었다).
  //   `anywhere` 는 **안 들어갈 때만** 끊는다 — 들어가는 값은 종전과 한 픽셀도 같고,
  //   넘치던 값만 제 칸 안에서 두 줄로 접힌다. 값을 자르지 않는다(§178 — `truncate` 아님).
  const DCA_NUM_CELL = 'px-1.5 text-right tabular-nums [overflow-wrap:anywhere]'
  const dcaCellCls = `py-0.5 ${DCA_NUM_CELL}`

  const PreviewTable = () => (
    <div className="rounded-md border border-navy-700">
      {/* ★큰글씨(접근성)를 따라 커진다★ `text-[11px]` 은 px 고정이라 배율을 올려도
          이 표만 11px 에 멈춰 있었다 — 폼의 다른 글자(`text-xxs`)는 커지는데 정작
          «얼마에 몇 주» 를 읽는 표가 안 커졌다. 11px = 0.6875rem 이라 100% 에서는
          한 픽셀도 안 바뀐다(실측 규칙① 32조합 대조 — 달라진 필드 0개).
          ★대가를 숨기지 않는다(§178 · 조각 ㋿⁷⁰ 실측 128조합, `fontOk` 128/128)★
          열 폭은 `table-fixed` % 라 글자를 안 따라가고, 주문열은 260/240/220px 고정 px
          인데 본문 `OrderPanel:209 p-3` 는 rem 이라 배율을 올릴수록 표 가용폭이 되레
          준다(260열 228 → 217px). 그래서 145% 에서 표가 두꺼워진다 — 주문열 220 ·
          코인 최악값 기준 273 → 551px. 다만 **가로로 잘리는 것은 0 이다**:
          `clippedX` 128/128 에서 0, 숫자칸은 ㋿⁴⁴ 의 `[overflow-wrap:anywhere]` 로
          잘리지 않고 접히며, 글자끼리 겹치는 칸도 **0/128**(패널은 세로 스크롤이라
          두꺼워진 만큼은 스크롤로 간다). 헤더 «차» 가 옆 칸 여백으로 새는 것은
          지금도 나던 것이고(100% 에서 이미 3.48~7.09px) 145% 에서 9.84 → 13.84px 로
          늘지만 옆 칸 글자와는 닿지 않는다(겹침 0). */}
      {/* ★1열(«차»)만 패딩이 `px-0.5` 다 — 오타가 아니다(조각 ㋿⁷¹ 실측 144조합)★
          9% 열은 주문열 260/240/220 에서 20.52/18.72/**16.91px** 인데 `px-1.5` 는 좌우
          12px 를 먹는다 — 글자 자리가 8.52/6.72/**4.91px** 뿐이라 «차»(12px)도, 본문
          최악값 «10»(13.2px, `limitStep` 선택지 `[1,2,3,4,5,10]`)도 **배율 100% 에서
          이미** 제 칸 밖으로 샜다(머리글 3.48/5.28/7.09 · 값 4.69/6.48/8.30).
          220열 145% 에서는 칸의 글자 자리가 **-1.46px**, 즉 패딩이 열보다 넓었다.
          `px-0.5`(좌우 4px)로 자리가 16.52/14.72/**12.91px** 이 되어 **100% 에서 새는
          양이 머리글 0/0/0 · 값 0/0/0.30 으로 떨어진다.**
          ★대가를 숨기지 않는다(§178)★ 이 고침은 **열 폭을 한 뼘도 안 건드린다** —
          2·3·4열 줄수 차 **0**, 표 높이 차 **0.00px**(144조합 전수 대조). 값이 든 열을
          넓히는 쪽(colgroup 재배분)은 값이 더 접힌다: 12% 로 옮기면 +20줄·표높이 최대
          +95.69px, 13% +24줄, 15% +50줄. 그래서 **공짜인 쪽만** 이 회차에서 한다.
          ★남는 것 — 130/145% 는 아직 샌다★ 머리글 최악 5.85 · 값 최악 8.99px
          (220열 145%). 그건 열 폭 문제라 공짜가 없다 — BACKLOG 에 값과 함께 남겼다.
          겹침·가로잘림은 이 회차에도 **0/144** 다(글자끼리 닿지는 않는다). */}
      <table className="w-full table-fixed text-[0.6875rem] font-mono">
        <colgroup>
          <col className="w-[9%]" /><col className="w-[34%]" />
          <col className="w-[24%]" /><col className="w-[33%]" />
        </colgroup>
        <thead>
          <tr className="bg-navy-850 text-slate-400">
            <th className="py-1 px-0.5 text-left font-medium">차</th>
            <th className="py-1 px-1.5 text-right font-medium">매수가(평균)</th>
            <th className="py-1 px-1.5 text-right font-medium">수량(누적)</th>
            <th className="py-1 px-1.5 text-right font-medium">매입금액(누적)</th>
          </tr>
        </thead>
        <tbody>
          {preview.rows.length === 0 ? (
            <tr>
              <td colSpan={4} className="px-1.5 py-2 text-center text-[0.625rem] leading-relaxed text-slate-500">
                왼쪽 호가창에서 가격을 클릭하면 차수별 예상이 여기에 나옵니다.
              </td>
            </tr>
          ) : preview.rows.map((r) => (
            <Fragment key={r.tier}>
              {/* 윗줄 — 그 차수 */}
              <tr className="border-t border-navy-800 text-slate-300">
                <td rowSpan={2} className="py-1 px-0.5 align-middle text-slate-400">{r.tier}</td>
                <td className={dcaCellCls}>{scheduledPriceText(r.price, assetClass)}</td>
                <td className={dcaCellCls}>{dcaQtyText(r.qty, assetClass)}</td>
                <td className={dcaCellCls}>{dcaAmountText(r.amount, sizeType, assetClass)}</td>
              </tr>
              {/* 아랫줄 — 누적(평균단가·누적수량·누적금액) */}
              <tr className="text-slate-500">
                <td className={`pb-1 ${DCA_NUM_CELL}`}>{scheduledPriceText(r.avgPrice, assetClass)}</td>
                <td className={`pb-1 ${DCA_NUM_CELL}`}>{dcaQtyText(r.cumQty, assetClass)}</td>
                <td className={`pb-1 ${DCA_NUM_CELL}`}>{dcaAmountText(r.cumAmount, sizeType, assetClass)}</td>
              </tr>
            </Fragment>
          ))}
        </tbody>
      </table>
      {/* 표가 왜 1행뿐인지 그 자리에서 말한다 — 조용히 짧아지면 계산 고장으로 읽힌다. */}
      {dcaGated && (
        <p className="border-t border-navy-800 bg-navy-850 px-1.5 py-1 text-[0.625rem] leading-relaxed text-warn">
          {dcaDropGateNote(limitStep)}
        </p>
      )}
    </div>
  )

  return (
    <div className="space-y-2.5">
      {/* 인라인 모드: 미로그인/미연결/미선택 정직 안내 */}
      {inline && notConnected && (
        /* ★경고색은 고객이 할 일이 있을 때만★ 아직 못 읽은 것(`unloaded`)·아직 연결 전인
           것(`unlinked`)은 고객 잘못이 아니다 — 평범한 안내색으로 둔다
           (`RegisterConfirmModal`·`AIRecommendations` 와 같은 규칙 · 조각 ㋿⁹⁸). */
        <div className={`rounded-md px-2.5 py-1.5 text-xxs leading-relaxed ${
          targetView.kind === 'unloaded' || targetView.kind === 'unlinked'
            ? 'bg-navy-800 border border-navy-600 text-slate-300'
            : 'bg-warn/10 border border-warn/30 text-warn'
        }`}>
          {/* 로그아웃은 이 폼이 하던 말이 더 길다(계좌 연결까지 안내) — 그 문장은 그대로 둔다. */}
          {!loggedIn
            ? '로그인이 필요합니다 — 로그인해야 증권사/거래소 계좌를 연결할 수 있습니다.'
            : targetView.text}
          {' '}전략은 <b>사용자 등록 + 사전동의</b> 시에만 예약됩니다 — 자동매매 아님.
        </div>
      )}
      {/* ★고른 계좌가 국내 선물·옵션이면 등록하기 전에 말한다★ 종전엔 이 폼이 아무 말도
          안 했고, 고객이 그 사실을 처음 보는 것은 등록을 끝낸 뒤 예약매매 목록이었다.
          `inline` 로 가르지 않는다 — 모달로 열든 인라인으로 열든 같은 계좌로 등록한다.
          ★막지 않는다★ 등록도 조건 감시·기록도 되는 일이라 [등록] 버튼은 그대로다. */}
      {liveOrderBlocked && (
        <div className="bg-warn/10 border border-warn/30 rounded-md px-2.5 py-1.5 text-xxs text-warn leading-relaxed">
          <b>{liveOrderBlocked.mark} 주문 미전송</b> — {liveOrderBlocked.text}
        </div>
      )}
      {inline && !notConnected && !selectedStock?.code && (
        <div className="bg-navy-800 border border-navy-600 rounded-md px-2.5 py-1.5 text-xxs text-slate-400 leading-relaxed">
          왼쪽 호가창에서 종목·호가(가격)를 찍으면 종목·1차매수가가 자동 반영됩니다.
        </div>
      )}

      {/* ── 구 알파 컴팩트 단일열 폼 ─────────────────────────────────── */}
      <div className="space-y-1.5">
        {/* ★계좌를 바꿔 비운 칸은 «비웠다»고 말한다 (§178)★ 조용히 지우면 고객은
            자기가 적어 둔 값(·미리 채워진 1회 투입금)이 아직 있다고 믿고 [등록] 을
            눌러 「종목코드를 입력해주세요」·「1회 투입금은 0보다 커야 합니다」 만 읽고
            ★왜 비었는지★ 를 끝까지 모른다. 예약매매·웹훅 폼과 **같은 문장·같은 색**
            이다(`assetSwitchNotice`). */}
        {switchNotice && (
          <div className="px-2 py-1.5 rounded border border-sky-500/30 bg-sky-500/15 text-xxs leading-relaxed text-sky-300">
            ↺ {switchNotice}
          </div>
        )}

        {/* 종목명 [종목명][종목코드] */}
        <Row label="종목명">
          <input type="text" value={hname} placeholder="삼성전자"
            onChange={(e) => setHname(e.target.value)} className={`${inputCls} flex-1`} />
          <input type="text" value={shcode} placeholder={isStock ? '005930' : 'KRW-BTC'}
            onChange={(e) => setShcode(e.target.value)} className={`${inputCls} w-[5.75rem]`} />
        </Row>

        {/* 전략모드 */}
        <Row label="전략모드">
          <select value={strategyMode} onChange={(e) => setStrategyMode(e.target.value as '전략실행' | '정지')}
            className={`${selCls} flex-1`}>
            <option value="전략실행">전략실행</option>
            <option value="정지">정지</option>
          </select>
        </Row>

        {/* 매수상한 [number] 원 (?) — 단위는 사이즈가 아니라 계좌 정산 통화다 */}
        <Row label="매수상한" help="종목당 총 매수 상한 금액 (물타기 포함 최대 투입)">
          <input type="number" step="10000" value={buyCap} placeholder="0"
            onChange={(e) => setBuyCap(e.target.value)} className={`${inputCls} flex-1`} />
          <span className="text-xxs text-slate-500 shrink-0">{capUnit}</span>
        </Row>
        {/* ★되쓰기 안내 — 비운 게 아니라 덮어쓴 것★ `switchNotice` 와 같은 사건(계좌
            전환)이지만 동사가 다르다(§178 — "비웠습니다"로 뭉치면 거짓말이 된다). */}
        {buyCapOverwriteNotice && (
          <div className="px-2 py-1.5 rounded border border-sky-500/30 bg-sky-500/15 text-xxs leading-relaxed text-sky-300">
            ↺ {buyCapOverwriteNotice}
          </div>
        )}
        {!capPrefills && (env.perStockBuyLimit || '').trim() !== '' && (
          <div className="bg-navy-800 border border-navy-600 rounded-md px-2.5 py-1.5 text-xxs text-slate-400 leading-relaxed">
            {DCA_CAP_PREFILL_NOTE}
          </div>
        )}
        {/* 상한에 걸려 회차가 줄었으면 그 자리에서 말한다 — 등록될 계획이 화면과 달라지면 안 된다. */}
        {capNote && (
          <div className={`bg-warn/10 border-warn/30 text-warn rounded-md px-2.5 py-1.5 text-xxs leading-relaxed ${
            capBlocks ? 'border-2 font-medium' : 'border'}`}>
            {capNote}
          </div>
        )}

        {/* 전략유형 dropdown (?) */}
        <Row label="전략유형" help="AI포착 모드 — 추천 신호 기반(표시용)">
          <select value={aiType} onChange={(e) => setAiType(e.target.value as '사용안함' | 'AI포착')}
            className={`${selCls} flex-1`}>
            <option value="사용안함">사용안함</option>
            <option value="AI포착">AI포착</option>
          </select>
        </Row>

        {/* 진입신호 (S9) — 가격 / 조건검색식(핀큐AI) / 키움(연동 준비중) */}
        <Row label="진입신호" help="가격: 1차매수가 기준. 조건검색식: 조건 충족 시 진입 — 등록 시 사용자가 명시 선택하는 사전동의 구조 동일">
          <select value={entrySource}
            onChange={(e) => setEntrySource(e.target.value as 'price' | 'finq_condition')}
            className={`${selCls} flex-1`}>
            <option value="price">가격 조건 (1차매수가)</option>
            {/* ★엔진이 이 자산군의 일봉을 못 받으면 고르지 못하게 한다★ 그대로 등록하면
                서버가 400 을 내고(`_finq_condition_guard`), 설령 통과해도 조건이 영영
                발동하지 않는다. 옆의 '연동 준비중' 과 같은 방식으로 사유를 붙인다. */}
            <option value="finq_condition" disabled={!finqAssetOk}>
              {finqConditionEntryOptionLabel(assetClass)}
            </option>
            <option value="kiwoom_condition" disabled>영웅문 조건식 (키움) — 연동 준비중</option>
          </select>
        </Row>
        {/* ★인스턴스를 바꿔서 못 쓰는 자산군이 된 경우★ 드롭다운은 이미 고른 값을 그대로
            보여 준다(비활성 항목이어도). 그 상태로 두면 고객은 등록될 줄 알고 다 채운 뒤
            400 을 본다 — 여기서 먼저 말하고, 아래 조건식 UI 는 아예 내리지 않는다(고른
            것을 감추면 무엇 때문에 막혔는지 알 수 없다). */}
        {entrySource === 'finq_condition' && !!finqAssetNote && (
          <div className="bg-loss/10 border border-loss/40 rounded-md px-2.5 py-1.5 text-xxs text-loss leading-relaxed">
            {finqAssetNote}
          </div>
        )}
        {entrySource === 'finq_condition' && (
          <Row label="조건식" help="내 조건식(핀큐AI) — 충족 시 현재가로 진입. 1차매수가는 예상표 계산용">
            <select value={String(finqCondId)}
              onChange={(e) => setFinqCondId(e.target.value ? Number(e.target.value) : '')}
              className={`${selCls} flex-1`}>
              <option value="">조건식 선택…</option>
              {(finqConds ?? []).map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </Row>
        )}
        {entrySource === 'finq_condition' && finqConds !== null && finqConds.length === 0 && (
          <div className="bg-navy-800 border border-navy-600 rounded-md px-2.5 py-1.5 text-xxs text-slate-400 leading-relaxed">
            {/* ★로그아웃을 먼저 가른다★ 그때 `finqLoadError` 는 `401: {"detail":"Not
                authenticated"}` — 고객이 읽을 말이 아니고, 고칠 자리도 조건검색 탭이
                아니라 로그인이다(§178: 개발자 말을 고객 화면에 두지 않는다). */}
            {!loggedIn
              ? FINQ_CONDITION_LOGIN_NOTE
              : finqLoadError
              ? `조건식 목록 조회 실패: ${finqLoadError}`
              : '저장된 조건식이 없습니다 — 조건검색 탭에서 먼저 만들어주세요.'}
            {/* ★사유만 적고 끝내지 않는다★ 통신이 돌아와도 이 폼에는 다시 부를 자리가
                0곳이었다 — 판정은 `lib/finqConditionListRetry` 한 벌이다. 0건인 회
                (사유 없음)·로그아웃에는 안 그린다(눌러 봐야 같은 벽이다). */}
            {finqRetryShown && (
              <button type="button" onClick={retryFinqConds}
                className="mt-1.5 px-2 py-0.5 rounded border border-navy-500 bg-navy-700 text-xxs text-slate-200 hover:bg-navy-600">
                {FINQ_CONDITION_RETRY_LABEL}
              </button>
            )}
          </div>
        )}
        {/* 못 쓰는 자산군이면 적용범위 고지도 [지금 확인] 도 내린다 — 위의 붉은 사유가
            먼저 할 말이고, 확인을 눌러 봐야 같은 사유로 거절된다. */}
        {entrySource === 'finq_condition' && finqAssetOk && (
          <div className="space-y-1.5">
            {/* ★고객이 가장 자주 오해하는 지점★ 조건식이 잡는 종목을 사 주는 게 아니다 —
                엔진(`_finq_condition_met`)은 위에 적은 종목 하나의 일봉만 받아 그 종목이
                조건에 맞는지만 본다. 폰(`0ebdb215`)이 먼저 말하던 것을 PC 도 말한다. */}
            <div className="bg-navy-800 border border-alpha-600/40 rounded-md px-2.5 py-1.5 text-xxs text-slate-300 leading-relaxed">
              {finqConditionSymbolScopeNote()}
            </div>
            {/* 왜 못 누르는지를 **버튼 바로 위**에 둔다 — 위쪽 목록 상자가 이미 같은 말을
                하고 있으면 여기서는 침묵한다(`finqCheckGate.reason === null`). */}
            {finqCheckGate.reason && (
              <div className="bg-warn/10 border border-warn/30 rounded-md px-2.5 py-1.5 text-xxs text-warn leading-relaxed">
                ⚠️ {finqCheckGate.reason}
              </div>
            )}
            {/* [지금 확인] — 등록 전에 '이 종목으로 판정이 되기는 하는가' 를 엔진과 같은 길로 묻는다. */}
            <button
              type="button"
              onClick={onCheckFinqSymbol}
              disabled={finqCheckGate.disabled}
              className="w-full border border-navy-600 rounded-md px-2.5 py-1.5 text-xxs text-slate-200 hover:bg-navy-700 disabled:opacity-50"
            >
              {finqSymChecking ? '판정 중…' : '지금 이 종목으로 확인'}
            </button>
            {!!finqSymError && (
              <div className="bg-loss/10 border border-loss/40 rounded-md px-2.5 py-1.5 text-xxs text-loss leading-relaxed">
                판정하지 못했습니다: {finqSymError}
              </div>
            )}
            {/* ★누른 결과는 반드시 보인다★ 일봉을 못 받은 경우(`unknown`)도 그대로 띄운다 —
                눌렀는데 아무 말도 없으면 고객은 '아무 문제 없다' 로 읽는다(§178: 조용한 무동작 금지). */}
            {!!finqSymVerdict && (
              finqSymVerdict.workable ? (
                <div className="px-2.5 text-xxs text-slate-300 leading-relaxed">{finqSymVerdict.text}</div>
              ) : (
                <div className="bg-loss/10 border border-loss/40 rounded-md px-2.5 py-1.5 text-xxs text-loss leading-relaxed">
                  {finqSymVerdict.text}
                </div>
              )
            )}
          </div>
        )}

        {/* 1차매수가 [number+스핀] 원 */}
        <Row label="1차매수가" help="진입가 — 값 있으면 지정가 이하 매수, 비우면 즉시(시장가)">
          <div className="flex flex-1">
            <input type="number" step="any" value={entryPrice} placeholder="0 (비우면 시장가)"
              onChange={(e) => setEntryPrice(e.target.value)}
              className={`${inputCls} flex-1 rounded-r-none`} />
            <div className="flex flex-col border border-l-0 border-navy-600 rounded-r-md overflow-hidden">
              <button type="button" onClick={() => setEntryPrice((v) => String((Number(v) || 0) + 1))}
                className="px-1.5 text-slate-400 hover:text-bright hover:bg-navy-700 text-[0.625rem] leading-none flex-1">▲</button>
              <button type="button" onClick={() => setEntryPrice((v) => String(Math.max(0, (Number(v) || 0) - 1)))}
                className="px-1.5 text-slate-400 hover:text-bright hover:bg-navy-700 text-[0.625rem] leading-none flex-1">▼</button>
            </div>
          </div>
          {/* ★가격 단위★ 국내 선물·옵션은 계약 수가 아니라 지수 포인트(pt)다 */}
          <span className="text-xxs text-slate-500 shrink-0">{priceUnit}</span>
        </Row>

        {/* 매수전략 [하락폭▼][배수▼][회차▼][AI][연] */}
        <Row label="매수전략" help="하락폭마다 배수만큼 회차 물타기">
          {/* ★고정폭을 주지 마라(조각 ㋸⁗³ᵈ 실측)★ <select> 의 네이티브 드롭다운 화살표는
              Chromium 이 그리는 고정 위젯이라 22.4~22.9px 을 늘 먹고 **rem 을 안 따라간다.**
              그래서 4rem 을 박아 두면 100% 배율에서도 하락폭 20.3px · 배수 9.4px · 회차 9.1px 이
              잘렸다(12조합 전부). 폭을 내용에 맞추고 옵션 문구의 뜻 없는 `.0` 을 뺀다 —
              value 는 그대로라 백엔드로 가는 값은 한 글자도 안 바뀐다. */}
          <select value={dgap} onChange={(e) => setDgap(e.target.value)} className={`${selCls} w-auto`}
            title="하락폭(직전 차수 대비)">
            {['1.0', '2.0', '3.0', '5.0', '7.0', '10.0'].map((v) => (
              <option key={v} value={v}>-{v.replace(/\.0$/, '')}%</option>
            ))}
          </select>
          <select value={multi} onChange={(e) => setMulti(e.target.value)} className={`${selCls} w-auto`}
            title="배수">
            {['1', '2', '3', '4', '5'].map((v) => <option key={v} value={v}>{v}배</option>)}
          </select>
          <select value={String(limitStep)} onChange={(e) => setLimitStep(Number(e.target.value))} className={`${selCls} w-auto`}
            title="회차(최대 물타기 차수)">
            {[1, 2, 3, 4, 5, 10].map((v) => <option key={v} value={v}>{v}차</option>)}
          </select>
          <button type="button" onClick={() => setOptAi((v) => !v)}
            className={`px-2 py-1 rounded-md text-xxs font-semibold shrink-0 ${optAi ? 'bg-alpha-500 text-white' : 'bg-navy-800 border border-navy-600 text-slate-400'}`}
            title="AI 보조 매수(표시용)">AI</button>
          <button type="button" onClick={() => setOptCont((v) => !v)}
            className={`px-2 py-1 rounded-md text-xxs font-semibold shrink-0 ${optCont ? 'bg-alpha-500 text-white' : 'bg-navy-800 border border-navy-600 text-slate-400'}`}
            title="연속 차수 매수 허용(표시용 — 다은 차수는 「하락폭」만큼 떨어지면 매수된다)">연</button>
        </Row>

        {/* 보유정보 */}
        <Row label="보유정보">
          <span className="text-xxs text-slate-500 font-mono">-주 · -원 · -</span>
        </Row>
      </div>

      {/* 1회 투입금 (구 알파는 회차당 투입금 개념 — 상한과 별개로 명시) */}
      <Row label="1회 투입금" help="한 차수당 매수 금액 (배수의 기준)">
        <input type="number" step="10000" value={pdAmt}
          onChange={(e) => { setPdAmt(e.target.value); setSizePrefillNote(null) }} className={`${inputCls} flex-1`} />
        <span className="text-xxs text-slate-500 shrink-0">{sizeUnit}</span>
      </Row>
      {/* 마켓 복제가 넘긴 투입금을 못 넣은 사유 — 칸 옆의 단위와 나란히 읽힌다. */}
      {sizePrefillNote && (
        <p className="px-2 pb-1 text-xxs leading-snug text-amber-300/90">{sizePrefillNote}</p>
      )}

      {/* ★복제한 템플릿이 ⟪지정가 청산⟫ 일 때만 선다★ 이 폼에 청산 주문 칸이 없어
          고객이 그 설정을 확인할 자리가 0곳이다 — 몰래 등록하지 않는다(§178).
          ★자리★ 익절·손절 칸은 ⟪상세설정⟫ 을 펴야 보이므로(기본 접힘) 거기 적으면
          대부분의 고객에게 0픽셀이다. 늘 보이는 이 자리, 같은 마켓 복제 고지
          (`sizePrefillNote`) 바로 아래에 세운다. 색·상자는 이 폼이 이미 쓰는
          주의 상자와 같은 클래스다. 시장가 템플릿·칸 없는 옛 게시본·복제가 아닌
          등록에서는 `null` 이라 ★0픽셀★ 이다. */}
      {marketExitNote && (
        <p className="mx-2 mb-1 bg-warn/10 border border-warn/30 rounded-md px-2.5 py-1.5 text-xxs text-warn leading-relaxed">
          {marketExitNote}
        </p>
      )}

      {/* ★등록 전에 한도를 말한다(조각 `ᵈʳᵛ-ˢᵗʳᵒʳᵈˡⁱᵐ`)★ 자리는 ⟪1회 투입금 칸 바로 아래⟫ 다 —
          고객이 고칠 값이 그 칸이고, 「예상필요금액」 줄은 ★상세설정을 펴야 보이는 자리★
          (기본 접힘)라 거기 적으면 대부분의 고객에게 0픽셀이다.
          색·상자는 이 폼이 ★이미 쓰는★ 미리보기 차단 안내와 같은 클래스다. */}
      {orderLimitNote && (
        <p className="mx-2 mb-1 bg-warn/10 border border-warn/30 rounded-md px-2.5 py-1.5 text-xxs text-warn leading-relaxed">
          {orderLimitNote}
        </p>
      )}

      {/* ★일일 매수 한도 줄 — 종목당 줄 바로 아래, 같은 상자 꼴(조각 `ᵈʳᵛ-ᵈˡʸˡⁱᵐᶜᵘᵐ`)★
          여기 서는 이유도 같다 — 고객이 고칠 값(1회 투입금·차수·배수)이 이 칸 주변이고,
          「예상필요금액」 줄은 상세설정을 펴야 보인다(기본 접힘). */}
      {dailyLimitNote && (
        <p className="mx-2 mb-1 bg-warn/10 border border-warn/30 rounded-md px-2.5 py-1.5 text-xxs text-warn leading-relaxed">
          {dailyLimitNote}
        </p>
      )}

      {/* ★예수금 줄 — 한도 둘 바로 아래, 같은 상자 꼴(조각 `ᵈʳᵛ-ˢᵗʳᵈᵉᵖ`)★
          자리가 같은 이유도 같다 — 고객이 고칠 값(1회 투입금·회차·배수)이 이 칸 주변이고,
          「예상필요금액」 줄은 상세설정을 펴야 보인다(기본 접힘). 한도 줄과 다른 사실을
          말하므로 한 자리에 함께 설 수 있다 — 위는 ⟪등급 한도⟫, 이것은 ⟪지갑⟫ 이다. */}
      {depositNote && (
        <p className="mx-2 mb-1 bg-warn/10 border border-warn/30 rounded-md px-2.5 py-1.5 text-xxs text-warn leading-relaxed">
          {depositNote}
        </p>
      )}

      {/* 강조 바: 목표/보유 요약 + 상세설정 토글 (크림슨 톤)
          ★값을 잘라 덮지 않는다★ 예전엔 `목표: …% · 보유: …` 를 한 칸에 넣고
          `truncate` 로 넘침을 덮었다. 이 폼이 서는 주문열은 기본 260px · 최소 220px
          (`useLayoutStore.ts` COLUMN_PRESETS / COL_MIN_RIGHT) 이고, 본문 `p-3` · 버튼 `px-3` ·
          오른쪽 `상세설정 ▼`(text-xs=14px, shrink-0) 을 뺀 왼쪽 칸은 **80~120px** 뿐이다.
          그 안에 들어가는 것은 `목표: 10% ·` 까지라 — **등록될 보유/손절이 화면에서
          사라졌다.** 바로 그 값이 거짓말을 하지 않게 하려고 위 `holdLabel` 을 둔 것인데,
          정작 고객은 그걸 읽을 수 없었다.
          ★줄을 나눠 폭 안에 넣는다★ 짧은 `목표` 는 토글과 같은 줄에, `보유` 는 제 줄을 쓴다.
          값은 `whitespace-nowrap` — 폭이 모자라도 **숫자 중간을 끊지 않고** 통째로 내린다. */}
      <button type="button" onClick={() => setDetailOpen((v) => !v)}
        className="w-full flex flex-col gap-0.5 px-3 py-2 rounded-md bg-alpha-900/40 border border-alpha-500/40 text-xs text-alpha-200 hover:bg-alpha-900/60 transition-colors">
        <span className="w-full flex items-baseline justify-between gap-2">
          <span className="whitespace-nowrap">목표: <b className="text-alpha-100">{target || 0}%</b></span>
          <span className="font-semibold shrink-0">상세설정 {detailOpen ? '▲' : '▼'}</span>
        </span>
        <span className="w-full flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="shrink-0">보유:</span>
          <b className="ml-auto whitespace-nowrap text-right text-alpha-100">{holdLabel}</b>
        </span>
      </button>

      {/* ── B. 상세설정 (펼침) ─────────────────────────────────────── */}
      {detailOpen && (
        <div className="rounded-md border border-navy-700 bg-navy-900/60 p-2.5 space-y-2.5">
          {/* 회차 탭 [1차]~[5차] (활성=크림슨) */}
          <div>
            <div className="flex gap-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" onClick={() => setActiveTier(n)}
                  className={`flex-1 py-1 rounded-md text-xxs font-semibold ${activeTier === n ? 'bg-alpha-500 text-white' : 'bg-navy-800 border border-navy-600 text-slate-400 hover:border-alpha-500/60'}`}>{n}차</button>
              ))}
            </div>
            <div className="text-[0.625rem] text-slate-500 mt-1">현재 전 회차 공통 적용 — 회차별 개별저장은 후속</div>
          </div>

          {/* 목표선 [number]% + 보유수량 dropdown */}
          <Row label="목표선" help="평균단가 대비 +N% 도달 시 익절">
            <input type="number" step="0.5" value={target} onChange={(e) => setTarget(e.target.value)}
              className={`${inputCls} w-[4.5rem] text-profit`} />
            <span className="text-xxs text-slate-500">%</span>
            <select value={holdQty} onChange={(e) => setHoldQty(e.target.value)} className={`${selCls} ml-auto w-[5.75rem]`}
              title="보유수량 (100 미만이면 절반익절)">
              {['100', '75', '50', '25'].map((v) => <option key={v} value={v}>{v}%</option>)}
            </select>
          </Row>

          {/* 보유선 dropdown + [완] */}
          {/* ★`fill` + `basis-[max-content]` — 고른 값이 ⟪0글자⟫ 보이던 것을 닫는다(2026-10-14 실측)★
              `_measure_holdlinesel.cjs`(주문열 260·240·220px × 큰글씨 100~145% × 모드 두 갈래):
              이 행은 셀렉트 뒤에 ⟪보유선 %⟫ 입력칸(`w-[4rem]`)과 ⟪완⟫ 버튼이 ★같은 줄에★ 서고,
              셀렉트는 `flex-1`(= `flex-basis:0%`)이라 ⟪남은 폭⟫ 만 받는다 ⟹ 폼 기본 모드
              (`목표가보유선`, 입력칸이 서는 회)에서 셀렉트가 31.8~97.6px 로 눌려
              ★12회 중 8회는 고른 값이 한 글자도 안 보였다★(col260·130% 부터 0자 ·
              주문열 220px·145% 는 거기에 행 밖으로 10.97px 삐져나갔다).
              `basis-[max-content]` 는 ⟪가장 긴 선택지가 다 보이는 폭⟫ 을 기준으로 줄을 접게 해,
              좁으면 입력칸·버튼이 다음 줄로 내려가고 셀렉트가 행 폭을 통째로 받는다
              (실측: 삐져나감 0px · 12회 중 11회 6글자 전부 · 최악 220px·145% 도 5글자).
              ★넓은 회는 한 픽셀도 안 바뀐다★ 모달 720px 8회 전부 종전과 같은 폭이고,
              입력칸이 없는 회(`손절선사용`·`자동보유선`)도 여유가 있으면 한 줄 그대로다. */}
          <Row label="보유선" fill help="목표가보유선: 진입가 -N%까지 버팀(손절선 대체). 손절선사용: 아래 손절선 적용. 자동보유선: 고점서 계단식 익절(비중 축소).">
            <select value={holdLineMode} onChange={(e) => setHoldLineMode(e.target.value as '목표가보유선' | '손절선사용' | '자동보유선')}
              className={`${selCls} flex-1 basis-[max-content]`}>
              <option value="목표가보유선">목표가보유선</option>
              <option value="손절선사용">손절선사용</option>
              <option value="자동보유선">자동보유선</option>
            </select>
            {holdLineMode === '목표가보유선' && (
              <input type="number" step="0.5" value={holdv} placeholder="%"
                onChange={(e) => setHoldv(e.target.value)} className={`${inputCls} w-[4rem]`} title="보유선 %" />
            )}
            <button type="button" onClick={() => setHoldDone((v) => !v)}
              className={`px-2 py-1 rounded-md text-xxs font-semibold shrink-0 ${holdDone ? 'bg-alpha-500 text-white' : 'bg-navy-800 border border-navy-600 text-slate-400'}`}
              title="완료 처리">완</button>
          </Row>

          {/* #8 자동보유선 설정 — 계단식 트레일링 익절 파라미터 */}
          {holdLineMode === '자동보유선' && (
            <div className="rounded-md bg-alpha-900/30 border border-alpha-500/30 px-2.5 py-2 space-y-1.5">
              <div className="text-[0.625rem] text-alpha-200 leading-snug">
                고점에서 계단식 익절 — 목표가 도달 시 남은 비중의 일부를 매도하고 목표가를 자동 상향, 직전 목표가 아래(한 단계)로 하락 시 전량 청산합니다.
              </div>
              <div className="flex items-center gap-2 flex-wrap text-xxs">
                <label className="flex items-center gap-1">첫 목표가
                  <input type="number" step="0.5" value={autoFirst} onChange={(e) => setAutoFirst(e.target.value)} className={`${inputCls} w-[3.5rem]`} />%</label>
                <label className="flex items-center gap-1">상향 스텝
                  <input type="number" step="0.5" value={autoStep} onChange={(e) => setAutoStep(e.target.value)} className={`${inputCls} w-[3.5rem]`} />%</label>
                <label className="flex items-center gap-1">매도비중
                  <input type="number" step="5" value={autoScale} onChange={(e) => setAutoScale(e.target.value)} className={`${inputCls} w-[3.5rem]`} />%</label>
              </div>
              {/* ★그 「한 단계 아래」가 몇 %인지 이 폼은 0글자로 두었다★ 위 문장은 규칙만
                  말하고 숫자를 말하지 않는데, 첫 목표에 닿는 순간 생기는 청산선은 바로
                  옆 두 칸으로 이미 정해진다(`first - step` · 엔진 `:4811`). 기본값(3/3)에서
                  그 선은 **본전(0%)** 이고 상향 스텝을 첫 목표가보다 크게 적으면
                  **손실 구간**이다 — 자동보유선을 켜면 목표선·절반매도·트레일링·보유선이
                  모두 평가되지 않고 하드 손절만 병행하므로, 고객은 그 숫자를 **등록 전에**
                  봐야 한다. 문자열은 폰과 한 벌이다(`lib/autoHoldNote.ts`). */}
              {autoHoldFirstFloorNote(autoHoldFloorIn) && (
                <div className={`text-[0.625rem] leading-snug ${(autoHoldFloorPct(autoHoldFloorIn) ?? 0) < 0 ? 'text-loss' : 'text-warn'}`}>
                  ⚠ {autoHoldFirstFloorNote(autoHoldFloorIn)}
                </div>
              )}
            </div>
          )}

          {/* 분할매수 [n]회 [n]초 */}
          <Row label="분할매수" help="한 차수를 여러 번 나눠 체결(1=한번에)">
            <input type="number" step="1" value={bcnt} onChange={(e) => setBcnt(e.target.value)} className={`${inputCls} w-[3.5rem]`} />
            <span className="text-xxs text-slate-500">회</span>
            <input type="number" step="1" value={bsec} onChange={(e) => setBsec(e.target.value)} className={`${inputCls} w-[3.5rem]`} />
            <span className="text-xxs text-slate-500">초</span>
          </Row>

          {/* 분할매도 [n]회 [n]초 */}
          <Row label="분할매도" help="청산을 여러 번 나눠 체결">
            <input type="number" step="1" value={scnt} onChange={(e) => setScnt(e.target.value)} className={`${inputCls} w-[3.5rem]`} />
            <span className="text-xxs text-slate-500">회</span>
            <input type="number" step="1" value={ssec} onChange={(e) => setSsec(e.target.value)} className={`${inputCls} w-[3.5rem]`} />
            <span className="text-xxs text-slate-500">초</span>
          </Row>

          {/* 손절선 [number]% (?) */}
          <Row label="손절선" help="(최종매수 후) 평균단가 대비 -N% 도달 시 전량 손절">
            <input type="number" step="0.5" value={cut} onChange={(e) => setCut(e.target.value)}
              className={`${inputCls} w-[4.5rem] text-loss`} />
            <span className="text-xxs text-slate-500">%</span>
          </Row>

          {/* ★청산 주문 — 시장가로 던지는가 그 시점 조회가에 지정가로 거는가★
              2026-10-14 까지 이 폼에는 이 칸이 ⟪0개⟫ 였다(조각 `ᵈʳᵛ-ᵐᵏᵗᵉˣᶜˡⁿ` ㊀) —
              등록 본문이 `use_market_exit` 에 `true` 를 못박았으므로 PC 로 등록한 전략은
              ★전부 시장가 청산★ 이었고, 직전 조각이 ⟪지정가 템플릿의 복제값⟫ 을
              살린 뒤에도 그것을 고칠 자리가 이 앱에 0곳이었다(모바일 앱뿐이었다).
              ★자리★ 청산이 ⟪어느 선에서⟫ 나가는가를 정하는 줄들(목표선·보유선·
              손절선·분할매도) 바로 아래 — ⟪어떻게⟫ 나가는가는 그 넷 전부에 걸린다.
              ★기본값은 종전 그 값(시장가)이다★ 이 칸을 안 건드린 등록의 요청 본문은
              어제와 한 바이트도 같다.
              ★어휘를 새로 짓지 않았다★ 두 갈래의 글자는 마켓 상세 설정 표가 쓰는
              그 한 벌이다(`MARKET_EXIT_FORM_CHOICES` → `marketExitRowVerdict`). */}
          <Row label="청산 주문" fill help="익절·손절·트레일링·보유선·절반매도·자동보유선·분할매도·종가매도 청산이 모두 이 방식으로 나갑니다. 시장가는 즉시 나갑니다(권장). 지정가는 그 시점의 조회가에 걸어 두므로 가격이 그 아래로 지나가면 체결되지 않고 보유가 그대로 남습니다.">
            <select value={marketExit ? '1' : '0'}
              onChange={(e) => { setMarketExit(e.target.value === '1'); setMarketExitNote(null) }}
              className={`${selCls} flex-1`}>
              {MARKET_EXIT_FORM_CHOICES.map((c) => (
                <option key={c.sent ? '1' : '0'} value={c.sent ? '1' : '0'}>{c.label}</option>
              ))}
            </select>
          </Row>
          {/* ★칸이 괄호를 자른다 — 그래서 그 말을 칸 아래에 적는다(2026-10-14 실측)★
              이 칸이 받는 폭은 주문열에서 142.22~202px 인데 지정가 쪽 선택지 글말이
              다 보이려면 209~292.19px 이 필요하다(`_measure_mktexitsel.cjs` ·
              주문열 3프리셋+모달 × 배율 4) — `<select>` 는 말줄임표도 없이 잘라서
              220px열·145% 에서는 ★18자 중 6자★ 만 남는다. ⟪지정가⟫ 세 글자는 32회
              전부에서 보이므로 어느 쪽인지는 가려지지 않지만 ★왜 위험한지가 잘려
              나간다★. 글자는 `marketExitFieldNote` 한 벌에서 온다.
              ★복제 고지와 자리가 다르다★ 복제 고지는 [상세설정] 이 접힌 고객에게도
              보이도록 「1회 투입금」 아래에 서고, 이 줄은 칸을 보고 있는 고객 앞이다.
              ★기본값(시장가)에서는 0픽셀★ 이다 — 복제가 아닌 평소 등록 화면은
              한 픽셀도 안 바뀐다. */}
          {marketExitFieldNote(marketExit) && (
            <p className="text-xxs leading-snug text-amber-300/90">{marketExitFieldNote(marketExit)}</p>
          )}

          {/* 반복매매 dropdown + 최대 반복 횟수
              ★2026-10-08 — 이 폼에는 「최대 반복 횟수」 칸이 ⟪0개⟫ 였다(조각 `ᵈʳᵛ-ʳᶜʸᶜᵖᶜ`)★
              `recursive` 만 보내고 `recursive_max_cycles` 는 한 번도 안 보냈으므로
              백엔드 기본값 0 이 실렸고, 엔진의 `if s.recursive_max_cycles and …`
              (`scheduled_strategy_engine.py:4898`)는 0 을 falsy 로 보아 한도 비교를
              **아예 하지 않는다** ⟹ PC 로 등록한 반복 전략은 전부 ★청산할 때마다
              만료일까지 끝없이 다시 진입★ 했고, 고객이 그것을 「3회만」 으로 줄일 길이
              화면에 0곳이었다. 같은 칸은 폰 등록 화면에 진작부터 있었다.
              ★어휘를 새로 짓지 않았다★ 「최대 반복 횟수」·「회」·「0 = 무제한」 은 폰
              화면(`alpha-mobile/app/scheduled-new.tsx`)이 쓰는 그 말이다. */}
          <Row label="반복매매" help="청산 후 만료 전까지 자동으로 다시 시작">
            <select value={recursive ? '사용' : '사용안함'} onChange={(e) => setRecursive(e.target.value === '사용')}
              className={`${selCls} flex-1`}>
              <option value="사용안함">사용안함</option>
              <option value="사용">사용</option>
            </select>
          </Row>
          {/* ★사용 으로 바꾼 고객에게만 보인다★ 꺼 둔 고객의 화면은 한 픽셀도 안 바뀐다 —
              등록도 그때는 0 을 고정으로 싣는다. 빈칸은 `placeholder="0"` 이 ⟪실릴 수⟫ 를
              직접 보여 주고, 그 0 의 뜻은 `help` 가 적는다(폰과 같은 말이다). */}
          {recursive && (
            <Row label="최대 반복 횟수" help={`청산 후 다시 진입할 최대 바퀴 수입니다. 0(빈칸)은 만료일까지 무제한으로 반복합니다. ${FORM_SAVE_RECURSIVE_MAX.min}~${FORM_SAVE_RECURSIVE_MAX.max}회만 등록됩니다.`}>
              <input type="number" step="1" min={FORM_SAVE_RECURSIVE_MAX.min} max={FORM_SAVE_RECURSIVE_MAX.max}
                value={rmax} onChange={(e) => setRmax(e.target.value)} placeholder="0"
                className={`${inputCls} w-[4.5rem]`} />
              <span className="text-xxs text-slate-500">회</span>
              <span className="text-xxs text-slate-500">
                {formSentRecursiveMaxCycles(rmax) === 0 ? '0 = 만료까지 무제한' : `${formSentRecursiveMaxCycles(rmax)}바퀴까지`}
              </span>
            </Row>
          )}

          {/* 주문 접수 시간대(국내주식) — 엔진이 이 값으로 «몇 시까지 조건을 보고
              주문을 낼지» 를 가른다(`_kr_offhours_note`). 여태 폼이 이 값을 안 보내
              모든 전략이 `auto` 였고, 그래서 15:30 에 장이 닫힌 뒤에도 20:00 까지
              주문이 나갔다 — 상태바는 그 시간에 「장 마감」이라고 적는다.
              ★체결 거래소를 지정하는 칸이 아니다★ 실제 체결 장소는 증권사가 정한다.
              그렇게 말하면 없는 기능을 있다고 적는 것이 된다(§178). */}
          {isStock && (
            <Row label="주문 접수" help="이 전략이 조건을 보고 주문을 내는 시간대입니다. 정규장만 고르면 15:30 이후에는 주문하지 않습니다. 실제 체결 거래소는 증권사가 정합니다.">
              <select value={venuePick} onChange={(e) => setVenue(e.target.value as ScheduledVenueFormChoice)}
                className={`${selCls} flex-1`}>
                {venueChoices.map((c) => (
                  <option key={c} value={c}>{scheduledVenueChoiceLabel(c)}</option>
                ))}
              </select>
            </Row>
          )}
          {/* ★그 날만 시간표가 다른 날, 위 셀렉트의 숫자는 거짓이다★
              수능일(2026-11-19)에 KRX 는 10:00~16:30 · NXT·SOR 는 10:00~20:00 이다
              (`app/core/venues.py` `hours_on`). 그 날 셀렉트만 읽고 등록한 고객은
              ⑴ 08:00(또는 09:00)에 접수될 것으로 기다리고 ⑵ 「정규장만」 을 고르면
              15:30 에 끝난 줄 알고 **실제로 열려 있는 한 시간**을 안 쓴다.
              ★PC 가 날짜를 세지 않는다(§178)★ 서버 `hours_today` 를 그대로 옮기는
              `scheduledVenueTodayNote` 한 벌이다 — 평소와 같은 날·시간표를 모르는
              venue·아직 못 받은 회·그 줄이 응답에 없는 회는 **전부 0픽셀**이다. */}
          {isStock && (() => {
            const todayNote = scheduledVenueTodayNote(assetClass, venuePick, venueRows)
            if (!todayNote) return null
            return (
              <p className="px-0.5 text-xxs leading-snug text-warn font-semibold break-words">{todayNote}</p>
            )
          })()}
          {/* ★고른 칸이 이 계좌의 증권사로 통하는지 대조해서 말한다★
              기본값 `auto`(SOR)는 20:00 까지 주문을 내는데, 그 계좌의 증권사가
              넥스트레이드 회원이 아니면 15:30 이후 주문이 거절되고 3연속이면
              전략이 영구 정지된다. 판정은 `nxtVenueNote` 한 벌에 있다 —
              화면에서 계산하지 않는다. 목록을 못 받았으면 아무것도 안 그린다(§178). */}
          {isStock && (() => {
            const note = nxtVenueNote({
              assetClass,
              venue: venuePick,
              brokerType: activeInst?.brokerType,
              members: nxtMembers,
              membersFailed: nxtMembersFailed,
              label: nxtVenueLabel(activeInst),
            })
            if (!note) return null
            return note.tone === 'warn' ? (
              <div className="bg-loss/10 border border-loss/40 rounded-md px-2.5 py-1.5 text-xxs text-loss leading-relaxed">
                ⚠ {note.text}
              </div>
            ) : (
              <p className="px-0.5 text-xxs leading-snug text-slate-400">{note.text}</p>
            )
          })()}

          {/* 국내주식 종가매도 + 만료 */}
          <div className="flex items-center gap-3 flex-wrap pt-0.5">
            {isStock && (
              <label className="flex items-center gap-1.5 text-xxs text-slate-400 cursor-pointer">
                {/* 종가매수/매도는 상호배타(C-2) — 하나 켜면 다른 하나는 꺼진다 */}
                <input type="checkbox" checked={buyAtClose} onChange={(e) => { setBuyAtClose(e.target.checked); if (e.target.checked) setSellAtClose(false) }} className="accent-alpha-500" />
                종가매수<Help text="장 마감 시각(창 15분) 시장가로 진입" />
              </label>
            )}
            {isStock && (
              <label className="flex items-center gap-1.5 text-xxs text-slate-400 cursor-pointer">
                <input type="checkbox" checked={sellAtClose} onChange={(e) => { setSellAtClose(e.target.checked); if (e.target.checked) setBuyAtClose(false) }} className="accent-alpha-500" />
                종가매도<Help text="장 마감 시각에 시장가로 청산" />
              </label>
            )}
            <div className="flex items-center gap-1.5 ml-auto">
              <span className="text-xxs text-slate-500">만료</span>
              <input type="number" value={expireDays} onChange={(e) => setExpireDays(e.target.value)}
                className={`${inputCls} w-12`} />
              <span className="text-xxs text-slate-500">일</span>
            </div>
          </div>
          {/* ★이 폼에는 마감 시각을 고르는 칸이 0개다(§178 · 조각 ᵈʳᵛ-ᶜˡˢᵗᵐᶠˣᵈ ㊂ᵇ)★
              `close_time_kst` 를 안 보내 백엔드 기본값 15:20 으로 등록된다. 폰 등록 폼의
              「이 시각은 그대로입니다」 를 그대로 베끼면 가리키는 칸이 없는 문장이 된다 —
              PC 는 몇 시로 등록되는지부터 말한다. 판정·문구는
              `lib/strategyFormCloseTimeNote.ts` 한 벌이고, 두 토글이 다 꺼지면 침묵한다. */}
          {isStock && (() => {
            const note = strategyFormCloseTimeNote({ assetClass, buyAtClose, sellAtClose })
            if (!note) return null
            return <p className="px-0.5 text-xxs leading-snug text-warn break-words">🕒 {note}</p>
          })()}

          {/* 예상 테이블 + 하단 요약 */}
          <PreviewTable />
          {/* ★값이 없으면 줄 자체를 띄우지 않는다★ 예전엔 `-` 만 적힌 줄이 늘 떠
              있어, 계산이 끝난 화면인지 아직 시작도 안 한 화면인지 구분되지 않았다. */}
          {/* ★값을 잘라 덮지 않는다★ 이 두 줄은 `truncate` 로 넘침을 덮고 있었다.
              같은 주문열 폭에서 재 보면(위 요약 바와 같은 계산): 260 − 2(.panel)
              − 24(본문 p-3) − 2(이 상자 테두리) − 20(p-2.5) = **212px**,
              compact·드래그 최소 220px 에서는 **172px**. 라벨 6자(text-xxs=12px 전각)
              72px 과 gap-2 8px 을 빼면 값 칸은 **132 / 92px** 뿐이다.
              `약 10,000,000원` 은 같은 12px 모노(0.6em → 7.2px/자)로 103.2px —
              **최소 폭에서 `약 10,000,00…` 로 잘려 1,000만인지 100만인지 읽을 수
              없었다.** 등록을 누르면 실제로 빠져나가는 금액이다(§178).
              ★스크롤로 덮지 않는다★ 값이 라벨 옆에 못 들어가면 `flex-wrap` 이
              **통째로 아랫줄로** 내린다 — 숫자 중간은 절대 끊지 않는다.
              들어가는 폭에서는 `ml-auto` 가 `justify-between` 과 같은 자리에 놓아
              전과 픽셀 단위로 같다. 수치·계산은 0줄 변경, 배치만이다. */}
          {preview.rows.length > 0 && (
            <div className="space-y-0.5 pt-0.5 text-xxs">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <span className="shrink-0 text-slate-400">예상손절가격</span>
                <span className="ml-auto whitespace-nowrap text-right font-mono tabular-nums text-loss">
                  {scheduledPriceText(preview.stopPrice, assetClass)}
                </span>
              </div>
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <span className="shrink-0 text-slate-400">예상필요금액</span>
                <span className="ml-auto whitespace-nowrap text-right font-mono tabular-nums text-slate-200">
                  {amountApplies ? `약 ${dcaAmountText(preview.totalAmount, sizeType, assetClass)}` : '—'}
                </span>
              </div>
            </div>
          )}
          {/* 금액을 안 적은 이유를 밝힌다 — 빈칸만 두면 고객은 계산이 고장난 줄 안다(§178). */}
          {!amountApplies && preview.rows.length > 0 && (
            <p className="text-[0.625rem] text-slate-500 leading-relaxed">{DCA_CONTRACT_AMOUNT_NOTE}</p>
          )}
        </div>
      )}

      {/* 기본 예상 테이블 (상세 접힘 상태에서도 회차 미리보기 노출) */}
      {!detailOpen && <PreviewTable />}

      {/* 과거 성과 미리보기 — 읽기 전용(등록과 별개). 현재 종목·조건으로 백테스트. */}
      {/* 왜 못 누르는지를 **버튼 바로 위**에 둔다 — 배너·부제는 화면 맨 위라 긴 폼을
          끝까지 스크롤하면 보이지 않는다. 자산군 사유는 아래 상자에 이미 있으므로
          여기서 두 번 말하지 않는다(`previewGate.reason === null`). */}
      {previewGate.reason && (
        <p className="bg-warn/10 border border-warn/30 rounded-md px-2.5 py-1.5 text-xxs text-warn leading-relaxed">
          ⚠️ {previewGate.reason}
        </p>
      )}
      <button type="button" onClick={handlePreview} disabled={previewGate.disabled}
        className="w-full py-2 border border-alpha-500/50 text-alpha-200 hover:bg-alpha-900/40 text-xs font-semibold rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-transparent">
        📊 과거 성과 미리보기
      </button>
      {/* ★누르기 전에 말한다★ 눌러도 같은 사유로 멈춘다 — 왜 이 조합에서는 성과를
          내 주지 않는지 버튼 옆에서 먼저 읽게 한다(위 붉은 사유는 폼 위쪽에 있다). */}
      {!!previewBlockNote && (
        <div className="bg-loss/10 border border-loss/40 rounded-md px-2.5 py-1.5 text-xxs text-loss leading-relaxed -mt-1">
          {previewBlockNote}
        </div>
      )}
      <p className="text-[0.625rem] text-slate-500 leading-relaxed -mt-1">
        과거 데이터 기준 참고 통계이며 미래 수익을 보장하지 않습니다.
      </p>

      {/* 서버가 거절할 값이면 누르기 전에 말한다 — 이 상자가 뜨면 [등록]은 막힌다. */}
      {rejectNotes.length > 0 && (
        <ul className="bg-warn/10 border-2 border-warn/30 rounded-md px-2.5 py-1.5 text-xxs text-warn font-medium leading-relaxed space-y-1">
          {rejectNotes.map((n) => (
            <li key={n}>
              {splitBoldParts(n).map((part, i) => (
                part.bold ? <b key={i}>{part.text}</b> : <span key={i}>{part.text}</span>
              ))}
            </li>
          ))}
        </ul>
      )}

      {/* 등록하면 입력칸과 다른 값이 실리는 경우, 누르기 전에 그 자리에서 말한다. */}
      {[...saveNotes, ...holdQtyFracNotes, ...holdQtyFloorNotes, ...exitMinOrderNotes, ...autoHoldMinOrderNotes, ...halfSellMinOrderNotes, ...splitBuySessionNotes, ...leverageNotes].length > 0 && (
        <ul className="bg-warn/10 border border-warn/30 rounded-md px-2.5 py-1.5 text-xxs text-warn leading-relaxed space-y-1">
          {[...saveNotes, ...holdQtyFracNotes, ...holdQtyFloorNotes, ...exitMinOrderNotes, ...autoHoldMinOrderNotes, ...halfSellMinOrderNotes, ...splitBuySessionNotes, ...leverageNotes].map((n) => (
            <li key={n}>
              {splitBoldParts(n).map((part, i) => (
                part.bold ? <b key={i}>{part.text}</b> : <span key={i}>{part.text}</span>
              ))}
            </li>
          ))}
        </ul>
      )}

      {/* 왜 못 누르는지를 **버튼 바로 위**에 둔다 — 배너(인라인)·부제(모달)는 화면
          맨 위라 긴 폼을 끝까지 스크롤하면 보이지 않는다. 문구는 배너와 같은 말이다. */}
      {submitGate.reason && (
        <p className="bg-warn/10 border border-warn/30 rounded-md px-2.5 py-1.5 text-xxs text-warn leading-relaxed">
          ⚠️ {submitGate.reason}
        </p>
      )}

      {/* 등록 버튼 — 크림슨, 하단 전폭 (구 알파 '수정/등록' 위치) */}
      {inline ? (
        <button onClick={handleSave} disabled={submitGate.disabled}
          className="w-full py-2.5 bg-alpha-500 hover:bg-alpha-600 text-white text-sm font-bold rounded-lg transition-colors disabled:opacity-50">
          {submitting ? '등록 중...' : '등록'}
        </button>
      ) : (
        <div className="flex items-center justify-between pt-1">
          <button onClick={() => onDone?.()} className="px-6 py-2 bg-navy-800 hover:bg-navy-700 border border-navy-600 text-slate-300 text-sm rounded-lg transition-colors">취소</button>
          <button onClick={handleSave} disabled={submitGate.disabled}
            className="px-8 py-2 bg-alpha-500 hover:bg-alpha-600 text-white text-sm font-bold rounded-lg transition-colors disabled:opacity-50">
            {submitting ? '등록 중...' : '등록'}
          </button>
        </div>
      )}

      {/* 과거 성과 미리보기 모달 (읽기 전용) */}
      <BacktestPreviewModal
        open={previewOpen}
        request={previewReq}
        label={hname.trim() ? `${hname.trim()} (${shcode.trim()})` : shcode.trim()}
        approxNotes={previewNotes}
        approxSubject="설정"
        onClose={() => setPreviewOpen(false)}
      />
    </div>
  )
}

// S12 — 조건검색 탭 (회장님 지시 2026-07-09)
// ============================================================================
// 좌측: 조건 빌더(지표 드롭다운+연산자+값+기간) + 저장 목록(프리셋 구분 표기)
// 우측: 스캔 결과 테이블(종목/스캔 시세/근거값) + 행별 [등록]→[예/아니오] 간편등록
//
// ⚠️ 설계 원칙(지시서): 키움 API 로는 조건식 '생성'이 불가(HTS 전용)하므로
//    "직접 입력"은 핀큐AI 자체 조건검색 엔진(백엔드 /api/condition)으로 구현.
//    '영웅문 조건식(키움)' 섹션은 S8·S9 완성 전까지 "연동 준비중" 정직 표기만.
// ⚠️ 법적: 스캔은 READ-ONLY 감시. 조건 충족 → 자동 주문 경로 없음.
//    등록은 행별 [예/아니오] → 기존 ScheduledStrategy(사전동의) 경로만.
// §178: "조건검색 결과는 매수추천이 아닙니다" 명시. 용어: 조건검색·시스템트레이딩.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { getAuthToken, type BacktestSimRequest } from '../../api/backend'
import { toastSuccess, toastError } from '../Toast'
import BacktestPreviewModal from '../trading/BacktestPreviewModal'
import { CONDITION_SIM_EXIT, templateSimApproxNotes } from '../../lib/scheduledEntry'
import { conditionRuleJoinLabel, conditionRuleSummaryJoin } from '../../lib/conditionRuleJoin'
import {
  listConditions, createCondition, updateCondition, deleteCondition, scanCondition,
  INDICATORS, OPS, ruleSummary,
  type ConditionDto, type PresetDto, type ConditionRule, type ConditionUniverse,
  type ScanResponse, type ScanResultItem, type ScanSymbol,
  fetchHoldingsSymbols, type HoldingSymbol, type HoldingUnsupported,
  type HoldingsSymbolsResponse,
} from './conditionApi'
import { loadWatchlist, WATCHLIST_EVENT } from '../../lib/watchlist'
import { WATCHLIST_EMPTY_SCAN_TEXT } from '../../lib/watchlistTabGuide'
import {
  mergeHoldingScope, holdingScopeBreakdown, paperHoldingsGapNotice,
  liveHoldingsUnreadReason, liveHoldingsGapNotice,
  bothHoldingsUnreadScanFail,
  liveHoldingsScanState, liveHoldingsStaleNotice, liveHoldingsStaleScopeNote,
  liveHoldingsClosedNotice, liveHoldingsClosedScopeNote,
  holdingSourceLabel, isLiveMoneyBadge, bridgeMockHoldings,
  bridgeMockScopeNote, bridgeMockScanNotice,
  unscannedKiwoomAccounts, bridgeOtherAccountScopeNote, bridgeOtherAccountScanNotice,
  unreadLiveAccounts, unreadLiveScopeNote, unreadLiveScanNotice, canClaimNoHoldingsAnywhere,
  liveAccountsUnknownNote, liveAccountsUnknownScanNotice,
  type HoldingSource, type LiveUnsupported, type PaperHoldingsGap,
} from '../../lib/holdingsScanScope'
import type { BridgeServerKind } from '../../lib/bridgeBalance'
import { bridgeLinkLost } from '../../lib/bridgeServerKindNote'
import { useAppStore } from '../../store/useAppStore'
import { useLayoutStore } from '../../store/useLayoutStore'
import { paperBuyGuideText } from '../../lib/paperPanelGuide'
import { CODE_TO_NAME } from '../../data/stocks'
import { formatCoinPrice } from '../../lib/coinPriceText'
import { SCAN_PRICE_LABEL, SCAN_PRICE_STALE_NOTE, scanPriceTitle, scanPriceMetaNote } from '../../lib/scanPriceLabel'
import { conditionScanSourceNote, conditionScanScopeNote } from '../../lib/conditionScanSource'
import RegisterConfirmModal from './RegisterConfirmModal'
// 결과 종목 차트 — 백엔드 실캔들(주식=FDR 일봉 / 코인=거래소 캔들) 자체 렌더링
import SymbolCandleChart from '../trading/SymbolCandleChart'
import { cloneConditionName } from '../../lib/conditionCloneName'
import { apiErrorText } from '../../lib/apiErrorText'
import { scanPanelView, type ScanFailure } from '../../lib/conditionScanFailure'
import {
  editFailureTitle, editFailureConsequence, editRetryLabel, editFailureSlot,
  isStaleAfterFailedUpdate,
  type ConditionEditFailure, type ConditionEditSlot,
} from '../../lib/conditionEditFailure'

const DEFAULT_RULE: ConditionRule = { indicator: 'rsi', op: '<', value: 30, params: { period: 14 } }

/** 스캔 대상 — 거래대금 상위 유니버스 / 내 관심종목 / 내 보유종목. */
type ScanScope = 'universe' | 'watchlist' | 'holdings'

/** 스캔 한 번에 실어 보내는 것. [다시 시도] 가 같은 것을 그대로 다시 보낸다. */
type ScanTarget = {
  condition_id?: number
  preset_key?: string
  rules?: ConditionRule[]
  universe?: ConditionUniverse
}

function defaultParamsFor(indicatorId: string): Record<string, number> {
  const meta = INDICATORS.find((i) => i.id === indicatorId)
  const out: Record<string, number> = {}
  for (const p of meta?.params ?? []) out[p.key] = p.def
  return out
}

// 근거값 표기: {rsi: 27.3, momentum: 1.2} → "rsi 27.3 · momentum 1.2"
function evidenceText(ev: Record<string, number>): string {
  return Object.entries(ev).map(([k, v]) => `${k} ${v}`).join(' · ')
}

// 자산군 뱃지 — 국내주식(005930)과 해외주식(AAPL)을 같은 '주식'으로 묶으면
// 고객이 두 시장을 같은 것으로 읽는다. 통화도 자산군마다 다르다.
const ASSET_BADGE: Record<ScanResultItem['asset'], { label: string; cls: string }> = {
  stock: { label: '국내주식', cls: 'bg-sky-500/15 text-sky-300 border-sky-500/30' },
  us_stock: { label: '해외주식', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
  coin: { label: '코인', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
}

// 해외주식을 '원' 으로 찍으면 AAPL 309.89 가 '310원' 이 된다(§178 — 틀린 표기 금지).
function priceText(item: ScanResultItem): string {
  if (item.asset === 'coin') {
    // 고정 2자리로는 KRW-BTT(0.000401원) 가 `0 KRW` 였다 — 값이 없는 것처럼 읽힌다(§178).
    return `${formatCoinPrice(item.price)} KRW`
  }
  if (item.asset === 'us_stock') {
    return `$${item.price.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  }
  return `${item.price.toLocaleString(undefined, { maximumFractionDigits: 0 })}원`
}

/**
 * 조건검색 [📊 과거 성과 미리보기]가 **조건식과 다르게 돌린 부분**(§178).
 *
 * ★왜★ 조건식에는 파는 규칙이 없다. 그런데 미리보기의 승률·수익률은 **전부 청산
 * 가정에서 나온 숫자**다 — 고객이 고르지도 않은 `+5% 익절 · -3% 손절` 이 어디에도
 * 안 적혀 있으면 고객은 그 숫자를 '이 조건식의 성과' 로 읽는다.
 * 전략마켓 조건식 템플릿 상세가 쓰는 것과 **같은 함수·같은 문구**다 — 같은 조건식이
 * 조건검색 화면에서와 마켓에서 다른 말을 하지 않는다.
 */
const CONDITION_SIM_APPROX_NOTES = templateSimApproxNotes(null, 'condition')

export default function ConditionSearchPanel() {
  // ★「모의투자에서 매수하라」를 «그 주문판이 설 때만» 그대로 짚는다(조각 ᵈʳᵛ-o¹ᵇ)★
  //   그 이름은 두 스위치가 다 켜져야 그려진다 — 꺼진 회에는 켜는 자리까지 말한다.
  //   문구와 이름은 `lib/paperPanelGuide` 한 벌에 있다(§178).
  const panels = useLayoutStore((s) => s.panels)
  const paperBuyGuide = paperBuyGuideText(panels)
  // ── 목록 상태 ──────────────────────────────────────────────────────────────
  const [presets, setPresets] = useState<PresetDto[]>([])
  const [myConditions, setMyConditions] = useState<ConditionDto[]>([])
  const [listError, setListError] = useState<string>('')

  // ── 빌더 상태 (editingId=null 이면 신규) ──────────────────────────────────
  const [editingId, setEditingId] = useState<number | null>(null)
  const [name, setName] = useState('')
  const [universe, setUniverse] = useState<ConditionUniverse>('all')
  const [rules, setRules] = useState<ConditionRule[]>([{ ...DEFAULT_RULE }])
  const [saving, setSaving] = useState(false)

  // ── 스캔 결과 ─────────────────────────────────────────────────────────────
  // ── 스캔 대상 — 유니버스(거래대금 상위 200) vs 내 관심종목 ────────────────
  // 유니버스 3종(stock|coin|all)은 **전부 거래대금 상위 200** 이다. 국내 2875종목
  // 중 200, 업비트 287종목 중 200 — 고객이 정작 들고 보는 종목이 그 밖이면 어떤
  // 조건식으로도 닿지 않았다. 관심종목은 기기 로컬 저장이라 서버가 모르므로
  // 스캔 요청이 목록을 실어 보낸다(모바일 `841d6713` 과 같은 방식).
  const [scope, setScope] = useState<ScanScope>('universe')
  const [watchlist, setWatchlist] = useState<string[]>(loadWatchlist)

  // ── 내 보유종목 — 모의투자 5자산군에서 지금 들고 있는 것 ──────────────────
  // "보유 중인 것 가운데 RSI 70 넘은 게 있나"(청산 판단)를 물을 수 있게 한다.
  // 관심종목과 보유종목은 다른 목록이다 — 들고 있어도 관심에 안 담은 종목이 있다.
  // 훑을 수 없는 보유(글로벌 현물·선물)는 빼지 않고 사유를 결과에 그대로 띄운다.
  const [holdings, setHoldings] = useState<HoldingSymbol[]>([])
  const [holdingsUnsupported, setHoldingsUnsupported] = useState<HoldingUnsupported[]>([])
  const [holdingsError, setHoldingsError] = useState('')

  // ── 실계좌(키움) 보유도 같은 칩에 합친다 ──────────────────────────────────
  // 실제 돈이 들어간 국내주식 보유가 빠져 있으면, 실계좌로 거래하는 고객에게는
  // '내 보유종목'이 통째로 비어 있는 기능이었다. 추가 요청은 없다 — 브리지
  // 폴링이 이미 채워 둔 `positions` 를 읽는다(미연결이면 빈 배열, §178).
  // ★1초 폴링을 그대로 구독하면 이 큰 패널이 매초 다시 그려진다★(저사양 PC)
  //   그래서 '코드:수량' 서명 문자열만 구독하고, 실제 배열은 서명이 바뀔 때만
  //   비반응적으로 꺼내 온다 — 보유가 진짜 바뀌었을 때만 다시 그린다.
  const livePositionsSig = useAppStore((s) => s.positions.map((p) => `${p.code}:${p.quantity}`).join(','))
  const livePositions = useMemo(
    () => useAppStore.getState().positions,
    [livePositionsSig],
  )
  const mergedHoldings = useMemo(
    () => mergeHoldingScope(holdings, livePositions, (code) => CODE_TO_NAME[code] || code),
    [holdings, livePositions],
  )
  /*
    ★빈 배열이 «보유 0» 인지 «못 읽음» 인지 가른다(§178)★ 위 `livePositions` 는
    브리지가 안 떠 있어도, 키움에 로그인 전이어도, 잔고 응답이 아직 안 와도
    똑같이 `[]` 다. 그대로 두면 실계좌로 거래하는 고객은 자기 보유가 **조건에
    안 걸린 것**으로 읽는다. 사정은 잔고 탭이 쓰는 그 값에 이미 적혀 있다 —
    새 요청 0건. 키움 실계좌 인스턴스가 없는 고객(코인 전용)에게는 뜻이 없는
    말이라 아무것도 띄우지 않는다.
  */
  const balanceUnloadedReason = useAppStore((s) => s.balanceUnloadedReason)
  const positionsLoaded = useAppStore((s) => s.positionsLoaded)
  const hasLiveStockAccount = useAppStore(
    (s) => s.instances.some((i) => i.brokerType === 'kiwoom' && !i.isMock),
  )
  /*
    ★이 화면이 «읽을 길 자체가 없는» 실계좌★ 실계좌 보유는 키움 HTS 브리지 한
    곳에서만 온다(`setPositions` 호출부 1곳). 키움이 아닌 실계좌를 쓰는 고객에게
    위 `liveHoldingsUnread` 는 늘 `null` 이라, 화면이 「모의투자·실계좌 모두 보유종목이
    없습니다」라고 단언했다 — 물어본 적조차 없는 계좌를 두고 한 말이다(§178).
    ★목록 자체가 바뀔 때만 다시 센다★ `instances` 배열은 폴링마다 새 참조가 되므로
    그대로 구독하면 이 패널이 매번 다시 그려진다.
  */
  const liveAccountSig = useAppStore(
    (s) => s.instances
      .filter((i) => !i.isMock && i.brokerType !== 'kiwoom')
      .map((i) => `${i.id}:${i.name}:${i.brokerName}`)
      .join(','),
  )
  /*
    ★목록을 «못 읽은» 회와 「계좌가 없다」를 가른다(§178)★ 스토어의 `instances` 는
    부팅 직후에도, `/api/instances` 가 재시도를 다 쓰고 실패한 뒤에도 똑같이 `[]` 다.
    그대로 넘기면 `unreadLiveAccounts` 가 「읽지 못하는 실계좌 0개」로 읽고, 아래
    칩·토스트가 「모의투자·실계좌 모두 보유종목이 없습니다」라고 **단언**했다 —
    계좌가 몇 개인지 물어본 적조차 없는 회에 한 말이다. 스토어는 그 둘을 이미
    가르고 있었다(`instancesLoaded`·`instancesLoadError`).
  */
  const instancesLoaded = useAppStore((s) => s.instancesLoaded)
  const instancesLoadError = useAppStore((s) => s.instancesLoadError)
  const liveAccountsKnown = instancesLoaded && !instancesLoadError
  const unreadLive = useMemo(
    () => unreadLiveAccounts(liveAccountsKnown ? useAppStore.getState().instances : null),
    [liveAccountSig, liveAccountsKnown],
  )
  const unreadLiveNote = useMemo(() => unreadLiveScopeNote(unreadLive), [unreadLive])
  const liveAccountsUnknown = useMemo(
    () => liveAccountsUnknownNote(liveAccountsKnown, instancesLoadError),
    [liveAccountsKnown, instancesLoadError],
  )
  const liveHoldingsUnread = useMemo(
    () => liveHoldingsUnreadReason({
      hasLiveStockAccount,
      reason: balanceUnloadedReason,
      positionsLoaded,
    }),
    [hasLiveStockAccount, balanceUnloadedReason, positionsLoaded],
  )
  /*
    ★못 읽는 것과 «옛 보유로 훑는 것» 은 다르다(§178)★ 위 판정이 말을 하더라도
    `positions` 에 마지막으로 받은 보유가 남아 있으면 스캔은 **그대로 돈다** —
    `useBridgePortfolio` 는 `parsed.positions !== null` 일 때만 `setPositions` 를
    부르므로 브리지가 끊긴 회에도 보유는 지워지지 않는다. 그 회에 「빠졌습니다」
    라고 하면 두 번 거짓이 된다(빠지지 않았고, 모의만 훑지도 않았다).

    ★시각은 구독하지 않고 «집어» 온다★ `positionsUpdatedAt` 은 브리지가 살아 있는
    동안 1초마다 갱신된다 — 그대로 구독하면 매매화면이 초당 한 번 다시 그려진다.
    보유가 바뀌었거나(`livePositionsSig`) 잔고 사정이 바뀐(`balanceUnloadedReason`)
    그 순간에만 집으면 되고, 끊긴 뒤에는 값이 멈춰 있으므로 그때 집은 것이 곧
    「마지막으로 실제로 읽은 시각」이다.
  */
  const positionsUpdatedAt = useMemo(
    () => useAppStore.getState().positionsUpdatedAt,
    [livePositionsSig, balanceUnloadedReason],
  )
  /*
    ★마감 뒤에는 «시각» 으로 이 사정을 알 수 없다★ 브리지가 마감 신호를 받으면
    `opw00018` 을 단락시키고 캐시를 `ok:True` 로 그대로 준다(`bridge_server.py:615`).
    그러면 `setPositions` 가 매초 돌아 위 `positionsUpdatedAt` 이 **지금으로 갱신되는데**
    값은 장중 마지막 것이다. `balanceUnloadedReason` 도 `null` 이라 위 판정은 침묵한다 —
    브리지가 밝힌 이 표식만이 근거다. 잔고 탭은 이미 같은 값으로 가르고 있다
    (`balanceFreshnessState`). 없으면(`null`) 옛 브리지라 아무 말도 하지 않는다.
    ★이 값은 하루에 두 번만 바뀐다★ 구독해도 매매화면이 초당 다시 그려지지 않는다.
  */
  const bridgeMarketClosed = useAppStore((s) => s.bridgeMarketClosed)
  /*
    ★「실계좌」라고 부를 근거는 이 값뿐이다(조각 ᵃ²′)★ `positions` 는 브리지가 지금
    로그인해 있는 **그 서버**의 잔고다 — 키움 모의투자 서버에 로그인해 있으면 그것은
    실계좌 보유가 아닌데, 이 화면은 그것을 빨간 「실계좌」 뱃지로 불러 왔다(§178).
    잔고·체결·미체결 표는 이미 이 값으로 갈라 말한다(`bridgeServerKindNote`).
    ★로그인 때 한 번 정해지는 값이라 구독해도 매매화면이 초당 다시 그려지지 않는다.★
  */
  const bridgeServerKind = useAppStore((s) => s.bridgeServerKind)
  /* ★브리지는 키움 계좌 «하나» 에만 로그인한다(조각 ᵃ²′²)★ 로그인한 아이디에
     딸린 계좌가 둘 이상이면 나머지 계좌 보유는 이 스캔에서 통째로 빠지는데,
     화면에 그 근거가 0건이었다 — 「안 걸렸다」가 「안 봤다」였다(§178).
     목록은 `/health` 가 이미 싣고 있어 30초 폴링이 함께 받아 둔다(브리지 0줄).
     ★로그인 때 한 번 정해지는 값이라 구독해도 매매화면이 초당 다시 그려지지 않는다.★ */
  const bridgeAccounts = useAppStore((s) => s.bridgeAccounts)
  const bridgeAccountNo = useAppStore((s) => s.bridgeAccountNo)
  const otherKiwoomAccounts = unscannedKiwoomAccounts(bridgeAccounts, bridgeAccountNo)
  /* ★훑지 «않은» 키움 계좌 한 줄 — 아래 문단이 쓰던 그 글자 그대로다★
     새로 짓지 않는다. 이 값이 서면 「보유가 없다」고 말할 근거가 사라진다. */
  const otherKiwoomNote = otherKiwoomAccounts > 0
    ? bridgeOtherAccountScopeNote(
        otherKiwoomAccounts, bridgeAccountNo, bridgeLinkLost(balanceUnloadedReason))
    : null
  /** 「모의투자 보유가 없다」 뒤에 붙일 실계좌 쪽 단서 — 셋 중 서는 쪽 하나. */
  const liveScopeUnknownNote = otherKiwoomNote ?? unreadLiveNote ?? liveAccountsUnknown
  // 결과 행 뱃지 — 이번 스캔에 쓰인 보유처(스캔 뒤 보유가 바뀌어도 결과 설명은 그대로).
  const [scannedHoldingSource, setScannedHoldingSource] = useState<Record<string, HoldingSource>>({})
  /* 그 보유가 «어느 서버» 의 것이었는지도 스캔 시점 값이어야 한다 — 스캔 뒤 브리지가
     다른 서버로 다시 로그인해도 결과 뱃지는 그때 훑은 그 계좌를 가리켜야 한다. */
  const [scannedBridgeKind, setScannedBridgeKind] = useState<BridgeServerKind>(null)
  const [scannedLiveUnsupported, setScannedLiveUnsupported] = useState<LiveUnsupported[]>([])
  // 이번 스캔이 무엇을 대상으로 했는지 — 스캔 뒤 칩을 바꿔도 결과 설명은 그대로여야 한다.
  const [scannedScope, setScannedScope] = useState<ScanScope>('universe')
  const [scannedUnsupported, setScannedUnsupported] = useState<HoldingUnsupported[]>([])
  /*
    이번 스캔이 모의 보유를 못 읽고 실계좌만 훑었다면 그 사실 — 실패가 아니라
    «덜 훑었다»라 결과 표가 그대로 서기 때문에, 표 옆에 남지 않으면 고객은
    모의 보유가 조건에 안 걸린 것으로 읽는다(§178).
  */
  const [scannedPaperGap, setScannedPaperGap] = useState<PaperHoldingsGap | null>(null)
  /* 반대쪽 — 실계좌 보유를 못 읽고 모의만 훑은 스캔. 같은 이유로 결과칸에 남긴다. */
  const [scannedLiveGap, setScannedLiveGap] = useState<PaperHoldingsGap | null>(null)
  /* 브리지가 모의투자 서버에 로그인해 있던 스캔 — 결과 표는 그대로 서므로, 여기서
     안 적으면 고객은 모의 보유를 실계좌 보유로 읽는다(§178). */
  const [scannedBridgeMockGap, setScannedBridgeMockGap] = useState<PaperHoldingsGap | null>(null)
  /* 키움 계좌를 둘 이상 들고 있던 스캔 — 결과 표는 그대로 서므로, 여기서 안 적으면
     고객은 나머지 계좌 보유도 훑고 «안 걸린» 것으로 읽는다(§178). */
  const [scannedOtherAccountGap, setScannedOtherAccountGap] = useState<PaperHoldingsGap | null>(null)
  /* 키움이 아닌 실계좌를 들고 있던 스캔 — 그 계좌 보유는 이 화면에 들어올 길이 0개라
     결과 표에 한 줄도 없다. 여기서 안 적으면 고객은 그 계좌 보유도 훑고 «안 걸린»
     것으로 읽는다(§178). */
  const [scannedUnreadLiveGap, setScannedUnreadLiveGap] = useState<PaperHoldingsGap | null>(null)

  const [scanning, setScanning] = useState(false)
  const [result, setResult] = useState<ScanResponse | null>(null)
  /*
    스캔이 왜 안 됐는지 — **결과칸에 남긴다.** 종전엔 토스트 하나뿐이라 몇 초 뒤
    사라졌고, 결과칸에는 직전 스캔 결과가 그대로 서 있었다(§178).
  */
  const [scanFail, setScanFail] = useState<ScanFailure | null>(null)
  /*
    저장·삭제·복제가 «왜» 안 됐는지 — 사라지지 않는 자리에 남긴다. 토스트뿐이던
    종전에는 실패한 뒤의 화면이 성공한 뒤의 화면과 구분되지 않았다(§178).
    `retry` 는 방금 실패한 그 동작을 그대로 다시 보낸다.
  */
  const [editFail, setEditFail] = useState<
    (ConditionEditFailure & { retry: () => void }) | null
  >(null)
  // [다시 시도] 가 다시 보낼 것. 스캔을 한 번도 안 눌렀으면 null 이라 버튼도 없다.
  const [lastTarget, setLastTarget] = useState<ScanTarget | null>(null)
  const [confirmItem, setConfirmItem] = useState<ScanResultItem | null>(null)
  // 차트 표시 대상 — 행 클릭으로 선택. 스캔 직후 첫 충족 종목 자동 선택.
  const [chartItem, setChartItem] = useState<ScanResultItem | null>(null)
  // 과거 성과 미리보기(읽기 전용) — 이번 스캔에 쓰인 규칙을 종목별로 백테스트.
  const [scannedRules, setScannedRules] = useState<ConditionRule[]>([])
  const [previewOpen, setPreviewOpen] = useState(false)
  const [previewReq, setPreviewReq] = useState<BacktestSimRequest | null>(null)
  const [previewLabel, setPreviewLabel] = useState('')

  const loggedIn = !!getAuthToken()

  const reload = useCallback(async () => {
    if (!getAuthToken()) { setListError('로그인이 필요합니다'); return }
    try {
      const r = await listConditions()
      setPresets(r.presets)
      setMyConditions(r.items)
      setListError('')
    } catch (e) {
      setListError(`목록 조회 실패: ${apiErrorText(e, '조건식 목록을 불러오지 못했습니다.')}`)
    }
  }, [])

  useEffect(() => { reload() }, [reload])

  // 관심종목이 포트폴리오 탭에서 바뀌면 칩 숫자도 따라간다.
  // localStorage 의 `storage` 이벤트는 **다른 탭에서만** 뜨므로 자체 이벤트를 듣는다.
  // (폴링하지 않는다 — 저사양 PC에서 상시 타이머는 그대로 비용이다.)
  useEffect(() => {
    const sync = () => setWatchlist(loadWatchlist())
    window.addEventListener(WATCHLIST_EVENT, sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener(WATCHLIST_EVENT, sync)
      window.removeEventListener('storage', sync)
    }
  }, [])

  // 보유종목은 화면을 열 때 한 번만 읽는다(폴링 금지 — 저사양 PC).
  // 실행 직전에 다시 읽으므로 방금 진입한 포지션도 이번 스캔에 들어간다.
  /*
    ★못 읽은 사유를 함께 돌려준다★ 종전엔 실패를 `null` 하나로만 알려서, 부르는
    쪽은 «왜» 를 알 수 없었다(사유는 `holdingsError` 상태로만 갔는데 그 값은 같은
    턴에 아직 안 바뀐다). 결과칸에 사유를 적으려면 여기서 들고 나와야 한다.
  */
  const reloadHoldings = useCallback(async (): Promise<
    { ok: true; data: HoldingsSymbolsResponse } | { ok: false; reason: string }
  > => {
    if (!getAuthToken()) return { ok: false, reason: '로그인 상태가 아닙니다' }
    try {
      const r = await fetchHoldingsSymbols()
      setHoldings(r.symbols)
      setHoldingsUnsupported(r.unsupported)
      setHoldingsError('')
      return { ok: true, data: r }
    } catch (e) {
      const reason = apiErrorText(e, '보유 종목을 불러오지 못했습니다.')
      setHoldingsError(reason)
      return { ok: false, reason }
    }
  }, [])

  useEffect(() => { reloadHoldings() }, [reloadHoldings])

  // ── 빌더 조작 ─────────────────────────────────────────────────────────────
  const resetBuilder = () => {
    setEditingId(null)
    setName('')
    setUniverse('all')
    setRules([{ ...DEFAULT_RULE }])
  }

  const loadIntoBuilder = (c: ConditionDto) => {
    setEditingId(c.id)
    setName(c.name)
    setUniverse(c.universe)
    setRules(c.rules.map((r) => ({ ...r, params: { ...(r.params || {}) } })))
  }

  const updateRule = (idx: number, patch: Partial<ConditionRule>) => {
    setRules((rs) => rs.map((r, i) => {
      if (i !== idx) return r
      const next = { ...r, ...patch }
      // 지표 변경 시 params 를 해당 지표 기본값으로 리셋
      if (patch.indicator && patch.indicator !== r.indicator) {
        next.params = defaultParamsFor(patch.indicator)
      }
      return next
    }))
  }

  const updateRuleParam = (idx: number, key: string, value: number) => {
    setRules((rs) => rs.map((r, i) =>
      i === idx ? { ...r, params: { ...r.params, [key]: value } } : r))
  }

  const addRule = () => {
    if (rules.length >= 10) { toastError('규칙은 최대 10개까지 지원합니다'); return }
    setRules((rs) => [...rs, { ...DEFAULT_RULE, params: { ...DEFAULT_RULE.params } }])
  }
  const removeRule = (idx: number) => setRules((rs) => rs.filter((_, i) => i !== idx))

  // ── 저장 / 삭제 / 복제 ────────────────────────────────────────────────────
  const handleSave: () => Promise<void> = async () => {
    if (!name.trim()) { toastError('조건식 이름을 입력하세요'); return }
    if (rules.length === 0) { toastError('규칙을 1개 이상 추가하세요'); return }
    // 편집 대상은 **보내기 전에** 잡는다 — 실패 문장이 「목록의 어느 카드가 옛
    // 규칙인가」를 짚어야 하는데, 그 사이 빌더가 다른 것으로 바뀌면 엉뚱한 이름을
    // 짚는다.
    const targetId = editingId
    const savedName = myConditions.find((c) => c.id === targetId)?.name
    setSaving(true)
    try {
      if (targetId != null) {
        await updateCondition(targetId, { name: name.trim(), rules, universe })
        toastSuccess('조건식 수정 완료')
      } else {
        const created = await createCondition({ name: name.trim(), rules, universe })
        setEditingId(created.id)
        toastSuccess('조건식 저장 완료')
      }
      setEditFail(null)
      await reload()
    } catch (e) {
      const reason = apiErrorText(e, '조건식을 저장하지 못했습니다.')
      setEditFail({
        action: targetId != null ? 'update' : 'create',
        reason,
        // 목록에 들어 있는 것은 **저장된 이름**이다. 방금 빌더에서 이름까지 고쳤다면
        // 새 이름으로 짚어 봐야 목록에서 그 카드를 못 찾는다.
        name: targetId != null ? (savedName ?? name.trim()) : name.trim(),
        conditionId: targetId ?? undefined,
        retry: () => { void handleSave() },
      })
      toastError(`저장 실패: ${reason}`)
    } finally {
      setSaving(false)
    }
  }

  const handleDelete: (c: ConditionDto) => Promise<void> = async (c) => {
    try {
      await deleteCondition(c.id)
      if (editingId === c.id) resetBuilder()
      toastSuccess(`삭제됨 — ${c.name}`)
      setEditFail(null)
      await reload()
    } catch (e) {
      const reason = apiErrorText(e, '조건식을 삭제하지 못했습니다.')
      setEditFail({
        action: 'delete', reason, name: c.name,
        retry: () => { void handleDelete(c) },
      })
      toastError(`삭제 실패: ${reason}`)
    }
  }

  // 프리셋은 읽기전용 원본 — 복제본을 만들어 편집한다
  const handleClonePreset: (p: PresetDto) => Promise<void> = async (p) => {
    try {
      const created = await createCondition({
        // ★같은 프리셋을 두 번 복제하면 이름이 글자 하나 안 틀리고 같았다★ 규칙 요약도
        //   원본이 같아 같은 문장이라, 두 카드를 구분할 단서가 하나도 없는 채로 [▶ 실행] 을
        //   눌렀다. 이미 쓰는 이름을 피해 (복제 2)·(복제 3) 으로 올린다.
        name: cloneConditionName(p.name, myConditions.map((c) => c.name)),
        rules: p.rules.map((r) => ({ ...r, params: { ...(r.params || {}) } })),
        universe: p.universe,
        source_preset: p.key,
      })
      await reload()
      loadIntoBuilder(created)
      setEditFail(null)
      toastSuccess(`프리셋 복제 완료 — 편집 가능: ${created.name}`)
    } catch (e) {
      const reason = apiErrorText(e, '조건식을 복제하지 못했습니다.')
      setEditFail({
        action: 'clone', reason, name: p.name,
        retry: () => { void handleClonePreset(p) },
      })
      toastError(`복제 실패: ${reason}`)
    }
  }

  /*
    스캔 실패를 **두 곳에** 남긴다 — 토스트(지금 눈에 띄게)와 결과칸(사라지지 않게).
    토스트만 있던 종전에는, 자리를 비웠다 돌아온 고객이 왜 결과가 안 바뀌었는지
    알 길이 없었다.
  */
  /*
    실패 블록 — 실패가 난 자리 옆에 «사라지지 않게» 선다. 사유는 서버가 준 문장을
    그대로 싣고(§178), 그 아래에 **실패한 뒤 서버에 남아 있는 상태**를 적는다.
  */
  const renderEditFail = (slot: ConditionEditSlot) => {
    if (!editFail || editFailureSlot(editFail.action) !== slot) return null
    return (
      <div className="rounded-md border border-loss/40 bg-loss/10 px-2 py-1.5 flex flex-col gap-1">
        <div className="text-[0.625rem] font-bold text-loss">⚠️ {editFailureTitle(editFail.action)}</div>
        <div className="text-[0.5625rem] text-slate-300 leading-relaxed break-words">{editFail.reason}</div>
        <div className="text-[0.5625rem] text-warn leading-relaxed break-words">{editFailureConsequence(editFail)}</div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => editFail.retry()}
            className="px-2 py-0.5 rounded bg-navy-800 border border-loss/40 text-[0.625rem] font-semibold text-loss hover:bg-navy-700"
          >
            {editRetryLabel(editFail.action)}
          </button>
          <button
            type="button"
            onClick={() => setEditFail(null)}
            className="text-[0.5625rem] text-slate-500 hover:text-slate-300"
          >
            닫기
          </button>
        </div>
      </div>
    )
  }

  const failScan = (text: string, retryable = true) => {
    setScanFail({ text, retryable })
    toastError(`조건검색 실패: ${text}`)
  }

  // ── 스캔 실행 ─────────────────────────────────────────────────────────────
  const runScan = async (target: ScanTarget) => {
    setScanning(true)
    setScanFail(null)
    setLastTarget(target)
    // 관심종목 대상이면 **지금** 저장된 목록을 읽어 실어 보낸다 — 방금 추가한
    // 종목이 이번 스캔에서 빠지지 않게. 서버는 symbols 가 오면 universe 를 무시한다.
    let symbols: ScanSymbol[] | undefined
    if (scope === 'watchlist') {
      const codes = loadWatchlist()
      setWatchlist(codes)
      if (codes.length === 0) {
        // 눌러도 같은 자리에서 막힌다 — [다시 시도] 대신 무엇을 해야 하는지만 남긴다.
        failScan(WATCHLIST_EMPTY_SCAN_TEXT, false)
        setScanning(false)
        return
      }
      symbols = codes.map((code) => ({ code, name: CODE_TO_NAME[code] || code }))
    }
    // 보유종목 대상이면 **실행 직전에 다시 읽는다** — 방금 진입/청산한 포지션이
    // 이번 스캔과 어긋나면 고객은 없는 종목의 결과를 보게 된다.
    if (scope === 'holdings') {
      // 실계좌 보유는 브리지 폴링이 이미 최신이다. 모의 보유만 다시 읽는다.
      const fresh = await reloadHoldings()
      // ★모의 조회가 실패해도 실계좌 보유가 있으면 그것만으로 훑는다★
      //   대신 무엇이 빠졌는지는 반드시 말한다 — 조용히 좁혀서 훑으면 고객은
      //   '모의 보유는 안 걸린 것'으로 읽는다(§178).
      const live = mergeHoldingScope([], livePositions, (code) => CODE_TO_NAME[code] || code)
      if (!fresh.ok && live.symbols.length === 0) {
        // ★양쪽이 다 막힌 회다 — 어느 쪽 사정도 「로그인 확인」으로 뭉개지 않는다★
        //   브리지가 안 떠 있어서 실계좌가 빈 것이라면 고객이 할 일은 앱 로그인이
        //   아니고, 모의 쪽도 `reloadHoldings()` 가 **사유를 들고 나온다**.
        //   아는 사정만 각각 적는다(§178).
        failScan(bothHoldingsUnreadScanFail(fresh.reason, liveHoldingsUnread))
        setScanning(false)
        return
      }
      const merged = fresh.ok
        ? mergeHoldingScope(fresh.data.symbols, livePositions, (code) => CODE_TO_NAME[code] || code)
        : live
      if (!fresh.ok) {
        // 토스트는 그대로 둔다(지금 벌어진 일을 바로 알리는 몫). 다만 그것만으로는
        // 몇 초 뒤 사라지므로, 결과칸에도 같은 사실을 남긴다.
        setScannedPaperGap(paperHoldingsGapNotice(fresh.reason, merged.liveCount))
        toastError(`모의투자 보유를 불러오지 못해 실계좌 보유 ${merged.liveCount}종목만 훑습니다.`)
      } else {
        setScannedPaperGap(null)
      }
      // ★모의 갈래의 반대쪽★ 실계좌 보유를 못 읽고 있으면 이번 스캔은 모의만 훑은
      //   것이다. 이것도 «실패» 가 아니라 «덜 훑었다» 라 결과 표가 그대로 선다.
      //   ★다만 옛 보유가 남아 있으면 «덜 훑은» 것이 아니라 «옛 것으로 훑은» 것이다★
      //   그 회는 무엇이 빠졌는지가 아니라 **언제 기준인지**를 말해야 한다.
      //   ★잔고를 멀쩡히 받고 있어도 «지금 것» 이 아닌 회가 하나 더 있다★ 장이 마감되면
      //   브리지가 증권사에 묻기를 멈추고 캐시를 그대로 준다 — 그 회는 아무 말도 하지
      //   않고 있었다(`liveHoldingsScanState` 주석).
      const liveState = liveHoldingsScanState(liveHoldingsUnread, merged.liveCount, bridgeMarketClosed)
      setScannedLiveGap(
        liveState === 'stale'
          ? liveHoldingsStaleNotice(balanceUnloadedReason, merged.liveCount, positionsUpdatedAt)
          : liveState === 'closed'
            ? liveHoldingsClosedNotice(merged.liveCount)
            : liveState === 'unread'
              ? liveHoldingsGapNotice(liveHoldingsUnread!, merged.paperCount)
              : null,
      )
      if (merged.symbols.length === 0) {
        const blocked = (fresh.ok ? fresh.data.unsupported.length : 0) + merged.liveUnsupported.length
        failScan(
          blocked > 0
            ? `보유 ${blocked}종목이 모두 조건검색 일봉 소스가 없는 자산군입니다. 훑을 수 있는 보유가 없습니다.`
            // ★실계좌를 못 읽고 있으면 「보유종목이 없습니다」는 거짓이다★ 우리가 아는
            //   것은 모의 보유가 없다는 것뿐이다 — 실계좌 쪽은 물어보지도 못했다(§178).
            : liveHoldingsUnread
              ? `모의투자 보유가 없고, 실계좌 보유는 읽지 못해 이번 스캔을 실행하지 않았습니다 — ${liveHoldingsUnread}`
              // ★「보유종목이 없습니다」가 거짓일 수 있는 회가 하나 더 있다(조각 ᵃ²′²)★
              //   브리지는 키움 계좌 하나에만 로그인한다 — 나머지 계좌에 보유가 있어도
              //   우리는 물어보지도 못했다. 「없다」가 아니라 「이 계좌에는 없다」다(§178).
              : otherKiwoomAccounts > 0
                ? `브리지가 로그인한 계좌에는 보유종목이 없습니다. 나머지 ${otherKiwoomAccounts}개 키움 계좌는 훑지 않았으니, 그 계좌 보유는 있는지 없는지 알 수 없습니다.`
                // ★키움이 아닌 실계좌는 이 화면에 «들어올 길이 0개» 다★ 그 고객에게
                //   「보유종목이 없습니다」는 세어 본 적 없는 것을 단언하는 말이다.
                : !canClaimNoHoldingsAnywhere(unreadLive, liveAccountsKnown, otherKiwoomAccounts)
                  ? `읽을 수 있는 곳에는 보유종목이 없습니다. ${liveScopeUnknownNote}`
                  : `보유종목이 없습니다. ${paperBuyGuide}`,
          false,
        )
        setScanning(false)
        return
      }
      symbols = merged.symbols.map((h) => ({ code: h.code, name: h.name }))
      setScannedUnsupported(fresh.ok ? fresh.data.unsupported : [])
      setScannedLiveUnsupported(merged.liveUnsupported)
      setScannedHoldingSource(merged.sourceByCode)
      setScannedBridgeKind(bridgeServerKind)
      setScannedBridgeMockGap(
        bridgeMockHoldings(bridgeServerKind, merged.liveCount)
          ? bridgeMockScanNotice(merged.liveCount, bridgeLinkLost(balanceUnloadedReason))
          : null,
      )
      /* ★위 갈래들과 «묻는 것» 이 다르다★ 저것들은 이 잔고를 읽었는지·누구 것인지를
         묻는다. 이 줄만이 **훑지 않은 계좌가 남아 있는지**를 말한다. 훑은 종목이
         0이어도 말한다 — 오히려 그때가 「보유가 없다」로 잘못 읽히는 회다(§178). */
      setScannedOtherAccountGap(
        otherKiwoomAccounts > 0
          ? bridgeOtherAccountScanNotice(
              otherKiwoomAccounts, bridgeAccountNo, bridgeLinkLost(balanceUnloadedReason))
          : null,
      )
      setScannedUnreadLiveGap(
        unreadLiveScanNotice(unreadLive)
        ?? liveAccountsUnknownScanNotice(liveAccountsKnown, instancesLoadError),
      )
    } else {
      setScannedUnsupported([])
      setScannedLiveUnsupported([])
      setScannedHoldingSource({})
      setScannedPaperGap(null)
      setScannedLiveGap(null)
      setScannedOtherAccountGap(null)
      setScannedUnreadLiveGap(null)
    }
    setScannedScope(scope)
    // 백테스트 미리보기에서 재사용할 '이번 스캔에 쓰인 규칙'을 캡처(결과엔 규칙이 없음).
    const usedRules: ConditionRule[] =
      target.rules
      ?? (target.condition_id != null ? myConditions.find((c) => c.id === target.condition_id)?.rules : undefined)
      ?? (target.preset_key != null ? presets.find((p) => p.key === target.preset_key)?.rules : undefined)
      ?? []
    setScannedRules(usedRules)
    try {
      const r = await scanCondition(symbols ? { ...target, symbols } : target)
      setResult(r)
      // 첫 충족 종목 차트 자동 표시 — "조건에 맞는 종목/차트"가 바로 보이게
      setChartItem(r.items[0] ?? null)
    } catch (e) {
      /*
        ★옛 결과를 지운다★ 이 자리에 남겨 두면 결과칸이 직전 스캔의 표를 이번 스캔의
        결과인 양 계속 세워 둔다. 백엔드는 503 에 갈래별 사유를 실어 보내므로
        (`condition_search.py`) 그 문장을 **그대로** 결과칸에 적는다(§178).
      */
      setResult(null)
      setChartItem(null)
      failScan(apiErrorText(e, '조건검색을 실행하지 못했습니다.'))
    } finally {
      setScanning(false)
    }
  }

  // 스캔 결과 종목을 이번 조건 규칙으로 과거 백테스트(읽기 전용 — 등록 아님).
  const handlePreviewItem = (it: ScanResultItem) => {
    if (scannedRules.length === 0) { toastError('백테스트할 조건 규칙이 없습니다'); return }
    setPreviewReq({
      symbol: it.code,
      asset_class: it.asset === 'coin' ? 'crypto' : it.asset === 'us_stock' ? 'us_stock' : 'stock',
      interval: '1d',
      // ★청산 규칙을 명시해 보낸다★ 조건식은 살 때를 찾는 검색기라 파는 규칙이 없는데
      // 미리보기는 사고 팔아야 숫자가 나온다. 안 보내면 백엔드 기본값(5%/3%)으로 도는데,
      // 그 기본값이 바뀌는 날 아래 경고 문구와 실제로 돌아간 규칙이 말없이 갈라진다.
      rule: {
        type: 'condition',
        rules: scannedRules,
        target_profit_pct: CONDITION_SIM_EXIT.takeProfitPct,
        stop_loss_pct: CONDITION_SIM_EXIT.stopLossPct,
      },
    })
    setPreviewLabel(`${it.name} (${it.code})`)
    setPreviewOpen(true)
  }

  /*
    결과칸이 무엇을 그릴지 — 우선순위는 `conditionScanFailure.ts` 한 곳에 있다.
    ★실패가 결과보다 앞선다★ 옛 결과를 이번 결과라 부르지 않기 위해서다.
  */
  const panelView = scanPanelView({ fail: scanFail, result })

  return (
    <div className="h-full grid gap-1 overflow-hidden" style={{ gridTemplateColumns: '380px 1fr' }}>
      {/* ═══════════ 좌측: 조건 빌더 + 저장 목록 ═══════════ */}
      <div className="panel h-full overflow-y-auto p-2 flex flex-col gap-2">
        {/* 헤더 */}
        <div className="leading-tight">
          <div className="text-xs font-bold text-alpha-400">🔍 내 조건식 (핀큐AI)</div>
          <div className="text-[0.5625rem] text-slate-500">앱에서 직접 생성·편집·실행 — 실데이터 일봉 기반 조건검색</div>
        </div>

        {!loggedIn && (
          <div className="bg-warn/10 border border-warn/30 rounded-md px-2.5 py-1.5 text-[0.625rem] text-warn">
            로그인 후 조건식을 저장·실행할 수 있습니다.
          </div>
        )}
        {listError && loggedIn && (
          <div className="text-[0.625rem] text-warn">{listError}</div>
        )}

        {/* ── 조건 빌더 ── */}
        <div className="rounded-md border border-navy-700 bg-navy-900/60 p-2 flex flex-col gap-1.5">
          <div className="flex items-center gap-1.5">
            <span className="text-xxs font-bold text-slate-300">
              {editingId != null ? `✏️ 편집 중 (#${editingId})` : '➕ 새 조건식'}
            </span>
            {editingId != null && (
              <button
                type="button"
                onClick={resetBuilder}
                className="ml-auto text-[0.625rem] text-slate-500 hover:text-slate-300"
              >
                새로 만들기
              </button>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="조건식 이름"
              className="flex-1 bg-navy-800 border border-navy-600 rounded px-2 py-1 text-xxs text-slate-200 placeholder:text-slate-600"
            />
            <select
              value={universe}
              onChange={(e) => setUniverse(e.target.value as ConditionUniverse)}
              className="bg-navy-800 border border-navy-600 rounded px-1.5 py-1 text-xxs text-slate-300"
              title="스캔 대상 유니버스"
            >
              <option value="all">주식+코인</option>
              <option value="stock">주식</option>
              <option value="coin">코인</option>
            </select>
          </div>

          {/* 규칙 행들 (AND 조합) */}
          {rules.map((r, idx) => {
            const meta = INDICATORS.find((i) => i.id === r.indicator)
            return (
              <div key={idx} className="rounded border border-navy-700 bg-navy-800/50 p-1.5 flex flex-col gap-1">
                {/* 지표 select 은 제 줄을 쓴다 — 연산자·값·✕ 와 한 줄에 두면 좌열(380px) 안에서
                    선택한 지표 이름이 100% 에서도 잘린다(실측: 있는 133.4 / 「이동평균 교차
                    (MA fast−slow)」 필요 172.5). 제 줄이면 302.8 이 되어 여덟 지표 전부,
                    큰글씨 145% 에서도(279.9 / 최장 242) 끝까지 보인다. */}
                <div className="flex items-center gap-1">
                  {idx > 0 && <span className="text-[0.5625rem] font-bold text-alpha-400 shrink-0">{conditionRuleJoinLabel()}</span>}
                  <select
                    value={r.indicator}
                    onChange={(e) => updateRule(idx, { indicator: e.target.value })}
                    className="flex-1 min-w-0 bg-navy-800 border border-navy-600 rounded px-1 py-0.5 text-xxs text-slate-200"
                  >
                    {INDICATORS.map((i) => <option key={i.id} value={i.id}>{i.label}</option>)}
                  </select>
                </div>
                <div className="flex items-center gap-1">
                  <select
                    value={r.op}
                    onChange={(e) => updateRule(idx, { op: e.target.value })}
                    className="bg-navy-800 border border-navy-600 rounded px-1 py-0.5 text-xxs text-slate-200"
                  >
                    {OPS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                  </select>
                  <input
                    type="number"
                    value={r.value}
                    onChange={(e) => updateRule(idx, { value: Number(e.target.value) })}
                    className="w-16 bg-navy-800 border border-navy-600 rounded px-1 py-0.5 text-xxs text-slate-200 text-right"
                    step="any"
                  />
                  <button
                    type="button"
                    onClick={() => removeRule(idx)}
                    className="ml-auto text-slate-600 hover:text-loss text-xs px-0.5"
                    title="규칙 삭제"
                  >
                    ✕
                  </button>
                </div>
                {/* 지표 파라미터 (기간 등) */}
                {(meta?.params.length ?? 0) > 0 && (
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pl-1">
                    {meta!.params.map((p) => (
                      <label key={p.key} className="flex items-center gap-1 text-[0.5625rem] text-slate-500">
                        {p.label}
                        <input
                          type="number"
                          value={r.params?.[p.key] ?? p.def}
                          onChange={(e) => updateRuleParam(idx, p.key, Number(e.target.value))}
                          className="w-12 bg-navy-800 border border-navy-700 rounded px-1 py-0.5 text-[0.625rem] text-slate-300 text-right"
                          step="any"
                        />
                      </label>
                    ))}
                  </div>
                )}
              </div>
            )
          })}

          <div className="flex items-center gap-1.5">
            {/* ★괄호 안의 `(AND)` 를 **달지 않는다**★ 바로 위 규칙 목록이 둘째 줄부터
                `conditionRuleJoinLabel()`「및」 칩을 세우므로, 고객은 규칙이 함께
                걸린다는 것을 **이미 한글로 읽고 있다** — 버튼이 그것을 영문 불연산자로
                한 번 더 말할 까닭이 없다.
                ★「(모두 만족)」으로 바꾸지 않은 것은 뜻이 아니라 **재서** 고른 것이다(§178)★
                하네스 `_measure_cndaddbtn.cjs` · 결과 `_cndaddbtn_measured.json`
                (좌열 380px 고정 × 큰글씨 100·115·130·145% × 저장/실행 버튼 글자 세 꼴
                = **12칸 전수** · asis/「(모두 만족)」/괄호삭제 세 벌) ::
                 · 이 줄은 **종전에 이미 두 줄로 접히고 있었다** — 130% 편집 중부터
                   줄 높이가 30.5 → 56.03px 로 늘고 145% 는 세 꼴 전부 62.31px 다.
                 · 「(모두 만족)」은 버튼이 120.08 → 146.61px 로 **넓어져** 접히는 칸이
                   12칸 중 **3칸 늘어난다**(115% 편집·115% 전이·130% 새 조건식) ·
                   이미 접힌 칸은 모자람이 33.68 → 68.18px 로 **두 배가 된다**.
                 · 괄호를 통째로 지우면 버튼이 120.08 → 82.86px 로 좁아져, 줄이 늘어난
                   칸이 **12칸 전부 0개**이고 종전에 접혀 있던 **3칸이 한 줄로 펴진다**
                   (130% 편집·130% 전이 56.03 → 34.2px · 145% 새 조건식 62.31 → 37.95px).
                ★`py-1` 한 줄 높이가 26.8px 이다★ 두 줄이 되면 [저장]·[▶ 실행] 이 함께
                내려앉아 그 아래 「📁 저장된 조건식」 목록을 밀어낸다. */}
            <button
              type="button"
              onClick={addRule}
              className="px-2 py-1 rounded bg-navy-800 border border-navy-600 text-xxs text-slate-300 hover:bg-navy-700"
            >
              + 규칙 추가
            </button>
            <button
              type="button"
              disabled={saving || !loggedIn}
              onClick={handleSave}
              className="ml-auto px-3 py-1 rounded bg-navy-800 border border-alpha-500/40 text-xxs font-semibold text-alpha-300 hover:bg-navy-700 disabled:opacity-50"
            >
              {saving ? '저장 중...' : editingId != null ? '수정 저장' : '저장'}
            </button>
            <button
              type="button"
              disabled={scanning || !loggedIn || rules.length === 0}
              onClick={() => runScan({ rules, universe })}
              className="px-3 py-1 rounded bg-alpha-500 hover:bg-alpha-600 text-xxs font-bold text-white disabled:opacity-50"
            >
              {scanning ? '검색 중...' : '▶ 실행'}
            </button>
          </div>

          {renderEditFail('builder')}

          {/* ── 어디서 찾을까요 — 스캔 대상 선택 ── */}
          {/* 저장 조건식·프리셋 실행에도 그대로 적용된다(아래 목록의 [실행] 버튼). */}
          {/* ★칩 셋은 `shrink-0` 이 없다 — 큰글씨에서 좁아지면 칩 **안에서** 글자가 두 줄로
              접힌다. 그래서 rem 으로 키우면서 `flex-wrap` 을 같이 준다: 칩이 통째로 다음
              줄로 내려가 문구가 안 접힌다. 실측(좌열 380px → 카드 안쪽 344px, Pretendard):
              100%·115%(N 3자리 이하)는 한 줄에 남아 **wrap 이 아무 일도 하지 않는다**
              (줄높이 22.0·24.2 로 동일). 130% 필요 346.9 / 칸 339.2, 145% 필요 386.2 /
              336.8 이라 두 줄이 되고 줄높이 24.4→53.8·25.6→58.2 — 그 높이는 좌열
              `:387 overflow-y-auto` 가 흡수한다(가로 스크롤은 어느 배율에서도 안 생겼다).
              N(관심·보유 종목 수)은 코드에 상한이 없어 4자리로도 재 봤다 — 그때는 115%
              부터 두 줄이 된다. */}
          <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-navy-700/60">
            <span className="text-[0.5625rem] text-slate-500 shrink-0">어디서 찾을까요</span>
            <button
              type="button"
              onClick={() => setScope('universe')}
              className={`px-2 py-0.5 rounded-full border text-[0.5625rem] transition-colors ${
                scope === 'universe'
                  ? 'bg-alpha-500 border-alpha-500 text-white font-bold'
                  : 'bg-navy-800 border-navy-600 text-slate-400 hover:border-navy-500'
              }`}
            >
              거래대금 상위
            </button>
            <button
              type="button"
              disabled={watchlist.length === 0}
              onClick={() => setScope('watchlist')}
              className={`px-2 py-0.5 rounded-full border text-[0.5625rem] transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                scope === 'watchlist'
                  ? 'bg-alpha-500 border-alpha-500 text-white font-bold'
                  : 'bg-navy-800 border-navy-600 text-slate-400 hover:border-navy-500'
              }`}
            >
              내 관심종목 {watchlist.length}
            </button>
            <button
              type="button"
              disabled={mergedHoldings.symbols.length === 0}
              onClick={() => setScope('holdings')}
              title={
                mergedHoldings.symbols.length === 0
                  ? (holdingsUnsupported.length > 0 || mergedHoldings.liveUnsupported.length > 0
                      ? '보유 중이지만 조건검색 일봉 소스가 없는 자산군뿐입니다'
                      // 실계좌를 못 읽고 있으면 '모두 없다'고 말할 근거가 없다(§178).
                      : liveHoldingsUnread
                        ? `모의투자 보유가 없고, 실계좌 보유는 읽지 못했습니다 — ${liveHoldingsUnread}`
                        : !canClaimNoHoldingsAnywhere(unreadLive, liveAccountsKnown, otherKiwoomAccounts)
                          ? `모의투자 보유가 없습니다. ${liveScopeUnknownNote}`
                          : '모의투자·실계좌 모두 보유종목이 없습니다')
                  : `모의투자와 증권사 실계좌에서 지금 들고 있는 종목만 훑습니다 (${holdingScopeBreakdown(mergedHoldings, bridgeServerKind)})`
              }
              className={`px-2 py-0.5 rounded-full border text-[0.5625rem] transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                scope === 'holdings'
                  ? 'bg-alpha-500 border-alpha-500 text-white font-bold'
                  : 'bg-navy-800 border-navy-600 text-slate-400 hover:border-navy-500'
              }`}
            >
              내 보유종목 {mergedHoldings.symbols.length}
            </button>
          </div>
          <p className="text-[0.5625rem] text-slate-500 leading-relaxed -mt-0.5">
            {scope === 'holdings' && mergedHoldings.symbols.length === 0
              ? (liveHoldingsUnread
                  ? '모의투자 보유가 없습니다. 실계좌 보유는 아직 읽지 못해 있는지 없는지 알 수 없습니다.'
                  : !canClaimNoHoldingsAnywhere(unreadLive, liveAccountsKnown, otherKiwoomAccounts)
                    ? (otherKiwoomNote
                        ? '모의투자 보유가 없습니다. 아래 키움 계좌의 보유는 훑지 않아 있는지 없는지 알 수 없습니다.'
                        : unreadLiveNote
                          ? '모의투자 보유가 없습니다. 아래 실계좌의 보유는 이 화면이 읽지 못해 있는지 없는지 알 수 없습니다.'
                          : `모의투자 보유가 없습니다. ${liveAccountsUnknown}`)
                    : `훑을 수 있는 보유종목이 없습니다. ${paperBuyGuide}`)
              : scope === 'holdings'
              ? `지금 들고 있는 ${mergedHoldings.symbols.length}종목만 훑습니다 (${holdingScopeBreakdown(mergedHoldings, bridgeServerKind)})`
                + ' — "보유 중인 것 가운데 조건에 걸린 게 있나"를 볼 때 씁니다. 종목마다 어느 계좌의 보유인지 결과에 표시됩니다.'
                + (mergedHoldings.paperCount + mergedHoldings.liveCount > mergedHoldings.symbols.length
                  ? ' 양쪽에서 들고 있는 종목은 한 번만 훑습니다.'
                  : '')
                + (holdingsUnsupported.length + mergedHoldings.liveUnsupported.length > 0
                  ? ` 보유 ${holdingsUnsupported.length + mergedHoldings.liveUnsupported.length}종목은 조건검색 일봉 소스가 없어 훑지 못하며, 결과에 사유와 함께 표시됩니다.`
                  : '')
              : scope === 'watchlist'
                ? `내 관심종목 ${watchlist.length}종목만 훑습니다. 국내주식·해외주식·업비트 원화마켓에 일봉 소스가 있어, 그 밖의 종목은 사유와 함께 '훑지 못함'으로 나옵니다.`
                : '거래대금 상위 200종목 안에서 찾습니다. 관심종목·보유종목으로 대상을 좁힐 수도 있습니다.'}
          </p>
          {holdingsError && (
            <p className="text-[0.5625rem] text-warn leading-relaxed -mt-0.5">
              모의투자 보유를 불러오지 못했습니다 — {holdingsError}
              {mergedHoldings.liveCount > 0 && ` (실계좌 보유 ${mergedHoldings.liveCount}종목만 훑을 수 있습니다)`}
            </p>
          )}
          {/* ★실계좌 쪽 사유★ 위 모의 갈래(`holdingsError`)와 나란히 선다. 빈 배열이
              «보유 0» 인지 «못 읽음» 인지는 이 줄이 없으면 화면에 근거가 0건이다. */}
          {/* ★옛 보유가 남아 있는 회는 «못 읽었다» 가 아니라 «지금 것이 아니다» 다★
              그 보유는 실제로 스캔에 실려 나간다 — 「모의만 훑을 수 있습니다」는 거짓. */}
          {liveHoldingsUnread && liveHoldingsScanState(liveHoldingsUnread, mergedHoldings.liveCount) === 'stale' && (
            <p className="text-[0.5625rem] text-warn leading-relaxed -mt-0.5">
              {liveHoldingsStaleScopeNote(balanceUnloadedReason, mergedHoldings.liveCount, positionsUpdatedAt)}
            </p>
          )}
          {/* ★잔고는 받고 있는데 «지금 것» 이 아닌 회★ 장 마감 뒤 브리지는 증권사에
              묻기를 멈추고 캐시를 그대로 준다 — 위 두 줄은 사유가 있어야 서므로 이
              회에는 화면에 근거가 0건이었다. 시각은 적지 않는다(매초 갱신된다). */}
          {liveHoldingsScanState(liveHoldingsUnread, mergedHoldings.liveCount, bridgeMarketClosed) === 'closed' && (
            <p className="text-[0.5625rem] text-warn leading-relaxed -mt-0.5">
              {liveHoldingsClosedScopeNote(mergedHoldings.liveCount)}
            </p>
          )}
          {/* ★브리지가 «모의투자 서버» 에 로그인해 있는 회★ 위 갈래들은 전부 잔고를
              읽었는지를 묻는다 — 이 줄만이 그 잔고가 «누구 것인지» 를 말한다. 없으면
              모의투자 보유가 「실계좌 N종목」으로 세어진다(§178). */}
          {bridgeMockHoldings(bridgeServerKind, mergedHoldings.liveCount) && (
            <p className="text-[0.5625rem] text-warn leading-relaxed -mt-0.5">
              {bridgeMockScopeNote(mergedHoldings.liveCount, bridgeLinkLost(balanceUnloadedReason))}
            </p>
          )}
          {/* ★훑지 «않은» 계좌가 남아 있는 회★ 브리지는 키움 계좌 하나에만 로그인한다 —
              계좌를 둘 이상 들고 있으면 나머지 계좌 보유는 통째로 빠지는데, 위 어느 줄도
              그 사정을 말하지 않는다. 보유가 0종목이어도 적는다(그때가 「보유가 없다」로
              잘못 읽히는 회다). 목록을 못 읽었으면(`null`) 아무 말도 하지 않는다. */}
          {otherKiwoomAccounts > 0 && (
            <p className="text-[0.5625rem] text-warn leading-relaxed -mt-0.5">
              {bridgeOtherAccountScopeNote(
                otherKiwoomAccounts, bridgeAccountNo, bridgeLinkLost(balanceUnloadedReason))}
            </p>
          )}
          {liveHoldingsUnread && mergedHoldings.liveCount === 0 && (
            <p className="text-[0.5625rem] text-warn leading-relaxed -mt-0.5">
              실계좌 보유를 읽지 못했습니다 — {liveHoldingsUnread}
              {mergedHoldings.paperCount > 0 && ` (모의투자 보유 ${mergedHoldings.paperCount}종목만 훑을 수 있습니다)`}
            </p>
          )}
          {/* ★이 화면이 읽을 길 자체가 없는 실계좌★ 위 줄들은 전부 «읽으려다 못 읽은»
              회를 말한다 — 이 줄만이 **애초에 읽지 않는 계좌**가 있다는 것을 말한다.
              보유가 0종목이어도 적는다(그때가 「보유가 없다」로 잘못 읽히는 회다). */}
          {unreadLiveNote && (
            <p className="text-[0.5625rem] text-warn leading-relaxed -mt-0.5">
              {unreadLiveNote}
            </p>
          )}
          {/* ★계좌 목록 «자체» 를 못 읽은 회★ 위 줄은 「읽지 못하는 계좌가 이만큼 있다」를
              말한다 — 이 줄만이 **계좌가 몇 개인지조차 모른다**는 것을 말한다. */}
          {liveAccountsUnknown && (
            <p className="text-[0.5625rem] text-warn leading-relaxed -mt-0.5">
              {liveAccountsUnknown}
            </p>
          )}
          {mergedHoldings.symbols.length === 0
            && !holdingsError
            && !liveHoldingsUnread
            && canClaimNoHoldingsAnywhere(unreadLive, liveAccountsKnown, otherKiwoomAccounts)
            && holdingsUnsupported.length === 0
            && mergedHoldings.liveUnsupported.length === 0 && (
            <p className="text-[0.5625rem] text-slate-600 leading-relaxed -mt-0.5">
              모의투자·실계좌 모두 보유종목이 없어 '내 보유종목'은 아직 쓸 수 없습니다.
            </p>
          )}
        </div>

        {/* ── 저장 목록: 내 조건식 ── */}
        <div className="flex flex-col gap-1">
          <div className="text-xxs font-bold text-slate-300">📁 저장된 조건식</div>
          {renderEditFail('saved')}
          {myConditions.length === 0 && (
            <div className="text-[0.625rem] text-slate-600 pl-1">저장된 조건식 없음 — 위에서 만들거나 프리셋을 복제하세요.</div>
          )}
          {myConditions.map((c) => (
            <div key={c.id} className="rounded border border-navy-700 bg-navy-900/40 px-2 py-1.5 flex flex-col gap-0.5">
              <div className="flex items-center gap-1.5">
                {/* 이름은 사용자가 짓는 값이라 상한이 서버의 100자뿐인데, 이 열은 380px 고정
                    (`:381`)이라 카드 안쪽 344px · 배지 둘을 빼면 이름 몫은 ~240px(12px 기준
                    한글 20자)이다. 예전에는 `truncate` 하나에 `title` 도 없어 넘치는 이름을
                    **hover 로도 못 읽었다** — 같은 카드의 규칙 요약 줄이 `d2c8292b` 에서
                    이미 고친 그 병이다. 스크롤로 덮지 않고 두 줄까지 폭 안에 넣고,
                    그래도 넘치면 `title` 로 끝까지 읽힌다. */}
                <span
                  className="min-w-0 text-xxs font-semibold text-slate-200 line-clamp-2 break-words leading-snug"
                  title={c.name}
                >{c.name}</span>
                {c.source_preset && (
                  <span className="px-1 rounded-sm border border-slate-600/40 bg-slate-700/30 text-[0.5rem] text-slate-400 shrink-0">프리셋 복제</span>
                )}
                {/* 수정 저장이 실패한 그 카드 — 아래 [▶ 실행] 이 «옛 규칙» 으로 훑는다는
                    사실은 카드 자체가 말해야 한다(빌더의 실패 블록은 스크롤 밖일 수 있다). */}
                {isStaleAfterFailedUpdate(editFail, c.id) && (
                  <span
                    className="px-1 rounded-sm border border-loss/40 bg-loss/15 text-[0.5rem] font-bold text-loss shrink-0"
                    title="수정한 내용이 저장되지 않았습니다 — 이 카드의 [▶ 실행] 은 고치기 전 규칙으로 훑습니다."
                  >저장 안 됨 · 옛 규칙</span>
                )}
                <span className="ml-auto text-[0.5625rem] text-slate-600 shrink-0">
                  {c.universe === 'all' ? '주식+코인' : c.universe === 'stock' ? '주식' : '코인'}
                </span>
              </div>
              {/* 규칙 요약은 저장된 조건식 둘을 **구분하는 유일한 줄**이다. 한 줄 truncate 면
                  프리셋을 복제해 만든 것들이 앞머리(예: `RSI(period=14) < 미만 30 AND …`)가
                  같아 목록에서 같은 줄로 보이고, 엉뚱한 것을 [▶ 실행] 하게 된다.
                  좌측 열은 380px 고정(`:381`) → 카드 안쪽 348px 인데 규칙 2개짜리 요약은
                  그 두 배가 넘는다. 스크롤로 덮지 않고 줄을 나눠 폭 안에 넣는다
                  (line-clamp-2 는 이 코드베이스가 이미 쓰는 한 벌 — MultiOrderbook.tsx:366).
                  ★이음말은 바로 위 규칙 행 칩과 **같은 낱말**이어야 한다★ 종전에는 이 줄만
                  영문 ` AND ` 로 규칙을 이어서, 같은 조건식을 빌더에서 「및」로 보고 목록에서
                  `AND` 로 다시 읽었다. `conditionRuleSummaryJoin()` 은 칩과 한 낱말을 쓴다.
                  ★두 줄 clamp 라 이음말 길이가 바로 잘림이다 — 재서 바꿨다★ 실측
                  (`_measure_condsumand.cjs` · 40칸 전수): ` AND `→` 및 ` 로 넘침이 40칸 전부
                  줄고(기본규칙 3개 100% 는 21.16→0.63px) 두 줄 높이는 한 칸도 안 바뀐다. */}
              <div
                className="text-[0.5625rem] text-slate-500 leading-relaxed line-clamp-2 break-words"
                title={c.rules.map(ruleSummary).join(conditionRuleSummaryJoin())}
              >
                {c.rules.map(ruleSummary).join(conditionRuleSummaryJoin())}
              </div>
              <div className="flex items-center gap-1 mt-0.5">
                <button
                  type="button"
                  disabled={scanning}
                  onClick={() => runScan({ condition_id: c.id })}
                  className="px-2 py-0.5 rounded bg-alpha-500/20 border border-alpha-500/40 text-[0.625rem] font-semibold text-alpha-200 hover:bg-alpha-500/30 disabled:opacity-50"
                >
                  ▶ 실행
                </button>
                <button
                  type="button"
                  onClick={() => loadIntoBuilder(c)}
                  className="px-2 py-0.5 rounded bg-navy-800 border border-navy-600 text-[0.625rem] text-slate-300 hover:bg-navy-700"
                >
                  편집
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(c)}
                  className="ml-auto px-2 py-0.5 rounded bg-navy-800 border border-navy-600 text-[0.625rem] text-slate-500 hover:text-loss hover:border-loss/40"
                >
                  삭제
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* ── 프리셋 (읽기전용 원본 + 복제 편집) ── */}
        <div className="flex flex-col gap-1">
          <div className="text-xxs font-bold text-slate-300">⭐ 프리셋 <span className="font-normal text-slate-500">(검증 지표 패턴 — 원본 수정 불가, 복제 후 편집)</span></div>
          {renderEditFail('presets')}
          {presets.map((p) => (
            <div key={p.key} className="rounded border border-navy-700 bg-navy-900/40 px-2 py-1.5 flex flex-col gap-0.5">
              <div className="flex items-center gap-1.5">
                <span className="px-1 rounded-sm border border-amber-500/30 bg-amber-500/15 text-[0.5rem] font-bold text-amber-300 shrink-0">프리셋</span>
                <span className="text-xxs font-semibold text-slate-200 truncate">{p.name}</span>
              </div>
              <div className="text-[0.5625rem] text-slate-500 truncate" title={p.description}>{p.description}</div>
              <div className="flex items-center gap-1 mt-0.5">
                <button
                  type="button"
                  disabled={scanning}
                  onClick={() => runScan({ preset_key: p.key })}
                  className="px-2 py-0.5 rounded bg-alpha-500/20 border border-alpha-500/40 text-[0.625rem] font-semibold text-alpha-200 hover:bg-alpha-500/30 disabled:opacity-50"
                >
                  ▶ 실행
                </button>
                <button
                  type="button"
                  disabled={!loggedIn}
                  onClick={() => handleClonePreset(p)}
                  className="px-2 py-0.5 rounded bg-navy-800 border border-navy-600 text-[0.625rem] text-slate-300 hover:bg-navy-700 disabled:opacity-50"
                >
                  복제하여 편집
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* ── 영웅문 조건식(키움) — 연동 준비중 (정직 표기, §178) ── */}
        <div className="rounded-md border border-navy-700 bg-navy-900/40 p-2">
          {/* 뱃지는 rem — 큰글씨(115/130/145%)를 따라 커진다. §178 정직 표기라 못 읽으면 안 된다.
              ㋿³⁵ 실측(Electron 오프스크린, 카드 안쪽 344/340px 두 갈래 × 4배율):
              145% rem 에서도 라벨+뱃지 자연폭 245.1 < 340 — 접힘·가로스크롤 24케이스 전부 0건.
              줄 높이는 :711 text-xxs(0.75rem/1.05rem)가 정하므로 px→rem 으로 h24.4·카드 111.7 이
              소수점까지 동일하다 = 설명문이 한 픽셀도 안 밀린다. flex-wrap 은 줄 이유가 없어 안 줬다
              (rem+wrap 이 rem 과 완전히 같은 수치였다). 상자 340 = 380 − panel(2+16) − 카드(2+16)
              − index.css:97 스크롤바 4px(:387 overflow-y-auto 는 실제로 스크롤한다). */}
          <div className="flex items-center gap-1.5">
            <span className="text-xxs font-bold text-slate-400">🏦 영웅문 조건식 (키움)</span>
            <span className="px-1 rounded-sm border border-slate-600/40 bg-slate-700/30 text-[0.5rem] text-slate-400">연동 준비중</span>
          </div>
          <p className="mt-1 text-[0.5625rem] text-slate-500 leading-relaxed">
            영웅문(HTS)에서 만든 조건식 불러오기/감시는 키움 REST 연동 완료 후 제공됩니다.
            키움 API 정책상 조건식 생성은 영웅문에서만 가능하며, 앱에서는 불러오기·감시만 지원 예정입니다.
          </p>
        </div>
      </div>

      {/* ═══════════ 우측: 스캔 결과 ═══════════ */}
      <div className="panel h-full overflow-hidden flex flex-col p-2">
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs font-bold text-alpha-400">📋 검색 결과</span>
          {/* 큰글씨(접근성) 배율 — 10px 고정이면 배율을 끝까지 올려도 안 커진다.
              실측(Electron, Pretendard 적재 확인. 상자 862px = 최소창 1280 − px-2(16)
              − gap-1(4) − 좌열 380(:385) − panel border+p-2(18)):
              · 잘림·가로스크롤은 **어느 배율에서도 0건**이다. 이 칸엔 truncate 가 없고
                넘치면 안에서 접힌다 — 글자가 사라지는 게 아니라 머리줄이 세로로 큰다.
              · 실전 길이(프리셋 이름 13자 + 관심종목 + 제외 있음)는 145% 에서도
                **한 줄**이라 목록 높이가 px 과 동일(470.1). 대가 0.
              · 서버 상한 100자 이름 + 스캔중 동시일 때만 130%/145% 에서 목록이
                452.6→431.8 / 446.9→423.8 로 한 줄쯤 짧아진다. 그 갈래는 **px 인 지금도
                이미 2줄로 접혀 있다**(100% 에서 필요 1267.9 > 862).
              · 한 줄에 남는 이름 글자수: 145% 에서 60자 → 33자.
              ★flex-wrap 은 주지 않았다 — 재 보니 손해다★ 145%/100자에서 목록이
                423.8 → 413.3 으로 10.5px 더 줄어든다(「실데이터 검색 중...」이 통째로
                아랫줄로 내려가 머리줄을 더 키운다). 잘림이 없으니 wrap 이 막을 것도 없다. */}
          {result && (
            <span className="text-[0.625rem] text-slate-500">
              {result.universe === 'custom' && (
                <b className="text-alpha-300">
                  {scannedScope === 'holdings' ? '내 보유종목 · ' : '내 관심종목 · '}
                </b>
              )}
              {result.source.name} · 스캔 {result.scanned}종목 · 충족 <b className="text-alpha-300">{result.matched}</b>
              {result.excluded > 0 && ` · 데이터 부족 제외 ${result.excluded}`}
              {/* ★어느 거래소 일봉인지★ 서버가 에코할 때만(코인을 실제로 훑은 회차)
                  붙는다. 빗썸·코인원 계좌 고객의 조건검색도 업비트의 일봉으로 도는데
                  화면이 그 말을 안 해서, 제 거래소 종목이 안 나오는 것을 조건식 탓으로
                  읽었다. `ok` 갈래의 백테스트 기간 줄과 같은 꼴(` · <거래소> 일봉`). */}
              {conditionScanSourceNote(result.coin_exchange) &&
                ` · ${conditionScanSourceNote(result.coin_exchange)}`}
              {/* ★언제 받은 값인지 여기서 말한다★ 종전에는 이 사실이 「스캔 시세」 열
                  제목의 `title=` 에만 있어 **마우스를 올려야만** 보였다. 이 패널은 켜
                  두는 화면이라 아침에 돌린 표가 오후까지 그대로 서 있는데(`scanPriceLabel`
                  머리말), 올려 보지 않은 고객에게는 그 값이 언제 것인지 알 방법이 0곳이었다.
                  폰은 같은 줄을 이미 보이게 적는다(`condition-search.tsx` 의 `scanPriceNote`).
                  ★못 읽은 시각은 지어내지 않는다(§178)★ `null` 이면 이 조각이 아예 안 붙는다. */}
              {scanPriceMetaNote(result.generated_at) &&
                ` · ${scanPriceMetaNote(result.generated_at)}`}
            </span>
          )}
          {/* 위 요약과 **같은 flex 줄**이다 — 한 줄 안에서 배율이 갈리면 큰 글자가
              작은 글자의 몫을 뺏는다. 그래서 형제 둘을 같이 태운다(라벨 :724 는
              text-xs = rem 이라 이미 배율을 따르고 있었다). */}
          {scanning && <span className="text-[0.625rem] text-slate-400 animate-pulse">실데이터 검색 중...</span>}
        </div>

        {/* ★「지금 시세가 아니다」를 **눈에 보이게** 말한다 (2026-09-25, 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹` 읽기)★
            종전에 이 사실은 표 머리 `title=` 하나에만 있어 **마우스를 올려야**
            보였다 — 앞 회차가 이 자리에 보이게 붙인 것은 **시각뿐**이다
            (`scanPriceMetaNote` → `· 14:32 스캔 시세`). 폰은 같은 말을 처음부터 보이게 적는다
            (`alpha-mobile/.../scanPriceLabel.ts` 의 `scanPriceNote`). 근거는 `lib/scanPriceLabel.ts`.
            ★스크롤 밖에 둔다★ 표를 내려보는 동안에도 이 줄은 그대로 서 있어야 한다. */}
        {panelView === 'items' && result && (
          <p className="text-[0.625rem] text-amber-300/80 leading-relaxed mt-1">{SCAN_PRICE_STALE_NOTE}</p>
        )}

        <div className="flex-1 overflow-y-auto mt-1.5">
          {/* §178 — 보낸 수와 훑은 수를 둘 다 말한다. 상한(100)·일봉 소스 없음으로
              빠진 종목을 안 말하면 고객은 '관심종목을 다 훑었는데 안 걸렸다'고 읽는다. */}
          {result && result.universe === 'custom' && !scanning && (
            <div className="mb-1.5 rounded-md border border-navy-700 bg-navy-900/60 px-2 py-1.5">
              <div className="text-[0.625rem] text-slate-400">
                {scannedScope === 'holdings' ? '보유종목' : '관심종목'}{' '}
                {result.requested ?? result.scanned}종목을 보냈고 {result.scanned}종목을 훑었습니다.
                {(result.truncated ?? 0) > 0
                  && ` 한 번에 100종목까지라 ${result.truncated}종목은 이번에 빠졌습니다.`}
              </div>
              {/* 모의 보유를 통째로 못 읽은 스캔 — 위 「N종목을 보냈고 N종목을 훑었습니다」는
                  **보낸 것 기준**이라 이 사실을 말하지 않는다. 여기서 안 적으면 고객은
                  좁혀서 훑은 결과를 보유 전체를 훑은 결과로 읽는다(§178). */}
              {scannedScope === 'holdings' && scannedPaperGap && (
                <div className="mt-1 pt-1 border-t border-navy-700/60">
                  <div className="text-[0.5625rem] font-bold text-warn">{scannedPaperGap.title}</div>
                  <div className="text-[0.5625rem] text-slate-500 leading-relaxed">
                    {scannedPaperGap.detail}
                  </div>
                </div>
              )}
              {/* 반대쪽 — 실계좌 보유를 못 읽고 모의만 훑은 스캔. 브리지가 꺼져 있어도
                  `positions` 는 빈 배열이라, 이 줄이 없으면 고객은 자기 실계좌 보유가
                  '조건에 안 걸린 것'으로 읽는다(§178). */}
              {scannedScope === 'holdings' && scannedLiveGap && (
                <div className="mt-1 pt-1 border-t border-navy-700/60">
                  <div className="text-[0.5625rem] font-bold text-warn">{scannedLiveGap.title}</div>
                  <div className="text-[0.5625rem] text-slate-500 leading-relaxed">
                    {scannedLiveGap.detail}
                  </div>
                </div>
              )}
              {/* ★그 보유가 실계좌가 아니었던 회★ 위 두 줄은 «못 훑은 것» 을 말하고,
                  이 줄은 «훑긴 훑었는데 실계좌가 아니었다» 를 말한다. */}
              {scannedScope === 'holdings' && scannedBridgeMockGap && (
                <div className="mt-1 pt-1 border-t border-navy-700/60">
                  <div className="text-[0.5625rem] font-bold text-warn">{scannedBridgeMockGap.title}</div>
                  <div className="text-[0.5625rem] text-slate-500 leading-relaxed">
                    {scannedBridgeMockGap.detail}
                  </div>
                </div>
              )}
              {/* ★훑지 «않은» 계좌가 남아 있던 회★ 위 줄들은 훑은 그 보유를 두고 하는
                  말이다. 이 줄만이 **아예 보지 않은 계좌**를 말한다 — 없으면 고객은
                  나머지 계좌 보유도 훑고 「안 걸렸다」고 읽는다(§178). */}
              {scannedScope === 'holdings' && scannedOtherAccountGap && (
                <div className="mt-1 pt-1 border-t border-navy-700/60">
                  <div className="text-[0.5625rem] font-bold text-warn">{scannedOtherAccountGap.title}</div>
                  <div className="text-[0.5625rem] text-slate-500 leading-relaxed">
                    {scannedOtherAccountGap.detail}
                  </div>
                </div>
              )}
              {/* ★위 줄의 이웃★ 저쪽은 «키움 계좌를 하나만 훑었다», 이쪽은 «키움이 아닌
                  실계좌는 아예 읽지 않는다» 다. 둘 다 없으면 고객은 그 계좌 보유도
                  훑고 「안 걸렸다」고 읽는다(§178). */}
              {scannedScope === 'holdings' && scannedUnreadLiveGap && (
                <div className="mt-1 pt-1 border-t border-navy-700/60">
                  <div className="text-[0.5625rem] font-bold text-warn">{scannedUnreadLiveGap.title}</div>
                  <div className="text-[0.5625rem] text-slate-500 leading-relaxed">
                    {scannedUnreadLiveGap.detail}
                  </div>
                </div>
              )}
              {/* 훑을 수 없어 **아예 보내지도 못한** 보유 — 서버 응답의 unsupported 에는
                  담기지 않는다(보낸 적이 없으므로). 여기서 말하지 않으면 고객은
                  자기 선물 포지션을 '훑었는데 안 걸린 것'으로 읽는다(§178). */}
              {scannedScope === 'holdings'
                && scannedUnsupported.length + scannedLiveUnsupported.length > 0 && (
                <div className="mt-1 pt-1 border-t border-navy-700/60">
                  <div className="text-[0.5625rem] font-bold text-warn">
                    훑지 못한 보유 {scannedUnsupported.length + scannedLiveUnsupported.length}종목
                  </div>
                  {scannedUnsupported.map((u) => (
                    <div key={`${u.market}:${u.code}`} className="text-[0.5625rem] text-slate-500 leading-relaxed">
                      {u.code} · 모의 · {u.label}{u.short ? ' · 매도(숏)' : ''} — {u.reason}
                    </div>
                  ))}
                  {scannedLiveUnsupported.map((u) => (
                    <div key={`live:${u.code}`} className="text-[0.5625rem] text-slate-500 leading-relaxed">
                      {u.name !== u.code ? `${u.name} (${u.code})` : u.code} · 실계좌 — {u.reason}
                    </div>
                  ))}
                </div>
              )}
              {(result.unsupported?.length ?? 0) > 0 && (
                <div className="mt-1 pt-1 border-t border-navy-700/60">
                  <div className="text-[0.5625rem] font-bold text-warn">
                    훑지 못한 {result.unsupported!.length}종목
                  </div>
                  {result.unsupported!.map((u) => (
                    <div key={u.code} className="text-[0.5625rem] text-slate-500 leading-relaxed">
                      {u.name !== u.code ? `${u.name} (${u.code})` : u.code} — {u.reason}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
          {/* 왜 결과가 안 나왔는지 — 토스트가 사라진 뒤에도 여기 남는다(§178). */}
          {panelView === 'failed' && !scanning && scanFail && (
            <div className="min-h-full flex items-center justify-center px-3">
              <div className="max-w-sm text-center">
                <div className="text-xs font-bold text-warn">조건검색을 실행하지 못했습니다</div>
                <div className="mt-1.5 text-xxs text-slate-400 leading-relaxed whitespace-pre-line">
                  {scanFail.text}
                </div>
                {scanFail.retryable && lastTarget && (
                  <button
                    type="button"
                    disabled={!loggedIn}
                    onClick={() => runScan(lastTarget)}
                    className="mt-2.5 px-3 py-1 rounded bg-navy-800 border border-alpha-500/40 text-xxs font-semibold text-alpha-300 hover:bg-navy-700 disabled:opacity-50"
                  >
                    다시 시도
                  </button>
                )}
              </div>
            </div>
          )}
          {panelView === 'idle' && !scanning && (
            <div className="min-h-full flex items-center justify-center text-xxs text-slate-600">
              좌측에서 조건식을 만들거나 프리셋을 선택해 [▶ 실행]을 누르세요.
            </div>
          )}
          {panelView === 'no_match' && result && !scanning && (
            <div className="min-h-full flex items-center justify-center text-xxs text-slate-500">
              <div className="text-center">
                <div>조건을 충족하는 종목이 없습니다. (스캔 {result.scanned}종목 · 데이터 부족 제외 {result.excluded})</div>
                {/* ★0건일 때가 그 말이 가장 필요한 자리다★ 원인을 단정하지는 않는다
                    (조건이 까다로워 0건일 수도 있다) — 훑은 범위만 적는다(§178). */}
                {conditionScanScopeNote(result.coin_exchange) && (
                  <div className="mt-1 text-amber-300/80">{conditionScanScopeNote(result.coin_exchange)}</div>
                )}
              </div>
            </div>
          )}
          {panelView === 'items' && result && (
            <table className="w-full text-xxs">
              <thead className="sticky top-0 bg-navy-900">
                <tr className="text-slate-500 text-left">
                  <th className="py-1 px-1.5 font-medium">종목</th>
                  {/* ★「현재가」가 아니다★ 이 값은 조건을 판정한 일봉의 마지막 종가이고
                      (`condition_engine.py:1081`), 이 표는 스캔 뒤 가격을 다시 받지 않는다 —
                      켜 둔 패널에서 아침에 돌린 값이 오후까지 「현재가」로 서 있었다(§178). */}
                  <th
                    className="py-1 px-1.5 font-medium text-right whitespace-nowrap"
                    title={scanPriceTitle(result.generated_at)}
                  >
                    {SCAN_PRICE_LABEL}
                  </th>
                  <th className="py-1 px-1.5 font-medium">근거값</th>
                  <th className="py-1 px-1.5 font-medium text-center w-32">미리보기·등록</th>
                </tr>
              </thead>
              <tbody>
                {result.items.map((it) => {
                  const badge = ASSET_BADGE[it.asset]
                  const holdingSource = scannedScope === 'holdings' ? scannedHoldingSource[it.code] : undefined
                  const isActive = chartItem?.asset === it.asset && chartItem?.code === it.code
                  return (
                    <tr
                      key={`${it.asset}:${it.code}`}
                      onClick={() => setChartItem(it)}
                      className={`border-t border-navy-800 cursor-pointer ${
                        isActive ? 'bg-blue-600/20' : 'hover:bg-navy-800/40'
                      }`}
                      title="클릭하면 하단에 차트가 표시됩니다"
                    >
                      <td className="py-1 px-1.5">
                        <span className={`px-1 mr-1 rounded-sm border text-[0.5rem] font-bold ${badge.cls}`}>
                          {badge.label}
                        </span>
                        {/* 보유처 뱃지 — 모의 보유를 실계좌로 읽으면 고객이 없는 돈으로
                            판단한다. 보유종목 스캔일 때만 뜬다. */}
                        {holdingSource && (
                          <span className={`px-1 mr-1 rounded-sm border text-[0.5rem] font-bold ${
                            isLiveMoneyBadge(holdingSource, scannedBridgeKind)
                              ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                              : 'bg-slate-500/15 text-slate-300 border-slate-500/30'
                          }`}>
                            {holdingSourceLabel(holdingSource, scannedBridgeKind)}
                          </span>
                        )}
                        <span className="font-semibold text-slate-200">{it.name}</span>
                        <span className="ml-1 text-[0.5625rem] text-slate-600 font-mono">{it.code}</span>
                      </td>
                      <td className="py-1 px-1.5 text-right font-mono text-slate-300">{priceText(it)}</td>
                      <td className="py-1 px-1.5 text-[0.5625rem] text-slate-400 font-mono" title={evidenceText(it.evidence)}>
                        {evidenceText(it.evidence)}
                      </td>
                      <td className="py-1 px-1.5 text-center">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); handlePreviewItem(it) }}
                            className="px-1.5 py-0.5 rounded bg-navy-800 border border-alpha-500/40 text-[0.625rem] font-semibold text-alpha-200 hover:bg-navy-700"
                            title="과거 성과 미리보기 (읽기 전용 — 등록 아님)"
                          >
                            📊
                          </button>
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); setConfirmItem(it) }}
                            className="px-2 py-0.5 rounded bg-alpha-500/20 border border-alpha-500/40 text-[0.625rem] font-semibold text-alpha-200 hover:bg-alpha-500/30"
                            title="예/아니오 간편등록 (사전동의 시스템트레이딩)"
                          >
                            ⚡ 등록
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* ── 선택 종목 차트 — 백엔드 실캔들 자체 렌더링 (트레이딩뷰 미사용) ── */}
        {chartItem && (
          <div className="shrink-0 h-[42%] min-h-[180px] mt-1 border-t border-navy-700 flex flex-col">
            <div className="flex items-center gap-1.5 px-1 pt-1 shrink-0">
              {/* 큰글씨 배율 — 이 줄은 rem 로 바꿔도 차트가 한 픽셀도 안 줄어든다(실측:
                  _preview_condchart_trunc_*). 줄높이는 ✕(text-xs)가 정하므로 px→rem
                  전후가 100/115/130/145% 에서 28 / 31.6 / 35.2 / 38.8 로 동일하고,
                  폭은 최악(해외주식·GOOGL·145%)도 321.9/862 라 넘침이 없다. */}
              <span className={`px-1 rounded-sm border text-[0.5rem] font-bold ${ASSET_BADGE[chartItem.asset].cls}`}>
                {ASSET_BADGE[chartItem.asset].label}
              </span>
              <span className="text-xxs font-semibold text-slate-200">{chartItem.name}</span>
              <span className="text-[0.5625rem] text-slate-600 font-mono">{chartItem.code}</span>
              <button
                type="button"
                onClick={() => setChartItem(null)}
                className="ml-auto text-slate-600 hover:text-slate-300 text-xs px-1"
                title="차트 닫기"
              >
                ✕
              </button>
            </div>
            <div className="flex-1 min-h-0">
              <SymbolCandleChart asset={chartItem.asset} code={chartItem.code} />
            </div>
          </div>
        )}

        {/* 법적 문구 (§178) — 결과 하단 상시 표시 */}
        <p className="mt-1 shrink-0 text-[0.5625rem] text-slate-500 leading-tight">
          ⚠️ 조건검색 결과는 매수추천이 아니며, 투자 판단과 그 결과(수익·손실)의 책임은 투자자 본인에게 있습니다.
          등록은 사용자의 [예] 선택(사전동의) 시에만 시스템트레이딩으로 예약됩니다 — 조건 충족만으로 주문하지 않습니다.
        </p>
      </div>

      {/* 행별 [예/아니오] 간편등록 미니모달 (AIRecommendations 패턴 재사용) */}
      {confirmItem && (
        <RegisterConfirmModal
          item={confirmItem}
          conditionName={result?.source.name ?? '조건식'}
          onClose={() => setConfirmItem(null)}
        />
      )}

      {/* 과거 성과 미리보기 모달 (읽기 전용 — 조건 규칙으로 종목 백테스트) */}
      <BacktestPreviewModal
        open={previewOpen}
        request={previewReq}
        label={previewLabel}
        approxNotes={CONDITION_SIM_APPROX_NOTES}
        approxSubject="조건식"
        onClose={() => setPreviewOpen(false)}
      />
    </div>
  )
}

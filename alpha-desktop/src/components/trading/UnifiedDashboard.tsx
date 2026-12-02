// 통합 대시보드 — 멀티 인스턴스 / 자산군 통합 뷰 (#10 개편 — 2026-07-04)
//
// 회장님 요구: 내 모든 분산 포트폴리오의 실시간 등락 + 업비트식 원형(도넛) 포트폴리오로
//   투자 비중·투자 성향·현재 수익률을 한눈에, 그리고 AI가 성향을 분석해
//   앞으로 어떻게 투자·배분하면 좋을지 조언.
//
// 구성:
//   ① 상단 요약(총평가·총수익률·포트폴리오 수 등 KPI)
//   ② 도넛 차트(업비트식 비중) + 범례(비중%·평가손익 매수적/매도청)
//   ③ AI 조언 카드(성향·요약·제안·위험도, source 배지, 참고용 고지)
//   ④ 인스턴스 현황 테이블(실시간 등락, 금융사명 클릭 시 실시간매매로 이동)
//
// ★ 실데이터만 사용: 코인 인스턴스는 backendId 로 crypto-balance(READ-ONLY) 를 호출해
//   실보유(총평가·보유코인)를 끌어온다. 주식 인스턴스는 잔고 소스가 없으면 정직 빈상태.
//   가짜 데이터·가짜 수익예측 금지(§178). AI 조언은 실분석이 없으면 '예시(미리보기)'로만.

import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useAppStore } from '../../store/useAppStore'
import { useLayoutStore } from '../../store/useLayoutStore'
import { brokerAssetClass, isCoinAssetClass, type AssetClass } from '../../types'
import { cryptoBalanceTargets, hasCryptoBalanceRoute } from '../../lib/cryptoBalanceTargets'
import { applyCoinBalanceOutcomes, succeededOutcomeIds } from '../../lib/coinBalanceStorePatch'
import { stockBalanceTargets, stockStaleLinkNote, type StockBalanceOutcome } from '../../lib/stockBalanceLink'
import { mockPersistedAssetNote } from '../../lib/mockPersistedAsset'
import {
  sharedPaperAccountDropped,
  sharedPaperAccountKeep,
  sharedPaperAccountKey,
  sharedPaperAccountTotalNote,
} from '../../lib/sharedPaperAccount'
import { instanceStartVerdict } from '../../lib/instanceStartResult'
import { engineWindowNotice, type EngineWindowLike } from '../../lib/engineWindowNotice'
import { instanceStopVerdict } from '../../lib/instanceStopResult'
import { instancePauseVerdict } from '../../lib/instancePauseResult'
import { reloadInstancesNow } from '../../lib/reloadInstances'
import { INSTANCE_STATUS_LABEL, instanceStatusRereadNote } from '../../lib/instanceStatusReread'
import { DEFAULT_STOP_LABEL, canResetMockInstance, mockResetConfirmText, mockResetVerdict } from '../../lib/mockResetVerdict'
import {
  canRecheckConnection,
  recheckVerdictFromCryptoBalance,
  recheckVerdictFromCryptoBalanceError,
} from '../../lib/connectCheck'
import { canRelinkInstanceKeys, RELINK_BUTTON_LABEL, RELINK_BUTTON_TITLE } from '../../lib/instanceKeyRelink'
import InstanceKeyRelinkModal from '../modals/InstanceKeyRelinkModal'
import {
  canRecheckStockConnection,
  recheckVerdictFromStockBalance,
  recheckVerdictFromStockBalanceError,
} from '../../lib/stockConnectCheck'
import { MOCK_RESET_TOAST_MS, mockResetThrownToast } from '../../lib/mockResetThrown'
import { clearedMockResetStale, mockResetClearsStale } from '../../lib/mockResetStale'
import AssetAllocationChart, {
  COIN_PALETTE, type DonutSlice, type GenericSlice,
} from './AssetAllocationChart'
import TransferHistoryPanel from '../dashboard/TransferHistoryPanel'
import {
  startInstance,
  stopInstance,
  pauseInstance,
  resetMockInstance,
  getAuthToken,
  getCryptoBalance,
  getStockBalance,
  getSniperStatus,
  fetchPortfolioAdvice,
  listScheduled,
  scheduledCurrency,
  getEngineWindow,
  type CryptoHolding,
  type PortfolioAdvice,
} from '../../api/backend'
import { toast, toastSuccess, toastError, toastWarn } from '../Toast'
import { apiErrorText, NOT_LOGGED_IN_ACTION_TEXT } from '../../lib/apiErrorText'
import { setVisibleInterval } from '../../lib/visibleInterval'
import FactInterpText from '../common/FactInterpText'
import { coinEvalBasis, evalBasisMark, evalBasisNote } from '../../lib/coinEvalBasis'
import { aggBuyPrice, aggCurrentPrice, aggMark, aggNote } from '../../lib/coinAggPrice'
import { venueCodes, coinRowVenueText, coinDonutVenueNote } from '../../lib/coinRowVenue'
import { brokerLabel } from '../../lib/brokerBrand'
import { unvaluedQty, unvaluedMark, unvaluedNote, unvaluedOnlyRowsByCurrency, unvaluedSymbolCount, showCoinTable, coinDonutFallbackNote, emptyDonutHeadline } from '../../lib/coinUnvalued'
import { sellableCell, sellableCellFor } from '../../lib/coinSellableCell'
import { wonText, pnlWonText, priceWonText } from '../../lib/donutLegendText'
import { riskLevelTone, tendencyTone } from '../../lib/riskLevelTone'
import {
  adviceExampleReason,
  adviceExampleFootnote,
  adviceExampleBadgeTitle,
} from '../../lib/adviceExample'
import { coinAdviceHoldings, coinAdviceTotal, splitCoinBucketsBySymbol, splitStockBucketBySymbol, stockAdviceHoldings } from '../../lib/adviceCoinBasis'
import { pickBridgeAccount } from '../../lib/bridgeBalance'
import { bridgeAdviceAccountScopeNote } from '../../lib/bridgeAccountScopeNote'
import { bridgeLinkLost } from '../../lib/bridgeServerKindNote'
import { countRunningByInstance, strategyCountView, isTruncated, strategyCountFailNote } from '../../lib/instanceStrategyCounts'
import { instanceListEmptyView, assetDonutEmptyView, INSTANCE_LIST_UNLOADED_KPI_NOTE } from '../../lib/instanceListEmptyState'
import { todayPnlAggregate, totalPnlAggregate, totalPnlSyncedRows, totalPnlPctByCurrency, pnlWonOf, instancePnlView, PNL_UNSYNCED_NOTE } from '../../lib/launchOverview'
import { instanceAssetNote, instanceStaleLinkNote, assetNoteLines, staleAssetTotalNote, ASSET_UNSYNCED_NOTE, STALE_LINK_MARK, type CoinBalanceFail } from '../../lib/instanceAssetNote'
import { deadInstanceNotice, deadInstanceLines } from '../../lib/deadInstanceNotice'
import { liveOrderBlockedNotice } from '../../lib/liveOrderBlockedNotice'
import { instanceBotRowNote, type InstanceBotStatusLike } from '../../lib/instanceBotRowNote'
import { sumByCurrency, amountPartsText, profitPartsText, profitPartsTone, assetMeasured, type BarAmount } from '../../lib/instanceBarSummary'
import { coinBalanceAgeNote } from '../../lib/coinBalanceFreshness'
import { assetDonutGroups, DONUT_SPLIT_NOTE, CURRENCY_LABELS, type AssetDonutGroup } from '../../lib/assetDonutGroups'
import { coinDonutGroups, COIN_TABLE_SPLIT_NOTE, type CoinDonutRow, type CoinDonutGroup } from '../../lib/coinDonutGroups'
// ★자산군 이름은 이 화면이 정하지 않는다★ (2026-09-26 · BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ ❸)
//   이 화면·도넛·아침 시작 창이 각자 7칸 표를 들고 있었고 `crypto` 한 칸이 갈렸다.
import { ASSET_CLASS_NAMES } from '../../lib/assetClassLabel'


const STATUS_BADGE: Record<string, string> = {
  running: 'bg-profit/20 text-profit border-profit/30',
  paused:  'bg-warn/20 text-warn border-warn/30',
  stopped: 'bg-slate-700 text-slate-400 border-slate-600',
  error:   'bg-loss/20 text-loss border-loss/30',
}
// ★표와 토스트가 같은 글자를 쓴다★ (2026-09-20 · BACKLOG ᵈʳᵛ-a⁵ᵃ) 모름 갈래에서
//   목록을 다시 읽고 「…상태는 「중지」 입니다」라고 말하는 그 문장이 이 표를 가리키므로,
//   글자가 갈리면 고객이 둘을 다른 것으로 읽는다 — 한 벌은 `lib/instanceStatusReread` 다.
const STATUS_LABEL = INSTANCE_STATUS_LABEL

/**
 * 시작·중지·일시정지가 «모른다» 로 끝난 회에 **그 자리에서 목록을 다시 읽고** 서버가
 * 말하는 상태 한 문장을 돌려준다. (2026-09-20 · BACKLOG ᵈʳᵛ-a⁵ᵃ)
 *
 * ★왜 화면이 하나★ 세 판정은 순수함수라 네트워크를 못 탄다. 다시 읽는 한 벌
 * (`reloadInstancesNow`)도 이미 있고, 그 결과를 말로 옮기는 한 벌
 * (`instanceStatusRereadNote`)도 있다 — 여기서는 둘을 잇기만 한다.
 * ★모르는 것을 단정하지 않는다★ 다시 읽기가 실패하면 상태를 짐작하지 않고 그 사실만 말한다.
 */
async function rereadInstanceStatusNote(backendId: number): Promise<string> {
  const r = await reloadInstancesNow(useAppStore)
  return instanceStatusRereadNote({
    error: r.error,
    status: r.instances?.find((i) => i.backendId === backendId)?.status ?? null,
  })
}

/**
 * 시작·중지·일시정지가 «사유를 아는 채로» 실패한 회에 **목록을 다시 읽는다.**
 * (2026-09-25 · BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹ 의 `instanceStatusReread` 쌍을 읽다 났다)
 *
 * ★토스트는 사라지고 사유는 남아야 한다★ 실패한 갈래에서 서버는 사유를 인스턴스에
 * 적어 두고 목록 라우트가 그것을 `stop_notice` 로 실어 보낸다
 * (`instance_manager.instance_stop_notice` — 정지 실패 · 시작 실패 · 코인 봇 정지 실패 ·
 * 서버가 말없이 정정한 정지). 계좌 표에는 그 줄을 세울 자리가 이미 있는데
 * (`⚠ {inst.stopNotice}` · 탭줄 `⚠`), **PC 에서 목록을 다시 읽는 곳이 0곳**이라
 * 그 자리가 영영 비어 있었다 — 토스트가 사라지면 「무엇이 안 멈췄는지」가 화면에서
 * 통째로 없어지고, 다음에 앱을 켤 때까지 돌아오지 않았다. 코인 봇이 아직 도는 회는
 * 그 사이에도 **실계좌에서 주문이 계속 나간다.**
 *
 * ★폰은 이미 그렇게 한다★ `alpha-mobile/app/(tabs)/instances.tsx` 의 세 갈래가
 * 모두 `if (!verdict.unknown) await refresh()` 다 — 같은 규칙을 PC 에 맞춘다.
 *
 * ★모름 갈래는 두 번 읽지 않는다★ 그쪽은 `rereadInstanceStatusNote` 가 이미 읽었다.
 * ★실패해도 조용하다★ 다시 읽기가 실패하면 스토어에 사유만 남는다(부팅 때와 같은
 * 한 벌) — 방금 띄운 토스트 위에 두 번째 토스트를 얹지 않는다.
 */
async function reloadAfterKnownFailure(unknown: boolean): Promise<void> {
  if (unknown) return
  await reloadInstancesNow(useAppStore)
}

// 코인 인스턴스 판정 (crypto/spot/futures)
// ★앱 공용 한 벌을 그대로 부른다★ (2026-09-05 조각 ㋿¹⁹⁰) TradingScreen·StatusBar 가
//   쓰는 `isCoinAssetClass` 와 글자까지 같은 규칙이었다 — 사본을 남기면 갈린다.
function isCoinAsset(ac: AssetClass): boolean {
  return isCoinAssetClass(ac)
}

// `crypto-balance` 라우트가 **실제로 서비스하는** 자산군 (2026-09-05 조각 ㋿¹⁷³″)
// ★근거는 백엔드 소스다★ `app/api/routes/instances.py` 의
//   `ac = inst.asset_class or "stock"` / `if ac != "crypto": raise HTTPException(400, …)`
//   — 국내 거래소(업비트·빗썸·코인원)만 받고 나머지는 **읽어 보지도 않고** 거절한다.
// 종전에는 위 `isCoinAsset`(crypto|spot|futures)으로 대상을 골라, 바이낸스·바이비트·
//   OKX·탭비트(`futures`)·바이낸스현물·코인베이스·크라켄·쿠코인(`spot`) 계좌마다
//   **30초에 한 번씩 400 이 뻔한 요청**이 나갔고, 그 400 이 화면에서
//   「거래소 잔고 요청이 거절되었습니다 (HTTP 400) · 코인(crypto) 인스턴스만 지원합니다.」
//   로 그려졌다 — 고객이 인스턴스를 잘못 만든 줄 읽히는 말인데 사실이 아니다(§178).
// ★2026-09-05 조각 ㋿¹⁸⁸ — 라우트가 넓어졌다★ 백엔드가
//   `if ac not in ("crypto", "spot", "futures")` 로 바뀌어 글로벌 거래소(바이낸스·바이비트·
//   OKX·탭비트·코인베이스·크라켄·쿠코인)도 `holdings` 를 낸다. 그래서 표·도넛·각주가
//   **이미 있는 배선 그대로** 켜진다 — 여기서 걸러 내면 그 계좌는 총액만 뜨고 무엇으로
//   이루어졌는지는 영영 못 본다.
// ★통화는 섞이지 않는다★ 행·도넛·KPI 는 `scheduledCurrency(assetClass)` 로 KRW/USD 를
//   갈라 세므로(`coinHoldingsByCurrency`·`sumByCurrency`), USDT 금액이 원화 합계에
//   더해지지 않는다.
// ★2026-09-05 조각 ㋿¹⁹⁰ — 이 술어와 «누구에게 묻는가» 는 이제
//   `src/lib/cryptoBalanceTargets.ts` 한 벌이다★ 같은 판정을 `useInstanceHydrate` 가
//   **다르게**(`assetClass === 'crypto'`) 갖고 있어, 글로벌 거래소 계좌가 앱을 켠 직후에는
//   잔고를 아예 안 물었다(중지된 계좌는 스냅샷도 안 와서 평가금액이 영영 비었다).
//   그래서 여기서 다시 적지 않고 그 파일을 부른다 — 위 문단은 왜 넓어졌는지의 기록이다.

// 글로벌 거래소(CCXT) — 코인 계좌지만 위 라우트가 대상으로 삼지 않는다.
function isGlobalExchange(ac: AssetClass): boolean {
  return isCoinAsset(ac) && !hasCryptoBalanceRoute(ac)
}

/**
 * 보유 한 건 + **어느 거래소** 것인지 (2026-09-10 조각 ᵃ⁴-①′ᵐ¹ᶜ³ᵃ¹).
 * `CryptoHolding` 을 그대로 넓힌 꼴이라, 이 배열을 받던 기존 판정
 * (`aggMark`·`coinEvalBasis`·`unvalued*`·`sellableCell*`)은 한 줄도 안 바뀐다.
 */
type CoinHoldingWithVenue = CryptoHolding & { venue: string }

// 인스턴스별 실잔고(코인) — crypto-balance 응답 요약
interface LiveBalance {
  totalEvalKrw: number | null      // 총 평가금액 (총KRW + Σ평가) — null 이면 미조회/실패
  availableKrw: number | null      // 매매가능 KRW
  holdings: CryptoHolding[]         // 보유 코인
  connected: boolean                // 실데이터 수신 성공 여부
  // ★왜 비었는지까지 들고 온다★ (2026-09-05 조각 ㋿¹⁷¹″) 종전에는 `connected` 한 칸만
  //   남겨, 서버가 200 으로 준 사유(`no_keys`)도 던져진 예외(401·타임아웃)도 전부
  //   같은 `false` 로 뭉갰다 — 표의 '평가금액' 칸이 침묵하는 `—` 를 냈다.
  //   `null` 이면 사유가 없다(성공했거나 아직 안 물어봤다).
  fail: CoinBalanceFail | null
}

// 평가손익 금액 근사: pnl_rate(%) 와 현재 평가금액에서 원금 역산 → (평가액 - 원금)
function pnlWon(value: number, pnlRatePct: number): number {
  const rate = pnlRatePct / 100
  const principal = 1 + rate !== 0 ? value / (1 + rate) : value
  return value - principal
}

// 코인 보유 1건 평가손익 = (현재가 - 매수가) × 수량. 현재가/매수가 미상이면 0.
function holdingPnl(h: CryptoHolding): number {
  if (h.current_price <= 0 || h.avg_buy_price <= 0) return 0
  return (h.current_price - h.avg_buy_price) * h.balance
}

/**
 * 자산군 도넛 묶음 감싸개 (조각 ㋿¹⁰⁸).
 * ★통화가 하나면 상자를 만들지 않는다★ 종전 DOM 그대로여야 `panel h-full` 이
 *  `minHeight: 232` 칸을 그대로 채운다 — 감싸면 흔한 화면(원화 한 벌)이 바뀐다.
 */
function Wrap({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  return enabled ? <div className="space-y-2">{children}</div> : <>{children}</>
}

export default function UnifiedDashboard() {
  const instances = useAppStore((s) => s.instances)
  // 국내주식 종목 목록 — 키움 브리지가 채운다(조각 ㋿¹²¹). 조언 페이로드에서
  // 「국내주식」 한 줄을 종목 줄로 펼 때만 쓴다.
  const positions = useAppStore((s) => s.positions)
  // 브리지가 지금 로그인해 있는 키움 계좌번호 — 키움 인스턴스가 둘 이상일 때만 쓴다(조각 ㋿¹²³).
  const bridgeAccountNo = useAppStore((s) => s.bridgeAccountNo)
  // ★조각 ᵃ²′²¹ᵃ★ 브리지가 `/health` 로 실어 준 **그 로그인의 계좌 목록**. 위 `positions`
  //   가 그 중 한 계좌 몫이라는 사실을 조언 카드가 말할 근거다(잔고·체결·미체결과 같은 값).
  //   못 읽었으면 `null` 이라 화면이 한 글자도 안 바뀐다(§178).
  const bridgeAccounts = useAppStore((s) => s.bridgeAccounts)
  // 끊긴 회에 「지금 로그인해 있는」이라 단언하지 않기 위한 판정 — 다른 고지와 같은 한 벌.
  const balanceUnloadedReason = useAppStore((s) => s.balanceUnloadedReason)
  const instancesLoaded = useAppStore((s) => s.instancesLoaded)
  // 「분산 포트폴리오 현황」의 빈 자리 — «못 읽음»과 «없음»을 가른다.
  const instanceListView = instanceListEmptyView({ count: instances.length, loaded: instancesLoaded })
  // ★KPI 4칸도 같은 판정 한 벌을 쓴다★ 목록을 못 읽은 동안 「0원」·「0개」·「0 / 0」은
  //   **잰 적 없는 숫자**고(§178), 「연결된 포트폴리오가 없습니다」는 못 읽은 것을 없다고
  //   말하는 것이다. 판정을 새로 만들지 않는다 — `instances.length>0` 이면 `ready` 라
  //   시세·잔고가 들어온 화면은 어제와 한 픽셀도 다르지 않다.
  const instancesUnloaded = instanceListView.kind === 'unloaded'
  const setActiveInstance = useAppStore((s) => s.setActiveInstance)
  // ★ '+ 추가'(증권사 추가)는 결제화면(PaymentModal)을 거치도록 통일 (#2 배선과 동일)
  const setShowPaymentModal = useAppStore((s) => s.setShowPaymentModal)
  const updateInstanceStatus = useAppStore((s) => s.updateInstanceStatus)
  // 금융사명 클릭 → 해당 인스턴스 활성화 + 실시간매매 탭 전환 (store 액션 호출만)
  const setMainTab = useLayoutStore((s) => s.setMainTab)
  const [busyId, setBusyId] = useState<string | null>(null)

  // ── 「총 평가금액」이 «언제» 읽은 값인지 ────────────────────────────────────
  //   ★왜(2026-09-12 조각 ᵃ²ᵇ¹ᵇ²ᶜ)★ 매매 화면 탭줄 「전체」와 이 타일은 **같은 계좌의
  //   같은 금액**을 더한다(`assetMeasured` → `sumByCurrency` 한 벌). 그런데 나이를
  //   말하는 쪽은 탭줄뿐이었다 — 고객이 대시보드를 열어 두면 같은 숫자를 두 화면이
  //   서로 다르게 말한다(한쪽은 「3시간 전 값」, 이쪽은 아무 말 없음).
  //   ★이 화면에서도 늙는다★ 아래 코인 폴링은 `setVisibleInterval` 이라 **창이 가려지면
  //   멈추고**, 주식 금액은 애초에 이 화면이 안 읽는다 — 백엔드 스냅샷(WS `instance_sync`)
  //   으로만 오므로 연결이 끊기거나 계좌가 멈추면 그대로 선 채 늙는다.
  //   ★기존 `⚠`(`staleAssetTotalNote`)은 이 경우를 못 잡는다★ 그 판정은 서버가 준
  //   «사유»가 있을 때만 켜진다. 못 읽은 것이 아니라 **안 읽은 것**은 사유가 없다.
  //   ★판정·문구를 새로 만들지 않는다★ 탭줄이 쓰는 `coinBalanceAgeNote` 한 벌 그대로다.
  //   두 맵도 섞지 않는다 — 갈래마다 제 시각을 쓴다(탭줄과 같은 규약).
  const coinBalanceReadAt = useAppStore((s) => s.coinBalanceReadAt)
  const instanceSyncAt    = useAppStore((s) => s.instanceSyncAt)
  // 경과를 말하려면 시계가 흘러야 한다. 1분 간격이고 **가려지면 멈춘다**(저사양 PC).
  const [ageNowMs, setAgeNowMs] = useState(() => Date.now())
  useEffect(() => setVisibleInterval(() => setAgeNowMs(Date.now()), 60_000), [])

  // ── [시작] 을 «누르기 전» 에 서 있는 고지 ──────────────────────────────────
  //   ★고객이 겪던 일(2026-09-16 운영 실측 · BACKLOG P00 ①-1ᵇ)★ 저녁·주말에 [▶ 시작]
  //   을 누르면 매매 엔진은 첫 바퀴에 끝나고 몇 초 뒤 '중지' 로 돌아간다. 지난 조각은
  //   그것을 «누른 뒤» 에 말했지만, 그 한 번은 그대로 났다 — 그리고 그 계좌에 돌던
  //   예약매매 전략이 함께 일시정지되고 자동으로 재개되지 않았다(고객의 실손해).
  //   ★판정·문장은 백엔드 한 벌★ 여기서 요일·시각을 다시 재지 않는다. 고객 PC 시계가
  //   틀어져 있어도 서버와 같은 말을 해야 한다.
  //   ★1분마다 다시 묻는다★ 15:20·자정을 넘기면 답이 달라진다 — 한 번만 물으면
  //   자정 뒤에도 「오늘 장이 마감되어」가 남아 거짓이 된다(§178).
  //   가려지면 멈춘다(저사양 PC).
  const [engineWindow, setEngineWindow] = useState<EngineWindowLike | null>(null)
  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const win = await getEngineWindow()
        if (!cancelled) setEngineWindow(win ?? null)
      } catch {
        // 못 물었으면 **아무 말도 하지 않는다** — 종전 화면 그대로다(0픽셀).
        if (!cancelled) setEngineWindow(null)
      }
    }
    load()
    const stop = setVisibleInterval(load, 60_000)
    return () => { cancelled = true; stop() }
  }, [])

  // ── 코인 인스턴스 실잔고 배선 (READ-ONLY crypto-balance) ────────────────────
  //   backendId 있는 코인 인스턴스마다 잔고 조회 → id 기준 맵. 30초 폴링.
  //   주식 인스턴스는 잔고 소스가 없어 여기서 채우지 않는다(정직 빈상태).
  const [liveBalances, setLiveBalances] = useState<Record<string, LiveBalance>>({})

  // ── 주식 인스턴스 연결 확인 배선 (READ-ONLY stock-balance) ──────────────────
  //   ★2026-09-07 조각 ⓒ-2⁗★ 위 코인 배선의 주석은 「주식 인스턴스는 잔고 소스가
  //   없어 여기서 채우지 않는다」였다 — 그 말이 더는 사실이 아니다. 백엔드에
  //   `GET /api/instances/{id}/stock-balance`(`routes/instances.py:913`)가 있고,
  //   그것은 **주문이 실제로 갈 그 런타임 broker** 에게 잔고를 묻는다.
  //   여기서 «금액을 바꾸지는 않는다» — `effAsset` 은 종전 그대로 스냅샷이다.
  //   묻는 이유는 하나뿐이다: **그 스냅샷이 지금 값인지**를 말하기 위해서다.
  const [stockOutcomes, setStockOutcomes] = useState<Record<string, StockBalanceOutcome>>({})

  // ── 코인 봇(WILD_SNIPER) 상태 (READ-ONLY sniper status) ─────────────────────
  //   ★왜(2026-09-07 조각 38)★ 봇은 계좌 런타임 «밖»에서 도는 별개의 루프고, 계좌
  //   [정지]·계정 잠금(만료·어드민 정지)·탈퇴로도 멈춘다. 그 사실이 닿는 화면은
  //   스나이퍼 패널 하나뿐이라, 계좌 목록만 보는 고객은 봇이 꺼진 줄도 몰랐다
  //   (계정 잠금 갈래는 고객이 누른 적이 없어 토스트조차 없다). 반대로 계좌를
  //   멈췄는데 봇을 못 멈춘 갈래(`still_running`)는 ★실계좌에서 주문이 계속 나간다★.
  //   묻는 대상은 잔고와 같은 코인 계좌뿐이다 — 백엔드도 코인 자산군만 받는다
  //   (`routes/sniper.py _check_ownership`: crypto|futures|spot 외 400).
  const [botStatus, setBotStatus] = useState<Record<string, InstanceBotStatusLike>>({})

  // ── 인스턴스별 '실행 중인 전략 수' (READ-ONLY listScheduled) ────────────────
  //   ★`TradingInstance.runningStrategies` 는 쓰는 코드가 한 줄도 없다★ 생성 경로가
  //   전부 0 을 넣고 끝이라, 이 표의 '전략' 열은 전략이 몇 개 돌든 늘 `0` 이었다.
  //   진짜 재료는 서버 예약전략 목록의 `instance_id` 다(백엔드 FK → trading_instances.id).
  //   받기 전에는 숫자를 찍지 않는다 — '못 받은 0' 과 '세어 보니 0' 은 다르다(§178).
  const [stratCounts, setStratCounts] = useState<Record<number, number>>({})
  const [stratLoaded, setStratLoaded] = useState(false)
  // 서버 목록이 상한(200)에 닿아 잘렸을 수 있는가 — 그러면 화면은 `N+` 로 찍는다.
  const [stratTruncated, setStratTruncated] = useState(false)
  // 못 받은 회의 **사유** — 표 아래 안내문이 원인을 단정하지 않게 하려고 들고 있는다.
  //   받은 회에는 `null` 로 되돌린다(낡은 사유를 계속 보이면 그것도 거짓이다).
  const [stratFailReason, setStratFailReason] = useState<string | null>(null)

  // 조회 대상 코인 인스턴스 시그니처(추가/삭제 시에만 재구독)
  const coinInstKey = useMemo(
    () =>
      cryptoBalanceTargets(instances)
        .map((i) => `${i.id}:${i.backendId}`)
        .join(','),
    [instances],
  )

  /** 키를 고친 직후 코인 잔고를 **기다리지 않고** 다시 읽게 하는 신호(30초 주기와 별개). */
  const [coinReloadNonce, setCoinReloadNonce] = useState(0)

  useEffect(() => {
    if (!getAuthToken()) { setLiveBalances({}); return }
    // ★라우트가 받는 자산군에만 묻는다★ (조각 ㋿¹⁷³″) 글로벌 거래소는 서버가 400 으로
    //   거절하므로 물어도 얻는 것이 없고, 30초마다 그 400 이 반복됐다.
    const targets = cryptoBalanceTargets(instances)
    if (targets.length === 0) { setLiveBalances({}); return }

    let cancelled = false
    const load = async () => {
      const entries = await Promise.all(
        targets.map(async (inst) => {
          try {
            const res = await getCryptoBalance(inst.backendId as number)
            const bal: LiveBalance = {
              totalEvalKrw: res.total_eval_krw,
              availableKrw: res.available_krw,
              holdings: Array.isArray(res.holdings) ? res.holdings : [],
              connected: res.reason == null,
              // ★서버가 200 으로 준 사유를 버리지 않는다★ 백엔드는 키가 없으면
              //   `_empty("no_keys")`, 조회가 터지면 `_empty("error: …")` 를 보낸다
              //   (`app/api/routes/instances.py`). 종전에는 이 문자열을 boolean 으로만
              //   읽고 버려, 키를 안 건 고객이 화면에서 그 사실을 알 길이 없었다.
              fail: res.reason == null ? null : { kind: 'server', reason: res.reason },
            }
            return [inst.id, bal] as const
          } catch (err) {
            // 실패는 미연결로 처리(가짜 금지) — connected=false, 값 null.
            // ★사유는 들고 온다★ 401(세션 만료)·타임아웃·서버 오류를 표가 갈라 말한다.
            const bal: LiveBalance = {
              totalEvalKrw: null, availableKrw: null, holdings: [], connected: false,
              fail: { kind: 'thrown', error: err },
            }
            return [inst.id, bal] as const
          }
        }),
      )
      if (cancelled) return
      setLiveBalances(Object.fromEntries(entries))
      // ★이 폴링 결과를 이 컴포넌트 안에만 두지 않는다★ (2026-09-07 조각 ⓒ-2‴)
      //   같은 사실을 쓰는 화면이 하나 더 있다 — 매매 화면 맨 위 탭줄의 「전체」다.
      //   그 근거(`coinConnected`·`coinBalanceReason`)를 채우는 곳은 `useInstanceHydrate`
      //   하나뿐이었고 그것은 **마운트 때 한 번** 돈다. 그래서 앱을 켠 «뒤» 키가 끊기면
      //   아래 표·KPI 는 곧 사실대로 말하는데 탭줄만 옛 합계를 말없이 보여 줬고,
      //   키를 다시 걸어 살아나도 `⚠` 가 안 사라졌다(§178 — 지난 값을 지금 값처럼).
      //   ★규칙은 여기 적지 않는다★ 하이드레이트와 **같은 함수**로 얹는다.
      //   ★안 바뀐 회차는 스토어를 갈지 않는다★ 30초마다 매매 화면을 통째로 다시
      //   그리면 저사양 PC 에서 그대로 체감된다 — 함수가 같은 참조를 돌려준다.
      const cur = useAppStore.getState().instances
      const outcomes = entries.map(([id, bal]) => ({
        id,
        total: bal.totalEvalKrw,
        // 던져진 예외는 서버 사유가 아니다 — 지어내지 않고 `null` 로 둔다
        // (하이드레이트가 `r === null` 을 다루는 것과 한 글자 같은 규약).
        reason: bal.fail?.kind === 'server' ? bal.fail.reason : null,
      }))
      const patched = applyCoinBalanceOutcomes(cur, outcomes)
      if (patched !== cur) useAppStore.getState().setInstances(patched)
      // ★«언제» 읽었는지도 같이 적는다★ (2026-09-12 조각 ᵃ²ᵇ¹ᵇ)
      //   이 폴링은 **이 화면이 떠 있을 때만** 돈다. 고객이 매매 화면으로 돌아가면
      //   시각은 여기서 멈추고, 탭줄 「전체」가 그 나이를 말한다.
      useAppStore.getState().markCoinBalanceRead(succeededOutcomeIds(outcomes), Date.now())
    }
    load()
    // 저사양 PC 대응 — 창이 가려진 동안에는 폴링을 멈춘다
    const stop = setVisibleInterval(load, 30_000)
    return () => { cancelled = true; stop() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coinInstKey, coinReloadNonce])

  // 조회 대상 주식 인스턴스 시그니처 — `status` 까지 넣는다(가동/중지가 바뀌면 재구독).
  const stockInstKey = useMemo(
    () =>
      stockBalanceTargets(instances)
        .map((i) => `${i.id}:${i.backendId}`)
        .join(','),
    [instances],
  )

  // 주식 계좌 연결 확인 — 코인 잔고와 **같은 주기·같은 성질**(가려지면 멈춘다).
  // ★가동 중인 계좌에만 묻는다★ 중지된 계좌는 서버가 `not_running` 을 줄 것이 이미
  //   정해져 있고 화면이 그 답으로 할 말도 없다(`stockBalanceTargets`).
  // ★스토어를 갈지 않는다★ 코인 갈래는 금액까지 얹지만 이쪽은 «사실 한 줄» 만
  //   쓰므로 컴포넌트 state 로 충분하다 — 30초마다 매매 화면을 다시 그리지 않는다.
  useEffect(() => {
    if (!getAuthToken()) { setStockOutcomes({}); return }
    const targets = stockBalanceTargets(instances)
    if (targets.length === 0) { setStockOutcomes({}); return }

    let cancelled = false
    const load = async () => {
      const entries = await Promise.all(
        targets.map(async (inst) => {
          try {
            const res = await getStockBalance(inst.backendId as number)
            return [inst.id, { kind: 'server', reason: res.reason } as StockBalanceOutcome] as const
          } catch {
            // 서버 사유를 못 받았다 — 지어내지 않고 그 사실만 남긴다(§178).
            return [inst.id, { kind: 'thrown' } as StockBalanceOutcome] as const
          }
        }),
      )
      if (cancelled) return
      setStockOutcomes(Object.fromEntries(entries))
    }
    load()
    const stop = setVisibleInterval(load, 30_000)
    return () => { cancelled = true; stop() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stockInstKey])

  // 코인 봇 상태 — 잔고와 같은 대상·같은 주기(가려지면 멈춘다).
  // ★실패는 값을 지어내지 않고 그 계좌를 빼는 것으로 끝난다★ 못 물어본 계좌는
  //   `instanceBotRowNote` 가 `null` 을 내 아무 말도 하지 않는다(§178).
  useEffect(() => {
    if (!getAuthToken()) { setBotStatus({}); return }
    const targets = cryptoBalanceTargets(instances)
    if (targets.length === 0) { setBotStatus({}); return }

    let cancelled = false
    const load = async () => {
      const entries = await Promise.all(
        targets.map(async (inst) => {
          try {
            return [inst.id, await getSniperStatus(inst.backendId as number)] as const
          } catch {
            return [inst.id, null] as const // 못 물었다 — 「멈춰 있다」고 하지 않는다
          }
        }),
      )
      if (cancelled) return
      const next: Record<string, InstanceBotStatusLike> = {}
      for (const [id, res] of entries) if (res) next[id] = res
      setBotStatus(next)
    }
    load()
    const stop = setVisibleInterval(load, 30_000)
    return () => { cancelled = true; stop() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coinInstKey])

  useEffect(() => {
    if (!getAuthToken()) {
      // ★여기는 «서버 연결» 을 확인할 것이 없다★ 토큰이 없어 요청을 아예 안 보냈다.
      setStratLoaded(false); setStratCounts({}); setStratTruncated(false)
      setStratFailReason(NOT_LOGGED_IN_ACTION_TEXT)
      return
    }
    let cancelled = false
    const load = async () => {
      try {
        // ★상태로 좁혀서 부른다★ 서버는 한 번에 200행만 준다(`scheduled_strategy.py:1151`).
        //   전건을 받으면 끝난 전략(exited/cancelled) 이 상한을 먹어 **돌고 있는 것이
        //   목록에서 밀려난다** — 그러면 화면이 실제보다 적은 수를 단정한다.
        //   세는 상태 둘만 따로 부르면 각각 200 까지라 이력이 자리를 뺏지 않는다.
        const [pending, entered] = await Promise.all([
          listScheduled('pending_entry'),
          listScheduled('entered'),
        ])
        if (cancelled) return
        const rows = [...(pending ?? []), ...(entered ?? [])]
        setStratCounts(countRunningByInstance(rows))
        setStratTruncated(isTruncated((pending ?? []).length, (entered ?? []).length))
        setStratLoaded(true)
        setStratFailReason(null)
      } catch (e) {
        // 실패는 '못 받음' 으로 둔다(가짜 금지). 한 번도 못 받았으면 stratLoaded 가
        // 계속 false 라 화면은 숫자 대신 '—' 를 유지한다. 직전에 받은 값이 있으면
        // 그건 지우지 않는다 — 일시적 네트워크 실패로 고객 화면을 비우지 않는다.
        // ★사유는 버리지 않는다★ 표 아래 안내문이 이 말을 그대로 싣는다.
        if (!cancelled) setStratFailReason(apiErrorText(e, '잠시 후 다시 시도해 주세요.'))
      }
    }
    load()
    // 저사양 PC 대응 — 창이 가려진 동안에는 폴링을 멈춘다
    const stop = setVisibleInterval(load, 30_000)
    return () => { cancelled = true; stop() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 인스턴스의 '실효 평가금액' — 코인 실잔고가 있으면 그 값, 없으면 store 값(주식 등)
  const effAsset = (inst: (typeof instances)[number]): number => {
    const lb = liveBalances[inst.id]
    if (lb && lb.totalEvalKrw != null) return lb.totalEvalKrw
    return inst.totalAsset || 0
  }
  // 코인 인스턴스인데 실잔고 조회에 성공(빈 계좌 포함)했는지 — 빈상태 판정용
  const isCoinConnected = (inst: (typeof instances)[number]): boolean => {
    const ac = inst.assetClass ?? brokerAssetClass(inst.brokerType)
    if (!isCoinAsset(ac)) return false
    return !!liveBalances[inst.id]?.connected
  }
  // '평가금액' 칸이 '—' 인 이유 한 줄 — 없으면 null(사유를 지어내지 않는다).
  // 판정은 칸과 표 아래 문단이 **같은 한 벌**을 부른다(조각 ㋿¹⁷¹ 과 같은 규약) —
  // 「칸은 '—' 인데 사유는 없음」이 생기지 않는다.
  const assetNoteOf = (inst: (typeof instances)[number]): string | null => {
    const ac = inst.assetClass ?? brokerAssetClass(inst.brokerType)
    return instanceAssetNote({
      isCoin: isCoinAsset(ac),
      // 글로벌 거래소(조각 ㋿¹⁷³″) — 요청을 안 보내던 동안 `fail` 이 영영 `null` 이라
      // 이 칸이 **침묵하는 `—`** 로 돌아가는 것을 막던 갈래다.
      // ★조각 ㋿¹⁸⁸ 부터 이 판정은 항상 `false` 다★ 라우트가 spot·futures 를 받으므로
      //   그 계좌도 이제 서버가 준 진짜 사유(`no_keys`·`no_quote`·`error: …`)를 들고 온다 —
      //   「서버가 제공하지 않는다」는 더는 사실이 아니라서 그 문구를 켜면 안 된다(§178).
      globalExchange: isGlobalExchange(ac),
      // ★왜 비었는지는 자산군이 아니라 «동기화 대상인가» 로 갈린다★ (조각 ㋿¹⁷⁵)
      //   조각 ㋿¹⁷⁴ 부터 백엔드가 글로벌 거래소 잔고를 해석해 싣는데,
      //   `run_instance_sync_loop` 이 `status.in_(["running","paused"])` 만 돌린다 —
      //   중지된 계좌는 `_sync_one` 이 불리지도 않아 스냅샷이 영영 안 온다.
      //   판정은 **백엔드 필터와 같은 두 상태**다(새 규칙을 짓지 않는다).
      syncing: inst.status === 'running' || inst.status === 'paused',
      fail: liveBalances[inst.id]?.fail ?? null,
      instanceId: inst.backendId ?? null,
      // 주식 갈래(2026-09-05 조각 ㋿¹⁷¹‴) — 「아직 못 받음」과 「받아 보니 0원」을
      // 가르는 유일한 근거다. 없으면 종전처럼 침묵하는 `—` 로 돌아간다.
      assetSynced: inst.assetSynced,
      // ★키가 없다고 할 때 «어디서 고치는지» 를 같이 말한다 (2026-09-23 · 조각 `ᵈʳᵛ-o¹ᵇ³ᵃ`)★
      //   이 표의 그 행에는 `[🔑 API 키 다시 넣기]` 가 실제로 선다 — 다만 **그 버튼을 받는
      //   계좌에만** 선다. 그래서 자리 이름을 문장에 베껴 적지 않고 **버튼을 그리는 그
      //   판정 한 벌**(`canRelinkInstanceKeys`)을 그대로 넘긴다. 버튼이 안 서는 회에
      //   「이 행의 …」 라고 하면 종전 문장과 똑같은 거짓말이 된다(§178).
      relink: canRelinkInstanceKeys({
        assetClass: ac, isMock: inst.isMock, backendId: inst.backendId,
      }) ? 'here' : 'none',
    })
  }
  // 칸에 **금액이 서 있는데** 지금은 거래소가 답하지 않는 계좌 — 그 사실 한 줄.
  // ★위 `assetNoteOf` 와 겹치지 않는다★ 저쪽은 칸이 '—' 일 때, 이쪽은 칸에 지난
  //   스냅샷 숫자가 그대로 찍혀 있을 때다. 종전에는 이 줄이 사유 문단(`:450`)과
  //   툴팁(`:1424`) 양쪽에서 `asset > 0` 이라는 이유로 걸러져, 키가 끊긴 계좌가
  //   화면에서는 멀쩡히 붙어 있는 것처럼 보였다(§178 — 지난 값을 지금 값처럼).
  const staleLinkNoteOf = (inst: (typeof instances)[number]): string | null => {
    const ac = inst.assetClass ?? brokerAssetClass(inst.brokerType)
    // ★멎은 모의투자 계좌의 «마지막으로 잰» 금액 (2026-09-18 · BACKLOG ᶜᵖⁿ-b⁶ᵃ⁴ˣ²ᵃ¹ᵃ′¹)★
    //   `mergeInstanceRows` 가 서버 `config['mock_state']` 에서 읽어 세운 값이다. 종전에는
    //   이 칸이 「아직 받지 못했습니다」였다 — 값이 오고 있었는데 안 읽은 것이다(§178).
    //   ★숫자만 세우면 지금 값으로 읽힌다★ 그래서 시각이 있는 회에만 세우고, 그 시각을
    //   여기서 한 줄로 말한다. 다른 사유(거래소가 답을 끊음)와 **섞지 않는다** — 이쪽은
    //   장애가 아니라 «안 돌고 있는 계좌» 이고, 고객이 할 일은 [시작] 하나다.
    if (inst.mockAssetAsOf) return mockPersistedAssetNote(inst.mockAssetAsOf)
    // 주식 갈래(2026-09-07 조각 ⓒ-2⁗) — `instanceStaleLinkNote` 는 첫 줄이
    //   `if (!isCoin) return null` 이라 국내·해외주식 계좌는 여기서 늘 침묵했다.
    //   판정을 그 파일 안에 섞지 않은 이유: 두 라우트가 답하는 범위가 다르다
    //   (코인은 중지된 계좌도 답하고, 주식은 가동 중인 런타임만 답한다).
    if (!isCoinAsset(ac)) {
      return stockStaleLinkNote({
        isCoin: false,
        shownAsset: effAsset(inst),
        outcome: stockOutcomes[inst.id] ?? null,
      })
    }
    return instanceStaleLinkNote({
      isCoin: isCoinAsset(ac),
      shownAsset: effAsset(inst),
      fail: liveBalances[inst.id]?.fail ?? null,
      instanceId: inst.backendId ?? null,
      // 위 `assetNoteOf` 와 **같은 판정**이다 — 이 줄도 같은 `no_keys` 를 말한다.
      relink: canRelinkInstanceKeys({
        assetClass: ac, isMock: inst.isMock, backendId: inst.backendId,
      }) ? 'here' : 'none',
    })
  }

  const handleToggle = async (instId: string, backendId: number | undefined, isRunning: boolean) => {
    if (!backendId) {
      toastError('서버 미연동 인스턴스 — 로그인 후 재추가가 필요합니다.')
      return
    }
    if (!getAuthToken()) {
      toastError('로그인이 필요합니다.')
      return
    }
    setBusyId(instId)
    try {
      if (isRunning) {
        // ★200 을 '멈췄다' 로 읽지 않는다★ (2026-09-06) — 엔진 실행이 취소를 버티면
        //   백엔드는 200 + `status:'stop_failed'` 를 준다. 예전에는 그때도 목록을
        //   '중지' 로 바꾸고 「인스턴스 중지 요청」 이라 띄워, 실계좌에서는 엔진이
        //   계속 도는데 화면만 멈춰 있었다(§178 — 시작 쪽에서 막은 그 거짓말의 정지판).
        const verdict = instanceStopVerdict(await stopInstance(backendId))
        if (verdict.stopped) {
          updateInstanceStatus(instId, 'stopped')
          toastSuccess(verdict.text)
        } else {
          // 상태는 건드리지 않는다 — 멈추지 않았으므로 '가동중' 이 사실이다.
          // (`updateInstanceStatus` 는 `stopNotice` 를 지운다 — 여기서 부르면
          //  서버가 남긴 정지 실패 안내를 화면에서 지워 버린다.)
          // ★모름 갈래는 «시키지» 않고 «읽는다» (2026-09-20 · BACKLOG ᵈʳᵛ-a⁵ᵃ)★
          //   이 화면에 「새로고침」 버튼은 0곳이다 — 고객에게 찾으라고 하는 대신
          //   여기서 목록을 다시 읽고 서버가 말하는 상태를 그대로 덧붙인다.
          toastError(verdict.text + (verdict.unknown ? await rereadInstanceStatusNote(backendId) : ''))
          await reloadAfterKnownFailure(verdict.unknown)
        }
      } else {
        // ★200 을 '켜졌다' 로 읽지 않는다★ (2026-09-06) — 어댑터가 안 붙으면 백엔드는
        //   200 + `status:'error'` 를 준다. 예전에는 그때도 목록을 '가동중' 으로 바꾸고
        //   「인스턴스 시작 요청」 이라 띄워, 엔진이 뜨지도 않았는데 화면만 돌아갔다(§178).
        const verdict = instanceStartVerdict(await startInstance(backendId))
        if (verdict.running) {
          updateInstanceStatus(instId, 'running')
          // ★'켜졌다' 와 '초록 ✓' 는 다른 말이다★ (2026-09-17) 장 마감 뒤·주말에
          //   켜면 매매 엔진 스케줄러가 첫 바퀴에 끝나 몇 초 뒤 서버가 '중지' 로
          //   정정하고, 이 인스턴스의 예약매매 전략도 함께 일시정지한다. 그것을
          //   초록 ✓ 「시작했습니다」로 띄우면 다음 화면의 '중지' 가 고장으로 읽힌다
          //   — 2026-09-16 운영 실측에서 고객이 겪던 그 자리다.
          //   문장은 백엔드가 만들고(`scheduler.market_closed_start_note`) 여기서는
          //   **어느 색으로 띄울지만** 정한다.
          if (verdict.ok) toastSuccess(verdict.text)
          else toastWarn(verdict.text)
        } else {
          // 상태는 건드리지 않는다 — 켜지지 않았으므로 종전 그대로가 사실이다.
          // ★모름 갈래는 목록을 다시 읽는다★ (2026-09-20 · BACKLOG ᵈʳᵛ-a⁵ᵃ) — 위 [중지] 와 같은 규칙.
          toastError(verdict.text + (verdict.unknown ? await rereadInstanceStatusNote(backendId) : ''))
          await reloadAfterKnownFailure(verdict.unknown)
        }
      }
    } catch (e) {
      // '전환 실패: ' 는 무엇이 실패했는지 말하고 있어 그대로 둔다(㋕ᶠ¹–ᶠ⁴ 와 같은 판단).
      // 뒤의 내부 API 경로(`/api/instances/12/start`)·JSON 껍데기만 걷는다(조각 ㋕ᶠ⁵).
      toastError(`전환 실패: ${apiErrorText(e, '잠시 후 다시 시도해주세요')}`)
    } finally {
      setBusyId(null)
    }
  }

  // ★일시정지는 정지와 다른 일이다★ (2026-09-06 조각 ⓟ) 런타임(브로커 연결·잔고
  //   sync)은 살려 두고 매매만 멈춘다 — 잠깐 쉬려는 고객이 [중지] 로 계좌를 통째로
  //   내릴 필요가 없다. 폰은 이미 이 버튼을 갖고 있었는데(`47f35ffde`) PC 에서는
  //   `pause` 호출부가 **0곳**이라, 같은 계좌를 PC 로 보는 고객만 이 길이 없었다.
  //   판정·문구는 폰과 **같은 규칙 한 벌**(`lib/instancePauseResult`)을 쓴다.
  const handlePause = async (instId: string, backendId: number | undefined) => {
    if (!backendId) {
      toastError('서버 미연동 인스턴스 — 로그인 후 재추가가 필요합니다.')
      return
    }
    if (!getAuthToken()) {
      toastError('로그인이 필요합니다.')
      return
    }
    setBusyId(instId)
    try {
      // ★200 을 '멈췄다' 로 읽지 않는다★ 엔진을 세우지 못하면 백엔드는 200 +
      //   `status:'pause_failed'` 를 주고 DB 를 'running' 인 채로 둔다 — 그때 목록만
      //   '일시정지' 로 바꾸면 실계좌에서는 계속 주문이 나간다(§178).
      const verdict = instancePauseVerdict(await pauseInstance(backendId))
      if (verdict.paused) {
        updateInstanceStatus(instId, 'paused')
        // ★성공해도 띄운다★ 예약매매 전략이 함께 멈췄고 **재개는 수동**이라는 것을
        //   지금 말하지 않으면 고객은 [시작] 만 누르고 켜진 줄 안다.
        toastSuccess(verdict.text)
      } else {
        // 상태는 건드리지 않는다 — 멈추지 않았으므로 '가동중' 이 사실이다.
        // ★모름 갈래는 목록을 다시 읽는다★ (2026-09-20 · BACKLOG ᵈʳᵛ-a⁵ᵃ) — [시작]·[중지] 와 같은 규칙.
        toastError(verdict.text + (verdict.unknown ? await rereadInstanceStatusNote(backendId) : ''))
        await reloadAfterKnownFailure(verdict.unknown)
      }
    } catch (e) {
      toastError(`일시정지 실패: ${apiErrorText(e, '잠시 후 다시 시도해주세요')}`)
    } finally {
      setBusyId(null)
    }
  }

  // ★이미 등록해 둔 계좌가 «지금도» 붙는지 고객이 눌러서 확인하는 자리★
  //   (2026-09-19 조각 ᵝ¹ᵅ¹ᵇ¹) 폰에는 이 버튼이 있고 PC 에는 0곳이었다 — 근거·문구는
  //   `lib/connectCheck` 한 벌이 갖는다(화면에서 짓지 않는다).
  //   ★새 백엔드 경로 0건★ 등록 화면이 부르는 READ-ONLY `crypto-balance` 그대로다.
  const [checkingId, setCheckingId] = useState<string | null>(null)
  // ★이미 만든 계좌의 키를 고치는 자리★ (2026-09-23 조각 `ᵈʳᵛ-o¹ᵇ³`) PC 에는 이 자리가
  //   0곳이라, 거래소에서 키를 폐기·교체한 고객이 앱 안에서 고칠 방법이 없었다
  //   (`NO_KEYS_NOTE` 가 가리키던 「인스턴스 설정」이 실재하지 않았다).
  //   ★새 백엔드 경로 0건★ `PUT /api/instances/{id}` 가 이미 받던 `api_key/api_secret` 이다.
  const [relinkTarget, setRelinkTarget] = useState<{ backendId: number; name: string } | null>(null)
  const handleRecheck = async (instId: string, backendId: number | undefined, name: string) => {
    if (!backendId) {
      toastError('서버 미연동 인스턴스 — 로그인 후 재추가가 필요합니다.')
      return
    }
    if (!getAuthToken()) {
      toastError('로그인이 필요합니다.')
      return
    }
    setCheckingId(instId)
    try {
      const verdict = recheckVerdictFromCryptoBalance(await getCryptoBalance(backendId))
      const body = `'${name}' — ${verdict.title} ${verdict.detail}`
      if (verdict.kind === 'verified') toastSuccess(body)
      else if (verdict.kind === 'unverified') toastWarn(body)
      else toastError(body)
    } catch (e) {
      // ★못 물어본 것과 거절당한 것을 섞지 않는다★ 통신이 끊긴 것은 키가 틀린 것이
      //   아니다. 이 갈래는 '응답 없음' 으로만 말하고 계좌를 탓하지 않는다(§178) —
      //   폰(`instances.tsx onRecheck`)과 같은 규칙이다.
      // ★서버가 사유를 적어 보낸 회에는 그 문장을 앞에 세운다★ (`ᵈʳᵛ-h⁴ᵐ¹ᵍ`) —
      //   종전에는 `e` 를 버려서 404·401·503 의 한국어가 토스트에 0글자 갔다.
      const verdict = recheckVerdictFromCryptoBalanceError(e)
      toastError(`'${name}' — ${verdict.title} ${verdict.detail}`)
    } finally {
      setCheckingId(null)
    }
  }

  // ★주식 계좌도 같은 자리에서 물어본다★ (2026-09-19 조각 ᵝ¹ᵅ¹ᵇ¹ᵃ) 위 코인 갈래는
  //   `crypto-balance`, 이쪽은 **가동 중인 런타임 broker** 를 읽는 `stock-balance` 다
  //   — 답하는 범위가 달라 판정도 따로 한 벌이다(`lib/stockConnectCheck`).
  //   ★새 백엔드 경로 0건★ 이 화면이 이미 30초마다 부르는 READ-ONLY 라우트 그대로다.
  const handleRecheckStock = async (
    instId: string,
    backendId: number | undefined,
    name: string,
    assetClass: AssetClass | '' | undefined,
  ) => {
    if (!backendId) {
      toastError('서버 미연동 인스턴스 — 로그인 후 재추가가 필요합니다.')
      return
    }
    if (!getAuthToken()) {
      toastError('로그인이 필요합니다.')
      return
    }
    setCheckingId(instId)
    try {
      const verdict = recheckVerdictFromStockBalance(await getStockBalance(backendId), assetClass)
      const body = `'${name}' — ${verdict.title} ${verdict.detail}`
      if (verdict.kind === 'verified') toastSuccess(body)
      else if (verdict.kind === 'unverified') toastWarn(body)
      else toastError(body)
    } catch (e) {
      // 통신이 끊긴 것은 증권사가 거절한 것이 아니다 — 계좌를 탓하지 않는다(§178).
      // ★다만 서버가 사유를 적어 보낸 회는 그 한 문장을 앞에 세운다(조각 ᵈʳᵛ-h⁴ᵐ¹ᵍ′¹)★
      //   여기 닿는 것이 「끊긴 회」만이 아니다 — `getStockBalance` 는 `apiFetch` 라
      //   2xx 가 아닌 모든 응답을 던진다(404·401 인증만료·DB 가 죽은 회의 503).
      const verdict = recheckVerdictFromStockBalanceError(e, assetClass)
      toastError(`'${name}' — ${verdict.title} ${verdict.detail}`)
    } finally {
      setCheckingId(null)
    }
  }

  // ★연습이란 망치고 다시 하는 것이다★ (2026-09-10 조각 ㋐-2ᵃ¹ᵃ‴¹ᵐ³) 모의투자
  //   계좌를 만들 수는 있게 됐는데(`a2490ab85`) 되돌리는 길이 PC 에 **0곳**이었다 —
  //   말아먹으면 계좌를 지우고 새로 만드는 수밖에 없었다. 백엔드는 이미
  //   `POST /api/instances/{id}/reset-mock` 을 갖고 있다.
  //   판정·문구는 `lib/mockResetVerdict` 한 벌이 만든다 — 화면에서 짓지 않는다.
  /** 되돌린 계좌의 «잰 값» 표시를 거둔다 — 안 바뀌면 스토어를 건드리지 않는다. */
  const clearResetStale = (instId: string) => {
    const s = useAppStore.getState()
    const next = clearedMockResetStale(s.instances, instId)
    // `setInstances` 가 대시보드 합계까지 다시 센다 — 여기서 따로 부르지 않는다.
    if (next !== s.instances) s.setInstances(next)
  }

  const handleResetMock = async (
    instId: string,
    backendId: number | undefined,
    name: string,
    isRunning: boolean,
    assetClass: AssetClass | '' | undefined,
  ) => {
    if (!backendId) {
      toastError('서버 미연동 인스턴스 — 로그인 후 재추가가 필요합니다.')
      return
    }
    if (!getAuthToken()) {
      toastError('로그인이 필요합니다.')
      return
    }
    // 되살릴 수 없는 일이라 반드시 묻는다 — 지워지는 것을 백엔드가 실제로 지우는
    // 것과 같게 적는다(§178).
    // ★자산군을 실어 보낸다 (2026-09-20 조각 ᵈʳᵛ-a⁴)★ 코인 모의 계좌는 멈춰
    //   있는 동안 되돌릴 수 없어서(`instances.py:2052`), 가동 중일 때 「멈춘 뒤
    //   되돌려라」고 말하면 되돌릴 수 있는 유일한 상태를 고객이 스스로 없앤다.
    if (!confirm(mockResetConfirmText(name, isRunning, DEFAULT_STOP_LABEL, assetClass))) return
    setBusyId(instId)
    try {
      // ★200 을 '되돌렸다' 로 읽지 않는다★ 본문 `ok` 를 본다(시작·정지·일시정지와 같은 규칙).
      // ★가리킬 칸이 «채워지는가» 는 계좌 상태로 갈린다(2026-09-20 조각 ᵈʳᵛ-a⁵)★
      //   멈춘 계좌의 「평가금액」 은 스냅샷 엔진이 안 돌아 영영 안 채워진다.
      const verdict = mockResetVerdict(await resetMockInstance(backendId), isRunning)
      // ★되돌린 뒤 «되돌리기 전 숫자» 를 그대로 두지 않는다★ (2026-09-18 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ²ᵃ¹ᵃ′)
      //   종전 주석은 「잔고 칸은 이미 도는 폴링이 다시 채운다」였는데, 그 폴링
      //   (`instance_sync_engine`)의 대상은 `running`/`paused` 뿐이다 — 확인창이 권한
      //   대로 [중지] 하고 되돌린 고객의 표는 영영 안 채워졌다. 가름·지우기는
      //   `lib/mockResetStale` 한 벌이고 숫자는 짓지 않는다(자세한 근거는 그 파일).
      if (mockResetClearsStale({ kind: 'answered', reset: verdict.reset })) clearResetStale(instId)
      if (verdict.reset) toastSuccess(verdict.text)
      else toastError(verdict.text)
    } catch (e) {
      // ★모르는 회에 실패를 단정하지 않는다★ (2026-09-18 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ²ᵃ¹ᵃ)
      //   되돌리기는 `POST` 라 타임아웃이 「요청이 처리됐을 수도 있으니 …」로 오는데,
      //   여기 앞말이 「초기화 실패:」라 한 줄 안에서 앞뒤가 어긋났다. 가름과 문구는
      //   `lib/mockResetThrown` 한 벌이 만든다 — 화면에서 짓지 않는다.
      const t = mockResetThrownToast(e, isRunning)
      // ★모르는 회에도 거둔다★ 토스트가 「잔고를 확인해 주세요」라고 말하는데 바로 그
      //   자리에 되돌리기 «전» 숫자가 남아 있으면 고객은 그것을 확인하고 안 되돌아갔다고
      //   읽는다. 서버가 사유를 준 회(`known`)는 계좌가 그대로라 한 글자도 안 바꾼다.
      if (mockResetClearsStale({ kind: 'thrown', known: t.known })) clearResetStale(instId)
      toast(t.body, t.kind, MOCK_RESET_TOAST_MS, undefined, t.warning)
    } finally {
      setBusyId(null)
    }
  }

  // 금융사명 클릭 → 인스턴스 활성화 후 실시간매매 화면으로 이동
  const goToInstance = (instId: string) => {
    setActiveInstance(instId)
    setMainTab('trading')
  }

  // ── 상단 요약 KPI (실보유 합산) ──────────────────────────────────────────
  const kpi = useMemo(() => {
    // ★통화가 다른 계좌를 한 숫자로 더하지 않는다★ (2026-09-03 조각 ㋿¹⁷ᵃ)
    //   `effAsset` 이 내는 값은 **계좌 정산 통화 그대로**다 — 스냅샷 경로
    //   (`instance_sync_engine.py:110` → `useBackendWS.ts:119`)가 브로커 잔고를 그대로
    //   싣는다(미국주식=USD · 글로벌 현물/선물=USDT · 국내주식·코인 원화마켓=KRW).
    //   그런데 위 `totalAsset` 은 자산군을 안 보고 더했고 화면은 그 합에 `원` 을 붙였다.
    //   키움(원)+바이낸스 선물(USDT)을 같이 쓰는 고객은 달러를 원으로 읽었다(≈1300배).
    //   판정·문구는 새로 만들지 않는다 — 탭줄이 쓰는 `sumByCurrency`/`amountPartsText`
    //   (→ `scheduledCurrency` + `paperMoney`) 한 벌을 그대로 부른다.
    // ★못 받은 계좌를 0 으로 섞지 않는다★ (2026-09-05 조각 ㋿¹⁷¹‴ᶜ)
    //   `effAsset` 은 스냅샷이 없으면 `inst.totalAsset || 0` 으로 **0 을 낸다.** 그 0 이
    //   그대로 합에 들어가 타일은 `0원` 을 단정했는데, 바로 옆 형제 타일 둘
    //   (「총 수익률」·「오늘 수익」)과 아래 표의 '평가금액' 칸은 같은 계좌를 두고
    //   「아직 받지 못했습니다」라고 말했다 — **한 화면 안에서 세 값이 모순됐다**(§178).
    //   판정은 새로 만들지 않는다 — 탭줄이 쓰는 `assetMeasured` 한 벌 그대로다(코인은
    //   거래소 잔고 조회 성공이 곧 측정이므로 `isCoinConnected` 를 같이 넘긴다).
    const assetRows = instances.map((x) => ({
      assetClass: x.assetClass ?? brokerAssetClass(x.brokerType),
      isMock: x.isMock,
      totalAsset: effAsset(x),
      assetSynced: x.assetSynced,
      pnlSynced: x.pnlSynced,
      coinConnected: isCoinConnected(x),
    }))
    // ★한 계좌를 나눠 쓰는 줄을 두 번 더하지 않는다★ (2026-09-19 · BACKLOG ᶜᵖⁿ-b⁶ᵃ⁴ˣ²ᵃ¹ᵃ′¹ᵇ¹)
    //   코인 모의투자는 백엔드가 `PaperAccountState(user_id, market='crypto')` **한 행**으로
    //   쥔다(`unified_registry._paper_crypto_broker` → `PaperCryptoBroker`). 그래서 코인 모의
    //   인스턴스가 둘이면 두 줄이 **같은 계좌의 같은 금액**을 들고 와, 이 합이 연습 계좌
    //   1,000만원을 2,000만원으로 적었다(§178 — 있지도 않은 돈).
    //   줄은 지우지 않는다(아래 표는 종전대로 둘 다 적는다) — 합에서만 한 번 센다.
    const assetKeep = sharedPaperAccountKeep(assetRows, sharedPaperAccountKey, assetMeasured)
    const sharedPaperDropped = sharedPaperAccountDropped(assetKeep)
    const countedRows = assetRows.filter((_, i) => assetKeep[i])
    const countedCount = countedRows.length
    const totalAsset = countedRows.reduce((a, r) => a + r.totalAsset, 0)
    const assetSyncedRows = countedRows.filter(assetMeasured)
    const assetSyncedCount = assetSyncedRows.length
    // ★합에 섞인 «지금 값이 아닌 금액» 을 센다★ (2026-09-06)
    //   `assetMeasured` 의 첫 갈래가 `totalAsset !== 0` 이라, 거래소가 답을 끊어도 지난
    //   스냅샷이 남아 있는 계좌는 '측정됨' 으로 이 합에 들어간다. 아래 표는 그 줄에
    //   ⚠ 를 달았는데 이 타일만 말이 없었다 — 한 화면에서 같은 계좌를 두 가지로 말한다.
    //   판정은 새로 만들지 않는다 — 표의 칸이 쓰는 `staleLinkNoteOf` 그대로다.
    const staleAssetCount = instances.filter(
      (x, i) => assetKeep[i] && assetMeasured(assetRows[i]) && staleLinkNoteOf(x) !== null,
    ).length
    const assetParts = sumByCurrency(assetSyncedRows, (r) => r.totalAsset)
    // 총 평가손익률 = Σ평가손익 / Σ원금 (원금 = 평가액 - 평가손익 근사).
    // ★못 받은 인스턴스를 `rate 0` 으로 섞지 않는다★ 그러면 그 계좌 평가금액이 원금에만
    // 들어가 분모가 커지고 수익률이 조용히 작아진다 — 스냅샷 전에는 초록 `+0.00%` 였다(§178).
    // ★평가손익도 통화가 다른 계좌를 한 숫자로 더하지 않는다★ (2026-09-03 조각 ㋿¹⁷ᵃ²ʳ)
    //   `totalPnl.pnl` 은 `launchOverview.ts:147` 이 자산군을 안 보고 더한 합이라 달러
    //   계좌의 평가손익이 원화에 섞였고, 화면은 그 합에 `원` 을 붙였다(위 「총 평가금액」·
    //   탭줄·인스턴스 표·「오늘 수익」과 같은 병). 합산 대상은 `totalPnlAggregate` 와
    //   **같은 집합**이어야 하므로 그 필터(`totalPnlSyncedRows`)와 금액 산식(`pnlWonOf`)을
    //   그대로 부른다 — 갈래를 두 벌로 만들지 않는다.
    const pnlRows = instances.map((x) => ({
      todayProfit: x.todayProfit || 0,
      todayProfitRate: x.todayProfitRate || 0,
      pnlSynced: x.pnlSynced,
      asset: effAsset(x),
      assetClass: x.assetClass ?? brokerAssetClass(x.brokerType),
      isMock: x.isMock,
    }))
    // ★손익도 같은 계좌를 두 번 세지 않는다★ (2026-09-19 · BACKLOG ᶜᵖⁿ-b⁶ᵃ⁴ˣ²ᵃ¹ᵃ′¹ᵇ¹ᵝ)
    //   앞 회차(`37d6c137b`)가 닫은 것은 「총 평가금액」 **한 타일**이다. 바로 옆 형제
    //   타일 둘(「총 수익률」·「오늘 수익」)과 도넛 묶음 %는 여전히 인스턴스마다 더해,
    //   코인 모의 인스턴스가 둘인 고객은 **같은 연습 계좌의 같은 손익**을 두 번 봤다
    //   (§178 — 있지도 않은 돈). 한 화면에서 평가금액은 한 번 세고 손익은 두 번 세면
    //   그 둘로 만든 수익률도 어긋난다.
    //   ★«잰 줄» 판정은 이 타일들의 것을 쓴다★ 평가금액 쪽 마스크(`assetKeep`)를 그대로
    //   빌려 오면 손익을 못 받은 줄이 남고 받은 줄이 버려질 수 있다 — 두 값은 서로 다른
    //   플래그로 도착한다(`assetSynced` vs `pnlSynced`). 그래서 손익은 손익의 판정
    //   (`instancePnlView`)으로 «잰 줄» 을 고른다. 남기는 줄 수는 키마다 하나로 같다.
    const pnlKeep = sharedPaperAccountKeep(
      pnlRows,
      sharedPaperAccountKey,
      (r) => instancePnlView(r).kind === 'value',
    )
    const sharedPaperPnlDropped = sharedPaperAccountDropped(pnlKeep)
    const countedPnlRows = pnlRows.filter((_, i) => pnlKeep[i])
    const todayProfit = countedPnlRows.reduce((a, r) => a + r.todayProfit, 0)
    const totalPnl = totalPnlAggregate(countedPnlRows)
    const totalPnlParts = sumByCurrency(totalPnlSyncedRows(countedPnlRows), (r) =>
      pnlWonOf(r.asset || 0, r.todayProfitRate || 0),
    )
    // 통화별 손익률 — 자산군 도넛이 묶음마다 쓴다. 판정·필터·산식은 위 타일과 한 벌이다.
    const pnlPctByCurrency = totalPnlPctByCurrency(countedPnlRows)
    // 도넛 중앙 % 는 이 타일과 같은 값을 쓴다 — 못 잰 동안에는 둘 다 숫자를 내지 않는다.
    // ★타일이 안 내는 %를 도넛이 대신 내지 않는다★ (2026-09-04 조각 ㋿¹⁰⁹)
    //   `totalPnl.rate` 의 분모는 `totalPnlAggregate` 가 자산군을 안 보고 더한 `asset` 이고
    //   그 값은 **계좌 정산 통화 그대로**다. 바로 위 타일은 통화가 둘이면 %를 안 내는데
    //   (`totalPnlParts.length > 1` 갈래) 이 값만 그 갈래를 안 거쳐, 같은 화면에서 타일은
    //   「합치지 않습니다」라 말하고 코인 도넛 중앙은 합친 %를 숫자로 찍었다(§178).
    //   환율로 합치지 않는다(폴백 상수가 섞인다 — ㋿¹⁰²). 통화가 하나면 종전 그대로다.
    const totalPnlMeasured = totalPnl.kind === 'partial' || totalPnl.kind === 'ready'
    const totalPnlMixed = totalPnlMeasured && totalPnlParts.length > 1
    const totalPnlPct = totalPnlMeasured && !totalPnlMixed ? totalPnl.rate : null
    const todayProfitRate = totalAsset > 0 ? (todayProfit / totalAsset) * 100 : 0
    const running = instances.filter((x) => x.status === 'running').length
    // '오늘 수익' 타일은 스냅샷을 받은 인스턴스만 합산한다 — 못 받은 것을 0 으로 섞으면
    // 재 본 적 없는 값을 집계 결과처럼 말하게 된다(§178).
    // ★여기도 «한 계좌는 한 번» 이다★ 위 `countedPnlRows` 와 **같은 줄**을 쓴다 —
    //   같은 화면의 형제 타일 둘이 서로 다른 집합을 세면 「오늘 수익」과 「총 수익률」이
    //   다른 계좌를 기준으로 말하게 된다.
    const todayPnl = todayPnlAggregate(
      countedPnlRows.map((r) => ({ todayProfit: r.todayProfit, pnlSynced: r.pnlSynced, asset: r.asset })),
    )
    // ★통화가 다른 계좌의 오늘 손익도 한 숫자로 더하지 않는다★ (2026-09-03 조각 ㋿¹⁷ᵃ²ᵗ)
    //   `todayPnl.profit` 은 자산군을 안 보고 더한 합이라 달러 계좌의 오늘 손익이 원화에
    //   섞였고, 화면은 그 합에 `원` 을 붙였다(위 「총 평가금액」·탭줄·인스턴스 표와 같은 병).
    //   합산 대상(스냅샷을 받은 인스턴스)은 `todayPnlAggregate` 와 **같은 판정**을 쓴다 —
    //   `instancePnlView` 한 벌을 그대로 부른다(갈래를 두 벌로 만들지 않는다).
    const todayPnlParts = sumByCurrency(
      countedPnlRows
        .filter((r) => instancePnlView(r).kind === 'value')
        .map((r) => ({ assetClass: r.assetClass, value: r.todayProfit })),
      (r) => r.value,
    )
    return { totalAsset, assetParts, assetSyncedCount, countedCount, sharedPaperDropped, sharedPaperPnlDropped, staleAssetCount, todayProfit, todayProfitRate, totalPnl, totalPnlParts, totalPnlPct, totalPnlMixed, pnlPctByCurrency, running, todayPnl, todayPnlParts, assetRows }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    // ★`stockOutcomes` 도 재료다★ (2026-09-07 조각 ⓒ-2⁗) `staleAssetCount` 가
    //   `staleLinkNoteOf` 를 부르는데 그 판정이 이제 주식 계좌도 가른다 — 넣지 않으면
    //   증권사 연결이 끊긴 뒤에도 KPI 만 옛 판정에 굳는다(바로 그 병을 고치는 조각이다).
  }, [instances, liveBalances, stockOutcomes])

  // 「총 평가금액」 합에 든 값 중 **가장 오래된 것**의 나이 한 줄.
  //   ★합에 든 계좌만 센다★ `measured` 는 타일이 실제로 더한 그 판정(`assetMeasured`)을
  //   `kpi` 가 만든 줄 그대로 태운다 — 여기서 다시 세지 않는다(두 벌이 되면 갈린다).
  //   ★다시 읽는 방법은 갈래마다 다르다★ 거래소 잔고는 이 화면이 30초마다 스스로 읽고,
  //   주식은 백엔드 스냅샷뿐이라 이 화면이 할 수 있는 일이 없다.
  //   ★없는 버튼을 약속하지 않는다★ 탭줄과 달리 이 타일은 누를 것이 없으므로
  //   `refreshBy: 'auto'` 로 **이 화면이 실제로 하는 일**만 적는다(§178).
  const assetAgeNote = useMemo(() => {
    const rows = instances.map((x, i) => ({
      id: x.id,
      measured: assetMeasured(kpi.assetRows[i]),
      refreshable: isCoinAssetClass(x.assetClass ?? brokerAssetClass(x.brokerType)),
    }))
    const readAt: Record<string, number> = {}
    for (const r of rows) {
      const at = r.refreshable ? coinBalanceReadAt[r.id] : instanceSyncAt[r.id]
      if (at != null) readAt[r.id] = at
    }
    return coinBalanceAgeNote({ rows, readAt, now: ageNowMs, refreshBy: 'auto' })
  }, [instances, kpi.assetRows, coinBalanceReadAt, instanceSyncAt, ageNowMs])

  // 표의 '오늘 수익' 열에 '—' 가 한 줄이라도 있는가 — 표 아래 사유 문단을 낼지 정한다.
  // 판정은 칸이 쓰는 것과 **같은 한 벌**이다(`instancePnlView`) — 칸은 '—' 인데 사유는
  // 안 나오는(또는 그 반대) 어긋남이 생기지 않는다.
  const anyPnlUnsynced = instances.some(
    (x) => instancePnlView({ todayProfit: x.todayProfit || 0, pnlSynced: x.pnlSynced }).kind === 'unsynced',
  )

  // 표의 '평가금액' 열이 '—' 인 줄들의 사유 — 표 아래 문단을 낼지 정한다.
  // ★칸과 같은 조건·같은 한 벌★ '—' 판정(`asset > 0 || coinConnected`)도 사유
  //   문장(`assetNoteOf`)도 칸이 쓰는 것을 그대로 쓴다 — 칸은 '—' 인데 사유는 안
  //   나오는(또는 그 반대) 어긋남이 생기지 않는다. 사유를 못 얻는 줄(주식 계좌 등)은
  //   `assetNoteLines` 가 걸러 내므로 문단이 아예 렌더되지 않는다(0픽셀).
  // ★칸에 숫자가 있는 줄도 이제 문단에 들어온다★ (2026-09-06) 종전에는
  //   `filter` 가 `effAsset > 0` 인 줄을 통째로 떨어뜨려, 거래소가 답하지 않는데
  //   지난 스냅샷 숫자가 서 있는 계좌는 사유를 낼 자리조차 없었다. 행 순서를
  //   지키려고 거르지 않고 **한 map** 으로 갈래만 나눈다 — 붙일 말이 없는 줄은
  //   `note: null` 이라 `assetNoteLines` 가 그대로 걸러 낸다(0픽셀).
  const assetNotes = assetNoteLines(
    instances.map((x) => ({
      name: x.name,
      note: effAsset(x) > 0 || isCoinConnected(x) ? staleLinkNoteOf(x) : assetNoteOf(x),
    })),
  )

  // ── 도넛 데이터 ──────────────────────────────────────────────────────────
  //   실보유 코인이 있으면 '코인별' 도넛(업비트식). 없으면 자산군별로 폴백.
  //   1) 코인별: 모든 코인 인스턴스 holdings 를 심볼별로 합산.
  //   2) 자산군별: 인스턴스 실효 평가금액을 자산군별로 합산.
  const coinDonut = useMemo<{
    slices: GenericSlice[]
    total: number
    /**
     * ★조각(비중·금액) 자체도 통화 안에서만 참이다★ (2026-09-04 조각 ㋿¹¹⁰ — BACKLOG 의 ㋿¹⁰⁹′)
     * 아래 `bySym` 은 `crypto`(원화마켓)·`spot`·`futures`(달러) 인스턴스의 보유를 자산군을
     * 안 보고 더한다. `h.eval_krw` 는 이름과 달리 바이낸스에서는 USDT 다
     * (`alpha-backend/app/api/routes/instances.py:745`) — 업비트+바이낸스를 같이 쓰는
     * 고객에게 링·범례·중앙 금액이 원과 달러를 1:1 로 더한 수였다. 조각 ㋿¹⁰⁹ 가 중앙
     * **손익률**만 막았고 조각 값은 그대로였다. 환율로 합치면 폴백 상수(㋿¹⁰²)가 섞이므로
     * 자산군 도넛(㋿¹⁰⁸)과 **같은 방식**으로 통화별 도넛을 하나씩 낸다.
     * `slices`·`total` 은 아래 '보유 코인 상세' 표·각주 3벌·AI 조언 페이로드가 쓰던
     * 그대로 남긴다(그쪽은 이 회차가 안 건드린다).
     */
    groups: CoinDonutGroup[]
    /**
     * 도넛 조각을 만들기 전의 **보유 전건**(자산군·심볼·평가액·평가손익).
     * AI 조언 페이로드가 자산군 기준을 못 만들 때 이것으로 폴백한다(조각 ㋿¹¹⁹).
     * ★심볼로 합쳐 둔 `slices` 를 쓰면 안 된다★ 그쪽은 자산군을 버려서 업비트(원)와
     *   바이낸스(USDT)의 같은 심볼이 한 줄로 붙는다 — 백엔드가 통화를 못 가른다.
     */
    rows: CoinDonutRow[]
  }>(() => {
    const bySym = new Map<string, { value: number; pnl: number }>()
    // 통화별 묶음의 재료 — 보유가 **어느 인스턴스**의 것인지(=어느 통화인지) 함께 든다.
    const rows: CoinDonutRow[] = []
    for (const inst of instances) {
      const lb = liveBalances[inst.id]
      if (!lb) continue
      const ac = inst.assetClass ?? brokerAssetClass(inst.brokerType)
      for (const h of lb.holdings) {
        if (h.eval_krw <= 0) continue
        rows.push({ assetClass: ac, symbol: h.currency, value: h.eval_krw, pnl: holdingPnl(h) })
        const prev = bySym.get(h.currency) ?? { value: 0, pnl: 0 }
        prev.value += h.eval_krw
        prev.pnl += holdingPnl(h)
        bySym.set(h.currency, prev)
      }
    }
    const total = Array.from(bySym.values()).reduce((a, x) => a + x.value, 0)
    if (total <= 0) return { slices: [], total: 0, groups: [], rows: [] }
    const slices: GenericSlice[] = Array.from(bySym.entries())
      .sort((a, b) => b[1].value - a[1].value)
      .map(([sym, v], i) => ({
        key: sym,
        label: sym,
        color: COIN_PALETTE[i % COIN_PALETTE.length],
        value: v.value,
        pct: (v.value / total) * 100,
        pnl: v.pnl,
      }))
    // 통화별 묶음 — 판정은 `lib/coinDonutGroups`(순수). 색 팔레트는 종전과 같은 벌이다.
    return { slices, total, groups: coinDonutGroups(rows, COIN_PALETTE), rows }
  }, [instances, liveBalances])

  const acDonut = useMemo<{
    slices: DonutSlice[]
    total: number
    parts: BarAmount[]
    /**
     * ★비중(%)은 통화 안에서만 참이다★ (2026-09-04 조각 ㋿¹⁰⁸ — BACKLOG 의 ㋿¹⁰⁰′)
     * 아래 `slices.pct` 는 통화를 가리지 않은 `total` 로 나눈 값이라, 키움 1,000만원 +
     * 바이낸스 선물 $10,000 을 쓰는 고객에게 링이 「국내주식 99.9%」로 그려졌다.
     * 환율로 합치면 폴백 상수(㋿¹⁰²)가 섞여 **틀린 비중을 틀린 줄 모르고** 보게 되므로
     * 통화별로 갈라 도넛을 하나씩 낸다. 통화가 하나면 묶음도 하나 — 화면은 그대로다.
     * `slices`·`total` 은 AI 조언 페이로드가 쓰던 그대로 남긴다(그쪽은 `pct` 를 안 쓴다).
     */
    groups: AssetDonutGroup[]
    /** 합계에서 뺀 «같은 계좌» 줄 수 — 각주 한 줄이 이 수를 적는다. */
    sharedPaperDropped: number
  }>(() => {
    // ★한 계좌를 나눠 쓰는 줄을 두 조각으로 그리지 않는다★ (2026-09-19 · BACKLOG ᶜᵖⁿ-b⁶ᵃ⁴ˣ²ᵃ¹ᵃ′¹ᵇ¹ᵝ¹)
    //   앞 회차들이 KPI 타일 셋(「총 평가금액」·「총 수익률」·「오늘 수익」)을 닫았는데
    //   바로 아래 자산군 도넛은 여전히 `instances` 전건을 돌아 `effAsset` 을 인스턴스마다
    //   더했다 — 코인 모의 인스턴스가 둘이면 그 조각이 두 배로 부풀고, 비율을 나누는
    //   `total` 도 같이 커져 **다른 자산군의 조각이 작아 보였다.** 한 화면 안에서
    //   타일은 한 번 세고 바로 옆 도넛은 두 번 세고 있었다(§178).
    //   마스크는 KPI 타일과 **같은 한 벌**이다(`lib/sharedPaperAccount`) — 판정이 두 벌이
    //   되면 도넛 중앙 금액과 위 「총 평가금액」 타일이 서로 다른 계좌를 기준으로 말한다.
    //   «재 줄» 판정도 평가금액 쪽(`assetMeasured`) 그대로다 — 도넛이 그리는 것이
    //   손익이 아니라 **평가금액**이다.
    const donutRows = instances.map((x) => ({
      assetClass: x.assetClass ?? brokerAssetClass(x.brokerType),
      isMock: x.isMock,
      totalAsset: effAsset(x),
      assetSynced: x.assetSynced,
      pnlSynced: x.pnlSynced,
      coinConnected: isCoinConnected(x),
      rate: x.todayProfitRate || 0,
    }))
    const donutKeep = sharedPaperAccountKeep(donutRows, sharedPaperAccountKey, assetMeasured)
    const sharedPaperDropped = sharedPaperAccountDropped(donutKeep)
    const countedDonutRows = donutRows.filter((_, i) => donutKeep[i])
    const totals = new Map<AssetClass, { value: number; pnl: number }>()
    // ★도넛에 실제로 들어간 행만 통화별로 다시 센다★ (2026-09-04 조각 ㋿¹⁰⁰)
    //   `effAsset` 은 계좌 정산 통화 그대로라(위 KPI 주석) 이 합에 `원` 을 붙이면
    //   달러 계좌를 원으로 읽는다 — 중앙 「총 평가금액」이 그 자리였다. 소계는 KPI 타일이
    //   쓰는 `sumByCurrency` 한 벌을 그대로 쓴다(갈래를 두 벌로 만들지 않는다).
    const drawn: { assetClass: AssetClass; value: number }[] = []
    for (const r of countedDonutRows) {
      const ac = r.assetClass
      const value = r.totalAsset
      if (value <= 0) continue
      drawn.push({ assetClass: ac, value })
      const prev = totals.get(ac) ?? { value: 0, pnl: 0 }
      prev.value += value
      prev.pnl += pnlWon(value, r.rate)
      totals.set(ac, prev)
    }
    const total = Array.from(totals.values()).reduce((a, x) => a + x.value, 0)
    // 그린 조각이 0개면 «뮤 줄» 도 없다 — 사유 줄을 세우면 없는 도넛을 가리키게 된다.
    if (total <= 0) return { slices: [], total: 0, parts: [], groups: [], sharedPaperDropped: 0 }
    const slices: DonutSlice[] = Array.from(totals.entries())
      .map(([ac, v]) => ({ ac, value: v.value, pnl: v.pnl, pct: (v.value / total) * 100 }))
      .sort((a, b) => b.value - a.value)
    // 통화별 묶음 — 판정은 `lib/assetDonutGroups`(순수). 도넛에 실제로 그려진 행만 넘긴다.
    const groups = assetDonutGroups(
      countedDonutRows
        .filter((r) => r.totalAsset > 0)
        .map((r) => ({ assetClass: r.assetClass, value: r.totalAsset, pnl: pnlWon(r.totalAsset, r.rate) })),
    )
    // 손익률(통화별)은 KPI 타일이 이미 한 벌로 계산했다(`kpi.pnlPctByCurrency`) — 여기서
    // 다시 세지 않는다. 갈래를 두 벌로 적으면 도넛과 타일이 다른 계좌를 기준으로 말한다.
    return { slices, total, parts: sumByCurrency(drawn, (r) => r.value), groups, sharedPaperDropped }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [instances, liveBalances])

  // 표 아래 각주 — 시세를 못 가져와 매수가로 평가된 행이 하나라도 있을 때만 적는다.
  // (판정 근거는 `lib/coinEvalBasis.ts` 머리 주석 — 백엔드가 조용히 폴백한다.)
  const coinEvalNote = useMemo(
    () => evalBasisNote(coinEvalBasis(instances.flatMap((inst) => liveBalances[inst.id]?.holdings ?? []))),
    [instances, liveBalances],
  )

  // '보유 코인 상세' 표 본문을 **통화별로** 가르기 위한 재료 (조각 ㋿¹¹¹ — BACKLOG 의 ㋿¹¹⁰′).
  // ★왜 인스턴스에서 통화를 읽나★ 보유(`CryptoHolding`)에는 통화가 없다. `eval_krw` 는
  //   이름과 달리 바이낸스에서는 USDT 다(`alpha-backend/app/api/routes/instances.py:745`) —
  //   그래서 그 값이 무슨 돈인지는 **보유가 달린 인스턴스의 자산군**만이 안다.
  //   판정은 도넛(`coinDonutGroups`)·「총 평가금액」 타일과 **같은 `scheduledCurrency`** 다.
  // ★통화가 하나인 고객은 이 묶음이 종전 전건 목록과 같다★ 표가 한 글자도 안 바뀐다.
  // ★보유마다 «어느 거래소» 인지를 함께 든다(2026-09-10 조각 ᵃ⁴-①′ᵐ¹ᶜ³ᵃ¹)★
  //   `CryptoHolding` 에는 거래소 칸이 없다 — 통화와 같은 이유로, 그 보유가 어디 것인지는
  //   **보유가 달린 인스턴스**만이 안다. 아래 행이 심볼별로 합쳐지고 나면 되찾을 수 없어
  //   여기서 한 번만 얹는다. 값은 `inst.brokerType` 그대로다(백엔드 `crypto-balance` 응답의
  //   `exchange` 도 같은 `inst.broker_type` 이다 — `routes/instances.py`).
  const coinHoldingsByCurrency = useMemo(() => {
    const by: Record<'KRW' | 'USD', CoinHoldingWithVenue[]> = { KRW: [], USD: [] }
    for (const inst of instances) {
      const lb = liveBalances[inst.id]
      if (!lb) continue
      const cur = scheduledCurrency(inst.assetClass ?? brokerAssetClass(inst.brokerType))
      for (const h of lb.holdings) by[cur].push({ ...h, venue: inst.brokerType })
    }
    return by
  }, [instances, liveBalances])

  // 표가 실제로 그리는 거래소 전부(통화를 가리지 않는다). 두 곳 미만이면 행 아래 줄이
  // 아예 안 붙는다 — 거래소가 하나뿐인 고객의 화면은 한 픽셀도 바뀌지 않는다.
  const coinTableVenues = useMemo(
    () => venueCodes([...coinHoldingsByCurrency.KRW, ...coinHoldingsByCurrency.USD]),
    [coinHoldingsByCurrency],
  )

  // 도넛이 **실제로 그린** 보유만 통화별로 (2026-09-10 조각 ᵃ⁴-①′ᵐ¹ᶜ³ᵃ¹ᵇ).
  // ★위 목록을 그대로 쓰면 안 된다★ `coinHoldingsByCurrency` 는 평가액 0 인 보유도 든다
  //   (표는 그 수량을 지우지 않는다 — 조각 ㋔⁹). 그러나 도넛은 `h.eval_krw <= 0` 을 건너뛰므로
  //   (`coinDonut` 의 `for` 문), 그 목록으로 각주를 적으면 **조각이 하나도 없는 거래소를
  //   「이 비중에 들어 있다」고 말하는** 거짓이 된다. 도넛과 같은 조건으로 거른다.
  const coinDonutDrawnByCurrency = useMemo(
    () => ({
      KRW: coinHoldingsByCurrency.KRW.filter((h) => h.eval_krw > 0),
      USD: coinHoldingsByCurrency.USD.filter((h) => h.eval_krw > 0),
    }),
    [coinHoldingsByCurrency],
  )

  // 표 아래 각주 — 두 곳 이상의 거래소 보유를 합친 행이 하나라도 있을 때만 적는다(조각 ㋔⁸).
  // 표에 실제로 그려지는 행만 본다 — 표식 없는 각주를 만들지 않는다.
  // ★행이 통화로 갈렸으므로 각주도 그 집합에서 센다(조각 ㋿¹¹¹)★ 종전에는 전건에서 셌는데,
  //   업비트 1건 + 바이낸스 1건뿐인 심볼은 이제 각 행이 1건이라 `†` 가 안 붙는다.
  //   그대로 두면 화면에 없는 표식을 설명하는 각주가 남는다.
  const coinAggNote = useMemo(
    () =>
      aggNote(
        coinDonut.groups.some((g) =>
          g.slices.some((s) => aggMark(coinHoldingsByCurrency[g.currency].filter((h) => h.currency === s.key)) !== null),
        ),
      ),
    [coinDonut, coinHoldingsByCurrency],
  )

  // 평가 0 인 보유(시세도 매수가도 못 가져온 건)만 있는 심볼 — 도넛 슬라이스가 안 생겨
  // 표에서 통째로 빠지던 자리다(조각 ㋔⁹). 고객이 가진 수량을 화면에서 지우지 않는다(§178).
  // ★통화별로 고른다(조각 ㋿¹¹² — BACKLOG 의 ㋿¹¹¹″)★ 종전에는 전건에 한 번 돌리고 `drawn` 으로
  //   통화를 안 보는 `coinDonut.slices`(합집합)를 넘겼다. ㋿¹¹¹ 이 행의 수량 칸을 「그 통화의
  //   보유만」으로 바꾼 뒤로는, 업비트에서 평가된 심볼의 **바이낸스 평가 0 수량이 어느 행에도
  //   안 잡혀 화면에서 사라졌다** — 원화 행은 원화 보유만 세고 이 함수는 `drawn` 이라 건너뛴다.
  const unvaluedGroups = useMemo(
    () =>
      unvaluedOnlyRowsByCurrency<CoinHoldingWithVenue>(coinHoldingsByCurrency, {
        KRW: new Set(coinDonut.groups.find((g) => g.currency === 'KRW')?.slices.map((s) => s.key) ?? []),
        USD: new Set(coinDonut.groups.find((g) => g.currency === 'USD')?.slices.map((s) => s.key) ?? []),
      }),
    [coinHoldingsByCurrency, coinDonut],
  )
  // 각주·도넛 폴백 사유가 말하는 것은 **종수**다 — 같은 토큰을 두 거래소에 들면 행은 둘이다.
  const unvaluedSymbols = useMemo(() => unvaluedSymbolCount(unvaluedGroups), [unvaluedGroups])
  // 표를 켤지·`‡` 각주를 적을지는 **행 수**로 본다(한 행이라도 그려지면 켠다).
  const unvaluedRowCount = useMemo(() => unvaluedGroups.reduce((a, g) => a + g.rows.length, 0), [unvaluedGroups])

  // 표 본문의 그리기 단위 (조각 ㋿¹¹²) — 평가 0 뿐인 행도 **제 통화 묶음 안**에 들어간다.
  // 종전에는 이 행들이 묶음 바깥·표 맨 아래에 머리 행 없이 붙어, 통화가 둘인 고객에게
  // 마지막 묶음(달러 계좌)에 딸린 것처럼 읽혔다 — 화면이 어느 계좌 것인지 말하지 않았다.
  // 평가된 코인이 그 통화에 하나도 없어도 묶음은 선다(에어드랍 토큰만 든 계좌).
  const coinTableSections = useMemo(() => {
    const out: { currency: 'KRW' | 'USD'; slices: GenericSlice[]; unvalued: { currency: string; qty: number }[] }[] = []
    for (const cur of ['KRW', 'USD'] as const) {
      const g = coinDonut.groups.find((x) => x.currency === cur)
      const u = unvaluedGroups.find((x) => x.settle === cur)?.rows ?? []
      if (!g && u.length === 0) continue
      out.push({ currency: cur, slices: g?.slices ?? [], unvalued: u })
    }
    return out
  }, [coinDonut, unvaluedGroups])

  // 표 아래 각주 — 평가 못한 수량이 섞인 행이 하나라도 있을 때만 적는다(조각 ㋔⁹).
  // ★표식이 실제로 붙는 집합에서 센다(조각 ㋿¹¹²)★ 표식은 행이 속한 통화의 보유만 보므로,
  //   전건에서 세면 화면에 없는 표식을 설명하는 각주가 남을 수 있다.
  const coinUnvaluedNote = useMemo(() => {
    const inRows = coinTableSections.some((sec) =>
      sec.slices.some(
        (s) => unvaluedQty(coinHoldingsByCurrency[sec.currency].filter((h) => h.currency === s.key)) > 0,
      ),
    )
    return unvaluedNote(inRows || unvaluedRowCount > 0)
  }, [coinTableSections, coinHoldingsByCurrency, unvaluedRowCount])

  // 실보유 코인 우선, 없으면 자산군 폴백. 둘 다 없으면 빈상태.
  const hasCoinHoldings = coinDonut.slices.length > 0 && coinDonut.total > 0
  const hasAcHoldings = acDonut.slices.length > 0 && acDonut.total > 0
  const hasHoldings = hasCoinHoldings || hasAcHoldings
  // 빈 도넛 자리 — «못 읽음»이면 목록 빈 자리와 **같은 문장**을 쓰고 입금 유도·추가 버튼을 내리지 않는다(조각 ㋿⁹³).
  const donutEmpty = assetDonutEmptyView({
    list: instanceListView,
    fallbackHeadline: emptyDonutHeadline(unvaluedSymbols),
  })
  const donutTotal = hasCoinHoldings ? coinDonut.total : acDonut.total

  // '보유 코인 상세' 표는 도넛과 **다른 게이트**로 켠다(조각 ㋔¹⁰).
  // 도넛은 평가금액이 있어야 그릴 수 있어 `eval_krw <= 0` 을 거르는데, 평가된 코인이
  // 하나도 없는 고객(에어드랍·상장폐지 토큰만 보유)에게 표까지 같이 꺼지면
  // 가진 코인이 대시보드에서 통째로 사라진다. 도넛은 종전대로 자산군으로 폴백한다.
  const coinTableShown = showCoinTable(coinDonut.slices.length, unvaluedRowCount)

  // 표를 통화별로 갈라 적었을 때만 사유를 적는다 — 통화가 하나면 `null` 이라 각주 자체가 없다.
  const coinTableSplitNote = coinTableSections.length > 1 ? COIN_TABLE_SPLIT_NOTE : null

  // ── AI 조언 (실보유 기반) — POST /api/ai/portfolio-advice ──────────────────
  const [advice, setAdvice] = useState<PortfolioAdvice | null>(null)
  const [adviceLoading, setAdviceLoading] = useState(false)
  const [adviceError, setAdviceError] = useState<string | null>(null)

  // 조언 카드가 «예시» 로 내려갔는지 — 머리 배지와 본문이 **이 한 값**을 같이 본다.
  // 종전에는 둘이 서로 다른 조건이라 예시가 배지 없이 그려지는 구간이 있었다(조각 ㋿¹¹⁸).
  const adviceExample = adviceExampleReason({
    loading: adviceLoading,
    hasAdvice: advice != null,
    hasError: Boolean(adviceError),
    hasHoldings,
  })

  // 조언 요청 페이로드 — 자산군별 합산(실효 평가금액). 손익률은 평가손익÷원금 근사.
  const adviceHoldings = useMemo(
    () =>
      acDonut.slices.map((s) => ({
        name: ASSET_CLASS_NAMES[s.ac],
        asset_class: s.ac as string,
        value: s.value,
        pnl_pct: s.value > 0 ? (s.pnl / (s.value - s.pnl || s.value)) * 100 : 0,
      })),
    [acDonut.slices],
  )
  // ★자산군 기준이 없으면 거래소 코인 보유로 폴백한다★ (2026-09-04 조각 ㋿¹¹⁹)
  //   `acDonut` 은 스냅샷 평가금액(`effAsset`)에서만 쌓이는데 거래소 잔고
  //   (`liveBalances[].holdings`)는 **다른 경로로 따로 도착**한다. 그래서 코인 보유는
  //   읽혔는데 계좌 평가금액이 아직 0인 고객은 아래 가드에 걸려 **조언을 아예 못 받고**
  //   회색조 예시만 봤다(조각 ㋿¹¹⁸ 이 배지·각주만 바로잡은 그 자리).
  //   ★자산군 기준이 있으면 한 글자도 안 바꾼다★ 그때 코인 인스턴스는 이미 `effAsset`
  //   으로 `acDonut` 에 들어 있어, 코인 보유를 더하면 같은 돈을 두 번 센다.
  //   ★통화는 프론트가 합치지 않는다★ 자산군을 그대로 실어 보내므로 백엔드의
  //   `_to_common_basis`(실측 환율 없으면 «판정 보류»)가 그대로 듣는다(㋿¹¹⁴·㋿¹¹⁵).
  // ★국내주식 종목은 브리지가 실어 둔다★ (조각 ㋿¹²¹) `positions` 를 채우는 곳은 키움
  //   브리지 하나뿐이라(`useBridgePortfolio`), 국내주식 인스턴스가 둘 이상이면 자산군 줄에는
  //   브리지가 **못 보는 계좌의 돈**이 섞여 있다. 그 돈까지 비율을 옮기면 안 보이는 계좌도
  //   같은 종목 구성인 것처럼 말하게 된다(§178).
  // ★계좌가 둘 이상이면 **보이는 몫만** 편다★ (조각 ㋿¹²² — BACKLOG 의 ㋿¹²¹″)
  //   `positions` 를 채우는 브리지는 `broker_bridge/bridge_server.py` 의 **키움 OCX 프록시
  //   한 곳**이라, 그 보유는 키움 계좌의 것이다. 그리고 자산군 줄(`acDonut` 의 `stock`)은
  //   인스턴스별 `effAsset` 의 합이라 **인스턴스별 금액이 이미 정확히 알려져 있다** —
  //   즉 「키움 몫」과 「나머지 계좌 몫」은 다른 경로로 온 두 수를 뺀 것이 아니라 같은 합의
  //   부분이다. 그래서 키움 몫만 종목으로 펴고 나머지는 종전 그대로 한 줄로 남긴다(§178).
  const stockSplit = useMemo(() => {
    const stockInstances = instances.filter(
      (i) => (i.assetClass ?? brokerAssetClass(i.brokerType)) === 'stock' && effAsset(i) > 0,
    )
    if (stockInstances.length === 0) return { positions: [], share: 0 }
    // 계좌가 하나면 조각 ㋿¹²¹ 그대로다 — 한 글자도 안 바뀐다.
    if (stockInstances.length === 1) return { positions, share: 1 }
    const kiwoomInstances = stockInstances.filter((i) => i.brokerType === 'kiwoom')
    // ★키움 계좌가 둘 이상이면 **계좌번호로 가른다**★ (조각 ㋿¹²³ — BACKLOG 의 ㋿¹²²′)
    //   브리지는 한 번에 키움 한 계좌에만 로그인하고 `/balance` 응답에 그 계좌번호를
    //   실어 보낸다(`bridge_server.py:678`·`:905`). 종전에는 그 값을 파서가 버려서
    //   키움 인스턴스가 둘이면 어느 쪽 보유인지 몰라 **한 종목도 안 폈다** — 실계좌와
    //   모의계좌를 함께 둔 고객은 20종목을 나눠 들고도 「유효 투자처 수 약 1.0곳」·
    //   위험도 '높음' 을 그대로 맞았다.
    //   ★단 하나로 못 집으면 종전 그대로다★ 브리지가 번호를 안 실었거나, 인스턴스에
    //   계좌번호가 안 적혀 있거나, 같은 번호가 둘이면 `null` → 안 편다(§178).
    const bridgeInstance =
      kiwoomInstances.length === 1
        ? kiwoomInstances[0]
        : pickBridgeAccount(kiwoomInstances, bridgeAccountNo)
    if (!bridgeInstance) return { positions: [], share: 0 }
    const stockTotal = stockInstances.reduce((a, i) => a + effAsset(i), 0)
    const seen = effAsset(bridgeInstance)
    if (!(stockTotal > 0) || !(seen > 0)) return { positions: [], share: 0 }
    return { positions, share: seen / stockTotal }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [instances, liveBalances, positions, bridgeAccountNo])

  const adviceBasis = useMemo(() => {
    if (adviceHoldings.length > 0 && acDonut.total > 0) {
      //   ★코인 자산군 줄은 심볼로 편다★ (2026-09-04 조각 ㋿¹²⁰ — BACKLOG 의 ㋿¹¹⁹′)
      //   코인만 쓰는 고객은 자산군 줄이 「코인 100%」한 줄이라 백엔드가 HHI 10,000·
      //   「유효 투자처 약 1.0곳」을 내고 위험 가산이 최대치(0.25)로 박혀 **무조건 위험도
      //   '높음'** 이 됐다 — BTC·ETH·SOL 을 나눠 든 고객에게도. 심볼 목록은 이미 이 화면에
      //   있다(`coinDonut.rows`). 금액은 자산군 줄의 값을 지키고 비율만 옮기므로
      //   `acDonut.total` 과 자산군 사이 비중은 한 푼도 안 바뀐다.
      //   ★국내주식 줄도 같은 자리에서 종목으로 편다★ (2026-09-04 조각 ㋿¹²¹ — BACKLOG 의 ㋿¹²⁰′)
      //   키움 계좌 하나만 쓰는 고객은 「국내주식 100%」한 줄이라 코인과 **똑같이** HHI 10,000·
      //   「유효 투자처 약 1.0곳」이 나가 위험도가 무조건 '높음' 이었다. 종목은 브리지가
      //   이미 스토어에 실어 둔다(`positions`). ★계좌가 둘 이상이면 브리지(키움) 계좌 몫만
      //   편다★(조각 ㋿¹²²) — 못 보는 계좌 몫은 종전 그대로 자산군 한 줄로 남는다.
      return {
        holdings: splitStockBucketBySymbol(
          splitCoinBucketsBySymbol(adviceHoldings, coinDonut.rows),
          stockSplit.positions,
          stockSplit.share,
        ),
        total: acDonut.total,
        from: 'asset-class' as const,
      }
    }
    const coin = coinAdviceHoldings(coinDonut.rows)
    return { holdings: coin, total: coinAdviceTotal(coin), from: 'coin' as const }
  }, [adviceHoldings, acDonut.total, coinDonut.rows, stockSplit])

  // ★조각 ᵃ²′²¹ᵃ — 이 판정의 국내주식 종목은 «어느 계좌» 에서 읽었나★
  //   위 `adviceBasis` 가 국내주식 줄을 종목으로 펴는 근거는 `stockSplit.positions`,
  //   곧 키움 브리지가 로그인한 **한 계좌** 몫이다. 그 구성이 백엔드에서 HHI·「유효
  //   투자처 수」가 되고 위험도에 가산이 붙는데(`ai_insights.py`), 카드에는 그 근거가
  //   0건이었다 — 고객은 「위험도 높음」을 자기 재산 전체에 대한 판정으로 읽었다(§178).
  //   ★실제로 종목이 실린 회에만 센다★ `splitStockBucketBySymbol` 이 펴는 조건과 같은
  //   한 벌(자산군 경로 · `share > 0` · 종목 수 > 0)이라, 코인만 든 고객이나 보유를 아직
  //   못 읽은 회에는 `0` 이 되어 아래 고지가 그려지지 않는다.
  const adviceStockSymbolCount = useMemo(
    () =>
      adviceBasis.from === 'asset-class' && stockSplit.share > 0
        ? stockAdviceHoldings(stockSplit.positions).length
        : 0,
    [adviceBasis.from, stockSplit],
  )
  const adviceAccountScopeNote = bridgeAdviceAccountScopeNote(
    bridgeAccounts,
    bridgeAccountNo,
    adviceStockSymbolCount,
    bridgeLinkLost(balanceUnloadedReason),
  )
  // 재요청 트리거 키 — 보유 구조가 바뀔 때만 다시 부른다(불필요한 호출 방지)
  const adviceKey = useMemo(
    () => `${adviceBasis.from}|${Math.round(adviceBasis.total)}|${adviceBasis.holdings.map((h) => `${h.asset_class}:${h.name}:${Math.round(h.value)}:${h.pnl_pct.toFixed(1)}`).join(',')}`,
    [adviceBasis],
  )

  useEffect(() => {
    // 보유 없음 → 조언 호출 안 함(정직한 빈상태 → 아래에서 '예시' 표시)
    if (adviceBasis.holdings.length === 0 || adviceBasis.total <= 0) {
      setAdvice(null)
      setAdviceError(null)
      return
    }
    if (!getAuthToken()) {
      setAdvice(null)
      setAdviceError('로그인이 필요합니다.')
      return
    }
    let cancelled = false
    setAdviceLoading(true)
    setAdviceError(null)
    fetchPortfolioAdvice({ holdings: adviceBasis.holdings, total: adviceBasis.total })
      .then((res) => { if (!cancelled) setAdvice(res) })
      // 사유만 남긴다 — 바로 위 줄이 '분석을 불러오지 못했습니다' 라고 이미 말한다(조각 ㋕ᶠ⁵).
      .catch((e) => { if (!cancelled) setAdviceError(apiErrorText(e, '잠시 후 다시 시도해주세요')) })
      .finally(() => { if (!cancelled) setAdviceLoading(false) })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adviceKey])

  // '총 수익률' 타일의 색 — 위와 같은 규칙이다(조각 ㋿¹⁷ᵃ²ʳ). 합계 하나의 부호로
  // 고르면 원을 크게 잃고 달러를 조금 번 날이 초록이 된다.
  const totalPnlTone = profitPartsTone(kpi.totalPnlParts)
  const totalPnlFallbackTone =
    (kpi.totalPnl.kind === 'partial' || kpi.totalPnl.kind === 'ready') && kpi.totalPnl.pnl < 0
      ? 'down'
      : 'up'
  const totalPnlToneClass =
    totalPnlTone === 'mixed'
      ? // 통화마다 부호가 갈렸다 — 한쪽 색을 고르면 거짓말이 된다.
        'text-slate-200'
      : (totalPnlTone ?? totalPnlFallbackTone) === 'up'
        ? 'text-profit'
        : 'text-loss'

  // '오늘 수익' 타일의 색 — 통화별 소계의 부호로 고른다(탭줄이 쓰는 한 벌 그대로).
  // 소계가 없을 때만 종전 규칙(합계 부호)으로 떨어진다.
  const todayPnlTone = profitPartsTone(kpi.todayPnlParts)
  const todayPnlFallbackTone =
    (kpi.todayPnl.kind === 'partial' || kpi.todayPnl.kind === 'ready') && kpi.todayPnl.profit < 0
      ? 'down'
      : 'up'
  const todayPnlToneClass =
    todayPnlTone === 'mixed'
      ? // 통화마다 부호가 갈렸다 — 한쪽 색을 고르면 거짓말이 된다.
        'text-slate-200'
      : (todayPnlTone ?? todayPnlFallbackTone) === 'up'
        ? 'text-profit'
        : 'text-loss'

  return (
    <div className="h-full overflow-auto p-3 space-y-3 bg-navy-950">
      {/* ── ① 상단 요약 KPI ─────────────────────────────────────────────── */}
      <div className="grid grid-cols-4 gap-2">
        <div className="panel p-3">
          <div className="text-xxs text-slate-500 mb-1">총 평가금액</div>
          {instancesUnloaded ? (
            // 목록을 한 번도 못 읽었다 — 「0원 / 0개 포트폴리오」는 집계한 적 없는 숫자다.
            <div className="text-xxs text-slate-400 leading-relaxed">{INSTANCE_LIST_UNLOADED_KPI_NOTE}</div>
          ) : instances.length > 0 && kpi.assetSyncedCount === 0 ? (
            // 인스턴스는 있는데 평가금액을 한 건도 못 받았다 — 숫자를 아예 내지 않는다.
            // ★문구를 새로 짓지 않는다★ 아래 표의 '평가금액' 칸이 쓰는 문장 그대로다
            //   (형제 타일 둘도 같은 자리에 같은 꼴의 사유를 낸다).
            <div className="text-xxs text-slate-400 leading-relaxed">{ASSET_UNSYNCED_NOTE}</div>
          ) : (
            <>
              <div className="text-lg font-bold text-slate-100 font-mono">
                {/* 인스턴스가 없으면 소계가 비어 `null` 이다 — 그때만 종전대로 `0원`. */}
                {amountPartsText(kpi.assetParts) ?? '0원'}
              </div>
              {/* ★분모는 «합계가 세는 계좌 수» 다★ (2026-09-19 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ²ᵃ¹ᵃ′¹ᵇ¹)
                  한 계좌를 나눠 쓰는 줄을 합에서 뺐으므로, 인스턴스 수를 분모로 쓰면
                  그 줄이 「아직 받지 못한」 것으로 읽힌다 — 뺀 사유는 아래 줄이 말한다. */}
              {kpi.assetSyncedCount < kpi.countedCount ? (
                // 일부만 받았다 — 몇 개 기준인지 밝힌다. 형제 타일 둘과 **글자 그대로 같은 줄**이다.
                <div className="text-xxs text-slate-400 mt-1">
                  {kpi.assetSyncedCount}/{kpi.countedCount}개 포트폴리오 기준 — 나머지는 아직 받지 못했습니다.
                </div>
              ) : (
                <div className="text-xxs text-slate-500 mt-1">{kpi.countedCount}개 포트폴리오</div>
              )}
              {/* ★몇 개를 왜 뺐는지 말한다★ 말하지 않으면 위 「N개 포트폴리오」가 화면의
                  인스턴스 수와 어긋나 보인다(집계가 빠진 것으로 읽힌다). */}
              {sharedPaperAccountTotalNote(kpi.sharedPaperDropped) && (
                <div className="text-xxs text-slate-400 mt-1 leading-relaxed">
                  {sharedPaperAccountTotalNote(kpi.sharedPaperDropped)}
                </div>
              )}
              {/* ★이 합이 지금 값인가★ (2026-09-06) 위 두 줄은 «한 건도 못 받은» 계좌만
                  세므로, 거래소가 답을 끊었는데 지난 스냅샷이 남아 있는 계좌는 어느
                  쪽에도 안 걸려 말없이 합에 들어갔다. 숫자는 빼지 않고(실제로 받았던
                  값이다) 사실만 붙인다 — 사유는 계좌마다 달라 아래 표가 말한다. */}
              {staleAssetTotalNote(kpi.staleAssetCount) && (
                <div className="text-xxs text-warn mt-1 leading-relaxed">
                  {staleAssetTotalNote(kpi.staleAssetCount)}
                </div>
              )}
              {/* ★이 합이 «언제» 읽은 값인가★ (2026-09-12 조각 ᵃ²ᵇ¹ᵇ²ᶜ) 위 `⚠` 는 서버가
                  «사유»를 준 계좌만 센다 — 아무도 다시 안 물어본 계좌에는 사유가 없어
                  어느 줄에도 안 걸린 채 몇 시간 전 숫자가 지금 값처럼 서 있었다.
                  숫자는 빼지 않는다(실제로 받았던 값이다) — 나이만 적는다. 매매 화면
                  탭줄 「전체」와 **같은 판정·같은 문장**이라 두 화면이 갈리지 않는다. */}
              {assetAgeNote && (
                <div className="text-xxs text-slate-400 mt-1 leading-relaxed" title={assetAgeNote.text}>
                  🕘 {assetAgeNote.text}
                </div>
              )}
            </>
          )}
        </div>
        <div className="panel p-3">
          <div className="text-xxs text-slate-500 mb-1">총 수익률</div>
          {kpi.totalPnl.kind === 'none' || kpi.totalPnl.kind === 'unsynced' ? (
            // 한 건도 못 받았다 — 숫자를 아예 내지 않고 무엇을 해야 값이 나오는지 말한다.
            // ('오늘 수익' 타일과 같은 문구를 쓴다 — 같은 사실을 다르게 말하지 않는다.)
            <div className="text-xxs text-slate-400 leading-relaxed">
              {/* ★'없다'와 '못 읽었다'를 가른다★ `none` 은 인스턴스 행이 0건이라는 뜻일 뿐
                  '읽었다'를 뜻하지 않는다(`launchOverview.ts:162` — `total===0` 이면 `none`). */}
              {instancesUnloaded
                ? INSTANCE_LIST_UNLOADED_KPI_NOTE
                : kpi.totalPnl.kind === 'none'
                  ? '연결된 포트폴리오가 없습니다 — 증권사/거래소를 연결하면 표시됩니다.'
                  : '평가손익은 계좌 동기화가 끝나면 표시됩니다 — 아직 받지 못했습니다.'}
            </div>
          ) : (
            <>
              {kpi.totalPnlParts.length > 1 ? (
                <>
                  {/* ★통화가 둘이면 수익률을 내지 않는다★ 두 통화의 수익률을 하나로 합치려면
                      환율을 지어내야 하고(§178), 둘을 나란히 내면 어느 %가 어느 통화인지
                      화면이 말하지 못한다. 그래서 큰 줄에 금액을 통화별로 내고 %자리에는
                      사유를 낸다(형제 타일 「오늘 수익」이 정한 규약 그대로다). */}
                  <div className={`text-lg font-bold font-mono ${totalPnlToneClass}`}>
                    {profitPartsText(kpi.totalPnlParts)}
                  </div>
                  <div className="text-xxs text-slate-400 mt-1 leading-relaxed">
                    통화가 달라 수익률은 합치지 않습니다 — 금액만 통화별로 표시합니다.
                  </div>
                </>
              ) : (
                <>
                  {/* 통화가 하나다 — 종전과 같은 %를 그대로 낸다. */}
                  <div className={`text-lg font-bold font-mono ${totalPnlToneClass}`}>
                    {kpi.totalPnl.rate != null
                      ? `${kpi.totalPnl.rate >= 0 ? '+' : ''}${kpi.totalPnl.rate.toFixed(2)}%`
                      : '—'}
                  </div>
                  {/* 금액은 통화 단위를 달고 낸다. 원화 계좌만 쓰면 `+12,345원` 으로
                      단위 한 글자만 달라진다. 소계가 비었을 때만 종전 표기로 떨어진다. */}
                  <div className={`text-xxs mt-1 font-mono ${totalPnlToneClass}`}>
                    {profitPartsText(kpi.totalPnlParts) ??
                      `${kpi.totalPnl.pnl >= 0 ? '+' : ''}${Math.round(kpi.totalPnl.pnl).toLocaleString()} 원`}
                  </div>
                </>
              )}
              {kpi.totalPnl.kind === 'partial' && (
                <div className="text-xxs text-slate-400 mt-1">
                  {kpi.totalPnl.syncedCount}/{kpi.totalPnl.total}개 포트폴리오 기준 — 나머지는 아직 받지 못했습니다.
                </div>
              )}
              {/* ★몇 개를 왜 뺐는지 말한다★ 「총 평가금액」 타일과 **같은 한 줄**이다
                  (2026-09-19 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ²ᵃ¹ᵃ′¹ᵇ¹ᵝ) — 안 적으면 위 「N개 포트폴리오
                  기준」의 N 이 화면의 인스턴스 수와 어긋나 집계가 빠진 것으로 읽힌다. */}
              {sharedPaperAccountTotalNote(kpi.sharedPaperPnlDropped) && (
                <div className="text-xxs text-slate-400 mt-1 leading-relaxed">
                  {sharedPaperAccountTotalNote(kpi.sharedPaperPnlDropped)}
                </div>
              )}
            </>
          )}
        </div>
        <div className="panel p-3">
          <div className="text-xxs text-slate-500 mb-1">오늘 수익</div>
          {kpi.todayPnl.kind === 'none' || kpi.todayPnl.kind === 'unsynced' ? (
            // 한 건도 못 받았다 — 숫자를 아예 내지 않고 무엇을 해야 값이 나오는지 말한다.
            <div className="text-xxs text-slate-400 leading-relaxed">
              {/* 형제 타일 「총 수익률」과 같은 규약 — 못 읽은 것을 없다고 말하지 않는다. */}
              {instancesUnloaded
                ? INSTANCE_LIST_UNLOADED_KPI_NOTE
                : kpi.todayPnl.kind === 'none'
                  ? '연결된 포트폴리오가 없습니다 — 증권사/거래소를 연결하면 표시됩니다.'
                  : PNL_UNSYNCED_NOTE}
            </div>
          ) : (
            <>
              {/* 통화별로 나눠 낸다. 통화가 하나면 종전과 단위 한 글자만 다르다(`+12,345원`).
                  색도 합계 부호가 아니라 소계들의 부호로 고른다 — 원은 벌고 달러는 잃은
                  상태를 초록으로만 칠하면 거짓말이 된다(탭줄과 같은 규칙). */}
              <div className={`text-lg font-bold font-mono ${todayPnlToneClass}`}>
                {profitPartsText(kpi.todayPnlParts) ??
                  `${kpi.todayPnl.profit >= 0 ? '+' : ''}${kpi.todayPnl.profit.toLocaleString()}`}
              </div>
              {kpi.todayPnlParts.length > 1 ? (
                // ★통화가 둘이면 수익률을 내지 않는다★ 두 통화의 손익률을 하나로 합치려면
                // 환율을 지어내야 하고(§178), 둘을 나란히 내면 어느 %가 어느 통화인지
                // 화면이 말하지 못한다. 그래서 숫자 대신 사유를 낸다.
                <div className="text-xxs text-slate-400 mt-1 leading-relaxed">
                  통화가 달라 수익률은 합치지 않습니다 — 금액만 통화별로 표시합니다.
                </div>
              ) : (
                kpi.todayPnl.rate != null && (
                  <div className={`text-xxs mt-1 font-mono ${todayPnlToneClass}`}>
                    {kpi.todayPnl.profit >= 0 ? '+' : ''}{kpi.todayPnl.rate.toFixed(2)}%
                  </div>
                )
              )}
              {kpi.todayPnl.kind === 'partial' && (
                <div className="text-xxs text-slate-400 mt-1">
                  {kpi.todayPnl.syncedCount}/{kpi.todayPnl.total}개 포트폴리오 기준 — 나머지는 아직 받지 못했습니다.
                </div>
              )}
              {/* 형제 타일 둘과 **같은 한 줄** — 합계가 세는 계좌 수가 인스턴스 수보다
                  적은 이유를 말한다(2026-09-19 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ²ᵃ¹ᵃ′¹ᵇ¹ᵝ). */}
              {sharedPaperAccountTotalNote(kpi.sharedPaperPnlDropped) && (
                <div className="text-xxs text-slate-400 mt-1 leading-relaxed">
                  {sharedPaperAccountTotalNote(kpi.sharedPaperPnlDropped)}
                </div>
              )}
            </>
          )}
        </div>
        <div className="panel p-3">
          <div className="text-xxs text-slate-500 mb-1">운영 포트폴리오</div>
          {instancesUnloaded ? (
            // 「0 / 0」은 '아무것도 안 돌고 있다' 로 읽힌다 — 세어 본 적이 없는데 그렇다.
            <div className="text-xxs text-slate-400 leading-relaxed">{INSTANCE_LIST_UNLOADED_KPI_NOTE}</div>
          ) : (
            <>
              <div className="text-lg font-bold text-slate-100 font-mono">
                {kpi.running} / {instances.length}
              </div>
              <div className="text-xxs text-slate-500 mt-1">실행중 / 전체</div>
            </>
          )}
        </div>
      </div>

      {/* ── ② 보유자산(도넛) + ③ AI 조언 카드 ─────────────────────────────── */}
      {/* 좌측 칸은 `340px` 고정이었다 — 도넛(176px 고정)을 빼면 범례에 122px 밖에 안 남아
          평가금액(`100,000,000원` ≈ 91px) 하나로 꽉 찼다. 게다가 `px` 라 큰글씨
          (fontScale 115/130/145%)에서 글자만 커지고 칸은 그대로였다(`text-xxs` = 0.75rem).
          → `rem` 으로 바꿔 큰글씨와 함께 넓어지게 하고, 기본(100%)에서도 416px 로 키운다.
          최소 창폭 1280(`electron/main.ts:268`)에서 우측 AI 조언 칸은
          1280 − 24(`p-3`) − 15(세로 스크롤바) − 416 − 8(`gap-2`) ≈ 817px,
          145% 에서도 ≈ 626px 라 조언 카드는 깨지지 않는다. */}
      <div className="grid gap-2" style={{ gridTemplateColumns: '26rem 1fr' }}>
        <div style={{ minHeight: 232 }}>
          {hasCoinHoldings ? (
            // 실보유 코인 → 코인별 도넛 + 보유목록 (윗칸 빈 안내를 실데이터로 대체)
            // ★조각도 통화 안에서만 참이다 — 통화가 둘이면 도넛도 둘이다(조각 ㋿¹¹⁰)★
            //   종전에는 업비트(원)와 바이낸스(USDT) 보유를 1:1 로 더한 합으로 `pct` 를 내
            //   링·범례가 「BTC 99.9%」처럼 그려졌고, 중앙 「총 평가금액」과 범례 금액에도
            //   달러에 `원` 이 붙었다. 환율로 합치지 않는다(폴백 상수가 섞인다 — ㋿¹⁰²).
            //   통화가 하나인 고객은 묶음이 하나라 **한 픽셀도 안 바뀐다**(감싸는 상자도
            //   안 만들고, `compactMoneyText` 기본이 원화라 중앙 글자도 종전 그대로다).
            <Wrap enabled={coinDonut.groups.length > 1}>
              {coinDonut.groups.map((g, i) => (
                <AssetAllocationChart
                  key={g.currency}
                  generic={g.slices}
                  total={g.total}
                  totalParts={[{ currency: g.currency, value: g.total }]}
                  currency={g.currency}
                  // ★묶음이 하나여도 그 통화의 값을 쓴다★ (자산군 도넛이 ㋿¹⁰⁹ 에서 정한
                  //   것과 같은 규칙) 종전에는 `kpi.totalPnlPct`(전 계좌 합산)라, 코인은
                  //   원화 한 벌인데 달러 주식 계좌를 함께 쓰는 고객에게는 통화가 섞였다는
                  //   이유로 `—` 만 남았다. 통화가 하나뿐인 고객은 두 값이 같다.
                  totalPnlPct={kpi.pnlPctByCurrency[g.currency] ?? null}
                  title={
                    coinDonut.groups.length > 1
                      ? `보유 자산 (코인별 비중) · ${CURRENCY_LABELS[g.currency]}`
                      : '보유 자산 (코인별 비중)'
                  }
                  // 각주 두 갈래를 한 자리에 모은다.
                  //   ① 이 도넛이 «어느 거래소» 보유를 그린 것인지 — 판정은 `lib/coinRowVenue`(순수).
                  //      게이트·이름·구분자를 아래 표의 행 각주와 **한 벌**로 맞췄다(`coinTableVenues`
                  //      · `brokerLabel` · ` · `). 도넛마다 든 거래소가 다르므로 이 줄은 **묶음마다** 적는다.
                  //   ② 통화로 갈라 그린 사유는 도넛이 몇 개든 **한 번만** 적는다.
                  note={
                    [
                      coinDonutVenueNote(coinDonutDrawnByCurrency[g.currency], coinTableVenues, brokerLabel),
                      i === 0 && coinDonut.groups.length > 1 ? DONUT_SPLIT_NOTE : null,
                    ]
                      .filter(Boolean)
                      .join(' ') || null
                  }
                />
              ))}
            </Wrap>
          ) : hasAcHoldings ? (
            // 코인 실보유는 없지만 다른 평가금액 있음 → 자산군별 도넛.
            // ★코인을 들고 있는데 평가를 못 해서 여기로 내려온 것이면 그 사실을 말한다(조각 ㋔¹¹)★
            // 종전에는 아래 표에는 코인이 뜨는데 이 도넛에는 없는 이유를 화면이 한마디도 안 했다.
            // ★비중은 통화 안에서만 참이다 — 통화가 둘이면 도넛도 둘이다(조각 ㋿¹⁰⁸)★
            //   종전에는 달러 계좌와 원화 계좌를 1:1 로 더한 합으로 `pct` 를 내 링이
            //   「국내주식 99.9%」처럼 그려졌고, 범례 금액에도 달러에 `원` 이 붙었다.
            //   환율로 합치지 않는다(폴백 상수가 섞인다 — ㋿¹⁰²). 통화가 하나인 고객은
            //   묶음이 하나라 머리말·각주·레이아웃이 **한 픽셀도 안 바뀐다.**
            // ★통화가 하나면 감싸는 상자도 만들지 않는다★ 종전 DOM 그대로여야
            //   `panel h-full` 이 `minHeight: 232` 칸을 그대로 채운다.
            <Wrap enabled={acDonut.groups.length > 1}>
              {acDonut.groups.map((g, i) => (
                <AssetAllocationChart
                  key={g.currency}
                  slices={g.slices}
                  total={g.total}
                  totalParts={[{ currency: g.currency, value: g.total }]}
                  currency={g.currency}
                  // ★묶음이 하나여도 그 통화의 값을 쓴다★ (조각 ㋿¹⁰⁹) 종전에는 이때
                  //   `kpi.totalPnlPct`(전 계좌 합산)로 떨어졌는데, 평가금액을 아직 못 읽어
                  //   도넛에 안 그려진 다른 통화 계좌가 손익률만 갖고 있으면 그 합산값은
                  //   통화를 섞은 분모로 나눈 수다. 통화가 하나뿐이면 두 값이 같다.
                  totalPnlPct={kpi.pnlPctByCurrency[g.currency] ?? null}
                  title={
                    acDonut.groups.length > 1
                      ? `자산 배분 (투자 비중) · ${CURRENCY_LABELS[g.currency]}`
                      : undefined
                  }
                  // 코인 폴백 사유(㋔¹¹)는 도넛이 몇 개든 **한 번만** 적는다.
                  // ★도넛이 인스턴스 수보다 적게 셀 사유도 한 줄 세운다★ 위 KPI 타일 셋과
                  //   **글자 그대로 같은 문장**이다(`sharedPaperAccountTotalNote`). 안 적으면
                  //   바로 위 타일은 사유를 대는데 도넛만 조용히 작아져, 고객은 조각이 빠진 것으로
                  //   읽는다. 묶음이 둘이면(통화별) 첫 줄에만 적는다 — 만드는 줄은 한 벌이다.
                  note={
                    [
                      i === 0 ? coinDonutFallbackNote(unvaluedSymbols) : null,
                      i === 0 ? sharedPaperAccountTotalNote(acDonut.sharedPaperDropped) : null,
                      i === 0 && acDonut.groups.length > 1 ? DONUT_SPLIT_NOTE : null,
                    ]
                      .filter(Boolean)
                      .join(' ') || null
                  }
                />
              ))}
            </Wrap>
          ) : (
            // 보유 없음 → 정직 안내 + 입금 유도.
            // ★단, 평가를 못 했을 뿐 코인을 들고 있는 고객에게 '없습니다' 라고 하면 거짓이다(조각 ㋔¹¹)★
            // ㋔¹⁰(`48046d5f0`) 이후 아래 '보유 코인 상세' 표가 바로 그 수량을 찍고 있어
            // 한 화면이 서로 모순됐다(§178). 머리말과 안내를 그 갈래에서만 바꾼다.
            // ★그리고 목록을 아직 못 읽었으면 '없음' 도 '입금하라' 도 아니다(조각 ㋿⁹³)★
            // 두 도넛이 모두 `instances` 파생이라 못 읽은 화면은 무조건 여기로 떨어진다 —
            // 위 KPI 4칸·아래 목록은 「아직 읽지 못했습니다」인데 한가운데만 '없습니다' 였다.
            <div className="panel h-full flex flex-col items-center justify-center text-center text-slate-500 text-sm gap-2 px-4" style={{ minHeight: 232 }}>
              <div className="text-slate-400">{donutEmpty.headline}</div>
              {coinDonutFallbackNote(unvaluedSymbols) ? (
                <div className="text-xxs text-slate-500 leading-relaxed">
                  {coinDonutFallbackNote(unvaluedSymbols)}
                </div>
              ) : donutEmpty.showAdd ? (
                <div className="text-xxs text-slate-500 leading-relaxed">
                  연결된 거래소 계좌에 입금하면<br />
                  보유 코인 비중이 원형 그래프로 자동 표시됩니다.
                </div>
              ) : null}
              {/* ★못 읽는 동안은 '추가' 를 권하지 않는다★ 이미 걸어 둔 계좌를 '지워졌다' 로
                  읽은 고객이 또 등록하러 가는 것이 실제로 났던 피해다(`instanceListEmptyState.ts`). */}
              {donutEmpty.showAdd && (
                <button
                  onClick={() => setShowPaymentModal(true)}
                  className="mt-1 text-xxs text-alpha-400 hover:text-white hover:bg-alpha-500 border border-alpha-500/40 rounded px-3 py-1 transition-colors"
                >+ 포트폴리오 추가</button>
              )}
            </div>
          )}
        </div>

        {/* AI 투자성향 분석·배분 조언 카드 */}
        <div className="panel p-3 flex flex-col" style={{ minHeight: 232 }}>
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-alpha-400">AI 투자성향 분석 · 배분 조언</span>
              {advice ? (
                <span
                  className={`text-xxs px-1.5 py-0.5 rounded border ${
                    advice.source === 'ai'
                      ? 'bg-alpha-500/15 text-alpha-400 border-alpha-500/40'
                      : 'bg-slate-700/40 text-slate-400 border-slate-600'
                  }`}
                  title={advice.source === 'ai' ? 'AI(LLM) 생성' : '실데이터 규칙 요약'}
                >
                  {advice.source === 'ai' ? 'AI' : '실데이터 요약'}
                </span>
              ) : adviceExample ? (
                /* 실분석 불가 → '예시(미리보기)' 임을 명확히 라벨.
                   ★조건은 본문(아래 else 갈래)과 **같은 한 벌**을 쓴다(조각 ㋿¹¹⁸)★
                   종전에는 배지만 `!hasHoldings` 를 봐서, 코인 보유는 읽혔는데 연동계좌
                   평가금액이 아직 0인 구간에 본문은 예시를 그리는데 배지만 사라졌다. */
                <span
                  className="text-xxs px-1.5 py-0.5 rounded border bg-slate-700/40 text-slate-400 border-slate-600"
                  title={adviceExampleBadgeTitle(adviceExample)}
                >
                  예시 (미리보기)
                </span>
              ) : null}
            </div>
          </div>

          {/* 상태 분기: 로딩 / 에러 / 결과 / (빈보유 → 예시 미리보기) */}
          {adviceLoading ? (
            <div className="flex-1 flex items-center justify-center text-xs text-slate-500">
              AI가 보유 구조를 분석 중입니다…
            </div>
          ) : adviceError && hasHoldings ? (
            <div className="flex-1 flex items-center justify-center text-xs text-loss text-center px-2">
              분석을 불러오지 못했습니다.<br />{adviceError}
            </div>
          ) : advice ? (
            <div className="flex-1 flex flex-col gap-2 overflow-auto">
              {/* 성향 · 위험도 배지 */}
              <div className="flex items-center gap-2">
                <span className="text-xxs text-slate-500">투자 성향</span>
                {/* 판정된 성향(공격형·방어형·균형형·LLM 값)의 표시는 종전 그대로.
                    백엔드가 판정을 «안 했다» 는 뜻으로 넣는 둘(`판정 보류`·`데이터 부족`)만
                    회색으로 갈라, 실제 성향과 같은 굵기로 서지 않게 한다(조각 ㋿¹¹⁷). */}
                {(() => {
                  const tone = tendencyTone(advice.tendency)
                  return (
                    <span className={`text-sm ${tone.className}`} title={tone.title ?? undefined}>
                      {advice.tendency}
                    </span>
                  )
                })()}
                <span className="text-xxs text-slate-500 ml-2">위험도</span>
                {/* 판정값(높음/보통/낮음)의 색은 종전 그대로. 판정을 «안 한» `-` 만
                    회색으로 갈라 '보통' 과 같은 앰버로 읽히지 않게 한다(조각 ㋿¹¹⁶). */}
                {(() => {
                  const tone = riskLevelTone(advice.risk_level)
                  return (
                    <span
                      className={`text-xs font-bold ${tone.className}`}
                      title={tone.title ?? undefined}
                    >
                      {advice.risk_level}
                    </span>
                  )
                })()}
              </div>

              {/* 요약 — 서버가 붙여 보낸 [사실]/[해석] 을 블록으로 갈라 보여준다.
                  라벨이 없으면 예전처럼 문단 하나로 그대로 나온다(FactInterpText 안 fallback). */}
              {advice.summary && <FactInterpText text={advice.summary} />}

              {/* 제안 목록 — 한 줄 안에 사실절+판단절이 같이 오므로 항목 안에서 또 갈린다 */}
              {advice.suggestions.length > 0 && (
                <ul className="space-y-1">
                  {advice.suggestions.map((s, i) => (
                    <li key={i} className="text-xs text-slate-300 flex gap-1.5">
                      <span className="text-alpha-400 shrink-0">•</span>
                      <FactInterpText text={s} className="min-w-0 flex-1" />
                    </li>
                  ))}
                </ul>
              )}

              {/* ★계좌 범위 — 이 판정의 국내주식 종목은 브리지가 로그인한 한 계좌 것이다★
                  (조각 ᵃ²′²¹ᵃ) 안 본 키움 계좌가 없거나 종목이 이 판정에 안 실렸으면
                  `null` 이라 그려지지 않는다. 아래 「참고용」 고지와 성격이 다르다 —
                  저쪽은 «해석이라는 사실», 이쪽은 «어디까지 봤는가»라 색을 갈라 세운다. */}
              {adviceAccountScopeNote && (
                <div className="mt-auto pt-2 text-xxs text-warn leading-relaxed">
                  🏦 {adviceAccountScopeNote}
                </div>
              )}

              {/* 참고용 고지 (투자자문 아님) */}
              <div className={`${adviceAccountScopeNote ? 'pt-2' : 'mt-auto pt-2'} text-xxs text-slate-500 border-t border-navy-800`}>
                ※ 참고용 인사이트이며 투자자문이 아닙니다. 투자 판단·주문은 본인 책임입니다.
              </div>
            </div>
          ) : (
            // 보유 없음 → 회색조 '예시' 샘플(가짜를 실데이터로 위장 금지)
            <div className="flex-1 flex flex-col gap-2 overflow-auto opacity-70">
              <div className="flex items-center gap-2">
                <span className="text-xxs text-slate-500">투자 성향</span>
                <span className="text-sm font-bold text-slate-400">균형형 (예시)</span>
                <span className="text-xxs text-slate-500 ml-2">위험도</span>
                <span className="text-xs font-bold text-slate-400">보통 (예시)</span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                코인 40% / 현금 60% 로 분산된 균형형 예시입니다. 특정 코인 편중을 낮추고
                변동성 구간에서 현금 비중을 확보하는 배분을 보여주는 미리보기입니다.
              </p>
              <ul className="space-y-1">
                <li className="text-xs text-slate-400 flex gap-1.5">
                  <span className="text-slate-500 shrink-0">•</span>
                  <span>단일 종목 비중을 30% 이하로 유지 (예시)</span>
                </li>
                <li className="text-xs text-slate-400 flex gap-1.5">
                  <span className="text-slate-500 shrink-0">•</span>
                  <span>현금 비중 40~60% 확보로 하락 대비 (예시)</span>
                </li>
              </ul>
              {/* ★이미 연동을 마친 고객에게 «자산 연동 시» 라고 말하지 않는다(조각 ㋿¹¹⁸)★
                  보유가 하나도 없는 고객은 종전 문장 그대로다. */}
              <div className="mt-auto pt-2 text-xxs text-slate-500 border-t border-navy-800">
                {adviceExampleFootnote(adviceExample ?? 'no-holdings')}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ── ②' 보유 코인 상세 목록 (실보유 있을 때만) ──────────────────────── */}
      {coinTableShown && (
        <div className="panel p-3">
          <div className="text-xxs text-slate-500 mb-2">보유 코인 상세</div>
          {/* ★네 금액 열의 단위는 `donutLegendText` 한 벌을 쓴다(조각 ㋔⁶)★
              이 표의 `평가금액`·`평가손익` 은 바로 위 도넛 범례와 **같은 `coinDonut.slices`**
              의 `s.value`·`s.pnl` 이다(`:271~295`). 범례는 ㋔⁴(`953d93d96`)에서 `…원` 이
              됐는데 표는 콤마뿐이라, 같은 화면이 같은 값을 두 가지로 말하고 있었다.
              ★폭은 붙이기 전에 쟀다 — Electron 오프스크린 실측★
              (측정 스크립트는 `_preview/` 에 두었고 그 폴더는 `.gitignore:55` 로 추적 제외다)
              최장값(`999,999,999,999원`·수량 20자리)으로 재면 6열이 줄바꿈 없이 들어가는
              최소 컨테이너폭은 100% 에서 **635px**, 큰글씨 145% 에서 **905px** 다.
              실제 폭은 최소 창폭(1280)에서도 1280 −24(바깥 `p-3`) −2(`.panel` 테두리)
              −24(`.panel p-3`) −15(세로 스크롤바) = **1189px** 이라 145% 에서도 284px 남는다
              → 헤더에 `(원)` 을 한 번만 적는 대안 대신 **값마다** 붙인다(범례와 같은 방식).
              단가 두 열만 `priceWonText` 로 반올림 없이 붙인다 — 1원 미만 코인이 있다. */}
          <table className="w-full text-xxs">
            <thead className="text-slate-500">
              <tr>
                <th className="text-left py-1">코인</th>
                <th className="text-right py-1">보유 수량</th>
                <th className="text-right py-1">매수가</th>
                <th className="text-right py-1">현재가</th>
                <th className="text-right py-1">평가금액</th>
                <th className="text-right py-1">평가손익</th>
              </tr>
            </thead>
            <tbody>
              {/* ★행도 통화 안에서만 참이다 — 통화가 둘이면 행도 갈린다(조각 ㋿¹¹¹)★
                  종전에는 `coinDonut.slices`(통화를 안 보고 심볼별로 더한 배열)를 그대로
                  돌려, 업비트(원)와 바이낸스(USDT)에 같은 코인을 든 고객이 **한 BTC 행**에
                  원+USDT 를 1:1 로 더한 평가금액·평가손익을 보고 거기에 `원` 이 붙었다.
                  바로 위 도넛은 ㋿¹¹⁰ 이 이미 갈라 놨으므로 한 화면이 서로 달리 말했다(§178).
                  ★환율로 합치지 않는다★ 폴백 상수(㋿¹⁰²)가 섞이면 틀린 줄 모르고 본다.
                  ★통화가 하나인 고객은 묶음이 하나라 머리 행도 안 그린다 — 종전 DOM 그대로다.★ */}
              {coinTableSections.map((sec) => (
                <Fragment key={sec.currency}>
                  {coinTableSections.length > 1 && (
                    <tr className="border-t border-navy-800">
                      <td colSpan={6} className="pt-2 pb-1 text-slate-400">
                        {CURRENCY_LABELS[sec.currency]}
                      </td>
                    </tr>
                  )}
                  {sec.slices.map((s) => {
                // 심볼별 합산 holdings 재조회 — 수량은 합계, 단가는 수량가중 평균(조각 ㋔⁸)
                // ★같은 통화의 보유만 본다(조각 ㋿¹¹¹)★ 전건에서 고르면 이 행의 수량·단가가
                //   다른 통화 계좌의 보유까지 섞어 평균 낸 값이 된다.
                const agg = coinHoldingsByCurrency[sec.currency].filter((h) => h.currency === s.key)
                // 이 행이 합친 보유들이 실제로 어느 거래소 것인지 — 판정은 `lib/coinRowVenue`(순수).
                const rowVenue = coinRowVenueText(agg, coinTableVenues, brokerLabel)
                const qty = agg.reduce((a, h) => a + h.balance, 0)
                // 단가 두 열은 **합친 보유 전체**의 수량가중 평균이다(조각 ㋔⁸).
                // 종전에는 평가금액이 가장 큰 한 건만 찍어, 두 거래소에 나눠 든 코인의
                // `평가금액 ÷ 보유 수량` 이 `현재가` 와 안 맞았다. 보유가 한 건이면
                // 가중평균은 그 값 자체라 화면이 바뀌지 않는다.
                const aggPriceMark = aggMark(agg)
                // 이 행의 평가금액이 시세로 잰 값인지, 현재가 조회 실패로 매수가로
                // 폴백된 값인지. 폴백이면 표식(*)을 붙여 각주로 사유를 밝힌다(§178).
                const mark = evalBasisMark(coinEvalBasis(agg))
                // 주문에 묶인 수량이 있으면 「매도가능」한 줄. 없거나 못 셌으면 `null`.
                const sellable = sellableCell(agg, qty)
                return (
                  <tr key={`${sec.currency}-${s.key}`} className="border-t border-navy-800">
                    <td className="py-1.5">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-sm" style={{ backgroundColor: s.color }} />
                        <span className="text-slate-200 font-medium">{s.key}</span>
                      </span>
                      {/* 이 행의 보유가 «어느 거래소» 에 있는지 (조각 ᵃ⁴-①′ᵐ¹ᶜ³ᵃ¹).
                          ★거래소가 한 곳뿐인 고객에게는 `null` 이라 이 줄이 아예 안 붙는다★
                          그때는 적어 봐야 모든 행에 같은 말이 반복될 뿐이고 DOM 도 종전 그대로다.
                          ★열을 새로 만들지 않았다★ 옆 '보유 수량' 칸의 「매도가능」 한 줄과
                          같은 방식이다 — 표 폭이 안 바뀌므로 실측한 최소폭(635px/905px)도 그대로다.
                          이름은 PC 가 이미 쓰는 `brokerLabel` 한 벌뿐이다(지어내지 않는다). */}
                      {rowVenue && <div className="text-slate-500">{rowVenue}</div>}
                    </td>
                    <td className="py-1.5 text-right text-slate-300 font-mono">
                      {qty.toLocaleString(undefined, { maximumFractionDigits: 8 })}
                      {unvaluedMark(agg) && (
                        <span className="text-slate-400" title={unvaluedNote(true) ?? ''}>{unvaluedMark(agg)}</span>
                      )}
                      {/* 주문에 묶인 수량이 있는 행에만 붙는 한 줄(조각 ㋿¹⁹³′ᵃ³′).
                          ★열을 새로 만들지 않았다★ 묶인 수량을 안 주는 거래소가 섞여 있어
                          열로 만들면 그 계좌의 모든 행에 빈 칸이 생긴다 — 표 폭도 안 바뀐다.
                          못 셌거나 묶인 것이 없으면 `null` 이라 종전 DOM 그대로다. */}
                      {sellable && (
                        <div className="text-slate-500" title={sellable.title}>{sellable.text}</div>
                      )}
                    </td>
                    <td className="py-1.5 text-right text-slate-400 font-mono">
                      {priceWonText(aggBuyPrice(agg), sec.currency) ?? '—'}
                      {aggPriceMark && (
                        <span className="text-sky-400" title={aggNote(true) ?? ''}>{aggPriceMark}</span>
                      )}
                    </td>
                    <td className="py-1.5 text-right text-slate-400 font-mono">
                      {priceWonText(aggCurrentPrice(agg), sec.currency) ?? '—'}
                      {aggPriceMark && (
                        <span className="text-sky-400" title={aggNote(true) ?? ''}>{aggPriceMark}</span>
                      )}
                    </td>
                    <td className="py-1.5 text-right text-slate-200 font-mono">
                      {wonText(s.value, sec.currency)}
                      {mark && <span className="text-amber-400" title={evalBasisNote(coinEvalBasis(agg)) ?? ''}>{mark}</span>}
                    </td>
                    <td className={`py-1.5 text-right font-mono ${s.pnl > 0 ? 'text-profit' : s.pnl < 0 ? 'text-loss' : 'text-slate-500'}`}>
                      {pnlWonText(s.pnl, sec.currency) ?? '—'}
                    </td>
                  </tr>
                )
                  })}
                  {/* 평가 0 뿐이라 도넛에 안 잡히던 코인 — 수량만이라도 그린다(조각 ㋔⁹).
                      금액 세 열은 지어내지 않고 `—` 로 둔다(§178).
                      ★제 통화 묶음 «안»에 그린다(조각 ㋿¹¹²)★ 종전에는 묶음 바깥·표 맨 아래라
                      통화가 둘인 고객에게 마지막 묶음에 딸린 것처럼 읽혔다. 묶음이 하나면
                      머리 행이 없으므로 위치·DOM 이 종전과 같다. */}
                  {sec.unvalued.map((u) => {
                // 이 행도 그린 행들과 같은 규약으로 「매도가능」을 말한다(조각 ㋿¹⁹³′ᵃ³′¹).
                // ★`coinUnvalued` 의 반환 모양은 안 넓혔다★ 통화별 보유 목록은 이 자리가
                //   이미 쥐고 있고(`:1259` 가 쓰는 그 목록이다), 평가 0 행의 심볼은
                //   정의상 그 안에 있으면서 아직 안 그려진 심볼이다.
                const uSellable = sellableCellFor(coinHoldingsByCurrency[sec.currency], u.currency, u.qty)
                // 이 행도 위 행들과 같은 규약으로 거래소를 말한다(조각 ᵃ⁴-①′ᵐ¹ᶜ³ᵃ¹).
                // ★한 표 안에서 갈리지 않게 한다★ 평가 0 뿐인 행만 거래소를 안 적으면
                //   같은 표가 어떤 줄은 말하고 어떤 줄은 침묵한다 — 고객은 그것을
                //   「이 코인은 거래소를 모른다」로 읽는다. 재료는 같은 통화 목록 한 벌이다.
                const uVenue = coinRowVenueText(
                  coinHoldingsByCurrency[sec.currency].filter((h) => h.currency === u.currency),
                  coinTableVenues,
                  brokerLabel,
                )
                return (
                <tr key={`unvalued-${sec.currency}-${u.currency}`} className="border-t border-navy-800">
                  <td className="py-1.5">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-sm bg-slate-600" />
                      <span className="text-slate-200 font-medium">{u.currency}</span>
                    </span>
                    {uVenue && <div className="text-slate-500">{uVenue}</div>}
                  </td>
                  <td className="py-1.5 text-right text-slate-300 font-mono">
                    {u.qty.toLocaleString(undefined, { maximumFractionDigits: 8 })}
                    <span className="text-slate-400" title={unvaluedNote(true) ?? ''}>‡</span>
                    {/* 못 셌거나 묶인 것이 없으면 `null` 이라 종전 DOM 그대로다. */}
                    {uSellable && (
                      <div className="text-slate-500" title={uSellable.title}>{uSellable.text}</div>
                    )}
                  </td>
                  <td className="py-1.5 text-right text-slate-400 font-mono">—</td>
                  <td className="py-1.5 text-right text-slate-400 font-mono">—</td>
                  <td className="py-1.5 text-right text-slate-400 font-mono">—</td>
                  <td className="py-1.5 text-right text-slate-500 font-mono">—</td>
                </tr>
                )
                  })}
                </Fragment>
              ))}
            </tbody>
          </table>
          {(coinTableSplitNote || coinEvalNote || coinAggNote || coinUnvaluedNote) && (
            <div className="mt-2 pt-2 text-xxs border-t border-navy-800 space-y-0.5">
              {coinTableSplitNote && <div className="text-slate-400/80">{coinTableSplitNote}</div>}
              {coinEvalNote && <div className="text-amber-400/80">{coinEvalNote}</div>}
              {coinAggNote && <div className="text-sky-400/80">{coinAggNote}</div>}
              {coinUnvaluedNote && <div className="text-slate-400/80">{coinUnvaluedNote}</div>}
            </div>
          )}
        </div>
      )}

      {/* ── ④ 분산 포트폴리오 현황 (실시간 등락) ───────────────────────────── */}
      <div className="panel p-3 overflow-auto">
        <div className="flex items-center justify-between mb-2">
          <div className="text-xxs text-slate-500">분산 포트폴리오 현황 (실시간 등락)</div>
          <button
            onClick={() => setShowPaymentModal(true)}
            className="text-xxs text-alpha-400 hover:text-white hover:bg-alpha-500 border border-alpha-500/40 rounded px-2 py-0.5 transition-colors"
          >+ 추가</button>
        </div>
        {/* ★누르기 전에 읽는다★ (2026-09-17 조각 ①-1ᵇ) 지난 조각들은 누른 «뒤» 에만
            말해서, 켜졌다 꺼지는 일과 그에 딸린 예약매매 일시정지는 그대로 한 번
            났다. 문장은 백엔드가 만든 한 벌을 그대로 옮긴다 — 장중이거나 계좌가
            없거나 아직 못 물었으면 **0픽셀**이다. */}
        {(() => {
          const win = engineWindowNotice(engineWindow, instances.length)
          if (!win) return null
          return (
            <div className="mb-2 rounded border border-warn/30 bg-warn/5 px-2 py-1.5 text-xxs text-warn leading-relaxed">
              {win.mark} {win.text}
            </div>
          )
        })()}
        {instanceListView.kind !== 'ready' ? (
          /* ★'못 읽음' 을 '없음' 으로 말하지 않는다(§178)★ 이 목록은 앱을 켠 직후 `[]` 이고
             조회에 성공해야만 채워진다 — 그 전에 '없습니다. 추가하세요.' 라고 하면 이미
             계좌를 걸어 둔 고객이 또 등록하러 간다. 판정은 `instanceListEmptyState.ts`. */
          <div className="h-32 flex items-center justify-center text-center px-3 text-xs text-slate-500">
            {instanceListView.text}
          </div>
        ) : (
          <table className="w-full text-xxs">
            <thead className="text-slate-500">
              <tr>
                <th className="text-left py-1">금융사</th>
                <th className="text-left py-1">자산군</th>
                <th className="text-left py-1">계좌</th>
                <th className="text-right py-1">평가금액</th>
                <th className="text-right py-1">오늘 수익</th>
                <th className="text-center py-1">전략</th>
                <th className="text-center py-1">상태</th>
                <th className="text-center py-1">제어</th>
              </tr>
            </thead>
            <tbody>
              {instances.map((inst) => {
                const ac = inst.assetClass ?? brokerAssetClass(inst.brokerType)
                const isRunning = inst.status === 'running'
                const asset = effAsset(inst)
                // 코인인데 실잔고 조회 성공했고 값이 0이면 '정직한 0'. 미조회면 store 값.
                const coinConnected = isCoinConnected(inst)
                // ★[시작] 을 눌러도 「실행중」만 켜지고 아무 일도 안 일어나던 계좌★
                //   (2026-09-06 조각 ⓐ-2′ — 판정 근거는 `deadInstanceNotice` 머리말)
                const dead = deadInstanceNotice(inst)
                // ★주문이 «전송되지 않는» 자산군★ (2026-09-07 조각 ⓐ-3ᵖ¹)
                //   `dead` 와 달리 broker 는 붙는다 — 시세·잔고·전략 가동은 실제로 되고
                //   막히는 것은 주문 전송 하나뿐이라 [시작] 을 막지 않는다(§178).
                const noOrder = liveOrderBlockedNotice(ac)
                // 이 계좌의 코인 봇은 지금 어떤가 — 못 물었거나 사유를 모르면 `null`(0픽셀).
                const bot = instanceBotRowNote(botStatus[inst.id], inst.status)
                return (
                  <Fragment key={inst.id}>
                  <tr className="border-t border-navy-800 hover:bg-navy-800/50">
                    {/* 금융사명 클릭 → 해당 인스턴스로 이동(활성화 + 실시간매매 탭) */}
                    <td
                      className="py-1.5 text-slate-200 cursor-pointer hover:text-alpha-400 transition-colors"
                      onClick={() => goToInstance(inst.id)}
                      title="클릭하면 실시간매매 화면으로 이동합니다"
                    >
                      <span className="underline decoration-dotted underline-offset-2">{inst.name}</span>
                    </td>
                    <td className="py-1.5 text-slate-400">{ASSET_CLASS_NAMES[ac]}</td>
                    <td className="py-1.5 text-slate-400 font-mono">{inst.accountNo || '-'}</td>
                    {/* ★행마다 정산 통화를 붙인다★ (조각 ㋿¹⁷ᵃ³ᵗ) 두 값은 계좌 정산 통화
                        그대로 온다(`instance_sync_engine.py:110` → `useBackendWS.ts:119`).
                        단위 없이 찍으면 키움 행 `10,000,000` 아래 바이낸스 선물 행 `1,334`
                        (달러)가 같은 열에 섞여 고객이 같은 단위로 읽는다(≈1300배).
                        판정·문구는 새로 만들지 않고 탭줄·KPI 가 쓰는 한 벌을 그대로 부른다. */}
                    {/* ★'—' 가 왜 비었는지 말한다★ (2026-09-05 조각 ㋿¹⁷¹″) 값이 있는
                        계좌의 화면은 한 픽셀도 안 바뀐다 — 사유는 '—' 일 때만 붙는다.
                        코인이 아닌 계좌는 가를 근거가 소스에 없어 종전대로 침묵한다
                        (`instanceAssetNote` 머리말). */}
                    {/* ★숫자가 서 있어도 «지금 값인가» 는 따로 말한다★ (2026-09-06)
                        `effAsset` 은 거래소 조회가 실패하면 백엔드 스냅샷으로 되돌아간다 —
                        키를 지웠거나 IP 허용을 바꾼 계좌도 마지막 숫자가 그대로 찍혔고,
                        위 두 줄의 판정이 `asset > 0` 이라는 이유로 사유를 걸러 냈다.
                        숫자는 지우지 않는다(실제로 받았던 값이다) — 표식과 말만 붙인다. */}
                    {(() => {
                      const staleNote = asset > 0 || coinConnected ? staleLinkNoteOf(inst) : null
                      return (
                        <td
                          className="py-1.5 text-right text-slate-200 font-mono"
                          title={
                            staleNote ??
                            (asset > 0 || coinConnected ? undefined : (assetNoteOf(inst) ?? undefined))
                          }
                        >
                          {staleNote && (
                            <span className="text-warn mr-1" aria-label="지금 거래소에 연결되지 않음">
                              {STALE_LINK_MARK}
                            </span>
                          )}
                          {asset > 0 || coinConnected
                            ? amountPartsText([{ currency: scheduledCurrency(ac), value: asset }])
                            : '—'}
                        </td>
                      )
                    })()}
                    {/* ★받은 값만 찍는다★ (2026-09-05 조각 ㋿¹⁷¹) 종전에는 `inst.todayProfit || 0` 을
                        판정 없이 그대로 넣어, 손익 스냅샷을 한 번도 못 받은 계좌에도 **초록 `+0원`**
                        을 찍었다. `todayProfit` 을 채우는 곳은 `useBackendWS.handleInstanceSync`
                        하나뿐이고 persist 대상도 아니라(`launchOverview.ts` 머리말) 앱을 켤 때마다
                        반드시 지나는 상태다. 바로 위 KPI 「오늘 수익」 타일은 같은 계좌를 두고
                        「아직 받지 못했습니다」라 말하는데 이 칸만 숫자를 단정해 **한 화면에서
                        두 값이 서로 모순됐다**(§178) — 같은 줄 옆 칸(평가금액)은 이미 `—` 였다.
                        판정은 KPI 4칸이 쓰는 `instancePnlView` 한 벌 그대로다(갈래를 두 벌로
                        만들지 않는다). 값이 들어온 계좌의 화면은 한 픽셀도 안 바뀐다. */}
                    {(() => {
                      const pv = instancePnlView({ todayProfit: inst.todayProfit || 0, pnlSynced: inst.pnlSynced })
                      return pv.kind === 'value' ? (
                        <td className={`py-1.5 text-right font-mono ${pv.up ? 'text-profit' : 'text-loss'}`}>
                          {profitPartsText([{ currency: scheduledCurrency(ac), value: pv.profit }])}
                        </td>
                      ) : (
                        <td className="py-1.5 text-right font-mono text-slate-500" title={PNL_UNSYNCED_NOTE}>—</td>
                      )
                    })()}
                    {/* ★세어 본 값만 찍는다★ 못 받았으면 숫자 대신 '—' 와 사유(§178) */}
                    {(() => {
                      const sv = strategyCountView(stratLoaded, inst.backendId, stratCounts, stratTruncated)
                      return sv.kind === 'value' ? (
                        <td
                          className="py-1.5 text-center text-slate-300"
                          title={sv.atLeast ? '서버가 목록을 200건까지만 주어 실제로는 더 많을 수 있습니다.' : undefined}
                        >
                          {sv.count}{sv.atLeast ? '+' : ''}
                        </td>
                      ) : (
                        <td className="py-1.5 text-center text-slate-500" title={sv.reason}>—</td>
                      )
                    })()}
                    <td className="py-1.5 text-center">
                      <span className={`inline-block px-1.5 py-0.5 rounded border text-xxs ${STATUS_BADGE[inst.status] || ''}`}>
                        {STATUS_LABEL[inst.status] || inst.status}
                      </span>
                      {/* 서버가 말없이 정정한 정지 — 상태 옆 ⚠ 는 표를 훑을 때 눈에 걸리라고 둔다.
                          문장 자체는 아래 줄에 그대로 펼친다(마우스를 올려야만 보이면 못 본다). */}
                      {!!inst.stopNotice && (
                        <span className="ml-1 text-warn" title={inst.stopNotice}>⚠</span>
                      )}
                      {/* 붙을 수 없는 증권사로 만들어진 계좌 — 배지가 「실행중」이어도
                          도는 것이 없다. 전문은 아래 줄에 펼친다. */}
                      {!!dead && (
                        <span className="ml-1 text-loss" title={dead.text}>{dead.mark}</span>
                      )}
                      {/* 배지가 초록 「실행중」이어도 주문은 한 건도 안 나간다.
                          전문은 아래 줄에 펼친다 — 표식만으로는 무엇이 막혔는지 모른다. */}
                      {!!noOrder && (
                        <span className="ml-1 text-warn" title={noOrder.text}>{noOrder.mark}</span>
                      )}
                      {/* 계좌 배지만으로는 코인 봇이 도는지·꺼졌는지 알 수 없다(조각 38).
                          가동 중이면 표식만, 어긋났거나 멈춘 사유가 있으면 아래 줄에 펼친다. */}
                      {!!bot && (
                        <span
                          className={`ml-1 ${bot.tone === 'alert' ? 'text-loss' : bot.tone === 'halted' ? 'text-warn' : 'text-slate-400'}`}
                          title={bot.title}
                        >
                          {bot.mark}
                        </span>
                      )}
                    </td>
                    <td className="py-1.5 text-center whitespace-nowrap">
                      {/* ★실행중일 때만 [일시정지] 를 준다★ (조각 ⓟ) 멈춰 있는 계좌에
                          일시정지는 할 말이 없다. 백엔드는 이때 예약매매 전략도 함께
                          멈춘다(`pause_strategies_for_instance`) — 그 전까지는 인스턴스만
                          'paused' 가 되고 전략은 계속 실주문을 냈다.
                          되돌리는 길은 이미 있다 — 'paused' 는 `isRunning` 이 아니라
                          같은 자리 버튼이 [▶ 시작] 이 된다. */}
                      {isRunning && (
                        <button
                          disabled={busyId === inst.id}
                          title="매매만 멈춥니다 — 계좌 연결과 잔고 조회는 그대로 둡니다. 예약매매 전략도 함께 멈추며, 다시 [시작] 을 눌러도 전략은 자동으로 재개되지 않습니다."
                          onClick={(e) => { e.stopPropagation(); handlePause(inst.id, inst.backendId) }}
                          className="mr-1 px-2 py-0.5 rounded border text-xxs disabled:opacity-50 border-warn/40 text-warn hover:bg-warn/10"
                        >
                          {busyId === inst.id ? '...' : '⏸ 일시정지'}
                        </button>
                      )}
                      {/* ★[🔗 연결 확인] — 물어볼 곳이 있는 계좌에만 있다★
                          (2026-09-19 조각 ᵝ¹ᵅ¹ᵇ¹) 코인 실계좌는 `crypto-balance` 가
                          저장된 키로 거래소에 직접 묻는다 — 중지된 계좌도 답한다.
                          주식·선물옵션은 `stock-balance` 가 **가동 중인** 런타임 broker
                          만 읽으므로 목록에서는 0픽셀이다 — 못 하는 일을 누를 수 있게
                          두고 눌러야 알려 주지 않는다(§178). 모의 계좌도 아니다(붙을
                          실계좌가 없다). 가르는 규칙은 `canRecheckConnection` 한 벌이다. */}
                      {canRecheckConnection(ac, !!inst.isMock) && (
                        <button
                          disabled={checkingId === inst.id}
                          title="저장된 API 키로 거래소에 잔고를 한 번 물어봅니다 — 주문은 내지 않고 계좌 설정도 바꾸지 않습니다."
                          onClick={(e) => { e.stopPropagation(); handleRecheck(inst.id, inst.backendId, inst.name) }}
                          className="mr-1 px-2 py-0.5 rounded border text-xxs disabled:opacity-50 border-navy-600 text-slate-400 hover:text-slate-100 hover:border-alpha-500"
                        >
                          {checkingId === inst.id ? '...' : '🔗 연결 확인'}
                        </button>
                      )}
                      {/* ★[🔑 API 키 다시 넣기] — 키를 고칠 수 있는 계좌에만 있다★
                          (2026-09-23 조각 `ᵈʳᵛ-o¹ᵇ³`) 잔고가 `no_keys` 로 비는 회에
                          `NO_KEYS_NOTE` 는 「인스턴스 설정에서 API 키를 연결해 주세요」라
                          했는데 **PC 에 그 자리가 0곳**이었다 — 키를 넣는 곳이 생성 경로
                          (`InstanceAddModal`·`Step2Broker`)뿐이라, 거래소에서 키를 폐기·
                          교체한 고객은 계좌를 지우고 다시 만드는 길밖에 없었다.
                          가르는 규칙은 `canRelinkInstanceKeys` 한 벌이고 [🔗 연결 확인] 과
                          같은 갈래다(서버가 인스턴스 제 칸의 키로 거래소에 직접 묻는 계좌). */}
                      {canRelinkInstanceKeys({
                        assetClass: ac, isMock: inst.isMock, backendId: inst.backendId,
                      }) && (
                        <button
                          title={RELINK_BUTTON_TITLE}
                          onClick={(e) => {
                            e.stopPropagation()
                            setRelinkTarget({ backendId: inst.backendId!, name: inst.name })
                          }}
                          className="mr-1 px-2 py-0.5 rounded border text-xxs border-navy-600 text-slate-400 hover:text-slate-100 hover:border-alpha-500"
                        >
                          {RELINK_BUTTON_LABEL}
                        </button>
                      )}
                      {/* ★주식 계좌의 [🔗 연결 확인]★ (2026-09-19 조각 ᵝ¹ᵅ¹ᵇ¹ᵃ)
                          `stock-balance` 는 **가동 중인** 런타임 broker 만 읽으므로
                          중지된 계좌에는 0픽셀이다 — 눌러 봐야 서버가 무엇을 답할지
                          이미 정해져 있다(§178). 모의 계좌도 아니다(MockBroker 가
                          답해도 「증권사에 연결된다」는 거짓이다). 코인 갈래와는
                          판정이 서로 배타라 한 행에 버튼이 둘 서지 않는다. */}
                      {canRecheckStockConnection({
                        assetClass: ac, brokerType: inst.brokerType,
                        isMock: inst.isMock, status: inst.status,
                      }) && (
                        <button
                          disabled={checkingId === inst.id}
                          title="지금 이 계좌로 증권사에 잔고를 한 번 물어봅니다 — 주문은 내지 않고 계좌 설정도 바꾸지 않습니다."
                          onClick={(e) => { e.stopPropagation(); handleRecheckStock(inst.id, inst.backendId, inst.name, ac) }}
                          className="mr-1 px-2 py-0.5 rounded border text-xxs disabled:opacity-50 border-navy-600 text-slate-400 hover:text-slate-100 hover:border-alpha-500"
                        >
                          {checkingId === inst.id ? '...' : '🔗 연결 확인'}
                        </button>
                      )}
                      {/* ★모의투자 계좌만 [↺ 초기화] 를 준다★ (조각 ㋐-2ᵃ¹ᵃ‴¹ᵐ³)
                          실계좌에는 아예 그리지 않는다 — 백엔드도 `is_mock` 이 아니면
                          400 으로 막지만(`instances.py:1194`), 막힐 버튼을 그려 두면
                          고객이 「될 수도 있는 일」로 읽는다. 가르는 규칙은
                          `canResetMockInstance` 한 벌이다.
                          ★가동 중에도 막지 않는다★ 백엔드가 허용하는 일이라, 대신 물어보는
                          말에 「멈추지 않는다」를 한 줄 더 적는다(`mockResetConfirmText`). */}
                      {canResetMockInstance({ isMock: inst.isMock, backendId: inst.backendId }) && (
                        <button
                          disabled={busyId === inst.id}
                          title="이 모의투자 계좌의 보유 종목·주문 내역을 지우고 예수금을 10,000,000원으로 되돌립니다. 실제 자금과 무관하며, 되돌린 뒤에는 되살릴 수 없습니다."
                          onClick={(e) => {
                            e.stopPropagation()
                            handleResetMock(inst.id, inst.backendId, inst.name, isRunning, ac)
                          }}
                          className="mr-1 px-2 py-0.5 rounded border text-xxs disabled:opacity-50 border-navy-600 text-slate-400 hover:text-slate-100 hover:border-alpha-500"
                        >
                          {busyId === inst.id ? '...' : '↺ 초기화'}
                        </button>
                      )}
                      {/* ★시작만 막는다 — 중지는 그대로 둔다★ 이미 「실행중」으로 켜져
                          있는 계좌를 끄는 길까지 막으면 고객이 그 거짓 배지를 내릴 수
                          없다. 백엔드 `stop_instance` 는 어댑터를 타지 않는다. */}
                      <button
                        disabled={busyId === inst.id || (!!dead && !isRunning)}
                        title={!!dead && !isRunning ? dead.buttonTitle : undefined}
                        onClick={(e) => { e.stopPropagation(); handleToggle(inst.id, inst.backendId, isRunning) }}
                        className={`px-2 py-0.5 rounded border text-xxs disabled:opacity-50 ${
                          isRunning
                            ? 'border-loss/40 text-loss hover:bg-loss/10'
                            : 'border-profit/40 text-profit hover:bg-profit/10'
                        }`}
                      >
                        {busyId === inst.id ? '...' : (isRunning ? '⏹ 중지' : '▶ 시작')}
                      </button>
                    </td>
                  </tr>
                  {/* ★고객이 누르지 않은 정지를 자기 탓으로 오해하던 자리★
                      서버가 재시작으로 사라진 실행을 '중지' 로 정정할 때만 채워진다.
                      문장은 백엔드(`instance_manager.system_stop_notice`)가 만든 한 벌을
                      그대로 쓴다 — PC 에서 따로 만들면 폰과 말이 갈린다(§178). */}
                  {!!inst.stopNotice && (
                    <tr className="bg-warn/5">
                      <td colSpan={8} className="px-1 pb-1.5 text-xxs text-warn leading-relaxed">
                        ⚠ {inst.stopNotice}
                      </td>
                    </tr>
                  )}
                  {/* ★가장 크게 거짓말하던 칸★ 어댑터가 없는 증권사로 만들어진 계좌는
                      백엔드가 broker 초기화 실패를 삼키고 status='running' 을 커밋한다
                      (`instance_manager.py:797`). 배지만 보고는 알 방법이 없어 여기서
                      한 줄로 펼친다 — 마우스를 올려야만 보이면 못 본다. */}
                  {!!dead && (
                    <tr className="bg-loss/5">
                      <td colSpan={8} className="px-1 pb-1.5 text-xxs text-loss leading-relaxed">
                        {dead.mark} {dead.text}
                      </td>
                    </tr>
                  )}
                  {/* ★되는 것과 안 되는 것을 갈라 적는다★ 「실행중」 배지도 평가금액도
                      사실이다 — 국내 선물·옵션은 시세·잔고 조회와 전략 가동이 실제로 된다.
                      다만 조건이 맞아도 주문은 증권사로 나가지 않고 체결내역에도 남지
                      않는다. 그 한 가지만 여기서 말한다(문구는 폰과 한 벌). */}
                  {!!noOrder && (
                    <tr className="bg-warn/5">
                      <td colSpan={8} className="px-1 pb-1.5 text-xxs text-warn leading-relaxed">
                        {noOrder.mark} {noOrder.text}
                      </td>
                    </tr>
                  )}
                  {/* ★계좌 화면에서 봇 얘기를 하는 유일한 자리★ (조각 38) 여기 없으면
                      계정이 잠겨 봇이 꺼진 고객은 스나이퍼 화면을 열기 전까지 모른다 —
                      그 갈래는 고객이 누른 적이 없어 토스트조차 없었다. 문구는 스나이퍼
                      화면이 쓰는 한 벌(`sniperHaltNotice`)을 그대로 부른다. */}
                  {!!bot?.text && (
                    <tr className={bot.tone === 'alert' ? 'bg-loss/5' : 'bg-warn/5'}>
                      <td
                        colSpan={8}
                        className={`px-1 pb-1.5 text-xxs leading-relaxed ${bot.tone === 'alert' ? 'text-loss' : 'text-warn'}`}
                      >
                        {bot.mark} {bot.text}
                      </td>
                    </tr>
                  )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        )}
        {/* '평가금액' 열의 '—' 도 같은 자리·같은 규약으로 말한다(조각 ㋿¹⁷¹″).
            ★계좌마다 사유가 다르다★ '오늘 수익' 은 사유가 한 벌이라 문장 하나면 됐지만
            여기는 키 미등록·세션 만료·거래소 오류가 갈린다 — 같은 사유끼리 묶어
            문장은 한 번만 쓰고 계좌 이름만 나열한다(`assetNoteLines`). */}
        {assetNotes.map((l) => (
          <p key={l.note} className="mt-2 text-xxs text-slate-500">
            평가금액 열의 '—' ({l.names.join(', ')}) — {l.note}
          </p>
        ))}
        {/* 시작할 수 없는 계좌를 표 아래에도 한 번 더 묶어 적는다 — 행이 많으면
            해당 줄이 스크롤 밖으로 밀린다. 한 건도 없으면 0픽셀이다. */}
        {deadInstanceLines(instances).map((l) => (
          <p key={l.text} className="mt-2 text-xxs text-loss/80">
            시작할 수 없는 계좌 ({l.names.join(', ')}) — {l.text}
          </p>
        ))}
        {/* '전략' 열이 '—' 인 이유를 한 줄로 말한다 — 마우스를 올려야만 보이면 못 본다. */}
        {instances.length > 0 && !stratLoaded && (
          <p className="mt-2 text-xxs text-slate-500">
            {strategyCountFailNote(stratFailReason)}
          </p>
        )}
        {/* '오늘 수익' 열의 '—' 도 같은 규약으로 말한다(마우스를 올려야만 보이면 못 본다).
            문장은 위 KPI 타일이 쓰던 한 벌 그대로다 — 같은 사실을 한 화면에서 다르게
            말하지 않는다. 한 줄도 안 걸리면 이 문단은 아예 렌더되지 않는다(0픽셀). */}
        {anyPnlUnsynced && (
          <p className="mt-2 text-xxs text-slate-500">
            오늘 수익 열의 '—' 는 {PNL_UNSYNCED_NOTE}
          </p>
        )}
      </div>

      {/* ── ⑤ 입출금 내역 (전체 인스턴스 · READ-ONLY) ─────────────────────── */}
      <TransferHistoryPanel />

      {/* ★이미 만든 계좌의 API 키를 고치는 창★ (2026-09-23 조각 `ᵈʳᵛ-o¹ᵇ³`)
          닫히면 목록이 새 키로 잔고를 다시 읽게 한다 — 방금 고친 고객이 표의 '—' 가
          그대로인 것을 보고 「안 됐다」로 읽지 않게. */}
      {relinkTarget && (
        <InstanceKeyRelinkModal
          backendId={relinkTarget.backendId}
          instanceName={relinkTarget.name}
          onClose={() => setRelinkTarget(null)}
          onSaved={() => setCoinReloadNonce((n) => n + 1)}
        />
      )}
    </div>
  )
}

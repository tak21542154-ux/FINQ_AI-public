/**
 * TemplateDetailModal — 전략마켓 템플릿 상세 (Phase C1)
 *
 * payload 를 사람이 읽게 렌더:
 *   - condition: 규칙 목록(지표/연산자/값 — conditionApi.ruleSummary 재사용)
 *   - strategy : 설정 요약(진입/투입금/익절/손절/보유선/절반매도/DCA/분할/반복/종가 등)
 * [내 것으로 복제]:
 *   - condition → clone API 가 서버에서 내 조건식으로 복제 → 성공 토스트
 *   - strategy  → clone API 로 payload 수신 → useAppStore.pendingStrategyTemplate 에 넣고
 *                 StrategyModal 을 열어 StrategyForm 이 초기값으로 주입(사용자가 확인 후 직접 등록)
 * [📊 과거 성과 미리보기]: 기존 BacktestPreviewModal 재사용 — 템플릿 rule 로 /simulate.
 *   조건식 템플릿에는 종목이 없으므로 종목코드 입력 후 실행(정직한 요구 — 임의 종목 가정 금지).
 *
 * ⚠️ 컴플라이언스: '설정 공유'일 뿐 투자자문·매수추천 아님 — notice 상시 노출.
 * §178: 로딩/오류/payload 부재 전부 정직 표기. 가짜 데이터 금지.
 */
import { useEffect, useMemo, useState } from 'react'
import {
  getMarketplaceTemplateRated, cloneMarketplaceTemplate, deleteMarketplaceTemplate,
  rateMarketplaceTemplate, getAuthToken,
  type MarketplaceTemplateDetailRated, type MarketplaceConditionPayload, type MarketplaceStrategyPayload,
  type BacktestSimRequest, type BacktestSimAssetClass, type BacktestSimEntryType,
} from '../../api/backend'
import { apiErrorText } from '../../lib/apiErrorText'
import { backtestExchange } from '../../lib/backtestExchange'
import { exitSavedTpPctText } from '../../lib/exitGate'
import { useAppStore } from '../../store/useAppStore'
import { useEnvSettingsStore } from '../../store/useEnvSettingsStore'
import { toastSuccess, toastError } from '../Toast'
import BacktestPreviewModal from '../trading/BacktestPreviewModal'
import { ruleSummary } from '../condition/conditionApi'
import { BACKTEST_SIM_ENTRY_TYPES, CONDITION_SIM_EXIT, marketplaceEntryLabel, templateCutRows, templateSimApproxNotes, templateSimHoldLinePct } from '../../lib/scheduledEntry'
import { DEFAULT_MARKET_NOTICE, TYPE_LABEL, marketAssetLabel } from './MarketplacePanel'
import { dcaTemplateCapNote, dcaTemplateSpecValue, dcaTemplateTotalNote, templateEntryCapNote } from '../../lib/dcaPreviewText'
import { sizeUnitText } from '../../lib/sizeUnitText'
import { backtestPreviewBlockNote } from '../../lib/backtestPreviewScope'
import {
  marketplaceLiveOrderBlockedNotice,
  marketplaceLiveOrderBlockedShort,
  LIVE_ORDER_BLOCKED_MARK,
} from '../../lib/liveOrderBlockedNotice'
import { trailingTemplateSpecValue, trailingTemplateCloneNote, trailingTemplateCloneShort } from '../../lib/trailingGate'
import { closeTimeTemplateCloneShort } from '../../lib/closeTimeClone'
import { buyAtCloseRowVerdict } from '../../lib/marketplaceBuyAtCloseRow'
import { recursiveTemplateRowVerdict } from '../../lib/recursiveCycleNote'
import { sellAtCloseRowVerdict } from '../../lib/marketplaceSellAtCloseRow'
import { marketExitRowVerdict } from '../../lib/marketplaceMarketExitRow'
import { marketExitTemplateCloneShort } from '../../lib/marketExitClone'
import { autoHoldSpecText, autoHoldNote } from '../../lib/autoHoldNote'
import { marketplaceSizePrefillShort, sizeTypeForAsset } from '../../lib/marketplaceSizePrefill'
import { deadInstanceNotice } from '../../lib/deadInstanceNotice'
import { conditionRuleAllLabel, conditionRuleJoinLabel } from '../../lib/conditionRuleJoin'
import { brokerAssetClass, type AssetClass } from '../../types'

export interface TemplateDetailModalProps {
  templateId: number | null      // null 이면 닫힘
  onClose: () => void
  onChanged?: () => void         // 복제/해제 성공 시 목록 갱신용
}

// 템플릿 자산군(+심볼 포맷) → 백테스트 엔진 자산군(stock|crypto|futures) 매핑
function backtestAssetOf(ac: string | undefined, symbol: string): BacktestSimAssetClass {
  if (/^[A-Z]{2,6}-/.test(symbol)) return 'crypto'   // KRW-BTC / USDT-XXX 마켓 포맷
  switch (ac) {
    case 'crypto': case 'spot': case 'coin': return 'crypto'
    case 'futures': case 'kr_futures': case 'kr_options': return 'futures'
    default: return 'stock'
  }
}




// strategy payload → 사람이 읽는 요약 행 목록 (있는 필드만)
/**
 * 상세 표의 한 행 — 값 아래에 ⚠ 꼬리말을 **둘까지** 붙인다.
 *
 * ★왜 둘인가★ 「차수 물타기」 행은 ⟪받아쓰면 얼마가 들어가는가⟫(`note`)와
 * ⟪그 금액이 내 상한을 넘는가⟫(`note2`)를 **둘 다** 말해야 한다 — 둘은 서로 다른
 * 사실이고, 한 문장으로 이으면 상한이 넉넉한 고객에게도 상한 이야기가 섞인다.
 */
interface TemplateRow { label: string; value: string; note?: string; note2?: string }

/**
 * @param buyCapKrw 환경설정 '종목당 매수금액 제한'(원 · 0=무제한). ★새 조회가 아니다★
 *   `useEnvSettingsStore` 는 localStorage 영속 저장소(로그인 직후 한 번 서버와
 *   맞춘다 — `syncFromServer`)라 이 화면이 서버를 치는 횟수는 0회 그대로다.
 */
function strategyRows(p: MarketplaceStrategyPayload, buyCapKrw: number): TemplateRow[] {
  const rows: TemplateRow[] = []
  if (p.symbol || p.symbol_name) {
    rows.push({ label: '종목', value: `${p.symbol_name || ''}${p.symbol ? ` (${p.symbol})` : ''}`.trim() })
  }
  if (p.asset_class) rows.push({ label: '자산군', value: marketAssetLabel(p.asset_class) })
  if (p.entry_condition_type) {
    rows.push({ label: '진입', value: marketplaceEntryLabel(p.entry_condition_type, p.entry_value, p.asset_class) })
  }
  if (p.entry_size_value != null) {
    // ★1차짜리 템플릿의 1회 투입금이 상한을 넘어도 0픽셀이었다★ 아래 「차수 물타기」 행의
    // 상한 꼬리말은 `dca_max_tiers > 1` 일 때만 그려지므로(그 행 자체가 그렇다),
    // 물타기 없는 템플릿은 상한을 넘겨도 말할 자리가 없었다 — 복제하면 등록 폼이
    // 1차부터 넘는다며 ⟪등록을 거절⟫ 하는데(`StrategyForm.tsx` `capBlocks`) 고객은 그
    // 토스트를 누른 **뒤에야** 읽었다. 문장·셈은 폼이 쓰는 그 한 벌이고, 「차수 물타기」
    // 행이 그려지는 템플릿에서는 침묵한다(같은 경고를 두 행에 겹쳐 적지 않는다).
    rows.push({
      label: '1회 투입',
      value: `${Number(p.entry_size_value).toLocaleString()} ${sizeUnitText(p.entry_size_type, p.asset_class)}`,
      note: templateEntryCapNote({
        entrySizeType: p.entry_size_type,
        entrySizeValue: p.entry_size_value,
        tiers: p.dca_max_tiers,
        assetClass: p.asset_class,
        capAmount: buyCapKrw,
      }) ?? undefined,
    })
  }
  if (p.take_profit_pct != null) rows.push({ label: '목표선(익절)', value: exitSavedTpPctText({ takeProfitPct: p.take_profit_pct }) })
  // 손절선·보유선 두 행은 엔진 판정(`hold_line > 0` 이면 손절선을 아예 안 본다)을
  // 그대로 쓰는 공용 함수가 만든다 — 폰 상세와 같은 말이어야 한다.
  rows.push(...templateCutRows(p))
  if (p.half_sell_pct != null) rows.push({ label: '절반매도', value: `+${p.half_sell_pct}% 도달 시 절반 익절` })
  // #8 자동보유선 — 켜져 있으면 위의 목표선·절반매도를 엔진이 평가조차 하지 않는다.
  // 그 사실을 행 바로 밑 note 로 붙인다(트레일링 행이 쓰는 방식과 같다).
  // 2026-09-03 이전에 공유된 템플릿에는 이 칸이 없어(`undefined`) 행 자체가 안 나온다 —
  // 켜졌는지 모르는 것을 켜졌다고 말하지 않는다(§178).
  const autoHoldIn = {
    enabled: p.auto_hold_enabled,
    firstPct: p.auto_hold_first_pct,
    stepPct: p.auto_hold_step_pct,
    scalePct: p.auto_hold_scale_pct,
  }
  const autoSpec = autoHoldSpecText(autoHoldIn)
  if (autoSpec) rows.push({ label: '자동보유선', value: autoSpec, note: autoHoldNote(autoHoldIn) ?? undefined })
  const trailSpec = trailingTemplateSpecValue({ armPct: p.trailing_arm_pct, distancePct: p.trailing_distance_pct })
  if (trailSpec) {
    // 복제로는 트레일링이 옮겨지지 않는다 — 상세만 보고 복제한 고객이 없는 설정을
    // 등록하지 않도록, 행 바로 밑에 사실을 붙인다(배선 변경 전에 거짓말부터 멈춘다).
    rows.push({
      label: '트레일링',
      value: trailSpec,
      note: trailingTemplateCloneNote({ armPct: p.trailing_arm_pct, distancePct: p.trailing_distance_pct }) ?? undefined,
    })
  }
  if (p.dca_max_tiers != null && Number(p.dca_max_tiers) > 1) {
    const dcaSpec = {
      tiers: p.dca_max_tiers,
      dropPct: p.dca_drop_pct,
      multiplier: p.dca_multiplier,
    }
    // ★이 행은 회차·배수만 말하고 ⟪받아쓰면 얼마가 들어가는가⟫ 는 0곳이었다★
    // 위 「1회 투입」 행과 이 행을 곱해야 나오는 수를 고객이 머리로 곱할 일이 아니다 —
    // 폰 상세(`alpha-mobile/src/lib/marketplace.ts`)가 쓰는 그 한 벌과 같은 문장을
    // 같은 자리(행 바로 밑 note)에 붙인다. 금액이 아닌 투입(계약 수·잔고 비율)·
    // 1회 투입금 0·하락 트리거 0 에서는 침묵한다(§178).
    rows.push({
      label: '차수 물타기',
      value: dcaTemplateSpecValue(dcaSpec),
      note: dcaTemplateTotalNote({
        ...dcaSpec,
        entrySizeType: p.entry_size_type,
        entrySizeValue: p.entry_size_value,
        assetClass: p.asset_class,
      }) ?? undefined,
      // ★그 총액이 ⟪내 상한⟫ 을 넘는지는 복제를 누른 뒤에야 알았다★ 넘는 템플릿을
      // 복제하면 등록 폼이 회차를 깎거나(`StrategyForm.tsx:728`) 1차부터 넘으면
      // 등록을 거절한다(`:1145` `capBlocks`) — 그 사유를 누르기 **전에** 적는다.
      // 문장·셈은 등록 폼이 쓰는 그 한 벌(`dcaCapLimitNote`)이다.
      note2: dcaTemplateCapNote({
        ...dcaSpec,
        entrySizeType: p.entry_size_type,
        entrySizeValue: p.entry_size_value,
        assetClass: p.asset_class,
        capAmount: buyCapKrw,
      }) ?? undefined,
    })
  }
  if (p.split_buy_count != null && Number(p.split_buy_count) > 1) {
    rows.push({ label: '분할매수', value: `${p.split_buy_count}회 · ${p.split_buy_interval_sec ?? 0}초 간격` })
  }
  if (p.split_sell_count != null && Number(p.split_sell_count) > 1) {
    rows.push({ label: '분할매도', value: `${p.split_sell_count}회 · ${p.split_sell_interval_sec ?? 0}초 간격` })
  }
  // ★반복매매 행이 「사용/사용안함」 두 글자뿐이었다★ 몇 바퀴인가(`recursive_max_cycles`)는
  // 게시본에 **실려 오고**(`marketplace.py` `STRATEGY_SETTING_FIELDS:79`) 복제하면 그 한도까지
  // 함께 등록되는데, 표에서는 「3바퀴에서 끝나는 전략」 과 「만료까지 무제한으로 도는 전략」 이
  // 한 글자도 다르지 않았다. 미리보기 고지는 [미리보기] 를 **눌러야** 뜨므로 누르지 않고
  // 복제하는 고객에게 그 수는 0곳이었다. 판정·문구는 폰과 같은 짝 모듈이 만든다.
  const rec = recursiveTemplateRowVerdict({ recursive: p.recursive, maxCycles: p.recursive_max_cycles })
  if (rec.value) rows.push({ label: '반복매매', value: rec.value, note: rec.note ?? undefined })
  // ★종가매수★ 값은 2026-09-26(`ccb05b233`)부터 게시본에 오는데 PC·폰 **둘 다** 이 행이
  // 없었다 — 종가매수만 켜진 전략은 위 «진입» 행만 보여 **진입 규칙이 빈 것처럼** 읽혔다.
  // 엔진은 종가매수 전략의 진입 조건·진입 가격을 한 번도 평가하지 않으므로, 행을 세우고
  // 그 사실을 note 로 붙인다(§178). 판정·문구는 폰과 같은 짝 모듈이 만든다.
  const buyClose = buyAtCloseRowVerdict({
    buyAtClose: p.buy_at_close,
    assetClass: p.asset_class,
    closeTimeKst: p.close_time_kst,
    entryLabel: p.entry_condition_type
      ? marketplaceEntryLabel(p.entry_condition_type, p.entry_value, p.asset_class)
      : null,
  })
  if (buyClose.value) rows.push({ label: '종가매수', value: buyClose.value, note: buyClose.note ?? undefined })
  // ★종가매도★ 여태 `'사용 (장 마감 시 청산)'` 고정 문구 한 줄이라 **NXT 20:00 에
  // 청산하는 전략과 KRX 15:20 에 청산하는 전략이 상세에서 한 글자도 다르지 않았다.**
  // 값(`close_time_kst`)은 `ccb05b233` 부터 오고 있었다 — 읽는 자리만 없었다.
  // 판정·문구는 폰과 같은 짝 모듈이 만든다(갈리면 두 기기가 다른 시각을 말한다).
  const sellClose = sellAtCloseRowVerdict({
    sellAtClose: p.sell_at_close,
    assetClass: p.asset_class,
    closeTimeKst: p.close_time_kst,
    // ★마감 청산도 이 값을 탄다★ 끈 전략은 마감에 지정가로 나간다 — 넘기지 않으면
    // 이 행은 「시장가 청산」 이라 적고 바로 아래 «청산 주문» 행은 「지정가」 라 적는다.
    useMarketExit: p.use_market_exit,
  })
  if (sellClose.value) rows.push({ label: '종가매도', value: sellClose.value, note: sellClose.note ?? undefined })
  // ★청산 주문★ 위의 익절·손절·절반매도·자동보유선·종가매도 행은 전부 ⟪몇 %·몇 시에
  // 파는가⟫ 만 적고 ⟪어떻게 파는가⟫ 는 한 글자도 없었다 — `use_market_exit` grep 이
  // 이 파일에서 ★0건★ 이었다. 그 값은 게시본에 실려 오고(`marketplace.py`
  // `STRATEGY_SETTING_FIELDS:73`) 복제하면 함께 등록되는데, 지정가 청산은 그 시점
  // 조회가에 걸리므로 ★안 채워질 수 있다★(`scheduled_strategy_engine.py:2582`) ⇒
  // 같은 「+2% 익절」 이라도 둘은 다른 전략이다. 판정·문구는 폰과 같은 짝 모듈이 만든다.
  const mktExit = marketExitRowVerdict({ useMarketExit: p.use_market_exit })
  if (mktExit.value) rows.push({ label: '청산 주문', value: mktExit.value, note: mktExit.note ?? undefined })
  return rows
}

export default function TemplateDetailModal({ templateId, onClose, onChanged }: TemplateDetailModalProps) {
  const open = templateId != null

  // ★새 서버 조회 0회★ localStorage 영속 스토어의 한 칸만 고른다(선택자 하나 —
  //   다른 환경설정 값이 바뀌어도 이 모달은 다시 그리지 않는다).
  const perStockBuyLimit = useEnvSettingsStore((st) => st.settings.perStockBuyLimit)

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [detail, setDetail] = useState<MarketplaceTemplateDetailRated | null>(null)

  const [cloning, setCloning] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)

  // C2 별점 — 입력 진행 상태 + 호버 미리보기
  const [rating, setRating] = useState(false)
  const [hoverStars, setHoverStars] = useState(0)

  // 백테스트 미리보기 — 조건식 템플릿엔 종목이 없어 종목코드 입력 후 실행
  const [btSymbol, setBtSymbol] = useState('')
  // ★국내 선물·옵션은 일봉 소스가 아예 없다★ 아래 `backtestAssetOf` 가 `futures` 로 접어
  // 보내면 엔진 기본 거래소가 binance 라 국내 코드는 캔들이 0개로 돌아오고, 모달은
  // '데이터 부족' 이라고만 말한다 — 고객은 종목 탓인 줄 알고 다른 월물로 다시 누른다.
  // 등록 폼(`StrategyForm`)·폰 마켓 상세와 **같은 판정·같은 문구**로 그 자리에서 멈춘다.
  // 복제·별점·상세 표시는 그대로다 — 등록도 운용도 정상으로 되는 자산군이다.
  const previewBlockNote = backtestPreviewBlockNote(detail?.asset_class)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [previewReq, setPreviewReq] = useState<BacktestSimRequest | null>(null)

  const setPendingStrategyTemplate = useAppStore((s) => s.setPendingStrategyTemplate)
  const setShowStrategyModal = useAppStore((s) => s.setShowStrategyModal)
  // 복제 토스트가 «1회 투입금을 못 넣었다» 를 말하려면 **폼과 같은 계좌**를 봐야 한다.
  // 폼은 활성 인스턴스로 투입 단위를 정한다(`StrategyForm.tsx:115~124`) — 그 유도를 그대로 쓴다.
  const instances = useAppStore((s) => s.instances)
  const activeInstanceId = useAppStore((s) => s.activeInstanceId)
  // ★한 벌로 둔다★ 복제 토스트와 [📊 과거 성과 미리보기] 가 **같은 계좌**를 봐야 한다 —
  // 유도는 `StrategyForm.tsx:135` 와 글자 그대로 같게 둔다(활성 → 없으면 첫 계좌).
  const activeInst = useMemo(
    () => instances.find((i) => i.id === activeInstanceId) ?? instances[0],
    [instances, activeInstanceId],
  )

  useEffect(() => {
    if (templateId == null) {
      setDetail(null)
      setError('')
      setConfirmDelete(false)
      setPreviewOpen(false)
      setPreviewReq(null)
      setHoverStars(0)
      return
    }
    let cancelled = false
    setLoading(true)
    setError('')
    setDetail(null)
    getMarketplaceTemplateRated(templateId)
      .then((d) => {
        if (cancelled) return
        setDetail(d)
        const sp = d.template_type === 'strategy' ? (d.payload as MarketplaceStrategyPayload | null) : null
        setBtSymbol(sp?.symbol ?? '')
      })
      // 사유만 남긴다 — 바로 위 제목이 '템플릿을 불러오지 못했습니다' 라고 이미 말한다.
      // 내부 API 경로·JSON 껍데기는 고객이 읽을 말이 아니다(조각 ㋕ᵇ).
      .catch((e) => { if (!cancelled) setError(apiErrorText(e, '잠시 후 다시 시도해주세요')) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [templateId])

  if (!open) return null

  const isCondition = detail?.template_type === 'condition'
  const condPayload = isCondition ? (detail?.payload as MarketplaceConditionPayload | null) : null
  const stratPayload = !isCondition ? (detail?.payload as MarketplaceStrategyPayload | null) : null
  const notice = detail?.notice || detail?.disclaimer || DEFAULT_MARKET_NOTICE

  // ── 복제 ─────────────────────────────────────────────────────────────────
  const handleClone = async () => {
    if (!detail) return
    if (!getAuthToken()) { toastError('로그인이 필요합니다'); return }
    setCloning(true)
    try {
      const r = await cloneMarketplaceTemplate(detail.id)
      // ★상세를 안 읽고 바로 누른 사람에게 한 번 더★ 복제하면 이 모달은 닫힌다
      // (`onClose()`) — 위 전문을 못 본 채로 폼·조건검색 탭으로 넘어간다.
      const noOrderShort = marketplaceLiveOrderBlockedShort(detail.asset_class)
      if (r.kind === 'condition') {
        toastSuccess(
          `내 조건식에 추가됨 — 조건검색 탭에서 확인하세요${noOrderShort ? ` · ${noOrderShort}` : ''}`,
        )
        onChanged?.()
        onClose()
      } else if (r.payload) {
        // strategy — 설정만 수신. 전역 pendingStrategyTemplate 에 넣고 전략 폼을 연다.
        // 등록은 사용자가 폼에서 값 확인 후 직접 [등록](사전동의 경로 동일).
        setPendingStrategyTemplate(r.payload)
        setShowStrategyModal(true)
        // 정직: 폼이 못 받는 설정(트레일링)은 '적용했다'고 뭉뚱그리지 않는다(§178)
        const trailLost = trailingTemplateCloneShort({
          armPct: r.payload.trailing_arm_pct, distancePct: r.payload.trailing_distance_pct,
        })
        // 1회 투입금도 못 들어갈 수 있다(단위가 계좌와 다르거나 잔고 비율이거나).
        // 폼 안 사유는 220~260px 주문열에서 3~4줄로 접힌다 — 여기서도 말한다.
        const inst = activeInst
        const ac: AssetClass = inst ? (inst.assetClass ?? brokerAssetClass(inst.brokerType)) : 'stock'
        const sizeLost = marketplaceSizePrefillShort({
          templateSizeType: r.payload.entry_size_type,
          templateAssetClass: r.payload.asset_class,
          templateSizeValue: r.payload.entry_size_value,
          formSizeType: sizeTypeForAsset(ac),
          formAssetClass: ac,
        })
        // 종가 청산 마감 시각도 폼이 못 받는다 — 토글만 옮겨 가고 시각은 15:20 으로
        // 등록된다(`closeTimeClone.ts`). 상세를 안 읽고 바로 누른 사람에게도 말한다.
        const closeLost = closeTimeTemplateCloneShort({
          sellAtClose: r.payload.sell_at_close,
          buyAtClose: r.payload.buy_at_close,
          closeTimeKst: r.payload.close_time_kst,
        })
        // ★청산 주문(`use_market_exit`) — 2026-10-14 부터 폼이 복제한 값을 지킨다★
        //   종전에는 폼이 `true` 를 못박아 ⟪지정가 청산⟫ 템플릿이 **시장가 전략**으로
        //   등록됐다. 이제 그대로 등록되는데 **그 폼에는 청산 주문 칸이 없다** —
        //   상세를 안 읽고 바로 누른 사람에게도 복제한 그 순간 말한다(§178).
        //   판정·글자는 폼과 **같은 벌**(`marketExitClone.ts`)이고, 시장가 템플릿과
        //   칸 없는 옛 게시본에서는 `null` 이라 토스트가 어제와 한 글자도 같다.
        const mktExitShort = marketExitTemplateCloneShort({ useMarketExit: r.payload.use_market_exit })
        const lost = [trailLost, closeLost, sizeLost, mktExitShort].filter(Boolean)
        // `lost`(폼이 못 받은 설정)와 섞지 않는다 — 이건 자산군의 성질이지 옮기다 빠진 값이 아니다.
        // ★활성 계좌가 «죽은» 계좌면 「직접 등록하세요」가 거짓이 된다 (2026-09-10 · BACKLOG ㋐-3′ᵃ¹ᵖ¹ˢ¹ᶜ)★
        //   복제는 설정을 담아 `StrategyForm` 을 여는데, 그 폼은 이제 같은 판정으로
        //   [등록] 을 잠근다(`strategySubmitGate` ③). 여기서 「등록하세요」라고 보내 놓고
        //   폼에서 막으면 고객은 값을 다 채운 뒤에야 안다 — **복제한 그 순간** 말한다(§178).
        //   ★복제 자체는 막지 않는다★ 설정을 받는 것은 계좌와 무관하고, 다른 계좌를
        //   고르면 그대로 등록된다 — 사실보다 넓게 막지 않는다.
        const dead = deadInstanceNotice(inst)
        const base = dead
          ? `전략 폼에 설정을 적용했습니다 — ${dead.mark} 활성 계좌로는 주문이 나가지 않아 등록은 막혀 있습니다`
            + `${lost.length ? ` · ${lost.join(' · ')}` : ''}`
            + ' · 탭줄에서 다른 계좌를 고르세요'
          : lost.length
            ? `전략 폼에 설정을 적용했습니다 — ${lost.join(' · ')}`
            : '전략 폼에 설정을 적용했습니다 — 값을 확인한 뒤 직접 등록하세요'
        toastSuccess(noOrderShort ? `${base} · ${noOrderShort}` : base)
        onChanged?.()
        onClose()
      } else {
        // 정직: 성공 위장하지 않는다
        toastError('복제 응답에 전략 설정이 없습니다 — 잠시 후 다시 시도해주세요')
      }
    } catch (e) {
      // '복제 실패: ' 는 무엇이 실패했는지 말하고 있어 그대로 둔다(㋕ᵃ 와 같은 판단).
      toastError(`복제 실패: ${apiErrorText(e, '잠시 후 다시 시도해주세요')}`)
    } finally {
      setCloning(false)
    }
  }

  // ── 공유 해제 (내 템플릿) ─────────────────────────────────────────────────
  const handleUnshare = async () => {
    if (!detail) return
    setDeleting(true)
    try {
      await deleteMarketplaceTemplate(detail.id)
      toastSuccess(`공유 해제됨 — ${detail.title}`)
      onChanged?.()
      onClose()
    } catch (e) {
      toastError(`공유 해제 실패: ${apiErrorText(e, '잠시 후 다시 시도해주세요')}`)
    } finally {
      setDeleting(false)
    }
  }

  // ── 별점 (C2) — 성공 시 응답의 서버 확정값(avg/count/my_stars)으로 즉시 갱신 ──
  const handleRate = async (stars: number) => {
    if (!detail || detail.is_mine || rating) return
    if (!getAuthToken()) { toastError('로그인이 필요합니다'); return }
    setRating(true)
    try {
      const r = await rateMarketplaceTemplate(detail.id, stars)
      setDetail((d) => (
        d ? { ...d, avg_rating: r.avg_rating, rating_count: r.rating_count, my_stars: r.my_stars } : d
      ))
      toastSuccess(`별점 ${stars}점이 반영되었습니다`)
      onChanged?.()   // 목록 카드의 평점 표시도 갱신
    } catch (e) {
      toastError(`별점 등록 실패: ${apiErrorText(e, '잠시 후 다시 시도해주세요')}`)
    } finally {
      setRating(false)
    }
  }

  // ── 백테스트 미리보기 ─────────────────────────────────────────────────────
  const handlePreview = () => {
    if (!detail) return
    if (!getAuthToken()) { toastError('로그인이 필요합니다'); return }
    // 버튼 아래 붉은 상자와 **같은 값**을 본다 — 갈라지면 화면은 막았는데 눌리는 일이 난다.
    if (previewBlockNote) { toastError(previewBlockNote); return }
    const sym = btSymbol.trim()
    if (!sym) { toastError('백테스트할 종목코드를 입력해주세요 (예: 005930 / KRW-BTC)'); return }

    let rule: BacktestSimRequest['rule']
    if (isCondition) {
      const rules = Array.isArray(condPayload?.rules) ? condPayload!.rules : []
      if (rules.length === 0) { toastError('백테스트할 조건 규칙이 없습니다'); return }
      rule = {
        // 조건식은 파는 규칙이 없다 — 미리보기 청산 가정을 ★명시해★ 보낸다(백엔드 기본값과
        // 같은 값이지만, 기본값에 기대면 화면 문구와 실제로 돌아간 규칙이 갈라질 수 있다).
        type: 'condition',
        rules: rules.map((r) => ({ indicator: r.indicator, op: r.op, value: r.value, params: r.params })),
        target_profit_pct: CONDITION_SIM_EXIT.takeProfitPct,
        stop_loss_pct: CONDITION_SIM_EXIT.stopLossPct,
      }
    } else {
      const p = stratPayload ?? {}
      const tiers = Number(p.dca_max_tiers) || 1
      const drop = Number(p.dca_drop_pct) || 0
      const dca = tiers > 1 && drop > 0
        ? {
            max_tiers: Math.max(1, Math.min(10, tiers)),
            drop_pct: Math.max(0, Math.min(50, drop)),
            multiplier: Math.max(1, Math.min(10, Number(p.dca_multiplier) || 1)),
          }
        : undefined
      const et: BacktestSimEntryType = BACKTEST_SIM_ENTRY_TYPES.includes(String(p.entry_condition_type))
        ? (p.entry_condition_type as BacktestSimEntryType)
        : 'market'   // 엔진 미지원 진입(finq_condition 등)은 시장가로 근사 — 참고 통계
      // 보유선은 엔진에서 손절선을 **대체**한다 — 안 실어 보내면 보유선 -5% 짜리
      // 템플릿의 성과가 손절 -1.5% 로 돌아간다(다른 전략의 숫자다). 등록 폼
      // 미리보기는 이미 싣고 있었다. 범위를 벗어난 값은 0 이라 안 실린다.
      const hl = templateSimHoldLinePct(p)
      rule = {
        type: 'strategy',
        entry: et === 'market' ? { type: 'market' } : { type: et, value: Number(p.entry_value) || 0 },
        target_profit_pct: Math.abs(Number(p.take_profit_pct)) || 2,
        stop_loss_pct: Math.abs(Number(p.stop_loss_pct)) || 1.5,
        ...(hl > 0 ? { hold_line_pct: hl } : {}),
        dca,
      }
    }

    // ★어느 거래소 캔들로 돌릴지를 «적어» 보낸다 (2026-09-11)★ 비워 보내면 백엔드가
    // upbit 으로 둔다(`_fetch_crypto`: `ex = (exchange or "upbit")`). 등록 폼 미리보기는
    // 이미 싣는데(`StrategyForm`) 여기만 안 실어서, **같은 종목·같은 계좌인데 전략마켓에서
    // 누르면 다른 거래소 숫자**가 나왔다. 빗썸에만 있는 197종(APE·ACE·AR …)은 아예
    // 0봉 → 「종목코드 오타·상장폐지」라는 거짓 사유로 돌아왔다(§178).
    // 근거·실측은 `lib/backtestExchange.ts` 머리주석.
    const btAsset = backtestAssetOf(detail.asset_class, sym)
    const btExchange = backtestExchange(btAsset, activeInst?.brokerType)
    setPreviewReq({
      symbol: sym,
      asset_class: btAsset,
      interval: '1d',
      ...(btExchange ? { exchange: btExchange } : {}),
      rule,
    })
    setPreviewOpen(true)
  }

  const rows = stratPayload ? strategyRows(stratPayload, Number(perStockBuyLimit) || 0) : []
  // 미리보기가 템플릿과 다르게 돌린 부분(§178) — 근사가 없으면 빈 배열이라 아무것도 안 뜬다
  const approxNotes = templateSimApproxNotes(stratPayload, detail?.template_type)
  const myStars = Number(detail?.my_stars ?? 0) || 0

  return (
    <div className="fixed inset-0 z-[55] flex items-center justify-center bg-black/75 backdrop-blur-sm" onClick={onClose}>
      <div
        className="bg-navy-900 border border-navy-700 rounded-2xl w-[40rem] max-w-[94vw] max-h-[88vh] flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* ── 헤더 ── */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-navy-700 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              {/* ★㋿⁵² — 8px 고정 클래스 → `text-[0.5rem]`(8/16). 큰글씨(115/130/145%)에서 안 커지던 것★
                  (★주석에 원래 클래스명을 그대로 적지 않는다★ Tailwind 는 주석도 스캔해서
                   후보를 뽑는다 — 적으면 이제 아무도 안 쓰는 `font-size:8px` 규칙이 빌드 CSS 에
                   그대로 살아남는다. 이 회차가 실제로 그렇게 만들었다가 되돌렸다.)
                  이 배지가 「지금 보는 게 조건식인가 전략인가」를 말하는 유일한 글자다(제목은
                  사용자가 지은 자유 문구라 종류를 말하지 않는다). 그런데 목록 카드의 **같은 배지**
                  (MarketplacePanel.tsx:278 — 같은 TYPE_LABEL·같은 `px-1 rounded-sm border … shrink-0`)는
                  이미 `text-[0.5rem]` 이라, 큰글씨를 켠 고객이 목록에서 상세를 열면 같은 배지가
                  되레 **작아져 보였다.** 새 유틸도 아니다 — 빌드 CSS 에 `font-size:.5rem` 이 이미 있다.
                  ★실측(`_measure_typebadge.cjs`, Electron 오프스크린 + 빌드된 실제 CSS, 128케이스,
                    SANITY `fontOk` 128/128)★ 쟁점은 배지가 아니라 옆 `<h2 line-clamp-2>` 다 —
                  배지는 `shrink-0` 이라 안 줄고, 넓어진 만큼 제목 칸이 좁아져 두 줄 clamp 로
                  잘리는 글자가 느는지가 벌이었다. 창폭 1280(electron/main:325 minWidth = 최악)·1920
                  × 배율 4종 × px/rem × 배지 2종(`조건식`·`전략`) × 제목 4종.
                  · 상자는 `w-[40rem]` 이라 배율을 따라 커진다(640/736/832/928px). `max-w-[94vw]` 는
                    1280 에서 1203px 라 **한 번도 물지 않았다** — 1280 과 1920 결과가 전부 같다.
                  · 제목 칸은 배지가 rem 이 되면서 145% 에서 778.6 → 769.3px(−9.3px)로 좁아진다.
                  · 그래도 **잘리는 글자는 0**이다. 공유 입력칸 상한 80자
                    (ShareTemplateModal.tsx:310 `maxLength={80}`)가 4배율 전부 두 줄에 들어간다.
                  ★손해를 숨기지 않는다(§178)★ 상한을 넘겨 재 보면 두 줄 수용량이 130·145% 에서
                  `조건식` 배지일 때 **87자 → 86자로 한 글자 준다.** 그래도 80자 상한보다 6자 위라
                  실제 제목은 어느 배율에서도 안 잘린다. 100% 는 px 와 소수점까지 동일 = 0픽셀 변화. */}
              {detail && (
                <span className={`px-1 rounded-sm border text-[0.5rem] font-bold shrink-0 ${
                  isCondition
                    ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                    : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                }`}>
                  {TYPE_LABEL[detail.template_type] ?? detail.template_type}
                </span>
              )}
              {/* ★제목을 한 줄로 잘라 덮지 않는다★ 공유 입력칸은 `maxLength={80}`
                  (ShareTemplateModal.tsx:238) 이라 80자까지 들어오는데, 이 헤더는 상자만
                  px 고정이라 배율을 올리면 제목 칸이 되레 줄었다(100% 529.3px → 145% 490.6px:
                  `px-5`·[✕] `w-8 h-8` 는 rem 이라 같이 커진다). 실측 — 한글 40자 제목이
                  100% 28px → 145% 316px 잘렸고, 상한 80자는 145% 에서 757px(제목의 61%)이
                  사라졌다. 그런데 여기엔 `title` 도 없어서 **잘린 이름을 읽을 방법이 아예 없었다.**
                  MarketplacePanel.tsx:283 이 같은 이유로 이미 쓰는 한 벌(두 줄 clamp + title)을
                  그대로 쓴다(새 어휘 0개). 폭은 `w-[40rem]`(640/16) 로 배율을 따라가게 한다. */}
              <h2 className="text-base font-bold text-bright line-clamp-2" title={detail?.title || undefined}>{detail?.title ?? '템플릿 상세'}</h2>
            </div>
            <p className="text-xxs text-slate-400 mt-0.5 truncate">
              {detail
                ? `${marketAssetLabel(detail.asset_class)} · 👤 ${detail.owner_name || '익명'} · 📥 복제 ${detail.clone_count} · ${detail.created_at ? String(detail.created_at).slice(0, 10) : ''}`
                : '설정 공유 템플릿 미리보기 (투자자문·추천 아님)'}
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-bright hover:bg-navy-700 w-8 h-8 flex items-center justify-center rounded-lg transition-colors shrink-0"
            aria-label="닫기"
          >
            ✕
          </button>
        </div>

        {/* ── 본문 ── */}
        <div className="flex-1 overflow-auto p-5 space-y-3">
          {loading && (
            <div className="space-y-2 animate-pulse py-4">
              <div className="h-3.5 w-2/3 bg-navy-700 rounded" />
              <div className="h-3 w-full bg-navy-800 rounded" />
              <div className="h-3 w-5/6 bg-navy-800 rounded" />
              <div className="h-3 w-4/6 bg-navy-800 rounded" />
            </div>
          )}

          {!loading && error && (
            <div className="flex flex-col items-center justify-center py-10 gap-2 text-center">
              <div className="text-2xl">⚠️</div>
              <div className="text-sm font-semibold text-loss">템플릿을 불러오지 못했습니다</div>
              <div className="text-xxs text-slate-500 max-w-[80%] break-words">{error}</div>
            </div>
          )}

          {!loading && !error && detail && (
            <>
              {/* ★복제 버튼보다 먼저 읽힌다★ 국내 선물·옵션 템플릿은 복제도 등록도 실제로
                  되지만 주문이 증권사로 나가지 않는다(`_LIVE_ORDER_ENABLED=False`).
                  종전에는 이 상세에 그 말이 0곳이었고, 고객이 처음 보는 것은 복제한 뒤
                  등록 폼(`paperMode` 의 `no-order`)이나 등록을 끝낸 뒤 예약매매 목록이었다.
                  ★버튼은 막지 않는다★ 막히는 것은 주문 전송 하나뿐이라 되는 일까지 못 하게
                  하지 않는다(§178). 판정·문구는 한 벌(`lib/liveOrderBlockedNotice`)이다. */}
              {marketplaceLiveOrderBlockedNotice(detail.asset_class) && (
                <div className="rounded-lg border border-amber-500/40 bg-amber-950/25 px-3 py-2 text-[0.6875rem] leading-relaxed text-amber-200">
                  <span className="font-bold">{LIVE_ORDER_BLOCKED_MARK} 주문 미전송</span>
                  <span className="ml-1.5">{marketplaceLiveOrderBlockedNotice(detail.asset_class)!.text}</span>
                </div>
              )}

              {/* 설명 */}
              {detail.description && (
                <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-wrap">{detail.description}</p>
              )}

              {/* payload 렌더 */}
              {isCondition ? (
                <div>
                  <div className="text-xxs text-slate-400 font-semibold mb-1.5">
                    조건 규칙 ({conditionRuleAllLabel()}){condPayload?.universe ? ` · 대상: ${marketAssetLabel(condPayload.universe)}` : ''}
                  </div>
                  {condPayload && Array.isArray(condPayload.rules) && condPayload.rules.length > 0 ? (
                    <div className="rounded-lg border border-navy-700 overflow-hidden">
                      {condPayload.rules.map((r, i) => (
                        <div
                          key={i}
                          className={`px-3 py-1.5 flex items-center gap-2 text-xxs font-mono text-slate-300 ${i > 0 ? 'border-t border-navy-800' : ''}`}
                        >
                          {i > 0 && <span className="text-[0.5625rem] font-bold text-alpha-400 font-sans shrink-0">{conditionRuleJoinLabel()}</span>}
                          <span>{ruleSummary({ indicator: r.indicator, op: r.op, value: r.value, params: r.params ?? {} })}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="bg-navy-800 border border-navy-700 rounded-lg px-3 py-3 text-center text-xxs text-slate-500">
                      규칙 정보를 표시할 수 없습니다 (payload 없음).
                    </div>
                  )}
                </div>
              ) : (
                <div>
                  <div className="text-xxs text-slate-400 font-semibold mb-1.5">전략 설정 요약 (시스템 트레이딩 파라미터)</div>
                  {rows.length > 0 ? (
                    <div className="rounded-lg border border-navy-700 overflow-hidden">
                      {rows.map((r, i) => (
                        <div key={i} className={`px-3 py-1.5 text-xxs ${i > 0 ? 'border-t border-navy-800' : ''}`}>
                          <div className="flex items-center">
                            <span className="w-24 shrink-0 text-slate-500">{r.label}</span>
                            <span className="text-slate-200 font-mono">{r.value}</span>
                          </div>
                          {r.note && (
                            <div className="mt-1 ml-24 text-amber-300/90 leading-relaxed">⚠ {r.note}</div>
                          )}
                          {r.note2 && (
                            <div className="mt-1 ml-24 text-amber-300/90 leading-relaxed">⚠ {r.note2}</div>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="bg-navy-800 border border-navy-700 rounded-lg px-3 py-3 text-center text-xxs text-slate-500">
                      설정 정보를 표시할 수 없습니다 (payload 없음).
                    </div>
                  )}
                </div>
              )}

              {/* ── 별점 (C2) — 본인 템플릿은 입력 비활성 + 안내 ── */}
              <div className="rounded-lg border border-navy-700 bg-navy-900/60 p-2.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xxs text-slate-400 font-semibold">템플릿 별점</div>
                  <div className="text-xxs text-slate-400">
                    {detail.avg_rating != null ? (
                      <>
                        <span className="text-amber-300 font-bold">★ {Number(detail.avg_rating).toFixed(1)}</span>
                        {' '}· {detail.rating_count ?? 0}건
                      </>
                    ) : (
                      '아직 평가가 없습니다'
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1" onMouseLeave={() => setHoverStars(0)}>
                  {[1, 2, 3, 4, 5].map((n) => {
                    const active = n <= (hoverStars || myStars)
                    return (
                      <button
                        key={n}
                        type="button"
                        disabled={detail.is_mine || rating}
                        onClick={() => handleRate(n)}
                        onMouseEnter={() => setHoverStars(n)}
                        className={`text-lg leading-none transition-colors disabled:cursor-not-allowed ${
                          detail.is_mine
                            ? 'text-navy-600 opacity-60'
                            : active ? 'text-amber-300' : 'text-navy-500 hover:text-amber-200'
                        }`}
                        title={detail.is_mine ? '본인 템플릿에는 별점을 남길 수 없습니다' : `${n}점 주기`}
                        aria-label={`${n}점`}
                      >
                        ★
                      </button>
                    )
                  })}
                  {rating && <span className="text-[0.5625rem] text-slate-500 ml-1">반영 중...</span>}
                </div>
                <p className="text-[0.5625rem] text-slate-500 leading-tight">
                  {detail.is_mine
                    ? '본인이 공유한 템플릿에는 별점을 남길 수 없습니다.'
                    : myStars > 0
                      ? `내 평가: ★ ${myStars} — 별을 다시 클릭하면 변경됩니다.`
                      : '별을 클릭해 평가를 남겨보세요 (1~5점).'}
                </p>
              </div>

              {/* 백테스트 미리보기 — 기존 BacktestPreviewModal 재사용 */}
              <div className="rounded-lg border border-navy-700 bg-navy-900/60 p-2.5 space-y-1.5">
                <div className="text-xxs text-slate-400 font-semibold">과거 성과 미리보기 (읽기 전용 — 등록 아님)</div>
                <div className="flex items-center gap-1.5">
                  <input
                    value={btSymbol}
                    onChange={(e) => setBtSymbol(e.target.value)}
                    placeholder={isCondition ? '종목코드 입력 (예: 005930 / KRW-BTC)' : '종목코드'}
                    disabled={!!previewBlockNote}
                    className="flex-1 min-w-0 bg-navy-800 border border-navy-600 rounded px-2 py-1 text-xxs font-mono text-slate-200 placeholder:text-slate-600 disabled:opacity-40 disabled:cursor-not-allowed"
                  />
                  <button
                    type="button"
                    onClick={handlePreview}
                    disabled={!!previewBlockNote}
                    className="shrink-0 px-3 py-1 rounded border border-alpha-500/50 text-alpha-200 hover:bg-alpha-900/40 text-xxs font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed disabled:border-navy-600 disabled:hover:bg-transparent"
                  >
                    📊 과거 성과 미리보기
                  </button>
                </div>
                {/* 누르기 전에 읽게 한다 — 눌러 본 뒤 '데이터 부족' 을 보면 종목 탓으로 읽는다 */}
                {previewBlockNote ? (
                  <div className="rounded border border-rose-500/40 bg-rose-950/30 px-2 py-1.5 text-[0.625rem] leading-snug text-rose-200">
                    {previewBlockNote}
                  </div>
                ) : null}
                <p className="text-[0.5625rem] text-slate-500 leading-tight">
                  과거 실데이터 캔들로만 계산한 참고 통계이며 미래 수익을 보장하지 않습니다.
                  {isCondition ? ' 조건식 템플릿은 종목을 지정해야 계산할 수 있습니다.' : ''}
                </p>
              </div>
            </>
          )}
        </div>

        {/* ── 고지 + 액션 ── */}
        <div className="px-5 py-3 border-t border-navy-700 shrink-0 space-y-2.5">
          <p className="text-[0.625rem] text-slate-500 leading-relaxed">⚠️ {notice}</p>
          <div className="flex items-center justify-between gap-2">
            {/* 내 템플릿이면 공유 해제 (2단계 확인) */}
            <div className="flex items-center gap-1.5">
              {detail?.is_mine && (
                confirmDelete ? (
                  <>
                    <button
                      type="button"
                      disabled={deleting}
                      onClick={handleUnshare}
                      className="px-3 py-2 rounded-lg bg-loss/20 border border-loss/40 text-loss text-xs font-semibold hover:bg-loss/30 disabled:opacity-50 transition-colors"
                    >
                      {deleting ? '해제 중...' : '해제 확인'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="px-3 py-2 rounded-lg bg-navy-800 border border-navy-600 text-slate-400 text-xs hover:text-slate-200 transition-colors"
                    >
                      취소
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="px-3 py-2 rounded-lg bg-navy-800 border border-navy-600 text-slate-400 text-xs hover:text-loss hover:border-loss/40 transition-colors"
                  >
                    공유 해제
                  </button>
                )
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 bg-navy-800 hover:bg-navy-700 border border-navy-600 text-slate-300 text-xs rounded-lg transition-colors"
              >
                닫기
              </button>
              <button
                type="button"
                disabled={!detail || cloning}
                onClick={handleClone}
                className="px-5 py-2 bg-alpha-500 hover:bg-alpha-600 text-white text-xs font-bold rounded-lg transition-colors disabled:opacity-50"
                title={isCondition ? '내 조건식 목록으로 복제합니다' : '전략 폼에 설정을 적용합니다 (등록은 직접)'}
              >
                {cloning ? '복제 중...' : '📥 내 것으로 복제'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 백테스트 미리보기 모달 (z-[60] — 이 모달 위에 뜬다) */}
      <div onClick={(e) => e.stopPropagation()}>
        <BacktestPreviewModal
          open={previewOpen}
          request={previewReq}
          approxNotes={approxNotes}
          label={detail ? `${detail.title}${btSymbol.trim() ? ` · ${btSymbol.trim()}` : ''}` : undefined}
          onClose={() => setPreviewOpen(false)}
        />
      </div>
    </div>
  )
}

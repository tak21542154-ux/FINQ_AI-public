import { useEffect, useMemo, useRef, useState } from 'react'
import {
  fetchAIScan,
  createScheduled,
  emitStrategyRefresh,
  fetchMyLicense,
  fetchVenuesMeta,
  getAuthToken,
  type AIScanItem,
  type VenueHoursRowDto,
} from '../../api/backend'
import { useAppStore } from '../../store/useAppStore'
import { useEnvSettingsStore } from '../../store/useEnvSettingsStore'
import { useAccessibilityStore } from '../../store/useAccessibilityStore'
import { brokerAssetClass, type AssetClass } from '../../types'
import { CODE_TO_NAME } from '../../data/stocks'
import { consentSignature, getDailyConsent } from '../../lib/consent'
import { strategySubmitFailNote } from '../../lib/strategySubmitFail'
import { toastSuccess, toastError } from '../Toast'
import { setVisibleInterval } from '../../lib/visibleInterval'
import { aiPickStripFit, AI_PICK_BASE_REM_PX } from '../../lib/aiPickStripFit'
import { aiPickLimitCap } from '../../lib/aiPickLimitCap'
import { aiPickSignalLabel } from '../../lib/aiPickSignalLabel'
import { aiModeHalt } from '../../lib/aiModeHalt'
import { aiScanLoadView } from '../../lib/aiScanLoadState'
import { sizeUnitText } from '../../lib/sizeUnitText'
import { DCA_CAP_PREFILL_NOTE, dcaCapPrefillApplies } from '../../lib/dcaPreviewText'
import { registerTargetAccountLabel, registerTargetView } from '../../lib/registerTargetView'
import {
  SCHEDULED_VENUE_DEFAULT,
  scheduledVenueChoiceLabel,
  scheduledVenueFormChoices,
  scheduledVenueFormValue,
  scheduledVenueTodayNote,
  type ScheduledVenueFormChoice,
} from '../../lib/scheduledVenue'
import { nxtVenueNote } from '../../lib/nxtVenueNote'
import { nxtVenueLabel } from '../../lib/nxtVenueLabel'
import { deadInstanceNotice } from '../../lib/deadInstanceNotice'
import { deadInstanceRegisterBlock } from '../../lib/deadInstanceRegisterBlock'
import { strategySubmitGate } from '../../lib/strategySubmitGate'
import { envSentHalfSellPct } from '../../lib/envHalfSellEntry'
import { envSentRecursive, envSentRecursiveMaxCycles } from '../../lib/envRecursiveEntry'
import { aiPickExitPlan, aiPickOrderPlan } from '../../lib/aiPickOrderPlan'
import { envHalfSellRegisterNote } from '../../lib/envHalfSellNote'
import { dcaTierAmounts } from '../../lib/dcaPreview'
import { strategyDailyOrderLimitNote, strategyOrderLimitNote } from '../../lib/strategyOrderLimitNote'
import { strategyDepositNote } from '../../lib/strategyDepositNote'

// 셀렉트 한 벌 — 등록 폼(`StrategyForm.tsx` `selCls`)과 같은 꼴로 둔다.
const SEL_CLS =
  'min-w-0 bg-navy-800 border border-navy-600 rounded-md px-2 py-1 text-xs text-slate-100 focus:outline-none focus:border-alpha-500'

const REFRESH_MS = 60_000  // 1분마다 갱신 (백엔드도 60초 캐시)

// ✅ 정직 원칙(§178) 게이트 — 실데이터 신호 엔진 연동 완료.
// 백엔드 GET /api/ai/scan 이 업비트 공개 REST + FinanceDataReader 실데이터로
// RSI/이동평균/거래량/모멘텀 기반 '기술적 신호 후보'를 산출한다(난수 아님, READ-ONLY).
const SIGNAL_ENGINE_READY: boolean = true

// 자산군별 사이즈 단위 (백엔드 정합: stock/crypto=krw, us_stock/spot/futures=usdt, 파생=shares)
function sizeTypeFor(ac: AssetClass): 'krw' | 'usdt' | 'shares' {
  if (ac === 'kr_futures' || ac === 'kr_options') return 'shares'
  return (ac === 'stock' || ac === 'crypto') ? 'krw' : 'usdt'
}

export default function AIRecommendations() {
  const [items, setItems] = useState<AIScanItem[]>([])
  const [loading, setLoading] = useState(true)
  const [updatedAt, setUpdatedAt] = useState<string>('')
  // 간편 등록 확인 팝오버 대상 (null = 닫힘)
  const [confirmItem, setConfirmItem] = useState<AIScanItem | null>(null)
  const [submitting, setSubmitting] = useState(false)
  /* 이 전략이 **몇 시까지 조건을 보고 주문을 낼지**(국내주식만). 등록 폼
     (`StrategyForm.tsx`)과 **같은 표**에서 고른다 — 시간표를 여기서 다시 적지 않는다.
     기본값 `auto` 는 이 화면이 여태 이 필드를 안 보내서 백엔드가 넣던 값이라,
     안 건드린 고객의 등록은 한 글자도 달라지지 않는다. */
  const [venue, setVenue] = useState<ScheduledVenueFormChoice>(SCHEDULED_VENUE_DEFAULT)
  /* 서버가 준 넥스트레이드 회원 증권사 id 목록(`GET /api/venues`).
     ★`null` 은 「비회원」이 아니라 **아직 모른다**★ — 그동안은 한 글자도 안 그린다(§178).
     판정은 등록 폼·진행중 카드와 **같은** `nxtVenueNote` 한 벌이 한다. */
  const [nxtMembers, setNxtMembers] = useState<string[] | null>(null)
  /* 그 `null` 이 「아직 오는 중」과 「받기 실패」를 겹쳐 쥐고 있었다 — 실패한 회에도
     화면이 «오는 중»처럼 침묵했다. 재시도가 없으니 그 침묵은 팝오버가 닫힐 때까지다.
     등록 폼(`StrategyForm`)이 이미 가르는 그 칸을 여기에도 둔다. */
  const [nxtMembersFailed, setNxtMembersFailed] = useState(false)
  /* ★그 날만 다른 시간표를 ⟪서버에게⟫ 묻는다 — 셀렉트의 숫자는 평소 표다★
     아래 셀렉트가 적는 시간표 글자는
     `scheduledVenueChoiceLabel`, 곧 `lib/scheduledVenue` 의 `VENUE` 표 —
     **평소 표**다. 특례일(수능)에는 엔진이 보는 그 날 표와 갈린다. 판정·문장은
     `scheduledVenueTodayNote` 한 벌이 쥐고(등록 폼 `StrategyForm`·PC 전략 카드
     셋·폰 「🏛 거래소 정보」와 같은 함수·같은 문장) 조회는 이 팝오버가 이미 치던
     `GET /api/venues` **그 한 번**이다(`fetchVenuesMeta` — 새 라우트 0개). */
  const [venueRows, setVenueRows] = useState<VenueHoursRowDto[] | null>(null)
  /* 내 등급의 **종목당 주문 한도**(원) — `GET /api/account/license` 의
     `limits.order_limits.per_stock`. ★`null` 은 「무제한」이 아니라 **모른다**★
     (낡은 백엔드는 이 칸을 안 준다 · 조회가 실패했을 수도 있다) — 그 회에는
     한 글자도 안 그린다(§178). */
  const [perStockLimit, setPerStockLimit] = useState<number | null>(null)
  /* 엔진은 한도를 ★둘★ 로 센다 — 「일일 매수 한도」(`limits.order_limits.daily`)도
     같은 응답에서 함께 읽는다(조각 `ᵈʳᵛ-ᵈˡʸˡⁱᵐᶜᵘᵐ`). 엔진은 종목당을 통과한 주문을
     `used + amount > limits["daily"]` 로 ★한 번 더★ 막는다. 이 창은 1회 투입·차수·
     배수를 환경설정과 서버 제안으로 스스로 정해 등록하므로, 차수별로는 종목당을
     한 번도 안 넘으면서 같은 날 누계로는 일일 한도를 넘는 회가 바로 난다
     (체험판: 종목당 50만 · 일일 100만 — 두 배뿐이다). */
  const [dailyLimit, setDailyLimit] = useState<number | null>(null)
  /* ★오늘 이미 매수에 쓴 금액★ 도 같은 응답에서 함께 읽는다(조각 `ᵈˡʸˡⁱᵐᶜᵘᵐ` ㊀′).
     엔진이 일일 한도를 막을 때 세는 `used` 와 ★같은 함수★ 에서 온다
     (`services/daily_buy_usage.daily_buy_used_krw`). 이 칸이 없던 동안 이 창은
     늘 ⟪바닥⟫(「오늘 다른 주문이 0원이어도」) 에서만 말했고, 오늘 이미 80만원을
     쓴 체험판 고객에게 ★1차부터 막히는데 「3차부터」★ 라고 적었다.
     ★`null` 로 둔다★ 못 쟀거나 낡은 백엔드면 `null` 이고 그때는 종전 문장 그대로다 —
     0 으로 떨어뜨리면 ⟪재 보니 0원⟫ 이라는 거짓이 된다. */
  const [usedTodayKrw, setUsedTodayKrw] = useState<number | null>(null)
  /* ★이 패널은 1분마다 스캔을 다시 부르는 상시 화면이다★ 그래서 한도 조회를 화면이
     뜰 때 얹지 않고 **고객이 행의 [등록] 을 눌러 확인창을 연 뒤** 한 번만 한다
     (접수 시간대 회원 목록과 같은 규율). 저사양 PC 에 상시 조회를 더하지 않는다. */
  const licenseAskedRef = useRef(false)
  // 카드 줄이 실제로 쓸 수 있는 폭(px) — 0 이면 아직 못 쟀다(그때는 아무것도 감추지 않는다).
  const [rowPx, setRowPx] = useState(0)
  const [showAll, setShowAll] = useState(false)
  const rowRef = useRef<HTMLDivElement | null>(null)
  // 지금 root font-size(px). 큰 글씨 모드는 root 를 % 로 키우므로(`useAccessibilityStore`)
  // rem 으로 잡힌 카드 폭·간격이 함께 커진다 — 몇 장 들어가는지 세는 쪽도 같이 따라가야 한다.
  const fontScale = useAccessibilityStore((s) => s.fontScale)
  const remPx = (AI_PICK_BASE_REM_PX * fontScale) / 100
  // ★스캔 응답을 못 받은 것과 '후보 0건' 은 다른 사실이다★ 종전에는 둘 다
  //   「포착 후보가 아직 없습니다」 한 문장으로 접혔다(§178 — aiScanLoadState.ts 참고).
  const [scanFailed, setScanFailed] = useState(false)
  // 그 실패가 **무엇이었는가**. 서버가 사유를 보낸 회(503 「신호 스캐너 데이터 연결
  // 안 됨」 등)와 서버에 닿지도 못한 회는 고객이 할 일이 다르다 — 판정은
  // `aiScanFailHint` 한 벌이 한다(조각 `ᵈʳᵛ-h⁴ᵐ¹ᵇ`).
  const [scanFailErr, setScanFailErr] = useState<unknown>(null)
  const [retryTick, setRetryTick] = useState(0)
  // 한 번이라도 받았으면 갱신 실패로 목록을 비우지 않는다 — 낡았다고 말하고 그대로 둔다.
  const loadedOnceRef = useRef(false)

  const setSelectedStock = useAppStore((s) => s.setSelectedStock)
  const instances = useAppStore((s) => s.instances)
  // ★목록을 읽어 봤는지까지 봐야 «없다»·«미연결» 이라고 말할 수 있다★
  //   (조각 ㋿⁹⁷ — lib/registerTargetView.ts 머리주석. `RegisterConfirmModal` 과 같은 판정.)
  const instancesLoaded = useAppStore((s) => s.instancesLoaded)
  const activeInstanceId = useAppStore((s) => s.activeInstanceId)
  /* ★예수금 넷 — 「이 계좌로 이 전략이 다 안 들어간다」 를 [예] 전에 말하려고 읽는다★
     (조각 `ᵈʳᵛ-ᵃⁱᵖᵏᵈᵉᵖ`) 등록 폼(`StrategyForm.tsx:171`)이 보는 ★그 값 그대로★ 다 —
     브리지 `/balance` 가 이미 스토어에 채워 둔 값이라 ★새 조회 0회★ 다. 선택자로
     읽는 까닭도 같다(통째로 읽으면 호가 틱마다 이 스트립이 다시 그려진다). */
  const deposit = useAppStore((s) => s.deposit)
  const depositLoaded = useAppStore((s) => s.depositLoaded)
  const depositField = useAppStore((s) => s.depositField)
  const bridgeAccountNo = useAppStore((s) => s.bridgeAccountNo)
  const env = useEnvSettingsStore((s) => s.settings)   // 환경설정 = 등록 기본값
  /* ★환경설정 「AI 모드 = 정지」를 ⟪여기서⟫ 실제로 멈춘다 (조각 `ᵈʳᵛ-ᵉⁿᵛᵃⁱᵐᵒᵈᵉ`)★
     이 칸(`aiMode`)은 모달이 적어 저장하고 백엔드 모델에도 있는데 ★읽는 코드가 PC 전체에
     0건★ 이었다(2026-10-08 grep 실측) — 「정지」로 둔 고객에게도 스트립이 그대로 떴고
     1분 폴링이 계속 나갔다. 판정·문구는 `lib/aiModeHalt.ts` 한 벌이고 여기서는 그 결과만 쓴다.
     ★훅 위에서 부르지 않는다★ 순수 함수라 훅 개수에 영향이 없고, 아래 스캔 `useEffect` 의
     의존성으로도 써야 하므로 그 위에 둔다. */
  const halt = aiModeHalt(env.aiMode)

  const activeInst = useMemo(
    () => instances.find((i) => i.id === activeInstanceId) ?? instances[0],
    [instances, activeInstanceId],
  )

  useEffect(() => {
    if (!SIGNAL_ENGINE_READY) { setLoading(false); return }
    /* ★「정지」면 조회도 0회다★ 스트립만 감추고 1분 폴링을 그대로 두면 「정지」가 거짓이다.
       「포착」으로 되돌리면 이 effect 가 다시 돌아 바로 한 번 받는다(아래 `tick()`). */
    if (halt.halted) { setLoading(false); return }
    let cancelled = false

    const tick = async () => {
      let failErr: unknown = null
      const r = await fetchAIScan((e) => { failErr = e })
      if (cancelled) return
      // `fetchAIScan` 은 미연결·4xx/5xx·파싱실패를 전부 `null` 로 준다. 배열이 아니면
      // 스캔 결과를 받은 것이 아니다 — 그것을 '후보 0건' 으로 바꾸지 않는다.
      if (r && Array.isArray(r.items)) {
        setItems(r.items)
        setUpdatedAt(new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }))
        setScanFailed(false)
        setScanFailErr(null)
        loadedOnceRef.current = true
      } else {
        setScanFailed(true)
        // 사유가 없는 실패(2xx 인데 형식이 다른 회)는 `null` 그대로 둔다 — 지어내지 않는다.
        setScanFailErr(failErr)
      }
      setLoading(false)
    }
    setLoading(true)
    tick()
    // 저사양 PC 대응 — 창이 가려진 동안에는 폴링을 멈춘다
    const stop = setVisibleInterval(tick, REFRESH_MS)
    return () => { cancelled = true; stop() }
  }, [retryTick, halt.halted])

  // 종목 클릭 → 상세 구독. 주식만 차트 구독(코인 코드는 KRW-XXX 라 주식 구독 대상 아님).
  const handleSelect = (item: AIScanItem) => {
    if (item.asset !== 'stock') return
    const name = item.name || CODE_TO_NAME[item.code] || item.code
    setSelectedStock({ code: item.code, name, price: 0, change: 0, changeRate: 0, volume: 0 })
    window.dispatchEvent(new CustomEvent('alpha:request-subscribe', { detail: { code: item.code } }))
  }

  // 활성 인스턴스 자산군 — 명시 assetClass 우선, 없으면 브로커에서 추론.
  const assetClass: AssetClass = activeInst
    ? (activeInst.assetClass ?? brokerAssetClass(activeInst.brokerType))
    : 'stock'
  // ★원 금액을 환율 없이 옮기지 않는다★ `perStockBuyLimit` 은 useEnvSettingsStore.ts:23 이
  // '(원, 빈값=무제한)' 으로 못박은 **원화 금액**이다. 그런데 아래 `isCoinInstance` 는
  // `spot`·`futures`(글로벌 현물·선물 — USD 정산)까지 코인 인스턴스로 쳐서 코인 후보를
  // 그대로 띄운다. 그 계좌의 `sizeTypeFor` 는 'usdt' 라, 상한을 500,000(원)으로 둔 고객이
  // 여기서 [예]를 누르면 '1회 투입 500,000 USDT' 가 찍히고 그대로 등록됐다(기본값은 100).
  // 등록 폼·조건검색 확인창이 이미 쓰는 한 벌을 그대로 쓴다(StrategyForm.tsx:130·781).
  const capPrefills = dcaCapPrefillApplies(assetClass)
  // 접수 시간대(KRX·NXT)는 국내주식의 것이다 — 엔진도 `asset_class != 'stock'` 이면
  // 아무것도 안 한다(`_kr_offhours_note`). 그 밖의 자산군에는 보내지 않는다.
  const isStock = assetClass === 'stock'

  /* 고르게 해 줄 접수 시간대 세 칸은 **회원 여부와 무관하게 언제나** 선다
     (`scheduledVenueFormChoices` docstring ⓐⓑⓒ — 회원 목록은 백엔드가 «정보용»
     이라 적어 둔 것이라, 그것으로 칸을 숨기면 목록에 안 뜨는 회원 고객과 조회가
     한 번 실패한 고객까지 막는다). 위험은 막는 대신 **칸 아래 `nxtVenueNote` 경고**
     로 말한다.
     등록 폼(`StrategyForm`)과 **같은 두 함수**를 쓴다 — 여기서 따로 판정하면
     같은 계좌인데 화면마다 다른 칸이 선다.
     `venuePick` 은 «화면에 서 있는 값» 이다: 회원 계좌에서 NXT 를 고른 뒤 팝오버를
     닫고 다른 계좌로 바꾸면 그 칸은 사라지는데 state 는 `nxt` 로 남아 화면에 없는
     값이 등록될 수 있었다. */
  const venueChoices = scheduledVenueFormChoices()
  const venuePick = scheduledVenueFormValue(venue, venueChoices)

  /* 넥스트레이드 회원 목록을 한 번만 받아 둔다 — **확인 팝오버를 실제로 연 뒤**,
     그것도 국내주식 계좌일 때만.
     ★왜 화면이 뜨자마자 안 받나(저사양 PC)★ 이 패널은 1분마다 스캔을 다시 부르는
     상시 화면이라, 국내주식 후보를 등록할 생각이 없는 고객에게까지 조회를 한 건 더
     얹으면 안 된다. 고객이 [예] 를 누르기 직전에 여는 창에서만 필요한 값이다.
     ★실패해도 등록을 막지 않는다★ 다만 실패했다는 사실은 버리지 않고 아래 대조가
     「확인하지 못했습니다」 까지 말한다 — 모르는 것을 「없다」로 바꿔 적지 않는다(§178). */
  useEffect(() => {
    if (!isStock || !confirmItem || nxtMembers !== null) return
    let alive = true
    /* ★`null` 은 «실패» 다 — 그 사실을 버리지 않는다★ 성공하면 (빈 배열이라도)
       배열이 오고 실패하면 `null` 이다. 성공한 회에는 다시 `false` 로 내린다. */
    fetchVenuesMeta().then(({ nxtMemberBrokers: rows, venues }) => {
      if (!alive) return
      if (rows) setNxtMembers(rows)
      setNxtMembersFailed(rows === null)
      // 두 칸은 서로 독립이다 — 회원 목록이 반쯤 와도 시간표는 버리지 않는다.
      setVenueRows(venues)
    })
    return () => { alive = false }
  }, [isStock, confirmItem, nxtMembers])

  /* 한도는 확인창이 처음 열릴 때 한 번만 받는다 — 실패하면 `null` 로 남고 그 회에는
     ★0픽셀★ 이다(조건검색 간편등록 모달 `RegisterConfirmModal:172` 와 같은 꼴). */
  useEffect(() => {
    if (!confirmItem || licenseAskedRef.current) return
    licenseAskedRef.current = true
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
  }, [confirmItem])

  // ── 간편 등록 실행 — [예] 클릭 시 예약매매(createScheduled)로 등록 ──────────────
  // 환경설정(useEnvSettingsStore)을 기본값으로, item.suggested 를 우선 적용.
  const handleRegister = async (item: AIScanItem) => {
    if (!getAuthToken()) { toastError('로그인이 필요합니다'); return }
    if (!activeInst?.backendId) {
      // 배너와 **같은 말**을 한다 — 못 읽은 동안 '먼저 연결하세요'로 추가하러 보내지 않는다.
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
    /* 등록을 만들기 직전 마지막 문 — 인스턴스 목록은 폴링이라 팝오버를 연 뒤에
       활성 계좌가 바뀌었을 수 있다. [예] 를 잠그는 것과 **같은 판정**을 한 번 더 본다
       (등록 폼 `StrategyForm.handleSave` 와 **같은 한 벌**). */
    const deadNow = deadInstanceRegisterBlock(activeInst)
    if (deadNow) { toastError(deadNow); return }
    const s = item.suggested
    const name = item.name || CODE_TO_NAME[item.code] || item.code

    // 우선순위: item.suggested → 환경설정 → 안전 기본값. 모두 합리적 범위로 클램프.
    const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
    const dropPct = clamp(s?.drop_pct ?? (Number(env.dropPct) || 5), 0, 50)
    /* ★목표선·손절선도 확인창이 그린 ⟪그 한 벌⟫ 에서 받는다★ 식은 종전 이 자리의 두
       줄과 한 글자도 다르지 않다(`aiPickExitPlan` 머리주석) — 다만 확인창이 ⟪절반익절
       트리거⟫ 를 등록 전에 적으려면 그 수를 ★그리는 자리에서도★ 읽을 수 있어야 한다. */
    const { takeProfitPct: takeProfit, stopLossPct: stopLoss } = aiPickExitPlan({
      suggestedTakeProfitPct: s?.take_profit_pct,
      suggestedStopLossPct: s?.stop_loss_pct,
      envTargetPct: env.targetPct,
      envStopLossPct: env.stopLossPct,
    })

    const sizeType = sizeTypeFor(assetClass)
    /* ★1회 투입·회차·배수는 확인창이 그린 ⟪그 한 벌⟫ 에서 받는다★ 식은 종전과
       한 글자도 다르지 않다(`aiPickOrderPlan` 머리주석) — 다만 ⟪화면이 말한 계획⟫ 과
       ⟪등록되는 계획⟫ 이 갈라질 수 없게 같은 함수를 부른다. 한도 경고가 세는 회차·
       배수가 바로 이 수다. */
    const { tiers, multiplier, entrySize } = aiPickOrderPlan({
      suggestedTiers: s?.tiers,
      suggestedMultiplier: s?.multiplier,
      envMaxTiers: env.maxTiers,
      envMultiplier: env.multiplier,
      envPerStockBuyLimit: env.perStockBuyLimit,
      capPrefills,
      sizeType,
    })

    // #I-6: 오늘 매매 동의(DailyLaunchModal)가 없으면 등록 차단(사전동의 증적)
    // ★거절만 하고 끝내지 않는다★ 창은 스스로 오지만 **최대 60초** 걸린다
    //   (`DailyLaunchModal` 의 1분 타이머). 막은 그 자리에서 바로 부른다 — 고객이
    //   프로그램을 껐다 켜거나 1분을 기다릴 이유가 없다(조각 ㋐-3′ᵃ¹ᵖ¹ˢ¹ᵈ²¹¹¹ᵃ¹ᐟᐟᵍ″).
    if (!getDailyConsent().consentedToday) {
      useAppStore.getState().askDailyConsent()
      toastError('오늘의 매매 동의가 필요합니다 — 방금 연 「오늘의 매매 시작」 창에서 동의한 뒤 다시 등록하세요')
      return
    }
    setSubmitting(true)
    try {
      await createScheduled({
        instance_id: activeInst.backendId,
        asset_class: assetClass,
        symbol: item.code,
        symbol_name: name,
        // 국내주식이 아니면 JSON 에 안 실린다 = 오늘과 같은 요청.
        venue: isStock ? venuePick : undefined,
        // 진입은 시장가(즉시 감시 진입) — AI 포착 시점 기준 간편 등록.
        entry_condition_type: 'market',
        entry_value: 0,
        entry_size_type: sizeType,
        entry_size_value: entrySize,
        // 매도 — 제안 목표/손절
        take_profit_pct: takeProfit,
        stop_loss_pct: stopLoss,
        use_market_exit: true,
        /* ★절반익절 — 2026-10-09 부터 이 경로도 보낸다(조각 `ᵈʳᵛ-ᵉⁿᵛʰᵃˡᶠˢᵉˡˡ`)★
           이 화면에는 보유수량 칸이 ⟪0개⟫ 라 환경설정 「목표선 › 보유수량」 에서만 읽는다.
           종전에는 이 칸을 안 보내 백엔드 기본값 `None` 이 실렸고 — 엔진이 절반매도
           판정을 아예 하지 않아 ★목표가에 전량이 팔렸다★. 「보유수량 50%」 를 적어 둔
           고객이 절반을 남겨 보유선으로 끌고 가려던 그 설정이 이 경로에서 0건이었다.
           식은 `envHalfSellEntry` 한 벌이고 보유수량이 100%(저장소 기본값)면 `null` 이라
           ★고치지 않은 고객의 요청 본문은 어제와 한 바이트도 같다★(§178). */
        half_sell_pct: envSentHalfSellPct(env, takeProfit),
        // 차수 물타기 — 제안 하락폭/회차/배수
        dca_max_tiers: tiers,
        dca_drop_pct: dropPct,
        dca_multiplier: multiplier,
        // 분할·반복은 환경설정 기본값 사용
        split_buy_count: clamp(Math.round(Number(env.splitBuyCount) || 1), 1, 20),
        split_buy_interval_sec: Math.max(0, Math.round(Number(env.splitBuyInterval) || 0)),
        split_sell_count: clamp(Math.round(Number(env.splitSellCount) || 1), 1, 20),
        split_sell_interval_sec: Math.max(0, Math.round(Number(env.splitSellInterval) || 0)),
        recursive: envSentRecursive(env),
        /* ★반복 한도 — 2026-10-08 부터 이 경로도 보낸다(조각 `ᵈʳᵛ-ʳᶜʸᶜᵉⁿᵛ`)★
           이 화면에는 반복매매 컨트롤이 ⟪0개⟫ 라 `recursive` 를 환경설정에서만 읽는데,
           한도는 보내지 않아 백엔드 기본값 0(=만료까지 무제한 재진입)이 실렸다. 환경설정에
           반복매매를 켜는 칸이 생긴 지금 그대로 두면 ⟪한도를 걸 길이 0곳인 무제한 전략⟫ 을
           이 경로가 만들어 낸다. 식은 `envRecursiveEntry` 한 벌이고, 반복매매가 꺼져 있으면
           0 을 고정으로 싣는다 — 즉 ★안 켠 고객의 요청 본문은 어제와 같다★(§178). */
        recursive_max_cycles: envSentRecursiveMaxCycles(env),
        expires_in_days: 5,
        // 동의는 매일 1회 DailyLaunchModal 로 일원화 — 백엔드 거절 방지용으로 항상 동의 전송.
        consent_accepted: true,
        consent_signature: consentSignature(),
        note: 'AI포착 간편등록',
      })
      toastSuccess(`전략 등록 완료 — ${name} · 조건 도달 시 시스템트레이딩`)
      emitStrategyRefresh()
      setConfirmItem(null)
    } catch (e) {
      // 같은 `createScheduled` 를 부르는 형제 `StrategyForm.tsx:619` 와 **같은 한 벌**을 쓴다 —
      // 그렇게 해야 백엔드가 거절한 사유(`진입 사이즈는 0보다 커야 합니다.` 등)가
      // 내부 API 경로와 JSON 껍데기 안에 묻히지 않고, 같은 전략을 두 화면·두 기기에서
      // 등록하는 고객이 같은 말을 읽는다(폰 `alpha-mobile/src/lib/strategySubmitFail.ts` 와 한 벌).
      toastError(`등록 실패: ${strategySubmitFailNote(e)}`)
    } finally {
      setSubmitting(false)
    }
  }

  // #18: 인스턴스 자산군에 맞는 포착종목만 노출 — 코인 인스턴스=코인 포착만, 주식/파생=주식만.
  //   (계좌마다 구성 가능한 포트폴리오가 다르므로 해당 인스턴스에 맞는 후보만 보여준다.
  //    특정 종목 매수권유 아님 — 기술적 신호 참고 정보, 본인 판단.)
  // AI 스캔은 'coin'(KRW 코인)·'stock'(국내주식)만 산출한다. 인스턴스 자산군이
  // 코인이면 코인 후보, 국내주식이면 주식 후보만. us_stock/선물옵션 인스턴스는
  // 대응 후보가 없으므로 아무것도 노출하지 않는다(잘못된 심볼 등록 방지 — I-7).
  const isCoinInstance = assetClass === 'crypto' || assetClass === 'spot' || assetClass === 'futures'
  const isKrStockInstance = assetClass === 'stock'
  // ★이 두 훅은 아래 조기 return 보다 위에 있어야 한다★ 종전에는 `return null` 뒤에
  //   있어서, 로딩이 끝나 패널이 처음 그려지는 순간 훅 개수가 늘어났다
  //   ("Rendered more hooks than during the previous render") — 리액트 규칙 위반이다.
  const shownItems = useMemo(
    () => items.filter((r) => (isCoinInstance ? r.asset === 'coin' : isKrStockInstance ? r.asset === 'stock' : false)),
    [items, isCoinInstance, isKrStockInstance],
  )

  // ★환경설정 「추천 종목수 제한」을 ⟪여기서⟫ 실제로 건다 (조각 `ᵈʳᵛ-ᵉⁿᵛʳᶜᵛˡⁱᵐ`)★
  //   이 칸(`recommendLimit`)은 네 화면이 적어 저장하고 백엔드 모델에도 있는데
  //   ★그 값을 읽는 코드가 저장소 전체에 0건★ 이었다(2026-10-08 grep 실측) — 고객이
  //   「5」 를 적고 [적용]을 눌러도 백엔드가 주는 상위 후보를 그대로 다 그렸다.
  //   판정 자체는 `lib/aiPickLimitCap.ts` 한 벌이고 여기서는 그 결과를 쓴다.
  //   ★자산군 필터 뒤에 건다★ 「이 계좌에 맞는 후보 중 몇 종목까지」 가 고객이 적은 뜻이다.
  const limitCap = useMemo(
    () => aiPickLimitCap(env.recommendLimit, shownItems.length),
    [env.recommendLimit, shownItems.length],
  )
  const cappedItems = useMemo(
    () => (limitCap.trimmed > 0 ? shownItems.slice(0, limitCap.kept) : shownItems),
    [shownItems, limitCap.trimmed, limitCap.kept],
  )

  // 카드 줄 폭을 실제로 잰다 - 스트립이 뜨는 자리(주식=1fr 한 칸 / 코인=전폭)와
  // 창 크기, 패널 토글에 따라 달라지므로 상수로 못박지 않는다.
  useEffect(() => {
    const el = rowRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => setRowPx(el.clientWidth))
    ro.observe(el)
    setRowPx(el.clientWidth)
    return () => ro.disconnect()
  }, [])

  // 실데이터 신호 엔진 미연동 — 가짜 추천 대신 정직한 안내 (§178)
  if (!SIGNAL_ENGINE_READY) {
    return (
      <div className="panel flex items-center gap-2 px-3 py-1.5">
        <span className="text-xxs font-bold text-alpha-400 shrink-0">🎯 AI 포착종목</span>
        <span className="text-xxs text-slate-500 truncate">
          실시간 신호 엔진 연동 준비중 — 검증된 실데이터 신호만 표시합니다.
        </span>
      </div>
    )
  }

  /* ★환경설정에서 「정지」로 둔 고객에게는 카드를 0장 그린다 (조각 `ᵈʳᵛ-ᵉⁿᵛᵃⁱᵐᵒᵈᵉ`)★
     ★비우고 입을 닫지 않는다★ 빈 자리만 남기면 「후보가 없다」·「스캐너가 죽었다」와
     구별되지 않아 고객이 멀쩡한 전략을 껐다 켰다 한다 — ★사유와 되돌릴 길★ 을 적는다(§178).
     ★꼴은 바로 위 ⟪신호엔진 미연동⟫ 줄과 같은 한 줄 패널이다★ 새 레이아웃을 만들지 않으므로
     이 패널이 차지하는 높이가 그 갈래와 같다(카드 줄이 없으니 폭 다툼도 없다).
     긴 문장은 `truncate` + `title` 로 — 폭을 한 픽셀도 더 먹지 않는다. */
  if (halt.halted) {
    return (
      <div className="panel flex items-center gap-2 px-3 py-1.5">
        <span className="text-xxs font-bold text-alpha-400 shrink-0">🎯 AI 포착종목</span>
        <span className="text-xxs text-slate-500 truncate" title={`${halt.note} ${halt.hint}`}>
          {halt.note} <span className="text-slate-600">{halt.hint}</span>
        </span>
      </div>
    )
  }

  const load = aiScanLoadView(loading, loadedOnceRef.current, scanFailed, scanFailErr)

  if (load.kind === 'loading' && items.length === 0) {
    return null  // 로딩 중에는 자리 차지 X
  }

  const sizeUnit = sizeUnitText(sizeTypeFor(assetClass), assetClass)
  /**
   * ★이 계좌로는 전략이 «등록만» 되고 주문은 한 건도 안 나간다 (2026-09-20 · BACKLOG ᵈʳᵛ-a¹)★
   * 이 팝오버도 계좌 칸이 없고 **활성 인스턴스**로 그냥 등록한다
   * (`instance_id: activeInst.backendId`, 위 `handleRegister`). 탭줄은 붙을 수 없는
   * 증권사 계좌에 ⛔ 만 달고 **고르는 것은 막지 않으므로**(`InstanceTabBar` — 막으면
   * 제 계좌를 못 본다) 그 계좌가 활성인 채로 이 팝오버가 열린다.
   * 등록 폼(`StrategyForm`)은 2026-09-10 에 이 문을 달았는데 **AI 포착 간편 등록만**
   * **0건**이었다 — 백엔드도 안 본다(`register_scheduled_strategy` 에 broker 대조 0줄).
   * 그래서 여기서 [예] 를 누르면 200 이 오고 「전략 등록 완료 … 조건 도달 시
   * 시스템트레이딩」 토스트가 뜬다. 실제로는 조건이 도달해도 어댑터가 없어
   * `_record_check("증권사/거래소 연결이 없어 점검할 수 없습니다.")` 만 남는다(§178).
   * ★판정을 두 벌로 만들지 않는다★ 탭줄 ⛔ · 첫 화면 배너 · 등록 폼과 **같은 한 벌**
   * (`deadInstanceNotice` → `brokerSupport`). 모르는 broker_type 은 막지 않는다.
   */
  const deadActive = deadInstanceNotice(activeInst)
  const canRegister = !!getAuthToken() && !!activeInst?.backendId && !deadActive
  /* 왜 못 누르는지를 버튼 바로 위에 적는다 — 등록 폼 버튼 위 사유와 **같은 함수**에서
     뽑는다(새 어휘 0). 앞의 두 갈래(로그인·연결)는 이 화면이 `targetView` 로 따로
     말하므로, 여기서는 **세 번째 갈래의 문구만** 꺼내 쓴다. */
  const deadReason = deadActive
    ? strategySubmitGate({ loggedIn: true, hasAccount: true, submitting: false, deadNotice: deadActive }).reason
    : null
  // 등록할 수 없을 때 **무슨 말을 하는가** — 조건검색 확인창(`RegisterConfirmModal`)이 쓰는
  // 판정 한 벌을 그대로 쓴다. 새 문구를 만들지 않는다(조각 ㋿⁹⁷).
  // `marketLabel` 은 넘기지 않는다 — 이 팝오버는 자산군이 맞는 후보만 띄우므로(#18)
  // '시장이 안 맞는다'(`mismatch`) 갈래가 애초에 없다.
  const targetView = registerTargetView({
    authed: !!getAuthToken(),
    hasTarget: !!activeInst?.backendId,
    totalCount: instances.length,
    linkedCount: instances.filter((i) => !!i.backendId).length,
    loaded: instancesLoaded,
    itemName: '',
  })

  // #18: 인스턴스 자산군에 맞는 포착종목만 노출 — 코인 인스턴스=코인 포착만, 주식/파생=주식만.
  //   (계좌마다 구성 가능한 포트폴리오가 다르므로 해당 인스턴스에 맞는 후보만 보여준다.
  //    특정 종목 매수권유 아님 — 기술적 신호 참고 정보, 본인 판단.)
  // AI 스캔은 'coin'(KRW 코인)·'stock'(국내주식)만 산출한다. 인스턴스 자산군이
  // 코인이면 코인 후보, 국내주식이면 주식 후보만. us_stock/선물옵션 인스턴스는
  // 대응 후보가 없으므로 아무것도 노출하지 않는다(잘못된 심볼 등록 방지 — I-7).
  // 접힌 상태에서 몇 장을 놓을지 - 넘치는 만큼은 스크롤로 덮지 않고 개수를 밝힌다.
  // ★제한을 적용한 ⟪뒤⟫ 의 개수를 센다★ [＋N개 더] 가 제한으로 뺀 후보를 다시 꺼내 주면
  //   고객이 적어 둔 한도가 거짓이 된다(조각 `ᵈʳᵛ-ᵉⁿᵛʳᶜᵛˡⁱᵐ`).
  const fit = aiPickStripFit(rowPx, cappedItems.length, remPx)
  const listedItems = showAll ? cappedItems : cappedItems.slice(0, fit.visible)

  return (
    <div className="panel px-3 py-1.5 relative">
      <div className="flex items-center gap-2">
        {/* 헤더 — 'AI 포착종목' + §178 참고표기 부제 (크림슨 브랜드) */}
        <div className="flex flex-col mr-2 shrink-0 leading-tight">
          <span className="flex items-center gap-1.5">
            <span className="text-xxs font-bold text-alpha-400">🎯 AI 포착종목</span>
            <span className="text-xxs text-slate-500">{updatedAt}</span>
            {load.kind === 'stale' && (
              /* ★배지 글자는 한 글자도 안 바꾼다★ 사유는 **툴팁에만** 싣는다 —
                 이 배지가 떠 있을 때 헤더 폭 변화가 0.0px 임은 아래 실측 주석이
                 못 박고 있고, `title` 은 폭을 한 픽셀도 안 먹는다(조각 `ᵈʳᵛ-h⁴ᵐ¹ᵇ¹`). */
              <span
                className="text-xxs text-amber-400"
                title={load.hint ? `${load.note} ${load.hint}` : load.note}
              >· 갱신 실패</span>
            )}
            {/* ★여기에 「· 제한 N개」 배지를 세우려다 ⟪재고 나서⟫ 물렀다 (조각 `ᵈʳᵛ-ᵉⁿᵛʳᶜᵛˡⁱᵐ`)★
                이 줄은 `shrink-0` 이라 늘어나는 만큼 카드 줄의 몫을 뺏는다. 오프스크린
                실측 128케이스(`_measure_airecap.cjs` — 패널 621·1262px × 배율 4종 ×
                px/rem × 「· 갱신 실패」 유무 × 배지 4종)에서 헤더 폭이 **최대 +97.0px** ·
                ★카드 장수가 줄어든 케이스 18/96★(621px·100% 에서 2장→1장) ·
                패널 가로 넘침 6건이었다. 종전 조각이 「· 갱신 실패」로 0.0px 을 본 것은
                그때 row1 이 부제 줄(149.7px)보다 좁았기 때문이고, 배지가 하나 더 붙으면
                그 전제가 깨진다. ⟹ 안내는 ★카드 줄 아래 전폭 줄★ 로 내렸다(폭 0 비용). */}
          </span>
          {/* ★큰글씨(fontScale)를 따라 커진다★ 이 줄은 §178 컴플라이언스 표기라 안 읽히면
              고객이 「AI 가 사라고 한 종목」으로 읽는다. 9px 고정일 때는 배율을 145% 까지
              올려도 한 픽셀도 안 커졌고(실측 149.7px 그대로), 주변 text-xxs 만 커져
              화면에서 가장 작은 줄이 하필 이 줄이었다.
              ★재고 나서 바꿨다 — 부모가 shrink-0 이라 이 줄이 카드줄 몫을 뺏는다★
              오프스크린 실측 32케이스(패널 621·1262px × 배율 4종 × 「· 갱신 실패」 유무 ×
              px/rem). 폭은 지어내지 않고 aiPickStripFit.ts 의 실측 주석에서 가져왔다
              (주식 `1fr 1fr` 한 칸 621px · 코인 전폭 1262px).
              · 「· 갱신 실패」가 떠 있으면 윗줄이 더 넓어 헤더 폭 변화 **0.0px**.
              · 없을 때만 이 줄이 폭을 정한다 — 헤더 +16.4/+18.5/+20.6px(115/130/145%).
              · 그래도 **카드 장수가 줄어든 케이스 0/16**, 가로 넘침 0/32.
              9px = 0.5625rem 이라 배율 100% 에서는 0픽셀 변화다. */}
          <span className="text-[0.5625rem] text-slate-500">기술적 신호 기반 참고 후보(투자자문 아님)</span>
        </div>
        {/* 넘침을 4px 스크롤바로 덮지 않는다 - 들어가는 만큼만 놓고 남은 개수를 밝힌다.
            (index.css 의 스크롤바는 navy-900 트랙 위 navy-700 썸 4px 이라 사실상 안 보였다.) */}
        <div ref={rowRef} className="flex flex-1 min-w-0 flex-wrap items-stretch gap-1.5">
          {/* ★스캔 결과를 못 받았을 때는 '후보 없음' 이라고 말하지 않는다★ 사유를 적고
              [다시 시도] 를 준다 — 창을 다시 열 필요가 없다(§178). */}
          {load.kind === 'unreachable' && (
            <span className="flex items-center gap-2 self-center px-2 min-w-0">
              <span className="text-xxs text-slate-400 truncate" title={`${load.note} ${load.hint}`}>
                {load.note} <span className="text-slate-500">{load.hint}</span>
              </span>
              <button
                type="button"
                onClick={() => setRetryTick((v) => v + 1)}
                disabled={loading}
                className="shrink-0 px-2 py-0.5 rounded-md border border-navy-600 bg-navy-800 text-xxs text-slate-300 hover:text-slate-100 hover:border-navy-500 disabled:opacity-50 whitespace-nowrap"
                title="AI 포착 결과를 다시 불러옵니다"
              >
                {loading ? '확인 중…' : '다시 시도'}
              </button>
            </span>
          )}
          {load.kind !== 'unreachable' && !loading && shownItems.length === 0 && (
            <span className="text-xxs text-slate-500 self-center px-2">
              {isCoinInstance ? '이 코인 계좌에 맞는 포착 후보가 아직 없습니다.'
                : isKrStockInstance ? '이 주식 계좌에 맞는 포착 후보가 아직 없습니다.'
                : '이 계좌 자산군은 AI 포착 대상이 아닙니다 (코인·국내주식만).'}
            </span>
          )}
          {listedItems.map((r) => {
            const name = r.name || CODE_TO_NAME[r.code] || r.code
            // 매수=크림슨 강조, 관망=중립
            const color =
              r.action === 'BUY'
                ? 'bg-alpha-500/15 text-alpha-300 border-alpha-500/40'
                : 'bg-slate-700/30 text-slate-400 border-slate-600/40'
            const label = r.action === 'BUY' ? '매수' : '관망'
            // 자산 뱃지 — 코인/주식 구분
            const isCoin = r.asset === 'coin'
            const badge = isCoin ? '코인' : '주식'
            const badgeColor = isCoin
              ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
              : 'bg-sky-500/15 text-sky-300 border-sky-500/30'
            // ★라벨 0글자의 `43%` 를 떼고 폰과 같은 낱말로 적는다(§178)★
            //   이 수는 `signal_scanner` 의 ★지표 가중합★ 이고 확률·수익률이 아닌데,
            //   카드 오른쪽 끝에 이름 없이 `%` 만 서 있어 ⟪확신도 43%⟫ 로 읽혔다.
            // ★2026-10-15 — ⟪잰 0⟫ 도 적는다★ 스캐너가 음수 합을 0 으로 깎아 올리고
            //   (`compute_signal:291`) 최소 점수 컷이 0개라(`scan:552~553`) `score 0`
            //   후보가 실제로 실려 온다. 폰은 이미 「신호 0」 이라 적어 ★같은 수를 두
            //   기기가 다르게 읽고★ 있었고, PC 에서는 ⟪잰 0⟫ 과 ⟪못 쟀다⟫ 가 똑같이
            //   0픽셀이었다. 침묵은 ⟪잰 값이 아닐 때⟫ 로만 남긴다 — 경위는
            //   `lib/aiPickSignalLabel` 머리말.
            const conf = aiPickSignalLabel(r.score)
            return (
              <div
                key={`${r.asset}:${r.code}`}
                className={`flex flex-col items-start gap-0.5 px-2 py-1 rounded-md border text-xxs whitespace-nowrap min-w-[10.5rem] max-w-[15rem] ${color}`}
                title={r.reason}
              >
                {/* 1줄: [코인/주식] 뱃지 + 종목명 + 매수/관망 + 「신호 NN」 */}
                <button
                  type="button"
                  onClick={() => handleSelect(r)}
                  className={`flex items-center gap-1 w-full ${r.asset === 'stock' ? 'hover:brightness-110 cursor-pointer' : 'cursor-default'}`}
                >
                  <span className={`px-1 rounded-sm border text-[0.5625rem] font-bold ${badgeColor}`}>{badge}</span>
                  <span className="font-semibold text-slate-100 truncate">{name}</span>
                  <span className="opacity-50">|</span>
                  <span className="font-bold">{label}</span>
                  {conf && <span className="ml-auto font-mono opacity-70">{conf}</span>}
                </button>
                {/* 2줄: 기술적 근거 reason (실데이터)
                    ★한 줄로 끊지 않는다★ `reason` 은 RSI·정배열·중기상승·거래량·모멘텀·
                    MACD·BB 최대 7절을 `" · "` 로 이은 한 문자열이다
                    (`alpha-backend/app/ai/signal_scanner.py:293`). 카드 안쪽은
                    240 − px-2 16 = **224px** 이고 글꼴은 `text-xxs`=12px 라
                    「RSI 28 과매도 · 5>20 정배열(+3.2%)」 만으로 이미 폭을 채운다 —
                    `truncate` 였을 때 3절부터가 통째로 안 보였다. 넘침을 툴팁으로 덮지 않고
                    줄을 나눠 폭 안에 넣는다(카드 컨테이너의 `whitespace-nowrap` 을 여기서만 푼다).
                    같은 한 벌을 `d2c8292b`(조건검색)·`37dc02d6`(공시)·`9b6c8bc0`(종목검색)이 쓴다. */}
                <span className="text-slate-400 font-normal max-w-full whitespace-normal break-words line-clamp-2 leading-snug">{r.reason}</span>
                {/* 3줄: 전략등록 버튼 — 제안 전략 있을 때만 (한 번의 예/아니오로 간편 등록)
                    ★큰글씨를 따라 커진다(10px = 0.625rem, 배율 100% 에서 0픽셀 변화)★
                    이 버튼만 px 고정이라, 배율을 올리면 카드 안에서 **이것만** 안 커졌다.
                    ★재고 나서 바꿨다★ 카드가 whitespace-nowrap 이라 글자가 안 접히고,
                    w-full 이라 btn.scrollWidth 는 상자 폭을 돌려줘 못 쓴다 — Range 로 글자만 쟀다.
                    글자는 백엔드 산출 범위의 최악값(signal_scanner.py:349~355 — drop_pct 3~10 ·
                    tiers 1~10 · multiplier 1~4)으로 「⚡ -3.5% · 10차수 · 3.5배수 등록」을 썼다.
                    32케이스 전부 여유 > 0, 최악(621px·145%·「갱신 실패」 있음)에서도 **35.0px** 남는다.
                    카드 넘침 0 · 패널 넘침 0. */}
                {r.suggested && (
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); setConfirmItem(r) }}
                    className="mt-0.5 w-full px-1.5 py-0.5 rounded-sm bg-alpha-500/20 border border-alpha-500/40 text-alpha-200 text-[0.625rem] font-semibold hover:bg-alpha-500/30 transition-colors"
                    title="제안 전략으로 간편 등록"
                  >
                    ⚡ -{r.suggested.drop_pct}% · {r.suggested.tiers}차수 · {r.suggested.multiplier}배수 등록
                  </button>
                )}
              </div>
            )
          })}
          {/* ★'현재 포착된 후보 없음' 을 여기서 한 번 더 찍던 자리★ 위 빈 상태 문구가
              `shownItems.length === 0` 일 때 이미 뜨는데(목록이 0건이면 항상 참이다)
              같은 말을 두 줄로 겹쳐 찍고 있었다. 조회 실패일 때는 그 두 줄이 모두
              '후보가 없다' 는 거짓이었다 — 문구를 한 벌로 모았다. */}
          {fit.hidden > 0 && (
            <button
              type="button"
              onClick={() => setShowAll((v) => !v)}
              className="self-center shrink-0 px-2 py-1 rounded-md border border-navy-600 bg-navy-800 text-xxs text-slate-300 hover:text-slate-100 hover:border-navy-500 whitespace-nowrap"
              title={showAll ? '한 줄로 접기' : `가려진 포착 후보 ${fit.hidden}개를 모두 봅니다`}
            >
              {showAll ? '접기' : `＋${fit.hidden}개 더`}
            </button>
          )}
        </div>
      </div>

      {/* ★고객이 적어 둔 한도가 ⟪무엇을 했는지⟫ 를 침묵으로 두지 않는다 (조각 `ᵈʳᵛ-ᵉⁿᵛʳᶜᵛˡⁱᵐ`)★
          「후보가 3개뿐인 것」과 「내가 3개로 줄여 둔 것」이 구별되지 않으면 고객은
          스캐너가 고장난 줄 알고 멀쩡한 전략을 껐다 켰다 한다.
          ★왜 헤더가 아니라 여기인가 — 재고 나서 내렸다★ 헤더 줄은 `shrink-0` 이라
          배지 한 장이 카드 줄의 몫을 뺏는다(`_measure_airecap.cjs` 128케이스 ::
          헤더 폭 최대 +97.0px · ★카드 2장→1장 18/96★ · 가로 넘침 6건).
          이 전폭 줄은 카드 줄 ⟪아래⟫ 라 ★카드 장수 변화 0 · 가로 넘침 0★ 이고
          값은 세로 +15.3~38.4px 이다(`_measure_airecap2.cjs` 32케이스 ::
          621px·130~145% 에서만 두 줄 · 법적 문구는 어느 골에서도 안 접힌다).
          ★안 걸었으면 0픽셀★ 저장소 기본값 `'10'` 은 백엔드 상위 10 후보와 같아
          뺀 것이 0개 ⟹ `badge` 가 null ⟹ 이 줄이 아예 안 그려진다. */}
      {limitCap.note && (
        <p className="mt-1 text-[0.5625rem] text-amber-400/90 leading-tight">{limitCap.note}</p>
      )}

      {/* 법적 문구 — 목록 하단, 작게·회색 (§178: 자문/수익보장 표현 금지) */}
      <p className="mt-1 text-[0.5625rem] text-slate-500 leading-tight">
        ⚠️ AI 포착종목은 매수 추천이 아니며, 투자 판단과 그 결과(수익·손실)의 책임은 투자자 본인에게 있습니다.
      </p>

      {/* ── 간편 등록 확인 미니모달 ─────────────────────────────────────── */}
      {confirmItem && confirmItem.suggested && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
          onClick={() => !submitting && setConfirmItem(null)}
        >
          <div
            className="w-[340px] max-w-[92vw] max-h-[90vh] overflow-y-auto rounded-lg border border-alpha-500/40 bg-navy-900 shadow-xl p-4"
            onClick={(e) => e.stopPropagation()}
          >
            {(() => {
              const it = confirmItem
              const sug = it.suggested!
              const nm = it.name || CODE_TO_NAME[it.code] || it.code
              /* 고객이 보는 세 수 = 등록되는 세 수. 종전에는 이 창이 `sug` 를 날것으로
                 적고 제출 경로에서만 클램프했다 — 서버 제안이 범위를 벗어나면 창에 적힌
                 회차·배수와 실제로 등록되는 값이 달랐다. 둘이 `aiPickOrderPlan` 한 벌을
                 부른다. */
              const plan = aiPickOrderPlan({
                suggestedTiers: sug.tiers,
                suggestedMultiplier: sug.multiplier,
                envMaxTiers: env.maxTiers,
                envMultiplier: env.multiplier,
                envPerStockBuyLimit: env.perStockBuyLimit,
                capPrefills,
                sizeType: sizeTypeFor(assetClass),
              })
              /* 이 간편등록이 «한도에 걸려 한 주도 못 사는 전략» 인가 — 판정은
                 `lib/strategyOrderLimitNote` 한 벌이고 등록 폼·조건검색 간편등록·폰과
                 같은 문장이다. 비교는 엔진과 같은 주문 단위(회차별 투입금)다 —
                 합계로 견주지 않는다.
                 가격이 없어도 센다: 이 창은 시장가 진입(`entry_condition_type:
                 'market'`)이라 `computeDcaPreview` 는 표를 못 그리고 `rows` 가 빈
                 배열이다. 회차별 투입금은 진입가와 무관하게 등록 시점에 정해져 있다
                 (`dcaTierAmounts` 머리주석).
                 모르면 침묵한다: 한도 칸 없음·0 이하·모의계좌·모의인지 모름·계약 수
                 (국내 선물·옵션)·달러 계좌 → 전부 0픽셀이고 「한도 안이라 안전하다」로
                 바꿔 적지 않는다(§178). */
              /* ★목표선·손절선도 ⟪등록되는 그 수⟫ 로 적는다★ 종전에는 이 창이 `sug` 를
                 날것으로 적었다 — 서버 제안이 범위를 벗어나는 날 창에 적힌 선과 등록되는
                 선이 갈라진다. 회차·배수와 ★같은 사유★ 로 한 벌(`aiPickExitPlan`)을 부른다.
                 ★오늘 보이는 수는 안 바뀐다★ `_suggest_strategy` 가 3~10 · 3~15 로 전부
                 클램프해 늘 채워 보내므로 이 함수의 0.1~100 안이다(그 한 벌 머리주석). */
              const exitPlan = aiPickExitPlan({
                suggestedTakeProfitPct: sug.take_profit_pct,
                suggestedStopLossPct: sug.stop_loss_pct,
                envTargetPct: env.targetPct,
                envStopLossPct: env.stopLossPct,
              })
              /* ★이 등록이 ⟪절반익절⟫ 인지를 [등록] 전에 말한다★ 이 창에는 보유수량 칸이
                 0개라, 환경설정을 따로 열어 보지 않은 고객은 자기 전략이 목표선에서 절반만
                 파는지 전량 청산인지 ★읽을 자리가 0곳★ 이었다(조각 `ᵈʳᵛ-ᵉⁿᵛʰˢⁿᵒᵗᵉ` ㊁㉠ ·
                 조건검색 간편등록은 `241df6aea` 로 이미 말한다). ★싣는 그 값으로 센다★
                 `half_sell_pct` 가 받는 것과 ⟪같은 식의 목표선⟫ 이다 · 문장은
                 `envHalfSellNote` 한 벌이고 실리지 않는 회는 `null`(0픽셀)이다. */
              const halfSellNote = envHalfSellRegisterNote(env, exitPlan.takeProfitPct)
              const limitNoteInput = {
                tierAmounts: dcaTierAmounts({
                  perTierAmount: plan.entrySize,
                  multiplier: plan.multiplier,
                  tiers: plan.tiers,
                }),
                amountKnown: sizeTypeFor(assetClass) !== 'shares',
                sizeType: sizeTypeFor(assetClass),
                perStockLimit,
                dailyLimit,
                usedTodayKrw,
                isMock: activeInst ? activeInst.isMock : null,
              }
              const orderLimitNote = strategyOrderLimitNote(limitNoteInput)
              /* 두 줄은 서로를 가리지 않는다: 위 줄은 ⟪그 차수 하나가 종목당 한도를
                 넘는다⟫ 를, 이 줄은 ⟪차수별로는 넘지 않는데 같은 날 누계가 일일
                 한도를 넘는다⟫ 를 말한다. 둘이 같은 입력 객체를 본다 — 갈라지면
                 한 화면이 서로 다른 계획으로 셈하는 셈이다.
                 서버 제안이 다차수면 배수로 뒤 회차가 커지므로, 이 창은 고객이
                 금액을 안 고쳐도 누계로 넘는 회가 난다. */
              const dailyLimitNote = strategyDailyOrderLimitNote(limitNoteInput)
              /* ★⟪이 계좌에 그 돈이 있는가⟫ 를 [예] 전에 말한다 (조각 `ᵈʳᵛ-ᵃⁱᵖᵏᵈᵉᵖ`)★
                 ★엔진은 돈을 ⟪한 번도⟫ 보지 않는다★ `scheduled_strategy_engine.py` 에
                 `deposit`·「예수금」 grep ⇒ 0건 — 돈이 없으면 ⟪증권사가 거절할 때⟫ 알게
                 된다. 위 두 줄은 ⟪등급 한도⟫ 를 보고 이 줄은 ⟪지갑⟫ 을 본다 — 한도 안인
                 금액도 계좌에 돈이 없으면 한 주도 안 산다.
                 ★이 창은 폼보다 더 잘 생긴다★ 고객이 고른 것은 ‹1회 투입› 도 아니고
                 환경설정 기본값이며 회차·배수는 ⟪서버 제안값⟫ 이다(`aiPickOrderPlan`) —
                 실제로 나갈 돈은 그 금액의 배수 누계라 고객이 셈한 적이 없다.
                 ★판정·문장·셈을 등록 폼과 ⟪같은 한 벌⟫ 에서 가져온다★ `strategyDepositNote`
                 하나뿐이고 이 창에 `if` 0건 · 새 문장 0글자다. 차수 금액은 위 한도 두 줄이
                 보는 ⟪같은 객체⟫(`limitNoteInput`)를 읽는다 — 따로 셈했으면 한 화면이 두
                 수로 말하는 셈이다.
                 ★모르면 0픽셀이다(§178)★ 금액 모름·달러 계좌·국내주식 아님·예수금 미수신·
                 ★브리지가 칸 이름을 안 밝힘★(옛 브리지의 ⟪계좌 총액⟫ 을 예수금이라 부르지
                 않는다)·★브리지가 다른 계좌에 로그인해 있음★·넘치지 않음 ⇒ 전부 `null`.
                 ★막지 않는다★ 등록 잠금 0줄 · 보내는 본문 0글자 변동. 예수금은 조회
                 ⟪시점⟫ 의 값이고 차수는 며칠에 걸쳐 나간다 — 막으면 낼 수 있는 고객이
                 못 낸다. 판정은 증권사가 한다. */
              const depositNote = strategyDepositNote({
                tierAmounts: limitNoteInput.tierAmounts,
                amountKnown: limitNoteInput.amountKnown,
                sizeType: limitNoteInput.sizeType,
                assetClass,
                deposit: depositLoaded ? deposit : null,
                depositLoaded,
                depositField,
                accountNo: activeInst?.accountNo ?? null,
                bridgeAccountNo,
              })
              return (
                <>
                  <div className="flex items-center gap-1.5 mb-2">
                    <span className="text-xs font-bold text-alpha-400">🎯 전략매매 간편 등록</span>
                  </div>
                  {/* 핵심 문구 */}
                  <p className="text-sm text-slate-100 leading-relaxed">
                    <b className="text-alpha-200">{nm}</b> 을(를){' '}
                    <b className="text-alpha-200">-{sug.drop_pct}% 하락 시 {plan.tiers}차수 {plan.multiplier}배수</b>로
                    {' '}전략매매 등록하시겠습니까?
                  </p>
                  {/* 제안값 요약 1줄 */}
                  <p className="mt-1.5 text-xxs text-slate-400 font-mono">
                    목표선 +{exitPlan.takeProfitPct}% · 손절선 -{exitPlan.stopLossPct}% · 진입 시장가 · 만료 5일
                  </p>

                  {/* ★「목표선 +N%」 를 적은 그 줄 바로 아래★ — 이 줄이 설명하는 수가 거기 있다.
                      경고색이 아니라 ⟪사실⟫ 색이다(조건검색 간편등록과 ★같은 자리·같은 꼴★) —
                      고객이 환경설정에 고쳐 둔 값이 그대로 실린다는 말이라 할 일이 생기는
                      것이 아니다. 등록을 막는 자리는 0곳이다. */}
                  {halfSellNote && (
                    <p className="mt-1 text-[0.625rem] text-slate-400 leading-snug">{halfSellNote}</p>
                  )}
                  {/* #19 포착 근거(분석 사유) — 기술적 신호 실데이터. 특정종목 매수권유 아님. */}
                  {it.reason && (
                    <div className="mt-2 bg-navy-950/60 border border-navy-700 rounded-md px-2.5 py-2">
                      <div className="text-[0.625rem] text-alpha-300 font-semibold mb-0.5">📊 포착 근거 (기술적 신호)</div>
                      <div className="text-[0.6875rem] text-slate-300 leading-relaxed">{it.reason}</div>
                      <div className="text-[0.5625rem] text-slate-600 mt-1">참고 정보이며 투자권유·수익보장이 아닙니다. 투자판단·책임은 본인에게 있습니다.</div>
                    </div>
                  )}
                  {/* 인스턴스/투입 안내 */}
                  <p className="mt-1 text-[0.625rem] text-slate-500">
                    등록 계좌: {activeInst ? `${activeInst.brokerName} (${activeInst.accountNo || '-'})` : registerTargetAccountLabel(targetView.kind)}
                    {` · 1회 투입 ${plan.entrySize.toLocaleString()}${sizeUnit}`}
                  </p>

                  {/* 「1회 투입 …」 을 적은 그 줄 바로 아래 — 고객이 보는 금액이 거기 있다.
                      등록을 막지 않고, 실계좌에서 그 금액이 전송되지 않는다는 사실만 적는다. */}
                  {orderLimitNote && (
                    <div className="mt-2 bg-warn/10 border border-warn/30 rounded-md px-2.5 py-1.5 text-[0.625rem] text-warn leading-relaxed">
                      {orderLimitNote}
                    </div>
                  )}

                  {/* 일일 매수 한도 줄 — 종목당 줄 바로 아래 · 같은 상자 꼴.
                      등록 폼(`StrategyForm`)·조건검색 간편등록이 두 줄을 그 순서로
                      세우는 것과 같다(조각 `ᵈʳᵛ-ᵈˡʸˡⁱᵐᶜᵘᵐ`). */}
                  {dailyLimitNote && (
                    <div className="mt-2 bg-warn/10 border border-warn/30 rounded-md px-2.5 py-1.5 text-[0.625rem] text-warn leading-relaxed">
                      {dailyLimitNote}
                    </div>
                  )}
                  {/* ★예수금 줄 — 한도 둘 바로 아래 · 같은 상자 꼴★ 등록 폼
                      (`StrategyForm.tsx:1673`)이 세우는 순서와 ★같다★. 한도 줄과 다른
                      사실을 말하므로 한 자리에 함께 설 수 있다 — 위는 ⟪등급 한도⟫,
                      이것은 ⟪지갑⟫ 이다. 자리도 「1회 투입 …」 을 적은 줄 아래라
                      고객이 고칠 금액이 바로 거기 있다. */}
                  {depositNote && (
                    <div className="mt-2 bg-warn/10 border border-warn/30 rounded-md px-2.5 py-1.5 text-[0.625rem] text-warn leading-relaxed">
                      {depositNote}
                    </div>
                  )}
                  {/* 상한(원 금액)을 이 계좌에 옮기지 않은 이유 — 등록 폼과 같은 문장. */}
                  {!capPrefills && (env.perStockBuyLimit || '').trim() !== '' && (
                    <p className="mt-1 text-[0.625rem] text-slate-500 leading-relaxed">
                      {DCA_CAP_PREFILL_NOTE}
                    </p>
                  )}

                  {/* 주문 접수 시간대(국내주식) — 엔진이 이 값으로 «몇 시까지 조건을 보고
                      주문을 낼지» 를 가른다(`_kr_offhours_note`). 이 화면은 여태 이 값을
                      안 보내서 여기서 등록한 전략은 **전부 `auto`** 였고, 그래서 15:30 에
                      장이 닫힌 뒤에도 20:00 까지 주문이 나갔다 — 상태바는 그 시간에
                      「장 마감」이라고 적는다. 등록 폼에는 이 칸이 있는데 간편 등록에는
                      없어서, 여기로 등록한 고객만 정규장으로 좁힐 길이 0건이었다.
                      ★체결 거래소를 지정하는 칸이 아니다★ 실제 체결 장소는 증권사가 정한다.
                      그렇게 말하면 없는 기능을 있다고 적는 것이 된다(§178).
                      ★고를 값·글자는 `scheduledVenue` 한 벌에서 뽑는다★ 시간표를 이 화면에서
                      다시 적으면 등록 폼과 조용히 갈린다. */}
                  {isStock && (
                    <div className="mt-2">
                      <label className="block text-[0.625rem] text-slate-400 mb-0.5" htmlFor="aipick-venue">주문 접수</label>
                      <select
                        id="aipick-venue"
                        value={venuePick}
                        onChange={(e) => setVenue(e.target.value as ScheduledVenueFormChoice)}
                        disabled={submitting}
                        className={`${SEL_CLS} w-full`}
                      >
                        {venueChoices.map((c) => (
                          <option key={c} value={c}>{scheduledVenueChoiceLabel(c)}</option>
                        ))}
                      </select>
                      <p className="mt-0.5 text-[0.5625rem] text-slate-500 leading-snug">
                        조건을 보고 주문을 내는 시간대입니다. 정규장만 고르면 15:30 이후에는 주문하지 않습니다. 실제 체결 거래소는 증권사가 정합니다.
                      </p>
                      {/* ★그 날만 시간표가 다른 날, 위 셀렉트의 숫자는 거짓이다★
                          수능일(2026-11-19)에는 KRX·NXT·SOR 세 거래소 모두 개장이 밀리고 마감도 다르다
                          (`app/core/venues.py` `hours_on`). 그 날 셀렉트만 읽고 등록한 고객은
                          ⑴ 08:00(또는 09:00)에 접수될 것으로 기다리고 ⑵ 「정규장만」 을 고르면
                          15:30 에 끝난 줄 알고 **실제로 열려 있는 한 시간**을 안 쓴다.
                          ★화면이 날짜를 세지 않는다(§178)★ 서버 `hours_today` 를 그대로 옮기는
                          한 벌이다 — 평소와 같은 날·시간표를 모르는 venue·아직 못 받은 회·
                          그 줄이 응답에 없는 회는 **전부 0픽셀**이다. */}
                      {(() => {
                        const todayNote = scheduledVenueTodayNote(assetClass, venuePick, venueRows)
                        if (!todayNote) return null
                        return (
                          <p className="mt-1 text-[0.625rem] leading-snug text-warn font-semibold break-words">{todayNote}</p>
                        )
                      })()}
                      {/* ★고른 칸이 이 계좌의 증권사로 통하는지 대조해서 말한다★
                          기본값 `auto`(SOR)는 20:00 까지 주문을 내는데, 그 계좌의 증권사가
                          넥스트레이드 회원이 아니면 15:30 이후 주문이 거절되고 3연속이면
                          서킷브레이커가 전략을 영구 정지시킨다 — 자동 재개가 없다.
                          등록 폼(`StrategyForm`)·진행중 카드는 이미 이 대조를 하는데 이
                          팝오버만 0건이라, 여기서 등록한 고객은 «고르는 그 자리»에서 한
                          글자도 못 들었다(BACKLOG ㋐-2ᵃ¹ᵃᵛ³ᵃ¹ᵃ³ᵇ).
                          판정은 `nxtVenueNote` 한 벌에 있다 — 화면에서 계산하지 않는다.
                          조회가 아직 오는 중이면 아무것도 안 그리고, **실패로 끝났으면**
                          「확인하지 못했습니다」 라고 적는다 — 회원인지 아닌지는 단정하지
                          않는다(§178). */}
                      {(() => {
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
                          <div className="mt-1.5 bg-loss/10 border border-loss/40 rounded-md px-2.5 py-1.5 text-[0.625rem] text-loss leading-relaxed">
                            ⚠ {note.text}
                          </div>
                        ) : (
                          <p className="mt-1.5 text-[0.625rem] leading-snug text-slate-400">{note.text}</p>
                        )
                      })()}
                    </div>
                  )}

                  {/* 붙을 수 없는 증권사로 만들어진 계좌 — 등록해도 주문이 한 건도 안 나간다.
                      ★경고색을 쓴다★ 아래 `unloaded`·`unlinked` 와 달리 고객이 지금 할 일이
                      있다(다른 계좌를 고른다). */}
                  {deadReason && (
                    <div className="mt-2 rounded-md px-2.5 py-1.5 text-[0.625rem] leading-relaxed bg-warn/10 border border-warn/30 text-warn">
                      {deadReason}
                    </div>
                  )}
                  {/* 미연결/미로그인/못 읽음 정직 안내 (조각 ㋿⁹⁷) */}
                  {!canRegister && !deadActive && (
                    /* ★경고색은 고객이 할 일이 있을 때만★ 아직 못 읽은 것(`unloaded`)·아직 연결
                       전인 것(`unlinked`)은 고객 잘못이 아니다 — 평범한 안내색으로 둔다
                       (`RegisterConfirmModal` 과 같은 규칙). */
                    <div className={`mt-2 rounded-md px-2.5 py-1.5 text-[0.625rem] leading-relaxed ${
                      targetView.kind === 'unloaded' || targetView.kind === 'unlinked'
                        ? 'bg-navy-800/60 border border-navy-600 text-slate-300'
                        : 'bg-warn/10 border border-warn/30 text-warn'
                    }`}>
                      {targetView.text}
                      {' '}전략은 사용자 등록 + 사전동의 시에만 예약됩니다 — 자동매매 아님.
                    </div>
                  )}

                  {/* 법적 문구 (팝오버 안, 작게·회색) */}
                  <p className="mt-2 text-[0.5625rem] text-slate-500 leading-tight">
                    ⚠️ AI 포착종목은 매수 추천이 아니며, 투자 판단과 그 결과(수익·손실)의 책임은 투자자 본인에게 있습니다.
                    조건 도달 시 시스템트레이딩으로 예약 실행됩니다(사전동의는 매일 1회).
                  </p>

                  {/* [예] [아니오] */}
                  <div className="mt-3 flex items-center gap-2">
                    <button
                      type="button"
                      disabled={submitting || !canRegister}
                      onClick={() => handleRegister(it)}
                      className="flex-1 py-2 bg-alpha-500 hover:bg-alpha-600 text-white text-sm font-bold rounded-lg transition-colors disabled:opacity-50"
                    >
                      {submitting ? '등록 중...' : '예'}
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => setConfirmItem(null)}
                      className="flex-1 py-2 bg-navy-800 hover:bg-navy-700 border border-navy-600 text-slate-300 text-sm rounded-lg transition-colors disabled:opacity-50"
                    >
                      아니오
                    </button>
                  </div>
                </>
              )
            })()}
          </div>
        </div>
      )}
    </div>
  )
}

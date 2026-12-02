// S12 — 조건검색 결과 행 [예/아니오] 간편등록 미니모달
// AIRecommendations.tsx 의 등록 미니모달 패턴 재사용 — createScheduled(사전동의) 흐름.
// ⚠️ 법적: 조건 충족 → 자동 주문 경로 없음. 사용자가 [예]를 눌러야만
//    기존 ScheduledStrategy(사전동의 시스템트레이딩) 경로로 등록된다.
import { useEffect, useMemo, useState } from 'react'
import { createScheduled, emitStrategyRefresh, fetchMyLicense, fetchVenuesMeta, getAuthToken, type VenueHoursRowDto } from '../../api/backend'
import { consentSignature } from '../../lib/consent'
import { DCA_CAP_PREFILL_NOTE, dcaCapPrefillApplies } from '../../lib/dcaPreviewText'
import { strategySubmitFailNote } from '../../lib/strategySubmitFail'
import { registerTargetView } from '../../lib/registerTargetView'
import { sizeUnitText } from '../../lib/sizeUnitText'
import { useAppStore } from '../../store/useAppStore'
import { useEnvSettingsStore } from '../../store/useEnvSettingsStore'
import { brokerAssetClass, type AssetClass } from '../../types'
import { toastSuccess, toastError } from '../Toast'
import type { ScanResultItem } from './conditionApi'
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
import { pickLiveRegisterTarget } from '../../lib/liveRegisterTarget'
import { envSentHalfSellPct } from '../../lib/envHalfSellEntry'
import { envHalfSellRegisterNote } from '../../lib/envHalfSellNote'
import { envSentRecursive, envSentRecursiveMaxCycles } from '../../lib/envRecursiveEntry'
import { dcaTierAmounts } from '../../lib/dcaPreview'
import { strategyDailyOrderLimitNote, strategyOrderLimitNote } from '../../lib/strategyOrderLimitNote'
import { strategyDepositNote } from '../../lib/strategyDepositNote'

// 셀렉트 한 벌 — 등록 폼(`StrategyForm.tsx` `selCls`)·AI 포착 팝오버와 같은 꼴로 둔다.
const SEL_CLS =
  'min-w-0 bg-navy-800 border border-navy-600 rounded-md px-2 py-1 text-xs text-slate-100 focus:outline-none focus:border-alpha-500'

// 자산군별 사이즈 단위 (AIRecommendations 와 동일 정합)
function sizeTypeFor(ac: AssetClass): 'krw' | 'usdt' | 'shares' {
  if (ac === 'kr_futures' || ac === 'kr_options') return 'shares'
  return (ac === 'stock' || ac === 'crypto') ? 'krw' : 'usdt'
}

// 종목의 시장 → 그 종목을 실제로 담을 수 있는 인스턴스 자산군.
// ★활성 인스턴스를 그대로 쓰면 안 된다★ 백엔드는 asset_class 가 인스턴스와 맞는지만
// 보고 심볼이 그 시장 것인지는 보지 않는다. 국내주식 인스턴스가 활성인 채로 AAPL 행의
// [등록]을 누르면 등록은 성공하고 체결만 조용히 안 된다.
const REQUIRED_ASSET_CLASS: Record<ScanResultItem['asset'], AssetClass> = {
  stock: 'stock',
  us_stock: 'us_stock',
  coin: 'crypto',        // 조건검색 코인은 업비트 원화마켓(KRW-BTC) — 글로벌 현물/선물이 아니다
}
const ASSET_CLASS_LABEL: Partial<Record<AssetClass, string>> = {
  stock: '국내주식',
  us_stock: '해외주식',
  crypto: '코인',
}
function acOf(inst: { assetClass?: AssetClass; brokerType: string }): AssetClass {
  return inst.assetClass ?? brokerAssetClass(inst.brokerType)
}

interface Props {
  item: ScanResultItem
  conditionName: string    // 어떤 조건식으로 포착됐는지 (등록 note 에 기록)
  onClose: () => void
}

export default function RegisterConfirmModal({ item, conditionName, onClose }: Props) {
  const [submitting, setSubmitting] = useState(false)
  /* 이 전략이 **몇 시까지 조건을 보고 주문을 낼지**(국내주식만). 등록 폼
     (`StrategyForm.tsx`)·AI 포착 팝오버와 **같은 표**에서 고른다 — 시간표를 여기서
     다시 적지 않는다. 기본값 `auto` 는 이 화면이 여태 이 필드를 안 보내서 백엔드가
     넣던 값이라, 안 건드린 고객의 등록은 한 글자도 달라지지 않는다. */
  const [venue, setVenue] = useState<ScheduledVenueFormChoice>(SCHEDULED_VENUE_DEFAULT)
  /* 서버가 준 넥스트레이드 회원 증권사 id 목록(`GET /api/venues`).
     ★`null` 은 「비회원」이 아니라 **아직 모른다**★ — 그동안은 한 글자도 안 그린다(§178). */
  const [nxtMembers, setNxtMembers] = useState<string[] | null>(null)
  /* 그 `null` 이 「아직 오는 중」과 「받기 실패」를 겹쳐 쥐고 있었다 — 실패한 회에도
     화면이 «오는 중»처럼 침묵했다. 재시도가 없으니 그 침묵은 모달이 닫힐 때까지다.
     등록 폼(`StrategyForm`)이 이미 가르는 그 칸을 여기에도 둔다. */
  const [nxtMembersFailed, setNxtMembersFailed] = useState(false)
  /* ★그 날만 다른 시간표를 ⟪서버에게⟫ 묻는다 — 셀렉트의 숫자는 평소 표다★
     아래 셀렉트가 적는 시간표 글자는
     `scheduledVenueChoiceLabel`, 곧 `lib/scheduledVenue` 의 `VENUE` 표 —
     **평소 표**다. 특례일(수능)에는 엔진이 보는 그 날 표와 갈린다. 판정·문장은
     `scheduledVenueTodayNote` 한 벌이 쥐고(등록 폼 `StrategyForm`·PC 전략 카드
     셋·폰 「🏛 거래소 정보」와 같은 함수·같은 문장) 조회는 이 모달이 이미 치던
     `GET /api/venues` **그 한 번**이다(`fetchVenuesMeta` — 새 라우트 0개). */
  const [venueRows, setVenueRows] = useState<VenueHoursRowDto[] | null>(null)
  /* ★라이선스 종목당 주문 한도 — 등록 «전에» 읽는다 (조각 `ᵈʳᵛ-ᶜⁿᵈᵒʳᵈˡⁱᵐ`)★
     이 화면은 환경설정 값으로 **1회 투입·차수·배수를 전부 스스로 정해** 등록한다.
     그 금액이 등급 한도를 넘으면 엔진이 주문마다 막는데(`_limit_blocks_buy`),
     여기에는 그 수를 읽는 자리가 ⟪0곳⟫ 이라 고객은 「전략 등록 완료」만 들었다.
     ★읽기 한 칸뿐이다★ 저장되는 값 0글자 · 등록을 막지 않는다 · 못 읽으면 침묵한다. */
  const [perStockLimit, setPerStockLimit] = useState<number | null>(null)
  /* 엔진은 한도를 ★둘★ 로 센다 — 「일일 매수 한도」도 같은 응답에서 함께 읽는다
     (조각 `ᵈʳᵛ-ᵈˡʸˡⁱᵐᶜᵘᵐ`). 엔진은 종목당을 통과한 주문을
     `used + amount > limits["daily"]` 로 ★한 번 더★ 막는다. 이 창은 차수·배수를
     환경설정 값으로 스스로 정해 등록하므로, 차수별로는 종목당을 한 번도 안
     넘으면서 같은 날 누계로는 일일 한도를 넘는 회가 바로 난다. */
  const [dailyLimit, setDailyLimit] = useState<number | null>(null)
  /* ★오늘 이미 매수에 쓴 금액★ 도 같은 응답에서 함께 읽는다(조각 `ᵈˡʸˡⁱᵐᶜᵘᵐ` ㊀′).
     엔진이 일일 한도를 막을 때 세는 `used` 와 ★같은 함수★ 에서 온다
     (`services/daily_buy_usage.daily_buy_used_krw`). 이 칸이 없던 동안 이 창은
     늘 ⟪바닥⟫(「오늘 다른 주문이 0원이어도」) 에서만 말했고, 오늘 이미 80만원을
     쓴 체험판 고객에게 ★1차부터 막히는데 「3차부터」★ 라고 적었다.
     ★`null` 로 둔다★ 못 쟀거나 낡은 백엔드면 `null` 이고 그때는 종전 문장 그대로다 —
     0 으로 떨어뜨리면 ⟪재 보니 0원⟫ 이라는 거짓이 된다. */
  const [usedTodayKrw, setUsedTodayKrw] = useState<number | null>(null)

  const instances = useAppStore((s) => s.instances)
  const activeInstanceId = useAppStore((s) => s.activeInstanceId)
  // ★목록을 읽어 봤는지까지 봐야 «없다» 고 말할 수 있다★ (조각 ㋿⁹⁶ — lib/registerTargetView.ts 머리주석)
  const instancesLoaded = useAppStore((s) => s.instancesLoaded)
  /* ★예수금 넷 — 등록 폼·AI 포착 창이 보는 ⟪같은 스토어 칸⟫ 이다(새 조회 0회)★
     브리지 `/balance` 가 이미 채워 둔 값이고 주문 패널 기준 상자·% 버튼이 보는 그 값
     그대로다 — 이 줄을 위해 새 라우트를 두드리지 않는다. 선택자로 하나씩 읽어
     호가 틱마다 이 모달이 다시 그려지지 않게 한다(폼과 같은 규율). */
  const deposit = useAppStore((s) => s.deposit)
  const depositLoaded = useAppStore((s) => s.depositLoaded)
  const depositField = useAppStore((s) => s.depositField)
  const bridgeAccountNo = useAppStore((s) => s.bridgeAccountNo)
  const env = useEnvSettingsStore((s) => s.settings)   // 환경설정 = 등록 기본값

  const activeInst = useMemo(
    () => instances.find((i) => i.id === activeInstanceId) ?? instances[0],
    [instances, activeInstanceId],
  )

  // 구버전 서버는 asset 을 주지 않는다 — 그때만 예전처럼 활성 인스턴스를 따른다.
  const requiredClass: AssetClass | undefined = item.asset
    ? REQUIRED_ASSET_CLASS[item.asset]
    : undefined

  /* 종목의 시장과 맞는 계좌를 고른다. 활성 계좌가 맞으면 그것, 아니면 연결된 계좌 중
     맞는 것. 없으면 null — 등록을 막고 무엇이 필요한지 말한다(조용한 미체결 금지).
     ★2026-09-20 · BACKLOG ᵈʳᵛ-a²ᵃ — «주문이 안 나가는 증권사» 는 건너뛴다★
     자산군이 맞아도 유안타·NXT·대신 같은 계좌를 고르면 등록은 200 으로 성공하고
     조건이 도달해도 엔진이 `broker is None` 으로 떨어진다. 고르개 한 벌
     (`pickLiveRegisterTarget`)이 그 갈래를 건너뛰고, 전부 그런 계좌뿐이면 왜인지를 준다. */
  const { target: targetInst, deadLine } = useMemo(() => {
    if (!requiredClass) return pickLiveRegisterTarget({ candidates: activeInst ? [activeInst] : [], active: activeInst })
    return pickLiveRegisterTarget({
      candidates: instances.filter((i) => !!i.backendId && acOf(i) === requiredClass),
      active: activeInst,
    })
  }, [instances, activeInst, requiredClass])

  const assetClass: AssetClass = requiredClass ?? (activeInst ? acOf(activeInst) : 'stock')
  const sizeType = sizeTypeFor(assetClass)
  const canRegister = !!getAuthToken() && !!targetInst?.backendId
  // 활성 계좌가 아닌 다른 계좌로 등록되는 경우 — 어디로 들어가는지 먼저 알린다.
  const switchedInst = !!targetInst && !!activeInst && targetInst.id !== activeInst.id
  const marketLabel = requiredClass ? (ASSET_CLASS_LABEL[requiredClass] ?? requiredClass) : ''
  // 등록할 수 없을 때 **무슨 말을 하는가**. 판정은 화면에서 떼어 순수 함수로 둔다 —
  // 목록을 아직 못 읽은 것을 '연결되어 있지 않습니다 · 추가하세요' 로 말하지 않기 위해서다.
  const targetView = registerTargetView({
    authed: !!getAuthToken(),
    hasTarget: !!targetInst?.backendId,
    totalCount: instances.length,
    linkedCount: instances.filter((i) => !!i.backendId).length,
    loaded: instancesLoaded,
    itemName: item.name,
    marketLabel: requiredClass ? marketLabel : undefined,
    deadLine,
  })

  // 환경설정 기반 기본값 — 합리적 범위 클램프 (AIRecommendations 와 동일 로직)
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
  const dropPct = clamp(Number(env.dropPct) || 5, 0, 50)
  const tiers = clamp(Math.round(env.maxTiers ?? 3), 1, 10)
  const multiplier = clamp(Number(env.multiplier) || 1, 1, 10)
  const takeProfit = clamp(Number(env.targetPct) || 5, 0.1, 100)
  const stopLoss = clamp(Number(env.stopLossPct) || 7, 0.1, 100)
  // ★원 금액을 환율 없이 옮기지 않는다★ `perStockBuyLimit` 은 useEnvSettingsStore.ts:23 이
  // '(원, 빈값=무제한)' 으로 못박은 원화 금액이다. 그런데 조건검색 결과에는 해외주식이 실린다
  // (condition_engine.py:870 이 us_stock 을 태그한다) — 그 행은 sizeType 이 'usdt' 라
  // 500,000(원) 이 그대로 '1회 투입 500,000$' 로 등록됐다(기본값은 100). 등록 폼이 이미 쓰는
  // 한 벌(StrategyForm.tsx:130·781 — dcaCapPrefillApplies + DCA_CAP_PREFILL_NOTE)을 그대로 쓴다.
  const capPrefills = dcaCapPrefillApplies(assetClass)
  // 접수 시간대(KRX·NXT)는 국내주식의 것이다 — 엔진도 `asset_class != 'stock'` 이면
  // 아무것도 안 한다(`_kr_offhours_note`). 그 밖의 자산군에는 보내지 않는다.
  const isStock = assetClass === 'stock'

  /* 넥스트레이드 회원 목록을 한 번만 받아 둔다 — 이 모달은 고객이 [등록] 을 누른
     뒤에만 뜨므로 조회가 상시로 나가지 않는다(저사양 PC).
     ★실패해도 등록을 막지 않는다★ 다만 실패했다는 사실은 버리지 않고 아래 대조가
     「확인하지 못했습니다」 까지 말한다 — 모르는 것을 「없다」로 바꿔 적지 않는다(§178). */
  useEffect(() => {
    if (!isStock || nxtMembers !== null) return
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
  }, [isStock, nxtMembers])

  /* 한도는 모달이 열릴 때 한 번만 받는다 — 이 모달은 고객이 행의 [등록] 을 누른
     뒤에만 뜨므로 상시 조회가 아니다(등록 폼 `StrategyForm.tsx:612` 와 같은 꼴).
     실패하면 `null` 로 남고 그 회에는 ★0픽셀★ 이다(§178). */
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

  /* 고르게 해 줄 접수 시간대 세 칸은 **회원 여부와 무관하게 언제나** 선다
     (`scheduledVenueFormChoices` docstring ⓐⓑⓒ — 회원 목록은 백엔드가 «정보용»
     이라 적어 둔 것이라, 그것으로 칸을 숨기면 목록에 안 뜨는 회원 고객과 조회가
     한 번 실패한 고객까지 막는다). 위험은 막는 대신 **칸 아래 `nxtVenueNote` 경고**
     로 말한다.
     등록 폼(`StrategyForm`)과 **같은 두 함수**를 쓴다.
     ★활성 계좌가 아니라 `targetInst` 로 판정한다★ 이 모달은 종목의 시장에 맞는 계좌를
     따로 골라 등록한다 — 활성 계좌로 재면 등록되지도 않을 계좌를 보고 칸을 여는 셈이다.
     `venuePick` 은 «화면에 서 있는 값» 이라 칸이 사라진 뒤 `nxt` 가 남아 가지 않는다. */
  const venueChoices = scheduledVenueFormChoices()
  const venuePick = scheduledVenueFormValue(venue, venueChoices)

  const perStock = capPrefills ? (Number(env.perStockBuyLimit) || 0) : 0
  const entrySize = perStock > 0 ? perStock : (sizeType === 'krw' ? 500000 : sizeType === 'shares' ? 1 : 100)
  const showCapNote = !capPrefills && (env.perStockBuyLimit || '').trim() !== ''

  /* ★이 간편등록이 «한도에 걸려 한 주도 못 사는 전략» 인가★ 판정은
     `lib/strategyOrderLimitNote` 한 벌이고 등록 폼·폰과 **같은 문장**이다.
     비교는 엔진과 같은 **주문 단위**(회차별 투입금)다 — 합계로 견주지 않는다.
     ★가격이 없어도 센다★ 이 화면은 시장가 진입이라 `computeDcaPreview` 로는 표가
     안 그려지지만, 회차별 투입금은 진입가와 무관하게 이미 정해져 있다
     (`dcaTierAmounts` 머리주석). 등록되는 회차·배수(`tiers`·`multiplier`)를 그대로
     쓴다 — 화면이 등록될 전략과 다른 계획으로 셈하지 않는다.
     ★`targetInst` 로 판정한다★ 이 모달은 종목의 시장에 맞는 계좌를 따로 골라
     등록하므로 활성 계좌의 모의 여부로 재면 엉뚱한 계좌를 보는 셈이다. */
  const limitNoteInput = {
    tierAmounts: dcaTierAmounts({ perTierAmount: entrySize, multiplier, tiers }),
    amountKnown: sizeType !== 'shares',
    sizeType,
    perStockLimit,
    dailyLimit,
    usedTodayKrw,
    isMock: targetInst ? targetInst.isMock : null,
  }
  const orderLimitNote = strategyOrderLimitNote(limitNoteInput)
  /* ★두 줄은 서로를 가리지 않는다★ 위 줄은 ⟪그 차수 하나가 종목당 한도를
     넘는다⟫ 를, 이 줄은 ⟪차수별로는 넘지 않는데 같은 날 누계가 일일
     한도를 넘는다⟫ 를 말한다. ★둘이 같은 입력 객체를 본다★ 갈라지면 한
     화면이 서로 다른 계획으로 셈하는 셈이다. */
  const dailyLimitNote = strategyDailyOrderLimitNote(limitNoteInput)

  /* ★⟪이 계좌에 그 돈이 있는가⟫ 를 [예] 전에 말한다 (조각 `ᵈʳᵛ-ᶜⁿᵈᵈᵉᵖ`)★
     ★엔진은 돈을 ⟪한 번도⟫ 보지 않는다★ `scheduled_strategy_engine.py` 에
     `deposit`·「예수금」 grep ⇒ 0건 — 돈이 없으면 ⟪증권사가 거절할 때⟫ 알게 된다.
     위 두 줄은 ⟪등급 한도⟫ 를 보고 이 줄은 ⟪지갑⟫ 을 본다 — 한도 안인 금액도 계좌에
     돈이 없으면 한 주도 안 산다.
     ★이 창은 폼보다 ⟪모자라는 꼴⟫ 이 더 잘 생긴다★ 고객이 이 모달에서 고치는 칸은
     접수 시간대뿐이고 ‹1회 투입›·회차·배수는 전부 ⟪환경설정 기본값⟫ 이 그대로 실린다
     (`entrySize`·`tiers`·`multiplier`) — 실제로 나갈 돈은 그 금액의 배수 누계라
     고객이 셈한 적이 없다.
     ★판정·문장·셈을 등록 폼과 ⟪같은 한 벌⟫ 에서 가져온다★ `strategyDepositNote`
     하나뿐이고 이 창에 `if` 0건 · 새 문장 0글자다. 차수 금액은 위 한도 두 줄이 보는
     ⟪같은 객체⟫(`limitNoteInput`)를 읽는다 — 따로 셈했으면 한 화면이 두 수로 말하는 셈이다.
     ★`targetInst` 로 견준다★ 이 모달은 종목의 시장에 맞는 계좌를 ⟪따로 골라⟫ 등록한다
     (활성 계좌가 아닐 수 있다 — `switchedInst`). 활성 계좌번호로 재면 등록되지도 않을
     계좌의 예수금을 보고 말하는 셈이다. 화면이 「등록 계좌: … (계좌번호)」 로 적는
     ★그 계좌★ 가 이 줄이 견주는 계좌다.
     ★모르면 0픽셀이다(§178)★ 금액 모름(계약 수)·달러 계좌(해외주식 행)·국내주식 아님·
     예수금 미수신·★브리지가 칸 이름을 안 밝힘★(옛 브리지의 ⟪계좌 총액⟫ 을 예수금이라
     부르지 않는다)·★브리지가 다른 계좌에 로그인해 있음★·넘치지 않음 ⇒ 전부 `null`.
     ★막지 않는다★ 등록 잠금 0줄 · 보내는 본문 0글자 변동. 예수금은 조회 ⟪시점⟫ 의
     값이고 차수는 며칠에 걸쳐 나간다 — 막으면 낼 수 있는 고객이 못 낸다. 판정은
     증권사가 한다. */
  const depositNote = strategyDepositNote({
    tierAmounts: limitNoteInput.tierAmounts,
    amountKnown: limitNoteInput.amountKnown,
    sizeType: limitNoteInput.sizeType,
    assetClass,
    deposit: depositLoaded ? deposit : null,
    depositLoaded,
    depositField,
    accountNo: targetInst?.accountNo ?? null,
    bridgeAccountNo,
  })

  /* ★이 등록이 ⟪절반익절⟫ 인지를 [등록] 전에 말한다★ 이 화면에는 보유수량 칸이 0개라
     어제까지 고객은 환경설정을 따로 열어 보지 않으면 자기 전략이 목표선에서 절반만
     파는지 전량 청산인지 ★읽을 자리가 0곳★ 이었다(조각 `ᵈʳᵛ-ᵉⁿᵛʰˢⁿᵒᵗᵉ`).
     ★등록이 싣는 그 값으로 센다★ `half_sell_pct` 에 넘기는 것과 ⟪같은 `takeProfit`⟫ 을
     넘긴다 — 화면이 등록될 전략과 다른 선을 적지 않는다. 문장은 `envHalfSellNote`
     한 벌이고 실리지 않는 회는 `null`(0픽셀)이다. */
  const halfSellNote = envHalfSellRegisterNote(env, takeProfit)

  const handleRegister = async () => {
    if (!getAuthToken()) { toastError('로그인이 필요합니다'); return }
    if (!targetInst?.backendId) {
      // 안내 상자와 같은 말을 쓴다 — 같은 원인에 두 가지 말을 하지 않는다.
      toastError(targetView.text)
      return
    }
    setSubmitting(true)
    try {
      await createScheduled({
        instance_id: targetInst.backendId,
        asset_class: assetClass,
        symbol: item.code,
        symbol_name: item.name,
        // 국내주식이 아니면 JSON 에 안 실린다 = 오늘과 같은 요청.
        venue: isStock ? venuePick : undefined,
        // 진입은 시장가(즉시 감시 진입) — 조건검색 포착 시점 기준 간편 등록.
        entry_condition_type: 'market',
        entry_value: 0,
        entry_size_type: sizeType,
        entry_size_value: entrySize,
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
        dca_max_tiers: tiers,
        dca_drop_pct: dropPct,
        dca_multiplier: multiplier,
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
        // 동의는 매일 1회 DailyLaunchModal 로 일원화. 서명은 형제 둘(`AIRecommendations` ·
        // `StrategyForm`)과 같은 `consentSignature()` 한 벌 — 실제 동의 일자를 싣는다.
        consent_accepted: true,
        consent_signature: consentSignature(),
        note: `조건검색 간편등록 (${conditionName})`,
      })
      toastSuccess(`전략 등록 완료 — ${item.name} · 조건 도달 시 시스템트레이딩`)
      emitStrategyRefresh()
      onClose()
    } catch (e) {
      // 같은 `createScheduled` 를 부르는 형제 둘(`AIRecommendations.tsx:169` ·
      // `StrategyForm.tsx:619`)과 **같은 한 벌**을 쓴다 — 그래야 백엔드가 거절한 사유
      // (`진입 사이즈는 0보다 커야 합니다.` 등)가 내부 API 경로와 JSON 껍데기 안에
      // 묻히지 않고, 같은 전략을 세 화면·두 기기에서 등록하는 고객이 같은 말을 읽는다
      // (폰 `alpha-mobile/src/lib/strategySubmitFail.ts` 와 한 벌).
      toastError(`등록 실패: ${strategySubmitFailNote(e)}`)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
      onClick={() => !submitting && onClose()}
    >
      <div
        className="w-[340px] max-w-[92vw] max-h-[90vh] overflow-y-auto rounded-lg border border-alpha-500/40 bg-navy-900 shadow-xl p-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-1.5 mb-2">
          <span className="text-xs font-bold text-alpha-400">🔍 조건검색 간편 등록</span>
        </div>
        <p className="text-sm text-slate-100 leading-relaxed">
          <b className="text-alpha-200">{item.name}</b> 을(를){' '}
          <b className="text-alpha-200">-{dropPct}% 하락 시 {tiers}차수 {multiplier}배수</b>로
          {' '}전략매매 등록하시겠습니까?
        </p>
        <p className="mt-1.5 text-xxs text-slate-400 font-mono">
          목표선 +{takeProfit}% · 손절선 -{stopLoss}% · 진입 시장가 · 만료 5일
        </p>

        {/* ★「목표선 +N%」 를 적은 그 줄 바로 아래★ — 이 줄이 설명하는 수가 거기 있다.
            경고색이 아니라 ⟪사실⟫ 색이다(`nxtVenueNote` 의 info 갈래와 같은 자리) —
            고객이 고쳐 둔 값이 그대로 실린다는 말이라 할 일이 생기는 것이 아니다. */}
        {halfSellNote && (
          <p className="mt-1 text-[0.625rem] text-slate-400 leading-snug">{halfSellNote}</p>
        )}
        <p className="mt-1 text-[0.625rem] text-slate-500">
          포착 조건식: {conditionName}
          {' · '}등록 계좌: {targetInst ? `${targetInst.brokerName} (${targetInst.accountNo || '-'})` : '미연결'}
          {` · 1회 투입 ${entrySize.toLocaleString()}${sizeUnitText(sizeType, assetClass)}`}
        </p>

        {/* ★「1회 투입 …」 을 적은 그 줄 바로 아래★ — 고객이 보는 금액이 거기 있다.
            등록을 막지 않고, 실계좌에서 그 금액이 전송되지 않는다는 사실만 적는다. */}
        {orderLimitNote && (
          <div className="mt-2 bg-warn/10 border border-warn/30 rounded-md px-2.5 py-1.5 text-[0.625rem] text-warn leading-relaxed">
            {orderLimitNote}
          </div>
        )}

        {/* ★일일 매수 한도 줄 — 종목당 줄 바로 아래 · 같은 상자 꼴★
            등록 폼(`StrategyForm`)이 두 줄을 그 순서로 세우는 것과 같다
            (조각 `ᵈʳᵛ-ᵈˡʸˡⁱᵐᶜᵘᵐ`). */}
        {dailyLimitNote && (
          <div className="mt-2 bg-warn/10 border border-warn/30 rounded-md px-2.5 py-1.5 text-[0.625rem] text-warn leading-relaxed">
            {dailyLimitNote}
          </div>
        )}

        {/* ★예수금 줄 — 한도 둘 바로 아래 · 같은 상자 꼴★ 등록 폼
            (`StrategyForm.tsx:1673`)·AI 포착 창이 세우는 순서와 ★같다★. 한도 줄과 다른
            사실을 말하므로 한 자리에 함께 설 수 있다 — 위는 ⟪등급 한도⟫, 이것은
            ⟪지갑⟫ 이다. 자리도 「… 1회 투입 N원」 을 적은 줄 아래라 고객이 고칠
            금액(환경설정 ‹종목당 매수금액›)이 바로 거기 있다. */}
        {depositNote && (
          <div className="mt-2 bg-warn/10 border border-warn/30 rounded-md px-2.5 py-1.5 text-[0.625rem] text-warn leading-relaxed">
            {depositNote}
          </div>
        )}

        {/* 주문 접수 시간대(국내주식) — 엔진이 이 값으로 «몇 시까지 조건을 보고 주문을
            낼지» 를 가른다(`_kr_offhours_note`). 이 화면은 여태 이 값을 안 보내서 여기서
            등록한 전략은 **전부 `auto`** 였고, 그래서 15:30 에 장이 닫힌 뒤에도 20:00 까지
            주문이 나갔다 — 상태바는 그 시간에 「장 마감」이라고 적는다. 등록 폼·AI 포착
            팝오버에는 이 칸이 있는데 조건검색 간편등록에는 없어서, 여기로 등록한 고객만
            정규장으로 좁힐 길이 0건이었다.
            ★체결 거래소를 지정하는 칸이 아니다★ 실제 체결 장소는 증권사가 정한다.
            그렇게 말하면 없는 기능을 있다고 적는 것이 된다(§178).
            ★고를 값·글자는 `scheduledVenue` 한 벌에서 뽑는다★ 시간표를 이 화면에서
            다시 적으면 등록 폼과 조용히 갈린다. */}
        {isStock && (
          <div className="mt-2">
            <label className="block text-[0.625rem] text-slate-400 mb-0.5" htmlFor="cond-venue">주문 접수</label>
            <select
              id="cond-venue"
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
                서킷브레이커가 전략을 영구 정지시킨다 — 자동 재개가 없다. 등록 폼·AI
                포착 팝오버는 이미 이 대조를 하는데 조건검색 간편등록만 0건이라,
                여기로 등록한 고객은 «고르는 그 자리»에서 한 글자도 못 들었다.
                판정은 `nxtVenueNote` 한 벌에 있다 — 화면에서 계산하지 않는다.
                조회가 아직 오는 중이면 아무것도 안 그리고, **실패로 끝났으면**
                「확인하지 못했습니다」 라고 적는다 — 회원인지 아닌지는 단정하지
                않는다(§178). */}
            {(() => {
              const note = nxtVenueNote({
                assetClass,
                venue: venuePick,
                brokerType: targetInst?.brokerType,
                members: nxtMembers,
                membersFailed: nxtMembersFailed,
                label: nxtVenueLabel(targetInst),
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

        {/* 매수상한을 안 옮긴 이유 — 등록 폼(StrategyForm:781)과 같은 문장 한 벌 */}
        {showCapNote && (
          <div className="mt-2 bg-navy-800 border border-navy-600 rounded-md px-2.5 py-1.5 text-[0.625rem] text-slate-400 leading-relaxed">
            {DCA_CAP_PREFILL_NOTE}
          </div>
        )}

        {/* 활성 계좌와 다른 계좌로 들어가는 경우 — 먼저 알린다 */}
        {canRegister && switchedInst && (
          <div className="mt-2 bg-alpha-500/10 border border-alpha-500/30 rounded-md px-2.5 py-1.5 text-[0.625rem] text-alpha-200 leading-relaxed">
            {item.name} 은(는) {marketLabel} 종목이라 현재 활성 계좌가 아닌{' '}
            <b>{targetInst?.brokerName}</b> ({marketLabel}) 계좌로 등록됩니다.
          </div>
        )}

        {/* 미연결/미로그인/자산군 불일치 정직 안내 */}
        {!canRegister && (
          /* ★경고색은 고객이 할 일이 있을 때만★ 아직 못 읽은 것(`unloaded`)·아직 연결 전인
             것(`unlinked`)은 고객 잘못이 아니다 — 그때는 평범한 안내색으로 둔다(조각 ㋿⁹⁶). */
          <div className={`mt-2 rounded-md px-2.5 py-1.5 text-[0.625rem] leading-relaxed ${
            targetView.kind === 'unloaded' || targetView.kind === 'unlinked'
              ? 'bg-navy-800/60 border border-navy-600 text-slate-300'
              : 'bg-warn/10 border border-warn/30 text-warn'
          }`}>
            {targetView.text}
            {' '}전략은 사용자 등록 + 사전동의 시에만 예약됩니다 — 조건 충족만으로 주문하지 않습니다.
          </div>
        )}

        {/* 법적 문구 (§178) */}
        <p className="mt-2 text-[0.5625rem] text-slate-500 leading-tight">
          ⚠️ 조건검색 결과는 매수추천이 아니며, 투자 판단과 그 결과(수익·손실)의 책임은 투자자 본인에게 있습니다.
          조건 도달 시 시스템트레이딩으로 예약 실행됩니다(사전동의는 매일 1회).
        </p>

        {/* [예] [아니오] */}
        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            disabled={submitting || !canRegister}
            onClick={handleRegister}
            className="flex-1 py-2 bg-alpha-500 hover:bg-alpha-600 text-white text-sm font-bold rounded-lg transition-colors disabled:opacity-50"
          >
            {submitting ? '등록 중...' : '예'}
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="flex-1 py-2 bg-navy-800 hover:bg-navy-700 border border-navy-600 text-slate-300 text-sm rounded-lg transition-colors disabled:opacity-50"
          >
            아니오
          </button>
        </div>
      </div>
    </div>
  )
}

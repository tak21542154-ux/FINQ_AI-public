/**
 * ImageProposeModal — 종목명 이미지 OCR → 다종목 배치 전략등록 (2026-07)
 *
 * 회사가 '종목명 이미지'를 올리면 → 백엔드가 OCR로 종목명 추출 → 종목코드 매칭 →
 * 종목별 전략 제안(실지표 파생) → "N개 종목 전부 등록하시겠습니까?" 를
 *   ① 텔레그램 배치 [예]/[아니오] (백엔드가 발송)
 *   ② 인앱 [예]/[아니오]        (이 모달 — 텔레그램과 동일 결과: 예약매매 일괄 등록)
 * 로 확인받아 한 번에 일괄 등록한다.
 *
 * OCR 엔진(pytesseract/easyocr) 미설치 환경에서는 '종목명 텍스트' 입력으로 폴백 가능.
 *
 * ⚠️ 정직 원칙(§178): 제안값은 실지표 파생 참고 파라미터. 매수추천·수익보장·자동매매 아님.
 *    등록은 사용자가 [예]로 명시 동의할 때만. 신규 '주문' 실행 없음 — 예약매매 '등록'까지만.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  postImagePropose,
  createScheduled,
  fetchMyLicense,
  emitStrategyRefresh,
  fetchVenuesMeta,
  getAuthToken,
  type ImageProposeResponse,
  type ImageProposeItem,
  type VenueHoursRowDto,
} from '../../api/backend'
import { useAppStore } from '../../store/useAppStore'
import { useEnvSettingsStore } from '../../store/useEnvSettingsStore'
import { type AssetClass } from '../../types'
import { toastSuccess, toastError, toastInfo } from '../Toast'
import { apiErrorText } from '../../lib/apiErrorText'
import { strategyValidationNote } from '../../lib/strategySubmitFail'
import { consentSignature } from '../../lib/consent'
import { batchRegisterFailText } from '../../lib/batchRegisterFailText'
import { DCA_CAP_PREFILL_NOTE, dcaCapPrefillApplies } from '../../lib/dcaPreviewText'
import {
  scheduledFormLiveOrderBlockedNotice,
  strategyBatchCreatedText,
} from '../../lib/liveOrderBlockedNotice'
import { registerTargetView } from '../../lib/registerTargetView'
import {
  IMAGE_PROPOSE_ASSET_CLASS,
  IMAGE_PROPOSE_MARKET_LABEL,
  pickImageProposeTarget,
} from '../../lib/imageProposeTarget'
import {
  SCHEDULED_VENUE_DEFAULT,
  scheduledVenueChoiceLabel,
  scheduledVenueFormChoices,
  scheduledVenueFormValue,
  scheduledVenueTodayNote,
  type ScheduledVenueFormChoice,
} from '../../lib/scheduledVenue'
import { nxtVenueNote } from '../../lib/nxtVenueNote'
import { batchDailyOrderLimitNote, batchOrderLimitNote } from '../../lib/batchOrderLimitNote'
import { batchDepositNote } from '../../lib/batchDepositNote'
import { nxtVenueLabel } from '../../lib/nxtVenueLabel'
import { envSentHalfSellPct } from '../../lib/envHalfSellEntry'
import { envHalfSellBatchNote } from '../../lib/envHalfSellNote'
import { aiPickExitPlan } from '../../lib/aiPickOrderPlan'
import { envSentRecursive, envSentRecursiveMaxCycles } from '../../lib/envRecursiveEntry'

// 셀렉트 한 벌 — 형제 셋(`StrategyForm` `selCls` · AI 포착 팝오버 ·
// `RegisterConfirmModal`)과 같은 글자로 둔다.
const SEL_CLS =
  'min-w-0 bg-navy-800 border border-navy-600 rounded-md px-2 py-1 text-xs text-slate-100 focus:outline-none focus:border-alpha-500'

interface Props {
  onClose: () => void
}

function sizeTypeFor(ac: AssetClass): 'krw' | 'usdt' | 'shares' {
  if (ac === 'kr_futures' || ac === 'kr_options') return 'shares'
  return (ac === 'stock' || ac === 'crypto') ? 'krw' : 'usdt'
}

export default function ImageProposeModal({ onClose }: Props) {
  const [file, setFile] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [symbolsText, setSymbolsText] = useState('')
  const [sendTelegram, setSendTelegram] = useState(true)
  const [loading, setLoading] = useState(false)
  const [registering, setRegistering] = useState(false)
  const [result, setResult] = useState<ImageProposeResponse | null>(null)
  const [registered, setRegistered] = useState(false)
  /* 이 배치가 **몇 시까지 조건을 보고 주문을 낼지**(국내주식만). 형제 셋(등록 폼 ·
     AI 포착 · 조건검색 확인 모달)과 **같은 표**에서 고른다 — 시간표를 여기서 다시
     적지 않는다. 기본값 `auto` 는 이 화면이 여태 이 필드를 안 보내서 백엔드가 넣던
     값이라, 안 건드린 고객의 등록은 한 글자도 달라지지 않는다.
     ★한 칸이 배치 «전부» 에 걸린다 — 이 창의 다른 값과 같은 꼴이다★ 담을 계좌 ·
     1회 투입금 · 분할 · 반복 · 만료일이 이미 배치 하나에 한 값이고, 종목마다 다른
     것은 서버가 준 제안(`it.suggested`)뿐이라 고객이 여기서 고를 수 있는 값이
     아니다. 버튼도 「N개 «전부» 등록」이다. 그래서 칸도 한 벌로 둔다 — 종목마다
     따로 고르게 하면 이 창에서 그것 하나만 규칙이 달라진다. */
  /* ★고를 값은 형제 넷과 «같은 한 벌» 이다 (2026-09-25 · BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹)★
     종전에는 이 창만 `SCHEDULED_VENUE_CHOICES`(auto·krx)를 직접 읽어 **NXT 칸이
     0건**이었다. 근거는 「`ai_propose` 가 `nxt` 를 400 으로 거절한다」였는데, 그
     거절의 근거가 다시 「PC 등록 폼도 둘뿐이다」였다 — PC 가 그 잣대를 걷어낸 뒤에도
     이 창만 남아 있었다. 백엔드도 같은 회차에 셋을 받는다
     (`strategy_proposal_bot.PROPOSAL_VENUE_CHOICES`). 위험은 아래 `nxtVenueNote`
     한 벌이 형제 넷과 똑같이 말한다 — 막지 않고 경고한다. */
  const [venue, setVenue] = useState<ScheduledVenueFormChoice>(SCHEDULED_VENUE_DEFAULT)
  const venueChoices = scheduledVenueFormChoices()
  /* 화면에 서 있는 값 — 고른 값이 지금 고를 수 있는 값이 아니면 기본값으로 돌린다
     (형제 넷과 같은 한 벌 · `scheduledVenueFormValue`). 보내는 값도 이것이다. */
  const venuePick = scheduledVenueFormValue(venue, venueChoices)
  /* 서버가 준 넥스트레이드 회원 증권사 id 목록(`GET /api/venues`).
     ★`null` 은 「비회원」이 아니라 **아직 모른다**★ — 그동안은 한 글자도 안 그린다(§178). */
  const [nxtMembers, setNxtMembers] = useState<string[] | null>(null)
  /* 그 `null` 이 「아직 오는 중」과 「받기 실패」를 겹쳐 쥐고 있었다 — 실패한 회에도
     화면이 «오는 중»처럼 침묵했다. 재시도가 없으니 그 침묵은 창이 닫힐 때까지다.
     등록 폼(`StrategyForm`)이 이미 가르는 그 칸을 여기에도 둔다. */
  const [nxtMembersFailed, setNxtMembersFailed] = useState(false)
  /* ★그 날만 다른 시간표를 ⟪서버에게⟫ 묻는다 — 셀렉트의 숫자는 평소 표다★
     아래 셀렉트가 적는 시간표 글자는
     `scheduledVenueChoiceLabel`, 곧 `lib/scheduledVenue` 의 `VENUE` 표 —
     **평소 표**다. 특례일(수능)에는 엔진이 보는 그 날 표와 갈린다. 판정·문장은
     `scheduledVenueTodayNote` 한 벌이 쥐고(등록 폼 `StrategyForm`·PC 전략 카드
     셋·폰 「🏛 거래소 정보」와 같은 함수·같은 문장) 조회는 이 창이 이미 치던
     `GET /api/venues` **그 한 번**이다(`fetchVenuesMeta` — 새 라우트 0개).
     ★이 창은 한 번에 N개를 등록한다★ 그 날 창을 모르고 누른 [등록] 은 N개가
     함께 헛기다린다 — 형제 셋보다 더 필요한 한 줄이다. */
  const [venueRows, setVenueRows] = useState<VenueHoursRowDto[] | null>(null)
  /* 내 등급의 **주문 한도** 세 칸 — `GET /api/account/license` 의
     `limits.order_limits.{per_stock,daily,used_today}`. ★`null` 은 「무제한」이 아니라
     **모른다**★ 라 그 회에는 한 글자도 안 그린다(§178 · 형제 셋과 같은 규율). */
  const [perStockLimit, setPerStockLimit] = useState<number | null>(null)
  const [dailyLimit, setDailyLimit] = useState<number | null>(null)
  const [usedTodayKrw, setUsedTodayKrw] = useState<number | null>(null)
  const licenseAskedRef = useRef(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  /* ★예수금 넷 — 형제 세 창이 보는 ⟪같은 스토어 칸⟫ 이다(새 조회 0회)★
     브리지 `/balance` 가 이미 채워 둔 값이고 주문 패널 기준 상자·% 버튼이 보는 그 값
     그대로다 — 이 줄을 위해 새 라우트를 두드리지 않는다. 선택자로 하나씩 읽어
     호가 틱마다 이 모달이 다시 그려지지 않게 한다(형제 셋과 같은 규율). */
  const deposit = useAppStore((s) => s.deposit)
  const depositLoaded = useAppStore((s) => s.depositLoaded)
  const depositField = useAppStore((s) => s.depositField)
  const bridgeAccountNo = useAppStore((s) => s.bridgeAccountNo)

  const instances = useAppStore((s) => s.instances)
  // `instancesLoaded` — 목록을 한 번이라도 받아 봤는지. 못 읽은 것을 '없다' 고 말하지
  // 않기 위해 필요하다(조각 ㋿⁹⁹).
  const instancesLoaded = useAppStore((s) => s.instancesLoaded)
  const activeInstanceId = useAppStore((s) => s.activeInstanceId)
  const env = useEnvSettingsStore((s) => s.settings)

  const activeInst = useMemo(
    () => instances.find((i) => i.id === activeInstanceId) ?? instances[0],
    [instances, activeInstanceId],
  )
  // ★인식된 종목은 «언제나» 국내주식이다★ 백엔드 매칭 인덱스가 KRX 한 곳이라
  //  (`stock_matcher.py:43` `fdr.StockListing("KRX")`) 활성 계좌의 자산군을 그대로
  //  실으면 KRX 코드가 코인·해외주식·선물옵션으로 등록돼 **조용히 체결되지 않는다.**
  //  담을 계좌와 그때 할 말은 순수 함수 한 벌(`lib/imageProposeTarget`)이 정한다.
  const { target: targetInst, switched, switchNote, deadLine } = useMemo(
    () => pickImageProposeTarget({ instances, activeInst }),
    [instances, activeInst],
  )
  const assetClass: AssetClass = IMAGE_PROPOSE_ASSET_CLASS
  /* 오늘은 언제나 참이다(`IMAGE_PROPOSE_ASSET_CLASS = 'stock'`). 그래도 상수로
     못박지 않는다 — 자산군이 한 곳에서 바뀌면 이 칸이 **따라서 사라져야** 한다.
     엔진도 `asset_class != 'stock'` 이면 이 값을 안 본다. */
  const isStock = assetClass === 'stock'
  // ★원 금액을 환율 없이 옮기지 않는다★ `perStockBuyLimit`(useEnvSettingsStore.ts:23 —
  // '(원, 빈값=무제한)')은 원화 금액이다. 이 창은 이제 국내주식 계좌로만 등록하므로
  // 원화 그대로가 맞지만, 판정은 등록 폼과 **같은 한 벌**을 그대로 부른다 —
  // 자산군이 한 곳에서 바뀌면 이 자리도 같이 따라오게 두기 위해서다.
  const capPrefills = dcaCapPrefillApplies(assetClass)

  /* ★이 배치가 종목마다 싣는 1회 투입금 — ⟪한 수⟫ 다★
     종전에는 이 두 줄이 `handleRegisterBatch` 안에만 있어 **화면이 읽을 수 없었다**.
     올려 둔다 — 아래 한도 두 줄이 보여 주는 금액과 [예] 가 실제로 보내는 금액이
     ★같은 변수★ 여야 한다(갈라지면 화면이 거짓을 말한다 · §178).
     셈은 한 글자도 안 바꿨다(옮기기만 했다) — 보내지는 값은 어제와 같다. */
  const batchSizeType = sizeTypeFor(assetClass)
  const batchEntrySize = useMemo(() => {
    const capped = capPrefills ? (Number(env.perStockBuyLimit) || 0) : 0
    if (capped > 0) return capped
    return batchSizeType === 'krw' ? 500000 : batchSizeType === 'shares' ? 1 : 100
  }, [capPrefills, env.perStockBuyLimit, batchSizeType])

  // ★[예] 를 누르기 전에 알린다★ 판정은 등록 폼(`StrategyForm`)과 **같은 한 벌**이다.
  //  지금은 담을 계좌를 국내주식으로 고르므로 이 상자는 뜨지 않는다 — 그래도 호출을
  //  지운다: 자산군 규칙이 바뀌면 «주문이 안 나간다» 는 말이 다시 필요해진다.
  const blockedNotice = scheduledFormLiveOrderBlockedNotice(assetClass)

  const canRegister = !!getAuthToken() && !!targetInst?.backendId

  /* 넥스트레이드 회원 목록을 한 번만 받아 둔다 — 이 창은 고객이 직접 연 모달이라
     조회가 상시로 나가지 않는다(저사양 PC).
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

  /* ★이 창만 「NXT」 칸을 «안» 연다 — 열면 [텔레그램 발송] 이 통째로 깨진다★
     형제 셋(등록 폼 · AI 포착 · 조건검색)은 `createScheduled` 하나만 부르므로
     회원 계좌에 `nxt` 를 열어 줄 수 있다. 그런데 이 창의 셀렉트 한 칸은 인앱 [예]
     **와 [텔레그램 발송] 양쪽**에 실린다(`postImagePropose` → `ai_propose.py`).
     그쪽 백엔드가 고르게 하는 값은 `PROPOSAL_VENUE_CHOICES = ("auto","krx")` 뿐이고
     `nxt` 를 **400 으로 거절**한다(`strategy_proposal_bot.py:95`) — 칸만 열면 고객이
     그것을 고른 순간 발송 자체가 실패한다. 백엔드가 회원 대조를 하게 되기 전까지는
     여기서 열지 않는다(BACKLOG ⁿˣᵗ-a¹).
     ★대신 «대조해서 말하는» 일은 여기서도 한다★ 기본값 `auto` 가 20:00 까지 주문을
     낸다는 사실은 이 창에서도 똑같고, 여기는 한 번에 N개가 걸린다. */

  // ★고치기 전에 있던 것★ 위 `canRegister` 는 로그인은 가르지만 `instancesLoaded` 를
  //  보지 않아, 인스턴스 목록이 **아직 도착하지 않았거나 조회에 실패한** 동안에도
  //  「증권사/거래소 인스턴스를 먼저 연결하세요 (우측 상단 인스턴스 추가).」 라고 단정했다.
  //  `backendId` 를 채우는 곳은 `useInstanceHydrate`(`/api/instances`) 하나뿐이고
  //  persist `partialize` 는 `instanceOrder`·`favoriteInstanceIds` 만 담으므로 앱은 켤 때마다
  //  `instances=[]`·`instancesLoaded=false` 에서 시작한다 — 계좌를 걸어 둔 고객이 차트
  //  이미지로 종목을 인식시킨 뒤 **거짓 단정 + 계좌 추가 유도**를 한 문장으로 읽었다
  //  (㋿⁹³·㋿⁹⁵·㋿⁹⁶·㋿⁹⁷·㋿⁹⁸ 과 같은 사건 · §178).
  //
  // ★`hasTarget` 에 `canRegister` 를 그대로 넘긴다★ 이 상자는 `!canRegister` 일 때만
  //  그리므로 상자가 보이는 상태와 판정의 `ready` 가 정확히 뒤집힌 짝이어야 한다.
  //  `!!activeInst?.backendId` 만 넘기면 «로그아웃했지만 스토어에는 연결된 계좌가
  //  남아 있는» 동안 `ready`(빈 문자열)가 나와 상자가 **아무 말도 없이** 뜬다.
  const targetView = registerTargetView({
    authed: !!getAuthToken(),
    hasTarget: canRegister,
    totalCount: instances.length,
    linkedCount: instances.filter((i) => !!i.backendId).length,
    loaded: instancesLoaded,
    // ★'시장이 안 맞는다'(`mismatch`) 갈래가 «생겼다»★ 종전엔 활성 계좌의 자산군을
    //  그대로 썼으므로 안 맞을 수가 없었다 — 지금은 국내주식 계좌를 요구하므로,
    //  코인·해외주식 계좌만 걸어 둔 고객에게는 무엇이 필요한지 이름을 대고 말한다.
    itemName: '인식된 종목',
    marketLabel: IMAGE_PROPOSE_MARKET_LABEL,
    /* ★국내주식 계좌가 «있는데» 전부 주문이 안 나가는 증권사일 때★ 그 갈래에
       「계좌가 연결되어 있지 않아 등록할 수 없습니다 · 추가하세요」는 거짓이다 —
       고객은 그 계좌를 걸어 두었고 탭줄에서 보고 있다(§178). 문장은 `deadInstanceNotice`
       한 벌에서 오고, 그 밖에는 `null` 이라 예전과 한 글자도 다르지 않다. */
    deadLine,
  })

  const onPickFile = (f: File | null) => {
    setFile(f)
    setResult(null)
    setRegistered(false)
    if (previewUrl) URL.revokeObjectURL(previewUrl)
    setPreviewUrl(f ? URL.createObjectURL(f) : null)
  }

  // ── 인식 실행 (이미지 OCR 또는 텍스트 폴백) ─────────────────────────────────
  const handleRecognize = async () => {
    if (!getAuthToken()) { toastError('로그인이 필요합니다'); return }
    if (!file && !symbolsText.trim()) {
      toastError('이미지를 선택하거나 종목명 텍스트를 입력하세요')
      return
    }
    setLoading(true)
    setResult(null)
    setRegistered(false)
    try {
      const res = await postImagePropose(file, {
        symbols: symbolsText.trim() || undefined,
        // 인식 단계에서는 텔레그램 발송하지 않고 결과만 확인 — 발송은 아래 버튼으로 명시.
        sendTelegram: false,
        instanceId: targetInst?.backendId,
      })
      setResult(res)
      if (!res.ok) {
        toastInfo(res.reason || '인식 결과가 없습니다')
      } else {
        toastSuccess(`${res.matched_count ?? 0}개 종목 인식(제외 ${res.excluded_count ?? 0}개)`)
      }
    } catch (e) {
      toastError(apiErrorText(e, '이미지에서 종목을 인식하지 못했습니다. 잠시 후 다시 시도해주세요.'))
    } finally {
      setLoading(false)
    }
  }

  // ── 텔레그램으로 배치 확인 발송 ─────────────────────────────────────────────
  const handleSendTelegram = async () => {
    if (!file && !symbolsText.trim()) return
    setLoading(true)
    try {
      const res = await postImagePropose(file, {
        symbols: symbolsText.trim() || undefined,
        // ★텔레그램 [예] 도 같은 계좌로 간다★ 백엔드는 여기서 받은 instance_id 를
        //  배치 제안에 실어(`ai_propose.py:285`) [예] 를 누를 때 그 계좌로 등록한다 —
        //  인앱 [예] 와 다른 계좌로 가면 같은 화면의 두 버튼이 다른 일을 하게 된다.
        instanceId: targetInst?.backendId,
        // ★접수 시간대도 같은 값으로 간다★ 계좌와 **같은 이유**다. 여태 이 호출이
        //  값을 안 실어 텔레그램 [예] 로 등록한 국내주식 전략은 전부 `auto`(20:00 까지)
        //  였다 — 바로 위에서 「정규장만」을 골라 놓고 텔레그램으로 누른 고객은
        //  좁혀 보낸 줄 알았다. 백엔드는 이제 받는다(`ai_propose.py` `venue` Form).
        //  코인 종목에는 안 싣는다 — 위 셀렉트도 그때는 그려지지 않는다.
        venue: isStock ? venuePick : undefined,
      })
      setResult(res)
      if (res.telegram?.sent) {
        toastSuccess(`텔레그램으로 ${res.telegram.count ?? res.matched_count ?? 0}개 배치 확인 발송 — [예] 누르면 일괄 등록`)
      } else {
        toastError(res.telegram?.reason || '텔레그램 발송 실패(토큰/네트워크 확인)')
      }
    } catch (e) {
      toastError(apiErrorText(e, '텔레그램으로 배치 확인을 보내지 못했습니다. 잠시 후 다시 시도해주세요.'))
    } finally {
      setLoading(false)
    }
  }

  // ── 인앱 배치 등록 ([예]) — 텔레그램과 동일 결과: 매칭 종목 전부 예약매매 등록 ──
  const handleRegisterBatch = async (items: ImageProposeItem[]) => {
    if (!getAuthToken()) { toastError('로그인이 필요합니다'); return }
    if (!targetInst?.backendId) {
      // 경고 상자와 **같은 말**을 한다 — 못 읽은 동안 '먼저 연결하세요'로 추가하러
      // 보내지 않는다. (`authed: true` — 바로 위 줄에서 토큰을 이미 확인했다. 렌더
      //  시점이 아니라 **누른 시점**의 사실을 쓴다.)
      toastError(
        registerTargetView({
          authed: true,
          hasTarget: false,
          totalCount: instances.length,
          linkedCount: instances.filter((i) => !!i.backendId).length,
          loaded: instancesLoaded,
          itemName: '인식된 종목',
          marketLabel: IMAGE_PROPOSE_MARKET_LABEL,
          deadLine,
        }).text,
      )
      return
    }
    const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
    const sizeType = batchSizeType
    const entrySize = batchEntrySize

    setRegistering(true)
    let ok = 0
    // ★사유를 버리지 않는다★ 종목마다 실패 이유가 다를 수 있어 개수만 세면
    // 고객은 무엇을 고쳐야 다시 되는지 알 수 없다(조각 ㋕ᵈ⁗).
    const failReasons: string[] = []
    for (const it of items) {
      const s = it.suggested
      const dropPct = clamp(s?.drop_pct ?? (Number(env.dropPct) || 5), 0, 50)
      const tiers = clamp(Math.round(s?.tiers ?? env.maxTiers ?? 3), 1, 10)
      const multiplier = clamp(s?.multiplier ?? (Number(env.multiplier) || 1), 1, 10)
      /* ★목표선·손절선은 ⟪한 벌⟫ 에서 받는다 — 식은 한 글자도 안 바뀌었다(§178)★
         종전 이 자리의 두 `clamp` 와 우선순위·범위·폴백이 같다(`aiPickExitPlan` ·
         AI 포착 간편등록이 쓰는 그 한 벌). ★왜 옮겼나★ 아래 화면이 ⟪절반익절이
         어느 선에서 터지는가⟫ 를 [예] 전에 말하려면 ★그 수를 그리는 자리에서도★
         읽어야 하는데, 핸들러 안에서만 셈하면 같은 식을 한 번 더 적는 셈이 되고
         ⟪화면이 말한 선⟫ 과 ⟪등록되는 선⟫ 이 조용히 갈라질 수 있다. */
      const exitPlan = aiPickExitPlan({
        suggestedTakeProfitPct: s?.take_profit_pct,
        suggestedStopLossPct: s?.stop_loss_pct,
        envTargetPct: env.targetPct,
        envStopLossPct: env.stopLossPct,
      })
      const takeProfit = exitPlan.takeProfitPct
      const stopLoss = exitPlan.stopLossPct
      try {
        await createScheduled({
          instance_id: targetInst.backendId,
          asset_class: assetClass,
          symbol: it.code,
          symbol_name: it.name || it.code,
          venue: isStock ? venuePick : undefined,
          entry_condition_type: 'market',
          entry_value: 0,
          entry_size_type: sizeType,
          entry_size_value: entrySize,
          take_profit_pct: takeProfit,
          stop_loss_pct: stopLoss,
          use_market_exit: true,
          /* ★절반익절 — 2026-10-09 부터 이 경로도 보낸다(조각 `ᵈʳᵛ-ᵉⁿᵛʰᵃˡᶠˢᵉˡˡ`)★
             이 창에는 보유수량 칸이 ⟪0개⟫ 라 환경설정 「목표선 › 보유수량」 에서만 읽는다.
             종전에는 이 칸을 안 보내 백엔드 기본값 `None` 이 실렸고 — 엔진이 절반매도
             판정을 아예 하지 않아 ★목표가에 전량이 팔렸다★. 배치라 ⟪N개 전부⟫ 가 같은
             일을 겪었다. ★트리거는 이 종목이 실제로 싣는 목표선이다★ — AI 가 종목마다
             다른 목표선을 제안하는 창이라 환경설정 원값으로 셈하면 ⟪등록된 선과 다른
             선⟫ 에서 절반이 나가는 셈이 된다. 보유수량이 100%(저장소 기본값)면 `null`
             이라 ★고치지 않은 고객의 요청 본문은 어제와 한 바이트도 같다★(§178). */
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
          note: 'AI 이미지 전략등록(배치)',
        })
        ok += 1
      } catch (e) {
        // ★422 는 종목 이름을 빼고 «칸 이름» 을 싣는다(조각 `ᵈʳᵛ-m²ᵇ¹`)★
        //   `apiErrorText` 는 422 의 `detail`(배열)에서 사유를 못 꺼내 `… (422)` 만
        //   남긴다. 그러면 이 배치에서는 두 가지가 겹쳐 터진다 — ⑴ 고칠 칸을 아무도
        //   말해 주지 않고, ⑵ 사유에 종목 이름이 박혀 있어 N종목이 **같은 이유로**
        //   걸려도 `batchRegisterFailText` 의 중복 접기가 안 먹어 「외 N가지」가 된다.
        //   422 일 때만 형제 화면 셋과 **같은 한 줄**을 싣고, 나머지 갈래는 종전 그대로
        //   `apiErrorText` 에 맡긴다(네트워크 한국어 문장이 그쪽에만 있다).
        failReasons.push(
          strategyValidationNote(e) ?? apiErrorText(e, `${it.name || it.code} 등록에 실패했습니다`),
        )
        console.warn('[image-propose] 등록 실패', it.code, e)
      }
    }
    setRegistering(false)
    setRegistered(true)
    emitStrategyRefresh()
    const failText = batchRegisterFailText(failReasons)
    if (ok > 0) {
      // ★되지 않는 일을 됐다고 말하지 않는다(§178)★ 이 배치는 `activeInst` 의 자산군을
      //   그대로 실어 등록한다 — 국내 선물·옵션이면 조건이 맞아도 주문은 전송되지 않는다.
      //   판정은 등록 폼(`StrategyForm`)과 **같은 한 벌**이다.
      toastSuccess(strategyBatchCreatedText(ok, assetClass))
      if (failText) toastError(failText)
    } else {
      toastError(failText ?? '등록에 실패했습니다')
    }
  }

  const items = result?.ok ? (result.items ?? []) : []

  /* 한도는 ★인식 결과가 선 뒤 한 번만★ 받는다 — 이 창은 고객이 직접 연 모달이라
     조회를 상시로 내보내지 않는다(저사양 PC · 형제 셋과 같은 규율).
     실패하면 세 칸이 `null` 로 남고 그 회에는 ★0픽셀★ 이다(§178). */
  useEffect(() => {
    if (items.length === 0 || licenseAskedRef.current) return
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
  }, [items.length])

  /* ★[예 · N개 전부 등록] 을 누르기 «전에» 말한다★ 판정은 `batchOrderLimitNote`
     한 벌이고, 두 줄은 서로를 가리지 않는다 — 위는 ⟪1회 투입금 자체가 종목당
     한도를 넘어 N개가 전부 막힌다⟫ 를, 아래는 ⟪종목당은 통과하는데 N개의 1차가
     같은 날 쌓여 일일 한도를 넘는다⟫ 를 말한다. 등록을 막지 않고 보내지는 값도
     0글자 바뀌지 않는다. */
  const batchLimitInput = {
    count: items.length,
    perTierAmount: batchEntrySize,
    sizeType: batchSizeType,
    perStockLimit,
    dailyLimit,
    usedTodayKrw,
    isMock: targetInst ? targetInst.isMock : null,
  }
  const orderLimitNote = batchOrderLimitNote(batchLimitInput)
  const dailyLimitNote = batchDailyOrderLimitNote(batchLimitInput)

  /* ★⟪이 계좌에 그 돈이 있는가⟫ 를 [예 · N개 전부 등록] 전에 말한다 (조각 `ᵈʳᵛ-ⁱᵐᵍᵈᵉᵖ`)★
     위 두 줄은 ⟪등급 한도⟫ 를 보고 이 줄은 ⟪지갑⟫ 을 본다 — 한도 안인 금액도 계좌에
     돈이 없으면 한 주도 안 산다. ★엔진은 돈을 ⟪한 번도⟫ 보지 않는다★
     (`scheduled_strategy_engine.py` 에 `deposit`·「예수금」 grep ⇒ 0건).
     ★이 창은 형제 셋보다 ⟪모자라는 꼴⟫ 이 훨씬 잘 생긴다★ N 개가 ★같은 1회 투입금⟫ 을
     돌려 쓰므로 필요한 돈이 ⟪종목 수만큼 배⟫ 다 — 고객이 셈한 적이 없는 수다.
     ★판정·문장·문턱을 한 벌에서 가져온다★ `batchDepositNote` 하나뿐이고 이 창에
     `if` 0건 · 새 낱말 0자다(§178 문턱은 형제 셋과 ⟪같은⟫ `comparableDeposit`).
     금액·종목 수·단위는 위 한도 두 줄이 보는 ⟪같은 객체⟫(`batchLimitInput`)를 읽는다 —
     따로 셈했으면 한 화면이 두 수로 말하는 셈이다.
     ★`targetInst` 로 견준다★ 이 창은 인식된 KRX 종목에 맞는 국내주식 계좌를 ⟪따로
     골라⟫ 등록한다(`pickImageProposeTarget` · 활성 계좌가 아닐 수 있다). 화면이
     「등록 계좌: … (계좌번호)」 로 적는 ★그 계좌★ 가 이 줄이 견주는 계좌다.
     ★막지 않는다★ 등록 잠금 0줄 · 보내는 본문 0글자 변동. 판정은 증권사가 한다. */
  const depositNote = batchDepositNote({
    count: batchLimitInput.count,
    perTierAmount: batchLimitInput.perTierAmount,
    sizeType: batchLimitInput.sizeType,
    assetClass,
    deposit: depositLoaded ? deposit : null,
    depositLoaded,
    depositField,
    accountNo: targetInst?.accountNo ?? null,
    bridgeAccountNo,
  })

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm" onClick={onClose}>
      <div
        className="bg-navy-900 border border-alpha-500/40 rounded-2xl w-[560px] max-w-[94vw] max-h-[90vh] flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* ── 헤더 ── */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-navy-700 shrink-0">
          <div>
            <h2 className="text-base font-bold text-bright">📷 이미지 전략등록</h2>
            <p className="text-[0.6875rem] text-slate-400 mt-0.5">
              종목명 이미지 업로드 → OCR 인식 → 다종목 일괄 예약등록
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-bright hover:bg-navy-700 w-8 h-8 flex items-center justify-center rounded-lg transition-colors"
          >
            ✕
          </button>
        </div>

        {/* ── 본문 ── */}
        <div className="flex-1 overflow-auto p-5 space-y-4">
          {/* 이미지 선택 */}
          <div>
            <label className="text-xxs text-slate-500 mb-1.5 block font-semibold uppercase tracking-wider">
              종목명 이미지
            </label>
            <div
              onClick={() => fileInputRef.current?.click()}
              className="border border-dashed border-navy-600 hover:border-alpha-500 rounded-xl p-4 text-center cursor-pointer transition-colors bg-navy-950/50"
            >
              {previewUrl ? (
                <img src={previewUrl} alt="미리보기" className="max-h-40 mx-auto rounded-lg" />
              ) : (
                <div className="text-slate-500 text-xs py-4">
                  클릭하여 이미지 선택 (종목명이 보이는 캡처/사진)
                </div>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => onPickFile(e.target.files?.[0] ?? null)}
              />
            </div>
            {file && (
              <div className="mt-1.5 flex items-center justify-between text-[0.6875rem] text-slate-400">
                <span className="truncate min-w-0" title={file.name}>{file.name}</span>
                <button
                  onClick={() => onPickFile(null)}
                  className="text-slate-500 hover:text-loss shrink-0 ml-2"
                >
                  제거
                </button>
              </div>
            )}
          </div>

          {/* 텍스트 폴백 */}
          <div>
            <label className="text-xxs text-slate-500 mb-1.5 block font-semibold uppercase tracking-wider">
              종목명 텍스트 <span className="text-slate-600 normal-case">(OCR 미설치/보정용 — 줄바꿈·쉼표 구분)</span>
            </label>
            <textarea
              value={symbolsText}
              onChange={(e) => setSymbolsText(e.target.value)}
              placeholder={'예)\n삼성전자\nSK하이닉스\nNAVER'}
              rows={3}
              className="w-full bg-navy-950 border border-navy-600 rounded-lg px-3 py-2 text-xs text-slate-200 placeholder-slate-600 focus:outline-none focus:border-alpha-500 resize-none"
            />
          </div>

          {/* 인식 버튼 */}
          <button
            onClick={handleRecognize}
            disabled={loading || (!file && !symbolsText.trim())}
            className="w-full py-2.5 rounded-lg bg-alpha-500 hover:bg-alpha-600 text-white text-sm font-bold transition-colors disabled:opacity-50"
          >
            {loading ? '인식 중...' : '🔎 종목 인식'}
          </button>

          {/* ── 결과 ── */}
          {result && (
            <div className="border-t border-navy-700 pt-3 space-y-2">
              {/* 메타 (OCR 경로 / 매칭 소스) */}
              <div className="flex flex-wrap items-center gap-1.5 text-[0.625rem]">
                {result.ocr_path && (
                  <span className="px-1.5 py-0.5 rounded bg-navy-800 text-slate-400">
                    OCR: {result.ocr_path}
                  </span>
                )}
                {result.match_source && (
                  <span className="px-1.5 py-0.5 rounded bg-navy-800 text-slate-400">
                    매칭: {result.match_source}
                  </span>
                )}
              </div>

              {!result.ok && (
                <div className="bg-warn/10 border border-warn/30 rounded-lg px-3 py-2 text-[0.6875rem] text-warn">
                  {result.reason || '인식/매칭 결과가 없습니다.'}
                  {result.recognized_names && result.recognized_names.length > 0 && (
                    <div className="mt-1 text-slate-400">
                      인식된 이름: {result.recognized_names.join(', ')}
                    </div>
                  )}
                </div>
              )}

              {result.ok && (
                <>
                  <div className="text-xs text-slate-200">
                    <b className="text-alpha-300">{result.matched_count ?? items.length}개 종목 인식</b>
                    {(result.excluded_count ?? 0) > 0 && (
                      <span className="text-slate-500"> · 제외 {result.excluded_count}개</span>
                    )}
                  </div>

                  {/* 매칭 종목 목록 + 제안 요약 */}
                  <div className="space-y-1 max-h-52 overflow-auto">
                    {items.map((it) => (
                      <div
                        key={it.code}
                        className="flex flex-col gap-0.5 px-2.5 py-1.5 rounded-md border border-navy-700 bg-navy-950/40 text-[0.6875rem]"
                      >
                        {/* 종목명은 KRX 상장목록(약 2,800종)에서 오므로 길이를 코드가 못 막는다.
                            `min-w-0 truncate` 가 없으면 flex item 의 min-width 기본값 auto 때문에
                            말줄임이 아예 안 걸리고 줄이 카드 밖으로 넘친다(ㅡ `edb711260` 이 같은 파일
                            `:247` 에서 확인한 병이다). 넘침을 말줄임으로 흡수해 두면 위 칩 크기를
                            rem 으로 올려도 가로로 넘칠 수 없다 — 그래서 픽셀을 재지 않아도 안전하다. */}
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-slate-100 min-w-0 truncate" title={it.name}>{it.name}</span>
                          <span className="text-slate-500 font-mono shrink-0">{it.code}</span>
                        </div>
                        {it.suggested && (
                          <div className="text-slate-400 font-mono text-[0.625rem]">
                            -{it.suggested.drop_pct}% · {it.suggested.tiers}차 · {it.suggested.multiplier}배 ·
                            목표 +{it.suggested.take_profit_pct}% / 손절 -{it.suggested.stop_loss_pct}%
                          </div>
                        )}
                        {it.reason && (
                          <div className="text-slate-500 text-[0.625rem] truncate" title={it.reason}>{it.reason}</div>
                        )}
                      </div>
                    ))}
                  </div>

                  {/* ★이 배치가 ⟪절반익절⟫ 인지를 [예] 전에 말한다★ 이 창에는 보유수량 칸이
                      ⟪0개⟫ 라, 환경설정을 따로 열어 보지 않은 고객은 자기 전략 N개가 목표선에서
                      절반만 파는지 전량 청산인지 ★읽을 자리가 0곳★ 이었다(조각 `ᵈʳᵛ-ᵉⁿᵛʰˢⁿᵒᵗᵉ`
                      ㊁㉡ · 형제 둘은 `241df6aea`·`8f415aa9e` 로 이미 말한다). ★싣는 그 값으로
                      센다★ `half_sell_pct` 가 받는 것과 ⟪같은 한 벌의 목표선⟫ 이다 ·
                      문장은 `envHalfSellNote` 한 벌이고 실리지 않는 회는 `null`(0픽셀)이다.
                      ★목록 ⟪밖⟫ 이다★ 위 목록은 `max-h-52 overflow-auto` 라 스크롤을 안 내린
                      고객은 줄 안의 말을 못 읽는다 — 배치 전체에 걸리는 사실은 이 창이 늘
                      목록 밖에 적어 왔다(「1회 투입 … N개 종목 전부 같은 금액」). */}
                  {(() => {
                    const note = envHalfSellBatchNote(
                      env,
                      items.map((it) => aiPickExitPlan({
                        suggestedTakeProfitPct: it.suggested?.take_profit_pct,
                        suggestedStopLossPct: it.suggested?.stop_loss_pct,
                        envTargetPct: env.targetPct,
                        envStopLossPct: env.stopLossPct,
                      }).takeProfitPct),
                    )
                    if (!note) return null
                    return (
                      <p className="text-[0.625rem] text-slate-400 leading-snug">
                        {note}
                        {/* ★텔레그램 [예] 는 ⟪누르는 사람의 값⟫ 으로 걸린다 — 세어 보고 적는다(§178)★
                            그쪽 [예] 는 백엔드가 등록하고(`strategy_proposal_bot.register_from_proposal`),
                            이제 ⟪등록하는 그 회원⟫ 의 서버 설정에서 보유수량을 읽어 `half_sell_pct` 를
                            싣는다(`app/services/proposal_half_sell.py`). ★발송자(이 PC) 값이 아니다★ —
                            이 배치는 운영자가 전체·세그먼트로 쏘므로 발송자 값을 담으면 받은 고객
                            전원이 고른 적 없는 방식으로 팔게 된다. 그리고 ★그 회원이 환경설정을 한 번도
                            저장하지 않았으면 서버에 그 칸이 없어 종전과 같은 전량 청산★ 이다 —
                            「전원에게 걸린다」 고 적으면 그 회에 거짓이 된다. */}
                        {' '}아래 [텔레그램 발송] 의 [예]로 등록하면 이 PC 의 값이 아니라 ★등록하는 회원이 저장해 둔 보유수량★ 이 실립니다. 그 회원이 환경설정을 한 번도 저장하지 않았으면 목표선에서 전량 청산됩니다.
                      </p>
                    )
                  })()}

                  {/* 제외된 종목(정직 표기) */}
                  {result.unmatched && result.unmatched.length > 0 && (
                    <div className="text-[0.625rem] text-slate-500">
                      매칭 실패(제외): {result.unmatched.join(', ')}
                    </div>
                  )}

                  {/* 미연결/미로그인 안내 */}
                  {!canRegister && (
                    /* ★경고색은 고객이 할 일이 있을 때만★ 아직 못 읽은 것(`unloaded`)·아직 연결
                       전인 것(`unlinked`)은 고객 잘못이 아니다 — 평범한 안내색으로 둔다
                       (`RegisterConfirmModal`·`AIRecommendations`·`StrategyForm` 과 같은 규칙). */
                    <div className={`rounded-lg px-2.5 py-1.5 text-[0.625rem] leading-relaxed ${
                      targetView.kind === 'unloaded' || targetView.kind === 'unlinked'
                        ? 'bg-navy-800 border border-navy-600 text-slate-300'
                        : 'bg-warn/10 border border-warn/30 text-warn'
                    }`}>
                      {targetView.text}
                      {' '}전략은 사용자 등록 + 사전동의 시에만 예약됩니다.
                    </div>
                  )}

                  {/* 주문 접수 시간대 — 이 배치 «전부» 에 걸린다(국내주식만).
                      ★체결 거래소를 지정하는 칸이 아니다★ 실제 체결 장소는 증권사가 정한다.
                      그렇게 말하면 없는 기능을 있다고 적는 것이 된다(§178).
                      ★고를 값·글자는 `scheduledVenue` 한 벌에서 뽑는다★ 시간표를 이 화면에서
                      다시 적으면 형제 셋과 조용히 갈린다.
                      ★[예] 를 누를 수 있을 때만 그린다★ 계좌를 못 읽었거나 안 걸린 동안에는
                      바로 위 상자가 할 말을 이미 하고 있다 — 못 쓰는 칸을 그 옆에 두지 않는다. */}
                  {canRegister && isStock && (
                    <div>
                      <label className="block text-[0.625rem] text-slate-400 mb-0.5" htmlFor="image-venue">주문 접수</label>
                      <select
                        id="image-venue"
                        value={venuePick}
                        onChange={(e) => setVenue(e.target.value as ScheduledVenueFormChoice)}
                        disabled={registering || registered}
                        className={`${SEL_CLS} w-full`}
                      >
                        {venueChoices.map((c) => (
                          <option key={c} value={c}>{scheduledVenueChoiceLabel(c)}</option>
                        ))}
                      </select>
                      <p className="mt-0.5 text-[0.5625rem] text-slate-500 leading-snug">
                        조건을 보고 주문을 내는 시간대입니다. 이 배치 {items.length}개 전부에 같이 적용됩니다.
                        정규장만 고르면 15:30 이후에는 주문하지 않습니다. 실제 체결 거래소는 증권사가 정합니다.
                        {/* ★이제는 [텔레그램 발송] 에도 같이 걸린다★ 그쪽 [예] 는 백엔드가
                            등록하는데, 발송 호출이 이 칸의 값을 실어 보내고 백엔드가 그 값을
                            배치 제안에 담아 두었다가 그대로 쓴다(`ai_propose.py` `venue`).
                            ★단, «발송 시점» 의 값이다★ 보낸 뒤에 이 칸을 바꿔도 이미 나간
                            메시지는 안 따라간다 — 그렇게 말하지 않으면 고객은 바꾼 값으로
                            등록될 줄 안다(§178). */}
                        {' '}아래 [텔레그램 발송] 의 [예]로 등록해도 같이 적용됩니다(보낼 때 고른 값으로 갑니다).
                      </p>
                      {/* ★그 날만 시간표가 다른 날, 위 셀렉트의 숫자는 거짓이다★
                          수능일(2026-11-19)에는 KRX·NXT·SOR 세 거래소 모두 개장이 밀리고 마감도 다르다
                          (`app/core/venues.py` `hours_on`). 그 날 셀렉트만 읽고 등록한 고객은
                          ⑴ 08:00(또는 09:00)에 접수될 것으로 기다리고 ⑵ 「정규장만」 을 고르면
                          15:30 에 끝난 줄 알고 **실제로 열려 있는 한 시간**을 안 쓴다 —
                          ★이 창은 그것을 N개에 한꺼번에 건다★.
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
                          ★이 창은 한 번에 N개를 등록한다★ 형제 셋보다 더 필요한 말인데
                          여기만 0건이었다. 판정은 `nxtVenueNote` 한 벌에 있다 —
                          조회가 아직 오는 중이면 아무것도 안 그리고, **실패로 끝났으면**
                          「확인하지 못했습니다」 라고 적는다 — 회원인지 아닌지는 단정하지
                          않는다(§178).
                          ★이제 `nxt` 도 고를 수 있으므로 «회원이다» 쪽 말도 선다★
                          종전 이 창은 `auto`·`krx` 뿐이라 경고 한 가지만 났다. 판정은
                          형제 넷과 같은 `nxtVenueNote` 한 벌이고, 화면에 서 있는 값
                          (`venuePick`)으로 묻는다 — 고른 값과 다른 값을 두고 말하지 않는다. */}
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

                  {/* 등록 계좌 안내 — «실제로 들어갈» 계좌다(활성 계좌가 아닐 수 있다). */}
                  {canRegister && (
                    <div className="text-[0.625rem] text-slate-500">
                      등록 계좌: {targetInst?.brokerName} ({targetInst?.accountNo || '-'})
                    </div>
                  )}

                  {/* 활성 계좌가 아닌 곳으로 들어간다 — [예] 를 누르기 «전에» 알린다.
                      조용히 다른 계좌에 넣지 않고, 왜 바뀌는지까지 적는다(§178). */}
                  {canRegister && switched && switchNote && (
                    <div className="rounded-lg bg-navy-800 border border-navy-600 px-2.5 py-1.5 text-[0.625rem] text-slate-300 leading-relaxed">
                      ℹ️ {switchNote}
                    </div>
                  )}

                  {/* 이 계좌는 주문이 전송되지 않는다 — 등록 폼(`StrategyForm`)과 같은 전문 한 벌.
                      계좌를 못 읽어 등록 자체가 막힌 때(`!canRegister`)에는 말하지 않는다 —
                      그때 할 말은 바로 위 상자가 이미 한다(같은 원인에 두 말 금지). */}
                  {canRegister && blockedNotice && (
                    <div className="rounded-lg bg-warn/10 border border-warn/30 px-2.5 py-1.5 text-[0.625rem] text-warn leading-relaxed">
                      {blockedNotice.mark} {blockedNotice.text}
                    </div>
                  )}

                  {/* ★이 배치가 종목마다 얼마를 싣는가★ — 아래 두 한도 줄이 가리키는
                      금액이 바로 이 수다. 종전에는 이 창 어디에도 0글자였다. */}
                  {canRegister && (
                    <div className="text-[0.625rem] text-slate-500">
                      1회 투입 {batchEntrySize.toLocaleString()}
                      {batchSizeType === 'krw' ? '원' : batchSizeType === 'shares' ? '주' : 'USDT'}
                      {' · '}{items.length}개 종목 전부 같은 금액
                    </div>
                  )}

                  {/* 종목당 주문 한도 줄 — 「1회 투입 …」 바로 아래. 등록을 막지 않고,
                      실계좌에서 그 금액이 전송되지 않는다는 사실만 적는다. */}
                  {canRegister && orderLimitNote && (
                    <div className="rounded-lg bg-warn/10 border border-warn/30 px-2.5 py-1.5 text-[0.625rem] text-warn leading-relaxed">
                      {orderLimitNote}
                    </div>
                  )}

                  {/* 일일 매수 한도 줄 — 종목당 줄 바로 아래 · 같은 상자 꼴(형제 셋과
                      같은 순서다 · 조각 `ᵈʳᵛ-ᵈˡʸˡⁱᵐᶜᵘᵐ`). */}
                  {canRegister && dailyLimitNote && (
                    <div className="rounded-lg bg-warn/10 border border-warn/30 px-2.5 py-1.5 text-[0.625rem] text-warn leading-relaxed">
                      {dailyLimitNote}
                    </div>
                  )}

                  {/* 예수금 줄 — 한도 둘 바로 아래 · 같은 상자 꼴. 형제 세 창
                      (등록 폼 `3eea2d9b4` · AI 포착 `7fd105ad5` · 조건검색
                      `851f0d9be`)이 세우는 순서와 ★같다★. 한도 줄과 다른 사실을
                      말하므로 한 자리에 함께 설 수 있다 — 위는 ⟪등급 한도⟫,
                      이것은 ⟪지갑⟫ 이다. 자리도 「1회 투입 N원 · N개 종목」 을 적은
                      줄 아래라 고객이 고칠 금액(환경설정 ‹종목당 매수금액›)과
                      종목 수가 바로 거기 있다. */}
                  {canRegister && depositNote && (
                    <div className="rounded-lg bg-warn/10 border border-warn/30 px-2.5 py-1.5 text-[0.625rem] text-warn leading-relaxed">
                      {depositNote}
                    </div>
                  )}

                  {/* 상한(원 금액)을 이 계좌에 옮기지 않은 이유 — 등록 폼과 같은 문장. */}
                  {canRegister && !capPrefills && (env.perStockBuyLimit || '').trim() !== '' && (
                    <div className="text-[0.625rem] text-slate-500 leading-relaxed">
                      {DCA_CAP_PREFILL_NOTE}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* 법적 문구 (§178) */}
          <p className="text-[0.5625rem] text-slate-500 leading-tight border-t border-navy-800 pt-2">
            ⚠️ AI 인식 종목은 매수 추천이 아니며, 투자 판단과 그 결과(수익·손실)의 책임은 투자자 본인에게 있습니다.
            [예]로 등록 시 조건 도달하면 시스템트레이딩으로 예약 실행됩니다(사전동의는 매일 1회). 자동매매·투자자문·수익보장 아님.
          </p>
        </div>

        {/* ── 푸터 (배치 [예]/[아니오]) ── */}
        {result?.ok && items.length > 0 && (
          <div className="flex items-center gap-2 px-5 py-3.5 border-t border-navy-700 shrink-0">
            <button
              onClick={handleSendTelegram}
              disabled={loading || registering}
              className="px-3 py-2 rounded-lg bg-navy-800 hover:bg-navy-700 border border-navy-600 text-slate-300 text-xs transition-colors disabled:opacity-50"
              title="텔레그램으로도 배치 확인 [예/아니오] 발송"
            >
              ✈️ 텔레그램 발송
            </button>
            <div className="flex-1" />
            <button
              onClick={onClose}
              disabled={registering}
              className="px-4 py-2 rounded-lg bg-navy-800 hover:bg-navy-700 border border-navy-600 text-slate-300 text-sm transition-colors disabled:opacity-50"
            >
              아니오
            </button>
            <button
              onClick={() => handleRegisterBatch(items)}
              disabled={registering || registered || !canRegister}
              className="px-5 py-2 rounded-lg bg-alpha-500 hover:bg-alpha-600 text-white text-sm font-bold transition-colors disabled:opacity-50"
            >
              {registering ? '등록 중...' : registered ? '등록됨 ✓' : `예 · ${items.length}개 전부 등록`}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

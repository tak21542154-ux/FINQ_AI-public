/**
 * StrategyRunList — 포트폴리오 탭 > 전략매매 현황 (예약매매 엔진 실배선)
 *
 * 2026-07 재배선: 죽은 /api/strategy/main → 실동작 예약매매(ScheduledStrategy).
 * 등록 즉시 백엔드 엔진이 자동 감시·진입·청산하므로 '실행/정지' 개념이 없다.
 * pending_entry/entered 상태만 '취소'(cancelScheduled) 가능. 전부 백엔드 실데이터.
 */

import { useCallback, useEffect, useState } from 'react'
import { useAppStore } from '../../store/useAppStore'
import {
  listScheduled,
  cancelScheduled,
  resumeScheduled,
  haltBuyScheduled,
  resumeBuyScheduled,
  retargetEntryCondition,
  getAuthToken,
  scheduledPnlText,
  scheduledSizeText,
  scheduledCurrency,
  scheduledPriceText,
  fetchVenuesMeta,
  type ScheduledStrategyDto,
} from '../../api/backend'
import {
  exitSavedCutLabel, exitSavedCutPctText, exitSavedTpPctText,
  exitSavedGateApplies, exitSavedGateNote, exitSavedGateShort,
} from '../../lib/exitGate'
// 하락 트리거 0 게이트 — 예약매매 패널·폰 카드와 **같은 한 벌**이다.
import { dcaDropGateApplies, dcaDropGateListNote, dcaDropGateListShort } from '../../lib/dcaPreviewText'
// 트레일링 스탑 게이트 — 예약매매 패널·폰 카드와 **같은 한 벌**이다.
import { trailingSavedGateApplies, trailingSavedGateNote, trailingSavedGateShort } from '../../lib/trailingGate'
// 반복매매 진행·한도 한 줄 — 예약매매 패널·폰 카드와 **같은 한 벌**이다.
import { recursiveCycleExhausted, recursiveCycleNote } from '../../lib/recursiveCycleNote'
import { sellAtCloseSavedApplies, sellAtCloseSavedNote } from '../../lib/sellAtCloseSaved'
// 종가매수 고지 — 폰 카드와 **같은 한 벌**이다(`alpha-mobile/src/lib/buyAtCloseSaved.ts`).
import { buyAtCloseSavedNote } from '../../lib/buyAtCloseSaved'
// 「여기 적힌 「진입」 수는 ⟪지금 남은 보유⟫ 다」 한 줄 — 전략 상세와 **같은 한 벌**이다.
import { halfSoldEntryQtyNote } from '../../lib/halfSoldNote'
// 「다음 차수 물타기가 어떤 가격에서 나가는가」 한 줄 — 전략 상세와 **같은 한 벌**이다.
import { dcaNextTriggerNote } from '../../lib/dcaNextTriggerNote'
import { scheduledRowDeadNotice } from '../../lib/scheduledRowDead'
import {
  scheduledVenueText, scheduledVenueLine, scheduledVenueTodayNote,
  type ScheduledVenueHoursRow,
} from '../../lib/scheduledVenue'
// 「그 거래소 설정이 이 계좌의 증권사로 통하는가」 — 예약매매 패널·폰 카드와 **같은 한 벌**이다.
import { scheduledRowNxtNote } from '../../lib/scheduledRowNxtNote'
import { splitNextAtNote } from '../../lib/splitNextAt'
import { shouldRereadAfterFail, NXT_MEMBERS_RETRY_MS } from '../../lib/rereadAfterFail'
// 「조건이 맞아도 주문이 전송되지 않는다」 한 줄 — 예약매매 패널과 **같은 한 벌**이다.
import { scheduledRowLiveOrderNote } from '../../lib/scheduledRowLiveOrder'
// 「이 실현손익은 아직 확정이 아니다」 한 줄 — 예약매매 패널·폰 카드와 **같은 한 벌**이다.
import { exitPnlUnconfirmedNote } from '../../lib/scheduledExitPending'
// ★⟪얼마에 팔렸는가⟫ 한 칸 — 접수만 된 회에는 「약 」 을 끼운다(바로 위 「평단」 과 같은 잣대).
import { exitFillPriceShown, exitFillPricePrefix, exitFillPriceNote, exitFillPricePending } from '../../lib/scheduledExitFillPrice'
// ★왜 청산됐는가★ 엔진이 행에 적어 둔 `exit_reason` 을 고객 말로 바꾸는 한 벌 —
//   예약매매 패널(`ScheduledStrategyPanel`)·폰 카드가 쓰는 그것이다.
import { scheduledExitReasonLabel } from '../../lib/scheduledExitReasonLabel'
import { scheduledExpiredDetailNote } from '../../lib/scheduledExpiredDetailNote'
import AutoHoldBadge from './AutoHoldBadge'
import { toastSuccess, toastError } from '../Toast'
import { usePolling } from '../../hooks/usePolling'
import { scheduledEntryLabel } from '../../lib/scheduledEntry'
// 「증권사가 **접수만** 했고 체결은 아직 확인 안 됐다」 — 판정·글자는 예약매매 패널·
// 전략 상세와 **같은 한 벌**이다(`lib/entryFillPending`).
import {
  entryFillHintText,
  entryFillQtyPending,
  entryFillAtText,
  entryFillAvgNote,
  entryFillAvgPending,
  entryFillAvgPrefix,
  entryFillBadgeText,
  entryFillPending,
} from '../../lib/entryFillPending'
import { BACKTEST_DOOR_LABEL, BACKTEST_DOOR_TITLE } from '../../lib/backtestDoor'
import { scheduledFailAtLabel, kstTimeLabel, scheduledExpiresLabel, scheduledFilledAtLabel, scheduledExitFilledAtLabel } from '../../lib/scheduledFailAt'
import { cleanPauseNote } from '../../lib/pauseNoteText'
import { scheduledPausedExpiryLine } from '../../lib/scheduledPausedExpiry'
import { scheduledExpiredHoldingLine } from '../../lib/scheduledExpiredHolding'
import {
  finqConditionSavedApplies,
  finqConditionSavedLabel,
  finqConditionSavedNote,
} from '../../lib/finqConditionSaved'
import { listConditions, type ConditionDto } from '../condition/conditionApi'
import { strategyRunListView } from '../../lib/strategyRunListState'
import { BUY_HALTED_HINT, BUY_HALT_DONE_TEXT, buyHaltedHintText, buyResumeDoneText, BUY_RESUME_PAUSED_HINT, buyHaltToggleLabel, buyHaltedBadgeText, checkNoteWhileWatching, scheduledGroup, splitTrancheProgressText, strategyRunPausedSummary, strategyRunSplitSummary } from '../../lib/strategyRunPausedSummary'
import { creditStrategyBadgeText, creditStrategyNote } from '../../lib/creditStrategyNote'
import { exitOrderTypeBadgeText, exitOrderTypeSavedNote } from '../../lib/exitOrderTypeSaved'
import { apiErrorText } from '../../lib/apiErrorText'
import { toastOpenOrdersLeft } from '../../lib/openOrdersLeft'
import { scheduledCancelConfirmText } from '../../lib/scheduledCancelConfirm'
import { setVisibleInterval } from '../../lib/visibleInterval'
import { singleResumeWarningWithRefresh, singleResumeConfirmText } from '../../lib/singleResumeWhileStopped'
import { reloadInstancesNow } from '../../lib/reloadInstances'
import { enginePulseText } from '../../lib/enginePulse'

/**
 * 이 전략을 **조건식 재지정으로 되살릴 수 있는가.**
 *
 * ★서버가 막는 것과 같은 잣대여야 한다★ 백엔드
 * (`retarget_entry_condition`)는 조건검색식 진입 + `pending_entry` 만 받는다.
 * 여기서 더 넓게 보여주면 고객이 누르는 순간 400 이 뜬다 — 되살릴 수 없는 것을
 * 되살릴 수 있는 것처럼 보이는 게 더 나쁘다.
 * ★서버가 '사라졌다' 고 말했을 때만★ `undefined`(구버전 서버)는 '모른다' 다.
 */
function canRetargetCondition(s: ScheduledStrategyDto): boolean {
  return (
    s.entry_condition_type === 'finq_condition' &&
    s.entry_condition_missing === true &&
    s.status === 'pending_entry'
  )
}

// 상태 라벨 — 예약매매 엔진 실상태 (감시/진입/청산 실동작)
// ★`entering`·`exiting` 이 빠져 있었다(2026-09-27 · 조각 ᵈʳᵛ-ˢᵖˡⁱᵗˡᵃᵇ)★ 아래 배지는
//   `?? s.status` 로 떨어져 분할매수·분할매도가 도는 동안 영어 내부 이름
//   `entering`·`exiting` 을 그대로 찍었다(`scheduled_strategy_engine.py:3570·3793`).
//   「분할매수」·「분할매도」는 고객이 전략 등록 폼에서 읽는 그 글자다(`StrategyForm:1313·1321`).
// 배지에 붙는 「체결한 조각 / 전체 조각」 — 판정은 폰과 같은 한 벌이다
// (`lib/strategyRunPausedSummary.splitTrancheProgressText` · 게이트가 두 사본을 대조한다).
function splitProgress(s: ScheduledStrategyDto): string {
  return splitTrancheProgressText(
    s.status,
    s.split_buy_done,
    s.split_buy_count,
    s.split_sell_done,
    s.split_sell_count,
  )
}

const STATUS_LABEL: Record<string, string> = {
  pending_entry: '대기(감시중)',
  entered: '진입(보유중)',
  entering: '분할매수 중',
  exiting: '분할매도 중',
  paused: '일시정지',
  exited: '청산',
  expired: '만료',
  cancelled: '취소',
}

// 상태 배지 색 — entered=수익(빨강 계열 profit) / pending=경고 / paused=경고 / 나머지=슬레이트
const STATUS_COLOR: Record<string, string> = {
  pending_entry: 'bg-warn/20 text-warn',
  entered: 'bg-profit/20 text-profit',
  entering: 'bg-warn/20 text-warn',
  exiting: 'bg-profit/20 text-profit',
  paused: 'bg-slate-700 text-slate-300',
  exited: 'bg-slate-700 text-slate-400',
  expired: 'bg-slate-700 text-slate-400',
  cancelled: 'bg-slate-700 text-slate-500',
}

// 회차(물타기 차수) 최대값 — 미설정 시 단일 진입(1)
function maxTiers(s: ScheduledStrategyDto): number {
  return s.dca_max_tiers && s.dca_max_tiers > 0 ? s.dca_max_tiers : 1
}
// 현재 진행 차수 — 체결 전이면 0
function currentTier(s: ScheduledStrategyDto): number {
  return s.dca_current_tier ?? 0
}
// 투입금이 '금액' 인지 — entry_size_type 이 무엇을 세는지 본다.
// krw/usdt(·미지정) = 정산 통화 금액 / shares = 계약·주 수 / percent_balance = 잔고 비율.
// ★금액이 아닌 것을 합계에 더하면 안 된다★ 3계약 + 20% + 100,000원 = 100,023 은 없는 숫자다.
function isMoneySize(s: ScheduledStrategyDto): boolean {
  const st = (s.entry_size_type || '').toLowerCase()
  return st !== 'shares' && st !== 'percent_balance'
}

// 목록 행은 좁다 — 원화 금액만 기존대로 '만' 으로 줄인다(원화 고객 표기는 한 글자도 안 바뀐다).
// 달러 금액·계약 수·잔고 비율은 줄이지 않고 단위를 붙여 그대로 보여준다.
function investedShort(s: ScheduledStrategyDto): string {
  const v = s.entry_size_value ?? 0
  if (isMoneySize(s) && scheduledCurrency(s.asset_class) === 'KRW') {
    return v > 0 ? `${(v / 10000).toFixed(1)}만` : '—'
  }
  return scheduledSizeText(s.entry_size_type, v, s.asset_class)
}

export default function StrategyRunList() {
  // ★선택자로 읽는다 — 통째로 읽으면 호가 한 틱마다 이 패널이 통째로 다시 그려진다★
  //   (2026-09-05 조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶‴ˣ¹⁗⁗⁗ᵃ‴) `useAppStore()` 는 선택자가 없어 스토어의
  //   **아무 값이나** 바뀌면 깨어난다. 실시간 호가는 `setOrderBook`(`useBackendWS.ts:228` ·
  //   `useBridgeWS.ts:125`)으로 매 푸시마다 들어오고, 그 두 훅은 `TradingScreen.tsx:114·116`
  //   에서 `mainTab` 과 무관하게 돌아간다 — 전략 탭에 머무는 동안에도 틱은 계속 들어온다.
  //   이 목록은 `orderBook` 도 `selectedStock` 도 한 번도 안 읽는다(스토어에서 가져오는
  //   것은 모달을 여는 세터 하나뿐이고 zustand 세터는 참조가 안 바뀐다) — 그 깨움은 전부
  //   헛것이었다. 실측: 호가 100 틱 · 시세 100 틱 모두 통째 **100 회** → 선택자 **0 회**.
  const setShowStrategyModal = useAppStore((s) => s.setShowStrategyModal)
  // ★분할매수 백테스트 모달을 여는 «유일한» 문이다 (2026-09-23 · BACKLOG ᵈʳᵛ-o¹ᵇ¹³ᵃ¹)★
  //   `BacktestModal` 은 `TradingScreen.tsx:490` 이 `showBacktestModal` 로 달아 두는데
  //   `setShowBacktestModal(true)` 를 부르는 자리가 **저장소 역사 전체에 0건**이었다
  //   (`git log -S` 로 셌다). 다 만들어 놓고 문이 없어 고객은 한 번도 못 열었다 —
  //   폰의 `crypto-home` 과 같은 꼴이다. 다시 새지 않게 `src/lib/modalEntry.ts` 가 센다.
  //   ★이 자리인 이유★ 그 모달이 재는 것(하락률·승수·최대차수·분할수)이 곧 이 목록에
  //   등록하는 전략의 설정이다 — 걸기 전에 같은 설정을 과거 데이터로 시험하는 자리다.
  const setShowBacktestModal = useAppStore((s) => s.setShowBacktestModal)
  // ★[재개] 를 누르기 전에 그 전략의 «계좌» 가 멈춰 있는지 봐야 한다★
  //   (2026-09-17 · BACKLOG ˢʳˢ-a) 이 목록은 계좌와 무관하게 그 고객의 예약을 전부
  //   그리므로(`GET /api/strategies/scheduled` 의 필터는 `user_id`), 지금 고른 계좌
  //   하나가 아니라 줄마다 제 `instance_id` 로 따로 센다(`scheduledRowDead` 와 같은 규약).
  //   위 선택자 규약 그대로 — `instances` 는 `instance_sync` 스냅샷이 들어올 때만
  //   참조가 바뀐다(호가·시세 틱으로는 안 깨어난다).
  const instances = useAppStore((s) => s.instances)
  // 계좌 목록을 «읽다 실패» 했을 때의 사유. `instances: []` 하나로는 「아직 안
  // 읽었다」와 「못 읽었다」가 구분되지 않는다(2026-09-17 · BACKLOG ˢʳˢ-c¹).
  const instancesLoadError = useAppStore((s) => s.instancesLoadError)
  const [items, setItems] = useState<ScheduledStrategyDto[]>([])
  // ★'못 읽었다' 와 '없다' 를 가른다★ 판정은 순수 함수에 있다(`strategyRunListState`).
  //   `attempted` = 조회를 한 번 끝냈는가 / `fetched` = 마지막 조회가 성공했는가.
  //   예전엔 이 둘이 `loaded` 하나로 뭉쳐 있어, 첫 조회가 실패해도 「등록된 전략이
  //   없습니다」가 계좌 사실처럼 떴다(§178).
  const [attempted, setAttempted] = useState(false)
  const [fetched, setFetched] = useState(false)
  const [authed, setAuthed] = useState(true)
  const [listError, setListError] = useState('')
  // ★목록이 **언제 것**인지★ `fetched` 로는 못 답한다. 이 탭은 창이 가려지면 폴링이
  //   통째로 멈추므로(`usePolling` — 저사양 PC 대응), 돌아왔을 때 실패한 적 없이
  //   몇 시간 전 목록이 지금 목록처럼 떠 있다. 취소·정정을 못 하고 지나간다.
  const [updatedAt, setUpdatedAt] = useState<number | null>(null)
  const [now, setNow] = useState(() => Date.now())
  // 경과 표시만을 위한 타이머다 — 가려진 동안에는 이것도 멈춘다(폴링과 같은 규칙).
  useEffect(() => setVisibleInterval(() => setNow(Date.now()), 10_000), [])
  const [expanded, setExpanded] = useState<number | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)

  // ── 조건식이 지워진 전략을 **버리지 않고** 되살리기 위한 목록 ────────────────
  //   ★필요할 때만 부른다★ 되살릴 전략이 하나도 없으면 조건식 목록을 아예 안 읽는다.
  const [finqConds, setFinqConds] = useState<ConditionDto[] | null>(null)
  const [finqLoadError, setFinqLoadError] = useState('')
  const [pickId, setPickId] = useState<Record<number, number | ''>>({})

  // ── 전략 목록 로드 (5초 폴링 + 등록/취소 이벤트 즉시 갱신) ──────────────────
  const load = useCallback(async () => {
    if (!getAuthToken()) {
      // 미인증 — 물어본 적조차 없다. 빈 목록을 '전략 없음' 으로 말하지 않는다.
      setAuthed(false)
      setItems([])
      setFetched(false)
      setListError('')
      setAttempted(true)
      return
    }
    setAuthed(true)
    try {
      const data = await listScheduled()
      setItems(data || [])
      setFetched(true)
      setListError('')
      const at = Date.now()
      setUpdatedAt(at)
      setNow(at)
    } catch (e) {
      // 백엔드 미연결 — 마지막 성공 데이터 유지 (임의 생성 금지).
      // ★못 읽은 것을 '없다' 로 단정하지 않는다★ 사유는 서버 문장 그대로 보관한다.
      setFetched(false)
      setListError(apiErrorText(e, '알 수 없는 오류'))
    } finally {
      setAttempted(true)
    }
  }, [])

  // 저사양 PC 대응 — 창이 가려진 동안에는 폴링을 멈춘다
  usePolling(load, 5000)

  useEffect(() => {
    const onRefresh = () => load()
    window.addEventListener('alpha:strategy-refresh', onRefresh)
    return () => window.removeEventListener('alpha:strategy-refresh', onRefresh)
  }, [load])

  /**
   * ★이 목록에 선 전략이 «그 시간대로 주문을 낼 수 있는 계좌» 인지 (조각 ᵈʳᵛ-ⁿˣᵗˡˢᵗ)★
   * 바로 위 조각(`cb0500f07`)이 이 목록에 「거래소 … 08:00~20:00 접수」 한 줄을
   * 세웠다. 그런데 그 시간대가 **이 계좌의 증권사로 실제로 통하는지**는 아직
   * 0글자였다 — 비회원 증권사 계좌가 `auto` 로 걸려 있으면 15:30 이후 주문이
   * 거절되고, 거절이 **3연속** 쌓이면 서킷브레이커가 전략을 **영구 정지**시킨다
   * (자동 재개 없음 · `scheduled_strategy_engine.py` `_kr_offhours_note` ㉡).
   * PC 예약매매 패널과 폰 카드는 둘 다 그것을 ⚠ 로 적고 있었다.
   *
   * ★판정에는 서버 목록이 필요하다★ 회원 표는 백엔드 `app/core/venues.py` 의
   * `NXT_MEMBER_BROKERS` 한 벌이고, 화면이 사본을 두면 낡는다 — 그래서 묻는다
   * (`GET /api/venues` · 인증 불요).
   * ★언제 묻는가★ 이 ⚠ 줄이 설 수 있는 전략이 화면에 하나라도 있을 때만이다.
   * 끝난 전략에는 이 줄이 0픽셀이므로(아래 문과 같다) 「진행 중인 국내주식 전략」
   * 이 0건이면 **조회가 한 번도 안 나간다**(저사양 PC — 코인만 쓰는 고객).
   * 한 번 받으면 다시 묻지 않는다.
   * ★실패는 «아직 오는 중» 과 갈라 쥔다★ `null` 하나로 겹쳐 쥐면, 한 번 실패한
   * 고객은 이 화면을 떠날 때까지 대조가 한 글자도 안 선다. 판정은 패널과 같은
   * 한 벌(`lib/rereadAfterFail`)이고, 이미 도는 주기 조회(5초 · 창이 가려지면
   * 멈춘다)에 얹어 **실패한 동안에만 1분에 한 번** 다시 묻는다.
   */
  const [nxtMembers, setNxtMembers] = useState<string[] | null>(null)
  /* 그 조회가 **실패로 끝났는가.** 형제 다섯(`ScheduledStrategyPanel`·`StrategyForm`·
     `RegisterConfirmModal`·`ImageProposeModal`·`AIRecommendations`)과 같은 칸이다. */
  const [nxtMembersFailed, setNxtMembersFailed] = useState(false)
  /* ★같은 한 번의 조회에서 ⟪거래소 줄⟫ 도 함께 꺼낸다 — 새 라우트 0개★
     `GET /api/venues` 응답에는 회원 증권사 목록과 `venues[]` 가 같이 온다. 이 목록은
     종전에 `venues[]` 를 **버렸다** — 그 안에 그 날만 다른 시간표(`hours_today`)가
     있고, 그것이 없으면 아래 「거래소 … 평일 08:00~20:00 접수」 줄이 특례일(수능 등)에
     거짓이 된다(`lib/scheduledVenue.scheduledVenueTodayNote` 머리말).
     ★손에 든 줄은 안 비운다★ 위 회원 목록과 같은 잣대다 — 뒤 회차가 실패해도
     성공해 둔 값으로 계속 적는다(배열이 아닌 응답에는 손대지 않는다).
     ★예약매매 패널과 같은 칸이다★(`ScheduledStrategyPanel` — 같은 전략을 그리는
     형제 화면이라 갈리면 두 화면이 같은 날을 다르게 적는다). */
  const [venueRows, setVenueRows] = useState<ScheduledVenueHoursRow[] | null>(null)
  /* 마지막으로 이 조회를 **시작한** 시각(ms). `0` 은 「아직 한 번도 안 읽음」이다. */
  const [nxtMembersAt, setNxtMembersAt] = useState(0)
  //: ★아래 렌더 문과 **같은 다섯**이다★ 끝난(청산·만료·취소) 전략만 남은 화면에서
  //:   그릴 데가 없는 목록을 긁지 않는다.
  const wantNxtMembers = items.some(
    (s) => s.asset_class === 'stock' && scheduledGroup(s.status) === 'active',
  )
  useEffect(() => {
    if (!shouldRereadAfterFail({
      need: wantNxtMembers,
      have: nxtMembers !== null,
      lastAttemptAt: nxtMembersAt,
      now: Date.now(),
      minRetryMs: NXT_MEMBERS_RETRY_MS,
    })) return
    //: 날아가 있는 동안 같은 조회가 두 번 나가지 않게 **시작할 때** 올린다.
    setNxtMembersAt(Date.now())
    let alive = true
    /* ★`null` 은 «실패» 다 — 그 사실을 버리지 않는다★ 성공하면 (빈 배열이라도)
       배열이 오고 실패하면 `null` 이다. 성공하면 실패 칸을 다시 내린다. */
    fetchVenuesMeta().then(({ nxtMemberBrokers: rows, venues }) => {
      if (!alive) return
      if (rows) setNxtMembers(rows)
      if (venues) setVenueRows(venues)
      setNxtMembersFailed(rows === null)
    })
    return () => { alive = false }
    //: `now` 는 이 목록이 **이미 가진** 시계다(주기 조회 성공 때 · 10초 틱마다 갱신).
    //:   실패한 동안 다시 물을 «때» 를 주는 신호로 그것을 그대로 쓴다.
  }, [wantNxtMembers, nxtMembers, nxtMembersAt, now])

  // 되살릴 수 있는 전략이 화면에 하나라도 있을 때만 내 조건식 목록을 한 번 읽는다.
  useEffect(() => {
    if (finqConds !== null) return
    if (!items.some(canRetargetCondition)) return
    listConditions()
      .then((r) => { setFinqConds(r.items || []); setFinqLoadError('') })
      .catch((e) => {
        // 못 읽은 것을 '조건식이 없다' 로 단정하지 않는다 — 사유를 그대로 보여준다.
        setFinqConds([])
        setFinqLoadError(apiErrorText(e, '알 수 없는 오류'))
      })
  }, [items, finqConds])

  const toggleExpand = (id: number) => setExpanded((prev) => (prev === id ? null : id))

  // ── 취소 — pending_entry/entered 만 가능. cancelScheduled 후 즉시 갱신 ────────
  //: ★«취소» 가 매도가 아니라는 사실을 누르기 전에 말한다★
  //:   (2026-09-26 · BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ 의 `--locals onCancel` 쌍)
  //:   `entered` 전략을 취소하면 이미 사 둔 물량은 그대로 남고 익절·손절 감시만
  //:   사라진다(라우트가 `status` 만 쓴다). 종전 확인창은 이름만 말했다.
  const handleCancel = async (s: ScheduledStrategyDto) => {
    const id = s.id
    if (!confirm(scheduledCancelConfirmText({
      symbol: s.symbol, symbolName: s.symbol_name, status: s.status,
      entryFillQty: s.entry_fill_qty, assetClass: s.asset_class,
    }))) return
    setBusyId(id)
    try {
      // ★응답을 버리지 않는다 (2026-09-14 · BACKLOG ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ¹ᶜ¹)★
      //   예약 취소는 전략 상태만 바꾼다 — 증권사에 이미 나간 지정가 주문은
      //   **그대로 살아 있다.** 종전에는 반환값을 받지도 않아 「전략 취소됨」 한 마디였다.
      const res = await cancelScheduled(id)
      await load()
      // 목록을 먼저 맞춘 «뒤» 에 띄운다. 할 말이 없으면 종전 성공 토스트 그대로.
      if (!toastOpenOrdersLeft(res)) toastSuccess('전략 취소됨')
    } catch (e) {
      toastError(`취소 실패: ${apiErrorText(e, '잠시 후 다시 시도해주세요')}`)
    } finally {
      setBusyId(null)
    }
  }

  // ── 재개 — paused 만 가능. resumeScheduled 후 즉시 갱신. 로딩/에러 정직 처리 ─────
  //   ★멈춰 있는 계좌에서 켜면 화면과 실계좌가 어긋난다 — 누르기 전에 말한다★
  //   (2026-09-17 · BACKLOG ˢʳˢ-a) 일괄 재개는 백엔드가 계좌 상태를 보고 막는데
  //   (`instance_not_running`), 이 전략별 재개는 그 검사가 서버에 **한 줄도 없다**
  //   (`scheduled_strategy.py:1390`). 예약매매 루프는 `TradingInstance.status` 를
  //   보지 않으므로 계좌가 「중지」인 채로 주문이 나간다.
  //   ★막지 않는다 — 말하고 고객이 고른다★ 판정·문구는 폰과 같은 한 벌
  //   (`lib/singleResumeWhileStopped`). 계좌 상태를 모르면 한 글자도 안 띄운다(§178).
  const handleResume = async (s: ScheduledStrategyDto) => {
    const id = s.id
    const warn = await singleResumeWarningWithRefresh({
      instanceId: s.instance_id,
      instances,
      symbolLabel: s.symbol_name || s.symbol,
      //   목록을 «읽다 실패» 했으면 그 사유를 그대로 싣는다(ˢʳˢ-c¹) — 계좌를 가장
      //   모르는 갈래가 경고가 가장 없는 갈래였다. 아직 «안 읽었을» 뿐이면 null 이다.
      instancesError: instancesLoadError,
      // ★그 사유가 남아 있으면 «그 자리에서» 다시 읽는다★ (ˢʳˢ-c¹ᵃ) 종전 PC 는
      // 한 번 실패하면 다시 읽을 길이 앱 재시작뿐이었다 — 부팅 토스트의 [다시 시도] 는
      // 토스트가 사라지면 누를 데가 없고, 매매 화면은 조건부 렌더라 재마운트가 없다.
      // 읽히면 정확한 상태로 말하고(가동 중이면 경고 없이 바로 재개), 또 실패하면
      // 방금 잰 사유로 말한다. 사유가 없는 평소에는 **호출 0회**다.
      reload: () => reloadInstancesNow(useAppStore),
    })
    if (warn && !confirm(singleResumeConfirmText(warn))) return
    setBusyId(id)
    try {
      await resumeScheduled(id)
      toastSuccess('전략 재개됨')
      await load()
    } catch (e) {
      toastError(`재개 실패: ${apiErrorText(e, '잠시 후 다시 시도해주세요')}`)
    } finally {
      setBusyId(null)
    }
  }

  // ── #43 매수정지/해제 — 신규매수만 차단, 매도는 계속. ─────────────────────────
  const handleHaltBuy = async (id: number, halt: boolean, status?: string | null) => {
    setBusyId(id)
    try {
      // ★알리는 글자를 폰과 한 벌로 옮겼다(2026-09-27 · 조각 ᵈʳᵛ-ᵇʰᵃˡᵗ²⑴)★
      //   폰에 같은 손잡이를 세우면서 문구가 갈라지면, 같은 전략을 두 기기에서 끈
      //   고객이 다른 말을 읽는다. 글자는 이 화면 원문 그대로다(새 어휘 0글자).
      if (halt) { await haltBuyScheduled(id); toastSuccess(BUY_HALT_DONE_TEXT) }
      // ★멈춰 둔 전략에는 「매수 재개됨」이라고 안 적는다(2026-09-28 · 조각 ⓛ · §178)★
      //   그 전략은 매도까지 멈춰 있어 푼 뒤에도 한 주도 안 산다 — 글자는 한 벌
      //   (`buyResumeDoneText`)이 고른다.
      else { await resumeBuyScheduled(id); toastSuccess(buyResumeDoneText(status)) }
      await load()
    } catch (e) {
      toastError(`${halt ? '매수정지' : '매수재개'} 실패: ${apiErrorText(e, '잠시 후 다시 시도해주세요')}`)
    } finally {
      setBusyId(null)
    }
  }

  // ── 조건식이 지워진 전략에 **내 다른 조건식**을 다시 지정 ────────────────────
  //   ★고객이 잃는 것이 없어야 한다★ 종목·수량·익절·손절·만기는 그대로 두고
  //   진입 조건식 하나만 바꾼다(백엔드가 `entry_value` 한 칸만 쓴다).
  const handleRetarget = async (id: number) => {
    const cid = pickId[id]
    if (!(Number(cid) > 0)) { toastError('다시 지정할 조건식을 고르세요'); return }
    setBusyId(id)
    try {
      const updated = await retargetEntryCondition(id, Number(cid))
      toastSuccess(`조건검색식 재지정됨${updated.entry_condition_name ? ` — ${updated.entry_condition_name}` : ''}`)
      setPickId((prev) => ({ ...prev, [id]: '' }))
      await load()
    } catch (e) {
      // ★실패를 성공처럼 보이게 하지 않는다★ 서버 사유를 그대로 띄운다(§178).
      toastError(`조건식 재지정 실패: ${apiErrorText(e, '잠시 후 다시 시도해주세요')}`)
    } finally {
      setBusyId(null)
    }
  }

  // 요약 집계 — 감시중(pending)/보유중(entered)/총 투입 (엔진 자동, '실행중' 표기 금지)
  const watching = items.filter((s) => s.status === 'pending_entry').length
  const holdingCount = items.filter((s) => s.status === 'entered').length
  // ★통화·단위를 섞어 더하지 않는다★ 원화는 원화끼리, 달러는 달러끼리 센다.
  //   계약 수·잔고 비율은 금액이 아니라서 어느 합계에도 못 들어간다 — 건수로만 밝힌다.
  const activeItems = items.filter((s) => s.status === 'pending_entry' || s.status === 'entered')
  const investedKrw = activeItems
    .filter((s) => isMoneySize(s) && scheduledCurrency(s.asset_class) === 'KRW')
    .reduce((acc, s) => acc + (s.entry_size_value ?? 0), 0)
  const investedUsd = activeItems
    .filter((s) => isMoneySize(s) && scheduledCurrency(s.asset_class) === 'USD')
    .reduce((acc, s) => acc + (s.entry_size_value ?? 0), 0)
  const nonMoneyCount = activeItems.filter((s) => !isMoneySize(s)).length
  //: ★일시정지가 요약에서 통째로 빠져 있었다★ 위 세 칸은 pending_entry/entered 만
  //:   센다. 인스턴스를 [⏸ 일시정지] 하면 그 계좌 전략이 한꺼번에 `paused` 가 되므로
  //:   (`pause_strategies_for_instance`) 화면은 「보유중 0개 · 총 투입 —」이 된다.
  //:   보유 중이던 전략의 포지션은 청산되지 않고 그대로 남아 있다 — 세 칸의 뜻은
  //:   그대로 두고, 빠진 만큼을 아래 한 줄로 사실대로 덧붙인다(§178).
  const pausedSummary = strategyRunPausedSummary(items, scheduledCurrency)
  //: ★분할이 도는 중인 전략도 세 칸에서 통째로 빠져 있었다★ `entering`(분할매수
  //:   진행 중)·`exiting`(분할매도 진행 중)은 **첫 조각이 이미 체결된 뒤**의
  //:   상태라 돈이 들어가 있는데도 위 `activeItems` 에 안 들어간다. 일시정지와
  //:   같은 길을 쓴다 — 세 칸의 뜻은 그대로 두고 빠진 만큼을 아래 줄로 말한다.
  const splitLines = strategyRunSplitSummary(items, scheduledCurrency)

  // ── 빈 상태 ─────────────────────────────────────────────────────
  const view = strategyRunListView({
    attempted, fetched, authed, errorText: listError, itemCount: items.length,
    updatedAt, now,
  })

  if (items.length === 0) {
    return (
      <div className="flex flex-col min-h-full items-center justify-center text-slate-500 gap-3">
        {view.showEmptyBox ? (
          <>
            <div className="text-xs">등록된 전략이 없습니다</div>
            <button
              onClick={() => setShowStrategyModal(true)}
              className="text-xxs bg-blue-600/20 border border-blue-500/40 text-blue-400 px-3 py-1.5 rounded-lg hover:bg-blue-600/30 transition-colors"
            >
              + 종목 추가
            </button>
            <button
              onClick={() => setShowBacktestModal(true)}
              title={BACKTEST_DOOR_TITLE}
              className="text-xxs border border-navy-600 text-slate-400 px-3 py-1.5 rounded-lg hover:text-slate-200 hover:border-navy-500 transition-colors"
            >
              {BACKTEST_DOOR_LABEL}
            </button>
          </>
        ) : (
          view.notice && (
            <div className="text-xs text-warn text-center px-4 leading-relaxed">{view.notice}</div>
          )
        )}
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full">
      {/* 낡음 표시 — 목록은 들고 있지만 마지막 조회가 실패한 구간 */}
      {view.staleHint && (
        <div className="shrink-0 px-2 pt-2 text-xxs text-warn">{view.staleHint}</div>
      )}

      {/* 이 목록이 **언제 기준인지**. 체결/미체결 탭의 `FreshnessLine` 과 같은 표기 한 벌
          (`dataFreshness`)이다. 좁은 열에서 `truncate` 로 덮지 않고 줄을 접는다.
          ★㋿⁴⁷ — 크기를 rem 으로 둔다(큰글씨 배율이 걸린다)★ 제 줄을 통째로 쓰는 블록이고
          `whitespace-nowrap` 이 없어 커지면 세로로만 자란다 — 재지 않았다. */}
      {view.freshLine && (
        <div
          className={`shrink-0 px-2 pt-1 text-[0.625rem] leading-relaxed ${
            view.freshStale ? 'text-warn' : 'text-slate-500'
          }`}
        >
          {view.freshLine}
        </div>
      )}

      {/* 📉 분할매수 백테스트 문 — 목록이 비어 있지 않을 때의 자리.
          ★요약 칸(`showStats`) 바깥에 둔다★ 목록을 못 받은 구간에도 이 문은 살아 있어야
          한다 — 조회 실패는 백테스트와 무관하고, 그때야말로 고객이 설정을 시험해 보는
          자리다. 빈 상태의 짝은 위쪽 early-return 안에 있다(같은 글자 한 벌). */}
      <div className="shrink-0 px-2 pt-2">
        <button
          onClick={() => setShowBacktestModal(true)}
          title={BACKTEST_DOOR_TITLE}
          className="w-full py-1.5 bg-navy-900 hover:bg-navy-700 border border-navy-600 text-slate-300 text-xxs rounded-lg transition-colors"
        >
          {BACKTEST_DOOR_LABEL}
        </button>
      </div>

      {/* 요약 — 실데이터 집계 (감시중 / 보유중 / 총 투입) */}
      {view.showStats && (
      <div className="grid grid-cols-3 gap-1 p-2 shrink-0">
        <div className="bg-navy-800 rounded-lg p-2 text-center">
          <div className="text-xxs text-slate-500 mb-0.5">감시중</div>
          <div className="text-sm font-bold text-warn">{watching}개</div>
        </div>
        <div className="bg-navy-800 rounded-lg p-2 text-center">
          <div className="text-xxs text-slate-500 mb-0.5">보유중</div>
          <div className="text-sm font-bold text-profit">{holdingCount}개</div>
        </div>
        <div className="bg-navy-800 rounded-lg p-2 text-center">
          <div className="text-xxs text-slate-500 mb-0.5">총 투입</div>
          {investedKrw <= 0 && investedUsd <= 0 ? (
            <div className="text-sm font-bold font-mono text-slate-200">—</div>
          ) : (
            <div className="text-sm font-bold font-mono text-slate-200 leading-tight">
              {investedKrw > 0 && <div>{(investedKrw / 10000).toFixed(1)}만</div>}
              {investedUsd > 0 && (
                <div>
                  ${investedUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </div>
              )}
            </div>
          )}
          {nonMoneyCount > 0 && (
            <div className="text-xxs text-slate-500" title="계약 수·잔고 비율로 등록한 전략은 금액이 아니라서 합계에 넣지 않았습니다">
              외 {nonMoneyCount}건
            </div>
          )}
        </div>
      </div>
      )}

      {/* 일시정지 고지 — 요약 세 칸에서 빠진 만큼을 사실대로 말한다.
          ★없으면 줄 자체를 안 그린다★ 일시정지가 0건이면 아무 말도 하지 않고,
          목록을 아직 못 받은 구간(`showStats === false`)에서는 세어 본 적이 없으므로
          숫자를 내지 않는다(요약 세 칸과 같은 잣대). */}
      {view.showStats && pausedSummary.count > 0 && (
        <div className="shrink-0 mx-2 mb-2 rounded-lg border border-warn/30 bg-warn/10 p-2 text-xxs leading-relaxed text-warn">
          <div className="font-bold">{pausedSummary.headline}</div>
          {pausedSummary.heldLine && <div className="text-slate-300">{pausedSummary.heldLine}</div>}
          {pausedSummary.heldAmountLine && (
            <div className="text-slate-400 font-mono">{pausedSummary.heldAmountLine}</div>
          )}
          {pausedSummary.unknownLine && <div className="text-slate-300">{pausedSummary.unknownLine}</div>}
        </div>
      )}

      {/* 분할 진행중 고지 — 요약 세 칸에서 빠진 만큼을 사실대로 말한다.
          ★일시정지 고지와 같은 잣대★ 0건이면 줄 자체를 안 그리고, 목록을 아직 못
          받은 구간(`showStats === false`)에서는 세어 본 적이 없으므로 안 낸다. */}
      {view.showStats && splitLines.length > 0 && (
        <div className="shrink-0 mx-2 mb-2 rounded-lg border border-warn/30 bg-warn/10 p-2 text-xxs leading-relaxed text-warn">
          {splitLines.map((line, i) => (
            <div key={line} className={i === 0 ? 'font-bold' : 'text-slate-300'}>{line}</div>
          ))}
        </div>
      )}

      {/* 전략 목록 */}
      <div className="flex-1 overflow-auto p-2 space-y-2">
        {items.map((s) => {
          const tiers = maxTiers(s)
          const tier = currentTier(s)
          //: 하락 트리거 0 게이트 — **접힌 머리줄**의 회차 점/배지도 이 판정을 본다.
          //:   펼친 상세가 쓰는 그 식·그 회차값이다(한 벌 `dcaPreviewText`).
          const dcaDropGated = dcaDropGateApplies({ tiers: s.dca_max_tiers, dropPct: s.dca_drop_pct })
          const canCancel = s.status === 'pending_entry' || s.status === 'entered'
          const isPaused = s.status === 'paused'
          const isCircuit = isPaused && s.exit_reason === 'circuit_breaker'
          const pauseReason = isPaused ? cleanPauseNote(s.note) : ''
          const name = s.symbol_name || s.symbol
          return (
            <div key={s.id} className="bg-navy-800 rounded-xl overflow-hidden border border-navy-700">
              {/* 헤더 행 */}
              <button
                className="w-full flex items-center gap-2 px-3 py-2.5 hover:bg-navy-700 transition-colors text-left"
                onClick={() => toggleExpand(s.id)}
              >
                {/* 상태 배지 */}
                <span className={`text-xxs px-2 py-0.5 rounded shrink-0 ${STATUS_COLOR[s.status] ?? 'bg-slate-700 text-slate-400'}`}>
                  {/* ★진행분을 함께 적는다(2026-09-27)★ 「분할매수 중」만으로는 3회짜리
                      전략이 몇 조각 나갔는지 알 수 없었다. 서버가 안 실어 보낸 회에는
                      한 글자도 안 붙는다(`splitTrancheProgressText`). */}
                  {`${STATUS_LABEL[s.status] ?? s.status}${splitProgress(s) ? ` ${splitProgress(s)}` : ''}`}
                </span>
                {/* 긴급정지(서킷브레이커 자동정지) — paused + circuit_breaker 일 때 경고색 뱃지 */}
                {s.status === 'paused' && s.exit_reason === 'circuit_breaker' && (
                  <span
                    className="text-xxs px-2 py-0.5 rounded min-w-0 truncate bg-warn/20 text-warn"
                    title={cleanPauseNote(s.note) || '연속 실패로 자동 정지되었습니다'}
                  >
                    ⛔ 긴급정지(연속실패)
                  </span>
                )}
                {/* #43 매수정지 뱃지 — 신규매수만 막고 매도는 진행 중.
                    ★판정·문구를 폰과 같은 한 벌로 옮겼다(2026-09-27 · 조각 ᵈʳᵛ-ᵇʰᵃˡᵗ)★
                    종전 조건은 `s.buy_halted && s.status !== 'paused'` 라 **청산완료·
                    만료·취소** 줄에도 붙었다 — 이 칸은 청산 뒤에도 그대로 남는데
                    (`False` 로 되돌리는 곳은 `/resume-buy` 하나뿐이다) 엔진은 종료
                    상태를 더 보지 않으므로, 끝난 전략에 「매수정지」를 적는 것은 지금
                    무언가 막혀 있다는 거짓이다(§178).
                    ★그리고 이 배지는 여태 **이 화면 하나**에만 있었다★ 폰 예약매매
                    목록·PC 예약매매 패널은 `buy_halted` 를 읽는 자리가 0곳이었다. */}
                {/* ★일시정지한 줄에도 선다 — 풀이는 갈라 적는다(2026-09-28 · 조각 ᵈʳᵛ-ʳᶜʸᶜ¹ ⓚ)★
                    `buy_halted` 는 `/pause`·`/resume` 이 안 건드리고 복귀 규칙 한 벌
                    (`resume_strategy_row`)도 안 지운다 — 그래서 멈춰 둔 전략을 [재개] 하면
                    신규매수는 계속 막힌 채로 돌아온다. 종전에는 그 줄에 이 배지가 0픽셀이라
                    고객이 그 사실을 읽을 곳이 없었다. 툴팁 문구는 `buyHaltedHintText` 가
                    고른다 — 멈춘 줄에 「매도는 계속됩니다」를 적으면 거짓이다(§178). */}
                {!!buyHaltedBadgeText(s.status, s.buy_halted) && (
                  <span className="text-xxs px-2 py-0.5 rounded min-w-0 truncate bg-warn/15 text-warn"
                    title={buyHaltedHintText(s.status, s.buy_halted)}>
                    {buyHaltedBadgeText(s.status, s.buy_halted)}
                  </span>
                )}

                {/* 신용융자(레버리지) 배지 — 판정·문구를 폰과 같은 한 벌로 옮겼다
                    (2026-09-27 · 조각 ᵈʳᵛ-ᶜʳᵈˡⁿ⑴).
                    ★없던 사실이 아니다 — 읽는 자리가 없었을 뿐이다★ 목록 응답은
                    `use_credit` 을 진작부터 싣고(`scheduled_strategy.py:261`) 엔진은
                    그 값으로 **실제로 신용융자 매수 주문**을 낸다
                    (`scheduled_strategy_engine.py:2263`·`:2991`·`:3492`). 그런데
                    2026-09-27 까지 PC 에서 그 칸을 읽는 자리는 **0곳**이었다 —
                    있던 한 줄(`backend.ts:1919`)은 «등록 요청» 타입이다. 즉 PC 로
                    보는 고객은 **어느 전략이 빌린 돈으로 사는지** 알 수 없었다.
                    ★살아 있는 전략에만 적는다★ 청산·만료·취소된 줄에 「매수」를
                    앞날의 이야기로 적으면 거짓이다(§178). 문은 이 줄의 이웃들과 같은
                    판정 한 벌 `scheduledGroup`(:607·:669) — 2026-09-28 까지는 넷
                    (`checkNoteWhileWatching`)이라 **폰과 같이** `paused` 에 0픽셀이었다
                    (조각 ᵈʳᵛ-ʳᶜʸᶜ¹ ⓙ · 근거는 `creditStrategyNote.ts` 머리말).
                    ★모르면 침묵한다★ 구버전 서버는 이 칸을 안 준다 — `false` 로
                    가정해 「현금 매수」라고 적지 않는다. */}
                {!!creditStrategyBadgeText(s.status, s.use_credit) && (
                  <span className="text-xxs px-2 py-0.5 rounded min-w-0 truncate bg-warn/20 text-warn"
                    title={creditStrategyNote({ useCredit: s.use_credit }) ?? undefined}>
                    {creditStrategyBadgeText(s.status, s.use_credit)}
                  </span>
                )}

                {/* 청산 주문이 **지정가**인 전략 배지 — 판정·문구를 전략 상세·전략마켓
                    상세 표와 같은 한 벌로 옮겼다 (2026-10-15 · 조각 ᵈʳᵛ-ᵉˣᵗᵒʳᵈᵈᵉᵗ ㊁).
                    ★없던 사실이 아니다 — 이 목록에서 읽는 자리가 0곳이었다★ 목록 응답은
                    `use_market_exit` 을 진작부터 싣고(`routes/scheduled_strategy.py:247` ·
                    DTO `api/backend.ts:1905`) 엔진의 청산 네 자리가 **전부** 그 값으로
                    주문 종류를 가른다(`scheduled_strategy_engine.py:2582`·`:3295`·
                    `:3437`·`:3847` — `"market" if strategy.use_market_exit else "limit"`).
                    지정가 쪽은 한도가격이 그 시점의 `current_price` 라 **가격이 그 아래로
                    지나가면 체결되지 않고 보유가 그대로 남는다.** 그런데 2026-10-15 까지
                    이 파일에서 그 칸의 grep 은 **0건**이었다 — 같은 전략을 종목 탭을 눌러
                    전략 상세로 보면 ⚠ 한 줄이 서는데 **이 목록에서만 사라졌다.**
                    ★좁은 행이라 짧게 적는다★ 상세의 180자가 아니라 형제
                    `⚠️ 신용융자` 와 같은 꼴(짧은 배지 + `title` 툴팁)이고, 툴팁은 상세가
                    적는 그 한 줄 그대로다 — 글자를 새로 짓지 않았다.
                    ★위험한 쪽이 켜진 회만 선다★ 시장가(기본값)·구버전 서버(칸 없음)·
                    끝난 전략에는 **0픽셀** 이다(`exitOrderTypeBadgeText` 가 가른다) —
                    그러므로 거의 모든 고객 화면은 0픽셀도 안 바뀐다.
                    ★이웃 둘과 같이 줄어든다★ `min-w-0 truncate` 라 좁은 목록폭에서 이
                    배지가 압축을 함께 받는다(종목명 칸은 `min-w-[4rem]` 바닥폭이 있고,
                    이 배지도 `title` 이 있어 줄어도 읽을 방법이 남는다 — 조각 ㋸⁗³ᵐ⁸ᵃ). */}
                {!!exitOrderTypeBadgeText(s.status, s.use_market_exit) && (
                  <span className="text-xxs px-2 py-0.5 rounded min-w-0 truncate bg-warn/20 text-warn"
                    title={exitOrderTypeSavedNote({ useMarketExit: s.use_market_exit, status: s.status }) ?? undefined}>
                    {exitOrderTypeBadgeText(s.status, s.use_market_exit)}
                  </span>
                )}

                {/* 종목명 + 코드 */}
                {/* ★이름칸은 이 줄에서 압축을 혼자 다 받는다★ 좌우 뱃지·숫자열이 전부
                    `shrink-0` 인데 이 칸만 `flex-1 min-w-0` 이라, 조각 ㋸⁗³ᵐ⁸ᵃ 실측에서
                    창이 좁을수록(목록폭 560px) 뱃지 둘이 붙는 순간 **폭이 0 이 됐다** —
                    ⛔긴급정지·⏸매수정지 가 붙은 행, 즉 어느 전략이 멈췄는지 가장 알아야
                    하는 행에서 종목명이 통째로 사라졌다(288조합 중 40행이 box=0).
                    그래서 ⓐ 바닥폭 `min-w-[4rem]` 을 주고 ⓑ 대신 뱃지 둘을 줄어들 수 있게
                    바꿨다(그 둘은 이미 `title` 이 있어 줄어도 읽을 방법이 남는다).
                    ⓒ 종목명에는 `title` 이 없어 잘리면 읽을 방법이 아예 없었다 — 붙인다. */}
                <div className="flex-1 min-w-[4rem]">
                  <div className="text-xs font-semibold text-slate-200 truncate" title={name}>{name}</div>
                  <div className="text-xxs text-slate-500 truncate font-mono" title={s.symbol}>{s.symbol}</div>
                </div>

                {/* 투입금 (실데이터) */}
                <div className="text-right shrink-0">
                  <div className="text-xs font-mono font-bold text-slate-200">
                    {investedShort(s)}
                  </div>
                  <div className="text-xxs text-slate-500">투입금</div>
                </div>

                {/* 회차 진행 (물타기 차수 dca_current_tier / dca_max_tiers)
                    ★점은 6차부터 종목명을 밀어낸다★ 점 한 개가 `w-4`(1rem) + `gap-0.5` 라
                    회차 수만큼 **고정폭**으로 늘어난다(회차는 고객이 1~10 에서 고른다 —
                    `StrategyForm.tsx:592`). 조각 ㋸ 실측: 145% · 10차 · 긴급정지 뱃지가
                    겹치면 고정폭이 651px 이 되어 종목명 칸이 113px 만 남고
                    `KODEX 인버스 코스닥150`(217px)이 **104px 잘렸다** — 하필 긴급정지된
                    행에서 어느 전략이 멈췄는지를 못 읽는다.
                    항목 지시대로 스크롤로 덮지 않고 **칸을 줄여** 폭 안에 넣는다:
                    5차까지는 점 그대로, 6차부터는 펼침 상세(:463)가 이미 쓰는
                    `{tier}/{tiers}` 표기 한 벌로 접는다(새 문구 0개). */}
                {/* ★끝난 전략에는 이 칸이 0픽셀이다(2026-09-28 · 조각 ᵈʳᵛ-ʳᶜʸᶜ¹ ⓘ)★
                    이 블록은 상태 문이 **0개**였다 — 같은 패널이 청산·만료·취소된 줄도
                    그리므로(`closedScheduledList`) 이미 끝난 전략에 「2/3」이 서서 «1차가
                    더 들어갈 것» 처럼 읽혔다(§178 — 지나간 일을 지금 일처럼 적는 것이다).
                    폰은 반대로 일시정지한 줄에 0픽셀이었다 — 문을 **판정 한 벌**
                    (`scheduledGroup`)로 같이 맞췄다. `paused` 에는 그린다: 되돌릴 수
                    있는 정지라 이미 들어간 차수가 그대로 남고, 멈춰 있다는 사실은 아래
                    일시정지 상자가 따로 적는다. */}
                {/* ★접힌 머리줄도 이제 말한다(2026-10-03 · 조각 ᵈʳᵛ-ᵈᶜᵃᵈʳᵖᵍᵃᵗᵉ ㊁)★
                    펼친 상세는 ⚠ 한 줄을 적는데 **펼치지 않은 고객은 점 세 개만** 봤다 —
                    하락 트리거가 0 이면 엔진이 2차 이후를 평가조차 하지 않으므로
                    (`scheduled_strategy_engine.py:2981`) 2~n 번 점은 **영영 안 찬다**.
                    ★픽셀을 1도 더하지 않는다★ 바로 위 실측(145% · 10차 · 뱃지 겹침)에서
                    이 칸은 종목명을 104px 잘라낸 적이 있다. 그래서 글자를 더하는 대신
                    ⒜ `title`(툴팁)과 ⒝ 안 찰 점의 **숫자 색**만 바꾼다 — 둘 다
                    레이아웃 0px 이고 상자·간격·여백 클래스는 종전 그대로다.
                    색은 상세의 ⚠ 줄과 **같은 `text-warn`** 이고 문구는 **같은 한 벌**이다
                    (새 낱말 0글자) · 회차값도 상세와 같은 `s.dca_max_tiers ?? 2` 다.
                    ★걸리지 않은 회는 0글자·0px 바뀜★ 점 묶음 title 은 `undefined` 고
                    6차 배지는 종전 그 한 줄을 그대로 쓴다. */}
                {scheduledGroup(s.status) === 'active' && (tiers <= 5 ? (
                  <div
                    className="flex gap-0.5 shrink-0"
                    title={dcaDropGated ? dcaDropGateListNote(s.dca_max_tiers ?? 2) : undefined}
                  >
                    {Array.from({ length: tiers }).map((_, i) => (
                      <div
                        key={i}
                        className={`w-4 h-4 rounded-sm text-xxs flex items-center justify-center font-bold ${
                          i < tier
                            ? 'bg-blue-600 text-white'
                            : dcaDropGated
                              ? 'bg-navy-700 text-warn'
                              : 'bg-navy-700 text-slate-600'
                        }`}
                      >
                        {i + 1}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div
                    className={`shrink-0 text-xxs font-mono font-bold px-1.5 py-0.5 rounded-sm bg-navy-700 whitespace-nowrap ${
                      dcaDropGated ? 'text-warn' : 'text-slate-300'
                    }`}
                    title={dcaDropGated
                      ? dcaDropGateListNote(s.dca_max_tiers ?? 2)
                      : `물타기 회차 ${tier}/${tiers} — 회차가 6차 이상이면 점 대신 숫자로 적습니다`}
                  >
                    {tier}/{tiers}
                  </div>
                ))}

                {/* 펼치기 화살표 */}
                <span className={`text-slate-500 text-xs transition-transform ${expanded === s.id ? 'rotate-180' : ''}`}>▼</span>
              </button>

              {/* 상세 패널 */}
              {expanded === s.id && (
                <div className="border-t border-navy-700 px-3 py-3 space-y-3">
                  {/* ★아래 모든 줄이 거짓말이 되는 단 하나의 경우(§178)★
                      이 전략이 걸려 있는 «계좌» 가 백엔드에 어댑터가 없는 증권사로
                      만들어진 것이면, 엔진은 broker 를 못 만들어
                      `_record_check("증권사/거래소 연결이 없어 점검할 수 없습니다.")`
                      만 남기고 끝난다(`scheduled_strategy_engine.py:2859`) — 상태는
                      `pending_entry` 그대로라 배지는 **영원히 「감시중」** 이고 조건이
                      도달해도 주문은 한 건도 안 나간다. 조건감시조차 못 하므로 위 진입
                      현황·회차 막대·목표선·⚠ 줄들보다 **먼저** 말해야 한다.
                      ★판정·문구는 PC 한 벌 그대로★ `lib/scheduledRowDead.ts` →
                      `deadInstanceNotice`(탭줄 ⛔ · 첫 화면 배너와 같은 것). PC 예약매매
                      패널은 2026-09-10 부터 「진행 중」·「일시정지」 두 목록에 적고
                      있었는데(`ScheduledStrategyPanel.tsx:1589`·`:1827`) 이 화면은
                      `dead` grep **0건** 이었다 — 같은 전략을 어느 화면으로 보느냐로
                      갈려 있었다.
                      ★이 목록이 보는 활성 계좌 하나로는 못 잡는다★
                      `GET /api/strategies/scheduled` 의 필터는 `user_id` 라 지금 다른
                      계좌를 보고 있어도 죽은 계좌로 걸어 둔 줄이 함께 그려진다. 그래서
                      줄마다 제 `instance_id` 로 따로 센다(판정 한 벌이 그 일을 한다).
                      ★자리·문은 이웃 ⚠ 줄들과 같다★ `scheduledGroup(s.status) === 'active'`
                      — 청산·만료·취소된 줄은 이제 주문할 일이 없으므로 적지 않는다.
                      ★모르면 침묵한다★ 계좌 목록을 아직 못 읽었거나 `instance_id` 가
                      어느 계좌와도 안 맞으면 판정이 `null` 이다(§178). */}
                  {scheduledGroup(s.status) === 'active' && (() => {
                    const dead = scheduledRowDeadNotice(s.instance_id, instances)
                    if (!dead) return null
                    return (
                      <div className="text-loss text-xxs leading-relaxed font-bold">
                        {dead.mark} {dead.text}
                      </div>
                    )
                  })()}

                  {/* 진입/체결 현황 — 가격이 있으면 진입한 줄, 없으면 감시중.
                      ★가격이 있다고 «샀다» 가 아니다★ `entry_fill_confirmed === false` 면
                      증권사가 주문을 **접수(ack)만** 한 상태이고 `entry_fill_price` 는
                      그 시점 현재가를 **가정한 값**이다(서버 DTO 머리말) — 지정가가
                      아직 안 닿으면 **한 주도 안 산** 상태다. 미확정은 실패가 아니다.
                      이 목록은 그 칸을 **0건** 읽어 접수만 된 회도 초록 「✓ 체결」 로
                      단정했고, 매매화면을 열면 **가장 먼저 보이는** 줄이 그것이었다.
                      판정·글자는 `lib/entryFillPending` 한 벌 — 예약매매 패널·전략
                      상세·폰 카드가 같은 글자를 쓴다(두 벌이 되면 같은 전략을 두
                      화면에서 본 고객이 어느 쪽이 체결인지 고를 수 없다). */}
                  <div>
                    <div className="text-xxs text-slate-500 mb-1.5">진입 현황</div>
                    {s.entry_fill_price > 0 ? (
                      <>
                        <div className="flex items-center justify-between text-xxs">
                          <span className={entryFillQtyPending(s.entry_fill_confirmed, s.entry_fill_source) ? 'text-slate-400' : 'text-profit'}>
                            {entryFillBadgeText(s.entry_fill_confirmed, s.entry_fill_source)}
                          </span>
                          <span className={`font-mono ${entryFillQtyPending(s.entry_fill_confirmed, s.entry_fill_source) ? 'text-slate-400' : 'text-slate-300'}`}>
                            {s.entry_fill_qty > 0
                              ? `${s.entry_fill_qty.toLocaleString()} ${entryFillAtText(s.entry_fill_confirmed)}`
                              : entryFillAtText(s.entry_fill_confirmed)}
                            {scheduledPriceText(s.entry_fill_price, s.asset_class)}
                          </span>
                        </div>
                        {/* ★꼬리말은 줄을 바꿔 적는다★ 위 줄은 `justify-between` 으로
                            배지와 수량·가격이 좌우로 서 있어, 꼬리말을 배지 옆에
                            붙이면 좁은 폭에서 가격 칸을 밀어낸다. 예약매매 패널과
                            같은 글자를, 폭이 다른 이 목록에서는 아래 줄에 둔다. */}
                        {entryFillHintText(s.entry_fill_confirmed, s.entry_fill_source) && (
                          <div className="text-xxs text-slate-500 mt-0.5">
                            {entryFillHintText(s.entry_fill_confirmed, s.entry_fill_source)}
                          </div>
                        )}
                        {/* ★「진입 현황」 의 수가 ⟪진입 때 산 수⟫ 가 아닌 회★ 절반익절이 한 번
                            나가면 엔진이 그 자리에서 `entry_fill_qty` 를 깎는다
                            (`scheduled_strategy_engine.py:3371`) — 위 줄의 수가 바로 그 수다.
                            가격은 진입가 그대로라 고객은 ⟪진입 때 50주를 샀다⟫ 로 읽거나
                            ⟪증권사가 반만 사 줬다⟫ 로 읽었다. 판정·글자는 전략 상세와
                            **같은 한 벌**(`lib/halfSoldNote`)이고, 서버가 `half_sold` 를
                            안 주는 회(구버전)·보유가 끝난 회에는 **0픽셀**이다(§178). */}
                        {(() => {
                          const note = halfSoldEntryQtyNote({
                            halfSold: s.half_sold,
                            halfSellPct: s.half_sell_pct,
                            status: s.status,
                            qty: s.entry_fill_qty,
                            qtyLabel: '진입 현황',
                          })
                          if (!note) return null
                          return <div className="text-warn text-xxs leading-relaxed mt-0.5">{note}</div>
                        })()}
                      </>
                    ) : (
                      <div className="flex items-center justify-between text-xxs">
                        <span className="text-warn">감시중</span>
                        {/* ★조건검색식 진입은 '어느 조건식인지' 까지 적는다★
                            `entry_value` 가 가격이 아니라 조건식 ID 라 라벨은 여태
                            '조건검색식 충족' 한 마디였다 — 조건식을 여러 개 만든
                            고객은 이 전략이 그중 무엇으로 사는지 알 길이 없었다.
                            서버가 이름을 내려줄 때만 끼운다(폰과 같은 한 벌). */}
                        <span className="font-mono text-slate-500">
                          {finqConditionSavedLabel(
                            scheduledEntryLabel(s.entry_condition_type, s.entry_value, s.asset_class),
                            {
                              entryConditionType: s.entry_condition_type,
                              entryConditionName: s.entry_condition_name,
                              entryConditionMissing: s.entry_condition_missing,
                            },
                          )}
                        </span>
                      </div>
                    )}

                    {/* ★바로 위 '감시중 · 진입조건' 줄이 거짓말이 되는 경우(§178)★
                        종가매수(`buy_at_close`)로 등록한 국내주식 전략에서 엔진은 그
                        진입조건을 **한 번도 평가하지 않는다** — 종가매수 분기가 진입을
                        실행하고 곧바로 `return` 한다
                        (`scheduled_strategy_engine.py:4417~`) 고, 진입 가격(지정가)도
                        안 본다(`engine:2365~2366` 의 `"market" if buy_at_close`).
                        값은 목록 응답이 진작부터 싣고(`scheduled_strategy.py:266`·`:267`)
                        PC DTO 도 칸을 선언해 뒀는데(`backend.ts:1960`) **이 전략을 그리는
                        PC 화면 셋은 grep 0건** 이었다 — 폰 카드는 2026-08-27 부터
                        적고 있었다(조각 ᵈʳᵛ-ᵇᵃᶜˡˡˢᵗ).
                        ★서버가 조건식 고지를 일부러 끄는 자리다★
                        `not (buy_at_close and asset_class == "stock")`
                        (`scheduled_strategy.py:456`) — 조건식이 없어도 매수는 나가므로
                        「매수하지 않습니다」가 거짓이 된다. 그래서 이 고지가 없으면
                        고객이 사실을 들을 자리가 PC 에 한 군데도 없었다.
                        ★자리가 진입조건 줄 «바로 아래» 인 근거★ 거짓말이 되는 글자가
                        그 줄이다. 판정이 `pending_entry` 만 보므로(그 한 벌) 진입한 줄에는
                        0픽셀이고, 「위 진입조건」이 가리킬 글자가 늘 바로 위에 서 있다.
                        ★판정·문구는 폰과 같은 한 벌★ `lib/buyAtCloseSaved.ts`.
                        「위 진입조건」에 끼우는 이름은 이 화면에 **실제로 찍힌 글자**를
                        그대로 넘긴다(`finqConditionSavedLabel(scheduledEntryLabel(…))`).
                        ★구버전 서버가 필드를 안 주면 침묵한다★ `false` 로 가정해
                        「조건대로 삽니다」라고 적지 않는다. */}
                    {(() => {
                      const entryLabel = finqConditionSavedLabel(
                        scheduledEntryLabel(s.entry_condition_type, s.entry_value, s.asset_class),
                        {
                          entryConditionType: s.entry_condition_type,
                          entryConditionName: s.entry_condition_name,
                          entryConditionMissing: s.entry_condition_missing,
                        },
                      )
                      const note = buyAtCloseSavedNote({
                        buyAtClose: s.buy_at_close,
                        assetClass: s.asset_class,
                        status: s.status,
                        closeTimeKst: s.close_time_kst,
                        entryConditionLabel: entryLabel,
                      })
                      if (!note) return null
                      return <div className="text-warn text-xxs leading-relaxed">⚠ {note}</div>
                    })()}

                    {/* 회차 진행률 (물타기) — 머리 줄의 회차 점과 **같은 문**이다.
                        갈라 두면 접었을 때는 안 보이는 칸이 펼치면 보인다(조각 ᵈʳᵛ-ʳᶜʸᶜ¹ ⓘ). */}
                    {scheduledGroup(s.status) === 'active' && (
                    <div className="mt-1.5 flex items-center gap-2">
                      <span className="text-xxs text-slate-500 shrink-0">회차</span>
                      <div className="flex-1 bg-navy-900 rounded-full h-1.5">
                        <div
                          className="h-1.5 rounded-full bg-blue-500 transition-all"
                          style={{ width: `${Math.min(100, (tier / tiers) * 100)}%` }}
                        />
                      </div>
                      <span className="text-xxs font-mono text-slate-400 shrink-0">{tier}/{tiers}</span>
                    </div>
                    )}
                    {/* ★바로 위 「회차 1/3」 과 머리 줄의 회차 점이 거짓말이 되는 경우(§178)★
                        하락 트리거(`dca_drop_pct`)가 0 이면 엔진은 2차 이후를 **평가조차
                        하지 않는다** — `if (dca_max_tiers or 1) <= 1 or (dca_drop_pct or 0)
                        <= 0: return`(`scheduled_strategy_engine.py:2981`). 그런데 이 목록은
                        회차를 `dca_max_tiers` 로만 그려(점 `:620~` · 이 막대) 「3차까지
                        들어간다」 고 약속한다. 값은 목록 응답이 진작부터 싣고
                        (`scheduled_strategy.py:254`) PC 예약매매 패널은 2026-09 부터
                        적는데(`ScheduledStrategyPanel.tsx:181`) **이 화면은 한 곳도
                        읽지 않았다** — 폰 카드도 적고 있었다(`scheduled.tsx:1474`).
                        ★판정·문구는 PC 한 벌 그대로★ `lib/dcaPreviewText.ts` —
                        목록은 한 줄 요약을 띄우고 취소·재등록 안내는 `title` 에 단다
                        (예약매매 패널과 같은 짝 구조 · 새 낱말 0글자).
                        ★회차를 넘기는 값도 패널과 같다★ `s.dca_max_tiers ?? 2` —
                        같은 전략을 두 화면에서 본 고객이 다른 회차를 읽지 않는다.
                        ★모르면 침묵한다★ 구버전 서버가 `dca_drop_pct` 를 안 주면
                        `undefined` 라 판정이 `false` 다 — 없는 결함을 지어내지 않는다. */}
                    {scheduledGroup(s.status) === 'active'
                      && dcaDropGateApplies({ tiers: s.dca_max_tiers, dropPct: s.dca_drop_pct }) && (
                      <div
                        className="text-warn text-xxs mt-1 leading-relaxed"
                        title={dcaDropGateListNote(s.dca_max_tiers ?? 2)}
                      >
                        ⚠ {dcaDropGateListShort(s.dca_max_tiers ?? 2)}
                      </div>
                    )}
                  </div>

                  {/* 전략 파라미터 — 백엔드 설정값 */}
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1">
                    <div className="flex justify-between text-xxs">
                      <span className="text-slate-500">목표선</span>
                      <span className="text-profit font-mono">{exitSavedTpPctText({ takeProfitPct: s.take_profit_pct })}</span>
                    </div>
                    <div className="flex justify-between text-xxs">
                      {/* 엔진이 끄는 선만 부른다 — 0·음수로 저장된 보유선은 손절선으로 되돌아간다. */}
                      <span className="text-slate-500">{exitSavedCutLabel({ stopLossPct: s.stop_loss_pct, holdLinePct: s.hold_line_pct })}</span>
                      <span className="text-loss font-mono">
                        {exitSavedCutPctText({ stopLossPct: s.stop_loss_pct, holdLinePct: s.hold_line_pct })}
                      </span>
                    </div>
                    {/* ★「평단」 도 «접수만 됐다» 를 단정하면 안 된다★ 위 「진입 현황」
                        줄은 `entry_fill_confirmed === false` 를 「접수됨 (체결 확인 중)」
                        으로 갈라 적는데, 이 칸은 그 칸을 **0건** 읽고 같은 값을 평단으로
                        단정해 찍었다 — 한 화면이 한 값을 두 가지로 말한 꼴이다.
                        판정·글자는 `lib/entryFillPending` 한 벌(「약 」은 폰 카드가 쓰던
                        그 글자다) · 확정이거나 **모르는 회**(구버전 서버)에는 0픽셀. */}
                    <div className="flex justify-between text-xxs">
                      <span className="text-slate-500">평단</span>
                      <span
                        className={`font-mono ${
                          entryFillAvgPending({
                            entryFillConfirmed: s.entry_fill_confirmed,
                            entryFillPrice: s.entry_fill_price,
                          })
                            ? 'text-slate-400'
                            : 'text-slate-300'
                        }`}
                        title={entryFillAvgNote({
                          entryFillConfirmed: s.entry_fill_confirmed,
                          entryFillPrice: s.entry_fill_price,
                        }) ?? undefined}
                      >
                        {entryFillAvgPrefix({
                          entryFillConfirmed: s.entry_fill_confirmed,
                          entryFillPrice: s.entry_fill_price,
                        })}
                        {scheduledPriceText(s.entry_fill_price, s.asset_class)}
                      </span>
                    </div>
                    <div className="flex justify-between text-xxs">
                      <span className="text-slate-500">투입금</span>
                      <span className="text-slate-300 font-mono">
                        {scheduledSizeText(s.entry_size_type, s.entry_size_value, s.asset_class)}
                      </span>
                    </div>
                    {/* ★이 전략이 ⟪언제 끝나는가⟫ — 이 목록은 0글자였다
                        (2026-10-14 · 조각 ᵈʳᵛ-ᵉˣᵖᵃᵗˡˢᵗ · 소스로 셌다 · 추측 0건)★
                        서버는 조회마다 `expires_at` 을 내려주고(`routes/scheduled_strategy.py`
                        `_to_dict` · 컬럼이 `nullable=False` 라 등록된 전략에는 **언제나
                        있다**) 폰 카드는 그 값을 「만료 09/30 15:30 KST」 로 적는다
                        (`alpha-mobile/app/(tabs)/scheduled.tsx` → `lib/scheduledExpiresAt`).
                        그런데 이 파일은 `expires_at` grep **0건** 이었다 — 같은 전략을
                        폰으로 보면 끝나는 날이 있고 PC 로 보면 없었다.
                        ★같은 카드 아래쪽 「멈춘 동안에도 유효기간이 흐른다」 한 줄이
                        가리킬 날짜가 이 화면에 없었다★ 그 줄(`scheduledPausedExpiryLine`)은
                        `status === 'paused'` 인 회에만 열린다 — 돌고 있는 전략에는
                        0픽셀이라, 고객은 ⟪언제까지⟫ 를 이 앱에서 읽을 자리가 없었다.
                        ★그 날이 와도 청산 사유 열은 0글자다★ 엔진(`scheduled_strategy_engine.py:4301`)
                        은 `status = "expired"` 만 적고 `exit_reason` 은 안 적는다 —
                        `exit_reason='expired'` 는 ⟪계정 잠금⟫(`license_service.py:273`)의
                        말이고 이 날짜와 무관하다(2026-10-15 에 쟀다).
                        ★꼴·산술은 같은 카드의 거절 시각 줄과 한 벌★ `lib/scheduledFailAt`
                        의 `scheduledExpiresLabel` — KST 로 못 박고(서버는 UTC 를 넣는데
                        컬럼에 offset 이 없을 수 있다) 폰이 내는 글자와 한 글자도 다르지 않다.
                        ★살아 있는 전략에만 적는다★ 판정은 이웃 줄들과 같은 한 벌
                        `scheduledGroup(s.status) === 'active'` — 청산·만료·취소된 줄에
                        「만료 …」 를 적으면 아직 남은 날이 있는 것처럼 읽힌다(그 줄에는
                        바로 아래 「청산 사유」 가 이미 선다).
                        ★모르면 침묵한다★ 값이 없는 옛 행은 0픽셀이고, 날짜로 못 읽히면
                        원문 그대로 남긴다(`-` 로 덮으면 「만료가 없다」로 읽힌다). */}
                    {scheduledGroup(s.status) === 'active' && !!scheduledExpiresLabel(s.expires_at) && (
                      <div className="flex justify-between text-xxs">
                        {/* ★`shrink-0`/`min-w-0 break-all` 는 쟀기 때문에 붙었다(2026-10-14 · 조각 ᵈʳᵛ-ᵉˣᵖᵃᵗˡˢᵗ ㊂ · `_measure_expgrid.cjs`)★
                            꼴이 제대로 읽힌 `09/30 15:30 KST` 는 이 반폭 칸에 **든다**
                            (가장 좁은 회 — 큰글씨 145% · 메인열 496px — 에서 라벨+값 186.7px /
                            칸 205px). 넘치는 것은 `scheduledExpiresLabel` 의 ⟪원문 폴백⟫ 이다:
                            날짜로 못 읽히면 원문을 그대로 돌려주고(`scheduledFailAt.ts:282`
                            — 일부러 그렇게 두었다) `2026-09-30T15:30:00+00:00` 는 115% 부터
                            이 칸을 넘었다(+16.7 → 145% 에서 +86.1px).
                            ★그때 토막나는 것은 값이 아니라 ⟪라벨⟫ 이었다★ flex 항목은
                            `min-width:auto` 라 둘이 같이 줄어드는데, 두 글자 한글이 먼저
                            쪼개져 「만」/「료」 로 **위아래로 섰다**(라벨 높이 16.8 → 48.7px ·
                            렌더 폭 30.1 → 15px). 이웃 칸은 한 줄이라 그 행만 어긋났다.
                            고침은 ⟪라벨은 줄이지 않고, 값은 아무 자리에서나 접는다⟫ 두 마디다
                            — 값은 `valScroll === valClient` 라 **한 글자도 가려지지 않는다**. */}
                        <span className="text-slate-500 shrink-0">만료</span>
                        <span className="text-slate-300 font-mono min-w-0 break-all text-right">
                          {scheduledExpiresLabel(s.expires_at)}
                        </span>
                      </div>
                    )}
                    {/* ★이 포지션을 ⟪언제부터 들고 있는가⟫ — 두 기기 다 0글자였다
                        (2026-10-14 · 조각 ᵈʳᵛ-ᵉⁿᵗʳᶠˡᵈᵃᵗ · 소스로 셌다 · 추측 0건)★
                        서버는 조회마다 `entry_filled_at` 을 내려준다
                        (`routes/scheduled_strategy.py` `_to_dict`:287 · 스키마 :179).
                        그런데 `grep -rn entry_filled_at` 을 **PC·폰 전부**에 돌리면
                        그리는 자리가 **0곳** 이다 — 양쪽 다 타입 선언에만 있다
                        (`backend.ts:1907` · 폰 `client.ts:2204`). 이 카드는 평단·투입금·
                        수익률·만료까지 적으면서 **언제 들어갔는지** 만 비워 두었다 —
                        보유 기간은 고객이 ⟪지금 팔까⟫ 를 정할 때 먼저 보는 수인데,
                        이 앱 어디에도 읽을 자리가 없었다(형제 조각 `ᵈʳᵛ-ᵉˣᵖᵃᵗˡˢᵗ` 가
                        「끝나는 날」 을 세운 그 격자의 **반대쪽 끝** 이다).
                        ★꼴·폴백은 바로 위 「만료」 와 한 벌★ `lib/scheduledFailAt` 의
                        `scheduledFilledAtLabel` — 둘 다 `kstStampOrRaw` 를 거쳐
                        `scheduledFailAtLabel` 이 내는 `09/30 15:30 KST` 를 쓴다.
                        새 포맷 규칙 0개 · 새 어휘 0글자 · 새 조회 0회.
                        ★자리★ 「만료」 **바로 다음** 이라 기존 다섯 칸은 한 픽셀도 안
                        밀린다(격자가 `grid-cols-2` 라 [목표선·손절선][평단·투입금]
                        [만료·진입] 로 흐른다 — 두 시각이 같은 행에 선다).
                        ★`shrink-0`/`min-w-0 break-all` 는 쟀기 때문에 붙었다★ 바로 위
                        줄이 ⟪원문 폴백⟫ 에서 라벨이 「만」/「료」 로 쪼개지던 그 병이다
                        (`_measure_expgrid.cjs` · 조각 ᵈʳᵛ-ᵉˣᵖᵃᵗˡˢᵗ ㊂ · `cd541daa9`).
                        ★모르면 침묵한다★ 아직 진입 전(`pending_entry`)은 `null` 이라
                        0픽셀이다 — 「-」 로 덮지 않는다. 상태로 거르지 **않는다**:
                        청산된 전략도 «언제 들어갔던 것인가» 는 참이고, 그 줄의
                        「청산 사유」·실현손익과 함께 읽혀야 한 매매가 설명된다. */}
                    {!!scheduledFilledAtLabel(s.entry_filled_at) && (
                      <div className="flex justify-between text-xxs">
                        <span className="text-slate-500 shrink-0">진입</span>
                        <span className="text-slate-300 font-mono min-w-0 break-all text-right">
                          {scheduledFilledAtLabel(s.entry_filled_at)}
                        </span>
                      </div>
                    )}
                    {/* ★이 포지션이 ⟪언제 끝났는가⟫ — PC·폰 어느 화면도 0글자였다
                        (2026-10-15 · 조각 ᵈʳᵛ-ᵉˣᵗᶠˡᵈᵃᵗ · 소스로 셌다 · 추측 0건)★
                        서버는 조회마다 `exit_filled_at` 을 내려준다
                        (`routes/scheduled_strategy.py` `_to_dict`:290 · 스키마 :182).
                        그런데 `grep -rn exit_filled_at` 을 **PC·폰 전부**에 돌리면
                        그리는 자리가 **0곳** 이다 — 양쪽 다 타입 선언·주석에만 있다
                        (`backend.ts:1910` · 폰 `client.ts:2210`). 이 카드는 청산된 줄에
                        실현손익·수익률·「청산 사유」 를 전부 적으면서 ★몇 시에 팔렸는가★
                        만 비워 두었다 — 증권사 명세서·거래 내역과 대사할 때 고객이 먼저
                        찾는 수이고, 바로 위 「진입」 과 짝을 이뤄야 ⟪언제부터 언제까지⟫ 가
                        닫힌다(형제 조각 `ᵈʳᵛ-ᵉⁿᵗʳᶠˡᵈᵃᵗ ㊃` 가 「남은 두 칸」 으로 적어 둔 자리).
                        ★꼴·폴백은 바로 위 「진입」·「만료」 와 한 벌★ `lib/scheduledFailAt`
                        의 `scheduledExitFilledAtLabel` — 셋이 같은 `kstStampOrRaw` 를
                        거쳐 `09/30 15:30 KST` 를 낸다. 새 포맷 규칙 0개 · 새 어휘 0글자 ·
                        새 조회 0회.
                        ★자리★ 「진입」 **바로 다음** 이라 기존 칸은 한 픽셀도 안 밀린다
                        (격자가 `grid-cols-2` 라 살아 있는 줄은 [만료·진입], 청산된 줄은
                        「만료」 가 0픽셀이어서 [진입·청산] 로 한 행에 짝이 선다).
                        ★`shrink-0`/`min-w-0 break-all` 는 쟀기 때문에 붙었다★ 형제 두 줄이
                        ⟪원문 폴백⟫ 에서 라벨이 「만」/「료」 로 쪼개지던 그 병이다
                        (`_measure_expgrid.cjs` · 조각 ᵈʳᵛ-ᵉˣᵖᵃᵗˡˢᵗ ㊂ · `cd541daa9`).
                        ★상태로 거를 필요가 0줄이다 — 엔진이 제 손으로 비운다★ 반복매매가
                        재무장하는 자리(`scheduled_strategy_engine.py:4919`)에서 이 칸이
                        `None` 으로 돌아간다 ⇒ 다시 도는 전략에 지난 사이클의 청산 시각이
                        남아 서는 회가 없다(바로 위 「만료」 처럼 `scheduledGroup` 으로
                        가르지 **않는** 까닭이다 — 가르면 되레 청산된 줄에서 사라진다).
                        ★모르면 침묵한다★ 아직 청산 전은 `null` 이라 0픽셀이다 —
                        「-」 로 덮지 않는다. */}
                    {!!scheduledExitFilledAtLabel(s.exit_filled_at) && (
                      <div className="flex justify-between text-xxs">
                        <span className="text-slate-500 shrink-0">청산</span>
                        <span className="text-slate-300 font-mono min-w-0 break-all text-right">
                          {scheduledExitFilledAtLabel(s.exit_filled_at)}
                        </span>
                      </div>
                    )}
                    {/* ★이 포지션이 ⟪얼마에 팔렸는가⟫ — PC·폰 어느 화면도 0글자였다
                        (2026-10-15 · 조각 ᵈʳᵛ-ᵉˣᵗᶠˡᵖʳᶜ · 소스로 셌다 · 추측 0건)★
                        서버는 조회마다 `exit_fill_price` 를 내려준다
                        (`routes/scheduled_strategy.py` `_to_dict`:291 · 스키마 :183 ·
                        타입이 `number` 라 언제나 온다). 그런데 `grep -rn exit_fill_price`
                        을 **PC·폰 전부**에 돌리면 그리는 자리가 **0곳** 이다 — 타입 선언
                        둘(`backend.ts:1911` · 폰 `client.ts:2211`)과 주석뿐이다.
                        이 카드는 바로 위에 「평단」(`entry_fill_price`)을 찍으면서
                        ★그 반대쪽 끝★ 은 한 글자도 안 적었다 — 실현손익만으로는
                        ⟪얼마에 사서 얼마에 팔았는가⟫ 를 되짚을 수 없고, 증권사
                        거래내역과 대사하려면 평단과 짝이 되는 수가 있어야 한다
                        (형제 조각 `ᵈʳᵛ-ᵉˣᵗᶠˡᵈᵃᵗ ㊁` 이 「청산가는 아직 0곳이다」 로 적어 둔 자리).
                        ★⟪시각보다 조심스럽다⟫ — 그래서 「약 」 을 끼운다(§178)★ 매도가
                        접수만 된 회(`exit_fill_confirmed === false`)의 그 값은 ★체결가가
                        아니라 그 시점 현재가★ 다(`lib/scheduledExitPending` 머리말) ·
                        나중에 `_sync_strategy_fill:958` 이 진짜 체결가로 되쓴다.
                        판정·글자는 `lib/scheduledExitFillPrice` 한 벌이고 접두사·흐린 톤은
                        바로 위 「평단」 칸이 쓰는 그 한 벌 그대로다(새 글자 0자 · 새 색 0개).
                        같은 줄 아래 ⚠ 고지(`exitPnlUnconfirmedNote` · `:1250`)는
                        ⟪실현손익⟫ 을 가리키는 문장이라 이 칸을 못 가린다 —
                        그래서 이 칸의 `title` 은 ⟪청산가⟫ 를 이름으로 부른다.
                        ★값이 0 인 회는 0픽셀이다★ `scheduledPriceText(0)` 은 「—」 라
                        접두사가 붙으면 「약 —」 라는 없는 말이 선다 — 반복매매 재무장
                        (`scheduled_strategy_engine.py:4920` `= 0.0`)·가격을 안 적던 옛 행이
                        그 회다(그 회에도 바로 위 ⟪시각⟫ 줄은 참이라 짝이 어긋나지 않는다).
                        ★자리★ 「청산」 **바로 다음** 이라 기존 칸은 한 픽셀도 안 밀린다. */}
                    {exitFillPriceShown(s.exit_fill_price) && (
                      <div className="flex justify-between text-xxs">
                        <span className="text-slate-500 shrink-0">청산가</span>
                        <span
                          className={`font-mono min-w-0 break-all text-right ${
                            exitFillPricePending({
                              exitFillConfirmed: s.exit_fill_confirmed,
                              exitFillPrice: s.exit_fill_price,
                            }) ? 'text-slate-400' : 'text-slate-300'
                          }`}
                          title={exitFillPriceNote({
                            exitFillConfirmed: s.exit_fill_confirmed,
                            exitFillPrice: s.exit_fill_price,
                          }) ?? undefined}
                        >
                          {exitFillPricePrefix({
                            exitFillConfirmed: s.exit_fill_confirmed,
                            exitFillPrice: s.exit_fill_price,
                          })}
                          {scheduledPriceText(s.exit_fill_price, s.asset_class)}
                        </span>
                      </div>
                    )}
                    {/* ★바로 위 「평단」 칸이 ⟪다음 물타기가 나가는 가격⟫ 의 기준으로 읽히는 자리(§178)★
                        다음 차수 물타기는 `_dca_should_add` 가 참일 때만 나가고
                        (`scheduled_strategy_engine.py:3119`) 그 함수가 재는 기준은
                        ★「직전 차수 체결가」★ 다 — `base = dca_last_fill_price or
                        entry_fill_price`(`:3125`) · `base * (1 - dca_drop_pct/100)`(`:3127`).
                        2차가 체결되는 자리에서 엔진은 두 칸에 **서로 다른 값**을 적는다
                        (`:3193`~`:3198` — 평단은 가중평균, 기준가는 그 차수의 체결가).
                        그런데 이 목록은 바로 위에 「평단」 을 찍고(`:972`) ⟪다음 물타기가
                        어떤 가격에서 나가는가⟫ 는 **한 글자도** 안 적었다
                        (`dca_last_fill_price` grep 0건 · 2026-10-07). 서버는 조회마다 그 칸을
                        싣고 있었다(`routes/scheduled_strategy.py` `_to_dict`).
                        ★판정·식·문장은 전략 상세와 같은 한 벌★ `lib/dcaNextTriggerNote` —
                        화면은 서버 칸을 넘기기만 하고 트리거를 다시 셈하지 않는다.
                        ★자리가 「평단」 **바로 아래** 인 근거★ 문장의 「위 「평단」」 이
                        가리킬 글자가 늘 바로 위에 선다 — 상세에서 「하락폭」 칸 아래에
                        선 것과 같은 자리잡이다.
                        ★모르면 침묵한다★ `entered` 아닌 갈래·매수정지·남은 차수 0·
                        기준가 미확인은 **0픽셀** 이고 「곧 들어옵니다」 로 바꿔 적지 않는다. */}
                    {(() => {
                      const note = dcaNextTriggerNote({
                        status: s.status,
                        buyHalted: s.buy_halted,
                        tiers: s.dca_max_tiers,
                        currentTier: s.dca_current_tier,
                        dropPct: s.dca_drop_pct,
                        lastFillPrice: s.dca_last_fill_price,
                        entryFillPrice: s.entry_fill_price,
                        assetClass: s.asset_class,
                      })
                      if (!note) return null
                      return (
                        <div className="col-span-2 text-sky-300 text-xxs mt-1 leading-relaxed">
                          ➕ {note}
                        </div>
                      )
                    })()}
                    {/* 청산 시 실현손익 표시 */}
                    {s.status === 'exited' && (
                      <>
                        {/* ★왜 청산됐는지 — 수보다 먼저 말한다(§178)★ 이 목록은 청산된
                            전략을 실현손익·수익률 두 수와 함께 계속 보여 주는데, 그 수가
                            ⟪목표가에 닿아 끝난 것⟫ 인지 ⟪손절로 잘린 것⟫ 인지 ⟪급락
                            안전장치가 잡은 것⟫ 인지는 **0글자**였다. 서버는 조회마다
                            `exit_reason` 을 내려주고 있었고(`routes/scheduled_strategy.py`
                            `_to_dict`), 이 파일은 그 칸을 `circuit_breaker` 판정에만 썼다.
                            ★말표는 PC 예약매매 패널·폰 카드와 같은 한 벌★
                            `lib/scheduledExitReasonLabel` — 폰 사본과 parity 검사로 묶여
                            있어 이 화면이 문장을 다시 짓지 않는다.
                            ★모르면 침묵한다★ 사유가 비면 빈 문자열이라 0픽셀이다 —
                            상태 이름으로 되돌리지 않는다(바로 위 배지가 이미 찍는다). */}
                        {!!scheduledExitReasonLabel(s.exit_reason) && (
                          <div className="flex justify-between text-xxs">
                            <span className="text-slate-500">청산 사유</span>
                            <span className="text-slate-300">
                              {scheduledExitReasonLabel(s.exit_reason)}
                            </span>
                          </div>
                        )}
                        {/* ★「라이선스 만료·계정 정지」는 사유 이름일 뿐이다 — 할 일은 따로 말한다★
                            (2026-10-17 · 조각 ᵈʳᵛ-ᵉˣᵖʳᵈˡᶜⁿˢ ㊁ · PC `ScheduledStrategyPanel` 과
                            같은 lib) 서버가 인스턴스 쪽 안내에는 적어 두는 "다시 등록해야
                            한다 · 고객센터 번호" 가 이 줄에는 0글자였다. */}
                        {scheduledExpiredDetailNote(s.exit_reason) && (
                          <div className="col-span-2 text-slate-500 text-xxs mt-1 leading-relaxed">
                            {scheduledExpiredDetailNote(s.exit_reason)}
                          </div>
                        )}
                        <div className="flex justify-between text-xxs">
                          <span className="text-slate-500">실현손익</span>
                          <span className={`font-mono ${s.realized_pnl >= 0 ? 'text-profit' : 'text-loss'}`}>
                            {scheduledPnlText(s.realized_pnl, s.asset_class)}
                          </span>
                        </div>
                        <div className="flex justify-between text-xxs">
                          <span className="text-slate-500">수익률</span>
                          <span className={`font-mono ${s.realized_pnl_pct >= 0 ? 'text-profit' : 'text-loss'}`}>
                            {s.realized_pnl_pct >= 0 ? '+' : ''}{s.realized_pnl_pct.toFixed(2)}%
                          </span>
                        </div>
                        {/* ★바로 위 두 수가 «확정된 실현손익» 이 아닌 경우(§178)★
                            실전 엔진은 매도 주문이 **접수(ack)만 된** 회에도 행을 청산으로
                            닫고(`scheduled_strategy_engine.py:2421~2450`) 그때의 **현재가**로
                            `realized_pnl` 을 계산한다 — 체결가가 아니다. 나중에 재폴링·재기동
                            대사가 진짜 체결가로 되쓰면(`_sync_strategy_fill:943~948`) 고객이
                            이미 읽은 수가 **말없이 바뀐다.** 서버는 그 사실을 조회마다
                            `exit_fill_confirmed` 로 또박또박 내려주는데
                            (`routes/scheduled_strategy.py:295`) 이 목록은 그 칸을 한 번도
                            읽지 않아 가정 가격으로 계산된 수를 확정된 실현손익처럼 찍었다.
                            ★판정·문장은 PC 예약매매 패널(`ScheduledStrategyPanel.tsx:1899`)·
                            폰 카드(`scheduled.tsx:1839`)와 같은 한 벌이다★
                            `lib/scheduledExitPending` — 폰 사본과 parity 검사로 묶여 있다.
                            ★모르면 침묵한다★ 구버전 서버가 그 칸을 안 주면 `undefined` 라
                            `null` 이다 — 「확정됐다」 와 「모른다」 를 가를 근거가 없다. */}
                        {exitPnlUnconfirmedNote(s.exit_fill_confirmed, s.exit_fill_source) && (
                          <div role="status" className="col-span-2 text-warn text-xxs mt-1 leading-relaxed">
                            ⚠ {exitPnlUnconfirmedNote(s.exit_fill_confirmed, s.exit_fill_source)}
                          </div>
                        )}
                      </>
                    )}
                    <div className="flex justify-between text-xxs">
                      <span className="text-slate-500">등록일</span>
                      <span className="text-slate-300 font-mono">
                        {s.created_at ? s.created_at.slice(0, 10) : '—'}
                      </span>
                    </div>
                  </div>

                  {/* ★바로 위 '목표선/손절' 두 칸의 **숫자 자체**가 안 도는 경우(§178)★
                      엔진은 두 조건을 `change_pct >= (take_profit_pct or 999)` ·
                      `change_pct <= -abs(stop_loss_pct or 999)` 로 본다
                      (`scheduled_strategy_engine.py:783`·`:792`) — 0 으로 저장된 값은
                      파이썬에서 거짓이라 **999% 로 바뀌어 영원히 안 걸린다.** 그런데 이
                      칸은 `exitSavedTpPctText`·`exitSavedCutPctText` 로 「목표선 +0%」·
                      「손절 -0%」 를 그대로 찍는다 — '본전에서 끊는다' 로 읽히는데 엔진은
                      그 조건을 아예 평가하지 않는다. 음수로 저장된 목표는 반대로
                      **진입 직후 곧바로 익절 청산**이다(`abs()` 가 없다).
                      ★막는 한 벌은 PC 에 진작부터 있었고 부르는 곳이 모자랐다★
                      `exitSavedGateApplies`·`…Short`·`…Note`(`lib/exitGate.ts`)를 PC
                      예약매매 패널(`ScheduledStrategyPanel.tsx:244` — `ExitGateBadge`)과
                      폰 카드(`scheduled.tsx:1706`)는 부르는데 **이 화면만 grep 0건**
                      이었다. 형제 `dcaDropGate`(`dc2ae0ed8`)와 같은 부류다.
                      ★보유선이 켜진 전략은 침묵한다★ 엔진이 손절선 **대신** 그 선으로
                      끊으므로 손절 0 이 결함이 아니다 — 판정이 `holdLinePct` 를 같이
                      본다(위 칸도 이미 「보유선」 으로 이름을 바꿔 찍는다).
                      ★자동보유선 배지와 독립이다★ 그건 「분기 자체를 건너뛴다」 는 다른
                      사실이라 서로를 대신하지 못한다(패널도 두 줄을 따로 띄운다).
                      ★모르면 침묵한다★ 구버전 서버가 필드를 안 주면 `null` 이라
                      판정하지 않는다(§178).
                      ★자리는 회차 막대 ⚠ 줄과 **같은 문**★ `scheduledGroup(s.status) ===
                      'active'` — 청산·만료된 전략에 「익절이 실행되지 않습니다」 를
                      적지 않는다(지나간 일을 지금 일처럼 적는 것이다). */}
                  {scheduledGroup(s.status) === 'active'
                    && exitSavedGateApplies({
                      takeProfitPct: s.take_profit_pct,
                      stopLossPct: s.stop_loss_pct,
                      holdLinePct: s.hold_line_pct,
                      autoHoldEnabled: s.auto_hold_enabled,
                    }) && (
                    <div
                      className="text-warn text-xxs mt-1 leading-relaxed"
                      title={exitSavedGateNote({
                        takeProfitPct: s.take_profit_pct,
                        stopLossPct: s.stop_loss_pct,
                        holdLinePct: s.hold_line_pct,
                        autoHoldEnabled: s.auto_hold_enabled,
                      }) ?? undefined}
                    >
                      ⚠ {exitSavedGateShort({
                        takeProfitPct: s.take_profit_pct,
                        stopLossPct: s.stop_loss_pct,
                        holdLinePct: s.hold_line_pct,
                        autoHoldEnabled: s.auto_hold_enabled,
                      })}
                    </div>
                  )}

                  {/* ★위 두 칸 밖에 있는 또 하나의 청산 — ★트레일링★ 이다(§178)★
                      엔진의 트레일링 문은 `and` 세 줄이다 —
                      `if strategy.trailing_arm_pct and strategy.trailing_distance_pct
                      and high_price > 0:`(`scheduled_strategy_engine.py:796`) ⇒
                      **발동·거리 중 한쪽이 0 이면 트레일링이 통째로 꺼진다.** 거리가
                      음수로 저장된 전략은 거꾸로 돈다 — `trail_floor = high × (1 +
                      |거리|/100)` 이 고점보다 **위**라 `current_price <= trail_floor`
                      가 항상 참이고, 발동 수익률에 닿는 첫 점검에 **남은 전량**이
                      나간다. 발동만 음수면 진입 직후부터 발동해 **고점 대비 손절**이 된다.
                      ★막는 한 벌은 PC 에 진작부터 있었고 부르는 곳이 모자랐다★
                      `trailingSavedGateApplies`·`…Short`·`…Note`(`lib/trailingGate.ts`)를
                      PC 예약매매 패널(`ScheduledStrategyPanel.tsx:210` —
                      `TrailingGateBadge`)과 폰 카드(`scheduled.tsx:1706`)는 부르는데
                      **이 화면만 grep 0건**이었다 — 이 목록은 트레일링을 숫자로도
                      찍지 않으므로, 고객이 '켰다'고 믿는 보호가 안 돈다는 사실을
                      여기서 들을 자리가 0곳이었다. 형제 `exitSavedGate`(`d36a1e1e3`)·
                      `dcaDropGate`(`dc2ae0ed8`)와 같은 부류다.
                      ★자동보유선을 켠 전략은 침묵한다★ 엔진이 그 가지 끝에서
                      `return` 으로 정규 매도 로직을 통째로 건너뛰므로(`:4684`)
                      `_check_exit_condition` 의 트레일링 문이 **한 번도 불리지 않는다**
                      — 「발동하는 순간 곧바로 청산됨」 은 그 전략에 거짓이다. 서버
                      그물(`scheduled_inverted_trailing_reason`)도 같은 까닭으로
                      `auto_hold_enabled` 회를 통과시킨다. 그 전략에는 바로 아래
                      `AutoHoldBadge` 가 「정규 익절·트레일링을 평가하지 않는다」를 적는다.
                      ★그 침묵은 이제 판정 한 벌 안에 있다 (2026-10-03 · 조각 ㈡)★
                      `autoHoldEnabled` 를 넘기면 `trailingSavedGateReason` 이 첫 줄에서
                      `null` 을 돌려준다 — 이 화면에만 있던 `!s.auto_hold_enabled` 문이
                      예약매매 패널·폰 카드와 **같은 한 벌**로 흡수됐다(세 자리가 서로
                      다른 말을 하면 어느 하나는 거짓이다).
                      ★자리·문·색은 위 ⚠ 줄과 같다★ `scheduledGroup(s.status) ===
                      'active'` — 청산·만료된 전략에 지나간 일을 지금 일처럼 적지 않는다.
                      ★저장된 값은 손대지 않는다★ 이 줄은 한 줄을 덧붙일 뿐이다. */}
                  {scheduledGroup(s.status) === 'active'
                    && trailingSavedGateApplies({
                      armPct: s.trailing_arm_pct,
                      distancePct: s.trailing_distance_pct,
                      autoHoldEnabled: s.auto_hold_enabled,
                    }) && (
                    <div
                      className="text-warn text-xxs mt-1 leading-relaxed"
                      title={trailingSavedGateNote({
                        armPct: s.trailing_arm_pct,
                        distancePct: s.trailing_distance_pct,
                        autoHoldEnabled: s.auto_hold_enabled,
                      }) ?? undefined}
                    >
                      ⚠ {trailingSavedGateShort({
                        armPct: s.trailing_arm_pct,
                        distancePct: s.trailing_distance_pct,
                        autoHoldEnabled: s.auto_hold_enabled,
                      })}
                    </div>
                  )}

                  {/* ★배지가 「분할매수 중 1/3」 까지 말한 뒤에도 «그래서 다음은 언제» 가
                      0글자였다(2026-10-03 · 조각 ᵈʳᵛ-ˢᵖˡⁿˣᵃᵗ)★ 엔진은 조각을 체결할
                      때마다 다음 조각 시각을 적고(`scheduled_strategy_engine.py:3609`·
                      `:3842`) **그 시각에 닿기 전에는 아무것도 내지 않는다**
                      (`:4558`·`:4586` → `_due`). 간격은 고객이 등록 폼에서 「초」로
                      직접 적는 칸이고 상한이 없다(`StrategyForm:1370`·`:1378`).
                      값(`split_next_at`)은 목록 응답이 진작부터 싣는데 — 그 자리 주석이
                      「다음 조각이 언제인지를 알 길이 없었다」고 적어 둔 바로 그 칸이다 —
                      **그리는 화면이 0곳**이었다(grep: DTO 두 벌뿐).
                      ★엔진이 적는 «언제» 문장으로는 메워지지 않는다★ `last_check_note` 의
                      「… 부터 이어집니다」는 **휴장·접수 시간대 밖**에 걸린 회에만 쓰인다
                      (`engine:4474`) — 장중에 간격을 기다리는 회에는 아무 문장도 없다.
                      ★자리가 맨 위인 근거★ 아래 ⚠/↻/🕒 줄들은 「돌 때 무엇이 함께
                      일어나는가」인데 이 줄은 「지금 무엇을 기다리고 있는가」다.
                      ★새 낱말 0글자 · 새 색 0개★ 「분할매수」·「분할매도」는 위 상태
                      배지가 찍는 그 글자, 색은 이 목록이 이미 쓰는 `text-sky-300`.
                      ★모르면 침묵한다★ 분할을 안 쓴 전략·구버전 서버·못 읽는 시각은
                      0픽셀이다 — 「곧 나갑니다」로 바꿔 적지 않는다(§178). */}
                  {(() => {
                    const note = splitNextAtNote({
                      status: s.status,
                      splitNextAt: s.split_next_at,
                      splitBuyDone: s.split_buy_done,
                      splitBuyCount: s.split_buy_count,
                      splitSellDone: s.split_sell_done,
                      splitSellCount: s.split_sell_count,
                      // 만료된 전략의 분할매수 조각은 엔진이 막는다 — 그 회는 0픽셀이다(§178).
                      expiresAt: s.expires_at,
                    })
                    if (!note) return null
                    return <div className="text-sky-300 text-xxs leading-relaxed">🕒 {note}</div>
                  })()}

                  {/* ★바로 위 '목표선/손절선' 두 칸이 거짓말이 되는 경우(§178)★
                      자동보유선(#8)으로 등록한 전략은 엔진이 그 분기에서 매 폴링 `return` 해
                      (`scheduled_strategy_engine.py:3002~3030`) 위에 찍힌 목표선(정규 익절)·절반매도·
                      트레일링을 **한 번도 평가하지 않는다**(하드 손절만 병행).
                      예약매매 패널과 **같은 배지**를 쓴다(`AutoHoldBadge`) — 두 벌로 갈라지면
                      같은 전략을 두 화면으로 보는 고객이 서로 다른 말을 듣는다.
                      ★저장된 숫자는 손대지 않는다★ 위 두 칸은 그대로 두고 한 줄을 덧붙일 뿐이다. */}
                  {/* ★바로 위 '목표선/손절선' 두 칸이 전부가 아닌 또 하나의 경우(§178)★
                      종가청산(`sell_at_close`)으로 등록한 국내주식 전략은 그 두 선에
                      닿지 않아도 마감 시각이 지나면 **보유분 전량이 시장가로 청산된다**
                      (`scheduled_strategy_engine.py:4594~4597`). 값은 목록 응답이
                      진작부터 싣는데(`scheduled_strategy.py:258`·`:260`) PC 는 이 칸을
                      2026-09-27 까지 **한 곳도 읽지 않았다** — 폰 카드는 2026-08-27
                      부터 적고 있었다(조각 ᵈʳᵛ-ˢᵃᶜˡ).
                      ★자리가 자동보유선 배지 «위» 인 근거★ 엔진이 보는 순서다 —
                      종가청산 분기(`:4595`)가 물타기(`:4608`)·자동보유선(`:4618`)보다
                      먼저다. 그래서 자동보유선을 켠 전략에도 이 고지가 참이다.
                      ★판정·문구는 폰과 같은 한 벌★ `lib/sellAtCloseSaved.ts`.
                      「위」가 가리키는 이름은 이 화면에 실제로 찍힌 글자를 넘긴다
                      (`exitSavedCutLabel` — 「손절선」 또는 「보유선」).
                      ★구버전 서버가 필드를 안 주면 침묵한다★ `false` 로 가정해
                      「밤을 넘겨 보유합니다」라고 적지 않는다. */}
                  {sellAtCloseSavedApplies({
                    sellAtClose: s.sell_at_close,
                    assetClass: s.asset_class,
                    status: s.status,
                    closeTimeKst: s.close_time_kst,
                    autoHoldEnabled: s.auto_hold_enabled,
                    cutLabel: exitSavedCutLabel({ stopLossPct: s.stop_loss_pct, holdLinePct: s.hold_line_pct }),
                  }) && (
                    <div className="text-warn text-xxs leading-relaxed">
                      ⚠ {sellAtCloseSavedNote({
                        sellAtClose: s.sell_at_close,
                        assetClass: s.asset_class,
                        status: s.status,
                        closeTimeKst: s.close_time_kst,
                        autoHoldEnabled: s.auto_hold_enabled,
                        cutLabel: exitSavedCutLabel({ stopLossPct: s.stop_loss_pct, holdLinePct: s.hold_line_pct }),
                      })}
                    </div>
                  )}

                  <AutoHoldBadge s={s} />

                  {/* ★위 줄들은 «지금 한 바퀴» 고 이 줄은 «몇 바퀴 더 도는가» 다(§178)★
                      반복매매(`recursive`)를 켠 전략은 엔진이 청산 뒤 스스로 다시
                      진입하고, **한도**(`recursive_max_cycles`)에 닿으면 재무장을 영영
                      그만둔다(`scheduled_strategy_engine.py:4751` — `cycle_count >= 한도`
                      면 `return`). 값 셋은 목록 응답이 진작부터 싣는데
                      (`scheduled_strategy.py:260`·`:261`·`:270`) **이 화면은 grep 0건**
                      이었다. 이 목록은 반복매매를 숫자로도 찍지 않으므로, 「감시중」
                      으로 선 줄이 ⟪첫 바퀴⟫ 인지 ⟪세 번째 바퀴⟫ 인지 고객이 여기서
                      가릴 자리가 0곳이었다. PC 예약매매 패널(`StrategyPanel.tsx:673`)과
                      폰 카드(`scheduled.tsx:1549`)는 둘 다 적고 있었다.
                      형제 `trailingSavedGate`(`7277e3a2f`)·`exitSavedGate`(`d36a1e1e3`)·
                      `dcaDropGate`(`dc2ae0ed8`)와 **같은 부류**다 —
                      「판정·문구는 PC 에 진작부터 있었고 부르는 곳이 모자랐다」.
                      ★판정·문구는 세 자리가 같은 한 벌★ `lib/recursiveCycleNote.ts`
                      (새 낱말 0글자 · 새 색 0개 — 두 색은 패널이 쓰는 그 둘이다).
                      ★자리·문은 위 ⚠ 줄들과 같다★ `scheduledGroup(s.status) === 'active'`
                      는 패널의 `!TERMINAL_STATUS`(`exited`·`expired`·`cancelled`)와
                      **같은 다섯**이다 — 「몇 회 더 재진입합니다」는 앞날의 이야기라
                      청산·만료·취소된 줄에 적으면 거짓이 된다.
                      ★`paused` 는 안 막는다★ 되돌릴 수 있는 정지라 한도가 그대로 남고
                      재개하면 이어진다 — 거기서 지우면 PC 두 화면이 서로 다른 말을 한다.
                      ★모르면 침묵한다★ 반복매매를 안 쓴 전략·`cycle_count` 를 안 주는
                      구버전 서버는 한 글자도 안 적는다(§178).
                      ★저장된 값은 손대지 않는다★ 이 줄은 한 줄을 덧붙일 뿐이다. */}
                  {scheduledGroup(s.status) === 'active' && (() => {
                    // 칸 셋을 **한 번만** 모은다 — 두 판정에 같은 값을 따로 적으면
                    // 한쪽만 고쳐져 문구와 색이 서로 다른 전략을 가리키는 꼴이 난다.
                    const cyc = {
                      recursive: s.recursive,
                      maxCycles: s.recursive_max_cycles,
                      cycleCount: s.cycle_count,
                    }
                    const note = recursiveCycleNote(cyc)
                    if (!note) return null
                    const done = recursiveCycleExhausted(cyc)
                    return (
                      <div className={`text-xxs mt-1 leading-relaxed ${done ? 'text-slate-400' : 'text-sky-300'}`}>
                        {done ? '✓ ' : '↻ '}{note}
                      </div>
                    )
                  })()}

                  {/* ★위 줄이 «몇 바퀴 더» 라면 이 줄은 «몇 시까지» 다(§178)★
                      백엔드는 예약 전략마다 `venue`(`krx`|`nxt`|`auto`)를 저장하고
                      목록 응답에 그대로 싣는다(`scheduled_strategy.py:212`). 엔진은
                      그 값으로 **접수 시간대**를 가른다(`scheduled_strategy_engine.py:2044`
                      `_kr_offhours_note` → `app/core/venues.py`: krx 09:00~15:30 ·
                      nxt/auto 08:00~20:00). 등록 폼이 여태 이 필드를 안 보냈으므로
                      고객의 국내주식 예약은 대부분 `auto` 다 — 즉 **상태바가 15:30 부터
                      「장 마감」이라 적는 동안에도 20:00 까지 조건을 보고 주문을 낸다.**
                      그런데 이 화면은 `venue` grep **0건** 이었다. PC 예약매매 패널
                      (`ScheduledStrategyPanel.tsx:1586` `VenueRow`)과 폰 카드
                      (`scheduled.tsx`)는 둘 다 2026-09-11 부터 적고 있었다 —
                      같은 전략을 어느 화면으로 보느냐로 갈려 있었다.
                      ★판정·표는 세 자리가 같은 한 벌★ `lib/scheduledVenue.ts`
                      (새 낱말 0글자 · 새 색 0개 — `text-slate-500` 은 패널이 이 줄에
                      쓰는 그 색이고 이 목록도 이미 쓰고 있다).
                      ★바꾸기 칸은 안 단다★ 패널의 `VenueRow` 는 `<select>` 로
                      `retargetScheduledVenue` 를 부르는데, 그 길은 비회원 증권사에서
                      전략을 죽일 수 있어 묻는 절차가 딸려 있다(`scheduledRowNxtNote`).
                      여기서는 **읽기 한 줄만** 덧붙인다 — 저장된 값 0글자 바뀜.
                      ★모르면 침묵한다★ 국내주식이 아니거나 구버전 서버가 필드를
                      안 주면 한 글자도 안 적는다(§178).
                      ★자리·문은 이웃 줄들과 같다★ `scheduledGroup(s.status) === 'active'`
                      — 지나간 전략이 몇 시까지 주문을 냈는지를 현재형(「접수」)으로
                      적으면 틀린 말이 된다(폰 카드가 적어 둔 것과 같은 까닭). */}
                  {scheduledGroup(s.status) === 'active' && (() => {
                    const v = scheduledVenueText(s.asset_class, s.venue)
                    if (!v) return null
                    /* ★그 날만 시간표가 다른 날, 위 줄은 ⟪평소 표⟫ 라 거짓이다★
                       (2026-10-09 · BACKLOG `ᵈʳᵛ-ʰʳˢᵗᵈʸ` ㊀ᵇ² — 폰 몫 `7dee4a831` ·
                        PC 「예약 매매」 패널 몫 `4b712463c` 에 이어 이 목록 몫이다)
                       수능일(2026-11-19) KRX 는 10:00~16:30 · NXT·SOR 는 10:00~20:00
                       이다(NXT 는 프리마켓을 안 열어 08:00~10:00 두 시간이 없다).
                       그 날 위 줄만 읽은 고객은 ⑴ 08:00 에 접수될 것으로 기다리고
                       ⑵ KRX 전략이라면 15:30 에 끝난 줄 알고 **실제로 열려 있는
                       한 시간**을 안 쓴다.
                       ★문장·판정은 한 벌이다★ `scheduledVenueTodayNote` →
                       `venueHoursTodayView`(폰과 한 글자도 다르지 않다) — 화면이
                       말을 짓지 않는다.
                       ★평소와 같은 날·아직 못 받은 회는 0픽셀이다(§178)★ */
                    const todayNote = scheduledVenueTodayNote(s.asset_class, s.venue, venueRows)
                    return (
                      <>
                        <div className="text-slate-500 text-xxs mt-1 leading-relaxed">
                          거래소 {scheduledVenueLine(v)}
                        </div>
                        {todayNote && (
                          <div className="text-warn text-xxs mt-0.5 leading-relaxed font-semibold">
                            {todayNote}
                          </div>
                        )}
                      </>
                    )
                  })()}

                  {/* ★바로 위 줄은 «몇 시까지» 만 적는다 — 이 줄은 «그 시간대가
                      이 계좌의 증권사로 통하는가» 다(§178)★
                      엔진은 `auto`·`nxt` 전략을 20:00 까지 처리하지만, 그 계좌의 증권사가
                      넥스트레이드 회원이 아니면 15:30 이후 주문은 거절된다. 그 거절이
                      **3연속** 쌓이면 서킷브레이커가 전략을 **영구 정지**시키고 자동
                      재개가 없다(`_kr_offhours_note` ㉡). 뒤로 되돌릴 수 없는 일이다.
                      ★판정·문구는 세 자리가 같은 한 벌★ `lib/scheduledRowNxtNote`
                      (→ 등록 폼·폰·패널이 함께 쓰는 `nxtVenueNote`) — 새 낱말 0글자 ·
                      새 색 0개(`text-loss` 는 이 목록이 이미 ⛔ 줄·삭제 버튼에 쓰는 그 색).
                      ★붙을 수 없는 계좌(⛔ 줄)에는 적지 않는다★ 주문이 한 건도 안 나가므로
                      거절도 3연속 정지도 없다 — 패널의 `NxtRowNote` 와 **같은 한 벌**로 가린다.
                      ★같은 붉은 상자가 N개 서지 않는다★ 패널은 줄마다 이 줄을 그려 실패
                      갈래를 `scheduledRowNxtFailureRowIds` 로 골라야 했지만, 이 목록은 한 번에
                      **한 줄만 펴진다**(`expanded` 는 `number | null`) — 화면에 둘이 설 수
                      없으므로 골라낼 일이 없다.
                      ★모르면 침묵한다★ 국내주식이 아니거나 `krx` 로 거래소를 박아 둔 전략·
                      모의투자 계좌·구버전 서버·아직 오는 중인 회원 목록에는 한 글자도 안 적는다.
                      ★자리·문은 바로 위 거래소 줄과 같다★ 끝난 전략에는 0픽셀이다 —
                      지나간 전략이 «지금부터 거절될 수 있다» 고 적으면 거짓말이 된다. */}
                  {scheduledGroup(s.status) === 'active'
                    && !scheduledRowDeadNotice(s.instance_id, instances)
                    && (() => {
                    const note = scheduledRowNxtNote({
                      assetClass: s.asset_class,
                      venue: s.venue,
                      instanceId: s.instance_id,
                      instances,
                      members: nxtMembers,
                      membersFailed: nxtMembersFailed,
                    })
                    if (!note) return null
                    return note.tone === 'warn' ? (
                      <div className="text-loss text-xxs mt-1 leading-relaxed">⚠ {note.text}</div>
                    ) : (
                      <div className="text-slate-500 text-xxs mt-1 leading-relaxed">{note.text}</div>
                    )
                  })()}

                  {/* ★위 두 줄은 «몇 시까지·그 시간대가 통하는가» 다 — 이 줄은
                      «이 자산군은 애초에 주문이 전송되지 않는다» 다(§178)★
                      국내 선물·옵션은 `_LIVE_ORDER_ENABLED = False` 때문에 `_place()` 가
                      POST 전에 막는다(모의로 켜셔도 같다) — 조건 감시·기록은 **실제로
                      돌아서** 이 목록은 초록 「감시중」 과 🔍 점검 시각까지 멀쩡히 적는데,
                      조건이 도달해도 주문은 0건이고 체결내역에도 아무것도 안 남는다.
                      ★서버가 조회할 때마다 내려주는 사실이다★ `live_order_supported` ·
                      `live_order_notice`(`routes/scheduled_strategy.py:302`) — 그 자리
                      주석이 「등록 시점 고지만으로는 부족하다」 고 적어 두었다.
                      ★그런데 이 화면은 `live_order` grep 0건 이었다★ 예약매매 패널
                      (`ScheduledStrategyPanel`)과 폰 카드(`scheduled.tsx`)는 둘 다
                      줄마다 적고 있었다 — 어느 화면으로 보느냐로 갈려 있었다.
                      ★판정·표식·문장은 두 화면이 같은 한 벌★ `lib/scheduledRowLiveOrder`
                      (새 낱말 0글자 · 새 색 0개 — `text-warn` 은 바로 아래 `instance_notice`
                      줄이 쓰는 그 색이다).
                      ★⛔·NXT ⚠ 줄과 같은 말이 아니다★ ⛔ 는 broker 가 안 붙는 것이고
                      NXT 는 15:30 이후에만 거절되는 것인데, 여기는 붙고 감시도 도는 채
                      **시간대와 무관하게 늘** 주문만 막힌다 — 함께 서도 중복이 아니다
                      (패널이 이미 그렇게 세운다).
                      ★모르면 침묵한다★ 플래그가 `false` 가 아닌 모든 회(주문이 나가는
                      자산군 · 필드를 안 주는 구버전 서버)는 0픽셀이다.
                      ★자리·문은 이웃 줄들과 같다★ 청산·만료된 전략에는 0픽셀이다 —
                      이제 주문할 일이 없는 줄에 「주문이 나가지 않습니다」 를 현재형으로
                      적으면 지나간 일을 지금 일처럼 말하는 것이 된다. */}
                  {scheduledGroup(s.status) === 'active' && (() => {
                    const lo = scheduledRowLiveOrderNote(s)
                    if (!lo) return null
                    return (
                      <div className="text-warn text-xxs mt-1 leading-relaxed">
                        {lo.mark} {lo.text}
                      </div>
                    )
                  })()}

                  {/* ★인스턴스가 멈춰 있어도 이 전략은 계속 주문한다★ 서버가
                      사실을 내려줄 때만 뜬다(가동중이면 빈 문자열). */}
                  {!!s.instance_notice && (
                    <div className="text-warn text-xxs leading-relaxed">
                      ⚠ {s.instance_notice}
                    </div>
                  )}

                  {/* ★진입조건 줄이 거짓말이 되는 또 하나의 경우(§178)★
                      조건검색식으로 진입하는 전략인데 **그 조건식이 지워졌을 때** 다.
                      등록 시점에는 서버가 막지만(`_finq_condition_guard`), 등록한
                      **뒤에** 조건검색 탭에서 지우는 것은 아무도 막지 않는다 — 그때부터
                      엔진은 로그만 남기고 보류하는데(`_finq_condition_met`) 목록에는
                      '조건검색식 충족 / 감시중' 만 떠 있다.
                      ★문구는 서버가 쓴다★ `instance_notice` 와 같은 한 벌이다.
                      ★구버전 서버가 필드를 안 주면 침묵한다★ 모르는 것을 '사라졌다'
                      고 말하지 않는다. */}
                  {finqConditionSavedApplies({
                    entryConditionType: s.entry_condition_type,
                    entryConditionMissing: s.entry_condition_missing,
                    entryConditionNotice: s.entry_condition_notice,
                  }) && (
                    <div className="text-warn text-xxs leading-relaxed">
                      ⚠ {finqConditionSavedNote({
                        entryConditionType: s.entry_condition_type,
                        entryConditionMissing: s.entry_condition_missing,
                        entryConditionNotice: s.entry_condition_notice,
                      })}
                    </div>
                  )}

                  {/* ★사실을 말했으면 고칠 길도 준다★ 위 고지는 "전략을 새로
                      등록하세요" 라고 말했다 — 백엔드에 수정 경로가 없었기 때문이다.
                      그러면 고객은 종목·수량·익절·손절·만기까지 전부 다시 입력해야 한다.
                      이제 조건식 하나만 다시 고르면 그 전략이 그대로 살아난다.
                      ★서버가 받을 때만 보여준다★ `canRetargetCondition` 은 백엔드
                      가드와 같은 잣대다(조건검색식 진입 + 진입 전). */}
                  {canRetargetCondition(s) && (
                    <div className="flex items-center gap-1.5">
                      <select
                        value={String(pickId[s.id] ?? '')}
                        onChange={(e) => setPickId((prev) => ({
                          ...prev,
                          [s.id]: e.target.value ? Number(e.target.value) : '',
                        }))}
                        disabled={busyId === s.id}
                        className="flex-1 bg-navy-800 border border-navy-600 rounded px-1.5 py-1 text-xxs text-slate-200 disabled:opacity-50"
                      >
                        <option value="">조건식 다시 고르기…</option>
                        {(finqConds ?? []).map((c) => (
                          <option key={c.id} value={c.id}>{c.name}</option>
                        ))}
                      </select>
                      <button
                        onClick={() => handleRetarget(s.id)}
                        disabled={busyId === s.id || !(Number(pickId[s.id]) > 0)}
                        className="px-2 py-1 rounded bg-warn/20 text-warn text-xxs hover:bg-warn/30 disabled:opacity-40"
                      >
                        {busyId === s.id ? '지정 중…' : '다시 지정'}
                      </button>
                    </div>
                  )}
                  {/* 고를 것이 없거나 목록을 못 읽었을 때 — 빈 칸만 남기지 않고 사유를 적는다(§178). */}
                  {canRetargetCondition(s) && finqConds !== null && finqConds.length === 0 && (
                    <div className="text-slate-400 text-xxs leading-relaxed">
                      {finqLoadError
                        ? `조건식 목록 조회 실패: ${finqLoadError}`
                        : '저장된 조건식이 없습니다 — 조건검색 탭에서 먼저 만들어주세요.'}
                    </div>
                  )}

                  {/* 일시정지 사유 + 재개 안내 — paused 전략 전용 */}
                  {/* ★`last_check_note` 를 조건에 같이 넣는다★ 사유 칸은 이제 서버가
                      «자동으로» 멈추며 적은 회에만 글자가 있다(`cleanPauseNote`). 고객이
                      손수 [일시정지] 를 누른 전략은 사유가 빈 문자열이라, 종전 조건이면
                      이 상자째 사라져 「🔍 점검 진단」까지 함께 없어졌다. */}
                  {/* ★엔진이 도는 동안은 늘 그린다(2026-09-27 · 조각 ᵈʳᵛ-ᶜʰᵏʷᵃᵗᶜʰ)★
                      종전 조건은 `isPaused || splitTrancheRunning` 이라, **감시중
                      (`pending_entry`)·보유중(`entered`) 전략의 사유를 이 화면만
                      숨겼다** — 폰(`scheduled.tsx`)과 PC 예약매매 패널
                      (`ScheduledStrategyPanel:1545`)은 같은 줄을 그린다. 즉 같은
                      계정을 어느 화면으로 보느냐에 따라 「조건 충족 대기」·「휴장」·
                      「접수 시간대 밖」이 보이거나 안 보였다. 감시중은 전략이 대부분의
                      시간을 보내는 상태라, 「고장인가 대기인가」가 분할보다 훨씬 자주
                      걸리는 자리다.
                      ★일시정지 글자가 섞이지 않는다(소스로 셌다 · 추측 0건)★ 이 상자
                      안의 두 갈래는 둘 다 `isPaused` 로 잠겨 있다 —
                      `pauseReason = isPaused ? cleanPauseNote(s.note) : ''`(:500) ·
                      `isCircuit = isPaused && …`(:499). 그래서 넓혀도 감시중 카드에는
                      「🔍 …」 한 줄만 선다.
                      판정은 폰과 같은 한 벌(`lib/strategyRunPausedSummary`). */}
                  {(isPaused || checkNoteWhileWatching(s.status)) && (pauseReason || isCircuit || s.last_check_note) && (
                    <div className="bg-navy-900 border border-navy-700 rounded-lg p-2 text-xxs leading-relaxed">
                      {pauseReason && <div className="text-slate-400">{pauseReason}</div>}
                      {/* ★점검 진단★ 엔진이 30초마다 평가하지만 대부분 아무 일도 하지
                          않고 끝난다. 그 사유를 보여주지 않으면 사용자는 "고장인지
                          대기인지" 구분할 수 없다(§178).
                          시각은 「점검한 때」가 아니라 「이 문장이 마지막으로 바뀐 때」다 — 백엔드가 글자까지 같은 문장은 최대 5분
                          다시 쓰지 않는다(`throttle_sec=300`, 20곳). 「점검」이라고 적으면 장외에 엔진이 5분째 멈춘
                          것처럼 보인다(§178).
                          */}
                      {s.last_check_note && (
                        <div className="text-slate-500 mt-1">
                          🔍 {s.last_check_note}
                          {/* ★시각은 KST 로 못 박는다(2026-09-24)★ 종전은
                              `new Date(x).toLocaleTimeString('ko-KR', …)` 이라 **기기 시간대**로 찍었고,
                              게다가 이 값은 컬럼이 naive `TIMESTAMP` 라 offset 없이 올 수 있어
                              (`db/runtime_migrations.py`) 그때 JS 가 UTC 를 로컬로 읽어 KST PC 에서도 9시간
                              이르게 찍혔다 — 멀쩡히 도는 엔진이 9시간째 멈춘 것처럼 보인다(§178). 같은 카드의
                              「만료」·「거절」 줄과 같은 한 벌(`lib/scheduledFailAt.kstTimeLabel`)로 맞춘다.
                              못 읽으면 괄호째 그리지 않는다 — 종전엔 `Invalid Date` 가 찍혔다. */}
                          {kstTimeLabel(s.last_check_at) && (
                            <span className="ml-1 opacity-70">
                              ({kstTimeLabel(s.last_check_at)}부터 같은 상태)
                            </span>
                          )}
                          {/* ★엔진 생존★ 위의 시각은 throttle 때문에 장외에 최대 5분 뒤처진다.
                              그것만 보면 멀쩡히 도는 엔진을 죽은 줄 알고 전략을 껐다 켠다(§178).
                              이 값은 throttle 과 무관하게 루프가 돌 때마다 갱신되므로 여기서
                              「지금 살아 있는가」에 답한다. 값이 없으면 아무 말도 하지 않는다. */}
                          {(() => {
                            const pulse = enginePulseText(s.engine_poll_age_sec)
                            if (!pulse) return null
                            return (
                              <span className={`ml-1 ${pulse.stale ? 'text-warn' : 'opacity-70'}`}>
                                · {pulse.text}
                              </span>
                            )
                          })()}
                        </div>
                      )}
                      {isCircuit && (
                        <>
                          <div className="text-warn mt-1">연속 실패로 자동 정지되었습니다. 원인 확인 후 재개하세요.</div>
                          {/* #22: 실제 실패 사유(브로커 거부 메시지)를 그대로 노출 */}
                          {s.last_fail_reason && (
                            <div className="mt-1 text-loss">
                              📌 마지막 실패 사유: {s.last_fail_reason}
                              {/* 시각까지 적어야 「원인 확인 후 재개」 가 확인할 수 있는 말이 된다.
                                  판정·문구는 `ScheduledStrategyPanel` 과 같은 한 벌이다. */}
                              {scheduledFailAtLabel(s.last_fail_at) && (
                                <span className="ml-1 opacity-70">({scheduledFailAtLabel(s.last_fail_at)} 거절)</span>
                              )}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )}

                  {/* ★[재개] 를 누르기 «전에» ⟪멈춰 있는 동안에도 유효기간이 흐른다⟫ 고 말한다
                      (2026-10-04 · 조각 ᵈʳᵛ-ᵖˢᵉˣᵖⁿᵗ · 소스로 셌다 · 추측 0건)★
                      ★위 상자 «밖»·[재개] 단추 «위» 다★ 위 상자는 `pauseReason ||
                      isCircuit || s.last_check_note` 중 하나라도 있어야 열린다 —
                      손수 [일시정지] 를 누른 전략은 사유가 빈 문자열이고 멈춘
                      동안에는 엔진이 평가를 안 도니 `last_check_note` 도 안 바뀐다.
                      그 상자 안에 넣으면 **가장 흔한 회에 줄째 사라진다.**
                      판정·문구·색은 예약매매 패널과 같은 한 벌이다. */}
                  {(() => {
                    const exp = scheduledPausedExpiryLine(s)
                    if (!exp) return null
                    return (
                      <div className={`text-xxs leading-relaxed ${exp.tone === 'loss' ? 'text-loss' : 'text-warn'}`}>
                        {exp.text}
                      </div>
                    )
                  })()}

                  {/* ★「만료 09/30 15:30 KST」 한 줄이 ⟪이미 지난 시각⟫ 을 멀썰한 엉닠처럼 적고 있었다
                      (2026-10-14 · 조각 ᵈʳᵛ-ᵉˣᵖʰˡᵈ · 소스로 셀다 · 추정 0건)★
                      엔진의 자동 만료 문은 `status == "pending_entry"` 인 회에만 열려
                      (`scheduled_strategy_engine.py:4296`) ★진입한 전략은 지나도 status 가
                      안 바뀐다★ — 그런데 `_expired_blocks_buy`(`:2133`)가 진입·차수
                      추가매수·분할매수 세 자리를 전부 막는다. 그래서 바로 없
                      「분할매수 중 1/3」·「다음 조각 …」 줄은 ★억얰 나가지 않을 조각★
                      의 시각을 약속했다. 평정·문구는 `lib/scheduledExpiredHolding` 한 벌이고,
                      낱말은 엔진이 제 점검 사유에 적는 그 문장 그대로다(새 어휘 0단어).
                      ★형제 줄 바로 아래다★ 둘 다 ⟪유효기간⟫ 을 말하는 줄이고, 한 전략에
                      둘이 함금 서는 회는 0건이다(시험 한 건이 그것을 셀다). */}
                  {(() => {
                    const expd = scheduledExpiredHoldingLine(s)
                    if (!expd) return null
                    return (
                      <div className="text-xxs leading-relaxed text-warn">{expd.text}</div>
                    )
                  })()}

                  {/* 액션 — 등록 즉시 엔진 자동 실행이므로 '실행/정지' 없음.
                      pending_entry/entered 만 '취소'(cancelScheduled), paused 는 '재개'(resumeScheduled) 노출 */}
                  <div className="flex gap-2 pt-1">
                    <button
                      onClick={() => setShowStrategyModal(true)}
                      className="flex-1 py-1.5 bg-navy-900 hover:bg-navy-700 border border-navy-600 text-slate-300 text-xxs rounded-lg transition-colors"
                    >
                      + 종목 추가
                    </button>
                    {isPaused && (
                      <button
                        disabled={busyId === s.id}
                        onClick={() => handleResume(s)}
                        className="flex-1 py-1.5 bg-alpha-500 hover:bg-alpha-600 text-white font-bold text-xxs rounded-lg transition-colors disabled:opacity-50"
                      >
                        {busyId === s.id ? '재개 중...' : '▶ 재개'}
                      </button>
                    )}
                    {/* #43 매수정지/재개 — 감시중/보유중/분할매수중(비정지). 신규매수만 막고 매도는 계속.
                        ★분할매수중(`entering`)이 빠져 있었다(2026-09-27 · 조각 ᵈʳᵛ-ᵇʰᵃˡᵗ²⑸)★
                        엔진은 그 상태에서 남은 조각을 실제로 보류하는데(`:4474`) 이 화면에도
                        폰에도 끄는 버튼이 0곳이었다. `exiting` 은 일부러 안 낸다 — 근거는
                        `buyHaltToggleLabel` 판정 주석에 있다.
                        ★문·글자를 폰과 같은 한 벌로 옮겼다(2026-09-27 · 조각 ᵈʳᵛ-ᵇʰᵃˡᵗ²⑴)★
                        이 버튼은 2026-09-27 까지 **이 화면 하나**에만 있었다 —
                        `git grep 'halt-buy|resume-buy|haltBuy'` 로 세면 폰은 0곳이라
                        폰만 들고 있는 고객은 매수정지를 끌 수가 없었다. 폰에 같은
                        손잡이를 세우면서 «누구에게 내는가»(`buyHaltToggleLabel`)와
                        글자를 한 벌로 합쳤다 — 이 화면이 내는 문·글자는 종전과 같다. */}
                    {/* ★멈춰 둔 전략에서도 «끄는 쪽» 은 낸다(2026-09-28 · 조각 ᵈʳᵛ-ʳᶜʸᶜ¹ ⓛ)★
                        직전 조각(ⓚ)이 이 카드에 「⏸ 매수정지 — … 재개하면 … 신규매수는 계속
                        막혀 있습니다」 한 줄을 세웠는데, 그것을 끄는 버튼은 여기에 0곳이었다 —
                        전략을 먼저 [▶ 재개] 해서 도는 상태로 만든 뒤에야 풀 수 있어 그 사이
                        엔진 한 바퀴(30초)는 매수가 막힌 채로 돌았다.
                        ★[▶ 재개] 와 헷갈리지 않게 글자도 색도 가른다★ 글자는 「재개」를 안 쓰고
                        (`BUY_RESUME_PAUSED_LABEL` — 근거는 그 상수 주석에 있다), 색은 파란
                        [▶ 재개] 와 달리 매수정지 줄과 같은 `warn` 을 쓴다 — 이 버튼이 어느
                        줄에 딸린 것인지 눈으로 이어지게. 파란 채움은 «지금 매수가 열린다» 가
                        참인 자리(도는 전략)에만 남긴다. */}
                    {!!buyHaltToggleLabel(s.status, s.buy_halted) && (
                      <button
                        disabled={busyId === s.id}
                        onClick={() => handleHaltBuy(s.id, !s.buy_halted, s.status)}
                        title={isPaused ? BUY_RESUME_PAUSED_HINT : buyHaltedHintText(s.status, s.buy_halted)}
                        className={`flex-1 py-1.5 text-xxs rounded-lg transition-colors disabled:opacity-50 border ${
                          s.buy_halted && !isPaused
                            ? 'bg-alpha-500 hover:bg-alpha-600 text-white font-bold border-alpha-500'
                            : 'bg-warn/15 hover:bg-warn/25 text-warn border-warn/30'
                        }`}
                      >
                        {busyId === s.id ? '처리 중...' : buyHaltToggleLabel(s.status, s.buy_halted)}
                      </button>
                    )}
                    {canCancel && (
                      <button
                        disabled={busyId === s.id}
                        onClick={() => handleCancel(s)}
                        className="flex-1 py-1.5 bg-loss/20 hover:bg-loss/30 border border-loss/30 text-loss text-xxs rounded-lg transition-colors disabled:opacity-50"
                      >
                        {busyId === s.id ? '취소 중...' : '취소'}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

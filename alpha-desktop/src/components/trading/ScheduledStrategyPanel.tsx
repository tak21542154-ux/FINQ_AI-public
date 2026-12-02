// 예약 매매 패널 (v9 LEGAL — 2026-05-11)
//
// 한국 시스템트레이딩 표준 — 사용자 사전 동의 기반 자동 매매.
// 등록 폼 + 진행 중 전략 + 종료 내역 통합 표시.

import { useEffect, useRef, useState } from 'react'
import { useAppStore } from '../../store/useAppStore'
import { useScheduledCacheStore } from '../../store/useScheduledCacheStore'
import {
  createScheduled,
  listScheduled,
  scheduledPerformance,
  type ScheduledPerformance,
  cancelScheduled,
  resumeScheduled,
  haltBuyScheduled,
  resumeBuyScheduled,
  retargetScheduledVenue,
  resumeInstanceStrategies,
  checkScheduledSymbol,
  fetchVenuesMeta,
  previewScheduled,
  scheduledPnlText,
  scheduledPriceText,
  scheduledQtyText,
  type ScheduledStrategyDto,
  type ScheduledSymbolCheckDto,
  type ScheduledPreviewDto,
} from '../../api/backend'
import PreviewPriceChart from './PreviewPriceChart'
import { brokerAssetClass, type TradingInstance } from '../../types'
import { toastSuccess, toastError } from '../Toast'
import { setVisibleInterval } from '../../lib/visibleInterval'
import { shouldRereadAfterFail, NXT_MEMBERS_RETRY_MS } from '../../lib/rereadAfterFail'
import { scheduledFailAtLabel, kstTimeLabel, scheduledExpiresLabel, scheduledFilledAtLabel } from '../../lib/scheduledFailAt'
import { cleanPauseNote } from '../../lib/pauseNoteText'
import { scheduledPausedExpiryLine } from '../../lib/scheduledPausedExpiry'
import { scheduledExpiredHoldingLine } from '../../lib/scheduledExpiredHolding'
import { useEnvSettingsStore } from '../../store/useEnvSettingsStore'
import {
  dcaCapOverrunNote, dcaCapOverrunShort,
  dcaDropGateApplies, dcaDropGateListNote, dcaDropGateListShort,
} from '../../lib/dcaPreviewText'
import { scheduledPreviewReason } from '../../lib/scheduledPreviewReason'
// ★다음 차수 물타기가 어떤 가격에서 나가는가 — 전략 상세·「전략」 목록과 같은 한 벌.
import { dcaNextTriggerNote } from '../../lib/dcaNextTriggerNote'
// ★종료 내역 줄이 내부 이름을 그대로 찍고 있었다★ 폰과 같은 한 벌을 쓴다.
import { scheduledExitReasonLabel } from '../../lib/scheduledExitReasonLabel'
// ★사유 이름과 할 일은 다른 문장이다★ 「라이선스 만료·계정 정지」 는 왜 끝났는지만
//   말한다 — 다시 등록해야 한다는 사실·고객센터 번호는 이 한 벌이 덧붙인다.
import { scheduledExpiredDetailNote } from '../../lib/scheduledExpiredDetailNote'
import { exitPnlUnconfirmedNote } from '../../lib/scheduledExitPending'
import {
  ENTRY_FILL_PENDING_AT,
  ENTRY_FILL_PENDING_BADGE,
  ENTRY_FILL_PENDING_HINT,
  entryFillAtText,
  entryFillHintText,
  entryFillQtyPending,
  entryFillPending,
} from '../../lib/entryFillPending'
import { apiErrorText } from '../../lib/apiErrorText'
import { toastOpenOrdersLeft } from '../../lib/openOrdersLeft'
import { scheduledCancelConfirmText } from '../../lib/scheduledCancelConfirm'
import { consentSignature } from '../../lib/consent'
import { instanceResumeAllView, instanceResumeStrategiesVerdict } from '../../lib/instanceResumeStrategies'
import { singleResumeWarningWithRefresh, singleResumeConfirmText } from '../../lib/singleResumeWhileStopped'
import { reloadInstancesNow } from '../../lib/reloadInstances'
import { deadInstanceNotice } from '../../lib/deadInstanceNotice'
import { scheduledRowDeadNotice } from '../../lib/scheduledRowDead'
import { scheduledSymbolCheckFailNote } from '../../lib/strategySubmitFail'
import { infoFailNote, SCHEDULED_LIST_ROUTE, type InfoFailNote } from '../../lib/infoFailNote'
import { scheduledPerfView } from '../../lib/scheduledPerfState'
import { scheduledPaperNote } from '../../lib/scheduledPaperNote'
import { scheduledPerfLine, scheduledPerfTone } from '../../lib/scheduledPerfLine'
import { scheduledExtremeRows } from '../../lib/scheduledBestWorst'
//: ★성과 상자의 «원» 이 환산값인가(조각 `ᵈʳᵛ-ᵖᶜˢᶜʰᶠˣⁿ`)★ 여기에서 따로 지어내지 않고
//:   이미 있는 한 벌을 쓴다(`fxRateText`·`fxIsQuoted` 와 같은 파일 · 폰 `fxNote.ts` 와 parity).
import { pickFxNote, fxNoteTextToday } from '../../lib/realizedProfitSummary'
//: ★반복매매가 ⟪실제로⟫ 몇 번 재진입했나(조각 `ᵈʳᵛ-ᵖᶜˢᶜʰᶜʸᶜ`)★ 서버는 `total_cycles` 를
//:   진작부터 싣고 폰은 그것을 적는데 PC 는 선언만 있고 그리는 자리가 0곳이었다.
//:   폰 정본을 옮긴 한 벌이다(`check_qty_text_parity.py` 가 견준다) — 겹침 판정만 PC 몫.
import { scheduledCycleRow, scheduledCycleRowRedundant } from '../../lib/scheduledCycleSummary'

/** 성과 조회가 사유 없이 넘어진 회. 폰 `scheduled.tsx:106` 과 같은 글자다. */
const PERF_REASON_UNKNOWN = '서버가 사유를 알려주지 않았습니다'
import { CLOSED_SCHEDULED_ROWS, closedScheduledMoreView, scheduledListCapNote } from '../../lib/closedScheduledList'
import { trailingGateNote, trailingSavedGateNote, trailingSavedGateShort } from '../../lib/trailingGate'
import { exitGateNotes, exitPreviewMismatchNote, exitSavedCutLabel, exitSavedCutText, exitSavedGateNote, exitSavedGateShort, exitSavedTpText } from '../../lib/exitGate'
// ★종가청산(`sell_at_close`) — 판정·문구는 폰·매매화면 「전략」 목록·전략 상세와 같은 한 벌★
//   이 패널은 그 grep **0건** 이었다(2026-10-03 · 조각 ᵈʳᵛ-ˢᵃᶜˡᵈᵉᵗ ㊁).
//   근거는 `lib/sellAtCloseSaved.ts` 머리말.
import { sellAtCloseSavedNote } from '../../lib/sellAtCloseSaved'
// ★종가매수(`buy_at_close`) — 판정·문구는 폰·매매화면 「전략」 목록·전략 상세와 같은 한 벌★
//   이 패널도 그 grep **0건** 이었다(2026-10-07 · 조각 ᵈʳᵛ-ᵇᵃᶜˡᵈᵉᵗ).
//   근거는 `lib/buyAtCloseSaved.ts` 머리말.
import { buyAtCloseSavedNote } from '../../lib/buyAtCloseSaved'
// ★신용융자(`use_credit`) — 판정·문구는 폰 카드·매매화면 「전략」 목록·전략 상세와 같은 한 벌★
//   이 패널은 그 grep **0건** 이었다(2026-10-03 · 조각 ᵈʳᵛ-ᶜʳᵈᵖⁿˡ).
//   근거는 `lib/creditStrategyNote.ts` 머리말.
import { creditStrategyNote } from '../../lib/creditStrategyNote'
import { exitOrderTypeSavedNote } from '../../lib/exitOrderTypeSaved'
//: ★이 패널은 「몇 바퀴째 · 몇 바퀴 더」 를 읽는 자리가 0곳이었다 (2026-10-03 · 조각 ᵈʳᵛ-ʳᶜʸᶜᵖⁿˡ)★
//:   근거는 `lib/recursiveCycleNote.ts` 머리말 · 아래 `RecursiveCycleRowNote` 주석.
import { recursiveCycleExhausted, recursiveCycleNote } from '../../lib/recursiveCycleNote'
import {
  scheduledVenueText, scheduledVenueLine, scheduledVenueTodayNote,
  type ScheduledVenueHoursRow,
  scheduledVenueEditChoices, scheduledVenueEditLabel, type ScheduledVenueId,
  SCHEDULED_VENUE_DEFAULT,
  scheduledVenueChoiceLabel, scheduledVenueFormChoices, scheduledVenueFormValue,
  type ScheduledVenueFormChoice,
} from '../../lib/scheduledVenue'
import { scheduledFormLiveOrderBlockedNotice } from '../../lib/liveOrderBlockedNotice'
// 「조건이 맞아도 주문이 전송되지 않는다」 한 줄 — 매매화면 「전략」 목록과 **같은 한 벌**이다.
import { scheduledRowLiveOrderNote } from '../../lib/scheduledRowLiveOrder'
import { scheduledRowNxtNote, scheduledRowNxtFailureRowIds } from '../../lib/scheduledRowNxtNote'
import { nxtVenueNote } from '../../lib/nxtVenueNote'
import { nxtVenueLabel } from '../../lib/nxtVenueLabel'
import AutoHoldBadge from './AutoHoldBadge'
import { enginePulseText } from '../../lib/enginePulse'
import {
  BUY_HALT_DONE_TEXT, BUY_RESUME_PAUSED_HINT,
  buyHaltToggleLabel, buyHaltedHintText, buyHaltedLineText, buyResumeDoneText,
  checkNoteWhileWatching, scheduledGroup, splitTrancheProgressText,
} from '../../lib/strategyRunPausedSummary'
//: ★이 패널은 「분할 조각이 몇 개 나갔고 다음은 언제인가」 를 읽는 자리가 0곳이었다
//:   (2026-10-03 · 조각 ᵈʳᵛ-ˢᵖˡⁿˣᵃᵗ ㊂) — `split_buy_done`·`split_next_at` grep 0건.
//:   근거는 `lib/splitNextAt.ts` 머리말 · 아래 배지·🕒 줄 주석.
import { splitNextAtNote } from '../../lib/splitNextAt'
import { halfSoldEntryQtyNote } from '../../lib/halfSoldNote'
import {
  SCHEDULED_ENTRY_TYPES,
  scheduledEntryLabel,
  scheduledEntryNeedsValue,
  scheduledEntrySpec,
  scheduledEntryValueError,
  scheduledEntrySizeError,
  scheduledEntryAmountZeroQtyError,
  scheduledPreviewExitLabel,
  scheduledEntryValueIsPrice,
  type ScheduledEntryType,
} from '../../lib/scheduledEntry'
// ★‹유효기간› 칸이 비면 5일이 아니라 1일짜리가 말없이 섰다★ 폰 짝과 같은 셈 한 벌.
import { scheduledExpireDaysError, scheduledExpireDaysNote } from '../../lib/scheduledExpireDaysEntry'
//: ★지표 진입 조건 × 일봉 없는 계좌★ 서버 400 과 같은 잣대·같은 문장 한 벌.
import { scheduledIndicatorAssetBlockNote } from '../../lib/scheduledIndicatorEntryScope'
import { backtestPreviewBlockNote } from '../../lib/backtestPreviewScope'
import { assetClassLabel } from '../../lib/assetClassLabel'
import {
  scheduledAssetSwitchPlan,
  scheduledFormSizeChoices,
  scheduledFormSizeType,
  scheduledFormSizeValue,
} from '../../lib/scheduledAssetSwitch'
import { scheduledSizeUnitLabel, scheduledSizeUnitSwitchPlan } from '../../lib/scheduledSizeUnitSwitch'
import {
  finqConditionSavedApplies,
  finqConditionSavedLabel,
  finqConditionSavedNote,
} from '../../lib/finqConditionSaved'

// 백엔드 `check-symbol` 이 받는 자산군 — 여기 없는 값은 물어봐야 422 라 묻지 않는다.
const CHECKABLE_ASSET_CLASSES = ['stock', 'us_stock', 'crypto', 'spot', 'futures', 'kr_futures', 'kr_options']

// 미리보기가 **실제 일봉**을 받을 수 있는 자산군. 국내 선물·옵션은 일봉 소스가 없어
// 백엔드가 난수(mock) 시계열로 떨어지는데, 그 손익은 이 종목의 과거와 무관하다.
// 물어봐야 지어낸 숫자가 오므로 아예 묻지 않고 이유를 띄운다(§178).
const PREVIEWABLE_ASSET_CLASSES = ['stock', 'us_stock', 'crypto', 'spot', 'futures']

//: 진입 조건 정의는 `lib/scheduledEntry.ts` 한 곳 — 폼·요약·목록이 같은 표를 본다.
type EntryType = ScheduledEntryType
type SizeType = 'usdt' | 'krw' | 'shares' | 'percent_balance'

/* ★`entering`·`exiting` 이 빠져 있었다(2026-09-27 · 조각 ᵈʳᵛ-ˢᵖˡⁱᵗˡᵃᵇ)★ 아래 배지는
   `STATUS_BADGE[s.status]` 를 그대로 className 에 끼우고 `STATUS_LABEL[s.status]` 를
   폴백 없이 찍는다 — 그 둘이 없으면 **빈 네모** 가 뜬다(className 에 문자열
   `undefined` 가 박히고 글자는 0자다). 분할매수·분할매도가 도는 동안 실제로 그
   상태다(`scheduled_strategy_engine.py:3570·3793`).
   색은 지어내지 않고 이웃 칸을 쓴다 — 분할매수 중은 아직 채워지는 중이라
   `pending_entry` 와 같은 warn, 분할매도 중은 보유를 덜어내는 중이라 `entered` 와
   같은 profit 이다. */
const STATUS_BADGE: Record<string, string> = {
  pending_entry: 'bg-warn/20 text-warn border-warn/40',
  entered: 'bg-profit/20 text-profit border-profit/40',
  entering: 'bg-warn/20 text-warn border-warn/40',
  exiting: 'bg-profit/20 text-profit border-profit/40',
  paused: 'bg-slate-700 text-slate-300 border-slate-500',
  exited: 'bg-success/20 text-success border-success/40',
  expired: 'bg-slate-700 text-slate-400 border-slate-600',
  cancelled: 'bg-slate-700 text-slate-500 border-slate-600',
}
/* ★새 말을 지어내지 않았다★ 「분할매수」·「분할매도」는 고객이 전략을 등록할 때 직접
   읽고 채우는 그 글자다(`StrategyForm:1313·1321` · `EnvSettingsModal:301·307`).
   꾸밈은 이 표의 꼴을 따른다(「진입 대기」처럼 띄어 쓴다). */
const STATUS_LABEL: Record<string, string> = {
  pending_entry: '진입 대기',
  entered: '진입 완료',
  entering: '분할매수 중',
  exiting: '분할매도 중',
  paused: '일시정지',
  exited: '청산 완료',
  expired: '만료',
  cancelled: '취소',
}

/* 상태 배지에 붙는 「체결한 조각 / 전체 조각」 — 판정은 매매화면 「전략」 목록
   (`StrategyRunList.splitProgress`)·폰 카드와 **같은 한 벌**이다
   (`lib/strategyRunPausedSummary.splitTrancheProgressText`). 두 벌로 갈라지면 같은
   전략을 두 화면으로 보는 고객이 서로 다른 조각 수를 읽는다.
   ★구버전 서버에는 한 글자도 안 붙는다(§178)★ 칸이 없으면 빈 글자다 — 0 으로
   가정해 「1/3」 을 적으면 지어낸 수다. */
function splitTrancheProgress(s: ScheduledStrategyDto): string {
  return splitTrancheProgressText(
    s.status,
    s.split_buy_done,
    s.split_buy_count,
    s.split_sell_done,
    s.split_sell_count,
  )
}

/**
 * ★이미 등록된 전략은 매수상한을 넘긴 채 살아 있을 수 있다★
 * 등록 폼은 이제 상한을 넘는 차수를 등록하지 않지만, 그 전에 등록된 전략은 서버에
 * 회차 그대로 남아 있고 백엔드에 상한 컬럼이 없어 엔진이 총액을 막지 않는다.
 * 상세(`StrategyPanel`)에만 붙어 있던 이 사실을 **목록에서도** 보이게 한다 —
 * 고객이 상세를 열지 않으면 자기가 얼마까지 사게 되는지 알 방법이 없었다.
 *
 * 목록은 자리가 좁아 한 줄 요약(`dcaCapOverrunShort`)을 띄우고, 취소·재등록
 * 안내까지 담은 긴 문구(`dcaCapOverrunNote`)는 `title` 툴팁으로 붙인다 —
 * 둘은 같은 계산을 공유하므로 서로 다른 금액을 말하지 않는다.
 *
 * ★조용히 고치지 않는다★ 고객이 건 전략을 화면이 임의로 바꾸지 않는다(§178).
 */
function CapOverrunBadge({ s, capAmount }: { s: ScheduledStrategyDto; capAmount: number }) {
  // ★들어가지 않을 돈으로 경고하지 않는다★ 하락 트리거(`dca_drop_pct`)가 0 이면
  // 엔진은 2차 이후를 평가조차 하지 않는다 — 실제로 나가는 돈은 1차뿐이다.
  const capInput = {
    entrySizeType: s.entry_size_type,
    entrySizeValue: s.entry_size_value,
    tiers: s.dca_max_tiers,
    multiplier: s.dca_multiplier,
    dropPct: s.dca_drop_pct,
    assetClass: s.asset_class,
    capAmount,
  }
  const short = dcaCapOverrunShort(capInput)
  if (!short) {
    // ★상한을 안 쓰는 고객이 다수다★ 상한이 꺼져 있거나 1차가 상한 안이면 위
    // 경고는 `null` 이고, 그러면 하락 트리거 0 으로 3회차가 등록된 전략에 대해
    // 목록이 통째로 침묵한다 — PC 에는 그 사실을 볼 곳이 여기밖에 없다.
    // 게이트 사실은 상한과 독립이므로 상한초과 문구에 얹지 않고 별도 줄로 낸다.
    if (!dcaDropGateApplies({ tiers: s.dca_max_tiers, dropPct: s.dca_drop_pct })) return null
    const tiers = s.dca_max_tiers ?? 2
    return (
      <div className="text-warn text-xxs mt-0.5 leading-relaxed" title={dcaDropGateListNote(tiers)}>
        ⚠ {dcaDropGateListShort(tiers)}
      </div>
    )
  }
  // ★같은 자리에서 두 번 말하지 않는다★ 상한초과 문구는 게이트가 걸렸을 때
  // 이미 '하락 트리거 0 이라 2차 이후 미실행' 을 꼬리말로 달고 있다(`dcaOffTail`).
  const full = dcaCapOverrunNote(capInput)
  return (
    <div className="text-warn text-xxs mt-0.5 leading-relaxed" title={full ?? undefined}>
      ⚠ {short}
    </div>
  )
}

/**
 * 이 전략이 **빌린 돈(신용융자)으로 사는가** — 이 패널의 두 카드에 한 줄로 적는다.
 *
 * ★없던 사실이 아니다 — 이 패널에서 읽는 자리가 0곳이었다★ (2026-10-03 · 조각 ᵈʳᵛ-ᶜʳᵈᵖⁿˡ)
 * 엔진은 `use_credit` 을 어댑터에 그대로 넘겨 **실제로 신용융자 매수 주문**을 낸다
 * (`scheduled_strategy_engine.py:2263`·`:2991`·`:3492` —
 * `credit=bool(getattr(strategy,"use_credit",False))`) — 이자가 붙고 반대매매가 걸린다.
 * 조회 응답도 그 칸을 진작부터 싣는다(`routes/scheduled_strategy.py:261` ·
 * DTO `api/backend.ts:1907`). 그런데 이 파일은 `use_credit` grep **0건** 이었다 —
 * 같은 전략을 폰 카드(`(tabs)/scheduled.tsx:1510`)·매매화면 「전략」 목록
 * (`StrategyRunList.tsx:648`)·전략 상세(`StrategyPanel.tsx` · `1063e4f63`)에서 보면
 * ⚠️ 가 섰는데 **이 예약매매 카드에서만 사라졌다.**
 *
 * ★새 낱말 0글자 · 새 색 0개 · 새 판정 0개★ 문구는 `creditStrategyNote` 한 벌이고
 * (두 상수는 폰 등록 폼 스위치 글자 그대로다) 문은 폰 카드가 이 줄에 쓰는 그것
 * (`scheduledGroup(...) === 'active'`)이다 — 「전략」 목록이 `creditStrategyBadgeText`
 * 안에서 쓰는 그 다섯과 같은 집합이고, 전략 상세의 `!TERMINAL_STATUS.has(...)` 와도 같다.
 * 꼴은 폰 카드 그대로 `⚠️ ` + 같은 한 벌 — 좁은 목록 행이 아니라 카드라 폭이 있다.
 *
 * ★일시정지 카드에도 적는다★ 멈춰 둬도 빌린 돈으로 산 주식은 그대로 남아 이자가
 * 계속 붙고 반대매매 위험도 그대로다 — `scheduledGroup('paused') === 'active'` 이므로
 * 그 문이 스스로 통과시킨다(근거는 `creditStrategyNote.ts` 머리말 · 조각 ᵈʳᵛ-ʳᶜʸᶜ¹ ⓙ).
 * 청산·만료·취소된 전략에는 **0픽셀** 이다 — 더 살 것이 없는 전략에 「매수」를 앞날의
 * 이야기로 적으면 거짓이다(§178).
 *
 * ★모르면 침묵한다★ 구버전 서버는 이 칸을 안 준다(`undefined`) — `false` 를 「현금
 * 매수」로 바꿔 적지 않는다(§178). 이자율·반대매매 시점은 **0글자** 다(백엔드가 0칸 싣는다).
 */
/**
 * 이 전략은 청산을 **시장가로 던지는가 지정가로 걸어 두는가** — 이 패널의 두 카드에
 * 한 줄로 적는다 (2026-10-15 · 조각 ᵈʳᵛ-ᵉˣᵗᵒʳᵈᵈᵉᵗ ㊁)
 *
 * ★표시용 값이 아니다 — 엔진의 문(gate)이다★ 청산 네 자리가 **전부** 이 값으로 주문
 * 종류를 가른다(`scheduled_strategy_engine.py:2582`·`:3295`·`:3437`·`:3847` —
 * `"market" if strategy.use_market_exit else "limit"` · 빠지는 자산군 0개). 지정가 쪽은
 * 한도가격이 그 시점의 `current_price` 라, 가격이 그 아래로 지나가면 **체결되지 않고
 * 보유가 그대로 남는다** — 익절·손절·트레일링·보유선·절반매도·자동보유선·분할매도·
 * 종가매도 청산이 모두 그렇다.
 *
 * ★없던 사실이 아니다 — 이 패널에서 읽는 자리가 0곳이었다★ 조회 응답은 그 칸을
 * 진작부터 싣는다(`routes/scheduled_strategy.py:247` · DTO `api/backend.ts:1905`).
 * 그런데 이 파일의 `use_market_exit` 2건은 **등록 요청 본문**(`use_market_exit: true`)
 * 이고 그리는 자리가 아니었다 — 같은 전략을 전략마켓 상세 표
 * (`marketplaceMarketExitRow`)·전략 상세(`StrategyPanel.tsx` · `561035cce`)에서 보면
 * ⚠ 가 섰는데 **이 예약매매 카드에서만 사라졌다.**
 *
 * ★새 낱말 0글자 · 새 색 0개 · 새 판정 0개★ 문구는 `exitOrderTypeSavedNote` 한 벌
 * (그 안에서 마켓 상세 표의 `marketExitRowVerdict` 를 꺼내 온다)이고, 문·꼴·색은 바로
 * 아래 `CreditRowNote` 가 쓰는 그것 그대로다.
 *
 * ★위험한 쪽이 켜진 회만 적는다★ 시장가(기본값)·구버전 서버가 칸을 안 준 회
 * (`undefined`)·끝난 전략에는 **0픽셀** 이다 — 판정 한 벌이 스스로 가른다. 서버 기본값이
 * `True` 라는 사실로 「시장가다」 라고 단정하지 않는다(§178).
 * ★일시정지 카드에도 적는다★ 멈춰 둬도 이미 산 보유분은 그대로 남아 재개하면 그 방식으로
 * 팔린다(`scheduledGroup('paused') === 'active'` — 근거는 `exitOrderTypeSaved.ts` 머리말).
 */
function ExitOrderTypeRowNote({ s }: { s: ScheduledStrategyDto }) {
  const note = exitOrderTypeSavedNote({ useMarketExit: s.use_market_exit, status: s.status })
  if (!note) return null
  return <div className="text-warn text-xxs mt-0.5 leading-relaxed">⚠️ {note}</div>
}

function CreditRowNote({ s }: { s: ScheduledStrategyDto }) {
  if (scheduledGroup(s.status) !== 'active') return null
  const note = creditStrategyNote({ useCredit: s.use_credit })
  if (!note) return null
  return <div className="text-warn text-xxs mt-0.5 leading-relaxed">⚠️ {note}</div>
}

/**
 * 이 전략이 **몇 바퀴째 돌고 몇 바퀴 더 도는가** — 이 패널의 두 카드에 한 줄로 적는다.
 *
 * ★없던 사실이 아니다 — 이 패널에서 읽는 자리가 0곳이었다★ (2026-10-03 · 조각 ᵈʳᵛ-ʳᶜʸᶜᵖⁿˡ)
 * 반복매매(`recursive`)를 켠 전략은 엔진이 청산 뒤 **스스로 다시 진입하고**, 한도
 * (`recursive_max_cycles`)에 닿으면 재무장을 영영 그만둔다
 * (`scheduled_strategy_engine.py:4751` — `cycle_count >= 한도` 면 `return`).
 * 값 셋은 조회 응답이 진작부터 싣는다(`routes/scheduled_strategy.py:260`·`:261`·`:270` ·
 * DTO `api/backend.ts:1934`·`:1941`·`:1952`). 그런데 이 파일은 `recursive` grep **0건**
 * 이었다 — 같은 전략을 폰 카드(`(tabs)/scheduled.tsx:1546`)·매매화면 「전략」 목록
 * (`StrategyRunList.tsx` · `406513945`)·전략 상세(`StrategyPanel.tsx`)에서 보면 ↻/✓ 가
 * 서는데 **이 예약매매 카드에서만 사라졌다.** 이 카드는 반복매매를 ON/OFF 로도 안 찍어
 * 「진행 중」 으로 선 카드가 ⟪첫 바퀴⟫ 인지 ⟪마지막 바퀴⟫ 인지 가릴 자리가 0곳이었다.
 *
 * ★새 낱말 0글자 · 새 색 0개 · 새 판정 0개★ 문구는 `recursiveCycleNote` 한 벌이고,
 * 두 색(`text-sky-300`·`text-slate-400`)과 두 글머리(`↻`·`✓`)는 PC 두 화면이 이 줄에
 * 쓰는 그것이다. 문은 폰 카드가 이 줄에 쓰는 그것(`scheduledGroup(...) === 'active'`)이고
 * 전략 상세의 `!TERMINAL_STATUS.has(...)` 와 **같은 다섯**이다.
 *
 * ★일시정지 카드에도 적는다★ 되돌릴 수 있는 정지라 한도가 그대로 남아 재개하면
 * 이어진다 — `scheduledGroup('paused') === 'active'` 이므로 그 문이 스스로 통과시킨다.
 * 지금 멈춰 있다는 사실은 같은 카드의 일시정지 배지가 따로 적으니 겹쳐 말하지 않는다.
 * 청산·만료·취소된 전략에는 **0픽셀** 이다 — 다시 돌 일이 없는 카드에 「몇 회 더
 * 재진입합니다」를 적으면 앞날의 이야기를 지금 일처럼 적는 것이다(§178).
 *
 * ★모르면 침묵한다★ 반복매매를 안 쓴 전략·`cycle_count` 를 안 주는 구버전 서버는
 * 한 글자도 안 적는다(§178) — 그 고객 화면은 0픽셀도 안 바뀐다.
 *
 * ★바꾸기 칸 0개★ 읽기 한 줄뿐이고 저장된 값 0글자 바뀜 · 새 길목 0개(이미 내려오는 칸).
 */
function RecursiveCycleRowNote({ s }: { s: ScheduledStrategyDto }) {
  if (scheduledGroup(s.status) !== 'active') return null
  // 칸 셋을 **한 번만** 모은다 — 두 판정에 같은 값을 따로 적으면 한쪽만 고쳐져
  // 문구와 색이 서로 다른 전략을 가리키는 꼴이 난다.
  const cyc = {
    recursive: s.recursive,
    maxCycles: s.recursive_max_cycles,
    cycleCount: s.cycle_count,
  }
  const note = recursiveCycleNote(cyc)
  if (!note) return null
  const done = recursiveCycleExhausted(cyc)
  return (
    <div className={`text-xxs mt-0.5 leading-relaxed ${done ? 'text-slate-400' : 'text-sky-300'}`}>
      {done ? '✓ ' : '↻ '}{note}
    </div>
  )
}

/**
 * 이미 저장된 전략의 **트레일링 스탑이 엔진에서 도는지** 목록에 한 줄로 알린다.
 *
 * ★등록 폼을 고친 뒤에도 이미 저장된 전략에는 그 말이 없었다★ 폼 경고(`caf7ee88`)는
 * 등록하는 순간에만 보인다. `arm=0` · `distance=-0.3` 로 이미 저장된 전략은 목록·
 * 상세 어디에도 트레일링 자체가 표시되지 않아(`grep -n "trailing" StrategyPanel` 0건)
 * 고객이 '켰다'고 믿는 익절 보호가 안 돈다는 사실을 볼 곳이 한 군데도 없었다.
 *
 * 매수상한·하락 트리거 경고와 **독립**이라 별도 줄로 낸다 — 그 둘은 매수 쪽 사실이고
 * 이건 청산 쪽 사실이라 서로를 대신하지 못한다.
 */
function TrailingGateBadge({ s }: { s: ScheduledStrategyDto }) {
  //: ★자동보유선을 켠 전략엔 한 글자도 적지 않는다 (2026-10-03 · 조각 ᵈʳᵛ-ᵗʳˡˢᵛᵈᵍᵃᵗᵉ ㈡)★
  //:   엔진이 그 가지 끝에서 `return` 으로 정규 매도 로직을 건너뛰므로
  //:   (`scheduled_strategy_engine.py:4684`) 트레일링 문이 한 번도 불리지 않는다 —
  //:   「발동하는 순간 곧바로 청산됨」 은 그 전략에 ★거짓★ 이고, 바로 아래
  //:   `AutoHoldBadge` 가 실제로 도는 로직을 이미 적고 있었다(두 줄이 서로
  //:   어긋났다). 판정은 ★한 벌★ 에 있다 — 서버 그물·PC 목록·폰 카드와 같은 잣대.
  const gate = {
    armPct: s.trailing_arm_pct,
    distancePct: s.trailing_distance_pct,
    autoHoldEnabled: s.auto_hold_enabled,
  }
  const short = trailingSavedGateShort(gate)
  if (!short) return null
  return (
    <div
      className="text-warn text-xxs mt-0.5 leading-relaxed"
      title={trailingSavedGateNote(gate) ?? undefined}
    >
      ⚠ {short}
    </div>
  )
}

/**
 * 이미 저장된 전략의 **목표·손절이 엔진에서 도는지** 목록에 한 줄로 알린다.
 *
 * ★등록 폼을 고친 뒤에도 이미 저장된 전략에는 그 말이 없었다★ 폼 경고(`a417ddc1`)는
 * 등록하는 순간에만 보인다. 목록은 `TP +{tp}% / SL -{sl}%` 를 그대로 찍어 0 으로
 * 저장된 전략을 **`SL -0%`** 로 보여주는데, '본전에서 끊는다' 로 읽히는 그 표기와
 * 달리 엔진은 그 조건을 아예 평가하지 않는다(`or 999`).
 *
 * ★숫자를 지우거나 고쳐 쓰지 않는다★ 저장된 값은 그대로 두고(§178) 무슨 일이
 * 벌어지는지를 아래에 한 줄 붙일 뿐이다.
 *
 * 보유선이 설정된 전략은 엔진이 손절선 **대신** 그 선으로 끊으므로 손절 0 이
 * 결함이 아니다 — 그때는 침묵한다(`exitSavedGateReasons`).
 * 트레일링 고지와 **독립**이다 — 그건 트레일링 쪽 사실이라 서로를 대신하지 못한다.
 *
 * ★자동보유선이 켜진 전략에는 ⟪목표⟫ 쪽을 말하지 않는다★ 엔진이 정규 익절 분기에
 * 한 번도 닿지 않아(`scheduled_strategy_engine.py:4820`) 「곧바로 익절 청산됩니다」
 * 가 거짓이고 「0보다 크게 다시 등록하세요」 도 거짓이다 — 실제로 도는 것은 바로
 * 아래 `AutoHoldBadge` 두 줄이 적는다. ★손절 쪽은 그대로 선다★ 그 가지 안의 급락
 * 안전장치가 같은 `stop_loss_pct` 를 쓴다(`:4815`).
 */
function ExitGateBadge({ s }: { s: ScheduledStrategyDto }) {
  const input = {
    takeProfitPct: s.take_profit_pct,
    stopLossPct: s.stop_loss_pct,
    holdLinePct: s.hold_line_pct,
    autoHoldEnabled: s.auto_hold_enabled,
  }
  const short = exitSavedGateShort(input)
  if (!short) return null
  return (
    <div
      className="text-warn text-xxs mt-0.5 leading-relaxed"
      title={exitSavedGateNote(input) ?? undefined}
    >
      ⚠ {short}
    </div>
  )
}

/**
 * ★이 예약은 조건이 도달해도 주문이 한 건도 안 나간다★ (BACKLOG ㋐-3′ᵃ¹ᵖ¹ˢ¹ᵈ²)
 * 직전 조각들은 죽은 계좌로 **새로 등록하는 것**만 막았다. 그 게이트 이전에 걸어 둔
 * 줄은 그대로 남아 「진행 중」으로만 그려진다 — 사유는 🔍 를 눌러야 보이고
 * 「일시적 연결 실패」처럼 읽힌다. 목록을 훑는 눈에도 사실이 걸리게 한다(§178).
 * 판정은 탭줄 ⛔ · 첫 화면 배너와 **같은 한 벌**(`deadInstanceNotice`).
 * 어느 계좌인지 모르면 아무 말도 안 한다 — `scheduledRowDead.ts` 참조.
 */
/**
 * 「거래소 …」 한 줄 + **바꾸기**.
 *
 * ★왜 바꾸게 하나★ 이 값은 엔진이 **몇 시까지 주문을 받는지**를 가른다
 * (krx 09:00~15:30 · nxt/auto 08:00~20:00). 등록 폼이 이 필드를 보내기 시작한 것은
 * 최근이라(`1fabd0f73`) **그 전에 만든 전략은 전부 `auto`** 다 — 상태바가 15:30 부터
 * 「장 마감」이라 적는 동안에도 20:00 까지 주문을 낸다. 그런데 백엔드에 수정 경로가
 * 없어서, 그것을 정규장으로 좁히려면 고객은 **살아 있는 전략을 취소하고 처음부터
 * 다시 등록**하는 수밖에 없었다(BACKLOG ㋐-2ᵃ¹ᵃᵛ³ᵃ¹ᵃ²).
 *
 * ★바뀌는 것은 접수 시간대 하나뿐이다★ 종목·수량·진입·익절·손절·만기는 그대로다.
 * 실주문 경로도 아니다 — 어댑터는 `venue` 를 받지도 않는다. 그래서 확인 대화상자를
 * 띄우지 않는다(취소와 달리 되돌릴 수 있다).
 * ★모르면 안 그린다(§178)★ 국내주식이 아니거나 서버가 값을 안 주면 줄 자체가 없고,
 * 표에 없는 값이면 이름만 적고 **바꾸기 칸은 안 준다**(`scheduledVenueEditChoices`).
 */
function VenueRow({ s, busy, onPick, venueRows }: {
  s: ScheduledStrategyDto
  busy: boolean
  /** `GET /api/venues` 의 `venues[]`. 아직 못 받았으면 `null` — 그 회는 0픽셀이다. */
  venueRows: ScheduledVenueHoursRow[] | null
  /** ★회원 판정은 여기서 안 한다★ 칸은 언제나 세 개고, 위험한 쪽을 고른 회에만
   *  `onPickVenue` 가 누르기 전에 묻는다(`scheduledRowNxtNote` 한 벌). */
  onPick: (id: number, venue: ScheduledVenueId) => void
}) {
  const v = scheduledVenueText(s.asset_class, s.venue)
  if (!v) return null
  // ★`nxt` 칸은 등록 폼과 **같은 잣대**로 선다 — 언제나 세 칸이다★ 회원 목록으로
  //   칸을 숨기면 목록에 안 뜨는 회원 고객까지 막는다(`scheduledVenueFormChoices`
  //   docstring ⓐⓑⓒ). 위험한 쪽으로 바꿀 때는 `onPickVenue` 가 누르기 전에 묻는다.
  const choices = scheduledVenueEditChoices(s.asset_class, s.venue)
  const cur = ((s.venue ?? '').trim() || 'auto') as ScheduledVenueId
  /* ★그 날만 시간표가 다른 날, 위 줄은 ⟪평소 표⟫ 라 거짓이다★
     (2026-10-09 · BACKLOG `ᵈʳᵛ-ʰʳˢᵗᵈʸ` ㊀ᵇ · 폰 몫은 `7dee4a831`)
     수능일(2026-11-19) KRX 는 10:00~16:30 · NXT·SOR 는 10:00~20:00 이다(NXT 는
     프리마켓을 안 열어 08:00~10:00 두 시간이 없다). 그 날 위 줄만 읽은 고객은
     ⑴ 08:00 에 접수될 것으로 기다리고 ⑵ KRX 전략이라면 15:30 에 끝난 줄 알고
     **실제로 열려 있는 한 시간**을 안 쓴다.
     ★문장·판정은 한 벌이다★ `scheduledVenueTodayNote` → `venueHoursTodayView`
     (폰과 한 글자도 다르지 않다) — 화면이 말을 짓지 않는다.
     ★평소와 같은 날·아직 못 받은 회는 0픽셀이다(§178)★ */
  const todayNote = scheduledVenueTodayNote(s.asset_class, s.venue, venueRows)
  return (
    <div className="text-slate-500 mt-0.5 flex items-center gap-1 flex-wrap">
      <span>거래소 {scheduledVenueLine(v)}</span>
      {todayNote && (
        <span className="text-warn font-semibold w-full">{todayNote}</span>
      )}
      {choices && (
        <select
          value={cur}
          disabled={busy}
          onChange={(e) => {
            const next = e.target.value as ScheduledVenueId
            if (next !== cur) onPick(s.id, next)
          }}
          title="이 전략이 주문을 내는 시간대를 바꿉니다. 종목·수량·익절·손절은 바뀌지 않습니다."
          className="bg-panel border border-slate-700 rounded px-1 py-0 text-xxs text-slate-300 disabled:opacity-50"
        >
          {choices.map((c) => (
            <option key={c} value={c}>{scheduledVenueEditLabel(c)}</option>
          ))}
        </select>
      )}
      {busy && <span className="text-xxs">바꾸는 중…</span>}
    </div>
  )
}

function DeadRowNote({ s, instances }: { s: ScheduledStrategyDto; instances: TradingInstance[] }) {
  const dead = scheduledRowDeadNotice(s.instance_id, instances)
  if (!dead) return null
  return (
    <div className="text-loss text-xxs mt-0.5 leading-relaxed font-bold">
      {dead.mark} {dead.text}
    </div>
  )
}

/**
 * 「🔍 점검 진단」 한 줄 — 엔진이 마지막 평가에서 적어 둔 사유 + 그 문장이 마지막으로
 * 바뀐 KST 시각 + 엔진이 지금 살아 있는가.
 *
 * ★「진행 중」 목록에는 이 줄이 0곳이었다(2026-09-27 · 조각 ᵈʳᵛ-ᶜʰᵏʷᵃᵗᶜʰ⑵)★
 * 같은 파일 안에서 이 줄을 그리던 자리는 `paused_items.map` **안** 한 곳뿐이라,
 * 감시중(`pending_entry`)·보유중(`entered`)·분할 진행중(`entering`·`exiting`)
 * 전략을 이 패널로 보는 고객은 「조건 충족 대기」·「휴장 — 10/02(목) 09:00 부터
 * 이어집니다」 를 볼 자리가 없었다. 폰(`scheduled.tsx:1447`)과 PC '전략' 탭
 * (`StrategyRunList:788`)은 이미 그린다 — 같은 계정을 어느 화면으로 보느냐로
 * 갈려 있었다.
 *
 * ★새 문장을 0줄 짓는다(§178)★ 화면은 엔진이 적은 문장을 그대로 그린다. 시각·생존
 * 토막도 종전 한 벌(`kstTimeLabel`·`enginePulseText`)이다. 두 목록이 다시 갈리지
 * 못하게 **몸을 하나로** 뒀다 — 종전 일시정지 목록의 그 블록이 이 컴포넌트다.
 */
function CheckNoteRow({ s }: { s: ScheduledStrategyDto }) {
  if (!s.last_check_note) return null
  /* ★시각은 KST 로 못 박는다(2026-09-24)★ 이 값은 컬럼이 naive `TIMESTAMP` 라 offset
     없이 올 수 있어(`db/runtime_migrations.py`) JS 가 UTC 를 로컬로 읽으면 KST PC 에서도
     9시간 이르게 찍힌다 — 멀쩡히 도는 엔진이 9시간째 멈춘 것처럼 보인다(§178).
     못 읽으면 괄호째 그리지 않는다 — 종전엔 `Invalid Date` 가 찍혔다.
     ★「점검한 때」가 아니다★ 백엔드는 글자까지 같은 문장을 최대 5분 다시 쓰지 않는다
     (`throttle_sec=300`). 「점검」이라 적으면 장외에 엔진이 5분째 멈춘 것처럼 보인다. */
  const at = kstTimeLabel(s.last_check_at)
  /* ★엔진 생존★ 위 시각은 throttle 때문에 장외에 최대 5분 뒤처진다. 그것만 보면 멀쩡히
     도는 엔진을 죽은 줄 알고 전략을 껐다 켠다(§178). 이 값은 루프가 돌 때마다 갱신되므로
     「지금 살아 있는가」에 답한다. 값이 없으면 아무 말도 하지 않는다. */
  const pulse = enginePulseText(s.engine_poll_age_sec)
  return (
    <div className="text-slate-500 mt-1">
      🔍 {s.last_check_note}
      {at && <span className="ml-1 opacity-70">({at}부터 같은 상태)</span>}
      {pulse && (
        <span className={`ml-1 ${pulse.stale ? 'text-warn' : 'opacity-70'}`}>· {pulse.text}</span>
      )}
    </div>
  )
}

/**
 * 이미 돌고 있는 이 전략이 **15:30 이후에도 주문을 내는 설정**인데, 그 계좌의
 * 증권사가 넥스트레이드 회원 목록에 없으면 그 사실을 카드에 적는다.
 * 판정은 `scheduledRowNxtNote` 한 벌 — 등록 폼(`StrategyForm`)과 같은 것이다.
 *
 * ★붙을 수 없는 계좌에는 겹쳐 적지 않는다★ 어댑터가 0건인 계좌(⛔ 줄)는 조건이
 * 도달해도 주문이 **한 건도** 안 나간다 — 거절도, 3연속 정지도 없다. 그 위에
 * 「15:30 이후 거절될 수 있습니다」 를 겹치면 틀린 말이 된다(§178).
 *
 * ★회원 목록 조회 «실패» 갈래도 이제 여기서 말한다 — 다만 **한 번만** 선다
 * (2026-09-26 · BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹ ⑴ᵛ)★ 형제 넷(`StrategyForm`·
 * `RegisterConfirmModal`·`ImageProposeModal`·`AIRecommendations`)은 **확인 화면
 * 한 칸**이라 그냥 넘기면 됐지만, 이 줄은 그려지는 자리가 둘(`active_items`·
 * `paused_items` — 「종료」 목록에는 0곳이고 그게 옳다: 주문이 안 나간다)이고
 * **둘 다 전략 한 줄마다** 그린다. 실패 갈래의 글자는 증권사 이름만 다르므로
 * 그대로 넘기면 같은 붉은 상자가 N개 선다. 그래서 어느 줄에 세울지를
 * `scheduledRowNxtFailureRowIds` 한 벌이 고르고(같은 문장은 첫 줄에만 ·
 * 증권사가 여럿이면 증권사마다 한 번), 이 컴포넌트는 그 답만 받는다.
 */
function NxtRowNote({ s, instances, members, membersFailed }: {
  s: ScheduledStrategyDto
  instances: TradingInstance[]
  members: string[] | null
  /** 이 줄이 실패 고지를 **세울 줄로 뽑혔는가**. 뽑히지 않았으면 종전 그대로다. */
  membersFailed?: boolean
}) {
  if (scheduledRowDeadNotice(s.instance_id, instances)) return null
  const note = scheduledRowNxtNote({
    assetClass: s.asset_class,
    venue: s.venue,
    instanceId: s.instance_id,
    instances,
    members,
    membersFailed,
  })
  if (!note) return null
  return note.tone === 'warn' ? (
    <div className="text-loss text-xxs mt-0.5 leading-relaxed">⚠ {note.text}</div>
  ) : (
    <div className="text-slate-500 text-xxs mt-0.5 leading-relaxed">{note.text}</div>
  )
}

export default function ScheduledStrategyPanel() {
  const instances = useAppStore((s) => s.instances)
  // 계좌 목록을 «읽다 실패» 했을 때의 사유. `instances: []` 하나로는 「아직 안
  // 읽었다」와 「못 읽었다」가 구분되지 않는다(2026-09-17 · BACKLOG ˢʳˢ-c¹).
  const instancesLoadError = useAppStore((s) => s.instancesLoadError)
  const activeId = useAppStore((s) => s.activeInstanceId)
  const active = instances.find((i) => i.id === activeId)
  const ac = active ? (active.assetClass ?? brokerAssetClass(active.brokerType)) : 'stock'
  /**
   * ★이 계좌로는 예약이 «등록만» 되고 주문은 한 건도 안 나간다 (2026-09-10 · BACKLOG ㋐-3′ᵃ¹ᵖ¹ˢ¹)★
   * 이 폼은 계좌 칸이 따로 없고 **활성 인스턴스**(탭줄에서 고른 것)로 그냥 등록한다.
   * 탭줄은 붙을 수 없는 증권사 계좌에 ⛔ 만 달고 **고르는 것은 막지 않으므로**
   * (`InstanceTabBar` — 막으면 제 계좌를 못 본다), 그 계좌가 활성인 채로 이 폼이 열린다.
   *
   * 백엔드까지 따라갔다 — 예약매매는 인스턴스 런타임이 아니라 **별개의 루프**
   * (`run_scheduled_strategy_loop`)로 돌고, 조건이 도달하면 그때
   * `UnifiedRegistry.get_adapter_async(broker_type=inst.broker_type, ...)` 로 어댑터를
   * 새로 집는다(`scheduled_strategy_engine.py:2844`). IBKR·Schwab·TD·유안타·KB·NXT 는
   * 그 표에 어댑터가 **0건**이라 `broker is None` 으로 떨어지고, 엔진은 정직하게
   * `_record_check("증권사/거래소 연결이 없어 점검할 수 없습니다.")` 만 남기고 돌아간다
   * (`:2859`). 즉 등록은 200 으로 되고 화면은 「예약 매매 등록 완료」라 말하는데,
   * **조건이 도달해도 주문이 한 건도 안 나간다** — 폼이 가장 크게 거짓말하는 자리다(§178).
   *
   * ★판정을 두 벌로 만들지 않는다★ 탭줄 ⛔ · 첫 화면 배너 · 좌상단 패널과 **같은 한 벌**
   * (`deadInstanceNotice` → `brokerSupport`). 백엔드에 어댑터가 생겨 그 목록에서
   * 빠지면 이 폼도 같이 열린다. 모르는 broker_type 은 막지 않는다(§178).
   * (폰 쪽 같은 자리: `alpha-mobile/app/scheduled-new.tsx` — 조각 `a39deadfa`)
   */
  const deadActive = deadInstanceNotice(active)
  // 환경설정 '종목당 매수금액 제한'(원, 빈값=무제한) — 목록 상한초과 경고에 쓴다.
  const perStockBuyLimit = useEnvSettingsStore((st) => st.settings.perStockBuyLimit)
  const buyCapAmount = Number(perStockBuyLimit) || 0

  // 폼 상태
  const [showForm, setShowForm] = useState(false)
  const [symbol, setSymbol] = useState('')
  const [symbolName, setSymbolName] = useState('')
  const [entryType, setEntryType] = useState<EntryType>('price_below')
  const [entryValue, setEntryValue] = useState('')
  // 조건을 바꾸면 **직전 조건의 값이 그대로 남는다** — RSI 30 을 넣었다가
  // '가격이하'로 바꾸면 진입가 30 원이 된다. 값을 쓰지 않는 조건으로 가면 비우고,
  // 값을 쓰는 조건으로 가면 그 조건의 기본값을 넣어 준다(빈칸일 때만).
  const pickEntryType = (t: EntryType) => {
    const spec = scheduledEntrySpec(t)
    setEntryType(t)
    if (!spec?.needsValue) { setEntryValue(''); return }
    // 같은 종류(둘 다 가격)면 값을 살린다 — 가격이하↔가격이상 전환은 흔하다.
    //: 「이 값이 가격인가」 판정은 한 벌이다(`scheduledEntryValueIsPrice`) — 계좌를
    //: 바꿀 때 그 값을 비울지 정하는 `scheduledAssetSwitchPlan` 도 같은 것을 본다.
    if (scheduledEntryValueIsPrice(t) && scheduledEntryValueIsPrice(entryType)) return
    setEntryValue(spec.valueDefault ?? '')
  }
  // 고른 계좌가 «주문이 전송되지 않는» 자산군인지 — 등록하기 **전에** 말한다.
  // ★2026-09-24 실측(BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹ ⑴)★ `createScheduled` 를 부르는 PC 다섯 곳 중
  //   이 패널만 이 사실을 한 글자도 안 말했다(`liveOrderBlockedNotice` import 0건).
  //   그런데 이 폼은 국내 선물·옵션을 **일부러 받는다** — `scheduledFormSizeValue` 가
  //   기본 사이즈를 1계약으로 잡고(승수로 명목가치 큼 · 리스크 주의)
  //   `CHECKABLE_ASSET_CLASSES` 에도 두 자산군이 들어 있다.
  //   고객이 그 사실을 처음 보는 것은 등록을 끝낸 뒤 목록 행의 `live_order_notice` 였다.
  // ★같은 값 한 벌로 판정한다★ 등록에 실어 보내는 `asset_class: ac` 와 같은 값이라
  //   화면이 말한 것과 서버로 가는 것이 갈리지 않는다.
  // ★막지 않는다★ 등록도 조건 감시·기록도 실제로 되는 일이다(§178 — 넓혀 말하지 않는다).
  const liveOrderBlocked = scheduledFormLiveOrderBlockedNotice(ac)
  /**
   * ‹사이즈› 칸의 **프리필 숫자**와 ‹사이즈 기준› **기본 단위** — 둘 다
   * `lib/scheduledAssetSwitch` 한 벌에서 본다(2026-10-02 · BACKLOG `ᵈʳᵛ-ˢᶜʰᶜʳʸᵖᵏʳʷ`).
   *
   * ★왜 옮겼나★ 종전에는 여기 삼항 두 줄(`ac === 'stock' ? … : 'usdt'`)이 단위를 정하고
   *   아래 버튼 줄은 `isKrwQuoted`(=`stock|crypto|국내파생`)로 **따로** 정해서,
   *   원화마켓 코인 계좌에서 ★기본 단위(`usdt`)가 화면에 없는 버튼★ 이었다 — 어느 버튼도
   *   켜지지 않고, 뱃지만 「USDT」 라 말하고, 그 상태로 등록하면 프리필 `50` 이 **50원**
   *   주문이 된다(코인 최소 주문금액 5,000원 미달). 표가 둘이라 생긴 일이라 **한 벌로**
   *   모았다 — 버튼 줄도 같은 한 벌(`scheduledFormSizeChoices`)에서 그린다.
   */
  const [entrySize, setEntrySize] = useState(scheduledFormSizeValue(ac))
  const [sizeType, setSizeType] = useState<SizeType>(scheduledFormSizeType(ac))
  const [tp, setTp] = useState('2.0')
  const [sl, setSl] = useState('1.5')
  const [useTrail, setUseTrail] = useState(false)
  const [trailArm, setTrailArm] = useState('0.5')
  const [trailDist, setTrailDist] = useState('0.3')
  const [expireDays, setExpireDays] = useState('5')
  // 법적 동의는 매일 1회 DailyLaunchModal 로 일원화 — 폼 내 개별 사전동의 체크/서명 제거.
  const [submitting, setSubmitting] = useState(false)

  // 등록 전 종목 대조 — 예전에는 [등록]을 눌러야 400 을 봤다. 종목칸에서 바로 알려준다.
  const [symCheck, setSymCheck] = useState<ScheduledSymbolCheckDto | null>(null)
  const [symChecking, setSymChecking] = useState(false)
  /* 대조 조회 자체가 실패했을 때의 사유. `null` 이면 실패한 적이 없다.
     ★'모른다' 를 화면에서 지우지 않기 위한 칸이다★ 종전에는 `symCheck=null` 로만
     돌아가 결과 줄이 통째로 사라져, 아직 안 물어본 것과 구분되지 않았다. */
  const [symCheckFail, setSymCheckFail] = useState<string | null>(null)

  // 등록 전 30일 미리보기 — 여태 PC 고객은 **등록해 봐야** 이 조건이 걸리는지 알았다.
  const [preview, setPreview] = useState<ScheduledPreviewDto | null>(null)
  const [previewing, setPreviewing] = useState(false)
  const [previewMsg, setPreviewMsg] = useState('')  // 못 보여주는 이유(실패·미지원)
  const [previewCond, setPreviewCond] = useState('')  // 호출 시점의 진입 조건(결과 제목용)
  // 호출 시점의 목표·손절이 **미리보기 엔진과 실엔진에서 다르게 도는 값**이었는지.
  // 제목(`previewCond`)과 같은 이유로 스냅샷이다 — 결과가 남아 있는 동안 칸을
  // 고쳐도, 이 결과가 실제로 쓴 값에 대한 말이어야 한다.
  const [previewExitNote, setPreviewExitNote] = useState<string | null>(null)

  // 목록 — 로컬 캐시(직전 서버 응답 미러)를 초기값으로 즉시 표시 → 오프라인/재실행에도 바로 보임
  const cachedItems = useScheduledCacheStore((s) => s.items)
  const cacheUpdatedAt = useScheduledCacheStore((s) => s.updatedAt)
  const setCacheItems = useScheduledCacheStore((s) => s.setItems)
  const [items, setItems] = useState<ScheduledStrategyDto[]>(cachedItems)
  // ★조회 실패 사유★ 종전에는 `catch {}` 가 예외를 통째로 버렸다. 캐시가 있는
  // 고객에게는 그것으로 충분했지만(직전 목록을 그대로 두는 게 맞다), **한 번도
  // 동기화된 적이 없는 고객**에게는 아래 빈상태가 「진행 중인 전략 없음」이라고
  // 단정했다 — 서버에 못 닿았는데 «없다» 고 말한 것이다(§178).
  const [loadFail, setLoadFail] = useState<InfoFailNote | null>(null)

  /* ★실패한 조회를 다시 낼 «때»★ 이 패널이 이미 도는 주기 조회에 얹는다 — 아래
     `nxtMembers` 효과가 이 칸을 deps 로 보고, `shouldRereadAfterFail` 이 «지금 물을
     때인가» 를 판정한다. 성공해 둔 값이 있으면 이 칸이 올라도 조회는 안 나간다. */
  const [rereadTick, setRereadTick] = useState(0)

  /* ★누적 성과(조각 `ᵈʳᵛ-ᵖᶜˢᶜʰᵖᵉʳᶠ`)★ 폰이 2026-09 부터 그리던 것을 PC 는 호출조차
     0건이었다. 목록 조회와 **같은 주기**(아래 `load`)에 얹어 질의 수를 안 늘린다 —
     한 번 더 도는 폴링을 만들지 않는다(저사양 PC). 갈래 판정은 폰 한 벌
     (`scheduledPerfView`)이고, 못 받은 회에 들고 있던 성과를 버리지 않는다. */
  const [perf, setPerf] = useState<ScheduledPerformance | null>(null)
  const [perfAttempted, setPerfAttempted] = useState(false)
  const [perfFetched, setPerfFetched] = useState(false)
  const [perfError, setPerfError] = useState('')

  const load = async () => {
    setRereadTick((n) => n + 1)
    // ★성과는 목록과 따로 성공/실패한다★ 한쪽이 넘어져도 다른 쪽을 지우지 않는다.
    scheduledPerformance()
      .then((p) => {
        if (p) setPerf(p)
        setPerfFetched(true)
        setPerfError('')
      })
      .catch((e) => {
        setPerfFetched(false)
        // ★사유를 버리지 않는다★ 머리말은 `scheduledPerfView` 가 붙이므로 여기서는
        // 서버가 말한 사유만 넘긴다(폰 `scheduled.tsx:272` 와 같은 꼴). 서버가
        // 아무 말도 안 한 회에는 그렇게 적는다 — 지어내지 않는다(§178).
        setPerfError(apiErrorText(e, PERF_REASON_UNKNOWN))
      })
      .finally(() => setPerfAttempted(true))
    try {
      const data = await listScheduled()
      const next = data || []
      setItems(next)
      // 서버 동기화 성공 → 캐시를 최신값으로 갱신(실데이터만 저장)
      setCacheItems(next)
      setLoadFail(null)
    } catch (e) {
      // 서버 미응답(오프라인 등) — 화면에는 캐시된 직전 목록을 그대로 유지하되,
      // 사유는 버리지 않는다. 어느 갈래인지에 따라 고객이 할 일이 다르다
      // (401 은 다시 로그인, 404 는 서버 업데이트 대기, 500 은 다시 시도).
      setLoadFail(infoFailNote(SCHEDULED_LIST_ROUTE, e))
    }
  }

  useEffect(() => {
    load()
    // 저사양 PC 대응 — 창이 가려진 동안에는 폴링을 멈춘다
    return setVisibleInterval(load, 15000)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /**
   * ★이미 돌고 있는 전략도 대조한다 (BACKLOG ㋐-2ᵃ¹ᵃᵛ³ᵃ¹ᵇ²ᵃ)★
   * 등록 폼의 경고(`b29b4f1cf`)는 **새로 만드는 것만** 잡는다. 그 경고가 붙기 전에
   * 등록해 둔 국내주식 전략은 지금도 `auto` 로 20:00 까지 주문을 내고 있고, 그
   * 계좌의 증권사가 넥스트레이드 회원이 아니면 15:30 이후 거절이 쌓여 3연속이면
   * 전략이 영구 정지된다. 목록 카드가 그 사실을 말하게 한다.
   *
   * ★국내주식 전략이 하나라도 있을 때만 묻는다★ 저사양 PC — 코인만 쓰는 고객의
   * 화면에는 이 조회가 한 번도 나가지 않는다. 한 번 받으면 다시 묻지 않는다.
   * ★실패는 «아직 오는 중» 과 갈라 둔다 (BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹ ⑴ᵛ · 2026-09-24)★
   * `nxtMembers === null` 하나가 「아직 오는 중」과 「받기 실패」를 겹쳐 쥐고 있었고,
   * 조회 재시도가 없어 **한 번 실패하면 이 패널을 떠날 때까지** 대조가 한 글자도
   * 안 섰다. ★그 재시도는 붙였다(2026-09-26)★ 아래 효과가 `lib/rereadAfterFail`
   * 로 판정해 실패한 동안 1분에 한 번 다시 묻는다. 실패한 사실만 따로 들어 등록 폼이
   * 「확인하지 못했습니다」까지 말한다 — 회원인지 아닌지는 단정하지 않는다(§178).
   */
  const [nxtMembers, setNxtMembers] = useState<string[] | null>(null)
  /* 그 조회가 **실패로 끝났는가.** 형제 넷(`StrategyForm`·`RegisterConfirmModal`·
     `ImageProposeModal`·`AIRecommendations`)과 같은 칸이다. */
  const [nxtMembersFailed, setNxtMembersFailed] = useState(false)
  /* ★같은 한 번의 조회에서 ⟪거래소 줄⟫ 도 함께 꺼낸다 — 새 라우트 0개★
     `GET /api/venues` 응답에는 회원 증권사 목록과 `venues[]` 가 같이 온다. PC 는
     종전에 `venues[]` 를 **버렸다** — 그 안에 그 날만 다른 시간표(`hours_today`)가
     있고, 그것이 없으면 「거래소 … 평일 08:00~20:00 접수」 줄이 특례일(수능 등)에
     거짓이 된다(`lib/scheduledVenue.scheduledVenueTodayNote` 머리말).
     ★손에 든 줄은 안 비운다★ 위 회원 목록과 같은 잣대다 — 뒤 회차가 실패해도
     성공해 둔 값으로 계속 적는다(배열이 아닌 응답에는 손대지 않는다). */
  const [venueRows, setVenueRows] = useState<ScheduledVenueHoursRow[] | null>(null)
  /* 이 전략이 **몇 시까지 주문을 낼지**. 기본값은 여태 이 폼이 보내던 것과 같은
     `auto` 다 — 폼이 이 필드를 안 보내면 백엔드가 넣던 값과 한 글자도 다르지 않다. */
  const [venue, setVenue] = useState<ScheduledVenueFormChoice>(SCHEDULED_VENUE_DEFAULT)
  const hasStockRow = items.some((s) => s.asset_class === 'stock')
  /* ★등록 폼을 국내주식 계좌로 연 동안에도 묻는다★ 여태 이 조회는 「이미 돌고
     있는 국내주식 전략이 있을 때」만 나갔다. 그래서 첫 국내주식 전략을 만드는
     고객(=`items` 에 stock 이 0건)에게는 아래 대조가 한 글자도 안 그려졌다.
     저사양 PC 를 위해 조건은 그대로 좁게 둔다 — 코인만 쓰는 고객에게는 폼을 열어도
     나가지 않고, 한 번 받으면 다시 묻지 않는다. */
  const wantNxtMembers = hasStockRow || (showForm && ac === 'stock')
  /* 마지막으로 이 조회를 **시작한** 시각(ms). `0` 은 「아직 한 번도 안 읽음」이다. */
  const [nxtMembersAt, setNxtMembersAt] = useState(0)
  useEffect(() => {
    /* ★실패한 회에는 다시 나간다 (BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽ᶠᵒᶜ⁾ 의 남은 조각 · 2026-09-26)★
       종전 가드는 `nxtMembers !== null` 하나였다 — 실패하면 값이 `null` 에 머물고
       deps 도 그 `null` 뿐이라 **이 패널을 떠날 때까지** 다시 나갈 길이 0곳이었다.
       판정은 `lib/rereadAfterFail` 한 벌이 쥔다(폰 `lib/focusReread` 의 PC 짝).
       ★호출이 늘지 않는다★ 한 번 받으면(`have`) 안 묻고, 국내주식이 0건이면
       (`need`) 안 묻는다. 실패한 동안에만 1분에 한 번이다. */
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
  }, [wantNxtMembers, nxtMembers, nxtMembersAt, rereadTick])

  /* 고르게 해 줄 접수 시간대 세 칸은 **회원 여부와 무관하게 언제나** 선다
     (`scheduledVenueFormChoices` docstring ⓐⓑⓒ — 회원 목록은 백엔드가 «정보용»
     이라 적어 둔 것이라, 그것으로 칸을 숨기면 목록에 안 뜨는 회원 고객과 조회가
     한 번 실패한 고객까지 막는다). 위험은 막는 대신 **칸 아래 `nxtVenueNote` 경고**
     로 말한다.
     등록 폼(`StrategyForm`)과 **같은 두 함수**를 쓴다. `venuePick` 은 «화면에 서 있는
     값» 이다 — 표에 없는 값이 state 에 남아 화면에 없는 값이 등록되는 일을 막는다. */
  const venueChoices = scheduledVenueFormChoices()
  const venuePick = scheduledVenueFormValue(venue, venueChoices)

  /**
   * ★활성 계좌를 바꾸면 «뜻이 달라진 칸» 도 비운다 (2026-10-02)★
   *
   * 종전에는 이 효과가 ‹사이즈 기준› 셀렉트 **하나만** 되돌리고 ‹종목 코드›
   * ·‹종목명›·‹진입 가격›·‹사이즈› 네 칸의 값은 그대로 남겼다. 이 폼은 계좌 칸이
   * 없어 **폼을 열어 둔 채** 탭줄에서 계좌가 바뀌므로, 국내주식 계좌에서 적어 둔
   * 「005930 / 70000 / 100000」 이 해외주식 계좌의 「$70,000 / $100,000」 으로
   * 조용히 넘어갔다. ★‹사이즈› 는 비어 있지도 않다★ — 이 폼이 `100000` 을 미리
   * 채워 주므로 **아무것도 안 친 고객**에게도 일어났다.
   * 무엇을 비울지·무슨 말을 할지는 순수함수가 정한다(`lib/scheduledAssetSwitch` —
   * 웹훅 폼 `lib/webhookAssetSwitch` 와 같은 근거·같은 문장).
   *
   * ★첫 렌더에는 아무것도 비우지 않는다★ `prevAc` 가 아직 없으면 «바뀐 것» 이
   * 아니다 — 폼을 처음 그리면서 프리필을 날려 버리지 않게 한다.
   */
  const prevAcRef = useRef<string | null>(null)
  const [switchNotice, setSwitchNotice] = useState<string | null>(null)
  useEffect(() => {
    const prev = prevAcRef.current
    prevAcRef.current = ac
    // ‹사이즈 기준› 기본값 재설정 — 종전 규칙 그대로, 다만 표는 한 벌에서 본다.
    setSizeType(scheduledFormSizeType(ac))
    if (prev === null || prev === ac) return
    const plan = scheduledAssetSwitchPlan(prev, ac, entryType, {
      symbol, symbolName, entryValue, entrySize,
    })
    if (plan.clearSymbol) setSymbol('')
    if (plan.clearSymbolName) setSymbolName('')
    if (plan.clearEntryValue) setEntryValue('')
    if (plan.clearEntrySize) setEntrySize('')
    // 비울 것이 0개인 회에는 `null` 이라 종전 안내도 함께 사라진다.
    setSwitchNotice(plan.notice)
    // ★`ac` 가 바뀐 회에만 돈다★ 폼 값들을 의존성에 넣으면 고객이 타자하는 동안
    //   매 글자마다 돌아 제 값을 지운다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ac])

  // 종목을 입력하는 동안 대조한다 — 타이핑 중 매 글자마다 묻지 않도록 0.5초 뒤에.
  // 폼이 닫혀 있으면 아예 묻지 않는다(저사양 PC — 안 보이는 것에 네트워크를 쓰지 않는다).
  useEffect(() => {
    const raw = symbol.trim()
    if (!showForm || raw.length < 2 || !CHECKABLE_ASSET_CLASSES.includes(ac)) {
      setSymCheck(null); setSymCheckFail(null); setSymChecking(false); return
    }
    let alive = true
    setSymChecking(true)
    const t = setTimeout(async () => {
      try {
        const r = await checkScheduledSymbol(ac, raw)
        if (alive) { setSymCheck(r); setSymCheckFail(null) }
      } catch (e) {
        // 대조 조회 자체가 실패(오프라인 등) — **아무것도 단정하지 않는다.**
        // 통과했다고 말하면 거짓이고, 막으면 서버 장애가 곧 등록 장애가 된다.
        // ★다만 아무 말도 안 하면 '안 물어본 것' 과 같은 화면이 된다★ 모른다는
        // 사실과 받은 사유는 남긴다 — 버리지 않는다(§178).
        if (alive) { setSymCheck(null); setSymCheckFail(scheduledSymbolCheckFailNote(e)) }
      } finally {
        if (alive) setSymChecking(false)
      }
    }, 500)
    return () => { alive = false; clearTimeout(t) }
  }, [symbol, ac, showForm])

  /**
   * 사이즈 단위 표기 — us_stock(해외주식)은 USD($) 로 표기 (백엔드 필드값은 'usdt' 그대로).
   *
   * ★표를 `lib/scheduledSizeUnitSwitch` 한 벌로 옮겼다(2026-10-03 · 조각 ᵈʳᵛ-ˢᶜʰˢᶻᵘⁿˢʷ)★
   * 아래 ‹사이즈 기준› 버튼을 누르는 회에 「뜻이 달라졌나」 를 재는 판정이 ★고객이 방금
   * 누른 버튼에 쓰인 그 글자★ 로 말해야 한다 — 표가 여기 있으면 그 판정이 웹훅 쪽
   * 글자(「원 (KRW)」·「주/계약」)로 갈려, 화면에 켜진 버튼과 ↺ 줄이 어긋난다.
   */
  const sizeUnit = scheduledSizeUnitLabel(sizeType, ac)

  /**
   * ★이 계좌에서 영영 안 도는 지표 조건인가 — 누르기 전에 말한다★
   * (2026-10-09 · 조각 `ᵈʳᵛ-ⁱⁿᵈᵏʳᵈʳᵛ`)
   *
   * 아래 진입 조건 버튼 넷(RSI≤·MACD골든·MA골든·볼린저하단)은 자산군을 보지 않고
   * 그려지므로 국내 선물·옵션 계좌에서도 눌렸다. 서버는 그 조합을 **400** 으로
   * 거절한다(`scheduled_indicator_no_candles_reason`) — 그 말을 듣는 자리가
   * 종전에는 ★[등록] 뒤 붉은 토스트 하나★ 였다. 판정·문장은 서버와 같은 한 벌이다.
   */
  const indicatorBlockNote = scheduledIndicatorAssetBlockNote(ac, entryType)

  /**
   * ★이 계좌에서는 [🔍 30일 미리보기] 가 영영 숫자를 못 낸다 — 누르기 전에 말한다★
   * (2026-10-09 · 조각 `ᵈʳᵛ-ⁱⁿᵈᵏʳᵖʳᵛ`)
   *
   * 국내 선물·옵션은 과거 일봉을 받아올 곳이 없어 서버 `/preview` 가 **진입 조건과
   * 무관하게** 숫자 없이 사유만 돌려준다(`preview_scheduled` →
   * `_kr_derivative_block_reason` · `scheduled_strategy.py:693`).
   * 그런데 이 자리는 ⑴ 누르기 전 ★0글자★ 였고 ⑵ 누르면 내부 자산군 토큰
   * (`kr_futures 자산군은 …`)을 고객에게 그대로 보여 줬다. 형제 폼
   * (`StrategyForm` 의 「📊 과거 성과 미리보기」)은 2026-08-28 부터 ★같은 한 벌★ 로
   * 누르기 전에 말한다 — 그 한 벌을 그대로 부른다(서버·폰과 한 글자도 같고
   * `alpha-backend/tests/test_kr_derivative_note_parity.py` 가 셋을 대조한다).
   */
  const previewBlockNote = backtestPreviewBlockNote(ac)

  /**
   * ‹사이즈 기준› 을 **고객이 손으로** 바꾸는 길 — ★숫자의 뜻이 바뀌면 비우고 말한다★
   *
   * 종전에는 `setSizeType(t)` 한 줄이라 ‹사이즈› 숫자가 그대로 남았다. 이 폼은 그 칸을
   * ★미리 채워 주므로★(국내주식 `100000`) 아무것도 타자하지 않은 고객이 ‹잔고 %› 를
   * 한 번 누르면 ★「잔고의 100,000%」★ 가 된 채 서버로 갔다(근거는
   * `lib/scheduledSizeUnitSwitch` 머리주석).
   *
   * ★참인 줄을 지우지 않는다★ 말할 것이 있는 회에만 ↺ 를 갈아 끼운다 — 비울 것이
   * 0개인 회에 서 있는 것은 «계좌를 바꿔 비웠다» 는 ★여전히 참인★ 줄일 수 있다.
   */
  const changeSizeType = (next: SizeType) => {
    const plan = scheduledSizeUnitSwitchPlan(sizeType, next, ac, entrySize)
    setSizeType(next)
    if (plan.clearEntrySize) setEntrySize('')
    if (plan.notice) setSwitchNotice(plan.notice)
  }

  // 조건을 하나라도 바꾸면 직전 결과는 **그 조건의 결과가 아니다.** 지운다 —
  // 남겨 두면 고객이 바꾼 조건에 옛 손익을 붙여 읽는다.
  useEffect(() => {
    setPreview(null); setPreviewMsg(''); setPreviewCond(''); setPreviewExitNote(null)
  }, [symbol, ac, entryType, entryValue, tp, sl, useTrail, trailArm, trailDist])

  // 결과 제목에 박을 진입 조건 문구 — 호출 시점 값으로 만든다.
  //
  // ★자산군을 반드시 넘긴다★ 안 넘기면 `scheduledEntryLabel` 이 `toLocaleString()`
  // 로 떨어지고 그건 **소수 기본 3자리·단위 없음**이라, 글로벌 현물/선물의 저가
  // 코인 진입가 0.00001234 가 제목에서 **'진입 ≤ 0'** 이 된다. 바로 아래 결과칸
  // (`scheduledPriceText(preview.entry_price, ac)`)은 제값을 찍으므로, 한 상자
  // 안에서 두 줄이 서로 다른 값을 말하고 있었다. 국내주식도 '70,000' → '70,000원'
  // 으로 단위가 붙어 목록·상세·마켓과 같은 표기가 된다.
  const entryLabel = () => scheduledEntryLabel(entryType, Number(entryValue) || 0, ac)

  const onPreview = async () => {
    const raw = symbol.trim()
    // 2026-08-27: 'RSI 과매도'도 미리보기가 판정한다. 그 전에는 여기서 '미지원'
    // 문구로 막혀 있어, PC 고객은 RSI 조건만 **등록해 봐야** 걸리는지 알았다
    // (백엔드는 `d9e4cf18` 이후 지표 조건을 받는다).
    if (!raw) { toastError('종목 코드 입력'); return }
    if (!PREVIEWABLE_ASSET_CLASSES.includes(ac)) {
      setPreview(null)
      // ★내부 토큰을 고객에게 보여주지 않는다★ 종전 문구는 `${ac} 자산군은 …` 이라
      // `kr_futures` 가 그대로 찍혔다. 사유가 있는 자산군(국내 선물·옵션)은 서버가
      // 돌려주는 바로 그 문장을 쓰고, 표 밖의 값은 이름 한 벌을 거친다
      // (`assetClassLabel` 은 모르면 받은 값을 그대로 적는다 — 지어내지 않는다).
      setPreviewMsg(
        previewBlockNote ??
          `${assetClassLabel(ac)} 자산군은 일봉 시세가 없어 미리보기를 제공하지 않습니다.`,
      )
      return
    }
    const valueErr = scheduledEntryValueError(entryType, entryValue)
    if (valueErr) { toastError(valueErr); return }

    setPreviewing(true); setPreviewMsg('')
    try {
      const r = await previewScheduled({
        asset_class: ac,
        symbol: raw,
        entry_condition_type: entryType,
        //: ★값을 쓰지 않는 조건에는 0★ MACD·볼린저·즉시는 엔진이 이 값을 읽지
        //: 않고, 백엔드도 0 을 받아야 값을 요구하지 않는다(`_entry_value_guard`).
        entry_value: scheduledEntryNeedsValue(entryType) ? Number(entryValue) : 0,
        take_profit_pct: Number(tp),
        stop_loss_pct: Number(sl),
        trailing_arm_pct: useTrail ? Number(trailArm) : null,
        trailing_distance_pct: useTrail ? Number(trailDist) : null,
        use_market_exit: true,
        days: 30,
      })
      // ★mock 이면 숫자를 아예 띄우지 않는다★ 그 손익은 이 종목의 과거와 무관한
      // 난수다. 경고를 달아 보여주면 고객은 결국 숫자를 읽는다 — 모르면 모른다고 한다.
      // ★서버가 준 사유를 버리지 않는다(§178)★ `data_source='none'` 갈래에서
      // 백엔드는 `note` 를 채우지 않고 `unavailable_reason` 에만 이유를 담는다
      // (`scheduled_preview.py:373·386`). 여기서 `note` 만 읽던 탓에 지표 조건을
      // 판정하지 못한 경우에도 늘 뭉뚱그린 문구가 떠, 고객은 조건이 문제인지
      // 종목이 문제인지 알 수 없었다. 폰은 이미 밝힌다(`scheduledPreviewGate.ts`).
      if (r.data_source !== 'real') {
        setPreview(null)
        setPreviewMsg(scheduledPreviewReason(r))
        return
      }
      setPreview(r)
      // 호출 시점의 조건을 함께 박는다 — 결과가 화면에 남아 있는 동안 입력을
      // 고쳐도, 제목이 지금 입력값을 따라가면 **이 결과가 쓰지 않은 조건**을
      // 붙여 읽게 된다. (조건을 바꾸면 아래 useEffect 가 결과를 지우지만,
      // 지워지기 전 한 프레임이라도 어긋난 조건을 보여주지 않는다.)
      setPreviewCond(entryLabel())
      setPreviewExitNote(exitPreviewMismatchNote({ takeProfitPct: tp, stopLossPct: sl }))
    } catch (e) {
      setPreview(null)
      setPreviewMsg(`미리보기 실패: ${apiErrorText(e, '잠시 후 다시 시도해주세요')}`)
    } finally {
      setPreviewing(false)
    }
  }

  const onSubmit = async () => {
    if (!active?.backendId) { toastError('인스턴스 미연결'); return }
    // 주문(예약)을 만들기 직전 마지막 문 — 인스턴스 목록은 폴링이라 폼을 연 뒤에
    // 활성 계좌가 바뀌었을 수 있다. 버튼을 잠그는 것과 **같은 판정**을 한 번 더 본다.
    const deadNow = deadInstanceNotice(active)
    if (deadNow) { toastError(`${deadNow.mark} 이 계좌로는 주문이 나가지 않습니다 — ${deadNow.text}`); return }
    if (!symbol.trim()) { toastError('종목 코드 입력'); return }
    const submitValueErr = scheduledEntryValueError(entryType, entryValue)
    if (submitValueErr) { toastError(submitValueErr); return }
    //: ★이 계좌에서 한 번도 판정되지 않는 지표 조건을 여기서 막는다★ (2026-10-09 · ᵈʳᵛ-ⁱⁿᵈᵏʳᵈʳᵛ)
    //:   서버가 어차피 400 으로 거절한다 — 같은 문장을 누른 직후 토스트로 말하되,
    //:   위 진입 조건 칸 아래에는 ★누르기 전부터★ 같은 줄이 서 있다.
    if (indicatorBlockNote) { toastError(indicatorBlockNote); return }
    //: ★등록은 되는데 영영 진입하지 않는 값을 여기서 막는다★ (2026-10-03 · ᵈʳᵛ-ˢᶜʰˢᶻᶠˡᵒᵒʳ)
    //:   종전 문은 `!Number(entrySize)` 하나라 0·빈칸만 막았고, 서버·엔진에도
    //:   그물이 0개였다. 음수와 ‹수량› 1 미만은 엔진이 수량 0 을 돌려주므로
    //:   전략이 「감시중」 으로 선 채 조건에 닿는 날 주문 0건으로 지나간다.
    const sizeErr = scheduledEntrySizeError(sizeType, entrySize, ac)
    if (sizeErr) { toastError(sizeErr); return }
    //: ★‹가격이상› × 금액 × 주식류 — 등록하는 순간 이미 0주가 증명되는 한 가지★
    //:   (2026-10-03 · ᵈʳᵛ-ˢᶜʰˢᶻᶠˡᵒᵒʳ ㊄) 체결가는 진입 가격 이상이고 금액 수량은
    //:   `금액/체결가` 이며 주식류는 `int()` 로 내려간다 — 사이즈가 진입 가격보다
    //:   작으면 ★어떤 가격에 발화해도 주문 0건★ 인데 카드는 「감시중」 으로 섰다.
    const zeroQtyErr = scheduledEntryAmountZeroQtyError(sizeType, entrySize, entryType, entryValue, ac, sizeUnit)
    if (zeroQtyErr) { toastError(zeroQtyErr); return }
    //: ★화면에 적힌 것과 다른 만료일로 서는 것을 여기서 막는다★ (2026-10-04 · ᵈʳᵛ-ᵉˣᵖᵈʸˢ ㊀)
    //:   아래 `createScheduled` 가 싣는 식은 `Math.max(1, Math.min(30, Number(expireDays)))`
    //:   이고 `|| 기본값` 이 0곳이다 — 빈칸은 `Number('')===0` 이라 ★422 가 아니라
    //:   1일짜리 등록 성공★ 이었다(화면 기본도 서버 기본도 5일인데). 하루 안에 조건이
    //:   맞지 않으면 진입 전에 만료된다. 31 이상은 조용히 30 으로 깎인다.
    //:   ★값을 몰래 바꾸지 않는다★ 보내는 값은 입력한 그대로다(§178).
    const expireErr = scheduledExpireDaysError(expireDays)
    if (expireErr) { toastError(expireErr); return }

    setSubmitting(true)
    try {
      await createScheduled({
        instance_id: active.backendId,
        asset_class: ac,
        symbol: symbol.trim(),
        symbol_name: symbolName.trim(),
        entry_condition_type: entryType,
        entry_value: scheduledEntryNeedsValue(entryType) ? Number(entryValue) : 0,
        entry_size_type: sizeType,
        entry_size_value: Number(entrySize),
        take_profit_pct: Number(tp),
        stop_loss_pct: Number(sl),
        trailing_arm_pct: useTrail ? Number(trailArm) : null,
        trailing_distance_pct: useTrail ? Number(trailDist) : null,
        use_market_exit: true,
        // 국내주식일 때만 싣는다 — 그 밖의 자산군에는 KRX·NXT 시간표가 없고,
        // `undefined` 면 JSON 에 실리지 않아 백엔드 기본값(`auto`)이 그대로다.
        venue: ac === 'stock' ? venuePick : undefined,
        expires_in_days: Math.max(1, Math.min(30, Number(expireDays))),
        // 동의는 매일 1회 DailyLaunchModal 로 일원화. 서명은 형제 둘(`AIRecommendations` ·
        // `StrategyForm`)과 같은 `consentSignature()` 한 벌 — 실제 동의 일자를 싣는다.
        consent_accepted: true,
        consent_signature: consentSignature(),
      })
      toastSuccess('예약 매매 등록 완료')
      setShowForm(false)
      setSymbol(''); setSymbolName(''); setEntryValue('')
      setPreview(null); setPreviewMsg(''); setPreviewExitNote(null)
      await load()
    } catch (e) {
      toastError(`등록 실패: ${apiErrorText(e, '잠시 후 다시 시도해주세요')}`)
    } finally {
      setSubmitting(false)
    }
  }

  //: ★어느 전략을 끄는지, 무엇이 남는지 «누르기 전에» 말한다★
  //:   (2026-09-26 · BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ 의 `--locals onCancel` 쌍)
  //:   이 표는 내 **모든 계좌**의 실행중 전략을 함께 세우고 행마다 [취소] 가 붙는데
  //:   확인창은 「이 전략을」 이라고만 해 누른 행과 끄는 전략이 같은지 볼 수 없었다.
  //:   `entered` 면 보유가 남고 익절·손절만 사라진다는 사실도 같이 말한다.
  const onCancel = async (s: ScheduledStrategyDto) => {
    const id = s.id
    if (!confirm(scheduledCancelConfirmText({
      symbol: s.symbol, symbolName: s.symbol_name, status: s.status,
      entryFillQty: s.entry_fill_qty, assetClass: s.asset_class,
    }))) return
    try {
      //: ★응답을 버리지 않는다 (2026-09-14 · BACKLOG ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ¹ᶜ¹)★
      //:   예약 취소는 전략 상태만 바꾼다 — 증권사에 이미 나간 지정가 주문은
      //:   **그대로 살아 있다.** 종전에는 반환값을 받지도 않아 「취소됨」 한 마디였다.
      const res = await cancelScheduled(id)
      await load()
      //: 목록을 먼저 맞춘 «뒤» 에 띄운다 — 행이 사라지는 것과 겹치지 않게.
      //: 할 말이 없으면 `false` 라 종전 성공 토스트가 그대로 뜬다.
      if (!toastOpenOrdersLeft(res)) toastSuccess('취소됨')
    } catch (e) {
      //: ★접두사가 아예 없던 자리★ 취소가 실패하면 고객은 무엇이 실패했는지 없이
      //: 내부 경로만 읽었다. 같은 API 를 부르는 `StrategyRunList:200` 의 문장을 그대로 쓴다.
      toastError(`취소 실패: ${apiErrorText(e, '잠시 후 다시 시도해주세요')}`)
    }
  }

  //: ★접수 시간대를 «취소하지 않고» 바꾼다★ (2026-09-11 조각 ㋐-2ᵃ¹ᵃᵛ³ᵃ¹ᵃ²)
  //:   `venue` 는 등록 때만 정해졌고 백엔드에 수정 경로가 **0건**이었다. 그런데 이 값이
  //:   엔진의 주문 접수 창을 가른다(krx 09:00~15:30 · nxt/auto 08:00~20:00). 등록 폼이
  //:   이 필드를 보내기 전에 만든 전략은 전부 `auto` 라, 15:30 뒤에 주문이 나가는 것을
  //:   막으려면 살아 있는 전략을 **버리고 다시 등록**하는 수밖에 없었다.
  //:   실패는 삼키지 않는다 — 서버가 막는 갈래(국내주식 아님·이미 끝난 전략)가 있다.
  const [venueBusyId, setVenueBusyId] = useState<number | null>(null)
  //: ★위험한 쪽으로 바꿀 때는 «누르기 전에» 묻는다★ (2026-09-25 · BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹)
  //:   바꾸기 셀렉트가 이제 회원 여부와 무관하게 `nxt` 칸을 세운다
  //:   (`scheduledVenueFormChoices` docstring ⓐⓑⓒ — 목록이 «정보용» 이라 숨기면
  //:   실제 회원까지 막는다). 그런데 비회원 증권사 계좌에서 15:30 이후 거절이
  //:   **3연속** 쌓이면 서킷브레이커가 전략을 **영구 정지**시키고 자동 재개가 없다 —
  //:   거래소는 되돌릴 수 있어도 그 정지는 못 되돌린다. 줄 아래 경고(`NxtRowNote`)는
  //:   **저장된 값**을 말하므로 바꾼 «뒤에야» 떴다.
  //:   판정·문구는 그 줄과 **같은 한 벌**(`scheduledRowNxtNote`)에 바꾸려는 값으로
  //:   묻는다. 좁히는 쪽(`krx`)·회원 계좌·모의 계좌·회원 목록을 아직 못 받은 회에는
  //:   **한 번도 안 묻는다** — 종전과 한 칸도 다르지 않다(§178 — 모르면 겁주지 않는다).
  const onPickVenue = async (id: number, venue: ScheduledVenueId) => {
    const row = items.find((i) => i.id === id)
    const warn = row
      ? scheduledRowNxtNote({
          assetClass: row.asset_class,
          venue,
          instanceId: row.instance_id,
          instances,
          members: nxtMembers,
          //: ★확인창은 «누를 때 한 번» 이라 줄 목록과 달리 그대로 넘긴다★
          //:   목록을 못 받은 채 넓히는 쪽(auto·nxt)으로 바꾸면 회원인지 모르는
          //:   채로 20:00 까지 주문을 내게 된다 — 되돌릴 수 없는 3연속 정지가
          //:   걸린 자리라 «모른다» 는 사실을 누르기 전에 읽게 한다(§178).
          membersFailed: nxtMembersFailed,
        })
      : null
    if (warn?.tone === 'warn' && !confirm(`이 거래소로 바꿀까요?

${warn.text}`)) return
    setVenueBusyId(id)
    try {
      await retargetScheduledVenue(id, venue)
      toastSuccess('주문 접수 시간대를 바꿨습니다')
      await load()
    } catch (e) {
      toastError(`거래소 변경 실패: ${apiErrorText(e, '잠시 후 다시 시도해주세요')}`)
      await load()   // 서버가 안 바꿨으면 화면도 원래 값으로 되돌린다(§178)
    } finally {
      setVenueBusyId(null)
    }
  }

  // 재개 — paused → 원래 status 복귀. 성공 시 목록 새로고침. 로딩/에러 정직 처리.
  //: ★멈춰 있는 계좌에서 켜면 화면과 실계좌가 어긋난다 — 누르기 전에 말한다★
  //:   (2026-09-17 · BACKLOG ˢʳˢ-a) 바로 아래 [함께 멈춘 전략 재개] 는 백엔드가
  //:   계좌 상태를 보고 막는데(`instance_not_running`), 이 전략별 재개는 그 검사가
  //:   서버에 **한 줄도 없다**(`scheduled_strategy.py:1390`). 예약매매 루프는
  //:   `TradingInstance.status` 를 보지 않으므로 계좌가 「중지」인 채로 주문이 나간다.
  //:   ★막지 않는다★ 보유 종목의 청산 감시만 되살리려는 고객이 할 수 있던 일을
  //:   없애지 않는다 — 사실을 말하고 고객이 고른다. 판정·문구는 폰과 같은 한 벌
  //:   (`lib/singleResumeWhileStopped`). 상태를 모르면 한 글자도 안 띄운다(§178).
  const [resumingId, setResumingId] = useState<number | null>(null)
  const onResume = async (s: ScheduledStrategyDto) => {
    const id = s.id
    const warn = await singleResumeWarningWithRefresh({
      instanceId: s.instance_id,
      instances,
      symbolLabel: s.symbol_name || s.symbol,
      //: 목록을 «읽다 실패» 했으면 그 사유를 그대로 싣는다(ˢʳˢ-c¹) — 계좌를 가장
      //: 모르는 갈래가 경고가 가장 없는 갈래였다. 아직 «안 읽었을» 뿐이면 null 이다.
      instancesError: instancesLoadError,
      //: ★그 사유가 남아 있으면 «그 자리에서» 다시 읽는다★ (ˢʳˢ-c¹ᵃ) 종전 PC 는
      //: 한 번 실패하면 다시 읽을 길이 앱 재시작뿐이었다 — 부팅 토스트의 [다시 시도] 는
      //: 토스트가 사라지면 누를 데가 없고, 매매 화면은 조건부 렌더라 재마운트가 없다.
      //: 읽히면 정확한 상태로 말하고(가동 중이면 경고 없이 바로 재개), 또 실패하면
      //: 방금 잰 사유로 말한다. 사유가 없는 평소에는 **호출 0회**다.
      reload: () => reloadInstancesNow(useAppStore),
    })
    if (warn && !confirm(singleResumeConfirmText(warn))) return
    setResumingId(id)
    try {
      await resumeScheduled(id)
      toastSuccess('전략 재개됨')
      await load()
    } catch (e) {
      toastError(`재개 실패: ${apiErrorText(e, '잠시 후 다시 시도해주세요')}`)
    } finally {
      setResumingId(null)
    }
  }

  //: ★읽을 수만 있고 손댈 수 없었다 — 이 패널에 매수정지 손잡이가 **0곳**이었다★
  //:   (2026-09-28 · 조각 ᵈʳᵛ-ʳᶜʸᶜ¹ ⓜ · 소스로 셌다 · 추측 0건) 2026-09-27〜28 의 두
  //:   조각이 이 패널에 「⏸ 매수정지 …」 줄을 두 곳(진행 중 카드 · 일시정지 카드)
  //:   세웠는데, `git grep 'halt-buy|resume-buy|haltBuy'` 로 부르는 자리를 전수로
  //:   세면 **PC `StrategyRunList` 와 폰 `scheduled.tsx` 둘뿐**이었다. 즉 이 패널만
  //:   열어 둔 고객은 「신규매수가 막혀 있다」를 읽고도 끄려면 매매화면 '전략' 탭으로
  //:   옮겨 가야 했다 — 그 사이 엔진은 매수가 막힌 채로 계속 돈다(30초 한 바퀴).
  //: ★판정·글자·토스트를 새로 짓지 않았다(새 어휘 0글자)★ 문은 `buyHaltToggleLabel`
  //:   한 벌(`paused` 는 **끄는 쪽만**), 알리는 글자는 `BUY_HALT_DONE_TEXT` ·
  //:   `buyResumeDoneText`(멈춰 둔 전략에는 「매수 재개됨」이라고 안 적는다 — §178).
  //:   즉 같은 전략을 이 패널과 '전략' 탭에서 끈 고객이 **같은 말**을 읽는다.
  //: ★되읽기·로딩은 이 패널 관례 그대로다★ `onResume`·`onPickVenue` 와 같이
  //:   busy id 하나를 잡고 성공·실패를 토스트로 적은 뒤 `load()` 로 다시 읽는다 —
  //:   실패한 회에도 다시 읽어 화면이 서버와 어긋난 채 남지 않게 한다(§178).
  const [buyHaltId, setBuyHaltId] = useState<number | null>(null)
  const onHaltBuy = async (s: ScheduledStrategyDto) => {
    const halt = s.buy_halted !== true
    setBuyHaltId(s.id)
    try {
      if (halt) { await haltBuyScheduled(s.id); toastSuccess(BUY_HALT_DONE_TEXT) }
      else { await resumeBuyScheduled(s.id); toastSuccess(buyResumeDoneText(s.status)) }
      await load()
    } catch (e) {
      toastError(`${halt ? '매수정지' : '매수재개'} 실패: ${apiErrorText(e, '잠시 후 다시 시도해주세요')}`)
      await load()   // 서버가 안 바꿨으면 화면도 원래 값으로 되돌린다(§178)
    } finally {
      setBuyHaltId(null)
    }
  }

  //: ★계좌와 함께 멈춘 전략을 한 번에 켠다★ (2026-09-06 조각 ⓠ-1) 인스턴스를
  //:   [중지]/[일시정지] 하면 그 계좌 전략이 **한꺼번에** paused 가 되는데
  //:   (`pause_strategies_for_instance`), 되살리는 길은 여기 [재개] 를 한 건씩 누르는
  //:   것뿐이었다 — 열 개를 걸어 둔 고객은 열 번을 눌러야 했고, 하나를 빠뜨리면 그
  //:   종목만 조용히 멈춘 채 남았다.
  //: ★200 을 '켜졌다' 로 읽지 않는다★ 계좌가 안 돌고 있으면 백엔드는 아무것도 켜지
  //:   않고 200 + `{ok:false}` 를 준다. 판정은 `lib/instanceResumeStrategies` 한 곳.
  const [resumingAll, setResumingAll] = useState(false)
  const onResumeAll = async () => {
    if (!active?.backendId) { toastError('서버 미연동 계좌 — 로그인 후 재추가가 필요합니다.'); return }
    setResumingAll(true)
    try {
      const verdict = instanceResumeStrategiesVerdict(await resumeInstanceStrategies(active.backendId))
      if (verdict.success) toastSuccess(verdict.text)
      else toastError(verdict.text)
      //: 켠 것이 있을 때만 다시 읽는다 — 아무것도 안 바뀌었는데 목록을 새로 그리면
      //: 고객은 뭔가 처리된 것으로 읽는다.
      if (verdict.resumed) await load()
    } catch (e) {
      toastError(`일괄 재개 실패: ${apiErrorText(e, '잠시 후 다시 시도해주세요')}`)
    } finally {
      setResumingAll(false)
    }
  }

  /* ★`entering`·`exiting` 이 빠져 있었다(2026-09-27 · 조각 ᵈʳᵛ-ˢᵖˡⁱᵗˡᵃᵇ)★ 분할매수가
     아직 도는 중인 전략(첫 조각은 체결됐고 남은 조각을 기다리는 중)이 위 두 칸에
     안 들어가서 아래 `closed_items` 로 떨어져 **「종료」 칸에 내려앉았다.**
     백엔드는 그 둘을 처음부터 «도는 것» 으로 센다 —
     `scheduled_strategy_engine.ACTIVE_STATUSES:72`. 그 잣대를 따른다. */
  const RUNNING_STATUSES = ['pending_entry', 'entered', 'entering', 'exiting']
  const active_items = items.filter((i) => RUNNING_STATUSES.includes(i.status))
  const paused_items = items.filter((i) => i.status === 'paused')
  /* ★회원 목록을 못 받은 회에 「확인하지 못했습니다」를 세울 줄 (BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹ ⑴ᵛ)★
     그리는 순서 그대로 넘긴다 — 같은 문장은 첫 줄에만 선다. */
  const nxtFailureRowIds = scheduledRowNxtFailureRowIds({
    rows: [...active_items, ...paused_items],
    instances,
    membersFailed: nxtMembersFailed,
  })
  const closed_items = items.filter((i) => !RUNNING_STATUSES.includes(i.status) && i.status !== 'paused')

  //: ★[함께 멈춘 전략 재개] 는 «켤 것이 있을 때만» 선다★ 위 `paused_items` 는 계좌를
  //:   가리지 않으므로(`listScheduled`), 종전에는 다른 계좌의 일시정지 때문에 버튼이
  //:   서고 누르면 「다시 켤 것이 없었습니다」만 나왔다. 판정은 `lib/instanceResumeStrategies`
  //:   한 곳 — 백엔드(`resume_strategies_for_instance`)와 같은 잣대로 센다.
  const resumeAll = instanceResumeAllView({
    rows: items,
    instanceId: active?.backendId,
    instanceName: active?.name,
    instanceStatus: active?.status,
  })

  // 종료 내역이 몇 줄까지 보이는지(조각 ㋢). 고치기 전에는 `slice(0, 10)` 고정이라
  // 헤더가 찍은 건수보다 적게 보여도 화면에 아무 말이 없었다.
  const [closedShown, setClosedShown] = useState(CLOSED_SCHEDULED_ROWS)
  //: ★`received` 는 «목록 전체» 다(조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽¹²⁾)★ `GET /api/strategies/scheduled`
  //:   는 파라미터를 하나도 안 받고 `.limit(200)` 으로 자른다. 그 캡은 상태를 가리지
  //:   않고 전건에 걸리므로 `closed_items.length` 로 세면 진행 190 + 종료 10 인 계정이
  //:   캡에 닿았는데도 말을 안 한다. 종전에는 [더 보기] 를 끝까지 누르면 꼬리줄이
  //:   통째로 사라져 「이게 내 청산 전부구나」로 읽혔다(§178).
  const closedMore = closedScheduledMoreView({
    total: closed_items.length, shown: closedShown,
  })

  //: ★누적 성과 토막(조각 `ᵈʳᵛ-ᵖᶜˢᶜʰᵖᵉʳᶠ`)★ 판정은 폰 한 벌을 옮겨 온 것이고
  //:   (`scheduledPerfView`·`scheduledPaperNote` — `check_qty_text_parity.py` 가 견준다)
  //:   이 패널 폭(고정 300px)에 맞춰 접는 것만 PC 쪽 `scheduledPerfLine` 이 한다.
  const perfBox = scheduledPerfView({
    attempted: perfAttempted, fetched: perfFetched, errorText: perfError, perf,
  })
  const perfNums = scheduledPerfLine(perf)
  const perfSign = scheduledPerfTone(perf)
  const perfPaper = scheduledPaperNote(perf)
  //: ★어느 전략이 벌고 어느 전략이 깎았나(조각 `ᵈʳᵛ-ᵖᶜᵉˣᵗʳᵉᵐᵉ`)★ 서버는 `best_trade`·
  //:   `worst_trade` 로 진작부터 보내고 폰은 그 두 줄을 그리는데 PC 는 그 칸을 읽는
  //:   자리가 0곳이었다(타입조차 `unknown` 이었다). 합계만 읽은 고객은 «그 손실이
  //:   어느 전략에서 났나» 를 PC 에서 알 수 없었다. 청산 1건이면 둘이 같은 전략이라
  //:   한 줄로 합친다 — 판정·표기는 폰 정본 한 벌(`scheduledBestWorst`)이 한다.
  const perfExtremes = scheduledExtremeRows({
    best: perf?.best_trade, worst: perf?.worst_trade, closedTrades: perf?.closed_trades,
  })
  //: ★이 상자의 원화가 «환산된 수» 인지, 그 환율이 시세였는지(조각 `ᵈʳᵛ-ᵖᶜˢᶜʰᶠˣⁿ`)★
  //:   서버는 2026-09-04 부터 `fx_usd_krw`·`fx_source` 를 이 상자의 재료에 싣고 있었고
  //:   폰은 그것을 「예약매매」 탭 성과 카드 아래에 적어 왔다. PC 는 읽는 자리가 0곳이어서,
  //:   달러로 정산된 실현손익을 «원» 으로 곱해 보여 주면서 그 사실도, 쓴 환율도,
  //:   그 환율이 ★시세가 아닌 상수여도★ 한 글자도 안 밝혔다 — 고객은 그 수를 증권사
  //:   명세와 검산할 수 없다(§178). 국내만 거래한 고객에게는 `null` 이라 ★0픽셀★ 이다.
  const perfFx = perf ? pickFxNote([perf]) : null
  //: ★반복매매 재진입 누계(조각 `ᵈʳᵛ-ᵖᶜˢᶜʰᶜʸᶜ`)★ `total_cycles` 는 ⟪목록에서 이미 사라진
  //:   전략(청산·만료·취소)까지 합한⟫ 재진입 횟수다 — 전략 행의 `recursiveCycleNote` 는
  //:   «지금 도는 그 전략 하나» 만 세므로 둘은 다른 수다. 다만 재진입이 일어난 전략이
  //:   화면에 하나뿐인 계정은 두 수가 같아져 같은 사실이 한 상자에서 두 번 읽히므로,
  //:   그 회에만 누계 줄을 접는다(`scheduledCycleRowRedundant` 주석에 센 근거가 있다).
  //: ★새 조회 0개★ 상자가 이미 들고 있는 `perf` 와 이미 받은 `items` 를 읽을 뿐이다.
  const perfCycleShownCounts = items
    .filter((i) => scheduledGroup(i.status) === 'active')
    .filter((i) => recursiveCycleNote({
      recursive: i.recursive, maxCycles: i.recursive_max_cycles, cycleCount: i.cycle_count,
    }) !== null)
    .map((i) => i.cycle_count)
  const perfCycle = scheduledCycleRowRedundant({
    shownCycleCounts: perfCycleShownCounts, totalCycles: perf?.total_cycles,
  }) ? null : scheduledCycleRow({ totalCycles: perf?.total_cycles })
  //: ★서버 캡은 «종료» 덩어리가 아니라 패널 머리에서 말한다(조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽¹²⁾ᵃ)★
  //:   `.limit(200)` 은 상태를 가리지 않고 `ScheduledStrategy` 전건에 걸리는데, 종전에
  //:   그 사실을 말하는 자리는 「종료」 덩어리 꼬리줄 하나뿐이었다. 그 덩어리는
  //:   `closed_items.length > 0` 에 갇혀 있어 **진행 200건 · 종료 0건인 계정에는 캡
  //:   고지가 설 자리가 한 곳도 없었다** — 오래된 전략을 못 찾은 고객이 「지워졌나」
  //:   하고 같은 전략을 다시 등록하면 같은 종목에 두 벌이 돌고 주문도 두 벌이다.
  //:   그래서 세 덩어리(진행 중·일시정지·종료) **위**에 한 번만 세운다. 덩어리마다
  //:   띄우면 같은 사실이 세 벌로 읽히므로 `closedMore` 에는 `received` 를 안 넘긴다
  //:   (그쪽은 「받은 N건 중 최근 M건입니다.」 = 화면이 자른 사실만 말한다).
  const listCapNote = scheduledListCapNote(items.length)

  return (
    <div className="panel h-full flex flex-col overflow-hidden">
      <div className="panel-header shrink-0 flex items-center justify-between">
        <span className="text-xs font-bold text-slate-200">📅 예약 매매</span>
        <button
          onClick={() => setShowForm(!showForm)}
          className={`text-xxs px-2 py-1 rounded ${showForm ? 'bg-slate-700 text-slate-300' : 'bg-alpha-500 text-white'}`}
        >
          {showForm ? '닫기' : '+ 등록'}
        </button>
      </div>

      <div className="flex-1 overflow-auto p-3 space-y-3">
        {/* ★누적 성과(조각 `ᵈʳᵛ-ᵖᶜˢᶜʰᵖᵉʳᶠ`)★ 이 패널은 «지금 돌고 있는 것» 만 그렸고,
            청산을 몇 건 했고 합쳐서 벌었는지 깎였는지는 PC 에 볼 자리가 0곳이었다 —
            서버는 `/api/strategies/scheduled/performance` 로 진작부터 내려주고
            폰은 그것을 '전략 성과' 카드로 그리고 있었다.
            ★청산이 0건이면 0픽셀★ · ★못 받았으면 사라지는 대신 사유를 말한다★
            (둘 다 `scheduledPerfView` 가 가른다 — 폰과 같은 한 벌).
            패널이 고정 300px 라 폰 타일 두 장 대신 토막을 두 줄로 접는다. */}
        {perfBox.showCard && (
          <div className="bg-navy-800/60 border border-navy-600 rounded p-2 text-xxs">
            <div className="font-bold text-slate-300">📊 전략 성과 (청산 누계)</div>
            {perfBox.showStats && perfNums.head.length > 0 && (
              <div className={`mt-1 font-bold leading-relaxed ${
                perfSign === 'profit' ? 'text-profit' : perfSign === 'loss' ? 'text-loss' : 'text-slate-200'
              }`}>
                {perfNums.head.join(' · ')}
              </div>
            )}
            {perfBox.showStats && perfNums.tail.length > 0 && (
              <div className="mt-0.5 text-slate-400 leading-relaxed">{perfNums.tail.join(' · ')}</div>
            )}
            {/* ★가장 잘된 / 가장 못된 청산★ 합계 바로 아래에 둔다 — 「합쳐서 얼마」를
                읽은 고객이 다음에 묻는 것이 「그게 어느 전략이냐」 다. 폭이 300px 라
                폰처럼 타일로 못 세우고 ⟪이름표+금액⟫ · ⟪종목·사유+원통화⟫ 두 줄로 접는다.
                ★서버가 null 을 주면(청산 0건) 0픽셀★ — 0 으로 메우지 않는다(§178). */}
            {perfBox.showStats && perfExtremes.length > 0 && (
              <div className="mt-1 pt-1 border-t border-navy-700 space-y-1">
                {perfExtremes.map((r) => (
                  <div key={r.key}>
                    <div className="flex items-baseline justify-between gap-1">
                      <span className="text-slate-500 shrink-0">{r.label}</span>
                      <span className={`font-bold text-right ${
                        r.positive === true ? 'text-profit' : r.positive === false ? 'text-loss' : 'text-slate-300'
                      }`}>
                        {r.pnlText}{r.pctText ? ` · ${r.pctText}` : ''}
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between gap-1 text-slate-400">
                      <span className="truncate">{r.name}{r.exitText ? ` · ${r.exitText}` : ''}</span>
                      {!!r.rawText && <span className="shrink-0 text-slate-500">{r.rawText}</span>}
                    </div>
                  </div>
                ))}
              </div>
            )}
            {/* ★반복매매가 실제로 몇 번 재진입했나★ 서버가 `total_cycles` 로 진작부터
                보내던 것을 PC 가 안 읽고 있었다 — '청산 후 자동 재시작' 을 켜 둔 고객이
                재진입이 실제로 일어났는지 PC 에서 볼 자리가 0곳이었다.
                ★재진입이 0회면 0픽셀★(모듈 주석 — 켠 적 없는 고객에게도 0 이라 '0회' 는
                없는 말이다) · ★화면의 전략 줄 하나가 그 수를 이미 말하는 회도 0픽셀★.
                폰 「예약매매」 탭 성과 카드가 같은 자리에 적는 그 한 벌이다. */}
            {perfBox.showStats && !!perfCycle && (
              <div className="mt-0.5 flex items-baseline justify-between gap-1 leading-relaxed">
                <span className="text-slate-500 shrink-0">{perfCycle.label}</span>
                <span className="text-slate-300 text-right">{perfCycle.value}</span>
              </div>
            )}
            {/* ★연습분을 합계에서 빼지 않고 갈라 적는다★ 0건이거나 계좌를 못 갈랐으면
                한 글자도 안 낸다(폰 `scheduledPaperNote` 와 같은 한 벌). */}
            {perfBox.showStats && !!perfPaper && (
              <div className="mt-0.5 text-warn leading-relaxed">{perfPaper}</div>
            )}
            {/* ★달러로 정산된 청산이 섞여 있었을 때만 적용 환율을 밝힌다★ 국내만 거래한
                고객에게는 한 글자도 안 붙는다(§178). 환율이 시세가 아니면 숫자 대신 사유를 적는다 —
                환산은 실제로 있었으니 그 사실은 지우지 않고, 상수를 시세라 부르는 조각만 없어진다.
                폰 「예약매매」 탭이 같은 자리에 적는 그 한 벌이다(`fxNoteTextToday`). */}
            {perfBox.showStats && !!perfFx && (
              <div className="mt-0.5 text-slate-500 leading-relaxed">{fxNoteTextToday(perfFx)}</div>
            )}
            {!!perfBox.notice && (
              <div className={`mt-1 leading-relaxed ${perfBox.tone === 'failed' ? 'text-warn' : 'text-slate-500'}`}>
                {perfBox.notice}
              </div>
            )}
          </div>
        )}

        {/* 안내 — 2026-07: '합법' 문구 제거(회장님 지시), 동의 기반 실행 안내만 유지 */}
        <div className="bg-success/10 border border-success/30 rounded p-2 text-xxs flex gap-2">
          <span className="text-success">🛡</span>
          <div>
            <div className="font-bold text-success">내 조건 그대로, 안전하게 자동 실행</div>
            <div className="text-slate-400 mt-0.5">회원님이 직접 등록·동의한 조건만 실행됩니다.</div>
          </div>
        </div>

        {/* 다음날 자동매수 안내 — 실행 주체는 서버(엔진), 앱은 표시/캐시만. 정직하게 명시. */}
        <div className="bg-warn/10 border border-warn/30 rounded p-2 text-xxs flex gap-2">
          <span className="text-warn">⏳</span>
          <div className="text-slate-400 leading-relaxed">
            전략은 서버에 저장되어 <span className="text-warn font-bold">장 시작·조건 도달 시 자동으로 매수</span>됩니다
            (앱을 꺼두어도 실행). 장 마감 후 등록해도 다음날 자동 매수됩니다.
          </div>
        </div>

        {/* 등록 폼 */}
        {showForm && (
          <div className="bg-navy-800 border border-navy-600 rounded-lg p-3 space-y-2">
            <div className="text-xxs text-slate-400">
              활성 인스턴스: <span className={deadActive ? 'text-loss' : 'text-slate-200'}>
                {deadActive ? `${deadActive.mark} ` : ''}{active?.name ?? '없음'}
              </span> ({ac})
            </div>
            {/* 붙을 수 없는 증권사 계좌 — 여기는 폭이 있으므로 표식만 두지 않고 사유 전문을
                펼친다(마우스를 올려야만 보이면 못 본다 · `deadInstanceNotice` 머리말 규약).
                등록 자체를 막는 이유는 위 `deadActive` 주석에 근거를 적어 두었다. */}
            {deadActive && (
              <div className="bg-loss/10 border border-loss/30 rounded p-2 text-xxs text-slate-300 leading-relaxed">
                <span className="text-loss font-bold">{deadActive.mark} 이 계좌로는 주문이 나가지 않습니다</span>
                <div className="mt-0.5">{deadActive.text}</div>
                <div className="mt-0.5 text-slate-400">
                  예약을 등록해도 조건이 도달할 때 이 증권사로 주문이 나가지 않으므로 등록을 막아 두었습니다 —
                  위 탭줄에서 다른 계좌를 고르시면 그대로 등록하실 수 있습니다.
                </div>
              </div>
            )}

            {/* ★고른 계좌가 국내 선물·옵션이면 등록하기 전에 말한다★ `deadActive` 와 다른
                사실이다 — 저쪽은 증권사가 아예 안 붙어 등록을 막지만, 여기는 붙는다.
                시세·잔고·조건 감시는 실제로 되고 막히는 것은 주문 전송 하나뿐이라
                [등록] 버튼을 막지 않는다(§178 — 되는 일까지 못 하게 하지 않는다).
                문구는 형제 폼(`StrategyForm`)·폰 등록 폼과 **같은 한 벌**에서 뽑는다. */}
            {liveOrderBlocked && (
              <div className="bg-warn/10 border border-warn/30 rounded p-2 text-xxs text-warn leading-relaxed">
                <b>{liveOrderBlocked.mark} 주문 미전송</b> — {liveOrderBlocked.text}
              </div>
            )}

            {/* ★계좌를 바꿔 비운 칸은 «비웠다»고 말한다 (§178)★ 조용히 지우면 고객은
                자기가 적어 둔 값(·미리 채워진 사이즈)이 아직 있다고 믿고 [등록] 을
                눌러 「종목 코드 입력」·「사이즈 입력」 만 읽고 ★왜 비었는지★ 를 끝까지
                모른다. 웹훅 폼과 **같은 문장·같은 색**이다(`assetSwitchNotice`). */}
            {switchNotice && (
              <div className="px-2 py-1.5 rounded border border-sky-500/30 bg-sky-500/15 text-xxs leading-relaxed text-sky-300">
                ↺ {switchNotice}
              </div>
            )}

            {/* 종목 */}
            <div className="grid grid-cols-2 gap-1">
              <input
                placeholder={ac === 'stock' ? '005930' : 'BTC/USDT'}
                value={symbol} onChange={(e) => setSymbol(e.target.value)}
                className="bg-navy-900 border border-navy-600 rounded px-2 py-1 text-xs text-slate-100 font-mono"
              />
              <input
                placeholder="종목명 (선택)"
                value={symbolName} onChange={(e) => setSymbolName(e.target.value)}
                className="bg-navy-900 border border-navy-600 rounded px-2 py-1 text-xs text-slate-100"
              />
            </div>

            {/* 종목 대조 결과 — 등록이 거절할 것을 [등록] 누르기 전에 같은 사유로 알린다.
                조회에 실패하면 '통과' 라고 말하지 않는다(모르는 것을 단정하지 않는다).
                ★다만 침묵으로 두지도 않는다★ 종전에는 실패 시 symCheck=null 로만 돌아가
                줄이 통째로 사라져, **아직 두 글자를 안 친 화면과 한 픽셀도 다르지 않았다** —
                대조를 했는지조차 알 수 없었다. 이제 모른다는 사실과 사유를 낮은 톤으로 남긴다
                (경고가 아니다 — 거절이 아니므로 등록을 막지 않는다). */}
            {(symChecking || symCheck || symCheckFail) && symbol.trim().length >= 2 && (
              symChecking ? (
                <div className="text-xxs text-slate-500">종목 확인 중…</div>
              ) : symCheck ? (
                symCheck.ok ? (
                  <div className="text-xxs text-success">
                    ✓ 종목 대조 통과
                    {symCheck.symbol.toUpperCase() !== symbol.trim().toUpperCase() && (
                      <span className="text-slate-400"> — <span className="font-mono text-slate-200">{symCheck.symbol}</span> 로 등록됩니다</span>
                    )}
                  </div>
                ) : (
                  <div className="bg-loss/10 border border-loss/30 rounded p-1.5 text-xxs text-loss leading-relaxed">
                    ⚠ {symCheck.reason}
                  </div>
                )
              ) : (
                <div className="text-xxs text-slate-400 leading-relaxed whitespace-pre-line">
                  {symCheckFail}
                </div>
              )
            )}

            {/* 진입 조건 */}
            {/* 2026-08-27: 지표 조건 3종(MACD골든·MA골든·볼린저하단)을 추가했다.
                백엔드·모바일은 진작 7종을 받는데 PC 폼만 4종이라, 데스크톱 고객은
                이 세 조건을 걸려면 폰을 꺼내야 했다. */}
            <div className="grid grid-cols-4 gap-1">
              {SCHEDULED_ENTRY_TYPES.map((spec) => (
                <button key={spec.id} onClick={() => pickEntryType(spec.id)}
                  className={`text-xxs py-1 rounded border ${entryType === spec.id ? 'bg-blue-600/30 border-blue-500 text-blue-300' : 'bg-navy-900 border-navy-600 text-slate-400'}`}>
                  {spec.button}
                </button>
              ))}
            </div>
            {/* 값칸은 **엔진이 그 값을 읽는 조건에만** 낸다 — MACD/볼린저에 칸을
                내면 넣은 숫자가 아무 데도 안 쓰인다. 대신 무엇으로 판정하는지 적는다. */}
            {scheduledEntryNeedsValue(entryType) && (
              <input
                placeholder={scheduledEntrySpec(entryType)?.valuePlaceholder ?? '진입 가격'}
                value={entryValue} onChange={(e) => setEntryValue(e.target.value)}
                type="number"
                className="w-full bg-navy-900 border border-navy-600 rounded px-2 py-1 text-xs text-slate-100 font-mono"
              />
            )}
            {scheduledEntrySpec(entryType)?.hint && (
              <div className="text-xxs text-slate-500 leading-relaxed">
                {scheduledEntrySpec(entryType)?.hint}
              </div>
            )}
            {/* ★이 계좌에서 영영 안 도는 지표 조건★ 서버가 [등록] 에서 400 으로 거절할
                조합을 ⟪누르기 전에⟫ 같은 말로 적는다(2026-10-09 · ᵈʳᵛ-ⁱⁿᵈᵏʳᵈʳᵛ) ·
                `break-words` 는 형제 줄(`ᵈʳᵛ-ᶜʰᵏⁿᵒᵗᵉᵇʳᵏ`)과 같은 까닭으로 둔다. */}
            {indicatorBlockNote && (
              <div className="text-xxs text-warn leading-relaxed break-words">
                {indicatorBlockNote}
              </div>
            )}

            {/* 사이즈 기준 선택 — 2026-07: 자산군의 호가통화만 허용.
                엔진이 krw/usdt 를 환산 없이 '금액'으로 동일 처리하므로 USDT 마켓에
                KRW 를 고르면 주문 규모가 환율배(~1,400배) 왜곡될 수 있음(백엔드도 검증). */}
            <div className="grid grid-cols-3 gap-1">
              {/* ★호가통화가 원화인 자산군은 KRW 를 고르게 한다★ 예전에는
                  `stock|crypto ? krw : usdt` 이분법이라 **국내 선물·옵션이
                  'USDT' 로 잡혔다.** 국내 파생은 원화 호가다 — 금액은 엔진이
                  환산 없이 같게 다뤄 무해했지만 화면이 틀린 통화를 말했다.
                  백엔드는 kr_futures/kr_options 에 krw 를 허용한다(us_stock·
                  spot·futures 만 krw 를 거부). */}
              {scheduledFormSizeChoices(ac).map((t) => (
                <button key={t} onClick={() => changeSizeType(t)}
                  className={`text-xxs py-1 rounded border ${sizeType === t ? 'bg-blue-600/30 border-blue-500 text-blue-300' : 'bg-navy-900 border-navy-600 text-slate-400'}`}>
                  {scheduledSizeUnitLabel(t, ac)}
                </button>
              ))}
            </div>

            {/* 사이즈 */}
            <div className="flex gap-1">
              <input
                placeholder={`사이즈 (${sizeUnit})`}
                value={entrySize} onChange={(e) => setEntrySize(e.target.value)}
                type="number" min="0"
                className="flex-1 bg-navy-900 border border-navy-600 rounded px-2 py-1 text-xs text-slate-100 font-mono"
              />
              <span className="bg-navy-900 border border-navy-600 rounded px-2 py-1 text-xs text-slate-300">{sizeUnit}</span>
            </div>

            {/* 매도 */}
            <div className="grid grid-cols-2 gap-1">
              <div className="bg-navy-900 rounded p-1.5">
                <div className="text-xxs text-slate-500">TP</div>
                <div className="flex items-center gap-1">
                  <span className="text-profit">+</span>
                  <input type="number" value={tp} onChange={(e) => setTp(e.target.value)}
                    className="flex-1 bg-transparent text-sm font-bold text-slate-100" />
                  <span className="text-xs text-slate-400">%</span>
                </div>
              </div>
              <div className="bg-navy-900 rounded p-1.5">
                <div className="text-xxs text-slate-500">SL</div>
                <div className="flex items-center gap-1">
                  <span className="text-loss">-</span>
                  <input type="number" value={sl} onChange={(e) => setSl(e.target.value)}
                    className="flex-1 bg-transparent text-sm font-bold text-slate-100" />
                  <span className="text-xs text-slate-400">%</span>
                </div>
              </div>
            </div>

            {/* 넣은 값이 엔진에서 **아예 평가되지 않는** 경우를 그 자리에서 말한다.
                실엔진은 `change_pct >= (take_profit_pct or 999)` ·
                `change_pct <= -abs(stop_loss_pct or 999)` 라
                (`scheduled_strategy_engine.py:536,545`) 값이 0 이면 그 조건이
                **영원히 안 걸린다.** 칸을 지우면 `Number('') === 0` 이고 백엔드에는
                하한 제약이 없어 422 도 안 난다 — 여태 고객은 손절 없는 포지션을
                등록하고도 어디서도 그 사실을 볼 수 없었다.
                ★값을 몰래 바꾸지 않는다★ 보내는 값은 입력한 그대로다(§178). */}
            {exitGateNotes({ takeProfitPct: tp, stopLossPct: sl }).map((n) => (
              <div key={n} className="text-warn text-xxs leading-relaxed">⚠ {n}</div>
            ))}

            <label className="flex items-center gap-1 text-xxs text-slate-400">
              <input type="checkbox" checked={useTrail} onChange={(e) => setUseTrail(e.target.checked)} />
              트레일링 스탑 사용
            </label>
            {useTrail && (
              <>
                <div className="grid grid-cols-2 gap-1">
                  <input type="number" value={trailArm} onChange={(e) => setTrailArm(e.target.value)}
                    placeholder="활성 +% (예: 0.5)"
                    className="bg-navy-900 border border-navy-600 rounded px-2 py-1 text-xs text-slate-100" />
                  {/* ★'거리 -%' 였다★ 그 안내가 음수 입력을 불렀는데, 거리가 음수면
                      엔진의 `trail_floor` 가 고점보다 위로 올라가 **발동하는 순간
                      곧바로 청산**된다(`scheduled_strategy_engine.py:552`).
                      부호는 고객이 넣는 것이 아니라 엔진이 붙인다. */}
                  <input type="number" value={trailDist} onChange={(e) => setTrailDist(e.target.value)}
                    placeholder="거리 % (예: 0.3)"
                    className="bg-navy-900 border border-navy-600 rounded px-2 py-1 text-xs text-slate-100" />
                </div>
                {/* 켰는데 실제로는 돌지 않는(또는 거꾸로 도는) 입력을 그 자리에서 말한다.
                    엔진은 두 값이 **모두 0 이 아닐 때만** 트레일링을 평가하고
                    (`scheduled_strategy_engine.py:549`), 백엔드에는 하한 제약이 없어
                    0·빈칸도 그대로 저장된다 — 여태 고객은 켰다고 믿는 트레일링이
                    한 번도 돌지 않아도 어디서도 그 사실을 볼 수 없었다.
                    ★값을 몰래 바꾸지 않는다★ 보내는 값은 입력한 그대로다. */}
                {trailingGateNote({ enabled: useTrail, armPct: trailArm, distancePct: trailDist }) && (
                  <div className="text-warn text-xxs leading-relaxed">
                    ⚠ {trailingGateNote({ enabled: useTrail, armPct: trailArm, distancePct: trailDist })}
                  </div>
                )}
              </>
            )}

            {/* 주문 접수 시간대(국내주식) — 엔진이 이 값으로 «몇 시까지 조건을 보고
                주문을 낼지» 를 가른다(`_kr_offhours_note` → `app/core/venues.py`).
                이 폼은 `createScheduled` 를 부르는 PC 다섯 곳 중 **마지막**으로 이
                필드를 안 보내던 자리였다 — 여기서 등록한 국내주식 전략은 전부 `auto`
                라 15:30 에 장이 닫힌 뒤에도 20:00 까지 주문이 나갔다.
                ★체결 거래소를 지정하는 칸이 아니다★ 어댑터는 `venue` 를 받지도
                않고 실제 체결 장소는 증권사가 정한다 — 그렇게 적으면 없는 기능을
                있다고 말하는 것이 된다(§178). 고를 값은 등록 폼(`StrategyForm`)과 같은
                `scheduledVenueFormChoices` 한 벌이 정한다 — **회원 여부와 무관하게**
                「NXT(08:00~20:00)」까지 세 칸이다(시간표를 여기서 다시 적지 않는다).
                위험은 바로 아래 `nxtVenueNote` 경고가 말한다. */}
            {ac === 'stock' && (
              <div className="flex gap-1 items-center">
                <span className="text-xxs text-slate-400">주문 접수</span>
                <select value={venuePick} onChange={(e) => setVenue(e.target.value as ScheduledVenueFormChoice)}
                  className="flex-1 bg-navy-900 border border-navy-600 rounded px-2 py-1 text-xs text-slate-100">
                  {venueChoices.map((c) => (
                    <option key={c} value={c}>{scheduledVenueChoiceLabel(c)}</option>
                  ))}
                </select>
              </div>
            )}
            {/* ★그 날만 시간표가 다른 날, 위 셀렉트의 숫자는 거짓이다★
                수능일(2026-11-19)에 KRX 는 10:00~16:30 · NXT·SOR 는 10:00~20:00 이다
                (`app/core/venues.py` `hours_on`). 그 날 셀렉트만 읽고 등록한 고객은
                ⑴ 08:00(또는 09:00)에 접수될 것으로 기다리고 ⑵ 「정규장만」 을 고르면
                15:30 에 끝난 줄 알고 **실제로 열려 있는 한 시간**을 안 쓴다.
                ★이 패널은 그 줄을 이미 손에 들고 있었다★ 위 `venueRows` 는 폼을 국내주식
                계좌로 연 동안에도 받아 두는 값이고(`wantNxtMembers`), 바로 아래
                저장된 전략 줄(`VenueRow`)은 2026-10-09 부터 그것으로 이 말을 한다 —
                **등록 폼만 그 값을 안 읽었다**. 형제 넷(`StrategyForm`·
                `RegisterConfirmModal`·`AIRecommendations`·`ImageProposeModal`)과
                자리·순서가 같다(셀렉트 → 이 줄 → `nxtVenueNote`).
                ★PC 가 날짜를 세지 않는다(§178)★ 서버 `hours_today` 를 그대로 옮기는
                `scheduledVenueTodayNote` 한 벌이다 — 평소와 같은 날·시간표를 모르는
                venue·아직 못 받은 회·그 줄이 응답에 없는 회는 **전부 0픽셀**이다. */}
            {ac === 'stock' && (() => {
              const todayNote = scheduledVenueTodayNote(ac, venuePick, venueRows)
              if (!todayNote) return null
              return (
                <p className="px-0.5 text-xxs leading-snug text-warn font-semibold break-words">{todayNote}</p>
              )
            })()}
            {/* ★고른 칸이 이 계좌의 증권사로 통하는지 대조해서 말한다★
                기본값 `auto`(SOR)는 20:00 까지 주문을 내는데, 그 계좌의 증권사가
                넥스트레이드 회원이 아니면 15:30 이후 주문이 거절되고 3연속이면
                서킷브레이커가 전략을 영구 정지시킨다. 판정은 `nxtVenueNote` 한 벌에
                있다 — 화면에서 계산하지 않는다. 회원 목록이 **아직 오는 중**이면
                한 글자도 안 그리고(깜빡이지 않게), **조회가 실패로 끝났으면**
                「확인하지 못했습니다」까지 말한다 — 회원인지 아닌지는 단정하지
                않는다(§178 · BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹ ⑴ᵛ). */}
            {ac === 'stock' && (() => {
              const note = nxtVenueNote({
                assetClass: ac,
                venue: venuePick,
                brokerType: active?.brokerType,
                members: nxtMembers,
                membersFailed: nxtMembersFailed,
                label: nxtVenueLabel(active),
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

            {/* 만료 */}
            <div className="flex gap-1 items-center">
              <span className="text-xxs text-slate-400">유효기간</span>
              <input type="number" value={expireDays} onChange={(e) => setExpireDays(e.target.value)}
                className="w-16 bg-navy-900 border border-navy-600 rounded px-2 py-1 text-xs text-slate-100 font-mono" />
              <span className="text-xxs text-slate-400">일 (최대 30)</span>
            </div>
            {/* 칸을 비우거나 1~30 을 벗어나면 **그 자리에서** 무슨 일이 되는지 말한다.
                싣는 식이 하한을 1 로 깎기 때문에 빈칸은 422 가 아니라 ★1일짜리 등록
                성공★ 이다 — 화면 기본도 서버 기본도 5일인데 그렇다. 형제 고지(손익·
                트레일링)와 같은 경고색 한 벌이고, 1~30 의 정수를 넣은 고객에게는
                ★0픽셀★ 이다. */}
            {scheduledExpireDaysNote(expireDays) && (
              <div className="text-warn text-xxs leading-relaxed">⚠ {scheduledExpireDaysNote(expireDays)}</div>
            )}

            {/* 법적 동의는 매일 1회 뜨는 DailyLaunchModal 로 일원화 — 폼 내 사전동의 체크/서명 블록 제거 */}

            {/* 등록 전 30일 미리보기 — 최근 30거래일 **실제 일봉**에 이 조건을
                그대로 적용하면 어땠는지. 여태 PC 고객은 등록해 봐야 알았다.
                실일봉을 못 받으면 숫자 대신 사유만 띄운다(§178). */}
            <button
              onClick={onPreview}
              disabled={previewing || !!previewBlockNote}
              className="w-full bg-navy-900 border border-blue-500/50 hover:border-blue-400 text-blue-300 text-xs font-bold py-1.5 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:border-blue-500/50"
            >
              {previewing ? '미리보기 조회 중...' : '🔍 30일 미리보기'}
            </button>

            {/* ★누르기 전에 말한다★ 이 계좌는 과거 일봉을 받아올 곳이 없어 눌러도
                숫자가 0개다 — 서버가 돌려주는 그 문장을 버튼 바로 아래에 둔다
                (2026-10-09 · ᵈʳᵛ-ⁱⁿᵈᵏʳᵖʳᵛ · 형제 폼 `StrategyForm` 과 같은 자리·같은 말).
                버튼은 같이 잠긴다 — 눌러도 이 문장으로 끝나므로 같은 말을 두 번
                읽히지 않는다(형제의 `strategyPreviewGate` 가 쓰는 그 규율).
                `break-words` 는 형제 줄(`ᵈʳᵛ-ᶜʰᵏⁿᵒᵗᵉᵇʳᵏ`)과 같은 까닭으로 둔다 —
                이 열은 고정 300px 이고 문장이 180자가 넘는다. */}
            {previewBlockNote && (
              <div className="bg-loss/10 border border-loss/40 rounded p-2 text-xxs text-loss leading-relaxed break-words">
                {previewBlockNote}
              </div>
            )}

            {previewMsg && !preview && !previewBlockNote && (
              <div className="bg-warn/10 border border-warn/30 rounded p-2 text-xxs text-warn leading-relaxed">
                ⚠ {previewMsg}
              </div>
            )}

            {preview && (
              <div className="bg-navy-900 border border-navy-600 rounded p-2 space-y-1">
                <div className="text-xxs text-slate-300 font-bold truncate">
                  {symbol.trim()} · {previewCond}
                </div>
                <div className="text-xxs text-slate-400">
                  실제 일봉 <span className="text-slate-200 font-mono">{preview.candles_count}</span>봉
                  {preview.first_date && preview.last_date && (
                    <span className="text-slate-500"> ({preview.first_date} ~ {preview.last_date})</span>
                  )}
                </div>
                {/* ★이 숫자가 등록될 전략의 것이 아닐 때 먼저 말한다★
                    미리보기(`scheduled_preview.py:464,468`)에는 `or 999` 가 없어
                    목표·손절이 0 이면 **진입 직후 곧바로 충족**으로 계산한다 —
                    실엔진은 그 조건을 아예 평가하지 않는다. 같은 입력으로 두 곳이
                    반대로 도는 유일한 자리다. 숫자는 그대로 두고 사유만 붙인다. */}
                {previewExitNote && (
                  <div className="text-warn text-xxs leading-relaxed">⚠ {previewExitNote}</div>
                )}
                {!preview.entry_hit ? (
                  <div className="text-xs text-slate-300">
                    진입 조건 <span className="text-warn font-bold">미달성</span>
                    <span className="text-slate-500">
                      {' '}— 이 기간에는 조건이 걸리지 않았습니다.{' '}
                      {scheduledEntryNeedsValue(entryType)
                        ? `${entryType === 'rsi_below' ? 'RSI 임계값' : entryType === 'ma_cross_up' ? '장기 MA 기간' : '임계가'}을 조정해 보세요.`
                        : '기간을 늘리거나 다른 종목으로 확인해 보세요.'}
                    </span>
                  </div>
                ) : (
                  <>
                    <div className="text-xs text-slate-300">
                      진입 <span className="font-mono text-slate-100">{preview.entered_at}</span>
                      <span className="text-slate-500"> @ </span>
                      <span className="font-mono text-slate-100">{scheduledPriceText(preview.entry_price, ac)}</span>
                    </div>
                    {preview.exited ? (
                      <>
                        <div className="text-xs text-slate-300">
                          청산 <span className="font-mono text-slate-100">{preview.exited_at}</span>
                          <span className="text-slate-500"> @ </span>
                          <span className="font-mono text-slate-100">{scheduledPriceText(preview.exit_price, ac)}</span>
                          <span className="text-slate-500"> · {scheduledPreviewExitLabel(preview.exit_reason)}</span>
                        </div>
                        <div className="text-xs">
                          손익{' '}
                          <span className={`font-bold ${preview.pnl_pct >= 0 ? 'text-profit' : 'text-loss'}`}>
                            {preview.pnl_pct >= 0 ? '+' : ''}{preview.pnl_pct.toFixed(2)}%
                          </span>
                          <span className="text-slate-500"> · 최대낙폭 {preview.max_drawdown_pct.toFixed(2)}% · 보유 {preview.days_in_position}일</span>
                        </div>
                      </>
                    ) : (
                      <div className="text-xs">
                        기간 종료 시점 <span className="text-slate-500">미청산(보유 중)</span> · 평가손익{' '}
                        <span className={`font-bold ${preview.pnl_pct >= 0 ? 'text-profit' : 'text-loss'}`}>
                          {preview.pnl_pct >= 0 ? '+' : ''}{preview.pnl_pct.toFixed(2)}%
                        </span>
                      </div>
                    )}
                  </>
                )}
                {/* 결과의 하루치 종가를 그대로 그린다. 여태 응답의 `daily[]` 를 버려서
                    고객은 "언제 진입해 언제 청산됐나" 를 날짜 문자열로만 읽었다.
                    임계가까지 얼마나 모자랐는지는 아예 볼 방법이 없었다. */}
                {preview.daily.length >= 2 && (
                  <PreviewPriceChart
                    daily={preview.daily}
                    entryHit={preview.entry_hit}
                    entryPrice={preview.entry_price}
                    exited={preview.exited}
                    exitPrice={preview.exit_price}
                    /* 임계가 선은 **가격 조건일 때만** 그린다. 즉시 진입에는 임계가가
                       없고, RSI 의 entry_value 는 0~100 임계라 가격 축에 얹으면
                       엉뚱한 자리에 선이 그어진다(모바일에서 이미 막은 함정). */
                    threshold={
                      entryType === 'price_below' || entryType === 'price_above'
                        ? Number(entryValue) || null
                        : null
                    }
                  />
                )}
                {/* 법적 — 과거 시세일 뿐 수익을 보장하지 않는다. 백엔드 문구를 그대로 쓴다. */}
                <div className="text-xxs text-slate-500 leading-relaxed border-t border-navy-700 pt-1">
                  ⚠ {preview.note}
                </div>
              </div>
            )}

            <button
              onClick={onSubmit}
              disabled={submitting || !!deadActive}
              title={deadActive ? `${deadActive.mark} 이 계좌로는 주문이 나가지 않습니다 — ${deadActive.text}` : undefined}
              className="w-full bg-alpha-500 hover:bg-alpha-600 text-white text-xs font-bold py-2 rounded-lg disabled:opacity-50"
            >
              {submitting ? '등록 중...' : deadActive ? `${deadActive.mark} 이 계좌로는 등록할 수 없습니다` : '✓ 전략 등록'}
            </button>
          </div>
        )}

        {/* ★서버가 목록을 잘랐으면 그 사실을 먼저 말한다★ 세 덩어리 어느 조건에도
            걸리지 않는 자리다 — 진행 200건 · 종료 0건인 계정에도 이 줄은 선다. */}
        {listCapNote && (
          <div role="status" className="bg-navy-800 rounded px-2 py-1 text-xxs text-slate-500">
            {listCapNote}
          </div>
        )}

        {/* 진행 중 */}
        <div>
          <div className="text-xxs text-slate-500 mb-1 flex items-center justify-between">
            <span>진행 중 ({active_items.length})</span>
            {/* 마지막 서버 동기화 시각 — 캐시 표시임을 정직하게 알림 */}
            {cacheUpdatedAt > 0 && (
              <span className="text-slate-600" title="마지막 서버 동기화 시각">
                동기화 {new Date(cacheUpdatedAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}
              </span>
            )}
          </div>
          {/* ★캐시가 있는데 최신 동기화가 실패한 경우★ 목록은 직전 값을 그대로 두되
              (지우면 고객이 걸어 둔 전략이 사라진 것처럼 보인다), 위의 「동기화 HH:MM」
              이 왜 안 움직이는지는 말한다. 성공하면 다음 폴링에서 이 줄이 사라진다. */}
          {loadFail && cacheUpdatedAt > 0 && (
            <div className="bg-navy-800 rounded px-2 py-1 mb-1 text-xxs text-warn">
              {loadFail.head}
              <span className="text-slate-500"> · 아래는 마지막으로 받은 목록입니다</span>
            </div>
          )}
          {active_items.length === 0 ? (
            loadFail && cacheUpdatedAt === 0 ? (
              /* ★한 번도 동기화된 적이 없다 — «없다» 고 말할 근거가 없다★ */
              <div className="bg-navy-800 rounded p-3 text-xxs text-center">
                <div className="text-warn">{loadFail.head}</div>
                <div className="text-slate-500 mt-1">{loadFail.detail}</div>
              </div>
            ) : (
              <div className="bg-navy-800 rounded p-3 text-xxs text-slate-500 text-center">진행 중인 전략 없음</div>
            )
          ) : (
            active_items.map((s) => (
              <div key={s.id} className="bg-navy-800 rounded p-2 mb-1 text-xxs">
                <div className="flex justify-between items-start">
                  <div>
                    <div className="text-slate-200 font-bold">{s.symbol_name || s.symbol}</div>
                    <div className="text-slate-500 font-mono">{s.symbol} · {s.asset_class}</div>
                  </div>
                  <div className="flex flex-col items-end gap-0.5">
                    {/* ★빈칸을 찍지 않는다(§178 · 2026-09-27)★ 표에 없는 상태는
                        저장값 그대로 적는다 — 폰 `scheduledStatusLabel` 과 같은 잣대다.
                        색도 없으면 `undefined` 가 className 에 박히므로 기본 칸을 준다. */}
                    {/* ★「분할매수 중」 만으로는 3회짜리 전략이 몇 조각 나갔는지 알 수 없었다
                        (2026-10-03 · 조각 ᵈʳᵛ-ˢᵖˡⁿˣᵃᵗ ㊂)★ 조각 수는 매매화면 「전략」 목록
                        (`StrategyRunList:600`)·폰 카드가 2026-09-27 부터 적는데 이 패널은
                        `split_buy_done` grep **0건** 이었다 — 같은 전략을 두 화면으로 보는
                        고객이 한쪽에서만 진행분을 읽었다.
                        ★판정은 그 두 화면과 같은 한 벌★ `splitTrancheProgressText` —
                        서버가 칸을 안 실어 보낸 회·분할을 안 쓴 전략(`count <= 1`)에는
                        한 글자도 안 붙는다(§178). */}
                    <div className={`px-1.5 py-0.5 rounded border ${STATUS_BADGE[s.status] ?? 'bg-slate-700 text-slate-300 border-slate-600'}`}>
                      {`${STATUS_LABEL[s.status] ?? s.status}${splitTrancheProgress(s) ? ` ${splitTrancheProgress(s)}` : ''}`}
                    </div>
                    {/* pending_entry = 서버 엔진이 장 시작·조건 도달 시 자동 매수 대기 중 */}
                    {s.status === 'pending_entry' && (
                      <div className="px-1.5 py-0.5 rounded border bg-warn/20 text-warn border-warn/40 whitespace-nowrap">
                        ⏳ 장 시작 자동매수 대기
                      </div>
                    )}
                  </div>
                </div>
                <div className="text-slate-400 mt-1">
                  {/* 표기는 `lib/scheduledEntry.ts` 한 곳에서 만든다 — 여기서
                      '가격 아니면 ≥' 로 단정하던 탓에 모바일에서 건 MACD·볼린저
                      전략이 PC 목록에 `≥ 0` 으로 보였다. */}
                  {/* ★조건검색식 진입은 '어느 조건식인지' 까지 적는다★
                      `entry_value` 가 가격이 아니라 조건식 ID 라 라벨은 여태
                      '조건검색식 충족' 한 마디였다. 서버가 이름을 내려줄 때만
                      끼운다 — 폰(`alpha-mobile`)과 같은 한 벌이다. */}
                  {finqConditionSavedLabel(
                    scheduledEntryLabel(s.entry_condition_type, s.entry_value, s.asset_class),
                    {
                      entryConditionType: s.entry_condition_type,
                      entryConditionName: s.entry_condition_name,
                      entryConditionMissing: s.entry_condition_missing,
                    },
                  )}
                  {/* ★보유선이 켜진 전략은 손절선으로 안 끊는다★ 엔진은 보유선이
                      0보다 크면 손절선을 **평가조차 하지 않는다**
                      (`scheduled_strategy_engine.py:541-546` 의 `if/elif`). 여기서
                      `SL -{stop_loss_pct}%` 를 그대로 찍던 탓에, 보유선 -5% 로 걸어 둔
                      전략이 목록에서는 `SL -1.5%` 로 보였다 — **얼마에서 끊기는지를
                      틀리게 말하는 자리다.** 전략 운용 목록(`StrategyRunList.tsx:336`)은
                      이미 나눠 찍는다. 보유선을 안 쓴 고객(대부분)의 화면은 한 글자도
                      안 바뀐다. */}
                  {' · '}{exitSavedTpText({ takeProfitPct: s.take_profit_pct })} / {exitSavedCutText({ stopLossPct: s.stop_loss_pct, holdLinePct: s.hold_line_pct })}
                </div>
                {/* ★이 전략이 ⟪언제 끝나는가⟫ — 돌고 있는 카드에는 0글자였다
                    (2026-10-14 · 조각 ᵈʳᵛ-ᵉˣᵖᵃᵗˡˢᵗ ㊀ · 소스로 셌다 · 추측 0건)★
                    이 패널이 `expires_at` 을 쥔 자리는 아래 **일시정지 카드** 하나뿐이고
                    (`scheduledPausedExpiryLine` · `status === 'paused'` 이고 복귀 대상이
                    `pending_entry` 인 회에만 열린다), 바로 위 「유효기간」 칸(`:1758`)은
                    ★등록 폼의 입력칸★(일 단위)이라 **이미 등록돼 돌고 있는 전략**이
                    언제 끝나는지는 한 글자도 말하지 않았다. 서버는 조회마다 그 값을
                    내려주고(`routes/scheduled_strategy.py` `_to_dict` · 컬럼이
                    `nullable=False`) 폰 카드·매매화면 「전략」 목록·전략 상세는 이미
                    적는다 — 이 카드만 비어 있었다.
                    ★그 날이 와도 청산 사유 열은 0글자다★ 엔진의 그 자리
                    (`scheduled_strategy_engine.py:4301`)는 `status = "expired"` 만 적고
                    `exit_reason` 은 안 적는다 — `exit_reason='expired'` 는 ⟪계정 잠금⟫
                    갈래(`license_service.py:273`)의 말이고 이 날짜와 무관하다(2026-10-15 에 쟀다).
                    ★낱말은 「만료」 다★ 폰 카드·「전략」 목록·전략 상세가 쓰는 그 글자다
                    (`scheduledExpiresAt.ts`). 같은 화면 위쪽 등록 폼의 「유효기간」은
                    ⟪며칠짜리로 만들까⟫ 를 묻는 입력칸이고 이 줄은 ⟪그래서 언제 끝나나⟫
                    라는 절대 시각이다 — 다른 것이므로 다른 낱말로 적고, 화면을 건너본
                    고객이 같은 사실을 같은 낱말로 읽게 맞춘다.
                    ★꼴·산술은 한 벌이다★ `lib/scheduledFailAt` 의 `scheduledExpiresLabel`
                    — KST 로 못 박아(서버는 UTC 를 넣는데 컬럼에 offset 이 없을 수 있다)
                    폰이 내는 글자와 한 글자도 다르지 않다. 화면 안에 사본 0개.
                    ★모르면 침묵한다★ 값이 없는 옛 행은 0픽셀이고, 날짜로 못 읽히면
                    원문 그대로 남긴다(`-` 로 덮으면 「만료가 없다」로 읽히는데 컬럼이
                    `nullable=False` 라 그것은 사실이 아니다).
                    ★상태로 거를 필요가 없다★ 이 map 은 `RUNNING_STATUSES` 넷만 들고
                    있어(`:1278`) 끝난 전략은 아래 「종료 내역」 이 따로 그린다 —
                    「전략」 목록의 `scheduledGroup(...) === 'active'` 와 같은 집합이다. */}
                {!!scheduledExpiresLabel(s.expires_at) && (
                  <div className="text-slate-500 mt-0.5">만료 {scheduledExpiresLabel(s.expires_at)}</div>
                )}
                {/* ★그 「만료 …」 가 ⟪이미 지난 시각⟫ 이면 그렇게 말한다
                    (2026-10-14 · 조각 ᵈʳᵛ-ᵉˣᵖᵃᵗˡˢᵗ ㊅-ⓐ · 소스로 셌다 · 추측 0건)★
                    바로 위 줄이 세운 「만료 09/30 15:30 KST」 는 ⟪이미 지난 시각⟫ 도 멀쩡한
                    앞날처럼 적었다 — 엔진의 자동 만료 문은 `status == "pending_entry"` 인
                    회에만 열려(`scheduled_strategy_engine.py:4296`) ★진입한 전략은 유효기간이
                    지나도 status 가 안 바뀐다★(`entered`·`entering`·`exiting` 이 그대로
                    `ACTIVE_STATUSES` · 이 map 이 든 넷 중 셋이다). 그런데 그 회에 엔진은
                    ★매수를 전부 막는다★ — `_expired_blocks_buy`(`:2133`) 가 진입(`:2335`)·
                    차수 추가매수(`:3128`)·분할매수(`:3620`) 세 자리에 걸린다. 그래서 이 카드의
                    「분할매수 중 1/3」 은 ★영영 나가지 않을 조각★ 을 계속 약속했고, 고객은
                    남은 조각을 기다리며 그 돈을 묶어 두었다.
                    ★판정·글말을 새로 짓지 않았다★ 매매화면 「전략」 목록·전략 상세가 부르는
                    그 한 벌(`lib/scheduledExpiredHolding`)을 그대로 부른다 — 사본이 둘이면
                    같은 전략을 두 화면으로 본 고객이 서로 다른 말을 듣는다.
                    ★자리는 「만료」 줄 바로 아래다★ 둘 다 ⟪유효기간⟫ 을 말하는 줄이고,
                    「전략」 목록·전략 상세가 그 둘을 둔 순서 그대로다. */}
                {(() => {
                  const expd = scheduledExpiredHoldingLine(s)
                  if (!expd) return null
                  return <div className="text-warn mt-0.5 leading-relaxed">{expd.text}</div>
                })()}
                {/* ★이 포지션을 ⟪언제부터 들고 있는가⟫ — 이 카드도 0글자였다
                    (2026-10-14 · 조각 ᵈʳᵛ-ᵉⁿᵗʳᶠˡᵈᵃᵗ ㊀ · 소스로 셌다 · 추측 0건)★
                    서버는 조회마다 `entry_filled_at` 을 내려주는데(`routes/scheduled_strategy.py`
                    `_to_dict`:287) 이 파일은 그 칸을 **한 번도 읽지 않았다** — 바로 위
                    「만료」 가 ⟪언제까지⟫ 를 말하기 시작한 지금, ⟪언제부터⟫ 만 비어 있다.
                    보유 기간은 고객이 ⟪지금 팔까⟫ 를 정할 때 먼저 보는 수다.
                    ★꼴·산술은 바로 위 줄과 한 벌★ `lib/scheduledFailAt` 의
                    `scheduledFilledAtLabel` — 둘 다 `kstStampOrRaw` 를 거쳐
                    「09/30 15:30 KST」 꼴이라 「전략」 목록·전략 상세·폰 카드와 한 글자도
                    다르지 않다. 화면 안에 사본 0개.
                    ★상태로 거를 필요가 없다★ 이 map 은 `RUNNING_STATUSES` 넷만 들고
                    있고, 그중 `pending_entry` 는 아직 체결 전이라 값이 `null` 이다 —
                    ★모르면 0픽셀★ 이라 그 카드에는 줄째 서지 않는다(「-」 로 덮지 않는다). */}
                {!!scheduledFilledAtLabel(s.entry_filled_at) && (
                  <div className="text-slate-500 mt-0.5">진입 {scheduledFilledAtLabel(s.entry_filled_at)}</div>
                )}
                {/* ★이 전략이 몇 시까지 주문을 내는지★ 서버는 전략마다 `venue` 를 가지고
                    그 값으로 접수 시간대를 가른다(krx 09:00~15:30 · nxt/auto 08:00~20:00,
                    `scheduled_strategy_engine.py:2044`). PC 는 그 값을 **한 번도 읽지 않았다**
                    — 상태바가 15:30 부터 「장 마감」이라 적는 동안 `auto` 전략은 20:00 까지
                    주문을 내고 있었고, 그 둘을 맞춰 볼 자리가 화면에 없었다. 국내주식이
                    아니거나 서버가 값을 안 주면 아무것도 그리지 않는다(§178). */}
                <VenueRow s={s} busy={venueBusyId === s.id} onPick={onPickVenue} venueRows={venueRows} />
                {/* ★가장 센 것을 맨 위에★ 자산군이 지원돼도 계좌가 죽어 있으면
                    조건감시조차 못 한다 — 아래 배지들보다 먼저 말해야 한다. */}
                <DeadRowNote s={s} instances={instances} />
                {/* ★그 거래소 설정이 이 계좌의 증권사로 통하는지★ 바로 위 「거래소」
                    줄은 몇 시까지 주문이 나가는지만 적는다 — 그 시간대가 이 계좌로
                    실제로 통하는지는 등록 폼에만 있었다(`b29b4f1cf`). 그 경고가
                    붙기 전에 만든 전략이 지금도 돌고 있다. */}
                <NxtRowNote s={s} instances={instances} members={nxtMembers} membersFailed={nxtFailureRowIds.has(s.id)} />
                {/* 실주문이 안 나가는 자산군(국내 선물·옵션)은 반드시 알린다.
                    조건감시는 도는데 주문만 안 나가므로, 이 배지가 없으면
                    고객은 '실행중' 표시만 보고 정상이라고 오해한다(§178). */}
                {(() => {
                  //: 판정·표식·문장을 여기서 다시 짓지 않는다 — 매매화면 「전략」 목록이
                  //:   같은 사실을 그리게 되었으므로(조각 ᵈʳᵛ-ˡᵛᵒˡˢᵗ) 사본이 둘이면
                  //:   같은 전략을 두 화면으로 본 고객이 서로 다른 말을 듣는다.
                  const lo = scheduledRowLiveOrderNote(s)
                  if (!lo) return null
                  return (
                    <div className="text-warn text-xxs mt-0.5">
                      {lo.mark} {lo.text}
                    </div>
                  )
                })()}
                {/* 인스턴스가 멈춰 있어도 예약매매는 계속 감시·주문한다.
                    화면이 인스턴스 '정지됨' 만 보여주면 고객은 아무것도 안
                    나간다고 믿는다 — 서버가 내려준 사실을 그대로 띄운다(§178). */}
                {!!s.instance_notice && (
                  <div className="text-warn text-xxs mt-0.5 leading-relaxed">
                    ⚠ {s.instance_notice}
                  </div>
                )}
                {/* 진입 조건으로 건 조건검색식이 **지워졌으면** 이 전략은 영영
                    사지 않는다 — 등록 뒤 삭제는 아무도 막지 않고, 엔진은 로그만
                    남기고 보류한다(`_finq_condition_met`). 서버가 사실을 내려줄
                    때만 뜬다(진입 전·종가매수 아님). 문구는 서버가 쓴다. */}
                {finqConditionSavedApplies({
                  entryConditionType: s.entry_condition_type,
                  entryConditionMissing: s.entry_condition_missing,
                  entryConditionNotice: s.entry_condition_notice,
                }) && (
                  <div className="text-warn text-xxs mt-0.5 leading-relaxed">
                    ⚠ {finqConditionSavedNote({
                      entryConditionType: s.entry_condition_type,
                      entryConditionMissing: s.entry_condition_missing,
                      entryConditionNotice: s.entry_condition_notice,
                    })}
                  </div>
                )}
                {/* ★위 진입조건 줄이 거짓말이 되는 경우(§178 · 조각 ᵈʳᵛ-ᵇᵃᶜˡᵈᵉᵗ)★
                    종가매수(`buy_at_close`)로 등록한 국내주식 전략에서 엔진은 그
                    진입조건을 **한 번도 평가하지 않는다** — 종가매수 분기가 진입을
                    실행하고 곧바로 `return` 한다(`scheduled_strategy_engine.py:4417~`) 고,
                    진입 가격(지정가)도 안 본다(`engine:2365~2366` 의
                    `"market" if buy_at_close`).
                    ★없던 사실이 아니다 — 이 패널에서 읽는 자리가 0곳이었다★ 목록 응답은
                    `buy_at_close`·`close_time_kst` 를 진작부터 싣고
                    (`routes/scheduled_strategy.py:266`·`:267`) PC DTO 도 칸을 선언해
                    뒀는데(`backend.ts:1960`) 이 파일은 그 grep **0건** 이었다
                    (2026-10-07 · 소스로 셌다) — 같은 전략을 매매화면 「전략」 목록
                    (`StrategyRunList.tsx`)에서 보면 ⚠ 가 서는데 이 예약매매 카드에서만
                    사라졌다. 폰 카드는 2026-08-27 부터 적고 있었다.
                    ★자리가 «바로 위 조건검색식 고지 다음» 인 근거★ 서버는 이 전략에
                    조건식 고지를 **일부러 끈다** — `not (buy_at_close and asset_class ==
                    "stock")`(`scheduled_strategy.py:456` · 「조건식이 없어도 매수는
                    나간다」). 즉 위 블록과 이 줄은 **같은 회에 함께 서지 않는다** — 이
                    줄이 그 빈자리에 선다. 그리고 ⛔(계좌가 안 붙음)·⚠(실주문 미전송)
                    처럼 «아예 한 건도 못 나간다» 는 하드한 사실은 그보다 위에 그대로
                    남는다(형제 조각 ᵈʳᵛ-ᵇʰᵃˡᵗᵈᵉᵗ 이 세운 그 순서다).
                    ★판정·문구는 셋이 같은 한 벌★ `lib/buyAtCloseSaved` — 새 낱말 0글자 ·
                    새 색 0개 · 새 조회 0회. 「위 진입조건」에 끼우는 이름은 이 화면에
                    **실제로 찍힌 글자**를 그대로 넘긴다(위 진입조건 줄이 쓰는 그
                    `finqConditionSavedLabel(scheduledEntryLabel(…))`).
                    ★바꾸기 칸 0개★ 읽기 한 줄뿐이고 저장된 값 0글자 바뀜.
                    ★모르면 침묵한다★ 구버전 서버가 칸을 안 주면(`undefined`) 0픽셀 —
                    `false` 를 「조건대로 삽니다」로 바꿔 적지 않는다(§178).
                    ★일시정지·끝난 목록에는 안 건다★ 그 한 벌이 `pending_entry` 만 보고
                    나머지는 스스로 침묵한다 — `paused_items` 는 전부 `status === 'paused'`
                    라 걸어도 영원히 0픽셀이고, 그게 옳다: 멈춘 전략은 엔진이 집지 않으니
                    마감 시각에 아무것도 사지 않는다. 「마감에 삽니다」는 거짓이 된다. */}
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
                  return <div className="text-warn text-xxs mt-0.5 leading-relaxed">⚠ {note}</div>
                })()}
                {/* ★「지금 왜 아무 일도 안 일어나는가」 — 이 목록에는 0곳이었다★
                    (2026-09-27 · 조각 ᵈʳᵛ-ᶜʰᵏʷᵃᵗᶜʰ⑵) 위의 ⚠ 줄들은 «못 나간다» 는
                    하드한 사실이라 먼저 서고, 이 줄은 그다음이다 — 대부분의 날에
                    고객이 읽는 것은 「조건 충족 대기」·「휴장 — 10/02(목) 09:00 부터
                    이어집니다」 쪽이다.
                    ★상태로 거른다(§178)★ 이 목록은 `RUNNING_STATUSES` 넷이고
                    `checkNoteWhileWatching` 도 정확히 그 넷이라 지금은 늘 참이다.
                    그래도 판정을 통과시키는 까닭은, 나중에 그 상수에 끝난 상태가
                    끼면 며칠 전 문장을 지금 상태처럼 적는 거짓이 되기 때문이다. */}
                {/* ★「신규매수가 막혀 있다」 — 이 목록에는 0곳이었다★
                    (2026-09-27 · 조각 ᵈʳᵛ-ᵇʰᵃˡᵗ²⑵) 매수정지 라우트는 진작부터 있고
                    (`scheduled_strategy.py:1536` `/halt-buy` · `:1557` `/resume-buy`)
                    목록 응답도 `buy_halted` 를 실어 보낸다(`:308`). 그런데 이 패널은
                    그 칸을 `git grep` 으로 **0곳** 읽었다 — 같은 PC 안에서 매매화면
                    '전략' 탭에는 「⏸ 매수정지」 배지가 뜨는데 이 화면에서는 그냥
                    「감시중」·「보유중」이라, 조건이 맞아도 안 사는 까닭 · 물타기가
                    안 나가는 까닭 · 남은 분할 조각이 안 나가는 까닭이 화면에 없었다.
                    ★자리는 여기다★ 위 ⚠ 줄들(실주문 미지원·인스턴스 정지)은 «아예
                    못 나간다» 는 하드한 사실이라 먼저 서고, 아래 「🔍 점검 진단」은
                    그 결과로 엔진이 적은 문장이다 — 「지금 매수만 막아 뒀다」는 그
                    사이에 선다(`ᵈʳᵛ-ᶜʰᵏʷᵃᵗᶜʰ⑵` 가 세운 잣대).
                    ★배지가 아니라 한 줄이다★ 매매화면 '전략' 탭은 풀이를 `title`
                    (마우스 툴팁)에 숨기는데, 이 카드에서 위 배지칸은 상태·자동매수
                    대기가 이미 쓰고 있고 옆 줄들이 모두 평문 한 줄이다 — 폰이 세운
                    `BUY_HALTED_LINE` 한 벌을 그대로 쓴다(새 어휘 0글자).
                    ★판정도 새로 짓지 않는다★ `buyHaltedLineText` 는 세 화면이 같은
                    몸을 쓴다. `true` 만 참으로 읽어 구버전 서버에는 한 글자도 안
                    적고(§178), 끝난 전략에는 안 적는다. `paused` 는 2026-09-28 부터
                    **문구를 갈라** 적는다(조각 ᵈʳᵛ-ʳᶜʸᶜ¹ ⓚ) — 이 map 은 `paused` 를
                    안 들고 있으니 그 줄은 아래 일시정지 카드가 그린다. */}
                {!!buyHaltedLineText(s.status, s.buy_halted) && (
                  <div className="text-warn text-xxs mt-0.5 leading-relaxed">
                    {buyHaltedLineText(s.status, s.buy_halted)}
                  </div>
                )}
                {checkNoteWhileWatching(s.status) && <CheckNoteRow s={s} />}
                {s.entry_fill_price > 0 && (
                  /* 체결이 실제로 확인된 경우에만 초록(체결)으로 보여준다.
                     확인 전이면 증권사가 '접수'만 한 상태이고 가격은 그 시점
                     현재가를 가정한 값이다 — 체결로 단정해 보여주면 안 된다(§178).
                     미확정은 실패가 아니라 "지정가가 아직 안 닿음" 이다.
                     구버전 서버는 이 필드를 안 주므로(undefined) 종전대로 표시한다. */
                  /* 판정·글자는 `lib/entryFillPending` 한 벌 — 전략 상세
                     (`StrategyPanel`)가 같은 것을 읽는다. 글자가 두 벌이 되면 같은
                     전략을 두 화면에서 본 고객이 어느 쪽이 체결인지 고를 수 없다. */
                  /* ★「접수됨」 으로 적을 회와 ⟪체결은 알고 가격만 모르는⟫ 회를 가른다
                      (2026-10-09 · 조각 ᵈʳᵛ-ᶠⁱˡˡˢʳᶜ)★ 서버가 `entry_fill_source` 로 그
                      갈림을 진작부터 내려줬다 — 잔고 교차확인·체결폴링·대사로 체결이
                      확정된 회는 주식이 **실제로 들어와 있다**. 그 회를 「접수됨」 으로
                      적으면 고객이 ⟪아직 안 샀다⟫ 로 읽어 손으로 한 번 더 살 수 있다.
                      그 회는 아래 갈래로 내려가 「진입 … @ 약 …」 + 「(체결가 확인 중)」
                      으로 선다 — 「@ 약 」·배지 글자는 한 벌에서 오고 새로 짓지 않는다. */
                  entryFillQtyPending(s.entry_fill_confirmed, s.entry_fill_source) ? (
                    <div className="text-slate-400 mt-0.5">
                      {ENTRY_FILL_PENDING_BADGE} {scheduledQtyText(s.entry_fill_qty, s.asset_class)} {ENTRY_FILL_PENDING_AT}{scheduledPriceText(s.entry_fill_price, s.asset_class)}
                      <span className="text-xxs ml-1">{ENTRY_FILL_PENDING_HINT}</span>
                    </div>
                  ) : (
                    <div className="text-profit mt-0.5">
                      진입 {scheduledQtyText(s.entry_fill_qty, s.asset_class)} {entryFillAtText(s.entry_fill_confirmed)}{scheduledPriceText(s.entry_fill_price, s.asset_class)}
                      {entryFillHintText(s.entry_fill_confirmed, s.entry_fill_source) && (
                        <span className="text-xxs ml-1 text-slate-500">
                          {entryFillHintText(s.entry_fill_confirmed, s.entry_fill_source)}
                        </span>
                      )}
                    </div>
                  )
                )}
                {/* ★「진입 N」 의 수가 ⟪진입 때 산 수⟫ 가 아닌 회★ 절반익절이 한 번
                    나가면 엔진이 그 자리에서 `entry_fill_qty` 를 깎는다
                    (`scheduled_strategy_engine.py:3371`) — 위 줄의 수가 바로 그 수다.
                    그런데 옆에 선 가격은 진입가 그대로라, 고객은 ⟪진입 때 50주를
                    샀다⟫ 로 읽거나 ⟪증권사가 반만 사 줬다⟫ 로 읽었다.
                    ★판정·글자를 새로 짓지 않는다★ 전략 상세·매매화면 「전략」 목록과
                    ★같은 한 벌★(`lib/halfSoldNote`)이다 — 글자가 두 벌이 되면 같은
                    전략을 두 화면에서 본 고객이 어느 수를 믿을지 고를 수 없다.
                    ★화면에 실제로 찍힌 글자만 넘긴다★ 체결이 확인된 회엔 이 카드가
                    「진입」 을 직접 찍지만, 접수만 된 회엔 「접수됨」 이라 그 글자가
                    화면에 없다 — 그럴 땐 칸 이름을 넘기지 않아 「위 수」 로 적힌다
                    (화면에 없는 칸 이름을 가리키지 않는다).
                    ★모르면 침묵한다(§178)★ 서버가 `half_sold` 를 안 주는 회(구버전)·
                    보유가 끝난 회·화면이 수를 안 찍는 회엔 0픽셀이다. */}
                {s.entry_fill_price > 0 && (() => {
                  const note = halfSoldEntryQtyNote({
                    halfSold: s.half_sold,
                    halfSellPct: s.half_sell_pct,
                    status: s.status,
                    qty: s.entry_fill_qty,
                    qtyLabel: entryFillQtyPending(s.entry_fill_confirmed, s.entry_fill_source) ? null : '진입',
                  })
                  if (!note) return null
                  return <div className="text-warn text-xxs mt-0.5 leading-relaxed">{note}</div>
                })()}
                {/* ★이 카드는 「진입 50주 @ 68,500」 을 찍어 두고 ⟪다음 물타기가 어떤
                    가격에서 나가는가⟫ 를 한 글자도 안 적었다 (2026-10-07 · 조각 ᵈʳᵛ-ᵈᶜᵃⁿˣᵗᵖˣ³)★
                    다음 차수는 `_dca_should_add`(`scheduled_strategy_engine.py:3119`) 가 참일
                    때만 나가고, 그 함수가 재는 기준은 ★「직전 차수 체결가」★ 다 —
                    `base = dca_last_fill_price or entry_fill_price`(`:3125`) ·
                    `base * (1 - dca_drop_pct/100)`(`:3127`). 2차가 체결되는 자리에서 엔진은
                    두 칸에 **서로 다른 값**을 적는다(`:3193`~`:3198` — 평단은 가중평균,
                    기준가는 그 차수의 체결가).
                    ★없던 사실이 아니다 — 이 패널에서 읽는 자리가 0곳이었다★ 조회 응답은
                    `dca_last_fill_price` 를 진작부터 싣는다(`routes/scheduled_strategy.py`
                    `_to_dict` · DTO `backend.ts:1967`). 그런데 이 파일은 그 grep **0건**
                    이었다(2026-10-07 · 소스로 셌다) — 같은 전략을 전략 상세
                    (`StrategyPanel.tsx`)·매매화면 「전략」 목록(`StrategyRunList.tsx:1020`)
                    에서 보면 ➕ 줄이 서는데 이 예약매매 카드에서만 사라졌다.
                    ★판정·식·문장은 그 둘과 같은 한 벌★ `lib/dcaNextTriggerNote` — 화면은
                    서버 칸을 넘기기만 하고 트리거를 다시 셈하지 않는다.
                    ★화면에 실제로 찍힌 글자만 넘긴다★ 이 카드에는 「평단」 이라는 글자가
                    **0개**(grep 0건)이고 같은 수를 위 줄이 「진입 … @ 가격」 으로 찍는다 —
                    그래서 칸 이름으로 「진입」 을 넘긴다. 체결 확인 전(「접수됨 … @ 약 …」)
                    에는 그 글자가 없고 가격도 가정값이라 이름을 넘기지 않아 「위에 찍힌
                    68,500원」 으로 적힌다(화면에 없는 칸 이름을 가리키지 않는다 · §178).
                    ★자리가 위 줄 바로 아래인 근거★ 문장의 「위 「진입」」 이 가리킬 글자가
                    늘 바로 위에 선다 — 같은 줄을 가리키는 절반매도 한 줄 다음이고,
                    아래 ⚠ 줄들(신용융자·한도초과)보다는 위다.
                    ★모르면 침묵한다★ `entered` 아닌 갈래·매수정지·회차 1 이하·하락 트리거
                    0·남은 차수 0·기준가 미확인은 **0픽셀** 이고 「곧 들어옵니다」 로 바꿔
                    적지 않는다(§178). ★바꾸기 칸 0개★ 읽기 한 줄뿐이고 저장된 값 0글자 바뀜. */}
                {s.entry_fill_price > 0 && (() => {
                  const note = dcaNextTriggerNote({
                    status: s.status,
                    buyHalted: s.buy_halted,
                    tiers: s.dca_max_tiers,
                    currentTier: s.dca_current_tier,
                    dropPct: s.dca_drop_pct,
                    lastFillPrice: s.dca_last_fill_price,
                    entryFillPrice: s.entry_fill_price,
                    assetClass: s.asset_class,
                    avgLabel: entryFillQtyPending(s.entry_fill_confirmed, s.entry_fill_source) ? null : '진입',
                  })
                  if (!note) return null
                  return <div className="text-sky-300 text-xxs mt-0.5 leading-relaxed">➕ {note}</div>
                })()}
                <ExitOrderTypeRowNote s={s} />
                <CreditRowNote s={s} />
                <CapOverrunBadge s={s} capAmount={buyCapAmount} />
                <TrailingGateBadge s={s} />
                <ExitGateBadge s={s} />
                {/* ★배지가 「분할매수 중 1/3」 까지 말한 뒤에도 «그래서 다음은 언제» 가
                    0글자였다 (2026-10-03 · 조각 ᵈʳᵛ-ˢᵖˡⁿˣᵃᵗ ㊂)★ 엔진은 조각을 체결할
                    때마다 다음 조각 시각을 제 손으로 적고(`scheduled_strategy_engine.py:3609`·
                    `:3842`) **그 시각에 닿기 전에는 아무것도 내지 않는다**
                    (`:4558`·`:4586` → `_due` · `:3477`). 간격은 고객이 등록 폼에서 「초」로
                    직접 적는 칸이고 **상한이 없다**(`StrategyForm:1370`·`:1378`) — 3600 을
                    적으면 조각 사이가 한 시간이다.
                    ★없던 사실이 아니다 — 이 패널에서 읽는 자리가 0곳이었다★ 조회 응답은
                    `split_next_at` 을 진작부터 싣는다(`routes/scheduled_strategy.py:_to_dict`
                    — 그 자리 주석이 「다음 조각이 언제인지를 알 길이 없었다」고 적어 둔 바로
                    그 칸이다). 그런데 이 파일은 그 grep **0건** 이었다 — 같은 전략을
                    매매화면 「전략」 목록(`StrategyRunList:1040`)·폰 카드
                    (`(tabs)/scheduled.tsx`)에서 보면 🕒 가 서는데 이 카드에서만 사라졌다.
                    ★엔진이 적는 «언제» 문장으로는 메워지지 않는다★ 바로 아래 「🔍 점검
                    진단」이 그리는 `last_check_note` 의 「… 부터 이어집니다」는 **휴장·접수
                    시간대 밖**에 걸린 회에만 쓰인다(`engine:4474`) — 장중에 간격을
                    기다리는 회에는 아무 문장도 안 남는다.
                    ★자리·순서는 매매화면 「전략」 목록과 같다★ 그 화면도 트레일링·목표선
                    게이트 다음, 종가청산 ⚠ 앞이다(`StrategyRunList:1040`) — 아래 ⚠/↻ 줄은
                    「돌 때 무엇이 함께 일어나는가」인데 이 줄은 「지금 무엇을 기다리고
                    있는가」다.
                    ★새 낱말 0글자 · 새 색 0개★ 「분할매수」·「분할매도」는 위 상태 배지가
                    찍는 그 글자(`STATUS_LABEL`), 색은 이 패널이 이미 쓰는 `text-sky-300`
                    (반복매매 줄과 같은 색).
                    ★바꾸기 칸 0개★ 읽기 한 줄뿐이고 저장된 값 0글자 바뀜.
                    ★모르면 침묵한다★ 분할을 안 쓴 전략·구버전 서버(칸 없음)·못 읽는
                    시각·남은 조각이 없는 회는 0픽셀 — 「곧 나갑니다」로 바꿔 적지
                    않는다(§178). `entering`·`exiting` 아닌 상태 전부에 0픽셀이라
                    아래 두 목록(일시정지·종료)에는 걸지 않았다 — 걸어도 영원히 0픽셀이고,
                    멈춘 전략에 「다음 조각」을 적으면 거짓이다. */}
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
                  return <div className="text-sky-300 text-xxs mt-0.5 leading-relaxed">🕒 {note}</div>
                })()}
                {/* ★위 「TP … / SL …」 두 칸이 전부가 아닌 또 하나의 경우(§178 · 조각 ᵈʳᵛ-ˢᵃᶜˡᵈᵉᵗ ㊁)★
                    종가청산(`sell_at_close`)으로 등록한 국내주식 전략은 그 두 선에 닿지
                    않아도 마감 시각이 지나면 **보유분 전량이 시장가로 청산된다**
                    (`scheduled_strategy_engine.py:4594~4597` — `exit_reason = "close_time"`).
                    ★없던 사실이 아니다 — 이 패널에서 읽는 자리가 0곳이었다★ 조회 응답은
                    `sell_at_close`·`close_time_kst` 를 진작부터 싣는다
                    (`routes/scheduled_strategy.py:262`·`:264` · DTO `backend.ts:1942`·`:1948`).
                    그런데 이 파일은 그 grep **0건** 이었다(2026-10-03 · 소스로 셌다) —
                    같은 전략을 매매화면 「전략」 목록(`StrategyRunList.tsx:1042`)·전략 상세
                    (`StrategyPanel.tsx`)에서 보면 ⚠ 가 서는데 이 예약매매 카드에서만
                    사라졌다. 폰 카드는 2026-08-27 부터 적고 있었다.
                    ★자리가 자동보유선 배지 «위» 인 근거★ 엔진이 보는 순서다 — 종가청산
                    분기(`:4595`)가 물타기(`:4608`)·자동보유선(`:4618`)보다 먼저다. 그래서
                    자동보유선을 켠 전략에도 이 고지가 참이다(목록이 두 줄을 세운 그 순서다).
                    ★「위」가 가리키는 이름은 이 화면에 실제로 찍힌 글자를 넘긴다★
                    바로 위 매도조건 줄이 쓰는 그 `exitSavedCutLabel`(「보유선」 또는 「손절」)
                    이다 — 목록이 넘기는 것과 같은 한 벌이라 문장이 갈라지지 않는다.
                    ★바꾸기 칸 0개★ 읽기 한 줄뿐이고 저장된 값 0글자 바뀜. 새 길목 0개 —
                    이미 내려오는 칸이다.
                    ★모르면 침묵한다★ 구버전 서버가 칸을 안 주면(`undefined`) 0픽셀 —
                    `false` 를 「밤을 넘겨 보유합니다」로 바꿔 적지 않는다(§178). 국내주식이
                    아니면 「저장돼 있지만 돌지 않습니다」로 적는다 — 엔진이 실제로 무시한다.
                    ★일시정지·끝난 전략에는 0픽셀이고, 그래서 아래 두 목록에는 안 걸었다★
                    그 한 벌이 `pending_entry`·`entered` 만 보고 나머지는 스스로 침묵한다.
                    `paused_items` 는 전부 `status === 'paused'` 라 이 줄을 걸어도 영원히
                    0픽셀이고, 그게 옳다 — 멈춘 전략은 엔진이 집지 않으니 마감 시각에
                    아무것도 팔지 않는다. 「마감에 청산됩니다」는 거짓이 된다(§178). */}
                {(() => {
                  const note = sellAtCloseSavedNote({
                    sellAtClose: s.sell_at_close,
                    assetClass: s.asset_class,
                    status: s.status,
                    closeTimeKst: s.close_time_kst,
                    autoHoldEnabled: s.auto_hold_enabled,
                    cutLabel: exitSavedCutLabel({ stopLossPct: s.stop_loss_pct, holdLinePct: s.hold_line_pct }),
                  })
                  if (!note) return null
                  return <div className="text-warn text-xxs mt-0.5 leading-relaxed">⚠ {note}</div>
                })()}
                <AutoHoldBadge s={s} />
                {/* ★위 줄들은 «지금 한 바퀴» 고 이 줄은 «몇 바퀴 더 도는가» 다 (조각 ᵈʳᵛ-ʳᶜʸᶜᵖⁿˡ)★
                    자리·순서는 PC 두 화면과 같다 — `AutoHoldBadge` 바로 다음이다
                    (`StrategyRunList.tsx` · `StrategyPanel.tsx`). 판정·문구·색은 한 벌이 쥔다. */}
                <RecursiveCycleRowNote s={s} />
                {/* ★위 줄들은 «지금 한 바퀴» 고 이 줄은 «몇 바퀴 더 도는가» 다 (조각 ᵈʳᵛ-ʳᶜʸᶜᵖⁿˡ)★
                    자리·순서는 PC 두 화면과 같다 — `AutoHoldBadge` 바로 다음이다
                    (`StrategyRunList.tsx` · `StrategyPanel.tsx`). 판정·문구·색은 한 벌이 쥔다. */}
                {/* ★위 「⏸ 매수정지」 줄을 읽은 고객이 손댈 자리 (2026-09-28 · 조각 ᵈʳᵛ-ʳᶜʸᶜ¹ ⓜ)★
                    이 카드에는 2026-09-27 부터 줄만 있고 끄는 버튼이 0곳이었다 — 도는
                    전략에도 없었다. 문·글자는 '전략' 탭과 같은 한 벌(`buyHaltToggleLabel`).
                    ★모양은 이 카드 관례다(새 컴포넌트 0개)★ 이 목록의 액션은 옆의
                    [취소] 와 같은 «밑줄 링크» 한 꼴이라 그 옆에 같은 꼴로 세운다 —
                    '전략' 탭처럼 채운 버튼을 넣으면 이 카드에서 유일하게 튀는 칸이 된다.
                    ★색으로 «지금 무엇이 열리는가» 를 가른다★ 푸는 쪽(누르면 매수가
                    열린다)은 브랜드색, 거는 쪽은 바로 위 매수정지 줄과 같은 `warn` —
                    어느 줄에 딸린 손잡이인지 눈으로 이어지게(조각 ⓛ 가 세운 잣대). */}
                {!!buyHaltToggleLabel(s.status, s.buy_halted) && (
                  <button
                    onClick={() => onHaltBuy(s)}
                    disabled={buyHaltId === s.id}
                    title={buyHaltedHintText(s.status, s.buy_halted)}
                    className={`mt-1 mr-2 text-xxs hover:underline disabled:opacity-50 ${
                      s.buy_halted === true ? 'text-alpha-400 font-bold' : 'text-warn'
                    }`}
                  >
                    {buyHaltId === s.id ? '처리 중...' : buyHaltToggleLabel(s.status, s.buy_halted)}
                  </button>
                )}
                <button onClick={() => onCancel(s)}
                  className="mt-1 text-xxs text-loss hover:underline">취소</button>
              </div>
            ))
          )}
        </div>

        {/* 일시정지 — paused 전략. 재개 버튼 + 정지 사유 뱃지 */}
        {paused_items.length > 0 && (
          <div>
            <div className="flex items-center justify-between mb-1">
              <div className="text-xxs text-slate-500">일시정지 ({paused_items.length})</div>
              {/* ★계좌와 함께 멈춘 것만 켠다★ 서킷브레이커·긴급정지·직접 멈춘 전략은
                  백엔드가 켜지 않고 건수만 돌려준다 — 그 건수를 결과 문장에 그대로 적는다.
                  ★이 목록은 한 계좌가 아니다★ 위 「일시정지 (N)」 은 내 **모든 계좌**의
                  전략을 함께 센다(`listScheduled` 는 계좌를 가리지 않는다). 이 버튼이 켜는
                  것은 **지금 보고 있는 계좌** 것뿐이라, 버튼에 계좌 이름과 **건수**를 적어
                  범위를 헷갈리지 않게 한다. 켤 것이 0건이면 아예 그리지 않는다
                  (`instanceResumeAllView` — 백엔드와 같은 잣대). */}
              {resumeAll.show ? (
                <button
                  onClick={onResumeAll}
                  disabled={resumingAll}
                  title={`「${active?.name}」 계좌를 [중지]/[일시정지] 하며 함께 멈춘 전략만 한 번에 켭니다. 연속 실패로 자동정지된 전략, 긴급정지된 전략, 직접 멈추신 전략은 켜지 않습니다.`}
                  className="text-xxs px-2 py-0.5 rounded bg-navy-700 text-slate-300 border border-navy-600 hover:bg-navy-600 disabled:opacity-50"
                >
                  {resumingAll ? '재개 중…' : resumeAll.buttonLabel}
                </button>
              ) : null}
            </div>
            {/* ★누른 뒤에 알던 것을 누르기 전에 말한다★ 계좌가 멈춰 있으면 백엔드는
                아무것도 켜지 않고 `instance_not_running` 을 준다 — 종전에는 그 사실을
                누르고 나서야 토스트로 읽었다. 막지는 않는다(서버가 판정한다). */}
            {resumeAll.notRunningNote ? (
              <div className="text-xxs text-warn mb-1 leading-snug">{resumeAll.notRunningNote}</div>
            ) : null}
            {paused_items.map((s) => {
              const isCircuit = s.exit_reason === 'circuit_breaker'
              const reason = cleanPauseNote(s.note)
              return (
                <div key={s.id} className="bg-navy-800 rounded p-2 mb-1 text-xxs border border-navy-600">
                  <div className="flex justify-between items-start">
                    <div>
                      <div className="text-slate-200 font-bold">{s.symbol_name || s.symbol}</div>
                      <div className="text-slate-500 font-mono">{s.symbol} · {s.asset_class}</div>
                    </div>
                    {/* 서킷브레이커 자동정지 → 경고색 긴급정지 뱃지 / 그 외 → 일반 일시정지 */}
                    {isCircuit ? (
                      <div
                        className="px-1.5 py-0.5 rounded border bg-warn/20 text-warn border-warn/40 whitespace-nowrap"
                        title={reason || '연속 실패로 자동 정지되었습니다'}
                      >
                        ⛔ 긴급정지(연속실패)
                      </div>
                    ) : (
                      <div
                        className="px-1.5 py-0.5 rounded border bg-slate-700 text-slate-300 border-slate-500 whitespace-nowrap"
                        title={reason || '일시정지 상태'}
                      >
                        ⏸ 일시정지
                      </div>
                    )}
                  </div>
                  {reason && (
                    <div className="text-slate-500 mt-1 leading-relaxed">{reason}</div>
                  )}
                  {/* ★점검 진단★ 엔진이 30초마다 평가하지만 대부분 아무 일도 하지
                      않고 끝난다. 그 사유를 보여주지 않으면 사용자는 "고장인지
                      대기인지" 구분할 수 없다(§178).
                      ★몸은 「진행 중」 목록과 한 벌이다★ 종전에는 이 블록이 이 자리에만
                      펼쳐져 있어 위 목록에 같은 줄이 0곳이었다(조각 ᵈʳᵛ-ᶜʰᵏʷᵃᵗᶜʰ⑵).
                      일시정지 카드는 상태로 거르지 않는다 — 이 목록이 곧 `paused` 다. */}
                  {/* ★[재개] 를 누르기 «전에» ⟪멈춰 있는 동안에도 유효기간이 흐른다⟫ 고 말한다
                      (2026-10-04 · 조각 ᵈʳᵛ-ᵖˢᵉˣᵖⁿᵗ · 소스로 셌다 · 추측 0건)★
                      `paused` 는 엔진의 `ACTIVE_STATUSES` 에 **없어서** 멈춘 동안에는
                      만료 판정이 안 도는데, `expires_at` 은 등록 때 박히는 **절대
                      시각**이라 그동안에도 그냥 지나간다(미루는 라우트 0개).
                      직전 조각(`18d57b4e2`)이 세운 400 은 ⟪이미 늦은 뒤⟫ 에 선다 —
                      그 전까지 이 카드도 「전략」 목록도 `expires_at` 을 **0글자**
                      적었다(DTO 는 진작 내려받고 있었다). 그래서 고객은 ⟪멈춰 두면
                      그동안은 안 센다⟫ 고 믿은 채 멈추고, 되돌릴 길이 없는 뒤에야
                      읽는다(만료를 미루는 길은 0개 — 새로 등록뿐이다).
                      ★막는 집합과 같게 말한다★ 판정이 복귀 자리를 백엔드와 같은
                      규칙으로 세어(`scheduled_resume_target`) `pending_entry` 인
                      회에만 적는다 — 보유분의 재개는 막히지 않는다. */}
                  {(() => {
                    const exp = scheduledPausedExpiryLine(s)
                    if (!exp) return null
                    return (
                      <div className={`mt-1 leading-relaxed ${exp.tone === 'loss' ? 'text-loss' : 'text-warn'}`}>
                        {exp.text}
                      </div>
                    )
                  })()}
                  {/* ★보유분을 들고 멈춘 전략은 바로 위 형제 줄이 0글자다 — 그 구멍을 메운다
                      (2026-10-14 · 조각 ᵈʳᵛ-ᵉˣᵖᵃᵗˡˢᵗ ㊅-ⓐ · 소스로 셌다 · 추측 0건)★
                      위 한 벌은 복귀 자리가 `pending_entry` 인 회에만 적는다
                      (`scheduledPausedExpiry.ts:102` — 보유분의 재개는 막히지 않으니까) ⇒
                      ★이미 사 둔 포지션을 들고 멈춘 전략★ 은 유효기간이 지나도 이 카드에서
                      0글자였다. 그 전략은 재개하면 `entered` 로 돌아가는데, 그 회에 엔진은
                      추가 매수를 전부 막는다(`_expired_blocks_buy`) — ★[재개] 를 누르기
                      전에★ 읽어야 하는 사실이다(매매화면 「전략」 목록·전략 상세는 이미 적는다).
                      ★두 줄이 함께 서지 않는다★ 두 판정이 복귀 자리로 서로를 가린다. */}
                  {(() => {
                    const expd = scheduledExpiredHoldingLine(s)
                    if (!expd) return null
                    return <div className="text-warn mt-1 leading-relaxed">{expd.text}</div>
                  })()}
                  {/* ★[재개] 를 누르기 «전에» 매수정지가 남아 있다고 말한다
                      (2026-09-28 · 조각 ᵈʳᵛ-ʳᶜʸᶜ¹ ⓚ · 백엔드를 셌다 · 추측 0건)★
                      `/pause`(`scheduled_strategy.py:1444`)·`/resume`(`:1495`) 도,
                      복귀 규칙 한 벌인 `resume_strategy_row`(`:1957`) 도 `buy_halted` 를
                      건드리지 않는다 — `False` 로 되돌리는 곳은 `/resume-buy` 하나뿐이다.
                      즉 매수정지해 둔 전략을 멈췄다가 재개하면 **신규매수는 계속 막힌
                      채로** 돌아오는데, 종전에는 이 카드도 위 목록도 그 사실을 0글자
                      적었다(판정이 `paused` 를 뺐다). 고객은 [재개] 를 누르고 「왜
                      아무것도 안 사나」를 다시 묻게 된다.
                      ★자리는 「🔍 점검 진단」 위다★ 위 문단이 세운 잣대 그대로 —
                      «재개하면 무엇이 그대로인가» 는 하드한 사실이고, 점검 진단은
                      엔진이 적은 문장이다. 문구는 `buyHaltedLineText` 가 고른다:
                      멈춘 줄에 「매도는 계속됩니다」를 적으면 거짓이다(§178). */}
                  {!!buyHaltedLineText(s.status, s.buy_halted) && (
                    <div className="text-warn mt-1 leading-relaxed">
                      {buyHaltedLineText(s.status, s.buy_halted)}
                    </div>
                  )}
                  <CheckNoteRow s={s} />
                  {isCircuit && (
                    <>
                      {/* #22: 실제 실패 사유(브로커 거부 메시지)를 그대로 노출 */}
                      {s.last_fail_reason && (
                        <div className="text-loss mt-1">
                          📌 마지막 실패 사유: {s.last_fail_reason}
                          {/* ★그 거절이 «몇 시»에 났는지★ 사유 문자열만으로는 장중 거절인지
                              15:30 이후 거절인지 가릴 수 없어, 바로 아래 「원인 확인 후
                              재개하세요」 를 확인할 방법이 없었다. 모르면 안 적는다(§178). */}
                          {scheduledFailAtLabel(s.last_fail_at) && (
                            <span className="ml-1 opacity-70">({scheduledFailAtLabel(s.last_fail_at)} 거절)</span>
                          )}
                        </div>
                      )}
                      <div className="text-warn mt-1">원인 확인 후 재개하세요.</div>
                    </>
                  )}
                  {/* ★멈춘 카드에도 «어느 거래소로 몇 시까지» 를 적는다 (BACKLOG ㋐-2ᵃ¹ᵃᵛ³ᵃ¹ᵃ¹)★
                      이 세 줄은 여태 「진행 중」 목록에만 있었다. 그런데 이 카드야말로
                      고객이 [재개] 를 누르기 «직전에» 보는 자리이고, 바로 위 배지가
                      ⛔ 긴급정지(연속실패) 인 전략은 **그 거절이 왜 쌓였는지** 가
                      여기 말고는 화면 어디에도 없다 — 「원인 확인 후 재개하세요」 만
                      적혀 있었다. 폰은 이미 멈춘 줄에도 그린다
                      (`scheduledGroup('paused') === 'active'` — `scheduled.tsx:664`),
                      그래서 두 화면이 갈려 있었다. 판정·문구는 한 벌 그대로 쓴다. */}
                  <VenueRow s={s} busy={venueBusyId === s.id} onPick={onPickVenue} venueRows={venueRows} />
                  {/* ★[재개] 를 누르기 «전에» 말한다★ 죽은 계좌의 예약은 재개해도
                      엔진이 broker 를 못 만들어 조건감시조차 못 한다 — 다시
                      「진행 중」이 되고 아무 일도 안 일어난다(§178). 버튼 자체는
                      안 막는다: 계좌가 되살아나면 그 예약은 그대로 유효하다. */}
                  <DeadRowNote s={s} instances={instances} />
                  {/* ★재개해도 같은 이유로 또 정지될 수 있다★ 위 거래소 줄은 몇 시까지
                      주문이 나가는지만 적는다 — 그 시간대가 이 계좌의 증권사로 통하는지는
                      「진행 중」 카드와 등록 폼에만 있었다. 죽은 계좌 줄에는 겹쳐 적지
                      않는다(컴포넌트가 스스로 가른다). */}
                  <NxtRowNote s={s} instances={instances} members={nxtMembers} membersFailed={nxtFailureRowIds.has(s.id)} />
                  <ExitOrderTypeRowNote s={s} />
                  <CreditRowNote s={s} />
                  <CapOverrunBadge s={s} capAmount={buyCapAmount} />
                  <TrailingGateBadge s={s} />
                  <ExitGateBadge s={s} />
                  <AutoHoldBadge s={s} />
                  {/* ★위 줄들은 «지금 한 바퀴» 고 이 줄은 «몇 바퀴 더 도는가» 다 (조각 ᵈʳᵛ-ʳᶜʸᶜᵖⁿˡ)★
                      자리·순서는 PC 두 화면과 같다 — `AutoHoldBadge` 바로 다음이다
                      (`StrategyRunList.tsx` · `StrategyPanel.tsx`). 판정·문구·색은 한 벌이 쥔다. */}
                  <RecursiveCycleRowNote s={s} />
                  {/* ★위 줄들은 «지금 한 바퀴» 고 이 줄은 «몇 바퀴 더 도는가» 다 (조각 ᵈʳᵛ-ʳᶜʸᶜᵖⁿˡ)★
                      자리·순서는 PC 두 화면과 같다 — `AutoHoldBadge` 바로 다음이다
                      (`StrategyRunList.tsx` · `StrategyPanel.tsx`). 판정·문구·색은 한 벌이 쥔다. */}
                  {/* ★[▶ 재개] 를 누르기 «전에» 풀 수 있게 한다 (2026-09-28 · 조각 ᵈʳᵛ-ʳᶜʸᶜ¹ ⓜ)★
                      위 매수정지 줄(조각 ⓚ)이 「재개하면 … 신규매수는 계속 막혀 있습니다」를
                      적는데 이 카드에는 그것을 끄는 버튼이 0곳이었다 — 고객은 먼저 [▶ 재개]
                      해서 도는 상태로 만든 뒤 매매화면 '전략' 탭으로 옮겨 가야 풀 수 있었고,
                      그 사이 엔진 한 바퀴(30초)는 매수가 막힌 채로 돌았다.
                      ★[▶ 재개] 와 헷갈리지 않게 글자도 색도 가른다(조각 ⓛ 가 세운 잣대)★
                      글자는 「재개」를 안 쓰고(`BUY_RESUME_PAUSED_LABEL` = 「🔓 매수정지 해제」),
                      색은 파란 [▶ 재개] 와 달리 매수정지 줄과 같은 `warn` 이다. 걸는 쪽은
                      판정이 아예 안 낸다 — 멈춘 전략에는 지금 막을 것이 0개다(§178).
                      ★위에 둔다★ 이 버튼은 [▶ 재개] 를 누르기 전에 하는 일이다. */}
                  {!!buyHaltToggleLabel(s.status, s.buy_halted) && (
                    <button
                      onClick={() => onHaltBuy(s)}
                      disabled={buyHaltId === s.id}
                      title={BUY_RESUME_PAUSED_HINT}
                      className="mt-1.5 w-full bg-warn/15 hover:bg-warn/25 text-warn border border-warn/30 text-xxs py-1.5 rounded disabled:opacity-50"
                    >
                      {buyHaltId === s.id ? '처리 중...' : buyHaltToggleLabel(s.status, s.buy_halted)}
                    </button>
                  )}
                  <button
                    onClick={() => onResume(s)}
                    disabled={resumingId === s.id}
                    className="mt-1.5 w-full bg-alpha-500 hover:bg-alpha-600 text-white text-xxs font-bold py-1.5 rounded disabled:opacity-50"
                  >
                    {resumingId === s.id ? '재개 중...' : '▶ 재개'}
                  </button>
                </div>
              )
            })}
          </div>
        )}

        {/* 종료 내역 */}
        {closed_items.length > 0 && (
          <div>
            <div className="text-xxs text-slate-500 mb-1">종료 ({closed_items.length})</div>
            {closed_items.slice(0, closedShown).map((s) => (
              <div key={s.id} className="bg-navy-800 rounded p-2 mb-1 text-xxs opacity-80">
                <div className="flex justify-between">
                  <div>
                    <div className="text-slate-200">{s.symbol_name || s.symbol}</div>
                    <div className="text-slate-500">{scheduledExitReasonLabel(s.exit_reason) || STATUS_LABEL[s.status]}</div>
                  </div>
                  <div className="text-right">
                    <div className={s.realized_pnl >= 0 ? 'text-profit font-mono' : 'text-loss font-mono'}>
                      {scheduledPnlText(s.realized_pnl, s.asset_class)}
                    </div>
                    <div className={s.realized_pnl_pct >= 0 ? 'text-profit text-xxs' : 'text-loss text-xxs'}>
                      {s.realized_pnl_pct >= 0 ? '+' : ''}{s.realized_pnl_pct.toFixed(2)}%
                    </div>
                  </div>
                </div>
                {/* ★청산이 아직 확인되지 않은 회는 그렇게 말한다(§178)★ 서버가
                    `exit_fill_confirmed:false` 를 실어 보내는데 이 표가 그 칸을 안 읽어,
                    접수만 된 매도의 «가정 가격으로 계산된» 실현손익이 확정된 수처럼 떠
                    있었다. 판정은 진입 줄과 같은 잣대 한 벌이다
                    (`lib/scheduledExitPending` · 폰 사본과 parity 검사로 묶여 있다). */}
                {exitPnlUnconfirmedNote(s.exit_fill_confirmed, s.exit_fill_source) && (
                  <div role="status" className="text-warn text-xxs mt-1 leading-relaxed">
                    ⚠ {exitPnlUnconfirmedNote(s.exit_fill_confirmed, s.exit_fill_source)}
                  </div>
                )}
                {/* ★「라이선스 만료·계정 정지」는 사유 이름일 뿐이다 — 할 일은 따로 말한다★
                    (2026-10-17 · 조각 ᵈʳᵛ-ᵉˣᵖʳᵈˡᶜⁿˢ ㊁) 서버가 인스턴스 쪽 안내에는
                    적어 두는 "다시 등록해야 한다 · 고객센터 번호" 가 이 줄에는 0글자였다. */}
                {scheduledExpiredDetailNote(s.exit_reason) && (
                  <div className="text-slate-500 text-xxs mt-1 leading-relaxed">
                    {scheduledExpiredDetailNote(s.exit_reason)}
                  </div>
                )}
              </div>
            ))}
            {/* ★잘렸으면 잘렸다고 말한다★ 헤더는 손에 든 건수를 찍는데 표는 10줄만
                그렸다(조각 ㋢). 서버를 다시 부를 것은 없다 — 배열이 이미 손에 있다. */}
            {closedMore && (
              <div className="mt-1 pt-1 border-t border-navy-700">
                <div role="status" className="text-xxs text-slate-500">{closedMore.note}</div>
                {/* ★더 늘릴 것이 없는 회에는 버튼이 안 선다★ 눌러도 아무 일이 없는
                    버튼을 내밀면 고객은 앱이 고장 난 줄 안다. (서버 캡은 이 꼬리줄이
                    아니라 패널 머리의 `listCapNote` 가 말한다 — 조각 ⁽¹²⁾ᵃ.) */}
                {closedMore.label !== null && closedMore.nextShown !== null && (
                  <button
                    type="button"
                    onClick={() => setClosedShown(closedMore.nextShown as number)}
                    className="mt-1 w-full text-xxs text-slate-300 bg-navy-900 hover:bg-navy-700 rounded py-1"
                  >
                    {closedMore.label}
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

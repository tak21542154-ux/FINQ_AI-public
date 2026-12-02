// 예약 매매 — ALPHA-LABEL 톤으로 보정
//   < 예약 매매 헤더
//   상단 탭: 진행 중 / 종료
//   리스트: 빨간 섹션 헤더 + 종목명 / 진입 조건 / 매도 조건 / 만료
//   하단 베이지 [+ 새 전략 등록] 버튼

import React, { useCallback, useEffect, useState } from 'react';
import { useFocusInterval } from '../../src/hooks/useFocusInterval';
import { useFocusEpoch } from '../../src/hooks/useFocusEpoch';
import { useTabRefresh } from '../../src/hooks/useTabRefresh';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Alert,
  ActivityIndicator,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Colors, FontSize, FontWeight, Spacing, Radius } from '@/constants/colors';
import api, { fetchConditions, scheduledEntryLabel, scheduledPnlText, scheduledPriceText, scheduledQtyText, type InstanceDto, type MyCondition, type ScheduledStrategyDto, type ScheduledPerformance } from '../../src/api/client';
import { Card, StatCard } from '../../src/ui';
import { loadScheduledCache, saveScheduledCache } from '../../src/services/scheduledCache';
import { pickFxNote, fxNoteTextToday } from '../../src/lib/fxNote';
import { autoHoldApplies, autoHoldNote, autoHoldSpecText } from '../../src/lib/autoHoldNote';
import { scheduledListView } from '../../src/lib/scheduledListState';
import { scheduledPerfView } from '../../src/lib/scheduledPerfState';
import { scheduledExtremeRows, scheduledExitReasonLabel } from '../../src/lib/scheduledBestWorst';
// ★「라이선스 만료·계정 정지」는 사유 이름일 뿐이다 — 할 일은 따로 말한다★
//   (2026-10-17 · 조각 ᵈʳᵛ-ᵉˣᵖʳᵈˡᶜⁿˢ ㊁ · PC·웹과 같은 한 벌)
import { scheduledExpiredDetailNote } from '../../src/lib/scheduledExpiredDetailNote';
import { exitPnlUnconfirmedNote } from '../../src/lib/scheduledExitPending';
import {
  EXIT_FILL_PRICE_LABEL,
  exitFillPriceHint,
  exitFillPricePending,
  exitFillPricePrefix,
  exitFillPriceShown,
} from '../../src/lib/scheduledExitFillPrice';
import { EXIT_FILLED_AT_LABEL, exitFilledAtText } from '../../src/lib/scheduledExitFilledAt';
import {
  entryFillAtPrefix,
  entryFillHintText,
  entryFillLabelText,
  entryFillQtyPending,
} from '../../src/lib/entryFillPending';
// 「체결 N @ 가격」 의 N 이 ⟪지금 남은 보유⟫ 라는 고지 — PC 한 벌의 사본이다
// (`alpha-desktop/src/lib/halfSoldNote.ts` · PC 목록·예약매매 패널이 같은 글자를 쓴다).
import { halfSellArmedNote, halfSoldEntryQtyNote } from '../../src/lib/halfSoldNote';
// 「하락폭 N%」 를 ⟪무엇에서 재는가⟫ 라고 말하는 한 벌 — PC 세 화면과 같은 사본이다
// (`alpha-desktop/src/lib/dcaNextTriggerNote.ts`).
import { dcaNextTriggerNote } from '../../src/lib/dcaNextTriggerNote';
import { scheduledCycleRow } from '../../src/lib/scheduledCycleSummary';
import { scheduledPaperNote } from '../../src/lib/scheduledPaperNote';
import { dcaCapOverrunNote, dcaDropGateApplies, dcaDropGateListNote, dcaPlanNote, dcaTierProgressNote } from '../../src/lib/dcaPlan';
// 환경설정 「종목당 매수금액 제한」 — 「시스템」 탭이 기기에 적어 둔 값을 ⟪읽기만⟫ 한다(새 서버 조회 0회).
import { loadSystemSettingsResult } from '../../src/store/settings';
import { exitOrderTypeSavedNote } from '../../src/lib/exitOrderTypeSaved';
import { creditStrategyNote } from '../../src/lib/creditStrategyNote';
import { recursiveCycleExhausted, recursiveCycleNote } from '../../src/lib/recursiveCycleNote';
import { trailingSavedGateApplies, trailingSavedGateNote } from '../../src/lib/trailingGate';
import { exitSavedCutText, exitSavedGateApplies, exitSavedGateNote, exitSavedTpText } from '../../src/lib/exitGate';
import { buyAtCloseSavedApplies, buyAtCloseSavedNote } from '../../src/lib/buyAtCloseSaved';
import { finqConditionRetargetApplies, finqConditionSavedApplies, finqConditionSavedLabel, finqConditionSavedNote } from '../../src/lib/finqConditionSaved';
import { sellAtCloseSavedApplies, sellAtCloseSavedNote } from '../../src/lib/sellAtCloseSaved';
import { apiErrorText } from '../../src/lib/apiErrorText';
import { openOrdersLeftNote, SCHEDULED_CANCEL_ORDERS_LEFT_TITLE } from '../../src/lib/openOrdersLeft';
import { scheduledCancelConfirmText } from '../../src/lib/scheduledCancelConfirm';
import { assetClassLabel } from '../../src/lib/assetClassLabel';
import { scheduledGroup, scheduledPausedView, scheduledStatusLabel } from '../../src/lib/scheduledPausedView';
import { BUY_HALTED_HINT, BUY_HALT_DONE_TEXT, buyResumeDoneText, buyHaltToggleLabel, buyHaltedLineText, checkNoteWhileWatching, scheduledRunSummary, splitTrancheProgressText } from '../../src/lib/scheduledRunSummary';
// 「다음 분할 조각이 «언제» 나가는가」 한 줄 — PC 매매화면 「전략」 목록과 **같은 한 벌**이다.
import { splitNextAtNote, SPLIT_NEXT_AT_LINE_HEIGHT } from '../../src/lib/splitNextAt';
import {
  instanceResumeStrategiesVerdict,
  instanceStopPausedGroups,
  RESUME_GROUPS_UNREADABLE_HINT,
  STRATEGY_RESUME_BUTTON_LABEL,
  type InstanceResumeGroup,
} from '../../src/lib/instanceResumeStrategies';
import { SCHEDULED_SCREEN_TITLE } from '../../src/lib/scheduledResumeGuide';
import { singleResumeWarning } from '../../src/lib/singleResumeWhileStopped';
import { scheduledRowDeadNotice, scheduledRowsNeedInstances } from '../../src/lib/scheduledRowDead';
import { scheduledRowNxtNote, scheduledRowNxtFailureRowIds, scheduledRowsNeedNxtMembers } from '../../src/lib/scheduledRowNxtNote';
import { shouldRereadOnFocus } from '../../src/lib/focusReread';
import { enginePulseText } from '../../src/lib/enginePulse';
import { retargetCondsHint } from '../../src/lib/conditionSearchGuide';
import {
  scheduledVenueText, scheduledVenueLine, scheduledVenueTodayNote,
  scheduledVenueEditChoices, scheduledVenueEditLabel, scheduledVenueCurrent,
  type ScheduledVenueId,
} from '../../src/lib/scheduledVenue';
import { scheduledFailAtLabel } from '../../src/lib/scheduledFailAt';
import { kstTimeLabel } from '../../src/lib/kstLabel';
import { scheduledExpiresText } from '../../src/lib/scheduledExpiresAt';
import {
  scheduledPausedExpiryLine,
  SCHEDULED_PAUSED_EXPIRY_LINE_HEIGHT,
} from '../../src/lib/scheduledPausedExpiry';
import {
  scheduledExpiredHoldingLine,
  SCHEDULED_EXPIRED_HOLDING_LINE_HEIGHT,
} from '../../src/lib/scheduledExpiredHolding';
import { brokerLabel } from '../../src/lib/brokerLabel';
import { scaledLineHeight } from '../../src/lib/scaledLineHeight';
import { SCHEDULED_PAUSE_LINE_HEIGHTS } from '../../src/lib/scheduledPauseLineHeight';
import { SCHEDULED_ROW_NOTICE_LINE_HEIGHTS } from '../../src/lib/scheduledRowNoticeLineHeight';
import { SCHEDULED_RUNNING_NOTE_LINE_HEIGHTS } from '../../src/lib/scheduledRunningNoteLineHeight';
import { SCHEDULED_CHECK_NOTE_LINE_HEIGHTS } from '../../src/lib/scheduledCheckNoteLineHeight';
import { SCHEDULED_RECURSIVE_CYCLE_LINE_HEIGHT } from '../../src/lib/scheduledRecursiveCycleLineHeight';
import { SCHEDULED_RETARGET_HINT_LINE_HEIGHT } from '../../src/lib/scheduledRetargetHintLineHeight';
import { SCHEDULED_VENUE_ROW_LINE_HEIGHT } from '../../src/lib/scheduledVenueRowLineHeight';
import { SCHEDULED_DCA_GATE_LINE_HEIGHT } from '../../src/lib/scheduledDcaGateLineHeight';
import { SCHEDULED_DCA_MONEY_LINE_HEIGHTS } from '../../src/lib/scheduledDcaMoneyLineHeight';
import { SCHEDULED_PERF_NOTE_LINE_HEIGHT } from '../../src/lib/scheduledPerfNoteLineHeight';
import { SCHEDULED_EXTREME_NAME_LINE_HEIGHT } from '../../src/lib/scheduledExtremeNameLineHeight';
import { SCHEDULED_PAUSED_RESUME_LINE_HEIGHTS } from '../../src/lib/scheduledPausedResumeLineHeight';

/**
 * 배너·안내문의 **사유 슬롯**에 넣을 마지막 말.
 * 이 화면의 세 사유(`listError`·`perfError`·`condsError`)는 전부 화면이 이미 쓴 문장
 * 뒤에 괄호로 붙는다 — 그래서 사유를 못 찾았을 때 할 말은 「무엇을 못 했다」가 아니라
 * **「사유를 못 받았다」** 여야 한다. 지어내지 않는다(§178).
 */
const REASON_UNKNOWN = '서버가 사유를 알려주지 않았습니다';

const STATUS_COLOR: Record<string, string> = {
  pending_entry: Colors.warning,
  entered: Colors.profit,
  paused: Colors.warning,    // 되돌릴 수 있는 정지 — 끝난 것(회색)과 색으로 구분한다
  exited: Colors.success,
  expired: Colors.neutral,
  cancelled: Colors.textMuted,
};

// 배지 문구는 `scheduledStatusLabel` 한 벌을 쓴다 — 여기 없는 상태에 빈칸을 찍지 않는다.

type Tab = 'active' | 'closed';

export default function ScheduledScreen() {
  // ★「왜 멈췄나」 상자 네 줄의 줄 높이를 글씨 배율만큼 같이 키운다★
  //   (`lib/scheduledPauseLineHeight`) 넷 다 fs 11 / lh 17 이라 145% 에서 환산비가
  //   1.066 으로 떨어져 윗줄 받침과 아랫줄 첫 획이 붙는다 — 원인을 읽다 말고 [전략
  //   재개]를 누르면 같은 이유로 또 연속 거절되어 다시 영구 정지된다.
  //   배율 1 인 고객 화면은 `scaledLineHeight` 가 그대로 돌려주므로 **0픽셀 변경**이다.
  const { fontScale } = useWindowDimensions();
  const pauseCircuitLH = { lineHeight: scaledLineHeight(SCHEDULED_PAUSE_LINE_HEIGHTS.pauseCircuit, fontScale) };
  const pauseReasonLH = { lineHeight: scaledLineHeight(SCHEDULED_PAUSE_LINE_HEIGHTS.pauseReason, fontScale) };
  const pauseFailLH = { lineHeight: scaledLineHeight(SCHEDULED_PAUSE_LINE_HEIGHTS.pauseFail, fontScale) };
  const pauseHintLH = { lineHeight: scaledLineHeight(SCHEDULED_PAUSE_LINE_HEIGHTS.pauseHint, fontScale) };
  // ★멈춘 전략의 「유효기간은 그동안에도 흐른다」 한 줄도 같이 키운다★ (`lib/scheduledPausedExpiry`)
  //   위 상자 **밖** · [전략 재개] 단추 바로 위에 서는 줄이다. 글자 생김새가
  //   `buyHaltedText` 와 같아(fs 11 · bold · 카드 직속 312px) 그 자리를 이미 잰 수를 쓴다.
  const pausedExpiryLH = { lineHeight: scaledLineHeight(SCHEDULED_PAUSED_EXPIRY_LINE_HEIGHT, fontScale) };
  // ★「유효기간이 지났는데 아직 들고 있다」 한 줄도 같이 키운다★ (`lib/scheduledExpiredHolding`)
  //   바로 위 줄과 **다른 회**에 선다(그 줄은 진입 전에 멈춘 전략 · 이 줄은 보유분을
  //   들고 만료된 전략) — 글자 생김새가 같아(fs 11 · bold · 카드 직속 312px) 같은 수다.
  const expiredHoldingLH = { lineHeight: scaledLineHeight(SCHEDULED_EXPIRED_HOLDING_LINE_HEIGHT, fontScale) };
  // ★「지금 무엇을 못 하고 있나」 세 줄도 같이 키운다★ (`lib/scheduledRowNoticeLineHeight`)
  //   위 상자는 **이미 멈춘** 전략이고, 이 셋은 배지가 「진행 중」인데 주문이 안 나가거나
  //   반쪽만 나가는 줄이다. `noLiveOrder`·`deadRow` 는 fs 11 / lh 16 이라 145% 환산비가
  //   **1.003** — 앞 상자(1.066)보다도 좁아 줄상자가 사실상 안 남는다.
  const buyHaltedLH = { lineHeight: scaledLineHeight(SCHEDULED_ROW_NOTICE_LINE_HEIGHTS.buyHalted, fontScale) };
  const splitNextAtLH = { lineHeight: scaledLineHeight(SPLIT_NEXT_AT_LINE_HEIGHT, fontScale) };
  const noLiveOrderLH = { lineHeight: scaledLineHeight(SCHEDULED_ROW_NOTICE_LINE_HEIGHTS.noLiveOrder, fontScale) };
  const deadRowLH = { lineHeight: scaledLineHeight(SCHEDULED_ROW_NOTICE_LINE_HEIGHTS.deadRow, fontScale) };
  // ★「지금 무엇이 되고 있나」 세 줄도 같이 키운다★ (`lib/scheduledRunningNoteLineHeight`)
  //   위 셋은 못 하고 있는 일을 말하고, 이 셋은 «지금 이렇게 돌고 있다» 를 말한다 — 경고
  //   상자가 안 씩워져 있고 색도 흐려서 붙어 읽히면 그냥 안 읽힌다. 셋 다 fs 11 / lh 16 이라
  //   145% 환산비가 **1.003** — `noLiveOrder`·`deadRow` 와 같은 수다.
  //   `nxtOk` 는 바로 위 `noLiveOrderLH` 와 **같은 삼항**의 반대편 갈래다 — 한쪽만 키우면 갈린다.
  const waitTextLH = { lineHeight: scaledLineHeight(SCHEDULED_RUNNING_NOTE_LINE_HEIGHTS.waitBanner, fontScale) };
  const sumNoteLH = { lineHeight: scaledLineHeight(SCHEDULED_RUNNING_NOTE_LINE_HEIGHTS.sumNote, fontScale) };
  const nxtOkLH = { lineHeight: scaledLineHeight(SCHEDULED_RUNNING_NOTE_LINE_HEIGHTS.nxtOk, fontScale) };
  // ★「왜 아직 안 샀나」 를 말하는 점검 진단 두 줄도 같이 키운다★ (`lib/scheduledCheckNoteLineHeight`)
  //   이 둘은 **서버가 만든 문장을 화면이 그대로 찍는** 자리라 이 화면에서 가장 긴 줄이 선다
  //   (`last_check_note` 는 VARCHAR(200)). 둘 다 fs 10 / lh 15 라 145% 환산비가 **1.034** 다.
  //   안쪽 폭은 둘이 다르다 — 🔍 는 `checkNoteBox` 안(296px)이고 ⚠ 는 `itemCard` 직속(312px)이다.
  const checkNoteLH = { lineHeight: scaledLineHeight(SCHEDULED_CHECK_NOTE_LINE_HEIGHTS.checkNote, fontScale) };
  const exitUnconfirmedLH = { lineHeight: scaledLineHeight(SCHEDULED_CHECK_NOTE_LINE_HEIGHTS.exitUnconfirmed, fontScale) };
  // ★「청산하면 몇 번 더 사나」 한 줄도 같이 키운다★ (`lib/scheduledRecursiveCycleLineHeight`)
  //   폰에는 전략 상세 화면이 없어 반복 한도를 다 채웠는지 볼 곳이 이 한 줄뿐이다.
  //   fs 11 / lh 16 이라 145% 환산비가 **1.003** — 위 `noLiveOrder`·`deadRow` 와 같은 수다.
  //   ↻ 갈래와 ✓ 갈래는 **같은 삼항**이라 폭도 글자도 같다 — 값을 하나로 든다.
  const recursiveCycleLH = { lineHeight: scaledLineHeight(SCHEDULED_RECURSIVE_CYCLE_LINE_HEIGHT, fontScale) };
  // ★「지워진 조건식을 어떻게 되살리나」 안내 줄도 같이 키운다★ (`lib/scheduledRetargetHintLineHeight`)
  //   폰에는 전략 상세 화면이 없어 멈춘 전략을 되살릴 길이 이 자리뿐이다.
  //   fs 11 / lh 16 이라 145% 환산비가 **1.003** — 위 `noLiveOrder`·`deadRow` 와 같은 수다.
  //   이 파일에서 **가장 여러 줄**이 되는 자리다(312px · 100% 3줄 → 145% 5줄).
  const retargetHintLH = { lineHeight: scaledLineHeight(SCHEDULED_RETARGET_HINT_LINE_HEIGHT, fontScale) };
  // ★「몇 시까지 주문을 내나」 를 말하는 거래소 줄도 같이 키운다★ (`lib/scheduledVenueRowLineHeight`)
  //   상태바가 15:30 부터 「장 마감」이라 적는 동안 `nxt`·`auto` 전략은 20:00 까지 주문을
  //   낸다 — 폰에서 그 사실을 읽을 자리는 이 한 줄뿐이다(폰에는 전략 상세 화면이 없다).
  //   fs 11 / lh 16 이라 145% 환산비가 **1.003** — 위 `noLiveOrder`·`deadRow` 와 같은 수다.
  //   312px 에서 실제로 서는 세 값(KRX·NXT·SOR)이 **전부 145% 에서 2줄**이 된다.
  const venueRowLH = { lineHeight: scaledLineHeight(SCHEDULED_VENUE_ROW_LINE_HEIGHT, fontScale) };
  // ★「돈이 왜 안 들어가고 있나」 상자 여덟 자리도 같이 키운다★ (`lib/scheduledDcaGateLineHeight`)
  //   저장은 됐는데 엔진이 그대로 돌지는 않는다는 사실을 적는 ⚠️ 상자다. fs 11 / lh 16 이라
  //   145% 환산비가 **1.003** — 위 `noLiveOrder`·`deadRow` 와 같은 수다.
  //   등록 폼(`app/scheduled-new.tsx`)이 **같은 값**을 쓴다 — 한쪽만 키우면 갈린다.
  const dcaGateLH = { lineHeight: scaledLineHeight(SCHEDULED_DCA_GATE_LINE_HEIGHT, fontScale) };
  // ★「물타기에 돈이 얼마나 들어가나」 두 줄도 같이 키운다★ (`lib/scheduledDcaMoneyLineHeight`)
  //   위 상자는 «돈이 왜 안 들어가나» 고, 이 둘은 «얼마가 들어가나» 다 — 폰에는 전략 상세
  //   화면이 없어 등록을 마친 고객이 그 액수를 다시 볼 곳은 이 두 줄뿐이다.
  //   셋 다 fs 11 / lh 16 이라 145% 환산비가 **1.003** — 위 상자와 같은 수다.
  //   `dcaTotal` 은 등록 폼(`app/scheduled-new.tsx`)이 **같은 값**을 쓴다 — 한쪽만 키우면 갈린다.
  const dcaTotalLH = { lineHeight: scaledLineHeight(SCHEDULED_DCA_MONEY_LINE_HEIGHTS.dcaTotal, fontScale) };
  const dcaTierLH = { lineHeight: scaledLineHeight(SCHEDULED_DCA_MONEY_LINE_HEIGHTS.dcaTier, fontScale) };
  //   `dcaNext` 는 ⟪다음 차수가 «어느 가격에» 들어오나⟫ 다 — 문장이 70자가 넘어
  //   **배율 1 에서도 이미 여러 줄**이라 줄 높이를 안 주면 기본 고객부터 붙는다.
  const dcaNextLH = { lineHeight: scaledLineHeight(SCHEDULED_DCA_MONEY_LINE_HEIGHTS.dcaNext, fontScale) };
  /* ★「전략 성과」 카드의 단서 셋도 같이 키운다★ (`lib/scheduledPerfNoteLineHeight`)
     `perfPaperNote`(모의투자 청산이 섞였다) · `perfFxNote`(적용 환율) · `perfNotice`
     (낡은 성과 · 조회 실패) 는 카드 맨 아래에 잇달아 서는 같은 흐린 단서 한 벌이고
     셋 다 fs 11 / lh 16 이라 145% 환산비가 **1.003** — 위 상자들과 같은 수다.
     바로 위 타일의 숫자가 «실계좌 것인가 · 확정 환율인가 · 지금 값인가» 를 가르는
     문장이라 붙어서 못 읽히면 고객이 그 수를 잘못 읽는다. */
  const perfNoteLH = { lineHeight: scaledLineHeight(SCHEDULED_PERF_NOTE_LINE_HEIGHT, fontScale) };
  /* ★「가장 잘된 / 가장 못된 청산」의 «어느 종목이 · 왜 잘렸나» 줄도 같이 키운다★
     (`lib/scheduledExtremeNameLineHeight`) 위 타일은 **합계만** 말한다 — 어느 종목이
     그 돈을 깎았고 그것이 손절선인지 자동보유선 이탈인지 급락 안전장치인지를 말하는
     자리는 폰에서 이 한 줄뿐이다(폰에는 전략 상세 화면이 0곳이다).
     ★이 자리는 «줄이 붙는» 꼴이 아니라 «한 줄조차 위아래가 잘리는» 꼴이다★
     `numberOfLines={1}` 이라 보이는 줄은 늘 하나인데 fs 11 / lh 16(밑수 1.4545)이라
     115% 에서 자연 줄상자 19 를 못 채워 −3px, 145% 는 −8px 잘렸다.
     ★§178 — 고친 뒤에도 115%·145% 는 −1px 남는다★ 밑수가 100% 줄상자 비와 정확히
     같아 여유가 0 이다(그 파일 머리주석에 수를 적었다). 8px → 1px 이지 0 이 아니다. */
  const extremeNameLH = { lineHeight: scaledLineHeight(SCHEDULED_EXTREME_NAME_LINE_HEIGHT, fontScale) };
  /* ★「멈춰 있다 · 전부 켜면 무슨 일이 나는가」 네 자리도 같이 키운다★
     (`lib/scheduledPausedResumeLineHeight`) 요약 카드의 일시정지·분할 진행중 고지
     (`sumPausedHead`·`sumPausedLine`)와 일괄 재개 상자의 안내·⚠ 줄
     (`resumeAllHint`·`resumeAllWarn`)이다. 넷 다 fs 11 / lh 17 이라 145% 환산비가
     **1.066** — 같은 화면 `pauseBox` 네 줄과 같은 수다.
     위 셋과 달리 이 넷은 **누르기 직전에 읽는 말**이다 — 무엇이 안 켜지는지, 계좌가
     꺼져 있어도 예약매매는 제 주기로 돌아 주문이 나갈 수 있다는 것을 붙어서 읽다 말면
     고객은 그걸 모른 채 「함께 멈춘 전략 N건 재개」를 누른다. */
  const sumPausedHeadLH = { lineHeight: scaledLineHeight(SCHEDULED_PAUSED_RESUME_LINE_HEIGHTS.sumPausedHead, fontScale) };
  const sumPausedLineLH = { lineHeight: scaledLineHeight(SCHEDULED_PAUSED_RESUME_LINE_HEIGHTS.sumPausedLine, fontScale) };
  const resumeAllHintLH = { lineHeight: scaledLineHeight(SCHEDULED_PAUSED_RESUME_LINE_HEIGHTS.resumeAllHint, fontScale) };
  const resumeAllWarnLH = { lineHeight: scaledLineHeight(SCHEDULED_PAUSED_RESUME_LINE_HEIGHTS.resumeAllWarn, fontScale) };
  const [items, setItems] = useState<ScheduledStrategyDto[]>([]);
  const [tab, setTab] = useState<Tab>('active');
  const [resumeId, setResumeId] = useState<number | null>(null);
  // 매수정지/해제를 누르는 중인 전략 — 같은 카드의 버튼만 잠근다(PC `busyId` 와 같은 꼴).
  const [buyHaltId, setBuyHaltId] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [perf, setPerf] = useState<ScheduledPerformance | null>(null);
  const [fromCache, setFromCache] = useState(false); // 현재 화면이 캐시(저장본) 표시 중인지
  const [attempted, setAttempted] = useState(false); // 목록 조회를 한 번이라도 끝냈는지
  const [fetched, setFetched] = useState(false);     // 마지막 조회가 성공했는지
  const [listError, setListError] = useState('');    // 마지막 조회 실패 사유(서버 문장)
  const [perfAttempted, setPerfAttempted] = useState(false); // 성과 조회를 한 번이라도 끝냈는지
  const [perfFetched, setPerfFetched] = useState(false);     // 마지막 성과 조회가 성공했는지
  const [perfError, setPerfError] = useState('');            // 마지막 성과 조회 실패 사유

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await api.listScheduled();
      const list = r.data || [];
      setItems(list);
      setFromCache(false);
      setFetched(true);
      setListError('');
      // 성공한 실데이터만 로컬 캐시에 저장 (다음 실행 시 빠른 첫 표시)
      saveScheduledCache(list);
    } catch (e: any) {
      // ★못 받은 것을 '예약한 전략이 없다' 로 단정하지 않는다(§178)★
      //   예전에는 여기서 빈 배열로 덮었다 — 그러면 캐시로 띄워 둔 목록까지 지워지고
      //   화면은 「진행중 (0)」·「진행중인 전략이 없습니다」를 계좌 사실처럼 찍었다.
      //   손에 든 목록은 그대로 두고 사유만 기록한다. 무엇을 그릴지는
      //   scheduledListView() 가 정한다.
      setFetched(false);
      // ★사유 칸에 영어를 싣지 않는다★ `scheduledListView()` 가 자기 문장 뒤에
      //   괄호로 덧붙이는 **사유 슬롯**이다. 날것을 넣으면 서버에 닿지도 못한 날
      //   「… (Network request failed)」가 그대로 떴다. `apiErrorText` 가
      //   접두사(`API Error: 500 — `)를 걷어내고 닿지 못한 갈래를 한국어로 바꾼다.
      setListError(apiErrorText(e, REASON_UNKNOWN));
    } finally {
      setAttempted(true);
    }
    try {
      const p = await api.getScheduledPerformance();
      setPerf(p.data);
      setPerfFetched(true);
      setPerfError('');
    } catch (e: any) {
      // ★못 받은 것을 '성과가 없다' 로 그리지 않는다(§178)★
      //   예전에는 여기서 setPerf(null) 로 손에 든 성과까지 버렸다 — 15초 폴링이라
      //   한 번만 끊겨도 「전략 성과」 카드가 말없이 사라졌고, 고객은 청산 기록이
      //   초기화된 줄 알았다. 들고 있는 값은 그대로 두고 사유만 기록한다.
      //   무엇을 그릴지는 scheduledPerfView() 가 정한다.
      setPerfFetched(false);
      setPerfError(apiErrorText(e, REASON_UNKNOWN));
    } finally {
      setPerfAttempted(true);
    }
    setLoading(false);
  }, []);

  // 마운트 시: 네트워크보다 먼저 캐시로 즉시 채워 첫 화면 지연 제거.
  //   (네트워크 응답 도착 시 load() 가 실데이터로 교체)
  useEffect(() => {
    let alive = true;
    (async () => {
      const cached = await loadScheduledCache();
      if (alive && cached && cached.items.length > 0) {
        setItems((prev) => (prev.length === 0 ? cached.items : prev));
        setFromCache(true); // 네트워크 성공 시 load() 에서 해제
      }
    })();
    return () => { alive = false; };
  }, []);

  // ★화면을 떠나면 멈춘다★ 돌아오면 즉시 한 번 맞춘다.
  useFocusInterval(load, 15000);

  // ★화면에 들어올 때마다 1씩 오른다★ 아래의 «한 번만 읽는» 목록(계좌·조건검색식)이
  //   이 수를 보고 딱 한 번 다시 읽는다. 폴링이 아니다 — 사람이 들어온 순간뿐이다.
  const focusEpoch = useFocusEpoch();

  /* ★당겨서 새로고침은 «못 읽은 것» 도 같이 다시 묻는다 (2026-09-26 · BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ)★
     종전에는 `load()` 로 예약 목록·성과만 다시 읽었다. 그래서 줄 아래에 「거래소 정보를
     받지 못해 … 확인하지 못했습니다」를 보고 **그것을 없애려고** 당긴 고객에게도 회원
     목록 조회가 한 번도 다시 나가지 않았다 — 붉은 글자는 그대로 남았다.
     계좌 목록이 «일괄 재개» 에서 하는 것과 같은 꼴로 epoch 를 무르게 한다. */
  const onRefresh = async () => {
    setRefreshing(true);
    setNxtMembersEpoch(-1);
    await load();
    setRefreshing(false);
  };
  /* ★상단줄 [새로고침] 이 이 화면에서도 돈다 — 조각 ᵈʳᵛ-ʰᵈʳˢᵘᵖ²²³★
     이 화면은 탭바에 안 보이는 탭(`href: null`)이지만 헤더는 «탭바에 보이는 다섯»과
     똑같은 것을 쓴다(`app/(tabs)/_layout.tsx` 의 `screenOptions.header`). 걸어 두지
     않으면 그 아이콘이 회색으로 잠긴 채 남는다 — 당겨서-새로고침은 있는데 위 버튼만
     죽어 있는 꼴이다. ★새 조회를 짓지 않았다★ 거는 것은 바로 위 `RefreshControl` 이
     이미 쓰는 그 함수 그대로다. */
  useTabRefresh(onRefresh);

  const onCancel = (s: ScheduledStrategyDto) => {
    // ★누르기 전에 «무엇이 남는지» 말한다 (2026-09-26 · BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ 남은 조각 ⑴)★
    //   종전에는 종목 이름 한 줄이었다 — `entered` 전략을 취소해도 이미 사 둔 물량은
    //   그대로 남고 익절·손절 감시만 사라지는데, 폰은 그 사실을 한 마디도 안 했다.
    //   PC 와 같은 한 벌을 쓴다(`src/lib/scheduledCancelConfirm.ts`).
    const confirmText = scheduledCancelConfirmText({
      symbol: s.symbol,
      symbolName: s.symbol_name,
      status: s.status,
      entryFillQty: s.entry_fill_qty,
      assetClass: s.asset_class,
    });
    Alert.alert('전략 취소', confirmText, [
      { text: '아니요', style: 'cancel' },
      {
        text: '취소', style: 'destructive',
        onPress: async () => {
          try {
            // ★응답을 버리지 않는다 (2026-09-13 · BACKLOG ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ¹ᶜ)★
            //   예약 취소는 전략 상태만 바꾼다 — 증권사에 이미 나간 지정가 주문은
            //   **그대로 살아 있다.** 종전에는 반환값을 받지도 않아서, 고객은
            //   주문이 남은 것을 화면 어디에서도 볼 수 없었다.
            const res = await api.cancelScheduled(s.id);
            const ordersLeftNote = openOrdersLeftNote(res.data);
            await load();
            // 목록을 먼저 맞춘 «뒤» 에 띄운다 — 카드가 사라지는 것과 겹치지 않게.
            if (ordersLeftNote) {
              Alert.alert(SCHEDULED_CANCEL_ORDERS_LEFT_TITLE, ordersLeftNote);
            }
          }
          catch (e: any) { Alert.alert('취소 실패', apiErrorText(e, '전략을 취소하지 못했습니다.')); }
        },
      },
    ]);
  };

  /**
   * ★매수정지/해제 — 폰에 이 손잡이가 0곳이었다★
   * (2026-09-27 · BACKLOG ᵈʳᵛ-ᵇʰᵃˡᵗ²⑴ · PC 는 `StrategyRunList:307` `handleHaltBuy`)
   * 직전 조각이 이 카드에 「⏸ 매수정지」 한 줄을 세워 고객은 「지금 신규매수가 막혀
   * 있다」를 폰에서 **알게는 됐지만**, `git grep 'halt-buy|resume-buy|haltBuy'` 로
   * 세면 부르는 자리가 PC 매매화면 하나뿐이라 **끌 수가 없었다** — PC 를 켜야 했다.
   *
   * ★일시정지와 섞지 않는다★ [전략 재개] 는 `paused`(매수·매도 둘 다 멈춘 것)를
   * 되돌리고, 이 손잡이는 신규매수만 여닫는다. 문·글자는 PC 와 한 벌이다.
   * ★200 이 아니면 성공처럼 보이게 하지 않는다(§178)★ 서버 사유를 그대로 띄우고
   * 목록은 건드리지 않는다 — 다시 읽어 실제 값으로 카드를 고친다(PC 와 같은 꼴).
   */
  const onToggleBuyHalt = async (s: ScheduledStrategyDto) => {
    const halt = s.buy_halted !== true;
    setBuyHaltId(s.id);
    try {
      if (halt) await api.haltBuyScheduled(s.id);
      else await api.resumeBuyScheduled(s.id);
      await load();
      const name = s.symbol_name || s.symbol;
      if (halt) Alert.alert(BUY_HALT_DONE_TEXT, `${name} · ${BUY_HALTED_HINT}`);
      // ★멈춰 둔 전략에는 「매수 재개됨」이라고 안 적는다(2026-09-28 · 조각 ⓛ · §178)★
      //   글자는 PC 와 한 벌(`buyResumeDoneText`)이 고른다.
      else Alert.alert(buyResumeDoneText(s.status), name);
    } catch (e: any) {
      Alert.alert(
        `${halt ? '매수정지' : '매수재개'} 실패`,
        apiErrorText(e, '잠시 후 다시 시도해주세요.'),
      );
    } finally {
      setBuyHaltId(null);
    }
  };

  // ── 재개 — paused 만 가능. 실패는 서버 사유를 그대로 띄운다(§178). ───────────
  const doResume = async (s: ScheduledStrategyDto) => {
    setResumeId(s.id);
    try {
      await api.resumeScheduled(s.id);
      await load();
      Alert.alert('전략 재개됨', `${s.symbol_name || s.symbol} 의 감시를 다시 시작했습니다.`);
    } catch (e: any) {
      Alert.alert('재개 실패', apiErrorText(e, '전략을 재개하지 못했습니다.'));
    } finally {
      setResumeId(null);
    }
  };

  /**
   * ★멈춰 있는 계좌에서 전략 하나를 켜는 것은 «일괄 재개가 막는 바로 그 일» 이다★
   * (2026-09-17) 백엔드 일괄 재개는 계좌가 `running` 이 아니면 아무것도 켜지 않고
   * 「화면은 중지인데 주문이 나간다」고 사유를 돌려준다. 그런데 전략별 재개 라우트에는
   * 그 검사가 **한 줄도 없고**, 이 화면은 일괄 재개가 막혔을 때 오히려
   * 「전략별 [전략 재개] 를 눌러 주세요」라고 안내하고 있었다 — 위험하다고 적어 둔
   * 자리를 피해 그 위험으로 고객을 보낸 셈이다.
   * ★막지 않는다★ 서버가 허용하는 일이고, 보유 종목의 청산 감시를 되살려야 하는
   * 자리가 있다. 누르기 전에 사실을 말하고 고객이 고른다.
   * ★계좌 상태를 모르면 한 글자도 안 띄운다(§178)★ 판정은 lib 한 곳에서만 만든다.
   *
   * ★계좌를 «못 읽은» 갈래가 가장 조용했다 (2026-09-17 · BACKLOG ˢʳˢ-c)★ 조회가
   * 실패하면 일괄 재개 버튼이 사라지고, 화면은 그 자리에서 「아래에서 전략별로
   * [전략 재개] 를 눌러 주세요」라고 안내했다. 그런데 계좌 상태를 모르니 위 경고는
   * 안 뜬다 — 가장 모르는 상태에서 가장 아무 말 없이 주문이 나갈 수 있는 길로 고객을
   * 보낸 셈이다. 사유(`instsError`)를 함께 넘겨 「모른다」고 말하게 한다.
   *   («아직 안 읽음» 과 «읽다 실패» 는 다르다 — 전자는 사유가 빈 문자열이라 종전대로
   *    한 글자도 안 뜬다.)
   */
  const onResume = (s: ScheduledStrategyDto) => {
    const warn = singleResumeWarning({
      instanceId: s.instance_id,
      instances: insts,
      symbolLabel: s.symbol_name || s.symbol,
      instancesError: instsError,
    });
    if (!warn) { void doResume(s); return; }
    Alert.alert(warn.title, warn.text, [
      { text: '취소', style: 'cancel' },
      { text: warn.confirmLabel, onPress: () => { void doResume(s); } },
    ]);
  };

  // ── 주문 접수 거래소 다시 지정 — 폰에는 이 길이 0건이었다(BACKLOG ㋐-2ᵃ¹ᵃᵛ³ᵃ¹ᵃ²ᵃ) ──
  //   등록 폼이 여태 `venue` 를 안 보낸 전략은 전부 `auto` 라 15:30 뒤에도 20:00 까지
  //   주문을 낸다. 그것을 정규장으로 좁히려면 폰 고객은 **살아 있는 전략을 취소하고
  //   처음부터 다시 등록**하는 수밖에 없었다.
  //   ★좁히는 쪽은 그냥 바꾼다★ 바뀌는 것은 접수 시간대 하나뿐이고 되돌릴 수
  //   있다(취소와 다르다). 종목·수량·진입·익절·손절·만기는 그대로다.
  //   ★넓히는 쪽(nxt·auto)은 누르기 «전에» 묻는다 (2026-09-25 · BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹)★
  //   이제 비회원 증권사 계좌에서도 `NXT` 칸이 선다(등록 폼과 같은 잣대 —
  //   `scheduledVenue.ts` 머리말). 그 칸을 누르면 15:30 이후 주문이 거절될 수 있고
  //   **3연속이면 전략이 영구 정지**돼 다시 안 켜진다 — 그것은 되돌릴 수 없다.
  //   등록 폼은 보내기 전에 경고를 읽게 하는데, 줄 아래 경고(`scheduledRowNxtNote`)는
  //   **저장된 값**을 말하므로 바꾼 뒤에야 뜬다. 그래서 바꾸려는 값으로 같은 한 벌을
  //   먼저 물어 보고, 경고가 나오면 `onResume` 과 같은 꼴로 확인을 받는다.
  //   ★경고가 없으면 종전과 한 칸도 다르지 않다★ `krx`(좁히는 쪽)·회원 계좌·모의
  //   계좌·회원 목록을 아직 못 받은 회에는 한 번도 안 묻는다(§178 — 모르면 겁주지 않는다).
  //   ★실패를 삼키지 않는다(§178)★ 서버가 막는 갈래가 있다(국내주식 아님·이미 종료).
  //   실패해도 목록을 다시 읽어 **서버가 가진 값**으로 화면을 되돌린다.
  const onPickVenue = (s: ScheduledStrategyDto, venue: ScheduledVenueId) => {
    const note = scheduledRowNxtNote({
      assetClass: s.asset_class,
      venue,
      instanceId: s.instance_id,
      instances: insts,
      members: nxtMembers,
      label: brokerLabel,
      // ★확인창은 «누를 때 한 번» 이라 줄 목록과 달리 그대로 넘긴다★ 목록을 못 받은
      //   채 넓히는 쪽(auto·nxt)으로 바꾸면 회원인지 모르는 채로 20:00 까지 주문을
      //   내게 된다 — 되돌릴 수 없는 3연속 정지가 걸린 자리다(§178).
      membersFailed: nxtMembersFailed,
    });
    if (note?.tone !== 'warn') { void doPickVenue(s, venue); return; }
    Alert.alert('이 거래소로 바꿀까요?', note.text, [
      { text: '취소', style: 'cancel' },
      { text: '그래도 바꾼다', onPress: () => { void doPickVenue(s, venue); } },
    ]);
  };

  const doPickVenue = async (s: ScheduledStrategyDto, venue: ScheduledVenueId) => {
    setVenueBusyId(s.id);
    try {
      await api.retargetScheduledVenue(s.id, venue);
      await load();
      Alert.alert('주문 접수 시간대 변경됨', `${s.symbol_name || s.symbol} · ${scheduledVenueEditLabel(venue)}`);
    } catch (e: any) {
      Alert.alert('거래소 변경 실패', apiErrorText(e, '주문 접수 거래소를 바꾸지 못했습니다.'));
      await load();
    } finally {
      setVenueBusyId(null);
    }
  };

  const perfView = scheduledPerfView({
    attempted: perfAttempted,
    fetched: perfFetched,
    errorText: perfError,
    perf,
  });

  const listView = scheduledListView({
    attempted,
    fetched,
    errorText: listError,
    fromCache,
    itemCount: items.length,
  });

  // ★일시정지는 '종료' 가 아니다★ 되돌릴 수 있는 정지(`paused`)를 종료 묶음에 넣으면
  //   고객은 전략이 끝난 줄 알고 같은 것을 새로 등록한다. 판정은 한 벌로 둔다.
  const active = items.filter((i) => scheduledGroup(i.status) === 'active');
  const closed = items.filter((i) => scheduledGroup(i.status) === 'closed');

  // 요약 세 칸(감시중 · 보유중 · 총 투입) — PC 매매화면 '전략' 탭과 같은 잣대.
  // ★세어 본 적이 없으면 그리지 않는다★ 아래 렌더에서 `listView.showCounts` 로 막는다.
  const runSummary = scheduledRunSummary(items);
  const rows = tab === 'active' ? active : closed;

  // ── 계좌와 «함께 멈춘» 전략을 한 번에 다시 켜기 (2026-09-06 조각 ⓠ-1ᵖ) ────────
  //   ★PC 는 있고 폰에만 없었다★ 계좌를 [중지]/[일시정지] 하면 그 계좌 전략이 한꺼번에
  //   paused 가 되는데, 폰에서 되살리는 길은 카드마다 [전략 재개] 를 한 건씩 누르는
  //   것뿐이었다. 열 개를 걸어 둔 고객은 열 번을 눌러야 했고, 하나를 빠뜨리면 그
  //   종목만 조용히 멈춘 채 남았다.
  //   ★이 목록은 한 계좌가 아니다★ `listScheduled` 는 계좌를 가리지 않아 내 모든
  //   계좌의 전략을 함께 준다 — 그래서 계좌별로 세고 버튼에 계좌 이름을 적는다.
  //   판정은 `lib/instanceResumeStrategies` 한 곳에서만 만든다.
  const [insts, setInsts] = useState<InstanceDto[] | null>(null);
  const [instsError, setInstsError] = useState('');
  // 「이 계좌 한 벌을 어느 시점에 읽었는가」. `focusEpoch` 와 다르면 다시 읽는다.
  //   `-1` 은 「아직 한 번도 안 읽음 / 강제로 무르게 함」이다.
  const [instsEpoch, setInstsEpoch] = useState(-1);
  const [resumingInst, setResumingInst] = useState<number | null>(null);

  const hasInstanceStopPaused = items.some(
    (i) => scheduledPausedView({ status: i.status, note: i.note, exitReason: i.exit_reason }).cause === 'instance_stop',
  );

  /**
   * ★[전략 재개] 버튼이 하나라도 그려질 수 있으면 계좌를 읽는다 (2026-09-17)★
   * 멈춰 있는 계좌에서 전략을 켜기 전에 띄우는 경고(`singleResumeWarning`)는 계좌
   * 상태를 모르면 **한 글자도 뜨지 않는다.** 종전 조건(`instance_stop` 으로 멈춘 것)만
   * 읽으면, 고객이 직접 멈춘 전략을 멈춰 있는 계좌에서 켜는 갈래가 그대로 조용해진다.
   */
  const hasResumableRow = items.some(
    (i) => scheduledPausedView({ status: i.status, note: i.note, exitReason: i.exit_reason }).canResume,
  );

  /**
   * ★계좌를 읽어야 할 이유가 하나 더 늘었다 (2026-09-10 · BACKLOG ㋐-3′ᵃ¹ᵖ¹ˢ¹ᵈ²¹)★
   * «진행 중» 줄이 붙을 수 없는 계좌로 걸려 있는지는 그 계좌의 `broker_type` 을
   * 봐야 안다 — 예약 DTO 에는 `instance_id` 밖에 없다. 판정할 줄이 하나도 없으면
   * 종전대로 호출 0회다(`scheduledRowsNeedInstances`).
   */
  const needInstances = hasInstanceStopPaused || hasResumableRow || scheduledRowsNeedInstances(active);

  // ★볼 것이 화면에 있을 때만, 화면에 들어올 때마다 한 번 읽는다★ 없으면 호출 0회 —
  //   저사양 폰에서 목록 폴링(15초)마다 계좌까지 긁지 않는다.
  //   ★«한 번 읽고 끝» 이었다 (2026-09-10 · BACKLOG ㋐-3′ᵃ¹ᵖ¹ˢ¹ᵈ²¹¹)★ 예전 가드는
  //   `insts !== null` 하나여서, 이 화면을 한 번 연 뒤로는 **영영 다시 안 읽었다.**
  //   고객이 계좌 탭에서 죽은 계좌를 지우거나 계좌를 새로 붙이고 돌아와도, 예약
  //   목록의 ⛔ 고지와 «일괄 재개» 버튼은 지워진 계좌를 그대로 가리켰다 —
  //   없는 계좌를 두고 "이 예약은 안 나간다" 고 말하는 것 자체가 거짓말이다(§178).
  //   `insts` 를 비우지 않고 epoch 만 비교하므로 돌아올 때마다 깜빡이지 않는다.
  useEffect(() => {
    //: 판정은 `lib/focusReread` 한 벌이다 — 아래 회원 목록도 **같은 것**을 본다
    //:   (한쪽만 고쳐져 다른 쪽이 「영영 안 읽는」 채로 남는 것을 막는다).
    if (!shouldRereadOnFocus({ need: needInstances, readEpoch: instsEpoch, focusEpoch })) return;
    setInstsEpoch(focusEpoch);
    api.listInstances()
      .then((r) => { setInsts(r.data || []); setInstsError(''); })
      .catch((e: any) => {
        // ★못 읽은 것을 '계좌가 없다' 로 단정하지 않는다(§178)★ 버튼을 그리지 않는
        //   대신 왜 못 그렸는지를 적는다.
        setInsts([]);
        setInstsError(apiErrorText(e, '계좌 목록을 불러오지 못했습니다.'));
      });
  }, [needInstances, instsEpoch, focusEpoch]);

  /**
   * ★넥스트레이드 회원 증권사 목록 (2026-09-11 · BACKLOG ㋐-2ᵃ¹ᵃᵛ³ᵃ¹ᵇ²ᵃ¹ · PC 는 `b0778c9b6`)★
   * 등록 폼에 경고가 붙기 전에 만들어 **지금도 돌고 있는** 국내주식 전략이,
   * 회원이 아닌 증권사 계좌로 15:30 이후까지 주문을 내다가 거절 3연속으로 영구
   * 정지되는 것을 목록 카드가 말하게 한다.
   *
   * ★국내주식 전략이 하나라도 있을 때만 묻는다★ 저사양 폰 — 코인만 쓰는 고객의
   * 화면에는 이 조회가 한 번도 나가지 않는다. 한 번 받으면 다시 묻지 않는다.
   * ★실패해도 `[]` 로 두지 않는다★ `[]` 로 두면 「회원이 한 곳도 없다」가 되어
   * **모든 증권사에** 「목록에 없습니다」 경고가 붙는다(§178).
   * ★다만 실패한 «사실» 은 버리지 않는다 (2026-09-26 · BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹ ⑴ᵛ)★
   * 종전에는 `.catch(() => {})` 라 「아직 오는 중」과 「받기 실패」가 `null` 하나에
   * 겹쳐 있었고, 재시도가 없으므로(deps 가 `nxtMembers` 다) 그 침묵이 이 화면을
   * 떠날 때까지 이어졌다. 그동안 `auto`(SOR) 전략은 20:00 까지 주문을 낸다.
   * 이제 실패한 회에만 줄 아래가 「확인하지 못했습니다」 까지 말한다 — 회원인지
   * 아닌지는 한 글자도 단정하지 않는다. PC 형제와 같은 칸이다.
   *
   * ★그런데 그 「확인하지 못했습니다」가 **앱을 다시 켜기 전까지 안 사라졌다**
   * (2026-09-26 · BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ · 소스로 셌다)★
   * 가드가 `nxtMembers !== null` 하나였다 — 실패하면 `nxtMembers` 는 `null` 에
   * 머무는데 deps 도 `[needNxtMembers, nxtMembers]` 뿐이라 **아무것도 안 바뀌어**
   * 조회가 두 번 다시 나가지 않았다. 탭을 옮겨도 expo-router 는 이 화면을
   * 언마운트하지 않고(`useFocusEpoch` 머리말), 당겨서 새로고침은 `load()` 로
   * 예약 목록만 다시 읽는다. 그래서 지하철에서 한 번 끊긴 고객은 **그 세션 내내**
   * 붉은 「거래소 정보를 받지 못해 … 확인하지 못했습니다」를 달고 다녔고, 새로고침해도
   * 내 계좌가 회원인지 끝내 알 수 없었다 — 그동안 `auto` 전략은 20:00 까지 주문을 낸다.
   * 바로 위 계좌 목록이 2026-09-10 에 이미 고친 것과 **같은 결함**인데, 그 고침이
   * 이 칸에는 안 왔다. 이제 판정을 **한 벌**(`lib/focusReread`)로 같이 본다 —
   * 화면에 들어올 때마다 한 번, 그리고 당겨서 새로고침이 강제로 무르게 한다.
   * ★손에 든 목록은 안 비운다★ 성공해 둔 목록을 들고 있으면 뒤 회차가 실패해도
   * `nxtMemberVerdict` 가 그 목록으로 판정한다(`unknown` 은 `members === null` 뿐) —
   * 돌아올 때마다 경고가 깜빡이지 않는다.
   */
  /* ★환경설정의 「종목당 매수금액 제한」 을 이 화면이 읽는다 — ★새 서버 조회 0회★★
     그 값은 「시스템」 탭이 **기기에** 적어 둔 것이고(`store/settings` ·
     AsyncStorage `alpha_system_settings_v1`), 서버 동기화는 그 탭이 이미 한다
     (`lib/settingsSync` ← `maxBuyPerStock`). 여기서는 적힌 것을 한 번 읽을 뿐이라
     네트워크를 치지 않는다.
     ★못 읽은 회를 ⟪무제한⟫ 으로 떨어뜨리지 않는다(§178)★ 안드로이드 AsyncStorage
     는 읽기가 거절되는 갈래가 실제로 있다(`loadSystemSettingsResult` 머리말 ⑰).
     기본값 `''` 로 떨어지면 상한을 적어 둔 고객에게 ⟪넘지 않는다⟫ 고 말하는 셈이라
     `readFailed` 를 따로 들고 그 회에는 침묵한다. */
  const [perStockCap, setPerStockCap] = useState('');
  const [perStockCapFailed, setPerStockCapFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    loadSystemSettingsResult()
      .then((r) => {
        if (!alive) return;
        setPerStockCap(r.settings.perStockCap);
        setPerStockCapFailed(r.readFailed);
      })
      .catch(() => {
        // 이 함수는 던지지 않기로 한 자리지만(머리말), 던지면 ⟪모른다⟫ 로 둔다.
        if (alive) setPerStockCapFailed(true);
      });
    return () => { alive = false; };
  }, [focusEpoch]);
  const [nxtMembers, setNxtMembers] = useState<string[] | null>(null);
  const [nxtMembersFailed, setNxtMembersFailed] = useState(false);
  /* ★같은 한 번의 조회에서 ⟪거래소 줄⟫ 도 함께 꺼낸다 — 새 라우트 0개★
     `GET /api/venues` 응답에는 `nxt_member_brokers` 와 `venues[]` 가 같이 온다.
     종전에는 `venues[]` 를 **버렸다** — 그 안에 그 날만 다른 시간표(`hours_today`)가
     있고, 그것이 없으면 아래 「거래소 … 평일 08:00~20:00 접수」 줄이 특례일(수능 등)에
     거짓이 된다(`lib/scheduledVenue.scheduledVenueTodayNote` 머리말).
     ★손에 든 줄은 안 비운다★ 위 회원 목록과 같은 잣대다 — 뒤 회차가 실패해도
     성공해 둔 값으로 계속 적는다(배열이 아닌 응답에는 손대지 않는다). */
  const [venueRows, setVenueRows] = useState<Array<{ id?: string | null; open_time?: string | null; close_time?: string | null; hours_today?: { open?: string | null; close?: string | null; reason?: string | null } | null }> | null>(null);
  /* 「이 회원 목록을 어느 시점에 읽었는가」. `-1` 은 「아직 안 읽음 / 강제로 무르게 함」. */
  const [nxtMembersEpoch, setNxtMembersEpoch] = useState(-1);
  const needNxtMembers = scheduledRowsNeedNxtMembers(active);
  useEffect(() => {
    if (!shouldRereadOnFocus({ need: needNxtMembers, readEpoch: nxtMembersEpoch, focusEpoch })) return;
    setNxtMembersEpoch(focusEpoch);
    let alive = true;
    api.getVenues()
      .then((r) => {
        if (!alive) return;
        setNxtMembers(r.data.nxt_member_brokers ?? []);
        if (Array.isArray(r.data.venues)) setVenueRows(r.data.venues);
        setNxtMembersFailed(false);
      })
      .catch(() => { if (alive) setNxtMembersFailed(true); });
    return () => { alive = false; };
  }, [needNxtMembers, nxtMembersEpoch, focusEpoch]);
  /* ★회원 목록을 못 받은 회에 「확인하지 못했습니다」를 세울 줄★ 같은 문장이 줄마다
     서면 아무도 안 읽으므로 한 벌(`scheduledRowNxtFailureRowIds`)이 고른 줄에만 선다.
     이 화면은 «진행 중»(`active`) 줄에만 이 경고를 그린다 — 그 목록 그대로 넘긴다. */
  const nxtFailureRowIds = scheduledRowNxtFailureRowIds({
    rows: active,
    instances: insts,
    label: brokerLabel,
    membersFailed: nxtMembersFailed,
  });

  const resumeGroups = instanceStopPausedGroups(items, insts);

  const onResumeInstance = async (g: InstanceResumeGroup) => {
    setResumingInst(g.instanceId);
    try {
      // ★200 을 '켜졌다' 로 읽지 않는다★ 계좌가 가동 중이 아니면 아무것도 켜지 않고
      //   200 + {ok:false} 가 온다 — 본문을 봐야 한다(§178).
      const r = await api.resumeInstanceStrategies(g.instanceId);
      const verdict = instanceResumeStrategiesVerdict(r.data);
      // 켠 것이 있을 때만 다시 읽는다 — 아무것도 안 바뀌었는데 새로 그리면
      // 고객은 뭔가 처리된 것으로 읽는다.
      if (verdict.resumed) { setInstsEpoch(-1); await load(); }
      Alert.alert(verdict.title, verdict.text);
    } catch (e: any) {
      Alert.alert('일괄 재개 실패', apiErrorText(e, '전략을 재개하지 못했습니다.'));
    } finally {
      setResumingInst(null);
    }
  };

  // ── 조건검색식이 지워진 전략을 **내 다른 조건식으로 되살리기** ──────────────
  //   ★사실을 말했으면 고칠 길도 준다★ 바로 아래 고지는 "전략을 새로 등록하세요"
  //   라고 말한다 — 백엔드에 수정 경로가 없던 시절의 문장이다. 이제
  //   `POST /api/strategies/scheduled/{id}/entry-condition` 이 조건식 한 칸만
  //   갈아끼운다. PC 는 이미 붙었고(`StrategyRunList`) 폰만 고칠 길이 없었다.
  const [conds, setConds] = useState<MyCondition[] | null>(null);
  const [condsError, setCondsError] = useState('');
  // 계좌와 같은 규약 — 마지막으로 읽은 epoch(`-1` = 아직 안 읽음).
  const [condsEpoch, setCondsEpoch] = useState(-1);
  const [pickCond, setPickCond] = useState<Record<number, number>>({});
  const [venueBusyId, setVenueBusyId] = useState<number | null>(null);
  const [retargetId, setRetargetId] = useState<number | null>(null);

  const retargetable = (s: ScheduledStrategyDto) =>
    finqConditionRetargetApplies({
      entryConditionType: s.entry_condition_type,
      entryConditionMissing: s.entry_condition_missing,
      status: s.status,
    });

  // ★되살릴 전략이 화면에 있을 때만, 화면에 들어올 때마다 한 번 읽는다★ 없으면
  //   호출 0회 — 저사양 폰에서 목록 폴링마다 조건식까지 긁지 않는다.
  //   ★계좌와 **같은 병이었다** (2026-09-10 · BACKLOG ㋐-3′ᵃ¹ᵖ¹ˢ¹ᵈ²¹¹)★ 아래 고지는
  //   "다른 조건식으로 다시 지정하라" 고 말하는데, 고객이 그 말대로 조건검색 화면에서
  //   조건식을 **새로 만들어 돌아와도 고르는 칸에 안 나왔다** — 이 화면을 먼저 연
  //   고객은 앱을 껐다 켜기 전까지 되살릴 길이 없었다.
  useEffect(() => {
    if (!items.some(retargetable)) return;
    if (condsEpoch === focusEpoch) return;
    setCondsEpoch(focusEpoch);
    fetchConditions()
      .then((r) => { setConds(r.data?.items || []); setCondsError(''); })
      .catch((e: any) => {
        // 못 읽은 것을 '조건식이 없다' 로 단정하지 않는다 — 사유를 그대로 보여준다(§178).
        setConds([]);
        setCondsError(apiErrorText(e, REASON_UNKNOWN));
      });
  }, [items, condsEpoch, focusEpoch]);

  // 고를 조건식이 없을 때 그 아래에 적을 말(카드마다 같다 — 한 번만 만든다).
  const condsHint = retargetCondsHint(conds === null ? null : conds.length, condsError);

  const onRetarget = async (s: ScheduledStrategyDto) => {
    const cid = pickCond[s.id];
    if (!(Number(cid) > 0)) { Alert.alert('조건식을 고르세요', '다시 지정할 조건검색식을 먼저 선택해 주세요.'); return; }
    setRetargetId(s.id);
    try {
      const r = await api.retargetEntryCondition(s.id, Number(cid));
      const name = r.data?.entry_condition_name || '';
      setPickCond((prev) => ({ ...prev, [s.id]: 0 }));
      await load();
      Alert.alert('조건검색식 재지정됨', name ? `이제 '${name}' 으로 진입을 감시합니다.` : '이제 새 조건식으로 진입을 감시합니다.');
    } catch (e: any) {
      // ★실패를 성공처럼 보이게 하지 않는다★ 서버 사유를 그대로 띄운다(§178).
      Alert.alert('조건식 재지정 실패', apiErrorText(e, '조건검색식을 다시 지정하지 못했습니다.'));
    } finally {
      setRetargetId(null);
    }
  };

  // 감시중(진입대기) 전략 수 — '장 시작 자동매수 대기' 안내에 사용
  const watchingCount = items.filter((i) => i.status === 'pending_entry').length;

  return (
    <View style={styles.container}>
      {/* 헤더 */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={22} color={Colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{SCHEDULED_SCREEN_TITLE}</Text>
        <View style={{ width: 30 }} />
      </View>

      {/* 법적 안내 */}
      <View style={styles.legalBanner}>
        <Text style={styles.legalTitle}>내 조건 그대로 실행</Text>
        <Text style={styles.legalText}>
          회원님이 직접 등록·동의한 조건만 실행됩니다.
        </Text>
      </View>

      {/* 장 시작 자동매수 대기 안내 (감시중 전략이 있을 때만) */}
      {watchingCount > 0 && (
        <View style={styles.waitBanner}>
          <Ionicons name="time-outline" size={16} color={Colors.warning} />
          <Text style={[styles.waitText, waitTextLH]}>
            감시중 {watchingCount}건 · 다음 장 시작 후 진입 조건이 충족되면 자동으로 매수됩니다.
          </Text>
        </View>
      )}

      {/* 저장본/낡은 목록 안내 — 목록을 실제로 들고 있을 때만 뜬다.
          예전에는 조회가 실패해 목록이 비워진 뒤에도 이 배너가 남아
          '저장된 목록 표시 중' 이라 말하면서 아무것도 안 보여 줬다. */}
      {listView.cacheHint && (
        <View style={styles.cacheHint}>
          <Ionicons name="cloud-offline-outline" size={13} color={Colors.textMuted} />
          <Text style={styles.cacheHintText}>{listView.cacheHint}</Text>
        </View>
      )}

      {/* 탭 */}
      <View style={styles.tabBar}>
        <TouchableOpacity
          style={[styles.tab, tab === 'active' && styles.tabActive]}
          onPress={() => setTab('active')}
        >
          <Text style={[styles.tabText, tab === 'active' && styles.tabTextActive]}>
            진행중{listView.showCounts ? ` (${active.length})` : ''}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tab, tab === 'closed' && styles.tabActive]}
          onPress={() => setTab('closed')}
        >
          <Text style={[styles.tabText, tab === 'closed' && styles.tabTextActive]}>
            종료{listView.showCounts ? ` (${closed.length})` : ''}
          </Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />}
        contentContainerStyle={{ paddingBottom: 100 }}
      >
        {/* 성과 요약 (실현손익/승률) */}
        {/* ★조회 실패를 '성과 없음' 으로 뭉개지 않는다(조각 ㋙′)★
            수치는 실제로 받은 성과가 있을 때만 그리고, 못 받았으면 카드가
            사라지는 대신 그 자리에서 사유를 말한다(§178). */}
        {perfView.showCard && (
          <Card variant="elevated" style={{ marginHorizontal: Spacing.xl, marginTop: Spacing.lg }}>
            <Text style={styles.perfTitle}>전략 성과</Text>
            {perfView.showStats && perf ? (
            <View style={styles.perfRow}>
              <StatCard
                label="총 실현손익"
                value={`${perf.total_realized_pnl >= 0 ? '+' : ''}${Math.round(perf.total_realized_pnl).toLocaleString()}`}
                unit="원"
                delta={perf.total_realized_pnl}
                deltaLabel={`평균 ${Math.round(perf.avg_realized_pnl).toLocaleString()}원`}
                style={{ flex: 1 }}
              />
              <StatCard
                label="승률"
                value={`${perf.win_rate}`}
                unit="%"
                deltaLabel={`${perf.wins}승 ${perf.losses}패 / ${perf.closed_trades}건`}
                style={{ flex: 1, marginLeft: Spacing.md }}
              />
            </View>
            ) : null}
            {/* ★가장 잘된 / 가장 못된 청산(조각 ㋙″)★ 서버가 `best_trade`·`worst_trade`
                로 진작부터 보내던 것을 화면이 하나도 안 그리고 있었다. 고객은 '전체 얼마'
                는 보는데 **어느 전략이 벌고 어느 전략이 깎았는지** 를 폰에서 못 봤다.
                청산이 1건이면 둘이 같은 전략이라 '유일한 청산' 한 줄로 합친다(§178). */}
            {perfView.showStats && perf ? (() => {
              const extremes = scheduledExtremeRows({
                best: perf.best_trade,
                worst: perf.worst_trade,
                closedTrades: perf.closed_trades,
              });
              if (extremes.length === 0) return null;
              return (
                <View style={styles.extremeBox}>
                  {extremes.map((r) => (
                    <View key={r.key} style={styles.extremeRow}>
                      <View style={styles.extremeLine}>
                        <Text style={styles.extremeLabel}>{r.label}</Text>
                        <Text
                          style={[
                            styles.extremePnl,
                            r.positive === true && styles.extremeUp,
                            r.positive === false && styles.extremeDown,
                          ]}
                        >
                          {r.pnlText}{r.pctText ? ` · ${r.pctText}` : ''}
                        </Text>
                      </View>
                      <View style={styles.extremeLine}>
                        <Text style={[styles.extremeName, extremeNameLH]} numberOfLines={1}>
                          {r.name}{r.exitText ? ` · ${r.exitText}` : ''}
                        </Text>
                        {r.rawText ? <Text style={styles.extremeRaw}>{r.rawText}</Text> : null}
                      </View>
                    </View>
                  ))}
                </View>
              );
            })() : null}
            {/* ★반복매매 재진입 누적 회차(조각 ㋙‴)★ 서버가 `total_cycles` 로 진작부터
                보내던 것을 화면이 안 읽고 있었다. '청산 후 자동 재시작' 을 켜 둔 고객이
                재진입이 실제로 일어났는지를 폰에서 볼 자리가 없었다.
                재진입이 한 번이라도 있었을 때만 나온다(0 은 안 그린다 — 모듈 주석 참고). */}
            {perfView.showStats && perf ? (() => {
              const cyc = scheduledCycleRow({ totalCycles: perf.total_cycles });
              if (!cyc) return null;
              return (
                <View style={styles.cycleLine}>
                  <Text style={styles.extremeLabel}>{cyc.label}</Text>
                  <Text style={styles.cycleValue}>{cyc.value}</Text>
                </View>
              );
            })() : null}
            {/* ★합계에 섞인 «연습으로 낸 돈» 을 갈라 밝힌다(2026-09-19)★
                위 타일의 수는 한 원도 안 바뀐다 — 빼면 그 청산이 화면에서 통째로
                사라진다. 모의투자 청산이 0건이거나 서버가 계좌를 못 갈랐으면
                한 글자도 안 붙는다(실계좌만 굴린 고객은 종전 그대로다). */}
            {perfView.showStats && perf ? (() => {
              const paper = scheduledPaperNote(perf);
              return paper ? <Text style={[styles.perfPaperNote, perfNoteLH]}>{paper}</Text> : null;
            })() : null}
            {/* 달러로 정산된 청산이 섞여 있었을 때만 적용 환율을 밝힌다.
                국내만 거래한 고객에게는 아무 문구도 안 붙는다(§178). */}
            {perfView.showStats && perf ? (() => {
              const note = pickFxNote([perf]);
              return note ? <Text style={[styles.perfFxNote, perfNoteLH]}>{fxNoteTextToday(note)}</Text> : null;
            })() : null}
            {perfView.notice ? (
              <Text
                style={[
                  styles.perfNotice,
                  perfNoteLH,
                  perfView.tone === 'failed' && styles.perfNoticeFailed,
                ]}
              >
                {perfView.notice}
              </Text>
            ) : null}
          </Card>
        )}
        {/* 요약 세 칸 — 감시중 / 보유중 / 총 투입 (진행중 탭에서만).
            ★고객이 폰에서 못 보던 것★ 폰은 「진행중 (n)」 건수 하나뿐이라, 그중
            몇 개가 이미 진입해 **실자금이 들어가 있는지**, 얼마를 넣어 뒀는지를
            목록을 끝까지 훑기 전에는 알 수 없었다. PC 매매화면 '전략' 탭과 같은 잣대다.
            ★세어 본 적이 없으면 숫자를 안 낸다(§178)★ 목록 조회가 성공한 적이 없으면
            (`showCounts === false`) 이 칸을 통째로 그리지 않는다 — 0 은 '없다' 가
            아니라 '모른다' 일 수 있다. */}
        {tab === 'active' && listView.showCounts && (
          <Card variant="elevated" style={{ marginHorizontal: Spacing.xl, marginTop: Spacing.lg }}>
            <View style={styles.sumRow}>
              <View style={styles.sumCell}>
                <Text style={styles.sumLabel}>감시중</Text>
                <Text style={[styles.sumValue, { color: Colors.warning }]}>{runSummary.watching}개</Text>
              </View>
              <View style={styles.sumCell}>
                <Text style={styles.sumLabel}>보유중</Text>
                <Text style={[styles.sumValue, { color: Colors.profit }]}>{runSummary.holding}개</Text>
              </View>
              <View style={styles.sumCell}>
                <Text style={styles.sumLabel}>총 투입</Text>
                {runSummary.investedLines.length === 0 ? (
                  <Text style={styles.sumValue}>—</Text>
                ) : (
                  runSummary.investedLines.map((line) => (
                    <Text key={line} style={styles.sumValue}>{line}</Text>
                  ))
                )}
              </View>
            </View>
            {/* 금액이 아닌 크기로 등록한 전략은 합계에 못 들어간다 — 숨기지 않고 밝힌다. */}
            {runSummary.nonMoneyNote ? (
              <Text style={[styles.sumNote, sumNoteLH]}>{runSummary.nonMoneyNote}</Text>
            ) : null}
            {/* 분할 진행중 고지 — 위 세 칸에서 빠진 만큼. 0건이면 줄 자체를 안 그린다.
                ★분할매수는 첫 조각이 체결된 뒤부터 `entering` 이다★ 돈이 이미 들어가
                있는데 세 칸 어디에도 안 들어간다 — 일시정지와 같은 길로 밝힌다. */}
            {runSummary.splitLines.length > 0 ? (
              <View style={styles.sumPausedBox}>
                {runSummary.splitLines.map((line, i) => (
                  <Text key={line} style={i === 0 ? [styles.sumPausedHead, sumPausedHeadLH] : [styles.sumPausedLine, sumPausedLineLH]}>
                    {line}
                  </Text>
                ))}
              </View>
            ) : null}
            {/* 일시정지 고지 — 위 세 칸에서 빠진 만큼. 0건이면 아무 말도 하지 않는다.
                ★일시정지는 청산이 아니다★ 보유 중이던 전략의 포지션은 그대로 남아 있다. */}
            {runSummary.paused.count > 0 ? (
              <View style={styles.sumPausedBox}>
                <Text style={[styles.sumPausedHead, sumPausedHeadLH]}>{runSummary.paused.headline}</Text>
                {runSummary.paused.heldLine ? (
                  <Text style={[styles.sumPausedLine, sumPausedLineLH]}>{runSummary.paused.heldLine}</Text>
                ) : null}
                {runSummary.paused.heldAmountLine ? (
                  <Text style={[styles.sumPausedLine, sumPausedLineLH]}>{runSummary.paused.heldAmountLine}</Text>
                ) : null}
                {runSummary.paused.unknownLine ? (
                  <Text style={[styles.sumPausedLine, sumPausedLineLH]}>{runSummary.paused.unknownLine}</Text>
                ) : null}
              </View>
            ) : null}
          </Card>
        )}
        {/* 계좌와 «함께 멈춘» 전략 일괄 재개 — 진행중 탭에서만.
            ★계좌마다 따로 그린다★ 이 목록은 내 모든 계좌를 함께 세므로, 버튼 하나로
            묶으면 다른 계좌 것까지 켜지는 줄 안다.
            ★`[instance_stop]` 만 센다★ 서킷브레이커·긴급정지·직접 멈춘 전략은 백엔드가
            켜지 않는다 — 켜지지도 않을 숫자를 약속하지 않는다(§178). */}
        {tab === 'active' && resumeGroups.map((g) => (
          <View key={g.instanceId} style={styles.resumeAllBox}>
            <Text style={styles.resumeAllTitle}>
              「{g.name}」 계좌와 함께 멈춘 전략 {g.count}건
            </Text>
            <Text style={[styles.resumeAllHint, resumeAllHintLH]}>
              계좌를 멈출 때 함께 멈춘 전략입니다. 한 번에 다시 켤 수 있습니다 —
              연속 실패로 자동정지된 전략, 긴급정지된 전략, 직접 멈추신 전략은 켜지 않습니다.
            </Text>
            {/* 계좌가 가동 중이 아니면 눌러도 켜지지 않는다 — 누르기 전에 미리 적는다.
                (막지는 않는다. 목록이 낡았을 수 있고, 서버 답이 최종 사실이다.) */}
            {!!g.notRunningNote && <Text style={[styles.resumeAllWarn, resumeAllWarnLH]}>⚠ {g.notRunningNote}</Text>}
            <TouchableOpacity
              onPress={() => onResumeInstance(g)}
              disabled={resumingInst === g.instanceId}
              style={[styles.resumeAllBtn, resumingInst === g.instanceId && { opacity: 0.5 }]}
            >
              <Ionicons name="play-outline" size={14} color={Colors.primary} />
              <Text style={styles.resumeAllBtnText}>
                {resumingInst === g.instanceId ? '재개 중…' : `함께 멈춘 전략 ${g.count}건 재개`}
              </Text>
            </TouchableOpacity>
          </View>
        ))}
        {/* ★계좌를 못 읽었으면 그 사실을 말한다★ 버튼이 안 보이는 것을 '켤 게 없다' 로
            오해하지 않게 한다(§178). 전략별 [전략 재개] 는 그대로 쓸 수 있다. */}
        {tab === 'active' && !!instsError && resumeGroups.length === 0 && hasInstanceStopPaused && (
          <View style={styles.resumeAllBox}>
            <Text style={[styles.resumeAllWarn, resumeAllWarnLH]}>⚠ {instsError}</Text>
            {/* ★화면이 손수 적지 않는다★ (2026-09-23 · 조각 ᵈʳᵛ-o¹ᵇ⁴ᵃ¹) 종전에는 이
                자리에 같은 말이 박혀 있었고 그 줄이 「계좌 화면」 이라는 **두 기기 어디에도
                없는 이름**을 짚었다. 말은 `lib` 한 벌이 만든다. */}
            <Text style={[styles.resumeAllHint, resumeAllHintLH]}>{RESUME_GROUPS_UNREADABLE_HINT}</Text>
            {/* ★안내만 하고 길을 안 주면 고객은 이 화면을 떠나야 했다★ epoch 을 물러
                이 자리에서 계좌를 다시 읽는다 — 성공하면 일괄 재개 버튼이 돌아온다. */}
            <TouchableOpacity onPress={() => setInstsEpoch(-1)} style={styles.resumeAllBtn}>
              <Ionicons name="refresh-outline" size={14} color={Colors.primary} />
              <Text style={styles.resumeAllBtnText}>계좌 다시 확인</Text>
            </TouchableOpacity>
          </View>
        )}
        {listView.tone === 'loading' ? (
          <ActivityIndicator color={Colors.primary} style={{ marginTop: 40 }} />
        ) : listView.notice ? (
          // ★조회 실패★ 건수도 '없습니다' 도 쓰지 않고 사유를 그대로 말한다(§178).
          <View style={styles.emptyBox}>
            <Ionicons name="cloud-offline-outline" size={36} color={Colors.warning} />
            <Text style={styles.emptyTitle}>목록을 확인하지 못했습니다</Text>
            <Text style={styles.emptyHint}>{listView.notice}</Text>
          </View>
        ) : rows.length === 0 ? (
          <View style={styles.emptyBox}>
            <Ionicons name="calendar-outline" size={36} color={Colors.textMuted} />
            <Text style={styles.emptyTitle}>
              {tab === 'active' ? '진행중인 전략이 없습니다' : '종료된 전략이 없습니다'}
            </Text>
            <Text style={styles.emptyHint}>
              {tab === 'active' ? '하단 [+ 새 전략 등록] 버튼으로 시작' : ''}
            </Text>
          </View>
        ) : (
          rows.map((s) => {
            const isActive = s.status === 'pending_entry' || s.status === 'entered';
            const pausedView = scheduledPausedView({ status: s.status, note: s.note, exitReason: s.exit_reason });
            return (
              <View key={s.id} style={styles.itemCard}>
                {/* 상단 */}
                <View style={styles.itemHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemSymbol}>{s.symbol_name || s.symbol}</Text>
                    <Text style={styles.itemMeta}>{s.symbol} · {assetClassLabel(s.asset_class)}</Text>
                  </View>
                  {(() => {
                    // 모르는 상태에 'undefined80' 같은 색을 넘기지 않는다 — 배지가 통째로 사라진다.
                    const pillColor = STATUS_COLOR[s.status] || Colors.textMuted;
                    // ★진행분을 함께 적는다(2026-09-27)★ 「분할매수중」만으로는 3회짜리
                    //   전략이 몇 조각 나갔는지 알 수 없었다. 판정은 PC 와 같은 한 벌이고
                    //   서버가 안 실어 보낸 회에는 한 글자도 안 붙는다.
                    const tranche = splitTrancheProgressText(
                      s.status,
                      s.split_buy_done,
                      s.split_buy_count,
                      s.split_sell_done,
                      s.split_sell_count,
                    );
                    return (
                      <View style={[styles.statusPill, { borderColor: pillColor + '80', backgroundColor: pillColor + '20' }]}>
                        <Text style={[styles.statusText, { color: pillColor }]}>
                          {`${scheduledStatusLabel(s.status)}${tranche ? ` ${tranche}` : ''}`}
                        </Text>
                      </View>
                    );
                  })()}
                </View>

                {/*
                  ★🕒 다음 분할 조각은 «언제» 나가는가 — 지금 무엇을 기다리는 중인지★
                  (2026-10-03 · BACKLOG ᵈʳᵛ-ˢᵖˡⁿˣᵃᵗ ㊁ · PC 는 `StrategyRunList:1049`)
                  바로 위 배지는 2026-09-27 부터 「분할매수중 2/3」 까지 말한다. 그런데
                  **그래서 다음 조각이 언제 나가는지**는 폰에서 0글자였다 — `split_next_at`
                  은 서버가 진작부터 싣고(`routes/scheduled_strategy.py:_to_dict`) 폰 DTO 도
                  들고 있었는데(`src/api/client.ts:2130`) 그리는 자리가 **0곳**이었다
                  (전수 grep 기준 DTO 한 줄뿐).
                  ★표시용이 아니다 — 엔진의 문이다★ 엔진은 `_due(split_next_at)` 이 참이
                  되기 전까지 다음 조각을 **안 낸다**(`scheduled_strategy_engine.py:4558`·
                  `:4586`). 간격은 고객이 등록 폼에 「초」로 적는 칸이고 상한이 없다 —
                  3600 을 적으면 조각 사이가 한 시간이다. 그 사이 폰만 보는 고객에게는
                  「고장인가 대기인가」를 물을 자리가 없었다(🔍 점검 진단의 「… 부터
                  이어집니다」는 **휴장·접수 시간대 밖** 회에만 쓰인다 — `engine:4474`).
                  ★자리는 알림 더미의 맨 위★ 아래 ⏸/⚠/⛔ 줄은 「돌 때 무엇이 잘못되는가」
                  인데 이 줄은 「지금 무엇을 기다리고 있는가」다. PC 목록이 세운 자리와 같다.
                  ★판정·글자는 PC 와 같은 한 벌★ (`src/lib/splitNextAt`) — 분할을 안 쓴
                  전략·구버전 서버·못 읽는 시각·남은 조각이 없는 회는 **0픽셀**이다.
                  「곧 나갑니다」로 바꿔 적지 않는다(§178).
                  ★유효기간이 지난 분할매수도 0픽셀이다(2026-10-15 · ᵈʳᵛ-ᵉˣᵖᵃᵗˡˢᵗ ㊇)★
                  엔진의 자동 만료 문은 `pending_entry` 회에만 열려 `entering` 전략은
                  status 가 안 바뀌는데, `_expired_blocks_buy`(`engine:2133`)가
                  `_split_buy_tranche`(`:3620`) 맨 앞에서 조각을 전부 막는다 — 그 회에
                  시각을 적으면 ⟪영영 안 나갈 조각⟫ 을 약속하는 것이다. 그 사실은
                  아래 ⏰ 줄(`scheduledExpiredHolding`)이 이미 적으므로 두 번 말하지
                  않는다. **분할매도는 그대로 적는다** — 그 문은 매수만 막는다.
                */}
                {(() => {
                  const splitNote = splitNextAtNote({
                    status: s.status,
                    splitNextAt: s.split_next_at,
                    splitBuyDone: s.split_buy_done,
                    splitBuyCount: s.split_buy_count,
                    splitSellDone: s.split_sell_done,
                    splitSellCount: s.split_sell_count,
                    expiresAt: s.expires_at,
                  });
                  if (!splitNote) return null;
                  return (
                    <Text style={[styles.splitNextAtText, splitNextAtLH]}>{`🕒 ${splitNote}`}</Text>
                  );
                })()}

                {/*
                  ★⏸ 매수정지 — 이 전략은 조건이 맞아도 «사지 않는다»★
                  (2026-09-27 · BACKLOG ᵈʳᵛ-ᵇʰᵃˡᵗ · PC 는 `StrategyRunList:525`)
                  백엔드는 `buy_halted` 를 목록 응답에 진작부터 실어 보내는데
                  (`routes/scheduled_strategy.py:308`) 그 칸을 읽는 자리는 **PC 매매화면
                  '전략' 탭 하나**뿐이었다 — 이 화면은 `git grep buy_halted` 로 0곳이다.
                  그래서 PC 에서 [⏸ 매수정지] 를 눌러 둔 고객이 폰으로 같은 전략을 보면
                  그냥 「감시중」·「보유중」이고, 조건이 맞아도 안 사는 까닭 · 물타기가
                  안 나가는 까닭 · 남은 분할 조각이 안 나가는 까닭이 화면에 0글자였다.
                  ★배지가 아니라 한 줄로 적는다★ PC 는 그 풀이를 `title`(마우스 툴팁)에
                  숨겨 두는데 폰에는 hover 가 없어 그대로 옮기면 아무도 못 읽는다.
                  글자는 PC 원문 한 벌 그대로다(새 어휘 0글자).
                  ★판정은 PC 와 같은 한 벌★ (`src/lib/scheduledRunSummary`) — 끝난
                  전략·일시정지에는 안 적는다. 서버가 그 칸을 안 실어 보낸 회에도
                  아무 말도 하지 않는다(§178).
                */}
                {/* ★일시정지한 카드에도 선다 — 문구는 갈라 적는다
                    (2026-09-28 · 조각 ᵈʳᵛ-ʳᶜʸᶜ¹ ⓚ)★ `buy_halted` 는 `/pause`·`/resume`
                    이 안 건드리고 복귀 규칙 한 벌(`resume_strategy_row`)도 안 지운다 —
                    멈춰 둔 전략을 [재개] 하면 신규매수는 계속 막힌 채로 돌아온다.
                    종전 판정은 `paused` 를 빼서 그 사실이 폰·PC 어디에도 0곳이었다.
                    글자는 `buyHaltedLineText` 가 고른다(PC 와 같은 한 벌) — 멈춘
                    카드에 「매도는 계속됩니다」를 적으면 거짓이다(§178). */}
                {!!buyHaltedLineText(s.status, s.buy_halted) && (
                  <Text style={[styles.buyHaltedText, buyHaltedLH]}>{buyHaltedLineText(s.status, s.buy_halted)}</Text>
                )}

                {/*
                  ★왜 청산됐는지★ (2026-09-26 · BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ · PC 는
                  `ScheduledStrategyPanel:1555`) PC 는 종료 목록 줄마다 청산 사유를
                  한글로 적는데 폰은 **한 곳도 안 적었다**(전수 grep 기준 이 파일의
                  `exit_reason` 은 일시정지 판정에만 쓰였다). 서버는 진작부터
                  `exit_reason` 을 내려주고 폰도 그 말표(`scheduledExitReasonLabel`)를
                  이미 들고 있었다 — 성과 카드의 **최고·최저 두 줄에만** 썼을 뿐이다.
                  그래서 폰만 보는 고객은 자기 전략이 목표가에 닿아 끓난 것인지, 손절로
                  잘린 것인지, 급락 안전장치가 잡은 것인지를 구분할 방법이 0곳이었다.
                  ★배지와 겹치지 않게 — 사유가 비면 0픽셀이다★ PC 는 사유가 비면 상태
                  이름으로 되돌아가는데, 폰은 그 상태를 이미 오른쪽 배지가 찍고 있어
                  같은 말을 두 번 적게 된다. 모르는 사유는 원문 그대로 남긴다(§178).
                  ★«진행 중»·«일시정지» 에는 안 적는다★ 아직 청산하지 않은 줄에
                  청산 사유를 붙이면 끝난 것처럼 보인다 — PC 도 종료 목록에만 붙였다.
                */}
                {(() => {
                  if (scheduledGroup(s.status) !== 'closed' || pausedView.paused) return null;
                  const exitText = scheduledExitReasonLabel(s.exit_reason);
                  if (!exitText) return null;
                  return (
                    <>
                      <Text style={styles.exitReasonText}>청산 사유 · {exitText}</Text>
                      {/* ★사유 이름과 할 일은 다른 문장이다★ 「라이선스 만료·계정 정지」는
                          왜 끝났는지만 말한다 — 다시 등록해야 한다는 사실·고객센터 번호는
                          이 한 줄이 덧붙인다(PC·웹과 같은 글자). */}
                      {scheduledExpiredDetailNote(s.exit_reason) && (
                        <Text style={styles.exitDetailNoteText}>
                          {scheduledExpiredDetailNote(s.exit_reason)}
                        </Text>
                      )}
                    </>
                  );
                })()}

                {/*
                  ★이 예약은 조건이 도달해도 주문이 한 건도 안 나간다★
                  (2026-09-10 · BACKLOG ㋐-3′ᵃ¹ᵖ¹ˢ¹ᵈ²¹ · PC 는 `52ce8a232`)
                  직전 조각들은 죽은 계좌로 **새로 등록하는 것**만 막았다. 그 게이트
                  이전에 걸어 둔 줄은 그대로 남아 「진행 중」으로만 그려진다 — 사유는
                  🔍 를 눌러야 보이고 「일시적 연결 실패」처럼 읽힌다.
                  ★가장 센 것을 맨 위에★ 자산군이 지원돼도 계좌가 죽어 있으면
                  조건감시조차 못 한다 — 아래 배지들보다 먼저 말해야 한다.
                  ★계좌를 아직 못 읽었거나 모르는 계좌면 0픽셀이다★ 근거 없이
                  "안 나간다" 고 단정하지 않는다(§178).
                */}
                {/* «종료» 묶음은 이미 끝난 것이라 이 말이 쓸모없다 — PC 도 «진행 중»·
                    «일시정지» 두 목록에만 붙였다(BACKLOG ᵈ²² 는 따로 잰다). */}
                {(() => {
                  if (scheduledGroup(s.status) !== 'active') return null;
                  const dead = scheduledRowDeadNotice(s.instance_id, insts);
                  if (!dead) return null;
                  return (
                    <View style={styles.deadRowBox}>
                      <Text style={[styles.deadRowText, deadRowLH]}>{dead.mark} {dead.text}</Text>
                    </View>
                  );
                })()}

                {/*
                  ★이 전략이 어느 거래소로 몇 시까지 주문을 내는지★
                  (2026-09-11 · BACKLOG ㋐-2ᵃ¹ᵃᵛ³ᵃ¹ᵇ²ᵃ¹ᵃ · PC 는 `ScheduledStrategyPanel:1043`)
                  서버는 전략마다 `venue` 를 가지고 엔진은 그 값으로 접수 시간대를 가른다
                  (krx 09:00~15:30 · nxt/auto 08:00~20:00). 바로 아래 경고는 **비회원
                  증권사** 계좌에만 붙으므로, 그 경고가 안 붙는 대부분의 고객은 자기
                  전략이 몇 시까지 주문을 내는 설정인지 폰에서 알 방법이 없었다 —
                  상태바가 15:30 부터 「장 마감」이라 적는 동안 `auto` 전략은 20:00 까지
                  주문을 낸다. 판정·표는 PC 와 **같은 한 벌**(`scheduledVenue.ts`)이다.
                  ★국내주식이 아니거나 서버가 값을 안 주면 0픽셀이다★ (§178)
                  ★«종료» 묶음에는 안 적는다★ 지난 전략이 몇 시까지 주문을 냈는지는
                  지금 달라질 수 없는 사실이라 현재형(「접수」)으로 적으면 틀린 말이 된다.
                */}
                {(() => {
                  if (scheduledGroup(s.status) !== 'active') return null;
                  const v = scheduledVenueText(s.asset_class, s.venue);
                  if (!v) return null;
                  const choices = scheduledVenueEditChoices(s.asset_class, s.venue);
                  const cur = scheduledVenueCurrent(s.venue);
                  const busy = venueBusyId === s.id;
                  return (
                    <View>
                      <Text style={[styles.venueRowText, venueRowLH]}>거래소 {scheduledVenueLine(v)}</Text>
                      {/*
                        ★그 날만 시간표가 다른 날, 위 줄은 ⟪평소 표⟫ 라 거짓이다★
                        (2026-10-09 · BACKLOG ᵈʳᵛ-ʰʳˢᵗᵈʸ ㊀ 폰 몫)
                        수능일(2026-11-19) KRX 는 10:00~16:30 · NXT·SOR 는 10:00~20:00 이다
                        (NXT 는 프리마켓을 안 열어 08:00~10:00 두 시간이 없다). 그 날 위 줄만
                        읽은 고객은 ⑴ 08:00 에 접수될 것으로 기다리고 ⑵ KRX 전략이라면
                        15:30 에 끝난 줄 알고 **실제로 열려 있는 한 시간**을 안 쓴다.
                        ★문장·판정은 폰에 이미 있는 한 벌이다★ 「🏛 거래소 정보」 카드가 쓰는
                        `lib/venuesState.venueHoursTodayView` 를 `scheduledVenueTodayNote` 가
                        그대로 부른다 — 말을 새로 짓지 않는다(갈리면 두 화면이 다르게 적는다).
                        ★평소와 같은 날·아직 못 받은 회는 0픽셀이다★ (§178)
                      */}
                      {(() => {
                        const todayNote = scheduledVenueTodayNote(s.asset_class, s.venue, venueRows);
                        if (!todayNote) return null;
                        return (
                          <Text style={[styles.venueRowText, venueRowLH, styles.venueTodayNote]}>
                            {todayNote}
                          </Text>
                        );
                      })()}
                      {/*
                        ★여기서 바꿀 수 있다 — PC 와 같은 값·같은 규칙★
                        (2026-09-11 · BACKLOG ㋐-2ᵃ¹ᵃᵛ³ᵃ¹ᵃ²ᵃ · PC 는 `ScheduledStrategyPanel` `VenueRow`)
                        고르는 값은 `scheduledVenueEditChoices` 한 벌이 정한다 — 지금 값은
                        언제나 목록에 있고(폰 등록 폼으로 만든 `nxt` 전략), 표에 없는 값이면
                        아예 안 그린다(§178).
                        ★체결 거래소 지정이 아니다★ 바뀌는 것은 엔진이 조건을 보고 주문을
                        내는 **접수 시간대** 하나뿐이라 칸에 이름이 아니라 시간을 함께 적는다.
                      */}
                      {choices && (
                        <View style={styles.venuePickRow}>
                          {choices.map((c) => {
                            const on = c === cur;
                            return (
                              <TouchableOpacity
                                key={c}
                                onPress={() => { if (!on) onPickVenue(s, c); }}
                                disabled={busy || on}
                                style={[styles.venueChip, on && styles.venueChipOn, busy && styles.venueChipBusy]}
                              >
                                <Text style={[styles.venueChipText, on && styles.venueChipTextOn]}>
                                  {scheduledVenueEditLabel(c)}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                          {busy && <ActivityIndicator size="small" color={Colors.textSecondary} />}
                        </View>
                      )}
                    </View>
                  );
                })()}

                {/*
                  ★그 거래소 설정이 이 계좌의 증권사로 통하는지★
                  (2026-09-11 · BACKLOG ㋐-2ᵃ¹ᵃᵛ³ᵃ¹ᵇ²ᵃ¹ · PC 는 `b0778c9b6`)
                  경고가 붙기 전에 등록해 둔 국내주식 전략은 그대로 돈다. `auto`(기본값)
                  는 20:00 까지 주문을 내는데, 그 계좌의 증권사가 넥스트레이드 회원이
                  아니면 15:30 이후 주문이 거절되고 3연속이면 전략이 **영구 정지**된다.
                  판정은 `nxtVenueNote` 한 벌 — 등록 폼(`scheduled-new.tsx`)과 같은 것이다.
                  ★⛔ 줄 위에 겹쳐 적지 않는다★ 어댑터가 0건인 계좌는 조건이 도달해도
                  주문이 한 건도 안 나간다 — 거절도 3연속 정지도 없다. 그 위에
                  「15:30 이후 거절될 수 있습니다」 를 겹치면 틀린 말이 된다(§178).
                */}
                {(() => {
                  if (scheduledGroup(s.status) !== 'active') return null;
                  if (scheduledRowDeadNotice(s.instance_id, insts)) return null;
                  const note = scheduledRowNxtNote({
                    assetClass: s.asset_class,
                    venue: s.venue,
                    instanceId: s.instance_id,
                    instances: insts,
                    members: nxtMembers,
                    label: brokerLabel,
                    membersFailed: nxtFailureRowIds.has(s.id),
                  });
                  if (!note) return null;
                  return note.tone === 'warn' ? (
                    <View style={styles.noLiveOrder}>
                      <Text style={[styles.noLiveOrderText, noLiveOrderLH]}>⚠ {note.text}</Text>
                    </View>
                  ) : (
                    <Text style={[styles.nxtOkText, nxtOkLH]}>{note.text}</Text>
                  );
                })()}

                {/*
                  ★실주문이 안 나가는 자산군은 반드시 알린다(§178)★
                  국내 선물·옵션은 조건감시와 기록은 정상 동작하지만 주문 POST 가
                  차단돼 있다(_LIVE_ORDER_ENABLED=False). 상태칩에 '실행중' 으로만
                  보이면 고객은 주문이 나간 줄 안다.
                  백엔드는 이 필드를 보내고 데스크톱은 표시하는데 모바일만 버리고
                  있었다 — 오늘 강제청산·체결 알림에서도 같은 구멍이 있었다.
                */}
                {s.live_order_supported === false && (
                  <View style={styles.noLiveOrder}>
                    <Text style={[styles.noLiveOrderText, noLiveOrderLH]}>
                      ⚠ {s.live_order_notice
                        || '실주문 전송 미지원 — 조건이 맞아도 주문이 나가지 않습니다.'}
                    </Text>
                  </View>
                )}

                {/*
                  ★인스턴스가 멈춰 있어도 예약매매는 계속 감시·주문한다(§178)★
                  '정지' 버튼을 직접 누르면 전략도 함께 일시정지되지만, 백엔드
                  재시작 뒤 상태 정정으로 'stopped' 가 된 경우에는 전략이 그대로
                  살아 있다. 그때 화면이 인스턴스 '정지됨' 만 보여주면 고객은
                  아무 주문도 안 나간다고 믿는다.
                  ★문구를 폰에서 만들지 않는다★ 서버가 내려준 사실을 그대로 띄운다 —
                  데스크톱(ScheduledStrategyPanel·StrategyRunList)과 같은 한 벌이다.
                  비어 있으면(구버전 서버·확인 못 한 경우) 아무 말도 하지 않는다.
                */}
                {!!s.instance_notice && (
                  <View style={styles.noLiveOrder}>
                    <Text style={[styles.noLiveOrderText, noLiveOrderLH]}>⚠ {s.instance_notice}</Text>
                  </View>
                )}

                {/* 진입 */}
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>진입조건</Text>
                  {/* ★조건 이름은 데스크톱과 같은 표에서 나온다★ 여기 있던
                      COND_LABEL 은 가격 2종·RSI·시장가 넷뿐이라, 폰 등록 폼이
                      내주는 MACD·MA·볼린저 전략은 라벨이 undefined 로 사라지고
                      쓰지도 않는 entry_value 만 남아 진입조건 칸이 **'0'** 이었다.
                      조건검색식 진입은 그 자리에 조건식 ID(예: '12')를 찍어
                      진입가처럼 읽혔다. */}
                  {/* ★조건검색식 진입은 '어느 조건식인지' 까지 적는다★
                      `entry_value` 가 가격이 아니라 조건식 ID 라 라벨은 여태
                      '조건검색식 충족' 한 마디였다 — 조건식을 여러 개 만든 고객은
                      이 전략이 그중 무엇으로 사는지 알 길이 없었다. 서버가 이름을
                      내려주면(`entry_condition_name`) 그때만 끼운다. */}
                  <Text style={styles.detailValue}>
                    {finqConditionSavedLabel(
                      scheduledEntryLabel(s.entry_condition_type, s.entry_value, s.asset_class),
                      {
                        entryConditionType: s.entry_condition_type,
                        entryConditionName: s.entry_condition_name,
                        entryConditionMissing: s.entry_condition_missing,
                      },
                    )}
                  </Text>
                </View>

                {/*
                  ★진입조건 칸이 거짓말이 되는 또 하나의 경우(§178)★
                  조건검색식으로 진입하는 전략인데 **그 조건식이 지워졌을 때** 다.
                  엔진은 조건식을 못 찾으면 로그만 남기고 보류한다
                  (`_finq_condition_met` → "삭제됨/소유권 불일치" → `return False`).
                  등록 시점에는 서버가 막지만(`_finq_condition_guard`), 등록한 **뒤에**
                  조건검색 탭에서 지우는 것은 아무도 막지 않는다 — 그때부터 전략은
                  영영 사지 않는데 목록에는 '조건검색식 충족 / 감시중' 만 떠 있다.

                  ★문구는 서버가 쓴다★ `instance_notice` 와 같은 한 벌이다.
                  ★구버전 서버가 필드를 안 주면 침묵한다★ 모르는 것을 '사라졌다' 고
                  말하지 않는다.
                  ★종가매수 전략에는 서버가 이 문장을 내려주지 않는다★ 그 전략은
                  진입 조건을 평가하지 않고 마감 시각에 사기 때문이다.
                */}
                {finqConditionSavedApplies({
                  entryConditionType: s.entry_condition_type,
                  entryConditionMissing: s.entry_condition_missing,
                  entryConditionNotice: s.entry_condition_notice,
                }) && (
                  <Text style={[styles.dcaGateNote, dcaGateLH]}>
                    ⚠️ {finqConditionSavedNote({
                      entryConditionType: s.entry_condition_type,
                      entryConditionMissing: s.entry_condition_missing,
                      entryConditionNotice: s.entry_condition_notice,
                    })}
                  </Text>
                )}

                {/* ★고지 다음에 **고칠 길**이 온다★ 위 문장은 "전략을 새로 등록하세요"
                    라고 말한다 — 그러면 고객은 종목·수량·익절·손절·만기를 전부 다시
                    입력해야 한다. 조건식 하나만 다시 고르면 그 전략이 그대로 살아난다.
                    ★고지문은 한 글자도 안 바꿨다★ 서버가 쓰는 문장이고 PC 와 한 벌이다.
                    ★서버가 받을 때만 보여준다★ 조건검색식 진입 + 진입 전(감시중). */}
                {retargetable(s) && (conds ?? []).length > 0 && (
                  <View style={styles.retargetBox}>
                    <Text style={styles.retargetLabel}>다시 지정할 조건검색식</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.retargetChips}>
                      {(conds ?? []).map((c) => {
                        const on = pickCond[s.id] === c.id;
                        return (
                          <TouchableOpacity
                            key={c.id}
                            onPress={() => setPickCond((prev) => ({ ...prev, [s.id]: on ? 0 : c.id }))}
                            disabled={retargetId === s.id}
                            style={[styles.retargetChip, on && styles.retargetChipOn]}
                          >
                            <Text style={[styles.retargetChipText, on && styles.retargetChipTextOn]}>{c.name}</Text>
                          </TouchableOpacity>
                        );
                      })}
                    </ScrollView>
                    <TouchableOpacity
                      onPress={() => onRetarget(s)}
                      disabled={retargetId === s.id || !(Number(pickCond[s.id]) > 0)}
                      style={[styles.retargetBtn, (retargetId === s.id || !(Number(pickCond[s.id]) > 0)) && styles.retargetBtnOff]}
                    >
                      {retargetId === s.id
                        ? <ActivityIndicator size="small" color={Colors.warning} />
                        : <Text style={styles.retargetBtnText}>이 조건식으로 다시 지정</Text>}
                    </TouchableOpacity>
                  </View>
                )}
                {/* 고를 것이 없거나 목록을 못 읽었을 때 — 빈 칸만 남기지 않고 사유를 적는다(§178). */}
                {retargetable(s) && condsHint && (
                  <View>
                    <Text style={[styles.retargetEmpty, retargetHintLH]}>{condsHint.text}</Text>
                    {condsHint.action && (
                      <TouchableOpacity
                        style={[styles.retargetBtn, styles.retargetEmptyBtn]}
                        onPress={() => router.push(condsHint.action!.route as any)}
                      >
                        <Text style={styles.retargetBtnText}>{condsHint.action.label}</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                )}

                {/*
                  ★바로 위 진입조건 줄이 거짓말이 되는 경우가 하나 있다(§178)★
                  종가매수(`buy_at_close`)가 켜진 전략에서 엔진은 그 조건을 **한 번도
                  평가하지 않는다** — 종가매수 분기가 진입을 실행하고 곧바로 `return`
                  한다(`scheduled_strategy_engine.py:2836`). 진입 가격(지정가)도 안 본다
                  (`engine:1580-1581` 의 `"market" if buy_at_close`). 그런데 목록은
                  저장된 조건을 그대로 찍으니, 고객은 'RSI 30 에서 사는 전략' 이
                  돌고 있다고 읽는다 — 실제로는 매일 마감 시각에 시장가로 산다.

                  ★이 전략은 '점검 진단' 줄도 비어 있다★ 종가매수 분기는 창 밖이면
                  `_record_check` 없이 그대로 `return` 한다(휴장일에 마감 시각을
                  지났을 때만 남긴다) — 이 고지가 없으면 폰에서 사실을 알 자리가
                  한 군데도 없다.

                  등록 폼은 이미 이 자리에서 말한다(`ef4f5bb8` · `buyAtCloseEntry.ts`) —
                  등록 전에는 말하고 등록 후에는 침묵하면 안 된다. 목록용 문구는
                  시제가 달라 `buyAtCloseSaved.ts` 로 따로 둔다.

                  ★종가매수를 안 쓴 전략의 화면은 한 글자도 안 바뀐다★
                  ★구버전 서버가 필드를 안 주면(`undefined`) 침묵한다★ 켜졌는지
                  모르는 것을 켜졌다고 말하지 않는다(§178).
                  ★진입 전에만 말한다★ 이미 산 전략에 "마감 시각에 삽니다" 는
                  지난 이야기다(`status === 'pending_entry'` 에서만).
                */}
                {buyAtCloseSavedApplies({
                  buyAtClose: s.buy_at_close,
                  assetClass: s.asset_class,
                  status: s.status,
                  closeTimeKst: s.close_time_kst,
                }) && (
                  <Text style={[styles.dcaGateNote, dcaGateLH]}>
                    ⚠️ {buyAtCloseSavedNote({
                      buyAtClose: s.buy_at_close,
                      assetClass: s.asset_class,
                      status: s.status,
                      closeTimeKst: s.close_time_kst,
                      entryConditionLabel: scheduledEntryLabel(s.entry_condition_type, s.entry_value, s.asset_class),
                    })}
                  </Text>
                )}

                {/*
                  ★진입 사이즈는 1차 투입금일 뿐이다(§178)★
                  차수 물타기를 켠 전략은 차수마다 `진입사이즈 × 배수^(차수-1)` 을
                  **추가로** 산다 — 10만원·3차·배수2 는 실제로 70만원이다.
                  등록 폼에는 이 총액이 붙었지만(`scheduled-new.tsx`) 목록에는
                  없었고, **폰에는 전략 상세 화면이 없다** — 등록을 마친 고객은
                  자기가 얼마까지 사게 되는지 다시 볼 곳이 한 군데도 없었다.
                  계산·침묵 조건은 데스크톱과 한 벌인 `src/lib/dcaPlan.ts`.

                  ★이미 끝난 전략에는 적지 않는다★ 청산·만료·취소된 전략은 더
                  들어갈 돈이 없다 — "들어갑니다" 는 앞으로의 이야기다.
                */}
                {isActive && (() => {
                  const note = dcaPlanNote({
                    entrySizeType: s.entry_size_type,
                    entrySizeValue: s.entry_size_value,
                    tiers: s.dca_max_tiers,
                    multiplier: s.dca_multiplier,
                    dropPct: s.dca_drop_pct,
                    assetClass: s.asset_class,
                  });
                  /*
                    ★총액을 적고 끝내지 않는다 — 고객이 적어 둔 상한과 견준다★
                    PC 는 이 사실을 목록·상세 두 자리에서 말하는데
                    (`dcaPreviewText.dcaCapOverrunShort`/`…Note` →
                    `ScheduledStrategyPanel.tsx:245`·`StrategyPanel.tsx:537`)
                    폰에는 그 자리가 ★0곳★ 이었다. 상한은 클라이언트 쪽 설정이고
                    ⟪엔진은 총액을 막지 않는다⟫ — 폰만 쓰는 고객은 자기가 적어 둔
                    상한이 지켜지는 줄 알았다. 침묵 조건은 `dcaCapOverrunNote` 한 벌이
                    쥔다(못 읽음 · 무제한 · 달러 정산 · 계약 수 · 상한 안).
                    ★줄 높이는 위 총액 줄과 같은 한 벌을 쓴다★ 같은 자리에 잇달아
                    서는 같은 크기의 글이다.
                  */
                  const capNote = dcaCapOverrunNote({
                    entrySizeType: s.entry_size_type,
                    entrySizeValue: s.entry_size_value,
                    tiers: s.dca_max_tiers,
                    multiplier: s.dca_multiplier,
                    dropPct: s.dca_drop_pct,
                    assetClass: s.asset_class,
                    perStockCap,
                    capReadFailed: perStockCapFailed,
                  });
                  return (note || capNote) ? (
                    <>
                      {note ? <Text style={[styles.dcaTotalNote, dcaTotalLH]}>⚠️ {note}</Text> : null}
                      {capNote ? <Text style={[styles.dcaTotalNote, dcaTotalLH]}>⚠️ {capNote}</Text> : null}
                    </>
                  ) : null;
                })()}

                {/*
                  ★총액 줄이 조용히 사라지면 '3차 물타기가 걸려 있다' 로 읽힌다★
                  하락 트리거(`dca_drop_pct`)가 0 이면 엔진은 2차 이후를 평가조차
                  하지 않는다(`scheduled_strategy_engine.py:2097`). 그러면 위
                  `dcaPlanNote` 는 총액을 적지 않는다 — 들어갈 돈이 1차뿐이라
                  총액을 적는 것이 없는 지출을 지어내는 일이기 때문이다(§178).
                  문제는 그 자리에 **아무것도 남지 않았다는 것**이다. 목록의 이
                  전략은 '최대 3차' 로 등록돼 있고 폰은 침묵하니, 고객은 3차
                  물타기가 돌고 있다고 믿는다. 실제로 나가는 주문은 1차뿐이다.
                  등록 폼은 `a5b25e4d`·`78f7219c` 로 이미 이 자리에서 말한다 —
                  등록 전에는 말하고 등록 후에는 침묵하면 안 된다.

                  ★총액 줄과 배타적이다★ `dcaDropGateApplies` 가 참이면
                  `dcaPlanNote` 는 반드시 `null` 이다(회차 2 이상 · 하락 0).
                  같은 자리에서 두 줄이 서로 다른 말을 하지 않는다.

                  ★모르면 말하지 않는다★ 구버전 서버가 `dca_drop_pct` 를 안 주면
                  (`undefined`) `dcaDropGateApplies` 는 `false` 다 — 없는 결함을
                  지어내지 않는다(§178).
                */}
                {/*
                  ★위 총액 줄은 «계획» 이고 이 줄이 «지금» 이다★ 백엔드는 체결된
                  차수(`dca_current_tier`)를 이미 내려주는데 폰에는 그 칸을 읽는
                  자리가 **0곳**이었다(2026-09-27 · `git grep` 으로 셌다). 그래서
                  3차 물타기 전략이 1차만 산 상태인지 3차까지 다 산 상태인지 —
                  곧 **내 돈이 얼마나 이미 들어갔는지** — 를 볼 곳이 한 군데도
                  없었다. 데스크톱은 목록·패널 양쪽에서 `{tier}/{tiers}` 로
                  이미 그린다(`StrategyRunList.tsx:566`).

                  ★총액 줄과 배타적이지 않다★ 위는 최대 얼마가 들어가는지,
                  이 줄은 그중 몇 차가 이미 들어갔는지라 서로 다른 사실이다.
                  침묵 조건(모르는 칸·0차·단발·하락 0)은 `dcaTierProgressNote`
                  한 벌이 쥔다.

                  ★분할매수가 도는 줄에도 낸다(2026-09-27 · 조각 ᵈʳᵛ-ᵈᶜᵃᵗⁱᵉʳ ⑵)★
                  종전 문은 `isActive`(`pending_entry`·`entered`) 둘뿐이라 **분할매수
                  중(`entering`)인 전략에는 이 줄이 0곳**이었다. 그 상태는 폰 '진행 중'
                  탭에 이미 들어 있고(`ACTIVE_STATUSES`), PC 는 같은 칸을 상태와
                  무관하게 회차 점으로 이미 그린다(`StrategyRunList.tsx:566`) — 폰만
                  못 봤다. 엔진은 분할 조각마다 `dca_current_tier = 1` 을 쓰므로
                  (`_split_buy_tranche:3567`) 그 구간에도 읽을 수가 **있다**.
                  문구는 판정 한 벌이 갈라 쓴다(「체결」/「진행 중」).

                  ★청산 중(`exiting`)에도 낸다(2026-09-27 · 조각 ᵈʳᵛ-ᵈᶜᵃᵗⁱᵉʳ ⑵ⁱⁱ)★
                  분할매도가 도는 전략도 PC 는 같은 칸을 회차 점으로 이미 그린다
                  (`StrategyRunList.tsx:566` — `items.map` 이 상태로 거르지 않는다).
                  즉 «내 돈이 몇 차까지 들어간 채 지금 팔리고 있는가» 를 폰에서만
                  못 봤다. 차수는 그 구간에서 **정말 체결된** 수다 — 분할매도는
                  `entered` 갈래에서만 시작되므로(`engine:4668`) `exiting` 에는
                  `entered` 를 거쳐서만 닿는다. 다만 더 들어갈 돈은 0원이므로
                  「남았습니다」를 쓰지 않는다 — 꼬리를 판정이 갈라 쓴다.
                  ★위 배지와 다른 사실이다★ 배지의 「분할매도중 1/3」은 **매도 조각**
                  이고(`splitTrancheProgressText`) 이 줄은 **물타기 차수**다.

                  ★일시정지한 줄에도 낸다 · 문을 판정 한 벌로 바꿨다
                    (2026-09-28 · 조각 ᵈʳᵛ-ʳᶜʸᶜ¹ ⓘ)★ 종전 문은 상태 셋을 손으로 나열해
                  `paused` 가 빠져 있었는데, 이 목록은 **일시정지된 전략도 같은 카드로**
                  그린다(`scheduledGroup` 의 `ACTIVE_STATUSES` 가 `paused` 를 '진행중'
                  으로 센다). 즉 3차 물타기 전략을 멈춰 두면 PC 는 「2/3」을 적고 폰은
                  한 글자도 안 적었다. 상태 이름을 다시 나열하면 또 갈라지므로 이 파일이
                  이미 네 곳에서 쓰는 `scheduledGroup(s.status) === 'active'` 로 바꿨다 —
                  PC 도 같은 판정의 사본을 쓴다(`strategyRunPausedSummary.ts` ·
                  `check_qty_text_parity.py` 가 견준다).
                  ★멈춘 전략에 적어도 거짓이 아니다(§178)★ `paused` 는 되돌릴 수 있는
                  정지라 이미 들어간 차수가 그대로 남고, 지금 멈춰 있다는 사실은 아래
                  일시정지 상자가 따로 적는다.
                */}
                {scheduledGroup(s.status) === 'active' && (() => {
                  const note = dcaTierProgressNote({
                    tiers: s.dca_max_tiers,
                    currentTier: s.dca_current_tier,
                    dropPct: s.dca_drop_pct,
                    status: s.status,
                  });
                  return note ? <Text style={[styles.dcaTierNote, dcaTierLH]}>{note}</Text> : null;
                })()}

                {/* ★위 줄과 **같은 문**이어야 한다(2026-09-28 · 조각 ᵈʳᵛ-ʳᶜʸᶜ¹ ⓘ)★
                    하락 트리거가 0 인 전략에서 위 차수 줄은 꼬리(「2차가 남았습니다」)를
                    **일부러 떼고** 사유를 이 줄에 맡긴다(`dcaTierProgressNote` 의 게이트
                    갈래). 그런데 이 줄의 문은 `isActive` 둘뿐이라, 차수 줄이 다섯 상태로
                    넓어진 뒤 일시정지·분할 중인 전략에서는 「물타기 1/3차 체결」만 서고
                    **왜 2차가 안 오는지가 0곳**이 됐다 — 차수만 적고 사유를 안 적으면
                    2차를 기다리는 것처럼 읽힌다(§178). PC 는 이 줄을 진작부터 다섯
                    상태에 그린다(`StrategyPanel.tsx:361` `dropGateNote` — `!TERMINAL_STATUS`).
                    그래서 두 줄이 한 판정(`scheduledGroup`)을 쓴다. */}
                {scheduledGroup(s.status) === 'active' && dcaDropGateApplies({ tiers: s.dca_max_tiers, dropPct: s.dca_drop_pct }) && (
                  <Text style={[styles.dcaGateNote, dcaGateLH]}>⚠️ {dcaDropGateListNote(Number(s.dca_max_tiers) || 0)}</Text>
                )}

                {/*
                  ★위 줄들은 «언제·얼마가 나가는가» 고 이 줄은 «어떻게 파는가» 다
                  (§178 · 조각 ᵈʳᵛ-ᵉˣᵗᵒʳᵈᵖʰⁿ)★
                  ★없던 사실이 아니다 — 폰에서 읽는 자리가 0곳이었다★ 조회 응답은
                  `use_market_exit` 을 진작부터 싣고(`routes/scheduled_strategy.py:247`)
                  폰 DTO 의 **필수** 칸인데(`client.ts:2188`), 2026-10-15 에
                  `git grep use_market_exit alpha-mobile` 은 4건이 전부 API 타입 선언이거나
                  **보내는 쪽**(`scheduled-new.tsx`·`ai-picks.tsx`)이었다 — 이 카드에는
                  한 건도 없었다. ★폰에는 전략 상세 화면이 아예 없다★ 그래서 폰만 쓰는
                  고객은 지정가 청산으로 등록한 전략을 다시 볼 자리가 영영 0곳이었다.
                  엔진은 청산 네 자리에서 **전부** 이 값으로 주문 종류를 가르고
                  (`scheduled_strategy_engine.py:2582`·`:3295`·`:3437`·`:3847`), 지정가
                  쪽은 한도가격이 그 시점의 `current_price` 라 **가격이 그 아래로
                  지나가면 체결되지 않고 보유가 그대로 남는다.**
                  ★판정·문구는 마켓 상세 표와 같은 한 벌★ `lib/exitOrderTypeSaved` →
                  `marketExitRowVerdict` — 새 낱말 0글자(행 이름도 그 표의 그것이다) ·
                  새 색 0개(`dcaGateNote` 는 이웃 ⚠️ 줄들이 쓰는 그 꼴이다).
                  ★자리는 PC 전략 상세와 같다★ 청산 주문 줄이 신용융자 줄 **위** 다
                  (`StrategyPanel.tsx:1809` → `:1846`).
                  ★시장가(기본값)·모르는 회는 0픽셀★ 이웃 줄들과 같은 규칙으로
                  ⟪위험한 쪽이 켜진 회⟫ 만 적는다 — 거의 모든 고객 화면이 0픽셀도
                  안 바뀐다. 구버전 서버가 칸을 안 주면(`undefined`) 서버 기본값(`True`)
                  으로 「시장가다」 라고 단정하지 않는다(§178).
                  ★끝난 전략에는 0픽셀 · `paused` 는 안 막는다★ 문은 이웃들이 쥔 그 한 벌
                  (`scheduledGroup`)이다 — 멈춰 둬도 보유분은 그대로 남아 재개하면
                  그 방식으로 팔린다.
                */}
                {(() => {
                  const note = exitOrderTypeSavedNote({
                    useMarketExit: s.use_market_exit,
                    status: s.status,
                  });
                  return note ? <Text style={[styles.dcaGateNote, dcaGateLH]}>⚠️ {note}</Text> : null;
                })()}

                {/*
                  ★위 줄들은 «얼마가 들어가는가» 고 이 줄은 «누구 돈인가» 다★
                  등록 폼에는 「신용융자 매수 (레버리지)」 스위치가 있고 그 값은
                  저장돼 엔진이 **실제로 신용 주문**을 내는데
                  (`scheduled_strategy_engine.py:2263`·`:2991`·`:3492`),
                  목록 응답이 싣는 `use_credit` 을 읽는 자리가 폰·PC 통틀어
                  **0곳**이었다(2026-09-27 · `git grep use_credit` 으로 셌다 —
                  양쪽 모두 «요청» 타입 선언뿐이고 그리는 자리가 없다).
                  폰에는 전략 상세 화면도 없으니, 등록을 마친 고객은 자기 전략
                  가운데 **어느 것이 빌린 돈으로 사는지** 다시 볼 곳이 한 군데도
                  없었다 — 이자·반대매매가 걸리는 사실이다.

                  ★살아 있는 전략에만 적는다★ 청산·만료·취소된 전략은 더 살 것이
                  없어 「매수」를 앞날의 이야기로 적으면 거짓이 된다(§178).
                  분할매수·분할매도가 도는 회는 아직 산다.
                  ★일시정지에도 적는다(2026-09-28 · 조각 ᵈʳᵛ-ʳᶜʸᶜ¹ ⓙ)★ 문이 넷
                  (`isActive` 둘 + `entering`·`exiting`)이라 **폰·PC 가 같이**
                  `paused` 에 0픽셀이었다 — 그런데 이 목록은 일시정지된 전략도 같은
                  카드로 그린다(`scheduledGroup` 이 `paused` 를 '진행중' 으로 센다).
                  일시정지는 되돌릴 수 있는 정지라 **빌린 돈으로 산 주식이 그대로
                  남아 이자가 계속 붙고 반대매매 위험도 그대로다** — 멈춰 두면
                  「빌린 돈으로 샀다」를 읽을 곳이 폰·PC 어디에도 0곳이 됐다.
                  ★문구는 0글자 고쳤다★ 이 줄은 앞날의 매수를 약속하는 말이 아니라
                  등록 폼 스위치가 켜져 있다는 **사실**을 그대로 옮긴 것이고
                  (`scheduled-new.tsx:1835`·`:1836` 글자 그대로), 멈춰 둔 회에도
                  그 사실과 이자·반대매매 위험은 변하지 않는다. 지금 멈춰 있다는 것은
                  바로 아래 일시정지 상자가 따로 적는다.
                  ★모르면 침묵한다★ 구버전 서버는 이 칸을 안 준다 —
                  `false` 로 가정해 「현금 매수」라고 적지 않는다
                  (판정 한 벌 `src/lib/creditStrategyNote`).
                */}
                {scheduledGroup(s.status) === 'active' && (() => {
                  const note = creditStrategyNote({ useCredit: s.use_credit });
                  return note ? <Text style={[styles.dcaGateNote, dcaGateLH]}>⚠️ {note}</Text> : null;
                })()}

                {/*
                  ★위 줄들은 «지금 한 바퀴» 고 이 줄은 «몇 바퀴 더 도는가» 다★
                  반복매매(청산 후 자동 재진입)를 켠 전략은 엔진이 청산 뒤 스스로
                  다시 진입한다. 그런데 엔진은 **한도**(`recursive_max_cycles`)에
                  닿으면 재무장을 영영 그만둔다
                  (`scheduled_strategy_engine.py:4714` — `cycle_count >= 한도` 면 `return`).
                  서버는 셋을 다 싣는데(`scheduled_strategy.py:256`·`:257`·`:266`)
                  폰은 목록 DTO 에 그 칸이 아예 없어 **읽는 자리가 0곳**이었다
                  (2026-09-28 · `git grep` 으로 셌다). 폰에는 전략 상세 화면도 없으니
                  「최대 3회」로 걸어 둔 전략이 다 끝났는지 아직 도는지를 볼 곳이
                  한 군데도 없었다 — PC 는 2026-09-28 부터 이 줄을 적는다
                  (`StrategyPanel.tsx` · 판정 한 벌 `recursiveCycleNote`).

                  ★살아 있는 전략에만 적는다(§178)★ 판정이 내는 「몇 회 더 도는가」는
                  앞날의 이야기라 청산·만료·취소된 줄에는 거짓이 된다.
                  ★문이 `paused` 한 칸에서 PC 와 갈려 있었다(2026-09-28 · BACKLOG ᵈʳᵛ-ʳᶜʸᶜ¹ ⓗ)★
                  옮겨 올 때 쓴 문은 이웃 줄들의 넷(`pending_entry`·`entered`·`entering`·
                  `exiting`)이었는데, 이 목록은 **일시정지된 전략도 같은 카드로** 그린다
                  (`pausedView` · `scheduledGroup` 이 `paused` 를 '진행중' 으로 센다).
                  그래서 한도를 다 채운 전략을 일시정지해 두면 PC 는 「다 채웠습니다」를
                  적고 폰은 **0픽셀**이라, 같은 전략을 두 기기로 보는 고객이 서로 다른
                  말을 들었다. PC 의 문은 `!TERMINAL_STATUS`(`exited`·`expired`·
                  `cancelled` 만 뺀다 · `StrategyPanel.tsx:673`)이고, 이 파일이 이미 쓰는
                  `scheduledGroup(...) === 'active'`(`:967`·`:991`·`:1045`)가 그것과
                  **같은 다섯**이다 — 새 판정을 0개 지었다.
                  ★일시정지에 적어도 거짓이 아니다★ `paused` 는 되돌릴 수 있는 정지라
                  (`scheduledGroup` 머리말 · 배지 색도 끝난 것과 갈라 둔다) 한도는 그대로
                  남아 재개하면 이어진다. 지금 멈춰 있다는 사실은 바로 아래 일시정지
                  상자가 따로 적는다 — 이 줄이 겹쳐 말하지 않는다.
                  ★모르면 침묵한다★ 반복매매를 안 쓴 전략·`cycle_count` 를 안 주는
                  구버전 서버는 한 글자도 안 적는다 — 그 고객 화면은 0픽셀도 안 바뀐다.
                */}
                {scheduledGroup(s.status) === 'active' && (() => {
                  // 칸 셋을 **한 번만** 모은다 — 두 판정에 같은 값을 따로 적으면
                  // 한쪽만 고쳐져 문구와 색이 서로 다른 전략을 가리키는 꼴이 난다.
                  const cyc = {
                    recursive: s.recursive,
                    maxCycles: s.recursive_max_cycles,
                    cycleCount: s.cycle_count,
                  };
                  const note = recursiveCycleNote(cyc);
                  if (!note) return null;
                  const done = recursiveCycleExhausted(cyc);
                  return (
                    <Text style={[done ? styles.recursiveCycleDoneNote : styles.recursiveCycleNote, recursiveCycleLH]}>
                      {done ? '✓ ' : '↻ '}{note}
                    </Text>
                  );
                })()}

                {/* 체결 — 실제로 확인된 경우에만 '체결'로 보여준다.
                    확인 전이면 증권사가 접수(ack)만 한 상태이고 가격은 그 시점
                    현재가를 가정한 값이다. 체결로 단정하면 안 된다(§178).
                    미확정은 실패가 아니라 "지정가가 아직 안 닿음" 이다.
                    구버전 서버는 이 필드를 안 주므로(undefined) 종전대로 표시.
                    ★그런데 ⟪확정은 아직인데 산 것은 아는⟫ 회가 있다 — 이 카드는
                    그 회까지 「접수」 라고 적었다 (2026-10-09 · 조각 `ᵈʳᵛ-ᶠⁱˡˡˢʳᶜᵖʰⁿ`)★
                    엔진은 ⓐ 잔고 교차확인(`balance`) ⓑ 수량만 받은 폴링(`broker`)
                    ⓒ 재기동 대사(`reconcile`) 셋에서 행을 `filled` 로 적고도
                    `fill_price=0` 이라 `entry_fill_confirmed` 를 못 올린다 —
                    ★주식은 들어왔고 모르는 것은 체결가 하나★ 다. 서버는 그 갈림을
                    `entry_fill_source` 로 진작부터 실어 보냈는데(`client.ts:2183`)
                    ★`app/` 에서 읽는 자리가 0건★ 이었다. 안 샀다고 읽은 고객이
                    증권사 앱에서 한 번 더 사면 ★실자금 이중매수★ 다.
                    ★판정·글자를 화면에서 짓지 않는다★ `src/lib/entryFillPending` 한 벌 —
                    판정 넷은 PC 사본과 parity 검사로 묶여 있다(칸 이름은 폰이 좁아
                    「체결」·「접수」 로 원래부터 짧다). */}
                {s.status === 'entered' && s.entry_fill_price > 0 && (
                  <View style={styles.detailRow}>
                    <Text style={styles.detailLabel}>
                      {entryFillLabelText(s.entry_fill_confirmed, s.entry_fill_source)}
                    </Text>
                    <Text
                      style={[
                        styles.detailValue,
                        entryFillQtyPending(s.entry_fill_confirmed, s.entry_fill_source)
                          ? { color: Colors.textMuted }
                          : { color: Colors.profit },
                      ]}
                    >
                      {scheduledQtyText(s.entry_fill_qty, s.asset_class)} @{' '}
                      {entryFillAtPrefix(s.entry_fill_confirmed)}
                      {scheduledPriceText(s.entry_fill_price, s.asset_class)}
                      {entryFillHintText(s.entry_fill_confirmed, s.entry_fill_source)}
                    </Text>
                  </View>
                )}

                {/* ★위 「체결 N」 이 ⟪진입 때 산 수⟫ 가 아닌 회가 있다★ 절반매도가
                    한 번 나가면 엔진이 **같은 함수 안에서** 그 수를 깎는다
                    (`scheduled_strategy_engine.py:3371` 의 `s.entry_fill_qty -= sell_qty` ·
                    바로 다음 줄에서 `half_sold = True` 가 박혀 그 회차에 다시 평가되지
                    않는다). 가격 칸은 `entry_fill_price` 라 ★진입가 그대로★ 여서 수량만
                    절반이다 — 고객은 ⟪체결 기록이 틀렸다⟫ 거나 ⟪증권사가 반만 사 줬다⟫
                    고 읽는다. 「체결」 은 체결을 단정하는 글자다.
                    서버는 `half_sold`·`half_sell_pct` 를 조회마다 싣는데
                    (`routes/scheduled_strategy.py:272`·`:255`) 폰 DTO 가 통째로 버리고
                    있었다. ★폰에는 전략 상세 화면이 없다★ 이 카드가 그 사실을 볼 수
                    있는 폰의 유일한 자리다.
                    ★PC 와 같은 한 벌이다★ 판정·문장을 두 벌로 짓지 않았다 — PC 목록
                    (`StrategyRunList.tsx`)·예약매매 패널이 쓰는 `halfSoldEntryQtyNote`
                    의 사본을 부른다.
                    ★가리키는 칸 이름은 화면에 찍힌 글자만 넘긴다★ 확인된 회엔 「체결」 ·
                    접수만 된 회엔 「접수」 — 둘 다 바로 위 줄에 선다.
                    ★저장된 값·화면의 수는 한 글자도 안 고친다★ 읽기 한 줄이다. */}
                {(() => {
                  const note = halfSoldEntryQtyNote({
                    halfSold: s.half_sold,
                    halfSellPct: s.half_sell_pct,
                    status: s.status,
                    qty: s.entry_fill_qty,
                    qtyLabel: entryFillLabelText(s.entry_fill_confirmed, s.entry_fill_source),
                  });
                  if (!note) return null;
                  return (
                    <Text style={[styles.checkNoteText, exitUnconfirmedLH, { color: Colors.warning }]}>
                      ✂ {note}
                    </Text>
                  );
                })()}

                {/* ★위 「체결 … @ 가격」 을 읽은 고객이 ⟪다음 물타기는 거기서 5% 아래⟫ 로
                    셈한다 — 엔진이 보는 자리가 아니다 (2026-10-07 · 조각 `ᵈʳᵛ-ᵈᶜᵃⁿˣᵗᵖˣ⁴`)★
                    다음 차수는 `_dca_should_add`(`scheduled_strategy_engine.py:3119`) 가
                    참일 때만 나가고, 그 함수가 재는 기준은 ★「직전 차수 체결가」★ 다 —
                    `base = dca_last_fill_price or entry_fill_price`(`:3125`) ·
                    `base * (1 - dca_drop_pct/100)`(`:3127`). 2차가 체결되는 자리에서 엔진은
                    두 칸에 **서로 다른 값**을 적는다(`:3193`~`:3198` — 위 줄의 가격은
                    가중평균이고 기준가는 **그 차수의 체결가**다).
                    ★없던 사실이 아니다 — 폰에는 선언조차 0줄이었다★ 조회 응답은
                    `dca_last_fill_price` 를 진작부터 싣는데(`routes/scheduled_strategy.py:271`)
                    `alpha-mobile/` 전체 grep **0건** 이었다(2026-10-07 · 소스로 셌다). 같은
                    전략을 PC 에서 보면 세 화면이 전부 ➕ 줄을 그리는데(전략 상세 `1e54a7ca3` ·
                    「전략」 목록 `fed02d2b6` · 예약매매 패널 `d7363fa56`) **폰만 0곳**이었고,
                    ★폰에는 전략 상세 화면이 없다★ — 이 카드가 그 사실을 볼 수 있는 유일한 자리다.
                    ★판정·식·문장은 PC 와 같은 한 벌의 사본이다★ `src/lib/dcaNextTriggerNote` —
                    화면은 서버 칸을 넘기기만 하고 트리거를 다시 셈하지 않는다.
                    ★화면에 실제로 찍힌 글자만 넘긴다★ 이 카드에 「평단」 이라는 글자는
                    **0개**(grep 0건)이고 같은 수를 바로 위 줄이 「체결 … @ 가격」 으로 찍는다 —
                    그래서 칸 이름으로 「체결」 을 넘긴다. 확인 전(「접수 … @ 약 …」)에는 그
                    가격이 가정값이라 이름을 넘기지 않아 「위에 찍힌 68,500원」 으로 적힌다
                    (화면에 없는 칸 이름·확정 안 된 수를 가리키지 않는다 · §178 — PC 예약매매
                    패널이 같은 자리에서 쓰는 잣대 그대로다).
                    ★자리가 위 줄 바로 아래인 근거★ 문장의 「위 「체결」」 이 가리킬 글자가 늘
                    바로 위에 선다 — 같은 줄을 가리키는 절반매도(✂) 한 줄 다음이다.
                    ★모르면 침묵한다★ `entered` 아닌 갈래·매수정지·회차 1 이하·하락 트리거
                    0·남은 차수 0·기준가 미확인은 **0픽셀** 이고 「곧 들어옵니다」 로 바꿔
                    적지 않는다(§178). ★바꾸기 칸 0개★ 읽기 한 줄뿐이고 저장된 값 0글자 바뀜. */}
                {s.status === 'entered' && s.entry_fill_price > 0 && (() => {
                  const note = dcaNextTriggerNote({
                    status: s.status,
                    buyHalted: s.buy_halted,
                    tiers: s.dca_max_tiers,
                    currentTier: s.dca_current_tier,
                    dropPct: s.dca_drop_pct,
                    lastFillPrice: s.dca_last_fill_price,
                    entryFillPrice: s.entry_fill_price,
                    assetClass: s.asset_class,
                    avgLabel: entryFillQtyPending(s.entry_fill_confirmed, s.entry_fill_source) ? null : '체결',
                  });
                  if (!note) return null;
                  return <Text style={[styles.dcaNextNote, dcaNextLH]}>➕ {note}</Text>;
                })()}

                {/* 매도 조건 —
                    ★보유선이 켜진 전략은 손절선으로 안 끊는다★ 엔진은 보유선이 0보다
                    크면 손절선을 **평가조차 하지 않는다**
                    (`scheduled_strategy_engine.py:541-546` 의 `if/elif`). 폰 등록 폼은
                    보유선을 켜도 손절률을 **같이** 보내므로(`scheduled-new.tsx:313,324`),
                    보유선 -5% / 손절 1.5% 로 등록한 고객의 목록에 `SL -1.5%` 가 떴다 —
                    엔진은 -5% 에서 끊는다. 표기는 `exitSavedCutText` 한 곳에서 만든다
                    (PC 와 같은 사본). 보유선을 안 쓴 고객의 화면은 한 글자도 안 바뀐다. */}
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>매도조건</Text>
                  <Text style={styles.detailValue}>
                    {exitSavedTpText({ takeProfitPct: s.take_profit_pct })} / {exitSavedCutText({ stopLossPct: s.stop_loss_pct, holdLinePct: s.hold_line_pct })}
                    {s.trailing_arm_pct ? ` / 트레일 +${s.trailing_arm_pct}` : ''}
                  </Text>
                </View>

                {/* ★위 줄에서 전량이 나가지 않는 전략이 있다★ 절반익절(`half_sell_pct`)이
                    걸려 있으면 엔진은 평단 +N% 에서 ⟪보유의 절반⟫ 을 ★먼저★ 팔고 그
                    사이클을 `return` 한다(`scheduled_strategy_engine.py:4823`~`:4834` ·
                    수량은 `int(total / 2)` 로 `:3244` 언제나 절반) — 「매도조건」 은 그 뒤
                    남은 절반에 걸린다. 그런데 이 줄은 절반익절이 걸린 전략에도 ★같은
                    글자★ 였고, 그 사실을 적는 폰 화면이 ★0곳★ 이었다(✂ 줄은
                    `half_sold === true` 에만 선다 — 나가기 전에는 0픽셀이다).
                    ★폰에는 전략 상세 화면이 없다★ 이 카드가 그 자리다.
                    ★저장된 숫자를 손대지 않는다(§178)★ 위 줄은 그대로 두고 한 줄을
                    덧붙일 뿐이다 · ★절반익절을 안 걸어 둔 고객의 화면은 한 글자도
                    안 바뀐다★ · 판정·침묵 규칙은 `src/lib/halfSoldNote.ts` 의
                    `halfSellArmedNote` 한 벌이고 시험이 못 박는다. */}
                {(() => {
                  const note = halfSellArmedNote({
                    halfSellPct: s.half_sell_pct,
                    halfSold: s.half_sold,
                    status: s.status,
                    autoHoldEnabled: s.auto_hold_enabled,
                    exitLabel: '매도조건',
                  });
                  if (!note) return null;
                  return (
                    <Text style={[styles.checkNoteText, exitUnconfirmedLH, { color: Colors.textSecondary }]}>
                      ✂ {note}
                    </Text>
                  );
                })()}

                {/*
                  ★위 매도조건 줄이 통째로 안 도는 전략이 있다★ PC 등록 폼에서
                  '자동보유선'(#8 계단식 트레일링 익절)을 골라 등록하면
                  (`StrategyForm.tsx:588~591`), 엔진은 그 분기에서 **매 폴링 `return`**
                  한다(`scheduled_strategy_engine.py:3002~3030`) — 정규 익절·절반매도·
                  트레일링·보유선을 **평가조차 하지 않고** 하드 손절만 병행한다.
                  그런데 폰 목록은 저장된 `TP +2.0% / SL -1.5%` 를 그대로 찍어,
                  고객은 +2% 에 파는 전략인 줄 알고 있었다. 백엔드는 이 사실을 진작
                  내려주고 있었는데(`scheduled_strategy.py:226~230`) 폰 DTO 가
                  통째로 버렸다. ★폰에는 전략 상세 화면이 없다★ 이 목록이 그 사실을
                  볼 수 있는 유일한 자리다.

                  ★저장된 숫자를 손대지 않는다(§178)★ 위 줄은 그대로 두고 아래 한
                  줄을 덧붙일 뿐이다 — 값을 몰래 고쳐 쓰지 않는다.
                  ★안 쓰는 고객의 화면은 한 글자도 안 바뀐다★ 꺼진 전략·구버전 서버
                  (`undefined`)는 `autoHoldApplies` 가 거짓이라 아무것도 안 뜬다.
                  ★진행 중인 전략에만★ 이미 끝난 전략은 고칠 수 없다.
                  ★PC 짝은 아직 없다★ 데스크톱은 폼에서 보내기만 하고 목록에서
                  읽지 않는다 — 같은 줄을 다는 회차는 `src/lib/autoHoldNote.ts` 를
                  옮겨 쓰고 두 벌로 적지 마라.
                */}
                {isActive && autoHoldApplies({
                  enabled: s.auto_hold_enabled,
                  firstPct: s.auto_hold_first_pct,
                  stepPct: s.auto_hold_step_pct,
                  scalePct: s.auto_hold_scale_pct,
                  level: s.auto_hold_level,
                }) && (
                  <>
                    <View style={styles.detailRow}>
                      <Text style={styles.detailLabel}>실제 매도</Text>
                      <Text style={styles.detailValue}>
                        {autoHoldSpecText({
                          enabled: s.auto_hold_enabled,
                          firstPct: s.auto_hold_first_pct,
                          stepPct: s.auto_hold_step_pct,
                          scalePct: s.auto_hold_scale_pct,
                        })}
                      </Text>
                    </View>
                    <Text style={[styles.dcaGateNote, dcaGateLH]}>
                      ⚠️ {autoHoldNote({
                        enabled: s.auto_hold_enabled,
                        firstPct: s.auto_hold_first_pct,
                        stepPct: s.auto_hold_step_pct,
                        scalePct: s.auto_hold_scale_pct,
                        level: s.auto_hold_level,
                      })}
                    </Text>
                  </>
                )}

                {/*
                  ★켠 줄 아는 트레일링이 목록에서 조용히 사라진다★ 바로 위 매도조건
                  줄은 `s.trailing_arm_pct ?` 로 그린다 — 발동이 0 으로 저장된 전략은
                  트레일 표시가 통째로 빠져 고객은 '안 뜨네' 로 읽는다. 엔진은 발동·
                  거리가 **둘 다 0 이 아닐 때만** 트레일링을 평가하므로
                  (`scheduled_strategy_engine.py:549` 의 `and` 게이트) 그 전략에는
                  익절·손절만 적용된다. 거리가 음수면 반대로 발동하는 순간 곧바로
                  청산되는데 그때는 `+-0.3` 처럼 찍힐 뿐 아무 설명이 없었다.
                  등록 폼(`e1c0bb5c`)은 이미 이 자리에서 말한다 — 등록 전에는 말하고
                  등록 후에는 침묵하면 안 된다. 데스크톱에는 이미 짝이 있다
                  (`TrailingGateBadge`, `b635648b`).

                  ★제대로 등록한 고객의 화면은 한 글자도 안 바뀐다★ 둘 다 0 초과면
                  `trailingSavedGateNote` 는 `null` 이다. 트레일링을 안 쓴 전략도
                  두 값이 `null` 이라 `null` — 없는 결함을 지어내지 않는다(§178).
                  구버전 서버가 필드를 안 줘도(`undefined`) 마찬가지로 침묵한다.

                  ★진행 중인 전략에만★ 이미 끝난 전략은 고칠 수 없다.
                */}
                {/*
                  ★자동보유선을 켠 전략엔 한 글자도 적지 않는다 (2026-10-03 · 조각 ㈡)★
                  엔진은 그 가지 끝에서 `return` 으로 정규 매도 로직을 통째로 건너뛴다
                  (`scheduled_strategy_engine.py:4684` 「자동보유선 관리 중 — 정규 매도
                  로직 스킵」) ⇒ `_check_exit_condition:796` 의 트레일링 문이 **한 번도
                  불리지 않으므로** 「발동하는 순간 곧바로 청산됩니다」 는 그 전략에
                  ★거짓★ 이다 — 이 카드는 바로 위에서 자동보유선이 매도를 전담한다는
                  사실을 이미 적고 있어 ★두 줄이 서로 어긋났다.★ 판정은 ★한 벌★ 에
                  있다(`autoHoldEnabled`) — 서버 그물(`scheduled_inverted_trailing_reason`
                  첫 줄)·PC 두 화면과 같은 잣대다.
                */}
                {isActive && trailingSavedGateApplies({ armPct: s.trailing_arm_pct, distancePct: s.trailing_distance_pct, autoHoldEnabled: s.auto_hold_enabled }) && (
                  <Text style={[styles.dcaGateNote, dcaGateLH]}>
                    ⚠️ {trailingSavedGateNote({ armPct: s.trailing_arm_pct, distancePct: s.trailing_distance_pct, autoHoldEnabled: s.auto_hold_enabled })}
                  </Text>
                )}

                {/*
                  ★위 `SL -0%` 는 '본전에서 끊는다' 는 뜻이 아니다★ 매도조건 줄은
                  저장된 값을 그대로 찍는데, 0 으로 저장된 전략에서 엔진은 그 조건을
                  **아예 평가하지 않는다**(`scheduled_strategy_engine.py:536,545` 의
                  `or 999`). 폰 등록 폼은 이미 말하는데(`45e63773`) 등록한 뒤에는
                  폰의 어느 화면도 말하지 않았다. PC 목록에는 이미 짝이 있다
                  (`ExitGateBadge`, `3496f19f`).

                  ★저장된 숫자를 손대지 않는다★ 위 `TP +N% / SL -N%` 줄은 그대로 두고
                  (§178) 아래 한 줄을 덧붙일 뿐이다 — 값을 몰래 고쳐 쓰지 않는다.

                  ★보유선이 켜진 전략은 침묵한다★ 엔진이 손절선 대신 그 선으로 끊으므로
                  손절 0 이 결함이 아니다(`exitSavedGateReasons`).
                  ★구버전 서버가 필드를 안 내려주면(`undefined`) 침묵한다★ 0 인지
                  알 수 없는 것을 '안 돈다' 고 단정하지 않는다(§178).
                  ★제대로 등록한 고객(기본값 2.0/1.5)의 화면은 한 글자도 안 바뀐다★
                  ★트레일링 고지와 독립이다★ 그건 트레일링 쪽 사실이라 서로를
                  대신하지 못한다 — 데스크톱도 두 줄을 나란히 단다.
                  ★자동보유선이 켜진 전략에는 ⟪목표⟫ 쪽을 말하지 않는다★ 엔진이 정규
                  익절 분기에 한 번도 닿지 않아(`scheduled_strategy_engine.py:4820`)
                  「곧바로 익절 청산됩니다」 가 거짓이고 「0보다 크게 다시 등록하라」 도
                  거짓이다 — 실제로 도는 것은 같은 카드의 자동보유선 배지가 적는다.
                  ★손절 쪽은 그대로 선다★ 그 가지 안의 급락 안전장치가 같은 값을 쓴다
                  (`:4815`). PC `ExitGateBadge` 와 ★같은 한 벌★ 이다.
                  ★PC 는 한 줄(`exitSavedGateShort`)+툴팁(`…Note`)인데 폰은 문단을
                  그대로 적는다★ 폰에는 hover 가 없어 툴팁이 영영 안 열린다 —
                  바로 위 트레일링 고지도 같은 이유로 문단을 적는다.
                  ★진행 중인 전략에만★ 이미 끝난 전략은 고칠 수 없다.
                */}
                {isActive && exitSavedGateApplies({ takeProfitPct: s.take_profit_pct, stopLossPct: s.stop_loss_pct, holdLinePct: s.hold_line_pct, autoHoldEnabled: s.auto_hold_enabled }) && (
                  <Text style={[styles.dcaGateNote, dcaGateLH]}>
                    ⚠️ {exitSavedGateNote({ takeProfitPct: s.take_profit_pct, stopLossPct: s.stop_loss_pct, holdLinePct: s.hold_line_pct, autoHoldEnabled: s.auto_hold_enabled })}
                  </Text>
                )}

                {/*
                  ★위 매도조건 줄은 참인데, 그것만으로는 언제 파는지가 다 적히지
                  않는다(§178)★ 종가매도(`sell_at_close`)가 켜진 전략은 익절·손절·
                  트레일이 **하나도 걸리지 않아도** 마감 시각이 지나면 보유분 전량이
                  시장가로 청산된다(`scheduled_strategy_engine.py:2978-2981` 의
                  `_execute_exit(..., "close_time")`). 그런데 목록은 `TP +5% / SL -3%`
                  만 찍었고 `sell_at_close` 는 폰 DTO 에 아예 없었다 — 종가청산으로
                  등록한 고객은 밤을 넘겨 들고 가는 줄 알고 있다가 청산을 당한다.

                  ★종가매수 고지와는 성격이 다르다★ 그쪽은 진입조건이 **평가조차
                  되지 않아** 줄 자체가 거짓말이 되는 경우다(`buyAtCloseSaved.ts`).
                  종가매도는 마감 시각 전까지 매도조건이 정상 평가되므로 줄은 참이고,
                  빠진 사실 한 줄을 덧붙일 뿐이다. 저장된 숫자는 손대지 않는다.

                  ★둘이 같이 뜨는 길은 없다★ 서버가 동시 사용을 400 으로 거부한다
                  (`scheduled_strategy.py:811`).
                  ★종가청산을 안 쓴 전략의 화면은 한 글자도 안 바뀐다★
                  ★구버전 서버가 필드를 안 주면(`undefined`) 침묵한다★
                  ★국내주식이 아닌데 저장돼 있으면 '돌지 않습니다' 로 적고 청산
                  시각은 적지 않는다★ 엔진이 무시하므로 시각을 적으면 거짓말이다.
                  ★진행 중인 전략에만★ 이미 끝난 전략은 고칠 수 없다.
                */}
                {isActive && sellAtCloseSavedApplies({
                  sellAtClose: s.sell_at_close,
                  assetClass: s.asset_class,
                  status: s.status,
                  closeTimeKst: s.close_time_kst,
                }) && (
                  <Text style={[styles.dcaGateNote, dcaGateLH]}>
                    ⚠️ {sellAtCloseSavedNote({
                      sellAtClose: s.sell_at_close,
                      autoHoldEnabled: s.auto_hold_enabled,
                      assetClass: s.asset_class,
                      status: s.status,
                      closeTimeKst: s.close_time_kst,
                    })}
                  </Text>
                )}

                {/* 만료 — ★KST 로 못 박는다★ 종전에는 `toLocaleString('ko-KR', …)` 라
                    **기기 시간대**로 찍혔다. 그러면 기기가 KST 가 아닌 고객은 같은
                    카드에서 「📌 마지막 실패 사유 (09/24 13:41 KST)」와 어긋난 값을
                    읽는다 — 어느 쪽을 믿을지 모르는 것이 틀린 시각 하나보다 나쁘다.
                    꼴·산술은 실패 시각 줄과 같은 한 벌이다(`scheduledExpiresAt`). */}
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>만료</Text>
                  <Text style={styles.detailValue}>
                    {scheduledExpiresText(s.expires_at)}
                  </Text>
                </View>

                {/* ★그 시각이 **이미 지났고** 추가 매수가 멈췄다★ (`lib/scheduledExpiredHolding`)
                    위 「만료」 칸은 시각 **하나만** 찍는다 — 엔진의 자동 만료 문은
                    `status == "pending_entry"` 인 회에만 열리므로(`scheduled_strategy_engine.py:4296`)
                    ★진입한 전략은 유효기간이 지나도 status 가 안 바뀌고★ 그 회에
                    엔진은 진입·물타기·분할매수 ★세 자리에서 매수를 전부 막는다★
                    (`_expired_blocks_buy`). 그러면 위 칸은 지난 시각을 멀쩡한 앞날처럼
                    적고, 같은 카드의 「다음 조각 …」 줄은 영영 나가지 않을 조각의 시각을
                    약속한다 — 고객은 그 돈을 묶어 둔 채 기다린다.
                    ★자리는 「만료」 칸 바로 아래다★ 그 시각을 읽은 눈이 그대로 다음 줄에서
                    ⟪그런데 이미 지났다⟫ 를 읽는다 — PC 두 화면이 둔 순서 그대로다.
                    ★두 줄이 함께 서지 않는다★ 진입 전에 멈춘 전략은 아래 [재개] 단추 위
                    형제 줄(`scheduledPausedExpiryLine`) 몫이고 이 판정은 그 회에 `null` 이다.
                    ★판정·글말을 새로 짓지 않았다★ PC 한 벌과 글자까지 같다(시험이 못 박는다). */}
                {(() => {
                  const expHold = scheduledExpiredHoldingLine(s);
                  if (!expHold) return null;
                  return (
                    <Text style={[styles.expiredHoldingText, expiredHoldingLH]}>
                      {expHold.text}
                    </Text>
                  );
                })()}

                {/* ★점검 진단★ 엔진은 30초마다 평가하지만 대부분 아무 일도 하지
                    않고 끝난다. 사유를 안 보여주면 사용자는 "고장인지 대기인지"
                    구분할 수 없다(§178). 진행 중인 전략에만 표시.
                    시각은 「점검한 때」가 아니라 「이 문장이 마지막으로 바뀐 때」다 — 백엔드가 글자까지 같은 문장은 최대 5분
                    다시 쓰지 않는다(`throttle_sec=300`, 20곳). 「점검」이라고 적으면 장외에 엔진이 5분째 멈춘
                    것처럼 보인다(§178).
                    */}
                {/* ★판정을 PC 와 같은 한 벌로 옮겼다(2026-09-27 · 조각 ᵈʳᵛ-ᶜʰᵏʷᵃᵗᶜʰ)★
                    종전 `(isActive || splitTrancheRunning(s.status))` 와 **같은 넷**
                    (`pending_entry`·`entered`·`entering`·`exiting`)이다 — 폰 동작은
                    한 글자도 안 바뀐다. 이 화면만 옳고 PC 매매화면이 감시중·보유중
                    사유를 숨기던 것을 그쪽에서 고치며, 「어느 상태에 그리는가」를
                    두 화면이 한 자리에서 읽게 만든 것이다. */}
                {checkNoteWhileWatching(s.status) && !!s.last_check_note && (
                  <View style={styles.checkNoteBox}>
                    <Text style={[styles.checkNoteText, checkNoteLH]}>
                      🔍 {s.last_check_note}
                      {/* ★시각은 KST 로 못 박는다(2026-09-24)★ 종전은
                          `new Date(x).toLocaleTimeString('ko-KR', …)` 이라 **기기 시간대**로
                          찍었고, 게다가 이 값은 컬럼이 naive `TIMESTAMP` 라 offset 없이 올 수
                          있어(`db/runtime_migrations.py`) 그때 JS 가 UTC 를 로컬로 읽어
                          KST 기기에서도 9시간 이르게 찍혔다 — 멀쩡히 도는 엔진이 9시간째
                          멈춘 것처럼 보인다(§178). 같은 카드의 「만료」·「거절」 줄과 같은
                          한 벌(`src/lib/kstLabel.ts`)로 맞춘다.
                          못 읽으면 괄호째 그리지 않는다 — 종전엔 `Invalid Date` 가 찍혔다. */}
                      {kstTimeLabel(s.last_check_at)
                        ? `  (${kstTimeLabel(s.last_check_at)}부터 같은 상태)`
                        : ''}
                      {/* ★엔진 생존★ 위의 시각은 throttle 때문에 장외에 최대 5분 뒤처진다.
                          그것만 보면 멀쩡히 도는 엔진을 죽은 줄 알고 전략을 껐다 켠다(§178).
                          이 값은 throttle 과 무관하게 루프가 돌 때마다 갱신되므로 여기서
                          「지금 살아 있는가」에 답한다. 값이 없으면 아무 말도 하지 않는다.
                          판정은 PC 와 같은 한 벌(`src/lib/enginePulse.ts`). */}
                      {(() => {
                        const pulse = enginePulseText(s.engine_poll_age_sec);
                        if (!pulse) return null;
                        return (
                          <Text style={pulse.stale ? { color: Colors.warning } : undefined}>
                            {`  · ${pulse.text}`}
                          </Text>
                        );
                      })()}
                    </Text>
                  </View>
                )}

                {/* ★이 포지션이 ⟪언제 끝났는가⟫ — 폰은 0글자였다
                    (2026-10-16 · 조각 ᵈʳᵛ-ᵉˣᵗᶠˡᵈᵃᵗ ㊁ · 소스로 셌다 · 추측 0건)★
                    서버는 조회마다 `exit_filled_at` 을 내려주고(`routes/scheduled_strategy.py`
                    `_to_dict`:290 · 스키마 :182) 폰 DTO 도 그 칸을 들고 있는데
                    (`src/api/client.ts:2219`) **그리는 폰 화면이 0곳**이었다 — PC 는
                    2026-10-15 부터 목록(`StrategyRunList:1160`)·전략 상세
                    (`StrategyPanel:1464`)가 적는다. 이 카드는 2026-10-16 에 「청산가」 까지
                    적기 시작했는데 ★몇 시에 팔렸는가★ 만 비어 있었다 — 증권사 명세서·
                    거래 내역과 대사할 때 고객이 먼저 찾는 수이고, 바로 아래 「청산가」 와
                    짝을 이뤄야 ⟪언제 얼마에 팔렸는가⟫ 가 닫힌다.
                    ★자리★ 「청산가」 **바로 위** 다 — PC 두 화면이 둔 순서
                    (「청산」 → 「청산가」)와 같다(시험 한 건이 그 순서를 센다).
                    ★꼴·폴백은 한 벌이다★ `lib/scheduledExitFilledAt` 가 같은 카드의
                    「만료」 칸과 같은 `scheduledFailAtLabel` 을 부른다 — `09/30 15:30 KST` ·
                    모르면 0픽셀 · 날짜로 못 읽히면 원문 그대로(새 포맷 규칙 0개).
                    ★「만료」 와 다른 한 자리★ 그 칸은 고정 칸이라 값이 없으면 「-」 를
                    찍지만 이 줄은 줄째 0픽셀이다 — 아직 청산 전인 전략에 「-」 를 찍으면
                    ⟪모른다⟫ 로 읽힌다(§178 · PC 두 화면의 규약이다).
                    ★상태로 거르지 않는다★ 엔진이 반복매매 재무장 때 이 칸을 제 손으로
                    `None` 으로 되돌리므로(`scheduled_strategy_engine.py:4919`) 값만 본다 —
                    PC 가 `scheduledGroup` 으로 가르지 않는 그 까닭 그대로다.
                    ★체결 확정 여부로 가리지 않는다★ 아래 「청산가」 는 접수만 된 회에
                    「약 」 을 끼우지만, 시각은 엔진이 그때 적은 것으로 참이다 —
                    `_sync_strategy_fill:958` 은 가격만 되쓴다.
                    ★바꾸기 칸 0개★ 읽기 한 줄뿐 · 새 어휘 0자 · 새 조회 0회. */}
                {!!exitFilledAtText(s.exit_filled_at) && (
                  <View style={styles.detailRow}>
                    <Text style={styles.detailLabel}>{EXIT_FILLED_AT_LABEL}</Text>
                    <Text style={styles.detailValue}>
                      {exitFilledAtText(s.exit_filled_at)}
                    </Text>
                  </View>
                )}

                {/* ★이 포지션이 ⟪얼마에 팔렸는가⟫ — 폰은 0글자였다
                    (2026-10-16 · 조각 ᵈʳᵛ-ᵉˣᵗᶠˡᵖʳᶜ ㊀ · 소스로 셌다 · 추측 0건)★
                    서버는 조회마다 `exit_fill_price` 를 내려주고(`routes/scheduled_strategy.py`
                    `_to_dict`:291 · 스키마 :183) 폰 DTO 도 그 칸을 들고 있는데
                    (`src/api/client.ts:2220`) **그리는 폰 화면이 0곳**이었다 — PC 는
                    2026-10-15 부터 목록(`StrategyRunList:1194`)·전략 상세
                    (`StrategyPanel:1494`)가 적는다. 이 카드는 청산된 줄에 「청산 사유」·
                    「실현손익」 을 전부 적으면서 ★얼마에 팔렸는가★ 만 비워 두었다 —
                    증권사 거래내역과 대사할 때 평단(「체결 N @ 가격」)과 짝이 되는 수다.
                    ★⟪조심스럽다⟫ — 그래서 「약 」 과 꼬리말을 끼운다(§178)★ 매도가 접수만
                    된 회(`exit_fill_confirmed === false`)의 그 값은 ★체결가가 아니라 그
                    시점 현재가★ 다(`lib/scheduledExitPending` 머리말) · 나중에
                    `_sync_strategy_fill:958` 이 진짜 체결가로 되쓴다. PC 는 그 사정을
                    `title`(툴팁)에 두는데 폰에는 hover 가 없어 **글자로** 적는다 —
                    쓰는 두 글자(「약 」·「 (체결가 확인 중)」)는 바로 위 「체결」 칸이 이미
                    쓰는 것이다(새 어휘 0글자 · 판정은 PC 와 같은 한 벌).
                    ★값이 0 인 회는 0픽셀이다★ `scheduledPriceText(0)` 은 「—」 라 접두사가
                    붙으면 「약 —」 라는 없는 말이 선다 — 반복매매 재무장
                    (`scheduled_strategy_engine.py:4920` `= 0.0`)·가격을 안 적던 옛 행이 그 회다.
                    ★상태로 거르지 않는다★ 엔진이 재무장 때 이 칸을 제 손으로 비우므로
                    PC 와 같이 값만 본다(가르면 되레 청산된 줄에서 사라진다).
                    ★자리★ 「실현손익」 **바로 위** 다 — ⟪얼마에 팔렸고 그래서 손익이
                    얼마인가⟫ 순서이고, 아래 ⚠ 고지는 ⟪실현손익⟫ 을 가리키는 문장이라
                    그 줄과 실현손익 사이를 벌리지 않았다. */}
                {exitFillPriceShown(s.exit_fill_price) && (
                  <View style={styles.detailRow}>
                    <Text style={styles.detailLabel}>{EXIT_FILL_PRICE_LABEL}</Text>
                    <Text
                      style={[
                        styles.detailValue,
                        exitFillPricePending({
                          exitFillConfirmed: s.exit_fill_confirmed,
                          exitFillPrice: s.exit_fill_price,
                        }) ? { color: Colors.textMuted } : undefined,
                      ]}
                    >
                      {exitFillPricePrefix({
                        exitFillConfirmed: s.exit_fill_confirmed,
                        exitFillPrice: s.exit_fill_price,
                      })}
                      {scheduledPriceText(s.exit_fill_price, s.asset_class)}
                      {exitFillPriceHint({
                        exitFillConfirmed: s.exit_fill_confirmed,
                        exitFillPrice: s.exit_fill_price,
                      })}
                    </Text>
                  </View>
                )}

                {/* 손익 (종료된 것만) — ★일시정지는 청산한 것이 아니다★ 여기에 넣으면
                    아직 들고 있는 전략에 「실현손익 0원 (+0.00%)」이 찍혀 청산된 것처럼
                    보인다(§178). */}
                {!isActive && !pausedView.paused && (
                  <View style={styles.detailRow}>
                    <Text style={styles.detailLabel}>실현손익</Text>
                    <Text style={[
                      styles.detailValue,
                      { color: s.realized_pnl >= 0 ? Colors.profit : Colors.loss, fontSize: FontSize.md, fontWeight: FontWeight.bold },
                    ]}>
                      {scheduledPnlText(s.realized_pnl, s.asset_class)} ({s.realized_pnl_pct >= 0 ? '+' : ''}{s.realized_pnl_pct.toFixed(2)}%)
                    </Text>
                  </View>
                )}

                {/* ★청산이 아직 확인되지 않은 회는 그렇게 말한다(§178)★ 서버가
                    `exit_fill_confirmed:false` 를 실어 보내는데 이 줄이 그 칸을 안 읽어,
                    접수만 된 매도의 «가정 가격으로 계산된» 실현손익이 확정된 수처럼 떠
                    있었다. 판정은 진입 줄과 같은 잣대 한 벌이다
                    (`src/lib/scheduledExitPending` · PC 사본과 parity 검사로 묶여 있다). */}
                {!isActive && !pausedView.paused && exitPnlUnconfirmedNote(s.exit_fill_confirmed, s.exit_fill_source) && (
                  <Text style={[styles.checkNoteText, exitUnconfirmedLH, { color: Colors.warning }]}>
                    ⚠ {exitPnlUnconfirmedNote(s.exit_fill_confirmed, s.exit_fill_source)}
                  </Text>
                )}

                {/* 일시정지 — 왜 멈췄는지와 재개하면 무엇이 일어나는지.
                    ★사유는 서버가 실제로 남긴 것만★ 고객이 직접 멈춘 회에는 note 가
                    고객 자신의 메모라 사유로 부르지 않는다(규칙은 scheduledPausedView). */}
                {pausedView.paused && (
                  <View style={styles.pauseBox}>
                    {/*
                      ★⛔ 연속실패로 죽은 전략인지를 먼저 말한다★
                      (2026-09-11 · BACKLOG ㋐-2ᵃ¹ᵃᵛ³ᵃ¹ᵇ²ᵃ¹ᵃ¹ᵇ · PC 는 `ScheduledStrategyPanel:1149`)
                      여태 폰은 고객이 직접 누른 ⏸ 일시정지와 연속 3회 거절로 **영구
                      정지**된 전략을 똑같이 그렸다. 상태 배지는 둘 다 「일시정지」다.
                    */}
                    {pausedView.cause === 'circuit_breaker' && (
                      <Text style={[styles.pauseCircuit, pauseCircuitLH]}>⛔ 긴급정지(연속실패)</Text>
                    )}
                    {pausedView.reason && <Text style={[styles.pauseReason, pauseReasonLH]}>{pausedView.reason}</Text>}
                    {/*
                      ★왜 거절당했는지 · 그 거절이 몇 시에 났는지★
                      서버는 `last_fail_reason`·`last_fail_at` 을 이미 내려주는데
                      폰은 둘 다 버리고 있었다(전수 grep `last_fail` 0건). 사유를
                      못 본 채 [전략 재개] 를 누르면 같은 이유로 또 3연속 거절되어
                      다시 영구 정지된다 — 자동 재개가 없다. 시각은 장중 거절(종목·
                      증거금 문제)과 15:30 이후 거절(거래소 시간대 문제)을 가른다.
                      ★서버가 안 준 것은 안 적는다★ 사유가 비면 줄 자체가 0픽셀이고,
                      시각을 못 읽으면 괄호째 그리지 않는다(§178).
                    */}
                    {pausedView.cause === 'circuit_breaker' && !!s.last_fail_reason && (
                      <Text style={[styles.pauseFail, pauseFailLH]}>
                        📌 마지막 실패 사유: {s.last_fail_reason}
                        {!!scheduledFailAtLabel(s.last_fail_at) && (
                          <Text style={styles.pauseFailAt}>
                            {' '}({scheduledFailAtLabel(s.last_fail_at)} 거절)
                          </Text>
                        )}
                      </Text>
                    )}
                    <Text style={[styles.pauseHint, pauseHintLH]}>{pausedView.hint}</Text>
                  </View>
                )}

                {/* 액션 */}
                {/*
                  ★⏸ 매수정지 / ▶ 매수 재개 — 폰에 «끄는 손잡이»가 0곳이었다★
                  (2026-09-27 · BACKLOG ᵈʳᵛ-ᵇʰᵃˡᵗ²⑴ · PC 는 `StrategyRunList:869`)
                  위의 「⏸ 매수정지」 한 줄은 직전 조각이 세웠지만 그것을 끄는 길은
                  PC 뿐이었다 — 이 화면에는 `halt-buy` 를 부르는 자리가 0곳이었다.
                  ★취소보다 위에 둔다★ 매수만 멈추는 것은 되돌릴 수 있고, 취소는
                  익절·손절 감시까지 영구히 없앤다 — 덜 센 것을 먼저 내민다.
                  ★문·글자는 PC 와 같은 한 벌★ (`buyHaltToggleLabel`) 감시중·보유중·
                  분할매수중에 내고, 일시정지·청산중·종료 전략에는 0픽셀이다.
                  ★분할매수중(`entering`)을 나중에 넓혔다(조각 ᵈʳᵛ-ᵇʰᵃˡᵗ²⑸)★ 그 전략은
                  배지를 읽을 수만 있고 끌 수 없었다 — 남은 조각을 멈추려면 [전략 취소]
                  나 [일시정지]밖에 없었다. `exiting` 은 일부러 안 낸다(엔진에 그 칸을
                  보는 자리가 0곳이라 눌러도 막히는 것이 없다 — 판정 주석에 근거를 적었다).
                */}
                {!!buyHaltToggleLabel(s.status, s.buy_halted) && (
                  <TouchableOpacity
                    onPress={() => onToggleBuyHalt(s)}
                    disabled={buyHaltId === s.id}
                    style={[styles.buyHaltBtn, buyHaltId === s.id && { opacity: 0.5 }]}
                  >
                    <Text style={styles.buyHaltBtnText}>
                      {buyHaltId === s.id ? '처리 중…' : buyHaltToggleLabel(s.status, s.buy_halted)}
                    </Text>
                  </TouchableOpacity>
                )}
                {isActive && (
                  <TouchableOpacity onPress={() => onCancel(s)} style={styles.cancelBtn}>
                    <Ionicons name="close-circle-outline" size={14} color={Colors.error} />
                    <Text style={styles.cancelText}>전략 취소</Text>
                  </TouchableOpacity>
                )}
                {/* ★[전략 재개] 를 누르기 «전에» ⟪멈춰 있는 동안에도 유효기간이 흐른다⟫ 고 말한다
                    (2026-10-04 · 조각 ᵈʳᵛ-ᵖˢᵉˣᵖⁿᵗ ㊀ · PC 는 `235a4d88d` · 소스로 셌다 · 추측 0건)★
                    `paused` 는 엔진의 `ACTIVE_STATUSES` 에 **없어서** 멈춘 동안에는 만료
                    판정이 안 도는데, `expires_at` 은 등록 때 박히는 **절대 시각**이라
                    그동안에도 그냥 지나간다(미루는 라우트 0개). 그래서 「3일 멈춤」 은
                    유효기간 3일을 그냥 태운다.
                    ★종전 폰은 이 사실을 0글자 적었다★ 위 「만료」 칸은 시각 하나만 찍고
                    ⟪흐른다⟫·⟪남은 기간⟫·⟪재개가 막힌다⟫ 는 어디에도 없었다 — 같은 계정을
                    PC 로 보면 읽히고 폰으로 보면 안 읽혔다.
                    ★자리는 상자 **밖** · 단추 바로 위다★ 위 `pauseBox` 는
                    `pausedView.paused` 로 열리지만 그 안의 네 줄은 사유·힌트라
                    «고객이 손수 멈춘» 흔한 회에 사유가 비어 섞이면 눈이 미끄러진다 —
                    고객이 **누르려는 바로 그 단추** 위에 둔다.
                    ★막는 집합과 같게 말한다★ 판정이 복귀 자리를 백엔드와 같은 규칙으로
                    세어(`scheduled_resume_target`) `pending_entry` 인 회에만 적는다 —
                    보유분의 재개는 막히지 않는다. 단추를 잠그지도 않는다. */}
                {(() => {
                  const exp = scheduledPausedExpiryLine(s);
                  if (!exp) return null;
                  return (
                    <Text
                      style={[
                        styles.pausedExpiryText,
                        pausedExpiryLH,
                        exp.tone === 'loss' ? { color: Colors.error } : null,
                      ]}
                    >
                      {exp.text}
                    </Text>
                  );
                })()}
                {pausedView.canResume && (
                  <TouchableOpacity
                    onPress={() => onResume(s)}
                    disabled={resumeId === s.id}
                    style={[styles.resumeBtn, resumeId === s.id && { opacity: 0.5 }]}
                  >
                    <Ionicons name="play" size={14} color={Colors.primary} />
                    <Text style={styles.resumeText}>{resumeId === s.id ? '재개 중…' : STRATEGY_RESUME_BUTTON_LABEL}</Text>
                  </TouchableOpacity>
                )}
              </View>
            );
          })
        )}
      </ScrollView>

      {/* 하단 등록 버튼 */}
      <View style={styles.footer}>
        <TouchableOpacity style={styles.addBtn} onPress={() => router.push('/scheduled-new' as any)}>
          <Ionicons name="add" size={18} color="#fff" />
          <Text style={styles.addText}>새 전략 등록</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  checkNoteBox: {
    marginTop: Spacing.xs,
    paddingVertical: 6,
    paddingHorizontal: 8,
    backgroundColor: Colors.background,
    borderRadius: Radius.sm,
  },
  // ★줄 높이는 여기 안 적는다★ 기준값은 `lib/scheduledCheckNoteLineHeight` 한 곳에서
  //   받는다 — 다시 적으면 두 곳이 갈린다. 배율은 JSX 에서 `scaledLineHeight` 가 곱한다
  //   (🔍 는 `checkNoteLH` · ⚠ 는 `exitUnconfirmedLH` — 안쪽 폭이 달라 따로 든다).
  checkNoteText: { color: Colors.textMuted, fontSize: FontSize.xxs },

  // 차수 물타기 총 투입금 — 등록 폼(`scheduled-new.tsx`)의 같은 문구와 같은 톤.
  dcaTotalNote: {
    fontSize: 11,
    // ★줄 높이는 여기 안 적는다★ 화면이 `dcaTotalLH` 로 배율만큼 곱해 준다
    //   (`lib/scheduledDcaMoneyLineHeight`) — 등록 폼도 같은 값이다.
    color: Colors.warning,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.warning + '60',
    borderRadius: Radius.sm,
    paddingVertical: 6,
    paddingHorizontal: 8,
    marginTop: Spacing.xs,
  },

  // 하락 트리거 0 게이트 — 총액 줄과 같은 자리·같은 톤이다(둘은 배타적으로 뜬다).
  // 등록 폼(`scheduled-new.tsx` 의 `dcaGateNote`)과 같은 모양으로 맞춘다.
  retargetBox: {
    marginTop: 6,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.warning + '60',
    borderRadius: Radius.sm,
    paddingVertical: 8,
    paddingHorizontal: 10,
    gap: 6,
  },
  retargetLabel: {
    fontSize: 11,
    color: Colors.textSecondary,
  },
  retargetChips: {
    gap: 6,
    paddingRight: 4,
  },
  retargetChip: {
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.borderDark,
    backgroundColor: Colors.background,
  },
  retargetChipOn: {
    borderColor: Colors.warning,
    backgroundColor: Colors.warning + '20',
  },
  retargetChipText: {
    fontSize: 11,
    color: Colors.textSecondary,
  },
  retargetChipTextOn: {
    color: Colors.warning,
    fontWeight: FontWeight.bold,
  },
  retargetBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: Radius.sm,
    backgroundColor: Colors.warning + '25',
    borderWidth: 1,
    borderColor: Colors.warning + '80',
  },
  retargetBtnOff: {
    opacity: 0.45,
  },
  retargetBtnText: {
    fontSize: 12,
    fontWeight: FontWeight.bold,
    color: Colors.warning,
  },
  retargetEmptyBtn: {
    marginTop: 8,
  },
  retargetEmpty: {
    marginTop: 6,
    fontSize: 11,
    // ★줄 높이는 여기 안 적는다★ 화면이 `retargetHintLH` 로 배율만큼 곱해 준다
    //   (`lib/scheduledRetargetHintLineHeight`) — 두 곳에 적으면 갈린다.
    color: Colors.textMuted,
  },
  // 물타기 진행 한 줄 — 경고가 아니라 «지금 상태» 다. 총액·게이트 줄(경고색)과
  // 달리 테두리 없이 본문 색으로 둔다(카드의 다른 사실 줄들과 같은 잣대).
  dcaTierNote: {
    fontSize: 11,
    // ★줄 높이는 여기 안 적는다★ 화면이 `dcaTierLH` 로 배율만큼 곱해 준다
    //   (`lib/scheduledDcaMoneyLineHeight`) — 두 곳에 적으면 갈린다.
    color: Colors.textSecondary,
    marginTop: 4,
  },
  // 다음 차수가 «어느 가격에» 들어오는가 — 위 차수 줄과 같은 본문 톤이다. 경고가
  // 아니라 «지금 걸려 있는 사실» 이라 ⚠️ 상자(경고색)와 섞지 않는다.
  dcaNextNote: {
    fontSize: 11,
    // ★줄 높이는 여기 안 적는다★ 화면이 `dcaNextLH` 로 배율만큼 곱해 준다
    //   (`lib/scheduledDcaMoneyLineHeight`) — 두 곳에 적으면 갈린다.
    color: Colors.textSecondary,
    marginTop: 4,
  },
  /* 반복매매 진행 — 아직 도는 전략(↻)은 이웃 줄과 같은 차분한 색이다. */
  recursiveCycleNote: {
    fontSize: 11,
    // ★줄 높이는 여기 안 적는다★ 화면이 `recursiveCycleLH` 로 배율만큼 곱해 준다
    //   (`lib/scheduledRecursiveCycleLineHeight`) — 두 곳에 적으면 갈린다.
    color: Colors.textSecondary,
    marginTop: 4,
  },
  /* 다 채운 전략(✓)은 더 흐리게 — 「반복 ON」으로 읽히지 않게 가른다. */
  recursiveCycleDoneNote: {
    fontSize: 11,
    // ★줄 높이는 여기 안 적는다★ 화면이 `recursiveCycleLH` 로 배율만큼 곱해 준다
    //   (`lib/scheduledRecursiveCycleLineHeight`) — 두 곳에 적으면 갈린다.
    color: Colors.textMuted,
    marginTop: 4,
  },
  dcaGateNote: {
    fontSize: 11,
    // ★줄 높이는 여기 안 적는다★ 화면이 `dcaGateLH` 로 배율만큼 곱해 준다
    //   (`lib/scheduledDcaGateLineHeight`) — 두 곳에 적으면 갈린다.
    color: Colors.warning,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.warning + '60',
    borderRadius: Radius.sm,
    paddingVertical: 6,
    paddingHorizontal: 8,
    marginTop: Spacing.xs,
  },

  container: { flex: 1, backgroundColor: Colors.background },

  perfTitle: {
    fontSize: FontSize.sm,
    color: Colors.primary,
    fontWeight: FontWeight.bold,
    marginBottom: Spacing.md,
    letterSpacing: 0.3,
  },
  perfRow: { flexDirection: 'row' },
  // 가장 잘된/못된 청산 — 폭이 좁은 폰에서 값이 잘리지 않게 **두 줄**로 나눈다
  // (한 줄에 이름·사유·금액·수익률을 다 넣으면 360px 에서 종목명이 먼저 잘린다).
  extremeBox: {
    marginTop: Spacing.md,
    paddingTop: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: Colors.borderDark,
  },
  extremeRow: { marginBottom: Spacing.sm },
  cycleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: Spacing.sm,
  },
  cycleValue: {
    fontSize: FontSize.xs,
    color: Colors.textPrimary,
    fontWeight: FontWeight.semibold,
  },
  extremeLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  extremeLabel: {
    fontSize: FontSize.xs,
    color: Colors.textSecondary,
    fontWeight: FontWeight.semibold,
    marginRight: Spacing.sm,
  },
  extremePnl: {
    fontSize: FontSize.xs,
    color: Colors.textSecondary,
    fontWeight: FontWeight.bold,
    flexShrink: 0,
  },
  extremeUp: { color: Colors.profit },
  extremeDown: { color: Colors.loss },
  // ★줄 높이는 여기 안 적는다★ `lib/scheduledExtremeNameLineHeight` 한 곳에서 받는다 —
  //   다시 적으면 두 곳이 갈린다. 배율은 JSX 에서 `scaledLineHeight` 가 곱한다
  //   (시험이 못 박는다).
  extremeName: {
    flex: 1,
    fontSize: FontSize.xs,
    color: Colors.textMuted,
    marginRight: Spacing.sm,
  },
  extremeRaw: {
    fontSize: FontSize.xs,
    color: Colors.textMuted,
    flexShrink: 0,
  },
  // ★줄 높이는 여기 안 적는다★ 셋 다 `lib/scheduledPerfNoteLineHeight` 한 곳에서
  //   받는다 — 다시 적으면 두 곳이 갈린다. 배율은 JSX 에서 `scaledLineHeight` 가
  //   곱한다(시험이 못 박는다).
  perfPaperNote: {
    fontSize: FontSize.xs,
    color: Colors.textMuted,
    marginTop: Spacing.md,
  },
  perfFxNote: {
    fontSize: FontSize.xs,
    color: Colors.textMuted,
    marginTop: Spacing.md,
  },
  perfNotice: {
    fontSize: FontSize.xs,
    color: Colors.textMuted,
    marginTop: Spacing.sm,
  },
  perfNoticeFailed: { color: Colors.warning },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    paddingTop: Platform.OS === 'ios' ? 50 : 14,
    paddingBottom: 14,
  },
  backBtn: { paddingRight: 8 },
  headerTitle: { fontSize: FontSize.lg, color: Colors.textPrimary, fontWeight: FontWeight.semibold, flex: 1 },

  legalBanner: {
    backgroundColor: Colors.success + '15',
    borderColor: Colors.success + '40',
    borderWidth: 1,
    borderRadius: Radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginHorizontal: Spacing.lg,
    marginBottom: Spacing.md,
  },
  legalTitle: { fontSize: FontSize.sm, color: Colors.success, fontWeight: FontWeight.bold },
  legalText: { fontSize: FontSize.xs, color: Colors.textMuted, marginTop: 2 },

  waitBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.warningBg,
    borderColor: Colors.warningBorder,
    borderWidth: 1,
    borderRadius: Radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginHorizontal: Spacing.lg,
    marginBottom: Spacing.md,
  },
  // ★줄 높이는 여기 안 적는다★ 화면이 `waitTextLH` 로 배율만큼 곱해 준다
  //   (`lib/scheduledRunningNoteLineHeight`) — 두 곳에 적으면 갈린다.
  waitText: { flex: 1, fontSize: FontSize.xs, color: Colors.textSecondary },

  cacheHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginHorizontal: Spacing.lg,
    marginBottom: Spacing.sm,
  },
  cacheHintText: { fontSize: FontSize.xxs, color: Colors.textMuted },

  tabBar: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderDark,
  },
  tab: {
    flex: 1,
    paddingVertical: 14,
    alignItems: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabActive: { borderBottomColor: Colors.primary },
  tabText: { fontSize: FontSize.md, color: Colors.textMuted, fontWeight: FontWeight.medium },
  tabTextActive: { color: Colors.textPrimary, fontWeight: FontWeight.bold },

  emptyBox: {
    paddingVertical: 60,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: { color: Colors.textPrimary, fontSize: FontSize.md, fontWeight: FontWeight.semibold, marginTop: 8 },
  emptyHint: { color: Colors.textMuted, fontSize: FontSize.sm },

  itemCard: {
    backgroundColor: Colors.surface,
    marginHorizontal: Spacing.lg,
    marginTop: Spacing.md,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.lg,
    borderRadius: Radius.sm,
  },
  itemHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: Spacing.sm,
  },
  itemSymbol: { color: Colors.textPrimary, fontSize: FontSize.md, fontWeight: FontWeight.bold },
  itemMeta: { color: Colors.textMuted, fontSize: FontSize.xs, marginTop: 2 },
  exitReasonText: { color: Colors.textMuted, fontSize: FontSize.xs, marginTop: 6 },
  // ★사유 이름 옆에 ⟪할 일⟫★ PC `text-slate-500 text-xxs mt-1` 과 같은 생김새
  //   (사유 줄보다 한 단계 작고 더 붙는다).
  exitDetailNoteText: { color: Colors.textMuted, fontSize: FontSize.xxs, marginTop: 2 },
  // ⏸ 매수정지 — 「지금 못 나간다」는 사실이라 경고색이다(PC 배지도 `text-warn`).
  // ★줄 높이는 `SCHEDULED_ROW_NOTICE_LINE_HEIGHTS` 한 곳에서만 짓는다★ 여기 숫자를
  //   다시 적으면 두 곳이 갈린다 — 배율은 JSX 에서 `scaledLineHeight` 가 곱한다.
  buyHaltedText: { color: Colors.warning, fontSize: FontSize.xs, fontWeight: FontWeight.bold, marginTop: 6 },
  // ★멈춘 전략의 유효기간 한 줄★ `buyHaltedText` 와 같은 생김새다 — 그래야 줄 높이로
  //   이미 잰 수(lh 17)를 그대로 쓸 수 있다. 지난 회에는 JSX 가 `Colors.error` 로 덮는다.
  //   ★줄 높이는 여기 안 적는다★ 기준값은 `lib/scheduledPausedExpiry` 한 곳에서 받는다.
  pausedExpiryText: { color: Colors.warning, fontSize: FontSize.xs, fontWeight: FontWeight.bold, marginTop: 6 },
  expiredHoldingText: { color: Colors.warning, fontSize: FontSize.xs, fontWeight: FontWeight.bold, marginTop: 6 },
  // 🕒 다음 분할 조각 안내 — 색은 이 화면이 이미 쓰는 `Colors.info`(새 색 0개).
  splitNextAtText: { color: Colors.info, fontSize: FontSize.xs, marginTop: 6 },
  statusPill: {
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: Radius.xs,
  },
  statusText: { fontSize: FontSize.xs, fontWeight: FontWeight.bold },

  noLiveOrder: {
    backgroundColor: 'rgba(245,158,11,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.40)',
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    marginBottom: Spacing.sm,
  },
  // ★줄 높이는 `SCHEDULED_ROW_NOTICE_LINE_HEIGHTS` 한 곳에서만 짓는다★ 여기 숫자를
  //   다시 적으면 두 곳이 갈린다 — 배율은 JSX 에서 `scaledLineHeight` 가 곱한다.
  noLiveOrderText: { color: Colors.warning, fontSize: 11 },
  // ★죽은 계좌로 걸린 예약★ 노랑(`noLiveOrder`)이 아니라 빨강이다 — 저쪽은 감시는
  //   도는데 주문만 안 나가는 것이고, 이쪽은 **조건감시조차 못 한다.**
  //   계좌 화면(`instances.tsx` 의 `deadBox`)과 같은 꼴로 둔다.
  deadRowBox: {
    backgroundColor: 'rgba(239,68,68,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.40)',
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    marginBottom: Spacing.sm,
  },
  // ★줄 높이는 `SCHEDULED_ROW_NOTICE_LINE_HEIGHTS` 한 곳에서만 짓는다★ 여기 숫자를
  //   다시 적으면 두 곳이 갈린다 — 배율은 JSX 에서 `scaledLineHeight` 가 곱한다.
  deadRowText: { color: Colors.error, fontSize: 11 },
  // ★NXT 회원이 맞다고 확인해 주는 한 줄★ 경고가 아니라 사실 확인이라 상자를
  //   씌우지 않는다 — 아무 일도 없는 카드에 붉은·노란 상자를 더 얹지 않는다.
  // ★PC 의 `text-slate-500 mt-0.5` 와 같은 자리★ 사실을 적는 줄이라 경고색을 쓰지 않는다.
  // ★줄 높이는 여기 안 적는다★ 화면이 `venueRowLH` 로 배율만큼 곱해 준다
  //   (`lib/scheduledVenueRowLineHeight`) — 두 곳에 적으면 갈린다.
  venueRowText: { color: Colors.textMuted, fontSize: 11, marginBottom: 2 },
  // ★그 날만 다른 시간표 한 줄★ 「🏛 거래소 정보」 카드의 같은 문장과 같은 색·굵기다
  // (`app/venues.tsx` `hoursTodayNote`) — 같은 사실을 두 화면이 다르게 보이면 안 된다.
  venueTodayNote: { color: Colors.warning, fontWeight: FontWeight.semibold },
  // 주문 접수 거래소 바꾸기 칸 — 「거래소 …」 줄 바로 아래. 켜진 칸이 지금 값이다.
  venuePickRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  venueChip: {
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.borderDark,
    backgroundColor: Colors.background,
  },
  venueChipOn: {
    borderColor: Colors.primary,
    backgroundColor: Colors.primary + '20',
  },
  venueChipBusy: {
    opacity: 0.45,
  },
  venueChipText: { fontSize: 10, color: Colors.textSecondary },
  venueChipTextOn: { color: Colors.primary, fontWeight: FontWeight.bold },
  // ★줄 높이는 여기 안 적는다★ 화면이 `nxtOkLH` 로 배율만큼 곱해 준다.
  nxtOkText: { color: Colors.textMuted, fontSize: 11, marginBottom: Spacing.sm },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 5,
  },
  detailLabel: { color: Colors.textMuted, fontSize: FontSize.sm },
  detailValue: { color: Colors.textPrimary, fontSize: FontSize.sm, fontWeight: FontWeight.medium, flex: 1, textAlign: 'right' },

  cancelBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    marginTop: Spacing.md,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: Colors.borderDark,
  },
  cancelText: { color: Colors.error, fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
  pauseBox: {
    marginTop: Spacing.sm,
    padding: Spacing.sm,
    borderRadius: Radius.sm,
    backgroundColor: Colors.inputBg,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  // ★줄 높이는 `SCHEDULED_PAUSE_LINE_HEIGHTS` 한 곳에서만 짓는다★ 여기 숫자를 다시
  //   적으면 두 곳이 갈린다 — 배율은 JSX 에서 `scaledLineHeight` 가 곱한다(시험이 못 박는다).
  pauseReason: { color: Colors.textSecondary, fontSize: FontSize.xs },
  pauseHint: { color: Colors.textMuted, fontSize: FontSize.xs, marginTop: 2 },
  pauseCircuit: { color: Colors.error, fontSize: FontSize.xs, fontWeight: FontWeight.bold },
  pauseFail: { color: Colors.loss, fontSize: FontSize.xs, marginTop: 2 },
  pauseFailAt: { color: Colors.textMuted, fontSize: FontSize.xs },
  // 요약 세 칸 — 폭이 좁은 폰이라 값이 두 줄(원화+달러)이 될 수 있어 높이를 안 고정한다.
  sumRow: { flexDirection: 'row' },
  sumCell: { flex: 1, alignItems: 'center' },
  sumLabel: { color: Colors.textMuted, fontSize: FontSize.xs, marginBottom: 2 },
  sumValue: {
    color: Colors.textPrimary,
    fontSize: FontSize.md,
    fontWeight: FontWeight.bold,
    fontVariant: ['tabular-nums'],
  },
  // ★줄 높이는 여기 안 적는다★ 화면이 `sumNoteLH` 로 배율만큼 곱해 준다.
  sumNote: { color: Colors.textMuted, fontSize: FontSize.xs, marginTop: 6, textAlign: 'center' },
  sumPausedBox: {
    marginTop: Spacing.md,
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Colors.borderDark,
  },
  // ★줄 높이는 여기 안 적는다★ 넷 다 `lib/scheduledPausedResumeLineHeight` 한 곳에서
  //   받는다 — 다시 적으면 두 곳이 갈린다. 배율은 JSX 에서 `scaledLineHeight` 가 곱한다.
  sumPausedHead: { color: Colors.warning, fontSize: FontSize.xs, fontWeight: FontWeight.semibold },
  sumPausedLine: { color: Colors.textMuted, fontSize: FontSize.xs, marginTop: 3 },
  resumeAllBox: {
    marginHorizontal: Spacing.xl,
    marginTop: Spacing.lg,
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.warning,
    backgroundColor: Colors.warning + '14',
  },
  resumeAllTitle: { color: Colors.textPrimary, fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
  resumeAllHint: { color: Colors.textMuted, fontSize: FontSize.xs, marginTop: 4 },
  resumeAllWarn: { color: Colors.warning, fontSize: FontSize.xs, marginTop: 6 },
  resumeAllBtn: {
    marginTop: Spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.primary,
  },
  resumeAllBtnText: { color: Colors.primary, fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
  resumeBtn: {
    marginTop: Spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.primary + '60',
    backgroundColor: Colors.primary + '15',
  },
  resumeText: { color: Colors.primary, fontSize: FontSize.sm, fontWeight: FontWeight.semibold },

  // 매수정지/해제 손잡이 — 「되돌릴 수 있는 정지」라 경고색이고(카드의 「⏸ 매수정지」
  // 한 줄과 같은 색), 영구한 [전략 취소](빨강)·[전략 재개](파랑)와 색으로 갈린다.
  buyHaltBtn: {
    marginTop: Spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.warning + '60',
    backgroundColor: Colors.warning + '15',
  },
  buyHaltBtnText: { color: Colors.warning, fontSize: FontSize.sm, fontWeight: FontWeight.semibold },

  footer: {
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.lg,
    backgroundColor: Colors.background,
    borderTopWidth: 1,
    borderTopColor: Colors.borderDark,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.primary,
    paddingVertical: 14,
    borderRadius: Radius.sm,
  },
  addText: { color: '#fff', fontSize: FontSize.md, fontWeight: FontWeight.bold },
});

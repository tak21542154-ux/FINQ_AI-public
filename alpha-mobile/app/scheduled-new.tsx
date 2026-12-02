// 예약 매매 신규 등록 화면 (v9 LEGAL — 2026-05-11)
//
// 한국 시스템트레이딩 표준 — 사용자가 명시적으로 동의한 매수+매도 조건 등록.
// 등록 즉시 백엔드 ScheduledStrategy 영속 + scheduled_strategy_engine 가 자동 평가 시작.

import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Alert,
  Switch,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { scaledLineHeight } from '../src/lib/scaledLineHeight';
import { SCHEDULED_DCA_GATE_LINE_HEIGHT } from '../src/lib/scheduledDcaGateLineHeight';
import { SCHEDULED_DCA_MONEY_LINE_HEIGHTS } from '../src/lib/scheduledDcaMoneyLineHeight';
import { SCHEDULED_EXIT_GATE_LINE_HEIGHT } from '../src/lib/scheduledExitGateLineHeight';
import { SCHEDULED_CONSENT_LINE_HEIGHTS } from '../src/lib/scheduledConsentLineHeight';
import { SCHEDULED_SYMBOL_CHECK_LINE_HEIGHTS } from '../src/lib/scheduledSymbolCheckLineHeight';
import { SCHEDULED_FINQ_SCOPE_LINE_HEIGHT } from '../src/lib/scheduledFinqScopeLineHeight';
import { SCHEDULED_INST_ALL_DEAD_LINE_HEIGHT } from '../src/lib/scheduledInstAllDeadLineHeight';
import { SCHEDULED_NO_ORDER_LINE_HEIGHT } from '../src/lib/scheduledNoOrderLineHeight';
import { SCHEDULED_PREVIEW_LINE_HEIGHTS } from '../src/lib/scheduledPreviewLineHeight';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Colors, FontWeight } from '@/constants/colors';
import api, { fetchConditions, scanCondition, scheduledPriceText, scheduledPreviewExitLabel } from '../src/api/client';
import type { MyCondition, ScheduledSymbolCheckDto, ScheduledPreviewResult } from '../src/api/client';
import PreviewPriceChart from '../src/ui/PreviewPriceChart';
import { scheduledPreviewGate } from '../src/lib/scheduledPreviewGate';
import { useFocusEpoch } from '../src/hooks/useFocusEpoch';
import {
  scheduledConsentView,
  scheduledConsentFailNote,
} from '../src/lib/scheduledConsentGate';
import { dcaCapOverrunNote, dcaDropGateApplies, dcaDropGateNote, dcaPlanNote, scheduledFormDcaMaxTiers } from '../src/lib/dcaPlan';
import { loadSystemSettingsResult } from '../src/store/settings';
import { strategyDailyOrderLimitNote, strategyOrderLimitNote } from '../src/lib/strategyOrderLimitNote';
import { strategyCashNote } from '../src/lib/strategyCashNote';
import { buyableState } from '../src/lib/buyableCash';
import { trailingGateNote } from '../src/lib/trailingGate';
import { scheduledCreditType } from '../src/lib/creditType';
import { exitGateNotes, exitPreviewMismatchNote } from '../src/lib/exitGate';
import { exitPctEntryNote } from '../src/lib/exitPctEntry';
import { holdLineEntryNote } from '../src/lib/holdLineEntry';
import { autoHoldEntryNote } from '../src/lib/autoHoldEntry';
import { autoHoldFirstFloorNote, autoHoldFloorPct, autoHoldNote } from '../src/lib/autoHoldNote';
import {
  marketplaceFormPrefill, marketplacePrefillAppliedText, parseMarketplacePrefill,
} from '../src/lib/marketplacePrefill';
import { marketplaceSizePrefill, scheduledFormSizeValue, sizeTypeForAsset } from '../src/lib/marketplaceSizePrefill';
import { phoneScheduledAssetSwitchPlan } from '../src/lib/phoneScheduledAssetSwitch';
import { sizeUnitText } from '../src/lib/sizeUnitText';
import { scheduledEntrySizeError, scheduledEntryAmountZeroQtyError, scheduledExitMinOrderNote, scheduledAutoHoldMinOrderNote, scheduledHalfSellMinOrderNote } from '../src/lib/scheduledEntrySize';
import { pickInstanceForAsset } from '../src/lib/instanceForAsset';
// ★예약매매 등록은 «주문을 만드는» 화면이다★ 계좌 목록은 PC·폰이 같은
// `GET /api/instances` 한 벌이라, 백엔드에 붙을 어댑터가 없는 증권사로 만들어진
// 계좌도 그대로 섞여 온다(400 게이트 이전에 만들어진 행 — BACKLOG ㋐-3″).
// 그런 계좌로 예약을 등록하면 화면은 「등록됨」이라 말하는데 주문은 영영 안 나간다.
// 판정은 계좌 탭·홈 배너·AI 픽과 **같은 한 벌**을 쓴다(사본을 만들지 않는다).
import {
  deadInstanceNotice,
  isDeadInstance,
  DEAD_INSTANCE_MARK,
} from '../src/lib/deadInstanceNotice';
import {
  noInstanceAlert, allDeadInstanceAlert, INSTANCE_ADD_ROUTE, NO_INSTANCE_INLINE_TEXT,
  instancePickState, instancesUnreadAlert, INSTANCE_LIST_ROUTE, INSTANCES_UNREAD_INLINE_TEXT,
} from '../src/lib/noInstanceNotice';
import type { MarketplaceStrategyPayload } from '../src/api/client';
import { halfSellEntryNote, HALF_SELL_MIN_PCT, HALF_SELL_MAX_PCT } from '../src/lib/halfSellEntry';
import { halfSellQtyFloorNote } from '../src/lib/halfSellQtyFloor';
import { dcaEntryNote } from '../src/lib/dcaEntry';
import { recursiveEntryNote, splitIntervalEntryNote } from '../src/lib/splitRecursiveEntry';
import { previewRecursiveNote } from '../src/lib/previewRecursiveNote';
import { previewDcaNote } from '../src/lib/previewDcaNote';
import { previewExpireNote } from '../src/lib/previewExpireNote';
import { previewCloseNote } from '../src/lib/previewCloseNote';
import { previewSplitNote } from '../src/lib/previewSplitNote';
import { splitCountEntryNote } from '../src/lib/splitCountEntry';
import { closeTimeEntryNote, closeTimeEntryFixedTimeNote } from '../src/lib/closeTimeEntry';
import { strategySubmitFailNote, scheduledSymbolCheckFailNote } from '../src/lib/strategySubmitFail';
import { buyAtCloseEntryNote, scheduledBuyAtClose } from '../src/lib/buyAtCloseEntry';
import { entryPricePlaceholder, entryPriceUnit, entryValueIsPrice } from '../src/lib/entryPriceUnit';
import { entrySwitchValue } from '../src/lib/entrySwitchValue';
import { expireDaysEntryNote } from '../src/lib/expireDaysEntry';
import { marketExitFieldNote } from '../src/lib/marketExitFieldNote';
import {
  scheduledEntryValueError,
  SCHEDULED_ENTRY_VALUE_EMPTY,
} from '../src/lib/scheduledEntryValue';
import { scheduledSymbolHint } from '../src/lib/scheduledSymbolHint';
import {
  finqConditionBuilderCta,
  finqConditionEntryAvailable,
  finqConditionEntryBlockNote,
  finqConditionEntryValue,
  finqConditionPreviewNote,
} from '../src/lib/finqConditionEntry';
import {
  finqConditionSymbolCheckBlock,
  finqConditionCheckGate,
  FINQ_CONDITION_LOGIN_NOTE,
  finqConditionRequestFailNote,
  finqConditionSymbolScopeNote,
  finqConditionSymbolVerdict,
} from '../src/lib/finqConditionSymbolCheck';
import type { FinqSymbolVerdict } from '../src/lib/finqConditionSymbolCheck';
import { useInstances } from '../src/store/instances';
import { brokerLabel } from '../src/lib/brokerLabel';
import { nxtVenueNote } from '../src/lib/nxtVenueNote';
import { scheduledSplitBuySessionNote, scheduledVenueFormChoices, scheduledVenueTodayNote } from '../src/lib/scheduledVenue';
import type { ScheduledVenueHoursRow } from '../src/lib/scheduledVenue';
import { assetClassLabel } from '../src/lib/assetClassLabel';
import { leverageEntryNote } from '../src/lib/leverageEntryNote';
import { scheduledIndicatorAssetBlockNote } from '../src/lib/scheduledIndicatorEntryScope';
import { backtestPreviewBlockNote } from '../src/lib/backtestPreviewScope';
import {
  scheduledFormLiveOrderBlockedNotice,
  scheduledCreatedText,
} from '../src/lib/liveOrderBlockedNotice';
import { SCHEDULED_FORM_TITLE } from '../src/lib/scheduledResumeGuide';
import { scheduledEntryHint } from '../src/lib/scheduledEntryHint';

type EntryType = 'price_below' | 'price_above' | 'rsi_below' | 'macd_cross_up' | 'ma_cross_up' | 'bb_lower' | 'market'
  /** 조건검색식 진입 — `entry_value` 에 **조건식 ID** 를 싣는다(가격이 아니다). */
  | 'finq_condition';

// 진입 조건 라벨 + 값 필요 여부 + 값 라벨/기본값
const ENTRY_TYPES: { id: EntryType; label: string; needsValue: boolean; valueLabel?: string; valueDefault?: string }[] = [
  { id: 'price_below', label: '가격이하', needsValue: true, valueLabel: '진입가' },
  { id: 'price_above', label: '가격이상', needsValue: true, valueLabel: '진입가' },
  { id: 'rsi_below', label: 'RSI≤', needsValue: true, valueLabel: 'RSI 임계(0~100)', valueDefault: '30' },
  { id: 'macd_cross_up', label: 'MACD골든', needsValue: false },
  { id: 'ma_cross_up', label: 'MA골든', needsValue: true, valueLabel: '장기 MA(5~120)', valueDefault: '20' },
  { id: 'bb_lower', label: '볼린저하단', needsValue: false },
  { id: 'market', label: '즉시', needsValue: false },
  /* ★값 칸을 내주지 않는다★ 이 진입의 `entry_value` 는 가격이 아니라 조건식 ID 라
     아래 조건식 목록에서 고른다(`finqConditionEntryValue`). 숫자 칸을 내주면
     고객이 가격을 넣고, 그 값은 없는 조건식을 가리켜 영영 진입하지 않는다. */
  { id: 'finq_condition', label: '조건검색식', needsValue: false },
];

/** 진입 사이즈 칸의 기본값. 마켓 복제 판정이 물러날 때 되돌릴 자리이기도 하다. */
const DEFAULT_ENTRY_SIZE = '100000';

export default function ScheduledNewScreen() {
  /* ★큰글씨 고객의 ⚠️ 상자★ RN 은 `fontSize` 만 배율로 곱하고 StyleSheet 의
     `lineHeight` 는 안 곱한다(`src/lib/scaledLineHeight`). `dcaGateNote` 는
     fs 11 / lh 16 이라 145% 환산비가 **1.003** 이다 — 줄상자가 사실상 안 남는다.
     목록 화면(`app/(tabs)/scheduled.tsx`)이 **같은 값**을 쓴다(한 쌍이다). */
  const { fontScale } = useWindowDimensions();
  const dcaGateLH = { lineHeight: scaledLineHeight(SCHEDULED_DCA_GATE_LINE_HEIGHT, fontScale) };
  // ★총 투입금 고지도 같이 키운다★ (`lib/scheduledDcaMoneyLineHeight`)
  //   목록 카드(`app/(tabs)/scheduled.tsx`)가 **같은 값**으로 같은 문장을 등록 뒤에 다시
  //   적는다 — 한쪽만 키우면 같은 문장이 화면마다 다른 줄 높이가 된다.
  const dcaTotalLH = { lineHeight: scaledLineHeight(SCHEDULED_DCA_MONEY_LINE_HEIGHTS.dcaTotal, fontScale) };
  /* ★청산 설정 ⚠️ 상자 넷도 같이 키운다★ (`lib/scheduledExitGateLineHeight`)
     `exitGateNote`·`trailGateNote`·`holdGateNote`·`previewMismatch` 는 fs 11 / lh 16 로
     `dcaGateNote` 와 **같은 상자**다 — 145% 환산비 1.003. 가장 짧은 문장조차 배율 1 에서
     이미 2줄이라(글꼴 실측) 한 줄뿐인 자리가 없다. 넷이 한 화면에서 잇달아 읽히므로
     값을 자리마다 나누지 않는다. */
  const exitGateLH = { lineHeight: scaledLineHeight(SCHEDULED_EXIT_GATE_LINE_HEIGHT, fontScale) };
  /* ★돈이 나가는 것에 동의하기 전에 읽는 두 자리도 같이 키운다★ (`lib/scheduledConsentLineHeight`)
     `consentText`(서버 문서 본문)·`consentFailText`(모새 읽은 사유)는 fs 12 / lh 18 로
     위 ⚠️ 상자들(fs 11 / lh 16)과 **다른 상자·다른 폭**이라 값을 따로 들고 열다.
     본문은 배율 1 에서 이미 6줄이고 145% 에서 9줄이다(글꼴 실잡). */
  const consentTextLH = { lineHeight: scaledLineHeight(SCHEDULED_CONSENT_LINE_HEIGHTS.consentText, fontScale) };
  const consentFailTextLH = { lineHeight: scaledLineHeight(SCHEDULED_CONSENT_LINE_HEIGHTS.consentFailText, fontScale) };
  /* ★★「동의 문구 로딩 중...」도 같이 키운다 — 여태 «한 줄뿐이라 안 건드렸다» 고 이 자리에
     적혀 있었다★★ 그 잣대가 틀렸다(`f0fc316e6` · 되쟀다 `_measure_cnspend.cjs`) :: 한
     줄뿐이어도 lh 가 자연 줄상자(fs 12 → `17·20·22·25`)보다 좁으면 **보이는 그 한 줄이
     위아래로 깎인다**. 맨 값 18 은 115% **−2px** · 130% −4 · 145% **−7px** 였다.
     문서가 아직 안 온 회에 문서 칸에 서는 **유일한 글**이라, 깎이면 고객은 빈 상자를
     보고 [등록] 이 왜 막히는지 모른 채 폼을 떠난다. ★고친 뒤 네 배율 다 0px★ 이다
     (밑수 1.5000 이 `Math.round` 의 내림을 채운다 — 저쪽 1.4545 는 −1px 이 남는다). */
  const consentPendingLH = { lineHeight: scaledLineHeight(SCHEDULED_CONSENT_LINE_HEIGHTS.consentPending, fontScale) };
  /* ★[등록] 을 누르기 전에 「이 종목으로 되기는 하는가」를 읽는 세 자리도 같이 키운다★
     (`lib/scheduledSymbolCheckLineHeight`) `symCheckUnknown`(대조를 못 한 갈래) ·
     `symCheckOk`(통과·정상) · `symCheckBadText`(막는 갈래 ⚠ 상자)는 fs 11 / lh 16 로
     145% 환산비가 **1.003** 이다. 대조 실패 줄은 세 줄을 이어 내므로 네 배율 다
     4줄 이상이고, 조건검색식 판정 문장은 145% 에서 3~4줄이다(글꼴 실측).
     상자 폭이 달라(332px vs 314px) 값을 자리마다 따로 들고 간다.
     `symCheckMuted` 는 `lineHeight` 가 아예 없어 배율과 함께 커진다 — 안 건드렸다. */
  const symCheckUnknownLH = { lineHeight: scaledLineHeight(SCHEDULED_SYMBOL_CHECK_LINE_HEIGHTS.symCheckUnknown, fontScale) };
  const symCheckOkLH = { lineHeight: scaledLineHeight(SCHEDULED_SYMBOL_CHECK_LINE_HEIGHTS.symCheckOk, fontScale) };
  const symCheckBadTextLH = { lineHeight: scaledLineHeight(SCHEDULED_SYMBOL_CHECK_LINE_HEIGHTS.symCheckBadText, fontScale) };
  /* ★「조건식이 잡는 종목을 대신 사 주지 않는다」 고지도 같이 키운다★
     (`lib/scheduledFinqScopeLineHeight`) ㈞ 고객이 가장 자주 오해하는 지점이고,
     PC 화면은 이 말을 아예 안 한다 — 여기서 안 읽히면 어디서도 못 읽는다.
     fs 11 / lh 16 로 145% 환산비가 **1.003** 이고, 고정 고지 한 벌(77자)이
     상자 안쪽 314px 에서 100% 2줄 · 145% **4줄** 이다(글꼴 실측).
     위 세 자리와 값을 합치지 않았다 — 그쪽은 서버 대조 결과다. */
  const finqScopeTextLH = { lineHeight: scaledLineHeight(SCHEDULED_FINQ_SCOPE_LINE_HEIGHT, fontScale) };
  /* ★「고를 수 있는 계좌가 하나도 없다」는 사유도 같이 키운다★
     (`lib/scheduledInstAllDeadLineHeight`) 죽은 계좌를 목록에서 빼지 않으므로 칩은
     여러 개 보이는데 아무것도 안 눌린다 — 왜 안 눌리는지를 말하는 줄은 이 한 자리뿐이다.
     fs 12 / lh 18 로 145% 환산비가 **1.034** 이고, 고정 사유 한 벌(105자)이 안쪽 폭
     304px 에서 100% 4줄 · 145% **5줄** 이다(글꼴 실측).
     동의 두 자리와 값을 합치지 않았다 — 그쪽은 서버 문서이고 폭이 다르다. */
  const instAllDeadLH = { lineHeight: scaledLineHeight(SCHEDULED_INST_ALL_DEAD_LINE_HEIGHT, fontScale) };
  /* ★「주문 전송만 안 된다」는 ⚠ 상자도 같이 키운다★
     (`lib/scheduledNoOrderLineHeight`) 국내 선물·옵션이어도 버튼을 하나도 막지 않으므로
     화면은 다른 자산군과 똑같아 보인다 — 주문만 안 나간다는 사실을 말하는 줄은 이 한 자리뿐이다.
     fs 11 / lh 17 로 145% 환산비가 **1.066** 이고, 고정 고지 한 벌(151자)이 상자 안쪽
     306px 에서 100% 4~5줄 · 145% **7줄** 이다(글꼴 실측).
     위 자리와 값을 합치지 않았다 — 글자 크기도 폭도 문장도 다르다. */
  const noOrderTextLH = { lineHeight: scaledLineHeight(SCHEDULED_NO_ORDER_LINE_HEIGHT, fontScale) };
  /* ★[30일 미리보기] 결과 상자 세 자리도 같이 키운다★ (`lib/scheduledPreviewLineHeight`)
     고객은 이 숫자를 보고 [전략 등록] 을 누른다 — 돈이 나가는 판단을 여기서 한다.
     `previewNote` 는 그 숫자가 **무엇으로 계산된 것인지**(실제 일봉 몇 봉·어느 구간·
     지표는 종가 판정·슬리피지·세금·수수료 미반영)를 말하는 유일한 자리이고, 미리보기를
     못 낸 회에는 **왜 못 냈는지와 다음 행동**을 말하는 자리다.
     결과 줄은 fs 12 / lh 18 · 고지는 fs 10 / lh 15 로 둘 다 145% 환산비가 **1.034** 다.
     세 자리 모두 같은 상자라 안쪽 폭이 306px 로 같다 — 「진입 조건 미달성」은 배율 1 에서
     이미 2줄, 결과 고지는 100% 3줄 · 145% **4줄** 이다(글꼴 실측).
     결과 줄과 고지를 한 값으로 합치지 않았다 — 글자 크기가 12 와 10 이다.
     같은 상자의 `previewMismatch` 는 위 `exitGateLH`(fs 11 / lh 16) 몫이다. */
  const previewResultLH = { lineHeight: scaledLineHeight(SCHEDULED_PREVIEW_LINE_HEIGHTS.previewResult, fontScale) };
  const previewNoteLH = { lineHeight: scaledLineHeight(SCHEDULED_PREVIEW_LINE_HEIGHTS.previewNote, fontScale) };
  const {
    instances, activeInstance,
    /* ★「계좌가 0개」와 「목록을 못 읽었다」를 가르려면 이 둘이 필요하다★
       스토어는 조회가 실패하면 목록을 `[]` 로 비우고 사유만 `error` 에 남긴다
       (`src/store/instances.tsx` 의 `rereadInstances` 가 그 규약을 적어 뒀다). */
    loading: instancesLoading, error: instancesError, rereadInstances,
  } = useInstances();
  const params = useLocalSearchParams<{
    preset_symbol?: string;
    preset_symbol_name?: string;
    preset_entry_price?: string;
    preset_stop_loss_pct?: string;
    preset_take_profit_pct?: string;
    /** 조건검색이 넘겨 주는 자산군 — 맞는 인스턴스를 자동으로 고른다. */
    preset_asset_class?: string;
    /** 전략마켓 «내 것으로 복제» 가 넘겨 주는 설정 payload(JSON 한 칸). */
    preset_strategy?: string;
  }>();

  /* 선택한 인스턴스 (기본: 활성 인스턴스)

     ★죽은 계좌는 기본값으로 세우지 않는다 (2026-09-10 · BACKLOG ㋐-3′ᵃ¹ᵖ¹ˢ)★
     활성 계좌가 IBKR·유안타·NXT 로 만들어진 것이면, 고객은 계좌 칸을 한 번도
     안 건드리고 [등록] 을 눌러 **영영 안 나가는 예약**을 만든다. 대신 다른 계좌를
     골라 세우지도 않는다 — 고객이 안 고른 계좌로 주문을 만들면 안 된다. `null`
     이면 아래 목록이 왜 못 고르는지를 적는다. */
  const [instanceId, setInstanceId] = useState<number | null>(
    isDeadInstance(activeInstance) ? null : activeInstance?.id ?? null,
  );
  const selected = instances.find((i) => i.id === instanceId);
  /* 이 중 실제로 주문이 나갈 수 있는 것. 죽은 계좌는 목록에서 **빼지 않고** ⛔ 로
     그린다 — 빼 버리면 고객은 "내가 만든 그 계좌가 왜 없지" 를 묻게 된다. */
  const liveInstances = instances.filter((i) => !isDeadInstance(i));
  /* ★목록을 실제로 읽었는가★ 실패한 회·처음 받는 중인 회에도 `instances` 는 `[]` 라,
     이 값을 안 보면 「등록된 계좌가 없습니다」가 **거짓 단정**이 된다. 조건검색 화면의
     `liveAccountsKnown` 과 **같은 식**이다(사본이 아니라 같은 잣대다 — 갈리면 두 화면이
     같은 고객에게 다른 말을 한다). */
  const accountsKnown =
    instancesError === null && !(instancesLoading && instances.length === 0);

  // 종목
  const [symbol, setSymbol] = useState('');
  const [symbolName, setSymbolName] = useState('');
  // 등록 전 종목 대조 결과 — null 이면 '아직 모른다'(조회 전 · 조회 실패)
  const [symCheck, setSymCheck] = useState<ScheduledSymbolCheckDto | null>(null);
  const [symChecking, setSymChecking] = useState(false);
  /* 대조 조회 자체가 실패했을 때의 사유. `null` 이면 실패한 적이 없다.
     ★'모른다' 를 화면에서 지우지 않기 위한 칸이다★ 종전에는 `symCheck=null` 로만
     돌아가 결과 줄이 통째로 사라져, 아직 안 물어본 것과 구분되지 않았다. */
  const [symCheckFail, setSymCheckFail] = useState<string | null>(null);

  // 진입 조건
  const [entryType, setEntryType] = useState<EntryType>('price_below');
  const [entryValue, setEntryValue] = useState('');
  /* 조건검색식 진입 — 내 조건식 목록. `null` 은 **아직 안 읽었다**('없다' 가 아니다). */
  const [finqConds, setFinqConds] = useState<MyCondition[] | null>(null);
  const [finqCondsError, setFinqCondsError] = useState('');
  const [finqCondId, setFinqCondId] = useState<number>(0);
  /* 등록할 그 종목 하나로 조건식을 지금 판정한 결과 — ★버튼을 눌렀을 때만 채워진다★ */
  const [finqSymVerdict, setFinqSymVerdict] = useState<FinqSymbolVerdict | null>(null);
  const [finqSymChecking, setFinqSymChecking] = useState(false);
  const [finqSymError, setFinqSymError] = useState('');
  const [entrySizeType, setEntrySizeType] = useState<'usdt' | 'krw' | 'shares'>('krw');
  const [entrySizeValue, setEntrySizeValue] = useState(DEFAULT_ENTRY_SIZE);
  /* 마켓 복제가 넘긴 1회 투입금을 **왜 안 넣었는지**. 넣었으면 빈 문자열이다. */
  const [sizePrefillNote, setSizePrefillNote] = useState('');
  /* ★내 등급의 종목당 주문 한도 — 등록 «전에» 읽는다(조각 `ᵈʳᵛ-ˢᵗʳᵒʳᵈˡⁱᵐ` ㊂)★
     `GET /api/account/license` 의 `limits.order_limits.per_stock` 하나뿐이고
     ★읽기 한 칸이다★ 저장되는 값 0글자 · 등록을 막지 않는다.
     `null` 은 「한도 없음」이 아니라 **모름**이다 — 못 읽은 회에는 아무 말도 하지
     않는다(그 칸은 2026-10-01 에 생겨 낡은 백엔드는 주지 않는다 · §178). */
  const [perStockLimit, setPerStockLimit] = useState<number | null>(null);
  /* ★두 번째 한도 — 「일일 매수 한도」와 ⟪오늘 이미 쓴 금액⟫ (조각 `ᵈˡʸˡⁱᵐᶜᵘᵐ` ㊁′)★
     엔진은 종목당을 통과한 주문을 `used + amount > limits["daily"]` 로 ★한 번 더★
     센다. 같은 응답(`limits.order_limits`)의 `daily`·`used_today` 두 칸이고
     ★읽기뿐이다★ — 저장되는 값 0글자 · 등록을 막지 않는다 · 새 요청 0건.
     ★`null` 은 0 이 아니다★ `used_today` 를 0 으로 바꿔 두면 화면이 «오늘 아무것도
     안 썼다» 는 거짓을 말한다 — 못 쟀으면 바닥 문장으로 물러난다(§178). */
  const [dailyLimit, setDailyLimit] = useState<number | null>(null);
  const [usedTodayKrw, setUsedTodayKrw] = useState<number | null>(null);

  /* ★이 계좌에 그 돈이 있는가 — 등록 «전에» 묻는다(2026-10-16 · 조각 `ᵈʳᵛ-ˢᵗʳᶜᵃˢʰᵖʰⁿ`)★
     위 두 한도는 ⟪라이선스⟫ 가 막는 자리이고, 이 넷은 ⟪돈⟫ 이 모자라는 자리다 —
     엔진은 예수금을 한 번도 안 보고(PC 짝 `strategyDepositNote` 머리말 ⑴) 폰 등록 폼은
     `deposit`·`balance` grep 이 ★0건★ 이었다. 판정·문장은 `lib/strategyCashNote` 한 벌이
     쥐고 이 화면은 ⟪묻는 일⟫ 만 한다.
     ★읽기뿐이다★ `GET /api/instances/{id}/stock-balance` 는 READ-ONLY 이고(`instances.py:913`)
     저장되는 값 0글자 · 등록을 막지 않는다 · 실패를 「돈이 없다」로 바꿔 적지 않는다(§178) —
     네 칸을 따로 쥐는 까닭이 그것이다(「아직 안 물었다」·「묻는 중」·「실패」·「받았다」가
     폰 「주문」 매수 탭과 ★같은 네 갈래⟫ 다 · `lib/buyableCash.buyableState`). */
  const [cashRaw, setCashRaw] = useState<unknown>(null);
  const [cashLoading, setCashLoading] = useState(false);
  const [cashLoaded, setCashLoaded] = useState(false);
  const [cashError, setCashError] = useState<unknown>(null);

  // v9.3 거래소 라우팅 (한국 주식만 의미) — KRX/NXT/auto SOR
  const [venue, setVenue] = useState<'krx' | 'nxt' | 'auto'>('auto');
  /* 서버가 준 넥스트레이드 회원 증권사 id 목록(`GET /api/venues`).
     ★`null` 은 「비회원」이 아니라 **아직 모른다**★ — 그동안은 한 글자도 안 그린다(§178).
     `venue` 칸이 하는 일은 접수 시간대를 넓히는 것뿐인데(어댑터는 이 값을 받지도
     않는다), 회원이 아닌 증권사에서 15:30 이후 거절이 3연속 쌓이면 서킷브레이커가
     전략을 영구 정지시킨다 — 그래서 고르기 전에 대조해서 말한다. */
  const [nxtMembers, setNxtMembers] = useState<string[] | null>(null);
  /* 그 조회가 **실패로 끝났는가.** 「아직 오는 중」과 가르기 위한 칸이다 —
     둘 다 `nxtMembers === null` 이라 종전에는 구별할 수 없었고, 재시도가 없어서
     실패한 회에는 폼이 닫힐 때까지 아무 말도 안 했다. */
  const [nxtMembersFailed, setNxtMembersFailed] = useState(false);
  /* ★그 날만 시간표가 다른 날(수능 등)을 말하려면 `venues[]` 가 필요하다★
     (2026-10-09 · BACKLOG ᵈʳᵛ-ʰʳˢᵗᵈʸ ㊀ᶜ 폰 몫)
     `GET /api/venues` 응답에는 `nxt_member_brokers` 와 `venues[]` 가 **같이** 오는데
     이 폼은 여태 `venues[]` 를 버렸다 — 그 안에 그 날 표(`hours_today`)가 있고,
     그것이 없으면 위 세 칸의 「평일 08:00~20:00」 이 특례일에 거짓이다.
     ★조회가 한 번도 안 늘어난다★ 아래 `useEffect` 가 이미 치던 그 한 번에서 칸만 더 꺼낸다.
     ★`null` 은 「없다」가 아니라 **아직 모른다**★ — 그동안은 한 글자도 안 적는다(§178).
     목록 화면(`app/(tabs)/scheduled.tsx`)과 **같은 칸·같은 규약**이다. */
  const [venueRows, setVenueRows] = useState<ScheduledVenueHoursRow[] | null>(null);

  // 매도 조건
  const [tpPct, setTpPct] = useState('2.0');
  const [slPct, setSlPct] = useState('1.5');
  const [useTrailing, setUseTrailing] = useState(false);
  const [trailArm, setTrailArm] = useState('0.5');
  const [trailDist, setTrailDist] = useState('0.3');
  const [marketExit, setMarketExit] = useState(true);

  // ── 고급 전략 (구버전 이식) ─────────────────────────────────────────
  // 차수 물타기(DCA)
  const [dcaEnabled, setDcaEnabled] = useState(false);
  const [dcaMaxTiers, setDcaMaxTiers] = useState('3');
  const [dcaDropPct, setDcaDropPct] = useState('5');
  const [dcaMultiplier, setDcaMultiplier] = useState('2');
  /* 환경설정 「종목당 매수금액 제한」 — ★읽는 effect 는 `focusEpoch` 아래에 있다★
     (칸을 여기 세우는 것은 아래 `dcaCapNote` 가 이 줄보다 먼저 서기 때문이다). */
  const [perStockCap, setPerStockCap] = useState('');
  const [perStockCapFailed, setPerStockCapFailed] = useState(false);
  // 절반매도
  const [halfSellEnabled, setHalfSellEnabled] = useState(false);
  const [halfSellPct, setHalfSellPct] = useState('1.0');
  // 반복매매
  const [recursive, setRecursive] = useState(false);
  const [recursiveMax, setRecursiveMax] = useState('0');
  // 보유선
  const [holdLineEnabled, setHoldLineEnabled] = useState(false);
  const [holdLinePct, setHoldLinePct] = useState('10');
  /* 자동보유선 — 고점에서 계단식으로 비중을 줄이며 익절하는 규칙. 백엔드·엔진·PC 폼에는
     있는데 폰 폼만 이 네 칸을 안 보내(`auto_hold` grep 0건) 폰 고객은 **켤 수가 없었다.**
     ★보유선과 상호배타다★ 엔진은 auto_hold 가 켜져 있으면 그 분기에서 곧바로 return 해
     (`scheduled_strategy_engine.py:3002~3030`) 보유선을 평가하지 않는다 — PC 도 같은 이유로
     드롭다운 3지선다(목표가보유선 / 손절선사용 / 자동보유선)다(`StrategyForm.tsx:986~1014`).
     기본값은 백엔드 기본값과 같다(3 / 3 / 30 — `scheduled_strategy.py:114~116`). */
  const [autoHoldEnabled, setAutoHoldEnabled] = useState(false);
  const [autoHoldFirst, setAutoHoldFirst] = useState('3');
  const [autoHoldStep, setAutoHoldStep] = useState('3');
  const [autoHoldScale, setAutoHoldScale] = useState('30');
  /* 자동보유선 고지가 읽는 입력 — ★`level: 1` 은 「첫 목표에 닿은 직후」다★ 그 순간
     생기는 되밀림 전량청산선(`first - step`)을 등록 전에 보여 준다. 문장과 색이
     **같은 한 벌**(`src/lib/autoHoldNote.ts`)에서 나오게 여기 한 번만 만든다 —
     갈라지면 빨간 글씨와 문장이 서로 다른 선을 말한다. */
  const autoHoldFloorIn = {
    enabled: autoHoldEnabled,
    firstPct: Number(autoHoldFirst),
    stepPct: Number(autoHoldStep),
    level: 1,
  };
  // 종가매수/종가매도 — 서버가 동시 사용을 400 으로 거부한다
  // (`scheduled_strategy.py:811`). PC 와 같이 상호배타로 둔다.
  const [buyAtClose, setBuyAtClose] = useState(false);
  const [sellAtClose, setSellAtClose] = useState(false);
  const [closeTime, setCloseTime] = useState('15:20');
  // 분할매수/매도
  const [splitEnabled, setSplitEnabled] = useState(false);
  const [splitBuyCount, setSplitBuyCount] = useState('3');
  const [splitBuyInterval, setSplitBuyInterval] = useState('30');
  const [splitSellCount, setSplitSellCount] = useState('2');
  const [splitSellInterval, setSplitSellInterval] = useState('30');
  // 신용거래 (국내주식만)
  const [useCredit, setUseCredit] = useState(false);

  // 만료
  const [expireDays, setExpireDays] = useState('5');

  // 동의
  /* ★`''` 이 아니라 `null` 이 시작값이다★ 「아직 못 읽었다」와 「서버가 빈 문구를
     줬다」는 다른 사실이고, 동의를 받아도 되는지가 그 둘에서 갈린다(§178). */
  const [consentText, setConsentText] = useState<string | null>(null);
  /* 조회 실패 사유. ★문서 칸(`consentText`)에 넣지 않는다★ — 옛 코드는 여기에
     넣어서 못 읽은 사유가 **문서인 척** 그려졌다(BACKLOG ㋐-3′ᵃ¹ᵖ¹ˢ¹ᵈ²¹¹¹ᵃ). */
  const [consentError, setConsentError] = useState<string | null>(null);
  /* [다시 읽기] 를 누른 횟수. 포커스 왕복 말고도 그 자리에서 다시 읽게 한다. */
  const [consentRetry, setConsentRetry] = useState(0);
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [signature, setSignature] = useState('');

  const [submitting, setSubmitting] = useState(false);

  // 자산군 — 인스턴스에 따라
  const assetClass = (selected?.asset_class ?? 'stock') as 'stock' | 'us_stock' | 'crypto' | 'spot' | 'futures';

  /* ★국내 선물·옵션은 등록해도 주문이 증권사로 전송되지 않는다★ 전략마켓 목록·상세는
     앞 회차들이 닫았는데 **이 등록 폼에는 그 사실이 닿는 자리가 0곳**이었다. 폼은 PC 에서
     만든 그 계좌를 그대로 고르게 하고(`GET /api/instances` 한 벌) 그 자산군으로 등록한다.
     ★위 `assetClass` 가 아니라 «고른 계좌의 원값»을 본다★ 그 상수는 union 으로 좁혀 캐스팅한
     값이라 `kr_futures` 를 표현하지 않는다 — 판정은 원값으로 해야 사실과 어긋나지 않는다.
     ★막지 않는다★ 등록도 조건 감시·기록도 실제로 되는 일이다(§178) — 사실만 먼저 적는다. */
  const noOrderNotice = scheduledFormLiveOrderBlockedNotice(selected?.asset_class);

  /* ★증거금(레버리지) 자산군이면, 폼을 채우기 전에 먼저 말한다★ (2026-10-16 ·
     조각 `ᵈʳᵛ-ˡᵛʳᵍᵉⁿᵗ ㊁` · PC 짝 `StrategyForm` 과 ⟪같은 판정⟫)
     랜딩은 ⟪가입 전부터⟫ 그 경고를 적는데(서버 `trial.py:243`) 이 폼은 「강제청산」·
     「증거금」 을 각 0글자로 두었다. 엔진은 레버리지를 ⟪아예 모르고⟫(그 파일에
     `leverage`·`liquidat` 0건) 하방 보호가 손절선 하나인데, 거래소는 유지증거금을
     먼저 보고 그 선에 닿기 전에 강제청산할 수 있다.
     ★판정은 «고른 계좌의 원값»으로 한다★ `noOrderNotice` 와 같은 이유다.
     ★막지 않는다★ 등록·주문이 되는 일이므로 사실만 적는다(§178) · 다른
     자산군에서는 이 상자가 아예 안 그려진다(없는 경고를 만들지 않는다).
     ★글자는 PC 와 공유하지 않는다★ 까닭은 `lib/leverageEntryNote` 머리말에 있다
     (이 화면의 이름표가 「코인 선물」 이고, PC 가 가리키는 주문 화면이 폰에 0곳이다). */
  const leverageNote = leverageEntryNote(selected?.asset_class);

  /**
   * ★이 계좌에서 영영 안 도는 지표 조건인가 — 누르기 전에 말한다★
   * (2026-10-09 · 조각 `ᵈʳᵛ-ⁱⁿᵈᵏʳᵖʰⁿ` · PC 짝 `ScheduledStrategyPanel` 과 같은 한 벌)
   *
   * 아래 진입 조건 버튼 넷(RSI≤·MACD골든·MA골든·볼린저하단)은 자산군을 보지 않고
   * 그려지고(그 `.filter` 는 `finq_condition` 하나만 본다) 계좌 칸도 자산군으로
   * 걸러내지 않으므로, PC 에서 만든 국내 선물·옵션 계좌에서도 눌렸다. 서버는 그
   * 조합을 **400** 으로 거절한다(`scheduled_indicator_no_candles_reason`) — 그 말을
   * 듣는 자리가 종전에는 ★[등록] 뒤 경고창 하나★ 였다.
   *
   * ★판정은 «고른 계좌의 원값»으로 한다★ 위 `assetClass` 는 union 으로 좁혀 캐스팅한
   * 값이라 `kr_futures`·`kr_options` 를 표현하지 않는다 — `noOrderNotice` 와 같은 이유다.
   */
  const indicatorBlockNote = scheduledIndicatorAssetBlockNote(selected?.asset_class, entryType);

  /**
   * ★이 계좌에서는 [30일 미리보기] 가 영영 숫자를 못 낸다 — 누르기 전에 말한다★
   * (2026-10-09 · 조각 `ᵈʳᵛ-ⁱⁿᵈᵏʳᵖʰⁿᵛ` · PC 짝 `ScheduledStrategyPanel`(`6a44c1a37`) 과 같은 한 벌)
   *
   * 국내 선물·옵션은 과거 일봉을 받아올 곳이 없어 서버 `/preview` 가 **진입 조건을
   * 보기 전에** 숫자 없이 사유만 돌려준다(`preview_scheduled` →
   * `_kr_derivative_block_reason` · `scheduled_strategy.py:693`). 가격 진입으로
   * 고쳐 잡아도 이 계좌의 미리보기는 ★영영 숫자가 0개★ 다.
   * 그런데 이 자리는 누르기 전에 ★0글자★ 였고 버튼도 늘 눌렸다 — 고객은 종목 탓인가
   * 싶어 다른 월물·다른 행사가로 몇 번씩 다시 눌렀다(누른 뒤 사유는 종전처럼
   * `scheduledPreviewGate` 가 서버 말을 그대로 올린다 — 그 말과 **같은 한 벌**이다).
   *
   * ★판정은 «고른 계좌의 원값»으로 한다★ `indicatorBlockNote` 와 같은 이유다.
   */
  const previewBlockNote = backtestPreviewBlockNote(selected?.asset_class);

  // 차수 물타기를 켠 채 등록하면 **최대 얼마가 들어가는지**. 붙일 수 없으면 null.
  // ★하락 트리거를 비우면(0) 엔진은 2차를 아예 안 산다★ 그때 총액을 적으면
  // 없는 지출을 지어내는 것이다 — `dcaPlan.ts` 가 그 경우 침묵한다(§178).
  const dcaTotalNote = dcaPlanNote({
    entrySizeType,
    entrySizeValue: Number(entrySizeValue),
    tiers: Number(dcaMaxTiers),
    multiplier: Number(dcaMultiplier),
    dropPct: Number(dcaDropPct),
    assetClass,
  });

  /* ★총액을 적고 끝내지 않는다 — 고객이 적어 둔 상한과 ⟪누르기 전에⟫ 견준다★
     (2026-10-16 · 조각 `ᵈʳᵛ-ᵈᶜᵃᶜᵃᵖᶠʳᵐ`)
     형제 조각 `ᵈʳᵛ-ᵈᶜᵃᶜᵃᵖᵖʰⁿ`(`cc8ee6fff`)이 ⟪폰 전략 목록⟫ 에 이 줄을 세우고
     그 ㊁ 에 「★등록 폼은 아직 0곳이다 — 다음 회차가 집을 자리★」 를 적어 두었다.
     ⟹ 등록 폼은 같은 총액(`dcaTotalNote`)을 ⟪이미⟫ 적으면서도 상한과 견주는 자리가
     ★0곳★ 이라, 폰으로 거는 고객은 ⟪등록한 뒤 목록에서⟫ 비로소 그 사실을 읽었다.
     ★엔진은 총액을 막지 않는다★ 그래서 등록을 되돌리는 길은 ⟪취소 후 재등록⟫ 뿐이다 —
     이 줄은 그 왕복을 없앤다.
     ★판정은 목록과 ⟪한 벌⟫ 이다★ 침묵 다섯 갈래(못 읽음·무제한·1차 0원·계약 수/잔고
     비율·달러 정산)와 셈은 `dcaCapOverrunNote` 가 쥔다 — `where: 'form'` 이 바꾸는 것은
     ⟪고칠 수 있는 길⟫ 한 토막뿐이다(여기서는 아직 칸을 고칠 수 있다).
     ★물타기를 끈 회도 센다★ 1차 투입금 하나만으로 상한을 넘는 전략이 있고, 그 회는
     `tiers: 1` 이라 위에 총액 줄이 없으므로 판정이 총액까지 함께 적는다. */
  const dcaCapNote = dcaCapOverrunNote({
    entrySizeType,
    entrySizeValue: Number(entrySizeValue),
    tiers: dcaEnabled ? Number(dcaMaxTiers) : 1,
    multiplier: dcaEnabled ? Number(dcaMultiplier) : 1,
    dropPct: dcaEnabled ? Number(dcaDropPct) : 0,
    assetClass,
    perStockCap,
    capReadFailed: perStockCapFailed,
    where: 'form',
  });

  // ★PC 와 같은 잣대로 종목당 매수금액 제한을 실제로 지킨다★
  // 백엔드·엔진은 아직 상한을 알지 못하므로 등록 시점에 상한 안 회차 수로 깎아 본다.
  const dcaMaxTiersForSubmit = scheduledFormDcaMaxTiers({
    dcaEnabled,
    dcaMaxTiers,
    dcaMultiplier,
    entrySizeType,
    entrySizeValue,
    perStockCap,
    assetClass,
  });

  /* ★이 전략이 실계좌에서 «한도에 걸려 안 나가는가»★ (조각 `ᵈʳᵛ-ˢᵗʳᵒʳᵈˡⁱᵐ` ㊂)
     엔진은 실계좌 전략 주문마다 라이선스 종목당 주문 한도로 막는데
     (`scheduled_strategy_engine.py:2278`), 이 폼은 그 수를 ★한 글자도★ 안 적어
     체험판 고객이 1회 투입 100만원 전략을 그냥 등록했다. 사유를 읽는 자리는 막힌
     **뒤** 카드의 점검 한 줄뿐이었다. PC 는 같은 자리를 2026-10-08 에 세웠다.
     ★비교는 엔진과 같은 주문 단위(회차별 매입금액)다★ 합계로 견주지 않는다 ·
     모의계좌·계약 수·달러 계좌·한도 칸 없음은 전부 0픽셀이다(§178) ·
     ★판정은 «고른 계좌»로 한다★ 활성 계좌로 하면 고객이 안 고른 계좌로 말한다. */
  /* ★두 줄이 ⟪같은 입력 객체⟫ 를 본다★ 갈라지면 한 화면이 서로 다른 계획으로
     셈한다 — PC `StrategyForm.tsx` 의 `limitNoteInput` 과 같은 규율이다. */
  const limitNoteInput = {
    perTierAmount: Number(entrySizeValue),
    dcaEnabled,
    tiers: Number(dcaMaxTiers),
    multiplier: Number(dcaMultiplier),
    dropPct: Number(dcaDropPct),
    entrySizeType,
    perStockLimit,
    dailyLimit,
    usedTodayKrw,
    isMock: selected ? selected.is_mock ?? null : null,
  };
  const orderLimitNote = strategyOrderLimitNote(limitNoteInput);
  /* ★종목당을 통과한 차수를 엔진이 한 번 더 센다 — 그 두 번째 한도 (조각 `ᵈˡʸˡⁱᵐᶜᵘᵐ` ㊁′)★
     체험판 1회 투입 40만·배수 1·3차수는 ★종목당을 한 번도 안 넘어★ 위 줄이 0픽셀인데,
     같은 날 누계 120만원이라 3차는 전송되지 않는다. PC 네 화면은 2026-10-09 에 이 줄을
     세웠고 폰은 0곳이었다 — 엔진은 등록한 기기를 안 본다. */
  const dailyOrderLimitNote = strategyDailyOrderLimitNote(limitNoteInput);

  /* ★한도를 통과해도 ⟪돈이 없으면⟫ 안 들어간다 — 그 사실을 등록 전에 말한다
     (2026-10-16 · 조각 `ᵈʳᵛ-ˢᵗʳᶜᵃˢʰᵖʰⁿ` · PC 짝 `strategyDepositNote`(`3eea2d9b4`))★
     위 두 줄은 ⟪라이선스 한도⟫ 이고 이 줄은 ⟪계좌의 돈⟫ 이다 — 한도가 넉넉한 유료
     고객도 예수금이 모자라면 조건이 맞은 순간 증권사가 되돌린다. 그 사실을 읽는 자리는
     종전까지 ⟪막힌 뒤⟫ 카드의 점검 한 줄뿐이었다.
     ★판정은 `lib/strategyCashNote` 한 벌이 쥔다★ 침묵 여덟 갈래(안 물음·묻는 중·실패·
     서버가 금액 못 냄·칸 이름 미확인·국내주식 아님·금액 아닌 입력·넘치지 않음)와 셈
     (`dcaPlannedTotal`·`dcaTiersUnderCap`)이 전부 그 파일이다 — 화면에 `if` 0건.
     ★⟪같은 수⟫ 를 폰 「주문」 매수 탭과 한 벌로 읽는다★ `buyableState` 는 그 탭이
     쓰는 그 함수고, 「매수가능」이라 부를 수 있는 회만 이 줄이 선다(옛 키움 브리지의
     계좌 총액을 예수금이라 부르지 않는다 · §178). */
  const buyableCash = buyableState({
    loading: cashLoading,
    loaded: cashLoaded,
    error: cashError,
    raw: cashRaw,
    instanceId,
  });
  const cashShortNote = strategyCashNote({
    entrySizeType,
    entrySizeValue: Number(entrySizeValue),
    tiers: dcaEnabled ? Number(dcaMaxTiers) : 1,
    multiplier: dcaEnabled ? Number(dcaMultiplier) : 1,
    dropPct: dcaEnabled ? Number(dcaDropPct) : 0,
    /* ★판정은 «고른 계좌의 원값»으로 한다★ 위 `assetClass` 는 union 으로 좁혀 캐스팅한
       값이라 `kr_futures`·`kr_options` 를 표현하지 않는다 — 그 계좌에 원화 현금을
       갖다 대지 않도록 raw 를 넘긴다(`indicatorBlockNote` 와 같은 이유). */
    assetClass: selected?.asset_class ?? null,
    cash: buyableCash,
  });

  // 위 총액이 **왜 안 붙는지**. 하락 트리거가 0 이면 엔진이 2차 이후를 평가조차
  // 하지 않아 `dcaPlanNote` 가 침묵한다 — 그 침묵을 그대로 두면 고객은 3차 물타기를
  // 켠 줄 알고 1차짜리를 등록한다. 데스크톱 등록 폼과 같은 자리·같은 사실이다.
  const dcaGateNote =
    dcaEnabled && dcaDropGateApplies({ tiers: Number(dcaMaxTiers), dropPct: Number(dcaDropPct) || 0 })
      ? dcaDropGateNote(Number(dcaMaxTiers))
      : null;

  /* ★청산 조각이 거래소 최소 주문금액에 못 미치면 ⟪익절·손절이 걸려도 안 팔린다⟫★
     (2026-10-15 · 조각 `ᵈʳᵛ-ᵉˣᵗᵐⁿᵒʳᵈ`) 형제 조각 `ᵈʳᵛ-ᵐⁿᵒʳᵈᵉⁿᵗ` 이 ⟪사는 쪽⟫ 문턱을
     앞문으로 세웠고(PC·폰 한 벌) 그 ㊂ 가 「★청산 쪽 문턱은 아직 0곳이다★」 로 적어
     둔 그 자리다. 판정·문장은 PC 짝과 ⟪한 벌⟫ 이고(`check_qty_text_parity.py`)
     근거(엔진 네 줄)는 `src/lib/scheduledEntrySize.scheduledExitMinOrderNote` 머리말에 있다.
     ★막지 않는다★ 서버가 거절하는 값이 아니라 ⟪청산이 거부되는⟫ 값이다 — 등록은 된다. */
  const exitMinOrderNote = scheduledExitMinOrderNote(
    entrySizeType,
    entrySizeValue,
    assetClass,
    // ★등록이 싣는 그 수로 센다★ 아래 payload 의 `split_sell_count` 와 ⟪같은 식⟫ 이다
    //   (분할 토글이 꺼진 회는 1 — 전량청산이라 조각이 없다).
    splitEnabled ? Math.max(1, Math.min(20, Number(splitSellCount) || 1)) : 1,
    // ★차수 물타기가 실제로 도는 회는 침묵한다★ 보유가 늘면 조각도 커져 「거부된다」 고
    //   적을 수 없다 · 하락폭 0 이면 엔진이 2차를 평가조차 하지 않는다(위 `dcaGateNote`).
    dcaEnabled && Math.max(1, Math.min(10, Number(dcaMaxTiers) || 1)) > 1 && (Number(dcaDropPct) || 0) > 0,
    // ★자동보유선이 켜진 회는 ⟪분할매도가 아예 안 돈다⟫ — 그 회는 침묵하고 아래 형제가
    //   ⟪계단⟫ 으로 말한다(엔진이 정규 청산을 통째로 건너뛴다 · `engine:4819`).
    autoHoldEnabled,
  );

  /* ★자동보유선 ⟪계단⟫ 한 단계가 문턱에 못 미치면 그 단계에서 계단이 멈춘다★
     (2026-10-15 · 조각 `ᵈʳᵛ-ᵉˣᵗᵐⁿᵒʳᵈ ㊂`) 바로 위 형제는 ⟪분할매도⟫ 를 말하는데
     자동보유선을 켠 회에는 그 갈래가 안 돈다 — 그 회의 실패는 ⟪계단⟫ 이다.
     판정·문장은 PC 짝과 ⟪한 벌⟫ 이고(`check_qty_text_parity.py`) 근거는
     `src/lib/scheduledEntrySize.scheduledAutoHoldMinOrderNote` 머리말에 있다.
     ★막지 않는다★ 서버가 거절하는 값이 아니라 ⟪이익 실현이 안 되는⟫ 값이다. */
  const autoHoldMinOrderNote = scheduledAutoHoldMinOrderNote(
    entrySizeType,
    entrySizeValue,
    assetClass,
    autoHoldEnabled,
    // ★등록이 싣는 그 수로 센다★ 아래 payload 의 세 칸과 ⟪같은 식⟫ 이다.
    Number(autoHoldFirst),
    Number(autoHoldStep),
    Number(autoHoldScale),
    dcaEnabled && Math.max(1, Math.min(10, Number(dcaMaxTiers) || 1)) > 1 && (Number(dcaDropPct) || 0) > 0,
  );

  /* ★절반익절이 파는 ⟪보유의 절반⟫ 이 문턱에 못 미치면 ⟪그 선 위에서 익절이 안 나간다⟫★
     (2026-10-16 · 조각 `ᵈʳᵛ-ʰˢᵐⁿᵒʳᵈ ㊁` — PC 는 `8dbcc16d9` 가 닫았고 여기가 폰 몫이다)
     형제 둘은 ⟪분할매도 조각⟫ 과 ⟪자동보유선 계단⟫ 을 말하는데 ⟪절반익절⟫ 은 폰에
     0곳이었다. ★이쪽이 형제 둘보다 사납다★ — 거부된 회에는 엔진이 ⟪3) 청산⟫ 블록에
     닿지 못해 ★익절·트레일링이 평가조차 되지 않는다★(근거는 그 함수 머리말 ⑷).
     ★막지 않는다★ 서버가 거절하는 값이 아니라 ⟪익절이 안 나가는⟫ 값이다 — 등록은 된다.
     ★글자는 PC 와 ⟪한 벌이 아니다⟫★ 폰에는 보유수량 칸이 0개라 고치는 법이 다르다 —
     사유는 그 함수 머리말에 적었고 패리티 쌍에 넣지 않는다(형제 `halfSellQtyFloor` 와 같다). */
  const halfSellMinOrderNote = scheduledHalfSellMinOrderNote(
    entrySizeType,
    entrySizeValue,
    assetClass,
    // ★등록이 싣는 그 트리거로 센다★ 아래 payload 의 `half_sell_pct` 와 ⟪같은 식⟫ 이고
    //   서버 `Field(ge=0.1, le=100)` 밖은 ⟪422 라 등록이 안 된다⟫ — 그 회는 위
    //   `halfSellEntryNote` 가 말하므로 여기서는 `null`(0픽셀)이다. 새 수 0개.
    halfSellEnabled &&
      !autoHoldEnabled &&
      Number.isFinite(Number(halfSellPct)) &&
      Number(halfSellPct) >= HALF_SELL_MIN_PCT &&
      Number(halfSellPct) <= HALF_SELL_MAX_PCT
      ? Number(halfSellPct)
      : null,
    // ★차수 물타기가 실제로 도는 회는 침묵한다★ 형제 둘이 쓰는 그 식이다(보유가 늘면
    //   절반도 커져 「거부된다」 고 적을 수 없다 · 하락폭 0 이면 엔진이 2차를 평가조차 않는다).
    dcaEnabled && Math.max(1, Math.min(10, Number(dcaMaxTiers) || 1)) > 1 && (Number(dcaDropPct) || 0) > 0,
  );

  /* ★분할매수 ⟪횟수 × 간격⟫ 이 그 날 접수 창보다 길면 ⟪하루에 다 안 나간다⟫★
     (2026-10-16 · 조각 `ᵈʳᵛ-ˢᵖˡᵇᵘʸˢᵉˢˢ ㊁⒜` — PC 는 `6162debd3` 가 닫았고 여기가 폰 몫이다)
     랜딩은 그 셈을 가입 전부터 적는데(`finqai.php:8210`) 폰 등록 폼은 0곳이었다 —
     서버 `Field` 상한(간격 ≤3600초 · 횟수 ≤20) 안에서 ★19시간짜리 설정이 422 없이
     등록된다★. 그 동안 전략은 `entering` 에 머물러 ⟪익절·손절이 평가조차 안 된다⟫
     (`engine:4694` 가 언제나 `return`).
     ★막지 않는다★ 서버가 거절하는 값이 아니라 ⟪적어 둔 대로 안 도는⟫ 값이다.
     ★접수 창은 서버가 이미 준 그 날 표를 쓴다★ `venueRows`(`GET /api/venues` — 이 폼이
     종전부터 치던 그 한 번) · ★새 조회 0회★ · 손으로 적은 시각 0글자. */
  const splitBuySessionNote = scheduledSplitBuySessionNote(
    assetClass,
    venue,
    venueRows,
    // ★등록이 싣는 그 수·그 초로 센다★ 아래 payload 의 두 칸과 ⟪같은 식⟫ 이다.
    splitEnabled ? Math.max(1, Math.min(20, Number(splitBuyCount) || 1)) : 1,
    splitEnabled ? Math.max(1, Number(splitBuyInterval) || 30) : 30,
  );

  // ★손절을 걸었다고 믿는데 엔진이 그 조건을 아예 안 보는 것★ 실엔진은
  // `change_pct >= (take_profit_pct or 999)` · `change_pct <= -abs(stop_loss_pct or 999)`
  // 라(`scheduled_strategy_engine.py:536,545`) 값이 **0 이면 그 조건이 영원히
  // 안 걸린다.** 이 폼은 두 칸을 `Number(tpPct)`·`Number(slPct)` 로 그대로 보내고
  // (`Number('') === 0`), 아래 `onSubmit` 의 검사에도 두 칸이 없으며, 백엔드에도
  // `ge` 제약이 없어 422 조차 안 났다 — 칸을 지우면 **손절 없는 포지션이 등록되고
  // 폰의 어느 화면에도 그 말이 없었다.**
  // 보유선을 켜면 엔진이 손절선 대신 그 선으로 끊으므로(`:541-546`) 그 값을 함께
  // 넘긴다 — 그때 손절 0 은 결함이 아니라 안 쓰는 칸이다.
  // 판정·문구는 데스크톱 등록 폼과 같은 게이트다(`exitGate.ts`).
  // 자동보유선을 켠 채 등록하면 엔진이 그 가지 끝에서 `return` 으로 정규 매도 로직을
  // 통째로 건너뛴다(`scheduled_strategy_engine.py:4820`) — 목표 쪽 두 마디는 그 전략에
  // 거짓이 되므로 같은 칸을 넘겨 ⟪목표⟫ 만 침묵시킨다(손절은 그 가지 안의 급락
  // 안전장치가 같은 값을 쓰므로 그대로 말한다). 아래 미리보기 고지는 그대로 둔다 —
  // 미리보기 엔진은 자동보유선을 모델링하지 않아 그 불일치는 여전히 참이다.
  const exitNotes = exitGateNotes({
    takeProfitPct: tpPct,
    stopLossPct: slPct,
    holdLinePct: holdLineEnabled ? holdLinePct : null,
    autoHoldEnabled,
  });

  // ★켰다고 믿는 트레일링이 한 번도 안 도는 것★ 엔진은 발동·거리가 **모두 0 이 아닐
  // 때만** 트레일링을 평가한다(`scheduled_strategy_engine.py:549`). 이 폼은 스위치를
  // 켠 채 칸을 비우거나 0 을 넣어도 그대로 보냈고(`Number('') === 0`), 백엔드에도
  // `ge` 제약이 없어 422 조차 안 났다. 음수는 꺼지는 게 아니라 거꾸로 돈다.
  // 판정·문구는 데스크톱 등록 폼과 같은 게이트다(`trailingGate.ts`).
  const trailGateNote = trailingGateNote({
    enabled: useTrailing,
    armPct: trailArm,
    distancePct: trailDist,
  });

  /* ★화면에 들어올 때마다 1 오른다★ 아래 동의 문구·조건식 목록 둘 다 이걸 본다.
     (선언이 여기 있는 이유 — 동의 문구 효과가 이 화면에서 가장 먼저 돈다.) */
  const focusEpoch = useFocusEpoch();

  /*
    동의 문구 로드 — ★한 번 실패하면 영영 못 읽던 것을 갈랐다★
    (2026-09-10 · BACKLOG ㋐-3′ᵃ¹ᵖ¹ˢ¹ᵈ²¹¹¹ᵃ)

    옛 코드는 `[]` 로 마운트 1회만 읽고, 실패하면 사유를 `consentText` 에 넣었다.
    이 엔드포인트는 인증도 파라미터도 없는 **서버 상수 반환**이라 실패는 망 장애나
    백엔드 콜드스타트뿐인데 — 즉 잠깐 뒤면 읽히는데 — expo-router 는 화면을
    언마운트하지 않으므로 **나갔다 돌아와도 그 한 줄 그대로였다.** 그러고도 체크박스는
    문구를 한 번도 안 봐서, 고객은 **한 글자도 못 본 문서에 서명**할 수 있었고 그
    기록이 감사 추적에 영속됐다(`scheduled_strategy.py:1056`).

    ★폴링이 아니다★ 성공하면 그 뒤로는 다시 안 읽는다(맨 윗줄에서 되돌아간다).
    다시 읽는 것은 **아직 못 읽었을 때 화면에 들어오거나, [다시 읽기] 를 누를 때**뿐이다.
  */
  /* ★환경설정의 「종목당 매수금액 제한」 을 ⟪등록 폼⟫ 도 읽는다 — ★새 서버 조회 0회★★
     (2026-10-16 · 조각 `ᵈʳᵛ-ᵈᶜᵃᶜᵃᵖᶠʳᵐ` · 형제 조각 `ᵈʳᵛ-ᵈᶜᵃᶜᵃᵖᵖʰⁿ` 의 남은 조각 ㊁)
     그 값은 「시스템」 탭이 **기기에** 적어 둔 것이고(`store/settings` ·
     AsyncStorage `alpha_system_settings_v1`), 서버 동기화는 그 탭이 이미 한다
     (`lib/settingsSync` ← `maxBuyPerStock`). 여기서는 적힌 것을 한 번 읽을 뿐이라
     ★네트워크를 치지 않는다★ — 목록 카드(`app/(tabs)/scheduled.tsx:643`)가 쓰는
     그 한 벌을 같은 꼴로 부른다.
     ★못 읽은 회를 ⟪무제한⟫ 으로 떨어뜨리지 않는다(§178)★ 안드로이드 AsyncStorage
     는 읽기가 거절되는 갈래가 실제로 있다(`loadSystemSettingsResult` 머리말 ⑰).
     기본값 `''` 로 떨어지면 상한을 적어 둔 고객에게 ⟪넘지 않는다⟫ 고 말하는 셈이라
     `readFailed` 를 따로 들고 그 회에는 침묵한다. */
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

  useEffect(() => {
    if (consentText !== null) return; // 이미 읽었다 — 서버 상수라 바뀌지 않는다
    let alive = true;
    api.getScheduledConsentText()
      .then((r) => {
        if (!alive) return;
        // 못 받은 것을 '빈 문구' 로 단정하지 않는다 — 서버가 준 그대로 넣는다(§178).
        setConsentText(r.data?.text ?? '');
        setConsentError(null);
      })
      .catch((e: any) => {
        if (!alive) return;
        setConsentError(scheduledConsentFailNote(e));
      });
    return () => { alive = false; };
  }, [consentText, consentRetry, focusEpoch]);

  /* 동의 칸이 그릴 것·받아도 되는지. ★화면에 판정을 두지 않는다★ */
  const consentView = scheduledConsentView({ text: consentText, loadError: consentError });

  // 신호·조건검색 → 예약 매매 변환 — params 로 들어온 프리셋 적용
  useEffect(() => {
    if (params.preset_symbol) {
      setSymbol(String(params.preset_symbol));
      setEntryType('price_below');
    }
    if (params.preset_symbol_name) {
      setSymbolName(String(params.preset_symbol_name));
    }
    if (params.preset_entry_price) {
      setEntryValue(String(params.preset_entry_price));
    }
    if (params.preset_stop_loss_pct) {
      setSlPct(String(params.preset_stop_loss_pct));
    }
    if (params.preset_take_profit_pct) {
      setTpPct(String(params.preset_take_profit_pct));
    }
  }, [
    params.preset_symbol, params.preset_symbol_name, params.preset_entry_price,
    params.preset_stop_loss_pct, params.preset_take_profit_pct,
  ]);

  /*
    전략마켓 «내 것으로 복제» → 이 폼으로 들어온 설정 payload 적용.

    ★한 번만 적용한다★ 고객이 값을 고친 뒤 화면이 다시 그려져도 되돌리지 않는다.
    ★등록하지 않는다★ 값만 넣고, 등록은 고객이 [등록]을 눌러 사전동의 경로로 간다
    (PC `StrategyForm.tsx:272~330` 과 같은 판단이다).
    ★못 옮긴 칸은 «옮겼다» 고 하지 않는다(§178)★ `marketplaceFormPrefill` 이 이유까지
    돌려주고 그대로 띄운다.
  */
  const prefillDoneRef = useRef(false);
  /* 복제해 온 payload 를 들고 있는다 — **1회 투입금만은 여기서 못 정한다.**
     그 칸의 단위는 고른 계좌가 정하는데(아래 단위 효과), 마켓 복제는 계좌 목록이
     도착한 뒤에야 자산군이 맞춰진다(`preset_asset_class` 효과). 마운트 1회로
     판정하면 그때 단위는 아직 기본값 'krw' 라 반대로 결론난다. */
  const sizePayloadRef = useRef<MarketplaceStrategyPayload | null>(null);
  /* 고객이 그 칸을 직접 고쳤는가. 고쳤으면 두 번 다시 안 건드린다. */
  const sizeTouchedRef = useRef(false);
  /* 지금 칸에 있는 값이 **우리가 넣은 것**인가. 계좌를 바꿔 단위가 갈라지면
     되돌려야 한다 — 안 그러면 「안 넣었습니다」라고 말하면서 값은 그대로 앉아 있다. */
  const sizeAppliedRef = useRef(false);
  useEffect(() => {
    if (prefillDoneRef.current) return;
    const payload = parseMarketplacePrefill(params.preset_strategy);
    if (!payload) return;
    prefillDoneRef.current = true;
    sizePayloadRef.current = payload;
    const { fields, skipped } = marketplaceFormPrefill(payload);
    if (fields.symbol !== undefined) setSymbol(fields.symbol);
    if (fields.symbolName !== undefined) setSymbolName(fields.symbolName);
    if (fields.entryType !== undefined) setEntryType(fields.entryType);
    if (fields.entryValue !== undefined) setEntryValue(fields.entryValue);
    if (fields.tpPct !== undefined) setTpPct(fields.tpPct);
    if (fields.slPct !== undefined) setSlPct(fields.slPct);
    if (fields.useTrailing !== undefined) setUseTrailing(fields.useTrailing);
    if (fields.trailArm !== undefined) setTrailArm(fields.trailArm);
    if (fields.trailDist !== undefined) setTrailDist(fields.trailDist);
    if (fields.marketExit !== undefined) setMarketExit(fields.marketExit);
    if (fields.dcaEnabled !== undefined) setDcaEnabled(fields.dcaEnabled);
    if (fields.dcaMaxTiers !== undefined) setDcaMaxTiers(fields.dcaMaxTiers);
    if (fields.dcaDropPct !== undefined) setDcaDropPct(fields.dcaDropPct);
    if (fields.dcaMultiplier !== undefined) setDcaMultiplier(fields.dcaMultiplier);
    if (fields.halfSellEnabled !== undefined) setHalfSellEnabled(fields.halfSellEnabled);
    if (fields.halfSellPct !== undefined) setHalfSellPct(fields.halfSellPct);
    if (fields.recursive !== undefined) setRecursive(fields.recursive);
    if (fields.recursiveMax !== undefined) setRecursiveMax(fields.recursiveMax);
    if (fields.holdLineEnabled !== undefined) setHoldLineEnabled(fields.holdLineEnabled);
    if (fields.holdLinePct !== undefined) setHoldLinePct(fields.holdLinePct);
    if (fields.autoHoldEnabled !== undefined) setAutoHoldEnabled(fields.autoHoldEnabled);
    if (fields.autoHoldFirst !== undefined) setAutoHoldFirst(fields.autoHoldFirst);
    if (fields.autoHoldStep !== undefined) setAutoHoldStep(fields.autoHoldStep);
    if (fields.autoHoldScale !== undefined) setAutoHoldScale(fields.autoHoldScale);
    if (fields.splitEnabled !== undefined) setSplitEnabled(fields.splitEnabled);
    if (fields.splitBuyCount !== undefined) setSplitBuyCount(fields.splitBuyCount);
    if (fields.splitBuyInterval !== undefined) setSplitBuyInterval(fields.splitBuyInterval);
    if (fields.splitSellCount !== undefined) setSplitSellCount(fields.splitSellCount);
    if (fields.splitSellInterval !== undefined) setSplitSellInterval(fields.splitSellInterval);
    if (fields.sellAtClose !== undefined) setSellAtClose(fields.sellAtClose);
    if (fields.buyAtClose !== undefined) setBuyAtClose(fields.buyAtClose);
    if (fields.closeTime !== undefined) setCloseTime(fields.closeTime);
    Alert.alert('마켓 설정을 폼에 넣었습니다', marketplacePrefillAppliedText(skipped));
  }, [params.preset_strategy]);

  /*
    ★자산군이 지정돼 들어오면 그 자산군 인스턴스를 고른다★
    조건검색 결과는 국내주식(005930) 또는 원화마켓 코인(KRW-BTC)이다. 그런데
    이 화면의 asset_class 는 **고른 인스턴스**가 정한다 — 활성 인스턴스가
    코인인데 국내주식 종목을 들고 오면 코인 자산군으로 등록돼 조용히 틀린다.
    그래서 넘어온 자산군과 다른 인스턴스가 골라져 있으면 맞는 것으로 바꾼다
    (실행중인 것 우선). 맞는 인스턴스가 하나도 없으면 **아무것도 고르지 않는다** —
    틀린 인스턴스를 골라 두면 고객이 그대로 등록한다. 목록에서 직접 고를 수 있고,
    보내는 쪽(조건검색)이 미리 없다고 알린다.
  */
  useEffect(() => {
    const want = params.preset_asset_class;
    if (!want || instances.length === 0) return;
    const cur = instances.find((i) => i.id === instanceId);
    if (cur && cur.asset_class === want) return;
    // ★고르는 규칙은 `pickInstanceForAsset` 한 벌이다★ 전략마켓 상세가 복제 결과를
    // 미리 말할 때 같은 규칙을 봐야 한다 — 두 벌이면 화면과 폼이 다른 말을 한다.
    const match = pickInstanceForAsset(instances, want);
    if (!match) return;
    setInstanceId(match.id);
  }, [params.preset_asset_class, instances, instanceId]);

  /* 내 등급의 종목당 주문 한도를 한 번 받아 둔다(조각 `ᵈʳᵛ-ˢᵗʳᵒʳᵈˡⁱᵐ` ㊂).
     ★실패해도 등록을 막지 않고, 실패를 「한도 없음」으로 바꿔 적지도 않는다★
     못 읽은 회에는 한 글자도 안 그린다 — 한도 줄이 0픽셀인 것이 종전 화면이다. */
  useEffect(() => {
    let alive = true;
    api.getMyLicense()
      .then((r) => {
        if (!alive) return;
        const lim = r.data?.limits?.order_limits;
        setPerStockLimit(lim?.per_stock ?? null);
        // ★같은 응답에서 함께 읽는다★ 새 요청 0건 — 두 줄이 서로 다른 회차의
        //   한도로 셈하면 한 화면이 제 안에서 어긋난다.
        setDailyLimit(lim?.daily ?? null);
        setUsedTodayKrw(lim?.used_today ?? null);
      })
      .catch(() => {
        if (!alive) return;
        setPerStockLimit(null);
        // ★실패를 0 으로 바꿔 적지 않는다★ 앞선 값이 남지 않게 되돌린다.
        setDailyLimit(null);
        setUsedTodayKrw(null);
      });
    return () => { alive = false; };
  }, []);

  /* ★이 전략이 붙는 ⟪그 계좌⟫ 의 매수가능 금액을 한 번 묻는다(조각 `ᵈʳᵛ-ˢᵗʳᶜᵃˢʰᵖʰⁿ`)★
     ★국내주식 계좌를 고른 동안에만★ 두드린다 — 이 라우트의 현금은 국내주식 broker 의
     원화이고, 코인 계좌는 서버가 `use_crypto_balance` 사유로 금액을 안 준다.
     ★계좌를 바꾸면 다시 묻는다★ `instanceId` 가 키다. 그래야 ⟪앞 계좌의 돈⟫ 으로
     이 계좌 전략을 판정하는 일이 없다 — PC 짝이 계좌번호를 맞춰 보는 그 일을,
     이 라우트는 ⟪인스턴스 단위⟫ 라 조회 자체가 대신한다.
     ★실패해도 등록을 막지 않고, 실패를 「돈이 없다」로 바꿔 적지도 않는다★
     사유는 손에 쥐고(`cashError`) 판정은 `strategyCashNote` 가 침묵으로 받는다. */
  useEffect(() => {
    if (instanceId == null || selected?.asset_class !== 'stock') {
      // ★앞 계좌의 수를 남겨 두지 않는다★ 남으면 다른 계좌 전략에 그 돈을 갖다 댄다.
      setCashRaw(null);
      setCashLoaded(false);
      setCashError(null);
      setCashLoading(false);
      return;
    }
    let alive = true;
    setCashLoading(true);
    setCashError(null);
    api.getInstanceStockBalance(instanceId)
      .then((res) => {
        if (!alive) return;
        setCashRaw(res.data);
        setCashLoaded(true);
      })
      .catch((e) => {
        if (!alive) return;
        setCashRaw(null);
        setCashLoaded(false);
        setCashError(e);
      })
      .finally(() => {
        if (!alive) return;
        setCashLoading(false);
      });
    return () => { alive = false; };
  }, [instanceId, selected?.asset_class]);

  /* 넥스트레이드 회원 목록을 한 번만 받아 둔다 — 국내주식 계좌를 고른 동안에만.
     ★실패해도 등록을 막지는 않는다★ 이 화면의 본 일(등록)을 막을 이유가 없다.
     다만 **실패했다는 사실은 버리지 않는다** — 종전에는 조용히 `null` 로 둬서
     「아직 오는 중」과 구별할 수 없었고, 재시도가 없으니 그 침묵이 화면이 닫힐 때까지
     이어졌다. 회원인지 아닌지를 「없다」로 바꿔 적지는 않는다(§178). */
  useEffect(() => {
    if (assetClass !== 'stock' || nxtMembers !== null) return;
    let alive = true;
    api.getVenues()
      .then((r) => {
        if (!alive) return;
        setNxtMembers(r.data.nxt_member_brokers ?? []);
        /* 같은 응답의 `venues[]` 도 함께 쥔다 — 배열이 아닌 응답(구버전 서버)에는
           손대지 않아 `null`(아직 모른다)로 남는다(§178). */
        if (Array.isArray(r.data.venues)) setVenueRows(r.data.venues);
        setNxtMembersFailed(false);
      })
      .catch(() => { if (alive) setNxtMembersFailed(true); });
    return () => { alive = false; };
  }, [assetClass, nxtMembers]);

  /*
    인스턴스 자산군에 따라 사이즈 단위 자동 변경.

    ★호가통화를 따른다★ 예전에는 `stock ? krw : usdt` 이분법이라 **원화마켓
    코인(KRW-BTC)이 'usdt' 로 잡혔다.** 엔진이 금액을 환산 없이 같게 다뤄
    숫자는 맞았지만 화면이 틀린 통화를 말했다.
    백엔드는 us_stock·spot·futures 에만 krw 를 거부한다.
  */
  useEffect(() => {
    setEntrySizeType(sizeTypeForAsset(assetClass));
  }, [assetClass]);

  /*
    ★폼을 «그 계좌로 처음 열었을 때» 미리 채우는 사이즈도 자산군에 맞춘다 (2026-10-02)★

    바로 위 효과는 **단위 라벨만** 자산군에 맞췄고, 숫자는 `DEFAULT_ENTRY_SIZE`
    (`'100000'`) 하나로 고정이었다. 앞 회차(`e1040e81f`)가 고친 것은 계좌를 **바꾸는**
    회다 — 해외주식·글로벌·국내 파생 계좌로 폼을 **처음 여는** 회는 «바뀐 것» 이 아니라
    그 판정에 0번 걸렸고, ★아무것도 안 친 고객★ 이 그대로 [등록] 을 누르면 ::
      · 해외주식 「USD($)」 × `100000` ⇒ ★$100,000(≈1.4억원)★
      · 글로벌 현물·선물 「USDT」 × `100000` ⇒ ★100,000 USDT★
      · 국내 선물·옵션 「계약」 × `100000` ⇒ ★100,000계약★
    가 됐다. 폼의 ‹진입 사이즈› placeholder 는 같은 자리에서 이미 「예: 1」·「예: 50」
    을 권하고 있어 ★예시와 프리필이 서로 어긋나 있었다★ — 프리필을 예시 쪽으로 맞춘다
    (`scheduledFormSizeValue` · 데스크톱 같은 폼과 같은 세 값).

    ★«처음» 한 회에만 쓴다★ 두 번째부터는 계좌가 «바뀐» 것이고, 그 회를 보는 한 벌은
    아래 `phoneScheduledAssetSwitchPlan` 이다 — 그쪽은 뜻이 달라진 칸을 **비우고 왜
    비웠는지 말한다.** 여기서 새 기본값을 덮어쓰면 「비웠습니다, 다시 입력해 주세요」가
    거짓이 된다(§178).
    ★계좌를 못 읽은 회에는 한 글자도 안 바꾼다★ `assetClass` 상수는 못 읽었을 때
    'stock' 으로 떨어지는 기본값이라 그것으로 판정하면 원화를 단정하게 된다 —
    `noOrderNotice`·switch 효과와 같은 이유로 «고른 계좌의 원값» 을 본다.
    ★고객이 손댄 값·마켓이 넣은 값은 안 건드린다★ `sizeTouchedRef`·`sizeAppliedRef`.
  */
  const sizeDefaultAcRef = useRef<string | null>(null);
  useEffect(() => {
    const raw = (selected?.asset_class ?? '').trim().toLowerCase();
    if (!raw) return;
    if (sizeDefaultAcRef.current !== null) return;
    sizeDefaultAcRef.current = raw;
    if (sizeTouchedRef.current || sizeAppliedRef.current) return;
    setEntrySizeValue(scheduledFormSizeValue(raw));
  }, [selected?.asset_class]);

  /*
    ★마켓에서 복제한 «1회 투입금» — 단위가 정해진 뒤에, 단위가 바뀔 때마다 판정한다★

    폰은 여태 이 칸을 **아예 안 옮겼다**(`marketplacePrefill.ts` 가 「통화가 계좌
    따라 바뀌므로 직접 넣어주세요」로 물러났다). 맞는 걱정이지만 — 같은 숫자가 다른
    통화로 읽히면 수천 배다 — 원화 계좌로 원화 전략을 복제한 고객까지 그 칸을 손으로
    옮겨 적어야 했다. PC 는 직전에 `marketplaceSizePrefill` 로 고쳤다.

    ★마운트 1회가 아니라 여기 두는 이유★ 위 프리필은 마운트 때 한 번 도는데,
    그때 `entrySizeType` 은 아직 기본값 'krw' 다. 인스턴스는 `preset_asset_class`
    효과가 목록이 온 **뒤에** 바꾸고, 단위는 바로 위 효과가 그 자산군을 보고 정한다.
    이 효과를 단위에 걸어 두면 그 순서를 잴 필요가 없다 — 정해질 때마다 다시 판정하고,
    고객이 계좌 버튼을 눌러 바꿔도 같이 따라온다.
    ★고객이 고친 값은 되돌리지 않는다★ `sizeTouchedRef`.
  */
  useEffect(() => {
    const payload = sizePayloadRef.current;
    if (!payload || sizeTouchedRef.current) return;
    const { value, note } = marketplaceSizePrefill({
      templateSizeType: payload.entry_size_type,
      templateAssetClass: payload.asset_class,
      templateSizeValue: payload.entry_size_value,
      formSizeType: entrySizeType,
      formAssetClass: assetClass,
    });
    if (value !== null) {
      setEntrySizeValue(value);
      sizeAppliedRef.current = true;
    } else if (sizeAppliedRef.current) {
      // 아까는 단위가 같아 넣었는데 계좌를 바꿔 갈라졌다 — 넣은 값을 되돌린다.
      setEntrySizeValue(DEFAULT_ENTRY_SIZE);
      sizeAppliedRef.current = false;
    }
    setSizePrefillNote(note ?? '');
  }, [entrySizeType, assetClass]);

  /*
    ★계좌를 바꾸면 «뜻이 달라진 돈 칸» 도 비운다 (2026-10-02)★

    종전에는 자산군이 바뀔 때 도는 것이 위 두 벌뿐이라 ‹진입 가격›·‹진입 사이즈›의
    **숫자는 그대로 남고 옆 단위만 바뀌었다.** 국내주식 계좌에서 적어 둔 `70000` 을
    들고 해외주식 계좌로 옮기면 AAPL($185)은 언제나 그 아래라 「가격이하」가 **즉시
    참**이 되고, 폼이 미리 채운 `100000`(`DEFAULT_ENTRY_SIZE`)은 `$100,000`(≈1.4억원)
    ·`100,000계약` 이 된다 — ★아무것도 안 친 고객★ 에게도 일어났다.
    무엇을 비울지·무슨 말을 할지는 순수함수가 정한다(`lib/phoneScheduledAssetSwitch` —
    PC 의 `alpha-desktop/src/lib/scheduledAssetSwitch` 와 같은 근거·같은 문장).

    ★판정은 «고른 계좌의 원값»으로 한다★ 위 `assetClass` 는 union 으로 좁혀 캐스팅한
    값이라 `kr_futures`·`kr_options` 를 표현하지 않는다 — `noOrderNotice` 와 같은 이유로
    원값을 본다. 그러지 않으면 국내 선물 계좌가 「국내주식」으로 읽혀 「계약」 칸을 못 센다.

    ★첫 렌더에는 아무것도 비우지 않는다★ `prevAcRef` 가 없으면 «바뀐 것» 이 아니다 —
    폼을 처음 그리면서 프리필·마켓 복제 값을 날려 버리지 않게 한다.
    ★마켓 복제가 방금 이 계좌에 맞게 넣은 값은 비우지 않는다★ 위 효과가 같은 패스에서
    `sizeAppliedRef` 를 올렸다면 그 숫자는 **새 계좌의 단위로 판정된 값**이다.
  */
  const prevAcRef = useRef<string | null>(null);
  const [switchNotice, setSwitchNotice] = useState<string | null>(null);
  useEffect(() => {
    const raw = (selected?.asset_class ?? '').trim().toLowerCase();
    const prev = prevAcRef.current;
    prevAcRef.current = raw;
    if (prev === null || prev === raw) return;
    const plan = phoneScheduledAssetSwitchPlan(prev, raw, entryType, {
      entryValue,
      // 마켓 복제가 이 계좌에 맞게 방금 채운 칸은 «그대로 남은 값» 이 아니다.
      entrySize: sizeAppliedRef.current ? '' : entrySizeValue,
    });
    if (plan.clearEntryValue) setEntryValue('');
    if (plan.clearEntrySize) {
      setEntrySizeValue('');
      /* 사이즈를 비웠으면 마켓 복제 사유도 함께 내린다 — 그 문장은 «비우기 전» 숫자에
         대한 설명이라 그대로 두면 지금 빈 칸을 설명하는 척하게 된다(§178). */
      setSizePrefillNote('');
    }
    // 비울 것이 0개인 회에는 `null` 이라 종전 안내도 함께 사라진다.
    setSwitchNotice(plan.notice);
    // ★계좌가 바뀐 회에만 돈다★ 폼 값들을 의존성에 넣으면 고객이 타자하는 동안 매
    //   글자마다 돌아 제 값을 지운다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.asset_class]);

  /*
    종목을 입력하는 동안 대조한다 — 등록이 거절할 것을 [등록] 누르기 전에 알린다.

    ★[미리보기]와 다른 점★ `007ac0dd` 이후 미리보기도 같은 두 대조를 하지만,
    미리보기는 (1) 고객이 버튼을 눌러야 하고 (2) 가격조건·시장가에서만 된다.
    이 화면의 기본 진입조건에는 RSI·MACD·MA·볼린저가 있어 그쪽으로는 종목이
    멀쩡해도 '미리보기 미지원' 만 보고 만다. 대조는 진입조건과 무관하다.

    셀룰러 회선을 아낀다 — 0.6초 멈춘 뒤에 한 번만 묻고, 두 글자 미만이면 묻지
    않는다. 인스턴스를 아직 안 골랐으면 **묻지 않는다**: 그때 assetClass 는
    'stock' 기본값이라 'AAPL' 을 국내주식으로 대조해 **틀린 사유**를 낸다.
  */
  // ★deps 는 `selected` 객체가 아니라 id 다★ `instances.find()` 는 렌더마다 새 참조를
  // 낼 수 있어, 객체를 의존성에 넣으면 타이머가 매 렌더 초기화되어 영원히 안 묻는다.
  const selectedId = selected?.id ?? null;
  useEffect(() => {
    const raw = symbol.trim();
    if (!selectedId || raw.length < 2) {
      setSymCheck(null);
      setSymCheckFail(null);
      setSymChecking(false);
      return;
    }
    let alive = true;
    setSymChecking(true);
    const t = setTimeout(async () => {
      try {
        const r = await api.checkScheduledSymbol(assetClass, raw);
        if (alive) { setSymCheck(r.data); setSymCheckFail(null); }
      } catch (e) {
        // 대조 조회 자체가 실패(오프라인 등) — **아무것도 단정하지 않는다.**
        // 통과했다고 말하면 거짓이고, 막으면 서버 장애가 곧 등록 장애가 된다.
        // ★다만 아무 말도 안 하면 '안 물어본 것' 과 같은 화면이 된다★ 모른다는
        // 사실과 받은 사유는 남긴다 — 버리지 않는다(§178).
        if (alive) { setSymCheck(null); setSymCheckFail(scheduledSymbolCheckFailNote(e)); }
      } finally {
        if (alive) setSymChecking(false);
      }
    }, 600);
    return () => { alive = false; clearTimeout(t); };
  }, [symbol, assetClass, selectedId]);

  /* 조건검색식 진입을 **고른 뒤에만** 목록을 읽는다 — 안 고르면 호출 0회.
     (저사양 폰에서 등록 화면을 열기만 해도 조건식을 긁지 않는다.)
     ★「한 번만」이 아니라 「들어올 때마다 한 번」이다 (2026-09-10 ·
       BACKLOG ㋐-3′ᵃ¹ᵖ¹ˢ¹ᵈ²¹¹¹)★ 아래 [조건검색 열기] 는 이 화면을 **깔아 둔 채**
       조건검색을 얹는다(`router.push`). expo-router 는 밑에 깔린 화면을 언마운트하지
       않으므로, 옛 가드(`finqConds !== null`)면 고객이 시키는 대로 조건식을 만들고
       돌아와도 `[]` 그대로였다 — **제가 시킨 일을 하고 온 고객이 등록을 못 했다.**
       계좌 목록(`(tabs)/scheduled.tsx`)과 **같은 규약**이다. 폴링이 아니다. */
  // 마지막으로 읽은 epoch(`-1` = 아직 안 읽음). 값을 비우지 않으므로 깜빡이지 않는다.
  const [finqCondsEpoch, setFinqCondsEpoch] = useState(-1);
  useEffect(() => {
    if (entryType !== 'finq_condition') return;
    if (finqCondsEpoch === focusEpoch) return;
    setFinqCondsEpoch(focusEpoch);
    fetchConditions()
      .then((r) => { setFinqConds(r.data?.items || []); setFinqCondsError(''); })
      .catch((e: any) => {
        // 못 읽은 것을 '조건식이 없다' 로 단정하지 않는다 — 사유는 고객 말로 옮긴다(§178).
        setFinqConds([]);
        setFinqCondsError(finqConditionRequestFailNote(e));
      });
  }, [entryType, finqCondsEpoch, focusEpoch]);

  /* 화면에 띄울 고지 겸 등록 게이트 — 조건검색식 진입일 때만 말한다.
     ★서버 `_finq_condition_guard`·`_entry_value_guard` 와 같은 잣대다★
     갈라지면 고객은 다 채우고 [등록] 을 누른 뒤에야 400 을 본다. */
  /* ★로그인은 여기서 한 번만 읽는다★ 목록 조회도 판정도 서버가 로그인을 요구하므로
     (`condition_search.py:194~198`), 화면이 서버를 부르기 전에 먼저 물어본다.
     401 을 받으면 `client.ts` 가 토큰을 지우므로 만료된 뒤에도 곧바로 `false` 다. */
  const loggedIn = api.hasToken();
  const finqEntryNote =
    entryType === 'finq_condition'
      ? finqConditionEntryBlockNote({
          assetClass,
          conditionId: finqCondId,
          conditions: finqConds,
          loadError: finqCondsError || null,
        })
      : null;
  /* ★순서★ ① 자산군 미지원이 먼저다(로그인해도 안 되는 것이라 고칠 자리가 다르다)
     → ② 로그인 → ③ 나머지. 로그아웃이면 `finqCondsError` 가 `인증 만료` 라
     그대로 앞세우면 **한 번도 로그인한 적 없는 고객이 「만료」를 읽는다**(§178). */
  const finqBlockNote =
    entryType !== 'finq_condition'
      ? null
      : !finqConditionEntryAvailable(assetClass)
        ? finqEntryNote
        : !loggedIn
          ? FINQ_CONDITION_LOGIN_NOTE
          : finqEntryNote;

  /* ★막아 놓고 없는 곳을 가리키던 자리★ 위 고지가 "조건검색 탭에서 만들어 오라" 고
     했는데 **이 앱에 조건검색 탭은 없다**(탭 다섯: 홈·시스템·계좌·정보·마켓). 조건검색은
     정보 탭 안에 묻힌 화면이라(`(tabs)/info.tsx:380`) 고객이 스스로 찾아내야 했다.
     막힌 이유가 «조건식이 0건» 일 때만 갈 칸을 준다 — 판정은 `finqConditionBuilderCta`. */
  const showCondBuilderCta = finqConditionBuilderCta({
    assetClass,
    loggedIn,
    conditions: finqConds,
    loadError: finqCondsError || null,
  });

  /* [지금 확인] 도 PC(`bea93d9b7`·`ba7876ba2`·`186281771`)와 같은 병을 앓고 있었다 —
     `disabled={finqSymChecking}` 뿐이라 로그아웃에서도 눌렸다. 판정은 [등록] 쪽이
     아니라 [미리보기] 쪽이다(스캔은 읽기 전용이라 계좌를 안 본다 — 로그인만).
     사유는 바로 위 상자(`finqBlockNote`)가 이미 말하므로 버튼 위에서는 침묵한다. */
  const finqCheckGate = finqConditionCheckGate({
    loggedIn,
    checking: finqSymChecking,
    loginNoteShown: !!finqBlockNote,
  });

  /* ★판정은 그 순간의 것이다★ 종목·조건식·자산군 중 하나라도 바뀌면 직전 판정은
     다른 조합의 답이다. 그대로 두면 바뀐 조합의 답인 척하게 된다(§178) — 지운다. */
  useEffect(() => {
    setFinqSymVerdict(null);
    setFinqSymError('');
  }, [symbol, finqCondId, assetClass, entryType]);

  /* [지금 확인] — 등록할 **그 종목 하나**로 조건식을 지금 판정한다.
     ★엔진과 같은 길이다★ `symbols` 로 한 종목만 보내면 서버는
     `get_symbol_candles` → `evaluate_symbol` 을 탄다 — 엔진 `_finq_condition_met`
     이 장중에 하는 것과 같은 평가다. 그래서 '지금 엔진이 보면 이렇다' 로 믿을 수 있다.
     ★버튼을 눌렀을 때만 1회 돈다★ 종목을 칠 때마다 쏘지 않는다(셀룰러·저사양 폰). */
  const onCheckFinqSymbol = async () => {
    const block = finqConditionSymbolCheckBlock({ symbol, entryBlockNote: finqBlockNote, loggedIn });
    if (block) {
      Alert.alert('확인할 수 없습니다', block);
      return;
    }
    setFinqSymChecking(true);
    setFinqSymError('');
    setFinqSymVerdict(null);
    try {
      const { data } = await scanCondition({ condition_id: finqCondId }, undefined, [
        { code: symbol.trim(), name: symbolName.trim() || undefined },
      ]);
      setFinqSymVerdict(finqConditionSymbolVerdict(symbol, data));
    } catch (e: any) {
      // 조회 실패를 '조건이 안 맞는다' 로 옮기지 않는다 — 사유를 고객 말로 적는다(§178).
      setFinqSymError(finqConditionRequestFailNote(e));
    } finally {
      setFinqSymChecking(false);
    }
  };

  const onSubmit = async () => {
    if (!instanceId || !selected) {
      /* ★「없다」고 말하기 전에 한 번 더 읽는다(§178 · 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽ˢⁿ⁾)★
         목록이 0건인 것은 「계좌가 없다」가 아니라 「못 읽었다」일 수 있다. 못 읽은
         회에 [계좌 추가하기] 를 내면 이미 걸어 둔 계좌를 **또 만들게 한다** —
         조건검색 화면의 [예약 매매 등록] 에 났던 그 거짓과 같은 부류다. */
      let known = accountsKnown;
      let why: string | null = instancesError;
      let total = instances.length;
      let live = liveInstances.length;
      if (total === 0 && !known) {
        const re = await rereadInstances();
        known = re.error === null;
        why = re.error;
        total = re.instances.length;
        live = re.instances.filter((i) => !isDeadInstance(i)).length;
      }
      /* 판정은 한 벌이다(`instancePickState`) — 칸 안의 빈 문구와 이 알림이 갈리지 않는다. */
      const pick = instancePickState({ total, live, picked: false, accountsKnown: known });
      if (pick === 'unread') {
        const u = instancesUnreadAlert(why);
        Alert.alert(u.title, u.body, [
          /* ★[계좌 추가하기] 를 내지 않는다★ 이 회에 추가하면 계좌가 두 개가 된다.
             보낼 곳은 목록 화면이다 — 거기가 사유와 다시 읽기를 준다. */
          { text: u.confirmLabel, onPress: () => router.push(INSTANCE_LIST_ROUTE as never) },
          { text: '닫기', style: 'cancel' },
        ]);
        return;
      }
      /* ★"고르세요" 가 거짓이 되는 경우가 있다★ 계좌는 있는데 전부 죽어 있으면
         고를 수 있는 것이 하나도 없다 — 그때 「고르세요」라고만 말하면 고객은
         목록을 뒤지다 만다(§178). 사유를 그대로 적는다. */
      if (pick === 'all-dead') {
        /* ★없는 탭(「인스턴스 탭」)을 가리키고 글자만 주던 자리★ (2026-09-23)
           탭줄에 그 이름이 0곳이라(`instances` 는 `href: null`) 고객은 시킨 대로
           훑어도 못 찾았고, 누를 곳도 없었다. 아래 `none` 갈래와 **같은 한 벌**로
           보낸다(`lib/noInstanceNotice`) — 문구도 보내는 곳도 여기서 짓지 않는다. */
        const d = allDeadInstanceAlert();
        Alert.alert(`${DEAD_INSTANCE_MARK} ${d.title}`, d.body, [
          { text: d.confirmLabel, onPress: () => router.push(INSTANCE_ADD_ROUTE as never) },
          { text: '닫기', style: 'cancel' },
        ]);
        return;
      }
      /* ★계좌가 «0개» 인 사람에게 「선택하세요」라고 하지 않는다★ (2026-09-16)
         바로 위 갈래는 「고르세요가 거짓이 되는 경우」를 이미 배려하는데, 정작
         **고를 것이 하나도 없는** 갈래에는 그 배려가 없었다. 갓 가입한 고객이
         종목·조건·사이즈·동의·서명까지 다 채우고 등록을 누른 끝에 듣는 말이
         「먼저 인스턴스를 선택하세요」였다 — 목록을 뒤질 것조차 없는데.
         무엇이 없고 어디로 가면 되는지 적고, 그리로 보낸다(`lib/noInstanceNotice`). */
      if (pick === 'none') {
        const n = noInstanceAlert();
        Alert.alert(n.title, n.body, [
          { text: n.confirmLabel, onPress: () => router.push(INSTANCE_ADD_ROUTE as never) },
          { text: '닫기', style: 'cancel' },
        ]);
        return;
      }
      Alert.alert('인스턴스 선택', '먼저 인스턴스를 선택하세요.');
      return;
    }
    /* ★마지막 문★ 위 목록이 이미 막지만, 고른 뒤에 계좌 목록이 갱신될 수 있다
       (`useInstances` 는 폴링한다). 주문을 만들기 직전에 한 번 더 본다. */
    const deadPick = deadInstanceNotice(selected);
    if (deadPick) {
      Alert.alert(`${deadPick.mark} 이 계좌로는 주문이 나가지 않습니다`, deadPick.text);
      return;
    }
    if (!symbol.trim()) {
      Alert.alert('종목 누락', '종목 코드를 입력하세요.');
      return;
    }
    /* ★서버가 낼 400·422 를 누르기 전에 같은 잣대로 낸다★ 종전 한 줄
       (`!entryValue || Number(entryValue) <= 0`)은 `'.'`·`'-'` 를 통과시켜
       `NaN` → JSON `null` → 서버 422 로 보냈고, 그 422 는 `entry_value` 가
       칸 이름표에 없어 ★「entry_value」 칸★ 이라는 영문을 고객에게 보여 줬다.
       ⟪RSI 300⟫·⟪장기 MA 3⟫ 도 [등록] 을 누른 뒤에야 서버 400 으로 돌아왔다.
       문구는 백엔드 `_entry_value_guard` 의 그 글자 그대로다(`src/lib/scheduledEntryValue.ts`). */
    const entryValErr = scheduledEntryValueError(
      entryType,
      entryValue,
      ENTRY_TYPES.find((e) => e.id === entryType)?.needsValue ?? false,
    );
    if (entryValErr) {
      // 빈칸·글자·0 은 ★종전 그 제목·그 문장 그대로★(0글자 바뀜) — 새 말을 만들지 않는다.
      if (entryValErr === SCHEDULED_ENTRY_VALUE_EMPTY) {
        Alert.alert('값 누락', '진입 조건 값을 입력하세요.');
      } else {
        Alert.alert('진입 조건 확인', entryValErr);
      }
      return;
    }
    /* ★화면이 말한 것과 막는 것이 갈리지 않게★ 위 조건 칸 아래에 선 그 줄과
       **같은 판정 한 번**을 쓴다 — 서버가 400 으로 거절할 조합이다
       (`src/lib/scheduledIndicatorEntryScope.ts` · 근거는 그 파일 머리주석). */
    if (indicatorBlockNote) {
      Alert.alert('진입 조건 확인', indicatorBlockNote);
      return;
    }
    /* 조건검색식 진입은 값 칸 대신 **조건식**을 본다. 서버가 낼 400 을 누르기 전에
       같은 잣대로 낸다 — 자산군 · 선택 여부 · 규칙 유무(`src/lib/finqConditionEntry.ts`). */
    if (finqBlockNote) {
      Alert.alert('조건검색식 확인', finqBlockNote);
      return;
    }
    /* ★등록은 되지만 영영 진입하지 않는 ‹사이즈›★ 를 누르기 전에 막는다 —
       PC 짝과 **같은 한 벌**이다(`src/lib/scheduledEntrySize.ts` · 근거는 그 파일).
       종전 한 줄(`!entrySizeValue || Number(...) <= 0`)은 `'.'`·`'-'` 를 통과시켜
       `NaN` → JSON `null` → 서버 422(파이단틱 영문)로 보냈고, ‹수량› `0.5주` 는
       서버 400 을 [등록] 누른 뒤에야 들려줬다.
       ★분할 매수를 켠 회는 엔진이 ⟪수량을 횟수로 나눈 뒤⟫ `int()` 로 내린다★
       (`engine:3625`) — 그래서 ★아래 payload 가 `split_buy_count` 로 보내는 그 수★ 를
       바로 아래 형제와 **같은 식**으로 넘긴다. 넘기지 않으면 ⟨국내 선물 ‹수량 1계약›
       × ‹분할 3회›⟩ 처럼 ★조각마다 0계약★ 인 전략이 서버 400 까지 가서야 거절된다 —
       이 칸은 국내 선물·옵션 계좌에서 ★고객이 한 글자도 안 쳐도 1 로 차 있고★
       (`scheduledFormSizeValue`) 분할 매수 기본값은 「3」 이다. */
    const sizeErr = scheduledEntrySizeError(
      entrySizeType,
      entrySizeValue,
      assetClass,
      splitEnabled ? Math.max(1, Math.min(20, Number(splitBuyCount) || 1)) : 1,
    );
    if (sizeErr) {
      // 빈칸·0 은 ★종전 그 제목·그 문장 그대로★(0글자 바뀜) — 새 말을 만들지 않는다.
      if (sizeErr === '사이즈 입력') Alert.alert('사이즈 누락', '진입 사이즈를 입력하세요.');
      else Alert.alert('사이즈 확인', sizeErr);
      return;
    }
    /* ★‹가격이상› × 금액 × 주식류 — 등록하는 순간 이미 0주가 증명되는 한 가지★
       (2026-10-03 · ᵈʳᵛ-ˢᶜʰˢᶻᶠˡᵒᵒʳ ㊅) 체결가는 진입 가격 이상이고 금액 수량은
       `금액/체결가` 이며 주식류·국내 파생은 `int()` 로 내려간다 — 사이즈가 진입
       가격보다 작으면 ★어떤 가격에 발화해도 주문 0건★ 인데 카드는 「감시중」 으로
       선다. PC 짝과 **같은 한 벌**이다(`src/lib/scheduledEntrySize.ts`).
       금액 단위 글자는 ★화면이 이미 칸 옆에 찍고 있는 그 글자★ 를 넘긴다.
       ★분할 매수를 켠 회는 엔진이 사이즈를 횟수로 나눈다★(2026-10-03 · ㊉) —
       그래서 ★아래 payload 가 `split_buy_count` 로 보내는 그 수★ 를 그대로 넘긴다
       (1~20 으로 다듬은 뒤의 값 · 토글이 꺼진 회는 1). 넘기지 않으면 ⟨원 200,000 ×
       가격이상 70,000 × 5회⟩ 처럼 ★조각마다 0주★ 인 전략이 「감시중」 으로 선다. */
    const zeroQtyErr = scheduledEntryAmountZeroQtyError(
      entrySizeType,
      entrySizeValue,
      entryType,
      entryValue,
      assetClass,
      sizeUnitText(entrySizeType, assetClass),
      splitEnabled ? Math.max(1, Math.min(20, Number(splitBuyCount) || 1)) : 1,
    );
    if (zeroQtyErr) {
      Alert.alert('사이즈 확인', zeroQtyErr);
      return;
    }
    if (!consentAccepted) {
      Alert.alert('법적 동의 필요', '동의 체크박스를 체크하세요.');
      return;
    }
    if (!signature || signature.trim().length < 2) {
      Alert.alert('서명 누락', '서명(이름)을 입력하세요.');
      return;
    }
    /* ★매도 조건 두 칸이 ⟪숫자가 아니면⟫ 여기서 막는다 — 화면에서 가장 위다★
       (2026-10-16) 이 폼은 `take_profit_pct: Number(tpPct)`·`stop_loss_pct: Number(slPct)`
       로 **입력칸을 그대로** 싣는데, 형제 칸들이 전부 가진 `|| 기본값` 이 ★0곳★ 이다
       (PC 는 `Math.abs(num(target)) || 2` 라 이 결함이 없다). `Number('.')` 은 NaN 이고
       `JSON.stringify` 가 그것을 `null` 로 실어 보내는데 백엔드의 두 칸은 `Optional` 이
       아니라서(`float = 2.0` · `float = 1.5`) ★등록 전체가 422★ 다.
       ★바로 위 ⚠️ 줄이 ⟪다른 말⟫ 을 하기 때문에 더 막아야 한다(§178)★
       `exitGate` 는 NaN 을 0 과 한 갈래로 묶어 「…등록돼도 자동으로 팔지 않습니다」
       라고 적는데, NaN 인 회는 ⟪아예 등록되지 않는다⟫ — 그 한 갈래만 떼어 바로잡는다
       (`src/lib/exitPctEntry.ts` 근거 참조). 값을 고쳐 보내지 않는다(§178). */
    const exitPctNote = exitPctEntryNote({ takeProfitPct: tpPct, stopLossPct: slPct });
    if (exitPctNote) {
      Alert.alert('매도 조건 값 확인', exitPctNote);
      return;
    }
    /* 보유선 토글이 켜진 채 칸이 비었거나 숫자로 안 읽히면 여기서 막는다.
       ★막지 않으면 등록이 성공해 버리는 경우가 있다★ `Number('.')` 은 NaN 이고
       `JSON.stringify` 가 그것을 `null` 로 실어 보내서, 보유선을 켜 둔 고객에게
       **보유선 없는 전략**이 등록된다(`src/lib/holdLineEntry.ts` 근거 참조).
       ★값을 고쳐 보내지 않는다(§178)★ 화면과 다른 전략이 등록되는 것이 이 결함이다. */
    /* 절반익절 칸도 같은 모양이다 — `Number('.')` 이 NaN → JSON null 로 실려
       절반익절 토글을 켜 둔 채 **절반익절 없는 전략**이 등록되고, 목표가에서
       전량이 나간다(`src/lib/halfSellEntry.ts` 근거 참조). 화면 순서대로 먼저 본다. */
    /* 차수 물타기 두 칸은 폼이 `|| 0`·`|| 1` 만 대고 **상·하한을 안 다듬는다** —
       하락 트리거 60(서버 `le=50`)·차수 배수 20(`le=10`)·부호를 같이 적은 -5(`ge=0`)는
       그대로 실려 서버가 422 로 거절한다(`src/lib/dcaEntry.ts` 근거 참조).
       막지 않으면 고객은 서버 원문이 담긴 '등록 실패' 알림만 본다.
       값을 고쳐 보내지 않는다(§178). 화면 순서대로 절반익절보다 먼저 본다. */
    const dcaNote = dcaEntryNote({ enabled: dcaEnabled, dropPct: dcaDropPct, multiplier: dcaMultiplier });
    if (dcaNote) {
      Alert.alert('차수 물타기 값 확인', dcaNote);
      return;
    }
    const halfNote = halfSellEntryNote({ enabled: halfSellEnabled, halfSellPct });
    if (halfNote) {
      Alert.alert('절반익절 값 확인', halfNote);
      return;
    }
    const holdNote = holdLineEntryNote({ enabled: holdLineEnabled, holdLinePct });
    if (holdNote) {
      Alert.alert('보유선 값 확인', holdNote);
      return;
    }
    /* 자동보유선 세 칸도 같은 모양이다 — 백엔드는 셋 다 Optional 이 아니라
       빈칸(`Number('')===0`)·`Number('.')`(NaN→JSON null)·범위 밖이 전부 422 다.
       막지 않으면 고객은 서버 원문이 담긴 '등록 실패' 알림만 본다
       (`src/lib/autoHoldEntry.ts` 근거 참조). 값을 고쳐 보내지 않는다(§178). */
    const autoHoldGate = autoHoldEntryNote({
      enabled: autoHoldEnabled,
      firstPct: autoHoldFirst,
      stepPct: autoHoldStep,
      scalePct: autoHoldScale,
    });
    if (autoHoldGate) {
      Alert.alert('자동보유선 값 확인', autoHoldGate);
      return;
    }
    /* 마감 시각 칸은 토글과 무관하게 **항상** 실린다(`close_time_kst: closeTime`).
       그래서 칸이 화면에 없어도 여기서 봐야 한다 — 안 보면 종가 청산을 껐거나
       다른 자산군으로 바꾼 고객이 **보이지도 않는 칸 때문에** 등록 전체가 422 로
       막히고, 서버 원문이 담긴 영어 알림만 본다(`src/lib/closeTimeEntry.ts` 근거 참조). */
    const closeNote = closeTimeEntryNote({ assetClass, sellAtClose, buyAtClose, closeTime });
    if (closeNote) {
      Alert.alert('마감 시각 확인', closeNote);
      return;
    }
    /* 최대 반복 횟수·분할 간격은 폼이 `Math.max` 로 **하한만** 다듬는다 —
       101 회(서버 `le=100`)·7200 초(`le=3600`)는 그대로 실리고, 필드가 `int` 라
       `30.5` 같은 소수도 422 다(`src/lib/splitRecursiveEntry.ts` 근거 참조).
       막지 않으면 고객은 서버 원문이 담긴 '등록 실패' 알림만 본다.
       ★그 하한이 거꾸로 고객의 수를 바꿔 싣는 갈래도 같은 판정이 함께 본다★
       분할 간격에 `0`(간격 없이)을 적으면 `|| 30` 이 ★30초★ 를, `-5`·`0.5` 는
       `Math.max(1, …)` 이 ★1초★ 를 ⟪조용히⟫ 싣는다(2026-10-08).
       ★최대 반복 횟수도 같다 — 「-5」 는 `Math.max(0, …)` 이 ★0회 = 청산 후 만료까지
       무제한 반복★ 으로 조용히 싣는데 칸에는 「-5」 가 서 있어 화면에 ⟪무제한⟫ 이
       0글자다(2026-10-08 · 조각 ᵈʳᵛ-ʳᶜʸᶜᵘᵈ). 비워 둔 칸은 `placeholder="0"` 이
       실릴 수를 직접 보여 주므로 종전대로 침묵한다(간격 칸의 `placeholder="30"` 과 같다).
       값을 고쳐 보내지 않는다(§178). 화면 순서대로 반복매매를 먼저 본다. */
    const recursiveNote = recursiveEntryNote({ enabled: recursive, maxCycles: recursiveMax });
    if (recursiveNote) {
      Alert.alert('반복매매 값 확인', recursiveNote);
      return;
    }
    /* ★분할 「횟수」 두 칸은 간격 칸보다 ⟪화면에서 위⟫ 다 — 그래서 먼저 본다★
       (2026-10-08 · 조각 ᵈʳᵛ-ˢᵖˡᶜⁿᵗᵘᵈ) 이 둘은 형제 간격 칸과 갈래가 다르다 —
       폼이 `Math.max(1, Math.min(20, Number(..) || 1))` 으로 **상·하한을 깎아서**
       싣기 때문에 `50`·`0`·`-5`·빈칸은 422 가 아니라 ⟪조용히 다른 조각 수로 성공⟫
       하고(50→20 · 빈칸·0·음수→1회 = 나누지 않고 한 번에), 반대로 `3.5` 는
       `Math.round` 가 0개라 ★범위 안인데도★ 서버가 422 로 거절한다
       (`src/lib/splitCountEntry.ts` 근거 참조 · pydantic 실측).
       값을 고쳐 보내지 않는다(§178) — 무엇이 실리는지만 말한다. */
    const splitCountNote = splitCountEntryNote({
      enabled: splitEnabled,
      buyCount: splitBuyCount,
      sellCount: splitSellCount,
    });
    if (splitCountNote) {
      Alert.alert('분할 횟수 값 확인', splitCountNote);
      return;
    }
    const splitNote = splitIntervalEntryNote({
      enabled: splitEnabled,
      buyIntervalSec: splitBuyInterval,
      sellIntervalSec: splitSellInterval,
    });
    if (splitNote) {
      Alert.alert('분할 간격 값 확인', splitNote);
      return;
    }
    /* ★이 칸은 형제들과 다르다 — 422 가 아니라 ⟪조용히 성공⟫ 하는 갈래가 셋이다★
       폼이 싣는 식에 형제 칸들이 전부 가진 `|| 기본값` 이 ★0곳★ 이라
       (`expires_in_days: Math.max(1, Math.min(30, Number(expireDays)))`)
       빈칸은 `Number('')===0` → ★1일★, `45` 는 → ★30일★, `0.5` 는 → ★1일★ 로
       ⟪등록이 성공⟫ 한다. 빈칸이 가장 나쁘다: 화면 기본도 서버 기본도 5일인데
       1일짜리가 서서, 하루 안에 조건이 안 맞으면 ★진입 전에 만료★ 된다 —
       고객은 '등록 실패' 알림조차 못 본다(`src/lib/expireDaysEntry.ts` 근거 참조).
       `'.'`·`'7.5'` 두 갈래만 422 다. 값을 고쳐 보내지 않는다(§178). */
    const expireNote = expireDaysEntryNote(expireDays);
    if (expireNote) {
      Alert.alert('유효기간 확인', expireNote);
      return;
    }

    setSubmitting(true);
    try {
      await api.createScheduled({
        instance_id: instanceId,
        asset_class: assetClass,
        symbol: symbol.trim(),
        symbol_name: symbolName.trim(),
        venue: assetClass === 'stock' ? venue : undefined,
        entry_condition_type: entryType,
        /* ★조건검색식 진입은 가격이 아니라 조건식 ID 를 싣는다★ 엔진은 이 칸을
           `int(float(entry_value))` 로 읽어 조건식을 찾는다(`_finq_condition_met`). */
        entry_value: entryType === 'finq_condition'
          ? finqConditionEntryValue(finqCondId)
          : (ENTRY_TYPES.find((e) => e.id === entryType)?.needsValue ? Number(entryValue) : 0),
        entry_size_type: entrySizeType,
        entry_size_value: Number(entrySizeValue),
        take_profit_pct: Number(tpPct),
        stop_loss_pct: Number(slPct),
        trailing_arm_pct: useTrailing ? Number(trailArm) : null,
        trailing_distance_pct: useTrailing ? Number(trailDist) : null,
        use_market_exit: marketExit,
        // 고급 전략
        dca_max_tiers: dcaMaxTiersForSubmit,
        dca_drop_pct: dcaEnabled ? Number(dcaDropPct) || 0 : 0,
        dca_multiplier: dcaEnabled ? Number(dcaMultiplier) || 1 : 1,
        half_sell_pct: halfSellEnabled ? Number(halfSellPct) : null,
        recursive,
        recursive_max_cycles: recursive ? Math.max(0, Number(recursiveMax) || 0) : 0,
        hold_line_pct: holdLineEnabled ? Number(holdLinePct) : null,
        /* ★폰에 없던 기능이다★ 백엔드 Create(`scheduled_strategy.py:113~116`)·엔진·PC 폼에는
           있는데 폰만 네 칸을 안 보내 **항상 False** 였다. 꺼져 있으면 세 칸을 아예 안 싣는다
           (백엔드 기본값 3/3/30 이 그대로 들어간다) — 안 켠 규칙의 값을 지어내지 않는다. */
        auto_hold_enabled: autoHoldEnabled,
        auto_hold_first_pct: autoHoldEnabled ? Number(autoHoldFirst) : undefined,
        auto_hold_step_pct: autoHoldEnabled ? Number(autoHoldStep) : undefined,
        auto_hold_scale_pct: autoHoldEnabled ? Number(autoHoldScale) : undefined,
        /* ★폰에 없던 기능이다★ 백엔드·엔진·PC 폼에는 있는데 폰만 이 칸을 안 보내
           **항상 False** 였다 — 판정·근거는 `src/lib/buyAtCloseEntry.ts`.
           종가매도와는 상호배타라 둘 다 true 가 되는 길이 없다. */
        buy_at_close: scheduledBuyAtClose({ assetClass, buyAtClose }),
        sell_at_close: assetClass === 'stock' ? sellAtClose : false,
        close_time_kst: closeTime,
        split_buy_count: splitEnabled ? Math.max(1, Math.min(20, Number(splitBuyCount) || 1)) : 1,
        split_buy_interval_sec: splitEnabled ? Math.max(1, Number(splitBuyInterval) || 30) : 30,
        split_sell_count: splitEnabled ? Math.max(1, Math.min(20, Number(splitSellCount) || 1)) : 1,
        split_sell_interval_sec: splitEnabled ? Math.max(1, Number(splitSellInterval) || 30) : 30,
        use_credit: assetClass === 'stock' ? useCredit : false,
        /* ★'21' 을 보내면 등록이 통째로 422 였다★ 백엔드는 `''`·`'loan'` 만 받는다
           (`scheduled_strategy.py:129` 의 `pattern="^(|loan)$"`) — 판정·근거는
           `src/lib/creditType.ts`. `use_credit` 과 같은 조건에서 갈린다. */
        credit_type: scheduledCreditType({ assetClass, useCredit }),
        expires_in_days: Math.max(1, Math.min(30, Number(expireDays))),
        consent_accepted: true,
        consent_signature: signature.trim(),
        note: '',
      });
      /* 국내 선물·옵션에 「조건 도달 시 … 실행됩니다」라고 말하면 되지 않는 일을 됐다고
         하는 것이다(§178) — 판정·문구는 폼 위 고지와 같은 한 벌에서 온다.
         ★낱말은 「시스템트레이딩」이다★ 「자동 실행」은 컴플라이언스 금지어 계열이라
         이 한 벌이 쓰지 않는다(CLAUDE.md 절대 원칙 · PC 짝과 같은 말). */
      Alert.alert('등록 완료', scheduledCreatedText(selected?.asset_class), [
        { text: '확인', onPress: () => router.back() },
      ]);
    } catch (e: any) {
      // 서버가 준 사유를 그대로 — `API Error: 400 — ` 접두사는 고객이 읽을 말이 아니다.
      Alert.alert('등록 실패', strategySubmitFailNote(e));
    } finally {
      setSubmitting(false);
    }
  };

  // v10.5 — 미리보기 (등록 전 30일 시뮬레이션)
  const [previewing, setPreviewing] = useState(false);
  /**
   * 결과를 화면에 남긴다 — 예전에는 `Alert` 한 덩어리라 확인을 누르면 사라졌고,
   * 응답의 `daily[]`(종가 추이)는 **통째로 버려졌다.** 그래서 폰 고객은 진입·청산이
   * 어디서 걸렸는지, 임계가가 얼마나 모자랐는지 볼 방법이 없었다.
   *
   * ★임계가·종목을 **호출 시점 값으로 함께 저장한다**★ 결과가 화면에 남는 동안
   * 고객이 입력칸을 고칠 수 있는데, 그때 현재 입력값으로 임계가 선을 그리면
   * **이 시뮬레이션이 쓰지 않은 값**을 결과 위에 그리게 된다(§178).
   */
  const [preview, setPreview] = useState<
    {
      data: ScheduledPreviewResult;
      threshold: number | null;
      symbol: string;
      /** 호출 시점의 진입 조건. 결과가 화면에 남는 동안 고객이 조건을 바꿀 수 있어,
       *  제목이 지금 입력값을 따라가면 **이 결과가 쓰지 않은 조건**을 붙여 읽게 된다. */
      entryLabel: string;
      /** 호출 시점의 자산군. 가격의 통화·자릿수를 이것이 정한다 — 결과가 남아 있는
       *  동안 고객이 인스턴스를 바꾸면 지금 값으로는 **달러 결과에 '원'** 을 붙인다. */
      assetClass: string;
      /** 호출 시점의 익절·손절 불일치 고지. 미리보기는 `or 999` 가 없어 0 을
       *  '진입 직후 곧바로 충족' 으로 계산하고 실엔진은 그 조건을 아예 평가하지
       *  않는다 — **같은 입력에 두 곳이 반대 결과**를 낸다. 제목·자산군과 같은
       *  이유로 호출 시점 스냅샷이다(결과가 남아 있는 동안 칸을 고칠 수 있다). */
      exitMismatchNote: string | null;
      /** 호출 시점의 ★반복매매 어긋남★ 고지 — 위 `exitMismatchNote` 와 ⟪다른 사실⟫
       *  이다(그쪽은 청산 규칙, 이쪽은 ★몇 바퀴★). 이 미리보기 엔진
       *  (`scheduled_preview.py`)은 `recursive` grep ★0건★ 이고 상태기계가 청산
       *  한 번에서 멈춘다 — 반복매매를 켠 전략은 실엔진이 청산마다 재무장해
       *  여러 바퀴를 돈다(`scheduled_strategy_engine.py:4865 _maybe_recurse`).
       *  ★PC 와 어긋나는 방향이 반대다★ PC 미리보기는 백테스트라 ⟪횟수 제한 없이⟫
       *  더 많이 돈다 — 그래서 문구를 공유하지 않는다(`src/lib/previewRecursiveNote.ts`).
       *  형제들과 같은 이유로 호출 시점 스냅샷이다. */
      recursiveMismatchNote: string | null;
      /** 호출 시점의 ★차수 물타기 어긋남★ 고지 — 위 둘과 또 ⟪다른 사실⟫ 이다
       *  (하나는 청산 규칙, 하나는 ★몇 바퀴★, 이것은 ★진입가가 하나인가★).
       *  이 미리보기 엔진(`scheduled_preview.py`)은 `dca`·`tier` grep ★각 0건★
       *  이고 `simulate()` 가 ⟪진입가 하나⟫ 로 목표·손절·트레일링을 전부 잰다 —
       *  물타기를 켠 전략은 실엔진이 보유 중 차수를 더 사서 평단을 다시 쓴다
       *  (`scheduled_strategy_engine.py:3121 _execute_dca_add` → `_weighted_avg`)
       *  ⇒ 목표·손절이 ⟪다른 가격⟫ 에서 걸린다. 근거는
       *  `src/lib/previewDcaNote.ts`. 형제들과 같은 이유로 호출 시점 스냅샷이다. */
      dcaMismatchNote: string | null;
      /** 호출 시점의 ★유효기간 어긋남★ 고지 — 위 셋과 ⟪또 다른 사실⟫ 이다
       *  (청산 규칙 · 몇 바퀴 · 진입가가 하나인가 · 그리고 이것은 ★며칠을 기다린
       *  성적인가★). 이 미리보기 엔진(`scheduled_preview.py`)은 `expire` grep
       *  ★0건★ 이고 창은 요청의 `days: 30` 하나다 — 실엔진은 유효기간이 지나도
       *  진입 전이면 전략을 「만료」 로 지우고(`scheduled_strategy_engine.py:4296`)
       *  만료 뒤에는 새 매수를 하지 않는다(`_expired_blocks_buy`) ⇒ 구간 뒤쪽에
       *  걸린 진입은 그 전략에서 일어나지 않는다. 근거는
       *  `src/lib/previewExpireNote.ts`. 형제들과 같은 이유로 호출 시점 스냅샷이다. */
      expireMismatchNote: string | null;
      /** 호출 시점의 ★종가매수·종가 청산 어긋남★ 고지 — 위 넷과 ⟪또 다른 사실⟫ 이다
       *  (청산 규칙 · 몇 바퀴 · 진입가가 하나인가 · 며칠을 기다렸나 · 그리고 이것은
       *  ★장 마감에 끊기는가★). 이 미리보기 엔진(`scheduled_preview.py`)은
       *  `at_close`·`close_time` grep ★각 0건★ 이고 요청 payload 에도 그 두 칸이
       *  0개다 — 실엔진은 `sell_at_close` 면 마감 시각이 지나는 즉시 시장가로 전량
       *  청산하고(`scheduled_strategy_engine.py:4767` → `exit_reason="close_time"`),
       *  `buy_at_close` 면 진입 조건을 보지 않고 마감~+15분 창에서 시장가로 산다
       *  (`:4468`·`:4500 _within_close_window`) ⇒ 아래 진입·청산 시점이 그 전략의
       *  것이 아니다. ★국내주식에서만 실린다★ 다른 자산군에서는 침묵한다. 근거는
       *  `src/lib/previewCloseNote.ts`. 형제들과 같은 이유로 호출 시점 스냅샷이다. */
      closeMismatchNote: string | null;
      /** 호출 시점의 ★분할 매수·분할 매도 어긋남★ 고지 — 위 다섯 줄과 ⟪또 다른 사실⟫
       *  이다(청산 규칙 · 몇 바퀴 · 차수 물타기 · 며칠을 기다렸나 · 장 마감 · 그리고
       *  이것은 ★한 번에 사고 한 번에 팔았는가★). 이 미리보기 엔진
       *  (`scheduled_preview.py`)은 `split` grep ★0건★ 이고 요청 payload 에도 그 네
       *  칸이 0개다 — 실엔진은 1회 투입금을 조각으로 나눠 사며 조각마다 평단을
       *  가중평균으로 갱신하고(`scheduled_strategy_engine.py:3615 _split_buy_tranche`
       *  → `_weighted_avg`), 마지막 조각까지는 상태가 `"entering"` 이라 익절·손절을
       *  ★아예 평가하지 않는다★(`:4693` 갈래가 `return` 한다). 분할매도도 걸린 가격에
       *  나가는 것은 첫 조각뿐이다(`:4839`) ⇒ 아래 진입가·청산가·손익이 그 전략의
       *  것이 아니다. 근거는 `src/lib/previewSplitNote.ts`. 형제들과 같은 이유로
       *  호출 시점 스냅샷이다. */
      splitMismatchNote: string | null;
    } | null
  >(null);
  const onPreview = async () => {
    if (!symbol.trim()) {
      Alert.alert('종목 누락', '종목을 먼저 입력하세요.');
      return;
    }
    // 2026-08-26: 지표 조건(RSI·MACD·이평·볼린저)도 미리보기가 판정한다.
    // 그 전에는 여기서 '미지원' Alert 로 막혀 있어, 이 화면이 제공하는 진입조건
    // 7개 중 4개는 **등록해 봐야** 결과를 알 수 있었다.
    /* ★화면이 말한 것과 막는 것이 갈리지 않게★ 버튼 아래에 선 그 줄과 **같은 판정
       한 번**을 쓴다. ★이 문이 조건검색식 갈래보다 앞에 선다★ 서버도 진입 조건을
       보기 **전에** 이 자산군을 막는다(`scheduled_strategy.py:693`) — 순서를 맞추지
       않으면 「조건을 바꾸면 되겠구나」 로 읽히는 말이 먼저 뜬다.
       버튼이 이미 잠겨 있어 보통은 닿지 않는 문이다(§178 · 잠금과 문이 갈리지 않게 둔다). */
    if (previewBlockNote) {
      Alert.alert('미리보기를 낼 수 없습니다', previewBlockNote);
      return;
    }
    /* 미리보기 엔진은 조건검색식을 못 받는다 — 눌러서 실패시키는 대신 먼저 말한다(§178).
       PC 등록 화면에 미리보기가 아예 없는 것도 같은 이유다. */
    if (entryType === 'finq_condition') {
      Alert.alert('미리보기를 낼 수 없습니다', finqConditionPreviewNote(entryType) ?? '');
      return;
    }
    const entrySpec = ENTRY_TYPES.find((t) => t.id === entryType);
    const previewNeedsValue = entrySpec?.needsValue ?? false;
    /* ★미리보기도 등록과 같은 대조다★ 서버 `/preview` 에도 `_entry_value_guard` 가
       걸려 있다(그 머리말이 "엔진이 조용히 바꿔 쓰는 값의 결과를 고객이 자기가 건
       조건의 결과로 읽는다" 고 적어 둔 그 자리다). 등록 짝과 **같은 한 벌**이다. */
    const previewValErr = scheduledEntryValueError(entryType, entryValue, previewNeedsValue);
    if (previewValErr) {
      if (previewValErr === SCHEDULED_ENTRY_VALUE_EMPTY) {
        Alert.alert('값 누락', `${entrySpec?.valueLabel ?? '진입 값'}을(를) 입력하세요.`);
      } else {
        Alert.alert('진입 조건 확인', previewValErr);
      }
      return;
    }
    /* ★미리보기도 등록과 같은 앞문이다★ `/preview` 스키마도 두 칸이
       `take_profit_pct: float = 2.0`·`stop_loss_pct: float = 1.5`(`Optional` 아님)라
       `null` 은 같은 422 다 — 등록 짝과 **같은 한 벌**이다(`src/lib/exitPctEntry.ts`). */
    const previewExitPctNote = exitPctEntryNote({ takeProfitPct: tpPct, stopLossPct: slPct });
    if (previewExitPctNote) {
      Alert.alert('매도 조건 값 확인', previewExitPctNote);
      return;
    }
    setPreviewing(true);
    try {
      const r = await api.previewScheduled({
        asset_class: assetClass,
        symbol: symbol.trim(),
        entry_condition_type: entryType,
        entry_value: previewNeedsValue ? Number(entryValue) : 0,
        take_profit_pct: Number(tpPct),
        stop_loss_pct: Number(slPct),
        trailing_arm_pct: useTrailing ? Number(trailArm) : undefined,
        trailing_distance_pct: useTrailing ? Number(trailDist) : undefined,
        use_market_exit: marketExit,
        days: 30,
      });
      // 실일봉으로 돌린 결과가 아니면 숫자를 하나도 띄우지 않는다(§178).
      //  · `'none'` — 판정하지 못했다. entry_hit=false 를 그대로 그리면
      //    '이 기간에 조건이 안 걸렸다' 는 거짓말이 된다.
      //  · `'mock'` — 난수 시계열이다. 여태 이 갈래는 진입가·청산가·손익·차트를
      //    전부 그리고 밑에 ⚠️ 한 줄만 달았다. PC 는 같은 응답에 숫자를 아예 안
      //    띄운다 — 경고를 달아 보여주면 고객은 결국 숫자를 읽기 때문이다.
      const gate = scheduledPreviewGate(r.data);
      if (!gate.usable) {
        setPreview(null);
        Alert.alert('미리보기를 낼 수 없습니다', gate.reason);
        return;
      }
      setPreview({
        data: r.data,
        // 임계가 선은 **가격 조건일 때만** 그린다. 지표 조건의 entry_value 는 RSI
        // 임계(0~100)나 MA 기간이라 가격 축에 얹으면 엉뚱한 자리에 선이 그어진다.
        threshold:
          entryType === 'price_below' || entryType === 'price_above'
            ? Number(entryValue)
            : null,
        symbol: symbol.trim(),
        entryLabel: `${entrySpec?.label ?? entryType}${previewNeedsValue ? ` ${entryValue}` : ''}`,
        assetClass,
        // ★켠 것을 ⟪전부⟫ 넘긴다 — 고지를 지우려고가 아니라 말하려고다★ 위 요청
        // payload 에 `hold_line_pct`·`half_sell_pct`·`auto_hold_*` 가 **0개**이고
        // `scheduled_preview.py` 는 셋의 grep 이 **각 0건**이다(2026-10-14 에 셌다)
        // ⇒ 미리보기는 셋을 ⟪끈 것⟫ 으로 치고 목표·손절·트레일링만으로 한 번에
        // 전량 청산한 것으로 돌린다. 폼 기본값(목표 2.0 · 손절 1.5)으로 돌린 회에도
        // 그 숫자는 **등록될 전략의 것이 아니다** — 실엔진은 보유선으로 끊고,
        // 절반익절로 절반을 먼저 빼고, 자동보유선이면 계단식 부분매도 + 플로어
        // 전량청산으로 돈다. 종전에는 그 사실을 적는 줄이 0곳이었다.
        // ★고지가 ⟪지워지지⟫ 않는다★ `exitPreviewMismatchNote` 는 보유선이 켜졌으면
        // 0 판정보다 **먼저** 그 한 줄을 내고 끝낸다 — 보유선 때문에 `sl_off` 가
        // 침묵해 ⟪아무 말도 없는⟫ 회는 생기지 않는다(`src/lib/exitGate.ts` 참조).
        exitMismatchNote: exitPreviewMismatchNote({
          takeProfitPct: tpPct,
          stopLossPct: slPct,
          holdLinePct: holdLineEnabled ? holdLinePct : null,
          halfSellPct: halfSellEnabled ? halfSellPct : null,
          autoHoldEnabled,
        }),
        // ★이 상자는 ⟪몇 바퀴 돈 성적인가⟫ 를 0글자로 두고 있었다(2026-10-14)★
        //   위 payload 에 `recursive`·`recursive_max_cycles` 가 **0개**이고
        //   `scheduled_preview.py` 는 `recursive`·`cycle` grep 이 **각 0건**이다
        //   ⇒ 이 결과는 ★첫 청산 한 번★ 에서 멈춘 한 바퀴의 성적이다. 반복매매를
        //   켠 전략은 실엔진이 청산마다 재무장해(`_maybe_recurse`) 「최대 N회」 면
        //   N 바퀴, 「0회」 면 만료일까지 돈다 — 아래 손익·보유일수는 그 전략
        //   전체의 것이 아니다. ⟪칸에 적은 수⟫ 가 아니라 ⟪등록에 실리는 수⟫ 를
        //   넘긴다(바로 아래 payload 의 `Math.max(0, …)` 과 같은 한 벌).
        recursiveMismatchNote: previewRecursiveNote({
          enabled: recursive,
          maxCycles: recursiveMax,
        }),
        // ★이 상자는 ⟪진입가가 하나인 성적인가⟫ 도 0글자로 두고 있었다(2026-10-14)★
        //   위 payload 에 `dca_max_tiers`·`dca_drop_pct`·`dca_multiplier` 가 **0개**
        //   이고 `scheduled_preview.py` 는 `dca`·`tier` grep 이 **각 0건**이다 ⇒ 이
        //   결과는 ★1차만 산★ 전략의 성적이다. 물타기를 켠 전략은 실엔진이 직전 차수
        //   체결가보다 하락 트리거만큼 내려가면 다음 차수를 더 사서 평단을 끌어내리고
        //   (`_execute_dca_add` → `_weighted_avg`) 목표·손절을 그 평단으로 다시 잰다.
        //   ⟪칸에 적은 값⟫ 이 아니라 ⟪등록에 실리는 값⟫ 을 넘긴다(아래 payload 의
        //   `Math.max`·`Math.min`·`|| 0` 과 같은 한 벌).
        dcaMismatchNote: previewDcaNote({
          enabled: dcaEnabled,
          maxTiers: dcaMaxTiers,
          dropPct: dcaDropPct,
          multiplier: dcaMultiplier,
        }),
        // ★이 상자는 ⟪며칠을 기다린 성적인가⟫ 도 0글자로 두고 있었다(2026-10-14)★
        //   위 요청에 `expires_in_days` 가 **0개**이고 `scheduled_preview.py` 는
        //   `expire` grep 이 **0건** 이다 — 창은 ★언제나 `days: 30`★ 이라 구간
        //   마지막 날까지 진입을 기다린다. 실엔진은 등록 후 유효기간이 지나도 진입
        //   전이면 그 전략을 「만료」 로 자동 취소하고(`:4296` → `status="expired"`),
        //   만료 뒤에는 새 매수를 하지 않는다(`_expired_blocks_buy` · 보유분의
        //   익절·손절만 계속 관리한다) ⇒ 구간 뒤쪽에 걸린 진입은 그 전략에서
        //   일어나지 않는다. ★화면 기본값이 「5일」 이라 아무것도 안 만진 고객의
        //   미리보기가 이미 어긋난다★ · ⟪칸에 적은 값⟫ 이 아니라 ⟪등록에 실리는 값⟫
        //   을 넘긴다(아래 payload 의 `Math.max(1, Math.min(30, …))` 과 같은 한 벌).
        expireMismatchNote: previewExpireNote({ expireDays }),
        // ★이 상자는 ⟪장 마감에 끊기는 전략인가⟫ 도 0글자로 두고 있었다(2026-10-14)★
        //   위 요청에 `buy_at_close`·`sell_at_close` 가 **0개**이고
        //   `scheduled_preview.py` 는 `at_close`·`close_time` grep 이 **각 0건** 이다
        //   ⇒ 이 결과는 ★하루 안에 끊지 않고★ 목표·손절에 닿을 때까지 들고 있은
        //   성적이다. 종가 청산을 켠 전략은 실엔진이 마감 시각이 지나는 즉시 시장가로
        //   전량 청산하고(`:4767` → `exit_reason="close_time"` · 그 문이 익절·손절·
        //   물타기 갈래보다 **먼저** 서고 `return` 한다), 종가매수를 켠 전략은 진입
        //   조건·진입 가격을 보지 않고 마감~+15분 창에서 시장가로 산다(`:4500`).
        //   ⟪켠 값⟫ 이 아니라 ⟪등록에 실리는 값⟫ 을 넘긴다 — 두 칸은 국내주식에서만
        //   실리므로(위 payload 의 `scheduledBuyAtClose`·`assetClass === 'stock'` 과
        //   같은 한 벌) 다른 자산군에서는 이 줄이 0픽셀이다(§178).
        closeMismatchNote: previewCloseNote({ assetClass, sellAtClose, buyAtClose, closeTime }),
        // ★이 상자는 ⟪한 번에 사고 한 번에 팔았는가⟫ 도 0글자로 두고 있었다(2026-10-14)★
        //   위 요청에 `split_buy_count`·`split_sell_count` 와 두 간격이 **0개**이고
        //   `scheduled_preview.py` 는 `split` grep 이 **0건** 이다 ⇒ 이 결과는
        //   ★조건이 걸린 그 한 가격에 전량을 사고 한 가격에 전량을 판★ 성적이다.
        //   실엔진은 1회 투입금을 조각으로 나눠 그때의 시장가로 사고 조각마다 평단을
        //   가중평균으로 다시 써(`_split_buy_tranche` → `_weighted_avg`) 목표·손절을
        //   그 평단에서 재며, 조각이 남은 동안은 상태가 `"entering"` 이라 익절·손절·
        //   트레일링·물타기를 **한 번도 평가하지 않는다**. 분할매도는 걸린 가격에
        //   첫 조각만 나가고 남은 조각은 간격 뒤의 값으로 팔린다.
        //   ⟪칸에 적은 값⟫ 이 아니라 ⟪등록에 실리는 값⟫ 을 넘긴다(아래 payload 의
        //   `Math.max`·`Math.min`·`|| 1` 과 같은 한 벌) · 폼이 [등록] 을 막는 값이면
        //   비교할 전략이 생기지 않아 이 줄은 0픽셀이다(§178).
        splitMismatchNote: previewSplitNote({
          enabled: splitEnabled,
          buyCount: splitBuyCount,
          buyIntervalSec: splitBuyInterval,
          sellCount: splitSellCount,
          sellIntervalSec: splitSellInterval,
        }),
      });
    } catch (e: any) {
      setPreview(null);
      Alert.alert('미리보기 실패', strategySubmitFailNote(e));
    } finally {
      setPreviewing(false);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1 }}
    >
      <Stack.Screen options={{ title: SCHEDULED_FORM_TITLE }} />
      <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 40 }}>
        {/* 인스턴스 선택 */}
        <Text style={styles.label}>인스턴스 *</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={styles.instRow}>
            {instances.length === 0 && !accountsKnown ? (
              /* ★0개를 「없습니다」로 단정하지 않는다(§178)★ 목록을 못 읽은 회에도
                 `instances` 는 `[]` 다. 종전 칸은 그 회에 「등록된 계좌가 없습니다 ·
                 계좌 추가하기」라고 적고 계좌 만들기로 보냈다 — 이미 계좌를 걸어 둔
                 고객이 같은 계좌를 또 만드는 길이었다. 누르면 **다시 읽는다**. */
              <TouchableOpacity
                style={styles.noInstanceBtn}
                onPress={() => { void rereadInstances(); }}
              >
                <Ionicons name="refresh-outline" size={16} color={Colors.primary} />
                <Text style={styles.noInstanceText}>{INSTANCES_UNREAD_INLINE_TEXT}</Text>
              </TouchableOpacity>
            ) : instances.length === 0 ? (
              /* ★글자만 두지 않는다★ 종전에는 「인스턴스 탭에서 먼저 추가하세요.」
                 라고 적어 놓고 그리로 가는 길이 없었다 — 필수 칸인데 채울 방법을
                 화면이 주지 않았다. 누르면 계좌 만들기로 간다. */
              <TouchableOpacity
                style={styles.noInstanceBtn}
                onPress={() => router.push(INSTANCE_ADD_ROUTE as never)}
              >
                <Ionicons name="add-circle-outline" size={16} color={Colors.primary} />
                <Text style={styles.noInstanceText}>{NO_INSTANCE_INLINE_TEXT}</Text>
              </TouchableOpacity>
            ) : (
              instances.map((i) => {
                const dead = deadInstanceNotice(i);
                return (
                  <TouchableOpacity
                    key={i.id}
                    // ★죽은 계좌는 고를 수 없다★ 그냥 안 눌리게만 두면 고객은 왜
                    // 안 되는지 모른다 — 누르면 사유를 그대로 펼친다.
                    onPress={() =>
                      dead
                        ? Alert.alert(`${dead.mark} 이 계좌로는 주문이 나가지 않습니다`, dead.text)
                        : setInstanceId(i.id)
                    }
                    style={[
                      styles.instBtn,
                      instanceId === i.id && styles.instBtnActive,
                      dead && styles.instBtnDead,
                    ]}
                  >
                    <Text style={[
                      styles.instText,
                      instanceId === i.id && styles.instTextActive,
                      dead && styles.instTextDead,
                    ]}>
                      {dead ? `${dead.mark} ` : ''}{i.name}
                    </Text>
                    <Text style={styles.instMeta}>
                      {assetClassLabel(i.asset_class)} · {brokerLabel(i.broker_type)}
                      {dead ? ' · 미연동' : ''}
                    </Text>
                  </TouchableOpacity>
                );
              })
            )}
          </View>
        </ScrollView>
        {/* ★방금 누른 계좌 때문에 무엇이 비었는지 그 자리에서 말한다★ 칸이 조용히
            비면 고객은 «내가 안 적었나» 로 읽고 같은 숫자를 다시 적는다. 비운 칸이
            0개인 회에는 이 줄이 아예 안 그려진다(없는 경고를 만들지 않는다). */}
        {!!switchNotice && (
          <Text style={[styles.dcaGateNote, dcaGateLH]}>↺ {switchNotice}</Text>
        )}
        {/* 계좌는 있는데 **전부** 죽은 경우 — 「계좌가 없다」와는 다른 사실이라
            따로 적는다(§178). 목록에서 빼지 않았으므로 왜 아무것도 못 고르는지를
            여기서 말해야 한다. */}
        {instances.length > 0 && liveInstances.length === 0 && (
          <Text style={[styles.instAllDead, instAllDeadLH]}>
            {DEAD_INSTANCE_MARK} 계좌가 모두 아직 연동되지 않은 증권사로 만들어져 있어, 지금은
            예약 매매를 등록할 수 없습니다. 계좌를 눌러 사유를 확인하시고, 인스턴스 탭에서
            연동된 증권사로 계좌를 등록해 주세요.
          </Text>
        )}

        {/* ★고른 계좌가 국내 선물·옵션이면, 폼을 채우기 전에 먼저 말한다★
            등록도 조건 감시·기록도 실제로 되므로 버튼은 하나도 막지 않는다 —
            주문 전송 하나만 안 된다는 사실을 적을 뿐이다(§178). 다른 자산군에는
            이 상자가 아예 안 그려진다(없는 경고를 만들지 않는다). */}
        {noOrderNotice ? (
          <View style={styles.noOrderBox}>
            <Text style={[styles.noOrderText, noOrderTextLH]}>
              {noOrderNotice.mark} {noOrderNotice.text}
            </Text>
          </View>
        ) : null}

        {/* ★증거금 거래라는 사실 — 형제 고지와 ⟪같은 상자·같은 줄높이⟫ 한 벌을 쓴다★
            새 스타일·새 줄높이 상수를 만들지 않는다(두 곳이 갈리면 큰글씨에서
            한쪽만 붙어 읽힌다 — `lib/scheduledNoOrderLineHeight` 가 그 한 집이다).
            판정은 위 `leverageNote` 에 있다. */}
        {leverageNote ? (
          <View style={styles.noOrderBox}>
            <Text style={[styles.noOrderText, noOrderTextLH]}>⚠️ {leverageNote}</Text>
          </View>
        ) : null}

        {/* 종목 */}
        <Text style={styles.label}>종목 *</Text>
        <View style={styles.row2}>
          <TextInput
            style={[styles.input, { flex: 1 }]}
            /* ★예시는 «고른 계좌의 원값» 으로 고른다★ 위 `assetClass` 상수는 다섯 값
               union 으로 캐스팅돼 `kr_futures`·`kr_options` 를 표현하지 못한다 — 그것으로
               고르면 국내 파생 계좌가 코인 무기한 심볼을 예시로 받는다
               (`noOrderNotice` 와 같은 이유). 표는 `lib/scheduledSymbolHint` 한 벌이다. */
            placeholder={scheduledSymbolHint(selected?.asset_class)}
            placeholderTextColor={Colors.textMuted}
            value={symbol}
            onChangeText={setSymbol}
            autoCapitalize="characters"
          />
          <TextInput
            style={[styles.input, { flex: 1, marginLeft: 6 }]}
            placeholder="종목명 (선택)"
            placeholderTextColor={Colors.textMuted}
            value={symbolName}
            onChangeText={setSymbolName}
          />
        </View>

        {/* 종목 대조 결과 — 등록이 거절할 것을 [등록] 누르기 전에 같은 사유로 알린다.
            조회에 **실패**하면 모르는 것을 '통과'라고 말하지 않고 막지도 않되,
            **모른다는 사실과 사유는 낮은 톤으로 남긴다** — 종전에는 줄이 통째로
            사라져 '아직 안 물어본 것' 과 화면이 같았다. */}
        {(symChecking || symCheck || symCheckFail) && symbol.trim().length >= 2 && (
          symChecking ? (
            <Text style={styles.symCheckMuted}>종목 확인 중…</Text>
          ) : !symCheck ? (
            <Text style={[styles.symCheckUnknown, symCheckUnknownLH]}>{symCheckFail}</Text>
          ) : symCheck!.ok ? (
            <Text style={[styles.symCheckOk, symCheckOkLH]}>
              ✓ 종목 대조 통과
              {symCheck!.symbol.toUpperCase() !== symbol.trim().toUpperCase() && (
                <Text style={styles.symCheckMuted}>
                  {'  '}— <Text style={styles.symCheckMono}>{symCheck!.symbol}</Text> 로 등록됩니다
                </Text>
              )}
            </Text>
          ) : (
            <View style={styles.symCheckBad}>
              <Text style={[styles.symCheckBadText, symCheckBadTextLH]}>⚠ {symCheck!.reason}</Text>
            </View>
          )
        )}

        {/* 거래소 라우팅 (한국 주식만 노출) */}
        {assetClass === 'stock' && (
          <>
            <Text style={styles.label}>거래소 (Venue)</Text>
            <View style={styles.condRow}>
              {/* ★세 칸은 `scheduledVenueFormChoices` 한 벌이 낸다★ 종전에는 이 표를
                  화면 안에 손으로 적었고, 그래서 기본값인 「자동 (SOR)」 칸만
                  **접수 시간대를 안 적었다**(그 함수 머리말이 적어 뒀다). */}
              {scheduledVenueFormChoices().map((v) => (
                <TouchableOpacity
                  key={v.id}
                  onPress={() => setVenue(v.id)}
                  style={[styles.condBtn, venue === v.id && styles.condBtnActive]}
                >
                  <Text style={[styles.condBtnText, venue === v.id && styles.condBtnTextActive]}>{v.label}</Text>
                  <Text style={styles.condHint}>{v.hint}</Text>
                </TouchableOpacity>
              ))}
            </View>
            {/* ★그 날만 시간표가 다른 날, 위 세 칸의 숫자는 ⟪평소 표⟫ 라 거짓이다★
                (2026-10-09 · BACKLOG ᵈʳᵛ-ʰʳˢᵗᵈʸ ㊀ᶜ 폰 몫 · PC 등록 폼 넷은 `13f2e4c3f`·`a055444d7`)
                수능일(2026-11-19) KRX 는 10:00~16:30 · NXT·SOR 는 10:00~20:00 이다
                (NXT 는 프리마켓을 안 열어 08:00~10:00 두 시간이 없다 · `app/core/venues.py` `hours_on`).
                그 날 칸의 숫자만 읽고 고른 고객은 ⑴ 08:00(또는 09:00)에 접수될 것으로
                기다리고 ⑵ 「정규장만」(KRX)을 고르면 15:30 에 끝난 줄 알고 **실제로 열려
                있는 한 시간**을 안 쓴다. 같은 전략을 등록한 **뒤** 「예약매매」 카드에서는
                이 한 줄이 서는데, ⟪고르는 자리⟫ 에서는 0글자였다.
                ★화면이 날짜를 세지 않는다(§178)★ 판정·문장은 폰에 이미 있는 한 벌
                (`lib/scheduledVenue.scheduledVenueTodayNote` → `lib/venuesState.venueHoursTodayView`)
                이다 — 「🏛 거래소 정보」 카드·예약매매 카드가 쓰는 그 함수·그 문장 그대로다.
                ★평소와 같은 날·아직 못 받은 회·그 줄이 응답에 없는 회·표에 없는 venue·
                반쪽짜리 시간표는 전부 0픽셀이다★ */}
            {(() => {
              const todayNote = scheduledVenueTodayNote(assetClass, venue, venueRows);
              if (!todayNote) return null;
              return <Text style={styles.venueTodayNote}>{todayNote}</Text>;
            })()}
            {/* ★고른 칸이 이 계좌의 증권사로 통하는지 대조해서 말한다★
                판정은 `nxtVenueNote` 한 벌에 있다 — 화면에서 계산하지 않는다.
                목록을 못 받았으면(`null`) 아무것도 그리지 않는다(§178). */}
            {(() => {
              const note = nxtVenueNote({
                assetClass,
                venue,
                brokerType: selected?.broker_type,
                members: nxtMembers,
                membersFailed: nxtMembersFailed,
                label: brokerLabel,
              });
              if (!note) return null;
              return note.tone === 'warn' ? (
                <View style={styles.symCheckBad}>
                  <Text style={[styles.symCheckBadText, symCheckBadTextLH]}>⚠ {note.text}</Text>
                </View>
              ) : (
                <Text style={styles.hintText}>{note.text}</Text>
              );
            })()}
          </>
        )}

        {/* 진입 조건 (가격/즉시 + 지표: RSI/MACD/MA골든/볼린저) */}
        <Text style={styles.label}>진입 조건 *</Text>
        <View style={[styles.condRow, { flexWrap: 'wrap' }]}>
          {/* ★조건검색식은 돌 수 있는 자산군에서만 내준다★ 글로벌 현물·선물은 엔진이
              캔들을 못 받아 등록돼도 영영 발동하지 않는다(서버도 400 으로 막는다). */}
          {ENTRY_TYPES.filter(
            (et) => et.id !== 'finq_condition' || finqConditionEntryAvailable(assetClass),
          ).map((et) => (
            <TouchableOpacity
              key={et.id}
              onPress={() => {
                /* ★직전 조건의 값을 새 조건의 값으로 물려주지 않는다★ 종전에는
                   `if (et.valueDefault)` 뿐이라, 기본값이 **없는** 가격 조건으로
                   나갈 때 RSI 30·MA 20 이 그대로 남아 ★진입가 30원·20원★ 이 됐다
                   (「가격이상 30원」은 첫 점검에서 바로 참이라 즉시 진입한다).
                   판정은 PC `pickEntryType` 과 같은 한 벌이다(`entrySwitchValue`). */
                const nextValue = entrySwitchValue(entryType, et.id, et);
                setEntryType(et.id);
                if (nextValue !== null) setEntryValue(nextValue);
              }}
              style={[styles.condBtn, entryType === et.id && styles.condBtnActive, { marginBottom: 6 }]}
            >
              <Text style={[styles.condText, entryType === et.id && styles.condTextActive]}>
                {et.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        {/* ★이 계좌에서 영영 안 도는 지표 조건★ 서버가 [등록] 에서 400 으로 거절할
            조합을 ⟪누르기 전에⟫ 같은 말로 적는다(2026-10-09 · ᵈʳᵛ-ⁱⁿᵈᵏʳᵖʰⁿ) ·
            상자·줄높이는 형제들과 ★같은 한 벌★(`dcaGateNote` ·
            `SCHEDULED_DCA_GATE_LINE_HEIGHT`)이다 — 이 줄도 «저장은 되지만 엔진이
            그대로 돌지는 않는다» 는 사실이고 145% 배율에서 여러 줄이 된다. */}
        {!!indicatorBlockNote && (
          <Text style={[styles.dcaGateNote, dcaGateLH]}>⚠️ {indicatorBlockNote}</Text>
        )}
        {ENTRY_TYPES.find((e) => e.id === entryType)?.needsValue && (
          <>
            <Text style={styles.hintText}>
              {ENTRY_TYPES.find((e) => e.id === entryType)?.valueLabel ??
                (assetClass === 'stock' ? '진입 가격' : '진입 가격')}
            </Text>
            {/* ★가격 칸에는 통화를 붙인다★ 아래 '진입 사이즈' 칸은 단위를 붙이는데
                이 가격 칸만 없었고, 예시도 국내주식이 아니면 전부 원화 코인 가격
                (`91000000`)이었다 — AAPL(약 $185)에 그 값을 넣으면 '가격이하'
                진입이 즉시 참이 돼 시장가처럼 체결된다. 단위·예시 판정은
                데스크톱 `dcaPriceUnit` 과 같은 한 벌이다(`lib/entryPriceUnit.ts`).
                RSI 임계·MA 기간은 가격이 아니라 통화를 안 붙인다. */}
            <View style={styles.row2}>
              <TextInput
                style={[styles.input, { flex: 1 }]}
                placeholder={
                  entryType === 'rsi_below' ? '예: 30' :
                  entryType === 'ma_cross_up' ? '예: 20' :
                  entryPricePlaceholder(assetClass)
                }
                placeholderTextColor={Colors.textMuted}
                value={entryValue}
                onChangeText={setEntryValue}
                keyboardType="numeric"
              />
              {entryValueIsPrice(entryType) && (
                <View style={[styles.unitBtn, { marginLeft: 6 }]}>
                  <Text style={styles.unitText}>{entryPriceUnit(assetClass)}</Text>
                </View>
              )}
            </View>
          </>
        )}

        {/* ★이 조건이 ⟪무엇을 보고⟫ 사는가★ PC 는 같은 자리에 적는데
            (`ScheduledStrategyPanel.tsx:1620`) 폰은 0곳이었다 — 「MACD골든」·
            「볼린저하단」 은 값 칸까지 사라져 ★빈 자리★ 만 남았다. 문장은 PC 짝과
            같은 한 벌이다(`lib/scheduledEntryHint` · 괄호 안 수는 엔진과 대조했다).
            ★값 칸 ⟪뒤⟫ 에 둔다★ PC 와 같은 차례라야 두 기기가 같은 꼴로 읽힌다. */}
        {!!scheduledEntryHint(entryType) && (
          <Text style={styles.hintText}>{scheduledEntryHint(entryType)}</Text>
        )}

        {/* 조건검색식 진입 — 내 조건식 중 하나를 고른다. `entry_value` 로 그 ID 가 실린다. */}
        {entryType === 'finq_condition' && (
          <>
            <Text style={styles.hintText}>
              진입에 쓸 조건검색식 — 조건이 충족되면 현재가로 매수합니다.
            </Text>
            <View style={[styles.condRow, { flexWrap: 'wrap' }]}>
              {(finqConds ?? []).map((c) => (
                <TouchableOpacity
                  key={c.id}
                  onPress={() => setFinqCondId(c.id)}
                  style={[styles.condBtn, finqCondId === c.id && styles.condBtnActive, { marginBottom: 6 }]}
                >
                  <Text style={[styles.condText, finqCondId === c.id && styles.condTextActive]}>
                    {c.name}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            {/* ★사유를 그대로 띄운다★ 목록을 못 읽은 것 · 조건식이 없는 것 · 규칙이
                빈 것은 서로 다른 사실이고, 고칠 자리도 다르다(§178). */}
            {finqBlockNote && <Text style={styles.hintText}>{finqBlockNote}</Text>}

            {/* ★가라고만 하지 않고 데려다 준다★ `push` 라 이 등록 화면은 밑에 그대로
                깔려 있고, 돌아오면 위 `focusEpoch` 가 목록을 다시 읽는다 — 방금 만든
                조건식이 곧바로 고르는 칸에 뜬다(채운 값은 하나도 안 잃는다). */}
            {showCondBuilderCta && (
              <TouchableOpacity
                onPress={() => router.push('/condition-search' as any)}
                style={styles.finqCheckBtn}
              >
                <Ionicons name="add-circle-outline" size={14} color={Colors.primary} />
                <Text style={styles.finqCheckText}>조건검색 열기 — 조건식 만들기</Text>
              </TouchableOpacity>
            )}

            {/* ★㊱ 고객이 가장 자주 오해하는 지점★ 조건식이 잡는 종목을 사 주는 게
                아니다 — 엔진(`_finq_condition_met`)은 위에 적은 종목 하나의 일봉만
                받아 그 종목이 조건에 맞는지만 본다. PC 화면도 이 말을 안 한다. */}
            <View style={styles.finqScopeBox}>
              <Text style={[styles.finqScopeText, finqScopeTextLH]}>{finqConditionSymbolScopeNote()}</Text>
            </View>

            {/* [지금 확인] — 눌렀을 때만 1회. 등록 전에 '이 종목으로 판정이 되기는
                하는가' 를 엔진과 같은 길로 물어본다. */}
            <TouchableOpacity
              onPress={onCheckFinqSymbol}
              disabled={finqCheckGate.disabled}
              style={[styles.finqCheckBtn, finqCheckGate.disabled && { opacity: 0.5 }]}
            >
              {finqSymChecking ? (
                <ActivityIndicator size="small" color={Colors.primary} />
              ) : (
                <Ionicons name="search-outline" size={14} color={Colors.primary} />
              )}
              <Text style={styles.finqCheckText}>
                {finqSymChecking ? '판정 중…' : '지금 이 종목으로 확인'}
              </Text>
            </TouchableOpacity>

            {!!finqSymError && (
              <View style={styles.symCheckBad}>
                <Text style={[styles.symCheckBadText, symCheckBadTextLH]}>
                  판정하지 못했습니다: {finqSymError}
                </Text>
              </View>
            )}
            {!!finqSymVerdict && finqSymVerdict.kind !== 'unknown' && (
              finqSymVerdict.workable ? (
                <Text style={[styles.symCheckOk, symCheckOkLH]}>{finqSymVerdict.text}</Text>
              ) : (
                <View style={styles.symCheckBad}>
                  <Text style={[styles.symCheckBadText, symCheckBadTextLH]}>{finqSymVerdict.text}</Text>
                </View>
              )
            )}
            {!!finqSymVerdict && finqSymVerdict.kind === 'unknown' && (
              <Text style={styles.symCheckMuted}>{finqSymVerdict.text}</Text>
            )}

            <Text style={styles.hintText}>
              조건검색식 진입은 미리보기를 낼 수 없습니다 — 미리보기 엔진이 받는 진입 조건은
              가격·즉시·지표까지입니다.
            </Text>
          </>
        )}

        {/* 진입 사이즈 */}
        <Text style={styles.label}>진입 사이즈 *</Text>
        <View style={styles.row2}>
          <TextInput
            style={[styles.input, { flex: 1 }]}
            placeholder={
              /* ★계약 수에 「예: 50」 을 권하지 않는다★ KOSPI200 선물 1계약의
                 명목가치는 승수 25만원(미니 5만원)이라 50계약은 수십억이다. */
              entrySizeType === 'krw' ? '예: 100000' : entrySizeType === 'shares' ? '예: 1' : '예: 50'
            }
            placeholderTextColor={Colors.textMuted}
            value={entrySizeValue}
            onChangeText={(v) => {
              // 고객이 직접 고쳤다 — 마켓 복제 판정이 이 칸을 다시 덮지 않는다.
              sizeTouchedRef.current = true;
              setSizePrefillNote('');
              setEntrySizeValue(v);
            }}
            keyboardType="numeric"
          />
          <View style={[styles.unitBtn, { marginLeft: 6 }]}>
            {/* ★단위 표기는 `lib/sizeUnitText` 한 벌만 쓴다★ 여기 있던 삼항은 그 함수의
                해외주식 갈래만 베껴 온 사본이었고, 나머지는 타입 이름을 그대로 대문자로
                찍었다 — `krw` 는 「KRW」(PC 는 「원」) · `shares` 는 「SHARES」가 된다.
                국내 선물·옵션 계좌가 `shares` 를 내기 시작하면서 그 사본이 곧 갈린다. */}
            <Text style={styles.unitText}>{sizeUnitText(entrySizeType, assetClass)}</Text>
          </View>
        </View>
        {/* ★못 넣었으면 무엇이 달라서인지 말한다(§178)★ 넣었을 때는 아무 말도 하지
            않는다 — 그때 굳이 알리면 고객이 확인할 것이 늘기만 한다.
            차수 물타기 고지와 같은 한 벌을 쓴다(새 표기를 만들지 않는다). */}
        {!!sizePrefillNote && <Text style={[styles.dcaGateNote, dcaGateLH]}>⚠️ {sizePrefillNote}</Text>}

        {/* ★등록 전에 한도를 말한다(조각 `ᵈʳᵛ-ˢᵗʳᵒʳᵈˡⁱᵐ` ㊂)★ 자리는 ⟪‹진입 사이즈› 칸
            바로 아래⟫ 다 — 고객이 고칠 값이 그 칸이고, 차수 총액 고지는 ★상세 설정을
            펴야 보이는 자리★ 라 거기 적으면 대부분의 고객에게 0픽셀이다.
            ⚠️ 는 문장이 들고 있다(PC 와 한 글자도 갈리지 않게) — 여기서 덧붙이지 않는다. */}
        {orderLimitNote && (
          <Text style={[styles.dcaGateNote, dcaGateLH]}>{orderLimitNote}</Text>
        )}

        {/* ★두 번째 한도도 같은 자리에서 말한다(조각 `ᵈˡʸˡⁱᵐᶜᵘᵐ` ㊁′)★ 자리는
            ⟪종목당 줄 바로 아래⟫ 다 — PC 네 화면과 같은 순서이고, 상자·줄높이도
            위 줄과 ★같은 한 벌★(`dcaGateNote` · `SCHEDULED_DCA_GATE_LINE_HEIGHT`)이다.
            ⚠️ 는 문장이 들고 있다(PC 와 한 글자도 갈리지 않게). */}
        {dailyOrderLimitNote && (
          <Text style={[styles.dcaGateNote, dcaGateLH]}>{dailyOrderLimitNote}</Text>
        )}

        {/* ★한도 두 줄 바로 아래가 이 줄의 자리다(조각 `ᵈʳᵛ-ˢᵗʳᶜᵃˢʰᵖʰⁿ`)★ 고객이 고칠
            값이 바로 위 ‹진입 사이즈› 칸이고, PC 짝도 같은 ⚠ 묶음의 맨 아래다.
            상자·줄높이는 위 두 줄과 ★같은 한 벌★ 이다(`dcaGateNote` ·
            `SCHEDULED_DCA_GATE_LINE_HEIGHT`). ⚠️ 는 문장이 들고 있다. */}
        {cashShortNote && (
          <Text style={[styles.dcaGateNote, dcaGateLH]}>{cashShortNote}</Text>
        )}

        {/* 매도 조건 */}
        <Text style={styles.label}>매도 조건 *</Text>
        <View style={styles.row2}>
          <View style={[styles.exitBox, { flex: 1 }]}>
            <Text style={styles.exitLabel}>목표 수익률 (TP)</Text>
            <View style={styles.exitRow}>
              <Text style={styles.exitSign}>+</Text>
              <TextInput
                style={styles.exitInput}
                value={tpPct}
                onChangeText={setTpPct}
                keyboardType="numeric"
              />
              <Text style={styles.exitSign}>%</Text>
            </View>
          </View>
          <View style={[styles.exitBox, { flex: 1, marginLeft: 6 }]}>
            <Text style={styles.exitLabel}>손절률 (SL)</Text>
            <View style={styles.exitRow}>
              <Text style={[styles.exitSign, { color: Colors.error }]}>-</Text>
              <TextInput
                style={styles.exitInput}
                value={slPct}
                onChangeText={setSlPct}
                keyboardType="numeric"
              />
              <Text style={styles.exitSign}>%</Text>
            </View>
          </View>
        </View>

        {/* 넣은 값이 엔진에서 **아예 평가되지 않는** 경우를 그 자리에서 말한다.
            실엔진은 `change_pct >= (take_profit_pct or 999)` ·
            `change_pct <= -abs(stop_loss_pct or 999)` 라 값이 0 이면 그 조건이
            **영원히 안 걸린다.** 칸을 지우면 `Number('') === 0` 이고 백엔드에는
            하한 제약이 없어 422 도 안 난다 — 여태 폰 고객은 손절 없는 포지션을
            등록하고도 어디서도 그 사실을 볼 수 없었다.
            ★기본값(2.0/1.5)을 그대로 둔 고객에게는 한 글자도 안 뜬다.★
            ★값을 몰래 바꾸지 않는다★ 보내는 값은 입력한 그대로다(§178). */}
        {exitNotes.map((n) => (
          <Text key={n} style={[styles.exitGateNote, exitGateLH]}>⚠️ {n}</Text>
        ))}

        {/* 트레일링 */}
        <View style={styles.toggleRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.toggleLabel}>트레일링 스탑 (선택)</Text>
            <Text style={styles.toggleHint}>+N% 도달 후 고점 대비 -M% 떨어지면 매도</Text>
          </View>
          <Switch
            value={useTrailing}
            onValueChange={setUseTrailing}
            trackColor={{ false: Colors.neutral, true: Colors.warning }}
          />
        </View>
        {useTrailing && (
          <View style={styles.row2}>
            <View style={[styles.exitBox, { flex: 1 }]}>
              <Text style={styles.exitLabel}>활성 트리거</Text>
              <View style={styles.exitRow}>
                <Text style={styles.exitSign}>+</Text>
                <TextInput style={styles.exitInput} value={trailArm} onChangeText={setTrailArm} keyboardType="numeric" />
                <Text style={styles.exitSign}>%</Text>
              </View>
            </View>
            <View style={[styles.exitBox, { flex: 1, marginLeft: 6 }]}>
              <Text style={styles.exitLabel}>트레일 거리</Text>
              <View style={styles.exitRow}>
                <Text style={[styles.exitSign, { color: Colors.error }]}>-</Text>
                <TextInput style={styles.exitInput} value={trailDist} onChangeText={setTrailDist} keyboardType="numeric" />
                <Text style={styles.exitSign}>%</Text>
              </View>
            </View>
          </View>
        )}
        {/* ★스위치가 켜진 것만 보고 등록하면 안 도는 보호장치를 믿게 된다★ 제대로
            넣은 고객(둘 다 0 초과)에게는 한 글자도 안 뜬다 — 판정은 `trailingGate.ts`. */}
        {trailGateNote && <Text style={[styles.trailGateNote, exitGateLH]}>⚠️ {trailGateNote}</Text>}

        {/* 시장가 청산 */}
        <View style={styles.toggleRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.toggleLabel}>매도는 시장가</Text>
            <Text style={styles.toggleHint}>체결 우선 (권장). 끄면 마지막 가격 지정가</Text>
          </View>
          <Switch
            value={marketExit}
            onValueChange={setMarketExit}
            trackColor={{ false: Colors.neutral, true: Colors.primary }}
          />
        </View>
        {/* ★끈 순간 ⟪그래서 어떻게 되는가⟫ 를 말한다★ 위 힌트는 「끄면 마지막 가격
            지정가」 까지만 적어 ⟪익절선에 닿아도 체결되지 않고 보유가 남을 수 있다⟫ 를
            0글자로 두었다. 켜 둔 고객(기본값)에게는 0픽셀이다 — 글자·판정은
            `src/lib/marketExitFieldNote.ts` 한 벌에서 온다(여기서 베껴 적지 않는다). */}
        {!!marketExitFieldNote(marketExit) && (
          <Text style={[styles.holdGateNote, exitGateLH]}>
            ⚠️ {marketExitFieldNote(marketExit)}
          </Text>
        )}

        {/* ── 고급 전략 (구버전 이식) ───────────────────────────── */}
        <View style={styles.advHeader}>
          <Ionicons name="options-outline" size={16} color={Colors.primary} />
          <Text style={styles.advHeaderText}>고급 전략 (선택)</Text>
        </View>

        {/* 차수 물타기 (DCA) */}
        <View style={styles.toggleRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.toggleLabel}>차수 물타기 (분할 매수)</Text>
            <Text style={styles.toggleHint}>하락 시 추가 매수로 평단가를 낮춥니다</Text>
          </View>
          <Switch
            value={dcaEnabled}
            onValueChange={setDcaEnabled}
            trackColor={{ false: Colors.neutral, true: Colors.primary }}
          />
        </View>
        {dcaEnabled && (
          <View style={styles.row2}>
            <View style={[styles.exitBox, { flex: 1 }]}>
              <Text style={styles.exitLabel}>최대 차수</Text>
              <View style={styles.exitRow}>
                <TextInput style={styles.exitInput} value={dcaMaxTiers} onChangeText={setDcaMaxTiers} keyboardType="numeric" />
                <Text style={styles.exitSign}>차</Text>
              </View>
            </View>
            <View style={[styles.exitBox, { flex: 1, marginLeft: 6 }]}>
              <Text style={styles.exitLabel}>하락 트리거</Text>
              <View style={styles.exitRow}>
                <Text style={[styles.exitSign, { color: Colors.loss }]}>-</Text>
                <TextInput style={styles.exitInput} value={dcaDropPct} onChangeText={setDcaDropPct} keyboardType="numeric" />
                <Text style={styles.exitSign}>%</Text>
              </View>
            </View>
            <View style={[styles.exitBox, { flex: 1, marginLeft: 6 }]}>
              <Text style={styles.exitLabel}>차수 배수</Text>
              <View style={styles.exitRow}>
                <Text style={styles.exitSign}>×</Text>
                <TextInput style={styles.exitInput} value={dcaMultiplier} onChangeText={setDcaMultiplier} keyboardType="numeric" />
              </View>
            </View>
          </View>
        )}
        {/* ★진입 사이즈는 1차 투입금일 뿐이다★ 차수 물타기를 켜면 엔진이 차수마다
            배수를 곱해 **추가로** 매수한다 — 1회 100,000원·3차·배수2 는 실제로
            700,000원이다. 그 총액이 폼 어디에도 없어 고객은 자기가 거는 돈의
            액수를 모른 채 등록 버튼을 눌렀다. 계산·침묵 조건은 `dcaPlan.ts`. */}
        {dcaEnabled && dcaTotalNote && (
          <Text style={[styles.dcaTotalNote, dcaTotalLH]}>⚠️ {dcaTotalNote}</Text>
        )}
        {/* ★그 총액이 고객이 적어 둔 상한을 넘는가 — 누르기 전에 말한다★
            (조각 `ᵈʳᵛ-ᵈᶜᵃᶜᵃᵖᶠʳᵐ`) 판정·침묵은 목록 카드와 ⟪한 벌⟫ 이고
            (`dcaPlan.dcaCapOverrunNote`) 줄높이는 ★바로 위 총액 줄과 같은 한 벌★
            (`dcaTotalLH`)이다 — 같은 자리에 잇달아 서는 같은 크기의 글이다.
            ★`dcaEnabled` 로 가리지 않는다★ 물타기를 끈 회도 1차 투입금 하나로
            상한을 넘을 수 있고, 그 회에는 위 총액 줄이 ★없다★. */}
        {dcaCapNote ? <Text style={[styles.dcaTotalNote, dcaTotalLH]}>⚠️ {dcaCapNote}</Text> : null}
        {/* ★총액 줄이 조용히 사라지면 '화면이 안 뜨네' 로 읽힌다★ 하락 트리거가 0 이면
            엔진은 2차 이후를 사지 않는다 — 3차로 등록해도 1차짜리다. PC 등록 폼은
            이미 같은 자리에서 말하고 있었다(`dcaDropGateNote`). */}
        {dcaGateNote && <Text style={[styles.dcaGateNote, dcaGateLH]}>⚠️ {dcaGateNote}</Text>}
        {/* ★서버가 거절할 값을 누르기 전에 말한다★ 하락 트리거·차수 배수는 폼이
            다듬지 않아 범위 밖이면 422 가 난다 — 판정·근거는 `src/lib/dcaEntry.ts`. */}
        {!!dcaEntryNote({ enabled: dcaEnabled, dropPct: dcaDropPct, multiplier: dcaMultiplier }) && (
          <Text style={[styles.dcaGateNote, dcaGateLH]}>
            ⚠️ {dcaEntryNote({ enabled: dcaEnabled, dropPct: dcaDropPct, multiplier: dcaMultiplier })}
          </Text>
        )}

        {/* 절반매도 */}
        <View style={styles.toggleRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.toggleLabel}>절반 익절 (분할 매도)</Text>
            <Text style={styles.toggleHint}>평단 대비 +N% 도달 시 절반 먼저 매도</Text>
          </View>
          <Switch
            value={halfSellEnabled}
            onValueChange={setHalfSellEnabled}
            trackColor={{ false: Colors.neutral, true: Colors.success }}
          />
        </View>
        {halfSellEnabled && (
          <View style={styles.row2}>
            <View style={[styles.exitBox, { flex: 1 }]}>
              <Text style={styles.exitLabel}>절반매도 목표</Text>
              <View style={styles.exitRow}>
                <Text style={[styles.exitSign, { color: Colors.profit }]}>+</Text>
                <TextInput style={styles.exitInput} value={halfSellPct} onChangeText={setHalfSellPct} keyboardType="numeric" />
                <Text style={styles.exitSign}>%</Text>
              </View>
            </View>
          </View>
        )}
        {/* 등록 버튼을 누르기 전에 같은 화면에서 말한다 — 아래 보유선 고지와 같은 한 벌.
            제대로 넣은 고객에게는 뜨지 않는다. */}
        {!!halfSellEntryNote({ enabled: halfSellEnabled, halfSellPct }) && (
          <Text style={[styles.holdGateNote, exitGateLH]}>
            ⚠️ {halfSellEntryNote({ enabled: halfSellEnabled, halfSellPct })}
          </Text>
        )}
        {/* ★절반매도가 영영 0주가 되는 수량★ 을 [등록] 누르기 전에 말한다 — 위 고지와
            ★같은 상자·같은 줄높이★ 다(새 색·새 상자 0개). 막지 않는다: 수량 1주 전략은
            서버가 받고 익절·손절은 계속 돈다 — 안 도는 것은 절반매도 하나다.
            판정·침묵 규칙은 `src/lib/halfSellQtyFloor.ts` 한 벌이고 시험이 못 박는다.
            ★위 고지가 말하는 회에는 서지 않는다★ 그때는 절반익절 값 자체가 안 실린다. */}
        {!halfSellEntryNote({ enabled: halfSellEnabled, halfSellPct }) &&
          !!halfSellQtyFloorNote({
            halfSellEnabled,
            sizeType: entrySizeType,
            sizeValue: entrySizeValue,
            assetClass,
            dcaEnabled,
            splitEnabled,
          }) && (
            <Text style={[styles.holdGateNote, exitGateLH]}>
              ⚠️{' '}
              {halfSellQtyFloorNote({
                halfSellEnabled,
                sizeType: entrySizeType,
                sizeValue: entrySizeValue,
                assetClass,
                dcaEnabled,
                splitEnabled,
              })}
            </Text>
          )}
        {/* ★절반이 거래소 최소 주문금액에 못 미치면 ⟪그 선 위에서 익절이 안 나간다⟫★
            위 두 고지는 ⟪값이 실리는가⟫·⟪0주가 되는가⟫ 를, 이 줄은 ⟪그 금액이 거래소를
            통과하는가⟫ 를 말한다 — ★같은 상자·같은 줄높이★ 다(새 색·새 상자 0개).
            판정은 위 `halfSellMinOrderNote` 에 있고 막지 않는다(등록은 된다).
            ★위 고지가 말하는 회에는 서지 않는다★ 그때는 절반익절 값 자체가 안 실린다. */}
        {!halfSellEntryNote({ enabled: halfSellEnabled, halfSellPct }) && !!halfSellMinOrderNote && (
          <Text style={[styles.holdGateNote, exitGateLH]}>
            ⚠️ {halfSellMinOrderNote}
          </Text>
        )}

        {/* 보유선 */}
        <View style={styles.toggleRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.toggleLabel}>보유선 (손절 대체)</Text>
            <Text style={styles.toggleHint}>이 선 위에서는 버티고, 이하로 내려가면 청산</Text>
          </View>
          <Switch
            value={holdLineEnabled}
            onValueChange={(v) => {
              /* 자동보유선과 상호배타 — 엔진이 auto_hold 분기에서 곧바로 return 해
                 보유선을 아예 평가하지 않는다(`scheduled_strategy_engine.py:3002~3030`).
                 둘 다 켜 두면 화면은 보유선이 돈다고 말하는데 실제로는 안 돈다. */
              setHoldLineEnabled(v);
              if (v) setAutoHoldEnabled(false);
            }}
            trackColor={{ false: Colors.neutral, true: Colors.warning }}
          />
        </View>
        {holdLineEnabled && (
          <View style={styles.row2}>
            <View style={[styles.exitBox, { flex: 1 }]}>
              <Text style={styles.exitLabel}>보유선</Text>
              <View style={styles.exitRow}>
                <Text style={[styles.exitSign, { color: Colors.loss }]}>-</Text>
                <TextInput style={styles.exitInput} value={holdLinePct} onChangeText={setHoldLinePct} keyboardType="numeric" />
                <Text style={styles.exitSign}>%</Text>
              </View>
            </View>
          </View>
        )}
        {/* 등록 버튼을 누르기 전에 같은 화면에서 말한다 — 위 트레일링·물타기 고지와
            같은 경고색 한 벌. 제대로 넣은 고객에게는 뜨지 않는다. */}
        {!!holdLineEntryNote({ enabled: holdLineEnabled, holdLinePct }) && (
          <Text style={[styles.holdGateNote, exitGateLH]}>
            ⚠️ {holdLineEntryNote({ enabled: holdLineEnabled, holdLinePct })}
          </Text>
        )}

        {/* 자동보유선 — PC 폼의 [보유선 → 자동보유선]과 같은 규칙이다. 폰에는 이 칸이
            아예 없어서 폰 고객은 켤 수가 없었다(전략마켓에서 자동보유선 템플릿을 복제해도
            옮겨 적을 곳이 없었다). 보유선과 상호배타로 둔다. */}
        <View style={styles.toggleRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.toggleLabel}>자동보유선 (계단식 익절)</Text>
            <Text style={styles.toggleHint}>목표가마다 남은 보유의 일부를 팔고 목표가를 올립니다 · 되밀리면 전량 청산</Text>
          </View>
          <Switch
            value={autoHoldEnabled}
            onValueChange={(v) => {
              setAutoHoldEnabled(v);
              if (v) setHoldLineEnabled(false);
            }}
            trackColor={{ false: Colors.neutral, true: Colors.warning }}
          />
        </View>
        {autoHoldEnabled && (
          <View style={styles.row2}>
            <View style={[styles.exitBox, { flex: 1 }]}>
              <Text style={styles.exitLabel}>첫 목표가</Text>
              <View style={styles.exitRow}>
                <Text style={[styles.exitSign, { color: Colors.profit }]}>+</Text>
                <TextInput style={styles.exitInput} value={autoHoldFirst} onChangeText={setAutoHoldFirst} keyboardType="numeric" />
                <Text style={styles.exitSign}>%</Text>
              </View>
            </View>
            <View style={[styles.exitBox, { flex: 1, marginLeft: 6 }]}>
              <Text style={styles.exitLabel}>상향 스텝</Text>
              <View style={styles.exitRow}>
                <Text style={[styles.exitSign, { color: Colors.profit }]}>+</Text>
                <TextInput style={styles.exitInput} value={autoHoldStep} onChangeText={setAutoHoldStep} keyboardType="numeric" />
                <Text style={styles.exitSign}>%</Text>
              </View>
            </View>
            <View style={[styles.exitBox, { flex: 1, marginLeft: 6 }]}>
              <Text style={styles.exitLabel}>매도비중</Text>
              <View style={styles.exitRow}>
                <TextInput style={styles.exitInput} value={autoHoldScale} onChangeText={setAutoHoldScale} keyboardType="numeric" />
                <Text style={styles.exitSign}>%</Text>
              </View>
            </View>
          </View>
        )}
        {/* ★위 토글 힌트의 「되밀리면 전량 청산」 이 ⟪몇 %에서⟫ 인지 폰도 0글자였다★
            첫 목표에 닿는 순간 생기는 선은 바로 위 두 칸으로 이미 정해진다
            (`first - step` · 엔진 `scheduled_strategy_engine.py:4811`). 기본값(3/3)에서
            그 선은 **본전(0%)** 이고 상향 스텝을 첫 목표가보다 크게 적으면 **손실 구간**이다 —
            자동보유선을 켜면 목표선·절반매도·트레일링·보유선이 모두 평가되지 않고 하드
            손절만 병행하므로 등록 전에 봐야 하는 숫자다. 문장은 PC 와 한 벌이고
            `check_qty_text_parity.py` 가 대조한다. */}
        {!!autoHoldFirstFloorNote(autoHoldFloorIn) && (
          <Text style={[styles.holdGateNote, exitGateLH,
                        (autoHoldFloorPct(autoHoldFloorIn) ?? 0) < 0 ? { color: Colors.loss } : null]}>
            ⚠️ {autoHoldFirstFloorNote(autoHoldFloorIn)}
          </Text>
        )}
        {/* ★계단 한 단계가 거래소 최소 주문금액에 못 미치면 그 단계에서 멈춘다★
            위 줄은 ⟪되밀림 전량청산선⟫ 을, 이 줄은 ⟪그 계단이 거래소를 통과하는가⟫ 를
            말한다. 판정·문장은 PC 등록폼과 ⟪같은 한 벌⟫ 이고 위 `autoHoldMinOrderNote`
            에 있다 — 문턱이 없는 자산군·안 켠 회는 0픽셀이다. */}
        {!!autoHoldMinOrderNote && (
          <Text style={[styles.holdGateNote, exitGateLH]}>
            ⚠️ {autoHoldMinOrderNote}
          </Text>
        )}
        {/* 켜는 순간 위 목표선·절반매도·트레일링이 돌지 않게 된다 — 등록하기 전에
            같은 화면에서 말한다(전략마켓 상세가 쓰는 것과 **같은 문장**이다). */}
        {!!autoHoldNote({
          enabled: autoHoldEnabled,
          firstPct: Number(autoHoldFirst),
          stepPct: Number(autoHoldStep),
          scalePct: Number(autoHoldScale),
        }) && (
          <Text style={[styles.holdGateNote, exitGateLH]}>
            ⚠️ {autoHoldNote({
              enabled: autoHoldEnabled,
              firstPct: Number(autoHoldFirst),
              stepPct: Number(autoHoldStep),
              scalePct: Number(autoHoldScale),
            })}
          </Text>
        )}
        {!!autoHoldEntryNote({
          enabled: autoHoldEnabled,
          firstPct: autoHoldFirst,
          stepPct: autoHoldStep,
          scalePct: autoHoldScale,
        }) && (
          <Text style={[styles.holdGateNote, exitGateLH]}>
            ⚠️ {autoHoldEntryNote({
              enabled: autoHoldEnabled,
              firstPct: autoHoldFirst,
              stepPct: autoHoldStep,
              scalePct: autoHoldScale,
            })}
          </Text>
        )}

        {/* 반복매매 */}
        <View style={styles.toggleRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.toggleLabel}>반복매매</Text>
            <Text style={styles.toggleHint}>청산 후 만료 전까지 자동으로 다시 시작 (0 = 무제한)</Text>
          </View>
          <Switch
            value={recursive}
            onValueChange={setRecursive}
            trackColor={{ false: Colors.neutral, true: Colors.primary }}
          />
        </View>
        {recursive && (
          <View style={styles.row2}>
            <View style={[styles.exitBox, { flex: 1 }]}>
              <Text style={styles.exitLabel}>최대 반복 횟수</Text>
              <View style={styles.exitRow}>
                <TextInput style={styles.exitInput} value={recursiveMax} onChangeText={setRecursiveMax} keyboardType="numeric" placeholder="0" placeholderTextColor={Colors.textPlaceholder} />
                <Text style={styles.exitSign}>회</Text>
              </View>
            </View>
          </View>
        )}
        {/* ★서버가 거절할 값을 누르기 전에 말한다★ 이 칸은 폼이 하한만 다듬어
            101 회·소수가 그대로 실린다 — 판정·근거는 `src/lib/splitRecursiveEntry.ts`. */}
        {!!recursiveEntryNote({ enabled: recursive, maxCycles: recursiveMax }) && (
          <Text style={[styles.dcaGateNote, dcaGateLH]}>
            ⚠️ {recursiveEntryNote({ enabled: recursive, maxCycles: recursiveMax })}
          </Text>
        )}

        {/* 종가매수/종가매도 — 국내주식만. 서버가 동시 사용을 400 으로 거부하므로
            (`scheduled_strategy.py:811`) 하나를 켜면 다른 하나를 끈다(PC 와 같다). */}
        {assetClass === 'stock' && (
          <>
            <View style={styles.toggleRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.toggleLabel}>종가 매수 (종가 진입)</Text>
                <Text style={styles.toggleHint}>장 마감 시각 창(15분) 안에 시장가로 진입</Text>
              </View>
              <Switch
                value={buyAtClose}
                onValueChange={(v) => { setBuyAtClose(v); if (v) setSellAtClose(false); }}
                trackColor={{ false: Colors.neutral, true: Colors.profit }}
              />
            </View>
            <View style={styles.toggleRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.toggleLabel}>종가 청산 (데이트레이딩)</Text>
                <Text style={styles.toggleHint}>장 마감 시각에 보유분 시장가 청산</Text>
              </View>
              <Switch
                value={sellAtClose}
                onValueChange={(v) => { setSellAtClose(v); if (v) setBuyAtClose(false); }}
                trackColor={{ false: Colors.neutral, true: Colors.loss }}
              />
            </View>
            {/* ★종가매수를 켜도 이 칸이 나와야 한다★ 엔진은 이 시각을 종가매수의
                **매수 시각**으로 쓴다(`engine:2825`). 안 보여 주면 언제 사는지
                모르는 채 등록하게 된다. */}
            {(sellAtClose || buyAtClose) && (
              <View style={styles.row2}>
                <View style={[styles.exitBox, { flex: 1 }]}>
                  <Text style={styles.exitLabel}>마감 시각 (KST)</Text>
                  <View style={styles.exitRow}>
                    <TextInput style={styles.exitInput} value={closeTime} onChangeText={setCloseTime} placeholder="15:20" placeholderTextColor={Colors.textPlaceholder} />
                  </View>
                </View>
              </View>
            )}
            {/* ★칸 바로 아래에서 말한다★ 엔진은 이 문자열을 그대로 쪼개 쓰고 그 날
                실제 마감(`special_hours`)을 보는 자리가 0곳이다 — 등록된 뒤에는 목록·
                마켓 상세가 이미 같은 문장을 달고 있었는데(`baa514053`·`c92c8de62`)
                ★시각을 고를 수 있는 이 칸만 0글자★ 였다. 판정·문구는
                `src/lib/closeTimeEntry.ts` 한 벌이다 — 여기서 베껴 적지 않는다. */}
            {!!closeTimeEntryFixedTimeNote({ assetClass, sellAtClose, buyAtClose }) && (
              <Text style={[styles.holdGateNote, exitGateLH]}>
                {/* ★⚠️ 가 아니다★ 고객이 고친 것이 아니라 ⟪이렇게 돈다⟫ 는 사실이라
                    같은 사실을 적는 BACKLOG·목록과 같은 🕒 를 쓴다. */}
                🕒 {closeTimeEntryFixedTimeNote({ assetClass, sellAtClose, buyAtClose })}
              </Text>
            )}
          </>
        )}
        {/* ★`assetClass === 'stock'` 밖에 둔다★ 국내주식에서 종가매수를 켜 두고
            다른 자산군 인스턴스로 바꾸면 토글은 화면에서 사라지는데 상태는 남는다 —
            그때 '등록에 안 실린다' 를 말해 주지 않으면 켠 줄 알고 등록한다(§178). */}
        {!!buyAtCloseEntryNote({
          assetClass,
          buyAtClose,
          entryConditionLabel: ENTRY_TYPES.find((e) => e.id === entryType)?.label,
          closeTime,
        }) && (
          <Text style={[styles.holdGateNote, exitGateLH]}>
            ⚠️ {buyAtCloseEntryNote({
              assetClass,
              buyAtClose,
              entryConditionLabel: ENTRY_TYPES.find((e) => e.id === entryType)?.label,
              closeTime,
            })}
          </Text>
        )}
        {/* ★`assetClass === 'stock'` 밖에 둔다★ 마감 시각은 토글·자산군과 무관하게
            항상 실리므로, 칸이 접혀 있거나 아예 안 보일 때도 여기서 말해 줘야
            고객이 왜 등록이 막혔는지 안다. 제대로 넣은 고객에게는 뜨지 않는다. */}
        {!!closeTimeEntryNote({ assetClass, sellAtClose, buyAtClose, closeTime }) && (
          <Text style={[styles.holdGateNote, exitGateLH]}>
            ⚠️ {closeTimeEntryNote({ assetClass, sellAtClose, buyAtClose, closeTime })}
          </Text>
        )}

        {/* 분할매수/매도 */}
        <View style={styles.toggleRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.toggleLabel}>분할 매수/매도 (TWAP)</Text>
            <Text style={styles.toggleHint}>수량을 여러 번에 나눠 일정 간격으로 체결</Text>
          </View>
          <Switch
            value={splitEnabled}
            onValueChange={setSplitEnabled}
            trackColor={{ false: Colors.neutral, true: Colors.buttonBuy }}
          />
        </View>
        {splitEnabled && (
          <>
            <View style={styles.row2}>
              <View style={[styles.exitBox, { flex: 1 }]}>
                <Text style={styles.exitLabel}>매수 분할 횟수</Text>
                <View style={styles.exitRow}>
                  <TextInput style={styles.exitInput} value={splitBuyCount} onChangeText={setSplitBuyCount} keyboardType="numeric" placeholder="3" placeholderTextColor={Colors.textPlaceholder} />
                </View>
              </View>
              <View style={[styles.exitBox, { flex: 1 }]}>
                <Text style={styles.exitLabel}>매수 간격 (초)</Text>
                <View style={styles.exitRow}>
                  <TextInput style={styles.exitInput} value={splitBuyInterval} onChangeText={setSplitBuyInterval} keyboardType="numeric" placeholder="30" placeholderTextColor={Colors.textPlaceholder} />
                </View>
              </View>
            </View>
            <View style={styles.row2}>
              <View style={[styles.exitBox, { flex: 1 }]}>
                <Text style={styles.exitLabel}>매도 분할 횟수</Text>
                <View style={styles.exitRow}>
                  <TextInput style={styles.exitInput} value={splitSellCount} onChangeText={setSplitSellCount} keyboardType="numeric" placeholder="2" placeholderTextColor={Colors.textPlaceholder} />
                </View>
              </View>
              <View style={[styles.exitBox, { flex: 1 }]}>
                <Text style={styles.exitLabel}>매도 간격 (초)</Text>
                <View style={styles.exitRow}>
                  <TextInput style={styles.exitInput} value={splitSellInterval} onChangeText={setSplitSellInterval} keyboardType="numeric" placeholder="30" placeholderTextColor={Colors.textPlaceholder} />
                </View>
              </View>
            </View>
            {/* ★등록되는 조각 수를 누르기 전에 말한다★ 두 횟수 칸은 폼이 상·하한을 깎아
                싣는다 — `50`→20 · 빈칸·`0`·음수→1회(나누지 않고 한 번에) 로 ⟪조용히 성공⟫
                하고 `3.5` 는 범위 안인데도 서버가 422 로 거절한다.
                판정·근거는 `src/lib/splitCountEntry.ts`. 1~20 정수를 적은 고객에게는 0픽셀. */}
            {!!splitCountEntryNote({ enabled: splitEnabled, buyCount: splitBuyCount, sellCount: splitSellCount }) && (
              <Text style={[styles.dcaGateNote, dcaGateLH]}>
                ⚠️ {splitCountEntryNote({ enabled: splitEnabled, buyCount: splitBuyCount, sellCount: splitSellCount })}
              </Text>
            )}
            {/* ★이 조각이 거래소 최소 주문금액에 못 미치면 ⟪익절·손절이 걸려도 안 팔린다⟫★
                위 줄은 ⟪몇 조각으로 실리는가⟫ 를, 이 줄은 ⟪그 조각이 거래소를 통과하는가⟫ 를
                말한다. PC 등록폼과 ⟪같은 한 벌⟫ 이고 판정은 위 `exitMinOrderNote` 에 있다. */}
            {!!exitMinOrderNote && (
              <Text style={[styles.dcaGateNote, dcaGateLH]}>
                ⚠️ {exitMinOrderNote}
              </Text>
            )}
            {/* ★서버가 거절할 값과 ⟪조용히 다른 수가 실리는⟫ 값을 둘 다 누르기 전에 말한다★
                두 간격 칸은 폼이 하한만 다듬어 7200 초·소수는 그대로 실려 422 가 되고,
                거꾸로 `0`(간격 없이)→★30초★ · `-5`·`0.5`→★1초★ 는 ⟪조용히 등록 성공⟫
                한다(2026-10-08 · 조각 `ᵈʳᵛ-ˢᵖˡˢᵉᶜᵘᵈ`) — 판정·근거는
                `src/lib/splitRecursiveEntry.ts`. 1~3600 정수를 적은 고객에게는 0픽셀. */}
            {!!splitIntervalEntryNote({ enabled: splitEnabled, buyIntervalSec: splitBuyInterval, sellIntervalSec: splitSellInterval }) && (
              <Text style={[styles.dcaGateNote, dcaGateLH]}>
                ⚠️ {splitIntervalEntryNote({ enabled: splitEnabled, buyIntervalSec: splitBuyInterval, sellIntervalSec: splitSellInterval })}
              </Text>
            )}
            {/* ★이 설정이 ⟪하루 장에 다 나가는가⟫ — 위 두 줄과 다른 것을 말한다★
                위는 ⟪몇 조각·몇 초가 실리는가⟫ 이고, 이 줄은 ⟪그 조각들이 오늘 접수 창
                안에 다 들어가는가⟫ 다. 넘치면 남은 조각이 다음 거래일로 넘어가고 그 며칠
                동안 익절·손절이 평가되지 않는다. 판정·문장은 `src/lib/scheduledVenue.ts`
                의 `scheduledSplitBuySessionNote` 한 벌에 있다(화면에 `if` 0건). */}
            {!!splitBuySessionNote && (
              <Text style={[styles.dcaGateNote, dcaGateLH]}>⚠️ {splitBuySessionNote}</Text>
            )}
          </>
        )}

        {/* 신용거래 — 국내주식만 */}
        {assetClass === 'stock' && (
          <View style={styles.toggleRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.toggleLabel}>신용융자 매수 (레버리지)</Text>
              <Text style={[styles.toggleHint, { color: Colors.loss }]}>⚠️ 증거금 대비 초과 매수 — 손실 확대 위험. 실계좌 신용약정 필요</Text>
            </View>
            <Switch
              value={useCredit}
              onValueChange={setUseCredit}
              trackColor={{ false: Colors.neutral, true: Colors.loss }}
            />
          </View>
        )}

        {/* 만료 */}
        <Text style={styles.label}>유효기간 (일) *</Text>
        <View style={styles.row2}>
          <TextInput
            style={[styles.input, { flex: 1 }]}
            value={expireDays}
            onChangeText={setExpireDays}
            keyboardType="numeric"
          />
          <Text style={[styles.unitText, { marginLeft: 10, alignSelf: 'center' }]}>
            일 (최대 30)
          </Text>
        </View>
        {/* ★누르기 전에 같은 화면에서 말한다★ 위 트레일링·물타기·분할 고지와 같은
            경고색 한 벌이다. 1~30 의 정수를 넣은 고객에게는 한 글자도 안 뜬다. */}
        {!!expireDaysEntryNote(expireDays) && (
          <Text style={[styles.holdGateNote, exitGateLH]}>
            ⚠️ {expireDaysEntryNote(expireDays)}
          </Text>
        )}

        {/* 법적 동의 (★ 필수) — ★못 읽은 문서에는 동의를 받지 않는다★
            판정은 `scheduledConsentGate` 한 벌이다(여기에 규칙을 두지 않는다). */}
        <View style={styles.consentBox}>
          <Text style={styles.consentTitle}>📜 법적 사전 동의 *</Text>
          <View style={styles.consentTextBox}>
            {consentView.body ? (
              <Text style={[styles.consentText, consentTextLH]}>{consentView.body}</Text>
            ) : (
              // ★문서 칸에는 문서만★ 못 읽은 사유는 아래 실패 상자에서 말한다.
              <Text style={[styles.consentPending, consentPendingLH]}>동의 문구 로딩 중...</Text>
            )}
          </View>
          {consentView.failNote && (
            <View style={styles.consentFailBox}>
              <Text style={[styles.consentFailText, consentFailTextLH]}>{consentView.failNote}</Text>
              {consentView.canRetry && (
                <TouchableOpacity
                  style={styles.consentRetryBtn}
                  onPress={() => {
                    setConsentError(null);
                    setConsentRetry((n) => n + 1);
                  }}
                >
                  <Ionicons name="refresh" size={14} color={Colors.primary} />
                  <Text style={styles.consentRetryText}>다시 읽기</Text>
                </TouchableOpacity>
              )}
            </View>
          )}
          <TouchableOpacity
            style={styles.consentCheckRow}
            onPress={() => {
              // 읽지 못한 문서에 «동의» 를 남기지 않는다 — 왜 못 하는지 그대로 말한다.
              if (!consentView.canAccept) {
                Alert.alert('아직 동의하실 수 없습니다', consentView.blockReason ?? '');
                return;
              }
              setConsentAccepted(!consentAccepted);
            }}
          >
            <View style={[
              styles.checkbox,
              consentAccepted && styles.checkboxOn,
              !consentView.canAccept && styles.checkboxBlocked,
            ]}>
              {consentAccepted && <Ionicons name="checkmark" size={14} color="#fff" />}
            </View>
            <Text style={[
              styles.checkLabel,
              !consentView.canAccept && styles.checkLabelBlocked,
            ]}>위 내용에 동의합니다.</Text>
          </TouchableOpacity>
          <TextInput
            style={styles.signatureInput}
            placeholder="서명 (이름 입력) *"
            placeholderTextColor={Colors.textMuted}
            value={signature}
            onChangeText={setSignature}
          />
          <Text style={styles.consentHint}>
            등록 시 IP/타임스탬프 + 서명이 영구 기록됩니다 (감사 추적).
          </Text>
        </View>

        {/* 미리보기 + 제출 (v10.5) */}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TouchableOpacity
            style={[styles.previewBtn, (previewing || !!previewBlockNote) && { opacity: 0.5 }]}
            disabled={previewing || !!previewBlockNote}
            onPress={onPreview}
          >
            {previewing ? (
              <ActivityIndicator color={Colors.primary} />
            ) : (
              <>
                <Ionicons name="analytics" size={18} color={Colors.primary} />
                <Text style={styles.previewText}>30일 미리보기</Text>
              </>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.submitBtn,
              { flex: 1.6 },
              (submitting || !consentAccepted) && { opacity: 0.5 },
            ]}
            disabled={submitting || !consentAccepted}
            onPress={onSubmit}
          >
            {submitting ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <>
                <Ionicons name="checkmark-circle" size={18} color="#fff" />
                <Text style={styles.submitText}>전략 등록</Text>
              </>
            )}
          </TouchableOpacity>
        </View>

        {/* ★누르기 전에 말한다★ 이 계좌는 과거 일봉을 받아올 곳이 없어 눌러도 숫자가
            0개다 — 서버가 돌려주는 그 문장을 버튼 바로 아래에 둔다
            (2026-10-09 · ᵈʳᵛ-ⁱⁿᵈᵏʳᵖʰⁿᵛ · PC 짝 `6a44c1a37` 과 같은 자리·같은 말) ·
            버튼은 같이 잠긴다 — 눌러도 이 문장으로 끝나므로 같은 말을 두 번 읽히지 않는다.
            상자·줄높이는 형제들과 ★같은 한 벌★(`dcaGateNote` ·
            `SCHEDULED_DCA_GATE_LINE_HEIGHT`)이다 — 이 문장은 180자가 넘어 145% 에서
            여러 줄이 된다. */}
        {!!previewBlockNote && (
          <Text style={[styles.dcaGateNote, dcaGateLH]}>⚠️ {previewBlockNote}</Text>
        )}

        {/* 미리보기 결과 — Alert 이 아니라 화면에 남긴다(종가 그래프를 띄우려면 자리가 필요하다) */}
        {preview && (
          <View style={styles.previewCard}>
            <View style={styles.previewHead}>
              <Text style={styles.previewTitle} numberOfLines={1}>
                30일 미리보기 · {preview.symbol} · {preview.entryLabel}
              </Text>
              <TouchableOpacity onPress={() => setPreview(null)} hitSlop={8}>
                <Ionicons name="close" size={16} color={Colors.textMuted} />
              </TouchableOpacity>
            </View>

            {/* ★결과 위다★ 아래 숫자를 읽기 전에 '이건 등록될 전략의 것이 아니다' 를
                먼저 봐야 한다. 미리보기는 `or 999` 가 없어 0 을 '진입 직후 곧바로
                충족' 으로 계산하고, 실엔진은 그 조건을 아예 평가하지 않는다. */}
            {!!preview.exitMismatchNote && (
              <Text style={[styles.previewMismatch, exitGateLH]}>⚠️ {preview.exitMismatchNote}</Text>
            )}

            {/* ★위 줄을 지우지 않고 ⟪그 아래⟫ 에 선다★ 청산 규칙이 어긋난 것과
                ⟪몇 바퀴 돈 성적인가⟫ 는 서로 다른 사실이라 한 줄이 다른 줄을
                대신할 수 없다 — 둘 다 참인 회에는 둘 다 뜬다. 상자·줄높이는
                형제와 ★같은 한 벌★ 이다(새 스타일 0개). */}
            {!!preview.recursiveMismatchNote && (
              <Text style={[styles.previewMismatch, exitGateLH]}>⚠️ {preview.recursiveMismatchNote}</Text>
            )}

            {/* ★위 두 줄도 지우지 않고 ⟪그 아래⟫ 에 선다★ 청산 규칙 · 몇 바퀴 ·
                ⟪진입가가 하나인가⟫ 는 서로 다른 사실이라 한 줄이 다른 줄을 대신할
                수 없다 — 셋 다 참인 회에는 셋이 다 뜬다. 상자·줄높이는 형제와
                ★같은 한 벌★ 이다(새 스타일 0개). */}
            {!!preview.dcaMismatchNote && (
              <Text style={[styles.previewMismatch, exitGateLH]}>⚠️ {preview.dcaMismatchNote}</Text>
            )}

            {/* ★위 세 줄도 지우지 않고 ⟪그 아래⟫ 에 선다★ 청산 규칙 · 몇 바퀴 ·
                진입가가 하나인가 · ⟪며칠을 기다린 성적인가⟫ 는 서로 다른 사실이라
                한 줄이 다른 줄을 대신할 수 없다 — 넷 다 참인 회에는 넷이 다 뜬다.
                상자·줄높이는 형제와 ★같은 한 벌★ 이다(새 스타일 0개). */}
            {!!preview.expireMismatchNote && (
              <Text style={[styles.previewMismatch, exitGateLH]}>⚠️ {preview.expireMismatchNote}</Text>
            )}

            {/* ★위 네 줄도 지우지 않고 ⟪그 아래⟫ 에 선다★ 청산 규칙 · 몇 바퀴 ·
                진입가가 하나인가 · 며칠을 기다렸나 · ⟪장 마감에 끊기는가⟫ 는 서로
                다른 사실이라 한 줄이 다른 줄을 대신할 수 없다 — 다섯 다 참인 회에는
                다섯이 다 뜬다. 상자·줄높이는 형제와 ★같은 한 벌★ 이다(새 스타일 0개). */}
            {!!preview.closeMismatchNote && (
              <Text style={[styles.previewMismatch, exitGateLH]}>⚠️ {preview.closeMismatchNote}</Text>
            )}

            {/* ★위 다섯 줄도 지우지 않고 ⟪그 아래⟫ 에 선다★ 청산 규칙 · 몇 바퀴 ·
                차수 물타기 · 며칠을 기다렸나 · 장 마감 · ⟪한 번에 사고 한 번에
                팔았는가⟫ 는 서로 다른 사실이라 한 줄이 다른 줄을 대신할 수 없다 —
                여섯 다 참인 회에는 여섯이 다 뜬다. 상자·줄높이는 형제와 ★같은 한 벌★
                이다(새 스타일 0개). */}
            {!!preview.splitMismatchNote && (
              <Text style={[styles.previewMismatch, exitGateLH]}>⚠️ {preview.splitMismatchNote}</Text>
            )}

            {!preview.data.entry_hit ? (
              <Text style={[styles.previewMiss, previewResultLH]}>
                진입 조건 미달성 — 이 기간에 조건이 한 번도 걸리지 않았습니다.
              </Text>
            ) : (
              <View style={{ gap: 2 }}>
                <Text style={[styles.previewLine, previewResultLH]}>
                  진입 {preview.data.entered_at} @{' '}
                  {scheduledPriceText(preview.data.entry_price, preview.assetClass)}
                </Text>
                {preview.data.exited ? (
                  <>
                    <Text style={[styles.previewLine, previewResultLH]}>
                      청산 {preview.data.exited_at} @{' '}
                      {scheduledPriceText(preview.data.exit_price, preview.assetClass)} (
                      {scheduledPreviewExitLabel(preview.data.exit_reason)})
                    </Text>
                    <Text style={[styles.previewLine, previewResultLH]}>
                      손익{' '}
                      <Text style={{ color: preview.data.pnl_pct >= 0 ? Colors.profit : Colors.loss }}>
                        {preview.data.pnl_pct >= 0 ? '+' : ''}
                        {preview.data.pnl_pct.toFixed(2)}%
                      </Text>
                      {'  '}최대낙폭 {preview.data.max_drawdown_pct.toFixed(2)}%{'  '}보유{' '}
                      {preview.data.days_in_position}일
                    </Text>
                  </>
                ) : (
                  <Text style={[styles.previewLine, previewResultLH]}>
                    미청산(보유 중) · 현재 손익{' '}
                    <Text style={{ color: preview.data.pnl_pct >= 0 ? Colors.profit : Colors.loss }}>
                      {preview.data.pnl_pct >= 0 ? '+' : ''}
                      {preview.data.pnl_pct.toFixed(2)}%
                    </Text>
                  </Text>
                )}
              </View>
            )}

            <PreviewPriceChart
              daily={preview.data.daily}
              entryHit={preview.data.entry_hit}
              entryPrice={preview.data.entry_price}
              exited={preview.data.exited}
              exitPrice={preview.data.exit_price}
              threshold={preview.threshold}
            />

            {/* ★사유는 두 갈래 모두에 붙인다(§178)★ '진입 미달성' 만 뜨던 갈래에는
                note 가 없어서, 그 결과가 **실제 시세인지** 말하지 않았다.
                조건이 안 걸린 것이 사실인지 아닌지가 거기서 갈린다. */}
            {!!preview.data.note && (
              <Text style={[styles.previewNote, previewNoteLH]}>⚠️ {preview.data.note}</Text>
            )}
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background, paddingHorizontal: 14 },

  label: { fontSize: 12, color: Colors.textMuted, fontWeight: '700', marginTop: 14, marginBottom: 6 },

  input: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: Colors.textPrimary,
    fontSize: 14,
  },
  row2: { flexDirection: 'row' },
  unitBtn: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 10,
    justifyContent: 'center',
  },
  unitText: { color: Colors.textPrimary, fontWeight: '600', fontSize: 13 },

  instRow: { flexDirection: 'row', gap: 6 },
  instBtn: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 10,
    minWidth: 110,
  },
  instBtnActive: { borderColor: Colors.primary, backgroundColor: Colors.primary + '20' },
  // 죽은 계좌 — 목록에서 지우지 않고 «못 고른다» 는 것만 보이게 한다.
  instBtnDead: { borderColor: Colors.border, backgroundColor: Colors.surfaceSunken, opacity: 0.55 },
  instText: { fontSize: 13, color: Colors.textPrimary, fontWeight: '600' },
  instTextActive: { color: Colors.primary },
  instTextDead: { color: Colors.textMuted, fontWeight: '400' },
  /* ★줄 높이는 여기 안 적는다★ 화면이 `instAllDeadLH` 로 배율만큼 곱해 준다
     (`lib/scheduledInstAllDeadLineHeight`) — 다시 적으면 두 곳이 갈린다. */
  instAllDead: {
    color: Colors.warning,
    fontSize: 12,
    paddingHorizontal: 14,
    paddingTop: 8,
  },
  instMeta: { fontSize: 10, color: Colors.textMuted, marginTop: 2 },
  emptyText: { color: Colors.textMuted, fontSize: 12, padding: 14 },
  // 계좌가 0개일 때 그 자리에 서는 «누를 수 있는» 칸. 회색 안내가 아니라 길이다.
  noInstanceBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingVertical: 10, paddingHorizontal: 14,
    borderWidth: 1, borderColor: Colors.primary + '66',
    borderRadius: 10, backgroundColor: Colors.primary + '12',
  },
  noInstanceText: { color: Colors.primary, fontSize: 13, fontWeight: '700' },

  condRow: { flexDirection: 'row', gap: 6, marginBottom: 6 },
  condBtn: {
    flex: 1,
    paddingVertical: 9,
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 8,
    alignItems: 'center',
  },
  condBtnActive: { borderColor: Colors.primary, backgroundColor: Colors.primary + '20' },
  condText: { color: Colors.textMuted, fontSize: 12, fontWeight: '600' },
  condTextActive: { color: Colors.primary },
  condBtnText: { color: Colors.textMuted, fontSize: 12, fontWeight: '700' },
  condBtnTextActive: { color: Colors.primary },
  condHint: { color: Colors.textMuted, fontSize: 9, marginTop: 2 },
  /* ★그 날만 다른 시간표를 말하는 한 줄★ (글자는 `lib/venuesState.venueHoursTodayView`
     한 벌에만 있다 — 잣대가 이 파일에 시간 리터럴이 베껴지는 것을 막는다)
     색·굵기는 같은 말을 적는 폰 예약매매 카드(`app/(tabs)/scheduled.tsx` `venueTodayNote`)와
     **같은 값**이다 — 한쪽만 다르면 같은 문장이 화면마다 다른 무게로 읽힌다.
     ★`lineHeight` 를 일부러 안 준다★ RN 은 StyleSheet 의 `lineHeight` 를 배율로 곱하지
     않으므로(`src/lib/scaledLineHeight` 머리말) 값을 박으면 큰글씨에서 줄이 깎인다.
     없으면 글자와 함께 커진다 — 이 파일의 `symCheckMuted` 가 같은 이유로 비워 둔 자리다. */
  venueTodayNote: {
    color: Colors.warning,
    fontWeight: FontWeight.semibold,
    fontSize: 11,
    marginTop: 4,
    marginBottom: 2,
  },

  exitBox: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    padding: 10,
  },
  exitLabel: { fontSize: 11, color: Colors.textMuted, marginBottom: 4 },
  exitRow: { flexDirection: 'row', alignItems: 'center' },
  exitSign: { fontSize: 18, fontWeight: 'bold', color: Colors.profit, marginHorizontal: 4 },
  exitInput: { flex: 1, color: Colors.textPrimary, fontSize: 16, fontWeight: 'bold' },

  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 12,
  },
  toggleLabel: { fontSize: 13, fontWeight: '600', color: Colors.textPrimary },
  toggleHint: { fontSize: 11, color: Colors.textMuted, marginTop: 2 },
  /* 주문 미전송 고지 — `dead`(빨강 ⛔ 시작 불가)와 달리 등록·감시는 실제로 된다.
     그래서 이 화면의 다른 경고와 같은 노랑 한 벌을 쓴다. */
  noOrderBox: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.warning + '60',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 12,
  },
  /* ★줄 높이는 여기 안 적는다★ 화면이 `noOrderTextLH` 로 배율만큼 곱해 준다
     (`lib/scheduledNoOrderLineHeight`) — 다시 적으면 두 곳이 갈린다. */
  noOrderText: { fontSize: 11, color: Colors.warning },
  // 총 투입금 고지 — 동의문 박스와 같은 경고색 한 벌을 그대로 쓴다.
  dcaTotalNote: {
    fontSize: 11,
    // ★줄 높이는 여기 안 적는다★ 화면이 `dcaTotalLH` 로 배율만큼 곱해 준다
    //   (`lib/scheduledDcaMoneyLineHeight`) — 목록 카드도 같은 값이다.
    color: Colors.warning,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.warning + '60',
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 10,
    marginTop: 8,
  },
  // 트레일링 게이트 고지 — 위 두 고지와 같은 경고색 한 벌.
  trailGateNote: {
    fontSize: 11,
    // ★줄 높이는 여기 안 적는다★ 화면이 `exitGateLH` 로 배율만큼 곱해 준다
    //   (`lib/scheduledExitGateLineHeight`) — 두 곳에 적으면 갈린다.
    color: Colors.warning,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.warning + '60',
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 10,
    marginTop: 8,
  },
  // 보유선 값 고지 — 위 고지들과 같은 경고색 한 벌.
  holdGateNote: {
    fontSize: 11,
    // ★줄 높이는 여기 안 적는다★ 화면이 `exitGateLH` 로 배율만큼 곱해 준다
    //   (`lib/scheduledExitGateLineHeight`) — 두 곳에 적으면 갈린다.
    color: Colors.warning,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.warning + '60',
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 10,
    marginTop: 8,
  },
  // 하락 트리거 0 고지 — 총 투입금 고지와 같은 한 벌(둘은 서로 배타적으로 뜬다).
  dcaGateNote: {
    fontSize: 11,
    // ★줄 높이는 여기 안 적는다★ 화면이 `dcaGateLH` 로 배율만큼 곱해 준다
    //   (`lib/scheduledDcaGateLineHeight`) — 두 곳에 적으면 갈린다.
    color: Colors.warning,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.warning + '60',
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 10,
    marginTop: 8,
  },
  hintText: { fontSize: 11, color: Colors.textMuted, marginBottom: 6, marginTop: -2 },
  // 종목 대조 결과 줄 — 폰 가로폭에서 두 줄이 되어도 읽히도록 줄간격을 준다
  symCheckMuted: { fontSize: 11, color: Colors.textMuted },
  // 대조를 못 한 갈래 — 경고(빨강)도 통과(초록)도 아니다. 낮은 톤에 줄간격만 준다.
  /* ★줄 높이는 여기 없다★ `lib/scheduledSymbolCheckLineHeight` 가 한 곳에서 들고
     배율은 JSX 에서 `scaledLineHeight` 가 곱한다 — 다시 적으면 두 곳이 갈린다. */
  symCheckUnknown: { fontSize: 11, color: Colors.textMuted, marginTop: 6 },
  symCheckOk: { fontSize: 11, color: Colors.success, marginTop: 6 },
  symCheckMono: { color: Colors.textPrimary, fontWeight: '700' },
  symCheckBad: {
    marginTop: 6,
    backgroundColor: Colors.errorBg,
    borderWidth: 1,
    borderColor: Colors.errorBorder,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  /* 위와 같다 — 줄 높이는 `lib/scheduledSymbolCheckLineHeight` 한 곳에서 들고 있다. */
  symCheckBadText: { fontSize: 11, color: Colors.error },

  // 조건검색식 진입 — 적용 범위 고지와 [지금 확인] 버튼
  finqScopeBox: {
    marginTop: 2,
    marginBottom: 6,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  /* ★줄 높이는 여기 없다★ `lib/scheduledFinqScopeLineHeight` 가 한 곳에서 들고
     배율은 JSX 에서 `scaledLineHeight` 가 곱한다 — 다시 적으면 두 곳이 갈린다. */
  finqScopeText: { fontSize: 11, color: Colors.textSecondary },
  finqCheckBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.primary,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  finqCheckText: { color: Colors.primary, fontSize: 12, fontWeight: '700' },

  advHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 20,
    marginBottom: 4,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  advHeaderText: { fontSize: 13, fontWeight: '800', color: Colors.primary, letterSpacing: 0.3 },

  consentBox: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.warning + '60',
    borderRadius: 12,
    padding: 14,
    marginTop: 20,
  },
  consentTitle: { fontSize: 14, fontWeight: 'bold', color: Colors.warning, marginBottom: 8 },
  consentTextBox: {
    backgroundColor: Colors.background,
    borderRadius: 8,
    padding: 10,
    marginBottom: 10,
  },
  /* ★줄 높이는 여기 없다★ `lib/scheduledConsentLineHeight` 가 한 곳에서 들고
     배율은 JSX 에서 `scaledLineHeight` 가 곱한다 — 다시 적으면 두 곳이 갈린다. */
  consentText: { fontSize: 12, color: Colors.textSecondary },
  consentCheckRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8 },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 4,
    borderWidth: 2,
    borderColor: Colors.textMuted,
    marginRight: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  checkLabel: { fontSize: 13, color: Colors.textPrimary, fontWeight: '600' },
  signatureInput: {
    backgroundColor: Colors.background,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: Colors.textPrimary,
    fontSize: 14,
    marginTop: 6,
  },
  consentHint: { fontSize: 10, color: Colors.textMuted, marginTop: 8 },
  /* 문서 칸이 비었을 때의 자리대체 — 문서와 다른 색이라야 문서로 안 읽힌다. */
  consentPending: { fontSize: 12, color: Colors.textMuted, fontStyle: 'italic' },
  consentFailBox: {
    marginTop: 8,
    padding: 10,
    borderRadius: 8,
    backgroundColor: Colors.errorBg,
    borderWidth: 1,
    borderColor: Colors.errorBorder,
  },
  /* 위와 같다 — 줄 높이는 `lib/scheduledConsentLineHeight` 한 곳에서 들고 있다. */
  consentFailText: { fontSize: 12, color: Colors.error },
  consentRetryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    marginTop: 8,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: Colors.primary,
  },
  consentRetryText: { fontSize: 12, color: Colors.primary, fontWeight: 'bold' },
  checkboxBlocked: { borderColor: Colors.textMuted, opacity: 0.5 },
  checkLabelBlocked: { color: Colors.textMuted },

  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.primary,
    paddingVertical: 14,
    borderRadius: 12,
    marginTop: 20,
  },
  submitText: { color: '#fff', fontSize: 15, fontWeight: '700' },

  previewBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.primary,
    paddingVertical: 14,
    borderRadius: 12,
    marginTop: 20,
  },
  previewText: { color: Colors.primary, fontSize: 14, fontWeight: '700' },
  previewCard: {
    marginTop: 12,
    padding: 12,
    borderRadius: 10,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 8,
  },
  previewHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  previewTitle: { color: Colors.textPrimary, fontSize: 13, fontWeight: '700' },
  previewLine: {
    color: Colors.textSecondary,
    fontSize: 12,
    // ★줄 높이는 여기 안 적는다★ 화면이 `previewResultLH` 로 배율만큼 곱해 준다
    //   (`lib/scheduledPreviewLineHeight`) — 두 곳에 적으면 갈린다.
  },
  // 익절·손절 고지 — 트레일링 고지와 같은 한 벌(둘 다 뜰 수 있다).
  exitGateNote: {
    fontSize: 11,
    // ★줄 높이는 여기 안 적는다★ 화면이 `exitGateLH` 로 배율만큼 곱해 준다
    //   (`lib/scheduledExitGateLineHeight`) — 두 곳에 적으면 갈린다.
    color: Colors.warning,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.warning + '60',
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 10,
    marginTop: 8,
  },
  // 미리보기 불일치 고지 — 결과 숫자보다 먼저 읽히도록 note 보다 크고 진하다.
  previewMismatch: {
    fontSize: 11,
    // ★줄 높이는 여기 안 적는다★ 화면이 `exitGateLH` 로 배율만큼 곱해 준다
    //   (`lib/scheduledExitGateLineHeight`) — 두 곳에 적으면 갈린다.
    color: Colors.warning,
    borderWidth: 1,
    borderColor: Colors.warning + '60',
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 10,
    marginBottom: 8,
  },
  previewMiss: {
    color: Colors.textSecondary,
    fontSize: 12,
    // ★줄 높이는 여기 안 적는다★ 화면이 `previewResultLH` 로 배율만큼 곱해 준다
    //   (`lib/scheduledPreviewLineHeight`) — 두 곳에 적으면 갈린다.
  },
  previewNote: {
    color: Colors.textMuted,
    fontSize: 10,
    // ★줄 높이는 여기 안 적는다★ 화면이 `previewNoteLH` 로 배율만큼 곱해 준다
    //   (`lib/scheduledPreviewLineHeight`) — 두 곳에 적으면 갈린다.
  },
});

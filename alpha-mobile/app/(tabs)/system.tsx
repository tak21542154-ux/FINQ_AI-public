// 시스템 — 기존 ALPHA-LABEL 환경설정 화면 정밀 재현
// 매수금 제한 / 매수전략 / 회차별 매도전략 / 시스템 트레이딩 설정 / 기본 설정
// + 하단 v9 신규 기능 카드 (예약매매/인스턴스/SNIPER)

import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Alert,
  RefreshControl,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { Colors, FontSize, FontWeight, Spacing, Radius } from '@/constants/colors';
import SectionHeader from '../../src/ui/SectionHeader';
import { SCHEDULED_SCREEN_TITLE } from '../../src/lib/scheduledResumeGuide';
import { INSTANCES_SCREEN_TITLE, INSTANCE_ADD_CARD_TITLE } from '../../src/lib/instanceStartGuide';
import { FormRow, DarkInput, DropTrigger } from '../../src/ui/FormRow';
import {
  loadSystemSettingsResult, saveSystemSettings, DEFAULT_SETTINGS,
  type RoundSellSettings,
} from '../../src/store/settings';
import {
  ROUND_KEYS, normalizeRounds, roundSellValues, withRoundSellValues,
  roundSellHasValues, filledRoundKeys,
} from '../../src/lib/systemRoundDraft';
import api from '../../src/api/client';
import {
  splitMockTradingScope,
  mockTradingEntrySubtitle,
} from '../../src/lib/mockTradingScope';
import {
  systemApplyResultText, systemApplySaveFailedText, REAL_STRATEGY_ROUTE,
  SYSTEM_FORM_NOTICE_TITLE, SYSTEM_FORM_NOTICE_BODY, SYSTEM_FORM_NOTICE_CTA,
} from '../../src/lib/systemFormScope';
import { scaledLineHeight } from '../../src/lib/scaledLineHeight';
import { SYSTEM_FORM_NOTICE_BODY_LINE_HEIGHT } from '../../src/lib/systemFormScopeLineHeight';
// ★다섯 머리말의 ? 단추가 ⟪죽은 채⟫ 서 있었다 — 글이 있는 둘만 세운다★
//   (조각 `ᵈʳᵛ-ᵖʰⁿˢᵉᶜʰˡᵖ` · 2026-10-08 · 실측 근거와 글귀는 `lib/sectionHelp` 머리말)
//   종전에는 이 화면 다섯 곳 전부 ⟪빈 문자열⟫ 을 넘겼다 ⟹ `SectionHeader` 가 ⟪글 0글자⟫ 인
//   자리에만 ? 를 그리고 그 ? 는 `onPress` 가 없었다. 카드 격자 셋(시스템트레이딩·
//   AI · 분석·모니터링)은 카드가 제목·부제로 이미 말하므로 ★단추를 뗀다★.
import { SYSTEM_HELP_BUY_CAP, SYSTEM_HELP_SYSTEM_TRADING } from '../../src/lib/sectionHelp';
import {
  SYSTEM_LOAD_FAILED_TITLE, SYSTEM_LOAD_FAILED_BODY,
  systemLoadFailedApplyConfirmText,
} from '../../src/lib/systemLoadFailGuard';
import { notificationBadgeText } from '../../src/lib/notificationsRead';
import { useNotificationUnread } from '../../src/hooks/useNotificationUnread';
import { useTabRefresh } from '../../src/hooks/useTabRefresh';
import { systemCountNote, systemCountNoteIsFailure } from '../../src/lib/systemCountRefresh';
import {
  mobileAlertSoundNote, MOBILE_ALERT_SOUND_CHANNEL_ROUTE,
} from '../../src/lib/mobileAlertSoundNote';
/* ★「연속 차수 매수금지」 가 ⟪기본값 켜짐⟫ 으로 서서 거짓을 말했다★
   (조각 `ᵈʳᵛ-ᵖʰⁿᶜᵒⁿˢᵉᶜ` · 2026-10-09 · 실측 근거와 글귀는 그 한 벌 머리말) */
import {
  mobileConsecutiveTierNote, MOBILE_CONSECUTIVE_TIER_ROUTE,
} from '../../src/lib/mobileConsecutiveTierNote';
/* ★「AI 모드」 를 ⟪고를 수 있게⟫ 하는 값집합 — 판정은 「AI 포착 종목」 화면과 같은 한 벌이다★
   (조각 `ᵈʳᵛ-ᵖʰⁿᵃⁱᵐᵒᵈᵉ` · 2026-10-08 · 실측 근거는 `lib/aiModeHalt` 머리말) */
import {
  AI_MODE_OPTIONS, aiModeOption,
} from '../../src/lib/aiModeHalt';

/* ★회차 이름을 여기 다시 적지 않는다★ 저장소 기본값이 만든 열 칸과 격자가 갈리면
   ⟪격자에는 있는데 저장되지 않는 회차⟫ 가 생긴다(`src/lib/systemRoundDraft.ts`). */

export default function SystemScreen() {
  // 안 읽은 알림 건수 — 이 화면에 들어올 때 한 번 센다(타이머 없음. 판정·건수는 한 벌이다).
  const notificationUnread = useNotificationUnread();

  // 큰글씨 고객 — RN 은 `lineHeight` 를 배율로 곱하지 않아, 이 화면에서 «값이 매매
  // 엔진으로 가지 않는다» 를 말하는 **유일한 문장**이 줄끼리 붙었다(네 배율 다 3줄
  // 이상이다). 값은 `lib/systemFormScopeLineHeight` 한 곳에 있다 — 여기 다시 안 적는다.
  const { fontScale } = useWindowDimensions();
  const scopeNoticeBodyLH = {
    lineHeight: scaledLineHeight(SYSTEM_FORM_NOTICE_BODY_LINE_HEIGHT, fontScale),
  };

  // 매수금 제한
  const [totalCap, setTotalCap] = useState('');
  const [perStockCap, setPerStockCap] = useState('');

  // 매수전략
  const [dropPct, setDropPct] = useState('-0.5%');
  const [multiplier, setMultiplier] = useState('1배수');
  const [round, setRound] = useState('1차');
  const [blockContinuous, setBlockContinuous] = useState(true);

  // 회차별 매도전략
  const [activeRound, setActiveRound] = useState('1차');
  const [targetPct, setTargetPct] = useState('');
  const [targetWeight, setTargetWeight] = useState('0%');
  const [holdMode, setHoldMode] = useState('목표가보유');
  const [splitBuyN, setSplitBuyN] = useState('');
  const [splitBuyInterval, setSplitBuyInterval] = useState('');
  const [splitSellN, setSplitSellN] = useState('');
  const [splitSellInterval, setSplitSellInterval] = useState('');
  const [stopLossPct, setStopLossPct] = useState('');

  /**
   * ★회차 ⟪열 벌 전부⟫ 를 들고 있는 칸(조각 `ᵈʳᵛ-ᵖʰⁿʳⁿᵈᵏᵉᵉᵖ` · 2026-10-08)★
   * 종전에는 화면이 ⟪고른 회차 한 벌⟫ 만 들고 있었다 — 그래서 격자를 눌러도 값이
   * 바뀌지 않았고, [적용] 은 나머지 아홉을 기본값으로 되돌렸다(고객이 적은 값이
   * 사라졌다). 이제 회차를 바꿀 때 적던 값을 여기 먼저 넣어 두고 새 회차를 꺼낸다.
   * 섞고 꺼내는 규칙은 `lib/systemRoundDraft` 한 벌이다 — 여기서 손으로 안 섞는다.
   */
  /**
   * 이 화면을 열 때 ★저장해 둔 값을 읽지 못했는가★ (조각 `ᵈʳᵛ-ᵖʰⁿˡᵈᶠᵃⁱˡ`).
   * `true` 면 화면의 값은 ⟪기본값⟫ 이고 저장소에 무엇이 남아 있는지 모른다 —
   * 띠로 말하고, [적용] 을 한 번 더 묻는다.
   */
  const [loadFailed, setLoadFailed] = useState(false);

  const [roundsDraft, setRoundsDraft] = useState<Record<string, RoundSellSettings>>(
    () => normalizeRounds(DEFAULT_SETTINGS.rounds),
  );

  // 시스템 트레이딩
  const [strategyMode, setStrategyMode] = useState('중지');
  const [aiMode, setAiMode] = useState('중지');
  const [recommendLimit, setRecommendLimit] = useState('');

  // 기본
  const [alertMode, setAlertMode] = useState(true);

  /**
   * 「모의투자 매매」 카드가 **내 계좌를 세어** 부제로 적는다(조각 ㋐-2ᵃ¹ᵃ‴¹ᵐ³ᵃ³ᵃ).
   * 못 세었으면 `null` 로 둔다 — 0 으로 두면 '못 물어봤다' 가 '없다' 가 된다(§178).
   */
  const [mockShown, setMockShown] = useState<number | null>(null);

  /**
   * 「언제 센 값인가」와 「마지막 시도가 실패했는가」 — 상단줄 [새로고침] 을 눌러도
   * 숫자가 그대로인 회에 **눌린 결과**가 보이게 하는 두 칸이다(조각 ᵈʳᵛ-ʰᵈʳˢᵘᵖ²²¹).
   * 문장은 `lib/systemCountRefresh` 한 벌이 만든다 — 여기 다시 적지 않는다.
   */
  const [countedAt, setCountedAt] = useState<number | null>(null);
  const [countFailed, setCountFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  /**
   * 계좌를 한 번 센다. 성공하면 숫자와 **센 시각**을 함께 남기고, 실패하면
   * ★지난 숫자를 지우지 않되 실패했다는 사실을 남긴다★(§178 — 종전에는 그 사실을
   * 한 글자도 말하지 않아, 고객이 「계좌가 안 만들어졌다」와 「못 물어봤다」를
   * 구별할 수 없었다).
   */
  const countMockAccounts = useCallback(async (isCancelled?: () => boolean) => {
    try {
      const list = await api.listInstances();
      if (isCancelled?.()) return;
      // ★같은 한 벌로 가른다★ 화면이 손으로 거르면 「모의투자 매매」 화면이
      //   실제로 담는 범위와 이 숫자가 갈린다.
      setMockShown(splitMockTradingScope(list.data || []).shown.length);
      setCountedAt(Date.now());
      setCountFailed(false);
    } catch {
      if (isCancelled?.()) return;
      // 못 물어봤다. 지난 숫자를 지우지 않는다(방금까지 참이던 사실이
      // 사라지면 더 나쁘다). 한 번도 못 셌으면 `null` 그대로 — 부제는
      // 숫자 없이 범위만 적는다.
      setCountFailed(true);
    }
  }, []);

  /**
   * 탭에 들어올 때마다 한 번 센다(폴링 아님). 계좌를 새로 만들고 돌아오면
   * 숫자가 따라와야 하므로 마운트 한 번이 아니라 **포커스**에 건다
   * (`app/(tabs)/info.tsx` 와 같은 꼴).
   */
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      countMockAccounts(() => cancelled);
      return () => { cancelled = true; };
    }, [countMockAccounts]),
  );

  /**
   * 당겨서-새로고침 · 상단줄 [새로고침] 이 부르는 한 자리.
   *
   * ★입력 폼(`loadSystemSettings`)은 **일부러** 안 부른다★ 고객이 적어 놓고 [적용]
   * 전에 누른 입력이 저장된 값으로 덮인다 — 그 손해가 새로 세는 이득보다 크다.
   * 그래서 아래 한 줄이 「무엇을 다시 셌는지」를 이름으로 말한다(`lib/systemCountRefresh`).
   */
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await countMockAccounts();
    } finally {
      setRefreshing(false);
    }
  }, [countMockAccounts]);

  // 상단줄 [새로고침] 이 이 탭에서 풀린다 — 종전에는 등록이 0건이라 회색으로 잠겼다.
  useTabRefresh(onRefresh);

  const countNote = systemCountNote({ countedAt, failed: countFailed });

  // 영속 로드
  useEffect(() => {
    loadSystemSettingsResult().then(({ settings: s, readFailed }) => {
      // ★못 읽은 회를 기억한다★ (조각 `ᵈʳᵛ-ᵖʰⁿˡᵈᶠᵃⁱˡ` · 2026-10-08)
      //   종전에는 `catch { return DEFAULT_SETTINGS }` 하나라 ⟪안 적었다⟫ 와 ⟪못
      //   읽었다⟫ 가 같은 값이었다 — 뒤쪽 고객에게 빈 폼이 열리고, 격자 아래
      //   「적어 두신 회차」 줄까지 ⟪0개⟫ 로 서서 거짓을 말했다(§178). 그 상태에서
      //   [적용] 을 누르면 ⟪아직 남아 있을 수 있는 열 벌⟫ 이 덮여 사라졌다.
      setLoadFailed(readFailed);
      setTotalCap(s.totalCap);
      setPerStockCap(s.perStockCap);
      setDropPct(s.dropPct);
      setMultiplier(s.multiplier);
      setRound(s.round);
      setBlockContinuous(s.blockContinuous);
      setStrategyMode(s.strategyMode);
      setAiMode(s.aiMode);
      setRecommendLimit(s.recommendLimit);
      setAlertMode(s.alertMode);
      // 회차별 — ★열 벌을 다 들고 온다★ (종전에는 1차 한 벌만 읽어, 2차~10차에
      //   적어 둔 값이 다시 열 때 보이지 않았다). 화면 입력칸은 선택된 1차 것.
      const all = normalizeRounds(s.rounds);
      setRoundsDraft(all);
      const r = roundSellValues(all, '1차');
      setTargetPct(r.targetPct);
      setTargetWeight(r.targetWeight);
      setHoldMode(r.holdMode);
      setSplitBuyN(r.splitBuyN);
      setSplitBuyInterval(r.splitBuyInterval);
      setSplitSellN(r.splitSellN);
      setSplitSellInterval(r.splitSellInterval);
      setStopLossPct(r.stopLossPct);
    });
  }, []);

  /** 지금 입력칸 여덟에 적혀 있는 한 벌(= 고른 회차의 값). */
  const currentRoundValues = useCallback((): RoundSellSettings => ({
    targetPct, targetWeight, holdMode,
    splitBuyN, splitBuyInterval, splitSellN, splitSellInterval, stopLossPct,
  }), [targetPct, targetWeight, holdMode, splitBuyN, splitBuyInterval,
       splitSellN, splitSellInterval, stopLossPct]);

  /**
   * 격자에서 회차를 바꾼다.
   * ★적던 값을 먼저 넣어 둔다★ — [적용] 을 안 누르고 회차를 옮겨도 잃지 않는다.
   * 그 다음 새 회차에 ⟪적어 둔 값⟫ 을 꺼내 입력칸에 세운다(없으면 기본값).
   */
  const onSelectRound = useCallback((next: string) => {
    if (next === activeRound) return;
    const stashed = withRoundSellValues(roundsDraft, activeRound, currentRoundValues());
    setRoundsDraft(stashed);
    const v = roundSellValues(stashed, next);
    setTargetPct(v.targetPct);
    setTargetWeight(v.targetWeight);
    setHoldMode(v.holdMode);
    setSplitBuyN(v.splitBuyN);
    setSplitBuyInterval(v.splitBuyInterval);
    setSplitSellN(v.splitSellN);
    setSplitSellInterval(v.splitSellInterval);
    setStopLossPct(v.stopLossPct);
    setActiveRound(next);
  }, [activeRound, roundsDraft, currentRoundValues]);

  const onApply = async () => {
    // ★못 읽은 회에는 한 번 더 묻는다★ (조각 `ᵈʳᵛ-ᵖʰⁿˡᵈᶠᵃⁱˡ` · 2026-10-08)
    //   이 화면의 값은 ⟪기본값⟫ 이고, 저장소에는 고객이 적어 둔 열 벌이 ★아직 남아
    //   있을 수 있다★. 그대로 저장하면 그것을 덮어 되돌릴 수 없다 — 고객이 지운 것이
    //   아니고 ⟪이번에 못 읽었을⟫ 뿐이다.
    //   ★막지는 않는다★ 저장소가 계속 거절하는 기기의 고객에게 폼을 영영 잠그면 그 또한
    //   값을 못 적게 하는 일이다 ⟹ 무엇을 잃는지 말하고 고객이 고르게 한다(기본 ⟪취소⟫).
    if (loadFailed) {
      const c = systemLoadFailedApplyConfirmText();
      Alert.alert(c.title, c.message, [
        { text: c.cancel, style: 'cancel' },
        { text: c.confirm, style: 'destructive', onPress: () => { void writeSettings(); } },
      ]);
      return;
    }
    await writeSettings();
  };

  /** 실제로 저장소에 적는 한 자리. [적용] 과 ⟪덮어쓰기 확인⟫ 이 같은 길을 쓴다. */
  const writeSettings = async () => {
    // ★열 벌을 그대로 적는다★ 종전에는 `...DEFAULT_SETTINGS.rounds` 를 깔아
    //   ⟪고른 회차 말고 아홉⟫ 을 기본값으로 되돌렸다 — 1차를 적어 두고 2차를 고른
    //   뒤 [적용] 을 누른 고객의 1차 값이 사라졌다(§178 · 그 알림은 「그대로 남아
    //   있습니다」 라고 약속한다).
    const rounds = withRoundSellValues(roundsDraft, activeRound, currentRoundValues());
    const settings = {
      ...DEFAULT_SETTINGS,
      totalCap, perStockCap, dropPct, multiplier, round, blockContinuous,
      strategyMode, aiMode, recommendLimit, alertMode,
      rounds,
    };
    const saved = await saveSystemSettings(settings);
    // 화면이 들고 있는 열 벌은 섞인 그대로 둔다 — 저장이 넘어졌어도 고객이 적던
    //   값을 화면에서까지 지울 이유가 없다(아래 알림이 「아직 이 화면에 있다」고 말한다).
    setRoundsDraft(rounds);
    // ★써지지 않은 회에 성공을 띄우지 않는다★ (조각 `ᵈʳᵛ-ᵖʰⁿˢᵛᶠᵃⁱˡ` · 2026-10-08)
    //   종전에는 `saveSystemSettings` 가 쓰기 실패를 삼키고 정상 종료했고(§178 —
    //   그 결과를 보는 자리가 0곳이었다) 이 알림이 ⟪똑같이⟫ 「그대로 남아 있습니다」
    //   를 띄웠다. 이 폼은 서버로 가지 않으므로 ⟪폰에 남는다⟫ 가 유일한 약속이고,
    //   지금은 한 번의 실패로 ★열 회차 × 여덟 칸 전부★ 를 잃는다.
    //   ★「예약 매매로 가기」를 붙이지 않는다★ 지금 할 일은 값을 지키는 것이다.
    if (!saved) {
      const failed = systemApplySaveFailedText();
      Alert.alert(failed.title, failed.message, [{ text: '닫기', style: 'cancel' }]);
      return;
    }
    // ★써졌으면 띠를 걷는다★ 이제 저장소에 든 것과 화면의 값이 같다 —
    //   덮어쓸 ⟪남아 있을 수 있는 값⟫ 이 더는 없다(다음 [적용] 은 묻지 않는다).
    setLoadFailed(false);
    // ★「저장되었습니다」로 끝내지 않는다★ 이 값은 폰 저장소에만 남고 매매 엔진으로
    //   가지 않는다(`src/lib/systemFormScope.ts` 머리말에 실측 근거). 종전 문구
    //   「적용 완료 / 환경설정이 저장되었습니다」는 고객에게 **매매에 반영됐다**로
    //   읽혔다. 무엇이 실제로 일어났는지 그대로 적고, 되는 곳을 알려 준다.
    const done = systemApplyResultText();
    Alert.alert(done.title, done.message, [
      { text: '예약 매매로 가기', onPress: () => router.push(REAL_STRATEGY_ROUTE as any) },
      { text: '닫기', style: 'cancel' },
    ]);
  };

  return (
    <View style={styles.container}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: 80 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={Colors.textMuted}
          />
        }
      >
        {/* ★이 화면이 어디까지 하는지 맨 위에서 말한다★ (2026-09-16)
            아래 폼은 값이 폰에만 남고 매매 엔진으로 가지 않는다. 그 사실을 숨긴 채
            「적용」만 눌리게 두면, 고객은 조건을 걸었다고 믿고 기다리게 된다.
            문구와 목적지는 `lib/systemFormScope` 한 벌에 있다(§178). */}
        <View style={styles.scopeNotice}>
          <Ionicons name="information-circle-outline" size={20} color={Colors.warning} />
          <View style={{ flex: 1 }}>
            <Text style={styles.scopeNoticeTitle}>{SYSTEM_FORM_NOTICE_TITLE}</Text>
            <Text style={[styles.scopeNoticeBody, scopeNoticeBodyLH]}>{SYSTEM_FORM_NOTICE_BODY}</Text>
            <TouchableOpacity
              style={styles.scopeNoticeBtn}
              onPress={() => router.push(REAL_STRATEGY_ROUTE as any)}
            >
              <Text style={styles.scopeNoticeBtnText}>{SYSTEM_FORM_NOTICE_CTA} →</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* ★저장해 둔 값을 못 읽은 회에만 선다★ (조각 `ᵈʳᵛ-ᵖʰⁿˡᵈᶠᵃⁱˡ` · 2026-10-08)
            종전에는 이 갈래가 ⟪한 번도 안 적은 고객⟫ 과 한 글자도 구별되지 않아,
            빈 폼이 열리고 아래 「적어 두신 회차」 줄이 ⟪0개⟫ 로 서서 거짓을 말했다.
            그 상태의 [적용] 은 ⟪아직 남아 있을 수 있는 열 벌⟫ 을 덮어 지웠다(§178).
            ★읽힌 회에는 0픽셀이다★ · 문구는 `lib/systemLoadFailGuard` 한 벌에 있다. */}
        {loadFailed && (
          <View style={styles.loadFailNotice}>
            <Ionicons name="alert-circle-outline" size={20} color={Colors.error} />
            <View style={{ flex: 1 }}>
              <Text style={styles.loadFailNoticeTitle}>{SYSTEM_LOAD_FAILED_TITLE}</Text>
              <Text style={[styles.loadFailNoticeBody, scopeNoticeBodyLH]}>
                {SYSTEM_LOAD_FAILED_BODY}
              </Text>
            </View>
          </View>
        )}

        {/* ── 매수금 제한설정 ─────────────────────────────── */}
        <SectionHeader title="매수금 제한설정" help={SYSTEM_HELP_BUY_CAP} />
        <FormRow label="총 매수금액 제한">
          <DarkInput
            value={totalCap}
            onChangeText={setTotalCap}
            keyboardType="numeric"
            width={180}
          />
          <Text style={styles.unit}>원</Text>
        </FormRow>
        <FormRow label="종목당 매수금액 제한">
          <DarkInput
            value={perStockCap}
            onChangeText={setPerStockCap}
            keyboardType="numeric"
            width={180}
          />
          <Text style={styles.unit}>원</Text>
        </FormRow>

        {/* ── 매수전략 설정 ───────────────────────────────── */}
        <SectionHeader title="매수전략 설정" />
        <FormRow label="하락폭">
          <DropTrigger value={dropPct} />
        </FormRow>
        <FormRow label="배수">
          <DropTrigger value={multiplier} />
        </FormRow>
        <FormRow label="회차">
          <DropTrigger value={round} />
        </FormRow>
        <FormRow label="연속 차수 매수금지">
          <TouchableOpacity
            style={[styles.toggleChip, blockContinuous && styles.toggleChipOn]}
            onPress={() => setBlockContinuous(!blockContinuous)}
          >
            <Text style={[styles.toggleChipText, blockContinuous && styles.toggleChipTextOn]}>
              사용
            </Text>
          </TouchableOpacity>
        </FormRow>
        {/* ★켜진 「사용」 이 ⟪막아 두었다⟫ 로 읽히는데 그 값을 읽는 자리가 0곳이다★
            (조각 `ᵈʳᵛ-ᵖʰⁿᶜᵒⁿˢᵉᶜ` · 2026-10-09 · 실측 근거는 `lib/mobileConsecutiveTierNote`
            머리말). PC 는 2026-10-09 `e12227c35` 로 같은 말을 붙였고 폰은 0파일이었다.
            ★폰은 PC 보다 나쁘다★ 저장소 기본값이 `true` 라 ⟪아무것도 안 고친 고객 전원⟫
            이 켜진 「사용」 을 본다 — 그래서 ⟪끈 고객에게만 0픽셀⟫ 이다(미사용은 엔진
            동작과 맞는 사실이다 · §178).
            ★맨 위 띠로는 못 메운다★ 그 띠는 「예약 매매에서 등록해 주세요」 라고 보내는데
            이 한 칸은 ★그 폼에도 0개★ 다 — 그래서 여기서 따로 말한다.
            ★맨 `lineHeight` 를 안 적는다★ 네 배율 다 여러 줄인 글이다(한 벌 머리말에 실측). */}
        {(() => {
          const contNote = mobileConsecutiveTierNote({ blockContinuous });
          if (!contNote) return null;
          return (
            <View style={styles.soundNote}>
              <Text style={styles.soundNoteBody}>{contNote.body}</Text>
              <TouchableOpacity
                onPress={() => router.push(MOBILE_CONSECUTIVE_TIER_ROUTE as any)}
              >
                <Text style={styles.soundNoteCta}>{contNote.cta} →</Text>
              </TouchableOpacity>
            </View>
          );
        })()}

        {/* ── 회차별 매도전략 설정 ────────────────────────── */}
        <SectionHeader title="회차별 매도전략 설정" />
        <View style={styles.roundGrid}>
          {ROUND_KEYS.map((r) => (
            <TouchableOpacity
              key={r}
              style={[styles.roundCell, activeRound === r && styles.roundCellOn]}
              onPress={() => onSelectRound(r)}
            >
              <Text style={[styles.roundText, activeRound === r && styles.roundTextOn]}>
                {r}
              </Text>
              {/* ★적어 둔 회차에만 점이 선다★ 안 적은 고객에게는 0픽셀이다 —
                  열 칸이 똑같이 생겨 ⟪어디에 적어 두었는지⟫ 를 알 길이 0곳이었다. */}
              {roundSellHasValues(roundsDraft, r) && (
                <View style={[styles.roundDot, activeRound === r && styles.roundDotOn]} />
              )}
            </TouchableOpacity>
          ))}
        </View>
        {/* ★적어 둔 회차를 ⟪세어서⟫ 적는다★ 이 격자는 회차마다 다른 값을 담는데,
            종전에는 그 사실이 화면에 0글자였다(게다가 담기지도 않았다). */}
        {filledRoundKeys(roundsDraft).length > 0 && (
          <Text style={styles.roundFilledNote}>
            적어 두신 회차 — {filledRoundKeys(roundsDraft).join(' · ')}
            {'  '}(회차를 눌러 각각 다르게 적어 두실 수 있습니다)
          </Text>
        )}
        <FormRow label="목표선">
          <DarkInput
            value={targetPct}
            onChangeText={setTargetPct}
            keyboardType="numeric"
            width={100}
          />
          <Text style={styles.unit}>% 비중</Text>
          <View style={{ width: 70 }}>
            <DropTrigger value={targetWeight} />
          </View>
        </FormRow>
        <FormRow label="보유선">
          <View style={{ width: 120 }}>
            <DropTrigger value={holdMode} />
          </View>
          {/* ★죽은 버튼을 걷어냈다★ (2026-09-16) 여기엔 「완」 한 글자 버튼이
              `onPress` 없이 서 있었다 — 눌러도 아무 일도 없었다. PC 에는 같은
              자리에 진짜 토글이 있다(`StrategyForm.tsx:1220` — `holdLineDone`,
              title="완료 처리"). 폰은 생김새만 베끼고 배선이 오지 않았다.
              ★가짜로 켜 두지 않는다★ 여기에 로컬 토글을 달아 봐야 그 값도 매매로
              가지 않으므로, 눌리는 시늉을 하나 더 만들 뿐이다. 이 화면이 실제로
              서버에 이어질 때 PC 와 같은 토글로 되살린다(BACKLOG P00). */}
        </FormRow>
        <FormRow label="분할매수">
          <DarkInput value={splitBuyN} onChangeText={setSplitBuyN} keyboardType="numeric" width={90} />
          <Text style={styles.unit}>초 간격</Text>
          <DarkInput value={splitBuyInterval} onChangeText={setSplitBuyInterval} keyboardType="numeric" width={60} />
          <Text style={styles.unit}>회</Text>
        </FormRow>
        <FormRow label="분할매도">
          <DarkInput value={splitSellN} onChangeText={setSplitSellN} keyboardType="numeric" width={90} />
          <Text style={styles.unit}>초 간격</Text>
          <DarkInput value={splitSellInterval} onChangeText={setSplitSellInterval} keyboardType="numeric" width={60} />
          <Text style={styles.unit}>회</Text>
        </FormRow>
        <FormRow label="손절선">
          <DarkInput value={stopLossPct} onChangeText={setStopLossPct} keyboardType="numeric" width={160} />
          <Text style={styles.unit}>%</Text>
        </FormRow>

        {/* ── 시스템 트레이딩 설정 ───────────────────────────────── */}
        <SectionHeader title="시스템 트레이딩 설정" help={SYSTEM_HELP_SYSTEM_TRADING} />
        <FormRow label="전략 모드">
          <View style={{ width: 180 }}>
            <DropTrigger value={strategyMode} />
          </View>
        </FormRow>
        {/* ★「AI 모드」는 ⓪ DropTrigger 가 아니라 골라지는 칩 둘이다★
            (조각 `ᵈʳᵛ-ᵖʰⁿᵃⁱᵐᵒᵈᵉ` · 2026-10-08)
            ★사유★ `DropTrigger` 는 `onPress` 가 없어 ★평평한 값 상자★ 였고, 이 폰에는
            그 모달을 여는 자리가 0곳이다(`src/ui/FormRow.tsx` · 2026-09-16 실증). 모달을
            새로 짓는 대심, 같은 화면이 「연속방지」·「알림설정」에 이미 썰는 칩 생김새
            그대로 다. ★새 생김새 0개 · 새 모달 0개★
            ★어느 칩이 켜지는가는 `aiModeOption` 한 벌이 말한다★ 멈춤 판정과 ★같은 잔대★
            라, 섌 것과 그린 것이 갈라지는 일이 없다(예: 옆 상자에 `'중지'` 가 들었어도
            ⟪멈추지 않는다⟫ 가 사실이므로 「포착」 이 켜진다). */}
        <FormRow label="AI 모드">
          {AI_MODE_OPTIONS.map((opt) => {
            const on = aiModeOption(aiMode) === opt;
            return (
              <TouchableOpacity
                key={opt}
                style={[styles.toggleChip, on && styles.toggleChipOn]}
                onPress={() => setAiMode(opt)}
              >
                <Text style={[styles.toggleChipText, on && styles.toggleChipTextOn]}>
                  {opt}
                </Text>
              </TouchableOpacity>
            );
          })}
        </FormRow>
        <FormRow label="추천 종목수 제한">
          <DarkInput
            value={recommendLimit}
            onChangeText={setRecommendLimit}
            keyboardType="numeric"
            width={160}
          />
          <Text style={styles.unit}>개</Text>
        </FormRow>

        {/* ── 기본 설정 ───────────────────────────────────── */}
        <SectionHeader title="기본 설정" />
        <FormRow label="알림설정">
          <TouchableOpacity
            style={[styles.toggleChip, alertMode && styles.toggleChipOn]}
            onPress={() => setAlertMode(!alertMode)}
          >
            <Text style={[styles.toggleChipText, alertMode && styles.toggleChipTextOn]}>
              소리
            </Text>
          </TouchableOpacity>
        </FormRow>
        {/* ★켜 둔 [소리] 가 ⟪거짓 약속⟫ 이라는 사실을 그 자리에서 말한다★
            (조각 `ᵈʳᵛ-ᵐᵒᵇᵃˡʳᵗˢⁿᵈ` · 2026-10-08 · 판정·글귀는 `lib/mobileAlertSoundNote`)
            이 앱에는 소리를 내는 호출이 0건이고 이 값을 읽는 자리도 토글 밖에 0곳이다
            (그 한 벌 머리말에 실측 근거). PC 는 2026-10-08 `dc959e394` 로 같은 말을
            붙였고 폰은 0파일이었다.
            ★끈 고객에게는 0픽셀이다★ — ⟪조용한 앱⟫ 이 맞는 사실이다(§178).
            ★맨 `lineHeight` 를 안 적는다★ 네 배율 다 여러 줄인 글이라 자연 줄상자가
            배율만큼 같이 커지는 쪽이 맞다(`lib/scaledLineHeight` 머리말). */}
        {(() => {
          const soundNote = mobileAlertSoundNote({ alertMode });
          if (!soundNote) return null;
          return (
            <View style={styles.soundNote}>
              <Text style={styles.soundNoteBody}>{soundNote.body}</Text>
              <TouchableOpacity
                onPress={() => router.push(MOBILE_ALERT_SOUND_CHANNEL_ROUTE as any)}
              >
                <Text style={styles.soundNoteCta}>{soundNote.cta} →</Text>
              </TouchableOpacity>
            </View>
          );
        })()}

        {/* ── 확장 기능 (v9~v10.3) ─ 모든 기능 통합 진입점 ─────────── */}
        <SectionHeader title="시스템트레이딩" />
        <View style={styles.featureGrid}>
          <FeatureCard
            icon="wallet"
            title="통합 포트폴리오"
            subtitle="5자산군 KRW 환산"
            onPress={() => router.push('/portfolio' as any)}
          />
          <FeatureCard
            icon="calendar"
            title={SCHEDULED_SCREEN_TITLE}
            subtitle="내 조건 시스템 트레이딩"
            onPress={() => router.push('/(tabs)/scheduled' as any)}
          />
          <FeatureCard
            icon="layers"
            title={INSTANCES_SCREEN_TITLE}
            subtitle="5자산군 계좌"
            onPress={() => router.push('/(tabs)/instances' as any)}
          />
          <FeatureCard
            icon="add-circle"
            title={INSTANCE_ADD_CARD_TITLE}
            subtitle="증권사·거래소 추가"
            onPress={() => router.push('/instance-add' as any)}
          />
          {/* ★들어가는 문이 «0개» 였다 (2026-09-14, 조각 ⓐ-2ᵐᵒᵇ²…ᵈᵒᵒʳ)★
              `app/(tabs)/crypto-home.tsx` 는 탭바에서 숨긴 화면인데
              (`_layout.tsx:82` — `href: null`), 그 화면으로 가는 길이 폰 전체에
              **한 건도 없었다**(`'/(tabs)/crypto-home'` 을 repo 전체에서 0건으로 셌다).
              같은 꼴로 숨긴 나머지 셋은 전부 이 카드 격자에서 들어간다
              (instances 6건 · scheduled 4건 · sniper 1건). 이 화면만 문이 없었다.
              ★여기에 둔다★ 코인 계좌를 만드는 자리(바로 위 [새 인스턴스])와
              붙여 놓는다 — 계좌를 만든 고객이 그 전략을 볼 곳이 바로 다음 칸이다. */}
          <FeatureCard
            icon="logo-bitcoin"
            title="코인 전략"
            subtitle="실행 중 전략·잔고"
            onPress={() => router.push('/(tabs)/crypto-home' as any)}
          />
          <FeatureCard
            icon="trending-up"
            title="모의투자 매매"
            subtitle={mockTradingEntrySubtitle(mockShown)}
            onPress={() => router.push('/mock-trading' as any)}
          />
          {/* 인스턴스 생성이 필요 없는 간편 모의투자 — 위 화면과 별개로 함께 제공 */}
          <FeatureCard
            icon="school"
            title="모의투자 (간편)"
            subtitle="계정 없이 실시세 연습"
            onPress={() => router.push('/paper-account' as any)}
          />
          <FeatureCard
            icon="stats-chart"
            title="모의투자 성과"
            subtitle="승률·자산 추이"
            onPress={() => router.push('/paper-performance' as any)}
          />
          {/* 홈페이지 랜딩 #builder 의 모바일 버전 진입점 — 추가만, 기존 카드는 그대로 */}
          <FeatureCard
            icon="construct"
            title="내 규칙 만들기"
            subtitle="4단계로 규칙 조립"
            onPress={() => router.push('/rule-builder' as any)}
          />
        </View>

        {/* ★[새로고침] 이 무엇을 다시 셌는지 · 그것이 언제 것인지★ (조각 ᵈʳᵛ-ʰᵈʳˢᵘᵖ²²¹)
            위 카드의 숫자는 계좌를 새로 만들지 않은 회에는 그대로다. 그러면 누른 결과가
            한 픽셀도 안 보여 「아무 일도 안 하는 버튼」이 된다 — 그래서 센 시각을 적는다.
            실패한 회에는 경고색으로, 지난 숫자가 언제 것인지와 함께 말한다(§178).
            문장은 `lib/systemCountRefresh` 한 벌에 있다. */}
        {countNote ? (
          <Text
            style={[
              styles.countNote,
              systemCountNoteIsFailure({ countedAt, failed: countFailed }) && styles.countNoteFail,
            ]}
          >
            {countNote}
          </Text>
        ) : null}

        <SectionHeader title="AI · 분석" />
        <View style={styles.featureGrid}>
          <FeatureCard
            icon="sparkles"
            title="AI 코파일럿"
            subtitle="자연어 질문"
            onPress={() => router.push('/copilot' as any)}
          />
          <FeatureCard
            icon="newspaper"
            title="시장 브리핑"
            subtitle="06·18시 AI 스캔"
            onPress={() => router.push('/briefing' as any)}
          />
          <FeatureCard
            icon="flask"
            title="AI 매매 연구실"
            subtitle="챔피언 전략"
            onPress={() => router.push('/ai-research' as any)}
          />
          <FeatureCard
            icon="flash"
            title="AI 자동화"
            subtitle="워크플로우"
            onPress={() => router.push('/ai-workflows' as any)}
          />
          <FeatureCard
            icon="trending-up"
            title="실전 모의투자"
            subtitle="가상 1000만원"
            onPress={() => router.push('/paper-trading' as any)}
          />
          <FeatureCard
            icon="bar-chart"
            title="모의투자 통계"
            subtitle="일별 손익 분석"
            onPress={() => router.push('/paper-stats' as any)}
          />
          <FeatureCard
            icon="radio"
            title="라이브 신호"
            subtitle="챔피언 → 예약"
            onPress={() => router.push('/live-signals' as any)}
          />
        </View>

        <SectionHeader title="모니터링" />
        <View style={styles.featureGrid}>
          <FeatureCard
            icon="rocket"
            title="SNIPER 시그널"
            subtitle="코인 스캐너"
            onPress={() => router.push('/(tabs)/sniper' as any)}
          />
          <FeatureCard
            icon="globe"
            title="거래소"
            subtitle="KRX · NXT"
            onPress={() => router.push('/venues' as any)}
          />
          <FeatureCard
            icon="document-text"
            title="실주문 감사"
            subtitle="내 매매 추적"
            onPress={() => router.push('/my-audit' as any)}
          />
          <FeatureCard
            icon="receipt"
            title="매매일지"
            subtitle="주문 거절 사유"
            onPress={() => router.push('/trade-logs' as any)}
          />
          {/* ★안 읽은 건수를 여기서 말한다(조각 ᵈʳᵛ-h⁴ᵐ⁶)★ 폰에는 푸시가 없고
              알림함으로 가는 길이 이 카드 하나뿐이라, 종전에는 체결·라이센스 만료
              알림이 쌓여도 고객에게 알리는 자리가 0곳이었다. 못 세면(조회 실패·
              로그아웃) `null` 이라 이 배지는 종전처럼 아예 안 뜬다(§178). */}
          <FeatureCard
            icon="notifications"
            title="알림"
            subtitle="실시간 푸시"
            badge={notificationBadgeText(notificationUnread)}
            onPress={() => router.push('/notifications' as any)}
          />
        </View>

        <View style={{ height: 24 }} />
      </ScrollView>

      {/* 하단 적용 버튼 */}
      <View style={styles.footer}>
        <TouchableOpacity style={styles.applyBtn} onPress={onApply}>
          <Text style={styles.applyBtnText}>적용</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

function FeatureCard({
  icon,
  title,
  subtitle,
  onPress,
  badge,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle: string;
  onPress: () => void;
  /** 있을 때만 그린다 — `null` 이면 칸 자체를 만들지 않는다(빈 배지는 뜻이 없다). */
  badge?: string | null;
}) {
  return (
    <TouchableOpacity style={styles.featureCard} onPress={onPress} activeOpacity={0.7}>
      <Ionicons name={icon} size={22} color={Colors.primary} />
      {badge ? (
        <View style={styles.featureBadge}><Text style={styles.featureBadgeText}>{badge}</Text></View>
      ) : null}
      <Text style={styles.featureTitle} numberOfLines={1}>{title}</Text>
      <Text style={styles.featureSubtitle} numberOfLines={1}>{subtitle}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },

  unit: {
    color: Colors.textMuted,
    fontSize: FontSize.sm,
    paddingHorizontal: 4,
  },

  toggleChip: {
    backgroundColor: Colors.buttonNeutral,
    paddingHorizontal: 22,
    paddingVertical: 7,
    borderRadius: Radius.xs,
  },
  toggleChipOn: {
    backgroundColor: Colors.beige,
  },
  toggleChipText: {
    color: Colors.textMuted,
    fontSize: FontSize.sm,
    fontWeight: FontWeight.medium,
  },
  toggleChipTextOn: {
    color: Colors.textPrimary,
  },

  roundGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: Spacing.lg,
    gap: 6,
    marginBottom: Spacing.md,
  },
  roundCell: {
    width: '18.5%',
    paddingVertical: 10,
    backgroundColor: Colors.inputBg,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.xs,
    alignItems: 'center',
  },
  roundCellOn: {
    backgroundColor: Colors.surfaceLight,
    borderColor: Colors.textPrimary,
  },
  roundText: {
    color: Colors.textMuted,
    fontSize: FontSize.sm,
    fontWeight: FontWeight.medium,
  },
  roundTextOn: {
    color: Colors.textPrimary,
    fontWeight: FontWeight.bold,
  },
  // ★적어 둔 회차에만 서는 점★ (조각 `ᵈʳᵛ-ᵖʰⁿʳⁿᵈᵏᵉᵉᵖ`) 열 칸이 똑같이 생겨
  //   ⟪어느 회차에 적어 두었는지⟫ 를 알 길이 0곳이었다. 안 적었으면 0픽셀이다.
  roundDot: {
    // ★칸 높이를 한 픽셀도 늘리지 않는다★ 흐름에 넣으면 점이 선 칸만 키가 커져
    //   격자 줄이 들쭉날쭉해진다(점 없는 고객의 화면까지 바뀐다).
    position: 'absolute',
    bottom: 3,
    alignSelf: 'center',
    width: 4, height: 4, borderRadius: 2,
    backgroundColor: Colors.textMuted,
  },
  roundDotOn: {
    backgroundColor: Colors.textPrimary,
  },
  // 격자 아래 한 줄 — 적어 둔 회차가 0개면 한 글자도 안 적는다.
  roundFilledNote: {
    color: Colors.textMuted,
    fontSize: FontSize.xs,
    paddingHorizontal: Spacing.lg,
    marginTop: -Spacing.xs,
    marginBottom: Spacing.sm,
  },

  // ★이 화면이 «어디까지 하는지» 를 맨 위에서 말하는 칸★ 잠긴 것도 실패한 것도
  //   아니라 「아직 안 이어졌다」라서, 오류 빨강이 아니라 경고색을 쓴다.
  scopeNotice: {
    flexDirection: 'row', gap: 10, alignItems: 'flex-start',
    margin: Spacing.lg, padding: Spacing.lg,
    backgroundColor: Colors.warning + '15',
    borderWidth: 1, borderColor: Colors.warning + '40',
    borderRadius: Radius.md,
  },
  // 못 읽은 회의 띠 — ★생김새는 위 안내와 같은 꼴이고 색만 에러다★ (`ᵈʳᵛ-ᵖʰⁿˡᵈᶠᵃⁱˡ`).
  //   ★줄높이는 `scopeNoticeBodyLH` 그 한 벌을 쓴다 — StyleSheet 에 맨 `lineHeight`
  //   를 다시 적지 않는다(`systemFormScopeLineHeight` 가 0건을 못 박는다)★ 그 값(19)
  //   은 fs 12 · 폭 280px 에서 잰 것이고 이 띠의 조상 셈이 ⟪같은 280px⟫ 이다
  //   (`marginHorizontal` 12×2 · border 1×2 · padding 12×2 · 아이콘 20 + gap 10 —
  //   아이콘은 `allowFontScaling: false` 라 배율로 안 커진다) · 글자 크기도 같은
  //   `FontSize.sm` 이다 ⟹ 같은 줄높이가 맞다(줄높이는 글자 ⟪수⟫ 가 아니라 글자
  //   ⟪크기⟫ 가 정한다). ★몇 줄이 되는지는 안 쟀다★ — 본문이 더 길어 더 접힌다(§178).
  //   본문 style 을 따로 둔 사유는 위 안내의 한 자리 쓰임을 시험이 ★1건으로★ 박기
  //   때문이다(`systemFormScopeLineHeight.test.ts`) — 색·크기는 같은 값이다.
  loadFailNotice: {
    flexDirection: 'row', gap: 10, alignItems: 'flex-start',
    marginHorizontal: Spacing.lg, marginBottom: Spacing.lg, padding: Spacing.lg,
    backgroundColor: Colors.errorBg,
    borderWidth: 1, borderColor: Colors.errorBorder,
    borderRadius: Radius.md,
  },
  loadFailNoticeTitle: {
    color: Colors.error, fontSize: FontSize.base, fontWeight: FontWeight.bold,
    marginBottom: 4,
  },
  loadFailNoticeBody: {
    color: Colors.textSecondary, fontSize: FontSize.sm,
  },
  scopeNoticeTitle: {
    color: Colors.warning, fontSize: FontSize.base, fontWeight: FontWeight.bold,
    marginBottom: 4,
  },
  // ★줄 높이를 여기 다시 적지 않는다★ 배율만큼 키운 값 한 벌이 정한다 —
  //   `scaledLineHeight(SYSTEM_FORM_NOTICE_BODY_LINE_HEIGHT, fontScale)`.
  scopeNoticeBody: {
    color: Colors.textSecondary, fontSize: FontSize.sm,
  },
  scopeNoticeBtn: { marginTop: 10, alignSelf: 'flex-start' },
  scopeNoticeBtnText: {
    color: Colors.primary, fontSize: FontSize.sm, fontWeight: FontWeight.bold,
  },

  // [새로고침] 이 다시 센 것과 그 시각을 적는 한 줄. 실패한 회에만 경고색으로 간다.
  countNote: {
    color: Colors.textMuted,
    fontSize: FontSize.xs,
    paddingHorizontal: Spacing.lg,
    marginTop: -Spacing.xs,
    marginBottom: Spacing.md,
  },
  countNoteFail: {
    color: Colors.warning,
  },

  // ★켜 둔 토글이 ⟪거짓 약속⟫ 이라는 사실을 말하는 칸★ (조각 `ᵈʳᵛ-ᵐᵒᵇᵃˡʳᵗˢⁿᵈ`)
  //   ★쓰는 자리가 둘이다★ 「기본 설정 › 알림설정 [소리]」 와 「매수전략 설정 ›
  //   연속 차수 매수금지」(조각 `ᵈʳᵛ-ᵖʰⁿᶜᵒⁿˢᵉᶜ` · 2026-10-09) — 같은 꼴·같은 색으로
  //   말하므로 ★새 style 을 만들지 않는다★(두 벌이면 한쪽이 낡는다).
  //   잠긴 것도 실패한 것도 아니라 「아직 기능이 없다」라서 ⟪맨 위 안내와 같은 경고색⟫
  //   을 쓴다(오류 빨강이 아니다) · 끈 고객에게는 이 칸이 0픽셀이다.
  //   ★맨 `lineHeight` 를 안 적는다★ 네 배율 다 여러 줄인 글이고(한 벌 머리말에 실측)
  //   맨 값을 적으면 RN 이 그것만 배율로 안 곱해 줄이 붙는다.
  soundNote: {
    marginHorizontal: Spacing.lg,
    marginTop: -Spacing.xs,
    marginBottom: Spacing.md,
    padding: Spacing.base,
    backgroundColor: Colors.warning + '15',
    borderWidth: 1, borderColor: Colors.warning + '40',
    borderRadius: Radius.md,
  },
  soundNoteBody: {
    color: Colors.textSecondary,
    fontSize: FontSize.xs,
  },
  soundNoteCta: {
    color: Colors.primary,
    fontSize: FontSize.xs,
    fontWeight: FontWeight.bold,
    marginTop: Spacing.sm,
  },

  featureGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: Spacing.lg,
    gap: Spacing.md,
    marginBottom: Spacing.md,
  },
  featureCard: {
    width: '31.5%',
    flexGrow: 1,
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    paddingVertical: 16,
    paddingHorizontal: Spacing.md,
    alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
  },
  // 안 읽은 알림 배지 — 홈 탭의 `menuBadge` 와 같은 꼴이다(같은 뜻을 두 모양으로 말하지 않는다).
  featureBadge: {
    position: 'absolute', top: 6, right: 6,
    minWidth: 18, paddingHorizontal: 5, paddingVertical: 1, borderRadius: Radius.pill,
    backgroundColor: Colors.success, alignItems: 'center', justifyContent: 'center',
  },
  featureBadgeText: { fontSize: FontSize.xxs, fontWeight: FontWeight.bold, color: Colors.background },

  featureTitle: {
    color: Colors.textPrimary,
    fontSize: FontSize.sm,
    fontWeight: FontWeight.bold,
    marginTop: 6,
    textAlign: 'center',
  },
  featureSubtitle: {
    color: Colors.textMuted,
    fontSize: FontSize.xxs,
    marginTop: 2,
    textAlign: 'center',
  },

  footer: {
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    backgroundColor: Colors.background,
    borderTopWidth: 1,
    borderTopColor: Colors.borderDark,
  },
  applyBtn: {
    alignSelf: 'flex-end',
    backgroundColor: Colors.beige,
    paddingHorizontal: 32,
    paddingVertical: 10,
    borderRadius: Radius.sm,
  },
  applyBtnText: {
    color: Colors.textPrimary,
    fontSize: FontSize.md,
    fontWeight: FontWeight.bold,
  },
});

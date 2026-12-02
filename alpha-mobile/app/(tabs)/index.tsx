// 홈 — 토스식 심플 리디자인 (2026-07, Fable5)
// 원칙: 첫 화면엔 "내 돈이 어떻게 되고 있나" + 핵심 행동 4개만.
// 상세 지표/전문 메뉴는 '전체 메뉴' 접기 안으로 (기존 기능 전부 유지 — 접근 경로만 정리).
// 구버전 정밀재현 홈은 git 히스토리(0c3a4dd1 이전) 참조.

import React, { useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, RefreshControl, useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Colors, FontSize, FontWeight, Spacing, Radius } from '@/constants/colors';
import auth from '../../src/store/auth';
import { useInstances } from '../../src/store/instances';
import api, { type OnboardingProgress, type AiCommentary, type MyLicense } from '../../src/api/client';
import { useRealtimeData } from '../../src/services/websocket';
import DailySummaryCard from '../../components/DailySummaryCard';
import { systemTradingStatusView } from '../../src/lib/systemTradingStatus';
import { homeAssetMeasure, ASSET_PLACEHOLDER } from '../../src/lib/homeAssetMeasured';
import {
  homeAssetFailNote, HOME_ASSET_FAIL_TITLE, HOME_ASSET_RETRY_LABEL,
} from '../../src/lib/homeAssetFailNote';
import { syncFreshness, aggregateSyncNote } from '../../src/lib/syncFreshness';
import { homeAccountChipLabel, HOME_NO_ACCOUNT_NOTE } from '../../src/lib/homeAccountChip';
import { useFocusInterval } from '../../src/hooks/useFocusInterval';
import { supportUnreadBadgeText } from '../../src/lib/supportUnread';
import { useSupportUnread } from '../../src/hooks/useSupportUnread';
import { licenseExpiryBanner, LICENSE_EXPIRY_ROUTE } from '../../src/lib/licenseExpiryBanner';
import { homeGradeUnknownNotice, HOME_UNKNOWN_GRADE_ROUTE } from '../../src/lib/homeGradeUnknownNotice';
import { homeInstanceAlert, HOME_INSTANCE_ALERT_ROUTE } from '../../src/lib/homeInstanceAlert';
import { scaledLineHeight } from '../../src/lib/scaledLineHeight';
import { HOME_ASSET_NOTE_LINE_HEIGHTS } from '../../src/lib/homeAssetNoteLineHeights';
import { HOME_ALERT_SUB_LINE_HEIGHT } from '../../src/lib/homeAlertSubLineHeight';
import { HOME_AI_STRIP_LINE_HEIGHT } from '../../src/lib/homeAiStripLineHeight';
import { useTabRefresh } from '../../src/hooks/useTabRefresh';
import { useIndices } from '../../src/api/hooks';
import { marketIndicesView, type MarketIndex } from '../../src/lib/marketIndicesView';

export default function HomeScreen() {
  const router = useRouter();
  // ★줄 높이는 StyleSheet 에 못 적는다★ RN 은 `fontSize` 만 글씨 배율로 곱하고
  //   `lineHeight` 는 안 곱한다 — 배율 1 이하인 회에는 한 픽셀도 안 바뀐다
  //   (`lib/scaledLineHeight`). 값 한 벌은 `lib/homeAssetNoteLineHeights` 다.
  const { fontScale } = useWindowDimensions();
  const assetFailNoteLH = {
    lineHeight: scaledLineHeight(HOME_ASSET_NOTE_LINE_HEIGHTS.assetFailNote, fontScale),
  };
  const assetStaleNoteLH = {
    lineHeight: scaledLineHeight(HOME_ASSET_NOTE_LINE_HEIGHTS.assetStaleNote, fontScale),
  };
  // 맨 위 두 배너(만료 임박 · 매매가 돌지 않는 계좌)의 까닭 줄 — 값 한 벌은
  // `lib/homeAlertSubLineHeight` 다(폭 258 · fs 11 · 밑수 1.5455).
  const licSubLH = { lineHeight: scaledLineHeight(HOME_ALERT_SUB_LINE_HEIGHT, fontScale) };
  // ★「AI 시황 한 줄」 — 이 화면이 오늘 시장을 말하는 유일한 자리다★ 값 한 벌은
  //   `lib/homeAiStripLineHeight` 다(fs 12 · 밑수 1.5833). 옆 배지 🤖 가 배율로 같이
  //   커져 글자 칸이 **좁아지는** 상자라, 앞 조각이 「폭을 따로 재야 한다」고 빼 두었다.
  //   `numberOfLines={2}` 라 줄 높이가 그대로면 두 줄 상자(38px)가 145% 에 필요한
  //   50px 보다 12px 모자라 위아래가 **잘렸다**.
  const aiStripTextLH = { lineHeight: scaledLineHeight(HOME_AI_STRIP_LINE_HEIGHT, fontScale) };
  const {
    instances, activeInstance, totalAsset, totalPnl, totalPnlRate,
    syncingCount, lastSyncAt,
    loading: instLoading, error: instError, refresh: refreshInstances,
  } = useInstances();
  const [refreshing, setRefreshing] = useState(false);
  const [username, setUsername] = useState('회원');
  const [onboarding, setOnboarding] = useState<OnboardingProgress | null>(null);
  const [ai, setAi] = useState<AiCommentary | null>(null);
  // ★만료가 다가오는 것을 폰에서 볼 자리가 여기밖에 없다★ 여태 폰은 만료일을
  //   설정 → 「내 라이선스 현황」 안쪽 한 곳에서만 말했다(PC 는 타이틀바에 늘
  //   떠 있다). 실패하면 `null` 로 남아 아무것도 그리지 않는다(§178).
  const [license, setLicense] = useState<MyLicense | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const { connected: wsConnected } = useRealtimeData();
  // ── KOSPI/KOSDAQ (2026-10-24 — 별개 조각: PC 엔 있었고 폰엔 훅만 있고 0곳이 불렀다) ──
  const indicesFetch = useIndices();
  const indices = marketIndicesView(indicesFetch.data, indicesFetch.loading, indicesFetch.error);
  // 홈은 늘 열려 있는 첫 화면이라 당겨서-새로고침 외에도 조용히 다시 묻는다
  // (장중 시세라 느려도 되는 값 — PC 장외 60초 주기와 같은 간격). 화면을 떠나면 멈춘다.
  useFocusInterval(() => { indicesFetch.refresh(); }, 60_000);

  // 🛟 오류신고·건의 배지 — 「운영자 답변이 새로 달린 내 글」 수.
  //   ★답을 기다리는 쪽이 매일 게시판을 열어야 하는 것은 왕복이 아니다★
  //   규칙은 `src/lib/supportUnread.ts`(PC 와 같은 한 벌). 답이 없으면 아무것도
  //   그리지 않는다(§178). 화면에 들어올 때 한 번만 묻는다(타이머 없음).
  const supportBadge = supportUnreadBadgeText(useSupportUnread());

  // ★큰 자산 카드의 숫자도 sync 스냅샷에서만 나온다★ 인스턴스 탭과 같은 값
  // (`totalAsset`·`totalPnl` 은 둘 다 전체 인스턴스 합계다)이라 낡는 방식도 같다.
  // 앱을 열면 처음 보는 화면이 여기라, 끊긴 값이 지금 값인 척 서 있으면
  // 고객은 그 숫자를 보고 판단한다(§178). 경과를 다시 재는 타이머는
  // `useFocusInterval` 이라 탭을 떠나거나 앱이 백그라운드로 가면 멈춘다(배터리).
  const [nowSec, setNowSec] = useState(() => Date.now() / 1000);
  useFocusInterval(() => setNowSec(Date.now() / 1000), 5000);
  const freshness = syncFreshness({ syncingCount, lastSyncAt, nowSec });
  // ★탭 줄이 못 잡는 구멍 — 홈에도 그대로 있었다★ 위 `freshness` 는 인스턴스 전체의
  //   `Math.max(lastSyncAt)` 하나로 판정해(`src/store/instances.tsx:288`), 계좌가
  //   셋인데 하나만 스냅샷이 끊기고 나머지가 최신이면 `fresh` 라 **아무 말도 안 한다**.
  //   그 사이 카드의 「내 투자」는 끊긴 계좌의 낡은 값까지 더한 합계다(`totalAsset`).
  //   인스턴스 탭은 이 구멍을 `aggregateSyncNote` 로 이미 막았는데, **앱을 열면 처음
  //   보는 화면인 여기는 안 막혀 있었다.** 판정은 그 한 벌 그대로 부른다(§178).
  const aggregateNote = aggregateSyncNote({ tabKind: freshness.kind, instances, nowSec, scope: 'home' });

  useEffect(() => {
    auth.getUser().then((u) => u && setUsername(u));
    api.getOnboardingProgress().then(({ data }) => setOnboarding(data)).catch(() => {});
    api.getAiCommentary().then(({ data }) => setAi(data)).catch(() => {});
    api.getMyLicense().then(({ data }) => setLicense(data)).catch(() => {});
  }, []);

  const onRefresh = () => {
    setRefreshing(true);
    refreshInstances().catch(() => {});
    api.getAiCommentary().then(({ data }) => setAi(data)).catch(() => {});
    api.getMyLicense().then(({ data }) => setLicense(data)).catch(() => {});
    indicesFetch.refresh().catch(() => {});
    setReloadKey((k) => k + 1); // 오늘의 요약 카드도 함께 새로고침
    setTimeout(() => setRefreshing(false), 600);
  };
  /* ★상단줄 [새로고침] 도 이 함수를 부른다 — 조각 ᵈʳᵛ-ʰᵈʳˢᵘᵖ²★ 종전에는 헤더의 그
     아이콘이 다섯 탭 전부에서 죽어 있었다(`onRefresh` 를 넘기는 호출부가 0곳). 새 조회를
     짓지 않고 **이 화면이 이미 가진** 당겨서-새로고침을 그대로 건다 — 그래서 헤더로
     눌러도 아래 `RefreshControl` 의 동그라미가 그대로 돈다. */
  useTabRefresh(onRefresh);

  // §178 — 가짜 데모 자산 금지. 실 잔고만 표시하고, 미연결/오프라인은 정직한 상태로 노출.
  //   offline  : 목록 조회 실패 (store error) → 사유를 그대로 (㋿¹⁴⁴)
  //   connected: 활성 인스턴스 있음 → 실 잔고(0원이라도 실데이터)
  //   none     : 인스턴스 없음 → "계좌 미연결" 안내
  const offline = !!instError && instances.length === 0;
  const connected = !!activeInstance;
  const asset = totalAsset;
  const pnl = totalPnl;
  const pnlRate = totalPnlRate;
  const pnlColor = pnl > 0 ? Colors.profit : pnl < 0 ? Colors.loss : Colors.textMuted;
  // ★칩이 카드의 숫자와 같은 것을 말하게 한다★ `asset`·`pnl` 은 store 가
  //   `instances` 를 통째로 더한 **전체 합계**인데 라벨만 한 계좌 이름이었다 —
  //   계좌가 셋인 고객은 「코인봇1」이라 적힌 카드가 세 계좌의 합을 세우는 것을 본다.
  //   칩은 인스턴스 탭으로 가는 이동 버튼일 뿐 숫자의 주인을 고르는 선택기가 아니라
  //   (아래 `onPress`), 고칠 것은 숫자가 아니라 라벨이다(`src/lib/homeAccountChip.ts`).
  //   계좌가 1개인 고객은 종전과 한 글자도 같다.
  const accountLabel = homeAccountChipLabel({
    instanceCount: instances.length,
    activeName: activeInstance ? activeInstance.name : null,
    offline,
  });

  // §178 — 「시스템트레이딩 실행 중」은 **실제 가동 계좌 수**에서만 나온다.
  //   고치기 전에는 `useState(true)` 하드코딩이라 계좌가 0개여도 늘 초록 '실행 중'
  //   이었고, 옆 스위치는 로컬 상태만 바꿔 **끄면 멈춘 것처럼 보이지만 아무것도
  //   안 멈췄다.** 실제 시작/중지는 인스턴스 탭에 있어 그리로 보낸다.
  /* 큰 숫자가 «잰 값» 인지 «아직 못 잰 것» 인지 — 판정은 한 벌이 한다. */
  const assetMeasure = homeAssetMeasure({
    lastSyncAt,
    runningCount: instances.filter((i) => i.status === 'running').length,
  });

  const systemStatus = systemTradingStatusView({
    instances,
    loading: instLoading,
    error: instError,
  });

  // 만료가 D-7 안으로 들어왔을 때만 뜬다(서버가 첫 만료 알림을 보내는 날과 같은 자).
  // 규칙은 `src/lib/licenseExpiryBanner.ts` — 남은 일수를 서버가 안 주면 안 그린다.
  const licBanner = licenseExpiryBanner(license);
  // ★돈을 낸 고객의 등급이 한도표에 없어 «체험판 한도»가 걸려 있는 것을 홈이 말한다★
  //   (2026-10-01 · BACKLOG `ᵈʳᵛ-ᵘⁿᵍʳᵈⁿᵒᵗᵉ²`) 이 사실이 적힌 자리는 여태 ⑴ 주문
  //   거부 사유(★막힌 뒤★) ⑵ PC 「내 라이선스」 ⑶ 설정 → 「내 라이선스 현황」
  //   셋뿐이라 **찾아 들어가야** 보였다. 앱을 켜서 처음 보는 이 화면은 조용했다.
  //   규칙·문장은 `src/lib/homeGradeUnknownNotice.ts` 한 벌 — ★새 조회 0건★
  //   (만료 배너가 쓰는 그 응답을 그대로 읽는다) · 문장은 서버가 거부 사유에 쓰는
  //   같은 한 벌이라 상담이 갈라질 수 없다. 서버가 안 주면 안 그린다(§178).
  const gradeUnknown = homeGradeUnknownNotice(license);
  // ★홈은 「가동 중인 계좌 수」만 셌다★ `systemTradingStatusView` 는 status==='running'
  //   을 셀 뿐이라, 계좌가 둘인 고객은 한쪽이 증권사 연결 실패로 죽어 있어도 초록불에
  //   「실행 중」을 본다. 그런데 「왜 안 도는가」는 폰이 **이미 손에 들고 있다** —
  //   서버가 적어 준 `stop_notice` 와 어댑터 없는 증권사 판정(`deadInstanceNotice`).
  //   계좌 탭 카드만 그것을 그렸고, 앱을 켜서 처음 보는 이 화면은 조용했다.
  //   규칙은 `src/lib/homeInstanceAlert.ts` — 새 조회 0건, 문장은 서버 것 그대로.
  //   사유가 없는 정지(고객이 직접 멈춘 것)에는 아무 말도 하지 않는다(§178).
  const instAlert = homeInstanceAlert(instances);
  const licTint = licBanner?.tone === 'warn' ? Colors.warning : Colors.error;
  const licTintBg = licBanner?.tone === 'warn' ? Colors.warningBg : Colors.errorBg;
  const licTintBorder = licBanner?.tone === 'warn' ? Colors.warningBorder : Colors.errorBorder;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ padding: Spacing.md, paddingBottom: 40 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />}
    >
      {/* 인사 + 연결 상태 */}
      <View style={styles.greetRow}>
        <Text style={styles.greet}>안녕하세요, {username}님</Text>
        <View style={[styles.wsDot, { backgroundColor: wsConnected ? Colors.success : Colors.textMuted }]} />
      </View>

      {/* ── KOSPI/KOSDAQ — PC 하단 상태바와 같은 칸, 폰은 홈 맨 위다 ───── */}
      <View style={styles.indicesRow}>
        <IndexCell label="KOSPI" idx={indices.kospi} />
        <View style={styles.indexDivider} />
        <IndexCell label="KOSDAQ" idx={indices.kosdaq} />
      </View>
      {!!indices.note && <Text style={styles.indicesNote} numberOfLines={1}>{indices.note}</Text>}

      {/* 라이선스 만료 임박 (D-7 안으로 들어왔을 때만 · 눌러서 등급·요금 화면으로) */}
      {licBanner && (
        <TouchableOpacity
          style={[styles.licCard, { backgroundColor: licTintBg, borderColor: licTintBorder }]}
          onPress={() => router.push(LICENSE_EXPIRY_ROUTE as any)}
          activeOpacity={0.8}
        >
          <Ionicons name="alert-circle" size={20} color={licTint} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.licTitle, { color: licTint }]}>{licBanner.title}</Text>
            <Text style={[styles.licSub, licSubLH]}>{licBanner.sub}</Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
        </TouchableOpacity>
      )}

      {/* 등급이 한도표에 없어 체험판 한도가 걸려 있다 (서버가 그 문장을 줄 때만) */}
      {gradeUnknown && (
        <TouchableOpacity
          style={[styles.licCard, { backgroundColor: Colors.warningBg, borderColor: Colors.warningBorder }]}
          onPress={() => router.push(HOME_UNKNOWN_GRADE_ROUTE as any)}
          activeOpacity={0.8}
        >
          <Ionicons name="lock-closed" size={20} color={Colors.warning} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.licTitle, { color: Colors.warning }]}>{gradeUnknown.title}</Text>
            <Text style={[styles.licSub, licSubLH]}>{gradeUnknown.sub}</Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
        </TouchableOpacity>
      )}

      {/* 매매가 돌지 않는 계좌 (사유가 있는 것만 · 눌러서 계좌 탭으로) */}
      {instAlert && (
        <TouchableOpacity
          style={styles.instAlertCard}
          onPress={() => router.push(HOME_INSTANCE_ALERT_ROUTE as any)}
          activeOpacity={0.8}
        >
          <Ionicons name="warning" size={20} color={Colors.error} />
          <View style={{ flex: 1 }}>
            <Text style={styles.instAlertTitle}>{instAlert.title}</Text>
            <Text style={[styles.licSub, licSubLH]}>{instAlert.sub}</Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
        </TouchableOpacity>
      )}

      {/* 온보딩 (미완료 시에만) */}
      {onboarding && onboarding.percent < 100 && (
        <TouchableOpacity style={styles.onboardCard} onPress={() => router.push('/onboarding' as any)}>
          <Text style={styles.onboardTitle}>🚀 시작 가이드 {onboarding.percent}%</Text>
          <View style={styles.onboardBar}>
            <View style={[styles.onboardFill, { width: `${onboarding.percent}%` }]} />
          </View>
        </TouchableOpacity>
      )}

      {/* ── 큰 자산 카드 (토스식 핵심) ───────────────────── */}
      <View style={styles.assetCard}>
        <View style={styles.assetTop}>
          <Text style={styles.assetLabel}>내 투자</Text>
          <TouchableOpacity style={styles.accountChip} onPress={() => router.push('/(tabs)/instances' as any)}>
            <Text style={styles.accountChipText}>{accountLabel}</Text>
            <Ionicons name="chevron-forward" size={13} color={Colors.textMuted} />
          </TouchableOpacity>
        </View>

        {offline ? (
          <>
            <Text style={[styles.assetValue, { color: Colors.textMuted }]}>—</Text>
            {/* ★사유를 손에 들고도 버리지 않는다★ 여태는 401(`인증 만료`)·500·콜드스타트
                타임아웃이 전부 「백엔드 연결 실패」 한 마디였다 — 절반은 연결이 된 상태다.
                스토어(`src/store/instances.tsx:157`)가 이미 담아 둔 말을 그대로 싣는다. */}
            <Text style={[styles.assetPnl, { color: Colors.warning }]}>{HOME_ASSET_FAIL_TITLE}</Text>
            <Text style={[styles.assetFailNote, assetFailNoteLH]}>{homeAssetFailNote(instError)}</Text>
            <TouchableOpacity
              onPress={() => refreshInstances().catch(() => {})}
              activeOpacity={0.7}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Text style={styles.assetFailRetry}>{HOME_ASSET_RETRY_LABEL}</Text>
            </TouchableOpacity>
          </>
        ) : connected && assetMeasure.kind === 'never' ? (
          /* ★«잰 0원» 과 «아직 못 잼» 을 같은 글자로 말하지 않는다★ (2026-09-16 실측)
             모의 계좌를 막 만든 고객에게 큰 글씨로 「0원」이 떴다. 그런데 계좌를
             만들 때 화면은 「가상자금 1,000만원으로 시작합니다」라고 약속했고, 그
             돈은 실제로 있다(`/api/account/summary` → cash_balance 10,000,000).
             0원인 까닭은 홈이 읽는 곳이 인스턴스 «스냅샷» 이고, 한 번도 가동한 적이
             없어 그것이 비어 있기 때문이다(`/api/instances/sync-cache` → {}).
             ★계좌 요약 숫자를 대신 그리지 않는다★ 그건 다른 값이다(계좌 전체 vs
             이 인스턴스) — 가져다 채우면 그거야말로 지어내는 것이다.
             ★기존 `syncFreshness` 로는 안 잡힌다★ 그 판정은 `syncingCount > 0`
             일 때만 보는데, 지금은 계좌가 «중지» 라 idle 이다(`lib/homeAssetMeasured`). */
          <>
            <Text style={[styles.assetValue, { color: Colors.textMuted }]}>{ASSET_PLACEHOLDER}</Text>
            <Text style={[styles.assetPnl, { color: Colors.textMuted }]}>{assetMeasure.note}</Text>
          </>
        ) : connected ? (
          <>
            <Text style={styles.assetValue}>{asset.toLocaleString()}원</Text>
            <Text style={[styles.assetPnl, { color: pnlColor }]}>
              오늘 {pnl >= 0 ? '+' : ''}{pnl.toLocaleString()}원 ({pnlRate >= 0 ? '+' : ''}{pnlRate.toFixed(2)}%)
            </Text>
            {/* ★숫자가 언제 받은 것인지 말한다★ 인스턴스 탭과 같은 판정·같은 문구다
                (`src/lib/syncFreshness.ts`). sync 대상이 없으면(`idle`) 한 글자도
                안 띄우고, 방금 받은 값(`fresh`)에도 줄을 붙이지 않는다.
                ★`offline` 갈래에는 안 붙인다★ 거긴 이미 `homeAssetFailNote` 사유
                줄이 있어 두 줄이 겹친다. `none` 갈래는 「—」라 낡을 숫자가 없다. */}
            {(freshness.kind === 'stale' || freshness.kind === 'never') && (
              <Text style={[styles.assetStaleNote, assetStaleNoteLH]}>{freshness.note}</Text>
            )}
            {/* ★전체는 최신인데 «그중 하나»가 끊긴 회★ 위 줄은 그때 0픽셀이다
                (`Math.max`). 같은 말을 두 번 하지 않는 규약은 판정 안에 있다 —
                `aggregateSyncNote` 가 `stale`·`never` 에서 `null` 을 돌려준다. */}
            {!!aggregateNote && (
              <Text style={[styles.assetStaleNote, assetStaleNoteLH]}>{aggregateNote}</Text>
            )}
          </>
        ) : (
          <>
            <Text style={[styles.assetValue, { color: Colors.textMuted }]}>—</Text>
            <Text style={[styles.assetPnl, { color: Colors.textMuted }]}>
              {instLoading ? '불러오는 중…' : HOME_NO_ACCOUNT_NOTE}
            </Text>
          </>
        )}

        {/* 시스템트레이딩 상태 — 카드 안에 한 줄 (실제 가동 계좌 수에서 나온다)
            ★'blind' 는 «가동으로 세어졌지만 주문이 한 건도 못 나가는» 회다★ 회색(중지)
            으로 칠하면 고객이 직접 멈춰 둔 것과 구별이 안 되고, 초록으로 칠하면 바로
            아래 빨강 배너와 정반대 말이 된다 — PC 좌상단 패널과 같이 빨강으로 칠한다
            (`alpha-desktop/src/components/trading/RunningStatus.tsx` `text-loss`). */}
        <View style={styles.systemRow}>
          <View
            style={[
              styles.sysDot,
              {
                backgroundColor:
                  systemStatus.tone === 'blind'
                    ? Colors.error
                    : systemStatus.active ? Colors.primary : Colors.textMuted,
              },
            ]}
          />
          <Text
            style={[
              styles.systemText,
              systemStatus.tone === 'blind'
                ? { color: Colors.error }
                : systemStatus.active ? null : { color: Colors.textMuted },
            ]}
          >
            {systemStatus.text}
          </Text>
          {systemStatus.actionText ? (
            <TouchableOpacity
              onPress={() => {
                if (systemStatus.tone === 'unknown') { refreshInstances().catch(() => {}); return; }
                router.push('/(tabs)/instances' as any);
              }}
              activeOpacity={0.7}
              style={styles.systemAction}
            >
              <Text style={styles.systemActionText}>{systemStatus.actionText}</Text>
              <Ionicons name="chevron-forward" size={13} color={Colors.primary} />
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      {/* ── 오늘의 요약 (Phase B4 — 매일 여는 습관 훅) ────── */}
      <DailySummaryCard reloadKey={reloadKey} />

      {/* ── 핵심 액션 2×2 ───────────────────────────────── */}
      <View style={styles.grid}>
        <ActionCard icon="flash" label="시스템트레이딩" sub="전략 등록·관리"
          onPress={() => router.push('/(tabs)/scheduled' as any)} />
        <ActionCard icon="chatbubbles" label="커뮤니티" sub="익명 + AI 댓글"
          onPress={() => router.push('/community' as any)} />
        <ActionCard icon="sparkles" label="AI 시황" sub="매일 자동 브리핑"
          onPress={() => router.push('/briefing' as any)} />
        <ActionCard icon="wallet" label="내 계좌" sub="잔고·체결 내역"
          onPress={() => router.push('/(tabs)/account' as any)} />
      </View>

      {/* ── AI 시황 한 줄 (있을 때만) ────────────────────── */}
      {ai?.available && ai.text ? (
        <TouchableOpacity style={styles.aiStrip} onPress={() => router.push('/community' as any)}>
          <Text style={styles.aiStripBadge}>🤖</Text>
          <Text style={[styles.aiStripText, aiStripTextLH]} numberOfLines={2}>{ai.text}</Text>
        </TouchableOpacity>
      ) : null}

      {/* ── 전체 메뉴 (접기 — 전문 기능 전부 여기) ───────── */}
      <TouchableOpacity style={styles.moreToggle} onPress={() => setShowAll(!showAll)}>
        <Text style={styles.moreToggleText}>전체 메뉴</Text>
        <Ionicons name={showAll ? 'chevron-up' : 'chevron-down'} size={16} color={Colors.textMuted} />
      </TouchableOpacity>

      {showAll && (
        <View style={styles.menuList}>
          <MenuRow icon="📰" label="시장 브리핑" onPress={() => router.push('/briefing' as any)} />
          <MenuRow icon="🔬" label="AI 매매 연구실" onPress={() => router.push('/ai-research' as any)} />
          <MenuRow icon="⚡" label="AI 자동화" onPress={() => router.push('/ai-workflows' as any)} />
          <MenuRow icon="📈" label="실전 모의투자" onPress={() => router.push('/paper-trading' as any)} />
          <MenuRow icon="🎯" label="라이브 매매 신호" onPress={() => router.push('/live-signals' as any)} />
          <MenuRow icon="🏪" label="전략마켓 (설정 공유)" onPress={() => router.push('/marketplace' as any)} />
          <MenuRow icon="🏛" label="거래소 정보 (KRX·NXT)" onPress={() => router.push('/venues' as any)} />
          <MenuRow icon="📒" label="매매일지 (주문 사유)" onPress={() => router.push('/trade-logs' as any)} />
          <MenuRow icon="📋" label="실주문 감사 로그" onPress={() => router.push('/my-audit' as any)} />
          <MenuRow icon="🔔" label="알림 채널 연결" onPress={() => router.push('/alert-channels' as any)} />
          <MenuRow icon="🛟" label="오류신고·건의" onPress={() => router.push('/support' as any)}
            badge={supportBadge} />
          <MenuRow icon="⚙️" label="설정" onPress={() => router.push('/settings' as any)} last />
        </View>
      )}
    </ScrollView>
  );
}

/** KOSPI/KOSDAQ 한 칸. 모르는 회(`idx===null`)엔 `—` — 수를 지어내지 않는다(§178). */
function IndexCell({ label, idx }: { label: string; idx: MarketIndex | null }) {
  const color = !idx ? Colors.textMuted : idx.change >= 0 ? Colors.profit : Colors.loss;
  return (
    <View style={styles.indexCell}>
      <Text style={styles.indexLabel}>{label}</Text>
      <Text style={styles.indexValue}>{idx ? idx.value.toFixed(2) : '—'}</Text>
      {idx && (
        <Text style={[styles.indexChange, { color }]}>
          {idx.change >= 0 ? '▲' : '▼'}{Math.abs(idx.change).toFixed(2)}
        </Text>
      )}
    </View>
  );
}

function ActionCard({ icon, label, sub, onPress }: {
  icon: keyof typeof Ionicons.glyphMap; label: string; sub: string; onPress: () => void;
}) {
  return (
    <TouchableOpacity style={styles.actionCard} onPress={onPress} activeOpacity={0.8}>
      <View style={styles.actionIcon}>
        <Ionicons name={icon} size={20} color={Colors.primary} />
      </View>
      <Text style={styles.actionLabel}>{label}</Text>
      <Text style={styles.actionSub}>{sub}</Text>
    </TouchableOpacity>
  );
}

function MenuRow({ icon, label, onPress, last, badge }: {
  icon: string; label: string; onPress: () => void; last?: boolean;
  /** 있을 때만 그린다 — null 이면 칸 자체를 만들지 않는다(빈 배지는 뜻이 없다). */
  badge?: string | null;
}) {
  return (
    <TouchableOpacity
      style={[styles.menuRow, !last && { borderBottomWidth: 1, borderBottomColor: Colors.borderDark }]}
      onPress={onPress}
    >
      <Text style={styles.menuIcon}>{icon}</Text>
      <Text style={styles.menuLabel}>{label}</Text>
      <View style={{ flex: 1 }} />
      {badge ? (
        <View style={styles.menuBadge}><Text style={styles.menuBadgeText}>{badge}</Text></View>
      ) : null}
      <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  greetRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 14 },
  greet: { fontSize: FontSize.xl, fontWeight: FontWeight.bold, color: Colors.textPrimary },
  wsDot: { width: 8, height: 8, borderRadius: 4, marginLeft: 8 },

  indicesRow: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: Colors.surface, borderRadius: Radius.lg, padding: 12, marginBottom: 6,
  },
  indexCell: { flex: 1, flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  indexDivider: { width: 1, height: 16, backgroundColor: Colors.borderDark, marginHorizontal: 10 },
  indexLabel: { fontSize: FontSize.xs, color: Colors.textMuted, fontWeight: FontWeight.medium },
  indexValue: { fontSize: FontSize.sm, color: Colors.textPrimary, fontWeight: FontWeight.semibold },
  indexChange: { fontSize: FontSize.xxs, fontWeight: FontWeight.medium },
  // ★모르는 자리의 사유 — 정상 수신 중엔 그리지 않는다★ (`marketIndicesView.note`)
  indicesNote: { fontSize: FontSize.xxs, color: Colors.textMuted, marginBottom: 12 },

  // 만료 임박 배너 — 온보딩 카드 위(더 급한 말이 먼저 선다).
  licCard: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    borderRadius: Radius.lg, borderWidth: 1, padding: 14, marginBottom: 12,
  },
  licTitle: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
  // ★줄 높이는 여기 없다★ 배율을 따라가야 해서 화면이 `licSubLH` 로 얹는다
  //   (값 한 벌 `lib/homeAlertSubLineHeight`). 두 배너가 이 한 이름을 쓴다.
  licSub: { fontSize: FontSize.xs, color: Colors.textSecondary, marginTop: 3 },

  instAlertCard: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: Colors.errorBg, borderColor: Colors.errorBorder,
    borderRadius: Radius.lg, borderWidth: 1, padding: 14, marginBottom: 12,
  },
  instAlertTitle: { fontSize: FontSize.md, fontWeight: FontWeight.bold, color: Colors.error },

  onboardCard: { backgroundColor: Colors.surface, borderRadius: Radius.lg, padding: 14, marginBottom: 12 },
  onboardTitle: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold, color: Colors.textPrimary, marginBottom: 8 },
  onboardBar: { height: 6, backgroundColor: Colors.borderDark, borderRadius: 3, overflow: 'hidden' },
  onboardFill: { height: 6, backgroundColor: Colors.primary, borderRadius: 3 },

  assetCard: { backgroundColor: Colors.surface, borderRadius: Radius.xl, padding: 20, marginBottom: 14 },
  assetTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  assetLabel: { fontSize: FontSize.sm, color: Colors.textMuted },
  accountChip: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  accountChipText: { fontSize: FontSize.xs, color: Colors.textMuted },
  assetValue: { fontSize: 32, fontWeight: FontWeight.bold, color: Colors.textPrimary, letterSpacing: -0.5 },
  assetPnl: { fontSize: FontSize.md, fontWeight: FontWeight.semibold, marginTop: 6 },
  // 실패 사유는 카드 본문 둘째 줄이다 — 칩(한 줄)에는 안 들어간다(조각 ㋿¹⁴⁴).
  // ★줄 높이는 여기 없다★ 배율을 따라가야 해서 화면이 `assetFailNoteLH` 로 얹는다
  assetFailNote: { fontSize: FontSize.sm, color: Colors.textSecondary, marginTop: 6 },
  // 낡음 안내는 손익 줄 **아래**다 — 숫자를 가리지 않고 뒤이어 말한다(조각 ㋿¹⁸³).
  // ★줄 높이는 여기 없다★ 화면이 `assetStaleNoteLH` 로 얹는다
  assetStaleNote: { fontSize: FontSize.sm, color: Colors.warning, marginTop: 8 },
  assetFailRetry: { fontSize: FontSize.sm, color: Colors.primary, fontWeight: FontWeight.medium, marginTop: 10 },
  systemRow: { flexDirection: 'row', alignItems: 'center', marginTop: 16, paddingTop: 14,
    borderTopWidth: 1, borderTopColor: Colors.borderDark },
  sysDot: { width: 8, height: 8, borderRadius: 4, marginRight: 8 },
  systemText: { flex: 1, fontSize: FontSize.sm, color: Colors.textSecondary, fontWeight: FontWeight.medium },
  systemAction: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  systemActionText: { fontSize: FontSize.xs, color: Colors.primary, fontWeight: FontWeight.medium },

  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 14 },
  actionCard: { width: '48%', flexGrow: 1, backgroundColor: Colors.surface, borderRadius: Radius.lg, padding: 16 },
  actionIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: Colors.primary + '1c',
    justifyContent: 'center', alignItems: 'center', marginBottom: 10 },
  actionLabel: { fontSize: FontSize.md, fontWeight: FontWeight.bold, color: Colors.textPrimary },
  actionSub: { fontSize: FontSize.xs, color: Colors.textMuted, marginTop: 3 },

  aiStrip: { flexDirection: 'row', backgroundColor: Colors.surface, borderRadius: Radius.lg, padding: 14,
    marginBottom: 14, borderLeftWidth: 3, borderLeftColor: Colors.info, gap: 10, alignItems: 'center' },
  aiStripBadge: { fontSize: 18 },
  // ★줄 높이는 여기 없다★ 배율을 따라가야 해서 화면이 `aiStripTextLH` 로 얹는다
  //   — 값 한 벌은 `lib/homeAiStripLineHeight` 다(두 곳에 적으면 갈린다).
  aiStripText: { flex: 1, fontSize: FontSize.sm, color: Colors.textSecondary },

  moreToggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12 },
  moreToggleText: { fontSize: FontSize.sm, color: Colors.textMuted, fontWeight: FontWeight.medium },
  menuList: { backgroundColor: Colors.surface, borderRadius: Radius.lg, overflow: 'hidden' },
  menuRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 15 },
  menuIcon: { fontSize: 16, marginRight: 12 },
  menuLabel: { fontSize: FontSize.md, color: Colors.textPrimary, fontWeight: FontWeight.medium },
  menuBadge: {
    minWidth: 20, paddingHorizontal: 6, paddingVertical: 2, borderRadius: Radius.pill,
    backgroundColor: Colors.success, alignItems: 'center', justifyContent: 'center', marginRight: 6,
  },
  menuBadgeText: { fontSize: FontSize.xs, fontWeight: FontWeight.bold, color: Colors.background },
});

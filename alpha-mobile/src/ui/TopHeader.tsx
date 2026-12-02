// 알파시스템 상단 헤더 — 기존 ALPHA-LABEL 정밀 재현
//   좌측: 빨간 α 로고
//   가운데: 상담원연결 / 화면 타이틀
//   우측: 로그아웃 / 메시지 / 새로고침 / 설정 아이콘
//
// 화면별 variant:
//   'main'    — α 로고 + 상담원연결 + 4 아이콘 (메인 탭 화면용)
//   'subpage' — < 뒤로가기 + 타이틀 (서브 화면용)

import React, { useEffect, useState } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, Platform, StatusBar, Alert,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Colors, FontSize, FontWeight, Spacing } from '@/constants/colors';
import { alphaWs } from '../services/websocket';
import {
  headerNotifAccessibilityLabel,
  shouldShowHeaderNotifDot,
} from '../lib/headerNotifDot';
import { wsDotAccessibilityLabel } from '../lib/wsStatusDot';
import { SUPPORT_BOARD_PATH } from '../lib/supportOpenRequest';
import { confirmSignOut, LOGIN_PATH } from '../lib/signOut';
import { appSignOutSteps } from '../lib/appSignOutSteps';
import { headerSessionAction } from '../lib/headerSessionAction';
import api from '../api/client';
import auth from '../store/auth';
import {
  headerRefreshAccessibilityLabel,
  requestTabRefresh,
} from '../lib/tabRefreshBus';
import { useTabRefreshAvailable } from '../hooks/useTabRefresh';
import { scaledLineHeight } from '../lib/scaledLineHeight';
import { GLYPH_INK_LINE_HEIGHTS } from '../lib/glyphInkLineHeights';

/**
 * 이 헤더가 「실시간이 지금 흐르는가」를 아는 법.
 *
 * ★`false` 로 시작하지 않는다 — 첫 그림부터 참을 그린다★ 헤더는 탭마다 하나씩,
 * 그 탭에 **처음 들어갈 때** 만들어진다(`BottomTabView` 의 `lazy` 기본값). 소켓은
 * 앱을 켤 때 이미 맺혀 있으므로, 늦게 만들어진 헤더가 `false` 로 시작하면 멀쩡한
 * 연결에도 「오프라인」이 한 프레임 이상 스친다.
 * ★열렸다는 말을 놓치지도 않는다★ 구독이 붙는 자리에서 지금 값을 한 번 받는다
 * (`alphaWs.onConnectionChange` — 명부는 `lib/wsStatusDot`). 종전에는 그 말이
 * `onopen` 한 번뿐이어서, 그때 없던 헤더는 세션 내내 회색으로 굳었다.
 */
function useWsStatus() {
  const [connected, setConnected] = useState(() => alphaWs.isConnected());
  useEffect(() => {
    const off = alphaWs.onConnectionChange(setConnected);
    return () => {
      off();
    };
  }, []);
  return connected;
}

/**
 * 지금 세션이 있는가 — 문 아이콘을 [로그아웃]·[로그인] 중 무엇으로 그릴지 정한다
 * (`lib/headerSessionAction` 머리말). 첫 그림부터 지금 값을 쓰고, 로그인·복원·로그아웃·
 * 만료 때마다 `auth.onSessionChange` 로 다시 받는다(값은 들고 오지 않고 «있다/없다» 만).
 */
function useHasSession() {
  const [hasSession, setHasSession] = useState(() => api.hasToken());
  useEffect(() => auth.onSessionChange(setHasSession), []);
  return hasSession;
}

interface MainHeaderProps {
  variant?: 'main';
  /**
   * 안 읽은 알림 건수 — 알림 아이콘의 빨간 점을 켤지 정한다.
   *
   * ★헤더가 직접 세지 않는다★ 이 헤더는 탭 다섯 화면마다 하나씩 만들어지므로
   * (`@react-navigation/bottom-tabs` 의 `BottomTabView` 가 `routes.map` 안에서
   * `header({...})` 를 부른다), 여기서 세면 같은 조회가 켜 둔 탭 수만큼 나간다.
   * 그래서 `app/(tabs)/_layout.tsx` 가 **한 번** 세어 넘긴다.
   * 안 넘긴 회(모르는 회)에는 점을 켜지 않는다 — `shouldShowHeaderNotifDot` 이 판정한다.
   */
  notificationUnread?: number;
  /**
   * [상담원연결] 을 눌렀을 때. **안 넘겨도 된다** — 안 넘긴 회에는 고객 게시판
   * (`/support`)이 열린다(`SUPPORT_BOARD_PATH`).
   *
   * ★종전에는 안 넘기면 눌러도 아무 일이 없었다★ 이 헤더를 그리는 자리는 온 앱에
   * 하나뿐이고(`app/(tabs)/_layout.tsx`) 거기는 이 칸을 넘기지 않는다. 그래서
   * `onPress={undefined}` 가 되어, 다섯 탭 전부에서 가운데 [상담원연결] 이 죽어 있었다.
   */
  onSupport?: () => void;
  onLogout?: () => void;
  onMessages?: () => void;
  onRefresh?: () => void;
  onSettings?: () => void;
}

interface SubHeaderProps {
  variant: 'subpage';
  title: string;
  onBack?: () => void;
  right?: React.ReactNode;
}

type Props = MainHeaderProps | SubHeaderProps;

export default function TopHeader(props: Props) {
  const wsConnected = useWsStatus();
  /* ★훅은 `subpage` 로 빠지는 갈래보다 «위»에 있어야 한다★ 아래 이른 반환 뒤에 두면
     같은 헤더가 회마다 다른 수의 훅을 부르게 된다(바로 위 `useWsStatus` 가 이미 그
     자리에 있다). ★서브화면은 이 버튼을 안 그리므로 잃는 것이 0건이다.★ */
  const tabRefreshAvailable = useTabRefreshAvailable();
  // 같은 까닭으로 이른 반환보다 «위». 비로그인이면 문 아이콘이 [로그인] 이 된다.
  const sessionAction = headerSessionAction(useHasSession());
  /* ★이 훅도 이른 반환보다 «위»에 있어야 한다★ 위 둘과 같은 까닭이다.
     왼쪽 'α' 로고는 글귀가 아니라 ⟪글자 하나⟫ 라 줄 수·폭이 아무것도 정하지
     않는데, 쟀더니 145% 에서 잉크가 ★2px★ 잘려 있었다
     (`src/lib/glyphInkLineHeights` 머리주석 · 하네스 `_measure_moblh3.cjs`). */
  const { fontScale } = useWindowDimensions();
  const logoAlphaLH = { lineHeight: scaledLineHeight(GLYPH_INK_LINE_HEIGHTS.headerLogoAlpha, fontScale) };
  if (props.variant === 'subpage') {
    return (
      <View style={styles.wrap}>
        <TouchableOpacity
          onPress={props.onBack ?? (() => router.back())}
          style={styles.backBtn}
          accessibilityRole="button"
          accessibilityLabel="뒤로가기"
        >
          <Ionicons name="chevron-back" size={22} color={Colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.subTitle} numberOfLines={1}>{props.title}</Text>
        <View style={styles.rightFlex}>{props.right}</View>
      </View>
    );
  }

  // main variant — α 로고 + 상담원연결 + 아이콘
  // 넘어온 칸이 있으면 그것이 이긴다(종전 계약을 안 깬다) — 없으면 탭이 걸어 둔 자리다.
  // ★`props` 가 합집합이라 이 줄은 `subpage` 를 가려낸 «뒤»에 서야 한다(tsc 가 먼저 잡는다).★
  const refreshEnabled = props.onRefresh ? true : tabRefreshAvailable;
  return (
    <View style={styles.wrap}>
      <View style={styles.leftBox}>
        <Text style={[styles.logoAlpha, logoAlphaLH]}>α</Text>
        <View
          style={[
            styles.wsDot,
            { backgroundColor: wsConnected ? Colors.profit : Colors.textMuted },
          ]}
          accessibilityLabel={wsDotAccessibilityLabel(wsConnected)}
        />
      </View>
      <TouchableOpacity
        onPress={props.onSupport ?? (() => router.push(SUPPORT_BOARD_PATH as any))}
        style={styles.supportBtn}
        accessibilityRole="button"
        accessibilityLabel="상담원연결"
      >
        <Text style={styles.supportText}>상담원연결</Text>
      </TouchableOpacity>
      <View style={styles.rightIconRow}>
        <TouchableOpacity
          /* ★안 넘긴 회에는 **스스로** 나가는 길을 탄다 — 조각 ᵈʳᵛ-ʰᵈʳˢᵘᵖ¹★
             종전에는 넘어온 `props.onLogout` 을 그대로 달았고, 그 칸을 넘기는 호출부가
             0곳이라(`app/(tabs)/_layout.tsx:57` 은 `notificationUnread` 한 칸만
             넘긴다), 다섯 탭 전부에서 눌러도 아무 일도 일어나지 않았다.
             ★확인 문구·뒷정리·이동은 설정 화면이 쓰던 그 한 벌이다★ (`lib/signOut`)
             — 여기에 베껴 적지 않았으므로 두 벌로 갈릴 자리가 0곳이다.
             ★세션이 없으면 같은 자리가 [로그인] 이다(2026-11-08)★ 비로그인 고객에게
             로그아웃 확인을 묻던 결함 — `lib/headerSessionAction` 머리말. */
          onPress={props.onLogout ?? (() => (sessionAction.kind === 'signIn'
            ? router.push(LOGIN_PATH as any)
            : confirmSignOut({
              ...appSignOutSteps,
              alert: Alert.alert,
              goToLogin: () => router.replace(LOGIN_PATH as any),
            })))}
          style={styles.iconBtn}
          accessibilityRole="button"
          accessibilityLabel={sessionAction.label}
        >
          <Ionicons name={sessionAction.icon} size={20} color={Colors.textSecondary} />
        </TouchableOpacity>
        <TouchableOpacity
          onPress={props.onMessages ?? (() => router.push('/notifications' as any))}
          style={styles.iconBtn}
          accessibilityRole="button"
          accessibilityLabel={headerNotifAccessibilityLabel(props.notificationUnread)}
        >
          <Ionicons name="chatbubble-outline" size={19} color={Colors.textSecondary} />
          {/* 빨간 알림 점 — 안 읽은 알림이 있는 회에만 선다(`lib/headerNotifDot`).
              ★종전에는 조건 없이 언제나 그려져 아무 뜻이 없었다★ */}
          {shouldShowHeaderNotifDot(props.notificationUnread) && <View style={styles.notifDot} />}
        </TouchableOpacity>
        <TouchableOpacity
          /* ★안 넘긴 회에는 «지금 보고 있는 탭» 에게 물어본다 — 조각 ᵈʳᵛ-ʰᵈʳˢᵘᵖ²★
             종전에는 넘어온 `props.onRefresh` 를 그대로 달았고, 그 칸을 넘기는 호출부가
             0곳이라 다섯 탭 전부에서 눌러도 아무 일도 일어나지 않았다 — 동그라미도 안
             돌고 줄 하나 안 변했다.
             ★새 조회를 짓지 않았다★ 부르는 것은 그 탭이 **이미 가진** 당겨서-새로고침
             그대로다(`lib/tabRefreshBus`) — 그래서 그 화면의 동그라미가 그대로 돈다.
             ★다시 불러올 것이 없는 탭에서는 «잠근다»★ 아무 일도 안 하는 버튼을 멀쩡한
             척 두는 것이 지금의 결함이다(§178). */
          onPress={props.onRefresh ?? (() => { requestTabRefresh(); })}
          disabled={!refreshEnabled}
          style={styles.iconBtn}
          accessibilityRole="button"
          accessibilityState={{ disabled: !refreshEnabled }}
          accessibilityLabel={headerRefreshAccessibilityLabel(refreshEnabled)}
        >
          <Ionicons
            name="refresh-outline"
            size={20}
            color={refreshEnabled ? Colors.textSecondary : Colors.textMuted}
          />
        </TouchableOpacity>
        <TouchableOpacity
          onPress={props.onSettings ?? (() => router.push('/settings' as any))}
          style={styles.iconBtn}
          accessibilityRole="button"
          accessibilityLabel="설정"
        >
          <Ionicons name="settings-outline" size={20} color={Colors.textSecondary} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

const HEADER_TOP_PAD = Platform.OS === 'ios' ? 48 : (StatusBar.currentHeight ?? 24) + 4;

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.background,
    paddingTop: HEADER_TOP_PAD,
    paddingBottom: Spacing.md,
    paddingHorizontal: Spacing.lg,
  },
  leftBox: {
    width: 50,
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: 4,
  },
  // ★줄 높이는 여기 적지 않는다★ 글리프 잉크가 배율에서 잘린다 —
  // `scaledLineHeight(GLYPH_INK_LINE_HEIGHTS.headerLogoAlpha, fontScale)`.
  logoAlpha: {
    fontSize: 30,
    fontWeight: '700',
    color: Colors.primary,
    fontStyle: 'italic',
  },
  wsDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    alignSelf: 'flex-start',
    marginTop: 8,
  },
  supportBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: 'transparent',
  },
  supportText: {
    fontSize: FontSize.base,
    color: Colors.textPrimary,
    fontWeight: FontWeight.medium,
  },
  rightIconRow: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  iconBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    position: 'relative',
  },
  notifDot: {
    position: 'absolute',
    top: 2,
    right: 4,
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: Colors.primary,
  },
  backBtn: {
    width: 36,
    paddingVertical: 4,
  },
  subTitle: {
    fontSize: FontSize.lg,
    color: Colors.textPrimary,
    fontWeight: FontWeight.medium,
    flex: 1,
  },
  rightFlex: {
    flexDirection: 'row',
    alignItems: 'center',
  },
});

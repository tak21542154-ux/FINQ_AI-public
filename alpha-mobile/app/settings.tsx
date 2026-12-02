/**
 * 설정 화면
 * - 알림 설정 (실제 발송을 가르는 푸시 카테고리 하나뿐 — 2026-09-16 중복 제거)
 * - 생체인증 ON/OFF
 * - 증권사 연결 관리
 * - 테마 설정
 * - 로그아웃
 * - 앱 버전
 */
import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Switch,
  Alert,
  Modal,
  TextInput,
  ActivityIndicator,
  Linking,
  useWindowDimensions,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { Colors, FontSize, FontWeight, Spacing, Radius } from '@/constants/colors';
import { Skeleton } from '@/src/ui';
import biometricService from '../src/services/biometric';
import syncService from '../src/services/sync';
import api, { type PushCategories, type PushTokenInfo } from '../src/api/client';
import auth from '../src/store/auth';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useLocale, LOCALE_OPTIONS } from '../src/i18n';
import {
  communityBlockCountState,
  communityClearBlocksState,
  settle,
  type BlocksCountReply,
  type Settled,
} from '../src/lib/communityBlockState';
import { apiErrorText } from '../src/lib/apiErrorText';
import {
  PUSH_EXECUTION_CATEGORY_LABEL,
  PushPrefsState,
  canTogglePushCategories,
  pushPrefsUnknownNote,
  pushPrefsSaveFailAlert,
} from '../src/lib/pushPrefsState';
import {
  PUSH_RELOAD_LABEL,
  shouldOfferPushReload,
  pushReloadButtonValue,
  pushReloadingNote,
} from '../src/lib/pushReload';
import {
  BIOMETRIC_RELOAD_LABEL,
  biometricSettingsState,
  biometricWriteFailNote,
  biometricFailReason,
  biometricClearFailNote,
  BIOMETRIC_CLEAR_LABEL,
  BIOMETRIC_CLEAR_DONE_NOTE,
  signOutCleanupNote,
} from '../src/lib/biometricSettingsState';
import { confirmSignOut, runSignOutCleanup, LOGIN_PATH } from '../src/lib/signOut';
import { appSignOutSteps } from '../src/lib/appSignOutSteps';
import { accountDeleteNotice } from '../src/lib/accountDeleteNotice';
import { scaledLineHeight } from '../src/lib/scaledLineHeight';
import { DELETE_ACCOUNT_MODAL_DESC_LINE_HEIGHT } from '../src/lib/deleteAccountModalLineHeight';
import { biometricSetupResultNote, secureRefreshPushOutcome } from '../src/lib/biometricSetupOffer';
import { API_BASE } from '../src/lib/config';
import {
  appUpdateLabel,
  appUpdateNotice,
  fetchVersionWithDeadline,
  isUpdateTappable,
  type AppUpdateNotice,
} from '../src/lib/appUpdateNotice';
import { supportUnreadBadgeText, supportUnreadNote } from '../src/lib/supportUnread';
// 조각 ⓑ-3ᵇ — 이 폰에 7일간 담아 두는 오류 기록을, 글쓰기로 들어가지 않고도
// 여기서 보고 지운다. 무엇을 말할지·무엇을 지울지는 전부 `recentErrors` 의 순수
// 규칙이 정한다(PC 와 한 벌).
import {
  recentErrors,
  mergeRecentErrorsByText,
  recentErrorStoredValue,
  recentErrorSettingsBody,
  recentErrorClearConfirm,
  recentErrorClearedNote,
  type RecentError,
} from '../src/lib/recentErrors';
import {
  pushDeviceStatusText,
  pushEnableAlert,
  pushEnableButtonValue,
  PUSH_RESET_LABEL,
  pushResetConfirm,
  pushResetDone,
  PUSH_ENABLE_LABEL,
  type PushEnableResult,
  type PushTokensState,
} from '../src/lib/pushEnableState';
import { enablePushOnThisDevice } from '../src/services/push';
import { fetchLicensePrices } from '../src/api/client';
import {
  licensePriceNotice,
  licensePriceFailText,
  licenseAlertBody,
} from '../src/lib/licensePriceNotice';
// 「어디서 어떻게 사나」는 한 벌이다 — 「내 라이선스」 화면도 이것을 부른다.
import { licensePurchaseGuide } from '../src/lib/licensePurchaseGuide';
import { useSupportUnread } from '../src/hooks/useSupportUnread';
import { TELEGRAM_LINK_ROW_LABEL, TELEGRAM_LINK_ROUTE } from '../src/lib/telegramLinkGuide';

type IconName = keyof typeof Ionicons.glyphMap;

// ──────────────────────────────────────────────────────────────────────────────
// 섹션 헤더
// ──────────────────────────────────────────────────────────────────────────────
function SectionHeader({ title }: { title: string }) {
  return (
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionHeaderText}>{title}</Text>
    </View>
  );
}

// ──────────────────────────────────────────────────────────────────────────────
// 설정 행 (토글)
// ──────────────────────────────────────────────────────────────────────────────
function ToggleRow({
  icon,
  label,
  value,
  onToggle,
  disabled,
}: {
  icon: IconName;
  label: string;
  value: boolean;
  onToggle: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <View style={styles.row}>
      <View style={styles.rowLeft}>
        <Ionicons name={icon} size={18} color={Colors.textSecondary} style={styles.rowIcon} />
        <Text style={[styles.rowLabel, disabled && styles.rowLabelDisabled]}>{label}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onToggle}
        disabled={disabled}
        trackColor={{ false: Colors.border, true: Colors.primary }}
        thumbColor={value ? Colors.textPrimary : Colors.textMuted}
        ios_backgroundColor={Colors.border}
      />
    </View>
  );
}

// ──────────────────────────────────────────────────────────────────────────────
// 설정 행 (버튼)
// ──────────────────────────────────────────────────────────────────────────────
function ButtonRow({
  icon,
  label,
  value,
  onPress,
  danger,
}: {
  icon: IconName;
  label: string;
  value?: string;
  onPress: () => void;
  danger?: boolean;
}) {
  return (
    <TouchableOpacity style={styles.row} onPress={onPress}>
      <View style={styles.rowLeft}>
        <Ionicons
          name={icon}
          size={18}
          color={danger ? Colors.error : Colors.textSecondary}
          style={styles.rowIcon}
        />
        <Text style={[styles.rowLabel, danger && styles.rowLabelDanger]}>{label}</Text>
      </View>
      <View style={styles.rowRight}>
        {value ? <Text style={styles.rowValue}>{value}</Text> : null}
        <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
      </View>
    </TouchableOpacity>
  );
}

// ──────────────────────────────────────────────────────────────────────────────
// 메인 설정 화면
// ──────────────────────────────────────────────────────────────────────────────
export default function SettingsScreen() {
  const [locale, setLocale] = useLocale();

  // 큰글씨 고객 — RN 은 `lineHeight` 를 배율로 곱하지 않아, 「계정 삭제」 모달에서
  // «확인 즉시 계정이 영구 삭제됩니다» 를 말하는 **유일한 줄**이 위 줄과 붙었다
  // (하드 줄바꿈이 박혀 있어 네 배율 다 2줄 이상이다). 값은
  // `lib/deleteAccountModalLineHeight` 한 곳에 있다 — 여기 다시 안 적는다.
  const { fontScale } = useWindowDimensions();
  const modalDescLH = {
    lineHeight: scaledLineHeight(DELETE_ACCOUNT_MODAL_DESC_LINE_HEIGHT, fontScale),
  };
  const [loading, setLoading] = useState(true);
  // 생체인증 세 조회 — ★값이 아니라 «조회 결과» 를 담는다★ 종전에는 `boolean` 만
  //   담아서(`useState(false)`) 「아직 안 읽음」·「못 읽음」·「지원 안 함」 이 한 값으로
  //   뭉갰고, 화면은 그 기본값을 보고 「이 기기는 생체인증을 지원하지 않습니다」 라고
  //   단정했다(§178). 판정은 `biometricSettingsState` 가 한다.
  const [bioAvailable, setBioAvailable] = useState<Settled<boolean> | null>(null);
  const [bioEnabled, setBioEnabled] = useState<Settled<boolean> | null>(null);
  const [bioType, setBioType] = useState<Settled<string> | null>(null);
  // 생체인증 블록만 다시 읽는 중인가 — 재탭 가드(`pushReloading`·`blocksReloading` 과 같은 꼴).
  const [bioReloading, setBioReloading] = useState(false);
  // ★꺼져 있는데 «남은» 로그인 정보★ 끄기 뒤 걸음(`deleteRefreshToken`)이 멎으면
  //   자격증명이 이 기기에 남는다. 그 사실은 앱을 껐다 켜도 남으므로 «이번 회에
  //   멎었나» 가 아니라 **저장처를 실제로 읽어서** 판정한다(조각 ᵖᵖʳᶠ-a¹ᵃ¹′).
  const [bioLeftover, setBioLeftover] = useState<Settled<boolean> | null>(null);
  const [bioClearing, setBioClearing] = useState(false);
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [pushCategories, setPushCategories] = useState<PushCategories>({
    execution: true, target: true, stop_loss: true, system: true, signal: true,
  });
  const [pushTokens, setPushTokens] = useState<PushTokenInfo[]>([]);
  // ★위 기본값이 «내 설정» 인 척하지 않게 한다★ 조회에 성공한 회에만 'known' 이다.
  //   'failed' 면 화면이 그 사실을 적고, 저장을 막는다 — 못 읽은 값으로 한 번 보내면
  //   서버가 다섯을 통째로 덮어쓴다(`src/lib/pushPrefsState.ts` 머리말).
  const [pushPrefsState, setPushPrefsState] = useState<PushPrefsState>('loading');
  const [pushPrefsErr, setPushPrefsErr] = useState<unknown>(undefined);
  // ★단말 목록도 «물어봤는가» 를 따로 든다★ 종전에는 카테고리와 한 `Promise.all`
  //   이라 ⑴ 토큰만 실패해도 다섯 토글이 통째로 잠겼고(그 회의 고지는 거짓이다),
  //   ⑵ 토큰을 못 읽은 사실은 어디에도 안 적혀 화면이 `0` 을 「등록된 단말 없음」
  //   으로 단정했다 — 등록해 둔 고객에게 등록이 풀렸다고 말한 것이다(§178).
  const [pushTokensState, setPushTokensState] = useState<PushTokensState>('loading');
  const [pushTokensErr, setPushTokensErr] = useState<unknown>(undefined);
  // 푸시 블록만 다시 읽는 중인가 — 진행 중 재탭 가드(`src/lib/pushReload.ts`).
  const [pushReloading, setPushReloading] = useState(false);
  // 이 기기 알림 켜기 — 진행 중 재탭 가드와 마지막 결과(null = 아직 누른 적 없다).
  const [pushEnabling, setPushEnabling] = useState(false);
  const [pushEnableLast, setPushEnableLast] = useState<PushEnableResult | null>(null);
  // 커뮤니티 차단 작성자 수 — ★수가 아니라 «조회 결과» 를 담는다★ 종전에는 수만
  //   담아서(`number | null`) 「아직 안 읽음」·「못 읽음」·「0명」 이 한 값으로 뭉갰고,
  //   사유는 `catch {}` 가 버렸다. 판정은 `communityBlockCountState` 가 한다.
  const [blocksResult, setBlocksResult] = useState<Settled<BlocksCountReply> | null>(null);
  // 차단 수만 다시 읽는 중인가 — 진행 중 재탭 가드(푸시 쪽 `pushReloading` 과 같은 꼴).
  const [blocksReloading, setBlocksReloading] = useState(false);
  // 전부 해제 요청 중 — 재탭 가드(응답이 느리면 고객은 됐는지 몰라 다시 누른다)
  const [clearingBlocks, setClearingBlocks] = useState(false);
  // 「라이센스 / 구독 등급」을 누르면 서버에서 요금표를 읽어 온다 — 그 사이의 표시.
  const [licenseLoading, setLicenseLoading] = useState(false);
  // 계정 삭제 2단계 확인 (경고 → 비밀번호 입력 모달)
  const [deleteModalVisible, setDeleteModalVisible] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleting, setDeleting] = useState(false);

  const appVersion = Constants.expoConfig?.version ?? '1.0.0';

  // 오류신고·건의 배지 — 「운영자 답변이 새로 달린 내 글」 수(`src/lib/supportUnread.ts`).
  // 화면에 들어올 때 한 번만 묻는다(타이머 없음 — 배터리·데이터).
  const supportUnread = useSupportUnread();
  const supportBadge = supportUnreadBadgeText(supportUnread);
  const supportNote = supportUnreadNote(supportUnread);

  // 새 버전 고지 — ★직배포 APK 는 스토어 자동업데이트가 없다★ (`src/lib/appUpdateNotice.ts`)
  // 서버가 버전을 모르면 `unknown` 이고 화면에는 아무것도 뜨지 않는다(§178).
  const [update, setUpdate] = useState<AppUpdateNotice>({ kind: 'unknown' });

  // ★이 폰에 담긴 오류 기록★ 폰 저장소는 비동기라, 화면을 켤 때 한 번 읽어 온다.
  //   못 읽어도 화면은 그대로 산다 — 그때는 「없음」이 아니라 **읽어 온 그대로**다.
  const [recentErrorItems, setRecentErrorItems] = useState<RecentError[]>([]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetchVersionWithDeadline(`${API_BASE}/download/version`);
        if (!res.ok) {
          if (!cancelled) setUpdate({ kind: 'unreachable' });
          return;
        }
        const body = await res.json();
        if (!cancelled) setUpdate(appUpdateNotice(appVersion, body));
      } catch {
        // 타임아웃·네트워크 오류 — 못 물어본 것이니 최신이라고 말하지 않되,
        // 못 물어봤다는 사실은 알린다(§178, Q-197. 종전엔 조용히 삼켰다).
        if (!cancelled) setUpdate({ kind: 'unreachable' });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [appVersion]);

  const updateLabel = appUpdateLabel(update);
  const updateTappable = isUpdateTappable(update);

  useEffect(() => {
    loadSettings();
  }, []);

  // 담아 둔 것을 저장소에서 한 번 읽어 온다(두 번 불러도 한 번만 읽는다).
  useEffect(() => {
    let alive = true;
    void recentErrors.hydrate().then(() => {
      // ★같은 문장은 한 줄로 모아서 본다 (조각 ⓐ-1ᵃ¹′)★ 담긴 줄은 다듬기 전
      //   원문으로 묶여 있어(`crashLogEntry`) 똑같은 문장이 두 줄로 나왔다.
      if (alive) setRecentErrorItems(mergeRecentErrorsByText(recentErrors.list()));
    });
    return () => { alive = false; };
  }, []);

  // v9.4 백엔드 푸시 카테고리 + 토큰 (best-effort)
  // ★둘을 «따로» 판정한다★ 한 `Promise.all` 은 둘 중 하나가 넘어지면 나머지
  //   하나의 답까지 버린다 — 그래서 토큰만 실패한 회에 「설정을 못 읽었다」 고
  //   적고 토글을 잠갔다(거짓). `allSettled` 로 각자 자기 사실만 말하게 한다.
  // ★따로 뽑아 둔다★ 다시 읽기 버튼이 이 두 조회만 다시 부른다(아래 `handleReloadPush`).
  async function loadPushBlock() {
    const [prefs, tokens] = await Promise.allSettled([
      api.getPushPreferences(),
      api.getMyPushTokens(),
    ]);
    if (prefs.status === 'fulfilled') {
      setPushCategories(prefs.value.data.categories);
      setPushPrefsState('known');
      setPushPrefsErr(undefined);
    } else {
      // ★사유를 버리지 않는다★ 종전에는 `catch {}` 가 예외를 인자로 받지도 않아
      //   「기본값 유지」 한 줄로 끝났고, 화면은 그 기본값을 «내 설정» 처럼 그렸다.
      setPushPrefsState('failed');
      setPushPrefsErr(prefs.reason);
    }
    if (tokens.status === 'fulfilled') {
      setPushTokens(tokens.value.data.tokens);
      setPushTokensState('known');
      setPushTokensErr(undefined);
    } else {
      // 못 물어본 것이지 «없는» 것이 아니다. 화면이 그 말을 그대로 한다.
      setPushTokensState('failed');
      setPushTokensErr(tokens.reason);
    }
  }

  // ★화면을 나갔다 오지 않고 그 자리에서 다시 읽는다★ `loadSettings()` 를 다시
  //   부르면 `setLoading(true)` 가 화면 전체를 스켈레톤으로 되돌리고 생체인증·
  //   테마·차단 수까지 다시 묻는다 — 넘어진 것은 푸시 두 조회뿐이다.
  //   ★다시 읽는 동안 상태를 `loading` 으로 되돌리지 않는다★ 그러면 실패 고지가
  //   사라지고 단말 줄이 `0` 을 「등록 안 됨」 으로 단정한다(§178). 앞서 읽은 사실은
  //   그대로 두고, 다시 읽는 중임을 한 줄 덧붙이며 토글만 잠근다.
  async function handleReloadPush() {
    if (pushReloading) return;   // 재탭 가드
    setPushReloading(true);
    try {
      await loadPushBlock();
    } finally {
      setPushReloading(false);
    }
  }

  // ★생체인증 세 조회를 «따로» 판정한다★ 종전에는 한 `Promise.all` 이었고 `try` 가
  //   0개였다 — 셋 중 하나만 던지면 `loadSettings()` 가 통째로 멎어 그 아래 푸시·차단
  //   조회가 아예 안 돌고 `setLoading(false)` 까지 못 갔다. 화면은
  //   `if (loading) return <스켈레톤>` 이라 **영영 스켈레톤에 남는다** — 알림·테마·
  //   인스턴스·접속기록·로그아웃·탈퇴까지 설정 화면 전부가 닫혔다.
  //   ★따로 뽑아 둔다★ 다시 읽기 버튼이 이 셋만 다시 부른다(아래 `handleReloadBio`).
  async function loadBiometricBlock() {
    const [available, enabled, type, leftover] = await Promise.all([
      settle(biometricService.isAvailable()),
      settle(biometricService.isEnabled()),
      settle(biometricService.getType()),
      // ★토큰 «값» 은 어디에도 두지 않는다★ 있고 없음만 판정에 쓴다.
      settle(biometricService.getRefreshToken().then((t) => !!t)),
    ]);
    setBioAvailable(available);
    setBioEnabled(enabled);
    setBioType(type);
    setBioLeftover(leftover);
  }

  /**
   * 남은 로그인 정보만 그 자리에서 지운다 — 조각 ᵖᵖʳᶠ-a¹ᵃ¹′.
   * ★인증창을 다시 거치지 않는다★ 종전에 적어 둔 길(「다시 한 번 켰다 꺼 주시면」)은
   *   **켜기부터** `biometricService.authenticate()` 를 지나야 했다. 지우는 일은
   *   접근을 «줄이는» 쪽이라 확인을 더 받을 이유가 없다(로그아웃과 같은 갈래).
   */
  async function handleClearStoredLogin() {
    if (bioClearing) return;   // 재탭 가드
    setBioClearing(true);
    try {
      await biometricService.deleteRefreshToken();
      setBioLeftover({ data: false, err: null });
      Alert.alert(`${bio.label} 로그인`, BIOMETRIC_CLEAR_DONE_NOTE);
    } catch (e) {
      // ★지웠다고 말하지 않는다(§178)★ 줄도 버튼도 그대로 남긴다.
      Alert.alert(`${bio.label} 로그인`, biometricClearFailNote(e));
    } finally {
      setBioClearing(false);
    }
  }

  // 생체인증 블록만 그 자리에서 다시 읽는다 — `loadSettings()` 를 다시 부르면
  // `setLoading(true)` 가 화면 전체를 스켈레톤으로 되돌린다(푸시·차단 쪽과 같은 꼴).
  async function handleReloadBio() {
    if (bioReloading) return;   // 재탭 가드
    setBioReloading(true);
    try {
      await loadBiometricBlock();
    } finally {
      setBioReloading(false);
    }
  }

  async function loadSettings() {
    setLoading(true);
    try {
      await loadBiometricBlock();
      await loadPushBlock();
      await loadBlocks();
    } finally {
      // ★무슨 일이 있어도 스켈레톤에서는 내린다★ 화면이 못 서면 고객은 아무 설정도
      //   할 수 없고, 되읽을 버튼조차 스켈레톤에 가려 못 누른다.
      setLoading(false);
    }
  }

  // ★차단 수만 따로 읽는다★ 이 조회는 `loadSettings()` 안에만 있어서, 한 번
  //   넘어지면 되읽는 길이 «화면을 나갔다 오는 것» 뿐이었다. 푸시 쪽은 이미
  //   그 길이 있다(`handleReloadPush`, `fab7c9b85`) — 차단 수만 없었다.
  //   ★사유를 버리지 않는다★ 종전 `catch {}` 는 예외를 인자로 받지도 않았다.
  async function loadBlocks() {
    setBlocksResult(await settle(api.getCommunityBlocks().then((r) => r.data)));
  }

  async function handleReloadBlocks() {
    if (blocksReloading) return;   // 재탭 가드
    setBlocksReloading(true);
    try {
      await loadBlocks();
    } finally {
      setBlocksReloading(false);
    }
  }

  // 생체인증 줄에 적을 값 — 판정은 순수함수가 한다(`src/lib/biometricSettingsState.ts`).
  const bio = biometricSettingsState({
    available: bioAvailable,
    enabled: bioEnabled,
    type: bioType,
    reloading: bioReloading,
    leftover: bioLeftover,
    clearing: bioClearing,
  });

  // 「차단한 작성자」 줄에 적을 값과, 눌렀을 때 낼 말 — 판정은 순수함수가 한다.
  const blocks = communityBlockCountState({
    result: blocksResult,
    reloading: blocksReloading,
    clearing: clearingBlocks,
  });

  // 커뮤니티 차단 전부 해제 (§178 — 서버가 '남은 0' 을 못 박아야 해제라고 말한다)
  async function handleClearBlocks() {
    if (clearingBlocks) return;   // 재탭 가드
    setClearingBlocks(true);
    const state = communityClearBlocksState({
      result: await settle(api.unblockAllCommunityAuthors().then((r) => r.data)),
    });
    setClearingBlocks(false);
    // 확인된 개수만 화면에 반영한다. 확인 못 했으면 '조회 불가' 로 두고, 그 줄의
    // [다시 시도] 로 다시 물을 수 있게 둔다(종전에는 나갔다 오는 수밖에 없었다).
    setBlocksResult(
      state.count !== null
        ? { data: { count: state.count }, err: null }
        : { data: null, err: null },
    );
    Alert.alert(
      state.title,
      state.desc,
      state.failed
        ? [{ text: '닫기', style: 'cancel' }, { text: '다시 시도', onPress: handleClearBlocks }]
        : [{ text: '확인' }],
    );
  }

  /**
   * 「이 기기에서 알림 받기」.
   * ★서버 목록이 기준이다★ 성공했다면 단말 목록을 다시 읽어 「N개 등록됨」을
   * 우리 기억이 아니라 서버가 센 값으로 말한다(§178).
   */
  async function handleEnablePush() {
    if (pushEnabling) return;   // 재탭 가드
    setPushEnabling(true);
    const result = await enablePushOnThisDevice();
    setPushEnableLast(result);
    if (result.ok) {
      try {
        const tokens = await api.getMyPushTokens();
        setPushTokens(tokens.data.tokens);
        setPushTokensState('known');
        setPushTokensErr(undefined);
      } catch (e) {
        // ★목록을 다시 읽지 못했다★ 종전에는 이 갈래가 아무것도 안 바꿔서, 화면이
        //   「서버는 받았는데 목록에 아직 안 보인다」 고 — 물어보지도 못했으면서 —
        //   단정했다. 이제 못 읽었다는 사실을 남기고 상태 문구가 그것을 말한다.
        setPushTokensState('failed');
        setPushTokensErr(e);
      }
    }
    setPushEnabling(false);
    const message = pushEnableAlert(result);
    Alert.alert(message.title, message.body);
  }

  async function handlePushCategoryToggle(key: keyof PushCategories, value: boolean) {
    // ★못 읽은 값으로는 보내지 않는다★ `PUT /api/push/preferences` 는 다섯을 통째로
    //   덮어쓴다 — 조회가 실패한 회에 하나만 눌러도 나머지 넷이 기본값으로 적힌다.
    //   토글은 이미 `disabled` 지만, 저장 쪽에서도 한 번 더 막는다(두 자리가 갈리면
    //   화면만 고치고 저장이 새는 날이 온다).
    if (!canTogglePushCategories(pushPrefsState)) return;
    const next = { ...pushCategories, [key]: value };
    setPushCategories(next);
    try {
      await api.setPushPreferences(next);
    } catch (e) {
      // ★말없이 되돌리지 않는다★ 종전에는 롤백만 하고 한 마디도 없어서, 고객은
      //   껐다고 믿고 화면을 떠났다(서버 값은 그대로다).
      setPushCategories(pushCategories);
      const message = pushPrefsSaveFailAlert(e);
      Alert.alert(message.title, message.body);
    }
  }

  /* 알림 토글 핸들러는 «위 화면과 함께» 걷어냈다 — 저장처(`/api/sync/notifications`)가
     운영에서 404 라 부를 곳이 없다. `syncService.notifications` 자체는 남겨 둔다:
     이 화면이 안 쓸 뿐이고, 없애는 것은 sync 모듈 전체를 손보는 별개의 일이다. */

  /**
   * 생체인증 토글 — ★켜진 것으로 «그리기» 전에, 실제로 켜졌는지부터 본다★
   *
   * ★지어낸 문제가 아니다 — 소스로 셌다(2026-09-16)★ 종전 순서는
   * `setBioEnabled(value)`(화면) → `setEnabled(value)`(저장) →
   * `saveRefreshToken(...)`(키체인) 이었다. 즉 **화면이 먼저 켜졌다.**
   * 마지막 두 걸음 중 하나라도 멎으면(SecureStore 쓰기 실패·키체인 잠김)
   * 스위치는 켜진 채 남고 저장처는 빈다 — 그러면 다음 로그인 화면의 인증창이
   * 저절로 뜨고 **반드시 실패한다**. 앞 회차(`235617160`)가 고친 「켜면 반드시
   * 실패한다」가 이 화면을 통해 그대로 되돌아오는 길이었다. 게다가 그 실패는
   * `await` 만 하고 아무도 받지 않아 **고객에게 한 글자도 안 알렸다.**
   *
   * ★로그인 화면과 «한 벌»로 맞췄다(조각 ᵇⁱᵒ-c)★ 종전에는 여기만
   * `AsyncStorage.getItem('alpha_refresh_token')` 로 키 이름을 직접 적어
   * `biometricService.saveRefreshToken` 을 불렀고, `app/login.tsx` 는
   * `auth.pushSecureRefreshNow()` 를 썼다 — 결과는 같아도 길이 둘이라
   * 키 이름이 바뀌면 한쪽만 따라간다. 이제 둘 다 `auth` 통로 하나만 쓴다.
   *
   * ★안 되는 사유를 «갈라» 적는다(§178)★ 「토큰이 없다」와 「넣지 못했다」는
   * 고객이 할 일이 다르다(다시 로그인 / 잠시 뒤 다시 시도). 가르는 일은 이제
   * 통로(`auth.pushSecureRefreshNow`)가 사유를 돌려주어 한다 — 여기서 한 번 더
   * 물어 가르면 로그인 화면이 못 따라온다(조각 ᵇⁱᵒ-c²).
   */
  async function handleBiometricToggle(value: boolean) {
    const title = `${bio.label} 로그인`;
    if (!value) {
      // 끄는 쪽 — 지우지 못했는데 «꺼졌다»고 그리면 키체인에 자격증명이 남는다.
      // ★두 걸음을 갈라 받는다(§178)★ 종전에는 둘을 한 `try` 로 묶고 사유를 인자로
      //   받지도 않아, 결과가 다른 두 회가 같은 말을 들었다 — 「아직 켜져 있다」와
      //   「껐지만 로그인 정보가 남았다」는 고객이 할 일이 다르다.
      try {
        await biometricService.setEnabled(false);
      } catch (e) {
        // 아무것도 안 바뀌었다 — 화면도 켜진 채로 둔다.
        Alert.alert(title, biometricWriteFailNote('disable', e, bio.label));
        return;
      }
      try {
        await biometricService.deleteRefreshToken();
      } catch (e) {
        // ★꺼진 것은 사실이다★ 화면을 켜진 채 두면 «껐는데 켜졌다»고 그리는 셈이다.
        setBioEnabled({ data: false, err: null });
        // ★남았다는 것을 방금 «알았다»★ 아래 지우기 줄이 그 자리에서 선다.
        setBioLeftover({ data: true, err: null });
        Alert.alert(title, biometricWriteFailNote('clear-token', e, bio.label));
        return;
      }
      setBioEnabled({ data: false, err: null });
      setBioLeftover({ data: false, err: null });
      return;
    }

    // 켜기 전에 한 번 확인받는다 — 남의 손에 들린 폰에서 켜지지 않게.
    // ★이 걸음도 맨몸으로 두지 않는다★ (2026-09-19, 조각 ᵖᵖʳᶠ-a¹ᵃ¹′ᵅ¹ᵇ) 이 함수는
    //   `Switch` 의 `onToggle` 이라 던지면 아무도 안 받는다 — 종전에는 native 가
    //   던진 회에 토글을 켠 고객이 **한 글자도 못 들었고** 스위치만 도로 꺼졌다.
    let passed: boolean;
    try {
      passed = await biometricService.authenticate();
    } catch (e) {
      // 「안 맞았다」가 아니라 「물어보다 멎었다」다 — 다시 대도 같은 곳에서 멎는다.
      Alert.alert(title, biometricSetupResultNote('auth-failed', bio.label, biometricFailReason(e)));
      return;
    }
    if (!passed) {
      Alert.alert(title, biometricSetupResultNote('auth-failed', bio.label));
      return;
    }
    try {
      // 저장처(`app/_layout.tsx` 의 sink)는 «켜 둔 사람인가»를 보고 넣으므로
      // 켜는 것이 먼저다.
      await biometricService.setEnabled(true);
      // 토큰이 아예 없는 회와 넣지 못한 회를 가른다 — 말이 달라야 한다.
      // ★가르는 일은 통로가 한다(조각 ᵇⁱᵒ-c²)★ 종전에는 여기서 `hasStoredRefreshToken()`
      //   을 한 번 더 물어 갈랐다 — 같은 것을 두 번 읽는 길 두 벌이었고, 로그인 화면은
      //   그 앞물음이 없어 둘을 못 갈랐다. 이제 `pushSecureRefreshNow()` 가 사유를
      //   돌려주고 두 화면이 그 하나만 본다.
      const push = await auth.pushSecureRefreshNow();
      if (push !== 'stored') {
        await biometricService.setEnabled(false);
        setBioEnabled({ data: false, err: null });
        Alert.alert(title, biometricSetupResultNote(secureRefreshPushOutcome(push), bio.label));
        return;
      }
      setBioEnabled({ data: true, err: null });
      Alert.alert(title, biometricSetupResultNote('saved', bio.label));
    } catch (e) {
      // 켠 것을 도로 끈다 — 안 되는 것을 켜졌다고 두지 않는다(§178).
      try {
        await biometricService.setEnabled(false);
      } catch {
        /* 되돌리기까지 멎으면 더 할 수 있는 것이 없다 — 화면은 꺼짐으로 맞춘다. */
      }
      setBioEnabled({ data: false, err: null });
      // ★사유는 «처음 멎은» 예외의 것이다★ 되돌리기가 또 멎어도 그 두 번째 사유로
      //   갈아치우지 않는다 — 고객이 겪은 일은 첫 번째 쪽이다.
      Alert.alert(title, biometricWriteFailNote('enable', e, bio.label));
    }
  }

  // 로그아웃 — ★물음·뒷정리·이동은 «한 벌»이다(`src/lib/signOut`)★
  //   상단줄 [로그아웃] 아이콘이 같은 것을 부른다(조각 ᵈʳᵛ-ʰᵈʳˢᵘᵖ¹). 종전에는 이
  //   화면에만 있어서, 헤더에 배선하려면 확인 문구·뒷정리 순서·멎었을 때 낼 말이
  //   두 벌로 갈릴 수밖에 없었다. 동작은 0회 바뀐다 — 옮겼을 뿐이다.
  //   ★생체인증 값은 이 화면이 **이미 알고 있으므로** 넘긴다★ (다시 읽지 않는다)
  function handleLogout() {
    confirmSignOut({
      ...appSignOutSteps,
      alert: Alert.alert,
      goToLogin: () => router.replace(LOGIN_PATH as any),
      biometricEnabled: bio.value,
    });
  }

  // 계정 삭제 (회원 탈퇴) — 1단계: 경고, 2단계: 비밀번호 입력 모달
  function handleDeleteAccount() {
    Alert.alert(
      '계정 삭제',
      '계정과 모든 데이터(인스턴스·전략·거래 기록·커뮤니티 활동)가 영구 삭제되며 되돌릴 수 없습니다.\n\n계속하시겠습니까?',
      [
        { text: '취소', style: 'cancel' },
        {
          text: '계속',
          style: 'destructive',
          onPress: () => {
            setDeletePassword('');
            setDeleteModalVisible(true);
          },
        },
      ],
    );
  }

  async function confirmDeleteAccount() {
    if (!deletePassword) {
      Alert.alert('입력 누락', '비밀번호를 입력하세요.');
      return;
    }
    setDeleting(true);
    try {
      const res = await api.deleteAccount(deletePassword);
      const notice = accountDeleteNotice(res);
      if (!notice) throw new Error('삭제가 확인되지 않았습니다. 잠시 후 다시 시도하세요.');
      setDeleteModalVisible(false);
      // 토큰 폐기 + 로그인 화면 이동.
      // ★여기서 던지게 두면 «계정은 지워졌는데» 바깥 catch 가 「삭제하지 못했습니다.
      //   비밀번호를 확인한 뒤 다시 시도해 주세요」 라는 거짓말을 한다(§178)★
      //   못 한 뒷정리는 아래 본문에 사실대로 덧붙인다 — 조각 ᵖᵖʳᶠ-a¹ᵃ¹′ᵅ.
      const cleanupNote = signOutCleanupNote(await runSignOutCleanup(appSignOutSteps), bio.value, 'delete-account');
      // ★매매 엔진을 못 끊었으면 「삭제 완료」로 덮지 않는다(§178)★ 계정은 지워졌는데
      //   증권사·거래소에서는 주문이 계속 나갈 수 있다 — 고객이 지금 해야 할 일이 있다.
      //   그 경우 알림은 바깥 탭으로 닫히지 않게 하고, [확인] 을 눌러야 로그인 화면으로 간다.
      // ★「고객센터로 알려주세요」라고 말했으면 가는 길도 같은 화면에 있어야 한다★
      //   탈퇴가 끝나면 토큰이 폐기돼 앱 안의 문의 게시판을 못 쓴다 — 로그인 없이 닿는
      //   전화번호를 본문에 적고, 바로 걸 수 있는 버튼도 같이 둔다.
      const contact = notice.contact;
      const deleteBody = notice.mustAcknowledge
        ? `${notice.message}

계정 삭제 자체는 되돌릴 수 없습니다. 증권사·거래소 앱에서 미체결 주문과 보유 포지션을 직접 확인해 주세요.${
            contact ? `

${contact.label}
${contact.note}` : ''
          }`
        : notice.message;
      Alert.alert(
        notice.title,
        cleanupNote ? `${deleteBody}

${cleanupNote}` : deleteBody,
        contact
          ? [
              // 전화를 걸어도 계정은 이미 지워졌다 — 어느 쪽을 눌러도 로그인 화면으로 간다.
              {
                text: '고객센터 전화',
                onPress: () => {
                  Linking.openURL(contact.telHref).catch(() => {
                    // 전화를 걸 수 없는 기기여도 번호는 본문에 적혀 있다 — 삼키고 나간다.
                  });
                  router.replace('/login');
                },
              },
              { text: '확인', onPress: () => router.replace('/login') },
            ]
          : [{ text: '확인', onPress: () => router.replace('/login') }],
        notice.mustAcknowledge ? { cancelable: false } : undefined,
      );
    } catch (e: any) {
      // 서버가 준 사유(비밀번호 오류 등)는 그대로 싣되, `API Error: 400 — ` 접두사만
      // 걷어낸다. ★매매 문장을 재사용하지 않는다★ 계정 삭제가 막혔을 때 고객이 할 일은
      // 주문 실패와 다르다 — 사유가 없으면 이 화면 맥락의 문장을 낸다.
      Alert.alert('삭제 실패', apiErrorText(e, '계정을 삭제하지 못했습니다. 비밀번호를 확인한 뒤 다시 시도해 주세요.'));
    } finally {
      setDeleting(false);
    }
  }

  // 증권사 / 자산군 인스턴스 관리 — 실제 화면 이동 (v10.3)
  function handleBrokerManagement() {
    router.push('/(tabs)/instances');
  }

  // 인스턴스 추가
  function handleAddInstance() {
    router.push('/instance-add');
  }

  // 이 폰에 남은 알림 등록 기록 지우기 — 문구는 `src/lib/pushEnableState.ts` 한 벌이다.
  // ★종전에는 두 창이 모두 «앱을 다시 켜면 단말이 다시 등록된다» 고 말했다 — 그 일을
  //   하던 `usePushSetup()` 은 `app/_layout.tsx:39` 에서 꺼져 있어 일어나지 않는다(§178).
  //   이제 그 사실을 적고 되는 길(「알림 설정」의 등록 단추)을 가리킨다.
  //   ★종전 문구를 여기에 그대로 옮겨 적지 마라★ 시험이 이 파일을 읽어 그 글자가
  //   남아 있는지 보므로, 주석에 적으면 거짓 양성이 난다.
  function handleResetPushTokens() {
    const ask = pushResetConfirm();
    Alert.alert(ask.title, ask.body, [
      { text: '취소', style: 'cancel' },
      {
        text: '지우기',
        style: 'destructive',
        onPress: async () => {
          try {
            const keys = await AsyncStorage.getAllKeys();
            const toDelete = keys.filter((k) => k.startsWith('alpha_push_'));
            if (toDelete.length) await AsyncStorage.multiRemove(toDelete);
            const done = pushResetDone(toDelete.length);
            Alert.alert(done.title, done.body);
          } catch (e: any) {
            Alert.alert('실패', apiErrorText(e, '이 폰의 알림 등록 기록을 지우지 못했습니다.'));
          }
        },
      },
    ]);
  }

  // 캐시 비우기
  function handleClearCache() {
    Alert.alert('캐시 비우기', '저장된 최근 검색·로컬 설정을 삭제합니다.\n로그인 정보는 유지됩니다.', [
      { text: '취소', style: 'cancel' },
      {
        text: '삭제',
        style: 'destructive',
        onPress: async () => {
          try {
            const keys = await AsyncStorage.getAllKeys();
            const toDelete = keys.filter((k) => k.startsWith('alpha_recent_') || k.startsWith('alpha_cache_'));
            if (toDelete.length) await AsyncStorage.multiRemove(toDelete);
            Alert.alert('완료', `${toDelete.length}개 항목 삭제 완료`);
          } catch (e: any) {
            Alert.alert('실패', apiErrorText(e, '캐시를 비우지 못했습니다.'));
          }
        },
      },
    ]);
  }

  /**
   * 이 폰에 담긴 오류 기록을 열어 본다 (조각 ⓑ-3ᵇ).
   *
   * ★왜 설정에도 있어야 하나★ [지우기] 는 여태 「오류신고·건의」 **글쓰기 칸에만**
   * 있었다. 글을 쓸 생각이 없는 고객은 제 폰에 무엇이 7일간 담겨 있는지 볼 길도,
   * 치울 길도 없었다.
   * ★누를 때 다시 읽는다★ 화면을 켠 뒤에 뜬 오류가 있을 수 있다. 「없음」이라고
   *   적힌 줄을 눌렀는데 실제로는 담겨 있으면, 그게 거짓말이 된다.
   */
  function handleRecentErrors() {
    // ★모아 읽는다 (조각 ⓐ-1ᵃ¹′)★ 세는 곳(멈춘 화면의 「2번째」)과 숫자가 같아야 한다.
    const items = mergeRecentErrorsByText(recentErrors.list());
    setRecentErrorItems(items);
    const confirm = recentErrorClearConfirm(items);
    // ★지울 것이 없으면 [지우기] 를 안 그린다★
    Alert.alert(
      '이 폰에 담긴 오류 기록',
      recentErrorSettingsBody(items),
      confirm
        ? [
            { text: '닫기', style: 'cancel' as const },
            { text: '지우기', style: 'destructive' as const, onPress: () => askClearRecentErrors(items.length, confirm) },
          ]
        : [{ text: '닫기', style: 'cancel' as const }],
    );
  }

  /**
   * ★되묻고 나서만 지운다★ 서버에 없는 기록이라 되돌릴 수 없다(§178 — 「휴지통으로
   * 갑니다」 같은 말을 지어내지 않는다).
   * ★여기엔 본문이 없다★ 글쓰기 칸이 아니므로 「본문에 붙인 것」 이야기를 꺼내지
   *   않는다(`recentErrorClearedNote` 의 둘째 값이 `false` 인 이유다).
   */
  function askClearRecentErrors(count: number, confirm: string) {
    Alert.alert('오류 기록 지우기', confirm, [
      { text: '그만두기', style: 'cancel' },
      {
        text: '지우기',
        style: 'destructive',
        onPress: () => {
          recentErrors.clear();
          setRecentErrorItems([]);
          const note = recentErrorClearedNote(count, false);
          if (note) Alert.alert('지웠습니다', note);
        },
      },
    ]);
  }

  // 라이센스/구독 안내
  //
  // ★고쳤다(2026-09-07)★ 여기는 **금액이 한 줄도 없었고**, 결제 방법은
  // 「어드민 또는 영업팀에 문의하세요」였다 — '어드민' 은 사내 화면 이름이라
  // 고객이 갈 곳이 아니다. 서버는 등급별 금액과 결제 방식 안내를 이미 공개한다
  // (`GET /api/payment/prices`, 인증 불필요). PC 는 이미 읽고 있었고 폰만
  // 안 읽고 있었다 — 규칙은 `src/lib/licensePriceNotice.ts`(PC 와 같은 한 벌).
  // ★못 읽으면 금액을 지어내지 않는다(§178)★ 사유만 적고 등급 안내는 남긴다.
  async function handleLicense() {
    if (licenseLoading) return;
    setLicenseLoading(true);
    let notice: ReturnType<typeof licensePriceNotice> = null;
    let failText: string | null = null;
    try {
      const res = await fetchLicensePrices();
      notice = licensePriceNotice(res.data);
      if (!notice) failText = licensePriceFailText('서버가 요금을 알려 주지 않았습니다');
    } catch (e: any) {
      failText = licensePriceFailText(apiErrorText(e, '사유를 알 수 없습니다'));
    } finally {
      setLicenseLoading(false);
    }
    // 본문과 단추가 **같은 한 벌**을 본다 — 순수 함수라 두 번 불러도 값이 같다.
    const purchaseGuide = licensePurchaseGuide();
    Alert.alert(
      '라이센스 / 구독',
      licenseAlertBody({
        tiersText:
          '체험 (기본 1개 인스턴스) / 스타터 (2개) / 프로 (5개) / 골드·플래티넘·다이아 (무제한)',
        notice,
        failText,
      }),
      // ★읽고 끝나는 창을 닫았다(2026-09-24, 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ ⑴)★ 종전에는 [확인]
      //   하나뿐이라, 본문이 「등급 변경·결제 문의는 …」이라고 말해 놓고도 고객이
      //   그 창구로 갈 손잡이가 **0개**였다. 결제는 지금 수기(계좌이체 후 어드민
      //   연장)라 **사람에게 닿아야 시작된다** — 읽고 닫는 것으로는 아무 일도 안 난다.
      // ★주소·문장을 여기서 짓지 않는다★ `licensePurchaseGuide` 한 벌이 정하고,
      //   「내 라이선스」 화면(`app/my-license.tsx`)의 [요금·결제 문의하기] 와
      //   **같은 값·같은 되돌림**이다(브라우저를 못 여는 기기엔 주소를 눈으로 남긴다).
      [
        {
          text: purchaseGuide.cta.label,
          onPress: () => {
            Linking.openURL(purchaseGuide.cta.url).catch(() => {
              Alert.alert(
                '요금·결제 문의',
                `브라우저를 열 수 없어 주소를 남깁니다.\n\n${purchaseGuide.cta.url}\n\n${purchaseGuide.phoneText}`,
              );
            });
          },
        },
        { text: '확인', style: 'cancel' },
      ],
    );
  }

  // 법적 고지
  function handleLegal() {
    Alert.alert(
      '법적 고지',
      '본 서비스는 시스템트레이딩 소프트웨어 도구입니다.\n\n• 모든 주문은 사용자가 사전에 명시적으로 동의한 조건에서만 실행됩니다.\n• 봇이 임의로 종목/시점을 선택하지 않습니다 (일임매매 ✗).\n• 시스템트레이딩 특성상 슬리피지·지연체결·만료에 따른 손익은 사용자 본인 책임입니다.\n• 본 서비스는 투자 자문이 아니며, 투자 판단은 본인이 합니다.',
      [{ text: '확인' }],
    );
  }

  // 내 매매 감사 — 실제 화면으로 이동
  function handleExport() {
    router.push('/my-audit');
  }

  // 언어 변경 (v10.5)
  function handleLanguageChange() {
    Alert.alert(
      '언어 선택 / Language',
      '사용할 언어를 선택하세요.',
      [
        ...LOCALE_OPTIONS.map((o) => ({
          text: `${o.native}${locale === o.value ? ' ✓' : ''}`,
          onPress: () => setLocale(o.value),
        })),
        { text: '취소', style: 'cancel' as const },
      ],
    );
  }

  // 테마 변경
  function handleThemeChange() {
    Alert.alert(
      '테마 설정',
      '사용할 테마를 선택하세요.',
      [
        {
          text: '다크 모드',
          onPress: () => setTheme('dark'),
        },
        {
          text: '라이트 모드',
          onPress: () => setTheme('light'),
        },
        { text: '취소', style: 'cancel' },
      ]
    );
  }

  if (loading) {
    return (
      <ScrollView style={styles.container} showsVerticalScrollIndicator={false}>
        {[0, 1, 2].map((s) => (
          <View key={s}>
            <View style={styles.sectionHeader}>
              <Skeleton width={90} height={12} />
            </View>
            <View style={styles.section}>
              {[0, 1, 2].map((r) => (
                <View key={r} style={styles.row}>
                  <View style={styles.rowLeft}>
                    <Skeleton width={20} height={20} radius={Radius.sm} style={{ marginRight: 10 }} />
                    <Skeleton width="55%" height={14} />
                  </View>
                  <Skeleton width={40} height={22} radius={Radius.pill} />
                </View>
              ))}
            </View>
          </View>
        ))}
      </ScrollView>
    );
  }

  return (
    <ScrollView style={styles.container} showsVerticalScrollIndicator={false}>
      {/* ★죽은 토글 넷을 걷어냈다★ (2026-09-16 · 운영 실측)
          여기엔 「알림 설정」 이라는 이름으로 체결·목표도달·손절·오류 토글 4개가
          있었다. 그런데 —
            · 저장처 `POST /api/sync/notifications` 는 **운영에서 404** 다(실측).
            · 실패는 `sync.ts` 가 조용히 삼키고(`catch → return false`),
              호출부는 그 값을 보지도 않는다. 게다가 실패하면 로컬에도 안 남아
              (setItem 이 post 뒤에 있다) 나갔다 들어오면 되살아났다.
            · 그리고 아래 「알림 설정」 섹션에 **글자가 거의 같은 진짜 토글**이
              또 있었다 — 「손절 알림」은 표기까지 똑같았다.
          즉 고객이 위에서 「손절 알림」을 꺼도 손절 알림은 계속 왔고, 스크롤을
          내리면 같은 이름의 토글이 켜진 채로 또 있었다.
          ★발송을 실제로 막는 것은 하나뿐이다★ 백엔드는 `is_category_enabled()`
          (= `/api/push/preferences`) 만 보고 거른다 — `/api/sync/notifications`
          를 발송 시 읽는 코드는 0곳이다(grep). 그 하나만 남긴다. */}

      {/* D12 — 텔레그램 연동 + AI 포착 종목 (데스크톱 기능 모바일 이식) */}
      <SectionHeader title="텔레그램 · AI 포착" />
      <View style={styles.section}>
        <ButtonRow
          icon="paper-plane"
          label={TELEGRAM_LINK_ROW_LABEL}
          onPress={() => router.push(TELEGRAM_LINK_ROUTE as any)}
        />
        <View style={styles.divider} />
        <ButtonRow
          icon="sparkles"
          label="AI 포착 종목 (예/아니오 간편 등록)"
          onPress={() => router.push('/ai-picks' as any)}
        />
      </View>

      {/* v12 알림 멀티 채널 (디스코드 + 슬랙 webhook) */}
      <SectionHeader title="외부 알림 채널" />
      <View style={styles.section}>
        <ButtonRow
          icon="chatbubbles"
          label="알림 채널 관리 (디스코드/슬랙)"
          onPress={() => router.push('/alert-channels' as any)}
        />
      </View>

      {/* v14 명세서 3.3.1 — 전략/체결 타임라인 */}
      <SectionHeader title="내 거래 기록" />
      <View style={styles.section}>
        <ButtonRow
          icon="time"
          label="전략 · 체결 타임라인"
          onPress={() => router.push('/timeline' as any)}
        />
      </View>

      {/* v17 — 내 라이선스 현황 (유저 플로우 갭) */}
      <SectionHeader title="라이선스 / 구독" />
      <View style={styles.section}>
        <ButtonRow
          icon="ribbon"
          label="내 라이선스 현황 (등급 · 만료일 · 사용량)"
          onPress={() => router.push('/my-license' as any)}
        />
      </View>

      {/* ★고객이 쓰는 이름으로 부른다★ 이름이 「푸시 카테고리 (서버)」였다 —
          「카테고리」도 「(서버)」도 우리 쪽 말이지 고객의 말이 아니다. 위에 있던
          죽은 「알림 설정」을 걷어냈으므로 이 이름을 여기가 물려받는다.
          ★실제로 발송을 가르는 것이 이 값들이다★(`/api/push/preferences`). */}
      <SectionHeader title="알림 설정" />
      <View style={styles.section}>
        {/* ★보이는 값이 «내 설정» 이 아닌 회에는 먼저 그 말을 한다(§178)★ 조회에
            성공하면 이 줄은 한 글자도 서지 않는다. */}
        {pushPrefsUnknownNote(pushPrefsState, pushPrefsErr) ? (
          <Text style={styles.warningText}>
            {pushPrefsUnknownNote(pushPrefsState, pushPrefsErr)}
          </Text>
        ) : null}
        {/* ★토글이 왜 잠겼는지 말한다★ 다시 읽는 동안만 선다(다 읽으면 사라진다). */}
        {pushReloadingNote(pushReloading) ? (
          <Text style={styles.warningText}>{pushReloadingNote(pushReloading)}</Text>
        ) : null}
        <ToggleRow
          icon="swap-horizontal"
          label={PUSH_EXECUTION_CATEGORY_LABEL}
          value={pushCategories.execution}
          disabled={!canTogglePushCategories(pushPrefsState) || pushReloading}
          onToggle={(v) => handlePushCategoryToggle('execution', v)}
        />
        <View style={styles.divider} />
        <ToggleRow
          icon="trending-up"
          label="목표 도달 알림"
          value={pushCategories.target}
          disabled={!canTogglePushCategories(pushPrefsState) || pushReloading}
          onToggle={(v) => handlePushCategoryToggle('target', v)}
        />
        <View style={styles.divider} />
        <ToggleRow
          icon="trending-down"
          label="손절 알림"
          value={pushCategories.stop_loss}
          disabled={!canTogglePushCategories(pushPrefsState) || pushReloading}
          onToggle={(v) => handlePushCategoryToggle('stop_loss', v)}
        />
        <View style={styles.divider} />
        <ToggleRow
          icon="settings"
          label="시스템 알림"
          value={pushCategories.system}
          disabled={!canTogglePushCategories(pushPrefsState) || pushReloading}
          onToggle={(v) => handlePushCategoryToggle('system', v)}
        />
        <View style={styles.divider} />
        <ToggleRow
          icon="notifications"
          label="AI 신호 알림"
          value={pushCategories.signal}
          disabled={!canTogglePushCategories(pushPrefsState) || pushReloading}
          onToggle={(v) => handlePushCategoryToggle('signal', v)}
        />
        <View style={styles.divider} />
        {/* ★자동 등록은 지금 꺼져 있다★ 고객이 직접 켜는 통로
            (`src/lib/pushEnableState.ts`). 등록되지 않은 기기는 운영자 답변도,
            체결도 받지 못한다. */}
        <ButtonRow
          icon="notifications-circle"
          label={PUSH_ENABLE_LABEL}
          value={pushEnableButtonValue(pushEnabling)}
          onPress={handleEnablePush}
        />
        <Text style={styles.warningText}>
          {pushDeviceStatusText({
            tokens: pushTokens.length,
            platforms: pushTokens.map((t) => t.platform),
            last: pushEnableLast,
            state: pushTokensState,
            err: pushTokensErr,
          })}
        </Text>
        {/* ★못 읽은 회에 그 자리에서 다시 묻는 길★ 종전에는 화면을 나갔다 다시
            여는 것이 유일한 길이었다(`src/lib/pushReload.ts` 머리말). 둘 다 읽힌
            회에는 이 줄이 한 글자도 서지 않는다. */}
        {shouldOfferPushReload(pushPrefsState, pushTokensState) ? (
          <>
            <View style={styles.divider} />
            <ButtonRow
              icon="refresh"
              label={PUSH_RELOAD_LABEL}
              value={pushReloadButtonValue(pushReloading)}
              onPress={handleReloadPush}
            />
          </>
        ) : null}
      </View>

      {/* 보안 설정 */}
      <SectionHeader title="보안" />
      <View style={styles.section}>
        <ToggleRow
          icon="finger-print"
          label={bio.label}
          value={bio.value}
          onToggle={handleBiometricToggle}
          disabled={bio.disabled}
        />
        {/* ★못 읽은 회에 「지원하지 않습니다」 라고 단정하지 않는다(§178)★ 지원 여부를
            물어보지도 못한 것과 물어봐서 «아니오» 를 받은 것은 다른 일이다. */}
        {bio.note ? <Text style={styles.warningText}>{bio.note}</Text> : null}
        {/* 못 읽은 회에만 선다 — 다 읽힌 회에는 이 줄이 한 글자도 서지 않는다. */}
        {bio.offerReload ? (
          <>
            <View style={styles.divider} />
            <ButtonRow
              icon="refresh"
              label={BIOMETRIC_RELOAD_LABEL}
              value={bio.reloadValue}
              onPress={handleReloadBio}
            />
          </>
        ) : null}
        {/* ★꺼져 있는데 로그인 정보가 남은 회에만 선다★ 평소에는 한 글자도 안 선다.
            종전에는 남은 것을 지우는 길이 화면에 0곳이라, 고객이 할 수 있는 일이
            「켜기부터 인증창을 다시 거치는 것」뿐이었다(조각 ᵖᵖʳᶠ-a¹ᵃ¹′). */}
        {bio.leftoverNote ? <Text style={styles.warningText}>{bio.leftoverNote}</Text> : null}
        {bio.offerClear ? (
          <>
            <View style={styles.divider} />
            <ButtonRow
              icon="trash"
              label={BIOMETRIC_CLEAR_LABEL}
              value={bio.clearValue}
              onPress={handleClearStoredLogin}
            />
          </>
        ) : null}
        <View style={styles.divider} />
        {/* ★폰에는 이 자리가 없었다★ 「내 계정에 모르는 로그인이 있나」는 보안에서 가장
            먼저 묻는 것인데, 폰만 쓰는 고객은 앱 안 어디서도 볼 수 없었다. 백엔드·PC 는
            이미 한 벌로 돌고 있다(`GET /api/access-logs`). */}
        <ButtonRow
          icon="time"
          label="접속 기록"
          onPress={() => router.push('/access-logs' as any)}
        />
        <View style={styles.divider} />
        {/* ★바로 위 「접속 기록」이 고객에게 시키는 일을 할 자리가 폰에 0곳이었다★
            그 화면은 「모르는 기기나 「로그인 실패」가 이어진다면 비밀번호를 바꾸세요」
            라고 적는데(`app/access-logs.tsx:232`), 폰 앱 안에 바꿀 자리가 없었다.
            백엔드·PC 는 이미 한 벌로 돌고 있다(`POST /api/auth/password/change`). */}
        <ButtonRow
          icon="key"
          label="비밀번호 변경"
          onPress={() => router.push('/password-change' as any)}
        />
      </View>

      {/* 증권사 / 자산군 인스턴스 */}
      <SectionHeader title="증권사 / 거래소" />
      <View style={styles.section}>
        <ButtonRow
          icon="business"
          label="내 인스턴스 관리"
          value="5개 자산군"
          onPress={handleBrokerManagement}
        />
        <View style={styles.divider} />
        <ButtonRow
          icon="add-circle"
          label="인스턴스 추가"
          onPress={handleAddInstance}
        />
      </View>

      {/* 화면 설정 */}
      <SectionHeader title="화면 설정" />
      <View style={styles.section}>
        <ButtonRow
          icon="color-palette"
          label="테마"
          value={theme === 'dark' ? '다크 모드' : '라이트 모드'}
          onPress={handleThemeChange}
        />
        <View style={styles.divider} />
        <ButtonRow
          icon="language"
          label="언어 / Language / 言語"
          value={LOCALE_OPTIONS.find((o) => o.value === locale)?.native ?? '한국어'}
          onPress={handleLanguageChange}
        />
      </View>

      {/* 데이터 / 캐시 */}
      <SectionHeader title="데이터" />
      <View style={styles.section}>
        <ButtonRow
          icon="refresh"
          label={PUSH_RESET_LABEL}
          onPress={handleResetPushTokens}
        />
        <View style={styles.divider} />
        <ButtonRow
          icon="trash-bin"
          label="캐시 비우기"
          onPress={handleClearCache}
        />
        <View style={styles.divider} />
        {/* ★조각 ⓑ-3ᵇ★ 이 폰에만 7일간 남는 오류 기록. 담긴 것이 없어도 줄을 그린다 —
            「없다」와 「이 앱은 그런 것을 안 보여 준다」는 다르다(`recentErrorStoredValue`). */}
        <ButtonRow
          icon="bug"
          label="이 폰에 담긴 오류 기록"
          value={recentErrorStoredValue(recentErrorItems)}
          onPress={handleRecentErrors}
        />
        <View style={styles.divider} />
        <ButtonRow
          icon="document-text"
          label="내 매매 감사 로그 보기"
          onPress={handleExport}
        />
      </View>

      {/* 구독 / 라이센스 */}
      <SectionHeader title="구독" />
      <View style={styles.section}>
        <ButtonRow
          icon="ribbon"
          label="라이센스 / 구독 등급"
          value={licenseLoading ? '요금 확인 중…' : undefined}
          onPress={handleLicense}
        />
      </View>

      {/* 법적 / 고지 */}
      <SectionHeader title="법적 고지" />
      <View style={styles.section}>
        <ButtonRow
          icon="shield-checkmark"
          label="시스템트레이딩 운영 안내"
          onPress={handleLegal}
        />
      </View>

      {/* 커뮤니티 */}
      <SectionHeader title="커뮤니티" />
      <View style={styles.section}>
        <ButtonRow
          icon="remove-circle"
          label="차단한 작성자"
          value={blocks.value}
          onPress={() => {
            if (clearingBlocks || blocksReloading) return;
            Alert.alert(blocks.title, blocks.desc, [
              // ★못 읽은 회에는 그 자리에서 다시 물을 수 있다★ 종전에는 되읽는 길이
              //   «화면을 나갔다 오는 것» 뿐이었다.
              ...(blocks.canRetry
                ? [
                    { text: '닫기', style: 'cancel' as const },
                    { text: '다시 시도', onPress: handleReloadBlocks },
                  ]
                : []),
              // ★익명 커뮤니티라 누구를 차단했는지는 서버가 알려주지 않는다★
              // (상대 정보 미노출) — 그래서 목록이 아니라 '모두 해제' 만 낸다.
              ...(blocks.canClear
                ? [
                    { text: '닫기', style: 'cancel' as const },
                    {
                      text: `${blocks.count}명 모두 해제`,
                      style: 'destructive' as const,
                      onPress: handleClearBlocks,
                    },
                  ]
                : []),
              ...(!blocks.canRetry && !blocks.canClear ? [{ text: '확인' }] : []),
            ]);
          }}
        />
      </View>

      {/* 계정 */}
      <SectionHeader title="계정" />
      <View style={styles.section}>
        <ButtonRow
          icon="log-out"
          label="로그아웃"
          onPress={handleLogout}
          danger
        />
        <View style={styles.divider} />
        <ButtonRow
          icon="trash"
          label="계정 삭제 (회원 탈퇴)"
          onPress={handleDeleteAccount}
          danger
        />
      </View>

      {/* 계정 삭제 — 2단계: 비밀번호 확인 모달 */}
      <Modal
        visible={deleteModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => !deleting && setDeleteModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>비밀번호 확인</Text>
            <Text style={[styles.modalDesc, modalDescLH]}>
              본인 확인을 위해 비밀번호를 입력하세요.{'\n'}확인 즉시 계정이 영구 삭제됩니다.
            </Text>
            <TextInput
              style={styles.modalInput}
              placeholder="비밀번호"
              placeholderTextColor={Colors.textMuted}
              secureTextEntry
              autoCapitalize="none"
              value={deletePassword}
              onChangeText={setDeletePassword}
              editable={!deleting}
            />
            <View style={styles.modalBtnRow}>
              <TouchableOpacity
                style={[styles.modalBtn, styles.modalBtnCancel]}
                onPress={() => setDeleteModalVisible(false)}
                disabled={deleting}
              >
                <Text style={styles.modalBtnCancelText}>취소</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalBtn, styles.modalBtnDanger, deleting && { opacity: 0.6 }]}
                onPress={confirmDeleteAccount}
                disabled={deleting}
              >
                {deleting ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <Text style={styles.modalBtnDangerText}>영구 삭제</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* 오류신고·건의 — 앱 안 게시판(왕복). 홈페이지 폼과 달리 답변을 여기서 다시 본다.
          ★배지★ 「운영자 답변이 새로 달린 내 글」이 있으면 게시판을 열기 전에 여기서
          말한다 — 답을 기다리는 쪽이 매일 들어와 확인해야 하는 것은 왕복이 아니다.
          규칙은 `src/lib/supportUnread.ts`(PC 와 같은 한 벌). 값이 없으면 아무것도
          그리지 않는다(§178). */}
      <SectionHeader title="고객 지원" />
      <View style={styles.section}>
        <TouchableOpacity style={styles.row} onPress={() => router.push('/support' as any)}>
          <View style={styles.rowLeft}>
            <Ionicons name="chatbubbles" size={18} color={Colors.textSecondary} style={styles.rowIcon} />
            <View>
              <Text style={styles.rowLabel}>오류신고·건의</Text>
              {supportNote && <Text style={styles.supportNote}>{supportNote}</Text>}
            </View>
          </View>
          {supportBadge && (
            <View style={styles.supportBadge}>
              <Text style={styles.supportBadgeText}>{supportBadge}</Text>
            </View>
          )}
          <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
        </TouchableOpacity>
      </View>

      {/* 앱 정보 */}
      <SectionHeader title="앱 정보" />
      <View style={styles.section}>
        <View style={styles.row}>
          <View style={styles.rowLeft}>
            <Ionicons name="information-circle" size={18} color={Colors.textSecondary} style={styles.rowIcon} />
            <Text style={styles.rowLabel}>앱 버전</Text>
          </View>
          <Text style={styles.rowValue}>v{appVersion}</Text>
        </View>
        {updateLabel && (
          <>
            <View style={styles.divider} />
            <TouchableOpacity
              style={styles.row}
              activeOpacity={updateTappable ? 0.7 : 1}
              disabled={!updateTappable}
              onPress={() => {
                Linking.openURL(`${API_BASE}/download`).catch(() => {
                  Alert.alert('내려받기', '브라우저를 열지 못했습니다. 잠시 후 다시 시도해 주세요.');
                });
              }}
            >
              <View style={styles.rowLeft}>
                <Ionicons
                  name={
                    updateTappable
                      ? 'cloud-download'
                      : update.kind === 'unreachable'
                        ? 'cloud-offline'
                        : 'checkmark-circle'
                  }
                  size={18}
                  color={updateTappable ? Colors.warning : Colors.textSecondary}
                  style={styles.rowIcon}
                />
                <Text style={[styles.rowLabel, updateTappable && styles.rowLabelUpdate]}>
                  {updateLabel}
                </Text>
              </View>
              {updateTappable && (
                <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
              )}
            </TouchableOpacity>
          </>
        )}
        {/* ★얼어붙은 「빌드 v10.3 · 5자산군」 줄을 걷어냈다★ (2026-09-16 실측)
            바로 위 「앱 버전」은 `Constants.expoConfig.version`(=`app.config.ts` 의
            version, 지금 1.0.7) 을 읽는데,
            그 아래에 **글자로 박힌** v10.3 이 나란히 있었다 — 고객은 서로 다른
            버전 둘을 보고 어느 것이 자기 앱인지 알 수 없었다.
            ★그 글자는 바뀐 적이 없다★ `git log -S` 로 확인했다: 옛 리뉴얼 커밋에서
            한 번 박힌 뒤 앱이 1.0.4 → 1.0.7 로 네 번 오르는 동안 **한 줄도 안 바뀌었다.**
            안 바뀌는 「빌드 번호」는 없는 것보다 나쁘다 — 고객 지원에서 그 값을
            물어보면 누구나 같은 답을 한다. 「5자산군」도 우리 쪽 말이다.
            ★진짜 빌드 번호를 쓰려면★ `expo-application` 의 `nativeBuildVersion` 이
            필요한데 **미설치**다(package.json·node_modules 둘 다 없음 ·
            `Constants.nativeBuildVersion` 은 deprecated). `app.config.ts` 에는
            `versionCode`·`buildNumber` 도 없어서 **줄 수 있는 진짜 빌드 번호가 없다.**
            이 저장소는 expo 의존성 누락으로 아이콘이 통째로 깨진 전례가 있어
            (v1.0.4 · `expo-file-system`/`expo-keep-awake`), 장식용 줄 하나를 위해
            패키지를 더하지 않는다. 필요해지면 그때 의존성까지 함께 결정한다. */}
      </View>

      <View style={{ height: 40 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },

  // 섹션 헤더
  sectionHeader: {
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.xxl,
    paddingBottom: Spacing.sm,
  },
  sectionHeaderText: {
    fontSize: FontSize.base,
    fontWeight: FontWeight.bold,
    color: Colors.primary,  // ALPHA-LABEL 빨간 섹션 헤더
    letterSpacing: 0.3,
  },

  // 섹션 카드
  section: {
    backgroundColor: Colors.surface,
    marginHorizontal: Spacing.xl,
    borderRadius: Radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    overflow: 'hidden',
  },

  // 행
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.xl,
    paddingVertical: 14,
  },
  rowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  rowRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  rowIcon: {
    marginRight: 10,
    width: 20,
  },
  rowLabel: {
    fontSize: FontSize.lg,
    color: Colors.textPrimary,
  },
  rowLabelDisabled: {
    color: Colors.textMuted,
  },
  // 새 버전이 실제로 내려받을 수 있을 때만 눈에 띄게 한다.
  rowLabelUpdate: {
    color: Colors.warning,
    fontWeight: FontWeight.semibold,
  },
  rowLabelDanger: {
    color: Colors.error,
  },
  rowValue: {
    fontSize: FontSize.md,
    color: Colors.textMuted,
  },
  // 오류신고·건의 배지 — 답이 왔을 때만 그린다(0 은 그리지 않는다).
  supportNote: {
    fontSize: FontSize.sm,
    color: Colors.success,
    marginTop: 2,
  },
  supportBadge: {
    minWidth: 20,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: Radius.pill,
    backgroundColor: Colors.success,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 6,
  },
  supportBadgeText: {
    fontSize: FontSize.xs,
    fontWeight: FontWeight.bold,
    color: Colors.background,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Colors.border,
    marginLeft: 46,
  },

  // 경고 텍스트
  warningText: {
    fontSize: FontSize.sm,
    color: Colors.textMuted,
    paddingHorizontal: Spacing.xl,
    paddingBottom: 10,
  },

  // 계정 삭제 모달
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    paddingHorizontal: Spacing.xxl,
  },
  modalCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    padding: Spacing.xl,
  },
  modalTitle: {
    fontSize: FontSize.lg,
    fontWeight: FontWeight.bold,
    color: Colors.error,
    marginBottom: 8,
  },
  // ★줄 높이는 여기 안 적는다★ `lib/deleteAccountModalLineHeight` 한 곳에서 받는다 —
  //   다시 적으면 두 곳이 갈린다. 배율은 JSX 에서 `scaledLineHeight` 가 곱한다
  //   (시험이 못 박는다).
  modalDesc: {
    fontSize: FontSize.sm,
    color: Colors.textSecondary,
    marginBottom: 14,
  },
  modalInput: {
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: Colors.textPrimary,
    fontSize: FontSize.md,
    marginBottom: 14,
  },
  modalBtnRow: {
    flexDirection: 'row',
    gap: 10,
  },
  modalBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: Radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBtnCancel: {
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  modalBtnCancelText: {
    color: Colors.textSecondary,
    fontSize: FontSize.md,
    fontWeight: FontWeight.semibold,
  },
  modalBtnDanger: {
    backgroundColor: Colors.error,
  },
  modalBtnDangerText: {
    color: '#fff',
    fontSize: FontSize.md,
    fontWeight: FontWeight.bold,
  },
});

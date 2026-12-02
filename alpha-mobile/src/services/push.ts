/**
 * FCM 푸시 알림 서비스 (Expo Notifications)
 * - 디바이스 토큰 등록
 * - 토픽 구독
 * - 알림 수신 핸들러
 *
 * 사전 설치 필요:
 *   npx expo install expo-notifications expo-device
 */
import { Platform } from 'react-native';
import api from '../api/client';
import { apiErrorText } from '../lib/apiErrorText';
import type { PushEnableResult } from '../lib/pushEnableState';
import * as Device from 'expo-device';

// ──────────────────────────────────────────────────────────────────────────────
// 타입 정의
// ──────────────────────────────────────────────────────────────────────────────
export interface PushNotification {
  title?: string;
  body?: string;
  data?: Record<string, unknown>;
}

export type NotificationHandler = (notification: PushNotification) => void;
export type ResponseHandler = (response: { notification: PushNotification }) => void;

// ──────────────────────────────────────────────────────────────────────────────
// 동적 임포트 헬퍼 (expo-notifications, expo-device 미설치 환경 대비)
// ──────────────────────────────────────────────────────────────────────────────
/**
 * expo-notifications 는 **패키지에서 제거돼 있다.** 따라서 항상 null 이다.
 *
 * ★여기에 require('expo-notifications') 를 되살리지 마라★ try/catch 로 감싸도
 * 소용없다 — Metro 는 번들에 없는 모듈을 `undefined` 로 치환하고, metroRequire 가
 * 던지는 "Requiring unknown module" 은 JS catch 를 통과해 앱을 통째로 죽인다.
 * 같은 코드가 src/i18n/index.ts 에 있었고, 그게 2026-09-11 원스토어 3차 반려
 * (앱 실행 즉시 강제종료)의 원인이었다. 자세한 경위는 그 파일 주석 참조.
 *
 * 푸시를 되살리는 절차: ① Firebase 프로젝트 생성 → google-services.json 배치
 * ② `npx expo install expo-notifications` ③ app.config.ts plugins 에 추가
 * ④ 여기를 정적 import 로 교체 ⑤ **에뮬레이터에서 앱이 실제로 뜨는지 확인.**
 * 지금 체결 알림은 텔레그램으로 나가므로 고객이 놓치는 것은 없다.
 */
async function getNotifications(): Promise<any | null> {
  return null;
}

// expo-device 는 실제로 설치돼 있다(package.json ~7.0.3) → 정적 import 가 안전하다.
// 동적 require 로 둘 이유가 없고, 두면 위와 같은 함정으로 오해하기 쉽다.
async function getDevice() {
  return Device;
}

// ──────────────────────────────────────────────────────────────────────────────
// 알림 채널 설정 (Android)
// ──────────────────────────────────────────────────────────────────────────────
async function setupAndroidChannel() {
  const Notifications = await getNotifications();
  if (!Notifications || Platform.OS !== 'android') return;

  await Notifications.setNotificationChannelAsync('default', {
    name: '핀큐AI 알림',
    importance: Notifications.AndroidImportance.MAX,
    vibrationPattern: [0, 250, 250, 250],
    lightColor: '#1A73E8',
    sound: 'default',
    enableVibrate: true,
    showBadge: true,
  });

  await Notifications.setNotificationChannelAsync('strategy', {
    name: '전략 종목 공지',
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 500, 200, 500],
    lightColor: '#FF6B35',
    sound: 'default',
    enableVibrate: true,
    showBadge: true,
  });
}

// ──────────────────────────────────────────────────────────────────────────────
// 알림 표시 핸들러 설정 (포그라운드에서 알림 표시)
// ──────────────────────────────────────────────────────────────────────────────
async function setupNotificationHandler() {
  const Notifications = await getNotifications();
  if (!Notifications) return;

  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
    }),
  });
}

// ──────────────────────────────────────────────────────────────────────────────
// 권한 요청 및 FCM 토큰 획득
// ──────────────────────────────────────────────────────────────────────────────
export async function registerForPushNotifications(): Promise<string | null> {
  const Notifications = await getNotifications();
  const Device = await getDevice();

  if (!Notifications || !Device) return null;

  // 실제 디바이스 여부 확인 (시뮬레이터 불가)
  if (!Device.isDevice) {
    console.warn('[Push] 실제 디바이스에서만 푸시 알림을 사용할 수 있습니다.');
    return null;
  }

  // 채널 설정 (Android)
  await setupAndroidChannel();

  // 권한 확인
  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;

  if (existingStatus !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }

  if (finalStatus !== 'granted') {
    console.warn('[Push] 푸시 알림 권한이 거부되었습니다.');
    return null;
  }

  // FCM 토큰 획득
  try {
    const tokenData = await Notifications.getDevicePushTokenAsync();
    const fcmToken = tokenData.data;
    console.log('[Push] FCM 토큰 획득:', fcmToken.substring(0, 20) + '...');
    return fcmToken;
  } catch (error) {
    console.error('[Push] FCM 토큰 획득 실패:', error);
    return null;
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// 서버에 토큰 등록
// ──────────────────────────────────────────────────────────────────────────────
export async function registerTokenToServer(token: string): Promise<boolean> {
  const platform = Platform.OS; // 'ios' | 'android' | 'web'
  try {
    await api.post('/api/push/register', { token, platform });
    console.log('[Push] 서버 토큰 등록 완료');
    return true;
  } catch (error) {
    console.error('[Push] 서버 토큰 등록 실패:', error);
    return false;
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// 토픽 구독/해제
// ──────────────────────────────────────────────────────────────────────────────
export async function subscribeToTopic(topic: string): Promise<boolean> {
  try {
    await api.post('/api/push/topic', { topic, action: 'subscribe' });
    console.log(`[Push] 토픽 구독: ${topic}`);
    return true;
  } catch (error) {
    console.error(`[Push] 토픽 구독 실패 (${topic}):`, error);
    return false;
  }
}

export async function unsubscribeFromTopic(topic: string): Promise<boolean> {
  try {
    await api.post('/api/push/topic', { topic, action: 'unsubscribe' });
    console.log(`[Push] 토픽 구독 해제: ${topic}`);
    return true;
  } catch (error) {
    console.error(`[Push] 토픽 구독 해제 실패 (${topic}):`, error);
    return false;
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// 알림 수신 핸들러 등록
// ──────────────────────────────────────────────────────────────────────────────
export async function addNotificationReceivedListener(
  handler: NotificationHandler
): Promise<(() => void) | null> {
  const Notifications = await getNotifications();
  if (!Notifications) return null;

  const subscription = Notifications.addNotificationReceivedListener((notification: any) => {
    const { title, body, data } = notification.request.content;
    handler({ title: title ?? undefined, body: body ?? undefined, data: data ?? undefined });
  });

  return () => subscription.remove();
}

export async function addNotificationResponseReceivedListener(
  handler: ResponseHandler
): Promise<(() => void) | null> {
  const Notifications = await getNotifications();
  if (!Notifications) return null;

  const subscription = Notifications.addNotificationResponseReceivedListener((response: any) => {
    const { title, body, data } = response.notification.request.content;
    handler({
      notification: { title: title ?? undefined, body: body ?? undefined, data: data ?? undefined },
    });
  });

  return () => subscription.remove();
}

/**
 * 앱이 **꺼져 있는 동안** 눌린 알림의 `data`. 없으면 `null`.
 *
 * ★왜 따로 필요한가★ `addNotificationResponseReceivedListener` 는 앱이 살아 있는
 * 동안 눌린 것만 잡는다. 잠금화면에서 눌러 앱이 처음 뜨는 경우가 오히려 흔한데,
 * 그때는 리스너를 붙이기 전에 이미 눌린 뒤다.
 *
 * ★등록·권한·토큰을 건드리지 않는다★ 읽기만 한다(시작 크래시 격리 유지).
 */
export async function getLastNotificationTapData(): Promise<Record<string, unknown> | null> {
  const Notifications = await getNotifications();
  if (!Notifications || typeof Notifications.getLastNotificationResponseAsync !== 'function') return null;
  try {
    const response = await Notifications.getLastNotificationResponseAsync();
    const data = response?.notification?.request?.content?.data;
    if (!data || typeof data !== 'object') return null;
    return data as Record<string, unknown>;
  } catch {
    // 못 읽으면 못 읽은 것이다 — 지어내지 않고 이동도 하지 않는다.
    return null;
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// 배지 초기화
// ──────────────────────────────────────────────────────────────────────────────
export async function clearBadge(): Promise<void> {
  const Notifications = await getNotifications();
  if (!Notifications) return;
  await Notifications.setBadgeCountAsync(0);
}

// ──────────────────────────────────────────────────────────────────────────────
// 고객이 직접 켜는 등록 — 실패를 사유와 함께 돌려준다 (2026-09-06)
// ──────────────────────────────────────────────────────────────────────────────
/**
 * 이 기기를 서버에 등록한다.
 *
 * ★`registerForPushNotifications()` 과 무엇이 다른가★ 저쪽은 실패를 전부 `null`
 * 하나로 뭉갠다 — 권한을 거부한 것인지, 토큰을 못 받은 것인지, 서버가 안 받아 준
 * 것인지 화면이 알 수 없다. 고객이 직접 누르는 자리에서는 **왜 안 됐는지**를
 * 말해 줘야 다음 행동(권한 허용 등)을 할 수 있다. 그래서 사유를 그대로 돌려준다.
 *
 * ★시작 경로는 건드리지 않았다★ `usePushSetup()` 이 `app/_layout.tsx` 에서 꺼져 있는
 * 것(시작 크래시 격리)은 그대로 둔다. 이 함수는 **고객이 누를 때만** 실행된다.
 */
export async function enablePushOnThisDevice(): Promise<PushEnableResult> {
  const Notifications = await getNotifications();
  const Device = await getDevice();
  if (!Notifications || !Device) return { ok: false, reason: 'unsupported' };
  if (!Device.isDevice) return { ok: false, reason: 'simulator' };

  // 채널이 없어도 등록 자체는 할 수 있다 — 여기서 넘어지지 않는다.
  try {
    await setupAndroidChannel();
  } catch {
    /* 채널 생성 실패는 등록을 막지 않는다 */
  }

  let granted = false;
  try {
    const { status: existing } = await Notifications.getPermissionsAsync();
    let finalStatus = existing;
    if (existing !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }
    granted = finalStatus === 'granted';
  } catch (error) {
    return { ok: false, reason: 'permission_denied', detail: errorDetail(error) };
  }
  if (!granted) return { ok: false, reason: 'permission_denied' };

  let token = '';
  try {
    const tokenData = await Notifications.getDevicePushTokenAsync();
    token = String(tokenData?.data ?? '').trim();
  } catch (error) {
    return { ok: false, reason: 'token_failed', detail: errorDetail(error) };
  }
  // ★빈 토큰을 서버에 밀어 넣지 않는다★ 등록된 척하는 단말이 목록에 생긴다.
  if (!token) return { ok: false, reason: 'token_failed' };

  try {
    await api.post('/api/push/register', { token, platform: Platform.OS });
  } catch (error) {
    return { ok: false, reason: 'server_failed', detail: apiErrorText(error, '') || errorDetail(error) };
  }
  return { ok: true, reason: 'ok' };
}

/** 사유 문자열. 없으면 지어내지 않고 비운다. */
function errorDetail(error: unknown): string | undefined {
  const text = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  return text.trim() || undefined;
}

// ──────────────────────────────────────────────────────────────────────────────
// 초기화 (앱 시작 시 호출)
// ──────────────────────────────────────────────────────────────────────────────
export async function initPushNotifications(): Promise<void> {
  await setupNotificationHandler();

  const token = await registerForPushNotifications();
  if (!token) return;

  const registered = await registerTokenToServer(token);
  if (!registered) return;

  // 기본 토픽 구독 (전체 알림)
  await subscribeToTopic('all_users');

  console.log('[Push] 푸시 알림 초기화 완료');
}

// ──────────────────────────────────────────────────────────────────────────────
// 기본 export (편의 함수 묶음)
// ──────────────────────────────────────────────────────────────────────────────
const pushService = {
  init: initPushNotifications,
  registerForPush: registerForPushNotifications,
  registerTokenToServer,
  enableOnThisDevice: enablePushOnThisDevice,
  subscribeToTopic,
  unsubscribeFromTopic,
  addReceivedListener: addNotificationReceivedListener,
  addResponseListener: addNotificationResponseReceivedListener,
  getLastTapData: getLastNotificationTapData,
  clearBadge,
};

export default pushService;

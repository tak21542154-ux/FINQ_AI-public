/**
 * PC↔모바일 동기화 서비스
 * - 전략 설정 양방향 동기화
 * - 관심종목 동기화
 * - 알림 설정 동기화
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import api from '../api/client';

// ──────────────────────────────────────────────────────────────────────────────
// 타입 정의
// ──────────────────────────────────────────────────────────────────────────────
export interface StrategySettings {
  id: string;
  name: string;
  enabled: boolean;
  maxBuyAmount: number;
  stopLossRate: number;
  targetProfitRate: number;
  updatedAt: string;
}

export interface WatchlistItem {
  code: string;
  name: string;
  addedAt: string;
}

export interface NotificationSettings {
  execution: boolean;     // 체결 알림
  targetReached: boolean; // 목표도달 알림
  stopLoss: boolean;      // 손절 알림
  error: boolean;         // 오류 알림
  updatedAt: string;
}

export interface SyncData {
  strategies: StrategySettings[];
  watchlist: WatchlistItem[];
  notifications: NotificationSettings;
  syncedAt: string;
}

// ──────────────────────────────────────────────────────────────────────────────
// 로컬 스토리지 키
// ──────────────────────────────────────────────────────────────────────────────
const SYNC_STRATEGIES_KEY = 'sync_strategies';
const SYNC_WATCHLIST_KEY = 'sync_watchlist';
const SYNC_NOTIFICATIONS_KEY = 'sync_notifications';
const SYNC_LAST_AT_KEY = 'sync_last_at';

// ──────────────────────────────────────────────────────────────────────────────
// 전략 설정 동기화
// ──────────────────────────────────────────────────────────────────────────────
export async function syncStrategiesFromServer(): Promise<StrategySettings[]> {
  try {
    const res = await api.get<StrategySettings[]>('/api/sync/strategies');
    const strategies: StrategySettings[] = res.data;
    await AsyncStorage.setItem(SYNC_STRATEGIES_KEY, JSON.stringify(strategies));
    console.log('[Sync] 전략 설정 서버→모바일 동기화 완료:', strategies.length, '건');
    return strategies;
  } catch (error) {
    console.warn('[Sync] 전략 동기화 실패, 로컬 데이터 사용:', error);
    return getLocalStrategies();
  }
}

export async function syncStrategiesToServer(strategies: StrategySettings[]): Promise<boolean> {
  try {
    await api.post('/api/sync/strategies', { strategies });
    await AsyncStorage.setItem(SYNC_STRATEGIES_KEY, JSON.stringify(strategies));
    console.log('[Sync] 전략 설정 모바일→서버 동기화 완료');
    return true;
  } catch (error) {
    console.error('[Sync] 전략 서버 전송 실패:', error);
    return false;
  }
}

export async function getLocalStrategies(): Promise<StrategySettings[]> {
  const raw = await AsyncStorage.getItem(SYNC_STRATEGIES_KEY);
  if (!raw) return [];
  try {
    return JSON.parse(raw) as StrategySettings[];
  } catch {
    return [];
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// 관심종목 동기화
// ──────────────────────────────────────────────────────────────────────────────
export async function syncWatchlistFromServer(): Promise<WatchlistItem[]> {
  try {
    const res = await api.get<WatchlistItem[]>('/api/sync/watchlist');
    const watchlist: WatchlistItem[] = res.data;
    await AsyncStorage.setItem(SYNC_WATCHLIST_KEY, JSON.stringify(watchlist));
    console.log('[Sync] 관심종목 서버→모바일 동기화 완료:', watchlist.length, '건');
    return watchlist;
  } catch (error) {
    console.warn('[Sync] 관심종목 동기화 실패, 로컬 데이터 사용:', error);
    return getLocalWatchlist();
  }
}

export async function syncWatchlistToServer(watchlist: WatchlistItem[]): Promise<boolean> {
  try {
    await api.post('/api/sync/watchlist', { watchlist });
    await AsyncStorage.setItem(SYNC_WATCHLIST_KEY, JSON.stringify(watchlist));
    console.log('[Sync] 관심종목 모바일→서버 동기화 완료');
    return true;
  } catch (error) {
    console.error('[Sync] 관심종목 서버 전송 실패:', error);
    return false;
  }
}

export async function getLocalWatchlist(): Promise<WatchlistItem[]> {
  const raw = await AsyncStorage.getItem(SYNC_WATCHLIST_KEY);
  if (!raw) return [];
  try {
    return JSON.parse(raw) as WatchlistItem[];
  } catch {
    return [];
  }
}

export async function addToWatchlist(item: WatchlistItem): Promise<void> {
  const current = await getLocalWatchlist();
  const exists = current.find(w => w.code === item.code);
  if (!exists) {
    const updated = [...current, item];
    await syncWatchlistToServer(updated);
  }
}

export async function removeFromWatchlist(code: string): Promise<void> {
  const current = await getLocalWatchlist();
  const updated = current.filter(w => w.code !== code);
  await syncWatchlistToServer(updated);
}

// ──────────────────────────────────────────────────────────────────────────────
// 알림 설정 동기화
// ──────────────────────────────────────────────────────────────────────────────
const DEFAULT_NOTIFICATIONS: NotificationSettings = {
  execution: true,
  targetReached: true,
  stopLoss: true,
  error: true,
  updatedAt: new Date().toISOString(),
};

export async function syncNotificationsFromServer(): Promise<NotificationSettings> {
  try {
    const res = await api.get<NotificationSettings>('/api/sync/notifications');
    const settings: NotificationSettings = res.data;
    await AsyncStorage.setItem(SYNC_NOTIFICATIONS_KEY, JSON.stringify(settings));
    console.log('[Sync] 알림 설정 서버→모바일 동기화 완료');
    return settings;
  } catch (error) {
    console.warn('[Sync] 알림 설정 동기화 실패, 로컬 데이터 사용:', error);
    return getLocalNotifications();
  }
}

export async function syncNotificationsToServer(settings: NotificationSettings): Promise<boolean> {
  try {
    await api.post('/api/sync/notifications', settings);
    await AsyncStorage.setItem(SYNC_NOTIFICATIONS_KEY, JSON.stringify(settings));
    console.log('[Sync] 알림 설정 모바일→서버 동기화 완료');
    return true;
  } catch (error) {
    console.error('[Sync] 알림 설정 서버 전송 실패:', error);
    return false;
  }
}

export async function getLocalNotifications(): Promise<NotificationSettings> {
  const raw = await AsyncStorage.getItem(SYNC_NOTIFICATIONS_KEY);
  if (!raw) return DEFAULT_NOTIFICATIONS;
  try {
    return JSON.parse(raw) as NotificationSettings;
  } catch {
    return DEFAULT_NOTIFICATIONS;
  }
}

export async function updateNotificationSetting(
  key: keyof Omit<NotificationSettings, 'updatedAt'>,
  value: boolean
): Promise<void> {
  const current = await getLocalNotifications();
  const updated: NotificationSettings = {
    ...current,
    [key]: value,
    updatedAt: new Date().toISOString(),
  };
  await syncNotificationsToServer(updated);
}

// ──────────────────────────────────────────────────────────────────────────────
// 전체 동기화 (앱 시작 시 호출)
// ──────────────────────────────────────────────────────────────────────────────
export async function syncAll(): Promise<SyncData> {
  console.log('[Sync] 전체 동기화 시작...');

  const [strategies, watchlist, notifications] = await Promise.all([
    syncStrategiesFromServer(),
    syncWatchlistFromServer(),
    syncNotificationsFromServer(),
  ]);

  const syncedAt = new Date().toISOString();
  await AsyncStorage.setItem(SYNC_LAST_AT_KEY, syncedAt);

  console.log('[Sync] 전체 동기화 완료:', syncedAt);

  return { strategies, watchlist, notifications, syncedAt };
}

export async function getLastSyncTime(): Promise<string | null> {
  return AsyncStorage.getItem(SYNC_LAST_AT_KEY);
}

// ──────────────────────────────────────────────────────────────────────────────
// 기본 export
// ──────────────────────────────────────────────────────────────────────────────
const syncService = {
  syncAll,
  getLastSyncTime,
  strategies: {
    fromServer: syncStrategiesFromServer,
    toServer: syncStrategiesToServer,
    getLocal: getLocalStrategies,
  },
  watchlist: {
    fromServer: syncWatchlistFromServer,
    toServer: syncWatchlistToServer,
    getLocal: getLocalWatchlist,
    add: addToWatchlist,
    remove: removeFromWatchlist,
  },
  notifications: {
    fromServer: syncNotificationsFromServer,
    toServer: syncNotificationsToServer,
    getLocal: getLocalNotifications,
    update: updateNotificationSetting,
  },
};

export default syncService;

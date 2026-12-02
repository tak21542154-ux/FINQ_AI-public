// D13 — 예약매매(전략) 목록 로컬 캐시
//
// 목적: 앱 재진입/네트워크 지연 시 마지막으로 성공한 전략 목록을 즉시 표시.
//   (네트워크 응답 도착 시 곧바로 실데이터로 교체 — 캐시는 '빠른 첫 화면'용)
//
// §178 정직: 캐시는 '이전에 실제로 서버가 준' 데이터만 저장한다.
//   가짜/랜덤 생성 없음. 캐시가 비어 있으면 정직하게 빈 상태로 시작한다.
//   캐시는 stale 임을 화면이 알 수 있도록 savedAt(저장시각)을 함께 보관한다.

import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ScheduledStrategyDto } from '../api/client';

const CACHE_KEY = 'alpha_scheduled_cache_v1';

export interface ScheduledCache {
  items: ScheduledStrategyDto[];
  savedAt: string; // ISO8601 — 캐시가 저장된 시각(신선도 판단용)
}

/** 마지막으로 성공한 전략 목록을 로컬에 저장. 실패는 조용히 무시. */
export async function saveScheduledCache(items: ScheduledStrategyDto[]): Promise<void> {
  try {
    const payload: ScheduledCache = { items, savedAt: new Date().toISOString() };
    await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(payload));
  } catch {
    // 저장 실패는 UX 에 영향 없음 — 무시
  }
}

/** 캐시된 전략 목록을 불러온다. 없거나 파싱 실패 시 null. */
export async function loadScheduledCache(): Promise<ScheduledCache | null> {
  try {
    const raw = await AsyncStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ScheduledCache;
    if (!parsed || !Array.isArray(parsed.items)) return null;
    return parsed;
  } catch {
    return null;
  }
}

/** 캐시 비우기 (로그아웃 등에서 호출 가능). */
export async function clearScheduledCache(): Promise<void> {
  try {
    await AsyncStorage.removeItem(CACHE_KEY);
  } catch {
    // 무시
  }
}

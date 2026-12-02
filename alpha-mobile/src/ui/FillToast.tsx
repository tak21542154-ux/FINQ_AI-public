// D13 — 체결 알림 토스트/배너 (전역 오버레이)
//
// GET /api/instances/fills/recent 를 폴링해 '새 체결'만 인앱 배너로 띄운다.
//   - 매수(buy)  = 빨강(Colors.profit)   ↑
//   - 매도(sell) = 파랑(Colors.loss)     ↓
//   (KRX 표준 방향색 — 절대 반전 금지)
//
// §178 정직:
//   - 서버가 실제로 체결한 진입/청산만 표시한다. 가짜/랜덤/데모 체결 없음.
//   - 폴링 실패(오프라인·미로그인)면 조용히 아무것도 띄우지 않는다(정직한 무표시).
//   - 앱 첫 진입 시 과거 체결 backlog 은 baseline 으로만 잡고 토스트하지 않는다
//     (기존 체결을 '방금 체결'처럼 위조하지 않기 위함).
//   - expo-notifications 로 띄우는 것은 '로컬' 알림뿐이며 외부 발송이 아니다.
//   - 체결이 «실계좌인지 모의인지» 를 뱃지와 알림 제목에 함께 적는다. 모르면
//     (`is_mock` 이 없거나 null) 아무 말도 하지 않는다 — 실계좌로 단정하면
//     «돈이 나갔다» 는 말이 된다(`src/lib/fillAccountTag.ts`).
//   - 수량·가격은 계좌 「전략·봇 체결」 칸과 **같은 한 벌**(`fillAmountLine`)로 적는다.
//     종전에는 `qty` 와 `price.toLocaleString()` 를 날것으로 찍어 단위도 통화도 없었다 —
//     같은 체결을 계좌 칸은 「0.0031개 @ $43,210.50」, 배너는 「0.0031 @ 43,210.5」 라
//     적었고 뒤쪽은 원화로 읽혔다. 자산군을 모르면 단위를 **지어내지 않는다**(§178).

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Animated,
  TouchableOpacity,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Colors, FontSize, FontWeight, Spacing, Radius, Elevation } from '@/constants/colors';
import api, { type RecentFill } from '../api/client';
import { useInstances } from '../store/instances';
import { resolveFillIsMock, fillAccountTag, fillNotificationTitle } from '../lib/fillAccountTag';
import { fillAssetClass } from '../lib/fillAssetClass';
import { fillAmountLine } from '../lib/fillAmountText';

const LAST_TS_KEY = 'alpha_fills_last_ts_v1';
const TOKEN_KEY = 'alpha_token';
const POLL_MS = 12_000;
const AUTO_DISMISS_MS = 5_000;

/**
 * expo-notifications 는 패키지에서 제거돼 있어 항상 null 이다(→ 로컬 알림 skip).
 * 화면 안 토스트는 그대로 뜨므로 앱을 보고 있는 고객은 체결을 놓치지 않는다.
 *
 * ★require('expo-notifications') 로 되돌리지 마라★ try/catch 가 막아 주지 못한다.
 * 번들에 없는 모듈의 require 는 Metro 가 `undefined` 로 치환해 앱을 죽인다
 * (2026-09-11 원스토어 3차 반려의 원인 — src/i18n/index.ts 주석 참조).
 */
function getNotifications(): any | null {
  return null;
}

/** 로컬 알림 1건 발송(best-effort). 외부 발송 아님. 실패는 무시. */
async function fireLocalNotification(fill: RecentFill, isMock: boolean | null) {
  try {
    const Notifications = getNotifications();
    if (!Notifications) return;
    const name = fill.symbol_name || fill.symbol;
    await Notifications.scheduleNotificationAsync({
      content: {
        // 앱을 안 보고 있으면 고객이 읽는 것은 이 한 줄뿐이다 — 실계좌/모의를 여기 적는다.
        title: fillNotificationTitle(fill.side, isMock),
        body: `${name} ${fillAmountLine(fill.qty, fill.price, fillAssetClass(fill.asset_class, fill.symbol))}`,
        data: { fill_id: fill.fill_id, symbol: fill.symbol },
      },
      trigger: null, // 즉시(로컬)
    });
  } catch {
    // 권한 거부/미지원 — 인앱 배너로 충분하므로 무시
  }
}

export default function FillToast() {
  const { instances } = useInstances();
  const [current, setCurrent] = useState<RecentFill | null>(null);
  /** 배너에 그릴 판정 — 알림과 «같은 값» 을 쓰려고 띄울 때 한 번 정해 둔다. */
  const [currentIsMock, setCurrentIsMock] = useState<boolean | null>(null);
  const [extraCount, setExtraCount] = useState(0); // 동시 다발 체결 시 "+N건"
  const translateY = useRef(new Animated.Value(-120)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  const lastTsRef = useRef<string | null>(null);
  const baselineDoneRef = useRef(false);
  const mountedRef = useRef(true);
  const dismissTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /**
   * 계좌 목록은 ref 로 읽는다 — `poll` 의 deps 에 넣으면 sync 가 들어올 때마다
   * 폴링 인터벌이 처음부터 다시 걸려 12초가 영영 안 찬다.
   */
  const instancesRef = useRef(instances);
  useEffect(() => { instancesRef.current = instances; }, [instances]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (dismissTimer.current) clearTimeout(dismissTimer.current);
    };
  }, []);

  const hide = useCallback(() => {
    if (dismissTimer.current) { clearTimeout(dismissTimer.current); dismissTimer.current = null; }
    Animated.parallel([
      Animated.timing(translateY, { toValue: -120, duration: 220, useNativeDriver: true }),
      Animated.timing(opacity, { toValue: 0, duration: 220, useNativeDriver: true }),
    ]).start(() => {
      if (mountedRef.current) { setCurrent(null); setCurrentIsMock(null); setExtraCount(0); }
    });
  }, [translateY, opacity]);

  const show = useCallback((fill: RecentFill, others: number, isMock: boolean | null) => {
    setCurrent(fill);
    setCurrentIsMock(isMock);
    setExtraCount(others);
    translateY.setValue(-120);
    opacity.setValue(0);
    Animated.parallel([
      Animated.spring(translateY, { toValue: 0, useNativeDriver: true, friction: 8, tension: 60 }),
      Animated.timing(opacity, { toValue: 1, duration: 220, useNativeDriver: true }),
    ]).start();
    if (dismissTimer.current) clearTimeout(dismissTimer.current);
    dismissTimer.current = setTimeout(() => { if (mountedRef.current) hide(); }, AUTO_DISMISS_MS);
  }, [translateY, opacity, hide]);

  const poll = useCallback(async () => {
    // 미로그인 시 폴링 skip (토큰 없으면 요청 자체를 하지 않는다)
    let token: string | null = null;
    try { token = await AsyncStorage.getItem(TOKEN_KEY); } catch {}
    if (!token) return;

    try {
      const since = lastTsRef.current ?? undefined;
      const { data } = await api.getRecentFills(since, 50);
      const fills = data.fills ?? [];

      // 첫 폴링: 과거 backlog 는 baseline 으로만 잡고 토스트하지 않는다.
      if (!baselineDoneRef.current) {
        baselineDoneRef.current = true;
        const maxTs = fills.length ? fills[fills.length - 1].ts : data.server_time;
        if (maxTs) {
          lastTsRef.current = maxTs;
          AsyncStorage.setItem(LAST_TS_KEY, maxTs).catch(() => {});
        }
        return;
      }

      if (!fills.length) return;

      // since 이후 신규 체결 — 가장 최근 것을 배너로, 나머지는 카운트로.
      const newest = fills[fills.length - 1];
      const rows = instancesRef.current;
      show(newest, fills.length - 1, resolveFillIsMock(newest.is_mock, newest.instance_id, rows));
      // 신규 각각 로컬 알림 (best-effort)
      for (const f of fills) fireLocalNotification(f, resolveFillIsMock(f.is_mock, f.instance_id, rows));

      lastTsRef.current = newest.ts;
      AsyncStorage.setItem(LAST_TS_KEY, newest.ts).catch(() => {});
    } catch {
      // 오프라인/서버오류 — 정직하게 아무것도 표시하지 않음
    }
  }, [show]);

  useEffect(() => {
    let intervalId: ReturnType<typeof setInterval> | null = null;
    (async () => {
      // 이전 세션의 last ts 복원 → 재시작해도 이미 본 체결은 다시 안 뜬다.
      try {
        const saved = await AsyncStorage.getItem(LAST_TS_KEY);
        if (saved) { lastTsRef.current = saved; baselineDoneRef.current = true; }
      } catch {}
      if (!mountedRef.current) return;
      await poll();
      intervalId = setInterval(poll, POLL_MS);
    })();
    return () => { if (intervalId) clearInterval(intervalId); };
  }, [poll]);

  if (!current) return null;

  const isBuy = current.side === 'buy';
  const dirColor = isBuy ? Colors.profit : Colors.loss;
  const dirLabel = isBuy ? '매수' : '매도';
  const dirIcon = isBuy ? 'arrow-up' : 'arrow-down';
  const name = current.symbol_name || current.symbol;
  const acct = fillAccountTag(currentIsMock);

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[styles.wrap, { transform: [{ translateY }], opacity }]}
    >
      <TouchableOpacity
        activeOpacity={0.9}
        onPress={hide}
        style={[styles.card, { borderLeftColor: dirColor }, Elevation.md]}
        accessibilityRole="button"
        accessibilityLabel="알림 닫기"
      >
        <View style={[styles.iconBox, { backgroundColor: dirColor + '22' }]}>
          <Ionicons name={dirIcon as any} size={18} color={dirColor} />
        </View>
        <View style={{ flex: 1 }}>
          <View style={styles.topRow}>
            <Text style={[styles.dir, { color: dirColor }]}>{dirLabel} 체결</Text>
            {extraCount > 0 && (
              <View style={styles.countPill}>
                <Text style={styles.countText}>+{extraCount}건</Text>
              </View>
            )}
          </View>
          <Text style={styles.body} numberOfLines={1}>
            {name} · {fillAmountLine(current.qty, current.price, fillAssetClass(current.asset_class, current.symbol))}
          </Text>
          {(!!current.instance_name || !!acct.label) && (
            <View style={styles.metaRow}>
              {!!acct.label && (
                <Text
                  style={[styles.acctTag, acct.live && styles.acctTagLive]}
                  accessibilityLabel={acct.note ?? undefined}
                >
                  {acct.label}
                </Text>
              )}
              {!!current.instance_name && (
                <Text style={[styles.meta, { flex: 1 }]} numberOfLines={1}>{current.instance_name}</Text>
              )}
            </View>
          )}
        </View>
        <Ionicons name="close" size={16} color={Colors.textMuted} />
      </TouchableOpacity>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? 54 : 16,
    left: Spacing.lg,
    right: Spacing.lg,
    zIndex: 9999,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.lg,
    backgroundColor: Colors.surfaceElevated,
    borderRadius: Radius.md,
    borderLeftWidth: 3,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.lg,
  },
  iconBox: {
    width: 34, height: 34, borderRadius: 17,
    alignItems: 'center', justifyContent: 'center',
  },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  dir: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
  countPill: {
    backgroundColor: Colors.inputBg,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: Radius.pill,
  },
  countText: { color: Colors.textSecondary, fontSize: FontSize.xxs, fontWeight: FontWeight.bold },
  body: { color: Colors.textPrimary, fontSize: FontSize.sm, marginTop: 2, fontWeight: FontWeight.medium },
  meta: { color: Colors.textMuted, fontSize: FontSize.xxs, marginTop: 1 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginTop: 1 },
  // 계좌 화면(`app/(tabs)/account.tsx` 의 `originTag`)과 같은 상자·같은 색을 쓴다.
  // ★방향색(빨강=매수·파랑=매도)을 쓰지 않는다★ 이 뱃지는 방향이 아니라 출처다.
  acctTag: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: Radius.sm,
    fontSize: FontSize.xxs,
    fontWeight: FontWeight.bold,
    color: Colors.textSecondary,
    backgroundColor: Colors.surfaceSunken,
    overflow: 'hidden',
  },
  acctTagLive: { color: Colors.warning, backgroundColor: 'rgba(255,214,10,0.14)' },
});

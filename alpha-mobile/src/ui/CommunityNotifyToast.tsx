// 커뮤니티 개인 알림 배너 — WS community_notify (내 글에 새 댓글)
//
// FillToast(D13) 와 동일한 전역 오버레이 패턴. 탭하면 해당 글 상세로 이동.
//
// §178 정직:
//   - 서버가 실제 발송한 community_notify 만 표시한다. 가짜/데모 알림 없음.
//   - WS 미연결/미로그인이면 조용히 아무것도 띄우지 않는다(정직한 무표시).
//   - 푸시(FCM) 아님 — 앱이 포그라운드일 때의 인앱 배너뿐이다.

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
import { router } from 'expo-router';
import { Colors, FontSize, FontWeight, Spacing, Radius, Elevation } from '@/constants/colors';
import { useCommunityRealtime, type CommunityNotify } from '../hooks/useCommunityRealtime';

const AUTO_DISMISS_MS = 5_000;

export default function CommunityNotifyToast() {
  const [current, setCurrent] = useState<CommunityNotify | null>(null);
  const translateY = useRef(new Animated.Value(-120)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const mountedRef = useRef(true);
  const dismissTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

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
      if (mountedRef.current) setCurrent(null);
    });
  }, [translateY, opacity]);

  const show = useCallback((notify: CommunityNotify) => {
    setCurrent(notify);
    translateY.setValue(-120);
    opacity.setValue(0);
    Animated.parallel([
      Animated.spring(translateY, { toValue: 0, useNativeDriver: true, friction: 8, tension: 60 }),
      Animated.timing(opacity, { toValue: 1, duration: 220, useNativeDriver: true }),
    ]).start();
    if (dismissTimer.current) clearTimeout(dismissTimer.current);
    dismissTimer.current = setTimeout(() => { if (mountedRef.current) hide(); }, AUTO_DISMISS_MS);
  }, [translateY, opacity, hide]);

  useCommunityRealtime({ onNotify: show });

  const onPress = useCallback(() => {
    const notify = current;
    hide();
    if (notify) router.push(`/community-detail?id=${notify.post_id}` as any);
  }, [current, hide]);

  if (!current) return null;

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[styles.wrap, { transform: [{ translateY }], opacity }]}
    >
      <TouchableOpacity
        activeOpacity={0.9}
        onPress={onPress}
        style={[styles.card, Elevation.md]}
        accessibilityRole="button"
        accessibilityLabel="새 댓글 알림, 눌러서 이동"
      >
        <View style={styles.iconBox}>
          <Ionicons name="chatbubble-ellipses" size={18} color={Colors.info} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>내 글에 새 댓글</Text>
          <Text style={styles.body} numberOfLines={1}>{current.preview}</Text>
        </View>
        <Ionicons
          name="close"
          size={16}
          color={Colors.textMuted}
          onPress={hide}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="알림 닫기"
        />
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
    borderLeftColor: Colors.info,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.lg,
  },
  iconBox: {
    width: 34, height: 34, borderRadius: 17,
    backgroundColor: Colors.info + '22',
    alignItems: 'center', justifyContent: 'center',
  },
  title: { color: Colors.info, fontSize: FontSize.md, fontWeight: FontWeight.bold },
  body: { color: Colors.textPrimary, fontSize: FontSize.sm, marginTop: 2, fontWeight: FontWeight.medium },
});

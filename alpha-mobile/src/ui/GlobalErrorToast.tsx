// 화면 밖으로 샌 오류를 고객에게 **보여 주는** 자리 (2026-09-10, 조각 ⓑ-1)
//
// 무엇을 말할지는 `src/lib/globalErrorNotice.ts`(순수), 듣기는
// `src/lib/installGlobalErrorNotice.ts` 가 한다. 이 파일은 그리기만 한다.
//
// ★왜 배너인가★ 에러 경계 화면(`AppErrorBoundary`)처럼 화면을 통째로 덮으면 안 된다 —
// 여기 걸리는 것은 「앱이 죽었다」가 아니라 「하던 일 하나가 실패했다」다. 매매 화면을
// 가리면 고객이 포지션을 못 본다. 그래서 아래쪽에 한 겹만 얹는다(탭바 위).
// 위쪽은 커뮤니티 알림 배너(`CommunityNotifyToast`)가 쓰고 있어 겹치지 않게 갈랐다.
//
// ★§178★ 「접수되었습니다」라고 하지 않는다 — 보내는 코드가 없다. 문구는 전부
// 순수 모듈이 정한 것을 그대로 그린다(이 파일이 말을 지어내지 않는다).

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, Animated, TouchableOpacity, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, FontSize, FontWeight, Spacing, Radius, Elevation } from '@/constants/colors';
import { installGlobalErrorNotice } from '../lib/installGlobalErrorNotice';
import { recentErrors } from '../lib/recentErrors';

/** 두 줄을 읽을 시간을 준다 — 커뮤니티 배너(5초)보다 길다. */
const AUTO_DISMISS_MS = 9_000;

type Notice = { text: string; warning: string };

export default function GlobalErrorToast() {
  const [current, setCurrent] = useState<Notice | null>(null);
  const translateY = useRef(new Animated.Value(120)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const mountedRef = useRef(true);
  const dismissTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const hide = useCallback(() => {
    if (dismissTimer.current) {
      clearTimeout(dismissTimer.current);
      dismissTimer.current = null;
    }
    Animated.parallel([
      Animated.timing(translateY, { toValue: 120, duration: 220, useNativeDriver: true }),
      Animated.timing(opacity, { toValue: 0, duration: 220, useNativeDriver: true }),
    ]).start(() => {
      if (mountedRef.current) setCurrent(null);
    });
  }, [translateY, opacity]);

  const show = useCallback(
    (text: string, warning: string) => {
      if (!mountedRef.current) return;
      setCurrent({ text, warning });
      translateY.setValue(120);
      opacity.setValue(0);
      Animated.parallel([
        Animated.spring(translateY, { toValue: 0, useNativeDriver: true, friction: 8, tension: 60 }),
        Animated.timing(opacity, { toValue: 1, duration: 220, useNativeDriver: true }),
      ]).start();
      if (dismissTimer.current) clearTimeout(dismissTimer.current);
      dismissTimer.current = setTimeout(() => {
        if (mountedRef.current) hide();
      }, AUTO_DISMISS_MS);
    },
    [translateY, opacity, hide],
  );

  useEffect(() => {
    mountedRef.current = true;
    // ★담아 둔 오류를 앱을 켤 때 미리 읽어 둔다★ 폰의 저장소는 비동기라, 게시판
    //   글쓰기에서 그제서야 읽으면 기다리는 동안 목록이 비어 보인다. 읽어 오는
    //   사이에 새 오류가 나도 합쳐지므로(`createRecentErrorLog` 의 merge) 지금
    //   읽어도 안전하다. 실패해도 이 배너는 하던 일을 그대로 한다.
    void recentErrors.hydrate();
    const off = installGlobalErrorNotice({ notify: show });
    return () => {
      mountedRef.current = false;
      if (dismissTimer.current) clearTimeout(dismissTimer.current);
      off();
    };
  }, [show]);

  if (!current) return null;

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[styles.wrap, { transform: [{ translateY }], opacity }]}
    >
      <View style={[styles.card, Elevation.md]}>
        <View style={styles.iconBox}>
          <Ionicons name="alert-circle" size={18} color={Colors.error} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{current.text}</Text>
          <Text style={styles.body}>{current.warning}</Text>
        </View>
        <TouchableOpacity
          onPress={hide}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="오류 알림 닫기"
        >
          <Ionicons name="close" size={16} color={Colors.textMuted} />
        </TouchableOpacity>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    // 탭바 위. 아래쪽을 쓰는 이유는 머리말 참조(위는 커뮤니티 배너가 쓴다).
    bottom: Platform.OS === 'ios' ? 96 : 84,
    left: Spacing.lg,
    right: Spacing.lg,
    zIndex: 9999,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.lg,
    backgroundColor: Colors.surfaceElevated,
    borderRadius: Radius.md,
    borderLeftWidth: 3,
    borderLeftColor: Colors.error,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.lg,
  },
  iconBox: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: Colors.errorBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { color: Colors.textPrimary, fontSize: FontSize.md, fontWeight: FontWeight.bold },
  body: { color: Colors.textMuted, fontSize: FontSize.sm, marginTop: 2 },
});

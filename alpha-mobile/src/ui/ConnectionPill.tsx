// 백엔드 연결 상태 Pill — 알파시스템 디자인 시스템
//   연결됨: 녹색 dot + "연결됨"
//   끊김:   회색 dot + "연결 끊김"
//   연결됨 상태에서 부드러운 펄스 애니메이션(라이브 느낌).
//
// 기능 불변: 연결 상태(boolean)는 호출부에서 props 로 주입. 이 컴포넌트는 표시만.
// 토큰만 사용.

import React, { useEffect, useRef } from 'react';
import { View, Text, Animated, StyleSheet, type ViewStyle, type StyleProp } from 'react-native';
import { Colors, FontSize, FontWeight, Spacing, Radius } from '@/constants/colors';

interface ConnectionPillProps {
  connected: boolean;
  /** 연결됨/끊김 커스텀 라벨 */
  labelConnected?: string;
  labelDisconnected?: string;
  /** 배경 pill 표시 여부 (기본 true). false 면 dot+텍스트만 */
  filled?: boolean;
  style?: StyleProp<ViewStyle>;
}

export default function ConnectionPill({
  connected,
  labelConnected = '연결됨',
  labelDisconnected = '연결 끊김',
  filled = true,
  style,
}: ConnectionPillProps) {
  const pulse = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!connected) {
      pulse.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 0.35, duration: 800, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 800, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [connected, pulse]);

  const dotColor = connected ? Colors.success : Colors.textMuted;
  const label = connected ? labelConnected : labelDisconnected;

  return (
    <View
      style={[
        styles.base,
        filled && styles.filled,
        filled && {
          backgroundColor: connected ? Colors.successBg : Colors.neutralBg,
          borderColor: connected ? Colors.successBorder : Colors.neutralBorder,
        },
        style,
      ]}
      accessibilityLabel={connected ? '서버 연결됨' : '서버 연결 끊김'}
    >
      <View style={styles.dotWrap}>
        {connected && (
          <Animated.View
            style={[styles.halo, { backgroundColor: dotColor, opacity: pulse }]}
          />
        )}
        <View style={[styles.dot, { backgroundColor: dotColor }]} />
      </View>
      <Text
        style={[styles.text, { color: connected ? Colors.success : Colors.textMuted }]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
  },
  filled: {
    paddingHorizontal: Spacing.lg,
    paddingVertical: 4,
    borderRadius: Radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  dotWrap: {
    width: 8,
    height: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: Spacing.sm,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  halo: {
    position: 'absolute',
    width: 14,
    height: 14,
    borderRadius: 7,
  },
  text: {
    fontSize: FontSize.xs,
    fontWeight: FontWeight.semibold,
  },
});

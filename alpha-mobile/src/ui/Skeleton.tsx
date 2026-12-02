// 로딩 스켈레톤 — 알파시스템 디자인 시스템
//   부드럽게 명암이 오가는 플레이스홀더 바.
//   목록/카드/텍스트 로딩 시 레이아웃 유지용.
//
// 사용 예:
//   <Skeleton width="100%" height={16} />
//   <Skeleton width={120} height={12} radius={Radius.sm} />
//   <SkeletonGroup lines={3} />   // 텍스트 여러 줄 프리셋
//
// 토큰만 사용.

import React, { useEffect, useRef } from 'react';
import {
  Animated,
  View,
  StyleSheet,
  type DimensionValue,
  type ViewStyle,
  type StyleProp,
} from 'react-native';
import { Colors, Spacing, Radius } from '@/constants/colors';

interface SkeletonProps {
  width?: DimensionValue;
  height?: number;
  radius?: number;
  style?: StyleProp<ViewStyle>;
}

export default function Skeleton({
  width = '100%',
  height = 14,
  radius = Radius.sm,
  style,
}: SkeletonProps) {
  const shimmer = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(shimmer, { toValue: 1, duration: 850, useNativeDriver: false }),
        Animated.timing(shimmer, { toValue: 0, duration: 850, useNativeDriver: false }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [shimmer]);

  const backgroundColor = shimmer.interpolate({
    inputRange: [0, 1],
    outputRange: [Colors.skeletonBase, Colors.skeletonHighlight],
  });

  return (
    <Animated.View
      style={[{ width, height, borderRadius: radius, backgroundColor }, style]}
    />
  );
}

// 텍스트 여러 줄 스켈레톤 프리셋 (마지막 줄은 짧게)
interface SkeletonGroupProps {
  lines?: number;
  lineHeight?: number;
  gap?: number;
  style?: StyleProp<ViewStyle>;
}

export function SkeletonGroup({
  lines = 3,
  lineHeight = 12,
  gap = Spacing.base,
  style,
}: SkeletonGroupProps) {
  return (
    <View style={style}>
      {Array.from({ length: lines }).map((_, i) => (
        <Skeleton
          key={i}
          width={i === lines - 1 ? '60%' : '100%'}
          height={lineHeight}
          style={i > 0 ? { marginTop: gap } : undefined}
        />
      ))}
    </View>
  );
}

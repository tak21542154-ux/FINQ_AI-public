// 프리미엄 표면 카드 — 알파시스템 디자인 시스템
//   라운드 코너 + 미세 보더 + elevation 그림자
//   variant:
//     'default'  — 기본 카드 (surface 배경, 얇은 보더)
//     'elevated' — 떠 있는 카드 (밝은 표면 + md 그림자)
//     'outline'  — 배경 없는 아웃라인 (경량 컨테이너)
//
// 토큰만 사용 (Colors / Spacing / Radius / Elevation).

import React from 'react';
import { View, StyleSheet, type ViewStyle, type StyleProp } from 'react-native';
import { Colors, Spacing, Radius, Elevation } from '@/constants/colors';

export type CardVariant = 'default' | 'elevated' | 'outline';

interface CardProps {
  children: React.ReactNode;
  variant?: CardVariant;
  /** 내부 패딩 프리셋 (기본 lg). false 로 패딩 제거 */
  padding?: keyof typeof Spacing | false;
  style?: StyleProp<ViewStyle>;
}

export default function Card({
  children,
  variant = 'default',
  padding = 'xl',
  style,
}: CardProps) {
  const paddingStyle: ViewStyle =
    padding === false ? {} : { padding: Spacing[padding] };

  return (
    <View
      style={[
        styles.base,
        variantStyles[variant],
        variant === 'elevated' && Elevation.md,
        variant === 'default' && Elevation.sm,
        paddingStyle,
        style,
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: Radius.lg,
    overflow: 'hidden',
  },
});

const variantStyles: Record<CardVariant, ViewStyle> = {
  default: {
    backgroundColor: Colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
  },
  elevated: {
    backgroundColor: Colors.surfaceElevated,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
  },
  outline: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: Colors.border,
  },
};

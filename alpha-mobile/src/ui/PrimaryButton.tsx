// 프리미엄 액션 버튼 — 알파시스템 디자인 시스템
//   variant:
//     'primary' — 브랜드 빨강 (매수 / 주 CTA)
//     'sell'    — 파랑 (매도 / 한국식)
//     'ghost'   — 투명 배경 + 보더 (보조 액션)
//   상태: pressed(딤) / disabled(감쇠) / loading(스피너 + 비활성)
//   size: md | lg
//
// 기능 불변: onPress/disabled 등 로직은 호출부 그대로. 스타일만 프리미엄.
// 토큰만 사용.

import React from 'react';
import {
  Pressable,
  Text,
  ActivityIndicator,
  StyleSheet,
  View,
  type ViewStyle,
  type StyleProp,
} from 'react-native';
import { Colors, FontSize, FontWeight, Spacing, Radius, Elevation } from '@/constants/colors';

export type ButtonVariant = 'primary' | 'sell' | 'ghost';
export type ButtonSize = 'md' | 'lg';

interface PrimaryButtonProps {
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  disabled?: boolean;
  loading?: boolean;
  /** 폭을 부모에 꽉 채움 (기본 true) */
  fullWidth?: boolean;
  /** 좌측 아이콘 등 커스텀 노드 */
  leading?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

interface VariantSpec {
  bg: string;
  fg: string;
  border?: string;
  pressBg: string;
  glow?: boolean;
}

const VARIANTS: Record<ButtonVariant, VariantSpec> = {
  primary: { bg: Colors.primary,   fg: Colors.textPrimary, pressBg: Colors.primaryDark, glow: true },
  sell:    { bg: Colors.buttonSell, fg: Colors.textPrimary, pressBg: '#1f6fd6', glow: false },
  ghost:   { bg: 'transparent', fg: Colors.textPrimary, border: Colors.border, pressBg: Colors.pressOverlay, glow: false },
};

export default function PrimaryButton({
  label,
  onPress,
  variant = 'primary',
  size = 'lg',
  disabled = false,
  loading = false,
  fullWidth = true,
  leading,
  style,
}: PrimaryButtonProps) {
  const spec = VARIANTS[variant];
  const isLg = size === 'lg';
  const inert = disabled || loading;

  return (
    <Pressable
      onPress={onPress}
      disabled={inert}
      accessibilityRole="button"
      accessibilityState={{ disabled: inert, busy: loading }}
      style={({ pressed }) => [
        styles.base,
        isLg ? styles.lg : styles.md,
        {
          backgroundColor: pressed && !inert ? spec.pressBg : spec.bg,
          borderColor: spec.border ?? 'transparent',
          borderWidth: spec.border ? 1 : 0,
        },
        fullWidth && styles.fullWidth,
        spec.glow && !inert && !pressed && Elevation.brand,
        inert && styles.disabled,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={spec.fg} />
      ) : (
        <View style={styles.content}>
          {leading ? <View style={styles.leading}>{leading}</View> : null}
          <Text
            style={[styles.label, isLg ? styles.labelLg : styles.labelMd, { color: spec.fg }]}
            numberOfLines={1}
          >
            {label}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.md,
  },
  md: {
    paddingVertical: Spacing.base,
    paddingHorizontal: Spacing.xl,
    minHeight: 40,
  },
  lg: {
    paddingVertical: Spacing.lg,
    paddingHorizontal: Spacing.xxl,
    minHeight: 50,
  },
  fullWidth: {
    alignSelf: 'stretch',
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  leading: {
    marginRight: Spacing.md,
  },
  label: {
    fontWeight: FontWeight.bold,
    letterSpacing: 0.2,
  },
  labelMd: {
    fontSize: FontSize.md,
  },
  labelLg: {
    fontSize: FontSize.lg,
  },
  disabled: {
    opacity: 0.45,
  },
});

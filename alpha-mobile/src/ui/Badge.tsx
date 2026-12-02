// 상태 Pill 배지 — 알파시스템 디자인 시스템
//   tone 별 색: success(녹) / warn(노랑) / loss(파랑) / info(파랑) / neutral(회색)
//   + brand(빨강) — 알파 액센트 강조용
//   size: sm | md
//   dot 옵션으로 앞에 상태 점 표시
//
// 사용 예:
//   <Badge tone="success" label="체결" />
//   <Badge tone="loss" label="-1.2%" dot />
//   <Badge tone="warn" label="대기" size="sm" />
//
// 토큰만 사용.

import React from 'react';
import { View, Text, StyleSheet, type ViewStyle, type StyleProp } from 'react-native';
import { Colors, FontSize, FontWeight, Spacing, Radius } from '@/constants/colors';

export type BadgeTone = 'success' | 'warn' | 'loss' | 'info' | 'neutral' | 'brand';
export type BadgeSize = 'sm' | 'md';

interface BadgeProps {
  label: string;
  tone?: BadgeTone;
  size?: BadgeSize;
  /** 좌측 상태 점 표시 */
  dot?: boolean;
  style?: StyleProp<ViewStyle>;
}

interface ToneSpec {
  fg: string;
  bg: string;
  border: string;
}

const TONES: Record<BadgeTone, ToneSpec> = {
  success: { fg: Colors.success, bg: Colors.successBg, border: Colors.successBorder },
  warn:    { fg: Colors.warning, bg: Colors.warningBg, border: Colors.warningBorder },
  loss:    { fg: Colors.loss,    bg: Colors.lossBg,    border: Colors.infoBorder },
  info:    { fg: Colors.info,    bg: Colors.infoBg,    border: Colors.infoBorder },
  neutral: { fg: Colors.neutral, bg: Colors.neutralBg, border: Colors.neutralBorder },
  brand:   { fg: Colors.primary, bg: Colors.errorBg,   border: Colors.errorBorder },
};

export default function Badge({
  label,
  tone = 'neutral',
  size = 'md',
  dot = false,
  style,
}: BadgeProps) {
  const spec = TONES[tone];
  const isSm = size === 'sm';

  return (
    <View
      style={[
        styles.base,
        isSm ? styles.sm : styles.md,
        { backgroundColor: spec.bg, borderColor: spec.border },
        style,
      ]}
    >
      {dot && <View style={[styles.dot, { backgroundColor: spec.fg }]} />}
      <Text
        style={[styles.text, isSm ? styles.textSm : styles.textMd, { color: spec.fg }]}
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
    borderRadius: Radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  sm: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 2,
  },
  md: {
    paddingHorizontal: Spacing.lg,
    paddingVertical: 4,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: Spacing.sm,
  },
  text: {
    fontWeight: FontWeight.semibold,
  },
  textSm: {
    fontSize: FontSize.xxs,
  },
  textMd: {
    fontSize: FontSize.xs,
  },
});

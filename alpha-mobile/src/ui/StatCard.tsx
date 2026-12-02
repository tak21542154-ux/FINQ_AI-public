// KPI 통계 카드 — 알파시스템 디자인 시스템
//   라벨 + 큰 값 + 증감(%) 표시
//   한국식 색: 상승/수익 = 빨강(profit), 하락/손실 = 파랑(loss), 보합 = neutral
//
// 사용 예:
//   <StatCard label="총 자산" value="12,340,000" unit="원" delta={2.4} />
//   <StatCard label="당일 손익" value="-52,000" unit="원" delta={-1.1} deltaLabel="-52,000" />
//
// 토큰만 사용.

import React from 'react';
import { View, Text, StyleSheet, type ViewStyle, type StyleProp } from 'react-native';
import { Colors, FontSize, FontWeight, Spacing, Radius, Elevation } from '@/constants/colors';

interface StatCardProps {
  label: string;
  value: string | number;
  /** 값 우측 단위 (예: "원", "%") */
  unit?: string;
  /**
   * 증감 값 — 양수면 상승(빨강), 음수면 하락(파랑), 0/undefined 면 보합/미표시.
   * delta 의 부호로 색과 화살표를 자동 결정한다.
   */
  delta?: number;
  /** delta 대신 표시할 커스텀 텍스트 (예: "+2.4%", "▲ 1,200"). 없으면 delta 로 자동 생성 */
  deltaLabel?: string;
  /** 좌측 강조 바 표시 (기본 false) */
  accent?: boolean;
  style?: StyleProp<ViewStyle>;
}

function deltaColor(delta?: number): string {
  if (delta === undefined || delta === 0) return Colors.neutral;
  return delta > 0 ? Colors.profit : Colors.loss;
}

function defaultDeltaLabel(delta?: number): string | null {
  if (delta === undefined) return null;
  if (delta === 0) return '0.00%';
  const arrow = delta > 0 ? '▲' : '▼';
  return `${arrow} ${Math.abs(delta).toFixed(2)}%`;
}

export default function StatCard({
  label,
  value,
  unit,
  delta,
  deltaLabel,
  accent = false,
  style,
}: StatCardProps) {
  const color = deltaColor(delta);
  const label2 = deltaLabel ?? defaultDeltaLabel(delta);

  return (
    <View style={[styles.card, Elevation.sm, style]}>
      {accent && <View style={styles.accentBar} />}
      <Text style={styles.label} numberOfLines={1}>
        {label}
      </Text>
      <View style={styles.valueRow}>
        <Text style={styles.value} numberOfLines={1} adjustsFontSizeToFit>
          {value}
        </Text>
        {unit ? <Text style={styles.unit}>{unit}</Text> : null}
      </View>
      {label2 !== null && (
        <View style={[styles.deltaPill, { backgroundColor: pillBg(delta) }]}>
          <Text style={[styles.deltaText, { color }]} numberOfLines={1}>
            {label2}
          </Text>
        </View>
      )}
    </View>
  );
}

function pillBg(delta?: number): string {
  if (delta === undefined || delta === 0) return Colors.neutralBg;
  return delta > 0 ? Colors.profitBg : Colors.lossBg;
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    minWidth: 120,
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    paddingVertical: Spacing.xl,
    paddingHorizontal: Spacing.xl,
    overflow: 'hidden',
  },
  accentBar: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 3,
    backgroundColor: Colors.primary,
  },
  label: {
    color: Colors.textMuted,
    fontSize: FontSize.sm,
    fontWeight: FontWeight.medium,
    marginBottom: Spacing.sm,
  },
  valueRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
  },
  value: {
    color: Colors.textPrimary,
    fontSize: FontSize.xxl,
    fontWeight: FontWeight.bold,
    letterSpacing: -0.3,
  },
  unit: {
    color: Colors.textSecondary,
    fontSize: FontSize.sm,
    fontWeight: FontWeight.medium,
    marginLeft: Spacing.xs,
    marginBottom: 3,
  },
  deltaPill: {
    alignSelf: 'flex-start',
    marginTop: Spacing.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: 3,
    borderRadius: Radius.sm,
  },
  deltaText: {
    fontSize: FontSize.xs,
    fontWeight: FontWeight.semibold,
  },
});

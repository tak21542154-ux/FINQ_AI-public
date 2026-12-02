// 월별 손익 막대 차트 (계좌 → 수익현황)
// SVG 직접 구현, 12개월 막대 + 평균선 + 값 라벨

import React from 'react';
import { View, Text, StyleSheet, Dimensions } from 'react-native';
import Svg, { Line, Rect, Text as SvgText } from 'react-native-svg';
import { Colors, FontSize, FontWeight, Spacing } from '@/constants/colors';

export interface MonthlyPnl {
  month: string;   // '2026-04'
  pnl: number;
  rate: number;
}

interface Props {
  data: MonthlyPnl[];
  height?: number;
}

export default function MonthlyPnlChart({ data, height = 240 }: Props) {
  const W = Dimensions.get('window').width - 32;
  const H = height;
  const padding = { top: 24, right: 12, bottom: 28, left: 12 };
  const chartW = W - padding.left - padding.right;
  const chartH = H - padding.top - padding.bottom;

  if (!data || data.length === 0) {
    return (
      <View style={{ width: W, height: H, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: Colors.textMuted }}>데이터가 없습니다.</Text>
      </View>
    );
  }

  // 0 기준선 + 양/음 범위
  const allValues = data.map((d) => d.pnl);
  const maxAbs = Math.max(...allValues.map(Math.abs), 1);
  const yZero = padding.top + chartH / 2;

  const barWidth = (chartW / data.length) * 0.6;
  const barSpace = chartW / data.length;

  return (
    <View style={{ alignItems: 'center' }}>
      <Svg width={W} height={H}>
        {/* 0 기준선 */}
        <Line x1={padding.left} y1={yZero} x2={padding.left + chartW} y2={yZero} stroke={Colors.borderDark} strokeWidth={1} />

        {/* 막대 + 값 라벨 + 월 라벨 */}
        {data.map((d, i) => {
          const xCenter = padding.left + barSpace * i + barSpace / 2;
          const x = xCenter - barWidth / 2;
          const barH = (Math.abs(d.pnl) / maxAbs) * (chartH / 2 - 4);
          const isPositive = d.pnl >= 0;
          const y = isPositive ? yZero - barH : yZero;
          const color = isPositive ? Colors.profit : Colors.loss;

          return (
            <React.Fragment key={d.month}>
              <Rect x={x} y={y} width={barWidth} height={Math.max(2, barH)} fill={color} opacity={0.85} />
              {/* 값 라벨 (막대 끝) */}
              <SvgText
                x={xCenter}
                y={isPositive ? y - 4 : y + barH + 11}
                fill={color}
                fontSize={9}
                textAnchor="middle"
                fontWeight="600"
              >
                {Math.abs(d.pnl) >= 10000
                  ? `${isPositive ? '+' : '-'}${Math.round(Math.abs(d.pnl) / 10000)}만`
                  : `${isPositive ? '+' : '-'}${Math.abs(d.pnl).toLocaleString()}`}
              </SvgText>
              {/* 월 라벨 */}
              <SvgText
                x={xCenter}
                y={H - 8}
                fill={Colors.textMuted}
                fontSize={9}
                textAnchor="middle"
              >
                {d.month.split('-')[1]}월
              </SvgText>
            </React.Fragment>
          );
        })}
      </Svg>

      {/* 요약 */}
      <View style={styles.summary}>
        <SummaryItem
          label="평균 월손익"
          value={`${data.reduce((s, d) => s + d.pnl, 0) / data.length >= 0 ? '+' : ''}${Math.round(
            data.reduce((s, d) => s + d.pnl, 0) / data.length,
          ).toLocaleString()}`}
          color={data.reduce((s, d) => s + d.pnl, 0) >= 0 ? Colors.profit : Colors.loss}
        />
        <SummaryItem
          label="총 거래 월수"
          value={`${data.length}개월`}
        />
        <SummaryItem
          label="수익 월수"
          value={`${data.filter((d) => d.pnl > 0).length}개월`}
          color={Colors.profit}
        />
      </View>
    </View>
  );
}

function SummaryItem({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <View style={styles.summaryItem}>
      <Text style={styles.summaryLabel}>{label}</Text>
      <Text style={[styles.summaryValue, color ? { color } : null]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  summary: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    width: '100%',
    paddingHorizontal: Spacing.lg,
    marginTop: Spacing.md,
  },
  summaryItem: { alignItems: 'center' },
  summaryLabel: { fontSize: FontSize.xs, color: Colors.textMuted },
  summaryValue: { fontSize: FontSize.md, fontWeight: FontWeight.bold, color: Colors.textPrimary, marginTop: 4 },
});

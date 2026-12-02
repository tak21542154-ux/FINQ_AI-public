// SVG 막대 차트 — 일별 P&L 등 시계열 +/- 막대 표시용

import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Svg, { Rect, Line, Text as SvgText } from 'react-native-svg';
import { Colors, FontSize } from '@/constants/colors';

interface BarPoint {
  label: string;
  value: number;
}

interface Props {
  data: BarPoint[];
  width?: number;
  height?: number;
  title?: string;
  formatValue?: (v: number) => string;
  positiveColor?: string;
  negativeColor?: string;
}

export default function BarChart({
  data,
  width = 340,
  height = 180,
  title,
  formatValue,
  positiveColor = Colors.profit,
  negativeColor = Colors.loss,
}: Props) {
  const pad = { l: 40, r: 8, t: 8, b: 28 };
  const innerW = width - pad.l - pad.r;
  const innerH = height - pad.t - pad.b;

  if (data.length === 0) {
    return (
      <View style={[styles.box, { width, height }]}>
        <Text style={styles.empty}>데이터가 없습니다</Text>
      </View>
    );
  }

  const maxAbs = Math.max(...data.map((d) => Math.abs(d.value)), 1);
  const zeroY = pad.t + innerH / 2;
  const barW = innerW / data.length * 0.6;
  const barGap = innerW / data.length * 0.4;

  const fmt = formatValue ?? ((v: number) => `${v >= 0 ? '+' : ''}${Math.round(v).toLocaleString()}`);

  return (
    <View style={{ width, height }}>
      {title ? <Text style={styles.title}>{title}</Text> : null}
      <Svg width={width} height={height}>
        {/* 0 line */}
        <Line x1={pad.l} x2={width - pad.r} y1={zeroY} y2={zeroY} stroke={Colors.textMuted} strokeWidth={0.5} />

        {/* Y axis labels — max + zero + min */}
        <SvgText x={pad.l - 4} y={pad.t + 4} fontSize={9} fill={Colors.textMuted} textAnchor="end">
          {fmt(maxAbs)}
        </SvgText>
        <SvgText x={pad.l - 4} y={zeroY + 3} fontSize={9} fill={Colors.textMuted} textAnchor="end">
          0
        </SvgText>
        <SvgText x={pad.l - 4} y={pad.t + innerH + 3} fontSize={9} fill={Colors.textMuted} textAnchor="end">
          {fmt(-maxAbs)}
        </SvgText>

        {/* Bars */}
        {data.map((d, i) => {
          const x = pad.l + i * (barW + barGap) + barGap / 2;
          const h = Math.abs(d.value) / maxAbs * (innerH / 2);
          const y = d.value >= 0 ? zeroY - h : zeroY;
          const fill = d.value >= 0 ? positiveColor : d.value < 0 ? negativeColor : Colors.textMuted;
          return <Rect key={i} x={x} y={y} width={barW} height={h} fill={fill} rx={2} />;
        })}

        {/* X labels — first / last / mid */}
        {data.length > 0 && (
          <SvgText x={pad.l} y={height - 8} fontSize={9} fill={Colors.textMuted}>
            {data[0].label}
          </SvgText>
        )}
        {data.length > 1 && (
          <SvgText x={width - pad.r} y={height - 8} fontSize={9} fill={Colors.textMuted} textAnchor="end">
            {data[data.length - 1].label}
          </SvgText>
        )}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: Colors.surface, alignItems: 'center', justifyContent: 'center' },
  empty: { color: Colors.textMuted, fontSize: FontSize.sm },
  title: { color: Colors.textPrimary, fontSize: FontSize.sm, fontWeight: '600', marginBottom: 6, paddingHorizontal: 4 },
});

// Paper Trading equity curve — 외부 차트 라이브러리 없이 react-native-svg 로 직접 구현

import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Svg, { Polyline, Line, Circle, Text as SvgText } from 'react-native-svg';
import { Colors, FontSize } from '@/constants/colors';

interface Point {
  ts: number;
  equity: number;
}

interface Props {
  data: Point[];
  initialCapital: number;
  width?: number;
  height?: number;
  title?: string;
}

export default function EquityCurveChart({
  data,
  initialCapital,
  width = 320,
  height = 180,
  title,
}: Props) {
  const pad = { l: 56, r: 16, t: 12, b: 28 };
  const innerW = width - pad.l - pad.r;
  const innerH = height - pad.t - pad.b;

  if (data.length < 2) {
    return (
      <View style={[styles.box, { width, height }]}>
        <Text style={styles.empty}>데이터 누적 중... (틱 2회 이상 필요)</Text>
      </View>
    );
  }

  const minVal = Math.min(initialCapital, ...data.map((d) => d.equity));
  const maxVal = Math.max(initialCapital, ...data.map((d) => d.equity));
  const span = Math.max(maxVal - minVal, 1);

  const xFor = (i: number) => pad.l + (i / Math.max(data.length - 1, 1)) * innerW;
  const yFor = (v: number) => pad.t + (1 - (v - minVal) / span) * innerH;

  const points = data.map((d, i) => `${xFor(i)},${yFor(d.equity)}`).join(' ');
  const lastPoint = data[data.length - 1];
  const isProfit = lastPoint.equity > initialCapital;
  const lineColor = isProfit ? Colors.profit : lastPoint.equity < initialCapital ? Colors.loss : Colors.textMuted;

  // 기준선 (initial capital)
  const baseY = yFor(initialCapital);

  // y축 레이블 — 3개
  const yLabels = [
    { v: maxVal, y: pad.t },
    { v: initialCapital, y: baseY },
    { v: minVal, y: pad.t + innerH },
  ];

  // 가로 그리드 — 3 분할
  const gridYs = [pad.t, pad.t + innerH / 2, pad.t + innerH];

  const fmtKRW = (n: number) => {
    if (n >= 100_000_000) return `${(n / 100_000_000).toFixed(1)}억`;
    if (n >= 10_000) return `${Math.round(n / 10_000).toLocaleString()}만`;
    return Math.round(n).toLocaleString();
  };

  return (
    <View style={{ width, height }}>
      {title ? <Text style={styles.title}>{title}</Text> : null}
      <Svg width={width} height={height}>
        {/* 그리드 */}
        {gridYs.map((y, i) => (
          <Line key={`g${i}`} x1={pad.l} x2={width - pad.r} y1={y} y2={y} stroke={Colors.borderDark} strokeWidth={0.5} />
        ))}

        {/* 기준선 (initial capital) — 점선 */}
        <Line
          x1={pad.l} x2={width - pad.r} y1={baseY} y2={baseY}
          stroke={Colors.textMuted} strokeDasharray="4 3" strokeWidth={1}
        />

        {/* 메인 라인 */}
        <Polyline points={points} fill="none" stroke={lineColor} strokeWidth={2} />

        {/* 마지막 점 */}
        <Circle cx={xFor(data.length - 1)} cy={yFor(lastPoint.equity)} r={3.5} fill={lineColor} />

        {/* y축 레이블 */}
        {yLabels.map((l, i) => (
          <SvgText
            key={`yl${i}`}
            x={pad.l - 4} y={l.y + 4}
            fontSize={10}
            fill={Colors.textMuted}
            textAnchor="end"
          >
            {fmtKRW(l.v)}
          </SvgText>
        ))}

        {/* x축 — 시작/끝 시각 */}
        <SvgText x={pad.l} y={height - 8} fontSize={9} fill={Colors.textMuted}>
          {new Date(data[0].ts * 1000).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}
        </SvgText>
        <SvgText x={width - pad.r} y={height - 8} fontSize={9} fill={Colors.textMuted} textAnchor="end">
          {new Date(lastPoint.ts * 1000).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}
        </SvgText>
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: Colors.surface, alignItems: 'center', justifyContent: 'center' },
  empty: { color: Colors.textMuted, fontSize: FontSize.sm },
  title: { color: Colors.textPrimary, fontSize: FontSize.sm, fontWeight: '600', marginBottom: 6, paddingHorizontal: 4 },
});

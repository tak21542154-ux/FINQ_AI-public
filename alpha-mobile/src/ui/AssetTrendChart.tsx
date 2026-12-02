// 모의투자 자산 추이 차트 (v10.9 — 2026-05-18)
//
// admin-web MockTradingPlayground 의 SVG 라인차트의 RN 포팅.
// /api/instances/{id}/mock-snapshots 의 snapshots 를 입력으로 받아
// 10,000,000원 베이스라인 + 시작 대비 변동 색상(빨강 +, 파랑 -)으로 표시.

import React, { useMemo } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Svg, { Polyline, Line, Circle, Text as SvgText } from 'react-native-svg';
import { Colors, FontSize } from '@/constants/colors';
import type { MockSnapshot } from '../api/client';

interface Props {
  snapshots: MockSnapshot[];
  width?: number;
  height?: number;
  baseline?: number;
}

const fmtKRW = (n: number) => {
  if (n >= 100_000_000) return `${(n / 100_000_000).toFixed(1)}억`;
  if (n >= 10_000) return `${Math.round(n / 10_000).toLocaleString()}만`;
  return Math.round(n).toLocaleString();
};

export default function AssetTrendChart({
  snapshots,
  width = 320,
  height = 180,
  baseline = 10_000_000,
}: Props) {
  const stats = useMemo(() => {
    if (!snapshots || snapshots.length < 2) return null;
    const totals = snapshots.map(s => s.total_asset);
    const lo = Math.min(baseline, ...totals);
    const hi = Math.max(baseline, ...totals);
    const first = snapshots[0].total_asset;
    const last = snapshots[snapshots.length - 1].total_asset;
    return { lo, hi, first, last, change: last - first, changePct: ((last - first) / first) * 100 };
  }, [snapshots, baseline]);

  if (!stats) {
    return (
      <View style={[styles.box, { width, height }]}>
        <Text style={styles.empty}>
          매매 2건 이상 누적되면 자산 추이가 표시됩니다 (현재 {snapshots?.length ?? 0}건)
        </Text>
      </View>
    );
  }

  const pad = { l: 56, r: 12, t: 28, b: 20 };
  const innerW = width - pad.l - pad.r;
  const innerH = height - pad.t - pad.b;
  const { lo, hi, first, last, change, changePct } = stats;
  const span = Math.max(hi - lo, 1);
  const xFor = (i: number) => pad.l + (i / Math.max(snapshots.length - 1, 1)) * innerW;
  const yFor = (v: number) => pad.t + (1 - (v - lo) / span) * innerH;
  const points = snapshots.map((s, i) => `${xFor(i)},${yFor(s.total_asset)}`).join(' ');
  const lineColor = change >= 0 ? Colors.profit : Colors.loss;
  const baseY = yFor(baseline);

  return (
    <View style={{ width }}>
      <View style={styles.header}>
        <View>
          <Text style={styles.label}>현재 자산</Text>
          <Text style={styles.value}>{Math.round(last).toLocaleString()}원</Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={styles.label}>시작 대비</Text>
          <Text style={[styles.value, { color: lineColor, fontSize: FontSize.sm }]}>
            {change >= 0 ? '+' : ''}{Math.round(change).toLocaleString()}원 ({changePct.toFixed(2)}%)
          </Text>
        </View>
      </View>

      <Svg width={width} height={height}>
        {/* 베이스라인 (10,000,000원) */}
        {lo <= baseline && hi >= baseline && (
          <Line
            x1={pad.l}
            x2={width - pad.r}
            y1={baseY}
            y2={baseY}
            stroke={Colors.textMuted}
            strokeDasharray="3 3"
            strokeWidth={0.6}
          />
        )}

        {/* 메인 라인 */}
        <Polyline points={points} fill="none" stroke={lineColor} strokeWidth={1.8} />

        {/* 마지막 점 */}
        <Circle cx={xFor(snapshots.length - 1)} cy={yFor(last)} r={3.5} fill={lineColor} />

        {/* y축 hi/lo 레이블 */}
        <SvgText x={pad.l - 4} y={pad.t + 4} fontSize={9} fill={Colors.textMuted} textAnchor="end">
          {fmtKRW(hi)}
        </SvgText>
        <SvgText x={pad.l - 4} y={pad.t + innerH + 4} fontSize={9} fill={Colors.textMuted} textAnchor="end">
          {fmtKRW(lo)}
        </SvgText>
        <SvgText x={pad.l - 4} y={baseY + 3} fontSize={9} fill={Colors.textMuted} textAnchor="end">
          {fmtKRW(baseline)}
        </SvgText>

        {/* 매매 카운트 */}
        <SvgText x={pad.l + 2} y={pad.t - 8} fontSize={9} fill={Colors.textMuted}>
          매매 #{snapshots.length}
        </SvgText>
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: Colors.surface, alignItems: 'center', justifyContent: 'center', padding: 12 },
  empty: { color: Colors.textMuted, fontSize: FontSize.sm, textAlign: 'center' },
  header: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4, paddingHorizontal: 4 },
  label: { color: Colors.textMuted, fontSize: FontSize.xs },
  value: { color: Colors.textPrimary, fontSize: FontSize.md, fontWeight: '700' },
});

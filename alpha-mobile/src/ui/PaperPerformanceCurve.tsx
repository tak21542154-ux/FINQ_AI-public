/**
 * 간편 모의투자 자산 추이.
 *
 * ★§178★ 점 간격은 조회 시점마다 쌓이므로 일정하지 않다.
 *   인덱스 균등 배치·보간으로 매끄러운 척 하지 않는다. X 는 실제 ts.
 *   partial=true 점은 일부 종목 평가가 빠진 시점이므로 따로 표시한다.
 */
import React from 'react';
import { View, Text, StyleSheet, useWindowDimensions } from 'react-native';
import Svg, { Polyline, Line, Circle, Text as SvgText } from 'react-native-svg';
import { Colors, FontSize, FontWeight, Spacing } from '@/constants/colors';
import type { MyPaperEquityPoint } from '../api/client';
import { equityAxisText, type EquityAxisCurrency } from '../lib/equityAxisText';
import { scaledLineHeight } from '../lib/scaledLineHeight';
import {
  PAPER_CURVE_AXIS_LINE_HEIGHTS, PAPER_CURVE_EMPTY_LINE_HEIGHTS,
} from '../lib/paperCurveNoteLineHeights';

interface Props {
  points: MyPaperEquityPoint[];
  seedCash?: number;
  width: number;
  height?: number;
  /**
   * 계좌 통화. 달러 계좌(해외주식·글로벌 현물/선물)에 '원' 을 붙이면 축이 거짓말을 한다.
   * 넘기지 않으면 원화로 본다 — 지금 이 화면은 항상 자산군에서 판정해 넘긴다.
   */
  currency?: EquityAxisCurrency;
  /** 축 아래에 적을 통화 안내(요약 타일과 같은 표기로 만들어 넘긴다). */
  moneyText?: (v: number) => string;
}

function parseTs(ts: string): number {
  const n = Date.parse(ts);
  return Number.isNaN(n) ? 0 : n;
}

function fmtAxis(ts: string): string {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '—';
  const mm = d.getMonth() + 1;
  const dd = d.getDate();
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${mm}/${dd} ${hh}:${mi}`;
}

export default function PaperPerformanceCurve({
  points,
  seedCash,
  width,
  height = 200,
  currency = 'KRW',
  moneyText,
}: Props) {
  // 큰글씨 고객 — RN 은 `fontSize` 만 배율로 곱하고 `lineHeight` 는 안 곱한다. 그래서
  //   「점 사이가 멀면 기록이 없다」·「노란 점은 낙폭이 아니다」·「왜 비었나」가 130%
  //   부터 줄끼리 붙었다. 값은 `lib/paperCurveNoteLineHeights` 두 벌에 있다(폭이 갈린다).
  const { fontScale } = useWindowDimensions();
  // ★자리마다 따로 든다★ 값이 같아도 한쪽이 바뀔 때 나머지가 끌려가지 않게.
  const axisNoteLH = {
    lineHeight: scaledLineHeight(PAPER_CURVE_AXIS_LINE_HEIGHTS.axisNote, fontScale),
  };
  const partialNoteLH = {
    lineHeight: scaledLineHeight(PAPER_CURVE_AXIS_LINE_HEIGHTS.partialNote, fontScale),
  };
  const emptySubLH = {
    lineHeight: scaledLineHeight(PAPER_CURVE_EMPTY_LINE_HEIGHTS.emptySub, fontScale),
  };
  // 한 점뿐일 때의 안내문은 축이 아니라 '금액' 이다 — 요약 타일과 같은 표기를 쓴다.
  const money = (v: number) => (moneyText ? moneyText(v) : equityAxisText(v, 1, currency));
  const pad = { l: 52, r: 14, t: 12, b: 28 };
  const innerW = Math.max(width - pad.l - pad.r, 1);
  const innerH = height - pad.t - pad.b;
  const valid = points.filter((p) => parseTs(p.ts) > 0 && Number.isFinite(p.total_asset));
  const partialCount = valid.filter((p) => p.partial).length;

  if (valid.length === 0) {
    return (
      <View style={[styles.box, { width, minHeight: height }]}>
        <Text style={styles.empty}>자산 추이 기록이 없습니다.</Text>
        <Text style={[styles.emptySub, emptySubLH]}>계좌를 조회할 때마다 시점이 쌓입니다. 빈 곡선을 채우지 않습니다.</Text>
      </View>
    );
  }

  if (valid.length === 1) {
    const only = valid[0];
    return (
      <View style={[styles.box, { width, minHeight: height }]}>
        <Text style={styles.empty}>조회 시점이 1회뿐입니다.</Text>
        <Text style={[styles.emptySub, emptySubLH]}>
          {fmtAxis(only.ts)} · {money(only.total_asset)}
          {only.partial ? ' · 일부 종목 평가 누락' : ''}
        </Text>
        <Text style={[styles.emptySub, emptySubLH]}>추이를 그리려면 시간이 더 필요합니다. 한 점으로 선을 만들지 않습니다.</Text>
      </View>
    );
  }

  const times = valid.map((p) => parseTs(p.ts));
  const tMin = Math.min(...times);
  const tMax = Math.max(...times);
  const tSpan = Math.max(tMax - tMin, 1);

  const values = valid.map((p) => p.total_asset);
  if (seedCash != null && Number.isFinite(seedCash)) values.push(seedCash);
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const vSpan = Math.max(maxVal - minVal, 1);

  const xFor = (ts: string) => pad.l + ((parseTs(ts) - tMin) / tSpan) * innerW;
  const yFor = (v: number) => pad.t + (1 - (v - minVal) / vSpan) * innerH;

  const linePts = valid.map((p) => `${xFor(p.ts)},${yFor(p.total_asset)}`).join(' ');
  const last = valid[valid.length - 1];
  const lineColor =
    seedCash != null && last.total_asset > seedCash
      ? Colors.profit
      : seedCash != null && last.total_asset < seedCash
        ? Colors.loss
        : Colors.textMuted;

  return (
    <View>
      <Svg width={width} height={height}>
        <Line
          x1={pad.l} x2={width - pad.r} y1={pad.t} y2={pad.t}
          stroke={Colors.borderDark} strokeWidth={0.5}
        />
        <Line
          x1={pad.l} x2={width - pad.r} y1={pad.t + innerH / 2} y2={pad.t + innerH / 2}
          stroke={Colors.borderDark} strokeWidth={0.5}
        />
        <Line
          x1={pad.l} x2={width - pad.r} y1={pad.t + innerH} y2={pad.t + innerH}
          stroke={Colors.borderDark} strokeWidth={0.5}
        />

        {seedCash != null && Number.isFinite(seedCash) && (
          <Line
            x1={pad.l} x2={width - pad.r}
            y1={yFor(seedCash)} y2={yFor(seedCash)}
            stroke={Colors.textMuted} strokeDasharray="4 3" strokeWidth={1}
          />
        )}

        <Polyline points={linePts} fill="none" stroke={lineColor} strokeWidth={2} />

        {valid.map((p, i) => (
          <Circle
            key={`${p.ts}-${i}`}
            cx={xFor(p.ts)}
            cy={yFor(p.total_asset)}
            r={p.partial ? 4 : 2.5}
            fill={p.partial ? 'transparent' : lineColor}
            stroke={p.partial ? Colors.warning : lineColor}
            strokeWidth={p.partial ? 1.5 : 0}
          />
        ))}

        <SvgText x={pad.l - 4} y={pad.t + 4} fontSize={9} fill={Colors.textMuted} textAnchor="end">
          {equityAxisText(maxVal, vSpan, currency)}
        </SvgText>
        <SvgText x={pad.l - 4} y={pad.t + innerH + 3} fontSize={9} fill={Colors.textMuted} textAnchor="end">
          {equityAxisText(minVal, vSpan, currency)}
        </SvgText>
        <SvgText x={pad.l} y={height - 8} fontSize={9} fill={Colors.textMuted}>
          {fmtAxis(valid[0].ts)}
        </SvgText>
        <SvgText x={width - pad.r} y={height - 8} fontSize={9} fill={Colors.textMuted} textAnchor="end">
          {fmtAxis(last.ts)}
        </SvgText>
      </Svg>
      <Text style={[styles.axisNote, axisNoteLH]}>
        가로축은 실제 조회 시각입니다. 점 사이가 멀면 그 구간 기록이 없는 것입니다.
      </Text>
      {partialCount > 0 && (
        <Text style={[styles.partialNote, partialNoteLH]}>
          노란 빈 점 {partialCount}개 — 일부 종목 평가가 빠진 시점입니다. 낙폭으로 읽지 마세요.
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    backgroundColor: Colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.xl,
  },
  empty: { color: Colors.textPrimary, fontSize: FontSize.sm, fontWeight: FontWeight.semibold, textAlign: 'center' },
  // ★`lineHeight` 는 여기 적지 않는다★ `lib/paperCurveNoteLineHeights` 두 벌에 있고
  //   `scaledLineHeight` 로 배율만큼 키워 태운다. 두 곳에 적으면 갈린다.
  emptySub: { color: Colors.textMuted, fontSize: FontSize.xxs, textAlign: 'center', marginTop: 6 },
  axisNote: { color: Colors.textMuted, fontSize: FontSize.xxs, marginTop: 6 },
  partialNote: { color: Colors.warning, fontSize: FontSize.xxs, marginTop: 4 },
});

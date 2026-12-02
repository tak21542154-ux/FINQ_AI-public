// 캔들 차트 — SVG 기반 직접 구현 (외부 차트 라이브러리 없음)
// KRX 표준 — 양봉 빨강, 음봉 파랑
// + 이동평균선 (5/20/60일)
// + 거래량 막대 하단
// 데이터는 항상 백엔드 실데이터 — 없으면 빈상태 렌더 (합성 금지)

import React from 'react';
import { View, Text, StyleSheet, Dimensions } from 'react-native';
import Svg, { Line, Rect, Path, Text as SvgText } from 'react-native-svg';
import { Colors, FontSize } from '@/constants/colors';

export interface Candle {
  time: string;    // 표시용 (예: '03/10')
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

/**
 * 가로 기준선 — 지금은 모의투자의 '내 평단(선물은 진입가)' 이 쓴다.
 *
 * ★왜 공용 차트에 넣었나★ 패널 쪽에서 겹쳐 그리는 길을 먼저 쟀는데, 그러려면
 * 이 파일의 여백·가격범위(고·저에 8% 패딩)·`priceToY` 를 **밖에서 다시 계산**해야
 * 한다. 기하가 두 곳으로 갈리면 이 파일을 손대는 순간 선이 조용히 어긋나
 * **엉뚱한 가격을 내 평단이라고 가리킨다** — 선이 없는 것보다 나쁘다(§178).
 * 그래서 선택 prop 으로만 더했다. 넘기지 않는 화면(시세 탭)은 렌더가 그대로다.
 */
export interface ChartRefLine {
  price: number;
  /** 선 위에 붙는 짧은 이름(예: '평단', '진입가'). */
  label: string;
}

interface Props {
  data: Candle[];
  width?: number;
  height?: number;
  /** 가로 기준선. 가격 범위 밖이면 그리지 않는다(끝에 붙여 그리면 거짓 표기). */
  refLine?: ChartRefLine | null;
}

/**
 * 가격 축 눈금의 소수 자릿수 — **눈금 간격**으로 정한다.
 *
 * ★왜 가격 크기로 정하면 안 되나★ 예전에는 `p >= 1000 ? 반올림 : p.toFixed(2)` 였다.
 * 그러면 업비트 원화마켓의 1원 미만 코인과 글로벌 현물·선물의 $0.0000119(SHIB) 같은
 * 페어에서 눈금 6개가 **전부 '0.00' 으로 같아진다** — 축이 있으나 아무 값도 못 읽는다.
 * 반대로 통화별로 자릿수를 고정해도 한쪽이 반드시 깨진다.
 * 데스크톱(`PaperCandleChart`)이 쓰는 규칙과 같은 규칙이다 — 같은 제품의 두 화면이
 * 같은 종목에서 다른 자릿수를 말하면 그것대로 못 믿는다.
 *
 * 간격이 1 이상이면 자릿수 0 — 즉 삼성전자(간격 3,760)·KRW-BTC 처럼 1,000 이상
 * 구간의 표기는 예전과 **글자 단위로 같다.** 간격이 1 미만일 때만 소수를 늘려
 * 눈금 여섯 개가 서로 다른 값이 되게 한다.
 */
export function axisDigits(step: number): number {
  if (!isFinite(step) || step <= 0) return 2;
  return Math.max(0, Math.min(8, Math.ceil(-Math.log10(step)) + 1));
}

/**
 * 오른쪽 여백 — 가장 긴 눈금 라벨이 들어갈 만큼. 9px 글꼴 한 글자 ≈ 5.2px.
 * 좁은 화면에서 축이 캔들을 밀어내지 않게 가로폭의 32% 를 넘지 않는다.
 */
export function axisPadRight(labels: string[], width: number): number {
  const widest = labels.reduce((m, l) => Math.max(m, l.length), 0);
  const want = Math.round(widest * 5.2) + 8;
  return Math.max(38, Math.min(want, Math.max(38, Math.round(width * 0.32))));
}

/** 눈금 라벨. 자릿수를 축 전체가 공유해야 위아래가 같은 단위로 읽힌다. */
export function formatTick(value: number, digits: number): string {
  if (!isFinite(value)) return '-';
  return value.toLocaleString(undefined, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export default function CandleChart({ data, width: w, height: h, refLine }: Props) {
  const W = w ?? Dimensions.get('window').width - 16;
  const H = h ?? 360;

  if (!data || data.length === 0) {
    return (
      <View style={{ width: W, height: H, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: Colors.textMuted, fontSize: FontSize.sm }}>차트 데이터가 없습니다.</Text>
      </View>
    );
  }

  // 가격 범위
  const highs = data.map((c) => c.high);
  const lows = data.map((c) => c.low);
  let maxPrice = Math.max(...highs);
  let minPrice = Math.min(...lows);
  const padPrice = (maxPrice - minPrice) * 0.08;
  maxPrice += padPrice;
  minPrice = Math.max(0, minPrice - padPrice);

  // 눈금 라벨을 **먼저** 만든다 — 오른쪽 여백을 라벨 길이에 맞춰야 하기 때문이다.
  // 고정 38px 로는 소수점 여러 자리(SHIB $0.00001190)나 원화 억대(KRW-BTC)가 잘린다.
  const priceStep = (maxPrice - minPrice) / 5;
  const tickDigits = axisDigits(priceStep);
  const tickLabels = Array.from({ length: 6 }, (_, i) => formatTick(maxPrice - priceStep * i, tickDigits));
  const padding = { top: 14, right: axisPadRight(tickLabels, W), bottom: 60, left: 6 };
  const priceArea = { x: padding.left, y: padding.top, w: W - padding.left - padding.right, h: H * 0.65 - padding.top };
  const volumeArea = { x: padding.left, y: H * 0.65 + 8, w: W - padding.left - padding.right, h: H * 0.35 - padding.bottom };

  // 거래량 범위
  const maxVol = Math.max(...data.map((c) => c.volume));

  const candleWidth = priceArea.w / data.length * 0.7;
  const candleSpace = priceArea.w / data.length;

  const priceToY = (p: number) =>
    priceArea.y + ((maxPrice - p) / (maxPrice - minPrice)) * priceArea.h;
  const volToY = (v: number) =>
    volumeArea.y + ((maxVol - v) / maxVol) * volumeArea.h;

  // 이동평균
  const ma = (period: number) =>
    data.map((_, i) => {
      if (i < period - 1) return null;
      const slice = data.slice(i - period + 1, i + 1);
      return slice.reduce((s, c) => s + c.close, 0) / period;
    });
  const ma5 = ma(5);
  const ma20 = ma(20);
  const ma60 = ma(60);

  const pathFromMa = (mas: (number | null)[], stroke: string) => {
    let d = '';
    mas.forEach((v, i) => {
      if (v === null) return;
      const x = priceArea.x + candleSpace * i + candleSpace / 2;
      const y = priceToY(v);
      d += d ? ` L ${x.toFixed(1)} ${y.toFixed(1)}` : `M ${x.toFixed(1)} ${y.toFixed(1)}`;
    });
    return <Path d={d} stroke={stroke} strokeWidth={1} fill="none" />;
  };

  // 격자 (가격 5단계)
  const gridLines = [];
  for (let i = 0; i <= 5; i++) {
    const y = priceArea.y + (priceArea.h / 5) * i;
    gridLines.push(
      <Line key={`g${i}`} x1={priceArea.x} y1={y} x2={priceArea.x + priceArea.w} y2={y} stroke={Colors.chartGrid} strokeWidth={0.5} />,
    );
    gridLines.push(
      <SvgText key={`gt${i}`} x={priceArea.x + priceArea.w + 4} y={y + 4} fill={Colors.textMuted} fontSize={9}>
        {tickLabels[i]}
      </SvgText>,
    );
  }

  // 시간 라벨 (X축 5등분)
  const xLabels = [];
  const step = Math.max(1, Math.floor(data.length / 4));
  for (let i = 0; i < data.length; i += step) {
    const x = priceArea.x + candleSpace * i + candleSpace / 2;
    xLabels.push(
      <SvgText key={`xl${i}`} x={x} y={H - 36} fill={Colors.textMuted} fontSize={9} textAnchor="middle">
        {data[i].time}
      </SvgText>,
    );
  }

  return (
    <View>
      <Svg width={W} height={H}>
        {gridLines}
        {xLabels}

        {/* 거래량 막대 */}
        {data.map((c, i) => {
          const x = priceArea.x + candleSpace * i + candleSpace / 2 - candleWidth / 2;
          const y = volToY(c.volume);
          const isUp = c.close >= c.open;
          return (
            <Rect
              key={`v${i}`}
              x={x}
              y={y}
              width={candleWidth}
              height={volumeArea.y + volumeArea.h - y}
              fill={isUp ? Colors.chartGreenBar : Colors.chartRedBar}
              opacity={0.5}
            />
          );
        })}

        {/* 캔들 */}
        {data.map((c, i) => {
          const x = priceArea.x + candleSpace * i + candleSpace / 2;
          const yHigh = priceToY(c.high);
          const yLow = priceToY(c.low);
          const yOpen = priceToY(c.open);
          const yClose = priceToY(c.close);
          const isUp = c.close >= c.open;
          const color = isUp ? Colors.chartGreenBar : Colors.chartRedBar;
          const bodyTop = Math.min(yOpen, yClose);
          const bodyBot = Math.max(yOpen, yClose);
          return (
            <React.Fragment key={`c${i}`}>
              {/* 심지 */}
              <Line x1={x} y1={yHigh} x2={x} y2={yLow} stroke={color} strokeWidth={1} />
              {/* 몸통 */}
              <Rect
                x={x - candleWidth / 2}
                y={bodyTop}
                width={candleWidth}
                height={Math.max(1, bodyBot - bodyTop)}
                fill={color}
              />
            </React.Fragment>
          );
        })}

        {/* 이동평균 */}
        {pathFromMa(ma5, Colors.ma5)}
        {pathFromMa(ma20, Colors.ma20)}
        {pathFromMa(ma60, Colors.ma60)}

        {/* 기준선(내 평단 등) — 봉 위에 얹어 지금 값이 그 자리보다 위인지 아래인지
            바로 보이게 한다. 범위 밖이면 위/아래 끝에 붙여 그리지 않고 아예 뺀다. */}
        {refLine && isFinite(refLine.price)
          && refLine.price >= minPrice && refLine.price <= maxPrice && (
          <>
            <Line
              x1={priceArea.x}
              y1={priceToY(refLine.price)}
              x2={priceArea.x + priceArea.w}
              y2={priceToY(refLine.price)}
              stroke={Colors.chartRefLine}
              strokeWidth={1}
              strokeDasharray="3,3"
              opacity={0.85}
            />
            {/* 위로 잘리지 않게 최소 높이를 둔다 */}
            <SvgText
              x={priceArea.x + 2}
              y={Math.max(priceToY(refLine.price) - 3, 9)}
              fill={Colors.chartRefLine}
              fontSize={9}
            >
              {refLine.label}
            </SvgText>
          </>
        )}
      </Svg>

      {/* 범례 */}
      <View style={styles.legend}>
        <LegendDot color={Colors.ma5} label="MA5" />
        <LegendDot color={Colors.ma20} label="MA20" />
        <LegendDot color={Colors.ma60} label="MA60" />
      </View>
    </View>
  );
}

function LegendDot({ color, label }: { color: string; label: string }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendDot, { backgroundColor: color }]} />
      <Text style={styles.legendLabel}>{label}</Text>
    </View>
  );
}

// (데모 캔들 생성기는 제거됨 — 실데이터 없으면 빈상태를 보여준다. 가짜 캔들 생성 금지)

const styles = StyleSheet.create({
  legend: {
    flexDirection: 'row',
    gap: 14,
    paddingLeft: 8,
    marginTop: -8,
  },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendDot: { width: 8, height: 2, borderRadius: 1 },
  legendLabel: { color: Colors.textMuted, fontSize: FontSize.xxs },
});

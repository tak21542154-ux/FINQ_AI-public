/**
 * PreviewPriceChart — 예약매매 [30일 미리보기] 결과의 종가 선 그래프(모바일).
 *
 * ★왜 있나★ `/api/strategies/scheduled/preview` 는 하루치씩 `daily[]`
 *   (date·close·state)를 같이 주는데, 모바일은 결과를 **Alert 한 덩어리**로만
 *   띄워서 그걸 통째로 버리고 있었다. 폰 고객은 "언제 진입해 언제 청산됐나" 를
 *   날짜 문자열 두 개로만 읽었고, 진입 미달성일 때 **임계가가 얼마나 모자랐는지**는
 *   볼 방법이 아예 없었다. 데스크톱은 `dea4621e` 로 이미 열렸다.
 *
 * ★왜 `CandleChart` 를 안 쓰나★ 그쪽은 OHLC 캔들 + 거래량 전용이고, `daily[]` 에는
 *   **종가밖에 없다.** 없는 시·고·저를 종가로 채워 캔들로 그리면 §178 위반이다
 *   (도지 캔들 30개가 실제 일중 변동인 것처럼 보인다). 축 규칙만 공유한다.
 *
 * ★§178 — 이 그림이 지키는 선(데스크톱 `PreviewPriceChart` 와 같은 네 가지)★
 *   · 선은 **종가**다. 진입·청산 판정은 백엔드가 일중 고·저로 하므로 종가선이
 *     임계가에 닿지 않아도 진입할 수 있다. 그 사실을 그림 아래에 적는다.
 *   · 진입·청산 점은 종가가 아니라 **시뮬레이션 체결가**(임계가·TP·SL)에 찍는다.
 *   · 임계가 선은 이 구간 값 범위 **안일 때만** 그린다 — 밖이면 '범위 밖' 이라 말한다
 *     (`CandleChart` 의 `refLine` 과 같은 규칙).
 *   · 손익 색으로 칠하지 않는다. 청산은 **모양**(빈 원)으로 구분한다.
 */
import React from 'react';
import { View, Text, StyleSheet, useWindowDimensions } from 'react-native';
import type { LayoutChangeEvent } from 'react-native';
import Svg, { Line, Rect, Polyline, Circle, Text as SvgText } from 'react-native-svg';
import { Colors } from '@/constants/colors';
import { axisDigits, formatTick, axisPadRight } from './CandleChart';
import { scaledLineHeight } from '../lib/scaledLineHeight';
import { PREVIEW_CHART_NOTE_LINE_HEIGHT } from '../lib/previewChartNoteLineHeight';

export interface PreviewDayPoint {
  date: string;
  close: number;
  state: string;
}

interface Props {
  daily: PreviewDayPoint[];
  entryHit: boolean;
  /** 시뮬레이션 진입 체결가. `entryHit` 일 때만 의미가 있다. */
  entryPrice: number;
  exited: boolean;
  /** 시뮬레이션 청산 체결가. `exited` 일 때만 의미가 있다. */
  exitPrice: number;
  /** 진입 임계가(이하/이상 조건). 즉시 진입(market)이면 null — 임계가가 없다. */
  threshold?: number | null;
  width?: number;
}

const H = 150;
const PAD_T = 8;
const PAD_B = 6;
const PAD_L = 4;

export default function PreviewPriceChart({
  daily, entryHit, entryPrice, exited, exitPrice, threshold, width,
}: Props) {
  // ★폭은 조상의 안쪽 여백을 짐작해 빼지 않는다★ 종전에는 `window.width - 32` 를 썼는데,
  // 이 그림이 서는 자리는 16이 아니라 27 씩 깊어졌다(화면 `paddingHorizontal: 14` +
  // 카드 `padding: 12` + `borderWidth: 1`). 그래서 360dp 기기에서 그림이 카드보다 22px
  // 넓어 **오른쪽 가격 눈금**(최고·중간·최저)이 카드 테두리 밖에 섬다 — 그 세 수는
  // 이 그림에서 값을 읽을 유일한 자리다(선 위에 숫자가 0개다).
  // 조상의 여백을 부르는 자리에 다시 적는 대신, **제가 놓인 자리를 직접 재서** 쓴다 —
  // 기기 폭·회전·나중에 카드 여백이 바뀜도 같이 따라간다.
  const [slotW, setSlotW] = React.useState(0);
  const onLayout = React.useCallback((e: LayoutChangeEvent) => {
    const w = Math.floor(e.nativeEvent.layout.width);
    setSlotW((prev) => (prev === w ? prev : w));
  }, []);
  const W = width ?? slotW;
  // ★줄 높이는 시스템 글씨 배율만큼 같이 키운다★ RN 은 `fontSize` 만 배율로 곱하고
  // `StyleSheet` 의 `lineHeight` 는 안 곱한다 — 아래 단서 줄(fs 10 / lh 15)이 130% 부터
  // 줄끼리 붙어, 「종가선이 임계가에 닿지 않아도 진입할 수 있다」가 안 읽혔다.
  // 값은 `lib/previewChartNoteLineHeight` 한 곳에 있다(StyleSheet 에 다시 적지 않는다).
  const { fontScale } = useWindowDimensions();
  const noteLH = { lineHeight: scaledLineHeight(PREVIEW_CHART_NOTE_LINE_HEIGHT, fontScale) };

  const n = daily?.length ?? 0;
  // 값이 하나라도 못 쓸 것이면 **그리지 않는다.** 그 봉만 빼면 state 인덱스와
  // 어긋나 진입 지점이 엉뚱한 날에 찍힌다 — 틀린 그림보다 없는 편이 낫다.
  const usable = n >= 2 && daily.every((d) => isFinite(d.close) && d.close > 0);
  if (!usable) return null;
  // 폭을 아직 못 재었다(첫 프레임) — 빈 그릇만 세워 재고 다음 프레임에 그린다.
  // 틀린 폭으로 한 번 그렸다가 고쳐 그리면 눈금이 한 번 튀었다 들어온다.
  if (W <= 40) return <View onLayout={onLayout} />;

  const closes = daily.map((d) => d.close);
  const entryIdx = daily.findIndex((d) => d.state === 'entered');
  const exitIdx = daily.findIndex((d) => d.state === 'exited');

  // 마커는 체결가에 찍히므로 값 범위에 **반드시 포함**시킨다. 안 그러면 점이
  // 그림 밖으로 나간다.
  const marks: number[] = [];
  if (entryHit && entryIdx >= 0 && isFinite(entryPrice) && entryPrice > 0) marks.push(entryPrice);
  if (exited && exitIdx >= 0 && isFinite(exitPrice) && exitPrice > 0) marks.push(exitPrice);
  const lo = Math.min(...closes, ...marks);
  const hi = Math.max(...closes, ...marks);

  // 임계가는 범위를 **넓히지 않는다.** 멀리 떨어진 임계가를 넣으면 종가선이
  // 납작해져 정작 봐야 할 움직임이 사라진다.
  const thr =
    typeof threshold === 'number' && isFinite(threshold) && threshold > 0 ? threshold : null;
  const thrInView = thr !== null && thr >= lo && thr <= hi;

  // 가격 축(3단) — 값은 선이 실제로 쓰는 [최저, 최고] 그대로. 보기 좋으라고
  // 반올림해 넓히면 축이 가리키는 자리와 선이 어긋난다.
  const span = hi - lo || Math.max(Math.abs(hi), 1) * 0.01;
  const step = span / 2;
  const digits = axisDigits(step);
  const tickValues = [hi, lo + step, lo];
  const tickLabels = tickValues.map((v) => formatTick(v, digits));
  const padR = axisPadRight(tickLabels, W);

  const innerW = Math.max(W - PAD_L - padR, 1);
  const priceH = Math.max(H - PAD_T - PAD_B, 1);
  const yOf = (v: number) => PAD_T + priceH - ((v - lo) / span) * priceH;
  const xOf = (i: number) => PAD_L + (n === 1 ? innerW / 2 : (innerW * i) / (n - 1));

  const line = closes.map((c, i) => `${xOf(i)},${yOf(c)}`).join(' ');
  // 보유 구간 — 진입한 날부터 청산한 날까지(미청산이면 끝까지).
  const holdFrom = entryIdx >= 0 ? entryIdx : -1;
  const holdTo = holdFrom >= 0 ? (exitIdx >= 0 ? exitIdx : n - 1) : -1;
  const holdLine =
    holdFrom >= 0 && holdTo > holdFrom
      ? closes
          .slice(holdFrom, holdTo + 1)
          .map((c, k) => `${xOf(holdFrom + k)},${yOf(c)}`)
          .join(' ')
      : '';

  return (
    <View style={width === undefined ? undefined : { width }} onLayout={onLayout}>
      <Svg width={W} height={H}>
        {tickValues.map((v, i) => (
          <React.Fragment key={`t${i}`}>
            <Line
              x1={PAD_L}
              x2={PAD_L + innerW}
              y1={yOf(v)}
              y2={yOf(v)}
              stroke={Colors.border}
              strokeWidth={0.5}
              opacity={0.6}
            />
            <SvgText
              x={PAD_L + innerW + 4}
              y={Math.min(Math.max(yOf(v) + 3, 9), PAD_T + priceH + 3)}
              fill={Colors.textMuted}
              fontSize={9}
            >
              {tickLabels[i]}
            </SvgText>
          </React.Fragment>
        ))}

        {/* 보유 구간 배경 — 조건이 걸려 있던 기간이 어디인지 한눈에 */}
        {holdFrom >= 0 && holdTo > holdFrom && (
          <Rect
            x={xOf(holdFrom)}
            y={PAD_T}
            width={Math.max(xOf(holdTo) - xOf(holdFrom), 1)}
            height={priceH}
            fill={Colors.warning}
            opacity={0.1}
          />
        )}

        {/* 진입 임계가 — 구간 안일 때만 */}
        {thrInView && (
          <React.Fragment>
            <Line
              x1={PAD_L}
              x2={PAD_L + innerW}
              y1={yOf(thr as number)}
              y2={yOf(thr as number)}
              stroke={Colors.textLabel}
              strokeWidth={1}
              strokeDasharray="4,3"
              opacity={0.85}
            />
            <SvgText
              x={PAD_L + 2}
              y={Math.max(yOf(thr as number) - 3, 9)}
              fill={Colors.textLabel}
              fontSize={9}
            >
              임계가
            </SvgText>
          </React.Fragment>
        )}

        <Polyline points={line} fill="none" stroke={Colors.textSecondary} strokeWidth={1.2} />
        {holdLine !== '' && (
          <Polyline points={holdLine} fill="none" stroke={Colors.warning} strokeWidth={2} />
        )}

        {/* 진입 — 채운 원 */}
        {entryHit && entryIdx >= 0 && entryPrice > 0 && (
          <Circle cx={xOf(entryIdx)} cy={yOf(entryPrice)} r={3.6} fill={Colors.warning} />
        )}
        {/* 청산 — 빈 원(진입과 모양으로 구분한다. 색으로 손익을 말하지 않는다) */}
        {exited && exitIdx >= 0 && exitPrice > 0 && (
          <Circle
            cx={xOf(exitIdx)}
            cy={yOf(exitPrice)}
            r={3.6}
            fill="none"
            stroke={Colors.warning}
            strokeWidth={1.8}
          />
        )}
      </Svg>

      <View style={[styles.dateRow, { paddingRight: padR }]}>
        <Text style={styles.dateText}>{shortDate(daily[0].date)}</Text>
        <Text style={styles.dateText}>{shortDate(daily[Math.floor((n - 1) / 2)].date)}</Text>
        <Text style={styles.dateText}>{shortDate(daily[n - 1].date)}</Text>
      </View>

      <Text style={[styles.note, noteLH]}>
        {n}거래일 · 선은 종가이고 점은 시뮬레이션 체결가입니다. 진입·청산 판정은 일중
        고·저로 하므로 종가선이 임계가에 닿지 않아도 진입할 수 있습니다.
        {holdLine !== '' ? ' 색이 진한 구간이 보유 기간입니다.' : ''}
        {thr !== null && !thrInView
          ? ' 임계가는 이 기간 값 범위 밖이라 선을 그리지 않았습니다.'
          : ''}
      </Text>
    </View>
  );
}

/** `YYYY-MM-DD` → `MM-DD`. 형식이 다르면 그대로 둔다(날짜를 지어내지 않는다). */
export function shortDate(d: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d.slice(5) : d || '';
}

const styles = StyleSheet.create({
  dateRow: { flexDirection: 'row', justifyContent: 'space-between', paddingTop: 2 },
  dateText: { color: Colors.textMuted, fontSize: 9 },
  /* ★줄 높이는 여기 안 적는다★ `PREVIEW_CHART_NOTE_LINE_HEIGHT`(15) 한 곳에 있다 —
     두 곳에 적으면 갈린다(`src/lib/previewChartNoteLineHeight.test.ts` 가 못 박는다). */
  note: { color: Colors.textMuted, fontSize: 10, paddingTop: 6 },
});

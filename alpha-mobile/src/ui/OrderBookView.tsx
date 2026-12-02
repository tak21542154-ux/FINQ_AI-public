// 호가창 — 기존 ALPHA-LABEL 정밀 재현
//   - 매도 10단 (위, 파랑) + 매수 10단 (아래, 파랑) — 현재가 강조
//   - 우측 정보 패널 (시가/고가/저가/기준가/상한가/하한가/PER/PBR)
//   - 잔량 가로 막대 그래프
//   - 하단 거래량/체결 정보

import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Colors, FontSize, FontWeight, Spacing } from '@/constants/colors';
import {
  depthRowsFromQty,
  orderbookDepthBarStyle,
  orderbookDepthMax,
} from '../lib/orderbookDepthScale';
import { formatCoinQty, formatCoinPriceIn } from '../lib/coinPriceText';

interface OrderBookRow {
  price: number;
  qty: number;
}

interface StockInfo {
  open?: number;
  high?: number;
  low?: number;
  base?: number;    // 기준가
  upper?: number;   // 상한가
  lower?: number;   // 하한가
  per?: number;
  pbr?: number;
  volume?: number;
  time?: string;    // 마지막 체결 시각
}

interface Props {
  currentPrice: number;
  asks: OrderBookRow[];       // 매도 (price 오름차순 — 가장 낮은 게 첫 인덱스)
  bids: OrderBookRow[];       // 매수 (price 내림차순)
  info: StockInfo;
  /**
   * 가격 글자의 통화 — 코인이면 `'KRW'`·`'USDT'`, 그 밖이면 `null`/`undefined`.
   *
   * ★`null` 이면 글자가 한 자도 안 바뀐다★ 국내·미국 주식 가격에 KRW 호가단위 표를
   *   걸면 ⟪받은 값을 지운다⟫(`182.43` → `182.4` — `coinPriceFractionDigits` 는
   *   `a >= 100` 을 1자리로 깎는다). 그래서 이 컴포넌트는 자산군을 ★스스로 고르지
   *   않고★ 호출부가 이미 센 통화를 받는다(`market.tsx` 의 `coinPriceCurrency(assetClass)`
   *   한 벌 — 사본을 만들면 두 자리가 다른 판정을 한다).
   */
  priceCurrency?: 'KRW' | 'USDT' | null;
}

export default function OrderBookView({ currentPrice, asks, bids, info, priceCurrency }: Props) {
  // ★막대 기준은 ⟪보이는 줄들 중 가장 두꺼운 칸⟫ 이다★ 종전에는 `Math.max(1, ...)`
  //   이라, 한 칸이 1 코인을 한참 밑도는 BTC·ETH 에서는 그 `1` 이 ★기준 자체★ 가 되어
  //   모든 줄이 눈에 0픽셀이었다. 잣대는 PC 두 자리·웹과 같은 한 벌이다
  //   (`lib/orderbookDepthScale` · `check_qty_text_parity.py` 가 잠근다).
  const maxQty = orderbookDepthMax(depthRowsFromQty(asks), depthRowsFromQty(bids));

  // ★잔량 «글자» 도 같은 한 벌이다★ 맨몸 `toLocaleString()`(옵션 0개)은 `Intl` 기본
  //   소수 3자리에서 끊어, 업비트 BTC 호가 한 칸(0.00004509 — 2026-08-28 실측)을
  //   ⟪0⟫ 이라고 적었다. 막대는 2% 로 그려지는데 글자는 0 인 ⟪눈에 보이는 어긋남⟫ 이고,
  //   그 줄을 보고 지정가를 고르는 화면이라 글자가 거짓이면 판단의 근거가 거짓이다.
  //   `formatCoinQty` 는 PC 호가창이 쓰는 그 함수이고(`check_qty_text_parity.py`
  //   「코인 잔량 표기」 쌍이 잠근다), 8자리로도 0 이 되는 칸은 `<0.00000001` 로 적어
  //   ⟪있긴 하다⟫ 를 말한다. ★주식 글자는 한 자도 바뀌지 않는다★ — 잔량이 정수면
  //   두 식의 결과가 같다(`1200`→`1,200` · `5`→`5`, `node` 로 셌다).

  // ★가격 «글자» 도 같은 병이었다 — 이 회차가 닫는다★ 호가 가격·현재가 강조 줄·
  //   우측 시가/고가/저가/기준가/상한가/하한가 가 전부 맨몸 `toLocaleString()` 이라,
  //   `Intl` 기본 소수 3자리에서 끊겨 저가 코인 호가가 ★`0`★ 으로 찍혔다
  //   (BTT 0.000401 · PEPE 0.00000393 — 그 줄을 보고 지정가를 고르는 화면이다).
  //   ★주식은 한 자도 안 바뀐다★ `priceCurrency` 가 `null` 인 회에는 ⟪옛 식 그대로⟫ 다
  //   (새 판정 0개 · 새 글자 0개 · `formatCoinPriceIn` 은 PC 와 parity 한 벌이다).
  const fmtPrice = (v: number) =>
    priceCurrency ? formatCoinPriceIn(v, priceCurrency) : v.toLocaleString();

  // 매도 정렬: 위에서 아래로 가격 내림차순 (10500 → 10100)
  const askDisp = [...asks].sort((a, b) => b.price - a.price);
  // 매수 정렬: 위에서 아래로 가격 내림차순 (10090 → 10000)
  const bidDisp = [...bids].sort((a, b) => b.price - a.price);

  return (
    <View style={styles.container}>
      {/* 좌측 호가 영역 */}
      <View style={styles.leftCol}>
        {askDisp.map((row, i) => {
          return (
            <View key={`a${i}`} style={styles.row}>
              {/* 좌측: 잔량(매도) */}
              <View style={styles.qtyCellLeft}>
                <View style={[styles.bar, styles.barAsk, orderbookDepthBarStyle(row.qty, maxQty)]} />
                <Text style={styles.qtyText}>{formatCoinQty(row.qty)}</Text>
              </View>
              {/* 가운데: 가격 */}
              <View style={styles.priceCell}>
                <Text style={[styles.priceText, styles.askPrice]}>
                  {fmtPrice(row.price)}
                </Text>
              </View>
              {/* 우측: 빈칸 */}
              <View style={styles.qtyCellRight} />
            </View>
          );
        })}

        {/* 현재가 강조 라인 (양쪽 모두 강조) */}
        <View style={styles.currentPriceRow}>
          <View style={styles.qtyCellLeft}>
            <Text style={styles.currentPriceLeftText}>
              {fmtPrice(currentPrice)}
            </Text>
          </View>
          <View style={styles.currentPriceCell}>
            <Text style={styles.currentPriceCellText}>
              {fmtPrice(currentPrice)}
            </Text>
          </View>
          <View style={styles.qtyCellRight} />
        </View>

        {bidDisp.map((row, i) => {
          return (
            <View key={`b${i}`} style={styles.row}>
              <View style={styles.qtyCellLeft} />
              <View style={styles.priceCell}>
                <Text style={[styles.priceText, styles.bidPrice]}>
                  {fmtPrice(row.price)}
                </Text>
              </View>
              <View style={styles.qtyCellRight}>
                <View
                  style={[
                    styles.bar,
                    styles.barBid,
                    orderbookDepthBarStyle(row.qty, maxQty),
                    { right: 0, left: 'auto' },
                  ]}
                />
                <Text style={styles.qtyText}>{formatCoinQty(row.qty)}</Text>
              </View>
            </View>
          );
        })}
      </View>

      {/* 우측 정보 패널 */}
      <View style={styles.rightCol}>
        {/* ★이 여섯은 ⟪가격⟫ 이라 호가 줄과 같은 한 벌로 적는다★ 코인 현물·선물은
            시가·고가·저가를 실제로 싣는다(`useLivePrice` 의 두 갈래가 `t.open`·
            `t.high`·`t.low` 를 store 에 넣는다) — 맨몸 `toLocaleString()` 이면
            PEPE 시가 0.00000393 이 호가 줄과 똑같이 `0` 으로 찍힌다.
            아래 PER·PBR 은 ★가격이 아니라 배수★ 라 종전 글자 그대로다. */}
        <InfoLine label="시가" value={info.open} fmt={fmtPrice} />
        <InfoLine label="고가" value={info.high} color={Colors.profit} fmt={fmtPrice} />
        <InfoLine label="저가" value={info.low} color={Colors.loss} fmt={fmtPrice} />
        <View style={styles.divider} />
        <InfoLine label="기준가" value={info.base} fmt={fmtPrice} />
        <InfoLine label="상한가" value={info.upper} color={Colors.upper} fmt={fmtPrice} />
        <InfoLine label="하한가" value={info.lower} color={Colors.lower} fmt={fmtPrice} />
        <View style={styles.divider} />
        <InfoLine label="PER" value={info.per} suffix="" />
        <InfoLine label="PBR" value={info.pbr} suffix="" />
      </View>
    </View>
  );
}

interface InfoLineProps {
  label: string;
  value?: number;
  color?: string;
  suffix?: string;
  /** 가격 줄만 받는다 — 없으면 종전 `toLocaleString()` 그대로다(배수·지표 줄). */
  fmt?: (v: number) => string;
}
function InfoLine({ label, value, color, suffix, fmt }: InfoLineProps) {
  return (
    <View style={styles.infoLine}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={[styles.infoValue, color ? { color } : null]}>
        {value !== undefined && value > 0
          ? (fmt ? fmt(value) : value.toLocaleString()) + (suffix ?? '')
          : '-'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    flex: 1,
    backgroundColor: Colors.background,
  },
  leftCol: {
    flex: 2,
  },
  rightCol: {
    flex: 1.1,
    backgroundColor: Colors.background,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderLeftWidth: 1,
    borderLeftColor: Colors.borderDark,
  },

  row: {
    flexDirection: 'row',
    height: 30,
    alignItems: 'stretch',
  },
  qtyCellLeft: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 8,
    position: 'relative',
  },
  qtyCellRight: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 8,
    position: 'relative',
  },
  priceCell: {
    flex: 1.3,
    justifyContent: 'center',
    alignItems: 'flex-end',
    paddingHorizontal: 8,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: Colors.borderDark,
  },
  bar: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    height: '100%',
  },
  barAsk: {
    backgroundColor: Colors.askBarBg,
  },
  barBid: {
    backgroundColor: Colors.bidBarBg,
  },
  qtyText: {
    color: Colors.textSecondary,
    fontSize: FontSize.sm,
    textAlign: 'right',
  },
  priceText: {
    fontSize: FontSize.base,
    fontWeight: FontWeight.medium,
  },
  askPrice: {
    color: Colors.loss,
  },
  bidPrice: {
    color: Colors.loss,  // 호가는 모두 KRX 표준 파랑(매도/매수가)
  },

  currentPriceRow: {
    flexDirection: 'row',
    height: 32,
    alignItems: 'stretch',
    backgroundColor: Colors.currentPriceBg,
  },
  currentPriceLeftText: {
    color: Colors.currentPriceText,
    fontSize: FontSize.base,
    fontWeight: FontWeight.bold,
    textAlign: 'right',
  },
  currentPriceCell: {
    flex: 1.3,
    justifyContent: 'center',
    alignItems: 'flex-end',
    paddingHorizontal: 8,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: Colors.borderDark,
  },
  currentPriceCellText: {
    color: Colors.currentPriceText,
    fontSize: FontSize.md,
    fontWeight: FontWeight.bold,
  },

  infoLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 3,
  },
  infoLabel: {
    fontSize: FontSize.sm,
    color: Colors.textMuted,
  },
  infoValue: {
    fontSize: FontSize.sm,
    color: Colors.textPrimary,
    fontWeight: FontWeight.medium,
  },
  divider: {
    height: 1,
    backgroundColor: Colors.borderDark,
    marginVertical: 4,
  },
});

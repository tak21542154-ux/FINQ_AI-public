/**
 * PaperCandlePanel — 모의투자 종목의 일봉 차트(모바일).
 *
 * ★왜 있나★ 모바일 모의투자 화면은 종목을 골라도 **현재가뿐이라 흐름을 볼 수
 *   없었다.** 지금 값이 어디쯤인지 모르면 연습이 아니라 찍기가 된다. 데스크톱은
 *   `ad50695e` 로 열렸는데 모바일은 그대로였다 — 백엔드
 *   `/api/paper-trading/chart` 는 이미 5자산군을 전부 준다(`78af77c0`·`f4440ddf`).
 *
 * ★§178 — 이 패널이 지키는 선★
 *   · 백엔드가 `available=false` 를 주면 **그 사유를 그대로** 띄운다. "데이터를
 *     못 받았다" 와 "이 자산군은 일봉이 없다" 를 같은 빈 화면으로 뭉개지 않는다.
 *   · 봉이 2개 미만이면 그리지 않는다. 점 하나로 추세를 만들지 않는다.
 *   · X축 날짜는 **백엔드가 준 `dates` 만** 쓴다(`09c80dcd` 이후 5자산군 전부 준다).
 *     안 주는 서버(구버전)면 축 라벨과 '마지막 봉' 줄을 통째로 감춘다 — 인덱스를
 *     날짜인 척 붙이지 않는다.
 *
 * ★모바일 대응★ 기본은 접혀 있고 **펼칠 때만** 조회한다. 일봉 조회는 거래소·FDR
 *   왕복이라 가볍지 않고, 여기는 셀룰러 회선일 수 있다.
 */
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Colors, FontSize, FontWeight, Radius, Spacing } from '@/constants/colors';
import CandleChart, { type Candle } from './CandleChart';
import api, {
  PAPER_MARKETS,
  paperMoney,
  type MyPaperChart,
  type PaperMarket,
} from '../api/client';
// 실패를 화면에 실을 때 `client.ts:173` 이 붙인 `API Error: <상태코드>` 접두사를
// 걷어낸다 — 조각 ㋔³⁷ 이 만들고 `app/**` 24곳이 이미 쓰는 그 함수다(새 문구 0개).
import { apiErrorText } from '../lib/apiErrorText';

/**
 * 조회 구간(달력일). 백엔드는 30~1000 만 받는다. 거래일 기준으로는 이보다 짧다.
 *
 * ★기본이 데스크톱(6개월)과 다르다★ 폰 가로폭은 360px 안팎이라 6개월(거래일
 * 약 120봉)이면 봉 하나가 3px 이 안 된다. 기본은 3개월로 두고, 더 긴 흐름을
 * 보려는 사람만 6개월·1년을 누르게 한다.
 */
const RANGES = [
  { days: 90, label: '3개월' },
  { days: 180, label: '6개월' },
  { days: 365, label: '1년' },
] as const;

interface Props {
  /** 종목코드·티커·심볼. 비어 있으면 아무것도 조회하지 않는다. */
  code: string;
  market: PaperMarket;
  /**
   * 이 종목을 보유 중이면 내 평단(선물은 진입가). 보유가 없으면 `null`.
   * 화면이 이미 들고 있는 값이다 — 이 패널은 따로 조회하지 않는다.
   */
  avgPrice?: number | null;
}

export default function PaperCandlePanel({ code, market, avgPrice }: Props) {
  const [open, setOpen] = useState(false);
  const [days, setDays] = useState<number>(90);
  const [chart, setChart] = useState<MyPaperChart | null>(null);
  const [loading, setLoading] = useState(false);
  const [errMsg, setErrMsg] = useState('');
  // ★재시도는 별도 키로 돈다★ 같은 구간을 다시 누르면 상태가 안 바뀌어
  // 조회가 일어나지 않는다 — 눌러도 아무 일이 없는 버튼이 된다.
  const [retryKey, setRetryKey] = useState(0);

  // 종목·자산군이 바뀌면 이전 종목의 봉을 한 순간도 남겨두지 않는다.
  useEffect(() => { setChart(null); setErrMsg(''); }, [code, market]);

  // 펼쳤을 때만 조회한다.
  useEffect(() => {
    if (!open || !code) return;
    let cancelled = false;
    setLoading(true);
    setErrMsg('');
    api
      .getMyPaperChart(code, days, market)
      .then((r) => {
        if (cancelled) return;
        setChart(r.data);
        setLoading(false);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setChart(null);
        setErrMsg(apiErrorText(e, '차트를 불러오지 못했습니다.'));
        setLoading(false);
      });
    return () => { cancelled = true; };
  }, [open, code, market, days, retryKey]);

  /*
    네 배열이 모두 있어야 캔들이 된다. 하나라도 짧으면 짧은 쪽에 맞춘다 —
    없는 자리를 0 으로 채우면 몸통이 바닥까지 늘어난 가짜 캔들이 생긴다.
  */
  const opens = chart?.opens ?? [];
  const highs = chart?.highs ?? [];
  const lows = chart?.lows ?? [];
  const closes = chart?.closes ?? [];
  const volumes = chart?.volumes ?? [];
  const n = Math.min(opens.length, highs.length, lows.length, closes.length);
  /** 봉과 길이가 맞는 날짜만 쓴다. 하나도 못 읽었으면 빈 배열 — 라벨을 감춘다. */
  const dates = usableDates(chart?.dates ?? [], n);

  /* ── 내 평단 선 ────────────────────────────────────────────────────────────
     데스크톱 `PaperCandleChart` 와 규칙·문구를 맞춘다 — 같은 계좌를 폰과 PC 에서
     보는데 두 화면이 다른 말을 하면 안 된다.
       · 캔들 고·저 **안**에 있을 때만 그린다. 밖의 값을 끝에 붙여 그리면 거기에
         평단이 있는 것처럼 보인다(§178). 밖이면 선을 빼고 '구간 밖' 이라 적는다.
       · 손익 색으로 칠하지 않는다. 선물 숏은 종가가 진입가보다 **높은 쪽이 손실**
         이라 빨강/파랑이 방향을 거짓으로 단정한다.
       · 선물의 `avg_price` 는 평단이 아니라 진입가다 — 이름을 바꿔 부른다. */
  const avg =
    typeof avgPrice === 'number' && isFinite(avgPrice) && avgPrice > 0 ? avgPrice : null;
  const chartHi = n >= 2 ? Math.max(...highs.slice(0, n)) : 0;
  const chartLo = n >= 2 ? Math.min(...lows.slice(0, n)) : 0;
  const avgInView = avg !== null && n >= 2 && avg >= chartLo && avg <= chartHi;
  const avgLabel = PAPER_MARKETS[market].leveraged ? '진입가' : '평단';
  const avgVsLast = avg !== null && n >= 2 ? ((closes[n - 1] - avg) / avg) * 100 : null;

  const candles: Candle[] = [];
  for (let i = 0; i < n; i++) {
    candles.push({
      // 폰 가로폭이 좁아 연도는 뺀다(MM/DD) — 시세 탭 차트와 같은 표기다.
      // 못 읽은 봉은 빈 라벨로 둔다. 날짜가 아예 없으면 예전처럼 축이 비어 있다.
      time: shortDate(dates[i] ?? ''),
      open: opens[i],
      high: highs[i],
      low: lows[i],
      close: closes[i],
      volume: volumes[i] ?? 0,
    });
  }

  return (
    <View style={styles.card}>
      <TouchableOpacity
        onPress={() => setOpen((v) => !v)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={styles.head}
        activeOpacity={0.7}
      >
        <Text style={styles.headTitle}>
          일봉 차트
          {!!code && <Text style={styles.headCode}>  {code}</Text>}
        </Text>
        <Text style={styles.headToggle}>{open ? '접기 ▲' : '펼치기 ▼'}</Text>
      </TouchableOpacity>

      {open && (
        <View style={styles.body}>
          {!code && <Text style={styles.note}>종목을 선택해 주세요.</Text>}

          {!!code && (
            <View style={styles.rangeRow}>
              {RANGES.map((r) => (
                <TouchableOpacity
                  key={r.days}
                  onPress={() => setDays(r.days)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: days === r.days }}
                  style={[styles.rangeBtn, days === r.days && styles.rangeBtnOn]}
                >
                  <Text
                    style={[styles.rangeText, days === r.days && styles.rangeTextOn]}
                  >
                    {r.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          {loading && (
            <View style={styles.stateBox}>
              <ActivityIndicator color={Colors.textMuted} />
              <Text style={styles.note}>일봉을 불러오는 중…</Text>
            </View>
          )}

          {/* 통신 자체가 실패한 경우 — 사유를 그대로 띄우고 다시 시도할 길을 준다 */}
          {!loading && !!errMsg && (
            <View style={styles.stateBox}>
              <Text style={styles.note}>{errMsg}</Text>
              <TouchableOpacity
                onPress={() => setRetryKey((k) => k + 1)}
                accessibilityRole="button"
                style={styles.rangeBtn}
              >
                <Text style={styles.rangeText}>다시 시도</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* 백엔드가 "없다" 고 답한 경우 — 그 사유가 통신 실패보다 정확하다 */}
          {!loading && !errMsg && chart && !chart.available && (
            <Text style={styles.note}>
              {chart.reason || '일봉 데이터를 제공하지 않는 자산군입니다.'}
            </Text>
          )}

          {/* 봉이 왔지만 그릴 만큼이 아닌 경우 — 점 하나로 추세를 만들지 않는다 */}
          {!loading && !errMsg && chart?.available && n < 2 && (
            <Text style={styles.note}>
              그릴 수 있는 일봉이 {n}개뿐입니다 — 구간을 늘려 보세요.
            </Text>
          )}

          {!loading && !errMsg && chart?.available && n >= 2 && (
            <>
              <CandleChart
                data={candles}
                height={300}
                refLine={avgInView && avg !== null ? { price: avg, label: avgLabel } : null}
              />
              <LastBarNote last={dates[n - 1] ?? ''} />
              {avg !== null && (
                <Text style={styles.footnote}>
                  내 {avgLabel} <Text style={styles.avgValue}>{paperMoney(avg, market)}</Text>
                  {avgVsLast !== null && isFinite(avgVsLast) &&
                    ` · 마지막 봉 종가가 ${avgVsLast >= 0 ? '+' : ''}${avgVsLast.toFixed(2)}%`}
                  {!avgInView && ' · 이 구간의 고·저 밖이라 선은 그리지 않습니다'}
                </Text>
              )}
              <Text style={styles.footnote}>
                일봉 {n}개 · 거래소·상장소가 공시한 값 그대로입니다.
              </Text>
            </>
          )}
        </View>
      )}
    </View>
  );
}

/** 봉 배열과 길이를 맞춘 날짜만 남긴다. 하나도 못 읽으면 빈 배열. */
function usableDates(dates: string[], n: number): string[] {
  if (dates.length < n) return [];
  const slice = dates.slice(0, n);
  return slice.some((d) => d) ? slice : [];
}

/** `2026-08-25` → `08/25`. 형식이 다르면 라벨을 비운다(지어내지 않는다). */
function shortDate(d: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d.slice(5).replace('-', '/') : '';
}

/**
 * '마지막 봉' 줄.
 *
 * ★왜 있나★ 차트만 보면 맨 오른쪽 봉이 **오늘인지 사흘 전인지 알 수 없다.**
 * 주말·휴장·데이터 지연이면 며칠 전 봉이 마지막인데, 고객은 그걸 오늘 값으로
 * 읽고 주문을 넣는다(실측 2026-08-26 기준 AAPL 마지막 봉 = 08-25).
 * 데스크톱 `PaperCandleChart` 의 같은 줄과 문구·기준을 맞춘다 —
 * 같은 계좌를 폰과 PC 에서 보는데 화면이 서로 다른 말을 하면 안 된다.
 */
function LastBarNote({ last }: { last: string }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(last)) return null;

  // 날짜만 비교한다(자정 기준). 시각을 섞으면 하루가 왔다갔다 한다.
  const today = new Date();
  const t0 = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const [y, m, d] = last.split('-').map(Number);
  const gap = Math.round((t0 - Date.UTC(y, m - 1, d)) / 86_400_000);
  // 앞선 날짜(거래소 UTC 봉이 국내 날짜보다 앞설 수 있다)는 '며칠 전' 을 붙이지 않는다.
  const ago = gap === 0 ? '오늘' : gap > 0 ? `${gap}일 전` : '';

  return (
    <Text style={styles.footnote}>
      마지막 봉 {last}
      {!!ago && ` · ${ago}`}
      {gap >= 2 && (
        <Text style={styles.staleWarn}> · 최신 거래일이 아닐 수 있습니다</Text>
      )}
    </Text>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    marginBottom: Spacing.sm,
    overflow: 'hidden',
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  headTitle: {
    color: Colors.textPrimary,
    fontSize: FontSize.sm,
    fontWeight: FontWeight.semibold,
  },
  headCode: { color: Colors.textMuted, fontSize: FontSize.xs },
  headToggle: { color: Colors.textMuted, fontSize: FontSize.xs },
  body: { paddingHorizontal: Spacing.sm, paddingBottom: Spacing.md, gap: Spacing.sm },
  rangeRow: { flexDirection: 'row', gap: Spacing.xs, paddingHorizontal: Spacing.xs },
  rangeBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.sm,
    backgroundColor: Colors.inputBg,
  },
  rangeBtnOn: { backgroundColor: Colors.info },
  rangeText: { color: Colors.textMuted, fontSize: FontSize.xs },
  rangeTextOn: { color: Colors.textPrimary, fontWeight: FontWeight.semibold },
  stateBox: { alignItems: 'center', gap: Spacing.xs, paddingVertical: Spacing.md },
  note: {
    color: Colors.textMuted,
    fontSize: FontSize.xs,
    paddingHorizontal: Spacing.xs,
    textAlign: 'center',
  },
  footnote: {
    color: Colors.textMuted,
    fontSize: FontSize.xxs,
    paddingHorizontal: Spacing.xs,
  },
  /* 오래된 봉 경고 — 주의색. 사실(날짜)과 경고를 한 줄 안에서 구분한다. */
  staleWarn: { color: Colors.warning },
  /* 평단 값 — 차트 위 기준선과 같은 색으로 묶어 준다. 손익 색이 아니다. */
  avgValue: { color: Colors.chartRefLine, fontWeight: FontWeight.semibold },
});

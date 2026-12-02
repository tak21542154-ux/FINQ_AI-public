/**
 * 모의투자 성과 — 간편 모의투자(`/api/paper-trading`) 실현 통계.
 *
 * ★기존 화면을 대체하지 않는다★
 *   · paper-account.tsx  — 간편 모의 매매
 *   · mock-trading.tsx   — 인스턴스 기반 모의
 *   · paper-stats.tsx    — 실전 모의(오토리서치) 일별 통계
 *   이 화면은 위와 별개의 성과 조회다.
 *
 * ★§178 — 가짜 성과 금지★
 *   · reliable === false 이면 승률을 단정하지 않는다(표본 부족 경고를 크게).
 *   · win_rate === null 은 "승률 0%" 가 아니다 — 청산 거래 없음.
 *   · profit_factor === null 은 무한대가 아니다 — 손실이 없어 정의 불가.
 *   · max_drawdown_pct === null 은 계산 데이터가 없다는 뜻.
 *   · 자산곡선은 실제 ts 로 그린다. 균등 간격인 척 보간하지 않는다.
 *   · API 실패 시 빈 상태 + 사유. 더미 숫자로 채우지 않는다.
 */
import React, { useEffect, useRef, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { Stack, router } from 'expo-router';
import { Colors, FontSize, FontWeight, Radius, Spacing } from '@/constants/colors';
import { EmptyState, Skeleton } from '@/src/ui';
import api, {
  type MyPaperPerformance,
  type PaperMarket,
  PAPER_MARKETS,
  paperMoney,
} from '../src/api/client';
import PaperPerformanceCurve from '../src/ui/PaperPerformanceCurve';
import { apiErrorText } from '../src/lib/apiErrorText';
import {
  DEFAULT_PAPER_MARKET,
  getLastPaperMarket,
  restoredMarketNote,
  restoredPaperMarket,
} from '../src/lib/lastPaperMarket';
import {
  paperAccountLinkLabel,
  paperAccountPathFor,
  showsPracticeLink,
} from '../src/lib/paperPracticeTarget';
import { scaledLineHeight } from '../src/lib/scaledLineHeight';
import { PAPER_PERFORMANCE_INFO_LINE_HEIGHTS } from '../src/lib/paperPerformanceInfoLineHeight';
import { PAPER_PERFORMANCE_LEAD_LINE_HEIGHTS } from '../src/lib/paperPerformanceLeadLineHeight';
import { PAPER_PERFORMANCE_DISCLAIMER_LINE_HEIGHTS } from '../src/lib/paperPerformanceDisclaimerLineHeight';
import { PAPER_PERFORMANCE_WARN_LINE_HEIGHTS } from '../src/lib/paperPerformanceWarnLineHeight';
import { PAPER_PERFORMANCE_METRIC_LINE_HEIGHTS } from '../src/lib/paperPerformanceMetricLineHeight';
import { PAPER_PERFORMANCE_COUNT_NOTE_LINE_HEIGHTS } from '../src/lib/paperPerformanceCountNoteLineHeight';

// 이 화면은 자산군을 바꿔가며 본다. 달러 계좌(해외주식·글로벌 현물/선물)에
// '원' 을 붙이면 화면이 거짓말을 한다 — 자산군 통화를 따르는 paperMoney 를 쓴다.

function winRateView(p: MyPaperPerformance): { value: string; sub: string; caution: boolean } {
  if (p.win_rate === null) {
    return {
      value: '—',
      sub: '청산 거래가 없어 승률을 계산할 수 없습니다',
      caution: true,
    };
  }
  if (!p.reliable) {
    return {
      value: '단정 불가',
      sub: `참고 ${p.win_rate.toFixed(1)}% · 청산 ${p.closed_trades}건 (표본 부족)`,
      caution: true,
    };
  }
  return {
    value: `${p.win_rate.toFixed(1)}%`,
    sub: `${p.wins}승 / ${p.losses}패`,
    caution: false,
  };
}

function profitFactorView(p: MyPaperPerformance): { value: string; sub: string } {
  if (p.profit_factor === null) {
    return {
      value: '정의 불가',
      sub: '손실 거래가 없어 손익비를 계산할 수 없습니다',
    };
  }
  return {
    value: p.profit_factor.toFixed(2),
    sub: p.reliable ? '총이익 ÷ 총손실' : '참고값 · 표본 부족',
  };
}

function returnRateView(p: MyPaperPerformance): { value: string; sub: string } {
  if (p.realized_pnl_rate === null) {
    return { value: '—', sub: '시드 정보가 없어 계산할 수 없습니다' };
  }
  return {
    value: `${p.realized_pnl_rate > 0 ? '+' : ''}${p.realized_pnl_rate.toFixed(2)}%`,
    // 금액만으로는 계좌 크기가 다른 자산군끼리 비교가 안 된다.
    sub: '시드 대비 · 청산 기준',
  };
}

function periodView(p: MyPaperPerformance): { value: string; sub: string } {
  if (p.days_active === null) {
    return { value: '—', sub: '아직 거래가 없습니다' };
  }
  // "3일 해보고 승률 70%" 와 "3개월 해보고 55%" 는 전혀 다른 이야기다.
  return { value: `${p.days_active}일째`, sub: '첫 거래부터' };
}

function trendView(p: MyPaperPerformance): { value: string; sub: string; caution: boolean } {
  if (p.recent_win_rate === null || p.win_rate === null) {
    return {
      value: '—',
      sub: '표본이 부족해 추세를 말할 수 없습니다',
      caution: true,
    };
  }
  // ★해석은 붙이지 않는다★ "좋아지고 있습니다" 라고 화면이 말하면 투자자문이 된다.
  // 최근과 전체를 나란히 놓고 판단은 고객이 한다.
  return {
    value: `${p.recent_win_rate.toFixed(1)}%`,
    sub: `최근 절반 · 전체 ${p.win_rate.toFixed(1)}%`,
    caution: false,
  };
}

function mddView(p: MyPaperPerformance): { value: string; sub: string } {
  if (p.max_drawdown_pct === null) {
    return {
      value: '—',
      sub: '평가가 온전한 시점이 없어 계산할 수 없습니다',
    };
  }
  // ★'우리가 본 최저점' 이라는 사실을 숨기지 않는다★ 화면을 자주 안 열면
  //   실제보다 작게 나온다 — 실전보다 좋아 보이는 방향이다.
  // ★백엔드 문구를 그대로 쓴다★ 여기에 같은 뜻을 하드코딩해 두면, 백엔드 설명이
  //   바뀌었을 때 화면만 옛말을 하게 된다. 안내문이 조용히 낡는 그 문제다.
  return {
    value: `${p.max_drawdown_pct.toFixed(2)}%`,
    sub: p.notice_mdd
      || (p.mdd_sampled ? '화면을 연 시점 기준 · 그 사이 더 깊은 하락은 미반영'
                        : '평가 누락 시점 제외'),
  };
}

export default function PaperPerformanceScreen() {
  const { width, fontScale } = useWindowDimensions();
  /**
   * ★마지막으로 «연습한» 자산군으로 연다 (조각 ㋐-2ᵃ¹ᵃ‴¹ᵐ³ᵃ³ᵈ⁴ᵃ)★
   * 간편 모의투자 계좌는 자산군마다 **따로** 저장된다(`_row(user_id, market)`).
   * 이 화면은 언제나 `'kr_stock'` 으로 열려, 코인만 연습한 고객은 손대지 않은
   * 국내주식 계좌의 「거래 없음」을 먼저 보고 매번 칸을 다시 눌러야 했다.
   *
   * ★읽기만 하고 «적지» 않는다★ 여기서 칸을 바꾸는 것은 「어디서 잘하나」를
   * 둘러보는 일이지 연습한 것이 아니다. 둘러본 칸을 기억에 적으면 다음에 여는
   * «모의투자 (간편)» 이 연습하지도 않은 칸으로 열린다 — 그래서
   * `rememberLastPaperMarket` 은 이 화면에서 **0건**이다.
   */
  const [market, setMarket] = useState<PaperMarket>(DEFAULT_PAPER_MARKET);
  /** 되살린 답이 오기 전에 고객이 이미 칸을 눌렀으면 기억을 버린다. */
  const pickedRef = useRef(false);
  /**
   * 기억 때문에 «고객이 안 고른» 칸으로 열렸으면 그 칸. 아니면 `null`.
   * 세그먼트를 직접 누르는 순간 지운다 — 그때부터는 스스로 고른 칸이다.
   */
  const [restoredMarket, setRestoredMarket] = useState<PaperMarket | null>(null);
  const [data, setData] = useState<MyPaperPerformance | null>(null);
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let alive = true;
    void getLastPaperMarket().then((remembered) => {
      if (!alive) return;
      const next = restoredPaperMarket({
        remembered,
        current: market,
        picked: pickedRef.current,
      });
      if (next === null) return;
      // 칸이 바뀌면 앞 칸의 숫자를 그대로 두지 않는다 — 새 칸 이름 아래에
      // 다른 계좌의 성과가 서 있으면 화면이 거짓말을 한다(§178).
      setData(null);
      setMarket(next);
      setRestoredMarket(next);
    });
    return () => { alive = false; };
    // 뜰 때 한 번만 — 뒤의 칸 바꾸기는 아래 세그먼트가 맡는다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let alive = true;
    if (!data) setLoading(true);
    setLoadError('');
    api.getMyPaperPerformance(market)
      .then((r) => {
        if (!alive) return;
        setData(r.data);
        setLoadError('');
      })
      .catch((e: unknown) => {
        if (!alive) return;
        const msg = apiErrorText(e, '모의투자 성과를 불러오지 못했습니다.');
        setData(null);
        setLoadError(msg);
      })
      .finally(() => {
        if (!alive) return;
        setLoading(false);
        setRefreshing(false);
      });
    return () => { alive = false; };
  }, [market, reloadKey]);

  const onRefresh = () => {
    setRefreshing(true);
    setReloadKey((k) => k + 1);
  };

  const wr = data ? winRateView(data) : null;
  const pf = data ? profitFactorView(data) : null;
  const mdd = data ? mddView(data) : null;
  const rr = data ? returnRateView(data) : null;
  const period = data ? periodView(data) : null;
  const trend = data ? trendView(data) : null;
  const chartW = Math.max(width - Spacing.lg * 2 - Spacing.md * 2, 240);
  const restoredNote = restoredMarketNote(restoredMarket);

  return (
    <>
      <Stack.Screen options={{ title: '모의투자 성과' }} />
      <ScrollView
        style={styles.screen}
        contentContainerStyle={{ padding: Spacing.lg, paddingBottom: 48 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={Colors.textMuted}
          />
        }
      >
        <Text
          style={[
            styles.lead,
            {
              lineHeight: scaledLineHeight(
                PAPER_PERFORMANCE_LEAD_LINE_HEIGHTS.lead,
                fontScale,
              ),
            },
          ]}
        >
          간편 모의투자 계좌의 실현 성과입니다. 실제 주문은 나가지 않으며, 수익을 보장하지 않습니다.
        </Text>

        <View style={styles.segment}>
          {(Object.keys(PAPER_MARKETS) as PaperMarket[]).map((m) => (
            <TouchableOpacity
              key={m}
              onPress={() => {
                pickedRef.current = true;
                setRestoredMarket(null);
                if (m === market) return;
                setData(null);
                setMarket(m);
              }}
              style={[styles.segItem, market === m && styles.segOn]}
            >
              <Text style={[styles.segText, market === m && styles.segTextOn]}>
                {PAPER_MARKETS[m].label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {restoredNote !== '' && (
          <View style={styles.infoCard}>
            <Text
              style={[
                styles.infoText,
                {
                  lineHeight: scaledLineHeight(
                    PAPER_PERFORMANCE_INFO_LINE_HEIGHTS.infoText,
                    fontScale,
                  ),
                },
              ]}
            >
              {restoredNote}
            </Text>
          </View>
        )}

        {loading && (
          <View style={styles.skelWrap}>
            <Skeleton width="100%" height={72} radius={Radius.md} />
            <Skeleton width="100%" height={120} radius={Radius.md} />
            <Skeleton width="100%" height={200} radius={Radius.md} />
          </View>
        )}

        {!loading && loadError !== '' && (
          <EmptyState
            icon="cloud-offline-outline"
            title="성과를 불러오지 못했습니다"
            description={`${loadError} 예시 숫자로 채우지 않습니다.`}
            actionLabel="다시 시도"
            onAction={() => setReloadKey((k) => k + 1)}
          />
        )}

        {!loading && data && (
          <>
            {!data.reliable && (
              <View style={styles.warnCard}>
                <Text style={styles.warnTitle}>승률을 실력으로 읽지 마세요</Text>
                <Text
                  style={[
                    styles.warnBody,
                    {
                      lineHeight: scaledLineHeight(
                        PAPER_PERFORMANCE_WARN_LINE_HEIGHTS.warnBody,
                        fontScale,
                      ),
                    },
                  ]}
                >
                  {data.notice || '청산 건수가 적어 승률·손익비를 단정할 수 없습니다.'}
                </Text>
              </View>
            )}

            {data.excludes_open_positions && (
              <View style={styles.infoCard}>
                <Text
                  style={[
                    styles.infoText,
                    {
                      lineHeight: scaledLineHeight(
                        PAPER_PERFORMANCE_INFO_LINE_HEIGHTS.infoText,
                        fontScale,
                      ),
                    },
                  ]}
                >
                  {data.notice_open || '보유 중 종목은 승률에서 제외됩니다.'}
                </Text>
              </View>
            )}

            <View style={styles.grid}>
              <Metric
                label="승률"
                value={wr!.value}
                sub={wr!.sub}
                caution={wr!.caution}
              />
              <Metric label="손익비" value={pf!.value} sub={pf!.sub} caution={data.profit_factor === null} />
              <Metric
                label="최대낙폭"
                value={mdd!.value}
                sub={mdd!.sub}
                caution={data.max_drawdown_pct === null}
                color={
                  data.max_drawdown_pct != null && data.max_drawdown_pct < 0
                    ? Colors.loss
                    : undefined
                }
              />
              <Metric
                label="실현손익"
                value={paperMoney(data.realized_pnl, market)}
                sub="청산된 매도 기준"
                color={data.realized_pnl > 0 ? Colors.profit : data.realized_pnl < 0 ? Colors.loss : undefined}
              />
              {/* 금액만으로는 계좌 크기가 다른 자산군끼리 비교가 안 된다 — %도 준다 */}
              <Metric
                label="실현 수익률"
                value={rr!.value}
                sub={rr!.sub}
                caution={data.realized_pnl_rate === null}
                color={
                  data.realized_pnl_rate != null && data.realized_pnl_rate !== 0
                    ? (data.realized_pnl_rate > 0 ? Colors.profit : Colors.loss)
                    : undefined
                }
              />
              {/* "3일 해보고 70%" 와 "3개월 해보고 55%" 는 전혀 다른 이야기다 */}
              <Metric
                label="연습 기간"
                value={period!.value}
                sub={period!.sub}
                caution={data.days_active === null}
              />
              {/* 최근과 전체를 나란히 — 해석은 고객이 한다(§178, 조언 아님) */}
              <Metric
                label="최근 절반 승률"
                value={trend!.value}
                sub={trend!.sub}
                caution={trend!.caution}
              />
              <Metric
                label="평균 이익"
                value={data.wins > 0 ? paperMoney(data.avg_win, market) : '—'}
                sub={data.wins > 0 ? `${data.wins}건 평균` : '이익 청산 없음'}
              />
              <Metric
                label="평균 손실"
                value={data.losses > 0 ? paperMoney(data.avg_loss, market) : '—'}
                sub={data.losses > 0 ? `${data.losses}건 평균` : '손실 청산 없음'}
              />
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>청산 건수</Text>
              <Text style={styles.countLine}>
                청산 {data.closed_trades} · 승 {data.wins} · 패 {data.losses}
              </Text>
              {/*
                ★통계는 전체, 목록은 잘린다★ 승률·손익 집계는 누적이라 전체를
                세지만 거래내역 목록은 상한까지만 보관한다. 밝히지 않으면 고객이
                목록을 세어 보고 숫자가 안 맞는다고 느낀다.
              */}
              {data.history_truncated && (
                <Text
                  style={[
                    styles.countNote,
                    {
                      lineHeight: scaledLineHeight(
                        PAPER_PERFORMANCE_COUNT_NOTE_LINE_HEIGHTS.countNote,
                        fontScale,
                      ),
                    },
                  ]}
                >
                  통계는 전체 기준입니다. 거래내역 목록은 최근
                  {data.trades_kept ? ` ${data.trades_kept.toLocaleString()}건` : ' 일부'}
                  만 보관합니다.
                </Text>
              )}
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>자산 추이</Text>
              <PaperPerformanceCurve
                points={data.equity_curve ?? []}
                seedCash={data.seed_cash}
                width={chartW}
                currency={PAPER_MARKETS[market].currency}
                moneyText={(v) => paperMoney(v, market)}
              />
            </View>

          </>
        )}

        {/*
          ★보고 있던 칸을 그대로 데려간다 (조각 ㋐-2ᵃ¹ᵃ‴¹ᵐ³ᵃ³ᵈ⁴ᵃ²)★
          종전에는 파라미터 없이 `/paper-account` 로만 보냈다. 그러면 받는 쪽
          `initialPaperMarket(undefined)` 이 `restore: true` 를 주어 **기기에
          기억된 칸**(없으면 국내주식)으로 열린다 — 코인 성과를 보다 눌러도
          국내주식 연습창이 뜨는 일이 그래서 났다. 경로·글자는 「모의투자 매매」의
          [빠진 계좌] 버튼과 **같은 한 벌**을 쓴다.

          ★조회가 실패해도 이 길은 남는다 (조각 ㋐-2ᵃ¹ᵃ‴¹ᵐ³ᵃ³ᵈ⁴ᵃ²¹)★
          종전에는 이 버튼이 바로 위 `{!loading && data && (…)}` **안**에 있어,
          성과를 못 받아 온 회차에는 화면에 [다시 시도] 뿐이고 **연습으로 가는
          길이 0곳**이었다. `EmptyState` 는 액션을 한 자리만 받으므로(소스로 셌다)
          그 자리는 [다시 시도] 가 그대로 갖고, 이 버튼은 그 **밖**에·성공 때와
          **같은 자리**(맨 아래)에 선다 — 자리를 옮기면 같은 버튼으로 안 읽힌다.
          언제 보이는지는 `showsPracticeLink` 한 벌이 정한다.
        */}
        {showsPracticeLink({ loading, hasData: data !== null, loadError }) && (
          <TouchableOpacity
            style={styles.linkBtn}
            onPress={() => router.push(paperAccountPathFor(market) as any)}
            accessibilityRole="button"
            accessibilityLabel={`${paperAccountLinkLabel(market)} 에서 연습하기`}
          >
            <Text style={styles.linkText}>{paperAccountLinkLabel(market)} 에서 연습하기</Text>
          </TouchableOpacity>
        )}

        <View style={styles.disclaimer}>
          <Text
            style={[
              styles.disclaimerText,
              {
                lineHeight: scaledLineHeight(
                  PAPER_PERFORMANCE_DISCLAIMER_LINE_HEIGHTS.disclaimerText,
                  fontScale,
                ),
              },
            ]}
          >
            모의투자 기록이며 실제 매매 결과가 아닙니다. 시스템 트레이딩 연습용이며 수익·원금을 보장하지 않습니다.
          </Text>
        </View>
      </ScrollView>
    </>
  );
}

function Metric({
  label, value, sub, caution, color,
}: {
  label: string;
  value: string;
  sub: string;
  caution?: boolean;
  color?: string;
}) {
  // 큰글씨 고객 — 이 칸의 사유 줄도 배율만큼 줄 높이를 같이 키운다
  // (`lib/paperPerformanceMetricLineHeight`). 화면 본체와 다른 컴포넌트라 여기서 다시 읽는다.
  const { fontScale } = useWindowDimensions();
  return (
    <View style={styles.metric}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text
        style={[
          styles.metricValue,
          caution && styles.metricCaution,
          color ? { color } : null,
        ]}
        numberOfLines={2}
      >
        {value}
      </Text>
      <Text
        style={[
          styles.metricSub,
          {
            lineHeight: scaledLineHeight(
              PAPER_PERFORMANCE_METRIC_LINE_HEIGHTS.metricSub,
              fontScale,
            ),
          },
        ]}
      >
        {sub}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  /**
   * ★줄 높이는 여기 적지 않는다★ 그리는 자리가
   * `PAPER_PERFORMANCE_LEAD_LINE_HEIGHTS.lead` 를 배선한다
   * (`src/lib/paperPerformanceLeadLineHeight.ts`). 두 곳에 적으면 값이 갈린다.
   */
  lead: {
    color: Colors.textMuted,
    fontSize: FontSize.xxs,
    marginBottom: Spacing.md,
  },
  segment: { flexDirection: 'row', gap: 6, marginBottom: Spacing.md },
  segItem: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    backgroundColor: Colors.inputBg,
  },
  segOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  segText: { color: Colors.textMuted, fontSize: FontSize.xs, fontWeight: FontWeight.semibold },
  segTextOn: { color: Colors.textPrimary },
  skelWrap: { gap: Spacing.md },
  warnCard: {
    backgroundColor: Colors.warningBg,
    borderWidth: 1,
    borderColor: Colors.warningBorder,
    borderRadius: Radius.md,
    padding: Spacing.lg,
    marginBottom: Spacing.sm,
  },
  warnTitle: {
    color: Colors.warning,
    fontSize: FontSize.sm,
    fontWeight: FontWeight.bold,
    marginBottom: 4,
  },
  /**
   * ★줄 높이는 여기 적지 않는다★ 그리는 자리가
   * `PAPER_PERFORMANCE_WARN_LINE_HEIGHTS.warnBody` 를 배선한다
   * (`src/lib/paperPerformanceWarnLineHeight.ts`). 두 곳에 적으면 값이 갈린다.
   */
  warnBody: { color: Colors.textPrimary, fontSize: FontSize.xs },
  infoCard: {
    backgroundColor: Colors.infoBg,
    borderWidth: 1,
    borderColor: Colors.infoBorder,
    borderRadius: Radius.md,
    padding: Spacing.md,
    marginBottom: Spacing.sm,
  },
  /**
   * ★줄 높이는 여기 적지 않는다★ 부르는 자리 **둘**이
   * `PAPER_PERFORMANCE_INFO_LINE_HEIGHTS.infoText` 를 배선한다
   * (`src/lib/paperPerformanceInfoLineHeight.ts`). 두 곳에 적으면 값이 갈린다.
   */
  infoText: { color: Colors.textSecondary, fontSize: FontSize.xxs },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    marginBottom: Spacing.sm,
  },
  metric: {
    width: '48%',
    flexGrow: 1,
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
  },
  metricLabel: { color: Colors.textMuted, fontSize: FontSize.xxs, marginBottom: 4 },
  metricValue: {
    color: Colors.textPrimary,
    fontSize: FontSize.lg,
    fontWeight: FontWeight.bold,
  },
  metricCaution: { color: Colors.warning, fontSize: FontSize.md },
  /**
   * ★줄 높이는 여기 적지 않는다★ 그리는 자리가
   * `PAPER_PERFORMANCE_METRIC_LINE_HEIGHTS.metricSub` 를 배선한다
   * (`src/lib/paperPerformanceMetricLineHeight.ts`). 두 곳에 적으면 값이 갈린다.
   */
  metricSub: { color: Colors.textMuted, fontSize: FontSize.xxs, marginTop: 4 },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    padding: Spacing.md,
    marginBottom: Spacing.sm,
  },
  cardTitle: {
    color: Colors.textSecondary,
    fontSize: FontSize.xs,
    fontWeight: FontWeight.semibold,
    marginBottom: Spacing.sm,
  },
  /**
   * ★줄 높이는 여기 적지 않는다★ 그리는 자리가
   * `PAPER_PERFORMANCE_COUNT_NOTE_LINE_HEIGHTS.countNote` 를 배선한다
   * (`src/lib/paperPerformanceCountNoteLineHeight.ts`). 두 곳에 적으면 값이 갈린다.
   */
  countNote: {
    color: Colors.textMuted,
    fontSize: 11,
    marginTop: 6,
  },
  countLine: { color: Colors.textPrimary, fontSize: FontSize.sm },
  linkBtn: { alignItems: 'center', paddingVertical: 14 },
  linkText: { color: Colors.info, fontSize: FontSize.xs, fontWeight: FontWeight.semibold },
  disclaimer: { marginTop: Spacing.md, paddingHorizontal: Spacing.xs },
  /**
   * ★줄 높이는 여기 적지 않는다★ 그리는 자리가
   * `PAPER_PERFORMANCE_DISCLAIMER_LINE_HEIGHTS.disclaimerText` 를 배선한다
   * (`src/lib/paperPerformanceDisclaimerLineHeight.ts`). 두 곳에 적으면 값이 갈린다.
   */
  disclaimerText: { color: Colors.textMuted, fontSize: FontSize.xxs },
});

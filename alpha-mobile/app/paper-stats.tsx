// 📊 실전 모의투자 상세 통계 (v9.2)
// 일별 손익 막대 차트 + 종목별 기여도 + 누적 통계 카드

import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  useWindowDimensions,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors, FontSize, FontWeight, Spacing, Radius } from '@/constants/colors';
import { Skeleton } from '@/src/ui';
import api, { type PaperStatsResp, type PaperAccuracyResp } from '../src/api/client';
import BarChart from '../src/ui/BarChart';
import { paperStatsLoadState, settle } from '../src/lib/paperStatsLoadState';
import { scaledLineHeight } from '../src/lib/scaledLineHeight';
import { PAPER_STATS_LINE_HEIGHTS } from '../src/lib/paperStatsLineHeights';
import { PAPER_ACCURACY_FALLBACK_NOTE } from '../src/lib/paperAccuracyNote';

type AssetClass = 'kospi' | 'crypto';

// ★§178 정직 원칙 — `buildDemoStats()` / `buildDemoAccuracy()` 제거됨★
//   과거엔 조회 실패 시 **가짜 모의투자 성과**를 표시했다(샤프 1.42, 승률 54.36%,
//   MDD 2.18%, 종목별 추정손익 187,000원 등 + sin 곡선으로 만든 일별 손익).
//   실행된 적 없는 모의투자 실적처럼 보이던 것 — 조회 실패는 실패로 표시한다.

function fmtHold(sec: number): string {
  if (sec <= 0) return '-';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

export default function PaperStatsScreen() {
  const router = useRouter();
  // 면책 상자와 §178 사유 문장의 줄 높이를 글씨 배율만큼 같이 키운다 — ★두 자리 다
  //   밑수가 1.4545 라 **115% 부터** 붙는다(`src/lib/paperStatsLineHeights` 머리주석).
  //   형제 `app/paper-trading.tsx` 와 같은 띠지만 글귀·폭·게이트가 달라 **다른 한 벌**이다.
  const { fontScale } = useWindowDimensions();
  const disclaimerLH = {
    lineHeight: scaledLineHeight(PAPER_STATS_LINE_HEIGHTS.disclaimerText, fontScale),
  };
  const errorDescLH = {
    lineHeight: scaledLineHeight(PAPER_STATS_LINE_HEIGHTS.errorDesc, fontScale),
  };
  // 🎯 신호 정확도가 페어 0건인 회의 사유 문장 — ★이 칸만 밑수가 1.5 라 **130% 부터**
  //   붙는다(위 둘은 1.4545 · 115% 부터). 글귀는 서버가 던지고, 서버가 실제로 주는 두
  //   갈래는 115% 부터 두 줄이다(같은 머리주석에 실측이 있다).
  const accNoteLH = {
    lineHeight: scaledLineHeight(PAPER_STATS_LINE_HEIGHTS.accNoteText, fontScale),
  };
  const [asset, setAsset] = useState<AssetClass>('kospi');
  const [stats, setStats] = useState<PaperStatsResp | null>(null);
  const [accuracy, setAccuracy] = useState<PaperAccuracyResp | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<{ title: string; desc: string } | null>(null);

  const load = useCallback(async () => {
    // ★두 요청은 서로 다른 엔드포인트다 — 한쪽 실패로 다른 쪽을 버리지 않는다★
    // `/api/ai/paper/stats` 와 `/api/ai/paper/accuracy` 는 라우트도 계산 모듈도
    // 따로다(`ai_paper_trading.py:46~58`). 예전에는 `Promise.all` + `catch` 라
    // 정확도만 막혀도 이미 받아 온 누적 통계까지 통째로 지웠다(§178).
    const [s, a] = await Promise.all([
      settle(api.getPaperStats(asset, 30).then((r) => r.data)),
      settle(api.getPaperAccuracy(asset).then((r) => r.data)),
    ]);
    const st = paperStatsLoadState<PaperStatsResp, PaperAccuracyResp>({ stats: s, accuracy: a });
    // ★§178★ 가짜 성과로 대체하지 않는다 — 받은 것만 그리고 못 받은 것은 사유를 낸다.
    setStats(st.stats);
    setAccuracy(st.accuracy);
    setLoadError(st.errorTitle ? { title: st.errorTitle, desc: st.errorDesc ?? '' } : null);
    setLoading(false);
  }, [asset]);

  useEffect(() => { load(); }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  if (loading) {
    return (
      <View style={styles.container}>
        <View style={styles.header}>
          <View style={styles.backBtn}>
            <Ionicons name="chevron-back" size={22} color={Colors.textPrimary} />
          </View>
          <Text style={styles.headerTitle}>📊 모의투자 상세 통계</Text>
          <View style={{ width: 30 }} />
        </View>
        <View style={styles.tabRow}>
          {[0, 1].map((i) => (
            <Skeleton key={i} width="48%" height={38} radius={Radius.sm} />
          ))}
        </View>
        <View style={styles.statGrid}>
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} width="48%" height={62} radius={Radius.sm} />
          ))}
        </View>
        <View style={{ paddingHorizontal: Spacing.lg, marginTop: Spacing.lg }}>
          <Skeleton width="100%" height={180} radius={Radius.sm} />
        </View>
      </View>
    );
  }

  const maxContrib = Math.max(...((stats?.symbol_contribution || []).map((s) => Math.abs(s.estimated_pnl))), 1);

  return (
    <ScrollView
      style={styles.container}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />}
    >
      {/* 헤더 */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={22} color={Colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>📊 모의투자 상세 통계</Text>
        <View style={{ width: 30 }} />
      </View>

      {/* 자산군 탭 */}
      <View style={styles.tabRow}>
        {(['kospi', 'crypto'] as AssetClass[]).map((a) => (
          <TouchableOpacity
            key={a}
            style={[styles.tab, asset === a && styles.tabActive]}
            onPress={() => setAsset(a)}
          >
            <Text style={[styles.tabText, asset === a && styles.tabTextActive]}>
              {a === 'kospi' ? '🇰🇷 KOSPI' : '₿ Crypto'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* ★§178★ 조회 실패는 빈 화면이 아니라 사유를 표시한다(가짜 성과 금지). */}
      {loadError && (
        <View style={styles.errorBox}>
          <Text style={styles.errorTitle}>{loadError.title}</Text>
          <Text style={[styles.errorDesc, errorDescLH]}>{loadError.desc}</Text>
        </View>
      )}

      {/* 누적 통계 카드 */}
      {stats && (
        <>
          <Text style={styles.sectionTitle}>📈 누적 통계 (틱 기준)</Text>
          <View style={styles.statGrid}>
            <StatCard label="총 틱" value={`${stats.lifetime.ticks}`} />
            <StatCard label="Sharpe (tick)" value={stats.lifetime.sharpe_tick.toFixed(2)} />
            <StatCard label="Max DD" value={`${stats.lifetime.max_drawdown_pct.toFixed(2)}%`} />
            <StatCard
              label="승률"
              value={`${stats.lifetime.win_rate_pct.toFixed(1)}%`}
              sub={`${stats.lifetime.winning_ticks}승 / ${stats.lifetime.losing_ticks}패`}
            />
          </View>

          {/* 일별 손익 막대 */}
          <Text style={styles.sectionTitle}>📅 일별 손익 (최근 30일)</Text>
          {stats.daily_pnl.length === 0 ? (
            <Text style={styles.empty}>일별 데이터가 아직 누적되지 않았습니다.</Text>
          ) : (
            <View style={styles.chartCard}>
              <BarChart
                data={stats.daily_pnl.slice(-14).map((d) => ({
                  label: d.date.slice(5),
                  value: d.pnl_abs,
                }))}
                width={340}
                height={180}
                formatValue={(v) => `${v >= 0 ? '+' : ''}${Math.round(v / 1000)}k`}
              />
            </View>
          )}

          {/* 종목별 기여도 */}
          <Text style={styles.sectionTitle}>🎯 종목별 기여도 (30일)</Text>
          {stats.symbol_contribution.length === 0 ? (
            <Text style={styles.empty}>거래 이력이 없습니다.</Text>
          ) : (
            <View style={{ paddingHorizontal: Spacing.lg }}>
              {stats.symbol_contribution.slice(0, 10).map((s) => {
                const isProfit = s.estimated_pnl > 0;
                const widthPct = Math.min(100, Math.abs(s.estimated_pnl) / maxContrib * 100);
                return (
                  <View key={s.symbol} style={styles.contribRow}>
                    <View style={styles.contribHeader}>
                      <Text style={styles.contribSymbol}>{s.symbol}</Text>
                      <Text style={styles.contribTrades}>{s.trades}회 거래</Text>
                      <Text style={[styles.contribValue, { color: isProfit ? Colors.profit : Colors.loss }]}>
                        {isProfit ? '+' : ''}{Math.round(s.estimated_pnl).toLocaleString()}원
                      </Text>
                    </View>
                    <View style={styles.contribBarTrack}>
                      <View
                        style={[
                          styles.contribBar,
                          {
                            width: `${widthPct}%`,
                            backgroundColor: isProfit ? Colors.profit : Colors.loss,
                          },
                        ]}
                      />
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </>
      )}

      {/* 신호 정확도 — 매수/매도 페어 매칭 */}
      {accuracy && (
        <>
          <Text style={styles.sectionTitle}>🎯 신호 정확도 (매칭 거래 페어)</Text>
          {accuracy.pairs_count === 0 ? (
            <View style={styles.accNoteBox}>
              <Text style={[styles.accNoteText, accNoteLH]}>
                {accuracy.note || PAPER_ACCURACY_FALLBACK_NOTE}
              </Text>
            </View>
          ) : (
            <>
              <View style={styles.accGrid}>
                <AccCell
                  label="매칭 페어"
                  value={`${accuracy.pairs_count}`}
                  sub={`${accuracy.win_count ?? 0}승 / ${accuracy.loss_count ?? 0}패`}
                />
                <AccCell
                  label="승률"
                  value={`${(accuracy.win_rate_pct ?? 0).toFixed(1)}%`}
                  color={(accuracy.win_rate_pct ?? 0) >= 50 ? Colors.profit : Colors.loss}
                />
                <AccCell
                  label="평균 손익"
                  value={`${(accuracy.mean_pnl_pct ?? 0) >= 0 ? '+' : ''}${(accuracy.mean_pnl_pct ?? 0).toFixed(2)}%`}
                  color={(accuracy.mean_pnl_pct ?? 0) >= 0 ? Colors.profit : Colors.loss}
                />
                <AccCell
                  label="Sharpe (per trade)"
                  value={(accuracy.sharpe_proxy_per_trade ?? 0).toFixed(2)}
                />
              </View>

              <Text style={styles.accSubTitle}>🏆 Top 5 거래</Text>
              {(accuracy.best_trades ?? []).map((p, i) => (
                <View key={`top_${i}`} style={styles.accRow}>
                  <Text style={styles.accSymbol}>{p.symbol}</Text>
                  <Text style={styles.accHold}>보유 {fmtHold(p.holding_seconds)}</Text>
                  <Text style={[styles.accPnl, { color: Colors.profit }]}>
                    +{p.pnl_pct.toFixed(2)}%
                  </Text>
                </View>
              ))}

              <Text style={styles.accSubTitle}>📉 Worst 5 거래</Text>
              {(accuracy.worst_trades ?? []).map((p, i) => (
                <View key={`worst_${i}`} style={styles.accRow}>
                  <Text style={styles.accSymbol}>{p.symbol}</Text>
                  <Text style={styles.accHold}>보유 {fmtHold(p.holding_seconds)}</Text>
                  <Text style={[styles.accPnl, { color: Colors.loss }]}>
                    {p.pnl_pct.toFixed(2)}%
                  </Text>
                </View>
              ))}

              {accuracy.backtest_expectation_pct != null && (
                <View style={styles.accCompare}>
                  <Text style={styles.accCompareLabel}>
                    Backtest 기대치: {accuracy.backtest_expectation_pct.toFixed(2)}%
                  </Text>
                  <Text style={styles.accCompareLabel}>
                    실제 vs 기대 편차: {(accuracy.realized_vs_expected_diff_pct ?? 0).toFixed(2)}%
                  </Text>
                </View>
              )}
            </>
          )}
        </>
      )}

      {/* 디스클레이머 — 받은 것이 하나라도 있을 때만 붙인다 */}
      {(stats || accuracy) && (
        <View style={styles.disclaimer}>
          <Text style={[styles.disclaimerText, disclaimerLH]}>
            ⚠️ 본 통계는 모의투자(가상 자본) 기반이며 실제 매매 결과가 아닙니다.
            백테스트 챔피언 전략의 실시간 검증 목적입니다.
          </Text>
        </View>
      )}

      <View style={{ height: 40 }} />
    </ScrollView>
  );
}

function AccCell({ label, value, sub, color }: { label: string; value: string; sub?: string; color?: string }) {
  return (
    <View style={styles.accCell}>
      <Text style={styles.accCellLabel}>{label}</Text>
      <Text style={[styles.accCellValue, color ? { color } : null]}>{value}</Text>
      {sub && <Text style={styles.accCellSub}>{sub}</Text>}
    </View>
  );
}

function StatCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <View style={styles.statCard}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
      {sub && <Text style={styles.statSub}>{sub}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    paddingTop: 12, paddingBottom: 12,
    borderBottomWidth: 1, borderBottomColor: Colors.borderDark,
  },
  backBtn: { width: 30 },
  headerTitle: {
    flex: 1, textAlign: 'center',
    color: Colors.textPrimary, fontSize: FontSize.lg, fontWeight: FontWeight.bold,
  },
  tabRow: {
    flexDirection: 'row',
    paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md, gap: 8,
  },
  tab: {
    flex: 1, paddingVertical: 10,
    backgroundColor: Colors.inputBg, borderRadius: Radius.sm,
    alignItems: 'center',
  },
  tabActive: { backgroundColor: Colors.primary },
  tabText: { color: Colors.textMuted, fontSize: FontSize.sm, fontWeight: FontWeight.medium },
  tabTextActive: { color: Colors.textPrimary, fontWeight: FontWeight.bold },

  sectionTitle: {
    color: Colors.textPrimary, fontSize: FontSize.md, fontWeight: FontWeight.bold,
    paddingHorizontal: Spacing.lg, paddingTop: Spacing.lg, paddingBottom: Spacing.sm,
  },

  statGrid: {
    flexDirection: 'row', flexWrap: 'wrap', gap: 8,
    paddingHorizontal: Spacing.lg,
  },
  statCard: {
    width: '48%', padding: 12,
    backgroundColor: Colors.surface, borderRadius: Radius.sm,
  },
  statLabel: { color: Colors.textMuted, fontSize: FontSize.xs },
  statValue: { color: Colors.textPrimary, fontSize: FontSize.lg, fontWeight: FontWeight.bold, marginTop: 4 },
  statSub: { color: Colors.textMuted, fontSize: FontSize.xxs, marginTop: 2 },

  chartCard: { alignItems: 'center', paddingHorizontal: Spacing.lg },

  contribRow: { paddingVertical: 6 },
  contribHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
  contribSymbol: { color: Colors.textPrimary, fontSize: FontSize.sm, fontWeight: FontWeight.semibold, width: 80 },
  contribTrades: { color: Colors.textMuted, fontSize: FontSize.xs, flex: 1 },
  contribValue: { fontSize: FontSize.sm, fontWeight: FontWeight.bold },
  contribBarTrack: {
    height: 8, backgroundColor: Colors.inputBg, borderRadius: 4, overflow: 'hidden',
  },
  contribBar: { height: '100%', borderRadius: 4 },

  empty: { color: Colors.textMuted, fontSize: FontSize.sm, textAlign: 'center', paddingVertical: 20 },

  accNoteBox: { padding: 20, alignItems: 'center' },
  /* ★줄 높이는 여기 안 적는다★ `PAPER_STATS_LINE_HEIGHTS.accNoteText`(18) 를
     `scaledLineHeight` 로 태운다 — 두 곳에 적으면 갈린다(시험이 못 박는다). */
  accNoteText: { color: Colors.textMuted, fontSize: FontSize.sm, textAlign: 'center' },
  accGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: Spacing.lg },
  accCell: {
    width: '48%', padding: 12,
    backgroundColor: Colors.surface, borderRadius: Radius.sm,
  },
  accCellLabel: { color: Colors.textMuted, fontSize: FontSize.xs },
  accCellValue: { color: Colors.textPrimary, fontSize: FontSize.lg, fontWeight: FontWeight.bold, marginTop: 4 },
  accCellSub: { color: Colors.textMuted, fontSize: FontSize.xxs, marginTop: 2 },
  accSubTitle: {
    color: Colors.textPrimary, fontSize: FontSize.sm, fontWeight: FontWeight.semibold,
    paddingHorizontal: Spacing.lg, paddingTop: Spacing.md, paddingBottom: 4,
  },
  accRow: {
    flexDirection: 'row', alignItems: 'center',
    marginHorizontal: Spacing.lg, marginBottom: 4,
    paddingVertical: 8, paddingHorizontal: 10,
    backgroundColor: Colors.surface, borderRadius: Radius.sm, gap: 12,
  },
  accSymbol: { color: Colors.textPrimary, fontSize: FontSize.sm, fontWeight: FontWeight.semibold, flex: 1 },
  accHold: { color: Colors.textMuted, fontSize: FontSize.xs },
  accPnl: { fontSize: FontSize.sm, fontWeight: FontWeight.bold, width: 70, textAlign: 'right' },
  accCompare: {
    marginHorizontal: Spacing.lg, marginTop: 8,
    padding: 10, backgroundColor: Colors.inputBg, borderRadius: Radius.sm,
  },
  accCompareLabel: { color: Colors.textPrimary, fontSize: FontSize.xs, marginVertical: 2 },

  disclaimer: {
    marginHorizontal: Spacing.lg, marginTop: Spacing.lg,
    padding: 12, backgroundColor: Colors.inputBg, borderRadius: Radius.sm,
  },
  /* ★줄 높이는 여기 안 적는다★ 큰글씨 고객에게는 배율만큼 같이 커져야 하므로
     `src/lib/paperStatsLineHeights` 한 벌을 `scaledLineHeight` 로 태운다.
     ★밑수 1.4545(fs `FontSize.xs` 11 / lh 16)라 **115% 부터** 붙는다★
     ★폭 312★ 360 − `disclaimer` `marginHorizontal: Spacing.lg`(12)×2 → 336
     − 같은 스타일 `padding: 12`×2 → 312. 이 상자는 `border*Width` 가 **0건**이다.
     ★줄바꿈 표식 0건 · 한 토막 68자★ 100% 두 줄 → 115%·130%·145% **세 줄**
     — 형제 `app/paper-trading.tsx`(78자)는 145% 에서 **네 줄**이다. 베끼지 마라. */
  disclaimerText: { color: Colors.textMuted, fontSize: FontSize.xs },

  errorBox: {
    marginHorizontal: Spacing.lg,
    marginTop: Spacing.md,
    padding: Spacing.md,
    borderRadius: Radius.sm,
    backgroundColor: Colors.surface,
  },
  errorTitle: {
    fontSize: FontSize.sm,
    fontWeight: FontWeight.bold,
    color: Colors.textPrimary,
    marginBottom: 4,
  },
  /* ★줄 높이는 여기 안 적는다★ 위 `disclaimerText` 와 **같은 한 벌**을 쓴다.
     ★폭 320★ 360 − `errorBox` `marginHorizontal: Spacing.lg`(12)×2 → 336
     − 같은 스타일 `padding: Spacing.md`(8)×2 → 320 (`border*Width` 0건).
     ★글귀가 회마다 다르다★ 둘 다 실패한 회(61자) 100% 두 줄 → 145% 세 줄 ·
     한쪽만 실패한 회(108자) 100% 세 줄 → 145% **다섯 줄**. 사유 꼬리가 붙으면 더 는다. */
  errorDesc: {
    fontSize: FontSize.xs,
    color: Colors.textSecondary,
  },
});

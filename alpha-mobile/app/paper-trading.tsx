// 📈 실전 모의투자 (v9.2 — autoresearch 챔피언 전략을 실시간 데이터에 적용)
// 가상 1000만원 시드 → KOSPI 15분/Crypto 30분 자동 틱 → 실시간 P&L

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
import { EmptyState, Skeleton } from '@/src/ui';
import api, { type PaperSummary, type PaperTrade, type PaperEquitySnapshot } from '../src/api/client';
import EquityCurveChart from '../src/ui/EquityCurveChart';
import { useRealtimePrices } from '../src/hooks/useRealtimePrice';
import { paperTradingLoadState, settle } from '../src/lib/paperTradingLoadState';
import { scaledLineHeight } from '../src/lib/scaledLineHeight';
import { PAPER_TRADING_DISCLAIMER_LINE_HEIGHTS } from '../src/lib/paperTradingDisclaimerLineHeight';

type AssetClass = 'kospi' | 'crypto';

/*
 * ★가짜 데모 데이터를 걷어냈다 (2026-08-24, §178)★
 *
 * 예전에는 API 호출이 실패하면 하드코딩된 요약·체결·자산곡선으로 화면을 채웠다.
 * 고객에게는 **있지도 않은 보유종목과 +158,000원(+1.58%) 수익**이 그럴듯하게
 * 보였다 — 조회가 실패했다는 사실은 어디에도 드러나지 않았다.
 *
 * 실패는 실패로 보여준다. 빈 상태 + 사유 + 다시 시도.
 */

export default function PaperTradingScreen() {
  const router = useRouter();
  // 맨 아래 면책 상자의 줄 높이를 글씨 배율만큼 같이 키운다 — ★이 자리는 밑수가
  //   1.4545 라 **115% 부터** 붙는다(`src/lib/paperTradingDisclaimerLineHeight` 머리주석).
  //   login 의 같은 이름 줄(밑수 1.6 · 130% 부터)과 **다른 한 벌**이다.
  const { fontScale } = useWindowDimensions();
  const disclaimerLH = {
    lineHeight: scaledLineHeight(PAPER_TRADING_DISCLAIMER_LINE_HEIGHTS.disclaimerText, fontScale),
  };
  const [asset, setAsset] = useState<AssetClass>('kospi');
  const [summary, setSummary] = useState<PaperSummary | null>(null);
  /** ★null = 못 물어봄, [] = 체결이 없음★ 둘을 `[]` 하나로 겸하면 다시 가를 수 없다. */
  const [trades, setTrades] = useState<PaperTrade[] | null>(null);
  /** ★null = 못 물어봄, [] = 아직 기록이 없음★ */
  const [equity, setEquity] = useState<PaperEquitySnapshot[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  /**
   * 조회 실패 사유 — 화면에 그대로 노출한다. 가짜 값으로 덮지 않는다(§178).
   * ★세 조회를 따로 판정한다★ 예전에는 `Promise.all` + 한 `catch` 라
   * 자산 추이 하나만 막혀도 이미 받은 총 자산·수익률·보유 종목과
   * 거래 로그까지 통째로 사라졌다 — 있는 것을 없다고 말하는 것도 §178 위반이다.
   */
  const [loadErr, setLoadErr] = useState<{ title: string; desc: string; all: boolean } | null>(null);

  const load = useCallback(async () => {
    const [s, t, e] = await Promise.all([
      settle(api.getPaperSummary(asset).then((r) => r.data)),
      settle(api.getPaperTrades(asset, 50).then((r) => r.data.trades)),
      settle(api.getPaperEquityHistory(asset, 200).then((r) => r.data.series)),
    ]);
    const st = paperTradingLoadState<PaperSummary, PaperTrade, PaperEquitySnapshot>({
      summary: s, trades: t, equity: e,
    });
    setSummary(st.summary);
    setTrades(st.trades);
    setEquity(st.equity);
    setLoadErr(
      st.errorTitle === null
        ? null
        : { title: st.errorTitle, desc: st.errorDesc || '', all: st.allFailed },
    );
    setLoading(false);
  }, [asset]);

  useEffect(() => { load(); }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const goStats = () => router.push('/paper-stats');

  // 보유 종목 실시간 시세 구독 — 백엔드 broadcast_quote 가 도착하면 자동 리렌더
  const heldSymbols = (summary?.positions || []).map((p) => p.symbol);
  const livePrices = useRealtimePrices(heldSymbols);

  if (loading) {
    return (
      <View style={styles.container}>
        <View style={styles.header}>
          <View style={styles.backBtn}>
            <Ionicons name="chevron-back" size={22} color={Colors.textPrimary} />
          </View>
          <Text style={styles.headerTitle}>📈 실전 모의투자</Text>
          <View style={{ width: 30 }} />
        </View>
        <View style={styles.tabRow}>
          {[0, 1].map((i) => (
            <Skeleton key={i} width="48%" height={38} radius={Radius.sm} />
          ))}
        </View>
        <View style={styles.skeletonPnl}>
          <Skeleton width={64} height={12} />
          <Skeleton width={180} height={30} style={{ marginTop: Spacing.md }} />
          <Skeleton width={120} height={14} style={{ marginTop: Spacing.md }} />
        </View>
        <View style={styles.metaRow}>
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} width="22%" height={40} radius={Radius.sm} />
          ))}
        </View>
        <View style={{ paddingHorizontal: Spacing.lg, marginTop: Spacing.lg }}>
          <Skeleton width="100%" height={180} radius={Radius.sm} />
        </View>
      </View>
    );
  }

  const pnlColor =
    (summary?.pnl_pct ?? 0) > 0 ? Colors.profit :
    (summary?.pnl_pct ?? 0) < 0 ? Colors.loss : Colors.textMuted;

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
        <Text style={styles.headerTitle}>📈 실전 모의투자</Text>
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

      {loadErr?.all ? (
        /* ★조회 실패는 실패로 보여준다★ 예전에는 여기서 가짜 요약으로 화면을 채워
           고객이 있지도 않은 수익을 봤다. 사유를 그대로 적고 다시 시도만 제공한다.
           ★여기로 오는 것은 '셋 다 못 받았을 때' 뿐이다★ 하나라도 받았으면
           받은 것을 아래에 그리고 못 받은 것만 사유를 낸다. */
        <EmptyState
          icon="cloud-offline-outline"
          title={loadErr.title}
          description={`${loadErr.desc}

화면을 아래로 당기면 다시 시도합니다.`}
        />
      ) : (
        <>
        {/* 일부만 실패 — 받은 것은 그대로 두고 못 받은 것만 이름으로 밝힌다. */}
        {loadErr ? (
          <EmptyState icon="alert-circle-outline" title={loadErr.title} description={loadErr.desc} />
        ) : null}

        {summary && !summary.started ? (
        <EmptyState
          icon="play-circle-outline"
          title="아직 모의투자가 시작되지 않았습니다"
          description="자동 틱 시작 — KOSPI 평일 시장시간 15분 간격 / Crypto 24시간 30분 간격"
        />
      ) : !summary ? null : (
        <>
          {/* 손익 카드 */}
          <View style={styles.pnlCard}>
            <Text style={styles.pnlLabel}>총 자산</Text>
            <Text style={styles.pnlEquity}>{(summary.equity || 0).toLocaleString()}원</Text>
            <View style={styles.pnlRow}>
              <Text style={[styles.pnlValue, { color: pnlColor }]}>
                {(summary.pnl_abs || 0) >= 0 ? '+' : ''}
                {(summary.pnl_abs || 0).toLocaleString()}원
              </Text>
              <Text style={[styles.pnlPct, { color: pnlColor }]}>
                ({(summary.pnl_pct || 0) >= 0 ? '+' : ''}{(summary.pnl_pct || 0).toFixed(2)}%)
              </Text>
            </View>
          </View>

          {/* 메타 */}
          <View style={styles.metaRow}>
            <MetaCell label="시드" value={`${((summary.initial_capital || 0) / 10000).toLocaleString()}만`} />
            <MetaCell label="현금" value={`${((summary.cash || 0) / 10000).toLocaleString()}만`} />
            <MetaCell label="보유" value={`${summary.positions?.length || 0}종`} />
            <MetaCell label="처리 바" value={`${summary.bar_count || 0}`} />
          </View>

          {/* 자산 추이 차트 + 상세 통계 진입 */}
          <View style={styles.chartWrap}>
            <View style={styles.chartHeaderRow}>
              <Text style={styles.sectionTitle}>📈 자산 추이</Text>
              <TouchableOpacity onPress={goStats} style={styles.statsBtn}>
                <Text style={styles.statsBtnText}>📊 상세 통계</Text>
              </TouchableOpacity>
            </View>
            {/* ★못 물어본 것을 평평한 빈 차트로 그리지 않는다★ `null` 은 조회 실패,
                `[]` 는 아직 기록이 없는 것이다(그건 차트가 스스로 그린다). */}
            {equity === null ? (
              <EmptyState
                icon="cloud-offline-outline"
                title="자산 추이를 불러오지 못했습니다"
                description="자산 곡선만 조회에 실패했습니다 — 기록이 없다는 뜻이 아닙니다. 화면을 아래로 당기면 다시 시도합니다."
              />
            ) : (
              <EquityCurveChart
                data={equity.map((e) => ({ ts: e.ts, equity: e.equity }))}
                initialCapital={summary.initial_capital || 10_000_000}
                width={340}
                height={180}
              />
            )}
          </View>

          {/* 보유 포지션 */}
          <Text style={styles.sectionTitle}>📍 보유 포지션</Text>
          {(summary.positions || []).length === 0 ? (
            <EmptyState
              icon="briefcase-outline"
              title="보유 포지션이 없습니다"
              description="전략 신호에 따라 진입하면 보유 포지션이 여기에 표시됩니다."
            />
          ) : (
            (summary.positions || []).map((p) => {
              const long = p.notional > 0;
              // 실시간 WS 시세가 있으면 우선 사용
              const liveQuote = livePrices.get(p.symbol);
              const livePrice = liveQuote?.price ?? p.last_price;
              const liveUnrealized = p.entry_price > 0
                ? (livePrice / p.entry_price - 1) * 100 * (long ? 1 : -1)
                : p.unrealized_pct;
              const upColor = liveUnrealized > 0 ? Colors.profit : liveUnrealized < 0 ? Colors.loss : Colors.textMuted;
              return (
                <View key={p.symbol} style={styles.posCard}>
                  <View style={styles.posHeader}>
                    <Text style={styles.posSymbol}>{p.symbol}</Text>
                    <Text style={[styles.posSide, { color: long ? Colors.profit : Colors.loss }]}>
                      {long ? '롱' : '숏'}
                    </Text>
                  </View>
                  <View style={styles.posRow}>
                    <Text style={styles.posLabel}>진입가</Text>
                    <Text style={styles.posVal}>{Math.round(p.entry_price).toLocaleString()}</Text>
                  </View>
                  <View style={styles.posRow}>
                    <Text style={styles.posLabel}>현재가 {liveQuote ? '🟢' : ''}</Text>
                    <Text style={styles.posVal}>{Math.round(livePrice).toLocaleString()}</Text>
                  </View>
                  <View style={styles.posRow}>
                    <Text style={styles.posLabel}>평가금액</Text>
                    <Text style={styles.posVal}>{Math.round(Math.abs(p.notional)).toLocaleString()}원</Text>
                  </View>
                  <View style={styles.posRow}>
                    <Text style={styles.posLabel}>미실현 수익</Text>
                    <Text style={[styles.posVal, { color: upColor, fontWeight: 'bold' }]}>
                      {liveUnrealized >= 0 ? '+' : ''}{liveUnrealized.toFixed(2)}%
                    </Text>
                  </View>
                </View>
              );
            })
          )}

        </>
      )}

        {/* 거래 로그 — ★요약 조회가 막혀도 이것만은 받았으면 그린다★
            예전에는 이 블록이 요약 성공 안에 갇혀 있어, 요약 하나가 터지면
            이미 받아 온 체결 내역까지 화면에서 사라졌다. */}
        {!summary || summary.started ? (
          <>
            {/* 거래 로그 */}
            <Text style={styles.sectionTitle}>📜 거래 로그 (최근 50건)</Text>
            {trades === null ? (
              /* ★조회 실패를 '체결이 없음' 으로 찍지 않는다★ 고객이 방금 낸 주문이
                 없던 일처럼 보인다. 못 물어봤다는 사실을 그대로 적는다(§178). */
              <EmptyState
                icon="cloud-offline-outline"
                title="거래 로그를 불러오지 못했습니다"
                description="거래 로그만 조회에 실패했습니다 — 체결이 없다는 뜻이 아닙니다. 화면을 아래로 당기면 다시 시도합니다."
              />
            ) : trades.length === 0 ? (
              <EmptyState
                icon="receipt-outline"
                title="거래 로그가 없습니다"
                description="모의투자 체결이 발생하면 거래 내역이 여기에 쌓입니다."
              />
            ) : (
              trades.map((t) => (
                <View key={t.trade_id} style={styles.tradeRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.tradeSymbol}>{t.symbol}</Text>
                    <Text style={styles.tradeTime}>{t.datetime_kst}</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={[styles.tradeSide, { color: t.side === 'BUY' ? Colors.profit : Colors.loss }]}>
                      {t.side} {Math.abs(t.delta_notional).toLocaleString()}원
                    </Text>
                    <Text style={styles.tradePrice}>@ {Math.round(t.price).toLocaleString()}</Text>
                  </View>
                </View>
              ))
            )}
          </>
        ) : null}

        </>
      )}

      {/* 면책 */}
      <View style={styles.disclaimer}>
        <Text style={[styles.disclaimerText, disclaimerLH]}>
          ⚠️ 본 모의투자는 가상 자본 + 실시간 시세 시뮬레이션이며, 실 매매가 일어나지 않습니다.
          백테스트 챔피언 전략의 실시간 검증 목적입니다.
        </Text>
      </View>

      <View style={{ height: 40 }} />
    </ScrollView>
  );
}

function MetaCell({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.metaCell}>
      <Text style={styles.metaLabel}>{label}</Text>
      <Text style={styles.metaVal}>{value}</Text>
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

  pnlCard: {
    margin: Spacing.lg,
    padding: Spacing.lg,
    backgroundColor: Colors.surface,
    borderRadius: Radius.sm,
    borderLeftWidth: 4, borderLeftColor: Colors.primary,
    alignItems: 'center',
  },
  pnlLabel: { color: Colors.textMuted, fontSize: FontSize.sm },
  pnlEquity: { color: Colors.textPrimary, fontSize: FontSize.hero, fontWeight: FontWeight.bold, marginTop: 6 },
  pnlRow: { flexDirection: 'row', gap: 8, marginTop: 6, alignItems: 'baseline' },
  pnlValue: { fontSize: FontSize.lg, fontWeight: FontWeight.semibold },
  pnlPct: { fontSize: FontSize.md },

  chartWrap: { alignItems: 'center', paddingTop: Spacing.md },
  chartHeaderRow: { width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.lg },
  statsBtn: { backgroundColor: Colors.primary, paddingHorizontal: 12, paddingVertical: 6, borderRadius: Radius.sm },
  statsBtnText: { color: Colors.textPrimary, fontSize: FontSize.xs, fontWeight: FontWeight.semibold },
  metaRow: { flexDirection: 'row', paddingHorizontal: Spacing.lg, gap: 8, marginBottom: 8 },
  metaCell: { flex: 1, alignItems: 'center', paddingVertical: 8, backgroundColor: Colors.inputBg, borderRadius: Radius.sm },
  metaLabel: { color: Colors.textMuted, fontSize: FontSize.xxs },
  metaVal: { color: Colors.textPrimary, fontSize: FontSize.sm, fontWeight: FontWeight.semibold, marginTop: 2 },

  sectionTitle: {
    color: Colors.textPrimary, fontSize: FontSize.md, fontWeight: FontWeight.bold,
    paddingHorizontal: Spacing.lg, paddingTop: Spacing.lg, paddingBottom: Spacing.sm,
  },
  // 로딩 스켈레톤
  skeletonPnl: {
    margin: Spacing.lg,
    padding: Spacing.lg,
    backgroundColor: Colors.surface,
    borderRadius: Radius.sm,
    borderLeftWidth: 4,
    borderLeftColor: Colors.border,
    alignItems: 'center',
  },

  posCard: {
    marginHorizontal: Spacing.lg, marginBottom: 8,
    padding: 12, backgroundColor: Colors.surface, borderRadius: Radius.sm,
  },
  posHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  posSymbol: { color: Colors.textPrimary, fontSize: FontSize.md, fontWeight: FontWeight.bold },
  posSide: { fontSize: FontSize.sm, fontWeight: FontWeight.bold },
  posRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 2 },
  posLabel: { color: Colors.textMuted, fontSize: FontSize.xs },
  posVal: { color: Colors.textPrimary, fontSize: FontSize.sm },

  tradeRow: {
    flexDirection: 'row',
    marginHorizontal: Spacing.lg,
    paddingVertical: 10,
    borderBottomWidth: 1, borderBottomColor: Colors.borderDark,
  },
  tradeSymbol: { color: Colors.textPrimary, fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
  tradeTime: { color: Colors.textMuted, fontSize: FontSize.xxs, marginTop: 2 },
  tradeSide: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
  tradePrice: { color: Colors.textMuted, fontSize: FontSize.xs, marginTop: 2 },

  disclaimer: {
    marginHorizontal: Spacing.lg, marginTop: Spacing.lg,
    padding: 12, backgroundColor: Colors.inputBg, borderRadius: Radius.sm,
  },
  /* ★줄 높이는 여기 안 적는다★ 큰글씨 고객에게는 배율만큼 같이 커져야 하므로
     `src/lib/paperTradingDisclaimerLineHeight` 한 벌을 `scaledLineHeight` 로 태운다.
     ★밑수 1.4545(fs `FontSize.xs` 11 / lh 16)라 **115% 부터** 붙는다★ —
     `app/login.tsx` 의 **같은 이름** 줄(fs `FontSize.xxs` 10 · 밑수 1.6 · 130% 부터)과
     섞지 마라. 같은 이름이 여섯 화면에 더 있는데 글귀·폭이 다 다르다(머리주석).
     ★폭 312★ 360 − `disclaimer` `marginHorizontal: Spacing.lg`(12)×2 → 336
     − 같은 스타일 `padding: 12`×2 → 312. 이 상자는 `border*` 가 **0건**이다.
     ★줄바꿈 표식 0건 · 한 토막 78자★ 100% 두 줄 → 115%·130% 세 줄 → 145% **네 줄**. */
  disclaimerText: { color: Colors.textMuted, fontSize: FontSize.xs },
});

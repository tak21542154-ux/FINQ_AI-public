// 통합 포트폴리오 (v10.4 — 2026-05-14)
//
// 5자산군 모든 인스턴스를 KRW 환산으로 합산.
// - 총평가 / 가용현금 / 오늘 PnL KPI 카드
// - 자산군별 비중 (도넛 → 막대 시각화)
// - 인스턴스별 상세 리스트
// - 환율 표시
//
// 진입: 시스템 탭 / 홈 탭 카드 / 설정 메뉴

import React, { useState, useCallback} from 'react';
import { useFocusInterval } from '../src/hooks/useFocusInterval';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  useWindowDimensions,
} from 'react-native';
import { Stack, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors, FontSize, FontWeight, Spacing, Radius } from '@/constants/colors';
import { Card, Badge, EmptyState, Skeleton, SkeletonGroup } from '@/src/ui';
import api, { type PortfolioSummary } from '../src/api/client';
import { apiErrorText } from '../src/lib/apiErrorText';
import { brokerLabel } from '../src/lib/brokerLabel';
import { classVenueNote } from '../src/lib/portfolioClassVenues';
import {
  classAssetText,
  classBarPct,
  classCashText,
} from '../src/lib/portfolioClassAmountText';
import { todayPnlPctText } from '../src/lib/todayPnlPctText';
import { todayPnlUnconfirmedNote } from '../src/lib/todayPnlUnconfirmedNote';
import { assetClassLabel } from '../src/lib/assetClassLabel';
import { scaledLineHeight } from '../src/lib/scaledLineHeight';
import { PORTFOLIO_FOOTNOTE_LINE_HEIGHT } from '../src/lib/portfolioFootnoteLineHeight';

const ASSET_META: Record<
  string,
  { label: string; color: string; icon: string }
> = {
  stock:    { label: '🇰🇷 국내주식', color: '#60a5fa', icon: '🇰🇷' },
  us_stock: { label: '🇺🇸 해외주식', color: '#818cf8', icon: '🇺🇸' },
  crypto:   { label: '🪙 코인 KR',   color: '#fbbf24', icon: '🪙' },
  spot:     { label: '₿ 코인 현물',  color: '#f97316', icon: '₿' },
  futures:  { label: '⚡ 코인 선물', color: '#a78bfa', icon: '⚡' },
};

function fmtKRW(v: number): string {
  if (Math.abs(v) >= 1_0000_0000) return `${(v / 1_0000_0000).toFixed(2)}억`;
  if (Math.abs(v) >= 1_0000) return `${(v / 1_0000).toFixed(0)}만`;
  return v.toLocaleString();
}

export default function PortfolioScreen() {
  const [data, setData] = useState<PortfolioSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const r = await api.getPortfolioSummary();
      setData(r.data);
    } catch (e: any) {
      setError(apiErrorText(e, '포트폴리오를 불러오지 못했습니다.'));
    } finally {
      setLoading(false);
    }
  }, []);

  // ★화면을 떠나면 멈춘다★ 돌아오면 즉시 한 번 맞춘다.
  useFocusInterval(load, 30_000);

  /**
   * ★큰글씨 고객의 줄간격★ RN 은 `fontSize` 만 시스템 배율로 곱하고 `StyleSheet` 의
   * `lineHeight` 는 안 곱한다 — 그래서 맨 아래 「환율은 1시간 캐시」 줄이 115% 부터
   * 줄끼리 붙었다(밑수 1.4545 · 네 배율 다 두 줄이다). 밑수는
   * `src/lib/portfolioFootnoteLineHeight` 한 곳에만 적는다.
   */
  const { fontScale } = useWindowDimensions();
  const footnoteLH = {
    lineHeight: scaledLineHeight(PORTFOLIO_FOOTNOTE_LINE_HEIGHT, fontScale),
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  if (loading && !data) {
    return (
      <View style={styles.container}>
        <Stack.Screen options={{ title: '통합 포트폴리오' }} />
        <View style={styles.skeletonHero}>
          <Skeleton width={80} height={12} />
          <Skeleton width={200} height={34} style={{ marginTop: Spacing.md }} />
          <Skeleton width="70%" height={12} style={{ marginTop: Spacing.lg }} />
        </View>
        <View style={styles.kpiRow}>
          {[0, 1, 2, 3].map((i) => (
            <View key={i} style={[styles.kpiCard, { gap: Spacing.md }]}>
              <Skeleton width={40} height={10} />
              <Skeleton width={28} height={18} />
            </View>
          ))}
        </View>
        <View style={styles.section}>
          <SkeletonGroup lines={4} lineHeight={14} />
        </View>
      </View>
    );
  }

  if (error && !data) {
    return (
      <View style={styles.centered}>
        <Stack.Screen options={{ title: '통합 포트폴리오' }} />
        <EmptyState
          icon="cloud-offline-outline"
          title="포트폴리오를 불러오지 못했습니다"
          description={error}
          actionLabel="다시 시도"
          onAction={load}
          tone="brand"
        />
      </View>
    );
  }

  const s = data!.summary;
  const byClass = data!.by_asset_class;
  const scheduled = data!.scheduled;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ paddingBottom: 40 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
    >
      <Stack.Screen options={{ title: '통합 포트폴리오' }} />

      {/* 환율 + 시각 */}
      <View style={styles.fxBar}>
        <Text style={styles.fxText}>USD/KRW {data!.fx.usd_krw.toLocaleString()}</Text>
        <Text style={styles.fxTime}>30초 자동 갱신</Text>
      </View>

      {/* 총평가 KPI */}
      <View style={styles.heroCard}>
        <View style={styles.heroAccent} />
        <Text style={styles.heroLabel}>총평가</Text>
        <Text style={styles.heroValue}>
          {fmtKRW(s.total_krw)} <Text style={styles.heroUnit}>KRW</Text>
        </Text>
        <View style={styles.heroSubRow}>
          <Text style={styles.heroSub}>
            💼 자산 {fmtKRW(s.asset_krw)} · 💵 현금 {fmtKRW(s.cash_krw)}
          </Text>
        </View>
        <View style={styles.heroDeltaRow}>
          <Text
            style={[
              styles.heroDelta,
              { color: s.today_pnl_krw >= 0 ? Colors.profit : Colors.loss },
            ]}
          >
            오늘 {s.today_pnl_krw >= 0 ? '▲' : '▼'} {fmtKRW(Math.abs(s.today_pnl_krw))}
            {/* ★낼 수 없었던 비율을 「0.00%」 로 적지 않는다(2026-10-08)★ 이
                비율의 분모(`total_asset`)는 **어느 고객에게도 0 보다 커지지
                않는다** — 그래서 이 수는 ★언제나 +0.00%★ 였고, 오늘 50만원을
                번 고객이 「오늘 ▲ 500,000 (+0.00%)」 을 읽었다. 금액은 맞고
                비율만 거짓인데 한 줄에 붙어 ⟪벌었지만 수익률 0⟫ 으로 읽힌다.
                그 0 은 「0% 였다」가 아니라 「분모가 없어 못 냈다」다(§178).
                낸 회의 글자는 종전과 한 글자도 같다. */}
            <Text style={styles.heroDeltaPct}>
              {' '}
              {todayPnlPctText(s)}
            </Text>
          </Text>
        </View>
        {/* ★위 「오늘 ▲ …」 가 ⟪확정된 실현손익⟫ 이 아닌 회(2026-10-08)★ 엔진은
            매도가 **접수(ack)만 된** 청산도 그 시점 현재가로 손익을 적어 이 합에
            넣는다 — 뒤에 진짜 체결가로 되쓰이면 고객이 이미 읽은 수가 ★말없이
            바뀐다★. 전략 ⟪한 줄⟫ 은 2026-09-26 부터 그것을 적고 있었는데 그
            줄들을 ⟪더한 수⟫ 는 0글자였다. 금액은 종전과 한 글자도 같고 사실만
            아래에 붙는다 — 0건·구버전 서버는 ★0픽셀★ 이다(§178).
            ★⚠ 와 꼴은 바로 아래 총평가 `notice` 줄과 같다★ 같은 문장을 텔레그램
            `/잔고`·`/수익`·코파일럿도 ⚠ 로 적는다 — 새 색 0개·새 꼴 0개다. */}
        {(() => {
          const pnlNote = todayPnlUnconfirmedNote(s);
          return pnlNote ? <Text style={styles.heroNotice}>⚠ {pnlNote}</Text> : null;
        })()}
        {/* ★합계를 확정된 수로 그리지 않는 회(2026-10-08)★ 서버가 금액을 못 읽은
            계좌를 세어 `notice` 로 보낸다. 종전에는 그 계좌들이 **말없이 0원**으로
            합계에 섞여, 「총평가 0원」 을 고객이 확정된 수로 읽었다(§178).
            빈 문장인 회는 ★0픽셀★ 이다 — 다 읽은 고객 화면은 종전과 같다. */}
        {!!s.notice && <Text style={styles.heroNotice}>⚠ {s.notice}</Text>}
      </View>

      {/* 인스턴스 / 예약매매 KPI */}
      <View style={styles.kpiRow}>
        <KpiCard label="인스턴스" value={`${s.instance_count}`} sub={`가동 ${s.running_count}`} />
        <KpiCard label="진입대기" value={`${scheduled.pending}`} sub="예약 매매" />
        <KpiCard label="보유중" value={`${scheduled.entered}`} sub="진행" />
        <KpiCard label="오늘 청산" value={`${scheduled.exited_today}`} sub="건" />
      </View>

      {/* 자산군별 비중 */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>자산군별 비중</Text>
        {Object.entries(byClass).map(([k, v]) => {
          if (v.count === 0) return null;
          const meta = ASSET_META[k] ?? { label: assetClassLabel(k), color: '#666', icon: '•' };
          // ★이 막대가 무엇을 합친 것인지 말한다★ 두 곳 이상을 합친 줄에만 선다 —
          //   한 곳뿐인 고객은 `null` 이라 종전과 한 픽셀도 다르지 않다.
          const venueNote = classVenueNote(data!.instances, k, brokerLabel);
          return (
            <View key={k} style={styles.classRow}>
              <View style={styles.classRowTop}>
                <Text style={styles.className}>{meta.label}</Text>
                {/* ★못 읽은 0원을 금액처럼 그리지 않는다(2026-10-08)★ 집계가
                    금액을 더하는 자리는 모의계좌 상태뿐이라, **실계좌만 있는
                    자산군**과 **현재가를 못 가져온 자산군**은 `asset_krw`·
                    `cash_krw` 가 0 으로 남는다. 종전에는 그 0 이 「0 (0.0%)」·
                    「현금 0」 으로 나가 5천만원이 든 계좌가 비중 0.0% 로 읽혔다.
                    단정한 회의 글자는 종전과 한 글자도 같다(§178). */}
                <Text style={styles.classValue}>{classAssetText(v, fmtKRW)}</Text>
              </View>
              <View style={styles.barWrap}>
                <View
                  style={[
                    styles.barFill,
                    { width: `${classBarPct(v)}%`, backgroundColor: meta.color },
                  ]}
                />
              </View>
              <Text style={styles.classMeta}>
                {v.count}개 · 가동 {v.running} · 현금 {classCashText(v, fmtKRW)}
              </Text>
              {venueNote && <Text style={styles.classVenue}>{venueNote}</Text>}
            </View>
          );
        })}
        {data!.instances.length === 0 && (
          <EmptyState
            icon="layers-outline"
            title="등록된 인스턴스가 없습니다"
            description="인스턴스를 추가하면 자산군별 비중이 여기에 표시됩니다."
            actionLabel="인스턴스 추가"
            onAction={() => router.push('/instance-add')}
            tone="brand"
          />
        )}
      </View>

      {/* 인스턴스 리스트 */}
      {data!.instances.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>내 인스턴스 ({data!.instances.length})</Text>
          {data!.instances.map((i) => {
            const meta = ASSET_META[i.asset_class] ?? { label: assetClassLabel(i.asset_class), color: '#666', icon: '•' };
            return (
              <TouchableOpacity
                key={i.id}
                style={styles.instRow}
                onPress={() => router.push('/(tabs)/instances' as any)}
              >
                <View style={[styles.instDot, { backgroundColor: i.is_running ? Colors.profit : Colors.textMuted }]} />
                <View style={{ flex: 1 }}>
                  <View style={styles.instTop}>
                    <Text style={styles.instName}>{i.name}</Text>
                    <Text style={[styles.instBadge, { color: meta.color }]}>{meta.icon}</Text>
                    {i.is_mock && <Badge label="모의" tone="warn" size="sm" />}
                  </View>
                  {/* ★0원을 금액처럼 그리지 않는다(2026-10-08)★ 서버가 금액을
                      단정하지 못한 계좌는 `valuation_available: false` 로 오고
                      `raw_asset`·`asset_krw` 는 0 이다 — 그 0 을 그대로 그리면
                      「KRW 0 = 0 KRW」 가 **실제 잔고로 읽힌다**(§178).
                      단정한 회의 글자는 종전과 한 글자도 같다. */}
                  <Text style={styles.instMeta}>
                    {i.valuation_available
                      ? `${brokerLabel(i.broker_type)} · ${i.currency} ${i.raw_asset.toLocaleString()} = ${fmtKRW(i.asset_krw)} KRW`
                      : `${brokerLabel(i.broker_type)} · ${i.valuation_reason}`}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      <Text style={[styles.footnote, footnoteLH]}>
        ⚖️ 환율은 1시간 캐시. 정확한 실시간 잔고는 각 거래소·증권사 어플에서 확인하세요.
      </Text>
    </ScrollView>
  );
}

function KpiCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <View style={styles.kpiCard}>
      <Text style={styles.kpiLabel}>{label}</Text>
      <Text style={styles.kpiValue}>{value}</Text>
      {sub && <Text style={styles.kpiSub}>{sub}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: Colors.background },

  // 로딩 스켈레톤
  skeletonHero: {
    margin: Spacing.xl,
    padding: Spacing.xl,
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
  },

  fxBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    backgroundColor: Colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  fxText: { color: Colors.textSecondary, fontSize: FontSize.xs, fontWeight: FontWeight.semibold },
  fxTime: { color: Colors.textMuted, fontSize: FontSize.xs },

  heroCard: {
    margin: Spacing.xl,
    marginBottom: Spacing.md,
    padding: Spacing.xxl,
    backgroundColor: Colors.surfaceElevated,
    borderRadius: Radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    position: 'relative',
    overflow: 'hidden',
  },
  heroAccent: {
    position: 'absolute',
    left: 0, top: 0, bottom: 0,
    width: 3,
    backgroundColor: Colors.primary,
  },
  heroLabel: { color: Colors.textSecondary, fontSize: FontSize.xs, fontWeight: FontWeight.medium },
  heroValue: { color: Colors.textPrimary, fontSize: FontSize.hero, fontWeight: FontWeight.heavy, marginTop: Spacing.xs, letterSpacing: -0.5 },
  heroUnit: { fontSize: FontSize.md, color: Colors.textMuted, fontWeight: FontWeight.medium },
  heroSubRow: { marginTop: Spacing.md },
  heroSub: { color: Colors.textMuted, fontSize: FontSize.xs },
  heroDeltaRow: { marginTop: Spacing.lg, paddingTop: Spacing.lg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.border },
  heroDelta: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
  heroDeltaPct: { fontSize: FontSize.sm },
  /* ★금액을 못 읽은 계좌가 있다는 한 줄★ 색·자릿수는 이 화면이 이미 쓰는
     `footnote`(각주)와 같다 — 새 색 0개·새 자릿수 0개다. `lineHeight` 는
     두지 않는다(시스템 글씨 배율을 따라 같이 커져야 한다 — `footnote` 와 같은 까닭). */
  heroNotice: {
    color: Colors.textMuted,
    fontSize: FontSize.xs,
    marginTop: Spacing.xs,
  },

  kpiRow: {
    flexDirection: 'row',
    paddingHorizontal: Spacing.xl,
    gap: Spacing.md,
    marginBottom: Spacing.lg,
  },
  kpiCard: {
    flex: 1,
    paddingVertical: Spacing.lg,
    paddingHorizontal: Spacing.md,
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    alignItems: 'center',
  },
  kpiLabel: { color: Colors.textMuted, fontSize: FontSize.xxs },
  kpiValue: { color: Colors.textPrimary, fontSize: FontSize.xl, fontWeight: FontWeight.bold, marginTop: Spacing.xs },
  kpiSub: { color: Colors.textMuted, fontSize: FontSize.xxs, marginTop: 2 },

  section: {
    marginHorizontal: Spacing.xl,
    marginBottom: Spacing.lg,
    padding: Spacing.xl,
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
  },
  sectionTitle: {
    color: Colors.textPrimary,
    fontSize: FontSize.md,
    fontWeight: FontWeight.bold,
    marginBottom: Spacing.lg,
    letterSpacing: -0.2,
  },

  classRow: {
    marginBottom: Spacing.lg,
  },
  classRowTop: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: Spacing.sm },
  className: { color: Colors.textSecondary, fontSize: FontSize.sm, fontWeight: FontWeight.medium },
  classValue: { color: Colors.textPrimary, fontSize: FontSize.sm, fontWeight: FontWeight.bold },
  barWrap: { height: 8, backgroundColor: Colors.surfaceSunken, borderRadius: Radius.pill, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: Radius.pill },
  classMeta: { color: Colors.textMuted, fontSize: FontSize.xs, marginTop: Spacing.sm },
  // 합쳐진 줄에만 서는 한 줄. 메타 줄과 같은 어휘·같은 크기이되 한 단계 더 흐리게 둔다
  // — 숫자(개수·현금)가 아니라 그 숫자가 «무엇을 합친 것인지» 를 말하는 줄이다.
  classVenue: { color: Colors.textMuted, fontSize: FontSize.xs, marginTop: 2, opacity: 0.8 },

  instRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.borderDark,
    gap: Spacing.md,
  },
  instDot: { width: 8, height: 8, borderRadius: 4 },
  instTop: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  instName: { color: Colors.textPrimary, fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
  instBadge: { fontSize: 14 },
  instMeta: { color: Colors.textMuted, fontSize: FontSize.xs, marginTop: 2 },

  footnote: {
    color: Colors.textMuted,
    fontSize: FontSize.xs,
    marginHorizontal: Spacing.xl,
    marginTop: Spacing.md,
    /* 줄 높이는 `footnoteLH` 로 얹는다(배율을 따라가야 한다 — 위 주석). */
  },
});

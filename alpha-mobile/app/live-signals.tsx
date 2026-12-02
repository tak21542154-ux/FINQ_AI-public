// 🎯 라이브 신호 → ScheduledStrategy 변환 어시스턴트 (v9.4)
// 챔피언 전략의 현재 신호를 보고 → 한 탭으로 예약 매매 등록 화면으로 진입

import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
  Alert,
  useWindowDimensions,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors, FontSize, FontWeight, Spacing, Radius } from '@/constants/colors';
import { EmptyState, Skeleton } from '@/src/ui';
import api, { type AutoresearchSignalsResp, type AutoresearchSignal } from '../src/api/client';
import { signalsFailNote, SIGNALS_FAIL_TITLE } from '../src/lib/signalsFailNote';
import { scaledLineHeight } from '@/src/lib/scaledLineHeight';
import { LIVE_SIGNALS_LINE_HEIGHTS } from '@/src/lib/liveSignalsLineHeights';

type AssetClass = 'kospi' | 'crypto';

// 등급별 색 — 브랜드 토큰 파생 (S=강조 빨강 → C=보합 회색)
const GRADE_COLOR: Record<string, string> = {
  S: Colors.primary,
  A: Colors.primaryLight,
  B: Colors.warning,
  C: Colors.neutral,
};

// ★§178 정직 원칙 — `buildDemoResp()` 제거됨★
//   과거엔 조회 실패 시 **가짜 실시간 신호**를 표시했다 — 삼성전자 롱 진입가
//   279,000원 / 손절 270,630원, SK하이닉스 S등급 6/6 vote 등. 실제 스캔 결과가
//   아닌 하드코딩 값이 '살아있는 신호'로 보였다.

export default function LiveSignalsScreen() {
  const router = useRouter();
  // 안내 줄과 컴플라이언스 면책의 줄 높이를 글씨 배율만큼 같이 키운다.
  //   ★밑수가 두 띠다 — `intro` 는 1.5 라 **130% 부터**, `disclaimerText` 는
  //   1.4545 라 **115% 부터** 붙는다(`src/lib/liveSignalsLineHeights` 머리주석에 실측).
  const { fontScale } = useWindowDimensions();
  const introLH = {
    lineHeight: scaledLineHeight(LIVE_SIGNALS_LINE_HEIGHTS.intro, fontScale),
  };
  const disclaimerLH = {
    lineHeight: scaledLineHeight(LIVE_SIGNALS_LINE_HEIGHTS.disclaimerText, fontScale),
  };
  const [asset, setAsset] = useState<AssetClass>('kospi');
  const [data, setData] = useState<AutoresearchSignalsResp | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState(false);
  // ★사유를 버리지 않는다★ 갈래마다 고객이 할 일이 다르다(`src/lib/signalsFailNote.ts`).
  const [failErr, setFailErr] = useState<unknown>(null);

  const load = useCallback(async () => {
    // 새 조회가 시작되면 지난 사유를 지운다 — 낡은 실패를 새 화면 위에 남기지 않는다.
    setFailErr(null);
    try {
      // signals API is via client (already uses query params natively)
      const r = await api.get<AutoresearchSignalsResp>(
        `/api/ai/autoresearch/signals?asset_class=${asset}`,
      );
      setData(r.data);
      setLoadError(false);
    } catch (err) {
      // ★§178★ 가짜 신호로 대체하지 않는다. 사유도 버리지 않는다 —
      //   예전에는 `catch {` 로 예외를 인자로 받지도 않아, 세션이 끊긴 고객이
      //   통신을 의심하며 새로고침만 반복했다.
      setData(null);
      setLoadError(true);
      setFailErr(err);
    } finally {
      setLoading(false);
    }
  }, [asset]);

  useEffect(() => { load(); }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const onAcceptSignal = (sig: AutoresearchSignal) => {
    if (sig.direction === 'short') {
      Alert.alert(
        '숏 신호 안내',
        '국내 주식은 일반 사용자가 공매도 불가합니다. 코인 선물 인스턴스에서만 숏 가능.',
        [{ text: '확인' }],
      );
      return;
    }
    Alert.alert(
      '신호 → 예약 매매 등록',
      `${sig.symbol} ${sig.direction} (${sig.grade}등급)\n` +
      `진입가 ${sig.entry_price.toLocaleString()}, 손절 ${sig.stop_price.toLocaleString()} (${sig.stop_distance_pct}%)\n\n` +
      `예약 매매 등록 화면으로 이동해 조건을 검토하시겠습니까?`,
      [
        { text: '취소', style: 'cancel' },
        {
          text: '등록 화면 열기',
          onPress: () => {
            router.push({
              pathname: '/scheduled-new',
              params: {
                preset_symbol: sig.symbol,
                preset_entry_price: String(sig.entry_price),
                preset_stop_loss_pct: String(sig.stop_distance_pct ?? 3),
                preset_take_profit_pct: '2.0',
              },
            });
          },
        },
      ],
    );
  };

  if (loading) {
    return (
      <View style={styles.container}>
        <View style={styles.header}>
          <View style={styles.backBtn}>
            <Ionicons name="chevron-back" size={22} color={Colors.textPrimary} />
          </View>
          <Text style={styles.headerTitle}>🎯 라이브 매매 신호</Text>
          <View style={{ width: 30 }} />
        </View>
        <View style={{ paddingTop: Spacing.lg }}>
          {[0, 1, 2].map((i) => (
            <View key={i} style={styles.skeletonCard}>
              <View style={styles.skeletonCardTop}>
                <Skeleton width={80} height={16} />
                <Skeleton width={32} height={22} radius={Radius.pill} />
              </View>
              <Skeleton width="45%" height={13} style={{ marginTop: Spacing.md }} />
              <Skeleton width="100%" height={38} radius={Radius.sm} style={{ marginTop: Spacing.lg }} />
            </View>
          ))}
        </View>
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />}
    >
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={22} color={Colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>🎯 라이브 매매 신호</Text>
        <View style={{ width: 30 }} />
      </View>

      <Text style={[styles.intro, introLH]}>
        autoresearch 챔피언 전략을 현재 시점에 적용한 살아있는 신호.
        '예약 등록' 탭하면 자동으로 폼이 채워집니다.
      </Text>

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

      {/* 메타 */}
      {data && (
        <View style={styles.metaBox}>
          <Text style={styles.metaCol}>챔피언</Text>
          <Text style={styles.metaVal}>{data.champion_branch}</Text>
          <Text style={styles.metaCol}>신호</Text>
          <Text style={styles.metaVal}>
            {data.signal_count ?? data.live_signals.length} (롱 {data.long_count ?? 0} / 숏 {data.short_count ?? 0})
          </Text>
        </View>
      )}

      {/* 신호 카드 */}
      {!data || data.live_signals.length === 0 ? (
        <EmptyState
          icon={loadError ? 'cloud-offline-outline' : 'radio-outline'}
          title={loadError ? SIGNALS_FAIL_TITLE : '현재 살아있는 신호가 없습니다'}
          description={
            loadError
              ? signalsFailNote(asset, failErr)
              : '신호는 5분 캐시로 갱신됩니다. 잠시 후 당겨서 새로고침 하세요.'
          }
          actionLabel="새로고침"
          onAction={load}
        />
      ) : (
        data.live_signals.map((s, i) => {
          const long = s.direction === 'long';
          const sigColor = long ? Colors.profit : Colors.loss;
          const gradeColor = GRADE_COLOR[s.grade] || Colors.textMuted;
          return (
            <View key={`${s.symbol}_${i}`} style={styles.card}>
              <View style={styles.cardTop}>
                <Text style={styles.symbol}>{s.symbol}</Text>
                <View style={[styles.gradeChip, { backgroundColor: gradeColor }]}>
                  <Text style={styles.gradeText}>{s.grade}</Text>
                </View>
              </View>
              <View style={styles.directionRow}>
                <Text style={[styles.direction, { color: sigColor }]}>
                  {long ? '↗ 롱' : '↘ 숏'}
                </Text>
                <Text style={styles.votes}>{s.votes}/{s.votes_max || 6} 신호 일치</Text>
              </View>

              <View style={styles.priceRow}>
                <Text style={styles.priceLabel}>진입가</Text>
                <Text style={styles.priceVal}>{s.entry_price.toLocaleString()}</Text>
                <Text style={styles.priceLabel}>손절가</Text>
                <Text style={[styles.priceVal, { color: Colors.loss }]}>
                  {s.stop_price.toLocaleString()} ({s.stop_distance_pct ?? '-'}%)
                </Text>
              </View>

              {s.signals_breakdown && (
                <View style={styles.breakdownRow}>
                  {(long ? s.signals_breakdown.bull : s.signals_breakdown.bear)?.map((b) => (
                    <Text key={b} style={styles.breakdownChip}>{b}</Text>
                  ))}
                </View>
              )}

              <TouchableOpacity style={styles.acceptBtn} onPress={() => onAcceptSignal(s)}>
                <Text style={styles.acceptBtnText}>📌 이 신호로 예약 매매 등록</Text>
              </TouchableOpacity>
            </View>
          );
        })
      )}

      <View style={styles.disclaimer}>
        <Text style={[styles.disclaimerText, disclaimerLH]}>
          ⚠️ {data?.disclaimer || '신호는 정보 제공일 뿐 매매를 강제하지 않습니다. ScheduledStrategy 등록 시 사용자가 진입/청산 조건을 명시적으로 확인 + 동의해야 합니다.'}
        </Text>
      </View>

      <View style={{ height: 40 }} />
    </ScrollView>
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
  headerTitle: { flex: 1, textAlign: 'center', color: Colors.textPrimary, fontSize: FontSize.lg, fontWeight: FontWeight.bold },
  /* ★줄 높이는 여기 안 적는다★ `LIVE_SIGNALS_LINE_HEIGHTS.intro`(18) 를
     `scaledLineHeight` 로 태운다 — 두 곳에 적으면 갈린다(시험이 못 박는다).
     ★이 칸은 상자가 따로 없다★ 폭 336 = 360 − 이 `padding`(12) ×2. */
  intro: { color: Colors.textMuted, fontSize: FontSize.sm, padding: Spacing.lg },

  tabRow: { flexDirection: 'row', paddingHorizontal: Spacing.lg, paddingBottom: Spacing.md, gap: 8 },
  tab: { flex: 1, paddingVertical: 10, backgroundColor: Colors.inputBg, borderRadius: Radius.sm, alignItems: 'center' },
  tabActive: { backgroundColor: Colors.primary },
  tabText: { color: Colors.textMuted, fontSize: FontSize.sm, fontWeight: FontWeight.medium },
  tabTextActive: { color: Colors.textPrimary, fontWeight: FontWeight.bold },

  metaBox: {
    flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6,
    paddingHorizontal: Spacing.lg, paddingBottom: Spacing.sm,
  },
  metaCol: { color: Colors.textMuted, fontSize: FontSize.xs },
  metaVal: { color: Colors.textPrimary, fontSize: FontSize.sm, fontWeight: FontWeight.semibold, marginRight: 12 },

  card: {
    marginHorizontal: Spacing.lg, marginBottom: 10,
    padding: 14, backgroundColor: Colors.surface, borderRadius: Radius.sm,
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  symbol: { color: Colors.textPrimary, fontSize: FontSize.lg, fontWeight: FontWeight.bold },
  gradeChip: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: Radius.pill },
  gradeText: { color: Colors.textPrimary, fontSize: FontSize.sm, fontWeight: FontWeight.bold },

  directionRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6, marginBottom: 8 },
  direction: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
  votes: { color: Colors.textMuted, fontSize: FontSize.xs },

  priceRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  priceLabel: { color: Colors.textMuted, fontSize: FontSize.xs },
  priceVal: { color: Colors.textPrimary, fontSize: FontSize.sm, fontWeight: FontWeight.semibold, marginRight: 8 },

  breakdownRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 8 },
  breakdownChip: {
    paddingHorizontal: 6, paddingVertical: 2,
    backgroundColor: Colors.inputBg, borderRadius: Radius.pill,
    color: Colors.textMuted, fontSize: FontSize.xxs,
  },

  acceptBtn: {
    marginTop: 12,
    paddingVertical: 10,
    backgroundColor: Colors.primary,
    borderRadius: Radius.sm,
    alignItems: 'center',
  },
  acceptBtnText: { color: Colors.textPrimary, fontSize: FontSize.sm, fontWeight: FontWeight.semibold },

  // 로딩 스켈레톤
  skeletonCard: {
    marginHorizontal: Spacing.lg,
    marginBottom: Spacing.base,
    padding: 14,
    backgroundColor: Colors.surface,
    borderRadius: Radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
  },
  skeletonCardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },

  disclaimer: {
    marginHorizontal: Spacing.lg, marginTop: Spacing.lg,
    padding: 12, backgroundColor: Colors.inputBg, borderRadius: Radius.sm,
  },
  /* ★줄 높이는 여기 안 적는다★ `LIVE_SIGNALS_LINE_HEIGHTS.disclaimerText`(16) 를
     `scaledLineHeight` 로 태운다 — 두 곳에 적으면 갈린다. */
  disclaimerText: { color: Colors.textMuted, fontSize: FontSize.xs },
});

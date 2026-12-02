// 📰 시장 브리핑 (AI Scan Lab 스타일)
// 매일 06:00 / 18:00 KST 자동 갱신 — Top 30 카드 + Top 10 심층 분석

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
import api, { type BriefingResp, type BriefingCard, type BriefingDeep } from '../src/api/client';
import { useSelectedStock } from '../src/store/selected';
import { briefingFailNote, BRIEFING_FAIL_TITLE } from '../src/lib/recordsFailNote';
import { kstTimeLabel } from '../src/lib/kstLabel';
import { scaledLineHeight } from '../src/lib/scaledLineHeight';
import { BRIEFING_LINE_HEIGHTS } from '../src/lib/briefingLineHeights';

type Slot = 'morning' | 'evening' | 'latest';

// 신호 색상 — 한국식 매수=빨강 / 매도=파랑 브랜드 토큰 파생
const SIGNAL_COLOR: Record<string, string> = {
  강매수: Colors.primary,
  매수: Colors.primaryLight,
  보유: Colors.neutral,
  매도: Colors.loss,
  강매도: Colors.lower,
};

// ★§178 정직 원칙 — `buildDemoBriefing()` 제거됨★
//   과거 이 화면은 `api.getTodayBriefings()` 가 실패하면 catch 에서
//   하드코딩 시세(삼성전자 74,800원 / SK하이닉스 182,000원 …)로 브리핑을 만들어
//   **실데이터와 구분 없이** 표시했다. 거기엔 계산된 '강매수/매수/매도' 신호와
//   "📈 진입 검토 — 거래량 동반 강세, 추세 추종 적합" 같은 투자권유 문구,
//   그리고 `Math.random()` 으로 만든 주문건수·예약건수까지 붙어 있었다.
//   즉 **백엔드가 죽어 있는 동안 사용자는 가짜 시세와 매매신호를 보고 있었다.**
//   이제 실패는 실패라고 표시한다(아래 error 상태).

export default function BriefingScreen() {
  const router = useRouter();
  const { setStock } = useSelectedStock();
  const [slot, setSlot] = useState<Slot>('latest');
  const [morning, setMorning] = useState<BriefingResp | null>(null);
  const [evening, setEvening] = useState<BriefingResp | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState(false);
  // ★조각 ㊳¹¹★ 실패 사유를 손에 쥔다 — 종전에는 `catch {` 가 예외를 인자로 받지도 않아
  //   '세션이 끊겼다' 와 '통신이 끊겼다' 가 같은 한 줄로 뭉개졌다(§178).
  const [failErr, setFailErr] = useState<unknown>(null);

  const load = useCallback(async () => {
    setLoadError(false);
    setFailErr(null); // 낡은 실패 사유를 새 조회 위에 남기지 않는다.
    try {
      const res = await api.getTodayBriefings();
      setMorning(res.data.morning);
      setEvening(res.data.evening);
    } catch (err) {
      // ★§178★ 데모 데이터로 대체하지 않는다 — 실패는 실패로 표시하되 사유까지 말한다.
      setMorning(null);
      setEvening(null);
      setLoadError(true);
      setFailErr(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const current: BriefingResp | null =
    slot === 'morning' ? morning : slot === 'evening' ? evening : evening || morning;

  // ★큰글씨 고객의 줄간격★ RN 은 `fontSize` 만 배율로 곱하고 `StyleSheet` 의
  //   `lineHeight` 는 안 곱한다 — 두 칸 다 밑수 1.4545 라 **115% 부터** 줄이 붙었다.
  //   폭·줄 수는 칸마다 다르다(`lib/briefingLineHeights` 머리주석의 실측).
  const { fontScale } = useWindowDimensions();
  const deepCommentLH = {
    lineHeight: scaledLineHeight(BRIEFING_LINE_HEIGHTS.deepComment, fontScale),
  };
  const disclaimerLH = {
    lineHeight: scaledLineHeight(BRIEFING_LINE_HEIGHTS.disclaimerText, fontScale),
  };

  if (loading) {
    return (
      <View style={styles.container}>
        <View style={styles.header}>
          <View style={styles.backBtn}>
            <Ionicons name="chevron-back" size={22} color={Colors.textPrimary} />
          </View>
          <Text style={styles.headerTitle}>📰 시장 브리핑</Text>
          <View style={{ width: 30 }} />
        </View>
        <View style={styles.tabRow}>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} width="31%" height={38} radius={Radius.sm} />
          ))}
        </View>
        <View style={styles.summaryRow}>
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} width={56} height={30} radius={Radius.pill} />
          ))}
        </View>
        <View style={{ paddingHorizontal: Spacing.lg, gap: Spacing.md, marginTop: Spacing.md }}>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} width="100%" height={96} radius={Radius.sm} />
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
      {/* 헤더 */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={22} color={Colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>📰 시장 브리핑</Text>
        <View style={{ width: 30 }} />
      </View>

      {/* 슬롯 탭 */}
      <View style={styles.tabRow}>
        {(['latest', 'morning', 'evening'] as Slot[]).map((s) => (
          <TouchableOpacity
            key={s}
            style={[styles.tab, slot === s && styles.tabActive]}
            onPress={() => setSlot(s)}
          >
            <Text style={[styles.tabText, slot === s && styles.tabTextActive]}>
              {s === 'latest' ? '최신' : s === 'morning' ? '오전 06:00' : '오후 18:00'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {!current ? (
        <EmptyState
          icon={loadError ? 'cloud-offline-outline' : 'newspaper-outline'}
          title={loadError ? BRIEFING_FAIL_TITLE : `아직 ${slot === 'morning' ? '오전' : '오후'} 브리핑이 없습니다`}
          description={
            loadError
              ? briefingFailNote(failErr)
              : '시장 브리핑은 매일 06:00 / 18:00 KST 에 자동 생성됩니다.'
          }
          style={styles.emptyBox}
        />
      ) : (
        <>
          {/* 메타 */}
          <View style={styles.metaBox}>
            <Text style={styles.metaDate}>{current.date} · {current.slot === 'morning' ? '오전' : '오후'} 브리핑</Text>
            {/* ★KST 로 못 박는다★ 바로 위 빈 상태 글이 「06:00 / 18:00 KST 에 자동 생성」
                이라고 못 박는데, 생성 시각만 기기 시간대로 찍혀 같은 화면이 스스로
                어긋났다. 날짜는 옆의 `metaDate` 에 이미 있으므로 시:분만 적는다.
                ★§178 — 못 읽은 시각은 지어내지 않는다★ 빈 문자열이면 줄을 안 그린다. */}
            {kstTimeLabel(current.generated_at) ? (
              <Text style={styles.metaGen}>{kstTimeLabel(current.generated_at)} 생성</Text>
            ) : null}
          </View>

          {/* 신호 요약 */}
          <View style={styles.summaryRow}>
            <SummaryChip label="강매수" count={current.summary.strong_buy} color={SIGNAL_COLOR.강매수} />
            <SummaryChip label="매수" count={current.summary.buy} color={SIGNAL_COLOR.매수} />
            <SummaryChip label="보유" count={current.summary.hold} color={SIGNAL_COLOR.보유} />
            <SummaryChip label="매도" count={current.summary.sell} color={SIGNAL_COLOR.매도} />
            <SummaryChip label="강매도" count={current.summary.strong_sell} color={SIGNAL_COLOR.강매도} />
          </View>

          {/* Top 10 심층 분석 */}
          <Text style={styles.sectionTitle}>🔬 Top 10 심층 분석</Text>
          {current.deep.map((d) => (
            <TouchableOpacity
              key={`deep_${d.code}`}
              style={styles.deepCard}
              onPress={() => {
                setStock({
                  code: d.code, name: d.name, price: d.price,
                  // ★아는 값을 버리지 않는다(2026-10-01)★ 브리핑 종목은 전부 KRX
                  //   국내주식이다(백엔드 `services/market_briefing` — 회원 주문·예약
                  //   종목코드 + KOSPI 대형주 시드). 이 칸을 비워 보내면 주문 화면의
                  //   장 상태 게이트가 자산군을 몰라 **서버에 묻지도 않고** 「장 마감」을
                  //   한 글자도 말하지 않았다(그 폼은 같은 빈 값을 국내주식으로 보고
                  //   주문은 받는다 — `lib/phoneOrderTarget`).
                  assetClass: 'stock',
                  change: Math.round(d.price * (d.change_pct / 100)),
                  changePct: d.change_pct, volume: d.volume,
                  // ★§178★ 시가·고가·저가·상하한가는 브리핑 응답에 없다.
                  //   과거엔 현재가에 ×1.02 / ×0.97 / ×1.3 / ×0.7 을 곱해 **지어냈다**.
                  //   0 으로 두면 상세화면이 실시세를 다시 조회해 채운다.
                  open: 0, high: 0, low: 0,
                  base: 0, upper: 0, lower: 0,
                  per: 0, pbr: 0,
                });
                router.push('/(tabs)/market');
              }}
            >
              <View style={styles.deepHeader}>
                <Text style={styles.deepName}>{d.name}</Text>
                <View style={[styles.signalChip, { backgroundColor: SIGNAL_COLOR[d.signal] }]}>
                  <Text style={styles.signalChipText}>{d.signal}</Text>
                </View>
              </View>
              <Text style={styles.deepCode}>{d.code} · 점수 {d.score}</Text>
              <Text style={styles.deepAction}>{d.action}</Text>
              <View style={styles.deepFooter}>
                <Text style={styles.deepFooterLabel}>리스크</Text>
                <Text style={styles.deepFooterValue}>{d.risk}</Text>
              </View>
              <Text style={[styles.deepComment, deepCommentLH]}>{d.comment}</Text>
            </TouchableOpacity>
          ))}

          {/* Top 30 카드 */}
          <Text style={styles.sectionTitle}>📊 Top {current.cards_total} 종목 카드</Text>
          <View style={styles.cardGrid}>
            {current.cards.map((c) => {
              const sigColor = SIGNAL_COLOR[c.signal];
              const priceColor =
                c.change_pct > 0 ? Colors.profit : c.change_pct < 0 ? Colors.loss : Colors.textMuted;
              return (
                <View key={`card_${c.code}`} style={styles.card}>
                  <View style={styles.cardTop}>
                    <Text style={styles.cardName} numberOfLines={1}>{c.name}</Text>
                    <View style={[styles.miniChip, { backgroundColor: sigColor }]}>
                      <Text style={styles.miniChipText}>{c.signal}</Text>
                    </View>
                  </View>
                  <Text style={styles.cardCode}>{c.code}</Text>
                  <Text style={[styles.cardPrice, { color: priceColor }]}>{c.price.toLocaleString()}</Text>
                  <Text style={[styles.cardPct, { color: priceColor }]}>
                    {c.change_pct >= 0 ? '+' : ''}{c.change_pct.toFixed(2)}%
                  </Text>
                </View>
              );
            })}
          </View>

          {/* 면책 */}
          <View style={styles.disclaimer}>
            <Text style={[styles.disclaimerText, disclaimerLH]}>
              ⚠️ 본 브리핑은 회원 거래 데이터 기반 통계 정보로, 투자 자문이 아닙니다.
              모든 매매 결정은 사용자 본인의 판단과 책임 하에 이루어져야 합니다.
            </Text>
          </View>
        </>
      )}

      <View style={{ height: 40 }} />
    </ScrollView>
  );
}

function SummaryChip({ label, count, color }: { label: string; count: number; color: string }) {
  return (
    <View style={[styles.sumChip, { borderColor: color }]}>
      <Text style={[styles.sumChipLabel, { color }]}>{label}</Text>
      <Text style={[styles.sumChipCount, { color }]}>{count}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    paddingTop: 12,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderDark,
  },
  backBtn: { width: 30 },
  headerTitle: {
    flex: 1, textAlign: 'center',
    color: Colors.textPrimary, fontSize: FontSize.lg, fontWeight: FontWeight.bold,
  },
  tabRow: {
    flexDirection: 'row',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    gap: 8,
  },
  tab: {
    flex: 1,
    paddingVertical: 10,
    backgroundColor: Colors.inputBg,
    borderRadius: Radius.sm,
    alignItems: 'center',
  },
  tabActive: { backgroundColor: Colors.primary },
  tabText: { color: Colors.textMuted, fontSize: FontSize.sm, fontWeight: FontWeight.medium },
  tabTextActive: { color: Colors.textPrimary, fontWeight: FontWeight.bold },

  metaBox: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
  },
  metaDate: { color: Colors.textPrimary, fontSize: FontSize.md, fontWeight: FontWeight.semibold },
  metaGen: { color: Colors.textMuted, fontSize: FontSize.xs, marginTop: 2 },

  summaryRow: {
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    flexWrap: 'wrap',
  },
  sumChip: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 10, paddingVertical: 6,
    borderRadius: Radius.pill, borderWidth: 1,
  },
  sumChipLabel: { fontSize: FontSize.xs, fontWeight: FontWeight.semibold },
  sumChipCount: { fontSize: FontSize.sm, fontWeight: FontWeight.bold },

  sectionTitle: {
    color: Colors.textPrimary, fontSize: FontSize.md, fontWeight: FontWeight.bold,
    paddingHorizontal: Spacing.lg, paddingTop: Spacing.lg, paddingBottom: Spacing.sm,
  },

  deepCard: {
    backgroundColor: Colors.surface,
    marginHorizontal: Spacing.lg,
    marginBottom: 10,
    padding: Spacing.md,
    borderRadius: Radius.sm,
    borderLeftWidth: 3,
    borderLeftColor: Colors.primary,
  },
  deepHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  deepName: { color: Colors.textPrimary, fontSize: FontSize.md, fontWeight: FontWeight.bold, flex: 1 },
  signalChip: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: Radius.pill },
  signalChipText: { color: Colors.textPrimary, fontSize: FontSize.xs, fontWeight: FontWeight.bold },
  deepCode: { color: Colors.textMuted, fontSize: FontSize.xs, marginTop: 2, marginBottom: 8 },
  deepAction: { color: Colors.textPrimary, fontSize: FontSize.sm, marginBottom: 8 },
  deepFooter: { flexDirection: 'row', gap: 8, marginBottom: 6 },
  deepFooterLabel: { color: Colors.textMuted, fontSize: FontSize.xs },
  deepFooterValue: { color: Colors.textPrimary, fontSize: FontSize.xs, fontWeight: FontWeight.medium },
  /* ★줄 높이는 여기 안 적는다★ `BRIEFING_LINE_HEIGHTS.deepComment`(16) 를
     `scaledLineHeight` 로 태운다 — 두 곳에 적으면 갈린다(시험이 못 박는다). */
  deepComment: { color: Colors.textMuted, fontSize: FontSize.xs },

  cardGrid: {
    flexDirection: 'row', flexWrap: 'wrap', gap: 8,
    paddingHorizontal: Spacing.lg,
  },
  card: {
    width: '48%',
    backgroundColor: Colors.surface,
    padding: 10,
    borderRadius: Radius.sm,
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardName: { color: Colors.textPrimary, fontSize: FontSize.sm, fontWeight: FontWeight.semibold, flex: 1, marginRight: 4 },
  cardCode: { color: Colors.textMuted, fontSize: FontSize.xs, marginTop: 2 },
  cardPrice: { fontSize: FontSize.md, fontWeight: FontWeight.bold, marginTop: 6 },
  cardPct: { fontSize: FontSize.xs, marginTop: 2 },
  miniChip: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: Radius.pill },
  miniChipText: { color: Colors.textPrimary, fontSize: FontSize.xxs, fontWeight: FontWeight.bold },

  emptyBox: { marginTop: Spacing.huge },

  disclaimer: {
    marginHorizontal: Spacing.lg,
    marginTop: Spacing.lg,
    padding: 12,
    backgroundColor: Colors.inputBg,
    borderRadius: Radius.sm,
  },
  /* ★줄 높이는 여기 안 적는다★ `BRIEFING_LINE_HEIGHTS.disclaimerText`(16) 를
     `scaledLineHeight` 로 태운다 — 두 곳에 적으면 갈린다. */
  disclaimerText: { color: Colors.textMuted, fontSize: FontSize.xs },
});

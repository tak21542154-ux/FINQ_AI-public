// 🔬 AI 매매 연구실 (v9.2 — Nunchi autoresearch 패턴)
// 챔피언 전략 + 실험 이력 + 현재 신호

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
import { scaledLineHeight } from '@/src/lib/scaledLineHeight';
import { AI_RESEARCH_LINE_HEIGHTS } from '@/src/lib/aiResearchLineHeights';
import { EmptyState, Skeleton } from '@/src/ui';
import api, {
  type AutoresearchExperiment,
  type AutoresearchBestResp,
} from '../src/api/client';
import { experimentStatusLabel } from '../src/lib/experimentStatusLabel';
import {
  AI_RESEARCH_METRIC_LABELS,
  experimentMetricChips,
} from '../src/lib/aiResearchMetricLabels';
import {
  aiResearchLoadState,
  settle,
  EXPERIMENTS_EMPTY_NO_REASON_DESC,
} from '../src/lib/aiResearchLoadState';

// ★§178 정직 원칙 — `buildDemoBest()` / `buildDemoExperiments()` 제거됨★
//   과거엔 조회 실패 시 **가짜 연구 성과**를 표시했다(샤프 20.634, MDD 0.3%,
//   거래 7,605건, '🏆 챔피언' 등급). 실행된 적 없는 백테스트 지표를 실적처럼
//   보여주던 것 — 조회 실패는 실패로 표시한다.

export default function AIResearchScreen() {
  const router = useRouter();
  // §178 사유 줄과 컴플라이언스 면책의 줄 높이를 글씨 배율만큼 같이 키운다.
  //   ★밑수가 두 띠다 — `noticeDesc` 는 1.6364 라 **130% 부터**, `disclaimerText` 는
  //   1.4545 라 **115% 부터** 붙는다(`src/lib/aiResearchLineHeights` 머리주석에 실측).
  const { fontScale } = useWindowDimensions();
  const noticeDescLH = {
    lineHeight: scaledLineHeight(AI_RESEARCH_LINE_HEIGHTS.noticeDesc, fontScale),
  };
  const disclaimerLH = {
    lineHeight: scaledLineHeight(AI_RESEARCH_LINE_HEIGHTS.disclaimerText, fontScale),
  };
  const [best, setBest] = useState<AutoresearchBestResp | null>(null);
  // ★`null`(못 물어봤다) 과 `[]`(물어봤고 정말 없다) 는 다른 뜻이다★
  const [experiments, setExperiments] = useState<AutoresearchExperiment[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  /** 무엇을 못 받았는지 이름으로 말하는 사유 상자. 둘 다 성공이면 null. */
  const [loadNote, setLoadNote] = useState<{ title: string; desc: string } | null>(null);
  /**
   * 실험 이력 빈상태의 설명 줄. ★화면이 손수 적지 않는다★ 종전에는 여기에
   * 「네트워크·서버 상태를 확인한 뒤 …」를 박아 둬서, 사유를 아는 날(세션 만료 등)에도
   * 위 사유 상자와 **다른 할 일**을 시켰다. 판정은 `lib/aiResearchLoadState` 한 벌이다.
   */
  const [expEmptyDesc, setExpEmptyDesc] = useState<string>(EXPERIMENTS_EMPTY_NO_REASON_DESC);

  const load = useCallback(async () => {
    // ★두 조회를 갈라서 판정한다★ 예전에는 `Promise.all` 한 묶음이라 실험 이력
    // 하나가 막히면 `catch` 가 **이미 받아 온 챔피언 전략까지 버렸다**(§178 —
    // 있는 것을 없다고 말한 것). 두 라우트는 답하는 함수가 서로 다르다
    // (`ai_autoresearch.py:46` `get_champion`+`seed_baseline` / `:58` `list_experiments`).
    const [b, e] = await Promise.all([
      settle(api.getAutoresearchBest().then((r) => r.data)),
      settle(api.getAutoresearchExperiments(50).then((r) => r.data)),
    ]);
    const st = aiResearchLoadState<AutoresearchBestResp, AutoresearchExperiment>({
      best: b,
      experiments: e,
    });
    // ★§178★ 가짜 연구 성과로 대체하지 않는다 — 받은 것만 그리고 나머지는 사유를 낸다.
    setBest(st.best);
    setExperiments(st.experiments);
    setLoadNote(st.errorTitle ? { title: st.errorTitle, desc: st.errorDesc || '' } : null);
    setExpEmptyDesc(st.experimentsEmptyDesc ?? EXPERIMENTS_EMPTY_NO_REASON_DESC);
    setLoading(false);
  }, []);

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
          <Text style={styles.headerTitle}>🔬 AI 매매 연구실</Text>
          <View style={{ width: 30 }} />
        </View>
        <View style={styles.skeletonChampion}>
          <Skeleton width={90} height={16} />
          <View style={styles.skeletonScoreRow}>
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} width="20%" height={30} radius={Radius.sm} />
            ))}
          </View>
        </View>
        <View style={{ paddingHorizontal: Spacing.lg, gap: Spacing.md }}>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} width="100%" height={64} radius={Radius.sm} />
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
        <Text style={styles.headerTitle}>🔬 AI 매매 연구실</Text>
        <View style={{ width: 30 }} />
      </View>

      {/* ★무엇을 못 받았는지 이름으로 말한다★ 예전에는 어느 쪽이 막혔든 챔피언
          카드가 통째로 사라져, 고객은 '연구 결과가 아직 없다' 로 읽었다(§178). */}
      {loadNote && (
        <View style={styles.noticeCard}>
          <Text style={styles.noticeTitle}>{loadNote.title}</Text>
          <Text style={[styles.noticeDesc, noticeDescLH]}>{loadNote.desc}</Text>
        </View>
      )}

      {/* 챔피언 카드 */}
      {best && (
        <View style={styles.championCard}>
          <View style={styles.championTop}>
            <Text style={styles.championBranch}>{best.champion.branch}</Text>
            <Text style={styles.championGrade}>{best.grade}</Text>
          </View>
          {/* ★이름표를 화면이 손수 적지 않는다★ 종전에는 여기와 아래 실험 이력 줄이
              **같은 지표 넷을 서로 다른 글자**로 적었다(여기 `MaxDD` · 아래 `DD`).
              판정은 `lib/aiResearchMetricLabels` 한 벌이다 — 값은 종전 그대로다. */}
          <View style={styles.scoreRow}>
            <ScoreCell label={AI_RESEARCH_METRIC_LABELS.score} value={best.champion.score.toFixed(2)} bold />
            <ScoreCell label={AI_RESEARCH_METRIC_LABELS.sharpe} value={best.champion.sharpe.toFixed(2)} />
            <ScoreCell label={AI_RESEARCH_METRIC_LABELS.maxDrawdown} value={`${best.champion.max_drawdown_pct.toFixed(2)}%`} />
            <ScoreCell label={AI_RESEARCH_METRIC_LABELS.trades} value={best.champion.num_trades.toLocaleString()} />
          </View>
          {best.champion.rationale ? (
            <Text style={styles.rationale}>{best.champion.rationale}</Text>
          ) : null}
        </View>
      )}

      {/* 핵심 파라미터 */}
      {best && Object.keys(best.champion.params || {}).length > 0 && (
        <View style={styles.paramsBlock}>
          <Text style={styles.sectionTitle}>핵심 파라미터</Text>
          <View style={styles.paramsGrid}>
            {Object.entries(best.champion.params).map(([k, v]) => (
              <View key={k} style={styles.paramCell}>
                <Text style={styles.paramKey}>{k}</Text>
                <Text style={styles.paramVal}>{typeof v === 'number' ? v : String(v)}</Text>
              </View>
            ))}
          </View>
        </View>
      )}

      {/* 실험 이력 */}
      <Text style={styles.sectionTitle}>📜 최근 실험</Text>
      {experiments === null || experiments.length === 0 ? (
        <EmptyState
          icon={experiments === null ? 'cloud-offline-outline' : 'flask-outline'}
          title={experiments === null ? '실험 이력을 불러오지 못했습니다' : '실험 이력이 아직 없습니다'}
          description={
            experiments === null
              ? expEmptyDesc
              : '자동 연구가 실행되면 실험 결과가 여기에 표시됩니다.'
          }
        />
      ) : (
        experiments.slice(0, 30).map((exp) => {
          /* ★판정 글자·표·색이 **한 자리**에서 나온다★ 종전에는 `status === 'kept'`
             하나로 셋을 갈라, 아는 둘이 아닌 상태도 「✗ DISCARDED」 로 적었다
             (`src/lib/experimentStatusLabel.ts` 머리말에 실측). */
          const verdict = experimentStatusLabel(exp.status);
          const kept = verdict.tone === 'kept';
          return (
            <View key={`${exp.branch}_${exp.timestamp}`} style={[styles.expRow, kept && styles.expRowKept]}>
              <View style={styles.expHeaderRow}>
                <Text style={styles.expBranch}>{exp.branch}</Text>
                {verdict.text ? (
                  <Text style={[styles.expStatus, { color: kept ? Colors.profit : Colors.textMuted }]}>
                    {verdict.text}
                  </Text>
                ) : null}
              </View>
              {/* ★위 챔피언 카드와 **같은 한 벌**에서 글자가 나온다★ 종전에는 이 넷이
                  `score`·`Sharpe`·`DD`·`trades` 라 순영문이어서 앱 전수 글자 시험의
                  그물(한글 섞인 노드만 본다)을 빠져나가 있었다. 접히는 배율은 종전과
                  같다 — 16칸 전수 실측(`_airesmetric_measured.json`). */}
              <View style={styles.expMetrics}>
                {experimentMetricChips(exp).map((m) => (
                  <Text key={m.key} style={styles.expMetric}>{m.text}</Text>
                ))}
              </View>
              {exp.rationale ? <Text style={styles.expRationale}>{exp.rationale}</Text> : null}
            </View>
          );
        })
      )}

      {/* 면책 */}
      <View style={styles.disclaimer}>
        <Text style={[styles.disclaimerText, disclaimerLH]}>
          ⚠️ {best?.disclaimer || '본 정보는 백테스트 결과이며 투자자문·매수추천이 아닙니다. 실거래는 사용자 사전 동의(ScheduledStrategy)를 통해서만 가능합니다.'}
        </Text>
      </View>

      <View style={{ height: 40 }} />
    </ScrollView>
  );
}

function ScoreCell({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <View style={styles.scoreCell}>
      <Text style={styles.scoreLabel}>{label}</Text>
      <Text style={[styles.scoreValue, bold && { fontSize: FontSize.lg }]}>{value}</Text>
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
  championCard: {
    margin: Spacing.lg,
    padding: Spacing.lg,
    backgroundColor: Colors.surface,
    borderRadius: Radius.sm,
    borderLeftWidth: 4,
    borderLeftColor: Colors.primary,
  },
  championTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  championBranch: { color: Colors.textPrimary, fontSize: FontSize.lg, fontWeight: FontWeight.bold },
  championGrade: { color: Colors.primary, fontSize: FontSize.md, fontWeight: FontWeight.semibold },
  scoreRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  scoreCell: { alignItems: 'center', flex: 1 },
  scoreLabel: { color: Colors.textMuted, fontSize: FontSize.xs, marginBottom: 4 },
  scoreValue: { color: Colors.textPrimary, fontSize: FontSize.md, fontWeight: FontWeight.semibold },
  rationale: { color: Colors.textMuted, fontSize: FontSize.xs, marginTop: 8, fontStyle: 'italic' },

  /** 사유 상자 — 제목만으로는 무엇이 멀쩡한지 알 수 없어 본문을 함께 낸다. */
  noticeCard: {
    marginHorizontal: Spacing.lg,
    marginTop: Spacing.lg,
    padding: Spacing.md,
    backgroundColor: Colors.surface,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.loss,
  },
  noticeTitle: { color: Colors.loss, fontSize: FontSize.xs, fontWeight: FontWeight.semibold },
  /* ★줄 높이는 여기 안 적는다★ `AI_RESEARCH_LINE_HEIGHTS.noticeDesc`(18) 를
     `scaledLineHeight` 로 태운다 — 두 곳에 적으면 갈린다(시험이 못 박는다). */
  noticeDesc: {
    color: Colors.textSecondary, fontSize: FontSize.xs, marginTop: Spacing.xs,
  },

  paramsBlock: { paddingHorizontal: Spacing.lg },
  paramsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  paramCell: {
    width: '31%', paddingVertical: 8, paddingHorizontal: 10,
    backgroundColor: Colors.inputBg, borderRadius: Radius.sm,
  },
  paramKey: { color: Colors.textMuted, fontSize: FontSize.xxs },
  paramVal: { color: Colors.textPrimary, fontSize: FontSize.sm, fontWeight: FontWeight.semibold, marginTop: 2 },

  sectionTitle: {
    color: Colors.textPrimary, fontSize: FontSize.md, fontWeight: FontWeight.bold,
    paddingHorizontal: Spacing.lg, paddingTop: Spacing.lg, paddingBottom: Spacing.sm,
  },
  // 로딩 스켈레톤
  skeletonChampion: {
    margin: Spacing.lg,
    padding: Spacing.lg,
    backgroundColor: Colors.surface,
    borderRadius: Radius.sm,
    borderLeftWidth: 4,
    borderLeftColor: Colors.border,
  },
  skeletonScoreRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: Spacing.lg },

  expRow: {
    marginHorizontal: Spacing.lg, marginBottom: 8,
    padding: 12, backgroundColor: Colors.surface, borderRadius: Radius.sm,
  },
  expRowKept: { borderLeftWidth: 3, borderLeftColor: Colors.profit },
  expHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  expBranch: { color: Colors.textPrimary, fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
  expStatus: { fontSize: FontSize.xs, fontWeight: FontWeight.semibold },
  expMetrics: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  expMetric: { color: Colors.textMuted, fontSize: FontSize.xs },
  expRationale: { color: Colors.textMuted, fontSize: FontSize.xs, marginTop: 6, fontStyle: 'italic' },

  disclaimer: {
    marginHorizontal: Spacing.lg, marginTop: Spacing.lg,
    padding: 12, backgroundColor: Colors.inputBg, borderRadius: Radius.sm,
  },
  /* ★줄 높이는 여기 안 적는다★ `AI_RESEARCH_LINE_HEIGHTS.disclaimerText`(16) 를
     `scaledLineHeight` 로 태운다 — 두 곳에 적으면 갈린다. */
  disclaimerText: { color: Colors.textMuted, fontSize: FontSize.xs },
});

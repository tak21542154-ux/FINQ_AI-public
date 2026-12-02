// 신규 사용자 온보딩 5단계 체크리스트 (v11 — 2026-05-19)
//
// 단계: signup → broker_added → paper_run → ai_used → real_run
// - 5개 단계를 카드 리스트로 표시
// - 미완료 단계의 "지금 시작" 버튼이 해당 화면으로 라우팅
// - 100% 완료 시 축하 메시지 + 홈 복귀
//
// 진입: 홈 상단 카드 / 설정 메뉴 / 가입 직후 자동

import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
} from 'react-native';
import { Stack, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors, FontSize, FontWeight, Spacing, Radius } from '@/constants/colors';
import { EmptyState, Skeleton } from '@/src/ui';
import api, { type OnboardingProgress, type OnboardingStep } from '../src/api/client';
import { onboardingFailNote } from '@/src/lib/onboardingFailNote';

const STEP_ROUTES: Record<OnboardingStep, { route?: string; cta: string; hint: string }> = {
  signup: { cta: '완료됨', hint: '가입 단계는 이미 완료되었습니다.' },
  broker_added: {
    route: '/instance-add',
    cta: '증권사·거래소 연결하기',
    hint: '국내/해외 주식, 코인 KR/현물/선물 중 한 곳 이상 연결',
  },
  paper_run: {
    route: '/paper-trading',
    cta: '모의투자 체험',
    hint: '실거래 전 무료 모의투자로 전략 검증',
  },
  ai_used: {
    route: '/copilot',
    cta: 'AI 코파일럿 열기',
    hint: 'AI에게 시장 질문을 던져 매매 정보 얻기',
  },
  real_run: {
    route: '/scheduled-new',
    cta: '첫 예약매매 등록',
    hint: '내가 등록하고 동의한 조건 그대로 실거래',
  },
};

export default function OnboardingScreen() {
  const [progress, setProgress] = useState<OnboardingProgress | null>(null);
  // ★조각 ᵈʳᵛ-g¹ — 못 읽은 «이유» 를 버리지 않는다★ `myLicenseFailNote.ts` 머리말 참조.
  //  가입 직후에도 열리는 화면이라, 사유를 덮으면 처음 온 고객이 제 폰부터 의심한다.
  const [progressErr, setProgressErr] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const { data } = await api.getOnboardingProgress();
      setProgress(data);
      setProgressErr(null);
    } catch (e) {
      console.warn('온보딩 진행률 로드 실패', e);
      setProgressErr(e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const onRefresh = () => {
    setRefreshing(true);
    load();
  };

  const handleAction = (step: OnboardingStep) => {
    const route = STEP_ROUTES[step]?.route;
    if (route) router.push(route as any);
  };

  if (loading) {
    return (
      <View style={styles.container}>
        <Stack.Screen options={{ title: '시작 가이드', headerStyle: { backgroundColor: Colors.background } }} />
        <View style={{ padding: Spacing.md }}>
          <View style={styles.skeletonHeaderCard}>
            <Skeleton width={140} height={18} />
            <Skeleton width="80%" height={12} style={{ marginTop: Spacing.md }} />
            <Skeleton width="100%" height={10} radius={5} style={{ marginTop: Spacing.md }} />
          </View>
          {[0, 1, 2, 3, 4].map((i) => (
            <View key={i} style={styles.skeletonStep}>
              <Skeleton width={36} height={36} radius={18} />
              <View style={{ flex: 1, gap: Spacing.sm }}>
                <Skeleton width="50%" height={13} />
                <Skeleton width="80%" height={11} />
              </View>
            </View>
          ))}
        </View>
      </View>
    );
  }

  if (!progress) {
    return (
      <View style={styles.container}>
        <Stack.Screen options={{ title: '시작 가이드', headerStyle: { backgroundColor: Colors.background } }} />
        <View style={styles.centered}>
          <EmptyState
            icon="rocket-outline"
            title="진행률을 불러올 수 없습니다"
            description={onboardingFailNote(progressErr)}
            actionLabel="다시 시도"
            onAction={() => { setLoading(true); load(); }}
            tone="brand"
          />
        </View>
      </View>
    );
  }

  const isComplete = progress.percent === 100;

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: '시작 가이드', headerStyle: { backgroundColor: Colors.background } }} />
      <ScrollView
        contentContainerStyle={{ padding: Spacing.md, paddingBottom: 80 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />}
      >
        {/* 진행률 헤더 */}
        <View style={styles.headerCard}>
          <Text style={styles.headerTitle}>
            {isComplete ? '🎉 모든 단계 완료!' : '환영합니다 👋'}
          </Text>
          <Text style={styles.headerSubtitle}>
            {isComplete
              ? '핀큐AI의 모든 핵심 기능을 사용해보셨습니다.'
              : '5단계만 완료하면 핀큐AI를 자유롭게 사용할 수 있어요.'}
          </Text>
          <View style={styles.progressBar}>
            <View style={[styles.progressFill, { width: `${progress.percent}%` }]} />
          </View>
          <Text style={styles.progressLabel}>
            {progress.completed.length} / {progress.total_steps} 완료 ({progress.percent}%)
          </Text>
        </View>

        {/* 단계 카드 리스트 */}
        {progress.steps.map((s, idx) => {
          const meta = STEP_ROUTES[s.key];
          const isNext = !s.done && progress.next_step === s.key;
          return (
            <View
              key={s.key}
              style={[styles.stepCard, s.done && styles.stepDone, isNext && styles.stepNext]}
            >
              <View style={styles.stepHeader}>
                <View style={styles.stepNumber}>
                  {s.done ? (
                    <Ionicons name="checkmark-circle" size={28} color={Colors.success} />
                  ) : (
                    <Text style={styles.stepNumberText}>{idx + 1}</Text>
                  )}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.stepTitle, s.done && styles.stepTitleDone]}>{s.label}</Text>
                  <Text style={styles.stepHint}>{meta.hint}</Text>
                </View>
              </View>
              {!s.done && meta.route && (
                <TouchableOpacity
                  style={[styles.cta, isNext && styles.ctaPrimary]}
                  onPress={() => handleAction(s.key)}
                >
                  <Text style={[styles.ctaText, isNext && styles.ctaTextPrimary]}>{meta.cta}</Text>
                  <Ionicons
                    name="arrow-forward"
                    size={16}
                    color={isNext ? Colors.textPrimary : Colors.primary}
                  />
                </TouchableOpacity>
              )}
              {s.done && s.at && (
                <Text style={styles.stepDoneAt}>완료일: {new Date(s.at).toLocaleString('ko-KR')}</Text>
              )}
            </View>
          );
        })}

        {isComplete && (
          <TouchableOpacity style={styles.homeBtn} onPress={() => router.replace('/(tabs)')}>
            <Text style={styles.homeBtnText}>홈으로 돌아가기</Text>
          </TouchableOpacity>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  headerCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    padding: Spacing.md,
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  headerTitle: {
    color: Colors.textPrimary,
    fontSize: FontSize.xl,
    fontWeight: FontWeight.bold as any,
    marginBottom: 4,
  },
  headerSubtitle: { color: Colors.textMuted, fontSize: FontSize.sm, marginBottom: Spacing.md },
  progressBar: {
    height: 10,
    backgroundColor: Colors.background,
    borderRadius: 5,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  progressFill: { height: '100%', backgroundColor: Colors.primary },
  progressLabel: {
    color: Colors.textMuted,
    fontSize: FontSize.xs,
    marginTop: 6,
    textAlign: 'right',
  },
  stepCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    padding: Spacing.md,
    marginBottom: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  stepDone: { opacity: 0.7 },
  stepNext: { borderColor: Colors.primary, borderWidth: 2 },
  stepHeader: { flexDirection: 'row', alignItems: 'flex-start' },
  stepNumber: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: Spacing.sm,
  },
  stepNumberText: {
    color: Colors.textPrimary,
    fontSize: FontSize.md,
    fontWeight: FontWeight.bold as any,
  },
  stepTitle: { color: Colors.textPrimary, fontSize: FontSize.md, fontWeight: FontWeight.semibold as any },
  stepTitleDone: { color: Colors.textMuted, textDecorationLine: 'line-through' },
  stepHint: { color: Colors.textMuted, fontSize: FontSize.xs, marginTop: 2 },
  cta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.background,
    paddingVertical: 10,
    borderRadius: Radius.sm,
    marginTop: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.primary,
    gap: 6,
  },
  ctaPrimary: { backgroundColor: Colors.primary },
  ctaText: { color: Colors.primary, fontSize: FontSize.sm, fontWeight: FontWeight.semibold as any },
  ctaTextPrimary: { color: Colors.textPrimary },
  stepDoneAt: { color: Colors.textMuted, fontSize: FontSize.xs, marginTop: 6, textAlign: 'right' },
  homeBtn: {
    backgroundColor: Colors.primary,
    paddingVertical: 14,
    borderRadius: Radius.md,
    alignItems: 'center',
    marginTop: Spacing.md,
  },
  homeBtnText: { color: Colors.textPrimary, fontSize: FontSize.md, fontWeight: FontWeight.bold as any },

  // 로딩 스켈레톤
  skeletonHeaderCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    padding: Spacing.md,
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  skeletonStep: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    padding: Spacing.md,
    marginBottom: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.border,
  },
});

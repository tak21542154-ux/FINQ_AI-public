// ⚡ AI 자동화 (v9.2 — clawflows 패턴)
// 워크플로우 목록 + 토글 + 즉시 실행 + 마지막 결과 미리보기

import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
  Switch,
  Alert,
  useWindowDimensions,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors, FontSize, FontWeight, Spacing, Radius } from '@/constants/colors';
import { EmptyState, Skeleton } from '@/src/ui';
import api, { type WorkflowDto, type WorkflowRunResp } from '../src/api/client';
import { workflowLastRunView } from '../src/lib/workflowLastRun';
import { workflowsViewState, workflowsEnabledNote } from '../src/lib/workflowListState';
import { apiErrorText } from '../src/lib/apiErrorText';
import { scaledLineHeight } from '../src/lib/scaledLineHeight';
import { AI_WORKFLOWS_LINE_HEIGHTS } from '../src/lib/aiWorkflowsLineHeights';
import { workflowsIntroText } from '../src/lib/aiWorkflowsIntro';


export default function AIWorkflowsScreen() {
  const router = useRouter();
  const [workflows, setWorkflows] = useState<WorkflowDto[]>([]);
  const [enabled, setEnabled] = useState<Set<string>>(new Set());
  const [running, setRunning] = useState<string | null>(null);
  const [lastOutput, setLastOutput] = useState<Record<string, string>>({});
  // ★정의된 시각에 돈 결과★ 서버에 쌓여 있던 것을 꺼내 쥔다(조각 ᵈʳᵛ-ʷᶠˡᵒᵍ).
  // 값이 **없는 것**(아직/못 받음)과 **빈 배열**(받았는데 0건)은 다른 사실이다 —
  // 판정은 `lib/workflowLastRun` 이 하고, 여기서는 받은 것만 그대로 쥔다.
  const [runs, setRuns] = useState<Record<string, WorkflowRunResp[]>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<unknown>(null);
  // ★켜짐/꺼짐을 못 읽은 회를 쥔다★ 종전에는 `catch {}` 가 이것을 버려, 세션이 끊긴
  // 회에도 스위치가 전부 «꺼짐» 으로 그려졌다(판정은 `workflowsEnabledNote`).
  const [enabledError, setEnabledError] = useState<unknown>(null);

  // ★큰글씨를 쓰는 고객의 줄간격★ RN 은 `fontSize` 만 시스템 배율로 곱하고 StyleSheet 의
  // `lineHeight` 는 안 곱한다 — 그대로 두면 배율을 올린 고객 화면에서 이 화면의 네 문장이
  // 서로 붙는다. 값 한 벌·폭 셈·줄 수·게이트는 `lib/aiWorkflowsLineHeights` 머리주석에.
  // ★깨지는 배율이 칸마다 다르다★ intro/경고는 130% 부터, 결과·면책은 **115%** 부터다.
  const { fontScale } = useWindowDimensions();
  const introLh = { lineHeight: scaledLineHeight(AI_WORKFLOWS_LINE_HEIGHTS.intro, fontScale) };
  const staleLh = { lineHeight: scaledLineHeight(AI_WORKFLOWS_LINE_HEIGHTS.enabledStaleNote, fontScale) };
  const outputLh = { lineHeight: scaledLineHeight(AI_WORKFLOWS_LINE_HEIGHTS.outputText, fontScale) };
  const disclaimerLh = { lineHeight: scaledLineHeight(AI_WORKFLOWS_LINE_HEIGHTS.disclaimerText, fontScale) };

  const load = useCallback(async () => {
    try {
      const wf = await api.listWorkflows();
      setWorkflows(wf.data.items);
      try {
        const en = await api.listEnabledWorkflows();
        setEnabled(new Set(en.data.enabled));
        setEnabledError(null);
      } catch (e) {
        // ★삼키지 않는다(조각 ᵈʳᵛ-h⁴ᵈ)★ 목록은 받았는데 «내가 켜 둔 이름» 만 못 받은
        // 회다. 여기서 버리면 빈 `enabled` 가 그대로 그려져 스위치가 전부 꺼짐이 된다.
        // 읽어 둔 값은 지우지 않고(당겨서 새로고침 한 회의 실패로 앞을 버리지 않는다)
        // 사유만 쥔다 — 화면이 그 한 줄을 스위치 위에 적는다.
        setEnabledError(e);
      }
      setLoaded(true);
      setError(null);
      // ★자동 실행 결과를 화면으로 꺼내 온다★ 종전에는 `getWorkflowLogs` 를 부르는
      // 화면이 **0곳**이어서, 정의된 시각에 돈 결과가 서버에만 쌓이고 고객 눈에는
      // 한 번도 안 띄었다(그래서 「고장났다」 고 읽혔다).
      // ⑴ 카드별로 따로 받는다 — 한 워크플로우가 실패해도 나머지는 그린다.
      // ⑵ 못 받은 카드는 **아무 말도 안 한다**(§178) — 「결과 없음」 을 지어내지 않는다.
      await Promise.all(
        wf.data.items.map(async (w) => {
          try {
            const lg = await api.getWorkflowLogs(w.name, 3);
            setRuns((prev) => ({ ...prev, [w.name]: lg.data.runs ?? [] }));
          } catch {
            // 이 카드의 로그만 못 받은 회 — 쥔 값이 있으면 지우지 않는다.
          }
        }),
      );
    } catch (e) {
      // ★못 읽은 것을 지어내지 않는다(§178)★ 여기서 데모 5개를 그리면
      // '평일 08:30 KST' 같은 실행 시각이 내 자동화 사실로 읽힌다.
      // 이미 받아 둔 목록이 있으면 지우지 않는다 — 판정은 순수 함수 쪽에 있다.
      setError(e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const toggle = async (name: string, on: boolean) => {
    try {
      if (on) await api.enableWorkflow(name);
      else await api.disableWorkflow(name);
      const next = new Set(enabled);
      on ? next.add(name) : next.delete(name);
      setEnabled(next);
      // ★스위치가 결과를 가른다★ 서버는 켜 둔 워크플로우의 「정의된 시각」 결과만
      // 내려준다 — 토글 직후 이 카드의 로그를 다시 받아야 화면이 사실과 맞는다
      // (켜면 쌓여 있던 결과가 바로 뜨고, 끄면 그 자리에 꺼짐 안내가 뜬다).
      try {
        const lg = await api.getWorkflowLogs(name, 3);
        setRuns((prev) => ({ ...prev, [name]: lg.data.runs ?? [] }));
      } catch {
        // 로그만 못 받은 회 — 토글은 이미 섰다. 쥔 값을 지우지 않는다(§178).
      }
    } catch (e: any) {
      Alert.alert(
        on ? '자동화 켜기 실패' : '자동화 끄기 실패',
        apiErrorText(e, on ? `'${name}' 을(를) 켜지 못했습니다.` : `'${name}' 을(를) 끄지 못했습니다.`),
      );
    }
  };

  const runNow = async (name: string) => {
    setRunning(name);
    try {
      const res = await api.runWorkflow(name);
      const out = res.data.output_md || '';
      setLastOutput((prev) => ({ ...prev, [name]: out }));
    } catch (e: any) {
      Alert.alert('실행 실패', apiErrorText(e, `'${name}' 을(를) 지금 실행하지 못했습니다.`));
    } finally {
      setRunning(null);
    }
  };

  if (loading) {
    return (
      <View style={styles.container}>
        <View style={styles.header}>
          <View style={styles.backBtn}>
            <Ionicons name="chevron-back" size={22} color={Colors.textPrimary} />
          </View>
          <Text style={styles.headerTitle}>⚡ AI 자동화</Text>
          <View style={{ width: 30 }} />
        </View>
        <View style={{ paddingTop: Spacing.lg }}>
          {[0, 1, 2, 3].map((i) => (
            <View key={i} style={styles.skeletonCard}>
              <View style={styles.skeletonCardHead}>
                <Skeleton width={36} height={36} radius={Radius.sm} />
                <View style={{ flex: 1, gap: Spacing.sm }}>
                  <Skeleton width="55%" height={14} />
                  <Skeleton width="80%" height={11} />
                </View>
                <Skeleton width={40} height={22} radius={Radius.pill} />
              </View>
            </View>
          ))}
        </View>
      </View>
    );
  }

  // 목록을 그려도 되는지 · 못 그리면 무슨 말을 할지. 판정은 화면 밖 순수 함수에 있다.
  const view = workflowsViewState({ workflowCount: workflows.length, loaded, error });
  // 스위치를 믿어도 되는가. 못 읽었으면 그 사유를 그대로 싣는다(§178).
  const enabledNote = workflowsEnabledNote(enabledError);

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
        <Text style={styles.headerTitle}>⚡ AI 자동화</Text>
        <View style={{ width: 30 }} />
      </View>

      {/* ★채널 한 벌은 `lib/aiWorkflowsIntro` 한 곳만 든다★ 종전 이 자리는 결과가
          「텔레그램/푸시로」 온다고 적었는데, 고객에게 닿는 채널은 **0개**였다
          (텔레그램은 운영자 고정 chat_id · 푸시 코드 0건). 왜 그렇게 세었는지는
          그 파일 머리주석에. */}
      {view.showWorkflows && (
        <Text style={[styles.intro, introLh]}>{workflowsIntroText()}</Text>
      )}

      {view.unloaded && (
        <EmptyState
          icon={view.unloaded.reason === 'failed' ? 'alert-circle-outline' : 'flash-outline'}
          title={view.unloaded.title}
          description={view.unloaded.note}
          actionLabel="다시 시도"
          onAction={() => { void onRefresh(); }}
        />
      )}

      {/* ★스위치가 «지금 설정» 인지 먼저 말한다(§178)★ 목록은 진짜인데 켜짐/꺼짐만
          못 받은 회가 있다 — 그때 전부 꺼짐으로 보이면 켜 둔 자동화를 꺼진 줄 안다. */}
      {view.showWorkflows && enabledNote ? (
        <Text style={[styles.enabledStaleNote, staleLh]}>{enabledNote}</Text>
      ) : null}

      {workflows.map((wf) => {
        const on = enabled.has(wf.name);
        // 결과 상자에 무엇을 적을지 — 판정은 화면 밖 순수 함수가 한다.
        // ★스위치를 끼운다★ 꺼 둔 카드는 서버가 「정의된 시각」 결과를 안 내려준다
        // (`/logs` + `executor.is_run_visible_to`) — 그 회에 「아직 그 시각이 안
        // 지났다」 고 적으면 거짓이라, 안내문이 갈린다.
        const lastRun = workflowLastRunView({
          runs: runs[wf.name] ?? null,
          justRan: lastOutput[wf.name],
          scheduled: !wf.on_demand_only,
          enabled: on,
        });
        return (
          <View key={wf.name} style={styles.card}>
            <View style={styles.cardHeader}>
              <Text style={styles.cardEmoji}>{wf.emoji}</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardName}>{wf.name}</Text>
                <Text style={styles.cardDesc}>{wf.description}</Text>
                <Text style={styles.cardSched}>📅 {wf.schedule || '온디맨드'}</Text>
              </View>
              <Switch
                value={on}
                onValueChange={(v) => toggle(wf.name, v)}
                trackColor={{ false: Colors.borderDark, true: Colors.primary }}
                thumbColor={Colors.textPrimary}
              />
            </View>
            <View style={styles.cardActions}>
              <TouchableOpacity
                style={[styles.runBtn, running === wf.name && styles.runBtnDisabled]}
                onPress={() => runNow(wf.name)}
                disabled={running === wf.name}
              >
                {running === wf.name ? (
                  <ActivityIndicator size="small" color={Colors.textPrimary} />
                ) : (
                  <Text style={styles.runBtnText}>▶ 지금 실행</Text>
                )}
              </TouchableOpacity>
            </View>
            {lastRun && (
              <View style={styles.outputBox}>
                <Text style={styles.outputTitle}>{lastRun.title}</Text>
                <Text
                  style={[styles.outputText, outputLh, !lastRun.hasOutput && styles.outputNote]}
                  numberOfLines={lastRun.hasOutput ? 20 : 4}
                >
                  {lastRun.body}
                </Text>
              </View>
            )}
          </View>
        );
      })}

      <View style={styles.disclaimer}>
        <Text style={[styles.disclaimerText, disclaimerLh]}>
          ⚠️ 워크플로우 결과는 정보 제공용이며 투자 자문이 아닙니다.
          매매 결정은 사용자 본인의 판단과 책임 하에 이루어져야 합니다.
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
  // ★줄 높이는 여기 안 적는다★ `lib/aiWorkflowsLineHeights` 한 벌 + `scaledLineHeight`.
  intro: { color: Colors.textMuted, fontSize: FontSize.sm, padding: Spacing.lg },
  enabledStaleNote: {
    color: Colors.warning, fontSize: FontSize.xs,
    paddingHorizontal: Spacing.lg, paddingBottom: Spacing.sm,
  },
  card: {
    marginHorizontal: Spacing.lg, marginBottom: 10,
    padding: Spacing.md, backgroundColor: Colors.surface, borderRadius: Radius.sm,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  cardEmoji: { fontSize: 28 },
  cardName: { color: Colors.textPrimary, fontSize: FontSize.md, fontWeight: FontWeight.bold },
  cardDesc: { color: Colors.textMuted, fontSize: FontSize.xs, marginTop: 2 },
  cardSched: { color: Colors.primary, fontSize: FontSize.xs, marginTop: 4 },
  cardActions: { flexDirection: 'row', marginTop: 10 },
  runBtn: {
    backgroundColor: Colors.primary,
    paddingHorizontal: 16, paddingVertical: 8,
    borderRadius: Radius.sm,
  },
  runBtnDisabled: { opacity: 0.5 },
  runBtnText: { color: Colors.textPrimary, fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
  outputBox: {
    marginTop: 10, padding: 10,
    backgroundColor: Colors.inputBg, borderRadius: Radius.sm,
  },
  outputTitle: { color: Colors.textMuted, fontSize: FontSize.xs, marginBottom: 4 },
  outputText: { color: Colors.textPrimary, fontSize: FontSize.xs },
  // 「아직 결과가 없다」 안내 — 결과 본문과 **다른 색**이라야 결과로 안 읽힌다.
  // 글자 크기는 결과 본문과 같아서(FontSize.xs) 줄 높이 한 벌(`outputText`)을 같이 쓴다.
  outputNote: { color: Colors.textMuted },
  disclaimer: {
    marginHorizontal: Spacing.lg, marginTop: Spacing.lg,
    padding: 12, backgroundColor: Colors.inputBg, borderRadius: Radius.sm,
  },
  disclaimerText: { color: Colors.textMuted, fontSize: FontSize.xs },

  // 로딩 스켈레톤
  skeletonCard: {
    marginHorizontal: Spacing.lg,
    marginBottom: Spacing.base,
    padding: Spacing.md,
    backgroundColor: Colors.surface,
    borderRadius: Radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
  },
  skeletonCardHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.lg },
});

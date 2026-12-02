// 📋 본인 실주문 감사 로그 (v9.4 compliance)
// 자본시장법 §6 — 모든 ScheduledStrategy 실주문 결과를 영구 보관, 사용자가 직접 확인

import React, { useCallback, useEffect, useRef, useState } from 'react';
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
import api, { type AuditRecord } from '../src/api/client';
import { auditFailNote, AUDIT_FAIL_TITLE } from '@/src/lib/recordsFailNote';
import { serverLogTime } from '@/src/lib/serverLogTime';
import { scaledLineHeight } from '@/src/lib/scaledLineHeight';
import { MY_AUDIT_LINE_HEIGHTS } from '@/src/lib/myAuditLineHeights';
import {
  auditSummaryState,
  auditQueryKey,
  auditStaleDecision,
  isFailedAuditResult,
  AUDIT_LIMIT_STEPS,
} from '@/src/lib/auditSummaryState';

type ActionFilter = '' | 'BUY' | 'SELL' | 'CANCEL';

// ★§178 정직 원칙 — `buildDemo()` 제거됨★
//   과거 이 화면은 감사로그 조회가 실패하면 catch 에서 **가짜 실주문 감사기록**을
//   표시했다(주문번호 '0000123456', 'SUCCESS reason=take_profit pnl=+12000 (+1.37%)',
//   'ScheduledStrategy#42 venue=NXT' 등). 감사기록은 실주문의 법적 증적이므로
//   **지어내는 것 자체가 금지**다 — 조회 실패는 실패로 표시한다.

export default function MyAuditScreen() {
  const router = useRouter();
  // 안내·§178 사유·컴플라이언스 면책 세 줄의 줄 높이를 글씨 배율만큼 같이 키운다.
  //   ★밑수가 두 띠다 — `intro` 는 1.5 라 **130% 부터**, 아래 두 칸은 1.4545 라
  //   **115% 부터** 붙는다(`src/lib/myAuditLineHeights` 머리주석에 실측이 있다).
  const { fontScale } = useWindowDimensions();
  const introLH = { lineHeight: scaledLineHeight(MY_AUDIT_LINE_HEIGHTS.intro, fontScale) };
  const summaryNoteLH = {
    lineHeight: scaledLineHeight(MY_AUDIT_LINE_HEIGHTS.summaryNote, fontScale),
  };
  const disclaimerLH = {
    lineHeight: scaledLineHeight(MY_AUDIT_LINE_HEIGHTS.disclaimerText, fontScale),
  };
  const [items, setItems] = useState<AuditRecord[]>([]);
  const [days, setDays] = useState(7);
  const [action, setAction] = useState<ActionFilter>('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState(false);
  // ★사유를 버리지 않는다(조각 ㋿¹⁴⁹)★ 종전에는 `catch {}` 가 예외를 인자로 받지도
  //   않아 `인증 만료`·`API Error: 500`·절전 기상 안내가 전부 「네트워크·서버 상태를
  //   확인」 한 마디로 뭉개졌다. 세션이 끊긴 고객은 당겨도 안 풀린다(§178).
  const [loadFail, setLoadFail] = useState<string>('');
  // 라우트가 받는 상한 안에서만 올린다(`audit.py:24` — 1~1000).
  const [limit, setLimit] = useState<number>(AUDIT_LIMIT_STEPS[0]);
  const [loadingMore, setLoadingMore] = useState(false);
  // ★실패한 회에 이미 읽던 기록을 지우지 않는다(조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽ⁿᵛ⁾)★ 요약이 세는 수는
  //   «마지막으로 성공한» 조회의 것이라 그때의 상한으로 판정해야 `+` 가 안 사라진다.
  const [staleNote, setStaleNote] = useState<string | null>(null);
  const [loadedLimit, setLoadedLimit] = useState<number>(AUDIT_LIMIT_STEPS[0]);
  const itemsRef = useRef<AuditRecord[]>([]);
  const loadedQueryRef = useRef<string | null>(null);

  const load = useCallback(async () => {
    setLoadError(false);
    setLoadFail('');
    const query = auditQueryKey({ days, action });
    try {
      const r = await api.getMyAuditLog(days, action || undefined, limit);
      itemsRef.current = r.data.items;
      loadedQueryRef.current = query;
      setItems(r.data.items);
      setLoadedLimit(limit);
      setStaleNote(null);
    } catch (e) {
      // ★§178★ 감사기록은 절대 지어내지 않는다.
      const failText = auditFailNote(e);
      // 같은 질문을 다시 물었다가 실패한 회는 앞 기록을 남기고 「지금 값이 아니다」를
      // 붙인다. 칩을 바꾼 회는 종전대로 버린다 — 다른 질문의 답이다.
      const stale = auditStaleDecision({
        failText,
        loadedQuery: loadedQueryRef.current,
        currentQuery: query,
        loadedCount: itemsRef.current.length,
      });
      if (!stale.keep) {
        itemsRef.current = [];
        setItems([]);
      }
      setStaleNote(stale.note);
      setLoadError(true);
      setLoadFail(failText);
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, [days, action, limit]);

  useEffect(() => { load(); }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  // ★§178★ 조회가 실패했으면 건수를 세지 않는다 — `0` 은 '없다' 는 계좌 사실이다.
  //   단, 앞 기록을 남긴 회(`staleNote`)는 그 목록이 온전하므로 그때의 상한으로 센다.
  const summary = auditSummaryState({
    loadError: loadError && staleNote === null,
    items,
    limit: loadedLimit,
  });

  const loadMore = () => {
    const next = summary.kind === 'counts' ? summary.nextLimit : null;
    if (next === null || loadingMore) return;
    setLoadingMore(true);
    // 앞 회차가 이미 이 상한으로 올렸다가 실패했으면 `limit` 이 안 바뀌어 `load()` 가
    // 다시 돌지 않는다 — 그때는 직접 부른다.
    if (next === limit) void load();
    else setLimit(next);
  };

  if (loading) {
    return (
      <View style={styles.container}>
        <View style={styles.header}>
          <View style={styles.backBtn}>
            <Ionicons name="chevron-back" size={22} color={Colors.textPrimary} />
          </View>
          <Text style={styles.headerTitle}>📋 실주문 감사 로그</Text>
          <View style={{ width: 30 }} />
        </View>
        <View style={styles.skeletonList}>
          {[0, 1, 2].map((i) => (
            <View key={i} style={styles.skeletonRow}>
              <View style={styles.skeletonRowHead}>
                <Skeleton width={50} height={13} />
                <Skeleton width={70} height={13} />
              </View>
              <Skeleton width="90%" height={11} style={{ marginTop: Spacing.md }} />
              <Skeleton width="60%" height={11} style={{ marginTop: Spacing.sm }} />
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
        <Text style={styles.headerTitle}>📋 실주문 감사 로그</Text>
        <View style={{ width: 30 }} />
      </View>

      <Text style={[styles.intro, introLH]}>
        모든 ScheduledStrategy 실주문 결과 (성공 / 실패 / 오류) 가 변경 불가능 (append-only) 로 영구 보관됩니다.
        자본시장법 §6 compliance 증빙용.
      </Text>

      {/* 필터 */}
      <View style={styles.filterRow}>
        <Text style={styles.filterLabel}>기간:</Text>
        {[1, 7, 30].map((d) => (
          <TouchableOpacity
            key={d}
            style={[styles.filterChip, days === d && styles.filterChipActive]}
            onPress={() => setDays(d)}
          >
            <Text style={[styles.filterChipText, days === d && styles.filterChipTextActive]}>
              {d}일
            </Text>
          </TouchableOpacity>
        ))}
      </View>
      <View style={styles.filterRow}>
        <Text style={styles.filterLabel}>동작:</Text>
        {(['', 'BUY', 'SELL', 'CANCEL'] as ActionFilter[]).map((a) => (
          <TouchableOpacity
            key={a || 'all'}
            style={[styles.filterChip, action === a && styles.filterChipActive]}
            onPress={() => setAction(a)}
          >
            <Text style={[styles.filterChipText, action === a && styles.filterChipTextActive]}>
              {a || '전체'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* ★이미 읽던 기록을 지우지 않는다★ 남긴 회에만 「지금 값이 아니다」를 적는다. */}
      {staleNote !== null && <Text style={[styles.summaryNote, summaryNoteLH]}>⚠️ {staleNote}</Text>}

      {/* 요약 */}
      <View style={styles.summaryRow}>
        {summary.cells.map((c) => (
          <SumCell
            key={c.key}
            label={c.label}
            value={c.value}
            color={
              summary.kind === 'unknown'
                ? Colors.textMuted
                : c.key === 'buy' ? Colors.profit
                : c.key === 'sell' ? Colors.loss
                : c.key === 'failed' ? Colors.warning
                : undefined
            }
          />
        ))}
      </View>
      {summary.kind === 'unknown' ? (
        <Text style={[styles.summaryNote, summaryNoteLH]}>⚠️ {summary.reason}</Text>
      ) : summary.note ? (
        <View style={styles.summaryNoteRow}>
          <Text style={[styles.summaryNote, summaryNoteLH]}>{summary.note}</Text>
          {summary.nextLimit !== null && (
            <TouchableOpacity
              style={[styles.moreBtn, loadingMore && styles.moreBtnBusy]}
              onPress={loadMore}
              disabled={loadingMore}
            >
              <Text style={styles.moreBtnText}>
                {loadingMore ? '불러오는 중…' : `더 보기 (${summary.nextLimit.toLocaleString()}건까지)`}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      ) : null}

      {/* 리스트 */}
      <Text style={styles.sectionTitle}>📜 상세 기록</Text>
      {items.length === 0 ? (
        <EmptyState
          icon={loadError ? 'cloud-offline-outline' : 'document-text-outline'}
          title={loadError ? AUDIT_FAIL_TITLE : '기록이 없습니다'}
          description={
            loadError
              ? loadFail
              : '선택한 기간 · 동작에 해당하는 실주문 감사 기록이 없습니다.'
          }
        />
      ) : (
        items.map((r, i) => {
          const failed = isFailedAuditResult(r.result);
          const actionColor = r.action === 'BUY' ? Colors.profit : r.action === 'SELL' ? Colors.loss : Colors.textMuted;
          return (
            <View key={`${r.timestamp}_${i}`} style={[styles.row, failed && styles.rowFailed]}>
              <View style={styles.rowHead}>
                <Text style={[styles.rowAction, { color: actionColor }]}>{r.action}</Text>
                <Text style={styles.rowSymbol}>{r.symbol}</Text>
                {/* ★KST 로 적는다★ 감사 기록도 서버가 UTC 오프셋을 붙여 준다
                    (`audit_service.py:123` — `datetime.now(timezone.utc).isoformat()`).
                    종전에는 그 문자열을 잘라 썼고(아홉 시간 이른 시각), 그 다음에는
                    기기 시간대로 찍었다 — 접속·매매 탭과 같은 한 벌을 쓴다. */}
                <Text style={styles.rowTime}>{serverLogTime(r.timestamp)}</Text>
              </View>
              <View style={styles.rowBody}>
                <Text style={styles.rowDetail}>
                  수량 <Text style={styles.rowDetailVal}>{r.qty.toLocaleString()}</Text>
                  {'  '}가격 <Text style={styles.rowDetailVal}>{r.price.toLocaleString()}</Text>
                </Text>
                <Text style={[styles.rowResult, failed && { color: Colors.warning }]}>
                  {(r.result || '-').slice(0, 50)}
                </Text>
                {r.strategy && <Text style={styles.rowStrategy}>{r.strategy}</Text>}
                {r.order_id && <Text style={styles.rowOrderId}>주문번호: {r.order_id}</Text>}
              </View>
            </View>
          );
        })
      )}

      <View style={styles.disclaimer}>
        <Text style={[styles.disclaimerText, disclaimerLH]}>
          ⚠️ 본 감사 로그는 변경 / 삭제 불가능하며 영구 보관됩니다.
          자본시장법 §6 사용자 사전 동의 시스템 트레이딩 증빙 자료로 사용됩니다.
        </Text>
      </View>

      <View style={{ height: 40 }} />
    </ScrollView>
  );
}

function SumCell({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <View style={styles.sumCell}>
      <Text style={styles.sumLabel}>{label}</Text>
      <Text style={[styles.sumValue, color ? { color } : null]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  summaryNoteRow: { gap: Spacing.sm },
  summaryNote: {
    paddingHorizontal: Spacing.lg,
    marginTop: Spacing.sm,
    fontSize: FontSize.xs,
    color: Colors.textMuted,
    /* ★줄 높이는 여기 안 적는다★ `MY_AUDIT_LINE_HEIGHTS.summaryNote`(16) 를
       `scaledLineHeight` 로 태운다 — 두 곳에 적으면 갈린다(시험이 못 박는다). */
  },
  moreBtn: {
    alignSelf: 'flex-start',
    marginHorizontal: Spacing.lg,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.borderDark,
    backgroundColor: Colors.surface,
  },
  moreBtnBusy: { opacity: 0.6 },
  moreBtnText: { fontSize: FontSize.xs, color: Colors.textPrimary, fontWeight: FontWeight.semibold },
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
  /* ★줄 높이는 여기 안 적는다★ `MY_AUDIT_LINE_HEIGHTS.intro`(18) 를 `scaledLineHeight`
     로 태운다 — ★이 칸만 밑수가 1.5 라 **130% 부터** 붙는다(아래 두 칸은 1.4545).★ */
  intro: { color: Colors.textMuted, fontSize: FontSize.sm, padding: Spacing.lg },

  filterRow: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: Spacing.lg, paddingBottom: 8, flexWrap: 'wrap',
  },
  filterLabel: { color: Colors.textMuted, fontSize: FontSize.xs, marginRight: 4 },
  filterChip: {
    paddingHorizontal: 10, paddingVertical: 5,
    backgroundColor: Colors.inputBg, borderRadius: Radius.pill,
  },
  filterChipActive: { backgroundColor: Colors.primary },
  filterChipText: { color: Colors.textMuted, fontSize: FontSize.xs },
  filterChipTextActive: { color: Colors.textPrimary, fontWeight: FontWeight.semibold },

  summaryRow: {
    flexDirection: 'row',
    paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md, gap: 6,
  },
  sumCell: {
    flex: 1, alignItems: 'center', paddingVertical: 10,
    backgroundColor: Colors.surface, borderRadius: Radius.sm,
  },
  sumLabel: { color: Colors.textMuted, fontSize: FontSize.xs },
  sumValue: { color: Colors.textPrimary, fontSize: FontSize.lg, fontWeight: FontWeight.bold, marginTop: 2 },

  sectionTitle: {
    color: Colors.textPrimary, fontSize: FontSize.md, fontWeight: FontWeight.bold,
    paddingHorizontal: Spacing.lg, paddingTop: Spacing.lg, paddingBottom: Spacing.sm,
  },
  // 로딩 스켈레톤
  skeletonList: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.lg },
  skeletonRow: {
    marginBottom: Spacing.md,
    padding: Spacing.lg,
    backgroundColor: Colors.surface,
    borderRadius: Radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
  },
  skeletonRowHead: { flexDirection: 'row', justifyContent: 'space-between' },

  row: {
    marginHorizontal: Spacing.lg, marginBottom: 8,
    padding: 12, backgroundColor: Colors.surface, borderRadius: Radius.sm,
  },
  rowFailed: { borderLeftWidth: 3, borderLeftColor: Colors.warning },
  rowHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rowAction: { fontSize: FontSize.sm, fontWeight: FontWeight.bold, width: 60 },
  rowSymbol: { flex: 1, color: Colors.textPrimary, fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
  rowTime: { color: Colors.textMuted, fontSize: FontSize.xxs },
  rowBody: { marginTop: 6 },
  rowDetail: { color: Colors.textMuted, fontSize: FontSize.xs },
  rowDetailVal: { color: Colors.textPrimary, fontWeight: FontWeight.semibold },
  rowResult: { color: Colors.profit, fontSize: FontSize.xs, marginTop: 2 },
  rowStrategy: { color: Colors.textMuted, fontSize: FontSize.xxs, marginTop: 2, fontStyle: 'italic' },
  rowOrderId: { color: Colors.textMuted, fontSize: FontSize.xxs, marginTop: 2 },

  disclaimer: {
    marginHorizontal: Spacing.lg, marginTop: Spacing.lg,
    padding: 12, backgroundColor: Colors.inputBg, borderRadius: Radius.sm,
  },
  /* ★줄 높이는 여기 안 적는다★ `MY_AUDIT_LINE_HEIGHTS.disclaimerText`(16) 를
     `scaledLineHeight` 로 태운다 — 두 곳에 적으면 갈린다. */
  disclaimerText: { color: Colors.textMuted, fontSize: FontSize.xs },
});

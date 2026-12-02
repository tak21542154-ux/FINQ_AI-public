// AI 종합분석 모달 (폰 3차 조각) — PC `AIStockAnalysisModal.tsx` 와 같은 엔드포인트.
//
// ★이번 조각(⒝)★ PC 가 기술적·기본적·호가 세 섹션을 그릴 때 쓰는 라벨 사전
// (`lib/aiAnalysisLabels.ts` — `analysisFieldLabel`·`sectionView`)을 폰에도 그대로
// 옮기고, PC `RenderValue`·`SectionCard` 와 같은 판정으로 세 섹션을 그린다.
// 글로벌(USDT) 코인 ccxt 심볼 배선(⒞)은 여전히 다음 조각으로 남긴다.

import React, { useEffect, useState } from 'react';
import { Modal, View, Text, StyleSheet, TouchableOpacity, Platform, ScrollView, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, FontSize, FontWeight, Spacing, Radius } from '@/constants/colors';
import { fetchStockAnalysis, type AIStockAnalysis } from '../api/client';
import { apiErrorText } from '../lib/apiErrorText';
import { PERSPECTIVE_OPTIONS, perspectiveParam } from '../lib/analysisPerspective';
import { analysisFieldLabel, sectionView } from '../lib/aiAnalysisLabels';
import { formatCoinQty } from '../lib/coinPriceText';
import { scaledLineHeight } from '../lib/scaledLineHeight';
import { AI_STOCK_ANALYSIS_MODAL_LINE_HEIGHTS } from '../lib/aiStockAnalysisModalLineHeights';

// §178 기본 고지 — 백엔드가 disclaimer 를 안 내려도 반드시 노출(PC 와 같은 문장).
const DEFAULT_DISCLAIMER =
  '본 분석은 투자 참고용이며 매수추천·투자자문이 아닙니다. 투자 판단과 책임은 본인에게 있습니다.'

interface Props {
  visible: boolean;
  code: string;
  name: string;
  assetClass?: string | null;
  symbol?: string | null;
  exchange?: string | null;
  onClose: () => void;
}

// KRX 색: 등락/수익률처럼 부호 의미가 있는 값만 색을 입힌다(PC 와 같은 판정).
function isSignedKey(key: string): boolean {
  const k = key.toLowerCase();
  return (
    k.includes('change') || k.includes('rate') || k.includes('pct') ||
    k.includes('return') || k.includes('pnl') ||
    key.includes('등락') || key.includes('수익') || key.includes('변동')
  );
}

// ★맨몸 toLocaleString() 은 0 이 아닌 값을 0 이라고 쓴다★ PC 와 같은 이유로
// `formatCoinQty` 로 넘긴다(저가 코인 호가 — `lib/coinPriceText.ts` 참고).
function numberText(value: number): string {
  const text = value.toLocaleString();
  if (value !== 0 && Number(text.replace(/,/g, '')) === 0) return formatCoinQty(value);
  return text;
}

// 임의 값(문자열/숫자/불리언/배열/객체)을 안전하게 렌더 — PC `RenderValue` 와 같은 판정.
function RenderValue({ value, signed }: { value: unknown; signed?: boolean }): React.ReactElement {
  if (value === null || value === undefined || value === '') {
    return <Text style={styles.valueDash}>—</Text>;
  }
  if (typeof value === 'number') {
    if (signed) {
      const color = value > 0 ? Colors.profit : value < 0 ? Colors.loss : Colors.textSecondary;
      return (
        <Text style={[styles.valueMono, { color }]}>
          {value > 0 ? '+' : ''}{numberText(value)}
        </Text>
      );
    }
    return <Text style={styles.valueMono}>{numberText(value)}</Text>;
  }
  if (typeof value === 'boolean') {
    return <Text style={styles.valueText}>{value ? '예' : '아니오'}</Text>;
  }
  if (typeof value === 'string') {
    return <Text style={styles.valueText}>{value}</Text>;
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return <Text style={styles.valueDash}>—</Text>;
    return (
      <View style={styles.listCol}>
        {value.map((v, i) => (
          <View key={i} style={styles.listRow}>
            <Text style={styles.valueDash}>·</Text>
            <View style={styles.listRowValue}><RenderValue value={v} /></View>
          </View>
        ))}
      </View>
    );
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>);
    if (entries.length === 0) return <Text style={styles.valueDash}>—</Text>;
    // ★키를 그대로 찍지 않는다★ 사전에 없는 키는 `analysisFieldLabel` 이 그대로
    // 돌려주므로 백엔드가 필드를 늘려도 안 깨진다(PC 와 같은 판단).
    return (
      <View style={styles.fieldCol}>
        {entries.map(([k, v]) => (
          <View key={k} style={styles.fieldRow}>
            <Text style={styles.fieldLabel}>{analysisFieldLabel(k)}</Text>
            <View style={styles.fieldValue}>
              <RenderValue value={v} signed={isSignedKey(k)} />
            </View>
          </View>
        ))}
      </View>
    );
  }
  return <Text style={styles.valueText}>{String(value)}</Text>;
}

// 섹션 카드 — 값이 비면 정직한 빈 상태. 판정은 `sectionView` 가 하고 여기서는 그리기만 한다.
function SectionCard({ title, dotColor, value }: { title: string; dotColor: string; value: unknown }) {
  const view = sectionView(value);
  // ★큰글씨 고객의 줄간격★ RN 은 fontSize 만 글씨 배율로 곱하고 StyleSheet 의
  //   lineHeight 는 안 곱한다(`lib/scaledLineHeight` 머리주석) — 그래서 사유 줄을
  //   직접 배율만큼 키운다.
  const { fontScale } = useWindowDimensions();
  const sectionNoteLH = {
    lineHeight: scaledLineHeight(AI_STOCK_ANALYSIS_MODAL_LINE_HEIGHTS.sectionNote, fontScale),
  };
  const sectionRowsNoteLH = {
    lineHeight: scaledLineHeight(AI_STOCK_ANALYSIS_MODAL_LINE_HEIGHTS.sectionRowsNote, fontScale),
  };
  return (
    <View style={styles.sectionCard}>
      <View style={styles.sectionHeader}>
        <View style={[styles.sectionDot, { backgroundColor: dotColor }]} />
        <Text style={styles.sectionTitle}>{title}</Text>
      </View>
      {view.kind === 'empty' ? (
        <Text style={styles.sectionEmpty}>데이터가 없습니다.</Text>
      ) : view.kind === 'unavailable' ? (
        // 사유를 지어내지 않고 백엔드가 준 문장 그대로 — 왜 비었는지가 이 카드의 전부다.
        <Text style={[styles.sectionNote, sectionNoteLH]}>{view.note}</Text>
      ) : view.kind === 'rows' ? (
        <>
          {view.note ? <Text style={[styles.sectionRowsNote, sectionRowsNoteLH]}>{view.note}</Text> : null}
          <View style={styles.fieldCol}>
            {view.entries.map(([k, v]) => (
              <View key={k} style={styles.fieldRow}>
                <Text style={styles.fieldLabel}>{analysisFieldLabel(k)}</Text>
                <View style={styles.fieldValue}>
                  <RenderValue value={v} signed={isSignedKey(k)} />
                </View>
              </View>
            ))}
          </View>
        </>
      ) : (
        <RenderValue value={view.value} />
      )}
    </View>
  );
}

export default function AIStockAnalysisModal({
  visible, code, name, assetClass, symbol, exchange, onClose,
}: Props) {
  const [data, setData] = useState<AIStockAnalysis | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // 분석 관점(렌즈) — '' 는 기본 종합분석. 고르면 아래 effect 가 그 렌즈로 다시 조회한다.
  const [perspective, setPerspective] = useState('');
  // ★큰글씨 고객의 줄간격★ `SectionCard` 와 같은 이유(`lib/scaledLineHeight` 머리주석).
  const { fontScale } = useWindowDimensions();
  const commentTextLH = {
    lineHeight: scaledLineHeight(AI_STOCK_ANALYSIS_MODAL_LINE_HEIGHTS.commentText, fontScale),
  };
  const disclaimerLH = {
    lineHeight: scaledLineHeight(AI_STOCK_ANALYSIS_MODAL_LINE_HEIGHTS.disclaimer, fontScale),
  };

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setData(null);
    fetchStockAnalysis({ code, name, assetClass, symbol, exchange, perspective: perspectiveParam(perspective) })
      .then((r) => { if (!cancelled) setData(r); })
      .catch((e) => { if (!cancelled) setError(apiErrorText(e, '잠시 후 다시 시도해주세요')); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [visible, code, name, assetClass, symbol, exchange, perspective]);

  const isRule = data?.source === 'rule';
  const disclaimer = data?.disclaimer || DEFAULT_DISCLAIMER;

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.modal}>
          <View style={styles.header}>
            <View style={styles.headerTitleRow}>
              <Text style={styles.headerTitle}>🤖 AI 종합분석</Text>
              {isRule && (
                <View style={styles.ruleBadge}>
                  <Text style={styles.ruleBadgeText}>AI 미연동 · 규칙기반 요약</Text>
                </View>
              )}
            </View>
            <View style={styles.headerSubRow}>
              <Text style={styles.stockName}>{name}</Text>
              <Text style={styles.stockCode}>{code}</Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn} accessibilityLabel="닫기">
              <Ionicons name="close" size={22} color={Colors.textMuted} />
            </TouchableOpacity>
          </View>

          {/* 분석 관점(렌즈) 선택 — 고르면 그 렌즈로 다시 조회한다(위 effect). PC 와 같은 목록. */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.perspectiveScroll}>
            <View style={styles.perspectiveRow}>
              <TouchableOpacity
                onPress={() => setPerspective('')}
                style={[styles.perspectiveChip, perspective === '' && styles.perspectiveChipActive]}
              >
                <Text style={[styles.perspectiveText, perspective === '' && styles.perspectiveTextActive]}>
                  종합분석(기본)
                </Text>
              </TouchableOpacity>
              {PERSPECTIVE_OPTIONS.map((o) => (
                <TouchableOpacity
                  key={o.id}
                  onPress={() => setPerspective(o.id)}
                  style={[styles.perspectiveChip, perspective === o.id && styles.perspectiveChipActive]}
                >
                  <Text style={[styles.perspectiveText, perspective === o.id && styles.perspectiveTextActive]}>
                    {o.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </ScrollView>
          {data && (
            // ★화면은 응답이 말한 것만 말한다(§178)★ 고른 값이 아니라 백엔드가 실제로
            // 쓴 관점(data.perspective)을 보여준다 — 모르는 값은 조용히 기본으로
            // 접히므로, 고른 값을 그대로 띄우면 안 쓴 관점을 썼다고 거짓말하게 된다.
            <Text style={styles.usedPerspective}>사용된 관점: {data.perspective?.label ?? '종합분석'}</Text>
          )}

          <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
            {loading ? (
              <View style={styles.loadingBox}>
                <Text style={styles.loadingText}>분석을 불러오는 중…</Text>
              </View>
            ) : error ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorTitle}>분석을 불러오지 못했습니다</Text>
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : data ? (
              <View style={styles.sectionList}>
                <SectionCard title="기술적 분석" dotColor={Colors.primary} value={data.technical} />
                <SectionCard title="기본적 · 재무" dotColor={Colors.loss} value={data.fundamental} />
                <SectionCard title="호가" dotColor={Colors.textMuted} value={data.orderbook} />
                <SectionCard title="AI 종합 코멘트" dotColor={Colors.profit} value={data.ai_comment} />
              </View>
            ) : (
              <Text style={[styles.commentText, commentTextLH]}>표시할 분석이 없습니다.</Text>
            )}
          </ScrollView>

          <View style={styles.footer}>
            <Text style={[styles.disclaimer, disclaimerLH]}>⚠️ {disclaimer}</Text>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.lg,
  },
  modal: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '80%',
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    overflow: 'hidden',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.5, shadowRadius: 12 },
      android: { elevation: 8 },
    }),
  },
  header: {
    padding: Spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderDark,
  },
  headerTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingRight: 28 },
  headerTitle: { fontSize: FontSize.lg, fontWeight: FontWeight.bold, color: Colors.textPrimary },
  ruleBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: Radius.sm,
    backgroundColor: Colors.warning + '26',
    borderWidth: 1,
    borderColor: Colors.warning + '4d',
  },
  ruleBadgeText: { fontSize: FontSize.xxs, color: Colors.warning, fontWeight: FontWeight.semibold },
  headerSubRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  stockName: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold, color: Colors.textPrimary },
  stockCode: { fontSize: FontSize.xxs, color: Colors.textMuted },
  closeBtn: { position: 'absolute', top: Spacing.lg, right: Spacing.lg },

  perspectiveScroll: { maxHeight: 44, borderBottomWidth: 1, borderBottomColor: Colors.borderDark },
  perspectiveRow: { flexDirection: 'row', gap: 6, paddingHorizontal: Spacing.lg, paddingVertical: 8 },
  perspectiveChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: Radius.sm,
  },
  perspectiveChipActive: { borderColor: Colors.primary, backgroundColor: Colors.primary + '20' },
  perspectiveText: { fontSize: FontSize.xxs, color: Colors.textPrimary, fontWeight: FontWeight.semibold },
  perspectiveTextActive: { color: Colors.primary },
  usedPerspective: {
    fontSize: FontSize.xxs,
    color: Colors.textMuted,
    paddingHorizontal: Spacing.lg,
    paddingTop: 8,
  },

  body: { flex: 1 },
  bodyContent: { padding: Spacing.lg, minHeight: 100 },
  loadingBox: { paddingVertical: 32, alignItems: 'center' },
  loadingText: { fontSize: FontSize.sm, color: Colors.textMuted },
  errorBox: {
    backgroundColor: Colors.loss + '1a',
    borderWidth: 1,
    borderColor: Colors.loss + '4d',
    borderRadius: Radius.md,
    padding: Spacing.md,
  },
  errorTitle: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold, color: Colors.loss, marginBottom: 4 },
  errorText: { fontSize: FontSize.xxs, color: Colors.textMuted },
  // lineHeight 는 `commentTextLH`(scaledLineHeight)가 JSX 에서 태운다 — 여기 또
  // 적으면 갈린다(`aiStockAnalysisModalLineHeights.test.ts` 가 못 박는다).
  commentText: { fontSize: FontSize.sm, color: Colors.textPrimary },

  sectionList: { gap: Spacing.sm },
  sectionCard: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    padding: Spacing.md,
  },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  sectionDot: { width: 6, height: 6, borderRadius: 3 },
  sectionTitle: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold, color: Colors.textPrimary },
  sectionEmpty: { fontSize: FontSize.xxs, color: Colors.textMuted },
  // 사유를 지어내지 않고 백엔드가 준 문장 그대로 — 왜 비었는지가 이 카드의 전부다.
  // lineHeight 는 `sectionNoteLH`(scaledLineHeight)가 태운다 — 두 곳에 안 적는다.
  sectionNote: { fontSize: FontSize.xxs, color: Colors.textSecondary },
  // 값이 있으면서 사유도 함께 온 경우(호가 '잔량 없음 — 현재가만 제공') — 버리지 않는다.
  // lineHeight 는 `sectionRowsNoteLH`(scaledLineHeight)가 태운다 — 두 곳에 안 적는다.
  sectionRowsNote: { fontSize: FontSize.xxs, color: Colors.textMuted, marginBottom: 8 },

  fieldCol: { gap: 8 },
  fieldRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  fieldLabel: { fontSize: FontSize.xxs, color: Colors.textMuted, flexShrink: 0 },
  fieldValue: { flex: 1, alignItems: 'flex-end' },
  valueDash: { fontSize: FontSize.xxs, color: Colors.textMuted },
  valueMono: { fontSize: FontSize.xxs, color: Colors.textSecondary, fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace' }) },
  valueText: { fontSize: FontSize.xxs, color: Colors.textSecondary, textAlign: 'right' },
  listCol: { gap: 4, alignItems: 'flex-end' },
  listRow: { flexDirection: 'row', gap: 6 },
  listRowValue: { flex: 1 },

  footer: {
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: Colors.borderDark,
    backgroundColor: Colors.backgroundDark,
  },
  // lineHeight 는 `disclaimerLH`(scaledLineHeight)가 태운다 — 두 곳에 안 적는다.
  disclaimer: { fontSize: FontSize.xxs, color: Colors.textMuted },
});

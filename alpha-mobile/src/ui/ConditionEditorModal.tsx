/**
 * 조건식 편집기 — 폰에서 내 조건식을 만들고·고치고·지운다.
 *
 * ★왜 필요했나★ 백엔드 `/api/condition` 의 POST/PUT/DELETE 는 예전부터 있었고
 *   데스크톱(`ConditionSearchPanel`)은 쓰고 있었는데, 모바일에는 호출부가
 *   0건이었다 — 폰 고객은 **프리셋 5종을 그대로 실행하는 것밖에** 못 했다.
 *   RSI 30 이 자기 기준으로 너무 늦다고 생각해도 25 로 바꿀 방법이 없었다.
 *
 * ★프리셋은 못 고친다★ 프리셋은 DB 행이 아니라 코드 상수(condition_engine.PRESETS)다.
 *   그래서 이 편집기는 프리셋을 **복제해서 내 조건식으로 저장**하는 길만 연다.
 *   프리셋 원본은 그대로 남는다(고객이 실수로 원본을 망가뜨릴 수 없다).
 *
 * ★READ-ONLY 유지★ 조건식은 '무엇을 찾을지'의 정의일 뿐이다. 이 화면에도,
 *   저장 결과에도 주문 경로는 없다. 조건 충족 → 자동 주문은 존재하지 않는다.
 *
 * ★§178★ 지표·연산자·유니버스는 백엔드가 실제로 받는 것만 넣었다
 *   (VALID_INDICATORS 8종 · VALID_OPS 6종 · VALID_UNIVERSES 3종).
 *   있지도 않은 지표를 고를 수 있는 척하면 저장 때 400 으로 튕긴다.
 *   저장 실패는 서버 사유를 그대로 옮기고, 성공한 척하지 않는다.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, FontSize, FontWeight, Spacing, Radius } from '@/constants/colors';
import { conditionEditorErrorText } from '../lib/conditionScanErrorText';
import { scaledLineHeight } from '../lib/scaledLineHeight';
import { CONDITION_EDITOR_NOTE_LINE_HEIGHTS } from '../lib/conditionEditorNoteLineHeights';
import { conditionRuleAllLabel } from '../lib/conditionRuleJoin';
import {
  createCondition,
  updateCondition,
  deleteCondition,
  type ConditionRule,
} from '../api/client';

// ── 백엔드가 받는 것만 (app/ai/condition_engine.py) ────────────────────────
interface ParamMeta { key: string; label: string; def: number }
interface IndicatorMeta { id: string; label: string; params: ParamMeta[] }

export const EDIT_INDICATORS: IndicatorMeta[] = [
  { id: 'rsi', label: 'RSI', params: [{ key: 'period', label: '기간', def: 14 }] },
  {
    id: 'macd_hist', label: 'MACD 히스토그램', params: [
      { key: 'fast', label: 'Fast', def: 12 },
      { key: 'slow', label: 'Slow', def: 26 },
      { key: 'signal', label: 'Signal', def: 9 },
    ],
  },
  {
    id: 'ma_cross', label: '이동평균 교차(MA fast−slow)', params: [
      { key: 'fast', label: 'Fast', def: 5 },
      { key: 'slow', label: 'Slow', def: 20 },
    ],
  },
  {
    id: 'bb_pos', label: '볼린저밴드 위치(0~1)', params: [
      { key: 'period', label: '기간', def: 20 },
      { key: 'num_std', label: '표준편차', def: 2 },
    ],
  },
  { id: 'volume_surge', label: '거래량 급증 배율', params: [{ key: 'base', label: '평균일수', def: 20 }] },
  { id: 'momentum', label: '모멘텀(N일 등락률%)', params: [{ key: 'period', label: '기간', def: 5 }] },
  { id: 'price', label: '현재가', params: [] },
  { id: 'change_rate', label: '전일比 등락률(%)', params: [] },
];

export const EDIT_OPS: { id: string; label: string }[] = [
  { id: '<', label: '< 미만' },
  { id: '>', label: '> 초과' },
  { id: '<=', label: '≤ 이하' },
  { id: '>=', label: '≥ 이상' },
  { id: 'cross_up', label: '상향돌파' },
  { id: 'cross_down', label: '하향돌파' },
];

const UNIVERSES: { id: string; label: string }[] = [
  { id: 'all', label: '국내주식+코인' },
  { id: 'stock', label: '국내주식' },
  { id: 'coin', label: '코인(원화)' },
];

// 백엔드 validate_rules 와 같은 상한. 여기서 막아야 10개째에서 400 을 보지 않는다.
const MAX_RULES = 10;

const DEFAULT_RULE: ConditionRule = {
  indicator: 'rsi', op: '<', value: 30, params: { period: 14 },
};

function defaultParamsFor(indicatorId: string): Record<string, number> {
  const meta = EDIT_INDICATORS.find((i) => i.id === indicatorId);
  const out: Record<string, number> = {};
  for (const p of meta?.params ?? []) out[p.key] = p.def;
  return out;
}

/**
 * 서버 오류를 고객 말로.
 *
 * ★제 판정을 들지 않는다(2026-09-20, 조각 ᵈʳᵛ-h⁵)★ 여기에는 상태코드를
 * `msg.includes('400')` 으로 **부분 일치**시키는 한 벌이 따로 있었고, 그래서
 * **서버가 준 사유를 읽기도 전에** 제 문장으로 덮었다. 잃은 것이 구체적이다 —
 * `condition_engine.validate_rules` 는 「규칙 #2: 지원하지 않는 지표 'xyz'」 처럼
 * **몇 번째 규칙의 무엇이 틀렸는지** 짚어 주는데, 고객은 「지표·연산자·값을 확인해
 * 주세요」 한 줄만 읽고 열 개 규칙을 처음부터 훑어야 했다. 같은 화면의 형제
 * (`app/condition-search.tsx`)는 이미 `conditionScanErrorText` 로 사유를 그대로
 * 싣는다 — 판정을 두 벌로 두지 않는다.
 */
const humanError = conditionEditorErrorText;

/** 편집 대상. `id` 가 있으면 수정(PUT), 없으면 생성(POST). */
export interface ConditionDraft {
  id?: number;                 // 내 조건식이면 DB id
  name: string;
  universe: string;
  rules: ConditionRule[];
  sourcePreset?: string | null; // 프리셋 복제본이면 원본 key
}

interface Props {
  visible: boolean;
  draft: ConditionDraft | null;
  onClose: () => void;
  /** 저장·삭제가 실제로 성공한 뒤에만 호출된다 — 목록을 다시 받는다. */
  onSaved: () => void;
}

export default function ConditionEditorModal({ visible, draft, onClose, onSaved }: Props) {
  const [name, setName] = useState('');
  const [universe, setUniverse] = useState('all');
  const [rules, setRules] = useState<ConditionRule[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [openRule, setOpenRule] = useState<number | null>(null);

  // ★큰글씨 고객★ RN 은 `fontSize` 만 글씨 배율로 곱해 그리고 `StyleSheet` 의
  //   `lineHeight` 는 안 곱한다(`lib/scaledLineHeight`). 이 화면의 세 안내 줄은
  //   네 배율에서 여러 줄이 되는 자리라(밑수는 `lib/conditionEditorNoteLineHeights`
  //   머리주석에 자리마다 재서 적어 뒀다) 줄 높이를 배율만큼 같이 키운다.
  const { fontScale } = useWindowDimensions();
  const noticeLh = scaledLineHeight(CONDITION_EDITOR_NOTE_LINE_HEIGHTS.noticeText, fontScale);
  const hintLh = scaledLineHeight(CONDITION_EDITOR_NOTE_LINE_HEIGHTS.hint, fontScale);
  const errorLh = scaledLineHeight(CONDITION_EDITOR_NOTE_LINE_HEIGHTS.errorText, fontScale);

  // 모달이 열릴 때마다 draft 로 초기화. params 는 깊은 복사 — 목록의 원본을
  // 편집 중에 같이 흔들면 취소해도 되돌아가지 않는다.
  useEffect(() => {
    if (!visible || !draft) return;
    setName(draft.name);
    setUniverse(draft.universe || 'all');
    setRules(draft.rules.map((r) => ({ ...r, params: { ...(r.params || {}) } })));
    setError('');
    setOpenRule(draft.rules.length === 1 ? 0 : null);
  }, [visible, draft]);

  const isEdit = !!draft?.id;
  const isClone = !draft?.id && !!draft?.sourcePreset;

  const patchRule = (idx: number, patch: Partial<ConditionRule>) => {
    setRules((rs) => rs.map((r, i) => {
      if (i !== idx) return r;
      const next: ConditionRule = { ...r, ...patch };
      // 지표가 바뀌면 params 를 그 지표의 기본값으로 갈아 끼운다 — 남은 params 를
      // 그대로 두면 rsi 에 fast/slow 가 붙은 채 저장된다.
      if (patch.indicator && patch.indicator !== r.indicator) {
        next.params = defaultParamsFor(patch.indicator);
      }
      return next;
    }));
  };

  const patchParam = (idx: number, key: string, raw: string) => {
    const v = Number(raw);
    setRules((rs) => rs.map((r, i) => (
      i === idx ? { ...r, params: { ...(r.params || {}), [key]: Number.isFinite(v) ? v : 0 } } : r
    )));
  };

  const addRule = () => {
    if (rules.length >= MAX_RULES) return;
    setRules((rs) => [...rs, { ...DEFAULT_RULE, params: { ...DEFAULT_RULE.params } }]);
    setOpenRule(rules.length);
  };

  const removeRule = (idx: number) => {
    setRules((rs) => rs.filter((_, i) => i !== idx));
    setOpenRule(null);
  };

  // 저장 전에 화면에서 막는 것 — 서버 400 을 보기 전에 고객이 고칠 수 있게.
  const localError = useMemo(() => {
    if (!name.trim()) return '조건식 이름을 입력해 주세요.';
    if (rules.length === 0) return '규칙을 1개 이상 추가해 주세요.';
    for (let i = 0; i < rules.length; i++) {
      if (!Number.isFinite(rules[i].value)) return `규칙 #${i + 1}: 값이 숫자가 아닙니다.`;
    }
    return '';
  }, [name, rules]);

  const save = async () => {
    if (localError) { setError(localError); return; }
    setBusy(true);
    setError('');
    try {
      if (draft?.id) {
        await updateCondition(draft.id, { name: name.trim(), rules, universe });
      } else {
        await createCondition({
          name: name.trim(),
          rules,
          universe,
          source_preset: draft?.sourcePreset ?? null,
        });
      }
      onSaved();
      onClose();
    } catch (e: any) {
      setError(humanError(e, '조건식을 저장하지 못했습니다'));
    } finally {
      setBusy(false);
    }
  };

  const remove = () => {
    if (!draft?.id) return;
    Alert.alert(
      '조건식 삭제',
      `'${draft.name}' 을(를) 삭제합니다. 되돌릴 수 없습니다.`,
      [
        { text: '취소', style: 'cancel' },
        {
          text: '삭제',
          style: 'destructive',
          onPress: async () => {
            setBusy(true);
            setError('');
            try {
              await deleteCondition(draft.id!);
              onSaved();
              onClose();
            } catch (e: any) {
              setError(humanError(e, '조건식을 삭제하지 못했습니다'));
            } finally {
              setBusy(false);
            }
          },
        },
      ],
    );
  };

  return (
    <Modal visible={visible} animationType="slide" transparent={false} onRequestClose={onClose}>
      <View style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} hitSlop={8}>
            <Ionicons name="close" size={22} color={Colors.textSecondary} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>
            {isEdit ? '조건식 수정' : isClone ? '프리셋 복제' : '새 조건식'}
          </Text>
          <TouchableOpacity onPress={save} disabled={busy} hitSlop={8}>
            {busy
              ? <ActivityIndicator color={Colors.primary} />
              : <Text style={[styles.save, !!localError && styles.saveOff]}>저장</Text>}
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={{ padding: Spacing.lg, paddingBottom: Spacing.xl * 3 }}>
          {isClone && (
            <View style={styles.noticeBox}>
              <Ionicons name="information-circle-outline" size={14} color={Colors.textSecondary} />
              <Text style={[styles.noticeText, { lineHeight: noticeLh }]}>
                프리셋 원본은 수정되지 않습니다. 복사본을 만들어 내 조건식으로 저장합니다.
              </Text>
            </View>
          )}

          <Text style={styles.label}>이름</Text>
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            placeholder="예: RSI 25 과매도"
            placeholderTextColor={Colors.textMuted}
            maxLength={100}
          />

          <Text style={styles.label}>찾을 범위</Text>
          <View style={styles.chipRow}>
            {UNIVERSES.map((u) => (
              <TouchableOpacity
                key={u.id}
                style={[styles.chip, universe === u.id && styles.chipOn]}
                onPress={() => setUniverse(u.id)}
              >
                <Text style={[styles.chipText, universe === u.id && styles.chipTextOn]}>
                  {u.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <Text style={[styles.hint, { lineHeight: hintLh }]}>
            조건검색이 훑는 종목은 시장 전체가 아닙니다 — 실행하면 훑은 종목 수를 알려 드립니다.
          </Text>

          <View style={styles.rulesHead}>
            {/*
              ★괄호 안의 `· AND` 를 지웠다 — 군더더기였다★ 앞말 「모두 만족」이 이미
              같은 뜻을 한글로 말하는데 그 뒤에 영문 불연산자를 덧붙여, 고객이 제 규칙이
              전부 봐야 하는지를 **두 가지 말로 두 번** 읽었다. 낱말은 지어내지 않고
              `conditionRuleAllLabel()`(= 두 기기가 같이 쓰는 「모두 만족」)을 끼운다 —
              마켓 상세의 「조건 규칙 (모두 만족)」과 한 낱말이 된다. 글자가 **짧아지는**
              쪽이라 폭 위험이 0이다(종전 11글자 → 7글자).
            */}
            <Text style={styles.label}>규칙 ({conditionRuleAllLabel()})</Text>
            <Text style={styles.ruleCount}>{rules.length}/{MAX_RULES}</Text>
          </View>

          {rules.map((r, idx) => {
            const meta = EDIT_INDICATORS.find((i) => i.id === r.indicator);
            const open = openRule === idx;
            return (
              <View key={idx} style={styles.ruleCard}>
                <TouchableOpacity
                  style={styles.ruleHead}
                  onPress={() => setOpenRule(open ? null : idx)}
                >
                  <Text style={styles.ruleTitle} numberOfLines={1}>
                    {meta?.label ?? r.indicator}{' '}
                    {EDIT_OPS.find((o) => o.id === r.op)?.label ?? r.op} {r.value}
                  </Text>
                  <View style={styles.ruleHeadRight}>
                    <TouchableOpacity onPress={() => removeRule(idx)} hitSlop={8}>
                      <Ionicons name="trash-outline" size={16} color={Colors.textMuted} />
                    </TouchableOpacity>
                    <Ionicons
                      name={open ? 'chevron-up' : 'chevron-down'}
                      size={16}
                      color={Colors.textMuted}
                    />
                  </View>
                </TouchableOpacity>

                {open && (
                  <View style={styles.ruleBody}>
                    <Text style={styles.subLabel}>지표</Text>
                    <View style={styles.chipRow}>
                      {EDIT_INDICATORS.map((i) => (
                        <TouchableOpacity
                          key={i.id}
                          style={[styles.chipSm, r.indicator === i.id && styles.chipOn]}
                          onPress={() => patchRule(idx, { indicator: i.id })}
                        >
                          <Text style={[styles.chipTextSm, r.indicator === i.id && styles.chipTextOn]}>
                            {i.label}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>

                    <Text style={styles.subLabel}>조건</Text>
                    <View style={styles.chipRow}>
                      {EDIT_OPS.map((o) => (
                        <TouchableOpacity
                          key={o.id}
                          style={[styles.chipSm, r.op === o.id && styles.chipOn]}
                          onPress={() => patchRule(idx, { op: o.id })}
                        >
                          <Text style={[styles.chipTextSm, r.op === o.id && styles.chipTextOn]}>
                            {o.label}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>

                    <Text style={styles.subLabel}>기준값</Text>
                    <TextInput
                      style={styles.input}
                      value={String(r.value)}
                      onChangeText={(t) => {
                        const v = Number(t);
                        patchRule(idx, { value: Number.isFinite(v) ? v : NaN });
                      }}
                      keyboardType="numbers-and-punctuation"
                      placeholder="30"
                      placeholderTextColor={Colors.textMuted}
                    />

                    {(meta?.params.length ?? 0) > 0 && (
                      <>
                        <Text style={styles.subLabel}>지표 설정</Text>
                        <View style={styles.paramRow}>
                          {meta!.params.map((p) => (
                            <View key={p.key} style={styles.paramBox}>
                              <Text style={styles.paramLabel}>{p.label}</Text>
                              <TextInput
                                style={styles.paramInput}
                                value={String(r.params?.[p.key] ?? p.def)}
                                onChangeText={(t) => patchParam(idx, p.key, t)}
                                keyboardType="numeric"
                              />
                            </View>
                          ))}
                        </View>
                      </>
                    )}
                  </View>
                )}
              </View>
            );
          })}

          <TouchableOpacity
            style={[styles.addBtn, rules.length >= MAX_RULES && styles.addBtnOff]}
            onPress={addRule}
            disabled={rules.length >= MAX_RULES}
          >
            <Ionicons name="add" size={16} color={Colors.primary} />
            <Text style={styles.addBtnText}>
              {rules.length >= MAX_RULES ? `규칙은 최대 ${MAX_RULES}개입니다` : '규칙 추가'}
            </Text>
          </TouchableOpacity>

          {!!(error || localError) && (
            <Text style={[styles.errorText, { lineHeight: errorLh }]}>{error || localError}</Text>
          )}

          {isEdit && (
            <TouchableOpacity style={styles.deleteBtn} onPress={remove} disabled={busy}>
              <Ionicons name="trash-outline" size={16} color={Colors.error} />
              <Text style={styles.deleteText}>이 조건식 삭제</Text>
            </TouchableOpacity>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
  },
  headerTitle: { fontSize: FontSize.md, fontWeight: FontWeight.bold, color: Colors.textPrimary },
  save: { fontSize: FontSize.sm, fontWeight: FontWeight.bold, color: Colors.primary },
  saveOff: { color: Colors.textMuted },
  noticeBox: {
    flexDirection: 'row',
    gap: Spacing.sm,
    alignItems: 'flex-start',
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    padding: Spacing.md,
    marginBottom: Spacing.lg,
  },
  // ★줄 높이는 여기 안 적는다★ 배율만큼 커져야 해서 화면이
  //   `scaledLineHeight(CONDITION_EDITOR_NOTE_LINE_HEIGHTS.noticeText, fontScale)` 로 먹인다.
  noticeText: { flex: 1, fontSize: FontSize.xs, color: Colors.textSecondary },
  label: {
    fontSize: FontSize.sm,
    fontWeight: FontWeight.bold,
    color: Colors.textPrimary,
    marginBottom: Spacing.sm,
    marginTop: Spacing.md,
  },
  subLabel: { fontSize: FontSize.xxs, color: Colors.textSecondary, marginTop: Spacing.md, marginBottom: Spacing.xs },
  // ★줄 높이는 여기 안 적는다★ — 위와 같은 까닭(`hint` 는 115% 부터 붙는다).
  hint: { fontSize: FontSize.xxs, color: Colors.textMuted, marginTop: Spacing.xs },
  input: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
    color: Colors.textPrimary,
    fontSize: FontSize.sm,
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  chip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.sm,
    backgroundColor: Colors.surface,
  },
  chipSm: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    borderRadius: Radius.sm,
    backgroundColor: Colors.surface,
  },
  chipOn: { backgroundColor: Colors.primary },
  chipText: { fontSize: FontSize.xs, color: Colors.textSecondary },
  chipTextSm: { fontSize: FontSize.xxs, color: Colors.textSecondary },
  chipTextOn: { color: '#fff', fontWeight: FontWeight.bold },
  rulesHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  ruleCount: { fontSize: FontSize.xxs, color: Colors.textMuted, marginTop: Spacing.md },
  ruleCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    marginBottom: Spacing.sm,
    overflow: 'hidden',
  },
  ruleHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  ruleTitle: { flex: 1, fontSize: FontSize.xs, color: Colors.textPrimary },
  ruleHeadRight: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  ruleBody: {
    paddingHorizontal: Spacing.md,
    paddingBottom: Spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Colors.border,
  },
  paramRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  paramBox: { flex: 1, minWidth: 90 },
  paramLabel: { fontSize: FontSize.xxs, color: Colors.textMuted, marginBottom: 4 },
  paramInput: {
    backgroundColor: Colors.background,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.sm,
    color: Colors.textPrimary,
    fontSize: FontSize.xs,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xs,
    paddingVertical: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.primary,
    borderStyle: 'dashed',
    marginTop: Spacing.sm,
  },
  addBtnOff: { borderColor: Colors.border },
  addBtnText: { fontSize: FontSize.xs, color: Colors.primary },
  // ★줄 높이는 여기 안 적는다★ — 저장·삭제가 막힌 사유를 읽는 유일한 줄이다.
  errorText: {
    fontSize: FontSize.xs,
    color: Colors.error,
    marginTop: Spacing.md,
  },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xs,
    marginTop: Spacing.xl,
    paddingVertical: Spacing.md,
  },
  deleteText: { fontSize: FontSize.xs, color: Colors.error },
});

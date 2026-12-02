/**
 * 내 규칙 만들기 (인터랙티브 빌더) — 홈페이지 랜딩 #builder 의 모바일 버전.
 *
 * 자산 → 진입조건 → 실행 → 리스크(청산) 를 고르면 평문 규칙 문장이
 * 실시간으로 조립된다. 규칙 조각 문구(자산·진입·실행·청산)는 홈페이지 랜딩
 * (_homepage_cafe24/finqai.php #builder 스크립트)과 동일하게 맞췄다 — 채널마다
 * 다른 약속을 하지 않기 위함.
 *   ★단 **하단 면책 한 문장은 글자가 갈려 있다**★ 랜딩은 「※ 실제 주문이 아닌
 *   구성 예시입니다. 종목·수치는 **회원이** 직접 설정하며, …」 이고 이 화면은
 *   「구성 예시이며 실제 주문이 아닙니다. 종목·수치는 직접 설정하며 …」 다.
 *   뜻과 세 의무(구성 예시·수익 미보장·원금 손실)는 양쪽이 같다 — 어느 쪽으로
 *   맞출지는 컴플라이언스·채널 판단이라 **사람이 정한다**(BACKLOG `ᵈʳᵛ-ʳᵇᵈᶜˢᵖˡⁱᵗ`).
 *
 * ★§178 / 컴플라이언스★
 *   · 이 화면은 규칙을 "구성"만 한다. 실제 주문을 넣지 않는다.
 *   · 수익 보장·원금 보장·투자자문·일임으로 읽힐 수 있는 표현을 쓰지 않는다.
 *   · '자동매매'가 아닌 '시스템 트레이딩' 표현만 쓴다.
 *   · 하단 면책 문구는 항상 노출한다(숨기거나 제거하지 않는다).
 */
import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  useWindowDimensions,
} from 'react-native';
import { Stack, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors, FontSize, FontWeight, Spacing, Radius, Elevation } from '@/constants/colors';
import SectionHeader from '../src/ui/SectionHeader';
import Card from '../src/ui/Card';
import PrimaryButton from '../src/ui/PrimaryButton';
import { scaledLineHeight } from '../src/lib/scaledLineHeight';
import { RULE_BUILDER_LINE_HEIGHTS } from '../src/lib/ruleBuilderLineHeights';

type AssetKey = 'stock' | 'coin';
type EntryKey = 'rsi' | 'golden' | 'volume' | 'volatility' | 'bollinger' | 'macd';
type ExecKey = 'split' | 'once' | 'split5';
type RiskKey = 'both' | 'target' | 'trailing' | 'stop';

// 홈페이지 랜딩(#builder)과 동일 문구. 채널 간 다른 약속을 하지 않기 위해 그대로 이식.
const ASSET_TEXT: Record<AssetKey, string> = {
  stock: '관심 주식이',
  coin: '관심 코인이',
};
const ENTRY_TEXT: Record<EntryKey, string> = {
  rsi: 'RSI 30 이하 과매도에서 반등할 때',
  golden: '단기·장기 이동평균이 골든크로스할 때',
  volume: '거래량이 급증하며 전고점을 돌파할 때',
  volatility: '전일 변동폭 기준 당일 목표가를 돌파할 때',
  bollinger: '볼린저밴드 하단에 닿았다가 반등할 때',
  macd: 'MACD가 시그널선을 위로 돌파할 때',
};
const ENTRY_LABEL: Record<EntryKey, string> = {
  rsi: 'RSI 과매도 반등',
  golden: '골든크로스',
  volume: '거래량 돌파',
  volatility: '변동성 돌파',
  bollinger: '볼린저밴드 하단 반등',
  macd: 'MACD 상향 돌파',
};
const EXEC_TEXT: Record<ExecKey, string> = {
  split: '정해둔 비중으로 3회 나눠 매수하고',
  once: '한 번에 매수하고',
  split5: '정해둔 비중으로 5회 나눠 매수하고',
};
const EXEC_LABEL: Record<ExecKey, string> = {
  split: '3회 분할 매수',
  once: '한 번에 매수',
  split5: '5회 분할 매수',
};
const RISK_TEXT: Record<RiskKey, string> = {
  both: '목표 수익과 손절 라인에서 자동으로 청산합니다.',
  target: '목표 수익에 도달하면 자동으로 청산합니다.',
  trailing: '수익이 나면 손절선을 함께 올려 이익을 지키다가 청산합니다.',
  stop: '손절 라인에 닿으면 자동으로 청산합니다.',
};
const RISK_LABEL: Record<RiskKey, string> = {
  both: '목표·손절 자동 청산',
  target: '목표 도달 청산',
  trailing: '추적 손절(트레일링)',
  stop: '손절만 설정',
};

function ChoiceChip({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      style={[styles.chip, active && styles.chipOn]}
      onPress={onPress}
      activeOpacity={0.75}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
    >
      <Text style={[styles.chipText, active && styles.chipTextOn]} numberOfLines={2}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

export default function RuleBuilderScreen() {
  const [asset, setAsset] = useState<AssetKey>('stock');
  const [entry, setEntry] = useState<EntryKey>('rsi');
  const [exec, setExec] = useState<ExecKey>('split');
  const [risk, setRisk] = useState<RiskKey>('both');

  const sentenceParts = useMemo(
    () => ({
      asset: ASSET_TEXT[asset],
      entry: ENTRY_TEXT[entry],
      exec: EXEC_TEXT[exec],
      risk: RISK_TEXT[risk],
    }),
    [asset, entry, exec, risk]
  );

  // ★큰글싨 고객의 줄간겵★ RN 은 `fontSize` 만 배율로 곱하고 `StyleSheet` 의
  //   `lineHeight` 는 안 곱한다 — 밑수가 1.625 / 1.5454 / 1.5 로 **셋으로** 갈리는데
  //   세 칸 다 **130% 부터** 줄이 붙었다(115% 는 아직 줄상자를 지킨다).
  //   폭·줄 수는 칸마다 다르다(`lib/ruleBuilderLineHeights` 머리주석의 실재).
  //   ★이 화면에 남은 literal 줄높이는 이제 **0건**이다.★
  const { fontScale } = useWindowDimensions();
  const sentenceLH = {
    lineHeight: scaledLineHeight(RULE_BUILDER_LINE_HEIGHTS.sentence, fontScale),
  };
  const disclaimerLH = {
    lineHeight: scaledLineHeight(RULE_BUILDER_LINE_HEIGHTS.disclaimerText, fontScale),
  };
  const introSubLH = {
    lineHeight: scaledLineHeight(RULE_BUILDER_LINE_HEIGHTS.introSub, fontScale),
  };

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: '내 규칙 만들기' }} />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: Spacing.huge }}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.intro}>
          <Text style={styles.introTitle}>내 규칙 만들기</Text>
          <Text style={[styles.introSub, introSubLH]}>
            자산 · 진입조건 · 실행 · 청산을 골라보세요. 고를 때마다 규칙 문장이 바로 바뀝니다.
          </Text>
        </View>

        {/* ① 자산 */}
        <SectionHeader title="① 자산" />
        <View style={styles.chipRow}>
          <ChoiceChip label="주식" active={asset === 'stock'} onPress={() => setAsset('stock')} />
          <ChoiceChip label="코인" active={asset === 'coin'} onPress={() => setAsset('coin')} />
        </View>

        {/* ② 진입조건 */}
        <SectionHeader title="② 진입조건" />
        <View style={styles.chipGrid}>
          {(Object.keys(ENTRY_LABEL) as EntryKey[]).map((k) => (
            <View key={k} style={styles.chipGridItem}>
              <ChoiceChip label={ENTRY_LABEL[k]} active={entry === k} onPress={() => setEntry(k)} />
            </View>
          ))}
        </View>

        {/* ③ 실행 */}
        <SectionHeader title="③ 실행" />
        <View style={styles.chipRow}>
          {(Object.keys(EXEC_LABEL) as ExecKey[]).map((k) => (
            <ChoiceChip key={k} label={EXEC_LABEL[k]} active={exec === k} onPress={() => setExec(k)} />
          ))}
        </View>

        {/* ④ 리스크 */}
        <SectionHeader title="④ 리스크(청산)" />
        <View style={styles.chipRow}>
          {(Object.keys(RISK_LABEL) as RiskKey[]).map((k) => (
            <ChoiceChip key={k} label={RISK_LABEL[k]} active={risk === k} onPress={() => setRisk(k)} />
          ))}
        </View>

        {/* 조립된 규칙 문장 */}
        <View style={{ paddingHorizontal: Spacing.lg, marginTop: Spacing.lg }}>
          <Card variant="elevated" style={Elevation.brand as any}>
            <Text style={styles.sentenceLabel}>내가 만든 규칙</Text>
            <Text style={[styles.sentence, sentenceLH]}>
              {sentenceParts.asset}{' '}
              <Text style={styles.sentenceStrong}>{sentenceParts.entry}</Text>
              {', '}
              {sentenceParts.exec}{' '}
              <Text style={styles.sentenceStrong}>{sentenceParts.risk}</Text>
            </Text>
          </Card>
        </View>

        {/* 요약 카드 3개 */}
        <View style={styles.summaryRow}>
          <View style={styles.summaryCard}>
            <Ionicons name="log-in" size={18} color={Colors.primary} />
            <Text style={styles.summaryLabel}>진입</Text>
            <Text style={styles.summaryValue} numberOfLines={2}>{ENTRY_LABEL[entry]}</Text>
          </View>
          <View style={styles.summaryCard}>
            <Ionicons name="layers" size={18} color={Colors.primary} />
            <Text style={styles.summaryLabel}>실행</Text>
            <Text style={styles.summaryValue} numberOfLines={2}>{EXEC_LABEL[exec]}</Text>
          </View>
          <View style={styles.summaryCard}>
            <Ionicons name="shield-checkmark" size={18} color={Colors.primary} />
            <Text style={styles.summaryLabel}>청산</Text>
            <Text style={styles.summaryValue} numberOfLines={2}>{RISK_LABEL[risk]}</Text>
          </View>
        </View>

        {/* 면책 문구 — 항상 노출 */}
        <View style={styles.disclaimerBox}>
          <Ionicons name="information-circle-outline" size={16} color={Colors.textMuted} />
          <Text style={[styles.disclaimerText, disclaimerLH]}>
            구성 예시이며 실제 주문이 아닙니다. 종목·수치는 직접 설정하며 수익을 보장하지 않고
            원금 손실이 발생할 수 있습니다.
          </Text>
        </View>

        <View style={{ paddingHorizontal: Spacing.lg, marginTop: Spacing.lg }}>
          <PrimaryButton
            label="이 규칙으로 체험하기"
            onPress={() => router.push('/(tabs)/system' as any)}
          />
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },

  intro: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.xl,
    paddingBottom: Spacing.sm,
  },
  introTitle: {
    color: Colors.textPrimary,
    fontSize: FontSize.xxl,
    fontWeight: FontWeight.heavy,
  },
  introSub: {
    color: Colors.textMuted,
    fontSize: FontSize.sm,
    marginTop: Spacing.xs,
    /* ★줄 높이는 여기 안 적는다★ `RULE_BUILDER_LINE_HEIGHTS.introSub`(18) 를
       `scaledLineHeight` 로 한다 — 두 곳에 적으면 갈린다(시험이 못 박는다). */
  },

  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: Spacing.lg,
    gap: Spacing.md,
  },
  chipGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: Spacing.lg,
    gap: Spacing.md,
  },
  chipGridItem: {
    width: '47%',
  },

  chip: {
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.base,
    borderRadius: Radius.base,
    backgroundColor: Colors.inputBg,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipOn: {
    backgroundColor: Colors.errorBg,
    borderColor: Colors.primary,
  },
  chipText: {
    color: Colors.textMuted,
    fontSize: FontSize.base,
    fontWeight: FontWeight.medium,
    textAlign: 'center',
  },
  chipTextOn: {
    color: Colors.textPrimary,
    fontWeight: FontWeight.bold,
  },

  sentenceLabel: {
    color: Colors.primary,
    fontSize: FontSize.xs,
    fontWeight: FontWeight.bold,
    marginBottom: Spacing.sm,
    letterSpacing: 0.3,
  },
  /* ★줄 높이는 여기 안 적는다★ `RULE_BUILDER_LINE_HEIGHTS.sentence`(26) 를
     `scaledLineHeight` 로 한다 — 두 곳에 적으면 갈린다(시험이 모 박는다). */
  sentence: {
    color: Colors.textSecondary,
    fontSize: FontSize.lg,
  },
  sentenceStrong: {
    color: Colors.textPrimary,
    fontWeight: FontWeight.bold,
  },

  summaryRow: {
    flexDirection: 'row',
    paddingHorizontal: Spacing.lg,
    gap: Spacing.md,
    marginTop: Spacing.lg,
  },
  summaryCard: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    paddingVertical: Spacing.lg,
    paddingHorizontal: Spacing.sm,
    alignItems: 'center',
  },
  summaryLabel: {
    color: Colors.textMuted,
    fontSize: FontSize.xxs,
    marginTop: Spacing.xs,
  },
  summaryValue: {
    color: Colors.textPrimary,
    fontSize: FontSize.xs,
    fontWeight: FontWeight.semibold,
    marginTop: 2,
    textAlign: 'center',
  },

  disclaimerBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    marginHorizontal: Spacing.lg,
    marginTop: Spacing.lg,
    padding: Spacing.lg,
    backgroundColor: Colors.surfaceSunken,
    borderRadius: Radius.base,
    borderWidth: 1,
    borderColor: Colors.borderDark,
  },
  /* ★줄 높이는 여기 안 적는다★ `RULE_BUILDER_LINE_HEIGHTS.disclaimerText`(17) 를
     `scaledLineHeight` 로 한다 — 두 곳에 적으면 갈린다. */
  disclaimerText: {
    flex: 1,
    color: Colors.textMuted,
    fontSize: FontSize.xs,
  },
});

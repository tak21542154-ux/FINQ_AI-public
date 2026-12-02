// 빈 상태 / 미연결 표준 — 알파시스템 디자인 시스템
//   아이콘(원형 배경) + 제목 + 설명 + 선택 액션
//   빈 목록, 백엔드 미연결, 검색 결과 없음 등에 재사용.
//
// 사용 예:
//   <EmptyState icon="server-outline" title="연결된 인스턴스가 없습니다"
//     description="설정에서 백엔드를 연결하세요." actionLabel="인스턴스 추가"
//     onAction={() => router.push('/instance-add')} />
//
// 토큰만 사용.

import React from 'react';
import { View, Text, StyleSheet, useWindowDimensions, type ViewStyle, type StyleProp } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, FontSize, FontWeight, Spacing, Radius } from '@/constants/colors';
import PrimaryButton from './PrimaryButton';
import { scaledLineHeight } from '../lib/scaledLineHeight';

/** 설명 줄 높이의 기준값 — 글씨 배율만큼 같이 키운다(`scaledLineHeight`). */
export const EMPTY_STATE_DESCRIPTION_LINE_HEIGHT = 20;

type IconName = keyof typeof Ionicons.glyphMap;

interface EmptyStateProps {
  icon?: IconName;
  title: string;
  description?: string;
  /** 액션 버튼 라벨 (없으면 버튼 미표시) */
  actionLabel?: string;
  onAction?: () => void;
  /** 아이콘 강조 톤 (기본 neutral). brand 면 빨강 원형 */
  tone?: 'neutral' | 'brand';
  style?: StyleProp<ViewStyle>;
}

export default function EmptyState({
  icon = 'cube-outline',
  title,
  description,
  actionLabel,
  onAction,
  tone = 'neutral',
  style,
}: EmptyStateProps) {
  // ★큰글씨★ RN 은 `fontSize` 만 배율로 키우고 `lineHeight` 는 안 키운다 —
  //   그대로 두면 145% 고객 화면에서 설명 두 줄이 붙고 위아래가 잘린다.
  const { fontScale } = useWindowDimensions();
  const iconColor = tone === 'brand' ? Colors.primary : Colors.textMuted;
  const circleBg = tone === 'brand' ? Colors.errorBg : Colors.neutralBg;

  return (
    <View style={[styles.wrap, style]}>
      <View style={[styles.iconCircle, { backgroundColor: circleBg }]}>
        <Ionicons name={icon} size={30} color={iconColor} />
      </View>
      <Text style={styles.title}>{title}</Text>
      {description ? (
        <Text
          style={[
            styles.description,
            { lineHeight: scaledLineHeight(EMPTY_STATE_DESCRIPTION_LINE_HEIGHT, fontScale) },
          ]}
        >
          {description}
        </Text>
      ) : null}
      {actionLabel && onAction ? (
        <View style={styles.actionWrap}>
          <PrimaryButton
            label={actionLabel}
            onPress={onAction}
            variant="primary"
            size="md"
            fullWidth={false}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.huge,
    paddingHorizontal: Spacing.xxl,
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.xl,
  },
  title: {
    color: Colors.textPrimary,
    fontSize: FontSize.lg,
    fontWeight: FontWeight.semibold,
    textAlign: 'center',
  },
  description: {
    color: Colors.textMuted,
    fontSize: FontSize.base,
    lineHeight: EMPTY_STATE_DESCRIPTION_LINE_HEIGHT,
    textAlign: 'center',
    marginTop: Spacing.md,
    maxWidth: 280,
  },
  actionWrap: {
    marginTop: Spacing.xxl,
  },
});

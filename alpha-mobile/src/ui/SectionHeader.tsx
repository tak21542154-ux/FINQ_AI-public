// 섹션 헤더 — 기존 ALPHA-LABEL 시그니처
// 빨간색 굵은 글씨 + 옵션 ? 아이콘 (도움말)

import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, FontSize, FontWeight, Spacing } from '@/constants/colors';
import { sectionHelpText } from '../lib/sectionHelp';

interface Props {
  title: string;
  help?: string;             // ? 아이콘을 누르면 뜨는 도움말. 비우면 아이콘이 0픽셀이다.
  right?: React.ReactNode;   // 우측 추가 영역
}

export default function SectionHeader({ title, help, right }: Props) {
  /* ★할 말이 있을 때만 단추를 세운다★ (조각 `ᵈʳᵛ-ᵖʰⁿˢᵉᶜʰˡᵖ` · 2026-10-08)
     종전 잣대는 ⟪`help` 가 `undefined` 가 아니면⟫ 이었고, 넘어오는 값은 다섯 곳
     전부 ⟪빈 문자열⟫ 이라
     ⟪글이 0글자인 자리에만⟫ ? 가 섰다. 게다가 `onPress` 가 없어 눌려도 아무 일도
     하지 않았는데 `accessibilityRole="button"` 으로 스스로 단추라고 말했다.
     판정·글귀는 `lib/sectionHelp` 한 벌에 있다(실측 근거는 그 머리말). */
  const helpText = sectionHelpText(help);
  return (
    <View style={styles.row}>
      <Text style={styles.title}>{title}</Text>
      {helpText !== null && (
        <TouchableOpacity
          style={styles.helpBtn}
          accessibilityRole="button"
          accessibilityLabel={`도움말: ${title}`}
          onPress={() => Alert.alert(title, helpText)}
        >
          <Ionicons name="help-circle-outline" size={15} color={Colors.textMuted} />
        </TouchableOpacity>
      )}
      <View style={styles.rightArea}>{right}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: Spacing.xl,
    paddingBottom: Spacing.md,
    paddingHorizontal: Spacing.lg,
  },
  title: {
    color: Colors.primary,
    fontSize: FontSize.md,
    fontWeight: FontWeight.bold,
  },
  helpBtn: {
    marginLeft: 4,
  },
  rightArea: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
});

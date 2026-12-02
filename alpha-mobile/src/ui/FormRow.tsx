// 폼 행 — 라벨(좌) + 컨트롤(우) 일관 레이아웃
// 기존 ALPHA-LABEL 의 회색 라벨 + 검정 입력 박스 패턴 재현

import React from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, TextInputProps } from 'react-native';
import { Colors, FontSize, FontWeight, Spacing, Radius } from '@/constants/colors';

interface FormRowProps {
  label: string;
  children: React.ReactNode;
}

export function FormRow({ label, children }: FormRowProps) {
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.controlBox}>{children}</View>
    </View>
  );
}

// 검정 입력 박스 — ALPHA-LABEL 스타일
interface DarkInputProps extends TextInputProps {
  width?: number;
  unit?: string;        // 우측 단위 (예: "원", "%")
  rightChip?: React.ReactNode;
}

export function DarkInput({ width, unit, rightChip, style, ...rest }: DarkInputProps) {
  return (
    <View style={[styles.inputWrap, width ? { width } : null]}>
      <TextInput
        placeholderTextColor={Colors.textPlaceholder}
        {...rest}
        style={[styles.input, style]}
      />
      {unit && <Text style={styles.unitText}>{unit}</Text>}
      {rightChip}
    </View>
  );
}

// 베이지 단축 버튼 (주, 가, 원 등)
interface BeigeBtnProps {
  label: string;
  onPress?: () => void;
  active?: boolean;
}
export function BeigeBtn({ label, onPress, active = true }: BeigeBtnProps) {
  return (
    <TouchableOpacity
      onPress={onPress}
      style={[styles.beige, !active && { backgroundColor: Colors.buttonNeutral }]}
    >
      <Text style={styles.beigeText}>{label}</Text>
    </TouchableOpacity>
  );
}

// -/+ 증감 버튼 (수량/가격 옆)
interface StepBtnProps {
  symbol: '+' | '-';
  onPress?: () => void;
}
export function StepBtn({ symbol, onPress }: StepBtnProps) {
  return (
    <TouchableOpacity onPress={onPress} style={styles.step}>
      <Text style={styles.stepText}>{symbol}</Text>
    </TouchableOpacity>
  );
}

/**
 * 드롭다운처럼 보이는 값 칸.
 *
 * ★`onPress` 가 없으면 «눌리는 척» 하지 않는다★ (2026-09-16)
 *   종전에는 `onPress` 가 없어도 `TouchableOpacity` 에 ▾ 화살표까지 그렸다.
 *   그래서 「시스템」 탭의 드롭다운 **7개 전부**(하락폭·배수·회차·%비중·보유선·
 *   전략모드·AI모드)가 열리는 것처럼 보이면서 눌러도 아무 일이 없었다 —
 *   이 컴포넌트 주석은 「실 드롭다운은 별도 모달」이라고 적었지만 그 모달을
 *   여는 곳이 **0곳**이었다. 고객은 자기 폰이 굼뜬 줄 안다.
 *   이제 손잡이가 없으면 화살표도 없고 눌리지도 않는다(§178 — 할 수 없는 것을
 *   할 수 있는 것처럼 그리지 않는다). 손잡이를 주면 종전 그대로다.
 */
interface DropTriggerProps {
  value: string;
  onPress?: () => void;
}
export function DropTrigger({ value, onPress }: DropTriggerProps) {
  if (!onPress) {
    return (
      <View style={styles.drop}>
        <Text style={styles.dropText}>{value}</Text>
      </View>
    );
  }
  return (
    <TouchableOpacity onPress={onPress} style={styles.drop}>
      <Text style={styles.dropText}>{value}</Text>
      <Text style={styles.dropArrow}>▾</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderDark,
  },
  label: {
    width: 100,
    color: Colors.textLabel,
    fontSize: FontSize.base,
  },
  controlBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 6,
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.inputBg,
    borderRadius: Radius.xs,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    minHeight: 32,
    minWidth: 100,
  },
  input: {
    flex: 1,
    color: Colors.textPrimary,
    fontSize: FontSize.base,
    padding: 0,
    minHeight: 18,
  },
  unitText: {
    color: Colors.textMuted,
    fontSize: FontSize.sm,
    marginLeft: 4,
  },
  beige: {
    backgroundColor: Colors.beige,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.xs,
    minWidth: 28,
    alignItems: 'center',
  },
  beigeText: {
    color: Colors.beigeText,
    fontSize: FontSize.sm,
    fontWeight: FontWeight.semibold,
  },
  step: {
    backgroundColor: Colors.buttonNeutral,
    width: 32,
    height: 32,
    borderRadius: Radius.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: {
    color: Colors.textPrimary,
    fontSize: FontSize.lg,
    fontWeight: FontWeight.semibold,
  },
  drop: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.inputBg,
    paddingHorizontal: Spacing.lg,
    paddingVertical: 6,
    borderRadius: Radius.xs,
    minWidth: 120,
    justifyContent: 'space-between',
  },
  dropText: {
    color: Colors.textPrimary,
    fontSize: FontSize.base,
  },
  dropArrow: {
    color: Colors.textMuted,
    fontSize: FontSize.sm,
    marginLeft: 8,
  },
});

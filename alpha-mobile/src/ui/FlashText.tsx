// 값 변경 시 짧게 점멸하는 텍스트 (시세 라이브 효과)
// 가격이 오르면 빨강 점멸, 내리면 파랑 점멸

import React, { useEffect, useRef } from 'react';
import { Animated, type TextStyle, type StyleProp } from 'react-native';
import { Colors } from '@/constants/colors';

interface Props {
  value: string | number;
  baseColor: string;
  flashUpColor?: string;
  flashDownColor?: string;
  style?: StyleProp<TextStyle>;
}

export default function FlashText({
  value,
  baseColor,
  flashUpColor = Colors.profit,
  flashDownColor = Colors.loss,
  style,
}: Props) {
  const prevValueRef = useRef<number | null>(null);
  const flashAnim = useRef(new Animated.Value(0)).current; // 0 = base, 1 = flash
  const flashColorRef = useRef<string>(baseColor);

  useEffect(() => {
    const num = typeof value === 'string' ? parseFloat(value.replace(/[^\d.-]/g, '')) : value;
    const prev = prevValueRef.current;
    if (prev !== null && num !== prev) {
      flashColorRef.current = num > prev ? flashUpColor : flashDownColor;
      flashAnim.setValue(1);
      Animated.timing(flashAnim, {
        toValue: 0,
        duration: 600,
        useNativeDriver: false,
      }).start();
    }
    prevValueRef.current = num;
  }, [value, flashAnim, flashUpColor, flashDownColor]);

  const color = flashAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [baseColor, flashColorRef.current],
  });

  return (
    <Animated.Text style={[style, { color }]}>
      {value}
    </Animated.Text>
  );
}

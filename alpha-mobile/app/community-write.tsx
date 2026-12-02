// 커뮤니티 글쓰기 — 익명 (2026-07)
import React, { useState } from 'react';
import {
  View, Text, StyleSheet, TextInput, TouchableOpacity, ScrollView, Alert, KeyboardAvoidingView, Platform, ActivityIndicator,
  useWindowDimensions,
} from 'react-native';
import { router, Stack } from 'expo-router';
import { Colors, FontSize, FontWeight, Spacing, Radius } from '@/constants/colors';
import api from '../src/api/client';
import { rememberMyCommunityPostId } from '../src/lib/myCommunityPosts';
import { apiErrorText } from '../src/lib/apiErrorText';
import { COMMUNITY_CATEGORY_DEFAULT, COMMUNITY_CATEGORIES } from '../src/lib/communityCategories';
import { scaledLineHeight } from '../src/lib/scaledLineHeight';
import { COMMUNITY_WRITE_HINT_LINE_HEIGHT } from '../src/lib/communityWriteHintLineHeight';

export default function CommunityWriteScreen() {
  const [category, setCategory] = useState<string>(COMMUNITY_CATEGORY_DEFAULT);
  const [symbol, setSymbol] = useState('');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [submitting, setSubmitting] = useState(false);
  // 큰글씨 고객 — RN 은 `lineHeight` 를 배율로 곱하지 않아, 이 화면에서 «내 글이
  // 익명으로 올라간다» 와 «AI 애널리스트가 댓글을 단다» 를 말하는 유일한 줄이
  // 두 줄로 붙어 뭉갰다. 값은 `lib/communityWriteHintLineHeight` 한 곳에 있다 —
  // 여기 다시 안 적는다.
  const { fontScale } = useWindowDimensions();
  const hintLH = {
    lineHeight: scaledLineHeight(COMMUNITY_WRITE_HINT_LINE_HEIGHT, fontScale),
  };

  const onSubmit = async () => {
    if (!title.trim() || !content.trim()) {
      Alert.alert('입력 확인', '제목과 내용을 입력하세요.');
      return;
    }
    setSubmitting(true);
    try {
      const r = await api.createCommunityPost({
        category, symbol: symbol.trim().toUpperCase(), title: title.trim(), content: content.trim(),
      });
      // 익명이라 서버 응답으로는 '내 글' 을 알 수 없다 — 이 기기에 번호를 적어 두어야
      // 상세에서 삭제 버튼이 뜬다(`src/lib/myCommunityPosts.ts`).
      await rememberMyCommunityPostId(r.data.id);
      router.replace(`/community-detail?id=${r.data.id}` as any);
    } catch (e: any) {
      Alert.alert('글 등록 실패', apiErrorText(e, '글을 등록하지 못했습니다.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen options={{ title: '글쓰기', headerBackTitle: '취소' }} />
      <ScrollView style={styles.container} contentContainerStyle={{ padding: Spacing.md, paddingBottom: 40 }}>
        <Text style={[styles.hint, hintLH]}>익명으로 등록돼요. 작성 즉시 🤖 AI 애널리스트가 댓글을 달아줍니다.</Text>

        <View style={styles.chipRow}>
          {COMMUNITY_CATEGORIES.map((c) => (
            <TouchableOpacity key={c} onPress={() => setCategory(c)}
              style={[styles.chip, category === c && styles.chipActive]}>
              <Text style={[styles.chipText, category === c && styles.chipTextActive]}>{c}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <TextInput style={styles.input} placeholder="종목 태그 (선택 · 예: 005930)" placeholderTextColor={Colors.textPlaceholder}
          value={symbol} onChangeText={setSymbol} autoCapitalize="characters" />
        <TextInput style={styles.input} placeholder="제목" placeholderTextColor={Colors.textPlaceholder}
          value={title} onChangeText={setTitle} maxLength={200} />
        <TextInput style={[styles.input, styles.textarea]} placeholder="내용을 자유롭게 적어주세요"
          placeholderTextColor={Colors.textPlaceholder} value={content} onChangeText={setContent}
          multiline textAlignVertical="top" />

        <TouchableOpacity style={[styles.submit, submitting && { opacity: 0.6 }]} onPress={onSubmit} disabled={submitting}>
          {submitting ? <ActivityIndicator color="#fff" /> : <Text style={styles.submitText}>등록하기</Text>}
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  // ★`lineHeight` 는 여기 적지 않는다★ `COMMUNITY_WRITE_HINT_LINE_HEIGHT` 한 곳에 있다.
  hint: { fontSize: FontSize.sm, color: Colors.textMuted, marginBottom: 14 },
  chipRow: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: Radius.pill, backgroundColor: Colors.surface },
  chipActive: { backgroundColor: Colors.primary },
  chipText: { fontSize: FontSize.sm, color: Colors.textSecondary, fontWeight: FontWeight.medium },
  chipTextActive: { color: '#fff', fontWeight: FontWeight.bold },
  input: { backgroundColor: Colors.inputBg, borderRadius: Radius.md, paddingHorizontal: 14, paddingVertical: 13,
    fontSize: FontSize.md, color: Colors.textPrimary, marginBottom: 12, borderWidth: 1, borderColor: Colors.border },
  textarea: { minHeight: 160 },
  submit: { backgroundColor: Colors.primary, borderRadius: Radius.md, paddingVertical: 16, alignItems: 'center', marginTop: 8 },
  submitText: { color: '#fff', fontSize: FontSize.lg, fontWeight: FontWeight.bold },
});

// AI 코파일럿 채팅 (v10.5 — 2026-05-14)
//
// 사용자 질문 → Claude (Anthropic) 응답.
// 포트폴리오 컨텍스트 자동 prepend (사용자가 끌 수도 있음).

import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Alert,
  useWindowDimensions,
} from 'react-native';
import { Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors, FontSize, FontWeight, Spacing, Radius } from '@/constants/colors';
import api, { type CopilotMessage, type MyLicense } from '../src/api/client';
import { router } from 'expo-router';
import { apiErrorText } from '../src/lib/apiErrorText';
import { scaledLineHeight } from '../src/lib/scaledLineHeight';
import { COPILOT_BUBBLE_TEXT_LINE_HEIGHT } from '../src/lib/copilotBubbleLineHeight';
import { aiUsageBanner } from '../src/lib/aiUsageBanner';

const QUICK_PROMPTS = [
  '내 포트폴리오 비중 진단해줘',
  '오늘 손익이 평소와 다른가?',
  '리스크 가장 큰 인스턴스 알려줘',
  '예약 매매 어떻게 활용하면 좋을까?',
  '5자산군 자산 배분 추천',
];

export default function CopilotScreen() {
  const [messages, setMessages] = useState<CopilotMessage[]>([
    {
      role: 'assistant',
      content:
        '안녕하세요 🤖 핀큐AI 코파일럿입니다.\n포트폴리오 / 예약 매매 / 시장 흐름에 대해 자연어로 질문해 주세요.\n\n※ 본 서비스는 정보 제공이며, 투자 판단은 본인이 합니다.',
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [includePortfolio, setIncludePortfolio] = useState(true);
  const scrollRef = useRef<ScrollView>(null);
  // 큰글씨 고객 — RN 은 `lineHeight` 를 배율로 곱하지 않아, 코파일럿의 답(길이가
  // 정해져 있지 않은 여러 줄)과 첫 인사의 «투자 판단은 본인이 합니다» 고지가
  // 한 덩어리로 뭉갰다. 이 화면의 본문은 질문·답을 다 그리는 `bubbleText` 하나뿐이라
  // 여기 한 번만 곱하면 둘 다 낫는다. 값은 `lib/copilotBubbleLineHeight` 한 곳에
  // 있다 — 여기 다시 안 적는다.
  const { fontScale } = useWindowDimensions();
  const bubbleTextLH = {
    lineHeight: scaledLineHeight(COPILOT_BUBBLE_TEXT_LINE_HEIGHT, fontScale),
  };
  // v17 — 사용량/한도 표시
  const [lic, setLic] = useState<MyLicense | null>(null);
  const usageBanner = aiUsageBanner(lic);

  useEffect(() => {
    let cancelled = false;
    api.getMyLicense()
      .then(({ data }) => { if (!cancelled) setLic(data); })
      .catch(() => { /* 백엔드 미연결 — skip */ });
    return () => { cancelled = true; };
  }, []);

  const send = async (text?: string) => {
    const msg = (text ?? input).trim();
    if (!msg || loading) return;
    setInput('');
    const next = [...messages, { role: 'user' as const, content: msg }];
    setMessages(next);
    setLoading(true);
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 50);
    try {
      const r = await api.askCopilot({
        message: msg,
        history: messages.slice(-10),
        include_portfolio: includePortfolio,
      });
      setMessages([...next, { role: 'assistant', content: r.data.reply }]);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 50);
    } catch (e: any) {
      Alert.alert('AI 응답 실패', apiErrorText(e, 'AI 응답을 받지 못했습니다.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1, backgroundColor: Colors.background }}
    >
      <Stack.Screen options={{ title: 'AI 코파일럿' }} />

      {/* v17 — 사용량 배너 (최근 30일 AI 호출 / 한도)
          ★창 이름을 「이번 달」이라 부르던 것을 바로잡았다(2026-09-30)★ 그 수는
          달력 달이 아니라 굴러가는 30일이라, 달이 바뀌어도 0 이 되지 않는다.
          문구·한도 판정은 `lib/aiUsageBanner` 한 벌이 한다(§178 — 사용량을 못 읽으면
          배너 자체가 없다). 폭을 재고 나서 고쳤다 —
          `.ai-team/measure-copilot-banner.py` 156회. */}
      {usageBanner && (
        <TouchableOpacity
          style={styles.usageBanner}
          onPress={() => router.push('/my-license' as any)}
        >
          <Ionicons name="sparkles" size={14} color={Colors.primary} />
          <Text style={styles.usageBannerText}>{usageBanner.text}</Text>
          {usageBanner.over && <Text style={styles.usageBannerOver}>한도 초과</Text>}
          <Text style={styles.usageBannerTier}>{lic?.license_label}</Text>
          <Ionicons name="chevron-forward" size={14} color={Colors.textMuted} />
        </TouchableOpacity>
      )}

      {/* 컨텍스트 토글 */}
      <View style={styles.ctxBar}>
        <TouchableOpacity
          onPress={() => setIncludePortfolio((v) => !v)}
          style={styles.ctxBtn}
        >
          <Ionicons
            name={includePortfolio ? 'wallet' : 'wallet-outline'}
            size={14}
            color={includePortfolio ? Colors.profit : Colors.textMuted}
          />
          <Text
            style={[
              styles.ctxText,
              { color: includePortfolio ? Colors.profit : Colors.textMuted },
            ]}
          >
            {includePortfolio ? '포트폴리오 컨텍스트 포함' : '컨텍스트 제외'}
          </Text>
        </TouchableOpacity>
        <Text style={styles.ctxHint}>{messages.length - 1}회 대화</Text>
      </View>

      {/* 대화 */}
      <ScrollView
        ref={scrollRef}
        style={styles.chat}
        contentContainerStyle={{ padding: Spacing.md, paddingBottom: 16 }}
        showsVerticalScrollIndicator={false}
      >
        {messages.map((m, i) => (
          <View
            key={i}
            style={[
              styles.bubble,
              m.role === 'user' ? styles.bubbleUser : styles.bubbleAi,
            ]}
          >
            {m.role === 'assistant' && (
              <Text style={styles.aiPrefix}>🤖 코파일럿</Text>
            )}
            <Text style={[styles.bubbleText, bubbleTextLH]}>{m.content}</Text>
          </View>
        ))}
        {loading && (
          <View style={[styles.bubble, styles.bubbleAi]}>
            <Text style={styles.aiPrefix}>🤖 코파일럿</Text>
            <ActivityIndicator color={Colors.primary} />
          </View>
        )}
      </ScrollView>

      {/* 빠른 프롬프트 */}
      {messages.length <= 1 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.quickRow}
          contentContainerStyle={{ paddingHorizontal: Spacing.md, gap: 6 }}
        >
          {QUICK_PROMPTS.map((q) => (
            <TouchableOpacity key={q} style={styles.quickBtn} onPress={() => send(q)}>
              <Text style={styles.quickText}>{q}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}

      {/* 입력 */}
      <View style={styles.inputBar}>
        <TextInput
          style={styles.input}
          placeholder="질문을 입력하세요…"
          placeholderTextColor={Colors.textMuted}
          value={input}
          onChangeText={setInput}
          multiline
          maxLength={2000}
          editable={!loading}
        />
        <TouchableOpacity
          onPress={() => send()}
          disabled={loading || !input.trim()}
          style={[
            styles.sendBtn,
            (loading || !input.trim()) && { opacity: 0.4 },
          ]}
        >
          <Ionicons name="send" size={18} color={Colors.textPrimary} />
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  // v17 — AI 사용량 배너
  usageBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: Spacing.lg,
    paddingVertical: 8,
    backgroundColor: Colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  usageBannerText: {
    flex: 1,
    color: Colors.textPrimary,
    fontSize: FontSize.sm,
  },
  usageBannerOver: {
    color: Colors.loss,
    fontSize: FontSize.xs,
    fontWeight: FontWeight.bold,
    backgroundColor: Colors.lossBg,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: Radius.xs,
  },
  usageBannerTier: {
    color: Colors.primary,
    fontSize: FontSize.xs,
    fontWeight: FontWeight.semibold,
  },
  ctxBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    backgroundColor: Colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  ctxBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  ctxText: { fontSize: FontSize.xs, fontWeight: FontWeight.semibold },
  ctxHint: { fontSize: FontSize.xs, color: Colors.textMuted },

  chat: { flex: 1 },
  bubble: {
    padding: 12,
    borderRadius: Radius.md,
    marginVertical: 4,
    maxWidth: '88%',
  },
  bubbleAi: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    alignSelf: 'flex-start',
  },
  bubbleUser: {
    backgroundColor: Colors.primary,
    alignSelf: 'flex-end',
  },
  aiPrefix: {
    fontSize: FontSize.xs,
    color: Colors.textMuted,
    marginBottom: 4,
    fontWeight: FontWeight.semibold,
  },
  // ★줄 높이는 여기 안 적는다★ `lib/copilotBubbleLineHeight` 한 곳에서 받는다 —
  //   다시 적으면 두 곳이 갈린다. 배율은 JSX 에서 `scaledLineHeight` 가 곱한다
  //   (시험이 못 박는다).
  bubbleText: {
    color: Colors.textPrimary,
    fontSize: FontSize.sm,
  },

  quickRow: {
    flexGrow: 0,
    backgroundColor: Colors.background,
    paddingVertical: 8,
  },
  quickBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: Colors.surface,
    borderRadius: Radius.pill,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  quickText: { color: Colors.textPrimary, fontSize: FontSize.xs },

  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    backgroundColor: Colors.surface,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    gap: 8,
  },
  input: {
    flex: 1,
    minHeight: 38,
    maxHeight: 100,
    backgroundColor: Colors.background,
    borderRadius: Radius.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
    color: Colors.textPrimary,
    fontSize: FontSize.sm,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
});

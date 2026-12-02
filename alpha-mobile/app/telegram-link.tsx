// 텔레그램 계정 연동 (D12 — 데스크톱 기능 모바일 이식)
//
// 흐름 (백엔드 기존 API 사용, 변경 없음):
//   1) POST /api/user/telegram/link-code  → 6자리 1회성 코드 발급
//   2) 사용자가 텔레그램 봇에게 코드(또는 '/link 코드') 전송
//   3) GET /api/user/telegram/link-status 폴링 → linked=true 시 '연동 완료'
//
// ⚠️ 코드 직접 chat_id 설정 불가(계정 하이재킹 방지). 반드시 봇 인증 코드 경로.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  useWindowDimensions,
} from 'react-native';
import { Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors, FontSize, FontWeight, Spacing, Radius } from '@/constants/colors';
import { Badge, Skeleton } from '@/src/ui';
import api, { type TelegramLinkCode } from '../src/api/client';
import { apiErrorText } from '../src/lib/apiErrorText';
import { scaledLineHeight } from '../src/lib/scaledLineHeight';
import { TELEGRAM_LINK_LINE_HEIGHTS } from '../src/lib/telegramLinkLineHeights';
import { telegramLinkedHint } from '../src/lib/telegramLinkGuide';

const POLL_INTERVAL_MS = 4000;

export default function TelegramLinkScreen() {
  // 초기 연결 상태 로딩
  const [statusLoading, setStatusLoading] = useState(true);
  const [linked, setLinked] = useState(false);
  const [chatId, setChatId] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);

  // 코드 발급
  const [issuing, setIssuing] = useState(false);
  const [codeInfo, setCodeInfo] = useState<TelegramLinkCode | null>(null);
  const [remainSec, setRemainSec] = useState(0);

  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const clearTimers = useCallback(() => {
    if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; }
    if (tickRef.current) { clearInterval(tickRef.current); tickRef.current = null; }
  }, []);

  // 최초 상태 조회
  const loadStatus = useCallback(async () => {
    try {
      const { data } = await api.getTelegramLinkStatus();
      setLinked(data.linked);
      setChatId(data.telegram_chat_id);
      setStatusError(null);
      return data.linked;
    } catch (e: any) {
      setStatusError(apiErrorText(e, '텔레그램 연동 상태를 불러오지 못했습니다.'));
      return false;
    } finally {
      setStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStatus();
    return clearTimers;
  }, [loadStatus, clearTimers]);

  // 코드 발급 → 폴링/카운트다운 시작
  const issueCode = useCallback(async () => {
    setIssuing(true);
    clearTimers();
    try {
      const { data } = await api.createTelegramLinkCode();
      setCodeInfo(data);
      setRemainSec(data.ttl_sec);

      // TTL 카운트다운
      tickRef.current = setInterval(() => {
        setRemainSec((s) => {
          if (s <= 1) {
            clearTimers();
            return 0;
          }
          return s - 1;
        });
      }, 1000);

      // 연동 상태 폴링
      pollRef.current = setInterval(async () => {
        const isLinked = await loadStatus();
        if (isLinked) {
          clearTimers();
          setCodeInfo(null);
          setRemainSec(0);
        }
      }, POLL_INTERVAL_MS);
    } catch (e: any) {
      Alert.alert('코드 발급 실패', apiErrorText(e, '텔레그램 연동 코드를 발급하지 못했습니다. 잠시 후 다시 시도하세요.'));
    } finally {
      setIssuing(false);
    }
  }, [clearTimers, loadStatus]);

  /**
   * ★큰글씨 고객의 줄간격★ RN 은 `fontSize` 만 시스템 배율로 곱하고 `StyleSheet` 의
   * `lineHeight` 는 안 곱한다 — 그래서 이 화면이 적어 둔 여섯 줄(헤더 부제 · 연동/미연동
   * 안내 · 실패 사유 · 봇 안내문 · 「연동 방법」 네 줄)이 배율을 올릴수록 줄끼리 붙었다.
   * 깨지기 시작하는 배율이 칸마다 다르다(115% · 130% · 145%) — 밑수는
   * `src/lib/telegramLinkLineHeights` 한 곳에만 적는다.
   */
  const { fontScale } = useWindowDimensions();
  const headerSubLH = {
    lineHeight: scaledLineHeight(TELEGRAM_LINK_LINE_HEIGHTS.headerSub, fontScale),
  };
  const linkedHintLH = {
    lineHeight: scaledLineHeight(TELEGRAM_LINK_LINE_HEIGHTS.linkedHint, fontScale),
  };
  const pendingHintLH = {
    lineHeight: scaledLineHeight(TELEGRAM_LINK_LINE_HEIGHTS.pendingHint, fontScale),
  };
  const errorTextLH = {
    lineHeight: scaledLineHeight(TELEGRAM_LINK_LINE_HEIGHTS.errorText, fontScale),
  };
  const instrTextLH = {
    lineHeight: scaledLineHeight(TELEGRAM_LINK_LINE_HEIGHTS.instrText, fontScale),
  };
  const stepTextLH = {
    lineHeight: scaledLineHeight(TELEGRAM_LINK_LINE_HEIGHTS.stepText, fontScale),
  };

  const codeExpired = codeInfo !== null && remainSec <= 0;
  const mm = String(Math.floor(remainSec / 60)).padStart(1, '0');
  const ss = String(remainSec % 60).padStart(2, '0');

  return (
    <View style={styles.container}>
      <Stack.Screen
        options={{ title: '텔레그램 연동', headerStyle: { backgroundColor: Colors.background } }}
      />
      <ScrollView contentContainerStyle={{ padding: Spacing.lg, paddingBottom: 80 }}>
        {/* 헤더 카드 */}
        <View style={styles.headerCard}>
          <Ionicons name="paper-plane" size={26} color="#0088CC" />
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>텔레그램 알림 연동</Text>
            <Text style={[styles.headerSub, headerSubLH]}>
              체결·목표도달·손절 알림을 텔레그램으로 받습니다.
            </Text>
          </View>
        </View>

        {/* 현재 연결 상태 */}
        {statusLoading ? (
          <View style={styles.card}>
            <Skeleton width="50%" height={14} />
            <Skeleton width="80%" height={12} style={{ marginTop: Spacing.md }} />
          </View>
        ) : statusError ? (
          <View style={[styles.card, styles.errorCard]}>
            <View style={styles.statusRow}>
              <Ionicons name="warning-outline" size={18} color={Colors.warning} />
              <Text style={[styles.errorText, errorTextLH]}>{statusError}</Text>
            </View>
            <TouchableOpacity style={styles.retryBtn} onPress={() => { setStatusLoading(true); loadStatus(); }}>
              <Text style={styles.retryText}>다시 시도</Text>
            </TouchableOpacity>
          </View>
        ) : linked ? (
          <View style={[styles.card, styles.linkedCard]}>
            <View style={styles.statusRow}>
              <Ionicons name="checkmark-circle" size={22} color={Colors.success} />
              <Text style={styles.linkedTitle}>연동 완료</Text>
              <Badge label="활성" tone="success" size="sm" dot />
            </View>
            <Text style={[styles.linkedHint, linkedHintLH]}>
              {telegramLinkedHint(chatId)}
            </Text>
            <TouchableOpacity
              style={styles.reissueBtn}
              onPress={issueCode}
              disabled={issuing}
            >
              <Ionicons name="refresh" size={16} color={Colors.textSecondary} />
              <Text style={styles.reissueText}>
                {issuing ? '발급 중...' : '다른 계정으로 다시 연동'}
              </Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={[styles.card, styles.pendingCard]}>
            <View style={styles.statusRow}>
              <Ionicons name="ellipse-outline" size={18} color={Colors.textMuted} />
              <Text style={styles.pendingTitle}>아직 연동되지 않았습니다</Text>
            </View>
            <Text style={[styles.pendingHint, pendingHintLH]}>
              아래 버튼으로 6자리 코드를 발급받아 텔레그램 봇에게 보내면 연동됩니다.
            </Text>
          </View>
        )}

        {/* 코드 발급 / 표시 (미연동 상태에서 노출) */}
        {!linked && !statusLoading && !statusError && (
          <>
            {codeInfo && !codeExpired ? (
              <View style={styles.codeCard}>
                <Text style={styles.codeLabel}>발급된 연동 코드</Text>
                <Text style={styles.codeValue}>{codeInfo.code}</Text>
                <View style={styles.ttlRow}>
                  <Ionicons name="time-outline" size={14} color={Colors.textMuted} />
                  <Text style={styles.ttlText}>유효시간 {mm}:{ss}</Text>
                  <View style={{ flex: 1 }} />
                  <ActivityIndicator size="small" color={Colors.textMuted} />
                  <Text style={styles.pollText}>연동 확인 중...</Text>
                </View>
                <View style={styles.instrBox}>
                  <Text style={[styles.instrText, instrTextLH]}>{codeInfo.instructions}</Text>
                </View>
                <TouchableOpacity style={styles.secondaryBtn} onPress={issueCode} disabled={issuing}>
                  <Text style={styles.secondaryBtnText}>코드 재발급</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity
                style={[styles.issueBtn, issuing && { opacity: 0.5 }]}
                onPress={issueCode}
                disabled={issuing}
              >
                {issuing ? (
                  <ActivityIndicator color={Colors.textPrimary} />
                ) : (
                  <>
                    <Ionicons name="key-outline" size={18} color={Colors.textPrimary} />
                    <Text style={styles.issueBtnText}>
                      {codeExpired ? '코드 만료 — 다시 발급' : '연동 코드 발급'}
                    </Text>
                  </>
                )}
              </TouchableOpacity>
            )}

            {/* 안내 스텝 */}
            <View style={styles.stepsCard}>
              <Text style={styles.stepsTitle}>연동 방법</Text>
              {[
                '① 위 버튼으로 6자리 코드를 발급받습니다.',
                '② 텔레그램에서 핀큐AI 봇을 엽니다.',
                "③ 봇에게 코드를 그대로 보내거나 '/link 코드' 를 입력합니다.",
                '④ 잠시 후 이 화면이 자동으로 "연동 완료"로 바뀝니다.',
              ].map((s, i) => (
                <Text key={i} style={[styles.stepText, stepTextLH]}>{s}</Text>
              ))}
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },

  headerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.lg,
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    padding: Spacing.lg,
    marginBottom: Spacing.lg,
  },
  headerTitle: { color: Colors.textPrimary, fontSize: FontSize.lg, fontWeight: FontWeight.bold },
  /* ★줄 높이는 여기 안 적는다★ `TELEGRAM_LINK_LINE_HEIGHTS.headerSub`(16) 를
     배율만큼 키워 `headerSubLH` 로 얹는다. 두 곳에 적으면 갈린다. */
  headerSub: { color: Colors.textMuted, fontSize: FontSize.xs, marginTop: 3 },

  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.lg,
    marginBottom: Spacing.lg,
  },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },

  linkedCard: { borderColor: Colors.successBorder, backgroundColor: Colors.successBg },
  linkedTitle: { flex: 1, color: Colors.success, fontSize: FontSize.lg, fontWeight: FontWeight.bold },
  /* ★줄 높이는 여기 안 적는다★ `TELEGRAM_LINK_LINE_HEIGHTS.linkedHint`(18). */
  linkedHint: { color: Colors.textSecondary, fontSize: FontSize.sm, marginTop: 8 },
  reissueBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    marginTop: Spacing.lg,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  reissueText: { color: Colors.textSecondary, fontSize: FontSize.sm, fontWeight: FontWeight.medium },

  pendingCard: { borderColor: Colors.border },
  pendingTitle: { color: Colors.textPrimary, fontSize: FontSize.md, fontWeight: FontWeight.semibold },
  /* ★줄 높이는 여기 안 적는다★ `TELEGRAM_LINK_LINE_HEIGHTS.pendingHint`(18). */
  pendingHint: { color: Colors.textMuted, fontSize: FontSize.sm, marginTop: 8 },

  errorCard: { borderColor: Colors.warningBorder, backgroundColor: Colors.warningBg },
  /* ★줄 높이는 여기 안 적는다★ `TELEGRAM_LINK_LINE_HEIGHTS.errorText`(18). */
  errorText: { flex: 1, color: Colors.textSecondary, fontSize: FontSize.sm },
  retryBtn: {
    alignSelf: 'flex-start',
    marginTop: Spacing.md,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.primary,
  },
  retryText: { color: Colors.primary, fontSize: FontSize.sm, fontWeight: FontWeight.semibold },

  codeCard: {
    backgroundColor: Colors.surfaceElevated,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.primary,
    padding: Spacing.lg,
    marginBottom: Spacing.lg,
  },
  codeLabel: { color: Colors.textMuted, fontSize: FontSize.xs, fontWeight: FontWeight.medium },
  codeValue: {
    color: Colors.textPrimary,
    fontSize: 40,
    fontWeight: FontWeight.heavy,
    letterSpacing: 8,
    textAlign: 'center',
    marginVertical: Spacing.md,
  },
  ttlRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  ttlText: { color: Colors.textMuted, fontSize: FontSize.xs },
  pollText: { color: Colors.textMuted, fontSize: FontSize.xs, marginLeft: 4 },
  instrBox: {
    backgroundColor: Colors.background,
    borderRadius: Radius.sm,
    padding: Spacing.lg,
    marginTop: Spacing.lg,
  },
  /* ★줄 높이는 여기 안 적는다★ `TELEGRAM_LINK_LINE_HEIGHTS.instrText`(19). */
  instrText: { color: Colors.textSecondary, fontSize: FontSize.sm },
  secondaryBtn: {
    alignSelf: 'flex-start',
    marginTop: Spacing.lg,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  secondaryBtnText: { color: Colors.textSecondary, fontSize: FontSize.sm, fontWeight: FontWeight.medium },

  issueBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.primary,
    paddingVertical: 14,
    borderRadius: Radius.md,
    marginBottom: Spacing.lg,
  },
  issueBtnText: { color: Colors.textPrimary, fontSize: FontSize.md, fontWeight: FontWeight.bold },

  stepsCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    padding: Spacing.lg,
  },
  stepsTitle: { color: Colors.textPrimary, fontSize: FontSize.md, fontWeight: FontWeight.bold, marginBottom: Spacing.md },
  /* ★줄 높이는 여기 안 적는다★ `TELEGRAM_LINK_LINE_HEIGHTS.stepText`(22). */
  stepText: { color: Colors.textSecondary, fontSize: FontSize.sm },
});

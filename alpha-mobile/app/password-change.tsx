// 비밀번호 변경 화면(로그인 사용자) — 백엔드 실연동 `POST /api/auth/password/change`
//
// ★없던 화면이다 — 지어낸 문제가 아니다(2026-09-26 · 소스로 셌다 · 추측 0건)★
//   폰 `app/access-logs.tsx:232` 는 고객에게 「모르는 기기나 「로그인 실패」가
//   이어진다면 비밀번호를 바꾸세요」라고 적는데, 폰 앱 안에 바꿀 자리가 **0곳**이었다.
//   길은 있었다 — 백엔드 `password_reset.py:493`, PC 는 이미 쓴다
//   (`alpha-desktop/src/components/modals/ChangePasswordModal.tsx`). 폰에서 부르는
//   자리만 0곳이었다.
//
// ★새 어휘를 0줄 지었다★ 문구·판정은 `src/lib/passwordChangeForm` 한 벌이고, 그
//   글자는 PC 가 같은 자리에서 이미 보내는 그대로다(시험이 PC 원문을 물고 있다).

import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  ActivityIndicator,
  useWindowDimensions,
} from 'react-native';
import { router, Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors, FontSize, FontWeight, Spacing, Radius } from '@/constants/colors';
import { api } from '../src/api/client';
import { apiErrorText, isNetworkFailMessage, NETWORK_FAIL_TEXT } from '../src/lib/apiErrorText';
import {
  passwordChangeFault,
  passwordChangeOutcome,
  passwordChangeNote,
  PASSWORD_CHANGED_TEXT,
} from '../src/lib/passwordChangeForm';
import { scaledLineHeight } from '../src/lib/scaledLineHeight';
import { PASSWORD_CHANGE_NOTE_LINE_HEIGHTS } from '../src/lib/passwordChangeNoteLineHeight';

export default function PasswordChangeScreen() {
  const [currentPw, setCurrentPw] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  /**
   * 성공도 실패도 아닌 갈래 — 서버가 2xx 를 줬지만 바뀌었는지 못 읽은 회.
   * ★빨간 실패 문구로 그리지 않는다★ 그러면 「안 바뀌었다」는 뜻이 된다(§178).
   * PC 도 색과 자리를 가른다(`ChangePasswordModal:23`).
   */
  const [unknownNote, setUnknownNote] = useState('');
  const [doneNote, setDoneNote] = useState('');

  /**
   * ★큰글씨 고객의 줄간격★ RN 은 `fontSize` 만 시스템 배율로 곱하고 `StyleSheet` 의
   * `lineHeight` 는 안 곱한다 — 그래서 이 화면의 말하는 줄 둘(모른다·실패)이 115%
   * 부터 줄끼리 붙었다(밑수 1.4615). 밑수는
   * `src/lib/passwordChangeNoteLineHeight` 한 곳에만 적는다.
   * ★★여태 「`doneText`·`hintText` 는 한 줄이라 0픽셀」이라며 뺐던 것이 **틀렸다**★★
   * (2026-09-30 되쟀다 — `_measure_pwchgdone.cjs`). 줄 수는 맞았고 결론이 틀렸다 ::
   * lh 가 자연 줄상자보다 좁으면 **보이는 그 한 줄이 위아래로 잘린다**
   * (조각 `ᵈʳᵛ-ˢᶜᵉˣᵗⁿᵃᵐᵉˡʰ` · `88f884980` 이 수로 보인 꼴이다).
   *   `hintText` fs 12 / lh 18 :: 115% **−2px** · 130% −4 · 145% **−7px**
   *   `doneText` fs 13 / lh 19 :: 115% **−2px** · 130% −6 · 145% **−8px**
   * 고친 뒤 이 둘은 ★네 배율 다 잘림 0px★ 이다(이 시리즈에서 처음이다).
   */
  const { fontScale } = useWindowDimensions();
  const unknownLH = {
    lineHeight: scaledLineHeight(PASSWORD_CHANGE_NOTE_LINE_HEIGHTS.unknownText, fontScale),
  };
  const errorLH = {
    lineHeight: scaledLineHeight(PASSWORD_CHANGE_NOTE_LINE_HEIGHTS.errorText, fontScale),
  };
  const hintLH = {
    lineHeight: scaledLineHeight(PASSWORD_CHANGE_NOTE_LINE_HEIGHTS.hintText, fontScale),
  };
  const doneLH = {
    lineHeight: scaledLineHeight(PASSWORD_CHANGE_NOTE_LINE_HEIGHTS.doneText, fontScale),
  };

  /** 던져진 값 → 고객이 읽을 한 줄. 「비밀번호 찾기」 화면과 같은 판정이다. */
  const failText = (e: unknown): string => {
    const msg = e instanceof Error ? e.message : String(e ?? '');
    if (msg && isNetworkFailMessage(msg)) return NETWORK_FAIL_TEXT;
    return apiErrorText(e, '비밀번호를 변경하지 못했습니다. 잠시 후 다시 시도해주세요');
  };

  const onSubmit = async () => {
    const fault = passwordChangeFault(currentPw, newPassword, confirmPw);
    if (fault) { setError(fault); return; }
    setLoading(true);
    setError('');
    setUnknownNote('');
    setDoneNote('');
    try {
      const res = await api.changePassword(currentPw, newPassword);
      // ★성공 위장 금지★ 세 갈래다 — 바꿨다 / 모른다(본문을 못 읽었다) / 거절됐다.
      const outcome = passwordChangeOutcome(res);
      if (outcome === 'changed') {
        // ★로그아웃시키지 않는다★ 백엔드가 이 세션용 새 토큰쌍을 주고 클라이언트가
        //   그것을 갈아 끼웠다(`api.changePassword`) — 다시 로그인할 까닭이 없다.
        setDoneNote(PASSWORD_CHANGED_TEXT);
        setCurrentPw('');
        setNewPassword('');
        setConfirmPw('');
      } else if (outcome === 'unconfirmed') {
        setUnknownNote(passwordChangeNote(res));
      } else {
        setError(passwordChangeNote(res));
      }
    } catch (e) {
      setError(failText(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <KeyboardAvoidingView
        style={{ flex: 1, backgroundColor: Colors.background }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => router.back()}
            disabled={loading}
          >
            <Ionicons name="chevron-back" size={24} color={Colors.textPrimary} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>비밀번호 변경</Text>
        </View>

        <ScrollView style={styles.container} keyboardShouldPersistTaps="handled">
          <Text style={[styles.hintText, hintLH]}>현재 비밀번호 확인 후 변경합니다.</Text>

          <Text style={styles.label}>현재 비밀번호</Text>
          <TextInput
            style={styles.input}
            placeholder="현재 비밀번호"
            placeholderTextColor={Colors.textPlaceholder}
            value={currentPw}
            onChangeText={setCurrentPw}
            secureTextEntry={!showPw}
            autoCapitalize="none"
            editable={!loading}
          />

          <Text style={styles.label}>새 비밀번호</Text>
          <View style={styles.pwRow}>
            <TextInput
              style={[styles.input, { flex: 1 }]}
              placeholder="4자 이상"
              placeholderTextColor={Colors.textPlaceholder}
              value={newPassword}
              onChangeText={setNewPassword}
              secureTextEntry={!showPw}
              autoCapitalize="none"
              editable={!loading}
            />
            <TouchableOpacity style={styles.pwEye} onPress={() => setShowPw((v) => !v)}>
              <Ionicons
                name={showPw ? 'eye-off-outline' : 'eye-outline'}
                size={20}
                color={Colors.textSecondary}
              />
            </TouchableOpacity>
          </View>

          <Text style={styles.label}>새 비밀번호 확인</Text>
          <TextInput
            style={styles.input}
            placeholder="한 번 더 입력"
            placeholderTextColor={Colors.textPlaceholder}
            value={confirmPw}
            onChangeText={setConfirmPw}
            secureTextEntry={!showPw}
            autoCapitalize="none"
            editable={!loading}
          />

          <TouchableOpacity
            style={[styles.primaryBtn, loading && styles.primaryBtnDisabled]}
            onPress={onSubmit}
            disabled={loading}
          >
            {loading
              ? <ActivityIndicator color={Colors.textPrimary} />
              : <Text style={styles.primaryBtnText}>비밀번호 변경</Text>}
          </TouchableOpacity>

          {!!doneNote && <Text style={[styles.doneText, doneLH]}>{doneNote}</Text>}
          {!!unknownNote && (
            <View style={styles.unknownBox}>
              <Text style={[styles.unknownText, unknownLH]}>{unknownNote}</Text>
            </View>
          )}
          {!!error && <Text style={[styles.errorText, errorLH]}>{error}</Text>}
        </ScrollView>
      </KeyboardAvoidingView>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background, paddingHorizontal: Spacing.lg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: Platform.OS === 'ios' ? 50 : 14,
    paddingBottom: 14,
    paddingHorizontal: Spacing.lg,
    backgroundColor: Colors.background,
  },
  backBtn: { paddingRight: 8 },
  headerTitle: { fontSize: FontSize.lg, color: Colors.textPrimary, fontWeight: FontWeight.bold, flex: 1 },

  label: {
    color: Colors.primary,
    fontSize: FontSize.sm,
    fontWeight: FontWeight.bold,
    marginTop: 16,
    marginBottom: 6,
  },
  input: {
    backgroundColor: Colors.inputBg,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: Colors.textPrimary,
    fontSize: FontSize.md,
  },
  pwRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pwEye: { padding: 8 },

  primaryBtn: {
    marginTop: 24,
    backgroundColor: Colors.primary,
    borderRadius: Radius.sm,
    paddingVertical: 14,
    alignItems: 'center',
  },
  primaryBtnDisabled: { opacity: 0.6 },
  primaryBtnText: { color: Colors.textPrimary, fontSize: FontSize.md, fontWeight: FontWeight.bold },

  /* 줄 높이는 `passwordChangeNoteLineHeight` 한 곳에만 적는다 — 두 곳에 적으면 갈린다. */
  hintText: { marginTop: 14, color: Colors.textSecondary, fontSize: 12 },
  doneText: { marginTop: 16, marginBottom: 24, color: Colors.primary, fontSize: 13 },
  /* 「모른다」는 실패가 아니다 — 빨강이 아니라 따로 둔 상자다(PC 와 같은 갈림). */
  unknownBox: {
    marginTop: 16,
    marginBottom: 24,
    padding: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    backgroundColor: Colors.inputBg,
  },
  /* 줄 높이는 `unknownLH` 로 얹는다(배율을 따라가야 한다 — 위 주석). */
  unknownText: { color: Colors.textPrimary, fontSize: 13 },
  /* 줄 높이는 `errorLH` 로 얹는다(같은 까닭). */
  errorText: { marginTop: 16, marginBottom: 24, color: Colors.error, fontSize: 13 },
});

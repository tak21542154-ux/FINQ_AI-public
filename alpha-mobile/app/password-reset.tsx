// 비밀번호 재설정 화면 — 백엔드 실연동
//   (`POST /api/auth/password/reset-request` → `/reset-confirm`)
//
// ★없던 화면이다 — 지어낸 문제가 아니다(2026-09-25 · 소스로 셌다 · 추측 0건)★
//   `app/login.tsx:477` 의 「비밀번호 찾기」는 **`onPress` 가 없는 `TouchableOpacity`**
//   였다. 눌러도 아무 일이 없는 «죽은 손잡이»다. 그런데 길은 **있었다** ::
//     · 백엔드 `app/api/routes/password_reset.py:186`·`:216`
//     · PC 는 이미 쓴다(`alpha-desktop/.../PasswordResetModal.tsx`)
//     · 폰에서 부르는 자리만 **0곳**이었다.
//   폰만 쓰는 고객은 비밀번호를 잊으면 앱 안에 길이 하나도 없었다.
//
// ★PC 의 두 갈래를 다 옮겼다 — 휴대폰(SMS) 갈래는 2026-09-25 에 이었다★
//   (조각 `ᵈʳᵛ-h⁴ᵐ⁶¹⁽⁷⁾¹` ⟨1⟩)
//   ★왜 필요했나 — 이메일 갈래가 닿지 못하는 고객이 있다★ 무료체험 가입은 이메일이
//   **선택 항목**이라(`TrialSignupPayload.email?`), 이메일 없이 가입한 고객에게는
//   코드를 보낼 곳이 없다. 그 고객은 폰에서 비밀번호를 되찾을 길이 **0곳**이었다.
//   PC 는 그래서 이 갈래를 **기본값**으로 쓴다(`PasswordResetModal:61`) — 폰도 같다.
//   백엔드 `password_reset.py:356`·`:402` · 폰 클라이언트는 이 회차가 이었다.
//
// ★새 어휘를 0줄 지었다★ 문구·판정은 `src/lib/passwordResetForm` 한 벌이고, 그
//   글자는 PC 가 같은 자리에서 이미 보내는 그대로다(시험이 PC 원문을 물고 있다).

import React, { useEffect, useState } from 'react';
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
  Linking,
  Alert,
  useWindowDimensions,
} from 'react-native';
import { router, Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors, FontSize, FontWeight, Spacing, Radius } from '@/constants/colors';
import {
  checkBackendReady,
  requestPasswordReset,
  confirmPasswordReset,
  requestPasswordResetByPhone,
  confirmPasswordResetByPhone,
} from '../src/api/client';
import { backendReadyNote, type BackendReadyVerdict } from '../src/lib/backendReadyNote';
import { findIdGuide } from '../src/lib/findIdGuide';
import { apiErrorText, isNetworkFailMessage, NETWORK_FAIL_TEXT } from '../src/lib/apiErrorText';
import { scaledLineHeight } from '../src/lib/scaledLineHeight';
import { PASSWORD_RESET_NOTE_LINE_HEIGHTS } from '../src/lib/passwordResetNoteLineHeight';
import {
  resetRequestFault,
  resetEmailFieldNotice,
  resetPhoneFieldNotice,
  resetConfirmFault,
  resetCodeFieldNotice,
  smsCodeFieldNotice,
  newPasswordFieldNotice,
  confirmPasswordFieldNotice,
  RESET_CODE_LEN,
  RESET_CODE_TTL_NOTE,
  passwordResetSentNote,
  passwordResetVerdict,
  phoneRequestFault,
  phoneConfirmFault,
  passwordResetSmsSentNote,
  passwordResetSmsVerdict,
  smsResendLabel,
  smsResendReady,
  resetCodeResendLabel,
  resendReady,
  RESET_CODE_RESEND_COOLDOWN_SEC,
  SMS_CODE_LEN,
  SMS_RESEND_COOLDOWN_SEC,
  RESET_SMS_REQUEST_HINT,
  RESET_SMS_CODE_TTL_NOTE,
  RESET_EMAIL_NO_MAIL_NOTE,
  RESET_ID_LABEL,
  RESET_ID_PLACEHOLDER,
} from '../src/lib/passwordResetForm';

type Method = 'phone' | 'email';

export default function PasswordResetScreen() {
  /**
   * ★기본은 휴대폰이다 — PC 와 같다(`PasswordResetModal:61`)★ 이메일은 가입 때
   * **선택 항목**이라 아예 없는 고객이 있고, 그 고객에게 이메일 칸을 먼저 내밀면
   * 되지 않는 길을 먼저 보여 주는 셈이다.
   */
  const [method, setMethod] = useState<Method>('phone');
  const [stage, setStage] = useState<'request' | 'confirm'>('request');
  const [phoneStage, setPhoneStage] = useState<'request' | 'confirm'>('request');
  /** 「아이디를 잊으셨나요?」 안내를 펼쳤는가 (조각 `ᵈʳᵛ-h⁴ᵐ⁶¹⑺³` 의 폰 몫 · `src/lib/findIdGuide`). */
  const [showFindId, setShowFindId] = useState(false);
  const [username, setUsername] = useState('');
  const [phone, setPhone] = useState('');
  const [smsCode, setSmsCode] = useState('');
  /** 재전송까지 남은 초. 백엔드 쿨다운과 같은 수다 — 0 이면 바로 누를 수 있다. */
  const [resendLeft, setResendLeft] = useState(0);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  /**
   * ★큰글씨 고객의 줄간격★ RN 은 `fontSize` 만 시스템 배율로 곱하고 `StyleSheet` 의
   * `lineHeight` 는 안 곱한다 — 그래서 이 화면의 말하는 줄 셋(못 함·보냈다·실패)이
   * 115% 부터 줄끼리 붙었고(밑수 1.4615), 「다음에 무엇을 하면 되는가」 둘
   * (안내 줄·아이디 찾기 상자)이 130% 부터 붙었다(밑수 1.50). 밑수는
   * `src/lib/passwordResetNoteLineHeight` 한 곳에만 적는다.
   */
  const { fontScale } = useWindowDimensions();
  const dbDownLH = {
    lineHeight: scaledLineHeight(PASSWORD_RESET_NOTE_LINE_HEIGHTS.dbDownText, fontScale),
  };
  const noticeLH = {
    lineHeight: scaledLineHeight(PASSWORD_RESET_NOTE_LINE_HEIGHTS.noticeText, fontScale),
  };
  const errorLH = {
    lineHeight: scaledLineHeight(PASSWORD_RESET_NOTE_LINE_HEIGHTS.errorText, fontScale),
  };
  /* 「다음에 무엇을 하면 되는가」 두 자리(밑수 1.50 — 130% 부터 줄상자 1.3 을 밑돈다). */
  const hintLH = {
    lineHeight: scaledLineHeight(PASSWORD_RESET_NOTE_LINE_HEIGHTS.hintText, fontScale),
  };
  const findIdLineLH = {
    lineHeight: scaledLineHeight(PASSWORD_RESET_NOTE_LINE_HEIGHTS.findIdLine, fontScale),
  };

  /**
   * ★서버가 **지금** 이것을 처리할 수 있는가★ 로그인·가입 화면이 이미 쓰는 그
   * 걸음을 여기서도 밟는다 — PC 는 세 자리 전부에 있는데(`Step1Login` ·
   * `TrialSignupModal` · `PasswordResetModal`) 폰은 둘뿐이었다. 운영 DB 가 죽은
   * 회에 이 화면만 아무 말도 안 하면, 고객은 제 이메일을 의심한다.
   */
  const [backendReady, setBackendReady] = useState<BackendReadyVerdict>('unknown');
  useEffect(() => {
    void checkBackendReady().then(setBackendReady);
  }, []);

  /** 던져진 값 → 고객이 읽을 한 줄. 판정을 두 벌로 두지 않는다. */
  const failText = (e: unknown): string => {
    const msg = e instanceof Error ? e.message : String(e ?? '');
    if (msg && isNetworkFailMessage(msg)) return NETWORK_FAIL_TEXT;
    return apiErrorText(e, '요청을 처리하지 못했습니다.');
  };

  /** 재전송 쿨다운 — 1초마다 줄인다. 0 이 되면 멈춘다(타이머를 남기지 않는다). */
  useEffect(() => {
    if (resendLeft <= 0) return;
    const t = setTimeout(() => setResendLeft((v) => (v > 0 ? v - 1 : 0)), 1000);
    return () => clearTimeout(t);
  }, [resendLeft]);

  /**
   * 방식을 바꾸면 **앞 방식의 흔적을 지운다** — 이메일 갈래에서 난 사유가
   * 휴대폰 칸 아래 그대로 서 있으면 그 줄이 거짓이 된다(PC `switchMethod` 와 같다).
   */
  const switchMethod = (m: Method) => {
    if (m === method) return;
    setMethod(m);
    setError('');
    setNotice('');
  };

  // ── 휴대폰 ① 인증번호 요청 (재전송 쿨다운 60초) ──────────────────
  const requestSms = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await requestPasswordResetByPhone(username.trim(), phone.trim());
      // ★존재 여부를 노출하지 않는다★ 백엔드가 일치·불일치·잠금에 같은 답을 주는
      //   그 까닭 그대로다 — 여기서도 가르지 않고 같은 안내로 넘어간다.
      setNotice(passwordResetSmsSentNote(res));
      setPhoneStage('confirm');
      setResendLeft(SMS_RESEND_COOLDOWN_SEC);
    } catch (e) {
      setError(failText(e));
    } finally {
      setLoading(false);
    }
  };

  const onPhoneRequest = async () => {
    const fault = phoneRequestFault(username, phone);
    if (fault) { setError(fault); return; }
    await requestSms();
  };

  const onSmsResend = async () => {
    if (!smsResendReady(resendLeft, loading)) return;
    setSmsCode('');
    await requestSms();
  };

  // ── 휴대폰 ② 인증번호 + 새 비밀번호 확정 ────────────────────────
  const onPhoneConfirm = async () => {
    const fault = phoneConfirmFault(smsCode, newPassword, confirmPw);
    if (fault) { setError(fault); return; }
    setLoading(true);
    setError('');
    try {
      const res = await confirmPasswordResetByPhone(
        username.trim(),
        phone.trim(),
        smsCode.trim(),
        newPassword,
      );
      // ★성공 위장 금지★ 이메일 갈래와 **같은 판정**이다(기본 문장만 이 갈래 것).
      const verdict = passwordResetSmsVerdict(res);
      if (!verdict.done) { setError(verdict.text); return; }
      router.replace('/login');
    } catch (e) {
      setError(failText(e));
    } finally {
      setLoading(false);
    }
  };

  /* ★누르기 전에 말한다★ 비었거나 통과하는 값이면 `null` 이라 0픽셀이다.
     이 줄이 서 있는 동안은 [재설정 코드 받기] 가 잠긴다 — 종전엔 멀쩡히 눌려
     「메일함을 확인해주세요」와 함께 코드 칸으로 넘어갔고, 그 메일은 오지 않았다. */
  const emailNotice = resetEmailFieldNotice(email);

  /* ★기본 탭인 「휴대폰」 번호 칸도 누르기 전에 말한다(종전 0곳)★
     이 화면은 `method='phone'` 으로 열린다 — 비밀번호를 잊은 고객이 가장 먼저 보는
     칸이 그 번호 칸인데, 종전에는 칸 아래가 비어 있고 [인증번호 받기] 가 언제나
     눌렸다. 눌러서 듣는 말은 「가입 시 입력한 번호를 정확히」 였고, 이 탭은
     enumeration 방지 때문에 ⟪맞았는지⟫ 를 영원히 말할 수 없는 탭이다.
     글자는 앞문(`phoneRequestFault`)과 ★같은 하나★ 다. */
  const phoneNotice = resetPhoneFieldNotice(phone);

  /**
   * 이메일② 코드 칸 아래 한 줄 — ★누르기 전에★ 말한다(종전 0곳 · 조각 `ᵈʳᵛ-ᵖʷʳᶜᵈʳᵘˡᵉ` ㊁).
   * 형제 「휴대폰」 갈래가 `SMS_CODE_LEN` 으로 세는 그 자리를 이 갈래만 0번 셌고,
   * 그 회마다 ★고객의 남은 기회 다섯 중 하나가 깎였다★(`reset_attempts`).
   */
  const codeNotice = resetCodeFieldNotice(code);

  /**
   * 휴대폰② 인증번호 칸 아래 한 줄 — ★누르기 전에★ 말한다(종전 0곳 · 조각 `ᵈʳᵛ-ᵖʷʳˢᵐˢᶜᵈ` ㊁).
   * ★이것이 이 화면이 ‹기본›(`method='phone'`) 으로 여는 탭이다★ 종전에는 칸 아래가
   * 0픽셀이고 [비밀번호 재설정] 이 `disabled={loading}` 하나로 언제나 눌렸다 —
   * 바로 아래 이메일② 는 `codeNotice` 로 ★이미 잠기고 있었다★. 다섯 자만 치고
   * 누른 회에 깎이던 `phone_reset_attempts` 한 번이 사라진다.
   * 글자는 앞문(`phoneConfirmFault`)과 ★같은 하나★ 다.
   */
  const smsNotice = smsCodeFieldNotice(smsCode);

  /**
   * 새 비밀번호 두 칸 아래 한 줄 — ★누르기 전에★ 말한다(종전 0곳 · 조각
   * `ᵈʳᵛ-ᵖʷʳᶜᵈʳᵘˡᵉ` ㊂-ⁿᵉʷ). 두 칸 다 가려져 있어(`secureTextEntry`) 평문 토글을
   * 끈 채 치는 고객은 ●●●●●● 둘을 눈으로 견줄 길이 0곳이다.
   * 글자는 앞문(`newPasswordFault`)과 ★같은 하나★ 다 — 누른 뒤 듣던 말과 0글자 다름.
   */
  const newPwNotice = newPasswordFieldNotice(newPassword);
  const confirmPwNotice = confirmPasswordFieldNotice(newPassword, confirmPw);

  /**
   * ── 이메일 ① 재설정 코드 발급 — ★첫 요청과 재전송이 같은 길을 탄다★ ──
   * 발급 자리를 두 벌로 두면 안내 문장·enumeration 규약·쿨다운 중 한쪽만 고쳐지는
   * 날이 온다(휴대폰 갈래 `requestSms` 와 같은 꼴이다).
   */
  const requestEmailCode = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await requestPasswordReset(email.trim());
      // ★존재 여부를 노출하지 않는다★ 성공/실패를 가르지 않고 같은 안내로 넘어간다.
      setNotice(passwordResetSentNote(res));
      setStage('confirm');
      setResendLeft(RESET_CODE_RESEND_COOLDOWN_SEC);
    } catch (e) {
      setError(failText(e));
    } finally {
      setLoading(false);
    }
  };

  const onRequest = async () => {
    const fault = resetRequestFault(email);
    if (fault) { setError(fault); return; }
    await requestEmailCode();
  };

  /**
   * ★이메일② 제자리 재전송 — 종전 0개★ (조각 `ᵈʳᵛ-ᵖʷʳᶜᵈʳˢⁿᵈ` ㊁ · 폰 몫)
   * 코드가 15분을 넘겨 죽었거나 다섯 번 틀려 429 로 막힌 고객이 ★그 자리에서★ 푸는
   * 유일한 길이다(서버가 발급 때 `reset_attempts` 를 0 으로 되돌린다 · `:246`).
   * ★죽은 코드를 손에 남기지 않는다★ — 형제 `onSmsResend` 의 `setSmsCode('')` 와 같다.
   */
  const onEmailResend = async () => {
    if (!resendReady(resendLeft, loading)) return;
    setCode('');
    await requestEmailCode();
  };

  const onConfirm = async () => {
    const fault = resetConfirmFault(code, newPassword, confirmPw);
    if (fault) { setError(fault); return; }
    setLoading(true);
    setError('');
    try {
      const res = await confirmPasswordReset(email.trim(), code.trim(), newPassword);
      // ★성공 위장 금지★ 예외가 안 났다고 성공으로 읽지 않는다(판정 한 벌).
      const verdict = passwordResetVerdict(res);
      if (!verdict.done) { setError(verdict.text); return; }
      router.replace('/login');
    } catch (e) {
      setError(failText(e));
    } finally {
      setLoading(false);
    }
  };

  /**
   * 새 비밀번호 두 칸 — ★휴대폰·이메일 두 갈래가 **같은 칸**을 쓴다★
   * PC 도 이 둘을 `newPasswordFields` 한 벌로 두고 두 폼에 끼운다(`:282`).
   * 두 벌로 두면 한쪽만 고쳐지는 날이 온다(자릿수·확인칸 규칙은 판정 한 벌이다).
   */
  const newPasswordFields = (
    <>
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
        />
        <TouchableOpacity style={styles.pwEye} onPress={() => setShowPw((v) => !v)}>
          <Ionicons
            name={showPw ? 'eye-off-outline' : 'eye-outline'}
            size={20}
            color={Colors.textSecondary}
          />
        </TouchableOpacity>
      </View>
      {/* 색·여백은 형제 칸 셋이 이미 쓰는 그 한 벌(`emailNoticeText`) 그대로다 — 새 색 0개. */}
      {newPwNotice ? <Text style={styles.emailNoticeText}>{newPwNotice}</Text> : null}

      <Text style={styles.label}>새 비밀번호 확인</Text>
      <TextInput
        style={styles.input}
        placeholder="한 번 더 입력"
        placeholderTextColor={Colors.textPlaceholder}
        value={confirmPw}
        onChangeText={setConfirmPw}
        secureTextEntry={!showPw}
        autoCapitalize="none"
      />
      {confirmPwNotice ? <Text style={styles.emailNoticeText}>{confirmPwNotice}</Text> : null}
    </>
  );

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <KeyboardAvoidingView
        style={{ flex: 1, backgroundColor: Colors.background }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.header}>
          <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
            <Ionicons name="chevron-back" size={24} color={Colors.textPrimary} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>비밀번호 재설정</Text>
        </View>

        <ScrollView style={styles.container} keyboardShouldPersistTaps="handled">
          {/* ★서버에는 닿았는데 서버가 제 DB 를 못 쓰는 회★ 닿지도 못한 회는 여기 안
              온다 — 그 회의 판정은 `unknown` 이라 아무것도 안 그리고, 누른 뒤 종전
              그대로 `NETWORK_FAIL_TEXT` 가 말한다. 로그인·가입 화면의 같은 줄과
              **본문이 한 글자도 같다**(`src/lib/backendReadyNote`). */}
          {backendReadyNote(backendReady) && (
            <View style={styles.dbDownBox}>
              <Text style={[styles.dbDownText, dbDownLH]}>
                🔴 지금은 비밀번호를 재설정할 수 없습니다 — {backendReadyNote(backendReady)}
              </Text>
            </View>
          )}

          {/* 방식 탭 — 휴대폰(기본) / 이메일. PC 와 같은 두 갈래·같은 이름이다. */}
          <View style={styles.tabRow}>
            <TouchableOpacity
              style={[styles.tab, method === 'phone' && styles.tabOn]}
              onPress={() => switchMethod('phone')}
            >
              <Text style={[styles.tabText, method === 'phone' && styles.tabTextOn]}>
                📱 휴대폰 본인확인
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.tab, method === 'email' && styles.tabOn]}
              onPress={() => switchMethod('email')}
            >
              <Text style={[styles.tabText, method === 'email' && styles.tabTextOn]}>
                ✉ 이메일 코드
              </Text>
            </TouchableOpacity>
          </View>

          {/* ★아이디를 잊은 고객은 이 화면에서 멈췄다(2026-09-25, 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹⑺³` 의 폰 몫)★
              로그인 화면에는 「아이디 찾기」가 이어져 있지만(`app/login.tsx:511` ·
              `5be097e75`), 그 안내를 **읽지 않고 곧장 이 화면을 연 고객**은 대뜸
              「아이디」 칸(휴대폰 탭 기본 · `:305`)이나 이메일 칸을 마주한다 —
              무료체험 가입은 이메일이 «선택» 이라 이메일 탭도 길이 아니다. 그때
              화면이 한 글자도 안 말했고, 안내를 보려면 **이 화면을 나가 로그인
              화면으로 되돌아가야** 했다. PC 가 같은 날 같은 모양으로 먼저 고쳤다
              (`21f991472`).
              ★문구를 새로 짓지 않는다★ 로그인 화면과 **같은 한 벌**(`src/lib/findIdGuide`)을
              부르기만 한다. 가리키는 손잡이만 이 자리 기준으로 갈린다(`'passwordReset'`) —
              여기서 「비밀번호 찾기」를 이용하라고 적으면 지금 보고 있는 이 화면을 가리킨다.
              ★확인 단계에서는 안 그린다★ 인증번호·코드를 이미 받은 회는 아이디를 아는 회다. */}
          {(method === 'phone' ? phoneStage === 'request' : stage === 'request') && (
            <View>
              <TouchableOpacity
                style={styles.findIdBtn}
                onPress={() => setShowFindId((v) => !v)}
              >
                <Text style={styles.findIdBtnText}>아이디를 잊으셨나요?</Text>
              </TouchableOpacity>
              {showFindId && (() => {
                const guide = findIdGuide('passwordReset');
                return (
                  <View style={styles.findIdBox}>
                    <Text style={styles.findIdTitle}>{guide.title}</Text>
                    {guide.lines.map((line) => (
                      <Text key={line} style={[styles.findIdLine, findIdLineLH]}>{line}</Text>
                    ))}
                    <TouchableOpacity
                      style={styles.findIdCta}
                      onPress={() => {
                        // 못 열린 회에 «열렸다» 고 두지 않는다 — 주소를 그대로 보여 준다
                        // (로그인 화면의 `handleFindId` 와 같은 처리다).
                        void Linking.openURL(guide.cta.url).catch(() =>
                          Alert.alert(
                            guide.cta.label,
                            `브라우저에서 ${guide.cta.url} 를 열어주세요.`,
                          ),
                        );
                      }}
                    >
                      <Text style={styles.findIdCtaText}>{guide.cta.label}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => void Linking.openURL(guide.telHref)}>
                      <Text style={styles.findIdPhone}>{guide.phoneText}</Text>
                    </TouchableOpacity>
                  </View>
                );
              })()}
            </View>
          )}

          {method === 'phone' ? (
            phoneStage === 'request' ? (
              <>
                <Text style={styles.label}>{RESET_ID_LABEL}</Text>
                <TextInput
                  style={styles.input}
                  placeholder={RESET_ID_PLACEHOLDER}
                  placeholderTextColor={Colors.textPlaceholder}
                  value={username}
                  onChangeText={setUsername}
                  autoCapitalize="none"
                  autoCorrect={false}
                />

                <Text style={styles.label}>휴대폰 번호</Text>
                <TextInput
                  style={styles.input}
                  placeholder="가입 시 입력한 번호 (010-0000-0000)"
                  placeholderTextColor={Colors.textPlaceholder}
                  value={phone}
                  onChangeText={(v) => setPhone(v.replace(/[^0-9-]/g, ''))}
                  keyboardType="phone-pad"
                  autoCorrect={false}
                />
                {phoneNotice ? <Text style={styles.emailNoticeText}>{phoneNotice}</Text> : null}

                <TouchableOpacity
                  style={[styles.primaryBtn, (loading || !!phoneNotice) && styles.primaryBtnDisabled]}
                  onPress={onPhoneRequest}
                  disabled={loading || !!phoneNotice}
                >
                  {loading
                    ? <ActivityIndicator color={Colors.textPrimary} />
                    : <Text style={styles.primaryBtnText}>인증번호 받기</Text>}
                </TouchableOpacity>

                <Text style={[styles.hintText, hintLH]}>{RESET_SMS_REQUEST_HINT}</Text>
              </>
            ) : (
              <>
                {!!notice && <Text style={[styles.noticeText, noticeLH]}>{notice}</Text>}

                <Text style={styles.label}>인증번호 ({SMS_CODE_LEN}자리)</Text>
                <TextInput
                  style={styles.input}
                  placeholder={`SMS로 받은 인증번호 ${SMS_CODE_LEN}자리`}
                  placeholderTextColor={Colors.textPlaceholder}
                  value={smsCode}
                  onChangeText={(v) => setSmsCode(v.replace(/[^0-9]/g, ''))}
                  keyboardType="number-pad"
                  maxLength={SMS_CODE_LEN}
                  autoCorrect={false}
                />
                {/* ★누르기 전에 말해 주는 자리 — 종전 0곳★ 자리는 ⟪인증번호 칸 ↔ 새 비밀번호
                    칸⟫ 사이고, 색·여백은 형제 이메일② 줄이 쓰는 그 한 벌(`emailNoticeText`)
                    그대로다 — 새 색 0개. 종전에 이 말을 듣는 자리는 ★두 칸보다 아래에 서는
                    상자★ 하나였다(`noticeText`). */}
                {smsNotice ? <Text style={styles.emailNoticeText}>{smsNotice}</Text> : null}

                {newPasswordFields}

                <TouchableOpacity
                  style={[styles.primaryBtn, (loading || !!smsNotice) && styles.primaryBtnDisabled]}
                  onPress={onPhoneConfirm}
                  disabled={loading || !!smsNotice}
                >
                  {loading
                    ? <ActivityIndicator color={Colors.textPrimary} />
                    : <Text style={styles.primaryBtnText}>비밀번호 재설정</Text>}
                </TouchableOpacity>

                {/* 재전송 — 쿨다운 동안에는 **남은 초를 보이게** 적는다(SMS 과금 폭탄 방지). */}
                <TouchableOpacity
                  style={styles.subBtn}
                  onPress={onSmsResend}
                  disabled={!smsResendReady(resendLeft, loading)}
                >
                  <Text
                    style={[
                      styles.subBtnText,
                      !smsResendReady(resendLeft, loading) && styles.subBtnTextOff,
                    ]}
                  >
                    {smsResendLabel(resendLeft)}
                  </Text>
                </TouchableOpacity>

                <Text style={[styles.hintText, hintLH]}>{RESET_SMS_CODE_TTL_NOTE}</Text>

                {/* 아이디·번호를 잘못 적었으면 되돌아갈 자리가 있어야 한다(PC `:499`). */}
                <TouchableOpacity
                  style={styles.subBtn}
                  onPress={() => {
                    setPhoneStage('request');
                    setSmsCode('');
                    setError('');
                    setNotice('');
                  }}
                >
                  <Text style={styles.subBtnText}>아이디·휴대폰 번호를 다시 입력할게요</Text>
                </TouchableOpacity>
              </>
            )
          ) : stage === 'request' ? (
            <>
              {/* ★되는 길을 말한다★ 이메일 없이 가입한 고객은 이 갈래로 코드를 못 받는다. */}
              <Text style={[styles.hintText, hintLH]}>{RESET_EMAIL_NO_MAIL_NOTE}</Text>

              <Text style={styles.label}>가입할 때 등록한 이메일</Text>
              <TextInput
                style={styles.input}
                placeholder="you@example.com"
                placeholderTextColor={Colors.textPlaceholder}
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
              />
              {emailNotice ? <Text style={styles.emailNoticeText}>{emailNotice}</Text> : null}
              <TouchableOpacity
                style={[styles.primaryBtn, (loading || !!emailNotice) && styles.primaryBtnDisabled]}
                onPress={onRequest}
                disabled={loading || !!emailNotice}
              >
                {loading
                  ? <ActivityIndicator color={Colors.textPrimary} />
                  : <Text style={styles.primaryBtnText}>재설정 코드 받기</Text>}
              </TouchableOpacity>
            </>
          ) : (
            <>
              {!!notice && <Text style={[styles.noticeText, noticeLH]}>{notice}</Text>}

              {/* ★라벨도 형제 탭처럼 자릿수를 적는다★ 종전엔 「이메일로 받은 코드」
                  하나여서 몇 자를 기다리는지 알 길이 0곳이었다(휴대폰② 는 「인증번호 (6자리)」). */}
              <Text style={styles.label}>이메일로 받은 코드 ({RESET_CODE_LEN}자리)</Text>
              <TextInput
                style={styles.input}
                placeholder={`이메일로 받은 코드 ${RESET_CODE_LEN}자리`}
                placeholderTextColor={Colors.textPlaceholder}
                value={code}
                /* ★숫자만 남긴다 — 휴대폰② 와 같은 손질★ 메일에서 「코드: 123456」 을
                   긁어 붙인 회에 종전엔 그 값이 그대로 나가 기회 하나를 깎았다. */
                onChangeText={(v) => setCode(v.replace(/[^0-9]/g, ''))}
                keyboardType="number-pad"
                maxLength={RESET_CODE_LEN}
                autoCapitalize="none"
                autoCorrect={false}
              />
              {/* ★누르기 전에 말해 주는 자리 — 종전 0곳★ 색·여백은 이메일·번호 줄이
                  쓰는 그 한 벌(`emailNoticeText`) 그대로다 — 새 색 0개. */}
              {codeNotice ? <Text style={styles.emailNoticeText}>{codeNotice}</Text> : null}

              {newPasswordFields}

              <TouchableOpacity
                style={[styles.primaryBtn, (loading || !!codeNotice) && styles.primaryBtnDisabled]}
                onPress={onConfirm}
                disabled={loading || !!codeNotice}
              >
                {loading
                  ? <ActivityIndicator color={Colors.textPrimary} />
                  : <Text style={styles.primaryBtnText}>비밀번호 재설정</Text>}
              </TouchableOpacity>

              {/* ★제자리 재전송 — 종전 0개★ 자리·모양·쿨다운 전부 형제 휴대폰② 와
                  같은 하나다(제출 → 재전송 → 수명 줄 순서까지). 밑줄의 「5회 실패 시
                  코드를 다시 요청해야 합니다」 가 가리키는 손잡이가 바로 이것이다. */}
              <TouchableOpacity
                style={styles.subBtn}
                onPress={onEmailResend}
                disabled={!resendReady(resendLeft, loading)}
              >
                <Text
                  style={[
                    styles.subBtnText,
                    !resendReady(resendLeft, loading) && styles.subBtnTextOff,
                  ]}
                >
                  {resetCodeResendLabel(resendLeft)}
                </Text>
              </TouchableOpacity>

              {/* ★수명과 남은 기회를 적는 줄 — 종전 0곳★ 형제 휴대폰② 는 이미 적는다
                  (`RESET_SMS_CODE_TTL_NOTE`). 「잠깁니다」 는 적지 않는다 — 이메일
                  갈래에 시계 잠금이 없다(§178). */}
              <Text style={[styles.hintText, hintLH]}>{RESET_CODE_TTL_NOTE}</Text>

              {/* ★이메일을 다시 적을 자리 — 종전 0개★ 이 단계에는 주소를 고칠 자리가
                  없어서, 주소를 잘못 적은 고객은 헤더 뒤로가기로 화면을 벗어나야 했고
                  그러면 친 값이 전부 날아갔다. PC 는 같은 자리에 이 손잡이를 갖고 있고
                  (`PasswordResetModal.tsx` 「이메일을 다시 입력할게요」) 형제 휴대폰② 도 갖는다 —
                  이메일② 하나만 0개여서 그것을 끼운다(새 어휘 0단어 · 새 스타일 0개).
                  친 이메일 값은 남긴다 — 고치러 오는 자리다. 돌아가면 `findIdGuide` 줄도
                  다시 선다(요청 단계에서만 그리는 줄이다). 되돌리는 값은 형제 휴대폰② 와
                  같은 한 벌이다 — 이 화면은 확정 단계에서만 `notice` 를 그리므로 죽은 안내를
                  손에 들려 돌려보내지 않는다. */}
              <TouchableOpacity
                style={styles.subBtn}
                onPress={() => {
                  setStage('request');
                  setCode('');
                  setError('');
                  setNotice('');
                }}
              >
                <Text style={styles.subBtnText}>이메일을 다시 입력할게요</Text>
              </TouchableOpacity>
            </>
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

  /* 로그인·가입 화면의 같은 줄과 모양을 한 벌로 둔다. */
  dbDownBox: {
    backgroundColor: Colors.errorBg,
    borderColor: Colors.errorBorder,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginTop: 14,
    marginBottom: 4,
  },
  /* ★줄 높이는 여기 없다★ 배율을 따라가야 해서 화면이 `dbDownLH` 로 얹는다
     (`src/lib/passwordResetNoteLineHeight`). */
  dbDownText: { color: Colors.textPrimary, fontSize: 13 },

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

  /* 방식 탭 — 로그인 화면의 손잡이들과 같은 모양을 쓴다. */
  tabRow: { flexDirection: 'row', gap: 8, marginTop: 18 },
  tab: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.inputBg,
    alignItems: 'center',
  },
  tabOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  tabText: { color: Colors.textSecondary, fontSize: FontSize.sm, fontWeight: FontWeight.bold },
  tabTextOn: { color: Colors.textPrimary },

  /* 「아이디를 잊으셨나요?」 — 접혀 있는 안내(`src/lib/findIdGuide`). */
  findIdBtn: { marginTop: 12, alignSelf: 'flex-start', paddingVertical: 4 },
  findIdBtnText: { color: Colors.textSecondary, fontSize: 12, textDecorationLine: 'underline' },
  findIdBox: {
    marginTop: 8,
    padding: 12,
    gap: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    backgroundColor: Colors.inputBg,
  },
  findIdTitle: { color: Colors.textPrimary, fontSize: 13, fontWeight: FontWeight.bold },
  /* 줄 높이는 `findIdLineLH` 로 얹는다(위 `dbDownText` 와 같은 까닭). */
  findIdLine: { color: Colors.textSecondary, fontSize: 12 },
  findIdCta: {
    marginTop: 2,
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.primary,
  },
  findIdCtaText: { color: Colors.primary, fontSize: 12, fontWeight: FontWeight.bold },
  findIdPhone: { color: Colors.textSecondary, fontSize: 12, textDecorationLine: 'underline' },

  subBtn: { marginTop: 14, alignItems: 'center', paddingVertical: 6 },
  subBtnText: { color: Colors.textSecondary, fontSize: 13 },
  subBtnTextOff: { opacity: 0.5 },

  /* 줄 높이는 `hintLH` 로 얹는다(위 `dbDownText` 와 같은 까닭). */
  hintText: { marginTop: 14, color: Colors.textSecondary, fontSize: 12 },

  /* 이메일 칸·휴대폰 번호 칸 아래 한 줄 — ★`lineHeight` 를 **적지 않는다**★
     RN 은 `fontSize` 만 시스템 글씨 배율로 곱하고 `StyleSheet` 의 `lineHeight` 는
     안 곱한다(`src/lib/scaledLineHeight` 머리주석 — 이 화면의 말하는 줄 셋이 그래서
     `PASSWORD_RESET_NOTE_LINE_HEIGHTS` 한 벌을 따로 둔다). 여기서는 값을 안 두어
     글꼴의 자연 줄상자를 쓰게 한다 — 큰글씨 고객에게 배율만큼 같이 커지므로 그
     결함이 **생기지 않는다**. 가입 화면 `signup.tsx:emailNoticeText` 와 같은 모양이고,
     그 화면도 번호 칸 아래 줄을 이 한 벌로 그린다(`signup.tsx:phoneNotice`) — 새 색 0개. */
  emailNoticeText: { marginTop: 6, color: Colors.error, fontSize: 12 },
  /* 줄 높이는 `noticeLH`·`errorLH` 로 얹는다(위 `dbDownText` 와 같은 까닭). */
  noticeText: { marginTop: 16, color: Colors.textSecondary, fontSize: 13 },
  errorText: { marginTop: 16, marginBottom: 24, color: Colors.error, fontSize: 13 },
});

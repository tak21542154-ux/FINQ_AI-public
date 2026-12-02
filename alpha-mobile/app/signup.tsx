// 회원가입 화면 — 백엔드 실연동 (/api/auth/trial-signup, 데스크톱 가입과 동일 흐름)
//   로그인 화면 옆 "회원가입" 링크에서 진입
//   이름 / 아이디 / 이메일(선택) / 휴대폰 / 비밀번호 / 비밀번호 확인 / 약관 동의
//   성공 시 7일 무료체험 라이선스와 함께 즉시 로그인된다.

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
  Alert,
  ActivityIndicator,
  Linking,
  useWindowDimensions,
} from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors, FontSize, FontWeight, Spacing, Radius } from '@/constants/colors';
import api, { checkBackendReady } from '../src/api/client';
import auth from '../src/store/auth';
import { signupFailureView, signupSuccessView } from '../src/lib/signupResultNotice';
import { NETWORK_FAIL_TEXT } from '../src/lib/apiErrorText';
import { backendReadyNote, type BackendReadyVerdict } from '../src/lib/backendReadyNote';
import { authFlowHref, loginReturnHref } from '../src/lib/loginRedirect';
import { scaledLineHeight } from '../src/lib/scaledLineHeight';
import {
  phoneVerifyRowLayout,
  PHONE_VERIFY_ROW_METRICS,
} from '../src/lib/phoneVerifyRowLayout';
// ★큰글씨 고객의 줄 높이★ 면책 문장은 fs `FontSize.xs`(11) / lh 16 이라 115% 에서
// 이미 한글 줄상자(1.3)를 밑돌아 줄끼리 붙었다. 폭 290(★형제 아이콘이 폭을
// 가져간다 — advance 를 글꼴에서 쟀다★)·100% 에서 이미 네 줄이라는 실측과
// «안 읽히면 자문·일임이 아님을 모른 채 가입한다» 는
// `src/lib/signupDisclaimerLineHeight` 머리주석에 있다.
import { SIGNUP_DISCLAIMER_LINE_HEIGHTS } from '../src/lib/signupDisclaimerLineHeight';
// 휴대폰 본인인증 — SMS 키가 켜진 배포에서 가입을 막던 403(`auth.py:147`)을 지나는
// 유일한 길이다. PC 가입 창은 이미 이 둘을 부르는데 폰에는 0곳이었다.
import {
  phoneVerifyView,
  isPhoneVerifyRequiredFailure,
  PHONE_VERIFY_CONFIRM_LABEL,
  PHONE_VERIFY_REQUIRED_ACTION_TEXT,
  type PhoneVerifyStage,
} from '../src/lib/phoneVerifyView';
// ★누른 그 자리에서 다시 눌리지 않게★ 서버는 60초 쿨다운과 ⟪하루 5통⟫ 상한을 둘 다
//   갖고 남은 초를 `resend_after` 로 내려주는데, 폰에 그 칸을 읽는 자리가 0곳이었다 —
//   다섯이 차면 그 고객은 ★그날 가입을 못 한다★(`src/lib/signupPhoneResend` 에 소스로 셌다).
import {
  signupResendCooldownSec,
  signupResendReady,
} from '../src/lib/signupPhoneResend';
// ★누르기 전에 말한다 — 번호 칸에도★ 종전 앞문은 「숫자가 한 글자라도 있으면 통과」라
//   `010` 세 글자가 그대로 계정의 연락처로 박혔고, 그 계정은 SMS 로 비밀번호를
//   되찾을 수 없다(`src/lib/signupPhoneRule` 머리주석에 소스로 셌다).
import {
  SIGNUP_PHONE_BLANK_NOTICE,
  signupPhoneFieldNotice,
  signupPhoneFault,
} from '../src/lib/signupPhoneRule';
// ★누르기 전에 말한다 — 인증번호 칸에도★ 종전 [확인] 은 「한 글자라도 있으면」
//   풀려서 `12345` 가 서버로 나갔고, 그 호출은 ★비교하기 전에★ 시도 횟수를 깎는다
//   (다섯이 차면 그 인증번호가 죽고, 재발송에도 하루 5회 상한이 걸려 있다) —
//   소스는 `src/lib/signupVerifyCodeRule` 머리주석에 셌다.
import {
  signupVerifyCodeDigits,
  signupVerifyCodeFieldNotice,
  signupVerifyConfirmEnabled,
} from '../src/lib/signupVerifyCodeRule';
import { apiErrorText } from '../src/lib/apiErrorText';
// ★누르기 전에 말한다 — 비밀번호 두 칸에도★ 종전엔 이 화면에서 「누르기 전에
//   말해 주는 자리」가 이메일·휴대폰 둘뿐이었고 비밀번호·확인 두 칸은 **0곳**이었다.
//   두 칸 다 `secureTextEntry` 이고 평문 토글이 없어 **확인 칸의 오타는 보이지 않는다** —
//   고객은 약관까지 다 채우고 [가입하기] 를 누른 뒤에야 불일치를 들었다
//   (`src/lib/signupPasswordRule` 머리주석에 소스로 셌다). 자릿수·문장은 종전 그대로다.
import {
  SIGNUP_PASSWORD_PLACEHOLDER,
  signupPasswordConfirmFault,
  signupPasswordConfirmFieldNotice,
  signupPasswordFault,
  signupPasswordFieldNotice,
} from '../src/lib/signupPasswordRule';
// ★이메일은 «누르기 전에» 말한다 — 서버와 같은 규칙 한 벌★ 종전 검사는
//   「@ 가 들어 있는가」 한 줄이라 서버(`lead_spam_guard.EMAIL_RE`)보다 **느슨했다** —
//   `hong@gmail`·`hong@`·101자가 화면은 통과하고 서버는 422 였다. 고객은 휴대폰
//   인증번호까지 쓴 뒤에야 실패를 봤다(`src/lib/emailRule` 머리주석).
import { emailOk, emailFieldNotice } from '../src/lib/emailRule';
// ★큰글씨 고객의 줄 높이 — 사본이 둘인 자리★ DB 가 죽은 회의 「지금은 가입할 수
// 없습니다 — …」 상자는 fs 13 / lh 19(밑수 1.4615)라 115% 에서 이미 한글 줄상자(1.3)를
// 밑돈다. 폭 310(형제 아이콘 0개)·100% 세 줄 → 145% 다섯 줄이라는 실측과
// «안 읽히면 고객이 제 설정을 의심한다» 는
// `src/lib/backendReadyNoteLineHeight` 머리주석에 있다.
// ★`app/login.tsx` 가 **같은 한 벌**을 본다 — 한쪽만 고치면 두 화면이 갈린다.★
import { BACKEND_READY_NOTE_LINE_HEIGHTS } from '../src/lib/backendReadyNoteLineHeight';

// 약관 원문 (홈페이지 게시본 — 스토어 제출 키트와 동일 URL)
const TOS_URL = 'https://alphakai.cafe24.com/bbs/content.php?co_id=provision';
const PRIVACY_URL = 'https://alphakai.cafe24.com/bbs/content.php?co_id=privacy';

export default function SignupScreen() {
  // ★로그인 화면에서 들고 온 «돌아갈 곳»★ 크래시 → 고객 게시판 → [로그인하고
  //   돌아오기] → 「계정이 없네」 → [회원가입] 으로 온 고객의 목적지다. 실려 온
  //   글자를 그대로 쓰지 않는다 — `loginReturnHref`/`authFlowHref` 가 미리 적어 둔
  //   목록과 대조하고, 목록 밖이면 종전 그대로 첫 화면이다(조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹).
  const params = useLocalSearchParams<{ next?: string; write?: string }>();
  // 큰글씨 고객의 면책 문장 줄 높이를 배율만큼 같이 키운다
  //   (`src/lib/signupDisclaimerLineHeight`).
  const { width, fontScale } = useWindowDimensions();
  const disclaimerLH = {
    lineHeight: scaledLineHeight(SIGNUP_DISCLAIMER_LINE_HEIGHTS.disclaimerText, fontScale),
  };
  // DB 가 죽은 회의 안내 상자도 같이 키운다 — 로그인 화면과 **같은 한 벌**이다
  //   (`src/lib/backendReadyNoteLineHeight`).
  const dbDownLH = {
    lineHeight: scaledLineHeight(BACKEND_READY_NOTE_LINE_HEIGHTS.dbDownText, fontScale),
  };
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [pw, setPw] = useState('');
  const [pwConfirm, setPwConfirm] = useState('');
  const [agreeAll, setAgreeAll] = useState(false);
  const [agreeTos, setAgreeTos] = useState(false);
  const [agreePrivacy, setAgreePrivacy] = useState(false);
  const [agreeMarketing, setAgreeMarketing] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  /**
   * 휴대폰 본인인증 (2026-10-01, 조각 `ᵈʳᵛ-ᵖʰᵛᵒᵈᵈ`) — 왜 여기 생겼는지는
   * `src/lib/phoneVerifyView.ts` 머리주석에 소스로 센 채로 적혀 있다.
   * ★요약★ SMS 키가 설정된 배포에서 `auth.py:147` 이 가입을 403 으로 막고, 그 문을
   * 지나는 길은 `phone-verify/request`→`/confirm` 뿐인데 **폰에는 그 호출이 0곳**
   * 이었다 — PC 는 이미 부르고 있었다.
   */
  const [verifyStage, setVerifyStage] = useState<PhoneVerifyStage>('idle');
  const [code, setCode] = useState('');
  const [otpBusy, setOtpBusy] = useState(false);
  /** 발송·확인 실패 사유. 서버가 준 말을 그대로 싣는다(§178). */
  const [verifyErr, setVerifyErr] = useState('');
  /**
   * [재발송] 이 다시 열리기까지 남은 초. ★우리가 정한 수가 아니다★ — 서버가
   * `resend_after` 로 말해 준 그 수다(`signupResendCooldownSec`). 0 이면 바로 눌린다.
   * 「비밀번호 재설정」 화면이 쓰는 `resendLeft` 와 ★같은 꼴★ 이다.
   */
  const [resendLeft, setResendLeft] = useState(0);
  const verify = phoneVerifyView(verifyStage, phone, otpBusy, resendLeft);

  // 큰글씨에서 [인증번호 받기] 가 입력칸을 제 내용보다 좁게 깎는 회에만 버튼을
  //   아랫줄 전폭으로 내린다(`src/lib/phoneVerifyRowLayout` · 쟀다).
  // ★쿨다운 글자가 설 수 있는 구간은 ⟪보낸 뒤⟫ 다★ 그 글자는 이 버튼에 설 수 있는
  //   가장 넓은 라벨이고(버튼 폭 104.2 → 147.2 @100% · 쟀다), 종전 폭으로 재면 못
  //   버티는 자리를 「버틴다」 고 잘못 센다 — 그 회에 고객이 제가 적은 번호를 못 본다.
  //   ★구간으로 가른다 — 남은 초로 가르지 않는다★ 1초마다 row↔stack 이 오가면
  //   고객이 적는 동안 칸이 들썩인다. `sent` 에 들어갈 때 한 번 정해지고 번호를
  //   고쳐 `idle` 로 돌아갈 때 한 번 풀린다.
  const verifyStacked =
    phoneVerifyRowLayout(
      width,
      fontScale,
      verifyStage === 'sent'
        ? PHONE_VERIFY_ROW_METRICS.resendCountdownLabelWidth
        : PHONE_VERIFY_ROW_METRICS.buttonLabelWidth,
    ) === 'stack';
  const verifyRowStyle = verifyStacked ? styles.verifyRowStacked : styles.verifyRow;
  const verifyBtnStyle = verifyStacked ? styles.verifyBtnStacked : styles.verifyBtn;
  const verifyInputStyle = verifyStacked ? styles.verifyInputStacked : styles.verifyInput;

  /** 쿨다운 — 1초마다 줄인다. 0 이 되면 멈춘다(타이머를 남기지 않는다). */
  useEffect(() => {
    if (resendLeft <= 0) return;
    const t = setTimeout(() => setResendLeft((v) => (v > 0 ? v - 1 : 0)), 1000);
    return () => clearTimeout(t);
  }, [resendLeft]);

  /**
   * ★번호를 고치면 인증은 처음으로 돌아간다★ 인증은 **번호에** 붙은 것이라
   * (`_is_phone_verified(db, phone_norm)`), 011 로 인증해 놓고 010 으로 바꿔 보내면
   * 서버는 여전히 403 을 낸다. 화면만 「인증완료」로 남으면 고객은 왜 막혔는지를
   * 알 수 없다 — 그래서 번호가 바뀐 순간 그 표시를 거둔다.
   */
  const onChangePhone = (next: string) => {
    setPhone(next);
    if (next.replace(/\D/g, '') !== phone.replace(/\D/g, '')) {
      setVerifyStage('idle');
      setCode('');
      setVerifyErr('');
      // ★서버의 60초는 ⟪그 번호⟫ 에 걸린 것이다★ `auth.py:749` 가 `phone` 으로
      //   찾는다 — 다른 번호를 적은 고객을 앞 번호의 쿨다운으로 잡아 두면 거짓이다.
      setResendLeft(0);
    }
  };

  const onRequestCode = async () => {
    // ★손잡이와 `disabled` 가 같은 답을 본다★ 잠긴 단추를 접근성 도구로 눌러도
    //   여기서 막혀 ⟪한 통도 안 나간다⟫. 쿨다운이 걸린 것은 [재발송] 구간뿐이다.
    if (verifyStage === 'sent' && !signupResendReady(resendLeft, otpBusy)) return;
    setVerifyErr('');
    setOtpBusy(true);
    try {
      const res = await api.phoneVerifyRequest(phone);
      setVerifyStage('sent');
      // ★수를 지어내지 않는다★ 서버가 말해 준 `resend_after` 를 쓰고, 그 칸이 없는
      //   회에만 이 앱이 이미 쓰는 60초로 떨어진다(0 으로는 안 떨어진다).
      setResendLeft(signupResendCooldownSec(res));
    } catch (e) {
      // 문자가 한 통도 안 나간 회에는 서버가 503 + 사유로 말한다(`1c55f0ec1`).
      // 그 말을 가리지 않는다 — 고객이 제 번호를 의심하게 만들지 않는다.
      setVerifyErr(apiErrorText(e, '인증번호 발송 실패'));
    } finally {
      setOtpBusy(false);
    }
  };

  const onConfirmCode = async () => {
    setVerifyErr('');
    setOtpBusy(true);
    try {
      await api.phoneVerifyConfirm(phone, code);
      setVerifyStage('verified');
    } catch (e) {
      setVerifyErr(apiErrorText(e, '인증번호 확인 실패'));
    } finally {
      setOtpBusy(false);
    }
  };

  /**
   * ★누르기 전에 말한다 — 가입 화면에도(2026-09-24, 조각 ᵈʳᵛ-h⁴ᵐ⁵¹⑵)★
   *
   * ★지어낸 문제가 아니다 — 소스로 셌고 운영에서 실측했다(추측 0건)★ 앞 조각
   *   (`ᵈʳᵛ-h⁴ᵐ⁵¹⑴`)이 **로그인 화면에만** 이 줄을 세웠다. `checkBackendReady` 를
   *   부르는 자리는 폰 전체에 `app/login.tsx:222` 하나였다. 그런데 운영 DB 가
   *   2026-09-22 16:00 부터 죽어 있는 동안(`GET /health` → `db:"error"` · Neon 쿼터
   *   초과 · 이 회차가 직접 찔렀다) 가입 화면은 **아무 말도 안 했다** — 고객은
   *   이름·아이디·이메일·휴대폰·비밀번호·비밀번호 확인·약관 셋을 **다 채우고**
   *   [가입하기] 를 누른 뒤에야 실패를 만났다. 로그인 화면보다 버리는 것이 크다.
   * ★그 회의 문구도 고객 탓으로 읽힌다★ 답이 비 JSON 이면 `trialSignup` 은
   *   `가입 실패 (HTTP 500)` 를 던지고(`src/api/client.ts:371`) 화면은 제목까지
   *   「가입 실패」라 적는다 — 서버가 죽은 것인데 고객은 제가 뭘 잘못 썼는지 찾는다.
   * ★판정도 문구도 한 벌이다★ 로그인 화면과 **같은** `checkBackendReady` ·
   *   `backendReadyNote` 를 부른다. 새 어휘는 제목 한 조각(「가입할 수 없습니다」)뿐이고
   *   본문은 백엔드가 이 상황에서 이미 보내는 말 그대로다.
   * ★화면을 막지 않는다★ 답을 기다리는 동안에도, `db-down` 인 동안에도 입력칸과
   *   [가입하기] 는 그대로 산다 — 판정이 낡았을 수 있고, 막으면 살아난 서버에
   *   들어갈 수 있는 고객까지 막는다(§178).
   */
  const [backendReady, setBackendReady] = useState<BackendReadyVerdict>('unknown');
  useEffect(() => {
    void checkBackendReady().then(setBackendReady);
  }, []);

  const onToggleAll = () => {
    const next = !agreeAll;
    setAgreeAll(next);
    setAgreeTos(next);
    setAgreePrivacy(next);
    setAgreeMarketing(next);
  };

  // 치는 동안 칸 아래에 적히는 한 줄 — 비었거나 통과하는 값이면 `null` 이라 말이 없다.
  const emailNotice = emailFieldNotice(email);
  /** 번호 칸 아래 한 줄 — 빈 회·10자리 이상인 회는 `null` 이라 0픽셀이다. */
  const phoneNotice = signupPhoneFieldNotice(phone);
  // 인증번호 칸 아래 줄 — 비워 둔 회는 `null`(말할 것이 없다).
  const verifyCodeNotice = signupVerifyCodeFieldNotice(code);
  const verifyCodeConfirmEnabled = signupVerifyConfirmEnabled(code, otpBusy);
  /** 비밀번호 칸 아래 한 줄 — 빈 회·6자 이상인 회는 `null` 이라 0픽셀이다. */
  const pwNotice = signupPasswordFieldNotice(pw);
  /** 확인 칸 아래 한 줄 — 아직 안 건드린 회·같은 회는 `null` 이라 0픽셀이다. */
  const pwConfirmNotice = signupPasswordConfirmFieldNotice(pw, pwConfirm);

  const onSubmit = async () => {
    if (!name.trim()) return Alert.alert('입력 누락', '이름을 입력하세요.');
    if (username.trim().length < 4) return Alert.alert('아이디', '아이디는 4자 이상이어야 합니다.');
    // ★서버와 같은 판정으로 걸고, 서버가 돌려보내는 그 두 문장을 그대로 말한다★
    //   (칸 아래에 이미 적혀 있다 — 이 줄은 안 읽고 누른 회의 마지막 문이다.)
    if (!emailOk(email)) return Alert.alert('이메일', emailFieldNotice(email) ?? '');
    // ★서버와 같은 자릿수로 걸고, 서버가 그 번호에 내는 그 문장을 그대로 말한다★
    //   (칸 아래에 이미 적혀 있다 — 이 줄은 안 읽고 누른 회의 마지막 문이다.)
    //   빈 칸의 말은 종전 그대로다.
    const phoneFault = signupPhoneFault(phone);
    if (phoneFault === SIGNUP_PHONE_BLANK_NOTICE) return Alert.alert('입력 누락', phoneFault);
    if (phoneFault) return Alert.alert('휴대폰 번호', phoneFault);
    // ★칸 아래 줄과 같은 한 벌·같은 글자다★ 줄만 두면 안 읽고 누른 회가 말없이 나간다.
    const pwFault = signupPasswordFault(pw);
    if (pwFault) return Alert.alert('비밀번호', pwFault);
    const pwConfirmFault = signupPasswordConfirmFault(pw, pwConfirm);
    if (pwConfirmFault) return Alert.alert('비밀번호 불일치', pwConfirmFault);
    if (!agreeTos || !agreePrivacy) return Alert.alert('약관 동의', '필수 약관에 동의하세요.');

    setSubmitting(true);
    try {
      // 실제 백엔드 가입 (데스크톱과 동일 엔드포인트). 성공 시 토큰이 즉시 발급된다.
      const res = await api.trialSignup({
        full_name: name.trim(),
        phone: phone.trim(),
        username: username.trim(),
        password: pw,
        email: email.trim() || undefined,
        consent: agreeTos && agreePrivacy,
      });
      if (!res.access_token) throw new Error('가입 응답에 토큰이 없습니다.');
      await auth.saveSession(res.access_token, res.refresh_token ?? null, res.username ?? username.trim());
      // 가입에 성공하면 토큰이 이 자리에서 발급되어 **이미 로그인 상태**다 —
      // 로그인을 한 번 더 시키지 않고 들고 온 곳으로 그대로 보낸다.
      // 들고 온 것이 없으면 `loginReturnHref` 가 종전 그대로 `'/(tabs)'` 를 준다.
      // ★문구도 그 도착지를 말한다★ 제목·본문·버튼 이름은 `signupSuccessView` 가
      //   **같은 판정**으로 고른다 — 「시작하기」를 눌렀는데 글쓰기 칸이 열리는
      //   어긋남을 없앤다(조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″).
      const notice = signupSuccessView(params);
      Alert.alert(
        notice.title,
        notice.message,
        [{ text: notice.confirmLabel, onPress: () => router.replace(loginReturnHref(params) as never) }],
      );
    } catch (e: any) {
      const msg: string = e?.message ?? '';
      // ★「가입 실패」와 「가입됐는지 모름」을 가른다★ 서버가 답을 늦게 줘 요청이
      //   두 번 나간 회에 「이미 사용 중인 아이디」가 오면 계정은 이미 만들어져
      //   있을 수 있다 — 그때만 로그인 길을 준다(`src/lib/signupResultNotice.ts`).
      const view = signupFailureView({
        detail: msg, status: e?.httpStatus, resent: e?.resent === true,
      });
      if (view.offerLogin) {
        Alert.alert(view.title, view.message, [
          { text: '닫기', style: 'cancel' },
          {
            text: '로그인하러 가기',
            onPress: () => router.replace(
              authFlowHref('/login', params, { id: username.trim() }) as never,
            ),
          },
        ]);
      } else if (isPhoneVerifyRequiredFailure(msg, e?.httpStatus)) {
        // ★인증을 건너뛰고 누른 회 — 서버 문장만으로는 어디서 하는지 모른다★
        //   `auth.py:147` 의 403 은 「휴대폰 본인인증을 먼저 완료해주세요.」만 말하고,
        //   종전 폰에는 그 인증이 **어디에도 없었다**. 이제 같은 화면 안에 있으니
        //   서버 말을 지우지 않고(§178) 그 버튼을 한 줄로 가리킨다.
        // ★가리킨 버튼이 실제로 눌리게 한다(2026-10-24, 조각 ᵈʳᵛ-ˢᵘᵖᵛʳᶠᵉˣᵖ ㊁)★
        //   본인인증이 서버 기준 30분을 넘긴 회에도 이 403 이 난다(`auth.py:703`
        //   within_min=30). 그런데 `verifyStage` 는 여전히 `'verified'` 라 연락처
        //   칸과 [인증번호 받기] 가 잠긴 채다 — 되돌리지 않으면 방금 가리킨 그
        //   버튼을 고객이 누를 수 없다. `onChangePhone` 과 같은 네 칸을 되돌린다.
        setVerifyStage('idle');
        setCode('');
        setVerifyErr('');
        setResendLeft(0);
        Alert.alert(view.title, `${msg}\n\n${PHONE_VERIFY_REQUIRED_ACTION_TEXT}`);
      } else if (/Network request failed|fetch|network/i.test(msg)) {
        // ★사유를 고르지 않는다 — 문장은 제품 전체가 쓰는 한 벌이다(2026-09-20, 조각 ᵈʳᵛ-g)★
        //   위 로그인 화면과 같은 병이었다. 가입은 고객이 제품에 처음 닿는 자리라,
        //   여기서 「네트워크를 확인하라」고만 하면 서버가 내려간 날 가입 자체가 끊긴다.
        Alert.alert('가입 실패', NETWORK_FAIL_TEXT);
      } else {
        Alert.alert(view.title, view.message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen options={{ headerShown: false }} />

      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={24} color={Colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>회원가입</Text>
        <View style={{ width: 30 }} />
      </View>

      <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 40 }}>
        <View style={styles.heroBox}>
          <Text style={styles.heroAlpha}>α</Text>
          <Text style={styles.heroText}>핀큐AI와 함께</Text>
          <Text style={styles.heroText}>시스템트레이딩을 시작하세요</Text>
        </View>

        {/* ★서버에는 닿았는데 서버가 제 DB 를 못 쓰는 회★ 닿지도 못한 회는 여기 안 온다 —
            그 회의 판정은 `unknown` 이라 아무것도 안 그리고, 누른 뒤 종전 그대로
            `NETWORK_FAIL_TEXT` 가 말한다(판정 한 벌). 로그인 화면의 같은 줄과
            **본문이 한 글자도 같다**(`src/lib/backendReadyNote`). */}
        {backendReadyNote(backendReady) && (
          <View style={styles.dbDownBox}>
            <Text style={[styles.dbDownText, dbDownLH]}>
              🔴 지금은 가입할 수 없습니다 — {backendReadyNote(backendReady)}
            </Text>
          </View>
        )}

        {/* 이름 */}
        <Label text="이름" required />
        <DarkInput
          placeholder="홍길동"
          value={name}
          onChangeText={setName}
        />

        {/* 아이디 */}
        <Label text="아이디" required />
        <DarkInput
          placeholder="로그인에 사용할 아이디 (4자 이상)"
          value={username}
          onChangeText={setUsername}
          autoCapitalize="none"
          autoCorrect={false}
        />

        {/* 이메일 (선택) */}
        <Label text="이메일" />
        <DarkInput
          placeholder="example@email.com (선택)"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
        />
        {emailNotice ? <Text style={styles.emailNoticeText}>{emailNotice}</Text> : null}

        {/* 휴대폰 — [인증번호 받기] 와 한 줄. PC 가입 창과 같은 흐름이다. */}
        <Label text="휴대폰 번호" required />
        <View style={verifyRowStyle}>
          <DarkInput
            style={verifyInputStyle}
            placeholder="010-1234-5678"
            value={phone}
            onChangeText={onChangePhone}
            keyboardType="phone-pad"
            editable={verifyStage !== 'verified'}
          />
          <TouchableOpacity
            style={[verifyBtnStyle, !verify.buttonEnabled && styles.verifyBtnOff]}
            onPress={onRequestCode}
            disabled={!verify.buttonEnabled}
          >
            {otpBusy && verifyStage !== 'sent' ? (
              <ActivityIndicator size="small" color={Colors.textPrimary} />
            ) : (
              <Text style={styles.verifyBtnText}>{verify.buttonLabel}</Text>
            )}
          </TouchableOpacity>
        </View>

        {/* ★누르기 전에 말해 주는 자리 — 종전 0곳★ 1~9자리인 회에만 선다. 그 구간은
            바로 위 [인증번호 받기] 가 잠긴 구간과 **정확히 같고**(`phoneVerifyView`),
            종전에는 잠긴 까닭을 말하는 자리가 없었다. 글자는 [가입하기] 가 막는 그
            문장과 같은 하나다. 색·여백은 이메일 줄이 쓰는 그 한 벌 그대로다. */}
        {phoneNotice ? <Text style={styles.emailNoticeText}>{phoneNotice}</Text> : null}

        {verify.codeOpen && (
          <View style={verifyRowStyle}>
            <DarkInput
              style={verifyInputStyle}
              placeholder="인증번호 6자리"
              value={code}
              onChangeText={(next) => setCode(signupVerifyCodeDigits(next))}
              keyboardType="number-pad"
              maxLength={6}
            />
            <TouchableOpacity
              style={[verifyBtnStyle, !verifyCodeConfirmEnabled && styles.verifyBtnOff]}
              onPress={onConfirmCode}
              disabled={!verifyCodeConfirmEnabled}
            >
              {otpBusy ? (
                <ActivityIndicator size="small" color={Colors.textPrimary} />
              ) : (
                <Text style={styles.verifyBtnText}>{PHONE_VERIFY_CONFIRM_LABEL}</Text>
              )}
            </TouchableOpacity>
          </View>
        )}

        {/* ★누르기 전에 말해 주는 자리 — 종전 0곳★ 자리는 ⟪인증번호 줄 ↔ 인증완료
            줄⟫ 사이고, 그 구간은 바로 위 [확인] 이 잠긴 구간과 **정확히 같다**
            (`signupVerifyConfirmEnabled`). 색·여백은 이메일·번호 줄이 쓰는 그 한 벌
            그대로다(새 색 0개). */}
        {verify.codeOpen && verifyCodeNotice ? (
          <Text style={styles.emailNoticeText}>{verifyCodeNotice}</Text>
        ) : null}

        {/* 끝난 것만 끝났다고 말한다(§178) — `phoneVerifyView` 가 그것을 정한다. */}
        {verify.doneText !== null && <Text style={styles.verifyOkText}>{verify.doneText}</Text>}
        {!!verifyErr && <Text style={styles.verifyErrText}>{verifyErr}</Text>}

        {/* 비밀번호 */}
        <Label text="비밀번호" required />
        <DarkInput
          placeholder={SIGNUP_PASSWORD_PLACEHOLDER}
          value={pw}
          onChangeText={setPw}
          secureTextEntry
          autoCapitalize="none"
        />
        {/* ★누르기 전에 말해 주는 자리 — 종전 0곳★ 한 글자라도 쳤는데 모자란 회에만
            선다. 글자는 [가입하기] 가 막는 그 문장과 같은 하나다. 색·여백은 이메일·
            휴대폰 줄이 쓰는 그 한 벌 그대로다. */}
        {pwNotice ? <Text style={styles.emailNoticeText}>{pwNotice}</Text> : null}

        {/* 비밀번호 확인 */}
        <Label text="비밀번호 확인" required />
        <DarkInput
          placeholder="다시 입력"
          value={pwConfirm}
          onChangeText={setPwConfirm}
          secureTextEntry
          autoCapitalize="none"
        />
        {/* ★두 칸이 다른 것은 이 줄 말고는 보이지 않는다★ 둘 다 `secureTextEntry` 이고
            평문 토글이 0곳이다. 안 건드린 회는 0픽셀이다(아직 틀리지 않았다 — §178). */}
        {pwConfirmNotice ? <Text style={styles.emailNoticeText}>{pwConfirmNotice}</Text> : null}

        {/* 약관 */}
        <View style={styles.agreeBox}>
          <Text style={styles.agreeTitle}>약관 동의</Text>
          <AgreeRow
            checked={agreeAll}
            onToggle={onToggleAll}
            label="전체 동의"
            bold
          />
          <View style={styles.agreeDivider} />
          <AgreeRow
            checked={agreeTos}
            onToggle={() => setAgreeTos(!agreeTos)}
            label="[필수] 이용약관 동의"
            linkUrl={TOS_URL}
          />
          <AgreeRow
            checked={agreePrivacy}
            onToggle={() => setAgreePrivacy(!agreePrivacy)}
            label="[필수] 개인정보 처리방침 동의"
            linkUrl={PRIVACY_URL}
          />
          <AgreeRow
            checked={agreeMarketing}
            onToggle={() => setAgreeMarketing(!agreeMarketing)}
            label="[선택] 마케팅 정보 수신 동의"
          />
        </View>

        {/* 면책 */}
        <View style={styles.disclaimer}>
          <Ionicons name="information-circle-outline" size={14} color={Colors.warning} />
          <Text style={[styles.disclaimerText, disclaimerLH]}>
            본 서비스는 투자 자문·일임이 아닌 소프트웨어 도구이며, 모든 주문은 사용자가 사전에
            직접 설정·동의한 조건에서만 실행됩니다.
            원금 손실 가능성이 있으며, 과거 수익률이 미래 수익을 보장하지 않습니다.
          </Text>
        </View>

        {/* 제출 */}
        <TouchableOpacity
          style={[styles.submitBtn, submitting && { opacity: 0.6 }]}
          disabled={submitting}
          onPress={onSubmit}
        >
          {submitting ? (
            <ActivityIndicator color={Colors.textPrimary} />
          ) : (
            <Text style={styles.submitText}>가입하기</Text>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.loginLink}
          onPress={() => router.replace(authFlowHref('/login', params) as never)}
        >
          <Text style={styles.loginLinkText}>
            이미 계정이 있으신가요? <Text style={{ color: Colors.primary, fontWeight: FontWeight.bold }}>로그인</Text>
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Label({ text, required }: { text: string; required?: boolean }) {
  return (
    <Text style={styles.label}>
      {text}
      {required && <Text style={{ color: Colors.error }}> *</Text>}
    </Text>
  );
}

function DarkInput(props: React.ComponentProps<typeof TextInput>) {
  return (
    <TextInput
      {...props}
      // ★부르는 자리가 준 style 을 덮지 않는다★ 휴대폰 칸은 [인증번호 받기] 와
      //   한 줄에 서야 해서 `flex: 1` 을 받는다. 안 주면 종전과 한 글자도 안 다르다.
      style={[styles.input, props.style]}
      placeholderTextColor={Colors.textPlaceholder}
    />
  );
}

function AgreeRow({
  checked,
  onToggle,
  label,
  bold,
  linkUrl,
}: {
  checked: boolean;
  onToggle: () => void;
  label: string;
  bold?: boolean;
  linkUrl?: string;
}) {
  return (
    <View style={styles.agreeRow}>
      <TouchableOpacity onPress={onToggle} style={styles.agreeCheckBox}>
        <View style={[styles.checkbox, checked && styles.checkboxOn]}>
          {checked && <Ionicons name="checkmark" size={14} color={Colors.textPrimary} />}
        </View>
        <Text style={[styles.agreeLabel, bold && { fontWeight: FontWeight.bold, color: Colors.textPrimary }]}>
          {label}
        </Text>
      </TouchableOpacity>
      {linkUrl && (
        <TouchableOpacity
          onPress={() => Linking.openURL(linkUrl).catch(() => Alert.alert('오류', '브라우저를 열 수 없습니다.'))}
        >
          <Text style={styles.agreeLink}>보기</Text>
        </TouchableOpacity>
      )}
    </View>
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

  heroBox: {
    alignItems: 'center',
    paddingTop: 20,
    paddingBottom: 30,
  },
  /* 로그인 화면의 같은 줄과 모양을 한 벌로 둔다(`app/login.tsx` 의 `dbDownBox`). */
  dbDownBox: {
    backgroundColor: Colors.errorBg,
    borderColor: Colors.errorBorder,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 14,
  },
  /* ★줄 높이는 여기 안 적는다★ 큰글씨 고객에게는 배율만큼 같이 커져야 하므로
     `src/lib/backendReadyNoteLineHeight` 한 벌을 `scaledLineHeight` 로 태운다.
     ★`app/login.tsx` 의 같은 줄이 **그 한 벌을 같이 본다**★ — 여기 다시 적으면 갈린다.
     ★`fontSize` 는 **날수 13** 이다★(`FontSize.base` 토큰을 고쳐도 안 움직인다.)
     ★폭은 **310** 이다★ 형제 아이콘이 0개라 바로 위 면책 상자(290)와 다르다. */
  dbDownText: {
    color: Colors.textPrimary,
    fontSize: 13,
  },
  heroAlpha: {
    fontSize: 48,
    color: Colors.primary,
    fontWeight: 'bold',
    fontStyle: 'italic',
    marginBottom: 12,
  },
  heroText: {
    color: Colors.textSecondary,
    fontSize: FontSize.md,
  },

  /* 이메일 칸 아래 한 줄 — ★`lineHeight` 를 **적지 않는다**★
     RN 은 `fontSize` 만 시스템 글씨 배율로 곱하고 `StyleSheet` 의 `lineHeight` 는
     안 곱한다(`src/lib/scaledLineHeight` 머리주석 · 이 화면의 `dbDownText` 가 그래서
     한 벌을 따로 둔다). 여기서는 값을 안 두어 글꼴의 자연 줄상자를 쓰게 한다 —
     큰글씨 고객에게 배율만큼 같이 커지므로 그 결함이 **생기지 않는다**. */
  emailNoticeText: {
    color: Colors.error,
    fontSize: FontSize.sm,
    marginTop: 6,
  },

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

  /* 휴대폰 본인인증 — 입력칸 + 버튼 한 줄(조각 `ᵈʳᵛ-ᵖʰᵛᵒᵈᵈ`). */
  verifyRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  /* ★큰글씨★ 한 줄에 세우면 입력칸이 제 내용보다 좁아지는 회에만 쓴다
     (`src/lib/phoneVerifyRowLayout` — 360dp·160% 에서 6.0px 모자랐다). */
  verifyRowStacked: { flexDirection: 'column', alignItems: 'stretch', gap: 8 },
  verifyInput: { flex: 1 },
  /* 아랫줄로 내려간 회 — `flex: 1` 은 세로축을 뜻하게 되므로 쓰지 않는다. */
  verifyInputStacked: { alignSelf: 'stretch' },
  verifyBtn: {
    backgroundColor: Colors.primary,
    borderRadius: Radius.sm,
    paddingHorizontal: 14,
    paddingVertical: 13,
    minWidth: 96,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /* 아랫줄로 내려간 회 — 전폭이므로 `minWidth` 가 뜻을 잃는다. */
  verifyBtnStacked: {
    backgroundColor: Colors.primary,
    borderRadius: Radius.sm,
    paddingHorizontal: 14,
    paddingVertical: 13,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
  },
  verifyBtnOff: { opacity: 0.45 },
  verifyBtnText: {
    color: Colors.textPrimary,
    fontSize: FontSize.sm,
    fontWeight: FontWeight.bold,
  },
  /* ★`Colors.profit` 을 쓰지 않는다★ 이 앱에서 상승·수익은 **빨강**(한국식)이고
     `Colors.error` 도 같은 `#FF231F` 다 — 그 색으로 「인증완료」를 적으면 바로 아래
     실패 줄과 **글자색이 똑같아진다**. 확정을 뜻하는 토큰(`success`)을 쓴다. */
  verifyOkText: { color: Colors.success, fontSize: FontSize.sm, marginTop: 6 },
  verifyErrText: { color: Colors.error, fontSize: FontSize.sm, marginTop: 6 },

  agreeBox: {
    marginTop: 24,
    backgroundColor: Colors.surface,
    borderRadius: Radius.sm,
    padding: 14,
  },
  agreeTitle: {
    color: Colors.primary,
    fontSize: FontSize.md,
    fontWeight: FontWeight.bold,
    marginBottom: 10,
  },
  agreeDivider: { height: 1, backgroundColor: Colors.borderDark, marginVertical: 8 },
  agreeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
  agreeCheckBox: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 4,
    borderWidth: 2,
    borderColor: Colors.textMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  agreeLabel: { fontSize: FontSize.sm, color: Colors.textSecondary },
  agreeLink: { fontSize: FontSize.xs, color: Colors.primary },

  disclaimer: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 16,
    padding: 12,
    backgroundColor: Colors.warning + '10',
    borderColor: Colors.warning + '40',
    borderWidth: 1,
    borderRadius: Radius.xs,
  },
  // ★줄 높이는 여기 안 적는다★ 큰글씨 고객에게는 배율만큼 같이 커져야 하므로
  //   `src/lib/signupDisclaimerLineHeight` 한 벌을 `scaledLineHeight` 로 태운다.
  //   ★`fontSize` 는 **토큰**(`FontSize.xs`)이다★ 토큰을 고치면 이쪽은 움직인다.
  //   ★폭은 **290** 이다★ `flex: 1` 이라 남은 폭을 받는데, 형제 Ionicons(advance 14)와
  //   `disclaimer` 의 `gap: 6` 이 먼저 가져간다 — 조상 padding 만 빼면 310 이 나온다.
  disclaimerText: {
    flex: 1,
    fontSize: FontSize.xs,
    color: Colors.textMuted,
  },

  submitBtn: {
    backgroundColor: Colors.primary,
    paddingVertical: 14,
    borderRadius: Radius.sm,
    alignItems: 'center',
    marginTop: 20,
  },
  submitText: {
    color: Colors.textPrimary,
    fontSize: FontSize.md,
    fontWeight: FontWeight.bold,
  },
  loginLink: { alignItems: 'center', paddingVertical: 16 },
  loginLinkText: { color: Colors.textMuted, fontSize: FontSize.sm },
});

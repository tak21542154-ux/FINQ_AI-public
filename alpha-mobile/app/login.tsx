import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  Alert,
  Linking,
  useWindowDimensions,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Colors, FontSize, FontWeight, Spacing, Radius } from '@/constants/colors';
import biometricService from '../src/services/biometric';
import api from '../src/api/client';
import { checkBackendReady } from '../src/api/client';
import { backendReadyNote, type BackendReadyVerdict } from '../src/lib/backendReadyNote';
import { scaledLineHeight } from '../src/lib/scaledLineHeight';
import { GLYPH_INK_LINE_HEIGHTS } from '../src/lib/glyphInkLineHeights';
// ★큰글씨 고객의 줄 높이 — 사본이 둘인 자리★ DB 가 죽은 회의 「지금은 로그인할 수
// 없습니다 — …」 상자는 fs 13 / lh 19(밑수 1.4615)라 115% 에서 이미 한글 줄상자(1.3)를
// 밑돈다. 폭 **270**(`inner` 의 `paddingHorizontal: 32` — signup 의 310 이 아니다)에서
// **100% 에 이미 네 줄**이라는 실측과 «안 읽히면 고객이 제 설정을 의심한다» 는
// `src/lib/backendReadyNoteLineHeight` 머리주석에 있다.
// ★`app/signup.tsx` 가 **같은 한 벌**을 본다 — 한쪽만 고치면 두 화면이 갈린다.★
import { BACKEND_READY_NOTE_LINE_HEIGHTS } from '../src/lib/backendReadyNoteLineHeight';
// 세션 만료 안내 상자의 줄 높이 — 형제(`dbDownText`)와 밑수가 같아도 글귀 갈래가
//   달라 **한 벌이 따로**다(`src/lib/sessionExpiredNoticeLineHeight` 머리주석).
import { SESSION_EXPIRED_NOTICE_LINE_HEIGHTS } from '../src/lib/sessionExpiredNoticeLineHeight';
// 맨 아래 법적 면책 조항의 줄 높이 — ★위 둘과 **다른 띠**(밑수 1.6)라 130% 부터 깨진다★
//   `app/signup.tsx` 의 같은 이름 면책 줄과도 **다른 한 벌**이다(폭·글꼴 토큰이 다르다).
import { LOGIN_DISCLAIMER_LINE_HEIGHTS } from '../src/lib/loginDisclaimerLineHeight';
import auth from '../src/store/auth';
import { apiErrorText } from '../src/lib/apiErrorText';
import { loginFailNote } from '../src/lib/loginFailNote';
import { findIdGuide } from '../src/lib/findIdGuide';
import { LOGIN_ID_BLANK_NOTE, LOGIN_ID_PLACEHOLDER } from '../src/lib/loginIdInput';
import { authFlowHref, loginReturnHref } from '../src/lib/loginRedirect';
import { sessionExpiredNotice } from '../src/lib/sessionExpiryRedirect';
import {
  biometricReadiness,
  shouldAutoPromptBiometric,
  biometricFailNote,
  classifyRefreshFailure,
  shouldShowBiometricButton,
  biometricButtonLabel,
  shouldRetryBiometricProbe,
  type BiometricReadiness,
} from '../src/lib/biometricLogin';
import {
  shouldOfferBiometricSetup,
  biometricSetupOfferText,
  biometricSetupResultNote,
  secureRefreshPushOutcome,
} from '../src/lib/biometricSetupOffer';
import { SOCIAL_LOGIN_ENABLED } from '../src/lib/featureFlags';
import { biometricFailReason, biometricWriteFailNote } from '../src/lib/biometricSettingsState';

export default function LoginScreen() {
  // 가입 화면이 「이미 가입돼 있을 수 있다」로 보낸 회에는 방금 넣은 아이디를 들고 온다.
  // `next` 는 **돌아갈 곳**이다 — 고객 게시판의 [로그인하고 돌아오기] 가 실어 보낸다.
  // ★실려 온 글자를 그대로 쓰지 않는다★ `loginReturnTarget` 이 미리 적어 둔 목록과
  //   대조해서, 그 밖이면 종전 그대로 첫 화면('/(tabs)')을 돌려준다(§178·`lib/loginRedirect`).
  // ★돌아갈 곳 옆에 «함께 실려 온 칸»도 넘겨준다★ (2026-09-12, 조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ)
  //   크래시 화면 → [고객 게시판 열기] 로 온 고객이 로그아웃 상태면 여기를 거치는데,
  //   `next` 만 넘기면 돌아간 자리가 **목록**이라 오류를 붙일 칸을 한 번 더 눌러야 했다.
  //   넘겨주는 이름은 `LOGIN_RETURN_PARAM_KEYS` 에 적힌 것뿐이고, 돌아갈 곳이 목록
  //   밖이면 아무 칸도 안 붙는다(§178·`lib/loginRedirect`).
  const params = useLocalSearchParams<{ id?: string; next?: string; write?: string; expired?: string }>();
  const afterLogin = loginReturnHref(params);
  // DB 가 죽은 회의 안내 상자 줄 높이를 배율만큼 같이 키운다 — 가입 화면과 **같은
  //   한 벌**이다(`src/lib/backendReadyNoteLineHeight`).
  const { fontScale } = useWindowDimensions();
  const dbDownLH = {
    lineHeight: scaledLineHeight(BACKEND_READY_NOTE_LINE_HEIGHTS.dbDownText, fontScale),
  };
  // 세션 만료 안내도 같은 배율에 태운다 — 이 화면 하나뿐인 자리다(signup 에 0건).
  const expiredLH = {
    lineHeight: scaledLineHeight(SESSION_EXPIRED_NOTICE_LINE_HEIGHTS.expiredText, fontScale),
  };
  // 맨 아래 법적 면책 조항도 같은 배율에 태운다 — ★이 자리는 밑수가 1.6 이라
  //   115% 가 아니라 **130% 부터** 붙는다(`src/lib/loginDisclaimerLineHeight` 머리주석).
  const disclaimerLH = {
    lineHeight: scaledLineHeight(LOGIN_DISCLAIMER_LINE_HEIGHTS.disclaimerText, fontScale),
  };
  // 가운데 'α' 로고도 같은 배율에 태운다 — ★이 자리는 글귀가 아니라 ⟪글자 하나⟫ 라
  //   줄 수·폭이 아무것도 정하지 않는다. 쟀더니 145% 에서 잉크가 ★7px★ 잘려 있었다
  //   (`src/lib/glyphInkLineHeights` 머리주석 · 하네스 `_measure_moblh3.cjs`).
  const logoAlphaLH = {
    lineHeight: scaledLineHeight(GLYPH_INK_LINE_HEIGHTS.loginLogoAlpha, fontScale),
  };
  /**
   * ★왜 갑자기 로그인 화면인지 «말해 준다»★ (2026-09-16)
   *   세션이 끝나면 `app/_layout.tsx` 가 여기로 보내는데, 아무 말도 없으면 고객은
   *   자기가 로그아웃된 줄도 모르고 「앱이 멋대로 튕겼다」고 읽는다. 사유는 한 벌로
   *   `lib/sessionExpiryRedirect` 에 있다(§178 — 아는 것만 적는다).
   */
  const expiredNotice = sessionExpiredNotice(params);
  const [id, setId] = useState(typeof params.id === 'string' ? params.id : '');
  const [pw, setPw] = useState('');
  /**
   * ★이 값은 여태 «아무 데서도 읽히지 않았다»★ (2026-09-16 실측)
   *   체크박스는 켜지고 꺼졌지만 로그인에는 전혀 전달되지 않았다 — 켜도 꺼도
   *   결과가 같았다(§178: 있다고 해 놓고 없는 자리). 이제 `auth.login` 의
   *   `remember` 로 넘어가 다음에 앱을 켤 때 복원할지를 실제로 가른다.
   *
   * ★기본값을 켠 채로 둔다★ 이 앱은 전부터 로그인 뒤 토큰을 저장하고 있었고
   *   홈도 저장된 이름으로 인사했다 — 「기억한다」가 원래 의도였다. 빠졌던 것은
   *   그것을 **되살리는** 쪽뿐이다. 기본을 꺼 두면 고칠 때마다 고객이 매번
   *   다시 로그인하게 되어, 고치기 전보다 나빠진다.
   *   (세션은 refresh 토큰 수명인 7일이 지나면 어차피 끊긴다.)
   */
  const [autoLogin, setAutoLogin] = useState(true);
  const [loading, setLoading] = useState(false);
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [biometricType, setBiometricType] = useState('생체인증');
  /**
   * ★「켜져 있다」만 보고 인증창을 띄우지 않는다★ (2026-09-16)
   *   종전에는 켜져 있기만 하면 열리자마자 창을 띄웠는데, 되살릴 토큰을 **저장하는
   *   곳이 0곳**이라 그 창은 **반드시** 실패로 끝났다. 고객은 자기 지문이 안 먹는
   *   줄 알았다. 이제 저장된 토큰까지 확인한 `readiness` 로 가른다
   *   (`src/lib/biometricLogin.ts`).
   */
  const [readiness, setReadiness] = useState<BiometricReadiness>('unavailable');
  /** `readiness === 'broken'` 인 회에만 본다 — 물어보다 멎힌 사유를 그대로 들고 있는다. */
  const [readinessError, setReadinessError] = useState<unknown>(undefined);

  /**
   * 서버가 **지금** 로그인을 처리할 수 있는가 (2026-09-24, 조각 ᵈʳᵛ-h⁴ᵐ⁵¹⑴).
   * `unknown` 이면 화면에 아무 말도 안 그린다 — 모르는 것을 말하지 않는다(§178).
   */
  const [backendReady, setBackendReady] = useState<BackendReadyVerdict>('unknown');

  /**
   * 저장된 토큰으로 **실제 로그인까지** 간다.
   *
   * ★종전에는 토큰을 받아 들고 화면만 바꿨다★ `api.setToken`·`auth.saveSession`
   *   중 아무것도 하지 않아, 지문이 통과해도 홈은 「로그인하시면 볼 수 있습니다」
   *   였다. 이제 `auth.loginWithRefreshToken` 이 access 재발급까지 마친다.
   */
  const runBiometricLogin = async (
    state: BiometricReadiness,
    type: string,
    opts?: { silent?: boolean; readinessError?: unknown },
  ) => {
    const note = (f: Parameters<typeof biometricFailNote>[0], err?: unknown) => {
      if (opts?.silent) return;           // 저절로 뜬 회에는 조용히 물러난다
      Alert.alert('로그인 실패', biometricFailNote(f, type, err));
    };
    // ★준비 걸음이 멎힌 회도 «사유까지» 말한다★ 그 자리는 여태 알림이 아니라
    //   **버튼이 통째로 사라지는** 꼴이었다(조각 ᵖᵖʳᶠ-a¹ᵃ¹′ᵅ¹ᵃ).
    if (state !== 'ready') { note(state, opts?.readinessError); return; }

    /**
     * ★생체 걸음은 «맨몸»으로 부르지 않는다★ (2026-09-19, 조각 ᵖᵖʳᶠ-a¹ᵃ¹′ᵅ¹)
     *   `src/services/biometric.ts` 는 실패를 하나도 삼키지 않는다 — native
     *   (`expo-local-authentication`·`expo-secure-store`)가 던지면 그대로 올라온다.
     *   종전에는 이 셋이 전부 try 밖이라, 고객이 [지문으로 로그인] 을 누른 회에
     *   하나만 던져도 **알림이 한 줄도 안 뜨고** 화면이 그 자리에 그대로 있었다
     *   (호출부 `handleBiometricLogin` 에도 catch 가 없어 그냥 삼켜졌다).
     *   버튼이 죽은 것처럼 보였고, 고객은 같은 버튼만 다시 눌렀다.
     */
    let passed: boolean;
    try {
      passed = await biometricService.authenticate();
    } catch (e) { note('broken', e); return; }
    if (!passed) { note('cancelled'); return; }

    let token: string | null;
    try {
      token = await biometricService.getRefreshToken();
    } catch (e) { note('broken', e); return; }
    if (!token) { setReadiness('no-token'); note('no-token'); return; }

    try {
      const done = await auth.loginWithRefreshToken(token);
      if (!done) throw new Error('API Error: 401');
      router.replace(afterLogin as never);
    } catch (e) {
      const kind = classifyRefreshFailure(e);
      if (kind === 'expired') {
        // 서버가 거절한 토큰을 그대로 두면 다음에 앱을 켤 때 또 실패하는 창이 뜬다.
        // ★뒷정리가 멎어도 아래 안내는 «반드시» 나간다★ 종전에는 이 한 줄이
        //   던지면 그 밑 `Alert.alert` 이 통째로 건너뛰어, 만료된 고객이 왜
        //   아이디/비밀번호를 다시 넣어야 하는지 한마디도 못 들었다.
        try {
          await biometricService.deleteRefreshToken();
        } catch { /* 지우기 실패가 «왜 실패했는지»를 말하는 것을 막지 않는다 */ }
        setReadiness('no-token');
      }
      // 만료는 «조용히» 넘기지 않는다 — 왜 아이디/비밀번호를 다시 넣어야 하는지
      // 알려 주지 않으면 고객은 앱이 고장 난 줄 안다.
      // ★사유를 버리지 않고 넘긴다★ `kind` 만으로는 「서버에 닿지 못했다」와
      //   「서버가 502 로 답했다」가 **같은 'network'** 로 뭉쳐진다
      //   (`classifyRefreshFailure`). 문장을 가르는 것은 사유 쪽이다.
      Alert.alert('로그인 실패', biometricFailNote(kind, type, e));
    }
  };

  /**
   * 이 폰이 생체 로그인을 할 수 있는지 **물어본다**.
   *
   * ★이 걸음도 «맨몸»으로 두지 않는다★ (2026-09-19, 조각 ᵖᵖʳᶠ-a¹ᵃ¹′ᵅ¹ᵃ)
   *   `biometricService` 는 실패를 하나도 삼키지 않는다 — native 가 던지면 그대로
   *   올라온다. 종전에는 이 안이 전부 try 밖이라 하나만 던져도
   *   `setBiometricAvailable`·`setReadiness` 가 **한 번도 안 불렸고**, 화면은
   *   초깃값 `'unavailable'` 에 멈춰 **지문 버튼을 아예 안 그렸다.** 생체인증을
   *   켜 둔 고객은 어제까지 있던 버튼이 사라진 것만 봤고, 왜인지는 한 줄도 없었다.
   *   이제 멎으면 `'broken'` 으로 두어 **버튼을 내놓고 사유를 말한다.**
   *
   * 물어본 결과를 **그대로 돌려준다** — 누른 회에 다시 물어볼 때 `readiness`
   * 상태가 아직 안 바뀌어 있어서, 부르는 쪽은 이 반환값을 봐야 한다.
   */
  const probeBiometric = async (
    opts?: { autoPrompt?: boolean },
  ): Promise<{ readiness: BiometricReadiness; type: string; error?: unknown }> => {
    let available: boolean;
    let type = biometricType;
    let next: BiometricReadiness;
    try {
      available = await biometricService.isAvailable();
      setBiometricAvailable(available);
      if (!available) {
        setReadiness('unavailable');
        setReadinessError(undefined);
        return { readiness: 'unavailable', type };
      }
      const [gotType, enabled, storedToken] = await Promise.all([
        biometricService.getType(),
        biometricService.isEnabled(),
        biometricService.getRefreshToken(),
      ]);
      type = gotType;
      setBiometricType(gotType);
      next = biometricReadiness({ available, enabled, hasStoredToken: !!storedToken });
    } catch (e) {
      setReadiness('broken');
      setReadinessError(e);
      return { readiness: 'broken', type, error: e };
    }
    setReadiness(next);
    setReadinessError(undefined);
    // 저절로 뜨는 창은 «될 때»만 띄운다. 취소해도 잔소리하지 않는다(`silent`).
    if (opts?.autoPrompt && shouldAutoPromptBiometric(next)) {
      await runBiometricLogin(next, type, { silent: true });
    }
    return { readiness: next, type };
  };

  useEffect(() => {
    void probeBiometric({ autoPrompt: true });
    // ★누르기 전에 말한다(2026-09-24, 조각 ᵈʳᵛ-h⁴ᵐ⁵¹⑴)★ 폰에는 «누르기 전에 서버
    //   상태를 재는 자리»가 여태 **0곳**이었다(`git grep -i health` 로 셌다). 운영
    //   DB 가 죽어 있던 이틀 동안 고객은 아이디·비밀번호를 치고 기다린 **뒤에야**
    //   실패를 만났고, 그 회의 문구는 「아이디 또는 비밀번호가…」라 제 비밀번호를
    //   의심했다. 근거는 `src/lib/backendReadyNote` 에.
    // ★팝업으로 띄우지 않는다★ 열자마자 뜨는 `Alert` 는 읽기 전에 닫히고 종전보다
    //   나쁠 수 있다 — 세션 만료 안내(`expiredBox`)가 쓰는 **같은 자리**에 줄로 선다.
    // ★화면을 막지 않는다★ 답을 기다리는 동안에도 입력·로그인 버튼은 그대로 산다.
    void checkBackendReady().then(setBackendReady);
  }, []);


  /**
   * 아이디/비밀번호로 들어온 뒤 **한 번만** 「지문으로 들어오시겠어요?」를 묻는다.
   *
   * ★왜 생겼나★ (2026-09-16 실측 · grep) 이 팝업을 부르는 곳이 **0곳**이었다.
   *   생체 로그인을 켜는 길은 설정 화면의 토글 하나뿐이어서, 고객은 이 기능이
   *   있는 줄도 모른 채 매번 아이디와 비밀번호를 넣고 있었다.
   *
   * ★켜는 것으로 끝내지 않는다★ 「켜기」를 누르면 **그 자리에서** 지금 쓰는
   *   refresh 토큰을 생체 저장처에 넣는다(`auth.pushSecureRefreshNow`). 켜기만
   *   하고 넣지 않으면 다음 로그인 화면에서 되살릴 것이 없어 반드시 멎는다 —
   *   앞 회차가 고친 「켜면 반드시 실패한다」가 그대로 되돌아온다.
   *   넣지 못하면 **켠 것을 도로 끈다**(§178: 안 되는 것을 켜졌다고 두지 않는다).
   *
   * 로그인 자체를 막지 않는다 — 여기서 뭐가 터져도 고객은 이미 들어와 있다.
   */
  const offerBiometricSetup = async () => {
    try {
      const [available, enabled, alreadyAsked, hasRefreshToken] = await Promise.all([
        biometricService.isAvailable(),
        biometricService.isEnabled(),
        biometricService.hasAskedSetup(),
        auth.hasStoredRefreshToken(),
      ]);
      if (!shouldOfferBiometricSetup({ available, enabled, alreadyAsked, hasRefreshToken })) return;

      /**
       * ★여기 둘은 «덤의 덤» 이다 — 멎어도 «묻는 것» 까지 같이 삼키면 안 된다★
       *   (2026-09-19, 조각 ᵖᵖʳᶠ-a¹ᵃ¹′ᵅ¹ᵇ¹) 종전에는 둘 다 바깥 `try` 안이라,
       *   `SecureStore` 쓰기 하나가 던지면 팝업이 **아예 안 떴다**(조용히).
       *   그러면 이 팝업이 고치려고 생긴 결함 — 「고객은 이 기능이 있는 줄도
       *   몰랐다」 — 이 그대로 되돌아온다. 묻는 것만은 살린다.
       */
      let type = '생체인증';
      try {
        type = await biometricService.getType();
      } catch {
        /* 어느 수단인지 못 물어봤다 — 그림을 고르지 않고 총칭으로 적는다(§178). */
      }
      // ★찍기가 «묻기» 앞이다★ 답을 듣고 찍을 길이 없다(`Alert.alert` 은 창만
      //   띄우고 곧바로 끝난다). 다만 찍기가 멎은 회에도 묻기는 그대로 간다 —
      //   대신 「또 여쭐 수 있다」를 팝업에 적는다(§178).
      let askedMarkFailed = false;
      try {
        await biometricService.markSetupAsked();
      } catch {
        askedMarkFailed = true;
      }
      const text = biometricSetupOfferText(type, { askedMarkFailed });
      Alert.alert(text.title, text.message, [
        { text: text.later, style: 'cancel' },
        {
          text: text.enable,
          /**
           * ★이 갈래는 바깥 `try` 에 «안 잡힌다»★ (2026-09-19, 조각 ᵖᵖʳᶠ-a¹ᵃ¹′ᵅ¹ᵇ)
           *   `Alert.alert(…)` 은 창을 띄우고 **곧바로 끝난다** — 이 `onPress` 는
           *   그 뒤에 RN 이 따로 부르므로 바깥 try 는 이미 빠져나간 뒤다. 종전에는
           *   여기 셋이 전부 맨몸이라, 고객이 [켜기] 를 누른 회에 하나만 던져도
           *   **아무 말도 못 들었다.** 더 나쁜 것은 `setEnabled(true)` 뒤에 멎은
           *   회다 — 켜진 채 저장처는 비어, 다음 로그인 화면의 인증창이 저절로
           *   뜨고 **반드시 실패한다**(앞 회차 `235617160` 이 고친 그 결함이
           *   이 길로 되돌아온다).
           *   ★설정 화면 토글과 «한 벌»로 맞췄다★ 같은 세 걸음·같은 문구
           *   (`biometricWriteFailNote('enable', …)`)를 쓴다.
           */
          onPress: async () => {
            // 켜기 전에 한 번 확인받는다 — 남의 손에 들린 폰에서 켜지지 않게.
            let passed: boolean;
            try {
              passed = await biometricService.authenticate();
            } catch (e) {
              // 물어보다 멎은 회다 — 「안 맞았다」가 아니라 사유를 그대로 적는다.
              Alert.alert(text.title, biometricSetupResultNote('auth-failed', type, biometricFailReason(e)));
              return;
            }
            if (!passed) {
              Alert.alert(text.title, biometricSetupResultNote('auth-failed', type));
              return;
            }
            try {
              // 저장처(`app/_layout.tsx` 의 sink)는 «켜 둔 사람인가»를 보고 넣으므로
              // 켜는 것이 먼저다.
              await biometricService.setEnabled(true);
              // ★안 된 사유를 그대로 적는다(조각 ᵇⁱᵒ-c²)★ 종전에는 참/거짓 하나라
              //   못 넣은 회에도 「다시 로그인한 뒤 켜 주세요」라고 적었다 — 그 말대로
              //   한 고객은 멀쩡한 세션을 버리고 같은 자리에서 또 멎었다.
              const push = await auth.pushSecureRefreshNow();
              if (push !== 'stored') {
                await biometricService.setEnabled(false);
                Alert.alert(text.title, biometricSetupResultNote(secureRefreshPushOutcome(push), type));
                return;
              }
              Alert.alert(text.title, biometricSetupResultNote('saved', type));
            } catch (e) {
              // 켠 것을 도로 끈다 — 안 되는 것을 켜졌다고 두지 않는다(§178).
              try {
                await biometricService.setEnabled(false);
              } catch {
                /* 되돌리기까지 멎으면 더 할 수 있는 것이 없다 — 말은 첫 사유로 한다. */
              }
              // ★사유는 «처음 멎은» 예외의 것이다★ 고객이 겪은 일은 그쪽이다.
              Alert.alert(text.title, biometricWriteFailNote('enable', e, type));
            }
          },
        },
      ]);
    } catch {
      /* 생체는 «덤»이다 — 여기서 멎어도 로그인은 이미 끝났다. */
    }
  };

  const handleLogin = async () => {
    if (!id || !pw) {
      Alert.alert('알림', LOGIN_ID_BLANK_NOTE);
      return;
    }
    // 실제 백엔드 인증 (/api/auth/login). 성공 시에만 입장. 우회 없음.
    setLoading(true);
    try {
      await auth.login(id.trim(), pw, { remember: autoLogin });
      router.replace(afterLogin as never);
      // 먼저 들여보내고 나서 묻는다 — 팝업이 입장을 가로막지 않는다.
      void offerBiometricSetup();
    } catch (e: any) {
      // ★갈래와 문장은 순수함수 한 벌이 정한다(2026-09-24, 조각 ᵈʳᵛ-h⁴ᵐ⁴)★
      //   종전 이 자리는 `/API Error: 40[013]/` 로 **403·400 까지** 「아이디 또는
      //   비밀번호가 올바르지 않습니다」로 뭉갰다. 그런데 백엔드는 이용권이 만료됐거나
      //   운영자가 막은 회원에게 `403 「비활성화된 계정입니다.」` 를 적어 보낸다 —
      //   비밀번호가 **맞는** 고객이 그 말을 읽고 멀쩡한 비밀번호를 다시 쳤다.
      //   판정과 근거는 `src/lib/loginFailNote.ts` 머리말에 있다.
      const note = loginFailNote(e);
      Alert.alert(note.title, note.body);
    } finally {
      setLoading(false);
    }
  };

  const handleBiometricLogin = async () => {
    // ★못 물어본 회에는 한 번 더 물어본다★ `broken` 은 「안 된다」가 아니라
    //   「못 물어봤다」다(예: 부팅 직후 잠긴 키저장소). 그래도 멎으면 그때
    //   **사유까지** 적는다 — 종전에는 이 자리에 버튼조차 없었다.
    if (shouldRetryBiometricProbe(readiness)) {
      const again = await probeBiometric();
      await runBiometricLogin(again.readiness, again.type, { readinessError: again.error });
      return;
    }
    // 고객이 **직접** 누른 회다 — 안 되는 사유는 반드시 말해 준다.
    await runBiometricLogin(readiness, biometricType, { readinessError });
  };

  /**
   * 「아이디 찾기」 — 눌러도 아무 일이 없던 자리다(조각 `ᵈʳᵛ-h⁴ᵐ⁶¹⑺¹` ⑵).
   *
   * ★없는 길을 만들지 않는다(§178)★ 백엔드에 아이디 찾기 라우트는 여전히 **0곳**이다.
   * 그래서 이 손잡이는 «찾아 주는» 것이 아니라 **지금 실제로 되는 것**을 말한다 —
   * 판정과 문구는 `src/lib/findIdGuide` 한 벌이고 이 화면은 그리기만 한다.
   *
   * ★창을 막지 않는다★ [닫기] 가 기본이고, 상담 창구는 `licensePurchaseGuide` 가
   * 쓰는 것과 **같은 `consult.php`** 다(카테고리만 「기타」).
   */
  const handleFindId = async () => {
    const guide = findIdGuide();
    Alert.alert(
      guide.title,
      `${guide.lines.join('\n\n')}\n\n${guide.phoneText}`,
      [
        { text: '닫기', style: 'cancel' },
        {
          text: guide.cta.label,
          onPress: () => {
            // 못 열린 회에 «열렸다» 고 두지 않는다 — 주소를 그대로 보여 준다.
            void Linking.openURL(guide.cta.url).catch(() =>
              Alert.alert(guide.cta.label, `브라우저에서 ${guide.cta.url} 를 열어주세요.`),
            );
          },
        },
      ],
    );
  };

  const handleSnsLogin = async (provider: 'kakao' | 'naver' | 'google') => {
    const labels: Record<string, string> = {
      kakao: '카카오', naver: '네이버', google: '구글',
    };
    try {
      // 백엔드 OAuth 시작 URL — 외부 브라우저로 열면 콜백 후 토큰을 받게 됨
      // base 는 중앙 config 기준값 (api.BASE_URL). 죽은 api.alphasystem.kr 제거.
      const base = api.BASE_URL;
      const url = `${base}/api/auth/${provider}`;
      const ok = await Linking.canOpenURL(url);
      if (ok) {
        await Linking.openURL(url);
      } else {
        Alert.alert(`${labels[provider]} 로그인`, `브라우저에서 ${url} 를 열어주세요.`);
      }
    } catch (e: any) {
      Alert.alert(`${labels[provider]} 로그인 오류`, apiErrorText(e, `${labels[provider]} 로그인 화면을 열지 못했습니다.`));
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <View style={styles.inner}>
        {/* 로고 */}
        <View style={styles.logoArea}>
          <Text style={[styles.logoAlpha, logoAlphaLH]}>α</Text>
          <Text style={styles.logoText}>핀큐AI</Text>
          <Text style={styles.logoSub}>FINQ AI</Text>
        </View>

        {/* 입력 폼 */}
        <View style={styles.formArea}>
          {/* 세션이 끝나 여기로 온 회에만 뜬다 — 그 밖에는 종전 그대로 아무것도 없다. */}
          {expiredNotice && (
            <View style={styles.expiredBox}>
              <Text style={[styles.expiredText, expiredLH]}>{expiredNotice}</Text>
            </View>
          )}

          {/* ★서버에는 닿았는데 서버가 제 DB 를 못 쓰는 회(조각 ᵈʳᵛ-h⁴ᵐ⁵¹⑴)★
              닿지도 못한 회는 여기 안 온다 — 그 회의 판정은 `unknown` 이라 아무것도
              안 그리고, 누른 뒤 `loginFailNote` 가 종전 그대로 말한다(판정 한 벌).
              문구는 백엔드가 이 상황에서 이미 고객에게 보내는 말 그대로이자
              PC 가 같은 자리에서 쓰는 말 그대로다(`src/lib/backendReadyNote`). */}
          {backendReadyNote(backendReady) && (
            <View style={styles.dbDownBox}>
              <Text style={[styles.dbDownText, dbDownLH]}>
                🔴 지금은 로그인할 수 없습니다 — {backendReadyNote(backendReady)}
              </Text>
            </View>
          )}
          <View style={styles.inputWrap}>
            <Text style={styles.inputIcon}>👤</Text>
            <TextInput
              style={styles.input}
              placeholder={LOGIN_ID_PLACEHOLDER}
              placeholderTextColor={Colors.textMuted}
              value={id}
              onChangeText={setId}
              autoCapitalize="none"
            />
          </View>

          <View style={styles.inputWrap}>
            <Text style={styles.inputIcon}>🔒</Text>
            <TextInput
              style={styles.input}
              placeholder="비밀번호"
              placeholderTextColor={Colors.textMuted}
              value={pw}
              onChangeText={setPw}
              secureTextEntry
            />
          </View>

          {/* 자동 로그인 */}
          <TouchableOpacity
            style={styles.autoRow}
            onPress={() => setAutoLogin(!autoLogin)}
          >
            <View style={[styles.checkbox, autoLogin && styles.checkboxOn]}>
              {autoLogin && <Text style={styles.checkmark}>✓</Text>}
            </View>
            <Text style={styles.autoText}>자동 로그인</Text>
          </TouchableOpacity>

          {/* 로그인 버튼 */}
          <TouchableOpacity
            style={[styles.loginBtn, loading && styles.loginBtnDisabled]}
            onPress={handleLogin}
            disabled={loading}
          >
            <Text style={styles.loginBtnText}>{loading ? '로그인 중...' : '로그인'}</Text>
          </TouchableOpacity>

          {/* 하단 링크 */}
          <View style={styles.links}>
            {/* ★여기에도 `onPress` 가 0곳이었다(2026-09-25, 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹⑺¹` ⑵)★
                백엔드 아이디 찾기 라우트는 **여전히 0곳**이라 «찾아 주지는» 못한다 —
                그래도 아이디를 잊은 고객에게 침묵으로 답하지는 않는다.
                `findIdGuide` 가 지금 실제로 되는 셋(소셜 로그인 · 비밀번호 찾기 ·
                1:1 상담/고객센터)을 말한다. */}
            <TouchableOpacity onPress={handleFindId}>
              <Text style={styles.linkText}>아이디 찾기</Text>
            </TouchableOpacity>
            <Text style={styles.linkDivider}>|</Text>
            {/* ★눌러도 아무 일이 없던 자리다(2026-09-25, 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹` PC↔폰 대조)★
                여기에는 `onPress` 가 **0곳**이었다 — 백엔드에는 길이 있고
                (`app/api/routes/password_reset.py:186`·`:216`) PC 는 이미 쓰는데
                (`PasswordResetModal`) 폰에서 부르는 자리만 없었다. 폰만 쓰는
                고객은 비밀번호를 잊으면 앱 안에 길이 하나도 없었다.
                ★옆의 「아이디 찾기」는 2026-09-25 에 이었다★ 백엔드 라우트는 여전히
                0곳이라 «찾아 주지는» 못한다 — 대신 지금 실제로 되는 길을 말한다
                (`handleFindId` · `src/lib/findIdGuide`). 없는 길을 가리키지 않는다(§178). */}
            <TouchableOpacity onPress={() => router.push('/password-reset' as never)}>
              <Text style={styles.linkText}>비밀번호 찾기</Text>
            </TouchableOpacity>
            <Text style={styles.linkDivider}>|</Text>
            {/* ★가입을 거쳐 가도 «돌아갈 곳»을 떨어뜨리지 않는다★ 가입에 성공하면
                그 자리에서 로그인 상태가 되므로, 가입 화면이 이 칸을 들고 있다가
                끝에서 그리로 보낸다(`authFlowHref` — 조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹). */}
            <TouchableOpacity onPress={() => router.push(authFlowHref('/signup', params) as never)}>
              <Text style={[styles.linkText, { color: Colors.primary }]}>회원가입</Text>
            </TouchableOpacity>
          </View>

          {/* 구분선 — 아래에 그릴 대안 로그인이 하나도 없으면 그리지 않는다 */}
          {(SOCIAL_LOGIN_ENABLED || shouldShowBiometricButton({ available: biometricAvailable, readiness })) && (
            <View style={styles.orRow}>
              <View style={styles.orLine} />
              <Text style={styles.orText}>또는</Text>
              <View style={styles.orLine} />
            </View>
          )}

          {/* 생체인증 로그인 */}
          {shouldShowBiometricButton({ available: biometricAvailable, readiness }) && (
            <TouchableOpacity style={styles.biometricBtn} onPress={handleBiometricLogin}>
              <Text style={styles.biometricBtnText}>
                {biometricButtonLabel({ readiness, biometricType })}
              </Text>
            </TouchableOpacity>
          )}

          {/* SNS 로그인 — 운영 503·딥링크 없음(WO-M1), 플래그 false 면 렌더 안 함 */}
          {SOCIAL_LOGIN_ENABLED && (
            <>
          <View style={styles.snsRow}>
            <TouchableOpacity
              style={[styles.snsBtn, styles.snsBtnKakao]}
              onPress={() => handleSnsLogin('kakao')}
            >
              <Text style={styles.snsBtnKakaoText}>카카오 로그인</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.snsBtn, styles.snsBtnNaver]}
              onPress={() => handleSnsLogin('naver')}
            >
              <Text style={styles.snsBtnNaverText}>네이버 로그인</Text>
            </TouchableOpacity>
          </View>
          <TouchableOpacity
            style={[styles.snsBtn, styles.snsBtnGoogle]}
            onPress={() => handleSnsLogin('google')}
          >
            <Text style={styles.snsBtnGoogleText}>🔍 Google 로그인</Text>
          </TouchableOpacity>
            </>
          )}
        </View>

        {/* 법적 면책 조항 */}
        <View style={styles.disclaimerBox}>
          <Text style={[styles.disclaimerText, disclaimerLH]}>
            ⚠️ 본 서비스는 투자 자문이 아니며, 투자 판단은 사용자 본인의 책임입니다.{'\n'}
            원금 손실 가능성이 있으며, 과거 수익률이 미래 수익을 보장하지 않습니다.
          </Text>
        </View>

        {/* 하단 */}
        <Text style={styles.copyright}>© 2026 FINQ AI. All rights reserved.</Text>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  inner: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  logoArea: {
    alignItems: 'center',
    marginBottom: 48,
  },
  // ★줄 높이는 여기 적지 않는다★ 글리프 잉크가 배율에서 잘린다 —
  // `scaledLineHeight(GLYPH_INK_LINE_HEIGHTS.loginLogoAlpha, fontScale)`.
  logoAlpha: {
    fontSize: 88,
    fontWeight: 'bold',
    color: Colors.primary,
    fontStyle: 'italic',
  },
  logoText: {
    fontSize: FontSize.xxl,
    fontWeight: FontWeight.bold,
    color: Colors.textPrimary,
    marginTop: 12,
    letterSpacing: 1,
  },
  logoSub: {
    fontSize: FontSize.xs,
    color: Colors.textMuted,
    letterSpacing: 6,
    marginTop: 8,
  },
  formArea: {
    gap: 12,
  },
  expiredBox: {
    backgroundColor: 'rgba(255,193,7,0.12)',
    borderColor: 'rgba(255,193,7,0.45)',
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 14,
  },
  /* ★줄 높이는 여기 안 적는다★ 큰글싨 고객에게는 배율만큼 같이 커지므로
     `src/lib/sessionExpiredNoticeLineHeight` 한 벌을 `scaledLineHeight` 로 태운다.
     ★아래 형제 `dbDownText` 와 fs·lh 가 같아도 **한 벌은 다르다**★ 그쓪은
     두 화면 사본 둘이 같이 보는 것이고, 이것은 이 화면 하나다(signup 에 0건).
     ★`fontSize` 는 **날수 13** 이다★(`FontSize.base` 토큰을 고쳐도 안 움직인다.)
     ★폭은 **270** 이다★ `dbDownBox` 와 padding·border 가 같아 같은 폭이지만,
     글구가 **42자**(형제는 93자)라 줄 수는 다르다 — 100% **두 줄** · 130% 부터 세 줄. */
  expiredText: {
    color: Colors.textPrimary,
    fontSize: 13,
  },
  /** DB 가 답을 못 준 회의 줄. 세션 만료 안내와 «같은 꼴»이고 색만 빨강이다. */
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
     ★`app/signup.tsx` 의 같은 줄이 **그 한 벌을 같이 본다**★ — 여기 다시 적으면 갈린다.
     ★`fontSize` 는 **날수 13** 이다★(`FontSize.base` 토큰을 고쳐도 안 움직인다.)
     ★폭은 **270** 이다★ `inner` 가 32 씩 깎아 signup(310)보다 좁다 — 그래서 이 화면은
     **100% 에서 이미 네 줄**이다. 바로 위 `expiredText` 는 글귀가 다른 갈래라 아직
     날수 그대로다(밑수는 같다). */
  dbDownText: {
    color: Colors.textPrimary,
    fontSize: 13,
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    paddingHorizontal: 14,
    gap: 10,
  },
  inputIcon: {
    fontSize: 16,
  },
  input: {
    flex: 1,
    paddingVertical: 14,
    fontSize: 15,
    color: Colors.textPrimary,
  },
  autoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
    justifyContent: 'center',
    alignItems: 'center',
  },
  checkboxOn: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  checkmark: {
    color: Colors.textPrimary,
    fontSize: FontSize.md,
    fontWeight: FontWeight.bold,
  },
  autoText: {
    fontSize: 13,
    color: Colors.textSecondary,
  },
  loginBtn: {
    backgroundColor: Colors.primary,
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 8,
  },
  loginBtnDisabled: {
    opacity: 0.6,
  },
  loginBtnText: {
    color: Colors.textPrimary,
    fontSize: FontSize.lg,
    fontWeight: FontWeight.bold,
  },
  links: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 12,
    marginTop: 16,
  },
  linkText: {
    fontSize: 12,
    color: Colors.textMuted,
  },
  linkDivider: {
    fontSize: 12,
    color: Colors.border,
  },
  // 구분선
  orRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 16,
    gap: 8,
  },
  orLine: {
    flex: 1,
    height: 1,
    backgroundColor: Colors.border,
  },
  orText: {
    fontSize: 12,
    color: Colors.textMuted,
  },

  // 생체인증
  biometricBtn: {
    backgroundColor: Colors.surface,
    borderRadius: 10,
    paddingVertical: 13,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.primary,
    marginBottom: 10,
  },
  biometricBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.primary,
  },

  // SNS 로그인 — 카카오/네이버 공식 브랜드 컬러 (외부 브랜드 가이드 필수값, 앱 테마 아님)
  snsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8,
  },
  snsBtn: {
    flex: 1,
    borderRadius: Radius.md,
    paddingVertical: 12,
    alignItems: 'center',
  },
  snsBtnKakao: {
    backgroundColor: '#FEE500',
  },
  snsBtnKakaoText: {
    fontSize: FontSize.base,
    fontWeight: FontWeight.bold,
    color: '#3C1E1E',
  },
  snsBtnNaver: {
    backgroundColor: '#03C75A',
  },
  snsBtnNaverText: {
    fontSize: FontSize.base,
    fontWeight: FontWeight.bold,
    color: Colors.textPrimary,
  },
  snsBtnGoogle: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 0,
    // ★`snsBtn` 의 `flex: 1` 을 되돌린다★ 이 버튼만 `snsRow`(가로) **밖**에 있다.
    //   가로줄에서 `flex: 1` 은 「너비를 반씩 나눈다」지만, 세로 자리에 오면
    //   `flexBasis: 0` 이 되어 **높이가 내용이 아니라 «남는 공간»** 으로 정해진다.
    //   남는 공간이 없으면 상자가 찌그러져 「🔍 Google 로그인」 글자가 통째로
    //   잘린다 — 고객이 맨 처음 보는 화면에 **라벨 없는 빈 버튼**이 뜬다
    //   (2026-09-17 스토어 스크린샷을 찍다가 발견: v1.0.6 실기 확인).
    flex: 0,
  },
  snsBtnGoogleText: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.textPrimary,
  },

  disclaimerBox: {
    marginTop: 24,
    marginBottom: 8,
    paddingHorizontal: 4,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  /* ★줄 높이는 여기 안 적는다★ 큰글씨 고객에게는 배율만큼 같이 커져야 하므로
     `src/lib/loginDisclaimerLineHeight` 한 벌을 `scaledLineHeight` 로 태운다.
     ★위 형제 둘(`expiredText`·`dbDownText`)과 **다른 띠**다★ 저쪽은 fs 13 / lh 19 로
     밑수 1.4615 라 **115% 부터** 붙지만, 이 자리는 fs `FontSize.xxs`(10) / lh 16 →
     밑수 **1.6** 이라 115% 는 아직 지키고 **130% 부터** 붙는다.
     ★`app/signup.tsx` 의 **같은 이름** 면책 줄과도 다른 한 벌이다★ 그쪽은
     fs `FontSize.xs`(11) · 폭 290(아이콘 형제) — 여기는 폭 **288** 이다.
     ★폭 288★ `inner` 32×2 → 296 − `disclaimerBox` `paddingHorizontal: 4`×2 → 288.
     `borderTopWidth: 1` 은 **위쪽 변뿐이라 가로를 안 깎는다**(−2 하면 틀린다).
     ★`{'\n'}` 으로 줄을 직접 끊어 토막이 둘이고, 네 배율 다 토막마다 두 줄 —
     합쳐 **네 줄**이다★ 줄 수는 배율에 따라 안 늘고, 붙는 것이 문제다. */
  disclaimerText: {
    fontSize: FontSize.xxs,
    color: Colors.textMuted,
    textAlign: 'center',
  },
  copyright: {
    textAlign: 'center',
    fontSize: FontSize.xxs,
    color: Colors.textMuted,
    marginTop: 8,
  },
});

import { useEffect, useRef, useState } from 'react';
import { Stack, router, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { View, ActivityIndicator } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import * as SplashScreen from 'expo-splash-screen';
import { Colors } from '@/constants/colors';
import { InstancesProvider } from '../src/store/instances';
import { SelectedStockProvider } from '../src/store/selected';
import { alphaWs } from '../src/services/websocket';
import { CommunityNotifyToast, GlobalErrorToast } from '../src/ui';
// import { usePushSetup } from '../src/hooks/usePushSetup';  // 진단용 비활성 (FCM 시작 크래시 격리)
// 푸시를 **눌렀을 때** 해당 화면으로 보내는 배선. 위 훅과 달리 권한·토큰·서버 등록을
// 하지 않아 시작 크래시 격리와 무관하다(누른 결과만 읽는다).
import { usePushTapRouting } from '../src/hooks/usePushTapRouting';
// 오류 화면(`AppErrorBoundary`)에서 [다시 시도하고 고객 게시판 열기] 를 누르면 남는
// 쪽지를 집어 `/support` 로 보낸다. 그 화면에서는 `<Stack>` 이 언마운트돼 있어 이동을
// 시킬 수 없다(`src/lib/supportOpenRequest.ts` 머리말).
import { useSupportBoardRequest } from '../src/hooks/useSupportBoardRequest';
import { initLocale } from '../src/i18n';
import auth from '../src/store/auth';
import { track, trackAppOpen } from '../src/services/appTrack';
import biometricService from '../src/services/biometric';
import { saveSessionVaultToken, clearSessionVaultToken } from '../src/services/secureSessionVault';
// 세션이 «정말로» 끝난 회에 로그인 화면으로 보내는 판정(순수) — 어디로 보낼지는 저기서 정한다.
import { sessionExpiredHref } from '../src/lib/sessionExpiryRedirect';
import { TELEGRAM_LINK_SCREEN_TITLE } from '../src/lib/telegramLinkGuide';

SplashScreen.preventAutoHideAsync();

// expo-router ErrorBoundary — 라우트 렌더 에러를 크래시 대신 화면에 표시.
// ★기본 화면을 쓰지 않는다★ expo-router 기본 화면은 운영 빌드에서 "Something went
// wrong" / "Error: <원문>" / "Retry" **영어 세 줄**뿐이라, 고객이 무슨 일이 났는지도
// 무엇을 하면 되는지도 알 수 없었다(`src/ui/AppErrorBoundary.tsx` 머리말에 근거).
// 경계를 잡는 일은 그대로 expo-router 가 하고, 그리기만 우리 화면이 한다.
export { AppErrorBoundary as ErrorBoundary } from '../src/ui/AppErrorBoundary';

export default function RootLayout() {
  const [appReady, setAppReady] = useState(false);
  // usePushSetup();  // 진단용 비활성 — 푸시 초기화(FCM)가 시작 크래시 원인일 수 있어 일시 제거
  // 라우터가 준비된 뒤에만 이동한다 — 마운트 직후의 push 는 삼켜진다.
  usePushTapRouting(appReady);
  // 오류 화면이 남긴 쪽지 — 라우터가 이동을 받을 수 있게 된 뒤 한 번만 집는다.
  useSupportBoardRequest(appReady);

  /* ★세션이 끝났으면 로그인 화면으로 «보내 준다»★ (2026-09-16)
     종전에는 refresh 토큰까지 만료돼도(=7일) 화면마다 「인증이 만료되었습니다」만
     뜨고 그 자리에 세워 뒀다 — 고객은 설정 › 로그아웃을 스스로 찾아 눌러야 다시
     들어올 수 있었다. 이제 `auth` 가 만료를 알리면 여기서 한 번 보낸다.
     ★지금 어느 화면인지를 보고 정한다★ 로그인·회원가입 화면에서 온 만료 신호로
     그 화면을 또 밀지 않는다(`sessionExpiredHref` 가 `null` 을 준다). */
  const pathname = usePathname();
  const pathRef = useRef(pathname);
  pathRef.current = pathname;

  /* ★어느 화면에서 막히는지 볼 수 있게 한다★ (2026-09-17)
     백엔드 `POST /api/track` 과 어드민 8종은 진작 있고 운영에서 돈다(실측: 200
     `{"ok": true}`). **그런데 앱에서 부르는 곳이 0곳이었다** — 고객이 어디서
     그만두는지 아무도 몰랐다. 유료 개시 전에 그 눈을 뜬다.
     ★보내는 값은 화면 이름뿐이다★ 라우트에는 글 번호·종목코드가 섞여 들어오는데
     (`/order?code=005930`), `lib/appTrackPath` 가 쿼리·숫자를 버리고 미리 정한
     목록에 있는 이름만 남긴다. 목록에 없으면 `other` 다.
     ★기록이 앱을 방해하지 않는다★ 보내기는 기다리지 않고, 실패는 삼킨다. */
  useEffect(() => {
    if (!appReady) return;                 // 라우터가 자리를 잡은 뒤부터 센다
    track('pageview', pathname);
  }, [appReady, pathname]);
  useEffect(() => {
    if (!appReady) return;            // 라우터가 이동을 받을 수 있게 된 뒤에만
    return auth.onSessionExpired(() => {
      const href = sessionExpiredHref(pathRef.current);
      if (href) router.replace(href as never);
    });
  }, [appReady]);

  useEffect(() => {
    async function prepare() {
      try {
        await new Promise(resolve => setTimeout(resolve, 500));
        // v10.5: 다국어 초기화 (저장된 locale 또는 기기 언어 자동 감지)
        await initLocale();
        // ★저장해 둔 로그인을 여기서 되살린다★ (2026-09-16)
        //   `auth.restore()` 는 예전부터 있었지만 **부르는 곳이 한 군데도 없었다.**
        //   그래서 앱을 껐다 켜면 이름만 기억하고 로그인은 풀린 채 열려, 화면마다
        //   「로그인하시면 볼 수 있습니다」가 떴다(`src/store/auth.ts` 의 `restore` 머리말).
        //   ★`setAppReady(true)` «전»이어야 한다★ 아래 `InstancesProvider` 는
        //   준비가 끝난 뒤에야 마운트되고, 마운트되자마자 `/api/instances` 를 부른다.
        //   토큰을 그 전에 세워 두지 않으면 그 첫 호출이 401 로 실패하고, store 는
        //   그 실패를 계속 들고 있는다.
        //   실패해도 넘어간다 — 저장된 것이 없으면 그냥 로그인 안 한 상태다(§178).
        // ★생체인증이 읽어 갈 refresh 토큰의 저장처를 꽂는다★ (2026-09-16)
        //   `auth` 는 순수 모듈로 두어야 해서(vitest) SecureStore 를 직접 못 만진다.
        //   ★「켜 둔 사람」에게만 넣는다★ 꺼 둔 고객의 폰 키체인에 자격증명을
        //   남기지 않기 위해서다. 로그아웃(`null`)은 켜짐 여부와 무관하게 지운다.
        //   ★`restore()` «앞»이어야 한다★ 복원 뒤에 refresh 가 돌면 그 새 토큰이
        //   이 통로로 와야 SecureStore 의 한 벌이 낡지 않는다.
        auth.setSecureRefreshSink(async (token) => {
          // ★보안감사(2026-11-02) — 추가 방어선★ 생체 토글과 무관하게 OS 키링에도
          //   늘 사본을 남긴다. `auth.ts`의 AsyncStorage(평문) 주 저장처는 그대로다 —
          //   이건 그 위에 더하는 것뿐이다. 생체인증 전용 슬롯(바로 아래)과는 다른
          //   키를 쓴다 — 같은 키를 쓰면 설정화면의 "꺼져 있는데 로그인 정보가
          //   남았다" 경고가 생체인증을 한 번도 안 켠 고객에게도 항상 뜬다
          //   (`src/services/secureSessionVault.ts` 머리말 참고). 실패해도 로그인은
          //   막지 않는다 — 추가 방어선이 생명줄이 되지 않게 한다.
          try {
            if (token === null) await clearSessionVaultToken();
            else await saveSessionVaultToken(token);
          } catch { /* 추가 방어선 저장 실패가 로그인을 막지 않는다 */ }

          if (token === null) { await biometricService.deleteRefreshToken(); return; }
          if (await biometricService.isEnabled()) await biometricService.saveRefreshToken(token);
        });
        try { await auth.restore(); } catch { /* 복원 실패 = 비로그인. 오류가 아니다 */ }
        // 앱을 켠 사실 한 번. 실패해도 시작을 막지 않는다(안에서 삼킨다).
        trackAppOpen();
        // v9: 백엔드 WS 자동 연결 (instance_sync + quote/execution 수신)
        alphaWs.connect();
      } catch (e) {
        console.warn(e);
      } finally {
        setAppReady(true);
        await SplashScreen.hideAsync();
      }
    }
    prepare();
    return () => {
      alphaWs.disconnect();
    };
  }, []);

  if (!appReady) {
    return (
      <View style={{ flex: 1, backgroundColor: Colors.background, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator size="large" color={Colors.primary} />
      </View>
    );
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <StatusBar style="light" backgroundColor={Colors.background} />
      <InstancesProvider>
      <SelectedStockProvider>
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: Colors.surface },
          headerTintColor: Colors.textPrimary,
          headerTitleStyle: { fontWeight: 'bold' },
          contentStyle: { backgroundColor: Colors.background },
          animation: 'fade',
        }}
      >
        <Stack.Screen name="login" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen
          name="settings"
          options={{
            title: '설정',
            headerStyle: { backgroundColor: Colors.surface },
            headerTintColor: Colors.textPrimary,
            headerTitleStyle: { fontWeight: 'bold' },
          }}
        />
        <Stack.Screen
          name="instance-add"
          options={{
            title: '인스턴스 추가',
            presentation: 'modal',
            headerStyle: { backgroundColor: Colors.surface },
            headerTintColor: Colors.textPrimary,
            headerTitleStyle: { fontWeight: 'bold' },
          }}
        />
        <Stack.Screen
          name="scheduled-new"
          options={{
            title: '예약 매매 등록',
            presentation: 'modal',
            headerStyle: { backgroundColor: Colors.surface },
            headerTintColor: Colors.textPrimary,
            headerTitleStyle: { fontWeight: 'bold' },
          }}
        />
        <Stack.Screen
          name="order"
          options={{
            title: '주문',
            headerShown: false,
            presentation: 'modal',
          }}
        />
        <Stack.Screen
          name="notifications"
          options={{
            title: '알림',
            headerShown: false,
          }}
        />
        <Stack.Screen
          name="signup"
          options={{
            title: '회원가입',
            headerShown: false,
          }}
        />
        <Stack.Screen
          name="briefing"
          options={{
            title: '시장 브리핑',
            headerShown: false,
          }}
        />
        <Stack.Screen
          name="ai-research"
          options={{
            title: 'AI 매매 연구실',
            headerShown: false,
          }}
        />
        <Stack.Screen
          name="ai-workflows"
          options={{
            title: 'AI 자동화',
            headerShown: false,
          }}
        />
        <Stack.Screen
          name="paper-trading"
          options={{
            title: '실전 모의투자',
            headerShown: false,
          }}
        />
        <Stack.Screen
          name="paper-stats"
          options={{
            title: '모의투자 상세 통계',
            headerShown: false,
          }}
        />
        <Stack.Screen
          name="paper-performance"
          options={{
            title: '모의투자 성과',
          }}
        />
        <Stack.Screen
          name="venues"
          options={{
            title: '거래소 정보',
            headerShown: false,
          }}
        />
        <Stack.Screen
          name="my-audit"
          options={{
            title: '실주문 감사 로그',
            headerShown: false,
          }}
        />
        <Stack.Screen
          name="trade-logs"
          options={{
            title: '매매일지',
            headerShown: false,
          }}
        />
        <Stack.Screen
          name="access-logs"
          options={{
            title: '접속 기록',
            headerShown: false,
          }}
        />
        <Stack.Screen
          name="live-signals"
          options={{
            title: '라이브 매매 신호',
            headerShown: false,
          }}
        />
        <Stack.Screen
          name="portfolio"
          options={{
            title: '통합 포트폴리오',
            headerStyle: { backgroundColor: '#0B0F1A' },
            headerTintColor: '#fff',
          }}
        />
        <Stack.Screen
          name="copilot"
          options={{
            title: 'AI 코파일럿',
            headerStyle: { backgroundColor: '#0B0F1A' },
            headerTintColor: '#fff',
          }}
        />
        {/* D12 — 텔레그램 연동 · AI 포착 종목 (헤더는 각 화면의 Stack.Screen 이 지정) */}
        <Stack.Screen name="telegram-link" options={{ title: TELEGRAM_LINK_SCREEN_TITLE }} />
        <Stack.Screen name="ai-picks" options={{ title: 'AI 포착 종목' }} />
        {/* 전략마켓 (C1/C2 — 데스크톱 이식): 설정 공유 목록 + 상세(별점·복제·백테스트) */}
        <Stack.Screen name="marketplace" options={{ title: '전략마켓' }} />
        <Stack.Screen name="marketplace-detail" options={{ title: '템플릿 상세' }} />
      </Stack>
      {/* 커뮤니티 개인 알림 배너 — WS community_notify (내 글에 새 댓글). 전역 오버레이. */}
      <CommunityNotifyToast />
      {/* 화면 **밖으로** 샌 오류 알림. 위 ErrorBoundary 는 «렌더 중» 오류만 잡는다 —
          버튼 핸들러·setTimeout·.catch 없는 promise 는 거기 안 걸린다. 특히 샌 거절은
          운영 빌드에서 콘솔에도 안 찍히고 사라진다(RN 0.76 polyfillPromise.js:33 은
          __DEV__ 일 때만 추적기를 켠다) — 고객은 눌러도 아무 일이 없는 화면만 봤다.
          듣기·문구는 src/lib/installGlobalErrorNotice.ts · globalErrorNotice.ts. */}
      <GlobalErrorToast />
      </SelectedStockProvider>
      </InstancesProvider>
    </GestureHandlerRootView>
  );
}

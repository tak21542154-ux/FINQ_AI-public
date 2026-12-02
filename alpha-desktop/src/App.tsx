import { Suspense, lazy, useEffect, useLayoutEffect } from 'react'
import { useAppStore } from './store/useAppStore'
import { useAccessibilityStore, applyAccessibility } from './store/useAccessibilityStore'
import LoginScreen from './screens/LoginScreen'
import TitleBar from './components/TitleBar'
import InstanceAddModal from './components/modals/InstanceAddModal'
import DailyLaunchModal from './components/modals/DailyLaunchModal'
import ToastContainer from './components/Toast'
import BootProgress from './components/system/BootProgress'
import FillToast from './components/trading/FillToast'
import UpdateNotice from './components/system/UpdateNotice'
import BackendWakingNotice from './components/system/BackendWakingNotice'
import { rearmBootHydrate } from './lib/bootProgressBus'
import { useToolWindowStore } from './store/useToolWindowStore'

// 저사양 PC 대응 — 매매 화면은 패널 전체를 끌고 오는 가장 큰 덩어리다.
// 부팅 직후 보이는 것은 로그인 화면이므로, 매매 화면 코드는 로그인 이후로 미룬다.
const TradingScreen = lazy(() => import('./screens/TradingScreen'))

export default function App() {
  const screen = useAppStore((s) => s.screen)
  const showInstanceAddModal = useAppStore((s) => s.showInstanceAddModal)

  // 접근성(Phase D3) — 큰글씨(root font-size %)·색약(html.colorblind)·테마(html.light) 전역 반영.
  // persist 가 localStorage 를 동기 재수화하므로 부팅 첫 페인트 전에 적용된다(useLayoutEffect).
  const fontScale = useAccessibilityStore((s) => s.fontScale)
  const colorblind = useAccessibilityStore((s) => s.colorblind)
  const theme = useAccessibilityStore((s) => s.theme)
  const boldText = useAccessibilityStore((s) => s.boldText)
  const reduceMotion = useAccessibilityStore((s) => s.reduceMotion)
  useLayoutEffect(() => {
    applyAccessibility(fontScale, colorblind, theme, boldText, reduceMotion)
  }, [fontScale, colorblind, theme, boldText, reduceMotion])

  // 글자 크기가 바뀌면 **띄워 둔** 부가서비스 창을 그 배율에 맞게 다시 앉힌다
  // (조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶‴ˣ¹⁗′). 종전에는 창 크기를 여는 순간에만 정해서, 멀티호가를
  // 열어 둔 채 100%→130% 로 키운 고객의 10단계 호가가 다시 잘렸다.
  // ★위 useLayoutEffect 뒤에 와야 한다★ 필요 높이를 root font-size 에서 다시 세는데,
  //   그 값은 applyAccessibility() 가 html 에 반영한 뒤라야 새 배율을 말한다.
  // ★fontScale 만 본다★ 색약·테마·굵은 글씨·모션은 창 크기를 바꾸지 않는다.
  useLayoutEffect(() => {
    useToolWindowStore.getState().refitOpenWindow()
  }, [fontScale])

  // 앱 창을 줄이거나 모니터를 바꾸면 띄워 둔 부가서비스 창이 화면 밖으로 나가 제목바를
  // 못 잡던 것을 되잡는다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶‴ˣ¹⁗″). 앱 창은 1280×720 까지 줄어드는데
  // (electron/main.ts) 드래그 상한이 innerWidth-120·innerHeight-60 이라, 1600×900 에서
  // 구석에 둔 창은 줄인 뒤 통째로 화면 밖에 남아 닫지도 옮기지도 못했다.
  // ★저사양 PC★ resize 는 드래그 동안 초당 수십 번 온다 — 프레임당 한 번으로 묶는다.
  //   (스토어는 값이 한 픽셀도 안 바뀌면 set 을 아예 안 부른다.)
  useEffect(() => {
    let raf = 0
    const onResize = () => {
      if (raf) return
      raf = requestAnimationFrame(() => {
        raf = 0
        useToolWindowStore.getState().reclaimOpenWindow()
      })
    }
    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('resize', onResize)
      if (raf) cancelAnimationFrame(raf)
    }
  }, [])

  // 토큰 갱신 실패(세션 만료) 시 로그인 화면으로 되돌림 — clearAuth() 가 이벤트 발행.
  useEffect(() => {
    const onExpired = () => {
      // 다음 로그인의 첫 동기화는 그 세션의 부팅 단계다(조각 ㋘). 다시 무장해 두지 않으면
      // 재로그인 뒤 동기화가 실패해도 사유도 [다시 시도] 도 뜨지 않는다.
      rearmBootHydrate()
      useAppStore.getState().setLoginStep(1)
      useAppStore.getState().setScreen('login')
    }
    window.addEventListener('alpha:auth-expired', onExpired)
    return () => window.removeEventListener('alpha:auth-expired', onExpired)
  }, [])

  return (
    <div className="flex flex-col h-screen bg-navy-950 overflow-hidden">
      <TitleBar />
      {/* 서버가 잠들어 깨어나는 동안(최대 2분) 이유를 알려 준다 — 없으면 고장으로 오해한다 */}
      <BackendWakingNotice />
      {/* 멀티 인스턴스 탭 바 — 실시간 매매 탭 콘텐츠 최상단으로 이동(TradingScreen 내부에서 조건부 렌더) */}
      <div className="flex-1 overflow-hidden">
        {screen === 'login' ? (
          <LoginScreen />
        ) : (
          <Suspense fallback={<div className="h-full flex items-center justify-center text-slate-500 text-sm">매매 화면 준비 중…</div>}>
            <TradingScreen />
          </Suspense>
        )}
      </div>
      {/* 인스턴스 추가 모달 */}
      {showInstanceAddModal && <InstanceAddModal />}
      {/* 매일 1회 최초 실행 안내/동의 팝업 — 메인(로그인 후)에서만 (하루 1회 self-gate) */}
      {screen === 'main' && <DailyLaunchModal />}
      {/* 전역 토스트 — alert() 대체 */}
      <ToastContainer />
      {/* v16 — 부팅 단계 진행 상황 (우측 하단 토스트, 5초 후 자동 숨김) */}
      <BootProgress />
      {/* 체결 알림 토스트 — 서버 엔진 체결을 폴링해 우측 하단(BootProgress 위)에 표시 */}
      {screen === 'main' && <FillToast />}
      {/* #40 자동 업데이트 팝업 — 신규 업데이트 알림 + 진행률/예상시간 + 지금 재시작 */}
      <UpdateNotice />
    </div>
  )
}

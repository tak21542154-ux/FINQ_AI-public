import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import AppErrorBoundary from './components/common/AppErrorBoundary'
import { installGlobalErrorNotice } from './lib/installGlobalErrorNotice'
import { trackAppOpen } from './lib/appTrack'
import './index.css'

// ★에러 경계는 **렌더 중** 오류만 잡는다★ 클릭 핸들러·`setTimeout`·await 밖으로 샌
// 거절은 경계에 안 걸려, 지금까지 고객 화면에서 **아무 말 없이** 사라졌다(듣는 곳 0곳).
// 여기서 듣고 전역 토스트로 알린다 — 실패했다는 사실만, 지어내지 않고.
installGlobalErrorNotice()

// ★프로그램을 켠 사실 한 번★ (2026-09-17) 백엔드 `/api/track` 은 진작 있었는데
//   PC 에서 부르는 곳이 **0곳**이었다 — 고객이 어느 창에서 막히는지 몰랐다.
//   보내는 것은 화면 이름뿐이고(고객의 것은 안 나간다), 실패는 안에서 삼킨다.
trackAppOpen()

// ★`<App/>` 을 맨몸으로 그리던 자리★ 에러 경계가 앱 전체에 0개라, 화면 한 곳에서
// 잡히지 않은 렌더 오류가 나면 React 18 이 트리를 통째로 언마운트해 **흰 화면**이 됐다.
// 이 앱은 창틀을 직접 그려 주소창이 없으니 새로고침할 손잡이조차 없었다.
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </React.StrictMode>
)

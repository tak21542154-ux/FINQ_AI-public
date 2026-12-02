import { useState, useEffect } from 'react'
import { setVisibleInterval } from '../lib/visibleInterval'
import { useAppStore } from '../store/useAppStore'
import MyPageModal from './modals/MyPageModal'
import MyLicenseModal from './modals/MyLicenseModal'
import AccessibilityModal from './settings/AccessibilitySettings'
import { PaperDiffersModal, PaperCompareModal, PaperGoLiveModal } from './trading/PaperInfoModal'
import { fetchMyLicense, clearAuth, type MyLicenseInfo } from '../api/backend'
import { licenseBadge } from '../lib/licenseBadge'
import { titleBarGradeUnknownChip } from '../lib/titleBarGradeUnknownChip'
import { toastInfo } from './Toast'
import { UPDATE_CHECK_EVENT } from './system/UpdateNotice'
// window.electronAPI 타입은 src/types/electron.d.ts 에 중앙 정의(SSOT).

export default function TitleBar() {
  const screen = useAppStore((s) => s.screen)
  // ★지역 상태에서 store 로 올렸다(조각 ᵈʳᵛ-n²)★ 온보딩 체크리스트의 「텔레그램 알림
  //   연동」 이동 버튼이 이 창을 열어야 한다 — 그 자리(마이페이지 안의
  //   [✈ 텔레그램 알림 설정])가 바깥에서 열 길이 없었다. 버튼 동작은 종전과 같다.
  const showMyPage = useAppStore((s) => s.showMyPage)
  const setShowMyPage = useAppStore((s) => s.setShowMyPage)
  // 배지를 누르면 열리는 「내 라이선스」(조각 ㉡-3ᵇ′). 배지는 남은 날짜만 말하는데,
  // 서버는 한도·사용량·요금까지 주고 있었다 — PC 에는 그것을 볼 자리가 없었다.
  // ★지역 상태에서 store 로 올렸다(조각 ᵈʳᵛ-h⁴ᵐ⁶²ᵉ¹⑴)★ 「실전 전환 준비」의 라이선스
  //   줄이 이 창을 열어야 한다 — PC 에서 「어디서 어떻게 사나」를 말하는 자리가
  //   여기뿐인데(`MyLicenseModal:275`) 바깥에서 열 길이 없었다. 위 `showMyPage` 와
  //   같은 까닭이고, 배지를 눌러 여는 동작은 종전과 한 글자도 같다.
  const showLicense = useAppStore((s) => s.showMyLicense)
  const setShowLicense = useAppStore((s) => s.setShowMyLicense)
  const [showA11y, setShowA11y] = useState(false)
  // ★모의투자 안내 3종 — 주문창 밖으로(2026-11-02 토니 지시)★ 종전엔
  //   `PaperTradingPanel` 안에 접힌 아코디언으로 박혀 있었다. `PaperInfoModal.tsx`
  //   머리말 참고. 로그인 상태에만 뜨는 자리라 지역 상태로 충분하다
  //   (`showA11y`와 같은 꼴 — 다른 화면이 이 값을 열 일이 없다).
  const [showPaperDiffers, setShowPaperDiffers] = useState(false)
  const [showPaperCompare, setShowPaperCompare] = useState(false)
  const [showPaperGoLive, setShowPaperGoLive] = useState(false)
  const [license, setLicense] = useState<MyLicenseInfo | null>(null)
  // ★하드코딩된 'v1.0.0' 을 띄우던 자리★ 실제 버전은 main(app.getVersion())만 안다.
  //   못 받으면 아무 버전도 적지 않는다 — 틀린 버전을 말하면 CS 가 엉뚱한 걸 확인한다(§178).
  const [appVersion, setAppVersion] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    void window.electronAPI?.getAppInfo?.()
      .then((i) => { if (!cancelled && i?.version) setAppVersion(i.version) })
      .catch(() => { /* 구버전 main — 버전을 지어내지 않는다 */ })
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    if (screen !== 'main') return
    let cancelled = false
    const tick = async () => {
      // ★못 물어본 회에 배지를 건드리지 않는다★ `fetchMyLicense` 는 이제 사유를
      //   던진다(조각 ᵈʳᵛ-h⁴ᵐ¹ᶜ). 그 사유를 읽는 자리는 「🔑 내 라이선스」 창이고,
      //   여기서는 **지난 배지를 그대로 둔다** — 1분 폴링이 한 번 실패했다고
      //   만료일을 지우면 멀쩡한 라이선스가 사라진 것처럼 보인다.
      const r = await fetchMyLicense().catch(() => null)
      if (!cancelled && r) setLicense(r)
    }
    void tick()
    // ★가려지면 멈춘다★ 창이 안 보이는 동안 라이선스 상태를 1분마다 물을 이유가
    //   없다. 다시 보이는 순간 즉시 한 번 확인하므로 만료를 놓치지 않는다.
    const stop = setVisibleInterval(() => { void tick() }, 60_000)
    return () => { cancelled = true; stop() }
  }, [screen])

  const minimize = () => window.electronAPI?.minimize()
  const maximize = () => window.electronAPI?.maximize()
  const close = () => window.electronAPI?.close()

  // 로그아웃 — 토큰 폐기 → App 이 'alpha:auth-expired' 이벤트를 듣고 로그인 화면 복귀
  const logout = () => {
    // ★사유를 넘긴다 (조각 ᵈʳᵛ-f¹ᵃ)★ 고객이 스스로 누른 회라 로그인 화면이
    //   「세션이 만료되었습니다」를 띄우면 거짓이다.
    clearAuth('logout')
    toastInfo('로그아웃되었습니다')
  }

  return (
    // ★가운데 로고를 «절대 위치»로 띄우지 않는다★ 종전에는
    //   `absolute left-1/2 -translate-x-1/2` 라 좌·우 묶음과 **겹칠 수 있었고**,
    //   그 안의 [v버전] 버튼은 `pointer-events-auto` 라 겹친 만큼 **클릭을 가져갔다**.
    //   실측(2026-09-14, `_press_titlebar.cjs` — 빌드된 실앱): 1280×720·큰글씨 145% 에서
    //   [🔄 새로고침] 이 56.1px 겹쳤고, 그 칸 한가운데를 누르면 [v1.0.35] 가 받았다.
    //   3칸 격자(`1fr auto 1fr`)로 바꾸면 가운데 칸은 **자리를 나눠 받으므로**
    //   좁아질 때 겹치는 대신 옆으로 밀린다 — 넓을 때의 정중앙 위치는 종전과 같다.
    <div className="drag-region relative grid grid-cols-[1fr_auto_1fr] items-center h-9 bg-navy-900 border-b border-navy-700 px-3 shrink-0">
      {/* ── 왼쪽: 만료일 배지(좌측 정렬) ─────────────────────────── */}
      <div className="flex items-center gap-2 no-drag min-w-0">
        {screen === 'main' && (() => {
          // 무슨 말을 할지는 `lib/licenseBadge.ts` 한 곳에서 정한다.
          // 종전에는 여기서 `days_left ?? 999` 로 덮어, 라이센스가 없는 고객에게
          // 초록 ✅ 「D-999 만료」를 띄웠다(§178).
          const badge = licenseBadge(license)
          if (!badge) return null
          const cls =
            badge.tone === 'none' ? 'bg-loss/15 text-loss border-loss/40' :
            badge.tone === 'expired' ? 'bg-loss/15 text-loss border-loss/40' :
            badge.tone === 'urgent' ? 'bg-loss/10 text-loss border-loss/30' :
            badge.tone === 'warn' ? 'bg-orange-500/10 text-orange-400 border-orange-500/30' :
            badge.tone === 'soon' ? 'bg-amber-500/10 text-amber-400 border-amber-500/30' :
            'bg-profit/10 text-profit border-profit/30'
          return (
            // 눌러서 등급·한도·사용량·요금을 본다. 배지가 하는 말(남은 날짜)은
            // 그대로 두고, 그 뒤의 사실을 볼 길만 낸다.
            <button
              onClick={() => setShowLicense(true)}
              className={`text-xxs font-bold px-2 py-0.5 rounded-full border whitespace-nowrap transition-opacity hover:opacity-80 ${cls}`}
              title={`${badge.title} — 눌러서 한도·사용량·요금 보기`}
            >
              {badge.icon} {badge.label}
            </button>
          )
        })()}
        {screen === 'main' && (() => {
          // ★등급이 한도표에 없어 체험판 한도가 걸린 회 — 찾아 들어가지 않아도 읽는다★
          //   (조각 ᵈʳᵛ-ᵘⁿᵍʳᵈⁿᵒᵗᵉ³ ㈓) 돈을 낸 고객의 등급이 `"paid"` 처럼 표에 없는
          //   낱말이면 서버가 체험판 한도로 실계좌 주문을 막는데, PC 에서 그 사실이
          //   적힌 자리는 「내 라이선스」 창 **안쪽뿐**이었다 — 고객은 주문을 내고
          //   막힌 뒤에야 알았다. 폰 홈은 이미 말한다(`7f753b542`).
          // ★새 조회 0건★ 위 배지가 1분마다 받는 그 응답(`license`)을 그대로 읽는다.
          // 무슨 말을 할지는 `lib/titleBarGradeUnknownChip.ts` 한 곳에서 정하고,
          //   전문(툴팁)은 서버가 주문 거부 사유에 쓰는 **같은 문장**이다.
          const chip = titleBarGradeUnknownChip(license)
          if (!chip) return null
          return (
            <button
              onClick={() => setShowLicense(true)}
              className="text-xxs font-bold px-2 py-0.5 rounded-full border whitespace-nowrap
                min-w-0 truncate transition-opacity hover:opacity-80
                bg-amber-500/10 text-amber-400 border-amber-500/30"
              title={chip.title}
            >
              ⚠ {chip.label}
            </button>
          )
        })()}
        {/* ★모의투자 안내 3종 — 주문창 밖 작은 버튼(2026-11-02 토니 지시)★
            `PaperInfoModal.tsx` 머리말 참고. 좁은 창에서는 라벨이 아니라
            아이콘만 보이게 줄인다 — 라이선스 배지와 이 셋이 한 줄에 못 들어가면
            기존처럼 `min-w-0`/`truncate` 가 받는다. */}
        {screen === 'main' && (
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setShowPaperDiffers(true)}
              title="모의투자가 실전과 어디서 다른지"
              className="text-xxs text-slate-500 hover:text-slate-300 px-1.5 py-0.5 rounded hover:bg-navy-800 transition-colors whitespace-nowrap"
            >
              실전과 다른 점
            </button>
            <button
              type="button"
              onClick={() => setShowPaperCompare(true)}
              title="5자산군 모의계좌 성과를 한 번에 비교"
              className="text-xxs text-slate-500 hover:text-slate-300 px-1.5 py-0.5 rounded hover:bg-navy-800 transition-colors whitespace-nowrap"
            >
              자산군별 비교
            </button>
            <button
              type="button"
              onClick={() => setShowPaperGoLive(true)}
              title="실전 전환까지 무엇이 남았는지"
              className="text-xxs text-slate-500 hover:text-slate-300 px-1.5 py-0.5 rounded hover:bg-navy-800 transition-colors whitespace-nowrap"
            >
              실전 전환
            </button>
          </div>
        )}
      </div>

      {/* ── 정중앙: 핀큐AI 로고 (격자 가운데 칸, 드래그 영역) ───────── */}
      <div className="flex items-center justify-center gap-2 min-w-0 pointer-events-none select-none">
        {/* 빨간 이탤릭 α 로고 (ALPHA-LABEL 시그니처) */}
        <span className="text-alpha-400 text-lg italic font-bold leading-none">α</span>
        <span className="text-sm font-bold text-slate-100 tracking-wide">핀큐AI</span>
        {screen === 'main' && appVersion && (
          // 눌러서 지금 바로 업데이트 확인 — 결과는 우하단 UpdateNotice 가 답한다.
          // (자동 확인은 30분에 한 번이라, 새 버전이 나왔다는 말을 듣고도 기다려야 했다.)
          <button
            onClick={() => window.dispatchEvent(new CustomEvent(UPDATE_CHECK_EVENT))}
            title={`핀큐AI v${appVersion} — 눌러서 업데이트 확인`}
            className="no-drag pointer-events-auto text-xxs text-slate-500 hover:text-slate-300 ml-1 px-1 rounded transition-colors"
          >
            v{appVersion}
          </button>
        )}
      </div>

      {/* ── 오른쪽: 설정·레이아웃·로그아웃 + 창 컨트롤 ────────────── */}
      {/* ★오른쪽 묶음은 «줄어들지» 않는다★ 격자로 바꾸기만 하면 좁을 때 이 칸들이
          찌그러진다 — 실측(1280×720·145%)에서 [🔄 새로고침] 의 글자가 두 줄로 꺾여
          버튼 높이가 60px 이 되었다(줄 높이는 52.2px 이다). 그래서 각 칸에
          `shrink-0 whitespace-nowrap` 을 걸어, 좁아지면 **가운데 로고가 옆으로 밀리도록**
          한다. 창 컨트롤(최소화·최대화·닫기)은 마지막 수단이라 특히 줄면 안 된다. */}
      <div className="flex items-center gap-1 no-drag justify-end">
        {/* #36 새로고침 — 화면/데이터가 최신화 안 됐을 때 렌더러를 다시 불러 백엔드와 싱크를 맞춘다. */}
        <button
          onClick={() => { toastInfo('새로고침 중...'); setTimeout(() => window.location.reload(), 150) }}
          title="새로고침 (데이터 싱크 · 화면 최신화)"
          className="shrink-0 whitespace-nowrap px-2 py-1 text-xxs text-slate-400 hover:text-alpha-400 hover:bg-navy-700 rounded transition-colors"
        >
          🔄 새로고침
        </button>
        {/* #26 설정 — 화면 배치(레이아웃) + 접근성(큰글씨·색약·굵은글씨·모션) 통합. 로그인 화면에서도 노출. */}
        <button
          onClick={() => setShowA11y(true)}
          title="설정 (화면 배치 · 접근성)"
          className="shrink-0 whitespace-nowrap px-2 py-1 text-xxs text-slate-400 hover:text-alpha-400 hover:bg-navy-700 rounded transition-colors"
        >
          ⚙ 설정
        </button>
        {screen === 'main' && (
          <>
            {/* #27 마이페이지 — 비밀번호·이메일변경·텔레그램·리포트·회원탈퇴 통합 */}
            <button
              onClick={() => setShowMyPage(true)}
              title="마이페이지 (내 정보 · 비밀번호 · 이메일 · 텔레그램 · 리포트 · 탈퇴)"
              className="shrink-0 whitespace-nowrap px-2 py-1 text-xxs text-slate-400 hover:text-alpha-400 hover:bg-navy-700 rounded transition-colors"
            >
              👤 마이페이지
            </button>
            {/* v17 — 로그아웃을 타이틀바로 이동 */}
            <button
              onClick={logout}
              title="로그아웃"
              className="shrink-0 whitespace-nowrap px-2 py-1 text-xxs text-slate-400 hover:text-loss hover:bg-navy-700 rounded transition-colors"
            >
              ⎋ 로그아웃
            </button>
            {/* 구분선 — 앱 컨트롤 ↔ 창 컨트롤 */}
            <div className="shrink-0 w-px h-4 bg-navy-700 mx-1" />
          </>
        )}
        {/* ★창 컨트롤 셋은 «덮개 위»에 남는다 (조각 ᵗᵃᵇ-b³ᶜ)★
            실측(2026-09-15, `_press_titlebar.cjs` + `TB_KEEP_OVERLAY=1` — 빌드된 실앱,
            5폭 × 4배율 = 20조합): 하루 1회 안내(`DailyLaunchModal` — `fixed inset-0
            z-[60]`)가 떠 있는 동안 타이틀바 **아홉 칸 전부**의 한가운데를 누르면
            `DIV[absolute inset-0 bg-black/80 …]` 가 받았다. 창틀이 없는 앱이라
            이 셋이 창을 줄이거나 닫는 **유일한 자리**인데, 그 동안은 Alt+F4 나
            작업 표시줄로 나가야 했다.
            앱 동작(설정·마이페이지·로그아웃·새로고침)은 덮개가 그대로 막는다 —
            모달이 막아야 할 것은 그쪽이고, 창을 닫는 길은 막을 것이 아니다.
            z 는 전면 덮개 최대값(`z-[70]` — MyPageModal·CommunityWriteModal)보다 위,
            우하단 알림(z-[120])과는 자리가 겹치지 않는다. */}
        <div className="flex items-center gap-1 shrink-0 relative z-[130]">
        <button
          onClick={minimize}
          className="shrink-0 w-7 h-7 flex items-center justify-center text-slate-400 hover:text-slate-200 hover:bg-navy-700 rounded transition-colors"
        >
          <svg width="10" height="2" viewBox="0 0 10 2" fill="currentColor">
            <rect width="10" height="2"/>
          </svg>
        </button>
        <button
          onClick={maximize}
          className="shrink-0 w-7 h-7 flex items-center justify-center text-slate-400 hover:text-slate-200 hover:bg-navy-700 rounded transition-colors"
        >
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.5">
            <rect x="0.75" y="0.75" width="8.5" height="8.5"/>
          </svg>
        </button>
        <button
          onClick={close}
          className="shrink-0 w-7 h-7 flex items-center justify-center text-slate-400 hover:text-white hover:bg-red-600 rounded transition-colors"
        >
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.5">
            <line x1="1" y1="1" x2="9" y2="9"/>
            <line x1="9" y1="1" x2="1" y2="9"/>
          </svg>
        </button>
        </div>
      </div>
      {showMyPage && <MyPageModal onClose={() => setShowMyPage(false)} />}
      {showLicense && <MyLicenseModal onClose={() => setShowLicense(false)} />}
      {showA11y && <AccessibilityModal onClose={() => setShowA11y(false)} />}
      {showPaperDiffers && <PaperDiffersModal onClose={() => setShowPaperDiffers(false)} />}
      {showPaperCompare && <PaperCompareModal onClose={() => setShowPaperCompare(false)} />}
      {showPaperGoLive && <PaperGoLiveModal onClose={() => setShowPaperGoLive(false)} />}
    </div>
  )
}

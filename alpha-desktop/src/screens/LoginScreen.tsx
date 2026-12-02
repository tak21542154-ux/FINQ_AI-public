import { useEffect, useRef, useState } from 'react'
import { listInstances } from '../api/backend'
import { crashBoardLoginWaitNote } from '../lib/appCrashNotice'
import { decideAfterLogin, lookupFailureReason } from '../lib/loginOnboardDecision'
import { resumeBrokerLinkPrompt } from '../lib/resumeBrokerLink'
import { signupDoneNote } from '../lib/signupDoneNote'
import { takeSessionEndNotice, type SessionEndNotice } from '../lib/sessionEndNotice'
import { requestSupportBoard, takeSupportBoardOpen } from '../lib/supportOpenRequest'
import type { AssetClass } from '../types'
import { useAppStore } from '../store/useAppStore'
import Step1Login from '../components/login/Step1Login'
import Step2Broker from '../components/login/Step2Broker'
import { type BrokerSelection, EMPTY_SELECTION } from '../components/common/BrokerPicker'
import Step3AccountPwd from '../components/login/Step3AccountPwd'

// 온보딩 '최초 1회' 플래그 — 첫 증권사 연동(온보딩)을 마치면 저장한다.
// 이후 로그인부터는 증권사 연동창(Step2)을 자동 표시하지 않고 바로 메인으로 진입.
// (증권사 추가는 메인의 '+ 증권사 추가' → 결제화면 → 연동창 흐름으로 처리)
// 외부 링크 — electron 이면 기본 브라우저, 아니면(웹 QA) 새 탭
const openExternal = (url: string) => {
  if (window.electronAPI?.openExternal) window.electronAPI.openExternal(url)
  else window.open(url, '_blank', 'noopener')
}

/**
 * 온보딩(증권사 연동창) 자동표시 여부.
 *
 * ★2026-08-17 수정 — 계정과 무관하게 PC 단위로 동작하던 문제★
 *   예전 키는 `finq_onboarded` 하나뿐이라
 *     · A 계정이 온보딩을 마치면 **같은 PC 의 B 계정도 건너뛰었고**
 *     · 반대로 다른 PC·재설치 후에는 이미 연동을 마친 사람에게도 **또 떴다.**
 *   계정에 붙어야 할 정보가 브라우저에 붙어 있었다.
 *   → 키를 **회원 id 별로** 분리하고, 더 확실한 근거로 **서버 상태**(연동된
 *     인스턴스 존재 여부)를 우선 확인한다. 서버 확인이 실패하면 로컬 키로 폴백.
 */
const onboardedKey = (userId?: number | null) =>
  userId ? `finq_onboarded_u${userId}` : 'finq_onboarded'

const isOnboarded = (userId?: number | null) =>
  localStorage.getItem(onboardedKey(userId)) === '1'

const markOnboarded = (userId?: number | null) =>
  localStorage.setItem(onboardedKey(userId), '1')

export default function LoginScreen() {
  const { loginStep, setLoginStep, setScreen, supportBoardPending, setSupportBoardPending } =
    useAppStore()
  const [connectedAccount, setConnectedAccount] = useState('')
  const [userId, setUserId] = useState<number | null>(null)
  // 조회 실패로 아직 판단할 수 없는 상태 — 사유를 그대로 보여 주고 다시 시도하게 한다.
  const [lookupError, setLookupError] = useState('')
  const [checking, setChecking] = useState(false)
  // ★이 화면을 떠나는 이유가 «가입» 인가 (조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ³)★
  //   가입 모달은 성공하면 소리 없이 닫히고 2단계가 대신 뜬다 — 그 고객만 한 줄을 듣는다.
  //   로그인·SNS 로그인은 가입이 아니므로 false 그대로다.
  const [justSignedUp, setJustSignedUp] = useState(false)
  // ★1단계로 «돌아온» 고객은 이미 로그인을 마쳤다 (조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ³ᵃ¹)★
  //   여기가 켜지는 자리는 `goStep2` 하나뿐이고, 거기에 닿으려면 백엔드 로그인이
  //   성공해 토큰이 저장돼야 한다(`Step1Login` 은 성공한 뒤에만 `onNext` 를 부른다).
  //   2단계의 [뒤로] 도, 조회 실패 칸도 `loginStep === 1` 이라 게시판 안내가 다시
  //   그려지는데, 그 고객에게 「로그인을 마치시면」은 조건이 틀린 말이었다.
  const [loggedIn, setLoggedIn] = useState(false)
  // ★2단계의 [뒤로] 로 «돌아온» 고객인가 (조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ³ᵃ¹ᵃ)★
  //   `loggedIn` 과 나눠 둔다 — 「연동 상태를 확인하지 못했습니다」 칸에서
  //   [로그인으로] 를 누른 고객도 `loggedIn` 이지만 2단계에 **가 본 적이 없다.**
  //   그 고객에게 「이어서 연동하기」를 내밀면 일부러 멈춘 판단을 건너뛰게 된다.
  const [cameBackFromBroker, setCameBackFromBroker] = useState(false)
  // ★[뒤로] 로 물러나기 전에 고르셨던 것 (조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ³ᵃ¹ᵃ¹)★
  //   `Step2Broker` 는 [뒤로] 로 **언마운트된다** — 고른 것을 거기 두면 그대로
  //   사라져, 되돌아온 고객이 대분류부터 네 칸을 다시 짚어야 했다. 그래서 이 화면이
  //   들고 있는다(두 단계를 다 사는 곳은 여기뿐이다).
  //   ★API 키·시크릿은 여기 올리지 않는다★ 그것은 `Step2Broker` 안에 남겨
  //   화면을 떠날 때 사라지게 한다 — 로그인 화면에 머무는 내내 시크릿을 들고 있지
  //   않기 위해서다(`lib/brokerDraft` 주석). 그래서 화면이 그 사실을 고객에게 적는다.
  const [brokerDraft, setBrokerDraft] = useState<BrokerSelection>(EMPTY_SELECTION)

  // ★오류 화면이 부른 게시판이 로그인하는 사이에 죽던 자리 (조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ)★
  //   쪽지는 **누른 시각부터 3분**인데(`lib/supportOpenRequest`), 다시 뜬 앱이 이 화면이면
  //   매매 화면까지 로그인 → (계정이 없으면) 가입 → 증권사 연동 → 계좌 설정이 남아 있다.
  //   가입 한 단계만 해도 3분을 넘겨서, 도착한 고객에게 게시판이 안 열리고 **그 이유를
  //   말해 주는 곳도 없었다**(오류 화면은 「게시판이 이어서 열립니다」라고 이미 약속했다).
  //   그래서 여기서 쪽지를 **집어 들고**(= 지우고) 있다가 `enterMain()` 에서 다시 놓는다.
  //   상단줄(`ToolTabsBar`)이 뜨자마자 집으므로 시계는 그 마지막 한 걸음에만 흐른다.
  // ★집은 경우에만 안내한다(§178)★ 저장소가 막힌 PC 는 `false` 라 아무 말도 안 한다.
  // ★두 번 집어도 안전하다★ StrictMode 가 effect 를 두 번 돌리면 두 번째는 쪽지가
  //   이미 없어 `false` 다 — **켜기만 하고 끄지 않으므로** 들고 있던 것을 잃지 않는다.
  // ★들고 있는 동안 **글 번호도 같이** 든다 (2026-09-17, 조각 ⓐ-3‴)★
  //   종전에는 「열어라」만 들고 있다 다시 놓았다 — 그랬으면 로그인을 거친 고객만 방금
  //   접수한 글을 목록에서 다시 찾게 된다(바로 들어간 고객과 다른 화면을 본다).
  //   번호는 화면 밖으로 나가지 않는다 — 여기서 들고 `enterMain()` 에서 그대로 다시 놓는다.
  const supportBoardPostIdRef = useRef<number | null>(null)
  useEffect(() => {
    try {
      const req = takeSupportBoardOpen(Date.now())
      if (req.open) {
        supportBoardPostIdRef.current = req.postId
        setSupportBoardPending(true)
      }
    } catch {
      /* 저장소가 막힌 PC — 오류 화면이 손으로 갈 길을 이미 적어 두었다 */
    }
  }, [setSupportBoardPending])

  /**
   * ★왜 갑자기 로그인 화면인가 (조각 ᵈʳᵛ-f¹ᵃ)★ 매매 중 세션이 끝나면 화면이 통째로
   * 이리로 바뀌는데(`App.tsx:71`), 종전에는 그 일을 한 글자도 말하지 않았다.
   * ★두 자리에서 집는다★ ⑴ 마운트 — 매매 화면에서 튕겨 온 회는 이 컴포넌트가
   * 그때 새로 뜨므로 이벤트는 이미 지나갔다. ⑵ 이벤트 — 이미 이 화면에 있는 회
   * (예: 2단계에서 토큰이 거절당한다)는 마운트가 다시 일어나지 않는다.
   * 쪽지는 읽는 즉시 지워지므로 둘 다 걸어도 두 번 뜨지 않는다.
   */
  const [sessionEnd, setSessionEnd] = useState<SessionEndNotice | null>(() => takeSessionEndNotice())
  useEffect(() => {
    const onEnded = () => {
      const note = takeSessionEndNotice()
      if (note) setSessionEnd(note)
    }
    window.addEventListener('alpha:auth-expired', onEnded)
    return () => window.removeEventListener('alpha:auth-expired', onEnded)
  }, [])

  /**
   * 매매 화면으로 넘어가는 **유일한 문**. 들고 있던 쪽지를 여기서 다시 놓는다.
   * 못 놓으면(저장소가 막힘) 그냥 넘어간다 — 이 화면에서 더 해 줄 수 있는 일이 없고,
   * 상단줄의 [🛟 오류신고·건의] 는 그대로 있다.
   */
  const enterMain = () => {
    if (useAppStore.getState().supportBoardPending) {
      setSupportBoardPending(false)
      try {
        requestSupportBoard(Date.now(), undefined, { postId: supportBoardPostIdRef.current })
      } catch {
        /* 저장소가 막힌 PC */
      }
    }
    setScreen('main')
  }

  // Step1(계정 로그인) 완료 후 분기:
  //   ① 서버에 이미 연동된 인스턴스가 있으면 → 바로 메인 (PC 가 바뀌어도 유효)
  //   ② 서버 확인이 안 되면 → 이 계정의 로컬 온보딩 플래그로 판단
  //   ③ 둘 다 아니면 → Step2(증권사 연동창). 여기서만 자동 표시된다.
  //
  // ★조회 실패는 '계좌 없음' 이 아니다★ 예전에는 예외를 `catch {}` 로 삼키고 로컬
  //   플래그가 없으면 그대로 Step2 를 띄웠다. 그래서 이미 연동해 둔 고객이 재설치·
  //   다른 PC 에서 백엔드가 깨어나는 중에 로그인하면 「증권사 연동」을 다시 봤다.
  //   판단은 loginOnboardDecision 으로 갈랐다 — 실패면 사유를 보여 주고 다시 시도한다.
  const goStep2 = async (loggedInUserId?: number | null) => {
    const uid = loggedInUserId ?? userId
    if (uid) setUserId(uid)
    // 여기 닿았다는 것은 로그인(또는 가입)이 성공했다는 뜻이다 — 1단계로 되돌아가도 유지된다.
    setLoggedIn(true)

    setChecking(true)
    let lookup: Parameters<typeof decideAfterLogin>[0]
    try {
      const instances = await listInstances()
      lookup = { ok: true, count: instances.length }
    } catch (e) {
      lookup = { ok: false, reason: lookupFailureReason(e) }
    } finally {
      setChecking(false)
    }

    const decision = decideAfterLogin(lookup, isOnboarded(uid))
    if (decision.markOnboarded) markOnboarded(uid)

    if (decision.next === 'blocked') {
      setLookupError(decision.reason)
      return
    }
    setLookupError('')
    if (decision.next === 'main') {
      enterMain()
      return
    }
    setLoginStep(2)
  }
  const goStep3 = (accountNo?: string) => {
    setConnectedAccount(accountNo || '')
    setLoginStep(3 as 1 | 2 | 3)
  }
  // 메인 진입 시점에 온보딩 완료로 마킹 (다음 로그인부터 Step2 자동표시 안 함)
  const goMain = () => {
    markOnboarded(userId)
    enterMain()
  }

  // Step2(증권사 연동) 완료 분기:
  //   Step3(계좌비밀번호)는 키움 OCX/국내주식 전용 — 국내주식(stock)일 때만 진행.
  //   코인(crypto/spot/futures) 등 그 외 자산군은 계좌비번 개념이 없으므로 바로 메인.
  //   '나중에 연동하기(모의)'는 자산군 미전달 → 기존 흐름(Step3) 유지.
  const handleBrokerNext = (assetClass?: AssetClass | '', skipped?: boolean) => {
    // ★'나중에 연동하기(모의)' 는 계좌 비밀번호 단계를 건너뛴다★
    //   모의투자는 증권사 계좌가 없으므로 넣을 계좌 비밀번호 자체가 없다.
    //   예전에는 여기서도 Step3 로 보내 불필요한 문턱을 만들었다.
    if (skipped) {
      goMain()
      return
    }
    if (assetClass && assetClass !== 'stock') {
      goMain()
      return
    }
    goStep3()
  }

  const STEP_LABELS = ['계정 로그인', '증권사 연동', '계좌 설정']

  return (
    <div className="flex h-full items-center justify-center bg-navy-950 relative overflow-hidden">
      {/* Background decoration — ALPHA-LABEL 빨강 그라데이션 */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute -top-40 -right-40 w-80 h-80 bg-alpha/10 rounded-full blur-3xl" />
        <div className="absolute -bottom-40 -left-40 w-80 h-80 bg-alpha/5 rounded-full blur-3xl" />
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-alpha/[0.03] rounded-full blur-3xl" />
      </div>

      {/* 상단 α 로고 제거(2026-07-11 회장님 지시) — 카드 안 로고와 중복.
          스텝 인디케이터만 상단에 유지. */}

      {/* Steps indicator */}
      <div className="absolute top-12 left-1/2 -translate-x-1/2 flex items-center gap-2">
        {[1, 2, 3].map((step) => (
          <div key={step} className="flex items-center gap-2">
            <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-all
              ${loginStep === step ? 'bg-alpha-500 text-white' : loginStep > step ? 'bg-profit/20 text-profit' : 'bg-navy-800 text-slate-500'}`}>
              {loginStep > step ? '✓' : step}
            </div>
            <span className={`text-xs ${loginStep === step ? 'text-slate-200' : 'text-slate-500'}`}>
              {STEP_LABELS[step - 1]}
            </span>
            {step < 3 && <div className="w-8 h-px bg-navy-700 mx-1" />}
          </div>
        ))}
      </div>

      {/* Card */}
      {/* 카드 칸은 상하 크롬(단계표시 top-12·하단고지 bottom-6) 자리를 비우고 그 안에서만 스크롤한다.
          기둥(:117)이 h-full + overflow-hidden 이라 카드가 넘치면 스크롤이 아니라 잘리고, 카드가
          z-10 이라 이용약관·개인정보처리방침 링크를 덮어 누를 수도 없었다(조각 ㋸⁗³ᵐ²ᵉ 실측 —
          창730에서 Step1 은 100% 부터 고지를 19.6px 덮고 130% 부터 위아래 46.4px 씩 잘렸다).
          12rem = 단계표시 4.75rem + 하단고지 4.05rem + 여백. 전부 rem 이라 배율과 같이 커진다.
          ★2단계는 제외한다★ Step2Broker 본문은 이미 자체 overflow-y-auto 를 갖고 있어
          여기에 또 걸면 스크롤바가 두 개가 된다(직전 회차 0cad6d64b 가 실측으로 반증한 자리). */}
      <div
        className={`relative z-10 w-full max-w-md${
          loginStep === 2 ? '' : ' max-h-[calc(100%_-_12rem)] overflow-y-auto'
        }`}
      >
        {/* ★왜 로그인 화면이 떴는지를 말한다 (조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ)★ 오류 화면에서
            [앱 새로고침 후 고객 게시판 열기] 를 누른 고객은 게시판 대신 로그인 화면을
            만난다 — 종전에는 그 화면이 그 일을 **한 글자도 말하지 않았다.**
            ★2단계만 뺀다★ 2단계(증권사 연동)는 위 주석대로 카드 칸에 스크롤을 안 걸어
            둔 자리라, 여기서 높이를 더하면 1280×720 에서 본문이 잘린다. 쪽지를 들고 있는
            것 자체는 단계와 무관하게 이어지므로 **게시판은 그래도 열린다.**
            ★3단계(계좌 설정)에도 그린다 (조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ³ᵇ)★ 국내주식 실연동 고객은
            2단계 뒤에 Step3 가 한 단계 더 있는데(`handleBrokerNext`), 종전 조건이
            `loginStep === 1` 하나여서 2단계에서 「연결을 마치시면 게시판이 그때 함께
            열립니다」(`lib/signupDoneNote`)를 읽고 연결을 마친 고객에게 그 약속이 다음
            화면에서 **사라졌다.** 3단계는 `loginStep !== 2` 갈래라 이 칸이 1단계와 같은
            `overflow-y-auto` 스크롤 안이므로 높이를 더해도 잘리지 않는다(위 주석 실측).
            문장은 순수 함수가 고른다 — 이 화면은 «지금 몇 단계인가»만 넘긴다. */}
        {/* ★세션 만료 쪽지 (조각 ᵈʳᵛ-f¹ᵃ)★ 게시판 안내보다 **먼저** 읽혀야 한다 —
            「왜 여기 있나」가 「여기서 무엇을 하면 되나」보다 앞선다.
            ★1단계에서만 그린다★ 세션이 끝나면 `App.tsx` 가 `setLoginStep(1)` 을 함께
            하므로 이 쪽지가 살아 있는 회는 늘 1단계다. 2·3단계에 걸면 위 주석이 적어 둔
            1280×720 잘림만 떠안는다. */}
        {sessionEnd && loginStep === 1 && (
          <div
            role="status"
            className="mb-3 rounded-xl border border-amber-500/40 bg-navy-900 px-4 py-3"
          >
            <p className="text-xs font-semibold text-amber-300">{sessionEnd.head}</p>
            <p className="mt-1 text-xxs leading-relaxed text-slate-400">{sessionEnd.detail}</p>
          </div>
        )}
        {supportBoardPending && loginStep !== 2 && (
          <div
            role="status"
            className="mb-3 rounded-xl border border-alpha-500/40 bg-navy-900 px-4 py-3
                       text-xxs leading-relaxed text-slate-300"
          >
            {crashBoardLoginWaitNote({ loggedIn, atAccountSetup: loginStep === 3 })}
          </div>
        )}
        {/* ★2단계에서 [뒤로] 로 물러난 고객이 «다시 로그인»하지 않아도 되게 한다
            (조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ³ᵃ¹ᵃ)★ 종전에는 [뒤로] 가 `setLoginStep(1)` 뿐이라
            `Step1Login` 이 다시 마운트되고 비밀번호 칸이 빈 채로 떴다 — 토큰은 이미
            있는데 그 사실을 쓰는 길이 이 화면에 없었다. 뜰지 말지는 순수 함수가
            정한다(막힌 칸에서는 안 뜬다 — `lib/resumeBrokerLink`).
            ★로그인 폼을 막지 않는다★ 손잡이일 뿐이고, 다른 아이디로 들어가려면
            아래 폼이 그대로 있다. */}
        {loginStep === 1 && (() => {
          const resume = resumeBrokerLinkPrompt({
            cameBackFromBroker,
            blocked: !!lookupError,
          })
          if (!resume) return null
          return (
            <div
              role="status"
              className="mb-3 rounded-xl border border-navy-700 bg-navy-900 px-4 py-3"
            >
              <p className="text-xxs leading-relaxed text-slate-400">{resume.note}</p>
              <button
                className="mt-2.5 w-full py-2 rounded-lg bg-alpha-500 hover:bg-alpha-600
                           text-white text-sm font-semibold transition-colors"
                onClick={() => setLoginStep(2)}
              >{resume.action}</button>
            </div>
          )
        })()}
        {loginStep === 1 && !lookupError && (
          <Step1Login onNext={goStep2} onSignedUp={() => setJustSignedUp(true)} />
        )}
        {loginStep === 1 && lookupError && (
          <div
            role="alert"
            className="bg-navy-900 border border-navy-700 rounded-2xl p-6 shadow-2xl text-center"
          >
            <p className="text-slate-200 text-sm font-semibold">
              연동 상태를 확인하지 못했습니다
            </p>
            <p className="text-slate-400 text-xs mt-2 leading-relaxed">
              서버 응답을 받지 못해 <b className="text-slate-300">이미 연동한 계좌가 있는지</b>
              알 수 없습니다. 없다고 단정하고 연동 화면을 다시 띄우면 같은 계좌를 또 만들게
              되므로 여기서 멈춥니다.
            </p>
            <p className="mt-3 rounded-lg bg-navy-950 px-3 py-2 text-xxs text-slate-500 break-all">
              {lookupError}
            </p>
            <p className="text-slate-500 text-xxs mt-3">
              서버가 잠들어 있으면 깨어나는 데 1~2분 걸립니다. 잠시 후 다시 시도해 주세요.
            </p>
            <div className="flex gap-2 mt-4">
              <button
                className="flex-1 py-2.5 rounded-lg bg-alpha-500 hover:bg-alpha-600
                           disabled:opacity-50 disabled:cursor-not-allowed
                           text-white text-sm font-semibold transition-colors"
                disabled={checking}
                onClick={() => { void goStep2() }}
              >{checking ? '확인 중…' : '다시 시도'}</button>
              <button
                className="px-4 py-2.5 rounded-lg bg-navy-800 hover:bg-navy-700
                           text-slate-300 text-sm transition-colors"
                onClick={() => { setLookupError(''); setLoginStep(1) }}
              >로그인으로</button>
            </div>
          </div>
        )}
        {loginStep === 2 && (
          <Step2Broker
            onNext={handleBrokerNext}
            /* 돌아간 곳에서 «되돌아올» 손잡이를 내밀 수 있게 이 길을 기억한다
               (조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ³ᵃ¹ᵃ). 2단계에 있었다는 것은 로그인을 마쳤다는 뜻이다. */
            onBack={() => { setCameBackFromBroker(true); setLoginStep(1) }}
            /* 고른 것을 이 화면이 들고 있다가 되돌아올 때 그대로 돌려준다
               (조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ³ᵃ¹ᵃ¹). 키는 넘기지 않는다 — 위 주석. */
            draft={brokerDraft}
            onDraftChange={setBrokerDraft}
            /* 쪽지를 들고 있는지는 이 화면만 안다 — 문구 판정은 순수 함수에 맡긴다. */
            doneNote={signupDoneNote({ justSignedUp, boardPending: supportBoardPending })}
          />
        )}
        {loginStep === (3 as 1 | 2 | 3) && (
          <Step3AccountPwd
            accountNo={connectedAccount}
            onNext={goMain}
            onBack={() => setLoginStep(2)}
          />
        )}
      </div>

      {/* Footer — 약관/개인정보는 홈페이지 정본, 고객센터는 네이버 톡톡 (2026-07-11 회장님 지시) */}
      <div className="absolute bottom-6 left-1/2 -translate-x-1/2 text-center">
        <p className="text-xxs text-slate-600">© 2026 핀큐AI. All rights reserved.</p>
        <div className="flex items-center justify-center gap-3 mt-1">
          <button
            className="text-xxs text-slate-600 hover:text-slate-400"
            onClick={() => openExternal('https://alphakai.cafe24.com/bbs/content.php?co_id=provision')}
          >이용약관</button>
          <span className="text-slate-700">·</span>
          <button
            className="text-xxs text-slate-600 hover:text-slate-400"
            onClick={() => openExternal('https://alphakai.cafe24.com/bbs/content.php?co_id=privacy')}
          >개인정보처리방침</button>
          <span className="text-slate-700">·</span>
          <button
            className="text-xxs text-slate-600 hover:text-slate-400"
            onClick={() => openExternal('https://talk.naver.com/ct/w4p219')}
          >고객센터</button>
        </div>
      </div>
    </div>
  )
}

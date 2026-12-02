/**
 * DailyLaunchModal — 매일 1회 최초 실행 안내/동의 팝업 (구 알파시스템 방식 재현)
 *
 * 회장님 지시: 매매/전략마다 법적 사전동의·이름 입력칸을 받지 말고, 하루에 딱 한 번
 * 프로그램 최초 실행 시 팝업 하나로 (1) 현재 매매중인 포트폴리오 개요를 보여주고
 * (2) 법적 수칙을 안내한 뒤 (3) '실행하기(예)/아니오'로 그날의 매매를 시작한다.
 *
 * 동작:
 * - localStorage 에 마지막 동의 '날짜(YYYY-MM-DD, 로컬)' 저장. 오늘과 다르면 표시.
 * - '실행하기(예)' → 오늘 날짜 기록 후 닫힘(그날 재표시 안 함).
 * - '아니오'      → 동의 없이는 매매화면 미사용 → 로그인 화면으로 복귀.
 * - 단, 매매 도중 «막힌 자리»(전략 등록·AI 추천)가 부른 창은 [나중에] 로 **창만 닫는다** —
 *   하던 일을 끊지 않는다. 동의가 없다는 사실은 등록 게이트가 그대로 막는다.
 *
 * ⚠️ 용어 규칙(컴플라이언스): '자동매매' 금지 → '시스템트레이딩'. 일임/자문/수익보장
 *    표현 금지. 신호·AI포착종목은 참고정보이며 매수/매도는 사용자가 직접 결정·실행.
 */
import { useState, useEffect, useRef } from 'react'
import { useAppStore } from '../../store/useAppStore'
import { instancePnlView, anyPnlSynced, launchOverviewCounts, launchOverviewEmptyView } from '../../lib/launchOverview'
import { scheduledPnlText, getScheduledConsent } from '../../api/backend'
import { CONSENT_KEY, consentDateKey, shouldShowDailyConsent } from '../../lib/consent'
import { dailyConsentView, dailyConsentFailNote, dailyConsentDeclineView, nextConsentOpen } from '../../lib/dailyConsentGate'
import type { DailyConsentOpenReason } from '../../lib/dailyConsentGate'
import { setVisibleInterval } from '../../lib/visibleInterval'
// ★자산군 이름은 이 창이 정하지 않는다★ (2026-09-26 · BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ ❸)
//   여기 지역 표(`ASSET_LABEL`)를 들고 있던 동안 `crypto` 한 칸이 메인 대시보드·폰과
//   갈렸다 — 같은 업뱄트 계좌가 이 창에서는 「코인(KR)」, 대시보드 표에서는 「코인 KR」.
//   모를지얰내지 않는 것(서버가 준 코드를 그대로 적는다)도 그 한 벌의 약속이다(§178).
import { assetClassLabel } from '../../lib/assetClassLabel'

// ★저장 키도 '오늘' 의 정의도 여기서 만들지 않는다(조각 ㋿¹³⁹)★ 이 창이 쓰고
//   `lib/consent.ts` 가 읽는 자리는 **하나**인데, 종전에는 여기가 로컬 날짜로 쓰고
//   저쪽이 UTC 날짜로 읽어 **매일 00:00~09:00 KST 에 하루 어긋났다.** 그 구간에 [예] 를
//   누른 고객은 이 창이 다시 뜨지 않는데도 전략 등록에서 「오늘의 매매 동의가 필요합니다」로
//   거절당했다. 두 벌을 한 벌로 모은다 — 한국 PC 는 로컬=KST 라 저장 동작이 종전과 같다.
//   화면에 찍히는 날짜(아래 안내줄)도 같은 함수를 써야 「오늘」의 기준이 하나로 남는다.

// 자산군 → 짧은 한글 배지
// ★이 창에서 배지는 «이 줄이 어느 시장인가» 를 말하는 유일한 표시다★ 아래 목록은
//   여러 자산군의 계좌를 한 줄씩 섞어 보여주고, 이름은 브로커 이름이라 시장을
//   말하지 않는다(`업비트 실계좌` · `바이낸스 현물 실계좌`).
//   그런데 여기만 `crypto`(업비트·빗썸·코인원 — **원화 정산**)와
//   `spot`(바이낸스/바이비트 현물·Coinbase·Kraken·KuCoin — **USDT 정산**)에
//   **똑같이 '코인'** 을 줬다. 두 줄의 손익은 바로 옆에서 `₩` 와 `$` 로 갈려 찍히는데
//   (`scheduledPnlText`) 배지는 같은 글자라, 왜 통화가 다른지 읽을 자리가 없었다.

export default function DailyLaunchModal() {
  const instances = useAppStore((s) => s.instances)
  const instancesLoaded = useAppStore((s) => s.instancesLoaded)
  const setScreen = useAppStore((s) => s.setScreen)
  const setLoginStep = useAppStore((s) => s.setLoginStep)

  // ★«열렸는가» 만이 아니라 «어떻게 열렸는가» 를 들고 있는다(조각 ㋐-3′ᵃ¹ᵖ¹ˢ¹ᵈ²¹¹¹ᵃ¹ᐟᐟᵍ″¹)★
  //   [아니오] 가 로그인으로 보낼지 창만 닫을지가 여기서 갈린다. `boolean` 두 개로 나누면
  //   둘 다 참인 상태가 생기고 그때 무엇을 할지 또 정해야 한다 — 하나로 둔다.
  const [open, setOpen] = useState<DailyConsentOpenReason | null>(null)
  const visible = open !== null

  // ── 감사기록에 실제로 적히는 동의 문구 (조각 ㋐-3′ᵃ¹ᵖ¹ˢ¹ᵈ²¹¹¹ᵃ¹) ──────────────
  // ★PC 는 이 문장을 **한 번도 그린 적이 없었다**★ `getScheduledConsent()` 는 앱 전체에
  //   호출자가 0건이었는데, 등록 다섯 곳이 `consent_accepted: true` 를 보내고 백엔드는
  //   그때마다 `LEGAL_CONSENT_TEXT` 를 `user_consent_text` 로 영속한다. 안 보여 준 문서에
  //   동의했다고 적는 것은 §178 이 금하는 위장이다 — 그래서 여기서 읽어 보여 준다.
  //   판정(무엇을 그릴지·동의를 받을지)은 이 파일에 두지 않는다 → `lib/dailyConsentGate.ts`.
  const [consentText, setConsentText] = useState<string | null>(null)
  const [consentErr, setConsentErr] = useState<string | null>(null)
  // 재조회 방아쇠. 실패는 사실상 망 장애·백엔드 콜드스타트라 **잠시 뒤면 읽힌다** —
  // 옛 폰 화면이 그랬듯 «다시 읽을 길» 이 없으면 그 한 줄에 갇힌다.
  const [consentEpoch, setConsentEpoch] = useState(0)

  // 이 세션에서 [예] 를 누른 날짜. 저장이 실패해도 채워진다 — 아래 주기 확인이
  // 창을 되살려 고객을 가두지 않게 하는 유일한 근거다.
  const acceptedInSession = useRef<string | null>(null)

  // 오늘 동의 여부 확인 — ★마운트 때 한 번이 아니라 «날이 바뀌면» 다시 본다★
  //   이 창은 `screen === 'main'` 인 동안 계속 붙어 있다. 종전에는 `useEffect(..., [])`
  //   라 밤새 켜 둔 PC 가 자정을 넘겨도 창이 다시 뜨지 않았고, 그때부터 전략 등록이
  //   「오늘의 매매 동의가 필요합니다」로 거절당하는데 동의를 줄 창이 없었다
  //   (판정 근거는 `lib/consent.ts shouldShowDailyConsent` 주석).
  //   가려져 있으면 멈추는 타이머를 쓴다 — 저사양 PC 에서 도는 폴링을 늘리지 않는다.
  useEffect(() => {
    const check = () => {
      let stored: string | null = null
      try {
        stored = localStorage.getItem(CONSENT_KEY)
      } catch {
        stored = null
      }
      if (shouldShowDailyConsent({
        storedDate: stored,
        acceptedInSession: acceptedInSession.current,
        today: consentDateKey(),
      // ★이미 열려 있으면 이유를 덮어쓰지 않는다★ 이 확인은 1분마다 돌고 동의하기 전에는
      //   계속 참이다. 그냥 `'launch'` 를 넣으면, 막힌 자리가 열어 준 창이 60초 뒤에
      //   조용히 「첫 화면 창」으로 바뀌어 [나중에] 가 다시 로그아웃 버튼이 된다.
      })) setOpen((cur) => nextConsentOpen(cur, 'launch'))
    }
    check()
    // 1분에 한 번. 날짜 한 글자 비교라 비용이 없고, 자정 직후 최대 1분 안에 창이 온다.
    return setVisibleInterval(check, 60_000)
  }, [])

  // 막힌 자리에서 「지금 열어 달라」고 부른 경우 — ★기다리게 하지 않는다★
  //   위 타이머는 자정이 지나도 **최대 60초** 뒤에야 창을 띄운다. 그 사이 전략을 걸려던
  //   고객은 「오늘의 매매 동의가 필요합니다」라는 거절만 받고 동의를 줄 창이 없다.
  //   그래서 거절한 그 자리(`AIRecommendations` · `StrategyForm`)가 `askDailyConsent()` 로
  //   이 창을 부른다. 판정은 부르는 쪽이 이미 했다(오늘 동의가 없다는 것을 거기서 읽었다)
  //   — 여기서 다시 재면 두 벌이 되므로 부르면 연다.
  //   ★타이머와 달리 여기서는 `acceptedInSession` 을 보지 않는다★ 저장이 막힌 PC 에서
  //   [예] 를 눌러도 `consentedToday` 는 계속 `false` 라 등록이 거절되는데, 그때 창까지
  //   막으면 고객은 이유도 길도 없이 갇힌다. 창은 사람이 누른 그 순간에만 열리므로
  //   되살아나 가두는 일(타이머가 막았던 것)은 여기서 생기지 않는다.
  const askEpoch = useAppStore((s) => s.dailyConsentAskEpoch)
  useEffect(() => {
    if (askEpoch > 0) setOpen((cur) => nextConsentOpen(cur, 'ask'))
  }, [askEpoch])

  // 창이 뜰 때만 읽는다(오늘 이미 동의했으면 조회도 하지 않는다). 성공하면 그 뒤로는
  // 읽지 않는다 — 폴링이 아니라 [다시 읽기] 로만 다시 온다.
  useEffect(() => {
    if (!visible) return
    let alive = true
    setConsentErr(null)
    getScheduledConsent()
      .then((r) => { if (alive) setConsentText(r?.text ?? '') })
      .catch((e) => { if (alive) setConsentErr(dailyConsentFailNote(e)) })
    return () => { alive = false }
  }, [visible, consentEpoch])

  if (!visible) return null

  const consentView = dailyConsentView({ text: consentText, loadError: consentErr })
  // 거절 버튼이 무엇을 할지 — 판정은 `lib/dailyConsentGate.ts` 한 곳에 있다.
  const declineView = dailyConsentDeclineView(open)

  // 포트폴리오 개요 — 실데이터(스토어 인스턴스)만, 없으면 정직하게 안내.
  // ★세는 것은 인스턴스 수·가동 수뿐이다★ '전략 N개' 는 `runningStrategies` 를
  //   채우는 곳이 앱 어디에도 없어 전략이 돌고 있어도 늘 0 이었다 — 그래서 뺐다(§178).
  const { running: runningCount } = launchOverviewCounts(instances)
  // ★'못 읽음' 을 '없음' 으로 말하지 않는다(§178)★ 이 창은 `screen === 'main'` 즉시 뜨고
  //   목록은 `useInstanceHydrate` 조회가 성공한 **뒤에야** 채워진다 — 그 전에 '없습니다' 라고
  //   하면 계좌를 걸어 둔 고객이 하루의 첫 화면에서 '지워졌다' 로 읽는다. 판정·문구는 새로
  //   만들지 않고 `launchOverview.ts` 한 벌을 그대로 부른다(조각 ㋿⁹⁴).
  const listView = launchOverviewEmptyView({ count: instances.length, loaded: instancesLoaded })
  // 손익 스냅샷(instance_sync)을 한 건이라도 받았는가 — 안내 한 줄을 낼지 정한다.
  const pnlReceived = anyPnlSynced(instances)

  const handleYes = () => {
    // ★버튼이 잠겨 있어도 한 번 더 본다★ 동의 기록은 되돌릴 수 없다 —
    //   문구를 못 읽은 채로는 「동의했다」를 남기지 않는다.
    if (!consentView.canAccept) return
    // 저장보다 **먼저** 세션 기록을 남긴다 — 저장이 던져도 주기 확인이 창을 되살리지 않는다.
    acceptedInSession.current = consentDateKey()
    try {
      localStorage.setItem(CONSENT_KEY, consentDateKey())
    } catch {
      /* 저장 실패해도 진행은 허용 (세션 내 재표시 방지는 acceptedInSession 이 맡는다) */
    }
    setOpen(null)
  }

  const handleNo = () => {
    // 하루의 첫 화면이면 종전대로 — 동의 없이는 매매화면을 쓸 수 없으므로 로그인으로 복귀.
    // 막힌 자리가 부른 창이면 **창만 닫는다** — 고객이 하던 일(가동 중인 계좌 보기)을
    // 끊지 않는다. 동의를 안 한 사실은 등록 게이트가 그대로 막는다(판정 0줄 변경).
    setOpen(null)
    if (!declineView.toLogin) return
    setLoginStep(1)
    setScreen('login')
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center">
      {/* Backdrop — 클릭으로 닫히지 않음(반드시 예/아니오 선택) */}
      <div className="absolute inset-0 bg-black/80 backdrop-blur-sm" />

      <div className="relative z-10 w-[35rem] max-h-[92vh] flex flex-col bg-navy-900 border border-alpha-500/40 rounded-2xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-6 py-3.5 border-b border-navy-700 shrink-0 bg-gradient-to-r from-alpha-500/15 to-transparent">
          <div className="flex items-center gap-2">
            <span className="text-xl font-black text-alpha-400">FINQ</span>
            <span className="text-base font-bold text-bright">AI · 오늘의 매매 시작</span>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            {consentDateKey()} · 하루 1회 안내입니다. 아래 내용을 확인하고 시작하세요.
          </p>
        </div>

        {/* Body */}
        <div className="px-6 py-4 space-y-4 overflow-y-auto">
          {/* ── 현재 포트폴리오 개요 ─────────────────────────────── */}
          <section>
            <h3 className="text-sm font-bold text-bright mb-1.5 flex items-center gap-1.5">
              📊 현재 매매 포트폴리오
            </h3>
            {listView.kind !== 'ready' ? (
              <div className="text-sm text-slate-500 bg-navy-950 border border-navy-700 rounded-lg px-4 py-3 break-keep leading-relaxed">
                {listView.text}
              </div>
            ) : (
              <>
                <div className="text-sm text-slate-300 mb-2">
                  총 <b className="text-bright">{instances.length}</b>개 인스턴스 ·
                  가동 <b className="text-profit">{runningCount}</b>개
                </div>
                {!pnlReceived && (
                  <p className="text-xxs text-slate-500 mb-2 break-keep leading-relaxed">
                    오늘 손익은 계좌 동기화가 끝나면 표시됩니다 — 아직 받지 못했습니다.
                  </p>
                )}
                <ul className="space-y-1.5 max-h-44 overflow-y-auto">
                  {instances.map((i) => {
                    const pnl = instancePnlView(i)
                    return (
                      <li
                        key={i.id}
                        className="flex items-center justify-between gap-3 bg-navy-950 border border-navy-700 rounded-lg px-3 py-2"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-sm font-medium text-bright truncate">{i.name}</span>
                          <span className="text-xxs px-1.5 py-0.5 rounded bg-navy-700 text-slate-300 shrink-0">
                            {assetClassLabel(i.assetClass) || '기타'}
                          </span>
                          <span
                            className={`text-xxs px-1.5 py-0.5 rounded shrink-0 ${
                              i.isMock ? 'bg-warn/20 text-warn' : 'bg-alpha-500/20 text-alpha-300'
                            }`}
                          >
                            {i.isMock ? '모의' : '실전'}
                          </span>
                        </div>
                        <div className="text-right shrink-0">
                          {/* 못 받은 값에 숫자를 만들어 넣지 않는다 — 초록 '+0' 은 집계 결과처럼 읽힌다 */}
                          {/* ★단위를 자산군에서 판정한다★ `pnl` 은 계좌의 정산 통화 그대로 온다
                              (`instance_sync_engine.py:110` 이 브로커 잔고의 `total_pnl` 을 그대로
                              싣는다 — 미국주식=USD · 글로벌 현물/선물=USDT · 국내=KRW). 그런데 이 줄은
                              `toLocaleString()` 뿐이라 ① 단위가 없어 `+45`(달러)와 `+1,234,567`(원)이
                              한 열에 나란히 찍혔고 ② 기본 소수 3자리라 $12.3456 이 `+12.346` 처럼
                              달러에 없는 자릿수로 찍혔다. 이 창은 여러 자산군의 계좌를 **한 목록에 섞어**
                              보여주는 유일한 화면이라(바로 옆 배지가 '미국주식'·'코인선물' 을 말한다)
                              그 열이 어느 통화인지 고객이 알 방법이 없었다.
                              ★1센트 미만은 그대로 `$0.00` 이다★ `paperMoney` 의 달러 2자리 규약이고
                              예약매매 손익·모의투자가 쓰는 것과 같다 — 여기서 다르게 만들지 않는다.
                              표기를 새로 만들지 않는다 — 예약매매 손익이 쓰는 `scheduledPnlText` 한 벌
                              그대로다(`backend.ts:3040`, 같은 자산군 판정 · 부호도 그 함수가 붙인다). */}
                          {pnl.kind === 'value' ? (
                            <div className={`text-sm font-mono font-semibold ${pnl.up ? 'text-profit' : 'text-loss'}`}>
                              {scheduledPnlText(pnl.profit, i.assetClass)}
                            </div>
                          ) : (
                            <div className="text-xxs text-slate-500">손익 수신 대기</div>
                          )}
                          <div className="text-xxs text-slate-500">
                            {i.status === 'running' ? '가동중' : '대기'}
                          </div>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              </>
            )}
          </section>

          {/* ── 법적 수칙 안내 (컴팩트·줄정렬: flex 행잉인덴트 + break-keep 로 한국어 단어 유지) ── */}
          <section>
            <h3 className="text-sm font-bold text-bright mb-1.5 flex items-center gap-1.5">
              ⚖️ 이용 전 법적 안내
            </h3>
            <ul className="text-xxs text-slate-300 leading-snug space-y-1 bg-navy-950 border border-navy-700 rounded-lg px-3 py-2.5 break-keep">
              <li className="flex gap-1.5">
                <span className="text-slate-500 shrink-0">•</span>
                <span>본 서비스(핀큐AI)는 사용자가 <b className="text-slate-200">사전에 설정한 전략</b>을 실행하는 <b className="text-slate-200">시스템트레이딩 도구</b>입니다.</span>
              </li>
              <li className="flex gap-1.5">
                <span className="text-slate-500 shrink-0">•</span>
                <span>매매 신호·AI 포착종목은 <b className="text-slate-200">참고 정보</b>이며, 매수·매도 여부는 <b className="text-slate-200">사용자 본인이 직접 결정·실행</b>합니다.</span>
              </li>
              <li className="flex gap-1.5">
                <span className="text-slate-500 shrink-0">•</span>
                <span>모든 투자 판단과 그 <b className="text-slate-200">결과(수익·손실)는 전적으로 사용자 본인의 책임</b>입니다.</span>
              </li>
              <li className="flex gap-1.5">
                <span className="text-slate-500 shrink-0">•</span>
                <span><b className="text-slate-200">원금 손실</b>이 발생할 수 있으며, <b className="text-slate-200">과거 수익률이 미래 수익을 보장하지 않습니다.</b></span>
              </li>
              <li className="flex gap-1.5">
                <span className="text-slate-500 shrink-0">•</span>
                <span>본 프로그램은 <b className="text-slate-200">투자자문·투자일임 서비스가 아닙니다.</b></span>
              </li>
            </ul>
            {/* ── 감사기록에 그대로 남는 동의 문구 ────────────────────────
                ★위 다섯 줄과 다른 글이다★ 위는 우리가 쓴 이용 안내이고, 아래는 등록 때마다
                서명·시각과 묶여 서버에 영속되는(`user_consent_text`) **바로 그 문장**이다.
                종전에는 PC 어디에도 이 문장이 없었다. 문서 칸에는 문서만 넣고, 못 읽었으면
                사유는 칸 밖에 따로 적는다(§178). */}
            <div className="mt-2.5">
              <p className="text-xxs text-slate-400 mb-1 break-keep">
                아래 문장이 <b className="text-slate-200">동의 기록에 그대로 남습니다.</b>
              </p>
              {consentView.body ? (
                <p className="text-xxs text-slate-300 leading-relaxed bg-navy-950 border border-navy-700 rounded-lg px-3 py-2.5 break-keep whitespace-pre-wrap">
                  {consentView.body}
                </p>
              ) : (
                <div className="text-xxs text-slate-400 leading-relaxed bg-navy-950 border border-amber-500/40 rounded-lg px-3 py-2.5 break-keep">
                  <div>{consentView.failNote ?? consentView.blockReason}</div>
                  {consentView.canRetry && (
                    <button
                      onClick={() => setConsentEpoch((n) => n + 1)}
                      className="mt-1.5 px-2.5 py-1 text-xxs text-slate-200 border border-navy-600 rounded-md hover:bg-navy-800 transition-colors"
                    >
                      다시 읽기
                    </button>
                  )}
                </div>
              )}
            </div>
            <p className="text-xxs text-slate-500 mt-1.5 break-keep leading-relaxed">
              ‘실행하기’를 누르면 위 내용에 동의하고 <b className="text-slate-300">오늘 하루</b>의 매매를 시작합니다.
              <br />
              <span className="text-slate-600">(동의는 하루 1회, 자정 이후 다시 안내됩니다.)</span>
            </p>
          </section>
        </div>

        {/* Footer */}
        {/* ★못 읽었으면 동의를 받지 않는다★ 다만 [아니오] 는 늘 열려 있어 고객이 창에
            갇히지 않는다 — 문구를 못 읽는 상황은 백엔드에 닿지 못한 상황이라
            매매화면 자체가 쓸 수 없는 때다. */}
        <div className="px-6 py-3 border-t border-navy-700 bg-navy-950/50 shrink-0">
          {consentView.blockReason && (
            <p className="text-xxs text-amber-300/90 mb-2 break-keep leading-relaxed">
              {consentView.blockReason}
            </p>
          )}
          {/* 닫기만 하는 경우에는 «닫아도 등록은 계속 막힌다» 를 반드시 적는다(§178) */}
          {declineView.note && (
            <p className="text-xxs text-slate-400 mb-2 break-keep leading-relaxed">
              {declineView.note}
            </p>
          )}
          <div className="flex items-center justify-end gap-3">
            <button
              onClick={handleNo}
              className="px-5 py-2 text-sm text-slate-300 border border-navy-600 rounded-lg hover:bg-navy-800 transition-colors"
            >
              {declineView.label}
            </button>
            <button
              onClick={handleYes}
              disabled={!consentView.canAccept}
              className="px-6 py-2 text-sm font-bold text-white bg-alpha-500 hover:bg-alpha-400 rounded-lg transition-colors shadow-lg shadow-alpha-500/20 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-alpha-500"
            >
              동의하고 실행하기
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

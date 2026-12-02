/**
 * BootProgress — 데스크톱 부팅 단계별 진행 상황 토스트 (v16 — 2026-05-21)
 *
 * Electron main process 의 boot:progress IPC 이벤트를 받아 우측 하단 토스트로 표시.
 *
 * 사용자가 EXE 실행 → 자동으로 일어나는 일들 (OCX 등록, Bridge 가동, 인스턴스 자동 시작 등)
 * 을 시각적으로 보여줘서 "왜 화면이 멈춰있나?" 같은 의문 해소.
 *
 * 자동 사라짐 판정은 `src/lib/bootProgressState.ts` 가 이벤트 목록 전체를 보고 낸다 —
 * 부팅이 아직 진행중이거나 실패한 단계가 있으면 사라지지 않는다(고객이 닫아야 한다).
 */
import { useEffect, useRef, useState } from 'react'
import { bootAutoHideMs, mergeBootEvent, type BootEvent } from '../../lib/bootProgressState'
import { isRendererBootStep, subscribeBootHydrateRearm, subscribeBootSteps } from '../../lib/bootProgressBus'
import { canRetryBootStep, runBootStepRetry, subscribeBootStepRetries } from '../../lib/bootStepRetry'
import { clearMainBootRetries, syncMainBootRetry } from '../../lib/mainBootRetry'

const STEP_LABEL: Record<string, string> = {
  ocx_check: '🔌 키움 OCX',
  bridge_start: '🌉 Bridge 서버',
  hydrate: '📥 인스턴스 동기화',
  auto_start: '⚡ 자동 시작',
  boot_complete: '✅ 부팅 완료',
}

const STATUS_ICON: Record<BootEvent['status'], string> = {
  pending: '⏳',
  ok: '✅',
  fail: '❌',
  skip: '⏭',
}

const STATUS_COLOR: Record<BootEvent['status'], string> = {
  pending: 'text-blue-400 border-blue-500/40',
  ok: 'text-profit border-profit/40',
  fail: 'text-loss border-loss/40',
  skip: 'text-slate-400 border-slate-500/40',
}

export default function BootProgress() {
  const [events, setEvents] = useState<BootEvent[]>([])
  // 고객이 ✕ 를 누른 것과, 부팅이 끝나 저절로 숨은 것을 구분한다.
  // 저절로 숨은 뒤에 실패가 오면 다시 띄우지만, 직접 닫은 것은 다시 띄우지 않는다.
  const [dismissed, setDismissed] = useState(false)
  // 다시 부를 수 있는 단계들(조각 ㋖). 등록이 없는 단계에는 버튼을 그리지 않는다 —
  // 눌러도 아무 일이 안 일어나는 버튼은 '다시 해 볼 수 있다' 는 거짓말이다(§178).
  const [retryable, setRetryable] = useState<string[]>([])
  const [autoHidden, setAutoHidden] = useState(false)
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  // 로그인 경계를 넘었다(조각 ㋘). 다음 렌더러 단계가 올 때까지만 참이다.
  const rearmedRef = useRef(false)

  useEffect(() => {
    const api = (window as any).electronAPI
    if (!api?.onBootProgress) return

    const off = api.onBootProgress((event: BootEvent) => {
      setEvents((prev) => mergeBootEvent(prev, event))
      // main 이 올린 단계(키움 OCX · Bridge)는 main 만 다시 부를 수 있다 — 실패한 것만
      // '다시 부르는 법' 으로 등록해 둔다(조각 ㋗).
      syncMainBootRetry(event, api)
    })
    return () => {
      off?.()
      clearMainBootRetries()
    }
  }, [])

  // main 이 안 보내는 단계(인스턴스 동기화·자동 시작)는 렌더러가 같은 목록에 얹는다.
  // 붙는 즉시 그동안 쌓인 것을 받으므로 마운트 순서와 무관하다.
  useEffect(() => subscribeBootSteps((event) => {
    // 재로그인 뒤 **실제로 할 말이 생겼을 때만** 다시 띄운다(조각 ㋘). 로그아웃했다는
    // 이유만으로 되살리면 앞 세션에 닫아 둔 토스트가 아무 새 소식 없이 다시 뜬다.
    if (rearmedRef.current && isRendererBootStep(event.step)) {
      rearmedRef.current = false
      setDismissed(false)
      setAutoHidden(false)
    }
    setEvents((prev) => mergeBootEvent(prev, event))
  }), [])

  // 로그아웃/세션 만료 — 앞 세션의 렌더러 줄(인스턴스 동기화·자동 시작)은 이번 로그인의
  // 결과가 아니다. 지우고, 다음 소식이 오면 닫아 둔 토스트를 다시 연다(조각 ㋘).
  useEffect(() => subscribeBootHydrateRearm(() => {
    rearmedRef.current = true
    setEvents((prev) => prev.filter((e) => !isRendererBootStep(e.step)))
  }), [])

  // 실패한 단계를 고객이 직접 다시 부를 수 있는지는 올린 쪽이 등록한다(단방향 publish 라
  // 이벤트에는 실어 보낼 수 없다). 붙는 즉시 현재 목록을 받는다.
  useEffect(() => subscribeBootStepRetries(setRetryable), [])

  // 숨김 판정은 '방금 온 이벤트' 가 아니라 **목록 전체**를 보고 낸다.
  // 앞 단계 하나가 ok 라고 치우면, 바로 뒤에 오는 Bridge 결과를 고객이 못 본다.
  useEffect(() => {
    if (hideTimer.current) {
      clearTimeout(hideTimer.current)
      hideTimer.current = null
    }
    const ms = bootAutoHideMs(events)
    if (ms === null) {
      // 진행중이거나 실패했다 — 이미 숨었더라도 다시 띄운다.
      setAutoHidden(false)
      return
    }
    hideTimer.current = setTimeout(() => setAutoHidden(true), ms)
    return () => {
      if (hideTimer.current) {
        clearTimeout(hideTimer.current)
        hideTimer.current = null
      }
    }
  }, [events])

  if (dismissed || autoHidden || events.length === 0) return null

  // 안내 문구도 실제 동작을 따라간다 — 안 사라질 것을 '사라진다' 고 적지 않는다.
  const willAutoHide = bootAutoHideMs(events) !== null
  // 안내 문구도 화면에 실제로 그려진 버튼이 있을 때만 그것을 가리킨다.
  const hasRetryButton = events.some((e) => canRetryBootStep(e, retryable))

  return (
    <div className="fixed bottom-4 right-4 z-50 w-80 bg-navy-900/95 border border-navy-700 rounded-xl shadow-2xl backdrop-blur-sm">
      <div className="flex items-center justify-between px-4 py-2 border-b border-navy-700">
        <div className="text-xs font-semibold text-slate-200">시스템 자동 시작</div>
        <button
          onClick={() => setDismissed(true)}
          className="text-slate-500 hover:text-slate-200 text-xs"
        >
          ✕
        </button>
      </div>
      <div className="px-4 py-2 space-y-1.5 max-h-60 overflow-y-auto">
        {events.map((e, i) => (
          <div
            key={`${e.step}-${i}`}
            className={`flex items-start gap-2 text-xxs px-2 py-1.5 rounded border ${STATUS_COLOR[e.status]} bg-navy-950/50`}
          >
            <span className="text-base leading-none mt-0.5">{STATUS_ICON[e.status]}</span>
            <div className="flex-1 min-w-0">
              <div className="font-medium text-slate-200 truncate">
                {STEP_LABEL[e.step] ?? e.step}
              </div>
              {e.message && (
                <div className="text-slate-500 mt-0.5 break-words">{e.message}</div>
              )}
              {canRetryBootStep(e, retryable) && (
                <button
                  onClick={() => runBootStepRetry(e.step)}
                  className="mt-1.5 px-2 py-1 rounded border border-slate-600 text-slate-200 hover:bg-navy-800"
                >
                  🔄 다시 시도
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
      <div className="px-4 py-2 border-t border-navy-700 text-xxs text-slate-500 text-center">
        {willAutoHide
          ? '💡 이 알림은 첫 실행 시 자동 표시됩니다 (5초 후 사라짐)'
          : hasRetryButton
            ? '💡 실패한 단계는 [다시 시도] 로 다시 부르거나 ✕ 로 닫아 주세요'
            : '💡 부팅이 끝나면 사라집니다 — 실패한 단계는 ✕ 로 직접 닫아 주세요'}
      </div>
    </div>
  )
}

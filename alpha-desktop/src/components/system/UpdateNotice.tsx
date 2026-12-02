/**
 * UpdateNotice — 인앱 자동 업데이트 팝업 (#40)
 *
 * electron main(autoUpdater)이 보내는 updater:event 를 듣고 우하단에 팝업을 띄운다.
 *  - available  : "핀큐AI 신규 업데이트가 있습니다 (vX) — 다운로드 중..."
 *  - progress   : 진행률 % + 예상 소요시간(초)
 *  - downloaded : "다운로드 완료 — 지금 재시작하면 적용됩니다" + [지금 재시작] 버튼
 *  - error      : "업데이트를 내려받지 못했습니다" + 사유 그대로 + [다시 시도]·[직접 내려받기]
 *  - none       : 최신 버전 — 고객이 직접 물었을 때만 보여준다(평소엔 조용히).
 * 타이틀바의 버전 배지가 'finq:update-check' 이벤트를 던지면 여기서 확인을 시작한다
 * (확인 결과를 말하는 자리가 두 곳으로 갈리지 않게 이 팝업 하나로 모은다).
 * 재시작은 electronAPI.installUpdate() → main 이 quitAndInstall.
 * (미설치 시에도 앱을 종료하면 autoInstallOnAppQuit 으로 다음 실행에 자동 적용.)
 *
 * §178 — 실패를 성공처럼 덮지 않는다. 사유는 electron-updater 가 준 문장을 그대로 띄우고,
 * 지어내지 않는다. 자동 업데이트가 막혀도 앱 자체는 계속 쓸 수 있다는 점을 함께 말한다.
 */
import { useEffect, useRef, useState } from 'react'

type Phase = 'available' | 'progress' | 'downloaded' | 'error' | 'none'
interface UpdaterEvent {
  phase: Phase
  version?: string
  percent?: number
  etaSeconds?: number
  bytesPerSecond?: number
  message?: string
  currentVersion?: string
  downloadUrl?: string
}

interface AppInfo {
  version: string
  downloadUrl: string
  updaterEnabled: boolean
}

interface UpdaterApi {
  onUpdater?: (cb: (e: UpdaterEvent) => void) => () => void
  installUpdate?: () => void
  retryUpdate?: () => void
  openExternal?: (url: string) => void
  getAppInfo?: () => Promise<AppInfo>
}

/** 타이틀바 버전 배지 → 이 팝업. 확인을 시작시키는 유일한 통로. */
export const UPDATE_CHECK_EVENT = 'finq:update-check'

function api(): UpdaterApi | undefined {
  return (window as unknown as { electronAPI?: UpdaterApi }).electronAPI
}

function fmtEta(sec?: number): string {
  if (sec == null || !isFinite(sec)) return ''
  if (sec < 60) return `약 ${sec}초`
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `약 ${m}분${s ? ` ${s}초` : ''}`
}

export default function UpdateNotice() {
  const [ev, setEv] = useState<UpdaterEvent | null>(null)
  const [dismissed, setDismissed] = useState(false)
  // '다시 시도' 를 누른 뒤 응답이 올 때까지. 응답이 아예 안 오는 경우를 대비해 타이머로 푼다.
  const [retrying, setRetrying] = useState(false)
  // 고객이 직접 눌러 확인한 뒤에만 '최신 버전입니다' 를 띄운다(평소 조용한 동작을 바꾸지 않는다).
  const [askedByUser, setAskedByUser] = useState(false)
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  // main 이 답한 실제 버전·다운로드 주소. 응답이 아예 없을 때 사유와 함께 띄운다.
  const info = useRef<AppInfo | null>(null)

  useEffect(() => {
    const a = api()
    if (!a?.onUpdater) return
    const off = a.onUpdater((e) => {
      setEv(e)
      setRetrying(false)
      if (retryTimer.current) { clearTimeout(retryTimer.current); retryTimer.current = null }
      if (e.phase !== 'none') setDismissed(false)
    })
    return off
  }, [])

  useEffect(() => {
    void api()?.getAppInfo?.().then((i) => { info.current = i }).catch(() => { /* 구버전 main */ })
  }, [])

  // 타이틀바 버전 배지가 던지는 확인 요청.
  useEffect(() => {
    const onAsk = () => startCheck()
    window.addEventListener(UPDATE_CHECK_EVENT, onAsk)
    return () => window.removeEventListener(UPDATE_CHECK_EVENT, onAsk)
    // setter·ref 만 쓰므로 startCheck 는 렌더마다 바뀌어도 동작이 같다 — 한 번만 건다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => () => { if (retryTimer.current) clearTimeout(retryTimer.current) }, [])

  // 확인 시작 — '다시 시도' 버튼과 타이틀바 배지가 같은 길을 쓴다.
  // §178: 응답이 없으면 조용히 사라지지 않고 '응답이 없었다' 는 사실을 그대로 말한다.
  function startCheck() {
    const a = api()
    setAskedByUser(true)
    setDismissed(false)
    if (!a?.retryUpdate) {
      // 구버전 preload — 앱 안에서 확인할 수단이 없다. 없는 기능을 있는 척하지 않는다.
      setRetrying(false)
      setEv({
        phase: 'error',
        message: '이 버전에서는 앱 안에서 업데이트를 확인할 수 없습니다.',
        currentVersion: info.current?.version,
        downloadUrl: info.current?.downloadUrl,
      })
      return
    }
    if (info.current && info.current.updaterEnabled === false) {
      // 개발 실행에서는 autoUpdater 가 아예 꺼져 있다 — 30초 기다리게 두지 않는다.
      setRetrying(false)
      setEv({
        phase: 'error',
        message: '개발 실행에서는 자동 업데이트가 꺼져 있습니다.',
        currentVersion: info.current?.version,
        downloadUrl: info.current?.downloadUrl,
      })
      return
    }
    setRetrying(true)
    a.retryUpdate()
    if (retryTimer.current) clearTimeout(retryTimer.current)
    retryTimer.current = setTimeout(() => {
      setRetrying(false)
      setEv({
        phase: 'error',
        message: '업데이트 확인 요청에 30초 동안 응답이 없었습니다.',
        currentVersion: info.current?.version,
        downloadUrl: info.current?.downloadUrl,
      })
    }, 30_000)
  }

  // 확인하는 동안에도 화면에 답이 있어야 한다 — 눌렀는데 아무 일도 안 일어나면
  // 고객은 버튼이 죽은 줄 안다.
  if (retrying && !ev) {
    return (
      <div className="fixed bottom-4 right-4 z-[120] w-80 max-w-[92vw] bg-navy-900 border border-alpha-500/50 rounded-xl shadow-2xl p-4">
        <div className="text-sm font-bold text-slate-100">업데이트를 확인하는 중입니다...</div>
        <div className="text-xxs text-slate-400 mt-1">
          지금 쓰시는 버전{info.current?.version ? ` (v${info.current.version})` : ''}은 그대로 쓸 수 있습니다.
        </div>
      </div>
    )
  }

  if (!ev || dismissed) return null
  // 평소(자동 확인)에 최신이면 아무것도 띄우지 않는다 — 고객이 직접 물었을 때만 답한다.
  if (ev.phase === 'none' && !askedByUser) return null

  const restart = () => api()?.installUpdate?.()
  const retry = () => startCheck()
  const openDownloadPage = () => {
    if (!ev.downloadUrl) return
    api()?.openExternal?.(ev.downloadUrl)
  }

  const isError = ev.phase === 'error'
  const isNone = ev.phase === 'none'
  const downloaded = ev.phase === 'downloaded'
  const percent = ev.phase === 'progress' ? Math.min(100, Math.max(0, ev.percent ?? 0)) : downloaded ? 100 : 0

  const borderColor = isError ? 'border-amber-500/60' : 'border-alpha-500/50'
  const icon = isError ? '⚠️' : isNone ? '✅' : '🚀'

  return (
    <div className={`fixed bottom-4 right-4 z-[120] w-80 max-w-[92vw] bg-navy-900 border ${borderColor} rounded-xl shadow-2xl p-4`}>
      <div className="flex items-start gap-2">
        <span className="text-lg leading-none">{icon}</span>
        <div className="flex-1 min-w-0">
          {isError ? (
            <>
              <div className="text-sm font-bold text-slate-100">
                업데이트를 내려받지 못했습니다
              </div>
              {/* 사유는 지어내지 않고 받은 문장 그대로 (§178). */}
              <div className="text-xxs text-amber-300/90 mt-1 break-words">
                {ev.message?.trim() || '사유를 알 수 없습니다.'}
              </div>
              <div className="text-[0.625rem] text-slate-500 mt-1.5">
                지금 쓰시는 버전{ev.currentVersion ? ` (v${ev.currentVersion})` : ''}은 그대로 쓸 수 있습니다.
                {ev.downloadUrl ? ' 계속 안 되면 아래에서 직접 받아 설치하세요.' : ''}
              </div>
            </>
          ) : isNone ? (
            <>
              <div className="text-sm font-bold text-slate-100">
                최신 버전을 쓰고 계십니다{ev.currentVersion ? ` (v${ev.currentVersion})` : ''}
              </div>
              <div className="text-xxs text-slate-400 mt-1">새 업데이트가 없습니다.</div>
            </>
          ) : (
            <>
              <div className="text-sm font-bold text-slate-100">
                핀큐AI 신규 업데이트{ev.version ? ` (v${ev.version})` : ''}가 있습니다
              </div>
              {!downloaded ? (
                <div className="text-xxs text-slate-400 mt-1">
                  백그라운드로 다운로드 중입니다{ev.etaSeconds != null ? ` · 예상 ${fmtEta(ev.etaSeconds)}` : ''}
                </div>
              ) : (
                <div className="text-xxs text-slate-400 mt-1">
                  다운로드 완료 — 지금 재시작하면 즉시 적용됩니다(수 초 소요). 나중에 눌러도 다음 실행 때 자동 적용됩니다.
                </div>
              )}

              {/* 진행바 */}
              <div className="h-1.5 w-full bg-navy-800 rounded-full overflow-hidden mt-2">
                <div
                  className="h-full bg-alpha-500 rounded-full transition-all duration-300"
                  style={{ width: `${percent}%` }}
                />
              </div>
              {!downloaded && (
                <div className="text-[0.625rem] text-slate-500 mt-1 tabular-nums">{percent}%</div>
              )}
            </>
          )}

          {retrying && (
            <div className="text-[0.625rem] text-slate-400 mt-2">다시 확인하는 중입니다...</div>
          )}

          {/* 액션 */}
          <div className="flex flex-wrap items-center gap-2 mt-2.5">
            {downloaded && (
              <button
                onClick={restart}
                className="px-3 py-1.5 rounded-lg bg-alpha-500 hover:bg-alpha-600 text-white text-xxs font-bold transition-colors"
              >
                지금 재시작
              </button>
            )}
            {isError && api()?.retryUpdate && (
              <button
                onClick={retry}
                disabled={retrying}
                className="px-3 py-1.5 rounded-lg bg-alpha-500 hover:bg-alpha-600 disabled:opacity-50 text-white text-xxs font-bold transition-colors"
              >
                다시 시도
              </button>
            )}
            {isError && ev.downloadUrl && (
              <button
                onClick={openDownloadPage}
                className="px-3 py-1.5 rounded-lg bg-navy-800 hover:bg-navy-700 border border-navy-600 text-slate-200 text-xxs transition-colors"
              >
                직접 내려받기
              </button>
            )}
            <button
              onClick={() => setDismissed(true)}
              className="px-3 py-1.5 rounded-lg bg-navy-800 hover:bg-navy-700 border border-navy-600 text-slate-300 text-xxs transition-colors"
            >
              {isError || isNone ? '닫기' : '나중에'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

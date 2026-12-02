import { useState, useEffect, useRef, useCallback } from 'react'
import {
  getTelegramSettings,
  updateTelegramSettings,
  sendTelegramTest,
  getAuthToken,
  requestTelegramLinkCode,
  fetchTelegramLinkStatus,
} from '../../api/backend'
import {
  telegramLinkView,
  telegramSettingsForm,
  telegramManualChatIdView,
  TELEGRAM_TEST_UNLINKED_MSG,
  type TelegramLoadStatus,
} from '../../lib/telegramSettingsState'
import { apiErrorText } from '../../lib/apiErrorText'
import { isAuthFailure } from '../../lib/authFailure'
// ★토스트가 가리키는 자리가 여기다(조각 ᵈʳᵛ-h⁴ᵐ¹ᵉ²)★ 「도달 알림을 보내지 못했습니다」
// 토스트는 8초 뒤 사라지고 한 실행에 한 번만 뜨는데, 그 토스트가 고객을
// `[👤 마이페이지] › [✈ 텔레그램 알림 설정]`(=이 창)으로 데려간다. 와 보니 아무 기록도
// 없으면 헛걸음이다 — 못 보낸 회를 여기서 되돌아본다.
import {
  priceAlertMissLog, priceAlertMissLine, priceAlertMissValue,
  PRICE_ALERT_MISS_NONE, PRICE_ALERT_MISS_WHERE, type PriceAlertMiss,
} from '../../lib/priceAlertMissLog'

// ★인증이 끊긴 회를 «그냥 오류» 로 적지 않는다(조각 ᵈʳᵛ-h⁴ᵐ¹ᵈ)★
// `apiFetch` 는 refresh 재시도까지 하고도 안 되면 `… → 401: …` 로 던지고,
// 토큰이 **아예 없는** 회에는 헤더를 안 붙여 백엔드 `HTTPBearer()` 가
// `… → 403: Not authenticated` 로 막는다(`app/api/deps.py:8`). 둘 다 고객이 할 일은
// 기다리는 것이 아니라 **다시 로그인**이다 — 판정은 `lib/authFailure` 한 벌을 쓴다.
// (이 창이 읽는 두 라우트는 `get_current_user` 만 본다 —
//  `app/api/routes/user_settings.py:25·112`. 관리자 403 은 여기로 오지 않는다.)
function statusOf(e: unknown): TelegramLoadStatus {
  return isAuthFailure(e) ? 'unauthed' : 'error'
}

interface Props {
  onClose: () => void
}

// chat_id 를 그대로 노출하지 않고 뒤 4자리만 표시 (예: ****6789)
function maskChatId(id?: string | null): string {
  if (!id) return '****'
  const s = String(id)
  return s.length <= 4 ? '****' : `****${s.slice(-4)}`
}

// 기본 봇 사용자명 — 백엔드가 bot_username 을 주면 그 값을 우선 사용.
const DEFAULT_BOT = 'alphasystem_page_bot'

export default function TelegramModal({ onClose }: Props) {
  const [chatId, setChatId] = useState('')
  // ★'읽은 값' 과 '칸에 든 값' 을 가른다★ 서버가 허용하는 유일한 변경이 «비워서 연결
  //   해제» 이므로, 칸이 비었을 때 그것이 «원래 없었다» 인지 «고객이 방금 비웠다» 인지
  //   구별해야 [저장] 이 무엇을 하는지 말할 수 있다.
  const [savedChatId, setSavedChatId] = useState<string | null>(null)
  const [enabled, setEnabled] = useState(true)
  const [loading, setLoading] = useState(false)
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)
  const [authed, setAuthed] = useState<boolean>(false)

  // ── 계정 연동 상태 ──────────────────────────────────────────────
  const [linked, setLinked] = useState(false)
  const [linkedChatId, setLinkedChatId] = useState<string | null>(null)
  const [code, setCode] = useState<string | null>(null)
  const [botUsername, setBotUsername] = useState<string>(DEFAULT_BOT)
  const [remainSec, setRemainSec] = useState(0) // 코드 남은 유효시간(초)
  const [codeLoading, setCodeLoading] = useState(false)
  const [linkErr, setLinkErr] = useState<string | null>(null)

  // ★못 읽은 것과 '연동 안 됨'·'알림 켜짐' 을 가른다★ 종전에는 둘 다 삼켜서
  // 화면이 모르는 것을 계정 사실로 찍었다(§178 · 화면㉘ 와 같은 갈래).
  const [linkStatus, setLinkStatus] = useState<TelegramLoadStatus>('loading')
  const [settingsStatus, setSettingsStatus] = useState<TelegramLoadStatus>('loading')

  // ── 못 보낸 도달 알림(이 PC 기록) ────────────────────────────────
  // 창이 열릴 때 한 번 읽는다 — 담기는 것은 매매화면 쪽이고, 열어 둔 채로 새로 담기는
  // 일은 드물다. 서버에 묻지 않으므로 로그인 여부와 무관하게 보인다.
  const [misses, setMisses] = useState<PriceAlertMiss[]>(() => priceAlertMissLog.list(Date.now()))

  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const clearPoll = useCallback(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current)
      pollRef.current = null
    }
  }, [])
  const clearCountdown = useCallback(() => {
    if (countdownRef.current) {
      clearInterval(countdownRef.current)
      countdownRef.current = null
    }
  }, [])

  // 연동 상태 1회 조회 — 이미 연동돼 있으면 코드 발급 UI 대신 완료 표시
  const refreshStatus = useCallback(async () => {
    try {
      const s = await fetchTelegramLinkStatus()
      setLinkStatus('ok')
      if (s.linked) {
        setLinked(true)
        setLinkedChatId(s.telegram_chat_id || null)
        // 연동 완료되면 진행 중이던 코드/폴링/카운트다운 정리
        setCode(null)
        setRemainSec(0)
        clearPoll()
        clearCountdown()
      } else {
        setLinked(false)
        setLinkedChatId(null)
      }
      return s.linked
    } catch (e) {
      // ★'정직하게 미연동 유지' 가 아니었다★ 못 물어본 것을 「연동 안 됨」으로 찍어
      // 이미 연동을 끝낸 고객에게 코드 발급을 다시 시켰다. 모른다고 말한다.
      setLinkStatus(statusOf(e))
      return false
    }
  }, [clearPoll, clearCountdown])

  // 알림 설정(chat_id · on/off) 읽기 — 실패를 초기값(빈칸 · 켜짐)으로 위장하지 않는다.
  const loadSettings = useCallback(async () => {
    setSettingsStatus('loading')
    try {
      const s = await getTelegramSettings()
      setChatId(s.telegram_chat_id || '')
      setSavedChatId(s.telegram_chat_id || null)
      setEnabled(s.telegram_alerts_enabled)
      setSettingsStatus('ok')
    } catch (e) {
      // ★종전에는 여기서 아무것도 안 했다★ 그러면 `enabled` 가 초기값 `true` 로 남아
      // 화면이 「알림 켜짐」을 찍고, 고객이 [저장] 을 누르는 순간 그 초기값이 PUT 돼
      // **꺼 놨던 알림이 켜진다.** 못 읽었으면 저장 자체를 잠근다.
      setSavedChatId(null)
      setSettingsStatus(statusOf(e))
    }
  }, [])

  useEffect(() => {
    const isAuthed = !!getAuthToken()
    setAuthed(isAuthed)
    if (!isAuthed) {
      setLinkStatus('unauthed')
      setSettingsStatus('unauthed')
      return
    }
    loadSettings()
    refreshStatus()
    // 언마운트 시 타이머 정리
    return () => {
      clearPoll()
      clearCountdown()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 코드 발급 → 봇 전송 안내 + 남은시간 카운트다운 + 연동상태 폴링 시작
  const handleGetCode = async () => {
    setCodeLoading(true)
    setLinkErr(null)
    try {
      const r = await requestTelegramLinkCode()
      setCode(r.code)
      setRemainSec(r.ttl_sec)
      if (r.bot_username) setBotUsername(r.bot_username)

      // 남은시간 1초 카운트다운 (0 되면 코드 만료 표시)
      clearCountdown()
      countdownRef.current = setInterval(() => {
        setRemainSec((prev) => {
          if (prev <= 1) {
            clearCountdown()
            return 0
          }
          return prev - 1
        })
      }, 1000)

      // 연동 상태 4초 폴링 — 봇에 코드 보내면 자동으로 "연동 완료"로 전환
      clearPoll()
      pollRef.current = setInterval(() => {
        refreshStatus()
      }, 4000)
    } catch (e) {
      setLinkErr(`연동 코드 발급 실패: ${apiErrorText(e, '잠시 후 다시 시도해주세요')}`)
    } finally {
      setCodeLoading(false)
    }
  }

  const handleSave = async () => {
    // 버튼이 이미 잠겨 있지만, 지금 값을 모르는 채로 PUT 이 나가는 길을 코드에서도 막는다.
    if (settingsStatus !== 'ok') {
      setMsg({ kind: 'err', text: '현재 알림 설정을 불러오지 못해 저장할 수 없습니다 — 기존 설정을 덮어쓰게 됩니다.' })
      return
    }
    setLoading(true)
    setMsg(null)
    try {
      await updateTelegramSettings({
        telegram_chat_id: chatId || undefined,
        telegram_alerts_enabled: enabled,
      })
      // 저장이 끝나면 «읽은 값» 도 같이 옮긴다 — 안 그러면 연결 해제 뒤에도
      // 칸이 계속 「[저장] 하면 해제됩니다」라고 말한다.
      setSavedChatId(chatId || null)
      setMsg({ kind: 'ok', text: chatId ? '저장됨' : '텔레그램 연결을 해제했습니다.' })
      // ★위쪽 「연동 완료」가 거짓말이 되지 않게 한다(§178)★ 연결 해제는 이 저장으로
      //   실제로 끊기는데, 연동 섹션은 열었을 때 읽은 `linked` 를 그대로 들고 있다.
      //   다시 물어본다 — 실패하면 그 섹션은 「모른다」로 내려간다(종전 규약).
      await refreshStatus()
    } catch (e) {
      setMsg({ kind: 'err', text: `알림 설정 저장 실패: ${apiErrorText(e, '잠시 후 다시 시도해주세요')}` })
    } finally {
      setLoading(false)
    }
  }

  const handleTest = async () => {
    // 테스트도 먼저 저장한다(아래 `:191`) — 저장과 같은 이유로 막는다.
    if (settingsStatus !== 'ok') {
      setMsg({ kind: 'err', text: '현재 알림 설정을 불러오지 못해 테스트할 수 없습니다 — 저장이 기존 설정을 덮어쓰게 됩니다.' })
      return
    }
    if (!chatId) {
      // ★종전 문구는 할 수 없는 일을 시켰다★ 서버가 직접 입력을 예외 없이 막으므로
      //   「입력하고 저장」으로는 영영 여기를 못 지난다(`user_settings.py:47`).
      setMsg({ kind: 'err', text: TELEGRAM_TEST_UNLINKED_MSG })
      return
    }
    setLoading(true)
    setMsg(null)
    try {
      // 저장 먼저
      await updateTelegramSettings({ telegram_chat_id: chatId, telegram_alerts_enabled: enabled })
      const r = await sendTelegramTest()
      setMsg({ kind: r.ok ? 'ok' : 'err', text: r.message || (r.ok ? '테스트 메시지 전송됨' : '전송 실패') })
    } catch (e) {
      setMsg({ kind: 'err', text: `테스트 메시지 전송 실패: ${apiErrorText(e, '잠시 후 다시 시도해주세요')}` })
    } finally {
      setLoading(false)
    }
  }

  const retryLink = async () => {
    setLinkStatus('loading')
    await refreshStatus()
  }

  const mmss = `${String(Math.floor(remainSec / 60)).padStart(2, '0')}:${String(remainSec % 60).padStart(2, '0')}`
  const botHandle = `@${botUsername}`

  const linkView = telegramLinkView({ authed, status: linkStatus, linked, hasCode: !!code })
  const form = telegramSettingsForm(settingsStatus)
  const manual = telegramManualChatIdView({ savedChatId, draftChatId: chatId, loaded: form.editable })

  return (
    <div
      className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50"
      onClick={onClose}
    >
      <div
        className="bg-navy-900 border border-navy-700 rounded-2xl p-6 w-full max-w-md shadow-2xl max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between mb-4">
          <div>
            <h2 className="text-lg font-bold text-bright">Telegram 연동 · 알림</h2>
            <p className="text-xs text-slate-500 mt-1">본인 텔레그램으로 전략 승인 · 체결 알림 받기</p>
          </div>
          <button onClick={onClose} className="text-slate-500 hover:text-slate-300 text-xl">×</button>
        </div>

        {!authed && (
          <div className="bg-warn/10 border border-warn/20 text-warn text-xxs rounded p-2 mb-3">
            로그인이 필요합니다. 로그인 후 계정 연동과 알림 설정을 사용할 수 있습니다.
          </div>
        )}

        {/* ── 계정 연동 섹션 (봇 인증 코드) ─────────────────────────── */}
        <div className="mb-5">
          <div className="flex items-center gap-2 mb-2">
            <span className="w-1.5 h-1.5 rounded-full bg-alpha-500" />
            <h3 className="text-sm font-semibold text-slate-200">계정 연동</h3>
          </div>

          {linkView.kind === 'linked' ? (
            // 연동 완료
            <div className="bg-success/10 border border-success/30 rounded-lg p-3">
              <div className="text-sm font-semibold text-success">✅ 텔레그램 연동됨</div>
              <div className="text-xxs text-slate-400 mt-1">
                이 계정으로 전략 [예/아니오] 승인과 체결 알림을 받습니다. (chat_id {maskChatId(linkedChatId)})
              </div>
            </div>
          ) : linkView.kind === 'unauthed' ? (
            <div className="bg-navy-800 rounded-lg p-3 text-xxs text-slate-500">
              로그인 후 [연동 코드 받기] 로 본인 계정을 텔레그램에 연결하세요.
            </div>
          ) : linkView.kind === 'unknown' ? (
            // ★못 읽었다★ 「미연동」이라고 말하지 않는다 — 이미 연동된 고객에게
            // 코드 발급을 다시 시키던 자리다(§178).
            <div className="bg-navy-800 border border-navy-600 rounded-lg p-3">
              <div className="text-xxs text-slate-400">{linkView.note}</div>
              {linkStatus !== 'loading' && (
                <button
                  onClick={retryLink}
                  className="w-full mt-2 py-1.5 text-xxs text-alpha-400 hover:text-alpha-300 border border-alpha-500/40 rounded-lg transition-colors"
                >
                  다시 시도
                </button>
              )}
            </div>
          ) : linkView.kind === 'code' ? (
            // 코드 발급됨 — 봇 전송 안내 + 남은시간 + 폴링 중
            <div className="bg-navy-800 border border-alpha-500/40 rounded-lg p-3">
              <div className="text-xxs text-slate-400 mb-2">
                아래 코드를 <span className="text-alpha-400 font-semibold">{botHandle}</span> 에게 그대로 보내세요
                <span className="text-slate-500"> (또는 </span>
                <code className="text-slate-300">/link {code}</code>
                <span className="text-slate-500">).</span>
              </div>
              <div className="flex items-center justify-center bg-navy-950 border border-navy-600 rounded-lg py-3 mb-2">
                <span className="text-2xl font-mono font-bold tracking-[0.4em] text-alpha-400 select-all">
                  {code}
                </span>
              </div>
              <div className="flex items-center justify-between text-xxs">
                {remainSec > 0 ? (
                  <span className="text-slate-400">남은시간 <span className="text-slate-200 font-mono">{mmss}</span></span>
                ) : (
                  <span className="text-warn">코드가 만료되었습니다. 다시 받아주세요.</span>
                )}
                <span className="flex items-center gap-1 text-slate-500">
                  <span className="w-1.5 h-1.5 rounded-full bg-alpha-500 animate-pulse" />
                  연동 확인 중…
                </span>
              </div>
              <button
                onClick={handleGetCode}
                disabled={codeLoading}
                className="w-full mt-2 py-1.5 text-xxs text-slate-400 hover:text-slate-200 disabled:opacity-50 transition-colors"
              >
                {codeLoading ? '발급 중…' : '코드 다시 받기'}
              </button>
            </div>
          ) : (
            // 미연동 — 코드 받기 버튼
            <div className="bg-navy-800 rounded-lg p-3">
              <div className="text-xxs text-slate-400 mb-2">
                텔레그램 봇 <span className="text-alpha-400 font-semibold">{botHandle}</span> 와 본인 계정을 연결하면,
                고객님 텔레그램에서 직접 전략을 [예/아니오] 로 승인할 수 있습니다.
              </div>
              <button
                onClick={handleGetCode}
                disabled={codeLoading}
                className="w-full py-2 bg-alpha-500 hover:bg-alpha-dark disabled:opacity-50 text-white text-xs font-semibold rounded-lg transition-colors"
              >
                {codeLoading ? '발급 중…' : '연동 코드 받기'}
              </button>
            </div>
          )}

          {linkErr && (
            <div className="text-xxs px-2 py-1.5 mt-2 rounded-md bg-loss/10 text-loss border border-loss/30">
              {linkErr}
            </div>
          )}
        </div>

        <div className="border-t border-navy-700 my-4" />

        {/* ── 알림 설정 (고급: chat_id 수동/알림 on-off) ───────────── */}
        <div className="flex items-center gap-2 mb-2">
          <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
          <h3 className="text-sm font-semibold text-slate-200">알림 설정</h3>
        </div>
        <p className="text-xxs text-slate-500 mb-3">매매 체결 / 시장 급변 / 일일 요약 자동 알림</p>

        <div className="space-y-3">
          {/* ★지금 계정에 저장된 값을 못 읽었으면 그렇다고 말하고 칸을 잠근다★
              종전에는 초기값(빈칸 · 켜짐)이 그대로 보여서, 그 위에서 [저장] 을 누르면
              꺼 놨던 알림이 켜지고 chat_id 를 지금 값과 무관하게 덮어썼다(§178). */}
          {form.note && (
            <div className="bg-navy-800 border border-navy-600 rounded-lg p-3">
              <div className="text-xxs text-slate-400">{form.note}</div>
              {form.showRetry && authed && (
                <button
                  onClick={loadSettings}
                  className="w-full mt-2 py-1.5 text-xxs text-alpha-400 hover:text-alpha-300 border border-alpha-500/40 rounded-lg transition-colors"
                >
                  다시 시도
                </button>
              )}
            </div>
          )}

          {/* ★타자는 어느 갈래에서도 열리지 않는다★ 서버가 지금 값과 다른 chat_id 를
              예외 없이 400 으로 막으므로(`user_settings.py:47`), 자유 입력칸은
              «성공할 수 없는 길»을 열어 두는 것이었다. 보는 것과 연결 해제만 남긴다. */}
          <div>
            <label className="text-xs text-slate-400 mb-1 block">Chat ID</label>
            <input
              type="text"
              value={chatId}
              readOnly
              disabled={!form.editable}
              placeholder={form.editable ? '연결된 텔레그램 없음' : '불러오지 못했습니다'}
              className="w-full bg-navy-800 border border-navy-600 rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none disabled:opacity-50 cursor-default"
            />
            {manual.note && <div className="text-xxs text-slate-500 mt-1.5 leading-relaxed">{manual.note}</div>}
            {manual.showDisconnect && (
              <button
                onClick={() => setChatId('')}
                className="w-full mt-2 py-1.5 text-xxs text-slate-400 hover:text-loss border border-navy-600 hover:border-loss/40 rounded-lg transition-colors"
              >
                연결 해제
              </button>
            )}
            {manual.showUndo && (
              <button
                onClick={() => setChatId(savedChatId || '')}
                className="w-full mt-2 py-1.5 text-xxs text-alpha-400 hover:text-alpha-300 border border-alpha-500/40 rounded-lg transition-colors"
              >
                되돌리기
              </button>
            )}
          </div>

          <label className={`flex items-center gap-2 ${form.editable ? 'cursor-pointer' : 'cursor-not-allowed opacity-50'}`}>
            <input
              type="checkbox"
              checked={form.editable && enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              disabled={!form.editable}
              className="w-4 h-4 rounded accent-blue-500"
            />
            <span className="text-xs text-slate-300">알림 활성화</span>
          </label>

          {msg && (
            <div
              className={`text-xxs px-2 py-1.5 rounded-md ${
                msg.kind === 'ok'
                  ? 'bg-profit/10 text-profit border border-profit/30'
                  : 'bg-loss/10 text-loss border border-loss/30'
              }`}
            >
              {msg.text}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={handleTest}
              disabled={loading || !authed || !form.canSave}
              className="py-2 bg-blue-600/20 hover:bg-blue-600/30 disabled:opacity-50 border border-blue-500/30 text-blue-400 text-xs font-semibold rounded-lg transition-colors"
            >
              {loading ? '전송 중...' : '테스트 메시지'}
            </button>
            <button
              onClick={handleSave}
              disabled={loading || !authed || !form.canSave}
              className="py-2 bg-alpha-500 hover:bg-alpha-dark disabled:opacity-50 text-white text-xs font-semibold rounded-lg transition-colors"
            >
              {manual.pendingDisconnect ? '연결 해제 저장' : '저장'}
            </button>
          </div>
        </div>

        <div className="border-t border-navy-700 my-4" />

        {/* ── 못 보낸 도달 알림 (조각 ᵈʳᵛ-h⁴ᵐ¹ᵉ²) ─────────────────────
            ★건수는 «없음» 일 때도 적는다★ 줄을 아예 안 그리면 고객은 「못 보낸 것이
            없다」와 「이 앱은 그런 것을 안 보여 준다」를 구별할 수 없다(`recentErrors`
            의 설정 줄과 같은 뜻). 무엇을 담는지·어디에 담기는지도 그대로 적는다(§178). */}
        <div className="flex items-center gap-2 mb-2">
          <span className="w-1.5 h-1.5 rounded-full bg-warn" />
          <h3 className="text-sm font-semibold text-slate-200">못 보낸 도달 알림</h3>
          <span className="ml-auto text-xxs text-slate-400">{priceAlertMissValue(misses)}</span>
        </div>

        {misses.length === 0 ? (
          <p className="text-xxs text-slate-500 leading-relaxed">{PRICE_ALERT_MISS_NONE}</p>
        ) : (
          <div className="space-y-2">
            <ul className="space-y-1">
              {misses.map((m) => (
                <li
                  key={m.key}
                  className="text-xxs text-slate-300 leading-relaxed bg-navy-800 border border-navy-600 rounded-md px-2 py-1.5"
                >
                  {priceAlertMissLine(m)}
                </li>
              ))}
            </ul>
            <div className="text-xxs text-slate-500">{PRICE_ALERT_MISS_WHERE}</div>
            <button
              onClick={() => { priceAlertMissLog.clear(); setMisses(priceAlertMissLog.list(Date.now())) }}
              className="w-full py-1.5 text-xxs text-slate-400 hover:text-loss border border-navy-600 hover:border-loss/40 rounded-lg transition-colors"
            >
              기록 지우기
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

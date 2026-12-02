/**
 * NotificationsPanel — PC 알림함 (2026-09-06, 조각 ⓜ-2)
 *
 * ★없던 화면이다★ 데스크톱에서 `/api/notifications` 를 부르는 곳은 **0곳**이었다.
 * 장전 브리핑·마감 요약·이상 변동은 조각 ⓜ 이후 서버에 남지만, 그 저장분을 읽는
 * 화면이 폰에만 있어서 **PC 로만 쓰는 고객은 푸시를 놓치면 끝**이었다.
 *
 * ★서버가 이미 합쳐서 준다★ 실주문 감사 로그 + 저장된 알림을 시간순으로 합치는 일은
 * 라우트가 한다(`notifications.py`). 이 화면은 **고르고 그리기만** 한다 — PC 가
 * 따로 정렬 규칙을 지으면 폰과 다른 순서를 보여 주게 된다.
 *
 * ★§178★ 서버가 `partial` 로 「저장된 알림을 못 읽었다」고 하면 그 줄을 그대로 띄운다.
 * 읽어 둔 목록이 있는 상태에서 새로고침이 실패하면 목록을 **지우지 않고** 「지금 값이
 * 아니다」만 위에 붙인다(읽은 것까지 잃게 하지 않는다).
 * ★단 «같은 질문» 일 때만이다(조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽ⁿᵛ²⁾)★ 기간 고르개를 바꾼 회에
 * 실패했으면 앞 목록은 **다른 기간의 답**이라 남기지 않는다 — 「최근 1일」 아래에
 * 30일치 브리핑을 세워 두면 그건 거짓이다(판정은 `notificationStaleDecision`).
 *
 * ★읽음은 서버 기준 하나를 쓴다(조각 ⓜ-1ᵇ)★ 조각 ⓜ-1 이 사용자별 「이 시각 이전은
 * 읽음」 워터마크를 서버에 두었다. PC 는 **로컬 저장소를 새로 만들지 않고** 그 판정
 * (`read_at` · 항목별 `read`)을 그대로 쓴다 — 저장소가 둘이 되면 기기마다 다른 답을
 * 내놓는다. 규칙은 `lib/notificationsRead.ts` 에 있다.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  getAuthToken,
  listNotifications,
  markAllNotificationsRead,
  resetNotificationsRead,
} from '../../api/backend'
import { apiErrorText } from '../../lib/apiErrorText'
import {
  filterNotifications,
  NOTIFICATION_LIMIT_STEPS,
  notificationBadge,
  notificationCountScope,
  notificationKindCounts,
  notificationListView,
  notificationPartialNote,
  notificationQueryKey,
  notificationStaleDecision,
  notificationTime,
  type NotificationItem,
  type NotificationKind,
  type NotificationsResp,
} from '../../lib/notificationsView'
import {
  announceNotificationReadChanged,
  isNotificationRead,
  isReadSyncOk,
  newestNotificationTimestamp,
  notificationUnreadCount,
  readSyncFailNote,
  serverKnowsRead,
} from '../../lib/notificationsRead'

const DAY_OPTIONS = [7, 30, 90]

const FILTERS: { id: NotificationKind | null; label: string }[] = [
  { id: null, label: '전체' },
  { id: 'system', label: '📰 브리핑·요약' },
  { id: 'signal', label: '🔔 이상 변동' },
  { id: 'execution', label: '🔁 체결' },
  { id: 'target', label: '📈 목표수익' },
  { id: 'stop_loss', label: '📉 손절·실패' },
]

interface Props {
  onClose: () => void
}

export default function NotificationsPanel({ onClose }: Props) {
  const [resp, setResp] = useState<NotificationsResp | null>(null)
  const [loading, setLoading] = useState(false)
  const [loadedOnce, setLoadedOnce] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [days, setDays] = useState(30)
  /**
   * 서버에 요청한 상한(조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽¹⁵⁾). 종전에는 `limit: 100` 이 호출부에
   * 박혀 있어 100건을 넘긴 고객은 오래된 알림을 PC 에서 볼 방법이 없었다.
   * 단계는 폰과 같은 한 벌(`NOTIFICATION_LIMIT_STEPS`)이다.
   */
  const [limit, setLimit] = useState<number>(NOTIFICATION_LIMIT_STEPS[0])
  const [kind, setKind] = useState<NotificationKind | null>(null)
  /**
   * 마지막으로 **성공한** 조회가 답한 질문(기간)과 그때 쓴 상한.
   * 실패한 회에 손에 든 목록이 «지금 물은 질문» 의 답인지 가리는 데 쓴다.
   * ref 인 이유 — `load` 안에서 바로 읽어야 하고, 이 값이 바뀌어 다시 그릴 일은 없다.
   */
  const loadedQueryRef = useRef<string | null>(null)
  const [loadedLimit, setLoadedLimit] = useState<number | null>(null)
  const [now, setNow] = useState(() => Date.now())
  // 읽음 동기화가 실패했을 때만 채운다. ★성공을 위장하지 않는다★
  const [readNote, setReadNote] = useState<string | null>(null)
  const [readBusy, setReadBusy] = useState(false)

  const loggedIn = !!getAuthToken()

  const load = useCallback(async () => {
    if (!getAuthToken()) return
    setLoading(true)
    try {
      const r = await listNotifications({ days, limit })
      setResp(r)
      loadedQueryRef.current = notificationQueryKey({ days })
      setLoadedLimit(limit)
      setError(null)
      setLoadedOnce(true)
      setNow(Date.now())
    } catch (e) {
      // ★사유를 버리지 않는다★ 인증 만료와 서버 오류는 고객이 할 일이 다르다.
      setError(apiErrorText(e, '알림을 불러오지 못했습니다'))
    } finally {
      setLoading(false)
    }
  }, [days, limit])

  useEffect(() => { void load() }, [load])

  /**
   * 「모두 읽음」/「읽음 초기화」 — 서버에 먼저 남기고, **남았을 때만** 목록을 다시 읽는다.
   *
   * ★§178★ 이 라우트는 실패해도 HTTP 200 이라 `ok` 를 직접 본다. 실패하면 사유를
   * 띄우고 목록도 새로 읽지 않는다 — 읽음이 안 바뀌었는데 다시 그리면 「눌렀는데
   * 아무 일도 안 일어났다」로만 보인다.
   */
  const syncRead = useCallback(async (mode: 'all' | 'reset') => {
    if (!getAuthToken() || readBusy) return
    setReadBusy(true)
    try {
      const res = mode === 'all'
        // 화면에 보이는 것까지만 읽음으로 만든다(불러온 뒤 도착한 알림은 안 읽음으로 남는다).
        ? await markAllNotificationsRead(newestNotificationTimestamp(resp?.items || []))
        : await resetNotificationsRead()
      if (!isReadSyncOk(res)) {
        // ★방향을 그대로 싣는다★ 「읽음 초기화」가 실패하면 서버 기준이 그대로 남아
        //   계속 「읽음」이다 — 「안 읽음」이라 말하면 사심과 반대다(§178).
        setReadNote(readSyncFailNote(res, undefined, mode))
        return
      }
      setReadNote(null)
      announceNotificationReadChanged()
      await load()
    } catch (e) {
      setReadNote(readSyncFailNote(null, e, mode))
    } finally {
      setReadBusy(false)
    }
  }, [load, readBusy, resp])

  // ★앞 목록이 «지금 물은 질문» 의 답인가★ 기간을 바꾼 회에 실패했으면 버린다.
  const loaded: NotificationItem[] = resp?.items || []
  const staleDecision = notificationStaleDecision({
    loadedOnce,
    error,
    loadedQuery: loadedQueryRef.current,
    currentQuery: notificationQueryKey({ days }),
    loadedCount: loaded.length,
  })
  const keepPrevious = staleDecision.keep
  const items: NotificationItem[] = keepPrevious ? loaded : []
  const shown = filterNotifications(items, kind)
  const counts = notificationKindCounts(items)
  // ★손에 든 건수가 «전부» 인가★ 상한에 걸렸으면 숫자에 `+` 를 붙이고 그 사실을 적는다.
  // ★상한은 «그 목록을 받을 때» 쓴 것으로 센다★ [더 보기] 가 실패한 회에 새 상한으로
  //   재면 `100 >= 300` 이 거짓이 되어 `+` 가 사라지고 「100건」이 전부처럼 보인다.
  const scope = notificationCountScope({
    loadedOnce: loadedOnce && keepPrevious,
    received: keepPrevious ? loaded.length : null,
    limit: loadedLimit,
    partial: keepPrevious && resp?.partial === true,
  })
  // ★`count` 는 «거른 뒤», `total` 은 «거르기 전»★ 둘을 다 줘야 빈 자리가
  //   「알림이 없다」와 「그 종류가 없다」를 구별해 말할 수 있다(조각 ᵈʳᵛ-ⁱⁿᵇˣᵏⁱⁿᵈ³²).
  const view = notificationListView({
    loggedIn, loadedOnce, loading, error,
    count: shown.length, total: items.length, kind,
    // ★잘린 목록으로 «30일 전체» 를 말하지 않는다(조각 ᵈʳᵛ-ⁱⁿᵇˣᵏⁱⁿᵈ³³)★ 상한에 걸린
    //   회에 「최근 30일 동안 온 「손절·실패」 알림이 없습니다」는 화면이 본 적 없는
    //   범위를 말하는 것이다 — 받아 온 건수로 바꿔 적는다(§178).
    truncated: scope.truncated,
    days, keepPrevious,
  })
  const stale = staleDecision.note
  // ★모르면 세지 않는다★ 구버전 서버면 null 이고, 그때는 안 읽음을 한 글자도 안 적는다.
  const unread = notificationUnreadCount(resp)
  const knowsRead = serverKnowsRead(resp)
  const partial = keepPrevious ? notificationPartialNote(resp) : null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="bg-navy-900 border border-alpha-500/40 rounded-2xl w-[720px] max-w-[95vw] h-[85vh] flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center justify-between gap-y-1 px-5 py-3.5 border-b border-navy-700 shrink-0">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold text-bright">🔔 알림함</h2>
            {loadedOnce && keepPrevious && (
              <span className="text-xxs text-slate-500">
                최근 {days}일 · {items.length}{scope.suffix}건
                {/* 서버가 읽음을 모르면(구버전) 이 칸을 아예 그리지 않는다 */}
                {unread !== null && unread > 0 && (
                  <span className="ml-1.5 text-amber-300 font-semibold">안 읽음 {unread}{scope.suffix}</span>
                )}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            {loggedIn && (
              <>
                <select
                  value={days}
                  onChange={(e) => setDays(Number(e.target.value))}
                  className="px-1.5 py-1 rounded border border-navy-600 bg-navy-800 text-xxs text-slate-300"
                  title="불러올 기간"
                >
                  {DAY_OPTIONS.map((d) => (
                    <option key={d} value={d}>최근 {d}일</option>
                  ))}
                </select>
                <button
                  onClick={() => void load()}
                  disabled={loading}
                  className="px-2 py-1 rounded border border-navy-600 text-xxs text-slate-400 hover:text-bright hover:border-alpha-500/60 disabled:opacity-50"
                >
                  {loading ? '새로고침 중…' : '↻ 새로고침'}
                </button>
                {/* 읽음은 서버 기준이라, 여기서 누르면 폰에서도 읽음이 된다.
                    ★읽음을 모르는 서버에는 아예 안 그린다★ 눌러도 아무 일이 없는
                    버튼을 두면 「눌렀는데 안 된다」가 된다(§178). */}
                {knowsRead && unread !== null && unread > 0 && (
                  <button
                    onClick={() => void syncRead('all')}
                    disabled={readBusy}
                    title="여기까지 온 알림을 읽음으로 표시합니다 (폰에서도 읽음이 됩니다)"
                    className="px-2 py-1 rounded border border-navy-600 text-xxs text-slate-400 hover:text-bright hover:border-alpha-500/60 disabled:opacity-50"
                  >
                    {readBusy ? '저장 중…' : '✓ 모두 읽음'}
                  </button>
                )}
                {knowsRead && resp?.read_at && (
                  <button
                    onClick={() => void syncRead('reset')}
                    disabled={readBusy}
                    title="읽음 기준을 지워 다시 안 읽음으로 되돌립니다"
                    className="px-2 py-1 rounded border border-navy-600 text-xxs text-slate-500 hover:text-slate-300 hover:border-navy-500 disabled:opacity-50"
                  >
                    읽음 초기화
                  </button>
                )}
              </>
            )}
            <button
              onClick={onClose}
              className="px-2 py-1 rounded text-xs text-slate-500 hover:text-bright"
              title="닫기"
            >
              ✕
            </button>
          </div>
        </div>

        {/* 종류 고르기 — 0건인 종류도 세어서 보여 준다(없다는 것도 사실이다) */}
        {loggedIn && loadedOnce && keepPrevious && (
          <div className="flex flex-wrap items-center gap-1 px-5 py-2 border-b border-navy-800 shrink-0">
            {FILTERS.map((f) => {
              const n = f.id ? counts[f.id] : items.length
              const active = kind === f.id
              return (
                <button
                  key={f.label}
                  onClick={() => setKind(f.id)}
                  className={[
                    'px-2 py-0.5 rounded-full text-xxs border transition-colors',
                    active
                      ? 'border-alpha-500 bg-alpha-600/20 text-alpha-200'
                      : 'border-navy-700 text-slate-500 hover:text-slate-300 hover:border-navy-600',
                  ].join(' ')}
                >
                  {/* ★0 도 «받아 온 안에서 0» 이다★ 머리말과 같은 `+` 를 붙여
                      「손절 0」을 「손절이 없었다」로 읽지 않게 한다(§178). */}
                  {f.label} {n}{scope.suffix}
                </button>
              )
            })}
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {/* 읽음 저장이 실패했을 때만 뜬다 — 「모두 읽음」이라 말해 놓고 안 바뀌는 일을 막는다 */}
          {readNote && (
            <div className="mb-3 px-3 py-2 rounded border border-rose-500/40 bg-rose-500/10 text-xxs text-rose-300">
              ⚠ {readNote}
            </div>
          )}
          {stale && (
            <div className="mb-3 px-3 py-2 rounded border border-amber-500/40 bg-amber-500/10 text-xxs text-amber-300">
              {stale}
            </div>
          )}
          {/* 서버가 「저장된 알림을 못 읽었다」고 한 경우 — 짧은 목록을 '없음'으로 읽지 않게 */}
          {partial && (
            <div className="mb-3 px-3 py-2 rounded border border-amber-500/40 bg-amber-500/10 text-xxs text-amber-300">
              ⚠ {partial}
            </div>
          )}
          {/* ★상한에 걸린 목록을 «전부» 로 읽게 두지 않는다(조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽¹⁵⁾)★
              문구·단계는 폰 알림 화면과 같은 한 벌이다. 더 올릴 수 있을 때만 버튼을
              내민다 — 이미 500 이면 「기간을 좁혀 보세요」라고 할 일을 바꿔 적는다. */}
          {scope.note && (
            <div className="mb-3 flex flex-wrap items-center gap-2 px-3 py-2 rounded border border-amber-500/40 bg-amber-500/10 text-xxs text-amber-300">
              <span>{scope.note}</span>
              {scope.nextLimit !== null && (
                <button
                  onClick={() => setLimit(scope.nextLimit as number)}
                  disabled={loading}
                  className="px-2 py-0.5 rounded border border-amber-500/50 text-amber-200 hover:border-amber-400 hover:text-amber-100 disabled:opacity-50"
                >
                  {loading ? '불러오는 중…' : `최근 ${scope.nextLimit.toLocaleString()}건까지 더 보기`}
                </button>
              )}
            </div>
          )}

          {view.kind !== 'list' ? (
            <div className="h-full flex flex-col items-center justify-center gap-2 text-center">
              <div className="text-sm text-slate-400">{view.note}</div>
              {view.kind === 'error' && (
                <button
                  onClick={() => void load()}
                  className="px-3 py-1 rounded border border-navy-600 text-xxs text-slate-300 hover:border-alpha-500/60"
                >
                  다시 시도
                </button>
              )}
              {view.kind === 'empty' && kind && (
                <button
                  onClick={() => setKind(null)}
                  className="px-3 py-1 rounded border border-navy-600 text-xxs text-slate-300 hover:border-alpha-500/60"
                >
                  전체 보기
                </button>
              )}
            </div>
          ) : (
            <ul className="space-y-1.5">
              {shown.map((it) => {
                const b = notificationBadge(it.type)
                const when = notificationTime(it.timestamp, now)
                // 서버가 읽음을 모르면 안 읽음이라고도 하지 않는다(모르는 것을 칠하지 않는다).
                const isUnread = knowsRead && !isNotificationRead(it)
                return (
                  <li
                    key={it.id}
                    className={[
                      'flex gap-2.5 px-3 py-2.5 rounded-lg border',
                      isUnread
                        ? 'border-amber-500/40 bg-amber-500/[0.06]'
                        : 'border-navy-800 bg-navy-950/50',
                    ].join(' ')}
                  >
                    <span className={`text-sm leading-5 shrink-0 ${b.cls}`}>{b.icon}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-2">
                        {isUnread && (
                          <span
                            className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0 self-center"
                            title="아직 읽지 않은 알림입니다"
                          />
                        )}
                        <span className={`text-xs font-semibold ${b.cls}`}>{it.title}</span>
                        {/* 시각을 못 읽으면 아무것도 적지 않는다 */}
                        {when && <span className="text-xxs text-slate-600 shrink-0 ml-auto">{when}</span>}
                      </div>
                      {it.message && (
                        <div className="mt-0.5 text-xxs text-slate-400 whitespace-pre-wrap break-words">
                          {it.message}
                        </div>
                      )}
                      {it.strategy && (
                        <div className="mt-0.5 text-xxs text-slate-600">전략 · {it.strategy}</div>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}

/**
 * 🛟 오류신고·건의 — 운영자 화면 (BACKLOG 조각 ④)
 *
 * 고객은 이미 앱(PC·폰)에서 글을 쓸 수 있고(조각 ②③), 새 글은 텔레그램으로도
 * 온다(조각 ⑤). 그런데 **답을 다는 화면이 어디에도 없었다** — 글은 쌓이는데
 * 운영자는 DB 를 들여다보는 것 말고는 읽을 방법도, 답할 방법도 없었다.
 * 이 화면이 그 왕복의 마지막 칸이다.
 */
import { useEffect, useState } from 'react'
import {
  useSupportPosts,
  useSupportPost,
  useSupportReply,
  useSupportStatus,
  useAdminFeedbackNote,
  useSaveAdminFeedbackNote,
  SUPPORT_STATUSES,
  type SupportStatus,
  type SupportPostSummary,
  type SupportSort,
} from '../hooks/useSupportBoard'
import { supportTriage, supportAwaiting, supportPendingNote, supportPendingFilterNote } from '../lib/supportTriage'
import { LoadingSpinner } from '../components/QueryWrapper'
import PageHeader from '../components/ui/PageHeader'
import EmptyState from '../components/ui/EmptyState'

/** 서버가 준 라벨이 있으면 그것, 없으면 저장값 그대로. 이름을 지어내지 않는다. */
function label(given: string | undefined, raw: string): string {
  const v = (given || '').trim()
  return v || raw || ''
}

/** 읽을 수 없는 시각은 **적지 않는다** — 틀린 시각은 없는 시각보다 나쁘다. */
/**
 * 「고객이 마지막으로 말을 건 때」가 **올린 때보다 나중일 때만** 그 문구를 준다.
 *
 * ★값이 없으면 빈 문자열이다(§178)★ 이 필드를 안 주는 서버에서 올린 때로 대신
 * 채우면, 다시 묻지 않은 글에까지 「다시 물음」이 붙는다.
 */
function laterWord(created: string | null | undefined, last: string | null | undefined): string {
  if (!created || !last) return ''
  const a = new Date(created).getTime()
  const b = new Date(last).getTime()
  if (Number.isNaN(a) || Number.isNaN(b) || b <= a) return ''
  return when(last)
}

function when(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleString('ko-KR', { hour12: false })
}

const STATUS_TONE: Record<string, string> = {
  received: 'bg-amber-500/10 border-amber-500/40 text-amber-400',
  in_progress: 'bg-blue-500/10 border-blue-500/40 text-blue-300',
  done: 'bg-emerald-500/10 border-emerald-500/40 text-emerald-400',
}

const STATUS_KO: Record<SupportStatus, string> = {
  received: '접수',
  in_progress: '처리 중',
  done: '완료',
}

function StatusPill({ post }: { post: SupportPostSummary }) {
  const tone = STATUS_TONE[post.status] || 'bg-navy-700 border-navy-600 text-slate-300'
  return (
    <span className={`inline-block border rounded-full px-2 py-0.5 text-xxs font-bold ${tone}`}>
      {label(post.status_label, post.status)}
    </span>
  )
}

function errText(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

export default function SupportBoard() {
  const [filter, setFilter] = useState<SupportStatus | 'all'>('all')
  // ★거르기·정렬은 서버 몫이다★ 여기서 하면 한 장 안에서만 걸러져 뒷장의
  //   미답변이 없는 것처럼 보인다(`useSupportPosts` 머리주석).
  // ★「미답변」이 아니라 「답을 기다리는 글」이다★ 운영자가 한 번 답한 뒤 고객이
  //   다시 물은 글은 답변이 «있으므로» 미답변 조건에서 빠진다 — 답을 조른 사람이
  //   목록에서 통째로 사라지던 자리다. 서버 `pending` 은 마지막으로 말을 건 쪽만 본다.
  const [onlyPending, setOnlyPending] = useState(false)
  const [sort, setSort] = useState<SupportSort>('recent')
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<number | null>(null)
  const [reply, setReply] = useState('')

  // 운영자 처리 메모(admin_note) — 비공개. `note` 는 화면에 그리는 값, `noteEdited`
  // 는 서버 값을 불러온 뒤 사람이 손을 댔는지(손댔으면 재조회가 덮어쓰지 않는다).
  const [note, setNote] = useState('')
  const [noteEdited, setNoteEdited] = useState(false)
  const [noteSaved, setNoteSaved] = useState(false)

  const size = 20
  const list = useSupportPosts(filter, page, size, onlyPending ? true : undefined, sort)
  const detail = useSupportPost(selected)
  const replyMut = useSupportReply()
  const statusMut = useSupportStatus()
  const noteQuery = useAdminFeedbackNote(selected)
  const noteMut = useSaveAdminFeedbackNote()

  // 글을 바꾸면 메모 입력칸도 비우고, 이전 글의 저장 성공/편집 표시를 지운다 —
  // 그대로 두면 새로 고른 글에 지난 글의 메모나 "저장됨" 표시가 남는다.
  useEffect(() => {
    setNote('')
    setNoteEdited(false)
    setNoteSaved(false)
  }, [selected])

  // 사람이 아직 손대지 않았을 때만 서버 값으로 채운다 — 손댄 뒤 재조회가 와도
  // 입력 중인 내용을 덮어쓰지 않는다.
  useEffect(() => {
    if (!noteEdited && noteQuery.data) {
      setNote(noteQuery.data.note ?? '')
    }
  }, [noteQuery.data, noteEdited])

  const posts = list.data?.posts || []
  const total = list.data?.total ?? 0
  const maxPage = Math.max(1, Math.ceil(total / size))

  const post = detail.data || null
  // 거르지 않을 때는 셀 수 있는 것이 이 페이지뿐이고, 걸렀을 때는 `total` 이
  // 곧 전체 건수다 — 두 경우가 말할 수 있는 범위가 다르다.
  const pendingNote = onlyPending ? null : supportPendingNote(posts)
  const filterView = onlyPending
    ? supportPendingFilterNote(posts, total)
    : { applied: false, ignored: false, note: null }

  const send = () => {
    if (selected === null) return
    const body = reply.trim()
    if (!body) return
    replyMut.mutate({ postId: selected, content: body }, { onSuccess: () => setReply('') })
  }

  return (
    <div className="p-6 min-h-screen flex flex-col gap-4">
      <PageHeader
        icon="🛟"
        title="오류신고·건의"
        subtitle={
          <>
            앱(PC·폰) 안에서 고객이 직접 올린 글입니다. 여기서 답을 달면 고객 앱의
            같은 글에 <b className="text-slate-300">운영자</b> 로 표시됩니다 — 전체{' '}
            <span className="text-alpha-red-bright font-bold tabular-nums">{total}</span>건
          </>
        }
      />

      {list.isError && (
        <div className="flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm bg-amber-500/10 border border-amber-500/40 text-amber-400">
          ⚠️ 목록을 불러오지 못했습니다 — {errText(list.error)}
        </div>
      )}

      {/* ★«이 페이지» 라고 반드시 적는다(§178)★ 거르지 않은 목록은 한 장만 오므로
          여기서 셀 수 있는 것은 지금 그려진 줄뿐이다. 그냥 「N건」이라 적으면 뒷장에
          남은 글이 없는 것이 된다. 셀 수 없으면(서버가 그 값을 안 주면) 이 줄 자체를
          그리지 않는다. */}
      {pendingNote && (
        <div className="flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm bg-alpha-red/10 border border-alpha-red/40 text-alpha-red-bright">
          🛎️ {pendingNote}
        </div>
      )}

      {/* ★서버가 조건을 정말 받았는지 확인한 뒤에만 «전체» 라고 적는다(§178)★
          옛 백엔드는 모르는 쿼리 파라미터를 조용히 무시한다 — 그때 `total` 을
          기다리는 수라고 적으면 답이 간 글까지 센 수를 말하게 된다. 판정은
          `supportPendingFilterNote` 가 하고, 확인 못 하면 아무 말도 안 한다. */}
      {filterView.note && (
        <div
          className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm ${
            filterView.ignored
              ? 'bg-amber-500/10 border border-amber-500/40 text-amber-400'
              : 'bg-alpha-red/10 border border-alpha-red/40 text-alpha-red-bright'
          }`}
        >
          {filterView.ignored ? '⚠️' : '🛎️'} {filterView.note}
        </div>
      )}

      {/* 상태 필터 + 답 기다리는 글만 보기 + 정렬 */}
      <div className="flex flex-wrap items-center gap-2">
        {(['all', ...SUPPORT_STATUSES] as const).map((f) => (
          <button
            key={f}
            onClick={() => {
              setFilter(f)
              setPage(1)
            }}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition-all ${
              filter === f
                ? 'bg-gradient-to-r from-alpha-red to-red-700 text-white shadow-glow-red'
                : 'bg-navy-800 border border-navy-700 text-slate-400 hover:text-white hover:border-navy-600'
            }`}
          >
            {f === 'all' ? '전체' : STATUS_KO[f]}
          </button>
        ))}

        <span className="w-px h-6 bg-navy-700 mx-1" />

        {/* ★상태와 별개다★ 「완료」로 바꿔 두고 답은 안 단 글이 가장 놓치기 쉽다.
            ★「미답변」이 아니라 「답 기다리는」이다★ 답을 받고 다시 물은 글도 여기
            들어온다 — 그 글이 빠지면 가장 애타는 사람이 가장 안 보인다. */}
        <button
          onClick={() => {
            setOnlyPending((v) => !v)
            setPage(1)
          }}
          title="마지막으로 말을 건 쪽이 고객인 글만 서버에서 걸러 옵니다 — 아직 아무도 답 안 한 글 + 답을 받고 다시 물은 글 (상태와 무관)"
          className={`px-4 py-2 rounded-lg text-xs font-bold transition-all ${
            onlyPending
              ? 'bg-gradient-to-r from-alpha-red to-red-700 text-white shadow-glow-red'
              : 'bg-navy-800 border border-navy-700 text-slate-400 hover:text-white hover:border-navy-600'
          }`}
        >
          🛎️ 답 기다리는 글만
        </button>

        <button
          onClick={() => {
            setSort((v) => (v === 'waiting' ? 'recent' : 'waiting'))
            setPage(1)
          }}
          title="오래 기다린 순 = 고객이 마지막으로 말을 건 때가 이른 글부터(올린 때가 아닙니다). 답을 받고 다시 물은 글은 다시 물은 때로 줄을 서므로, 아직 한 번도 답을 못 받은 사람이 뒤로 밀리지 않습니다"
          className={`px-4 py-2 rounded-lg text-xs font-bold transition-all ${
            sort === 'waiting'
              ? 'bg-gradient-to-r from-alpha-red to-red-700 text-white shadow-glow-red'
              : 'bg-navy-800 border border-navy-700 text-slate-400 hover:text-white hover:border-navy-600'
          }`}
        >
          {sort === 'waiting' ? '⏳ 오래 기다린 순' : '🕒 최신순'}
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] gap-4">
        {/* ── 목록 ── */}
        <div className="rounded-xl bg-navy-800 border border-navy-700 shadow-card overflow-hidden">
          {list.isLoading ? (
            <LoadingSpinner />
          ) : posts.length === 0 ? (
            <EmptyState
              icon={onlyPending ? '✅' : '📭'}
              /* 왜 비었는지를 걸어 둔 조건 그대로 적는다 — 「글이 없다」와
                 「답을 다 달았다」는 운영자에게 전혀 다른 소식이다. */
              title={onlyPending ? '답을 기다리는 글이 없습니다' : '해당 상태의 글이 없습니다'}
              description={
                onlyPending
                  ? '마지막으로 말을 건 쪽이 고객인 글이 서버에 없습니다.'
                  : '고객이 앱에서 오류신고·건의를 올리면 여기에 쌓입니다.'
              }
            />
          ) : (
            <div className="overflow-x-auto max-h-[68vh]">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-navy-900/95 text-slate-400">
                  <tr>
                    <th className="px-3 py-2 text-left font-semibold">#</th>
                    <th className="px-3 py-2 text-left font-semibold">유형</th>
                    <th className="px-3 py-2 text-left font-semibold">제목</th>
                    <th className="px-3 py-2 text-left font-semibold">상태</th>
                    {/* ★「답변 n」이라고 쓰지 않는다★ 서버 reply_count 는 운영자 답변과
                        고객이 덧붙인 설명의 합이다. 답이 간 줄로 오해하면 안 된다. */}
                    <th className="px-3 py-2 text-right font-semibold">답글</th>
                    {/* ★이 칸이 「답이 갔는가」를 말하는 유일한 칸이다★ 왼쪽 「답글」이
                        3 인데 이 칸이 비어 있으면, 고객이 세 번 덧붙이는 동안 아무도
                        답하지 않은 글이다 — 가장 오래 기다린 글이 가장 답이 많아
                        보이던 자리다. */}
                    <th className="px-3 py-2 text-right font-semibold">운영자 답변</th>
                    <th className="px-3 py-2 text-left font-semibold">올린 때</th>
                  </tr>
                </thead>
                <tbody>
                  {posts.map((p) => (
                    <tr
                      key={p.id}
                      onClick={() => {
                        setSelected(p.id)
                        setReply('')
                      }}
                      className={`border-t border-navy-700/60 cursor-pointer transition-colors ${
                        selected === p.id ? 'bg-navy-700/70' : 'hover:bg-navy-700/40'
                      }`}
                    >
                      <td className="px-3 py-2 tabular-nums text-slate-500">{p.id}</td>
                      <td className="px-3 py-2 text-slate-300">{label(p.kind_label, p.kind)}</td>
                      <td className="px-3 py-2 text-white max-w-[22rem] truncate">{p.title}</td>
                      <td className="px-3 py-2">
                        <StatusPill post={p} />
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-slate-400">{p.reply_count}</td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {(() => {
                          const t = supportTriage(p.staff_reply_count)
                          const a = supportAwaiting(p.awaiting_reply)
                          // ★답을 기다리는지가 먼저다★ 답변 수가 1 이상이어도 그 뒤에
                          //   고객이 다시 물었으면 공은 이쪽에 있다. 그 글에 답변 수만
                          //   적어 두면 이미 처리된 글처럼 보인다.
                          if (a.known && a.awaiting)
                            return (
                              <span
                                title={
                                  t.known && !t.unanswered
                                    ? `운영자 답변 ${t.staffText}건 — 그 뒤 고객이 다시 물었습니다`
                                    : '아직 아무도 답하지 않았습니다'
                                }
                                className="inline-block border rounded-full px-2 py-0.5 text-xxs font-bold bg-alpha-red/10 border-alpha-red/50 text-alpha-red-bright"
                              >
                                {t.known && !t.unanswered ? `재질문 ${t.staffText}` : '미답변'}
                              </span>
                            )
                          // 서버가 이 값을 안 주면 아무 말도 하지 않는다(§178) —
                          // 0 으로 읽어 「미답변」이라 적으면 답이 간 글까지 덮어쓴다.
                          if (!t.known) return <span className="text-slate-600">—</span>
                          if (t.unanswered && !a.known)
                            return (
                              <span className="inline-block border rounded-full px-2 py-0.5 text-xxs font-bold bg-alpha-red/10 border-alpha-red/50 text-alpha-red-bright">
                                미답변
                              </span>
                            )
                          return <span className="text-emerald-400 font-bold">{t.staffText}</span>
                        })()}
                      </td>
                      <td className="px-3 py-2 text-slate-500 whitespace-nowrap">
                        <div>{when(p.created_at)}</div>
                        {/* ★「오래 기다린 순」이 재는 값을 눈에 보이게 한다★ 그 정렬은
                            올린 때가 아니라 **고객이 마지막으로 말을 건 때**로 줄을
                            세운다. 그 값을 안 보여 주면 운영자는 오래된 글이 뒤에 선
                            이유를 알 수 없어 순서를 틀린 것으로 읽는다.
                            ★올린 때와 같으면 적지 않는다★ 같은 시각을 두 줄로 적으면
                            덧붙인 말이 있는 것처럼 보인다. 서버가 값을 안 주면(§178)
                            아무 말도 하지 않는다. */}
                        {laterWord(p.created_at, p.last_customer_at) && (
                          <div
                            className="text-xxs text-alpha-red-bright"
                            title="고객이 이때 다시 말을 걸었습니다 — 「오래 기다린 순」은 이 시각으로 줄을 세웁니다"
                          >
                            다시 물음 {laterWord(p.created_at, p.last_customer_at)}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {total > size && (
            <div className="flex items-center justify-between px-3 py-2 border-t border-navy-700 text-xs text-slate-400">
              <button
                disabled={page <= 1}
                onClick={() => setPage((v) => Math.max(1, v - 1))}
                className="px-3 py-1 rounded bg-navy-700 disabled:opacity-40"
              >
                이전
              </button>
              <span className="tabular-nums">
                {page} / {maxPage}
              </span>
              <button
                disabled={page >= maxPage}
                onClick={() => setPage((v) => v + 1)}
                className="px-3 py-1 rounded bg-navy-700 disabled:opacity-40"
              >
                다음
              </button>
            </div>
          )}
        </div>

        {/* ── 상세 + 답변 ── */}
        <div className="rounded-xl bg-navy-800 border border-navy-700 shadow-card overflow-hidden flex flex-col">
          {selected === null ? (
            <EmptyState icon="👈" title="글을 고르면 내용과 답글이 열립니다" />
          ) : detail.isLoading ? (
            <LoadingSpinner />
          ) : detail.isError || !post ? (
            <div className="p-4 text-sm text-amber-400">
              ⚠️ 글을 불러오지 못했습니다 — {errText(detail.error)}
            </div>
          ) : (
            <div className="flex flex-col max-h-[76vh]">
              {/* 머리 */}
              <div className="px-4 py-3 border-b border-navy-700">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-slate-500 text-xs tabular-nums">#{post.id}</span>
                  <span className="text-xs text-slate-300">{label(post.kind_label, post.kind)}</span>
                  <StatusPill post={post} />
                </div>
                <h2 className="text-base font-bold text-white mt-1.5">{post.title}</h2>
                <div className="text-xxs text-slate-500 mt-1 flex flex-wrap gap-x-3">
                  {when(post.created_at) && <span>올린 때 {when(post.created_at)}</span>}
                  {post.user_id !== undefined && <span>회원 #{post.user_id}</span>}
                  {/* 앱이 못 읽어 빈 값으로 온 것을 「알 수 없음」이라 쓰지 않는다 — 그냥 안 적는다. */}
                  {post.platform && <span>{post.platform}</span>}
                  {post.app_version && <span>앱 v{post.app_version}</span>}
                </div>
              </div>

              {/* 본문 + 답글 */}
              <div className="flex-1 overflow-y-auto px-4 py-3 flex flex-col gap-3">
                <div className="rounded-lg bg-navy-900/60 border border-navy-700 px-3 py-2">
                  <div className="text-xxs text-slate-500 mb-1">작성자</div>
                  <p className="text-sm text-slate-200 whitespace-pre-wrap break-words">{post.content}</p>
                </div>

                {post.replies.map((r) => (
                  <div
                    key={r.id}
                    className={`rounded-lg border px-3 py-2 ${
                      r.is_staff
                        ? 'bg-emerald-500/5 border-emerald-500/30 ml-6'
                        : 'bg-navy-900/60 border-navy-700'
                    }`}
                  >
                    <div className="text-xxs text-slate-500 mb-1 flex gap-2">
                      <span className={r.is_staff ? 'text-emerald-400 font-bold' : ''}>{r.author_label}</span>
                      {when(r.created_at) && <span>{when(r.created_at)}</span>}
                    </div>
                    <p className="text-sm text-slate-200 whitespace-pre-wrap break-words">{r.content}</p>
                  </div>
                ))}
              </div>

              {/* 답변 쓰기 */}
              <div className="border-t border-navy-700 px-4 py-3 flex flex-col gap-2">
                <textarea
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  rows={3}
                  maxLength={5000}
                  placeholder="고객에게 보낼 답변을 적습니다. 고객 앱의 같은 글에 그대로 보입니다."
                  className="w-full rounded-lg bg-navy-900 border border-navy-700 px-3 py-2 text-sm text-slate-200 outline-none focus:border-alpha-red"
                />
                {replyMut.isError && (
                  <div className="text-xs text-rose-400">
                    ⚠️ 답변이 저장되지 않았습니다 — {errText(replyMut.error)}
                  </div>
                )}
                <div className="flex items-center justify-between gap-2">
                  {/* ★답을 달아도 서버는 상태를 올리지 않는다(§178)★ 답이 달린 것과
                      해결된 것은 다르다. 그러니 화면이 그 사실을 숨기지 않는다. */}
                  <span className="text-xxs text-slate-500">
                    답변을 달아도 처리 상태는 자동으로 바뀌지 않습니다 — 아래에서 직접 지정하세요.
                  </span>
                  <button
                    onClick={send}
                    disabled={!reply.trim() || replyMut.isPending}
                    className="px-4 py-2 rounded-lg text-xs font-bold bg-gradient-to-r from-alpha-red to-red-700 text-white disabled:opacity-40 whitespace-nowrap"
                  >
                    {replyMut.isPending ? '보내는 중…' : '답변 보내기'}
                  </button>
                </div>

                <div className="flex items-center gap-2 flex-wrap pt-2 border-t border-navy-700/60">
                  <span className="text-xxs text-slate-500">처리 상태</span>
                  {SUPPORT_STATUSES.map((s) => (
                    <button
                      key={s}
                      disabled={statusMut.isPending || post.status === s}
                      onClick={() => statusMut.mutate({ postId: post.id, status: s })}
                      className={`px-3 py-1 rounded text-xxs font-bold border ${
                        post.status === s
                          ? 'bg-navy-700 border-navy-600 text-white'
                          : 'bg-navy-900 border-navy-700 text-slate-400 hover:text-white disabled:opacity-40'
                      }`}
                    >
                      {STATUS_KO[s]}
                    </button>
                  ))}
                  {statusMut.isError && (
                    <span className="text-xxs text-rose-400">
                      ⚠️ 상태가 바뀌지 않았습니다 — {errText(statusMut.error)}
                    </span>
                  )}
                </div>

                {/* 운영자 처리 메모 — ★고객에게 보이지 않는다★ 위 답변(replies)은
                    고객 앱에도 그대로 가는 공개 왕복이고, 이건 운영자끼리만 보는
                    비공개 처리 경위다(예: 환불 승인 경위, 중복 신고 표시). 둘을
                    섞으면 결재 사유가 고객 화면으로 샌다. */}
                <div className="flex flex-col gap-2 pt-2 border-t border-navy-700/60">
                  <div className="flex items-center justify-between">
                    <span className="text-xxs text-slate-500">
                      운영자 처리 메모 <span className="text-slate-600">(비공개 — 고객에게 보이지 않습니다)</span>
                    </span>
                    {noteQuery.isLoading && <span className="text-xxs text-slate-600">불러오는 중…</span>}
                  </div>
                  <textarea
                    value={note}
                    onChange={(e) => {
                      setNote(e.target.value)
                      setNoteEdited(true)
                      setNoteSaved(false)
                    }}
                    rows={2}
                    maxLength={2000}
                    placeholder="예: 환불 승인 경위, 결제팀 확인 중, 중복 신고 등 — 운영자끼리만 보는 처리 메모입니다."
                    className="w-full rounded-lg bg-navy-900 border border-navy-700 px-3 py-2 text-sm text-slate-200 outline-none focus:border-alpha-red"
                  />
                  {noteQuery.isError && (
                    <div className="text-xxs text-amber-400">
                      ⚠️ 기존 메모를 불러오지 못했습니다 — {errText(noteQuery.error)}. 저장하면 있던 메모가
                      덮어씌워질 수 있습니다.
                    </div>
                  )}
                  {/* ★모르면 안다고 하지 않는다(§178)★ 목록(최대 200건) 안에서 이
                      글을 못 찾았는데 전체 건수가 그보다 많으면, 메모가 «없다»가
                      아니라 «못 찾았다» — 저장하면 있던 메모를 지울 위험이 있다. */}
                  {!noteQuery.isLoading && !noteQuery.isError && noteQuery.data?.maybeMissed && (
                    <div className="text-xxs text-amber-400">
                      ⚠️ 처리 메모가 있는 글이 많아 이 글의 기존 메모를 확인하지 못했습니다 — 저장하면 덮어쓸
                      수 있습니다.
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2">
                    {noteMut.isError ? (
                      <span className="text-xxs text-rose-400">
                        ⚠️ 메모가 저장되지 않았습니다 — {errText(noteMut.error)}
                      </span>
                    ) : noteSaved && !noteMut.isPending ? (
                      <span className="text-xxs text-emerald-400">✅ 메모가 저장되었습니다</span>
                    ) : (
                      <span />
                    )}
                    <button
                      onClick={() => {
                        if (selected === null) return
                        noteMut.mutate(
                          { postId: selected, note },
                          {
                            onSuccess: () => {
                              setNoteEdited(false)
                              setNoteSaved(true)
                            },
                            onError: () => setNoteSaved(false),
                          },
                        )
                      }}
                      disabled={noteQuery.isLoading || noteMut.isPending}
                      className="px-4 py-2 rounded-lg text-xs font-bold bg-navy-700 border border-navy-600 text-white hover:bg-navy-600 disabled:opacity-40 whitespace-nowrap"
                    >
                      {noteMut.isPending ? '저장 중…' : '메모 저장'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

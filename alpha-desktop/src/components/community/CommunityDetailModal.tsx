/**
 * CommunityDetailModal — 커뮤니티 글 상세 (2026-07)
 *
 * 글 전문 + 댓글 목록(🤖 AI 자동댓글 포함) + 좋아요 / 신고 / 작성자 차단 / 댓글작성 / 본인글 삭제.
 * 데이터모델은 모바일 community-detail.tsx 와 동일(CommunityPostDetail).
 *
 * 인증: 읽기(상세)는 공개, 쓰기(좋아요·신고·차단·댓글·삭제)는 로그인 필요 → 미로그인 시 안내.
 * 본인글 삭제 버튼은 이 기기에서 작성한 글(getMyCommunityPostIds)에만 노출하고,
 * 삭제 권한 자체는 백엔드가 최종 강제(403)한다.
 */
import { useCallback, useEffect, useState } from 'react'
import {
  getCommunityPost,
  addCommunityComment,
  likeCommunityPost,
  reportCommunityPost,
  blockCommunityPostAuthor,
  deleteCommunityPost,
  getMyCommunityPostIds,
  removeMyCommunityPostId,
  getAuthToken,
  type CommunityPostDetail,
} from '../../api/backend'
import type { CommunityEventMsg } from '../../hooks/useBackendWS'
import { communityReportView, type CommunityReportView } from '../../lib/communityReportState'
import { communityLikeView, type CommunityLikeView } from '../../lib/communityLikeState'
import { communityDeleteView, type CommunityDeleteView } from '../../lib/communityDeleteState'
import { communityBlockView, type CommunityBlockView } from '../../lib/communityBlockState'
import {
  communityDetailLoadView,
  detailRefreshFailedNote,
  keepsShowingPost,
  DETAIL_REFRESHING_BADGE,
} from '../../lib/communityDetailLoadState'
import { toastSuccess, toastError, toastInfo } from '../Toast'
import { apiErrorText } from '../../lib/apiErrorText'

function timeAgo(iso: string | null): string {
  if (!iso) return ''
  const d = (Date.now() - new Date(iso).getTime()) / 1000
  if (d < 60) return '방금'
  if (d < 3600) return `${Math.floor(d / 60)}분 전`
  if (d < 86400) return `${Math.floor(d / 3600)}시간 전`
  return `${Math.floor(d / 86400)}일 전`
}

interface Props {
  postId: number
  onClose: () => void
  // 좋아요/댓글/삭제 등으로 목록 카운트가 바뀌면 상위 목록을 새로고침시킨다.
  onChanged?: () => void
  /**
   * 작성자 차단이 **확인된** 직후 그 글 번호를 목록에 넘긴다(조각 ㉝′).
   * ★왜 위로 넘기나★ 차단하면 이 모달은 닫히고, 그 글은 상세가 404 로 은닉해
   * (`community.py:200`) 다시 열 수 없다 — 되돌릴 수 있는 유일한 단서가 이 번호다.
   */
  onBlocked?: (postId: number) => void
}

export default function CommunityDetailModal({ postId, onClose, onChanged, onBlocked }: Props) {
  const [post, setPost] = useState<CommunityPostDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [comment, setComment] = useState('')
  const [sending, setSending] = useState(false)
  const [liking, setLiking] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [reporting, setReporting] = useState(false)
  const [blocking, setBlocking] = useState(false)
  // 신고 결과는 토스트로만 말하면 닫는 순간 사라진다 — 모달이 열려 있는 동안 버튼 옆에 흔적을 남긴다.
  const [reportView, setReportView] = useState<CommunityReportView | null>(null)
  // 좋아요도 같다 — 실패·'수 확인 안 됨' 은 하트 옆에 남는다(평범한 성공은 숫자가 대신 말한다).
  const [likeView, setLikeView] = useState<CommunityLikeView | null>(null)
  // 삭제도 같다 — 서버가 못 박지 않았으면 닫지 않고 버튼 옆에 흔적을 남긴다(글이 남아 있을 수 있다).
  const [deleteView, setDeleteView] = useState<CommunityDeleteView | null>(null)
  // 차단도 같다 — 확인 못 했으면 닫지 않고 버튼 옆에 사유를 남긴다(작성자가 안 걷혔을 수 있다).
  const [blockView, setBlockView] = useState<CommunityBlockView | null>(null)

  // ★조용한 새로고침은 조용히 실패해야 한다★ `load()` 는 WS `new_comment`(남이 이 글에
  // 댓글을 달 때)·`like` 로도 다시 돈다 — 그 실패로 읽던 글과 쓰던 댓글을 뺏지 않는다.
  const loadView = communityDetailLoadView(post !== null, error, loading)
  const staleNote = detailRefreshFailedNote(loadView)
  const showsPost = post !== null && keepsShowingPost(loadView)

  const isMine = getMyCommunityPostIds().includes(postId)

  const load = useCallback(async () => {
    setError(null)
    try {
      const p = await getCommunityPost(postId)
      setPost(p)
    } catch (e) {
      // 사유칸에 내부 API 경로와 JSON 껍데기를 싣지 않는다(조각 ㋕ᶜ).
      setError(apiErrorText(e, '잠시 후 다시 시도해주세요'))
    } finally {
      setLoading(false)
    }
  }, [postId])

  useEffect(() => {
    void load()
  }, [load])

  // Phase C3 — WS 커뮤니티 이벤트: 지금 열려 있는 글이면 즉시 반영.
  //   new_comment → 댓글 재조회 / like → 좋아요 수만 갱신(payload 의 likes, 없으면 재조회).
  //   목록 갱신은 CommunityPanel 이 같은 이벤트를 따로 듣고 처리하므로 onChanged 는 안 부른다.
  useEffect(() => {
    const onEvent = (ev: Event) => {
      const msg = (ev as CustomEvent<CommunityEventMsg>).detail
      if (msg?.type !== 'community_event') return
      if (msg.post_id !== postId) return
      if (msg.event === 'new_comment') {
        void load()
      } else if (msg.event === 'like') {
        if (typeof msg.likes === 'number') {
          const likes = msg.likes
          setPost((prev) => (prev ? { ...prev, like_count: likes } : prev))
        } else {
          void load()
        }
      }
    }
    window.addEventListener('alpha:community-event', onEvent as EventListener)
    return () => window.removeEventListener('alpha:community-event', onEvent as EventListener)
  }, [postId, load])

  const onLike = async () => {
    if (!getAuthToken()) {
      toastError('로그인이 필요합니다')
      return
    }
    if (liking) return
    setLiking(true)
    // ★서버가 무엇이라 답했는지로 말한다★ 2xx 를 받은 것과 반영을 못 박은 것은 다른 사실이다(§178).
    let view: CommunityLikeView
    try {
      view = communityLikeView(null, await likeCommunityPost(postId))
    } catch (e) {
      view = communityLikeView(e ?? new Error('알 수 없는 오류'), null)
    } finally {
      setLiking(false)
    }
    setLikeView(view)
    // 서버가 확인해 준 수만 화면에 올린다. 모르면 종전 숫자를 그대로 둔다(빈칸으로 만들지 않는다).
    if (view.likeCount !== null) {
      const n = view.likeCount
      setPost((prev) => (prev ? { ...prev, like_count: n } : prev))
    }
    if (view.failed) toastError(view.text)
    else if (view.kind === 'info') toastInfo(view.text)
    // 목록의 좋아요 수는 서버가 반영을 못 박았을 때만 새로고침한다.
    if (view.accepted) onChanged?.()
  }

  const onReport = async () => {
    if (!getAuthToken()) {
      toastError('로그인이 필요합니다')
      return
    }
    if (reporting) return
    if (!window.confirm('이 글을 신고할까요? (누적 시 자동으로 숨김 처리됩니다)')) return
    setReporting(true)
    // ★서버가 무엇이라 답했는지로 말한다★ 2xx 를 받은 것과 접수를 못 박은 것은 다른 사실이다(§178).
    let view: CommunityReportView
    try {
      view = communityReportView(null, await reportCommunityPost(postId))
    } catch (e) {
      view = communityReportView(e ?? new Error('알 수 없는 오류'), null)
    } finally {
      setReporting(false)
    }
    setReportView(view)
    if (view.kind === 'error') toastError(view.text)
    else if (view.kind === 'info') toastInfo(view.text)
    else toastSuccess(view.text)
    // 숨김은 목록에서도 빠지므로 상위에 알리고 닫는다. 접수만 된 경우는 글을 계속 읽게 둔다.
    if (view.hidden) {
      onChanged?.()
      onClose()
    }
  }

  // 작성자 차단(2026-07-12 스토어 UGC 요건) — 백엔드가 목록·상세에서 그 작성자를 걷어낸다.
  // AI 글·내 글에는 버튼을 내지 않는다(백엔드가 400 으로 막는 갈래 — 눌러 봐야 실패한다).
  const onBlock = async () => {
    if (!getAuthToken()) {
      toastError('로그인이 필요합니다')
      return
    }
    if (blocking) return
    if (
      !window.confirm(
        `'${post?.nickname ?? '이 작성자'}'님을 차단할까요?
` +
          '차단하면 이 작성자의 글과 댓글이 목록에서 빠집니다.',
      )
    )
      return
    setBlocking(true)
    // ★서버가 무엇이라 답했는지로 말한다★ 2xx 를 받은 것과 차단을 못 박은 것은 다른 사실이다(§178).
    let view: CommunityBlockView
    try {
      view = communityBlockView(null, await blockCommunityPostAuthor(postId))
    } catch (e) {
      view = communityBlockView(e ?? new Error('알 수 없는 오류'), null)
    } finally {
      setBlocking(false)
    }
    setBlockView(view)
    if (view.failed) toastError(view.text)
    else toastSuccess(view.text)
    // 차단이 확인되면 이 글은 더 이상 보이지 않는다(백엔드가 404 로 은닉) — 목록을 새로 읽고 닫는다.
    // 되돌릴 자리는 목록에 있다(조각 ㉝′) — 여기서 글 번호를 넘겨야 [차단 해제] 를 낼 수 있다.
    if (view.blocked) { onBlocked?.(postId); onChanged?.() }
    if (view.close) onClose()
  }

  const onSend = async () => {
    if (!getAuthToken()) {
      toastError('로그인이 필요합니다')
      return
    }
    if (!comment.trim() || sending) return
    setSending(true)
    try {
      const updated = await addCommunityComment(postId, comment.trim())
      setPost(updated)
      setComment('')
      onChanged?.()
    } catch (e) {
      toastError(`댓글 등록 실패: ${apiErrorText(e, '잠시 후 다시 시도해주세요')}`)
    } finally {
      setSending(false)
    }
  }

  const onDelete = async () => {
    if (!getAuthToken()) {
      toastError('로그인이 필요합니다')
      return
    }
    if (deleting) return
    if (!window.confirm('이 글을 삭제할까요? 되돌릴 수 없습니다.')) return
    setDeleting(true)
    // ★서버가 무엇이라 답했는지로 말한다★ 2xx 를 받은 것과 삭제를 못 박은 것은 다른 사실이다(§178).
    let view: CommunityDeleteView
    try {
      view = communityDeleteView(null, await deleteCommunityPost(postId))
    } catch (e) {
      // 백엔드가 본인 글이 아니면 403, 없으면 404 — 정직하게 사유 노출.
      view = communityDeleteView(e ?? new Error('알 수 없는 오류'), null)
    } finally {
      setDeleting(false)
    }
    setDeleteView(view)
    if (view.failed) toastError(view.text)
    else toastSuccess(view.text)
    // ★확인 못 했으면 '내 글' 표식을 지우지 않는다★ 지우면 삭제 버튼이 다시는 안 떠서
    // 글이 남아 있어도 고객이 다시 지울 방법을 잃는다.
    if (view.forgetMine) removeMyCommunityPostId(postId)
    if (view.deleted) onChanged?.()
    if (view.close) onClose()
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="bg-navy-900 border border-alpha-500/40 rounded-2xl w-[560px] max-w-[94vw] h-[80vh] max-h-[90vh] flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 헤더 */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-navy-700 shrink-0">
          <span className="text-xs text-alpha-300 font-semibold">
            {post ? post.category : '커뮤니티'}
          </span>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-bright hover:bg-navy-700 w-8 h-8 flex items-center justify-center rounded-lg transition-colors"
          >
            ✕
          </button>
        </div>

        {/* 본문 */}
        <div className="flex-1 overflow-auto px-5 py-4">
          {loadView.kind === 'loading' ? (
            <div className="flex items-center justify-center min-h-full text-sm text-slate-500">
              불러오는 중...
            </div>
          ) : loadView.kind === 'unreachable' ? (
            <div className="flex flex-col items-center justify-center min-h-full gap-3">
              <p className="text-sm text-loss">{loadView.note}</p>
              <p className="text-[0.6875rem] text-slate-500 max-w-xs text-center break-all">
                {loadView.reason}
              </p>
              <button
                onClick={() => { setLoading(true); void load() }}
                className="px-3 py-1.5 rounded-lg bg-navy-800 hover:bg-navy-700 border border-navy-600 text-slate-300 text-xs"
              >
                다시 시도
              </button>
            </div>
          ) : showsPost && post ? (
            <>
              {/* 갱신에 실패했거나 다시 받는 동안에만 붙는다 — 읽던 글은 그대로 두고
                  낡았다고만 말한다(§178). ★[다시 시도] 를 누른 회에 이 띠가 사라지면
                  안 된다★ 그 까닭은 `lib/communityDetailLoadState` 의 `refreshing` 머리말. */}
              {(loadView.kind === 'stale' || loadView.kind === 'refreshing') && (
                <div className="mb-3 flex items-center gap-2 rounded-lg border border-warn/30 bg-warn/10 px-3 py-2">
                  <span className="text-[0.6875rem] text-warn shrink-0">
                    {loadView.kind === 'stale' ? staleNote : DETAIL_REFRESHING_BADGE}
                  </span>
                  {/* ★사유를 툴팁에 숨기지 않는다★ 종전에는 이 줄이 `title=` 로만
                      사유를 들고 있어 마우스를 올려야 보였다 — 판정과 근거는
                      `lib/communityDetailLoadState` 의 `stale` 머리말에 있다. */}
                  <span className="text-[0.6875rem] text-slate-400 flex-1 break-all">
                    {loadView.note}
                  </span>
                  {/* ★다시 받는 중에는 손잡이를 안 남긴다★ 한 번 더 누르면 같은 조회가
                      겹쳐 돌고, 먼저 끝난 쪽이 나중 것을 덮는다. */}
                  {loadView.kind === 'stale' && (
                    <button
                      onClick={() => { setLoading(true); void load() }}
                      className="shrink-0 px-2 py-0.5 rounded bg-navy-800 hover:bg-navy-700 border border-navy-600 text-slate-300 text-[0.6875rem]"
                    >
                      다시 시도
                    </button>
                  )}
                </div>
              )}

              {/* 작성자 / 종목 / 시간 */}
              <div className="flex items-center gap-2 mb-2">
                <span className="text-xs text-slate-400 font-semibold">{post.nickname}</span>
                {post.symbol ? (
                  <span className="text-[0.625rem] text-blue-300 bg-blue-600/20 px-1.5 py-0.5 rounded">
                    {post.symbol}
                  </span>
                ) : null}
                <span className="flex-1" />
                <span className="text-[0.625rem] text-slate-500">{timeAgo(post.created_at)}</span>
              </div>

              <h3 className="text-lg font-bold text-bright mb-2 leading-snug">{post.title}</h3>
              <p className="text-sm text-slate-200 leading-relaxed whitespace-pre-wrap">
                {post.content}
              </p>

              {/* 액션 줄 — 버튼이 하나 늘었다(작성자 차단). 실패 흔적까지 겹치면 560px 모달
                  안쪽(520px)을 넘길 수 있어 `flex-wrap` 으로 **줄을 나눈다** — 넘침을
                  스크롤로 덮지 않는다(BACKLOG '좁은 패널' 항목의 규칙). */}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mt-4">
                <button
                  onClick={onLike}
                  disabled={liking}
                  className="flex items-center gap-1.5 text-alpha-300 hover:text-alpha-200 transition-colors disabled:opacity-50"
                  title={likeView?.failed ? likeView.text : '좋아요'}
                >
                  <span className="text-base leading-none">♥</span>
                  <span className="text-sm font-semibold">{post.like_count}</span>
                </button>
                {likeView?.trace && (
                  <span
                    className={`text-[0.6875rem] ${likeView.failed ? 'text-loss' : 'text-slate-500'}`}
                    title={likeView.text}
                  >
                    {/* ★「다시 시도」는 판정이 켠 회에만 적는다★ 반영됐는지 모르는 회에
                        권하면 백엔드가 토글이 아니라 +1 이라 좋아요가 두 번 올라간다
                        (`communityLikeState.retry` 머리말의 실측). */}
                    {likeView.retry ? `${likeView.trace} · 다시 시도` : likeView.trace}
                  </span>
                )}
                <div className="flex items-center gap-1.5 text-slate-500">
                  <span className="text-base leading-none">💬</span>
                  <span className="text-sm">{post.comment_count}</span>
                </div>
                <span className="flex-1" />
                {isMine && deleteView?.failed && (
                  <span className="text-[0.6875rem] text-loss" title={deleteView.text}>
                    {deleteView.trace}
                  </span>
                )}
                {isMine && (
                  <button
                    onClick={onDelete}
                    disabled={deleting}
                    className="text-[0.6875rem] text-slate-500 hover:text-loss transition-colors disabled:opacity-50"
                  >
                    {deleting ? '삭제 중...' : deleteView?.failed ? '다시 시도' : '삭제'}
                  </button>
                )}
                {reportView && (
                  <span
                    className={`text-[0.6875rem] ${reportView.failed ? 'text-loss' : 'text-slate-500'}`}
                    title={reportView.text}
                  >
                    {reportView.trace}
                  </span>
                )}
                <button
                  onClick={onReport}
                  disabled={reporting}
                  className="text-[0.6875rem] text-slate-500 hover:text-warn transition-colors disabled:opacity-50"
                >
                  {reporting ? '신고 중...' : reportView?.failed ? '다시 시도' : '신고'}
                </button>
                {blockView?.trace && (
                  <span className="text-[0.6875rem] text-loss" title={blockView.text}>
                    {blockView.trace}
                  </span>
                )}
                {!post.is_ai && !isMine && (
                  <button
                    onClick={onBlock}
                    disabled={blocking}
                    className="text-[0.6875rem] text-slate-500 hover:text-loss transition-colors disabled:opacity-50"
                    title="이 작성자의 글과 댓글을 목록에서 빼기"
                  >
                    {blocking ? '차단 중...' : blockView?.failed ? '다시 시도' : '작성자 차단'}
                  </button>
                )}
              </div>

              {/* 구분선 */}
              <div className="h-px bg-navy-700 my-4" />

              {/* 댓글 */}
              <p className="text-sm font-bold text-slate-200 mb-3">댓글 {post.comments.length}</p>

              {post.comments.length === 0 ? (
                <p className="text-xs text-slate-500 leading-relaxed">
                  첫 댓글을 남겨보세요. 질문은 🤖 AI 애널리스트가 답합니다 (문장 끝에 ? 또는 @AI).
                </p>
              ) : (
                <div className="space-y-2">
                  {post.comments.map((c) => (
                    <div
                      key={c.id}
                      className={[
                        'rounded-lg px-3 py-2',
                        c.is_ai
                          ? 'bg-blue-600/10 border border-blue-500/30'
                          : 'border-b border-navy-800',
                      ].join(' ')}
                    >
                      <div className="flex items-center gap-1.5 mb-1">
                        {c.is_ai && <span className="text-[0.6875rem]">🤖</span>}
                        <span
                          className={[
                            'text-[0.6875rem] font-semibold',
                            c.is_ai ? 'text-blue-300' : 'text-slate-400',
                          ].join(' ')}
                        >
                          {c.nickname}
                        </span>
                        <span className="flex-1" />
                        <span className="text-[0.625rem] text-slate-600">{timeAgo(c.created_at)}</span>
                      </div>
                      <p className="text-sm text-slate-200 leading-relaxed whitespace-pre-wrap">
                        {c.content}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : null}
        </div>

        {/* 댓글 입력 바 */}
        {showsPost && post && (
          <div className="flex items-center gap-2 px-4 py-3 border-t border-navy-700 shrink-0">
            <input
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  void onSend()
                }
              }}
              placeholder="댓글 입력 (질문은 끝에 ? 또는 @AI)"
              className="flex-1 bg-navy-950 border border-navy-600 rounded-full px-4 py-2 text-sm text-slate-200 placeholder-slate-600 focus:outline-none focus:border-alpha-500"
            />
            <button
              onClick={onSend}
              disabled={sending || !comment.trim()}
              className="shrink-0 w-10 h-10 rounded-full bg-alpha-500 hover:bg-alpha-600 text-white flex items-center justify-center transition-colors disabled:opacity-50"
              title="댓글 등록"
            >
              {sending ? '…' : '↑'}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

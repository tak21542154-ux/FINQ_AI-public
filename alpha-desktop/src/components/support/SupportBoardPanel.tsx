/**
 * SupportBoardPanel — 고객 게시판(오류신고·건의) (2026-09-06, 조각 ②)
 *
 * ★왜 폼이 아니라 게시판인가★ 지금까지 앱 안에서 오류를 알릴 길은 **없었다**
 * (데스크톱에서 문의/게시판 API 를 부르는 곳 0건). 홈페이지의 한 방향 접수 폼은
 * 보내면 끝이라, 고객은 자기가 무엇을 보냈는지도 답이 왔는지도 다시 볼 수 없었다.
 * 이 화면은 왕복이다 — 내 글 목록 · 그 글에 달린 **운영자 답변** · 내가 덧붙이는
 * 추가 설명이 한 자리에 남는다.
 *
 * ★서버가 문구의 주인이다★ 유형·상태·답글 작성자 이름은 서버가 준 `*_label` 을
 * 그대로 쓴다(`lib/supportBoardView.ts` 의 `supportLabel`). 화면이 어휘를 새로 지으면
 * 서버가 상태를 하나 늘리는 날 PC 만 옛말을 한다.
 *
 * ★§178 — 없는 것을 말하지 않는다★
 * · 목록의 답글 수는 「답글 n」이지 「답변 n」이 아니다. 서버 `reply_count` 에는 내가
 *   덧붙인 설명도 섞여 있다(`supportReplyCountText` 의 주석 참고). 운영자가 실제로
 *   답했는지는 서버가 따로 세어 주는 `staff_reply_count` 만 말할 수 있고, 그 규칙은
 *   `supportStaffReplyText` 에 있다 — 값을 안 주는 서버에서는 아무 표시도 하지 않는다.
 * · 그 답변 수는 「지금 누구 차례인가」를 말하지 못한다. 운영자가 답한 뒤 고객이 다시
 *   물은 글은 답변 수가 1 이상이면서도 답을 기다리는 중이다 — 목록의 배지는 서버
 *   `awaiting_reply` 를 같이 보는 `supportAnswerBadge` 가 정한다(그 값이 없는 서버면
 *   예전 그대로 답변 수만 적는다).
 * · 상태는 서버가 준 것만 쓴다. 답글이 달렸다고 화면이 '처리 중' 으로 올리지 않는다.
 * · 앱 버전을 못 읽으면 **빈 값으로 보낸다** — 틀린 버전은 CS 를 엉뚱한 빌드로 보낸다.
 * · 등록·답글의 성패는 서버 응답으로만 말한다(예외가 안 났다고 성공이라 하지 않는다 —
 *   이 라우터는 실패를 400/403/404 로 내므로 apiFetch 가 실제로 던진다).
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  listSupportPosts,
  getSupportPost,
  createSupportPost,
  addSupportReply,
  getAuthToken,
  type SupportPost,
  type SupportPostDetail,
} from '../../api/backend'
import { apiErrorText } from '../../lib/apiErrorText'
import {
  SUPPORT_KINDS,
  supportLabel,
  supportComposeCheck,
  supportReplyCheck,
  supportReplyCountText,
  supportAnswerBadge,
  supportListView,
  supportStaleNote,
  supportMoreView,
  supportMergePosts,
  SUPPORT_PAGE_SIZE,
  SUPPORT_CONTENT_MAX,
} from '../../lib/supportBoardView'
import { markSupportPostSeen, staffReplySeenValue } from '../../lib/supportUnread'
import {
  recentErrors,
  mergeRecentErrorsByText,
  recentErrorSummary,
  recentErrorBlock,
  recentErrorClearConfirm,
  recentErrorClearedNote,
  appendRecentErrorBlock,
  type RecentError,
} from '../../lib/recentErrors'
import { supportOpenPostId } from '../../lib/supportOpenRequest'
import { kstStampLabel } from '../../lib/scheduledFailAt'
import { toastError, toastSuccess } from '../Toast'

/**
 * 글·답변에 적히는 시각 한 칸 — **한국시간(KST)** 으로, KST 라고 적어서.
 *
 * ★왜 화면이 제 손으로 안 찍나(2026-09-24 · 조각 ᵈʳᵛ-h⁴ᵐ⁶²¹ᵃ¹¹ᴾ²)★ 종전 이 자리는
 * `new Date(iso).toLocaleString('ko-KR', …)` 이라 **기기 시간대**로 찍혔고 시간대
 * 표기가 **0글자**였다. 이 글의 시각은 고객 혼자 보는 값이 아니라 **고객과 운영자가
 * 같이 놓고 이야기하는 값**이다(운영자는 KST 로 본다) — 어긋나면 「어제 3시에 올린
 * 글」이 서로 다른 글이 된다. 게다가 표기가 없으니 어긋난 줄도 모른다.
 * 그리고 `created_at` 은 offset 없이 올 수 있어(`DateTime(timezone=True)` 가
 * SQLite 에서는 naive 다) 그때는 KST PC 에서도 9시간 이르게 찍혔다.
 * ★같은 화면이 이미 KST 를 적고 있었다★ 이 패널이 오류신고 글 본문에 싣는
 * 「최근에 뜬 오류」 줄은 `kstStampLabel` 로 `26/09/24 13:38 KST` 를 적는다
 * (`lib/recentErrors.ts`). 글 머리의 시각만 기기 시간대라 **한 화면에 두 시간대가
 * 섞여 있었다.** 그래서 새 규칙을 짓지 않고 **그 한 벌을 그대로 부른다.**
 *
 * ★이름을 남기지 않는다★ 부르는 자리 셋은 `kstStampLabel` 을 **그대로** 부른다 —
 * 화면 안에 사본(별칭)을 두면 다음 사람이 그것을 고치려 든다.
 */

interface Props {
  onClose: () => void
  /**
   * 열자마자 **펼쳐 놓을 글 번호** (2026-09-17, 조각 ⓐ-3‴).
   *
   * 오류 화면이 「접수했습니다 — N번 글」이라 적고 보낸 번호다. **모르면 `null`**
   * 이고, 그때는 종전처럼 목록을 연다 — 없는 번호를 열려다 「글을 불러오지
   * 못했습니다」를 보여 주지 않는다(§178).
   */
  initialPostId?: number | null
  /**
   * 열자마자 **펼쳐 놓을 자리** (2026-09-24, 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ ⑴).
   *
   * 크래시 화면이 남긴 쪽지로 열린 회에 `'write'` 가 온다 — 그 고객은 방금 난 오류를
   * 붙이러 온 것이라 목록을 한 번 더 지날 이유가 없다(판정은
   * `lib/supportOpenRequest.supportBoardOpenTarget`, 폰과 같은 모양이다).
   * 손으로 [🛟 오류신고·건의] 를 누른 회는 이 칸이 없어 **종전 그대로 목록**이다.
   * `initialPostId` 가 있으면 그쪽이 이긴다 — 접수한 글이 곧 쓰려던 글이다.
   */
  initialView?: 'list' | 'write'
}

type Mode = { view: 'list' } | { view: 'write' } | { view: 'detail'; id: number }

export default function SupportBoardPanel({ onClose, initialPostId = null, initialView = 'list' }: Props) {
  const loggedIn = !!getAuthToken()

  const [mode, setMode] = useState<Mode>({ view: 'list' })
  const [posts, setPosts] = useState<SupportPost[]>([])
  const [total, setTotal] = useState<number | null>(null)
  const [loading, setLoading] = useState(false)
  const [loadedOnce, setLoadedOnce] = useState(false)
  // 지금까지 읽어 둔 장수. 「더 보기」로만 늘고, 새로고침은 **읽던 만큼** 다시 읽는다 —
  // 목록으로 돌아올 때마다 50건으로 접히면 방금 읽던 오래된 글이 화면에서 사라진다.
  const [pagesLoaded, setPagesLoaded] = useState(1)
  const [loadingMore, setLoadingMore] = useState(false)
  const [listError, setListError] = useState<string | null>(null)

  // 작성
  const [kind, setKind] = useState('bug')
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [submitting, setSubmitting] = useState(false)
  // 사라진 오류 토스트를 여기서 다시 꺼내 쓴다(`lib/recentErrors`). 글쓰기로 들어갈 때
  // 한 번 읽는다 — 쓰는 동안 목록이 바뀌어 방금 본 건수와 달라지면 오히려 헷갈린다.
  const [recent, setRecent] = useState<RecentError[]>([])
  const [attached, setAttached] = useState(false)
  // 「지우기」는 되돌릴 수 없다 — 한 번 더 묻고 나서만 지운다.
  const [confirmClear, setConfirmClear] = useState(false)
  // 지운 뒤에도 한 줄은 남긴다. 칸이 그냥 사라지면 고객은 지워진 것인지 모른다.
  const [clearedNote, setClearedNote] = useState<string | null>(null)
  // 앱 버전 — main(app.getVersion())만 안다. 못 받으면 빈 값(지어내지 않는다).
  const [appVersion, setAppVersion] = useState('')

  // 상세
  const [detail, setDetail] = useState<SupportPostDetail | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState<string | null>(null)
  const [reply, setReply] = useState('')
  const [replying, setReplying] = useState(false)

  useEffect(() => {
    let cancelled = false
    void window.electronAPI?.getAppInfo?.()
      .then((i) => { if (!cancelled && i?.version) setAppVersion(i.version) })
      .catch(() => { /* 구버전 main — 버전을 지어내지 않는다 */ })
    return () => { cancelled = true }
  }, [])

  // 콜백이 장수 때문에 새로 만들어지면 아래 `useEffect` 가 다시 돌아 목록을 두 번 읽는다.
  const pagesLoadedRef = useRef(1)
  useEffect(() => { pagesLoadedRef.current = pagesLoaded }, [pagesLoaded])

  const loadList = useCallback(async (pages?: number) => {
    if (!loggedIn) return
    const raw = pages ?? pagesLoadedRef.current
    const want = Number.isFinite(raw) ? Math.max(1, Math.trunc(raw)) : 1
    setLoading(true)
    try {
      // 서버 한 장의 최대가 50건이라(`PAGE_SIZE_MAX`) 읽던 장수만큼 이어 읽는다.
      // 대부분의 고객은 want === 1 이라 요청 수는 종전 그대로 한 번이다.
      let acc: SupportPost[] = []
      let last = 0
      for (let page = 1; page <= want; page++) {
        const r = await listSupportPosts({ page, size: SUPPORT_PAGE_SIZE })
        const got = r.posts || []
        acc = supportMergePosts(acc, got)
        last = typeof r.total === 'number' ? r.total : NaN
        // 서버가 더 줄 게 없으면 거기서 멈춘다 — 빈 장을 더 부르지 않는다.
        // 통째로 빈 장이었다면 그 장은 «읽은 장»으로 세지 않는다(운영자가 글을 지워
        // 건수가 줄어든 뒤에도 새로고침마다 없는 장을 한 번씩 더 부르게 된다).
        if (got.length < SUPPORT_PAGE_SIZE) {
          setPagesLoaded(got.length > 0 ? page : Math.max(1, page - 1))
          break
        }
        if (page === want) setPagesLoaded(page)
      }
      setPosts(acc)
      setTotal(Number.isFinite(last) ? last : null)
      setListError(null)
      setLoadedOnce(true)
    } catch (e) {
      // ★읽어 둔 목록을 지우지 않는다★ 사라지면 고객은 글이 없어진 줄 안다.
      setListError(apiErrorText(e, '목록을 불러오지 못했습니다'))
    } finally {
      setLoading(false)
    }
  }, [loggedIn])

  /**
   * 「더 보기」 — 다음 한 장만 이어 붙인다.
   *
   * ★실패해도 읽어 둔 것을 지우지 않는다★ 장수도 올리지 않는다(다음 새로고침이
   * 없는 장을 부르지 않게). 사유는 목록 위 같은 자리에 붙는다.
   */
  const loadMore = useCallback(async () => {
    if (!loggedIn || loadingMore) return
    const next = pagesLoadedRef.current + 1
    setLoadingMore(true)
    try {
      const r = await listSupportPosts({ page: next, size: SUPPORT_PAGE_SIZE })
      setPosts((prev) => supportMergePosts(prev, r.posts || []))
      if (typeof r.total === 'number') setTotal(r.total)
      setPagesLoaded(next)
      setListError(null)
    } catch (e) {
      setListError(apiErrorText(e, '다음 목록을 불러오지 못했습니다'))
    } finally {
      setLoadingMore(false)
    }
  }, [loggedIn, loadingMore])

  useEffect(() => { void loadList() }, [loadList])

  const openDetail = useCallback(async (id: number) => {
    setMode({ view: 'detail', id })
    setDetail(null)
    setDetailError(null)
    setReply('')
    setDetailLoading(true)
    try {
      const d = await getSupportPost(id)
      setDetail(d)
      // ★여기서만 '읽음' 을 적는다★ 목록을 스쳐 본 것은 답변을 본 것이 아니다.
      //   적는 값은 **지금 화면에 그려진 운영자 답변 수**이고, 그것을 셀 수 없으면
      //   아무것도 적지 않는다(`staffReplySeenValue`). 도구줄 배지가 이 값을 본다.
      markSupportPostSeen(id, staffReplySeenValue(d))
    } catch (e) {
      setDetailError(apiErrorText(e, '글을 불러오지 못했습니다'))
    } finally {
      setDetailLoading(false)
    }
  }, [])

  // ★접수한 그 글로 **바로** 들어간다 (2026-09-17, 조각 ⓐ-3‴)★
  //   오류 화면은 「N번 글로 남았습니다」라고 번호를 읽어 주고서도, 게시판은 목록으로만
  //   열려 고객이 그 번호를 **눈으로 다시 찾게** 했다. 이제 쪽지(`supportOpenRequest`)가
  //   실어 온 번호가 있으면 그 글을 펼친 채로 뜨게 한다.
  // ★한 번만 한다★ 고객이 [목록] 로 나가면 다시 끌어당기지 않는다(`ref` 로 무는다).
  // ★모르면 아무것도 하지 않는다(§178)★ `initialPostId` 가 `null` 이면 종전처럼 목록이다.
  // ★번호를 «모르는» 회는 목록이 아니라 글쓰기다 (2026-09-24, 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ ⑴)★
  //   이 prop 들이 서는 회는 크래시 화면이 남긴 쪽지로 열린 회뿐이다 — 그 고객은 방금
  //   난 오류를 붙이러 온 것이고, 붙이는 칸(`appendRecentErrorBlock`)은 글쓰기 안에 있다.
  //   종전에는 목록에 떨어져 [＋ 오류신고·건의 남기기] 를 한 번 더 눌러야 했다.
  //   폰은 이미 이렇게 연다(`supportBoardHrefFor`). 손으로 연 회는 `initialView` 가
  //   없어 **한 글자도 안 바뀐다**(목록이다).
  const openedInitialRef = useRef(false)
  useEffect(() => {
    if (openedInitialRef.current) return
    // ★판정은 한 벌이다★ 「펼칠 수 있는 번호인가」는 쪽지를 푸는 쪽
    //   (`supportOpenPostId`)이 이미 쥐고 있다. 여기서 같은 조건을 다시 적으면
    //   한쪽만 고쳐지는 날 두 판정이 갈린다 — 이 저장소가 되풀이해 고쳐 온 꼴이다.
    const openId = supportOpenPostId(initialPostId)
    if (openId !== null) {
      openedInitialRef.current = true
      void openDetail(openId)
      return
    }
    if (initialView !== 'write') return
    openedInitialRef.current = true
    openWrite()
    // openWrite 는 렌더마다 새로 만들어지는 평범한 함수다. 여기서 의존성에 넣으면
    // 매 렌더 재실행이라 `ref` 가 막아 주긴 하지만 뜻이 흐려진다 — 한 번만 도는
    // 자리이므로 초기값 둘만 본다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPostId, initialView, openDetail])

  /**
   * 글쓰기로 들어간다. 이때 「최근 오류」를 한 번 읽는다.
   * ★쓰는 도중에 목록을 갈아 끼우지 않는다★ 방금 「2건」이라고 본 것이 붙일 때 3건이면
   *   고객은 제가 안 본 것을 함께 접수하게 된다.
   */
  const openWrite = () => {
    /* ★같은 문장은 한 줄로 모아 읽는다 (조각 ⓐ-1ᵃ¹′)★ 그러지 않으면 「최근 오류
       3건」이라고 적힌 것을 붙였는데 본문에 **같은 문장이 두 줄** 들어가고, 되풀이인
       것이 각각 한 번씩으로 보인다 — 운영자도 되풀이를 못 알아본다. */
    setRecent(mergeRecentErrorsByText(recentErrors.list()))
    setAttached(false)
    setConfirmClear(false)
    setClearedNote(null)
    setMode({ view: 'write' })
  }

  /**
   * 담아 둔 오류를 이 PC 에서 지운다.
   * ★되묻고 나서만 지운다★ 서버에 없는 기록이라 되돌릴 수 없다.
   * ★본문에 붙인 글자는 건드리지 않는다★ 고객이 쓴 글을 말없이 고치지 않는다 —
   *   대신 「그대로 남아 있다」고 적어 준다.
   */
  const onClearRecent = () => {
    const cleared = recent.length
    recentErrors.clear()
    setRecent([])
    setConfirmClear(false)
    setClearedNote(recentErrorClearedNote(cleared, attached))
  }

  /**
   * 최근 오류를 본문 뒤에 붙인다. 고객이 적어 둔 글은 한 글자도 안 지운다.
   * ★서버가 받는 길이 안에서만 붙인다★ 넘치게 붙여 놓고 접수 단추에서 막으면,
   *   고객은 제가 쓴 글을 어디서 지워야 하는지 모른다.
   */
  const onAttachRecent = () => {
    const base = content.replace(/\s+$/, '')
    const room = SUPPORT_CONTENT_MAX - base.length - (base ? 2 : 0) - 1
    const block = recentErrorBlock(recent, room)
    if (!block.text) {
      toastError('본문이 너무 길어 오류 내용을 붙일 자리가 없습니다')
      return
    }
    setContent(appendRecentErrorBlock(content, block.text))
    setAttached(true)
  }

  /** 담긴 것이 없으면 `null` — 화면은 그 줄을 그리지 않는다. */
  const summary = recentErrorSummary(recent)
  /** 되묻는 문장. 지울 것이 없으면 `null` — 손잡이도 그리지 않는다. */
  const clearConfirm = recentErrorClearConfirm(recent)

  const onSubmit = async () => {
    const check = supportComposeCheck({ kind, title, content })
    if (!check.ok) { toastError(check.reason || '내용을 확인해 주세요'); return }
    setSubmitting(true)
    try {
      const created = await createSupportPost({
        kind, title: title.trim(), content: content.trim(),
        app_version: appVersion, platform: 'desktop',
      })
      toastSuccess(`접수되었습니다 (#${created.id})`)
      setTitle(''); setContent(''); setKind('bug'); setAttached(false)
      setConfirmClear(false); setClearedNote(null)
      await loadList()
      await openDetail(created.id)
    } catch (e) {
      toastError(apiErrorText(e, '등록하지 못했습니다'))
    } finally {
      setSubmitting(false)
    }
  }

  const onReply = async () => {
    if (mode.view !== 'detail') return
    const check = supportReplyCheck(reply)
    if (!check.ok) { toastError(check.reason || '내용을 확인해 주세요'); return }
    setReplying(true)
    try {
      await addSupportReply(mode.id, reply.trim())
      setReply('')
      const d = await getSupportPost(mode.id)
      setDetail(d)
      // 다시 받아 온 글타래도 지금 눈앞에 있다 — 그 사이 운영자 답변이 늘었다면
      // 그것까지 본 것이다. 셀 수 없으면 적지 않는다(§178).
      markSupportPostSeen(mode.id, staffReplySeenValue(d))
      void loadList()
    } catch (e) {
      toastError(apiErrorText(e, '보내지 못했습니다'))
    } finally {
      setReplying(false)
    }
  }

  const view = supportListView({
    loggedIn, loadedOnce, loading, error: listError, count: posts.length,
  })
  const stale = supportStaleNote({ loadedOnce, error: listError })
  const more = supportMoreView({ shown: posts.length, total, loading: loadingMore })

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="bg-navy-900 border border-alpha-500/40 rounded-2xl w-[720px] max-w-[95vw] h-[85vh] flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 헤더 — 큰글씨에서 한 줄에 못 서므로 접힌다(다른 패널과 같은 규칙) */}
        <div className="flex flex-wrap items-center justify-between gap-y-1 px-5 py-3.5 border-b border-navy-700 shrink-0">
          <div className="flex items-center gap-2">
            {mode.view !== 'list' && (
              <button
                onClick={() => { setMode({ view: 'list' }); void loadList() }}
                className="px-2 py-0.5 rounded border border-navy-600 text-xxs text-slate-400 hover:text-bright hover:border-alpha-500/60"
              >
                ← 목록
              </button>
            )}
            <h2 className="text-base font-bold text-bright">🛟 오류신고·건의</h2>
            {mode.view === 'list' && total != null && (
              <span className="text-xxs text-slate-500">내 글 {total}건</span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            {mode.view === 'list' && loggedIn && (
              <>
                <button
                  onClick={() => void loadList()}
                  disabled={loading}
                  className="px-2 py-1 rounded border border-navy-600 text-xxs text-slate-400 hover:text-bright hover:border-alpha-500/60 disabled:opacity-50"
                >
                  {loading ? '새로고침 중…' : '↻ 새로고침'}
                </button>
                <button
                  onClick={openWrite}
                  className="px-2.5 py-1 rounded border border-alpha-500/60 text-xxs text-alpha-300 hover:text-bright hover:bg-alpha-600/20"
                >
                  ＋ 새 글 쓰기
                </button>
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

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {/* ── 목록 ─────────────────────────────────────────── */}
          {mode.view === 'list' && (
            <>
              {stale && (
                <div className="mb-3 px-3 py-2 rounded border border-amber-500/40 bg-amber-500/10 text-xxs text-amber-300">
                  {stale}
                </div>
              )}
              {view.kind !== 'list' ? (
                <div className="h-full flex flex-col items-center justify-center gap-2 text-center">
                  <div className="text-sm text-slate-400">{view.note}</div>
                  {view.kind === 'error' && (
                    <button
                      onClick={() => void loadList()}
                      className="px-3 py-1 rounded border border-navy-600 text-xxs text-slate-300 hover:border-alpha-500/60"
                    >
                      다시 시도
                    </button>
                  )}
                  {view.kind === 'empty' && (
                    <button
                      onClick={openWrite}
                      className="px-3 py-1 rounded border border-alpha-500/60 text-xxs text-alpha-300 hover:text-bright"
                    >
                      ＋ 첫 글 쓰기
                    </button>
                  )}
                </div>
              ) : (
                <ul className="flex flex-col gap-1.5">
                  {posts.map((p) => {
                    const replies = supportReplyCountText(p.reply_count)
                    // ★「답변 n」과 「지금 누구 차례인가」는 다른 질문이다★ 운영자가 답한 뒤
                    //   내가 다시 물은 글은 답변 수가 1 이상이면서도 답을 기다리는 중이다.
                    const answered = supportAnswerBadge({
                      staffReplyCount: p.staff_reply_count,
                      awaitingReply: p.awaiting_reply,
                    })
                    return (
                      <li key={p.id}>
                        <button
                          onClick={() => void openDetail(p.id)}
                          className="w-full text-left px-3 py-2.5 rounded-lg bg-navy-800/60 border border-navy-700 hover:border-alpha-500/50 transition-colors"
                        >
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="px-1.5 py-0.5 rounded bg-navy-700 text-[0.625rem] text-slate-300 whitespace-nowrap">
                              {supportLabel(p.kind_label, p.kind)}
                            </span>
                            <span className="px-1.5 py-0.5 rounded border border-navy-600 text-[0.625rem] text-slate-400 whitespace-nowrap">
                              {supportLabel(p.status_label, p.status)}
                            </span>
                            <span className="flex-1 min-w-0 truncate text-sm text-slate-200">{p.title}</span>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-[0.625rem] text-slate-500">
                            <span>#{p.id}</span>
                            <span>{kstStampLabel(p.created_at)}</span>
                            {/* ★「답변」이 아니라 「답글」이다★ 내가 덧붙인 것도 섞여 있다(§178) */}
                            {replies && <span className="text-alpha-400">{replies}</span>}
                            {/* ★답이 «왔다»고 말할 수 있는 유일한 자리★ 서버가 운영자 답변만
                                따로 세어 준 값이다. 안 주는 서버면 아무 말도 하지 않는다(§178).
                                내가 다시 물어 답을 기다리는 줄은 초록이 아니라 노랑이다. */}
                            {answered && (
                              <span
                                title={answered.title || undefined}
                                className={
                                  answered.tone === 'reasked'
                                    ? 'px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300 whitespace-nowrap'
                                    : 'px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 whitespace-nowrap'
                                }
                              >
                                {answered.tone === 'reasked' ? '⏳' : '↩'} {answered.text}
                              </span>
                            )}
                            {p.app_version && <span>v{p.app_version}</span>}
                          </div>
                        </button>
                      </li>
                    )
                  })}
                  {/* ★여기가 종전에 «말없이 잘리던» 자리다★ 머리글은 서버가 준 건수를
                      말하는데 줄은 한 장(50건)뿐이라, 51번째보다 오래된 내 글은 앱 안에서
                      다시 볼 길이 없었다. 더 있을 때만 말하고, 더 있는지 모르면(옛 서버)
                      아무 말도 하지 않는다(§178 — `supportMoreView`). */}
                  {more.note && (
                    <li className="mt-1 flex flex-col items-center gap-1.5">
                      <button
                        onClick={() => void loadMore()}
                        disabled={!more.canLoadMore}
                        className="px-3 py-1.5 rounded border border-navy-600 text-xxs text-slate-300 hover:text-bright hover:border-alpha-500/60 disabled:opacity-50"
                      >
                        {loadingMore ? '불러오는 중…' : '＋ 더 보기'}
                      </button>
                      <span className="text-[0.625rem] text-slate-500">{more.note}</span>
                    </li>
                  )}
                </ul>
              )}
            </>
          )}

          {/* ── 작성 ─────────────────────────────────────────── */}
          {mode.view === 'write' && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-1.5">
                {SUPPORT_KINDS.map((k) => (
                  <button
                    key={k.value}
                    onClick={() => setKind(k.value)}
                    className={`px-2.5 py-1 rounded text-xxs border transition-colors ${
                      kind === k.value
                        ? 'border-alpha-500 text-alpha-300 bg-alpha-600/20'
                        : 'border-navy-600 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {k.label}
                  </button>
                ))}
              </div>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="제목"
                maxLength={200}
                className="px-3 py-2 rounded bg-navy-800 border border-navy-700 text-sm text-slate-200 focus:outline-none focus:border-alpha-500/60"
              />
              <textarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="어떤 화면에서, 무엇을 하다가, 무엇이 일어났는지 적어 주세요."
                rows={10}
                maxLength={5000}
                className="px-3 py-2 rounded bg-navy-800 border border-navy-700 text-sm text-slate-200 resize-none focus:outline-none focus:border-alpha-500/60"
              />
              {/*
                ★사라진 오류 알림을 여기서 되찾는다★ 전역 오류 토스트는 몇 초 뒤 없어지는데,
                그 토스트가 하는 말이 「고객 게시판에 남겨 주세요」다. 담긴 것이 없으면
                이 줄 자체를 **안 그린다**(§178 — 없는 것을 말하지 않는다).
              */}
              {(summary || clearedNote) && (
                <div className="flex flex-col gap-1.5 px-3 py-2 rounded bg-navy-800/60 border border-navy-700">
                  {summary && (
                    <div className="flex items-start gap-2">
                      <div className="flex-1 min-w-0">
                        <div className="text-xxs text-amber-300/90">{summary}</div>
                        {/* 서버에 있는 기록이 아니다 — 어디에 있는 것인지 그대로 적는다 */}
                        <div className="mt-0.5 text-[0.625rem] text-slate-500 leading-relaxed">
                          이 PC 에서 알림으로 떴던 오류입니다. 서버로 보내진 적이 없어
                          붙이지 않으면 운영자는 볼 수 없습니다. 이 PC 에만 7일간 남습니다.
                        </div>
                      </div>
                      <button
                        onClick={onAttachRecent}
                        disabled={attached}
                        className="shrink-0 px-2.5 py-1 rounded border border-alpha-500/60 text-xxs text-alpha-300 hover:text-bright hover:bg-alpha-600/20 disabled:opacity-50"
                      >
                        {attached ? '본문에 붙였습니다' : '본문에 붙이기'}
                      </button>
                      {/*
                        ★남는 것이 있으면 지울 손잡이도 있어야 한다★ 이제 이 기록은
                        앱을 껐다 켜도 7일간 이 PC 에 남는다(`recentErrorsStore`).
                        그런데 고객이 스스로 지울 자리가 여태 0곳이었다(`clear()` 호출부 0건).
                      */}
                      <button
                        onClick={() => setConfirmClear(true)}
                        disabled={confirmClear}
                        className="shrink-0 px-2.5 py-1 rounded border border-navy-600 text-xxs text-slate-400 hover:text-slate-200 hover:border-slate-500 disabled:opacity-50"
                      >
                        지우기
                      </button>
                    </div>
                  )}
                  {/* ★되돌릴 수 없다★ 한 번 더 묻고, 무엇이 사라지는지 그대로 적는다 */}
                  {summary && confirmClear && clearConfirm && (
                    <div className="flex items-start gap-2 pt-1.5 border-t border-navy-700">
                      <div className="flex-1 min-w-0 text-[0.625rem] text-slate-400 leading-relaxed">
                        {clearConfirm}
                      </div>
                      <button
                        onClick={onClearRecent}
                        className="shrink-0 px-2.5 py-1 rounded border border-rose-500/60 text-xxs text-rose-300 hover:text-bright hover:bg-rose-600/20"
                      >
                        지웁니다
                      </button>
                      <button
                        onClick={() => setConfirmClear(false)}
                        className="shrink-0 px-2.5 py-1 rounded border border-navy-600 text-xxs text-slate-400 hover:text-slate-200"
                      >
                        그만두기
                      </button>
                    </div>
                  )}
                  {/* 지운 뒤 — 칸이 그냥 사라지면 지워진 것인지 알 수 없다 */}
                  {clearedNote && (
                    <div className="text-[0.625rem] text-slate-500 leading-relaxed">{clearedNote}</div>
                  )}
                </div>
              )}
              {/* ★무엇이 같이 전송되는지 숨기지 않는다★ 버전을 못 읽었으면 못 읽었다고 적는다 */}
              <div className="text-[0.625rem] text-slate-500">
                {appVersion
                  ? `앱 버전 v${appVersion} · PC 앱 정보가 함께 전송됩니다.`
                  : '앱 버전을 읽지 못해 버전 없이 접수됩니다. (PC 앱에서 보낸 글로만 표시됩니다)'}
                {' '}이메일·전화번호·계좌 정보는 보내지 않습니다.
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => void onSubmit()}
                  disabled={submitting}
                  className="px-4 py-1.5 rounded border border-alpha-500/60 text-xs text-alpha-300 hover:text-bright hover:bg-alpha-600/20 disabled:opacity-50"
                >
                  {submitting ? '보내는 중…' : '접수하기'}
                </button>
                <button
                  onClick={() => setMode({ view: 'list' })}
                  disabled={submitting}
                  className="px-3 py-1.5 rounded border border-navy-600 text-xs text-slate-400 hover:text-bright disabled:opacity-50"
                >
                  취소
                </button>
              </div>
            </div>
          )}

          {/* ── 상세 (답변 읽기 · 덧붙이기) ────────────────────── */}
          {mode.view === 'detail' && (
            <div className="flex flex-col gap-3">
              {detailLoading && <div className="text-sm text-slate-400">불러오는 중…</div>}
              {!detailLoading && detailError && (
                <div className="flex flex-col items-start gap-2">
                  <div className="text-sm text-slate-400">{detailError}</div>
                  <button
                    onClick={() => void openDetail(mode.id)}
                    className="px-3 py-1 rounded border border-navy-600 text-xxs text-slate-300 hover:border-alpha-500/60"
                  >
                    다시 시도
                  </button>
                </div>
              )}
              {!detailLoading && detail && (
                <>
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-1.5 py-0.5 rounded bg-navy-700 text-[0.625rem] text-slate-300">
                        {supportLabel(detail.kind_label, detail.kind)}
                      </span>
                      <span className="px-1.5 py-0.5 rounded border border-navy-600 text-[0.625rem] text-slate-400">
                        {supportLabel(detail.status_label, detail.status)}
                      </span>
                      <span className="text-[0.625rem] text-slate-500">#{detail.id} · {kstStampLabel(detail.created_at)}</span>
                    </div>
                    <h3 className="mt-1.5 text-sm font-semibold text-bright break-words">{detail.title}</h3>
                    <p className="mt-2 text-sm text-slate-300 whitespace-pre-wrap break-words">{detail.content}</p>
                  </div>

                  <div className="border-t border-navy-700 pt-3 flex flex-col gap-2">
                    {detail.replies.length === 0 ? (
                      // ★답을 지어내지 않는다(§178)★ 언제 답한다는 약속도 하지 않는다.
                      <div className="text-xxs text-slate-500">아직 달린 글이 없습니다.</div>
                    ) : (
                      detail.replies.map((r) => (
                        <div
                          key={r.id}
                          className={`px-3 py-2 rounded-lg border ${
                            r.is_staff
                              ? 'bg-alpha-600/10 border-alpha-500/40'
                              : 'bg-navy-800/60 border-navy-700'
                          }`}
                        >
                          <div className="flex items-center gap-2 text-[0.625rem]">
                            <span className={r.is_staff ? 'text-alpha-300 font-semibold' : 'text-slate-400'}>
                              {supportLabel(r.author_label, r.is_staff ? '운영자' : '작성자')}
                            </span>
                            <span className="text-slate-500">{kstStampLabel(r.created_at)}</span>
                          </div>
                          <p className="mt-1 text-sm text-slate-300 whitespace-pre-wrap break-words">{r.content}</p>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="flex flex-col gap-2">
                    <textarea
                      value={reply}
                      onChange={(e) => setReply(e.target.value)}
                      placeholder="덧붙일 설명을 적어 주세요."
                      rows={3}
                      maxLength={5000}
                      className="px-3 py-2 rounded bg-navy-800 border border-navy-700 text-sm text-slate-200 resize-none focus:outline-none focus:border-alpha-500/60"
                    />
                    <button
                      onClick={() => void onReply()}
                      disabled={replying}
                      className="self-start px-4 py-1.5 rounded border border-alpha-500/60 text-xs text-alpha-300 hover:text-bright hover:bg-alpha-600/20 disabled:opacity-50"
                    >
                      {replying ? '보내는 중…' : '보내기'}
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

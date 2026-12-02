/**
 * CommunityPanel — 커뮤니티 목록 (익명 + AI 애널리스트) (2026-07)
 *
 * 데스크톱 인앱 커뮤니티. 백엔드 app/api/routes/community.py 를 그대로 사용하므로
 * 모바일(alpha-mobile)과 같은 글/댓글이 양쪽에 실시간으로 뜬다. 데이터모델은
 * 모바일 community.tsx 와 동일(CommunityPost).
 *
 * 실시간(Phase C3): 백엔드 /ws/realtime 의 community_event 를 구독해 즉시 갱신.
 *   기존 백엔드 WS 연결(useBackendWS)을 재사용 — 이 파일은 window 'alpha:community-event'
 *   재배포 이벤트만 듣는다(중복 연결 금지).
 * 폴링은 폴백으로 유지: WS 연결 시 3분(안전망), 끊김 시 30초(기존 주기).
 *   ① 패널이 열릴 때  ② 주기 폴링(위)  ③ 창 포커스 복귀 시  자동 새로고침 + 수동 새로고침 버튼.
 *   → 가짜 실시간 위장 없이, 현재 갱신 주기를 UI 에 그대로 명시한다(§178).
 *
 * 인증: 목록/상세 읽기는 공개(비로그인도 열람). 글쓰기·좋아요·댓글·신고·삭제는 로그인 필요.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { setVisibleInterval } from '../../lib/visibleInterval'
import { communityListLoadView, refreshFailedNote } from '../../lib/communityListLoadState'
import { apiErrorText } from '../../lib/apiErrorText'
import { mergeCommunityPosts, communityMoreView } from '../../lib/communityPageState'
import {
  listCommunityPosts,
  fetchAiCommentary,
  getAuthToken,
  getMyCommunityPostIds,
  unblockCommunityPostAuthor,
  fetchMyCommunityBlockCount,
  clearMyCommunityBlocks,
  type CommunityPost,
  type AiCommentary,
} from '../../api/backend'
import {
  communityUnblockView,
  communityBlockCountView,
  communityBlockCountRefresh,
  communityClearBlocksView,
  communityBlockCountFailNotice,
  type CommunityBlockCountView,
} from '../../lib/communityBlockState'
import { isBackendWSConnected, type CommunityEventMsg } from '../../hooks/useBackendWS'
import { useAppStore } from '../../store/useAppStore'
import { toastError, toastSuccess } from '../Toast'
import CommunityDetailModal from './CommunityDetailModal'
import CommunityWriteModal from './CommunityWriteModal'
import { COMMUNITY_CATEGORY_ALL, COMMUNITY_CATEGORY_FILTERS } from '../../lib/communityCategories'

const POLL_MS_FALLBACK = 30_000 // WS 끊김 — 기존 30초 폴링이 커버
const POLL_MS_WS_LIVE = 180_000 // WS 연결 — 이벤트가 실시간 도착하므로 3분 안전망만

function timeAgo(iso: string | null): string {
  if (!iso) return ''
  const d = (Date.now() - new Date(iso).getTime()) / 1000
  if (d < 60) return '방금'
  if (d < 3600) return `${Math.floor(d / 60)}분 전`
  if (d < 86400) return `${Math.floor(d / 3600)}시간 전`
  return `${Math.floor(d / 86400)}일 전`
}

function hhmmss(d: Date): string {
  return d.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

interface Props {
  onClose: () => void
}

export default function CommunityPanel({ onClose }: Props) {
  const [cat, setCat] = useState<string>(COMMUNITY_CATEGORY_ALL)
  const [posts, setPosts] = useState<CommunityPost[]>([])
  const [ai, setAi] = useState<AiCommentary | null>(null)
  const [loading, setLoading] = useState(true)   // 최초/카테고리 전환 시 스켈레톤
  const [refreshing, setRefreshing] = useState(false) // 조용한 새로고침(폴링/포커스/수동)
  const [error, setError] = useState<string | null>(null)
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null)

  // === 페이지 넘김 (조각 ㉞′) — 예전에는 1페이지 20개가 전부였다 ===
  //   서버가 주는 전체 글 수. 20개를 그려 놓고 그게 전부인 척하지 않는다(§178).
  const [total, setTotal] = useState<number | null>(null)
  // 마지막으로 받은 페이지 번호와 그 페이지의 글 수(끝인지 가르는 데 쓴다).
  const pageRef = useRef(1)
  const [lastPageCount, setLastPageCount] = useState<number | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  // ★[더 보기] 실패는 읽던 목록을 지우지 않는다★ 사유만 목록 아래에 붙인다.
  const [moreError, setMoreError] = useState<unknown>(null)

  const [detailId, setDetailId] = useState<number | null>(null)
  const [showWrite, setShowWrite] = useState(false)

  // ── 작성자 차단 되돌리기 · 내 차단 수 (조각 ㉝′) ──────────────────────────────
  //   ★상세에는 둘 자리가 없다★ 차단하면 그 글은 상세가 404 로 은닉하므로
  //   (`community.py:200`) 다시 열 수 없다. 그래서 방금 차단한 글 번호를 **목록이** 들고
  //   있다가 [차단 해제] 를 낸다 — 해제 경로는 차단 필터를 타지 않아 이 번호로 풀린다.
  //   ★이 창을 닫으면 사라진다★ 서버가 상대 정보를 주지 않아(익명) 나중에 되살릴 단서가
  //   없다 — 그래서 되돌릴 수 있는 동안만 자리를 낸다. 문구도 그렇게 말한다.
  const [justBlockedId, setJustBlockedId] = useState<number | null>(null)
  const [unblocking, setUnblocking] = useState(false)
  const [unblockFail, setUnblockFail] = useState<string | null>(null)
  const [blockCount, setBlockCount] = useState<CommunityBlockCountView | null>(null)

  // ── 차단 전부 해제 (조각 ㉝⁵) ────────────────────────────────────────────────
  //   ★위의 [차단 해제] 로는 모자란다★ 그것은 `justBlockedId` 가 살아 있는 동안만 뜨는데
  //   패널을 닫으면 번호가 사라지고, 차단된 글은 상세가 404 로 은닉되므로
  //   (`community.py:200`) 그 뒤로는 되돌릴 수단이 0 이었다. 서버가 상대 정보를 주지
  //   않아(익명) 차단 '목록' 은 그릴 수 없으니, 목록 없이 되는 전부 해제를 칩 옆에 낸다.
  //   ★한 번의 오클릭으로 전부 풀리지 않게★ 두 단계로 묻는다(확인 → 해제).
  const [confirmClear, setConfirmClear] = useState(false)
  const [clearingBlocks, setClearingBlocks] = useState(false)
  // 차단 수를 못 읽은 회에 그 자리에서 다시 읽는다(조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵇˡ).
  //   ★종전에는 창을 다시 띄우는 것 말고 길이 없었다★ 조용한 갱신은 포커스 복귀에만
  //   돌고, 못 읽은 회에는 칩이 안 그려져 누를 것이 0개였다.
  const [recheckingBlocks, setRecheckingBlocks] = useState(false)

  // 비로그인은 차단 자체가 없다(백엔드가 401) — 부르지 않는다.
  //   silent=true 는 조용한 갱신(포커스·가시성 복귀)이다 — 실패해도 이미 읽어 둔 칩을
  //   빼앗지 않는다(`communityBlockCountRefresh`, 조각 ㉝⁶).
  const loadBlockCount = useCallback(async (silent = false) => {
    if (!getAuthToken()) { setBlockCount(null); return }
    try {
      setBlockCount(communityBlockCountView(null, await fetchMyCommunityBlockCount()))
    } catch (e) {
      // 숫자를 모르면 숫자를 말하지 않는다 — `label` 이 null 이라 자리가 안 난다(§178).
      const miss = communityBlockCountView(e ?? new Error('알 수 없는 오류'), null)
      setBlockCount((prev) => (silent ? communityBlockCountRefresh(prev, miss) : miss))
    }
  }, [])

  // 이 기기에서 쓴 글 번호 — 익명 목록에서 내 글을 고르는 유일한 단서다(조각 ㉜˟′).
  //   폰(`myPostBadge.ts`)은 AsyncStorage 가 비동기라 '아직 못 읽음(null)' 갈래가 필요했지만,
  //   PC 의 `getMyCommunityPostIds()` 는 localStorage 동기라 그 갈래가 없다 — 순수 모듈을
  //   한 벌 더 만들지 않고 그대로 부른다.
  //   ★다른 기기/재설치에서는 안 붙는다★ 상세의 삭제 버튼과 같은 한계다(위장 없음, §178).
  const [myIds, setMyIds] = useState<ReadonlySet<number>>(() => new Set(getMyCommunityPostIds()))

  // 최신 카테고리를 인터벌 콜백에서 참조하기 위한 ref (stale closure 방지)
  const catRef = useRef(cat)
  catRef.current = cat

  // ★한 번이라도 이 카테고리의 목록을 받았는가★ 조용한 갱신(폴링/포커스/수동)이
  //   실패했다고 읽던 목록을 빼앗지 않기 위한 표식이다. 카테고리를 바꾸는 조회는
  //   `silent=false` 라 여기서 다시 내려간다 — 옛 카테고리의 글을 새 카테고리
  //   이름 밑에 남기지 않는다.
  const loadedOnceRef = useRef(false)

  // silent=true 면 스켈레톤 없이 목록만 갱신(폴링/포커스/수동 새로고침).
  const load = useCallback(async (category: string, silent = false) => {
    if (silent) setRefreshing(true)
    else { setLoading(true); loadedOnceRef.current = false }
    // 글쓰기·삭제도 이 갱신을 거친다(onCreated·onChanged) — 방금 쓴 글에 바로 표식이 붙고,
    // 지운 글의 표식은 바로 사라진다.
    setMyIds(new Set(getMyCommunityPostIds()))
    try {
      const [list, commentary] = await Promise.all([
        listCommunityPosts({ category, page: 1 }),
        fetchAiCommentary().catch(() => ({ available: false } as AiCommentary)),
      ])
      // ★덮지 않고 합친다(조각 ㉞′)★ 조용한 갱신은 1페이지만 다시 읽는데, 그것으로
      //   덮으면 [더 보기] 로 읽어 둔 2·3페이지가 폴링 한 번에 사라진다.
      //   카테고리를 바꾸거나 처음 여는 조회(`silent=false`)는 처음부터 다시 읽는다.
      setPosts((prev) => (silent && prev.length > 0 ? mergeCommunityPosts(prev, list.posts) : list.posts))
      // 전체 개수는 서버가 준 것만 쓴다 — 없으면 null 로 두고 지어내지 않는다(§178).
      setTotal(typeof list.total === 'number' && Number.isFinite(list.total) ? list.total : null)
      if (!silent) {
        // 처음부터 다시 읽었다 — 페이지 자리도 1로 돌아간다.
        pageRef.current = 1
        setLastPageCount(list.posts.length)
        setMoreError(null)
      }
      setAi(commentary)
      setError(null)
      setLastUpdated(new Date())
      loadedOnceRef.current = true
    } catch (e) {
      // 사유는 그대로 담는다. 이것을 '목록을 못 받았다' 로 볼지 '갱신만 실패했다' 로
      // 볼지는 `communityListLoadView` 가 정한다(§178 — 읽던 목록도, 실패 사실도 안 감춘다).
      // 사유칸에 `/api/community/posts → 500: {"detail":"…"}` 를 그대로 싣지 않는다(조각 ㋕ᶜ).
      setError(apiErrorText(e, '잠시 후 다시 시도해주세요'))
      if (!silent) {
        setPosts([])
        // 목록을 비웠으면 페이지 자리도 함께 되돌린다 — 다음 [더 보기] 가 2페이지부터
        // 물어보면 1페이지가 빈 채로 남는다.
        pageRef.current = 1
        setTotal(null)
        setLastPageCount(null)
        setMoreError(null)
      }
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  // 카테고리 변경/최초 진입 → 스켈레톤 로드
  useEffect(() => {
    void load(cat)
  }, [cat, load])

  // 내 차단 수는 카테고리와 무관하다 — 패널이 열릴 때 읽는다(조각 ㉝′).
  //   ★폴링에 얹지 않는다★ 저사양 PC 에서 3분/30초 폴링에 요청을 하나 더 얹을 이유가 없다.
  //   차단·해제 직후에는 그 자리에서 직접 다시 읽고, **다른 기기에서 바뀐 것**은
  //   창이 다시 보일 때 맞춘다(아래 포커스·가시성 복귀, 조각 ㉝⁶).
  useEffect(() => {
    void loadBlockCount()
  }, [loadBlockCount])

  // 방금 차단한 작성자를 되돌린다.
  const onUnblock = async () => {
    if (justBlockedId == null || unblocking) return
    setUnblocking(true)
    let view
    try {
      view = communityUnblockView(null, await unblockCommunityPostAuthor(justBlockedId))
    } catch (e) {
      view = communityUnblockView(e ?? new Error('알 수 없는 오류'), null)
    } finally {
      setUnblocking(false)
    }
    if (view.unblocked) {
      // 해제가 확인됐을 때만 되돌릴 자리를 거둔다 — 확인 못 했으면 [다시 시도] 로 남긴다.
      setJustBlockedId(null)
      setUnblockFail(null)
      toastSuccess(view.text)
      void load(catRef.current, true)
      void loadBlockCount()
    } else {
      setUnblockFail(view.text)
      toastError(view.text)
    }
  }

  // 차단한 작성자를 한 번에 전부 되돌린다(조각 ㉝⁵).
  //   ★개수만 0 으로 만들면 안 된다★ PC 는 폰의 `useFocusEffect` 같은 재조회가 없어
  //   목록(`load`)과 차단 수(`loadBlockCount`)를 **둘 다** 직접 다시 읽어야
  //   풀린 작성자의 글이 그 자리에서 목록에 돌아온다 — `onUnblock` 과 같은 방식이다.
  const onClearBlocks = async () => {
    if (clearingBlocks) return
    setClearingBlocks(true)
    let view
    try {
      view = communityClearBlocksView(null, await clearMyCommunityBlocks())
    } catch (e) {
      view = communityClearBlocksView(e ?? new Error('알 수 없는 오류'), null)
    } finally {
      setClearingBlocks(false)
    }
    if (view.cleared) {
      setConfirmClear(false)
      // 방금 차단한 글의 되돌리기 자리도 함께 거둔다 — 그 작성자도 이미 풀렸다.
      setJustBlockedId(null)
      setUnblockFail(null)
      toastSuccess(view.text)
      void load(catRef.current, true)
    } else {
      // 확인 자리를 남겨 둔다 — [다시 시도] 가 필요하다(§178: 성공으로 넘기지 않는다).
      toastError(view.text)
    }
    // 성공이든 실패든 서버가 아는 현재 개수로 칩을 다시 맞춘다.
    void loadBlockCount()
  }

  // 차단 수를 다시 읽는다 — 못 읽은 회의 [다시 읽기] (조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵇˡ).
  //   ★`silent` 를 쓰지 않는다★ 고객이 직접 누른 것이라, 또 실패하면 그 사실을
  //   그대로 말해야 한다(§178 — 조용히 옛 값으로 덮지 않는다).
  // 「못 읽었다」를 말할 자리가 필요한 회인가 — 판정은 `communityBlockCountFailNotice`
  //   한 벌이다(화면에 `if` 를 흩지 않는다). 0명·`stale`·아직 안 읽음은 `null` 이다.
  const blockCountFail = communityBlockCountFailNotice(blockCount)

  const onRecheckBlocks = async () => {
    if (recheckingBlocks) return
    setRecheckingBlocks(true)
    try {
      await loadBlockCount()
    } finally {
      setRecheckingBlocks(false)
    }
  }

  // Phase C3 — 백엔드 WS 연결 상태 (폴링 주기·표시 문구 결정용)
  const [wsLive, setWsLive] = useState(isBackendWSConnected())
  useEffect(() => {
    const onWs = (ev: Event) => {
      const detail = (ev as CustomEvent<{ connected?: boolean }>).detail
      if (typeof detail?.connected === 'boolean') setWsLive(detail.connected)
    }
    window.addEventListener('alpha:backend-ws', onWs as EventListener)
    return () => window.removeEventListener('alpha:backend-ws', onWs as EventListener)
  }, [])

  // 폴링 폴백 — WS 연결 시 3분(안전망), 끊김 시 30초. 항상 최신 카테고리 기준, 조용히 갱신.
  //   ★가려지면 멈춘다★ 창을 최소화한 동안 커뮤니티 글을 새로 받을 이유가 없다.
  //   저사양 PC 에서는 이런 폴링이 겹쳐 체감 렉이 된다. 다시 보이면 즉시 한 번
  //   맞추고 재개하므로 목록이 낡은 채로 남지 않는다.
  useEffect(() => {
    return setVisibleInterval(() => {
      void load(catRef.current, true)
    }, wsLive ? POLL_MS_WS_LIVE : POLL_MS_FALLBACK)
  }, [load, wsLive])

  // Phase C3 — WS 커뮤니티 이벤트 수신 → 목록 조용히 재조회.
  //   new_post: 새 글 반영 / new_comment·like: 목록의 댓글수·좋아요수 갱신.
  //   연속 이벤트 폭주 대비 짧은 디바운스로 재조회 1회로 합침.
  const wsDebounceRef = useRef<number | null>(null)
  useEffect(() => {
    const onEvent = (ev: Event) => {
      const msg = (ev as CustomEvent<CommunityEventMsg>).detail
      if (msg?.type !== 'community_event') return
      if (msg.event !== 'new_post' && msg.event !== 'new_comment' && msg.event !== 'like') return
      if (wsDebounceRef.current != null) window.clearTimeout(wsDebounceRef.current)
      wsDebounceRef.current = window.setTimeout(() => {
        wsDebounceRef.current = null
        void load(catRef.current, true)
      }, 400)
    }
    window.addEventListener('alpha:community-event', onEvent as EventListener)
    return () => {
      window.removeEventListener('alpha:community-event', onEvent as EventListener)
      if (wsDebounceRef.current != null) window.clearTimeout(wsDebounceRef.current)
    }
  }, [load])

  // Phase C3 — 알림 토스트('내 글에 새 댓글') 클릭으로 열린 경우: 해당 글 상세를 열고 1회 소비.
  const pendingPostId = useAppStore((s) => s.pendingCommunityPostId)
  const setPendingCommunityPostId = useAppStore((s) => s.setPendingCommunityPostId)
  useEffect(() => {
    if (pendingPostId != null) {
      setDetailId(pendingPostId)
      setPendingCommunityPostId(null)
    }
  }, [pendingPostId, setPendingCommunityPostId])

  // 창 포커스 복귀 시 자동 새로고침 (탭 전환/다른 창 갔다 온 뒤 최신화)
  //   ★차단 수도 여기서 맞춘다(조각 ㉝⁶)★ 폰 설정에서 [N명 모두 해제] 를 눌러도 PC 는
  //   패널을 열 때 읽은 옛 숫자를 그대로 들고 있었다. WS 커뮤니티 이벤트에는 차단/해제가
  //   없어(`new_post`·`new_comment`·`like` 뿐) 거기엔 얹을 수 없고, 폴링에 얹으면 저사양
  //   PC 에 주기 요청이 하나 는다 — 복귀 때 1건만 더 쏜다.
  useEffect(() => {
    const refresh = () => {
      void load(catRef.current, true)
      void loadBlockCount(true)
    }
    const onFocus = () => refresh()
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [load, loadBlockCount])

  const onManualRefresh = () => void load(cat, true)

  /**
   * 다음 페이지를 한 번 더 물어본다(조각 ㉞′).
   * ★자동 무한스크롤이 아니다★ 고객이 [더 보기] 를 누를 때만 돈다 — 이 패널이
   *   저사양 PC 때문에 주기 요청을 늘리지 않아 온 것과 같은 이유다(주기 요청 증가 0건).
   */
  const loadMore = useCallback(async () => {
    if (loadingMore) return
    const next = pageRef.current + 1
    setLoadingMore(true)
    setMoreError(null)
    try {
      const r = await listCommunityPosts({ category: catRef.current, page: next })
      const got = r.posts ?? []
      setPosts((prev) => mergeCommunityPosts(prev, got))
      setTotal(typeof r.total === 'number' && Number.isFinite(r.total) ? r.total : null)
      setLastPageCount(got.length)
      pageRef.current = next
    } catch (e) {
      // ★읽던 목록은 그대로 둔다★ 실패는 목록 아래 한 줄로만 알린다.
      setMoreError(e ?? new Error('알 수 없는 오류'))
    } finally {
      setLoadingMore(false)
    }
  }, [loadingMore])

  // ★조용한 갱신 실패와 '한 번도 못 받았다' 를 가른다★ 전자는 목록을 그대로 두고
  //   한 줄로 말하고, 후자만 오류 화면을 낸다(§178 — 「아직 글이 없습니다」로 위장 금지).
  const view = communityListLoadView(loadedOnceRef.current, error, loading)
  const staleNote = refreshFailedNote(view)

  // 목록 아래에 무엇을 그릴지 — [더 보기] / 끝 / 실패 사유. 폰과 같은 한 벌이다.
  const more = communityMoreView({
    shown: posts.length,
    total,
    lastPageCount,
    loadingMore,
    error: moreError,
  })

  const onWrite = () => {
    if (!getAuthToken()) {
      toastError('로그인이 필요합니다')
      return
    }
    setShowWrite(true)
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="bg-navy-900 border border-alpha-500/40 rounded-2xl w-[720px] max-w-[95vw] h-[85vh] flex flex-col shadow-2xl relative"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 헤더 */}
        {/* ★큰글씨에서 한 줄에 다 못 선다 — 실측하고 wrap 을 줬다(조각 ㋿³⁷)★
            720px 창의 안쪽은 배율을 올릴수록 **줄어든다**(px-5 가 rem 이라 678→660).
            [모두 해제] 확인이 열린 상태 + 오른쪽 갱신줄이 겹치면 130% 에서 이미
            넘쳐서, wrap 이 없으면 제목이 두 줄로 깨지고 확인 문구가 밖으로 샜다.
            wrap 을 주면 오른쪽 묶음이 제 줄로 내려간다 — 100% 에서는 0픽셀 변화. */}
        <div className="flex flex-wrap items-center justify-between gap-y-1 px-5 py-3.5 border-b border-navy-700 shrink-0">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-bright">💬 커뮤니티</h2>
              {/* 내 차단 수 — 못 읽었거나 0명이면 `label` 이 null 이라 자리가 안 난다(§178).
                  누구를 차단했는지는 서버가 알려주지 않는다(익명) — 개수까지가 낼 수 있는 전부다. */}
              {blockCount?.label && (
                <span
                  title={blockCount.title}
                  /* 갱신에 실패해 마지막으로 읽은 값을 들고 있으면 흐리게 낸다 —
                     방금 읽은 값인 척하지 않는다(조각 ㉝⁶, §178). 사유는 툴팁에 있다. */
                  className={`px-2 py-0.5 rounded-full bg-navy-800 border border-navy-600 text-[0.625rem] text-slate-400 whitespace-nowrap${blockCount.stale ? ' opacity-60' : ''}`}
                >
                  🚫 {blockCount.label}
                </span>
              )}
              {/* 전부 해제 — 차단이 있을 때만 낸다(조각 ㉝⁵).
                  누구를 차단했는지는 서버가 알려주지 않으므로(익명) 골라서 풀 수는 없다.
                  그 사실을 툴팁에 그대로 적는다 — 고를 수 있는 것처럼 보이면 안 된다(§178). */}
              {blockCount?.label && !confirmClear && (
                <button
                  onClick={() => setConfirmClear(true)}
                  title="차단한 작성자를 한 번에 모두 해제합니다. 익명 커뮤니티라 누구인지 알 수 없어 골라서 해제할 수는 없습니다."
                  className="px-2 py-0.5 rounded-full border border-navy-600 text-[0.625rem] text-slate-400 hover:text-bright hover:border-alpha-500/60 whitespace-nowrap"
                >
                  모두 해제
                </button>
              )}
              {/* ★차단 수를 «못 읽은» 회 — 여기가 0곳이었다(조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵇˡ)★
                  위 세 자리가 모두 `label` 로 걸려 있어, 못 읽은 회에는 사유도
                  되돌릴 손잡이도 화면에서 통째로 사라졌다. 0명인 회와 달리
                  고객이 할 일이 있다 — 그래서 자리를 낸다(§178).
                  ★[모두 해제] 는 여기 달지 않는다★ 차단이 있는지조차 모른다. */}
              {blockCountFail && (
                <span className="flex items-center gap-1 whitespace-nowrap">
                  <span
                    title={blockCountFail.title}
                    className="px-2 py-0.5 rounded-full bg-navy-800 border border-amber-500/40 text-[0.625rem] text-amber-300"
                  >
                    🚫 {blockCountFail.chip}
                  </span>
                  <button
                    onClick={onRecheckBlocks}
                    disabled={recheckingBlocks}
                    title={blockCountFail.title}
                    className="px-2 py-0.5 rounded-full border border-navy-600 text-[0.625rem] text-slate-400 hover:text-bright hover:border-alpha-500/60 disabled:opacity-50"
                  >
                    {recheckingBlocks ? '읽는 중…' : blockCountFail.retry}
                  </button>
                </span>
              )}
              {blockCount?.label && confirmClear && (
                <span className="flex items-center gap-1 whitespace-nowrap">
                  <span className="text-[0.625rem] text-slate-400">{blockCount.count}명을 모두 해제할까요?</span>
                  <button
                    onClick={onClearBlocks}
                    disabled={clearingBlocks}
                    className="px-2 py-0.5 rounded-full border border-alpha-500/60 text-[0.625rem] text-alpha-300 hover:text-bright disabled:opacity-50"
                  >
                    {clearingBlocks ? '해제 중…' : '해제'}
                  </button>
                  <button
                    onClick={() => setConfirmClear(false)}
                    disabled={clearingBlocks}
                    className="px-2 py-0.5 rounded-full border border-navy-600 text-[0.625rem] text-slate-500 hover:text-slate-300 disabled:opacity-50"
                  >
                    취소
                  </button>
                </span>
              )}
            </div>
            <p className="text-[0.6875rem] text-slate-400 mt-0.5">
              익명 게시판 · 🤖 AI 애널리스트가 함께합니다 · 모바일과 실시간 공유
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="text-right hidden sm:block">
              <div className="text-[0.625rem] text-slate-500 flex items-center gap-1 justify-end">
                {refreshing && <span className="text-blue-300">갱신 중…</span>}
                {/* §178 — 현재 실제 갱신 방식 그대로 표기 (WS 수신 중엔 3분 안전망 폴링) */}
                <span>{wsLive ? '실시간 수신 · 자동 새로고침 3분' : '자동 새로고침 30초'}</span>
              </div>
              {lastUpdated && (
                <div className="text-[0.625rem] text-slate-600">
                  업데이트 {hhmmss(lastUpdated)}
                  {/* 성공했을 때만 갱신되는 시각이라, 갱신이 실패하는 동안 이 시각만
                      낡아 간다 — 낡았다는 사실을 여기서 말한다(§178). */}
                  {staleNote && <span className="text-warn ml-1">· {staleNote}</span>}
                </div>
              )}
            </div>
            <button
              onClick={onManualRefresh}
              disabled={refreshing || loading}
              title="새로고침"
              className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-bright hover:bg-navy-700 transition-colors disabled:opacity-50"
            >
              ⟳
            </button>
            <button
              onClick={onClose}
              className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-bright hover:bg-navy-700 transition-colors"
            >
              ✕
            </button>
          </div>
        </div>

        {/* 카테고리 칩 */}
        <div className="flex items-center gap-2 px-5 py-3 border-b border-navy-800 shrink-0 overflow-x-auto no-scrollbar">
          {COMMUNITY_CATEGORY_FILTERS.map((c) => (
            <button
              key={c}
              onClick={() => setCat(c)}
              className={[
                'px-3 py-1.5 rounded-full text-xs whitespace-nowrap transition-colors border shrink-0',
                cat === c
                  ? 'bg-alpha-500 border-alpha-500 text-white font-bold'
                  : 'bg-navy-800 border-navy-600 text-slate-300 hover:border-alpha-500/60',
              ].join(' ')}
            >
              {c}
            </button>
          ))}
        </div>

        {/* 방금 차단한 작성자 되돌리기 (조각 ㉝′) — 상세는 404 로 은닉되어 다시 못 연다.
            ★자리가 좁아도 가로 스크롤로 덮지 않는다★ 창을 줄이면 `flex-wrap` 으로 줄이 나뉜다. */}
        {justBlockedId != null && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-5 py-2.5 border-b border-navy-800 bg-navy-800/50 shrink-0">
            <span className="text-[0.6875rem] text-slate-300">
              이 작성자를 차단했습니다 — 이 작성자의 글과 댓글이 목록에서 빠졌습니다.
            </span>
            {/* ★되돌릴 수 있는 동안만 말한다★ 서버는 차단 상대를 알려주지 않으므로(익명)
                이 창을 닫으면 이 작성자만 골라 해제할 방법이 없다. 그 사실을 감추지 않는다. */}
            <span className="text-[0.6875rem] text-slate-500">
              이 창을 닫으면 이 작성자만 골라 해제할 수 없습니다.
            </span>
            <button
              onClick={onUnblock}
              disabled={unblocking}
              className="text-[0.6875rem] font-bold text-alpha-400 hover:text-alpha-300 transition-colors disabled:opacity-50"
            >
              {unblocking ? '해제 중...' : unblockFail ? '다시 시도' : '차단 해제'}
            </button>
            {unblockFail && (
              <span className="text-[0.6875rem] text-loss" title={unblockFail}>
                해제 실패
              </span>
            )}
            <button
              onClick={() => { setJustBlockedId(null); setUnblockFail(null) }}
              className="text-[0.6875rem] text-slate-500 hover:text-bright transition-colors"
              title="차단은 그대로 두고 이 줄만 닫습니다"
            >
              닫기
            </button>
          </div>
        )}

        {/* 본문 */}
        <div className="flex-1 overflow-auto p-4">
          {view.kind === 'loading' ? (
            <div className="flex items-center justify-center min-h-full text-sm text-slate-500">
              불러오는 중...
            </div>
          ) : view.kind === 'unreachable' ? (
            <div className="flex flex-col items-center justify-center min-h-full gap-3">
              <p className="text-sm text-loss">{view.note}</p>
              <p className="text-[0.6875rem] text-slate-500 max-w-md text-center break-all">{view.reason}</p>
              <button
                onClick={() => void load(cat)}
                className="px-3 py-1.5 rounded-lg bg-navy-800 hover:bg-navy-700 border border-navy-600 text-slate-300 text-xs"
              >
                다시 시도
              </button>
            </div>
          ) : (
            <>
              {/* ★갱신만 실패했다★ 읽던 목록은 그대로 두고 사실만 한 줄 얹는다.
                  종전에는 이 경우에도 오류 화면이 목록을 통째로 덮었다. */}
              {view.kind === 'stale' && (
                <div className="flex items-center gap-2 mb-3 rounded-lg border border-warn/40 bg-warn/10 px-3 py-2">
                  <span className="text-[0.6875rem] text-warn">{view.note}</span>
                  <span className="text-[0.625rem] text-slate-500 truncate" title={view.reason}>
                    {view.reason}
                  </span>
                  <span className="flex-1" />
                  <button
                    onClick={onManualRefresh}
                    disabled={refreshing}
                    className="shrink-0 px-2 py-0.5 rounded border border-navy-600 bg-navy-800 text-slate-300 hover:text-slate-100 hover:bg-navy-700 text-[0.6875rem] disabled:opacity-50"
                  >
                    {refreshing ? '받는 중…' : '다시 시도'}
                  </button>
                </div>
              )}
              {/* AI 시황 카드 (있을 때만 — 없으면 정직하게 숨김) */}
              {ai?.available && ai.text ? (
                <div className="bg-blue-600/10 border border-blue-500/30 rounded-xl p-4 mb-3">
                  <div className="flex items-center gap-2 mb-1.5">
                    <span className="text-xs font-bold text-blue-300">🤖 AI 시황</span>
                    {ai.provider && (
                      <span className="text-[0.625rem] text-slate-500">{ai.provider}</span>
                    )}
                  </div>
                  <p className="text-sm text-slate-200 leading-relaxed whitespace-pre-wrap">
                    {ai.text}
                  </p>
                </div>
              ) : null}

              {posts.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 gap-3">
                  <span className="text-4xl opacity-40">💬</span>
                  <p className="text-sm text-slate-500 text-center leading-relaxed">
                    아직 글이 없습니다. 첫 글을 남겨보세요.
                    <br />
                    🤖 AI 애널리스트가 댓글로 함께합니다.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {posts.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => setDetailId(p.id)}
                      className="w-full text-left bg-navy-850 hover:bg-navy-800 border border-navy-700 hover:border-navy-600 rounded-xl p-4 transition-colors"
                    >
                      <div className="flex items-center gap-2 mb-1.5">
                        <span className="text-[0.6875rem] text-alpha-300 bg-alpha-500/10 px-1.5 py-0.5 rounded">
                          {p.category}
                        </span>
                        <span className="text-[0.6875rem] text-slate-400 truncate" title={p.nickname}>{p.nickname}</span>
                        {/* '내 글' 표식 — 익명이라 닉네임으로는 못 고른다.
                            ★빨강·파랑을 쓰지 않는다★ 매수(profit)·매도(loss) 색이라 시세 방향으로
                            읽힌다. 방향이 없는 상태뱃지 회색(`slate-700`, 라이트 테마에서도 스왑)을 쓴다. */}
                        {myIds.has(p.id) ? (
                          <span className="text-[0.625rem] font-bold text-slate-200 bg-slate-700 px-1.5 py-0.5 rounded shrink-0">
                            내 글
                          </span>
                        ) : null}
                        {p.symbol ? (
                          <span className="text-[0.625rem] text-blue-300 bg-blue-600/20 px-1.5 py-0.5 rounded">
                            {p.symbol}
                          </span>
                        ) : null}
                        <span className="flex-1" />
                        <span className="text-[0.625rem] text-slate-500">{timeAgo(p.created_at)}</span>
                      </div>
                      {/* 제목은 200자까지 쓸 수 있는데(`CommunityWriteModal` maxLength=200)
                          1줄 `truncate` 였다 — 720px 기본폭 100%에서 48자, 큰글씨 145%에서는
                          30자에서 잘렸고 `title` 속성도 없어 hover 로도 못 읽었다.
                          폰 목록은 `numberOfLines` 가 없어 그대로 줄바꿈된다 — 화면이 갈려 있었다.
                          본문(`line-clamp-2`)과 같은 한 벌로 두 줄까지 펼친다. */}
                      <h3 className="text-sm font-bold text-slate-100 mb-1 line-clamp-2 break-words">
                        {p.title}
                      </h3>
                      <p className="text-xs text-slate-400 leading-relaxed line-clamp-2">
                        {p.content}
                      </p>
                      <div className="flex items-center gap-4 mt-2.5 text-slate-500">
                        <span className="flex items-center gap-1 text-[0.6875rem]">
                          <span className="text-alpha-400">♥</span> {p.like_count}
                        </span>
                        <span className="flex items-center gap-1 text-[0.6875rem]">
                          💬 {p.comment_count}
                        </span>
                      </div>
                    </button>
                  ))}

                  {/* 목록 아래 — [더 보기] / 끝 / 실패 사유 (조각 ㉞′).
                      ★20개를 그려 놓고 그게 전부인 척하지 않는다(§178)★ 서버가 준
                      `total` 을 그대로 말하고, 못 받았으면 개수 없이 [더 보기] 만 낸다. */}
                  {more.stage === 'hidden' ? null : more.stage === 'end' ? (
                    <p className="text-center text-[0.6875rem] text-slate-500 py-3">{more.label}</p>
                  ) : (
                    <div className="pt-1 pb-2">
                      {/* ★실패해도 위 목록은 그대로 남아 있다★ 사유만 여기 한 줄. */}
                      {more.note ? (
                        <p className="text-[0.6875rem] text-amber-300/90 text-center mb-1.5">{more.note}</p>
                      ) : null}
                      <button
                        onClick={() => void loadMore()}
                        disabled={more.stage === 'loading'}
                        className="w-full py-2.5 rounded-xl bg-navy-850 hover:bg-navy-800 border border-navy-700 hover:border-navy-600 text-xs text-slate-300 transition-colors disabled:opacity-50 disabled:cursor-default"
                      >
                        {more.label}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* 글쓰기 FAB */}
        <button
          onClick={onWrite}
          className="absolute right-6 bottom-6 flex items-center gap-1.5 px-5 py-3 rounded-full bg-alpha-500 hover:bg-alpha-600 text-white text-sm font-bold shadow-2xl transition-colors"
        >
          <span className="text-base leading-none">✍️</span>
          <span>글쓰기</span>
        </button>

        {/* 자식 모달은 카드 내부에 두어 backdrop 클릭이 패널 onClose 로 버블링되지 않게 한다.
            (fixed 라 위치는 뷰포트 기준 · z-index 로 패널 위에 레이어) */}
        {/* 상세 모달 — 좋아요/댓글/삭제 후 목록 조용히 갱신 */}
        {detailId != null && (
          <CommunityDetailModal
            postId={detailId}
            onClose={() => setDetailId(null)}
            onChanged={() => void load(catRef.current, true)}
            onBlocked={(id) => {
              // 차단이 확인된 글 번호 — 이것만이 되돌릴 수 있는 단서다(조각 ㉝′).
              setJustBlockedId(id)
              setUnblockFail(null)
              void loadBlockCount()
            }}
          />
        )}

        {/* 글쓰기 모달 — 성공 시 목록 갱신 + 작성 글 상세 오픈 */}
        {showWrite && (
          <CommunityWriteModal
            onClose={() => setShowWrite(false)}
            onCreated={(id) => {
              setShowWrite(false)
              void load(catRef.current, true)
              setDetailId(id)
            }}
          />
        )}
      </div>
    </div>
  )
}

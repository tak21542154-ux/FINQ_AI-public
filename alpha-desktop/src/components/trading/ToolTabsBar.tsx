/**
 * ToolTabsBar — 부가서비스 도구 탭 묶음 (📷 이미지 전략등록 · 💬 커뮤니티 · TOOL_TABS)
 *
 * 2026-07 #10: 기존엔 InstanceTabBar(인스턴스줄) 맨 오른쪽에 있었으나,
 *   회장님 지시로 '통합 대시보드'가 있는 상단 메인 탭줄로 한 칸 올려 상시 노출한다.
 *   상태(모달)·핸들러를 이 컴포넌트가 자체 보유해 InstanceTabBar 에서 분리(재배선 최소화).
 *   탭 활성/전환은 useLayoutStore.mainTab/setMainTab 을 그대로 공유(기존 동작 유지).
 */
import { useEffect, useState } from 'react'
import { useAppStore } from '../../store/useAppStore'
import { useLayoutStore, type MainTab } from '../../store/useLayoutStore'
import { useToolWindowStore } from '../../store/useToolWindowStore'
import ImageProposeModal from '../modals/ImageProposeModal'
import CommunityPanel from '../community/CommunityPanel'
import SupportBoardPanel from '../support/SupportBoardPanel'
import NotificationsPanel from '../notifications/NotificationsPanel'
import { getAuthToken, fetchMyInfo, listSupportPosts, listNotifications, AUTH_TOKEN_CHANGED_EVENT } from '../../api/backend'
import { showAdminOnlyTool, type AdminProbe } from '../../lib/adminOnlyTool'
import {
  readSupportSeenResult,
  writeSupportSeen,
  pruneSeen,
  supportUnreadCount,
  supportUnreadBadgeText,
  supportUnreadTitle,
  SUPPORT_SEEN_CHANGED_EVENT,
} from '../../lib/supportUnread'
import { takeSupportBoardOpen, supportBoardOpenTarget } from '../../lib/supportOpenRequest'
import {
  notificationUnreadCount,
  notificationUnreadAfterFetch,
  notificationBadgeText,
  notificationUnreadTitle,
  NOTIFICATION_READ_CHANGED_EVENT,
} from '../../lib/notificationsRead'

// 도구 그룹(구 알파시스템 우상단 도구탭 재현) — 부가서비스.
// (2026-07 #10: 정의를 TradingScreen 에서 이곳으로 이관해 상단줄/InstanceTabBar 순환 import 방지)
// ★`icon` 과 `label` 을 나눠 둔다 (조각 ᵗᵃᵇ-b²ᵃ¹ᶜ²ᵃ)★ 이 여덟은 부가서비스를 «펼친»
// 고객 기본 상태에서 **글자가 한 번도 접히지 않던** 유일한 묶음이었다(`tabrow-label` 은
// 📷·🔔·🛟·💬 넷에만 붙어 있었다). 메인 탭 여섯의 글자까지 다 접고도 두 줄로 남던
// 29조합의 남은 폭이 여기였다 — 자리가 없을 때만 글자를 접고 아이콘과 `title` 을
// 남긴다(규칙과 실측 근거는 `src/index.css` 의 `.tabrow-toollabel` 주석).
// ★아이콘이 겹치면 접힌 줄에서 두 칸이 구분이 안 된다★ 종전에는 '트레이닝'과
// '투자분석'이 둘 다 📊 였다 — 접으면 같은 그림 두 개가 나란히 선다. 투자분석을
// 🧮 로 바꿔 여덟이 전부 다른 그림이 되게 했다.
export const TOOL_TABS: { id: MainTab; label: string; icon: string }[] = [
  { id: 'training', label: '트레이닝', icon: '📊' },
  { id: 'wchart', label: 'W차트', icon: '📉' },
  { id: 'multibook', label: '멀티호가', icon: '🔲' },
  { id: 'theme', label: '테마', icon: '🔥' },
  { id: 'playback', label: '호가플레이어', icon: '⏯' },
  // Phase C1 — 조건식/전략 '설정 공유' 마켓플레이스 (투자자문·추천 아님)
  { id: 'marketplace', label: '전략마켓', icon: '🏪' },
  // Phase D2 — 오픈 트리거 웹훅 (트레이딩뷰 등 외부 신호 → 사전 동의 설정만 실행)
  { id: 'webhooks', label: '웹훅', icon: '🔗' },
  // (#23) '📜 내 기록'은 부가서비스에서 제거 — 화면 하단 BottomLogDrawer 로 이동.
  // 투자분석 — 코인·국내주식·미국주식 실시간 분석 + 초보자 그래프 가이드
  { id: 'analysis', label: '투자분석', icon: '🧮' },
]

export default function ToolTabsBar() {
  // #28: 부가서비스는 플로팅 창으로 연다.
  const openTool = useToolWindowStore((s) => s.openTool)
  const openToolWindow = useToolWindowStore((s) => s.openToolWindow)
  // 조각 ᵗᵃᵇ-b²ᵃ — 도구 탭 여덟 개를 접어 탭줄이 먹는 높이를 고객이 되찾는다.
  const toolTabsCollapsed = useLayoutStore((s) => s.toolTabsCollapsed)
  const toggleToolTabs = useLayoutStore((s) => s.toggleToolTabs)

  // 📷 이미지 전략등록 모달 — 종목명 이미지 OCR → 다종목 일괄 예약등록.
  const [showImagePropose, setShowImagePropose] = useState(false)
  // ★쓸 수 없는 도구를 고객에게 권하지 않는다(2026-09-20 · 조각 ᵈʳᵛ-i)★ 이 버튼이
  //   부르는 `/api/ai/image-propose` 는 **운영자 전용**이다(`ai_propose.py` 의
  //   `Depends(get_current_admin)`). 여태 탭줄 맨 앞에 모두에게 떠 있어, 돈을 내는
  //   고객이 차트 캡처를 고르고 [인식] 을 누른 **뒤에야** 403 「관리자 권한이
  //   필요합니다.」 를 받았다. 판정과 «모르는 회» 규약은 `lib/adminOnlyTool`.
  //   ★묻는 횟수는 한 번이다★ 폴링하지 않는다(저사양 PC 규약) — 로그인이 바뀌면
  //   다시 묻는다(다른 계정으로 갈아탄 회).
  const [adminProbe, setAdminProbe] = useState<AdminProbe | null>(null)
  useEffect(() => {
    let cancelled = false
    const ask = async () => {
      const r = await fetchMyInfo()
      if (!cancelled) setAdminProbe(r)
    }
    void ask()
    const onAuth = () => { setAdminProbe(null); void ask() }
    window.addEventListener(AUTH_TOKEN_CHANGED_EVENT, onAuth)
    return () => {
      cancelled = true
      window.removeEventListener(AUTH_TOKEN_CHANGED_EVENT, onAuth)
    }
  }, [])
  const imageProposeVisible = showAdminOnlyTool(adminProbe)
  // 💬 커뮤니티 패널 — 인앱 목록/상세/글쓰기(백엔드 /api/community, 모바일과 공유).
  const [showCommunity, setShowCommunity] = useState(false)
  // 🛟 오류신고·건의 게시판 — 커뮤니티와 **다른 것**이다. 커뮤니티는 모두가 보는
  //   익명 공개 글이라 재현 절차·화면 상황이 남에게 보인다. 이쪽은 본인 글만 보이고
  //   운영자 답변이 달린다(백엔드 /api/support).
  const [showSupport, setShowSupport] = useState(false)
  // ★오류 화면이 남긴 쪽지를 집는다(조각 ⓐ-2)★ 앱이 멈춘 화면에는 게시판으로 갈 길이
  //   **0개**였다 — 게시판은 라우트가 아니라 이 줄이 들고 있는 모달이고, 그 화면이 떠
  //   있을 때 이 줄은 언마운트돼 있다. 그래서 저쪽이 쪽지를 남기고 앱을 다시 띄우면,
  //   여기가 뜨자마자 집어서 연다. 쪽지는 **집는 즉시 지워지고 3분이 지나면 무효**다
  //   (`lib/supportOpenRequest` — 안 그러면 안 부른 게시판이 매번 튀어나온다).
  // ★쪽지에 글 번호가 실려 오면 그 글을 펼친 채로 열어 준다 (2026-09-17, 조각 ⓐ-3‴)★
  //   종전에는 번호를 읽어 주고도 목록만 열어, 고객이 방금 접수한 글을 눈으로 다시 찾았다.
  //   번호를 모르면 `null` 이고 그때는 종전처럼 목록이다(§178 — 없는 번호를 열지 않는다).
  // ★번호를 «모르는» 회는 목록이 아니라 글쓰기로 연다 (2026-09-24, 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ ⑴)★
  //   쪽지가 서는 회는 언제나 「방금 앱이 멈췄다」다(남기는 곳은 크래시 화면 하나뿐).
  //   접수를 못 했거나 서버가 번호를 안 준 회에 목록을 열면, 방금 난 오류를 붙이는 칸까지
  //   고객이 한 번 더 눌러야 했다. 폰은 이미 글쓰기로 보낸다(`supportBoardHrefFor`).
  //   ★손으로 누른 [🛟 오류신고·건의] 는 이 길을 안 지난다 — 종전 그대로 목록이다.★
  const [supportPostId, setSupportPostId] = useState<number | null>(null)
  const [supportView, setSupportView] = useState<'list' | 'write'>('list')
  useEffect(() => {
    try {
      const req = takeSupportBoardOpen(Date.now())
      if (req.open) {
        const target = supportBoardOpenTarget(req.postId)
        setSupportPostId(target.view === 'detail' ? target.postId : null)
        setSupportView(target.view === 'write' ? 'write' : 'list')
        setShowSupport(true)
      }
    } catch {
      /* 저장소가 막힌 PC — 오류 화면이 손으로 갈 길을 이미 적어 두었다 */
    }
  }, [])
  // 🔔 알림함 — 장전 브리핑·마감 요약·이상 변동을 앱 안에서 다시 보는 자리.
  //   ★PC 에는 이 화면이 아예 없었다★ `/api/notifications` 호출부가 데스크톱에 0곳이라,
  //   푸시를 놓치거나 지운 고객은 그날 브리핑을 PC 에서 다시 볼 길이 없었다(BACKLOG ⓜ-2).
  const [showNotifications, setShowNotifications] = useState(false)

  // 🛟 배지 — 「운영자 답변이 새로 달린 내 글」 수.
  //   ★왜 여기가 필요한가★ 게시판을 열면 조각 ⑤ 가 「운영자 답변 n」을 보여 주지만,
  //   고객은 답이 온 줄 모르니 게시판을 열 이유가 없었다. 답을 기다리는 쪽이 매일
  //   들어와 확인해야 하는 것은 왕복이 아니다. 규칙은 `lib/supportUnread.ts` 에 있다.
  //   ★저사양 PC★ 가려져 있으면(최소화·다른 앱) 아예 묻지 않는다. 3분에 한 번이다.
  const [unread, setUnread] = useState(0)
  useEffect(() => {
    let cancelled = false
    const tick = async () => {
      if (!getAuthToken()) { setUnread(0); return }
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      try {
        const r = await listSupportPosts({ page: 1, size: 50 })
        if (cancelled) return
        const posts = r.posts || []
        // 오래된 기록은 버려 지도가 무한히 커지지 않게 한다.
        //   ★못 읽은 회에는 «버리지도 않는다»★ 저장소가 던진 회에 빈 지도를 그대로
        //   저장하면(3분마다 도는 자리다) 이 PC 가 쌓아 둔 읽음 표시가 **영영** 사라져,
        //   그 뒤로는 이미 읽은 답변이 계속 「새로 달린 글」로 잡힌다.
        const cur = readSupportSeenResult()
        const seen = pruneSeen(cur.map, posts.map((p) => p.id))
        if (cur.ok) writeSupportSeen(seen)
        setUnread(supportUnreadCount(posts, seen))
      } catch {
        // ★모르면 말하지 않는다(§178)★ 조회에 실패했다고 배지를 0 으로 내리지 않는다 —
        //   직전에 세어 둔 값을 그대로 둔다(없는 답을 만들지도, 온 답을 지우지도 않는다).
      }
    }
    void tick()
    const timer = setInterval(() => { void tick() }, 180_000)
    const onSeen = () => { void tick() }
    window.addEventListener(SUPPORT_SEEN_CHANGED_EVENT, onSeen)
    window.addEventListener(AUTH_TOKEN_CHANGED_EVENT, onSeen)
    return () => {
      cancelled = true
      clearInterval(timer)
      window.removeEventListener(SUPPORT_SEEN_CHANGED_EVENT, onSeen)
      window.removeEventListener(AUTH_TOKEN_CHANGED_EVENT, onSeen)
    }
  }, [showSupport])
  const unreadBadge = supportUnreadBadgeText(unread)

  // 🔔 배지 — 「안 읽은 알림」 수. ★모르면 null 이다(0 이 아니다)★
  //   ★왜 여기가 필요한가★ 알림함(조각 ⓜ-2)은 놓친 브리핑을 PC 에서 다시 보는 자리인데,
  //   버튼에 아무 표시가 없어 **열어 보기 전까지는 새 브리핑이 왔는지 알 수 없었다.**
  //   읽음 기준은 서버에 하나뿐이라(조각 ⓜ-1) 폰에서 읽으면 여기서도 내려간다.
  //   ★저사양 PC★ 가려져 있으면 아예 묻지 않는다. 3분에 한 번, 오류신고와 같은 규칙이다.
  const [notifUnread, setNotifUnread] = useState<number | null>(null)
  useEffect(() => {
    let cancelled = false
    const tick = async () => {
      // 로그아웃 상태는 「안 읽음 0」이 아니라 **잰 적이 없다**(null) 이다.
      if (!getAuthToken()) { setNotifUnread(null); return }
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      try {
        const r = await listNotifications({ days: 30, limit: 100 })
        if (cancelled) return
        // 읽음을 모르는 구버전 서버면 null 이 돌아오고, 그때는 배지를 그리지 않는다.
        // ★반쪽 조회는 배지를 안 내린다★ 서버가 `partial:true` 로 「저장된 알림을 일부
        //   못 읽었다」고 적어 보낸 회에는 센 수가 **아래한계**일 뿐이다 — 그대로 앉히면
        //   와 있는 체결·만료 알림이 「읽을 것이 없다」로 보인다(판정 한 벌에 있다).
        setNotifUnread((prev) => notificationUnreadAfterFetch(prev, notificationUnreadCount(r), r?.partial))
      } catch {
        // ★모르면 말하지 않는다(§178)★ 조회 실패로 배지를 0 으로 내리지 않는다 —
        //   직전에 세어 둔 값을 그대로 둔다(온 알림을 지우지 않는다).
      }
    }
    void tick()
    const timer = setInterval(() => { void tick() }, 180_000)
    const onChanged = () => { void tick() }
    window.addEventListener(NOTIFICATION_READ_CHANGED_EVENT, onChanged)
    window.addEventListener(AUTH_TOKEN_CHANGED_EVENT, onChanged)
    return () => {
      cancelled = true
      clearInterval(timer)
      window.removeEventListener(NOTIFICATION_READ_CHANGED_EVENT, onChanged)
      window.removeEventListener(AUTH_TOKEN_CHANGED_EVENT, onChanged)
    }
  }, [showNotifications])
  const notifBadge = notificationBadgeText(notifUnread)

  // 커뮤니티 알림 토스트 클릭 → 패널 오픈 (상세 소비는 CommunityPanel 담당).
  const pendingCommunityPostId = useAppStore((s) => s.pendingCommunityPostId)
  useEffect(() => {
    if (pendingCommunityPostId != null) setShowCommunity(true)
  }, [pendingCommunityPostId])

  // ★`shrink-0` 를 뺀 자리다 — 그게 있으면 이 묶음이 통째로 안 줄어들어 wrap 이 안 먹는다★
  //   바깥 탭줄(TradingScreen)에 flex-wrap 을 줘도 이 묶음은 max-content 로 버텨
  //   1280/130% 에서 여전히 50px 넘쳤다(실측 `_measure_maintabrow.cjs` variant `wrap2`).
  //   여기 flex-wrap 을 주고 shrink-0 를 빼면 묶음 «안에서» 접혀 전 조합 넘침 0 이 된다
  //   (variant `wrap3`). 자식 버튼들은 각자 shrink-0 라 글자가 찌그러지지 않는다.
  // ★배지가 켜지면 라벨 접기 문턱이 올라간다 (조각 ᵗᵃᵇ-b²ᵃ¹ᵃ)★
  //   `99+` 배지 둘이 붙으면 이 묶음이 62.6px 넓어져, 종전 문턱(67.3rem)으로는
  //   1090~1164px 창에서 「라벨은 보이는데 두 줄」이 됐다(실측
  //   `_probe_tabrow_badged_thresh.json`). 배지가 **실제로 켜진 동안만** 이 이름을
  //   붙여 `index.css` 의 72.1rem 규칙이 걸리게 한다 — 꺼져 있으면 종전 그대로다.
  const badgeOn = !!notifBadge || !!unreadBadge

  // ★부가서비스를 «펼친» 동안은 문턱이 또 올라간다 (조각 ᵗᵃᵇ-b²ᵃ¹ᶜ¹)★
  //   위 두 문턱(67.3·72.1rem)은 부가서비스를 **접고** 잰 값이다. 그런데 기본값은
  //   펼침(`useLayoutStore.ts` `toolTabsCollapsed: false`)이라, 손대지 않은 고객에게는
  //   도구 탭 여덟이 이 줄에 그대로 붙어 있다 — 실측으로 96조합 중 **84조합이 두 줄**
  //   이었고 **기본 창 1600×900 / 기본 글씨 100% 도 두 줄**이었다
  //   (`_press_tabrowmain_active_expanded_measured.json`). 펼친 동안만 이 이름을 붙여
  //   `index.css` 의 99.1rem(배지 꺼짐) · 103.8rem(배지 켜짐) 규칙이 걸리게 한다 —
  //   접으면 이 이름이 빠져 종전 문턱 그대로다.
  const expandedOn = !toolTabsCollapsed

  return (
    <div className={`flex flex-wrap items-center gap-px ml-auto pl-2${expandedOn ? ' tabrow-expanded' : ''}${badgeOn ? ' tabrow-badged' : ''}`}>
      {/* 📷 이미지 전략등록 — ★운영자 전용 라우트라 고객에게는 권하지 않는다★ */}
      {imageProposeVisible && (
      <button
        onClick={() => setShowImagePropose(true)}
        title="종목명 이미지 업로드 → OCR 인식 → 다종목 일괄 예약등록"
        className="flex items-center gap-1 px-1.5 py-0.5 rounded text-xxs whitespace-nowrap shrink-0 border border-alpha-500/40 text-alpha-300 hover:text-alpha-100 hover:bg-alpha-600/20 hover:border-alpha-500 transition-colors"
      >
        <span className="leading-none">📷</span>
        <span className="tabrow-label">이미지 전략등록</span>
      </button>
      )}
      {/* 🔔 알림함 — 브리핑·마감 요약·이상 변동을 다시 보는 자리 */}
      <button
        onClick={() => setShowNotifications(true)}
        title={notificationUnreadTitle(notifUnread, '알림함 (장전 브리핑·마감 요약·이상 변동·체결 기록)')}
        className={[
          'flex items-center gap-1 px-1.5 py-0.5 rounded text-xxs whitespace-nowrap shrink-0 border transition-colors',
          notifBadge
            ? 'border-amber-500/70 text-amber-300 hover:text-amber-100 hover:bg-amber-600/20'
            : 'border-alpha-500/40 text-alpha-300 hover:text-alpha-100 hover:bg-alpha-600/20 hover:border-alpha-500',
        ].join(' ')}
      >
        <span className="leading-none">🔔</span>
        <span className="tabrow-label">알림함</span>
        {/* 안 읽은 알림이 있을 때만 켠다 — 0 도, 「모름」도 그리지 않는다. */}
        {notifBadge && (
          <span className="ml-0.5 px-1 rounded-full bg-amber-500 text-navy-950 font-bold leading-none py-[1px]">
            {notifBadge}
          </span>
        )}
      </button>
      {/* 🛟 오류신고·건의 — 앱 안에서 바로 알리고, 답변을 다시 볼 수 있는 자리 */}
      <button
        onClick={() => setShowSupport(true)}
        title={supportUnreadTitle(unread, '오류신고·건의 (내 글과 운영자 답변을 앱 안에서 확인)')}
        className={[
          'relative flex items-center gap-1 px-1.5 py-0.5 rounded text-xxs whitespace-nowrap shrink-0 border transition-colors',
          unreadBadge
            ? 'border-emerald-500/70 text-emerald-300 hover:text-emerald-100 hover:bg-emerald-600/20'
            : 'border-alpha-500/40 text-alpha-300 hover:text-alpha-100 hover:bg-alpha-600/20 hover:border-alpha-500',
        ].join(' ')}
      >
        <span className="leading-none">🛟</span>
        <span className="tabrow-label">오류신고·건의</span>
        {/* 답이 온 글이 있을 때만 켠다 — 0 은 그리지 않는다(빈 배지는 뜻이 없다). */}
        {unreadBadge && (
          <span className="ml-0.5 px-1 rounded-full bg-emerald-500 text-navy-950 font-bold leading-none py-[1px]">
            {unreadBadge}
          </span>
        )}
      </button>
      {/* 💬 커뮤니티 */}
      <button
        onClick={() => setShowCommunity(true)}
        title="커뮤니티 열기 (익명 · AI 애널리스트)"
        className="flex items-center gap-1 px-1.5 py-0.5 rounded text-xxs whitespace-nowrap shrink-0 border border-alpha-500/40 text-alpha-300 hover:text-alpha-100 hover:bg-alpha-600/20 hover:border-alpha-500 transition-colors"
      >
        <span className="leading-none">💬</span>
        <span className="tabrow-label">커뮤니티</span>
      </button>
      <span className="w-px h-4 bg-navy-700 mx-1 shrink-0" />
      {/* ★「부가서비스」 라는 글자를 «접는 손잡이»로 바꾼다 (조각 ᵗᵃᵇ-b²ᵃ)★
          종전에는 글자일 뿐이었고 `hidden lg:inline` 이 붙어 있었다 — 창 최소폭이
          1280 이라 `lg`(1024) 아래로 내려갈 일이 없어 그 조건은 **한 번도 작동한 적이
          없다**. 이제 이 자리가 여덟 개 도구 탭을 접었다 펴는 버튼이다.
          ★왜 접을 수 있어야 하나(실측 `_tabrow_shrink_measured.json`)★ 이 탭줄은
          `flex-wrap` 이라 창 최소폭 1280 × 큰글씨 145% 에서 **네 줄 132.9px** 을 쓰고,
          그 창의 전체 높이는 720px 이다. 그 높이는 `shrink-0` 라 차트·호가에서 그대로
          빠진다. 도구 탭은 **새 창으로 여는 부가 기능**이라(`openToolWindow`) 매매
          중에 늘 필요하지는 않다.
          ★접어도 «사라지지» 않는다(§178)★ 기본은 펼침이고, 접었을 때는 버튼이
          **접힌 개수를 적는다**(`＋8`) — 인스턴스 탭줄의 [＋N] 과 같은 규약이다.
          위의 📷·🔔·🛟·💬 넷은 접지 않는다 — 안 읽은 알림·답변 배지가 거기 붙어 있어
          접으면 «온 소식»을 못 보게 된다. */}
      <button
        onClick={toggleToolTabs}
        title={
          toolTabsCollapsed
            ? `부가서비스 도구 ${TOOL_TABS.length}개 펼치기 — ${TOOL_TABS.map((t) => `${t.icon} ${t.label}`).join(' · ')}`
            : '부가서비스 도구를 접어 매매 화면 높이를 넓힙니다 (다시 누르면 펼쳐집니다)'
        }
        className="shrink-0 px-1 py-0.5 mr-0.5 rounded text-xxs text-slate-500 hover:text-slate-200 hover:bg-navy-900/60 transition-colors"
      >
        {toolTabsCollapsed ? `▸ 부가서비스 ＋${TOOL_TABS.length}` : '▾ 부가서비스'}
      </button>
      {!toolTabsCollapsed && TOOL_TABS.map((t) => {
        // #28: 부가서비스는 메인 탭 전환 대신 '새 창'(플로팅 윈도우)으로 연다.
        const active = openTool === t.id
        return (
          <button
            key={t.id}
            onClick={() => openToolWindow(t.id)}
            title={`${t.icon} ${t.label} (새 창)`}
            className={[
              'px-1 py-0.5 rounded text-xxs whitespace-nowrap transition-colors shrink-0',
              active
                ? 'bg-navy-800 text-alpha-300 font-semibold'
                : 'text-slate-500 hover:text-slate-300 hover:bg-navy-900/60',
            ].join(' ')}
          >
            {t.icon}
            {/* 자리가 없을 때만 접힌다 — 아이콘과 `title` 은 남는다(§178). */}
            <span className="tabrow-toollabel"> {t.label}</span>
          </button>
        )
      })}

      {/* 📷 이미지 전략등록 모달 */}
      {showImagePropose && <ImageProposeModal onClose={() => setShowImagePropose(false)} />}
      {/* 💬 커뮤니티 패널 (인앱 · 모바일과 백엔드 공유) */}
      {showCommunity && <CommunityPanel onClose={() => setShowCommunity(false)} />}
      {/* 🛟 오류신고·건의 게시판 (본인 글만 · 운영자 답변 왕복) */}
      {showSupport && (
        <SupportBoardPanel
          initialPostId={supportPostId}
          initialView={supportView}
          onClose={() => { setShowSupport(false); setSupportPostId(null); setSupportView('list') }}
        />
      )}
      {/* 🔔 알림함 (서버가 감사 로그 + 저장된 알림을 합쳐서 준다) */}
      {showNotifications && <NotificationsPanel onClose={() => setShowNotifications(false)} />}
    </div>
  )
}

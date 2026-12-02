/**
 * 앱 안 오류신고·건의 게시판 — 운영자 쪽 (BACKLOG 조각 ④)
 *
 * 백엔드는 `app/api/routes/support.py`. 고객은 앱(PC·폰)에서 글을 쓰고, 여기서
 * 운영자가 **답을 단다.** 이 훅이 붙기 전까지 답을 다는 화면이 어디에도 없었다.
 *
 * ★서버가 문구의 주인이다★ `kind_label`·`status_label`·`author_label` 은 서버가
 * 준다. 없으면 저장값을 그대로 쓰고 이름을 **지어내지 않는다**(§178).
 */
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import api from '../lib/api'

/** 목록 한 줄. 본문은 없다 — 서버가 목록에 본문을 싣지 않는다. */
export interface SupportPostSummary {
  id: number
  kind: string
  kind_label?: string
  title: string
  app_version?: string
  platform?: string
  status: string
  status_label?: string
  /** ★운영자 답변 수가 아니다★ 고객이 덧붙인 설명까지 합친 답글 수다. */
  reply_count: number
  /**
   * 운영자가 쓴 답글만 실제로 센 수. 「아직 아무도 답 안 한 글」을 골라낼 수 있는
   * 유일한 값이다(`reply_count` 에는 고객이 덧붙인 설명이 섞여 있다).
   *
   * ★선택 필드로 둔다★ 이 필드가 생기기 전 백엔드에 붙었을 때 없는 값을 0 으로
   * 읽으면 답이 이미 간 글까지 「미답변」이 된다. 판정은 `lib/supportTriage` 가
   * 하고, 모르면 아무 표도 달지 않는다.
   */
  staff_reply_count?: number
  /**
   * **지금 이 글이 답을 기다리는가**(마지막으로 말을 건 쪽이 고객인가).
   *
   * ★`staff_reply_count === 0` 으로는 못 세는 글이 있다★ 운영자가 한 번 답한 뒤
   * 고객이 다시 물은 글은 답변 수가 1 이상이면서도 답을 기다리는 중이다. 그 글이
   * 「미답변만」에서 빠지면 답을 조른 사람이 목록에서 통째로 사라진다.
   *
   * ★선택 필드로 둔다★ 이 필드가 생기기 전 백엔드에 붙었을 때 없는 값을 false 로
   * 읽으면 답을 기다리는 글을 「답이 갔다」로 덮어쓴다. 판정은
   * `lib/supportTriage` 가 하고, 모르면 아무 말도 하지 않는다(§178).
   */
  awaiting_reply?: boolean
  /**
   * **이 고객이 마지막으로 말을 건 때** — 「올린 때」(`created_at`)와 다른 값이다.
   *
   * 답을 받고 다시 물은 글은 올린 때가 한 달 전이어도 **기다리기 시작한 때는 다시
   * 물은 그때**다. `sort=waiting`(오래 기다린 순)이 재는 값이 이것이라, 화면이
   * 순서의 근거를 이 값으로 보여 줄 수 있다.
   *
   * ★선택 필드로 둔다★ 이 필드가 생기기 전 백엔드에 붙었을 때 없는 값을 「올린 때」로
   * 대신 읽으면 다시 물은 글을 안 물은 글처럼 적게 된다. 모르면 아무 말도 하지
   * 않는다(§178). 서버가 시각 자체를 모르면 `null` 이다.
   */
  last_customer_at?: string | null
  created_at: string | null
  updated_at: string | null
  /** 운영자 조회(`scope=all`)에서만 온다. */
  user_id?: number
}

export interface SupportReplyItem {
  id: number
  is_staff: boolean
  author_label: string
  content: string
  created_at: string | null
}

export interface SupportPostDetail extends SupportPostSummary {
  content: string
  replies: SupportReplyItem[]
}

export interface SupportPostPage {
  posts: SupportPostSummary[]
  total: number
  page: number
  size: number
}

/** 서버 `STATUS_LABELS` 와 같은 값. 다르면 400 으로 돌아온다. */
export const SUPPORT_STATUSES = ['received', 'in_progress', 'done'] as const
export type SupportStatus = (typeof SUPPORT_STATUSES)[number]

/** 목록 정렬. 서버 `sort` 와 같은 값이라야 한다 — 모르는 값은 422 로 돌아온다. */
export type SupportSort = 'recent' | 'waiting'

/**
 * @param pending 답을 기다리는 글(마지막으로 말을 건 쪽이 고객)로 거른다.
 *                `undefined` 면 거르지 않는다.
 * @param sort `waiting` 은 오래 기다린 순 — **고객이 마지막으로 말을 건 때**가 이른
 *             글부터다(접수 순이 아니다). 기본은 최신순.
 *
 * ★`answered` 가 아니라 `pending` 을 쓰는 이유★ `answered=false` 는 「운영자 답변이
 * 하나라도 있는가」만 본다. 그래서 운영자가 한 번 답한 뒤 **고객이 다시 물은 글**은
 * 답변이 있으므로 그 목록에서 빠진다 — 답을 조른 사람이 가장 안 보이던 자리다.
 *
 * ★거르기·정렬을 화면에서 하지 않는 이유★ 목록은 한 장(기본 20건)만 온다.
 * 여기서 거르면 **그 한 장 안에서만** 걸러져 뒷장에 남은 미답변이 없는 것처럼
 * 보이고, 최신순 고정에서는 가장 오래 답을 못 받은 글이 언제나 맨 뒷장이라
 * 운영자 눈에 안 띈다. 서버가 걸러야 `total` 도 전체 기준이 된다.
 */
export function useSupportPosts(
  status: SupportStatus | 'all',
  page: number,
  size = 20,
  pending?: boolean,
  sort: SupportSort = 'recent',
) {
  return useQuery<SupportPostPage>({
    queryKey: ['support', 'posts', status, page, size, pending ?? null, sort],
    queryFn: () =>
      api.get('/api/support/posts', {
        scope: 'all',
        status: status === 'all' ? undefined : status,
        pending,
        sort,
        page,
        size,
      }),
    refetchInterval: 30_000,
  })
}

export function useSupportPost(postId: number | null) {
  return useQuery<SupportPostDetail>({
    queryKey: ['support', 'post', postId],
    queryFn: () => api.get(`/api/support/posts/${postId}`),
    enabled: postId !== null,
  })
}

export function useSupportReply() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ postId, content }: { postId: number; content: string }) =>
      api.post<SupportReplyItem>(`/api/support/posts/${postId}/replies`, { content }),
    onSuccess: (_r, v) => {
      qc.invalidateQueries({ queryKey: ['support', 'post', v.postId] })
      qc.invalidateQueries({ queryKey: ['support', 'posts'] })
    },
  })
}

export function useSupportStatus() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ postId, status }: { postId: number; status: SupportStatus }) =>
      api.patch<SupportPostSummary>(`/api/support/posts/${postId}/status`, { status }),
    onSuccess: (_r, v) => {
      qc.invalidateQueries({ queryKey: ['support', 'post', v.postId] })
      qc.invalidateQueries({ queryKey: ['support', 'posts'] })
    },
  })
}

// ──────────────────────────────────────────────────────────────────────────
// 운영자 처리 메모 (admin_note) — `app/api/routes/admin.py` 「6) 고객 불만·
// 환불요청 추적」. 고객도 보는 `replies`(위 `useSupportReply`)와 달리, 이
// 메모는 운영자끼리만 보는 비공개 처리 경위다(예: 환불 승인 경위, 중복 신고
// 표시). 이 값은 같은 `SupportPost` 행에 있지만 `/api/support/posts` 는
// 돌려주지 않는다 — 운영자 전용 `/api/admin/feedback` 에서만 온다.
// ──────────────────────────────────────────────────────────────────────────

interface AdminFeedbackListResponse {
  total: number
  items: Array<{ id: number; admin_note: string | null }>
}

export interface AdminFeedbackNote {
  /** 서버에 저장된 값. 메모가 없으면 `null` — 빈 문자열과 다르다. */
  note: string | null
  /** 이 글이 목록에서 실제로 발견됐는가. */
  found: boolean
  /**
   * ★서버에 이 글 하나만 묻는 길이 없다★ `GET /api/admin/feedback` 는 목록뿐이라
   * 최근 200건(최대 한도) 안에서 이 글의 id 를 찾는다. 전체 건수가 가져온
   * 건수보다 많은데 못 찾았으면 **놓쳤을 수 있다** — 그걸 「메모 없음」으로
   * 단정하면 저장할 때 기존 메모를 조용히 지울 위험이 있다(§178).
   */
  maybeMissed: boolean
}

export function useAdminFeedbackNote(postId: number | null) {
  return useQuery<AdminFeedbackNote>({
    queryKey: ['admin', 'feedback', 'note', postId],
    queryFn: async () => {
      const page = await api.get<AdminFeedbackListResponse>('/api/admin/feedback', {
        limit: 200,
        offset: 0,
      })
      const item = page.items.find((it) => it.id === postId)
      return {
        note: item?.admin_note ?? null,
        found: !!item,
        maybeMissed: !item && page.total > page.items.length,
      }
    },
    enabled: postId !== null,
  })
}

export function useSaveAdminFeedbackNote() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ postId, note }: { postId: number; note: string }) =>
      api.patch<{ id: number; admin_note: string | null }>(`/api/admin/feedback/${postId}`, {
        admin_note: note,
      }),
    onSuccess: (_r, v) => {
      qc.invalidateQueries({ queryKey: ['admin', 'feedback', 'note', v.postId] })
    },
  })
}

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import api from '../lib/api'

export interface MemberDetail {
  id: number
  username: string
  email: string
  full_name: string | null
  is_active: boolean
  is_admin: boolean
  created_at: string
  license_type: string | null
  license_status: string | null
  license_end_date: string | null
}

export interface MemberListResponse {
  items: MemberDetail[]
  total: number
  page: number
  page_size: number
  total_pages: number
}

export interface MemberStats {
  total_members: number
  active_members: number
  trial_members: number
  subscribed_members: number
  trial_to_sub_rate: number
}

export function useMemberStats() {
  return useQuery<MemberStats>({
    queryKey: ['admin', 'members', 'stats'],
    queryFn: () => api.get('/api/admin/members/stats'),
  })
}

export function useMemberList(page = 1, pageSize = 20, search = '', status = '') {
  return useQuery<MemberListResponse>({
    queryKey: ['admin', 'members', 'list', page, pageSize, search, status],
    // 백엔드 list_members 는 검색어를 'q' 파라미터로 받는다(과거 'search' 로 보내 무동작이었음).
    queryFn: () => api.get('/api/admin/members', { page, page_size: pageSize, q: search || undefined, status: status || undefined }),
  })
}

export function useUpdateMemberStatus() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, status }: { id: number; status: string }) =>
      api.put(`/api/admin/members/${id}/status`, { status }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'members'] })
    },
  })
}

export interface PasswordResetResult {
  message: string
  user_id: number
  username: string
  temp_password: string
}

// 회원 비밀번호 강제 재설정(관리자) — 임시 비번을 발급받아 응답에서 1회 노출.
// 무료체험 가입은 실이메일이 없어 셀프 이메일 재설정이 성립하지 않으므로 이 경로 사용.
export function useResetMemberPassword() {
  const qc = useQueryClient()
  return useMutation<PasswordResetResult, Error, { id: number }>({
    mutationFn: ({ id }) => api.post(`/api/admin/members/${id}/reset-password`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'members'] })
    },
  })
}

// ── 라이센스 수기 연장 (계좌이체 입금 확인 후) ───────────────────────────────
// `POST /api/payment/manual-extend`. 운영이 광고하는 결제 방식이 수기 처리 모드라
// 이 호출이 고객을 앱에 들여보내는 마지막 칸이다.
//
// ★HTTP 200 이 성공이 아니다★ 백엔드는 실패도 200 으로 주고 본문 `ok:false` 에
// 사유를 담는다. 그래서 이 뮤테이션은 예외를 던지지 않는 실패가 있다 —
// 호출부가 `res.ok` 를 반드시 봐야 한다. 성공한 회차에만 목록을 새로 읽는다.
export interface ManualExtendResult {
  ok: boolean
  status?: string
  message?: string
  customer_id?: string
  username?: string
  grade?: string
  license_type?: string
  license_key?: string
  extend_days?: number
  prev_end_date?: string | null
  extended_until?: string
}

export interface ManualExtendVars {
  customer_id: string
  grade: string
  days: number
  memo?: string
}

export function useManualExtend() {
  const qc = useQueryClient()
  return useMutation<ManualExtendResult, Error, ManualExtendVars>({
    mutationFn: (vars) => api.post('/api/payment/manual-extend', vars),
    onSuccess: (res) => {
      if (res?.ok) qc.invalidateQueries({ queryKey: ['admin', 'members'] })
    },
  })
}

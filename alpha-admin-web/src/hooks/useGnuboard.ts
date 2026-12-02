import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import api from '../lib/api'

// ── Members ──
export interface GnuMember {
  mb_id: string
  mb_name: string
  mb_email: string
  mb_nick: string
  mb_hp: string
  mb_level: number
  mb_point: number
  mb_datetime: string | null
  mb_last_login: string | null
  mb_ip: string
  mb_leave_date: string
  mb_intercept_date: string
  sns: string | null
}

export interface GnuMemberListResponse {
  items: GnuMember[]
  total: number
  page: number
  page_size: number
  total_pages: number
}

export function useGnuMembers(page = 1, pageSize = 20, search = '') {
  return useQuery<GnuMemberListResponse>({
    queryKey: ['gnuboard', 'members', page, pageSize, search],
    queryFn: () => api.get('/api/gnuboard/members', { page, page_size: pageSize, search: search || undefined }),
  })
}

// ── Posts / Boards ──
export interface GnuBoard {
  bo_table: string
  bo_subject: string
  bo_count_write: number
  bo_count_comment: number
}

export interface GnuPost {
  wr_id: number
  bo_table: string
  wr_subject: string
  wr_name: string
  wr_datetime: string
  wr_hit: number
  wr_comment: number
  wr_content?: string
}

export interface GnuPostListResponse {
  items: GnuPost[]
  total: number
  page: number
  page_size: number
  total_pages: number
}

export function useGnuBoards() {
  return useQuery<GnuBoard[]>({
    queryKey: ['gnuboard', 'boards'],
    queryFn: () => api.get('/api/gnuboard/boards'),
  })
}

export function useGnuPosts(board = '', page = 1, pageSize = 20, search = '') {
  return useQuery<GnuPostListResponse>({
    queryKey: ['gnuboard', 'posts', board, page, pageSize, search],
    queryFn: () => api.get('/api/gnuboard/posts', { bo_table: board || undefined, page, page_size: pageSize, search: search || undefined }),
  })
}

export function useGnuWritePost() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: { bo_table: string; wr_subject: string; wr_content: string }) =>
      api.post('/api/gnuboard/write', data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['gnuboard', 'posts'] }),
  })
}

// ── Inquiries ──
export interface GnuInquiry {
  id: number
  name: string
  phone: string
  email: string
  message: string
  status: string
  reply: string | null
  ip: string
  created_at: string
}

export interface GnuInquiryListResponse {
  items: GnuInquiry[]
  total: number
  page: number
  page_size: number
  total_pages: number
}

export function useGnuInquiries(page = 1, pageSize = 20, status = '', search = '') {
  return useQuery<GnuInquiryListResponse>({
    queryKey: ['gnuboard', 'inquiries', page, pageSize, status, search],
    queryFn: () => api.get('/api/gnuboard/inquiries', { page, page_size: pageSize, status: status || undefined, search: search || undefined }),
  })
}

export function useGnuReplyInquiry() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, reply, status }: { id: number; reply: string; status?: string }) =>
      api.post(`/api/gnuboard/inquiries/${id}/reply`, { reply, status }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['gnuboard', 'inquiries'] }),
  })
}

// ── Stats ──
export interface GnuStats {
  total_members: number
  today_visitors: number
  total_pageviews: number
  total_posts: number
  sns_breakdown: { sns: string; count: number }[]
  board_stats: { board: string; count: number }[]
  daily_visitors: { date: string; visitors: number; pageviews: number }[]
}

export function useGnuStats(period = '30') {
  return useQuery<GnuStats>({
    queryKey: ['gnuboard', 'stats', period],
    queryFn: () => api.get('/api/gnuboard/stats', { period }),
  })
}

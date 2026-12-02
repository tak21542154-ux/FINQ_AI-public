import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import api from '../lib/api'

export interface CSCustomer {
  user_id: string
  name: string
  username: string
  last_message: string
  last_at: string
  unread: number
  channel: string
}

export interface CSMessage {
  id: string
  user_id: string
  text: string
  from_admin: boolean
  created_at: string
}

export function useCSCustomers() {
  return useQuery<CSCustomer[]>({
    queryKey: ['cs', 'customers'],
    queryFn: () => api.get('/api/cs/customers'),
    refetchInterval: 15_000,
  })
}

export function useCSMessages(userId: string | null) {
  return useQuery<CSMessage[]>({
    queryKey: ['cs', 'messages', userId],
    queryFn: () => api.get('/api/cs/messages', { user_id: userId! }),
    enabled: !!userId,
    refetchInterval: 5_000,
  })
}

export function useCSReply() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ user_id, message }: { user_id: string; message: string }) =>
      api.post('/api/cs/reply', { user_id, message }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['cs'] })
    },
  })
}

export function useCSBroadcast() {
  return useMutation({
    mutationFn: ({ message, channel }: { message: string; channel?: string }) =>
      api.post('/api/cs/broadcast', { message, channel: channel || 'all' }),
  })
}

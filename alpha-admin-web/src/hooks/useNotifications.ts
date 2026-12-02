import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import api from '../lib/api'

export interface Notification {
  id: number
  title: string
  content: string
  target: string // 'all' | 'premium' | etc
  sent_at: string
  created_by: number
}

export function useNotifications() {
  return useQuery<{ notifications: Notification[] }>({
    queryKey: ['admin', 'notifications'],
    queryFn: () => api.get('/api/admin/notification/history'),
  })
}

export function useSendNotification() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: { title: string; content: string; target?: string }) =>
      api.post('/api/admin/notification/send', data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'notifications'] }),
  })
}

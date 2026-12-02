// Telegram 알림 설정 모달 (v10.8 — 2026-05-15)
//
// 사용자 chat_id 등록 + 테스트 메시지. 백엔드 /api/user/telegram + /test.
// TopBar 진입점 ✈️.

import { useEffect, useState } from 'react'
import api from '../lib/api'

interface Props {
  open: boolean
  onClose: () => void
}

interface TelegramSettings {
  telegram_chat_id?: string | null
  telegram_alerts_enabled?: boolean
}

export default function TelegramModal({ open, onClose }: Props) {
  const [chatId, setChatId] = useState('')
  const [enabled, setEnabled] = useState(true)
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<{ ok: boolean; msg: string } | null>(null)

  useEffect(() => {
    if (!open) return
    setResult(null)
    api.get<TelegramSettings>('/api/user/telegram').then(d => {
      setChatId(d.telegram_chat_id || '')
      setEnabled(d.telegram_alerts_enabled !== false)
    }).catch(() => {})
  }, [open])

  if (!open) return null

  const save = async () => {
    setLoading(true)
    try {
      await api.put('/api/user/telegram', {
        telegram_chat_id: chatId.trim() || null,
        telegram_alerts_enabled: enabled,
      })
      setResult({ ok: true, msg: '저장됨' })
    } catch (e: any) {
      setResult({ ok: false, msg: e?.message || '저장 실패' })
    } finally {
      setLoading(false)
      setTimeout(() => setResult(null), 2500)
    }
  }

  const sendTest = async () => {
    if (!chatId.trim()) {
      setResult({ ok: false, msg: 'chat_id 먼저 입력' })
      setTimeout(() => setResult(null), 2500)
      return
    }
    setLoading(true)
    try {
      await api.post('/api/user/telegram/test')
      setResult({ ok: true, msg: '테스트 메시지 발송됨 — 텔레그램 확인' })
    } catch (e: any) {
      setResult({ ok: false, msg: e?.message || '발송 실패' })
    } finally {
      setLoading(false)
      setTimeout(() => setResult(null), 3500)
    }
  }

  const discover = async () => {
    setLoading(true)
    try {
      const d = await api.get<{ chat_id?: string; message?: string }>('/api/user/telegram/discover-chat-id')
      if (d.chat_id) {
        setChatId(String(d.chat_id))
        setResult({ ok: true, msg: `chat_id 자동 발견: ${d.chat_id}` })
      } else {
        setResult({ ok: false, msg: d.message || '봇한테 /start 보낸 후 다시 시도' })
      }
    } catch (e: any) {
      setResult({ ok: false, msg: e?.message || '발견 실패' })
    } finally {
      setLoading(false)
      setTimeout(() => setResult(null), 4000)
    }
  }

  return (
    <div
      className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-alpha-surface rounded-xl border border-alpha-border w-full max-w-md shadow-card"
        onClick={e => e.stopPropagation()}
      >
        <header className="flex items-center justify-between px-5 py-4 border-b border-alpha-border">
          <div className="flex items-center gap-2">
            <span className="text-xl">✈️</span>
            <h3 className="text-base font-bold text-white">Telegram 알림 설정</h3>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-white text-xl">×</button>
        </header>

        <div className="p-5 space-y-4">
          <div>
            <label className="text-xs text-gray-400 block mb-1.5">chat_id</label>
            <div className="flex gap-2">
              <input
                value={chatId}
                onChange={e => setChatId(e.target.value)}
                placeholder="예: 123456789"
                className="flex-1 bg-alpha-bg border border-alpha-border rounded px-3 py-2 text-sm text-white"
              />
              <button
                onClick={discover}
                disabled={loading}
                className="px-3 py-2 bg-blue-500/20 border border-blue-500/40 text-blue-300 rounded text-xs hover:bg-blue-500/30 disabled:opacity-50"
              >
                자동 발견
              </button>
            </div>
            <p className="text-[10px] text-gray-500 mt-1.5">
              텔레그램에서 봇한테 <code className="bg-alpha-bg px-1 rounded">/start</code> 보낸 후 "자동 발견" 클릭.
            </p>
          </div>

          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={enabled}
              onChange={e => setEnabled(e.target.checked)}
              className="rounded"
            />
            <span className="text-sm text-white">매매 체결 / 시스템 알림 받기</span>
          </label>

          {result && (
            <div className={`text-xs px-3 py-2 rounded ${
              result.ok ? 'bg-green-500/15 text-green-300 border border-green-500/30'
                        : 'bg-red-500/15 text-red-300 border border-red-500/30'
            }`}>
              {result.ok ? '✓ ' : '✗ '} {result.msg}
            </div>
          )}

          <div className="flex gap-2 pt-2">
            <button
              onClick={save}
              disabled={loading}
              className="flex-1 py-2 bg-blue-500 hover:bg-blue-600 text-white rounded text-sm font-medium disabled:opacity-50"
            >
              {loading ? '저장 중...' : '저장'}
            </button>
            <button
              onClick={sendTest}
              disabled={loading}
              className="flex-1 py-2 bg-alpha-bg border border-alpha-border text-white rounded text-sm hover:border-blue-500/50 disabled:opacity-50"
            >
              테스트 메시지
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

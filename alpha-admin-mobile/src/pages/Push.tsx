import { useState } from 'react'
import Header from '../components/Header'
import { adminApi, ApiError, type PushPayload } from '../api'

const TEMPLATES = [
  { label: '🔔 만료 알림', message: '고객님의 알파시스템 이용권이 곧 만료됩니다. 연장하시려면 상담 신청해주세요!' },
  { label: '🎉 신규 기능', message: '알파시스템에 새로운 시스템 트레이딩 전략이 추가되었습니다. 지금 확인해보세요!' },
  { label: '📊 수익 리포트', message: '이번 주 수익 리포트가 준비되었습니다. 확인해보세요!' },
]

export default function Push() {
  const [type, setType] = useState<'telegram' | 'fcm'>('telegram')
  const [target, setTarget] = useState<'all' | 'grade' | 'individual'>('all')
  const [targetValue, setTargetValue] = useState('')
  const [title, setTitle] = useState('')
  const [message, setMessage] = useState('')
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)

  async function handleSend() {
    if (!message.trim()) return
    setSending(true)
    try {
      const payload: PushPayload = { type, title, message, target }
      if (target !== 'all') payload.targetValue = targetValue
      await adminApi.sendPush(payload)
      setSent(true)
      setTimeout(() => setSent(false), 3000)
      setTitle('')
      setMessage('')
    } catch (err) {
      alert(err instanceof ApiError ? `발송 실패: ${err.message}` : '발송에 실패했습니다 (백엔드 연결 확인)')
    } finally {
      setSending(false)
    }
  }

  return (
    <div>
      <Header title="📢 알림 발송" />
      <div className="p-4 space-y-4">
        {/* 발송 채널 */}
        <div>
          <label className="text-sm font-medium text-alpha-text block mb-2">발송 채널</label>
          <div className="flex gap-2">
            <button
              onClick={() => setType('telegram')}
              className={`flex-1 py-2.5 rounded-xl text-sm font-medium ${
                type === 'telegram' ? 'bg-alpha-red text-white' : 'bg-white text-alpha-muted border'
              }`}
            >
              💬 텔레그램
            </button>
            <button
              onClick={() => setType('fcm')}
              className={`flex-1 py-2.5 rounded-xl text-sm font-medium ${
                type === 'fcm' ? 'bg-alpha-red text-white' : 'bg-white text-alpha-muted border'
              }`}
            >
              📱 FCM
            </button>
          </div>
        </div>

        {/* 대상 */}
        <div>
          <label className="text-sm font-medium text-alpha-text block mb-2">대상</label>
          <div className="flex gap-2">
            {(['all', 'grade', 'individual'] as const).map((t) => (
              <button
                key={t}
                onClick={() => setTarget(t)}
                className={`flex-1 py-2 rounded-xl text-xs font-medium ${
                  target === t ? 'bg-alpha-red text-white' : 'bg-white text-alpha-muted border'
                }`}
              >
                {t === 'all' ? '전체' : t === 'grade' ? '등급별' : '개인'}
              </button>
            ))}
          </div>
          {target !== 'all' && (
            <input
              type="text"
              value={targetValue}
              onChange={(e) => setTargetValue(e.target.value)}
              placeholder={target === 'grade' ? '등급명 (골드, 플래티넘...)' : '고객 ID'}
              className="w-full mt-2 px-4 py-2.5 rounded-xl border text-sm focus:outline-none focus:border-alpha-red"
            />
          )}
        </div>

        {/* 빠른 템플릿 */}
        <div>
          <label className="text-sm font-medium text-alpha-text block mb-2">빠른 템플릿</label>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {TEMPLATES.map((t, i) => (
              <button
                key={i}
                onClick={() => { setTitle(t.label); setMessage(t.message) }}
                className="px-3 py-1.5 bg-white border rounded-full text-xs whitespace-nowrap text-alpha-muted"
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* 제목 & 메시지 */}
        <div>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="제목 (선택)"
            className="w-full px-4 py-2.5 rounded-xl border text-sm focus:outline-none focus:border-alpha-red mb-2"
          />
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="메시지 내용을 입력하세요"
            rows={4}
            className="w-full px-4 py-3 rounded-xl border text-sm focus:outline-none focus:border-alpha-red resize-none"
          />
        </div>

        {/* 발송 버튼 */}
        <button
          onClick={handleSend}
          disabled={sending || !message.trim()}
          className={`w-full py-3 rounded-xl font-medium text-white ${
            sending || !message.trim() ? 'bg-gray-300' : 'bg-alpha-red active:bg-red-800'
          }`}
        >
          {sending ? '발송 중...' : sent ? '✅ 발송 완료!' : '📤 발송하기'}
        </button>
      </div>
    </div>
  )
}

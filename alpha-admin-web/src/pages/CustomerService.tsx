import { useState, useEffect, useRef } from 'react'
import { useCSCustomers, useCSMessages, useCSReply, useCSBroadcast } from '../hooks/useCS'
import { useHealth } from '../hooks/useHealth'
import { LoadingSpinner } from '../components/QueryWrapper'
import PageHeader from '../components/ui/PageHeader'
import EmptyState from '../components/ui/EmptyState'

function ConnectionPill() {
  const { status } = useHealth()
  const cfg = {
    online: { dot: 'status-dot--online', box: 'bg-profit/10 border-profit/30 text-profit', label: '실시간 연결됨' },
    offline: { dot: 'status-dot--offline', box: 'bg-loss/10 border-loss/30 text-loss', label: '연결 끊김' },
    checking: { dot: 'status-dot--degraded', box: 'bg-amber-500/10 border-amber-500/30 text-amber-400', label: '연결 확인 중…' },
  }[status]
  return (
    <div className={`flex items-center gap-1.5 border rounded-full px-2.5 py-1 text-xxs font-medium ${cfg.box}`}>
      <span className={`status-dot ${cfg.dot}`} />
      {cfg.label}
    </div>
  )
}

export default function CustomerService() {
  const [selectedCustomer, setSelectedCustomer] = useState<string | null>(null)
  const [replyText, setReplyText] = useState('')
  const [broadcastText, setBroadcastText] = useState('')
  const [showBroadcast, setShowBroadcast] = useState(false)
  const [tab, setTab] = useState<'all' | 'unread'>('all')
  const chatRef = useRef<HTMLDivElement>(null)

  const { data: customers, isLoading: custLoading, isError: custError } = useCSCustomers()
  const { data: messages } = useCSMessages(selectedCustomer)
  const replyMut = useCSReply()
  const broadcastMut = useCSBroadcast()

  useEffect(() => {
    if (chatRef.current) chatRef.current.scrollTop = chatRef.current.scrollHeight
  }, [messages])

  const filtered = (customers || []).filter((c) => tab === 'all' || c.unread > 0)
  const totalUnread = (customers || []).reduce((sum, c) => sum + (c.unread || 0), 0)

  const handleReply = () => {
    if (!selectedCustomer || !replyText.trim()) return
    replyMut.mutate({ user_id: selectedCustomer, message: replyText })
    setReplyText('')
  }

  const handleBroadcast = () => {
    if (!broadcastText.trim()) return
    broadcastMut.mutate({ message: broadcastText })
    setBroadcastText('')
    setShowBroadcast(false)
  }

  const selected = customers?.find((c) => c.user_id === selectedCustomer)

  return (
    <div className="p-6">
      <PageHeader
        icon="💬"
        title="통합 CS"
        subtitle="카카오·텔레그램 등 전 채널 상담 통합 · /api/cs 실시간 폴링"
        actions={
          <div className="flex items-center gap-2">
            <ConnectionPill />
            <button
              onClick={() => setShowBroadcast(true)}
              className="px-4 py-2 rounded-lg text-sm font-bold text-white bg-gradient-to-r from-alpha-red to-red-700 hover:brightness-110 active:scale-[0.98] transition-all shadow-glow-red"
            >
              📢 일괄 발송
            </button>
          </div>
        }
      />

      {custError ? (
        <div className="rounded-xl bg-navy-800 border border-navy-700 shadow-card">
          <EmptyState
            icon="⚠️"
            title="상담 데이터를 불러올 수 없습니다"
            description="백엔드(/api/cs/customers) 연결 상태를 확인한 뒤 다시 시도해 주세요."
          />
        </div>
      ) : custLoading ? (
        <div className="rounded-xl bg-navy-800 border border-navy-700 shadow-card">
          <LoadingSpinner />
        </div>
      ) : (
        <div className="grid grid-cols-12 gap-4" style={{ height: 'calc(100vh - 200px)' }}>
          {/* ── 고객 목록 ── */}
          <div className="col-span-4 bg-navy-800 rounded-xl border border-navy-700 shadow-card overflow-hidden flex flex-col">
            <div className="p-3 border-b border-navy-700 flex gap-1.5">
              {(['all', 'unread'] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setTab(t)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                    tab === t ? 'bg-gradient-to-r from-alpha-red to-red-700 text-white shadow-glow-red' : 'text-slate-400 hover:bg-navy-700'
                  }`}
                >
                  {t === 'all' ? '전체' : '읽지않음'}
                  {t === 'unread' && totalUnread > 0 && (
                    <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${tab === t ? 'bg-white/20' : 'bg-alpha-red/30 text-alpha-red'}`}>
                      {totalUnread}
                    </span>
                  )}
                </button>
              ))}
            </div>
            <div className="flex-1 overflow-y-auto">
              {filtered.length === 0 ? (
                <EmptyState
                  icon="🗂"
                  title={tab === 'unread' ? '읽지 않은 상담이 없습니다' : '상담 내역이 없습니다'}
                  description={tab === 'unread' ? '모든 문의에 응답을 완료했습니다.' : '고객 문의가 접수되면 여기에 표시됩니다.'}
                />
              ) : (
                filtered.map((c) => (
                  <button
                    key={c.user_id}
                    onClick={() => setSelectedCustomer(c.user_id)}
                    className={`w-full text-left p-3 border-b border-navy-700/60 transition ${
                      selectedCustomer === c.user_id
                        ? 'bg-alpha-red/10 border-l-2 border-l-alpha-red'
                        : 'hover:bg-navy-750/60 border-l-2 border-l-transparent'
                    }`}
                  >
                    <div className="flex justify-between items-start gap-2">
                      <div className="min-w-0">
                        <p className="font-medium text-sm text-slate-200 truncate">{c.name || c.username}</p>
                        <p className="text-xxs text-slate-500 mt-0.5">{c.channel}</p>
                      </div>
                      {c.unread > 0 && (
                        <span className="bg-alpha-red text-white text-[10px] font-bold min-w-[18px] h-[18px] px-1 rounded-full flex items-center justify-center flex-shrink-0">
                          {c.unread}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-400 mt-1.5 truncate">{c.last_message}</p>
                  </button>
                ))
              )}
            </div>
          </div>

          {/* ── 채팅 영역 ── */}
          <div className="col-span-8 bg-navy-800 rounded-xl border border-navy-700 shadow-card overflow-hidden flex flex-col">
            {selected ? (
              <>
                <div className="p-4 border-b border-navy-700 flex items-center gap-3">
                  <div className="w-9 h-9 rounded-full bg-gradient-to-br from-navy-600 to-navy-700 flex items-center justify-center text-sm font-bold text-slate-200 flex-shrink-0">
                    {(selected.name || selected.username || '?')[0]}
                  </div>
                  <div>
                    <p className="font-bold text-slate-200">{selected.name || selected.username}</p>
                    <p className="text-xxs text-slate-500">{selected.channel} · {selected.user_id}</p>
                  </div>
                </div>

                <div ref={chatRef} className="flex-1 overflow-y-auto p-4 space-y-3">
                  {(messages || []).length === 0 ? (
                    <div className="h-full flex items-center justify-center text-xs text-slate-600">
                      아직 주고받은 메시지가 없습니다.
                    </div>
                  ) : (
                    (messages || []).map((m) => (
                      <div key={m.id} className={`flex ${m.from_admin ? 'justify-end' : 'justify-start'}`}>
                        <div
                          className={`max-w-[70%] px-3.5 py-2 rounded-2xl text-sm shadow-sm ${
                            m.from_admin
                              ? 'bg-gradient-to-br from-alpha-red to-red-700 text-white rounded-br-sm'
                              : 'bg-navy-700 text-slate-200 rounded-bl-sm'
                          }`}
                        >
                          <p className="whitespace-pre-wrap break-words">{m.text}</p>
                          <p className="text-[10px] mt-1 opacity-60 text-right">
                            {new Date(m.created_at).toLocaleString('ko-KR')}
                          </p>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <div className="p-3 border-t border-navy-700 flex gap-2">
                  <input
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleReply()}
                    placeholder="메시지를 입력하세요…"
                    className="flex-1 bg-navy-900 border border-navy-700 rounded-lg px-3 py-2.5 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-alpha-red transition"
                  />
                  <button
                    onClick={handleReply}
                    disabled={replyMut.isPending || !replyText.trim()}
                    className="px-5 py-2.5 rounded-lg text-sm font-bold text-white bg-gradient-to-r from-alpha-red to-red-700 hover:brightness-110 active:scale-[0.98] transition-all disabled:opacity-40 disabled:hover:brightness-100"
                  >
                    {replyMut.isPending ? '전송 중…' : '전송'}
                  </button>
                </div>
              </>
            ) : (
              <EmptyState
                icon="👈"
                title="고객을 선택하세요"
                description="좌측 목록에서 상담할 고객을 선택하면 대화 내역이 표시됩니다."
                className="flex-1"
              />
            )}
          </div>
        </div>
      )}

      {/* ── 일괄 발송 모달 ── */}
      {showBroadcast && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-gradient-to-br from-navy-800 to-navy-850 rounded-2xl border border-navy-700 shadow-2xl p-6 w-full max-w-md">
            <h3 className="font-bold text-lg text-white mb-1 flex items-center gap-2">📢 일괄 메시지 발송</h3>
            <p className="text-xs text-slate-500 mb-4">전체 고객에게 동시에 메시지를 전송합니다.</p>
            <textarea
              value={broadcastText}
              onChange={(e) => setBroadcastText(e.target.value)}
              placeholder="발송할 메시지를 입력하세요…"
              rows={5}
              className="w-full bg-navy-900 border border-navy-700 rounded-lg px-3 py-2.5 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-alpha-red resize-none transition"
            />
            <div className="flex justify-end gap-2 mt-4">
              <button
                onClick={() => setShowBroadcast(false)}
                className="px-4 py-2 rounded-lg text-sm font-medium text-slate-400 hover:text-white hover:bg-navy-700 transition"
              >
                취소
              </button>
              <button
                onClick={handleBroadcast}
                disabled={broadcastMut.isPending || !broadcastText.trim()}
                className="px-5 py-2 rounded-lg text-sm font-bold text-white bg-gradient-to-r from-alpha-red to-red-700 hover:brightness-110 active:scale-[0.98] transition-all disabled:opacity-40"
              >
                {broadcastMut.isPending ? '발송 중…' : '발송'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

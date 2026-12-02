import { useState } from 'react'
import { useNotifications, useSendNotification } from '../hooks/useNotifications'
import { LoadingSpinner } from '../components/QueryWrapper'
import PageHeader from '../components/ui/PageHeader'
import EmptyState from '../components/ui/EmptyState'

export default function NotificationManage() {
  const [tab, setTab] = useState<'list' | 'send'>('list')
  const [form, setForm] = useState({ title: '', content: '' })

  const { data, isLoading, isError } = useNotifications()
  const sendMut = useSendNotification()

  const handleSend = () => {
    if (form.title && form.content) sendMut.mutate(form)
  }

  const notifications = data?.notifications || []

  const tabBtn = (active: boolean) =>
    `px-3.5 py-1.5 rounded-lg text-sm font-bold transition-all ${
      active
        ? 'bg-gradient-to-r from-alpha-red to-red-700 text-white shadow-glow-red'
        : 'bg-navy-800 border border-navy-700 text-slate-400 hover:text-white hover:bg-navy-700'
    }`

  const inputCls =
    'w-full bg-navy-900 border border-navy-700 rounded-lg px-3 py-2 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-alpha-red/50 focus:ring-1 focus:ring-alpha-red/30 transition'

  return (
    <div className="p-6 min-h-screen">
      <PageHeader
        icon="🔔"
        title="알림 관리"
        subtitle="회원 대상 푸시·알림 발송 및 발송 이력 조회"
        actions={
          <div className="flex gap-2">
            <button onClick={() => setTab('list')} className={tabBtn(tab === 'list')}>
              목록
            </button>
            <button onClick={() => setTab('send')} className={tabBtn(tab === 'send')}>
              발송
            </button>
          </div>
        }
      />

      {tab === 'list' ? (
        <div className="rounded-xl bg-navy-800 border border-navy-700 shadow-card overflow-hidden">
          {isLoading ? (
            <LoadingSpinner />
          ) : isError ? (
            <EmptyState icon="⚠️" title="알림 이력을 불러올 수 없습니다" description="백엔드 연결 상태를 확인한 뒤 다시 시도해 주세요." />
          ) : notifications.length === 0 ? (
            <EmptyState icon="📭" title="발송된 알림이 없습니다" description="발송 탭에서 첫 알림을 작성해 보세요." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xxs text-slate-500 font-bold uppercase tracking-wider bg-navy-850">
                    <th className="px-5 py-3">제목</th>
                    <th className="px-5 py-3">대상</th>
                    <th className="px-5 py-3">발송일</th>
                    <th className="px-5 py-3">상태</th>
                  </tr>
                </thead>
                <tbody>
                  {notifications.map((n: any, i: number) => (
                    <tr
                      key={n.id}
                      className={`border-t border-navy-700/60 hover:bg-navy-750/50 transition-colors ${i % 2 ? 'bg-navy-850/30' : ''}`}
                    >
                      <td className="px-5 py-3 font-medium text-slate-200">{n.title}</td>
                      <td className="px-5 py-3 text-slate-300">{n.target || '전체'}</td>
                      <td className="px-5 py-3 text-xxs text-slate-500 tabular-nums">{new Date(n.sent_at).toLocaleDateString('ko-KR')}</td>
                      <td className="px-5 py-3">
                        <span className="text-xxs font-bold px-2 py-0.5 rounded-full bg-profit/15 text-profit border border-profit/30">발송됨</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-xl bg-gradient-to-br from-navy-800 to-navy-850 border border-navy-700 shadow-card p-6 max-w-2xl">
          <div className="space-y-4">
            <div>
              <label className="text-xxs text-slate-500 font-bold uppercase tracking-wider block mb-1.5">제목</label>
              <input
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="알림 제목 입력"
                className={inputCls}
              />
            </div>
            <div>
              <label className="text-xxs text-slate-500 font-bold uppercase tracking-wider block mb-1.5">내용</label>
              <textarea
                value={form.content}
                onChange={(e) => setForm((f) => ({ ...f, content: e.target.value }))}
                placeholder="알림 내용 입력"
                rows={6}
                className={`${inputCls} resize-none`}
              />
            </div>
            {sendMut.isSuccess && (
              <div className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs bg-profit/10 border border-profit/30 text-profit">
                ✓ 알림이 발송되었습니다.
              </div>
            )}
            {sendMut.isError && (
              <div className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs bg-loss/10 border border-loss/30 text-loss">
                ⚠️ 발송에 실패했습니다. 다시 시도해 주세요.
              </div>
            )}
            <button
              onClick={handleSend}
              disabled={sendMut.isPending || !form.title || !form.content}
              className="btn btn-primary"
            >
              {sendMut.isPending ? '발송 중…' : '발송하기'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

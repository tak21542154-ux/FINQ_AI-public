'use client'

import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { X, Loader2, CheckCircle, AlertCircle } from 'lucide-react'

interface TrialSignupModalProps {
  isOpen: boolean
  onClose: () => void
}

export default function TrialSignupModal({ isOpen, onClose }: TrialSignupModalProps) {
  const [form, setForm] = useState({
    full_name: '',
    phone: '',
    broker: '키움증권',
    investment_amount: '',
    email: '',
  })
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<{
    username: string
    license_key: string
    trial_end: string
    message: string
  } | null>(null)

  const brokers = ['키움증권', '한국투자증권', '미래에셋증권', 'NH투자증권', '대신증권', '삼성증권', '이베스트증권', '토스증권', 'DB금융투자']

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError(null)

    try {
      const res = await fetch('/api/v1/trial/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name: form.full_name,
          phone: form.phone,
          broker: form.broker,
          investment_amount: form.investment_amount,
          email: form.email || undefined,
        }),
      })

      const data = await res.json()

      if (!res.ok) {
        throw new Error(data.detail || '신청에 실패했습니다')
      }

      setResult(data)
      setSuccess(true)
      setForm({ full_name: '', phone: '', broker: '키움증권', investment_amount: '', email: '' })
    } catch (err: any) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const reset = () => {
    setSuccess(false)
    setResult(null)
    setError(null)
    onClose()
  }

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
        >
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.95, opacity: 0 }}
            transition={{ type: 'spring', damping: 25, stiffness: 300 }}
            className="relative w-full max-w-lg glass rounded-2xl border border-alpha-border p-6 shadow-2xl"
          >
            {/* Close Button */}
            <button onClick={reset} className="absolute top-4 right-4 p-2 hover:bg-white/5 rounded-full transition">
              <X className="w-5 h-5 text-slate-400" />
            </button>

            {/* Header */}
            <div className="mb-6">
              <h2 className="text-2xl font-bold text-white mb-2">무료체험 신청</h2>
              <p className="text-slate-400 text-sm">7일간 모든 기능을 무료로 사용해보세요</p>
            </div>

            {/* Success State */}
            {success && result && (
              <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="text-center py-8">
                <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-success/10 flex items-center justify-center">
                  <CheckCircle className="w-8 h-8 text-success" />
                </div>
                <h3 className="text-xl font-bold text-white mb-2">신청이 완료되었습니다!</h3>
                <p className="text-slate-400 mb-6">{result.message}</p>

                <div className="bg-white/5 rounded-xl p-4 text-left space-y-3 mb-6">
                  <div>
                    <div className="text-xs text-slate-500 mb-1">사용자 ID</div>
                    <div className="text-white font-mono">{result.username}</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500 mb-1">라이센스 키</div>
                    <div className="text-white font-mono text-sm">{result.license_key}</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500 mb-1">체험 종료일</div>
                    <div className="text-white">{result.trial_end}</div>
                  </div>
                </div>

                <button onClick={reset} className="btn-cta w-full py-3">
                  확인
                </button>
              </motion.div>
            )}

            {/* Error State */}
            {error && (
              <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mb-6 p-4 bg-red-500/10 border border-red-500/20 rounded-xl flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-red-500 flex-shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-red-500 font-semibold mb-1">오류 발생</h4>
                  <p className="text-red-400 text-sm">{error}</p>
                </div>
              </motion.div>
            )}

            {/* Form */}
            {!success && (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs text-slate-500 mb-2">이름 *</label>
                    <input
                      type="text"
                      required
                      value={form.full_name}
                      onChange={e => setForm({ ...form, full_name: e.target.value })}
                      className="w-full bg-white/5 border border-white/10 rounded-lg px-4 py-3 text-white placeholder-slate-600 focus:outline-none focus:border-accent transition"
                      placeholder="김철수"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-500 mb-2">전화번호 *</label>
                    <input
                      type="tel"
                      required
                      value={form.phone}
                      onChange={e => setForm({ ...form, phone: e.target.value })}
                      className="w-full bg-white/5 border border-white/10 rounded-lg px-4 py-3 text-white placeholder-slate-600 focus:outline-none focus:border-accent transition"
                      placeholder="010-1234-5678"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs text-slate-500 mb-2">증권사 *</label>
                    <select
                      value={form.broker}
                      onChange={e => setForm({ ...form, broker: e.target.value })}
                      className="w-full bg-white/5 border border-white/10 rounded-lg px-4 py-3 text-white focus:outline-none focus:border-accent transition appearance-none"
                    >
                      {brokers.map(b => (
                        <option key={b} value={b} className="bg-slate-900">{b}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-500 mb-2">투자금액 (선택)</label>
                    <input
                      type="text"
                      value={form.investment_amount}
                      onChange={e => setForm({ ...form, investment_amount: e.target.value })}
                      className="w-full bg-white/5 border border-white/10 rounded-lg px-4 py-3 text-white placeholder-slate-600 focus:outline-none focus:border-accent transition"
                      placeholder="예: 1,000만원"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-slate-500 mb-2">이메일 (선택)</label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={e => setForm({ ...form, email: e.target.value })}
                    className="w-full bg-white/5 border border-white/10 rounded-lg px-4 py-3 text-white placeholder-slate-600 focus:outline-none focus:border-accent transition"
                    placeholder="example@email.com"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full btn-cta py-4 flex items-center justify-center gap-2"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" />
                      처리 중...
                    </>
                  ) : (
                    '무료체험 시작하기'
                  )}
                </button>

                <p className="text-xs text-slate-500 text-center">
                  신청 시 <a href="#" className="text-accent hover:underline">이용약관</a> 및 <a href="#" className="text-accent hover:underline">개인정보처리방침</a>에 동의합니다.
                </p>
              </form>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

import { useState, useEffect } from 'react'
import { changePassword } from '../../api/backend'
import { toastSuccess } from '../Toast'
import { passwordChangeOutcome, passwordChangeNote } from '../../lib/passwordChangeState'
import { apiErrorText } from '../../lib/apiErrorText'
import { NETWORK_FAIL_TEXT } from '../../lib/networkFailText'

interface Props {
  onClose: () => void
}

// 비밀번호 변경 모달 (로그인 사용자) — 타이틀바 '🔒 비밀번호' 에서 진입.
// 현재 비밀번호 확인 후 새 비밀번호로 변경한다. 검증(현재비번 대조·동일비번 거부)은
// 백엔드 /api/auth/password/change 담당. 성공 위장 없음 — 실패는 그대로 표기.
export default function ChangePasswordModal({ onClose }: Props) {
  const [currentPw, setCurrentPw] = useState('')
  const [newPw, setNewPw] = useState('')
  const [confirmPw, setConfirmPw] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  // 성공도 실패도 아닌 갈래 — 서버가 2xx 를 줬지만 바뀌었는지 못 읽은 경우.
  // 빨간 실패 문구로 그리면 '안 바뀌었다' 는 뜻이 되므로 색과 자리를 가른다(§178).
  const [unknownNote, setUnknownNote] = useState('')

  // ESC 로 닫기 — ★요청이 날아가는 중에는 닫지 않는다★
  // (`DeleteAccountModal` 이 이미 쓰는 가드. 변경 중에 모달이 사라지면 고객은
  //  비밀번호가 바뀌었는지 모른 채 남는다 — 이 화면에서만 그 가드가 빠져 있었다.)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, loading])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!currentPw) {
      setError('현재 비밀번호를 입력해주세요.')
      return
    }
    if (newPw.length < 4) {
      setError('새 비밀번호는 4자 이상 입력해주세요.')
      return
    }
    if (newPw !== confirmPw) {
      setError('새 비밀번호가 서로 일치하지 않습니다.')
      return
    }
    setLoading(true)
    setError('')
    setUnknownNote('')
    try {
      const res = await changePassword(currentPw, newPw)
      setLoading(false)
      // 성공 위장 금지 — 판정은 `lib/passwordChangeState.ts` 한 벌이 한다.
      // 세 갈래다: 바꿨다 / 모른다(본문을 못 읽었다) / 서버가 거절했다.
      const outcome = passwordChangeOutcome(res)
      if (outcome === 'changed') {
        toastSuccess('비밀번호가 변경되었습니다')
        onClose()
      } else if (outcome === 'unconfirmed') {
        // ★닫지 않는다★ 토스트는 화면 구석에서 사라지지만 이 안내는 고객이
        //   다음에 무엇을 해야 하는지 말한다 — 읽을 시간을 준다.
        setUnknownNote(passwordChangeNote(res))
      } else {
        setError(passwordChangeNote(res))
      }
    } catch (err) {
      setLoading(false)
      const msg = err instanceof Error ? err.message : String(err)
      setError(
        // ★말은 제품 한 벌을 쓴다(2026-09-20)★ 종전 문장은 고객 탓으로 단정했다.
        msg.includes('Failed to fetch') || msg.includes('NetworkError') || msg.includes('network')
          ? NETWORK_FAIL_TEXT
          // ㋕ᵈ: 그 밖의 실패는 사유만 — 내부 경로·상태코드·JSON 껍데기를 걷어낸다.
          : apiErrorText(err, '비밀번호를 변경하지 못했습니다. 잠시 후 다시 시도해주세요'),
      )
    }
  }

  const inputCls =
    'w-full bg-navy-800 border border-navy-600 rounded-lg px-4 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-alpha-500 transition-colors'

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      onClick={() => { if (!loading) onClose() }}
    >
      <div
        /* ㋸⁗³ᵐ²ᵍ¹: 오버레이가 fixed+items-center 라 카드가 넘치면 위아래로 같이 밀려 나가고
           스크롤이 아예 없다 — 실측 창730 에서 유죄(chpw 145% · 오류/모름 안내가 뜨면 115%부터).
           max-h-full 은 오버레이 콘텐츠박스(=뷰포트-p-4) 기준이라 배율과 같이 줄어든다. */
        className="relative w-full max-w-sm max-h-full overflow-y-auto bg-navy-900 border border-navy-700 rounded-2xl p-8 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close */}
        <button
          type="button"
          onClick={onClose}
          disabled={loading}
          className="absolute right-4 top-4 text-slate-500 hover:text-slate-300 transition-colors disabled:opacity-50"
          aria-label="닫기"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>

        {/* Header */}
        <div className="text-center mb-6">
          <div className="w-14 h-14 bg-gradient-to-br from-alpha to-alpha-dark rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-lg shadow-alpha/25">
            <span className="text-white text-xl">🔒</span>
          </div>
          <h2 className="text-lg font-bold text-bright">비밀번호 변경</h2>
          <p className="text-xs text-slate-400 mt-1">현재 비밀번호 확인 후 변경합니다</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="text-xs text-slate-400 mb-1.5 block">현재 비밀번호</label>
            <input
              type={showPw ? 'text' : 'password'}
              autoFocus
              value={currentPw}
              onChange={(e) => setCurrentPw(e.target.value)}
              placeholder="현재 비밀번호 입력"
              className={inputCls}
            />
          </div>
          <div>
            <label className="text-xs text-slate-400 mb-1.5 block">새 비밀번호</label>
            <div className="relative">
              <input
                type={showPw ? 'text' : 'password'}
                value={newPw}
                onChange={(e) => setNewPw(e.target.value)}
                placeholder="새 비밀번호 입력 (4자 이상)"
                className={`${inputCls} pr-10`}
              />
              <button
                type="button"
                onClick={() => setShowPw(!showPw)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 transition-colors"
                aria-label="비밀번호 표시 전환"
              >
                {showPw ? (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                    <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                    <line x1="1" y1="1" x2="23" y2="23" />
                  </svg>
                ) : (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                )}
              </button>
            </div>
          </div>
          <div>
            <label className="text-xs text-slate-400 mb-1.5 block">새 비밀번호 확인</label>
            <input
              type={showPw ? 'text' : 'password'}
              value={confirmPw}
              onChange={(e) => setConfirmPw(e.target.value)}
              placeholder="새 비밀번호 재입력"
              className={inputCls}
            />
          </div>

          {error && (
            <p className="text-xs text-loss bg-loss/10 border border-loss/20 rounded-lg px-3 py-2">{error}</p>
          )}

          {/* 모른다 — 실패(빨강)와 다른 색으로 갈랐다. '안 바뀌었다' 가 아니다. */}
          {unknownNote && (
            <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-lg px-3 py-2 leading-relaxed break-words">
              {unknownNote}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-alpha-500 hover:bg-alpha-600 disabled:bg-alpha-700/60 text-white font-semibold py-2.5 rounded-lg transition-colors text-sm flex items-center justify-center gap-2"
          >
            {loading ? (
              <>
                <svg className="animate-spin w-4 h-4" viewBox="0 0 24 24" fill="none">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
                변경 중...
              </>
            ) : '비밀번호 변경'}
          </button>
        </form>
      </div>
    </div>
  )
}

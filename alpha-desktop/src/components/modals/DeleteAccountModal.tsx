import { useEffect, useState } from 'react'
import { deleteMyAccount, clearAuth } from '../../api/backend'
import { toastSuccess } from '../Toast'
import { apiErrorText } from '../../lib/apiErrorText'
import { NETWORK_FAIL_TEXT } from '../../lib/networkFailText'
import { accountDeleteNotice, type AccountDeleteNotice } from '../../lib/accountDeleteNotice'

interface Props {
  onClose: () => void
}

// 회원 탈퇴(계정 삭제) 모달 — 타이틀바 '회원탈퇴' 에서 진입 (로그인 상태에서만 노출).
// 모바일 앱과 대칭 기능. 백엔드: DELETE /api/auth/me (soft delete — 라이브).
//
// 2단계 확인:
//   ① 경고 — 영구 삭제·복구 불가 + 거래기록 법정 보존의무 고지
//   ② 본인 재확인 — 비밀번호 입력. 소셜(카카오·네이버·구글) 가입 회원은 비밀번호가
//      없으므로 '삭제' 를 입력하면 {confirm:"삭제"} 로 대체 전송한다.
// 성공 시 clearAuth() → App 이 'alpha:auth-expired' 를 듣고 로그인 화면 복귀.
// 실패(403 비번 불일치 / 400 관리자·확인문구 등)는 서버 detail 그대로 표기 — 성공 위장 금지.
export default function DeleteAccountModal({ onClose }: Props) {
  const [step, setStep] = useState<1 | 2 | 3>(1)
  // ③ 결과 고지 — 매매 엔진을 못 끊었을 때만 쓴다(토스트로 흘려보내면 안 되는 사실).
  const [notice, setNotice] = useState<AccountDeleteNotice | null>(null)
  const [input, setInput] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  // ESC 로 닫기 (ChangePasswordModal 패턴 재사용) — 요청 진행 중에는 닫지 않음
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // ★경고 단계에서는 ESC 로 닫히지 않는다★ 주문이 계속 나갈 수 있다는 말을
      //   고객이 읽지 않은 채 화면에서 사라지면 안 된다.
      if (e.key === 'Escape' && !loading && step !== 3) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, loading, step])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = input.trim()
    if (!trimmed) {
      setError("비밀번호를 입력해주세요. (소셜 가입 회원은 '삭제' 입력)")
      return
    }
    setLoading(true)
    setError('')
    try {
      // 입력값이 정확히 '삭제' 면 소셜 가입 회원의 대체 확인으로 전송,
      // 그 외에는 비밀번호 재확인으로 전송(비밀번호는 원문 그대로 — trim 하지 않음).
      const res = await deleteMyAccount(
        trimmed === '삭제' ? { confirm: '삭제' } : { password: input },
      )
      const n = accountDeleteNotice(res)
      if (n) {
        // ★매매 엔진을 못 끊었으면 토스트로 흘려보내지 않는다(§178)★ 계정은 지워졌는데
        //   증권사·거래소에서는 주문이 계속 나갈 수 있다 — 고객이 지금 해야 할 일이 있다.
        //   읽고 [확인] 을 누를 때까지 화면에 남기고, 그 다음에 로그아웃한다.
        if (n.mustAcknowledge) {
          setLoading(false)
          setNotice(n)
          setStep(3)
          return
        }
        toastSuccess(n.message)
        clearAuth('account_deleted')   // 토큰 폐기 → App 이 로그인 화면으로 복귀(사유 — 조각 ᵈʳᵛ-f¹ᵃ)
        onClose()
      } else {
        setLoading(false)
        setError('탈퇴가 확인되지 않았습니다. 잠시 후 다시 시도해주세요.')
      }
    } catch (err) {
      setLoading(false)
      const msg = err instanceof Error ? err.message : String(err)
      setError(
        // ★말은 제품 한 벌을 쓴다(2026-09-20)★ 종전 문장은 고객 탓으로 단정했다.
        msg.includes('Failed to fetch') || msg.includes('NetworkError') || msg.includes('network')
          ? NETWORK_FAIL_TEXT
          // ㋕ᵈ: 그 밖의 실패는 사유만 — 내부 경로·상태코드·JSON 껍데기를 걷어낸다.
          : apiErrorText(err, '탈퇴를 처리하지 못했습니다. 잠시 후 다시 시도해주세요'),
      )
    }
  }

  const inputCls =
    'w-full bg-navy-800 border border-navy-600 rounded-lg px-4 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-red-500 transition-colors'

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      onClick={() => { if (!loading && step !== 3) onClose() }}
    >
      <div
        /* ㋸⁗³ᵐ²ᵍ¹: 오버레이가 fixed+items-center 라 카드가 넘치면 위아래로 같이 밀려 나가고
           스크롤이 아예 없다 — 실측 창730·145% 에서 유죄(①경고 4줄 단계. ②비밀번호 단계는 8조합 0).
           max-h-full 은 오버레이 콘텐츠박스(=뷰포트-p-4) 기준이라 배율과 같이 줄어든다. */
        className="relative w-full max-w-sm max-h-full overflow-y-auto bg-navy-900 border border-navy-700 rounded-2xl p-8 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close */}
        <button
          type="button"
          onClick={() => { if (step !== 3) onClose() }}
          disabled={loading || step === 3}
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
          <div className="w-14 h-14 bg-red-500/15 border border-red-500/30 rounded-2xl flex items-center justify-center mx-auto mb-4">
            <span className="text-red-400 text-xl">⚠️</span>
          </div>
          <h2 className="text-lg font-bold text-bright">회원 탈퇴</h2>
          <p className="text-xs text-slate-400 mt-1">
            {step === 1
              ? '탈퇴 전 아래 내용을 꼭 확인해주세요'
              : step === 2
                ? '본인 확인 후 탈퇴가 진행됩니다'
                : '탈퇴는 처리됐습니다 — 아래 내용을 꼭 확인해주세요'}
          </p>
        </div>

        {step === 3 && notice ? (
          <>
            {/* ── ③ 결과 고지 — 매매 엔진을 못 끊었다. 읽고 누를 때까지 안 사라진다 ── */}
            <div className="text-sm font-bold text-red-300 mb-2">{notice.title}</div>
            <p className="text-xs text-slate-200 bg-red-500/10 border border-red-500/30 rounded-lg px-4 py-3 mb-3 leading-relaxed break-words">
              {notice.message}
            </p>
            <ul className="space-y-1.5 text-[0.6875rem] text-slate-400 mb-4">
              <li>• 계정 삭제 자체는 되돌릴 수 없습니다 — 다시 로그인하실 수 없습니다.</li>
              <li>• 증권사·거래소 앱에서 <b className="text-slate-200">미체결 주문과 보유 포지션을 직접 확인</b>해 주세요.</li>
            </ul>
            {/* ★「고객센터로 알려주세요」라고 말했으면 가는 길도 여기 있어야 한다★
                탈퇴가 끝나면 로그인이 안 돼 앱 안의 문의 게시판을 못 쓴다 — 로그인 없이
                닿는 전화번호를 문구 옆에 둔다. (RemoteSupportModal 과 같은 tel: 방식) */}
            {notice.contact && (
              <div className="mb-4">
                <a
                  href={notice.contact.telHref}
                  className="w-full flex items-center justify-center gap-2 bg-navy-800 hover:bg-navy-700 border border-red-500/40 text-red-200 font-semibold py-2.5 rounded-lg transition-colors text-sm"
                >
                  📞 {notice.contact.label} 전화
                </a>
                <p className="text-[0.625rem] text-slate-500 mt-1.5 leading-relaxed">
                  {notice.contact.note}
                </p>
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                clearAuth('account_deleted')   // 토큰 폐기 → App 이 로그인 화면으로 복귀(사유 — 조각 ᵈʳᵛ-f¹ᵃ)
                onClose()
              }}
              className="w-full bg-red-600 hover:bg-red-700 text-white font-semibold py-2.5 rounded-lg transition-colors text-sm"
            >
              확인했습니다
            </button>
          </>
        ) : step === 1 ? (
          <>
            {/* ── ① 경고 — 영구 삭제 + 법정 보존 고지 ── */}
            <ul className="space-y-2 text-xs text-slate-300 bg-red-500/5 border border-red-500/20 rounded-lg px-4 py-3 mb-4">
              <li>• 계정은 <b className="text-red-400">영구 삭제(복구 불가)</b>되며, 개인정보(이름·이메일·연락처 등)는 즉시 마스킹 처리됩니다.</li>
              <li>• 진행 중인 시스템 트레이딩 전략은 모두 중지·취소되고, 증권사·거래소 연결은 비활성화됩니다.</li>
              <li>• 보유 라이센스·이용권은 소멸되며 복구되지 않습니다.</li>
              <li>• 단, 주문·체결·결제 등 <b className="text-slate-200">거래기록은 전자상거래법 등 법정 보존의무에 따라 일정 기간 보존</b>된 후 파기됩니다.</li>
            </ul>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 bg-navy-800 hover:bg-navy-700 border border-navy-600 text-slate-300 font-semibold py-2.5 rounded-lg transition-colors text-sm"
              >
                취소
              </button>
              <button
                type="button"
                onClick={() => setStep(2)}
                className="flex-1 bg-red-600 hover:bg-red-700 text-white font-semibold py-2.5 rounded-lg transition-colors text-sm"
              >
                이해했으며 계속
              </button>
            </div>
          </>
        ) : (
          /* ── ② 본인 재확인 — 비밀번호 (소셜 가입은 '삭제' 입력 대체) ── */
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">비밀번호 확인</label>
              <div className="relative">
                <input
                  type={showPw ? 'text' : 'password'}
                  autoFocus
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="비밀번호 입력"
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
              <p className="text-[0.625rem] text-slate-500 mt-1.5 leading-relaxed">
                카카오·네이버·구글로 가입한 회원은 비밀번호가 없으므로{' '}
                <b className="text-slate-300">'삭제'</b> 라고 입력해주세요.
              </p>
            </div>

            {error && (
              <p className="text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2 break-words">{error}</p>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => { setStep(1); setError('') }}
                disabled={loading}
                className="flex-1 bg-navy-800 hover:bg-navy-700 border border-navy-600 text-slate-300 font-semibold py-2.5 rounded-lg transition-colors text-sm disabled:opacity-50"
              >
                뒤로
              </button>
              <button
                type="submit"
                disabled={loading}
                className="flex-1 bg-red-600 hover:bg-red-700 disabled:bg-red-800/60 text-white font-semibold py-2.5 rounded-lg transition-colors text-sm flex items-center justify-center gap-2"
              >
                {loading ? (
                  <>
                    <svg className="animate-spin w-4 h-4" viewBox="0 0 24 24" fill="none">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                    </svg>
                    탈퇴 처리 중...
                  </>
                ) : '회원 탈퇴'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}

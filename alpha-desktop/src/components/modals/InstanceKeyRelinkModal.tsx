/**
 * InstanceKeyRelinkModal — **이미 만든 코인 계좌의 거래소 API 키를 다시 넣는** 자리.
 *
 * 왜 있나(2026-09-23 조각 `ᵈʳᵛ-o¹ᵇ³`): PC 에는 이 자리가 **0곳**이었다. 판정·문구는
 * `lib/instanceKeyRelink` 한 벌이고, 「새 키가 실제로 되는가」는 같은 화면
 * [🔗 연결 확인] 이 쓰는 `recheckVerdictFromCryptoBalance` 를 그대로 부른다 —
 * 이 파일이 새 어휘를 짓지 않는다.
 *
 * ★키를 화면에 되띄우지 않는다★ 서버는 암호문만 들고 있고(`api_key_enc`) 평문을
 * 돌려주지 않는다. 그래서 칸은 늘 비어서 열리고, 「지금 무엇이 저장돼 있는지」를
 * 아는 척하지 않는다(§178).
 */
import { useEffect, useState } from 'react'
import { updateInstance, getCryptoBalance, getAuthToken } from '../../api/backend'
import {
  recheckVerdictFromCryptoBalance,
  recheckVerdictFromCryptoBalanceError,
  type ConnectVerdict,
} from '../../lib/connectCheck'
import { relinkInputVerdict, RELINK_SAVED_PENDING_NOTE } from '../../lib/instanceKeyRelink'
import { apiErrorText } from '../../lib/apiErrorText'

interface Props {
  backendId: number
  instanceName: string
  onClose: () => void
  /** 저장·확인이 끝난 뒤 — 목록이 새 값을 다시 읽게 한다. 없으면 아무것도 안 한다. */
  onSaved?: () => void
}

export default function InstanceKeyRelinkModal({ backendId, instanceName, onClose, onSaved }: Props) {
  const [apiKey, setApiKey] = useState('')
  const [apiSecret, setApiSecret] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  /** 저장은 끝났고 확인 중 — 「됐다」도 「안 됐다」도 아닌 사이다. */
  const [pending, setPending] = useState(false)
  const [verdict, setVerdict] = useState<ConnectVerdict | null>(null)

  // ESC 로 닫기 — ★보내는 중에는 닫지 않는다★ (`ChangePasswordModal` 과 같은 가드)
  // 저장 요청이 날아가는 중에 창이 사라지면 고객은 키가 바뀌었는지 모른 채 남는다.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, busy])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const bad = relinkInputVerdict(apiKey, apiSecret)
    if (bad) {
      setError(bad.text)
      return
    }
    if (!getAuthToken()) {
      setError('로그인이 필요합니다.')
      return
    }
    setError('')
    setVerdict(null)
    setBusy(true)
    try {
      await updateInstance(backendId, { api_key: apiKey.trim(), api_secret: apiSecret.trim() })
    } catch (err) {
      // ★못 보낸 것과 거절당한 것을 섞지 않는다★ 여기서 터졌으면 키는 **안 바뀌었다**.
      setBusy(false)
      setError(apiErrorText(err, '새 키를 저장하지 못했습니다 — 저장된 키는 그대로입니다.'))
      return
    }
    // 저장은 됐다 — 되는지는 아직 모른다. 그 사이를 그대로 적는다(§178).
    setPending(true)
    setApiKey('')
    setApiSecret('')
    try {
      setVerdict(recheckVerdictFromCryptoBalance(await getCryptoBalance(backendId)))
    } catch (e) {
      // 통신이 끊긴 것은 키가 틀린 것이 아니다 — 계좌를 탓하지 않는다(§178).
      // ★다만 여기 닿는 것이 «끊긴 회» 만이 아니다★ (`ᵈʳᵛ-h⁴ᵐ¹ᵍ`) `getCryptoBalance`
      //   는 2xx 가 아닌 모든 응답을 던진다 — 서버가 적어 보낸 사유가 있으면 싣는다.
      setVerdict(recheckVerdictFromCryptoBalanceError(e))
    } finally {
      setPending(false)
      setBusy(false)
      onSaved?.()
    }
  }

  const inputCls =
    'w-full bg-navy-800 border border-navy-600 rounded-lg px-4 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-alpha-500 transition-colors font-mono'

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      onClick={() => { if (!busy) onClose() }}
    >
      <div
        className="relative w-full max-w-sm max-h-full overflow-y-auto bg-navy-900 border border-navy-700 rounded-2xl p-8 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-base font-semibold text-slate-100">🔑 API 키 다시 넣기</h2>
        <p className="mt-1 text-xs text-slate-400 break-words">
          '{instanceName}' 계좌에 저장된 거래소 API 키를 새 키로 바꿉니다.
        </p>
        {/* ★무엇이 저장돼 있는지는 말하지 않는다★ 서버가 평문을 안 준다(§178). */}
        <p className="mt-2 text-xxs text-slate-500 leading-relaxed">
          지금 저장된 키는 암호화돼 있어 화면에 다시 띄울 수 없습니다 — 두 칸 모두 새 값으로
          채워 주세요. 계좌·전략·주문 내역은 바뀌지 않습니다.
        </p>

        <form onSubmit={handleSubmit} className="mt-5 space-y-3">
          <input
            className={inputCls}
            type={show ? 'text' : 'password'}
            autoComplete="off"
            placeholder="Access Key"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            disabled={busy}
          />
          <input
            className={inputCls}
            type={show ? 'text' : 'password'}
            autoComplete="off"
            placeholder="Secret Key"
            value={apiSecret}
            onChange={(e) => setApiSecret(e.target.value)}
            disabled={busy}
          />
          <label className="flex items-center gap-2 text-xxs text-slate-400 select-none">
            <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} />
            입력한 키 보기
          </label>

          {error && (
            <p className="text-xs text-loss bg-loss/10 border border-loss/20 rounded-lg px-3 py-2 leading-relaxed break-words">
              {error}
            </p>
          )}
          {pending && (
            <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-lg px-3 py-2 leading-relaxed break-words">
              {RELINK_SAVED_PENDING_NOTE}
            </p>
          )}
          {verdict && (
            <p
              className={[
                'text-xs rounded-lg px-3 py-2 leading-relaxed break-words border',
                verdict.kind === 'verified'
                  ? 'text-profit bg-profit/10 border-profit/20'
                  : verdict.kind === 'unverified'
                    ? 'text-amber-300 bg-amber-500/10 border-amber-500/20'
                    : 'text-loss bg-loss/10 border-loss/20',
              ].join(' ')}
            >
              {verdict.title} {verdict.detail}
            </p>
          )}

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="flex-1 border border-navy-600 text-slate-300 hover:text-slate-100 py-2.5 rounded-lg text-sm disabled:opacity-50"
            >
              닫기
            </button>
            <button
              type="submit"
              disabled={busy}
              className="flex-1 bg-alpha-500 hover:bg-alpha-600 disabled:bg-alpha-700/60 text-white font-semibold py-2.5 rounded-lg text-sm"
            >
              {busy ? '저장 중…' : '저장하고 확인'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

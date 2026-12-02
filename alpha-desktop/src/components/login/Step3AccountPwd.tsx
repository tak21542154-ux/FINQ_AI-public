/**
 * Step3AccountPwd — 계좌비밀번호 입력
 * 키움증권 연결 후 계좌비밀번호 4자리 입력
 * 입력 후 로컬 암호화 저장 (Electron safeStorage — OS 키링/DPAPI)
 */
import { useState, useRef, useEffect } from 'react'
import { fetchBalance, fetchHealth } from '../../api/bridge'
import { accountVerifyFailText } from '../../lib/accountVerifyFailReason'
import {
  accountVerifySkippedNote,
  ACCOUNT_VERIFY_SKIPPED_TITLE,
  ACCOUNT_VERIFY_RETRY_LABEL,
  ACCOUNT_VERIFY_CONTINUE_LABEL,
} from '../../lib/accountVerifySkipped'
import { accountPwdScopeNotes } from '../../lib/accountPwdScope'

interface Props {
  accountNo: string
  onNext: () => void
  onBack: () => void
}

/**
 * ★보안감사 발견 — 가짜 암호화(2026-11-02)★ 이 자리는 주석에 "AES-GCM via Web
 * Crypto API"라 적혀 있었지만 실제로는 소스에 박힌 고정 키(`'AlphaSystem2026!'`)로
 * XOR 난독화만 하고 base64 로 쌌을 뿐이다 — 그 키가 번들에 그대로 있어 역산 가능,
 * 고객이 읽는 안내문(`accountPwdScope.ts` 의 `ACCOUNT_PWD_LOCAL_ONLY_NOTE` — 그 글자는
 * 이 파일에 손으로 다시 적지 않는다, 아래 참고)과 실제 구현이 달랐다. 읽는 코드가
 * 0곳이라(`accountPwdScope.ts` 머리말) 당장 악용 경로는 없었다.
 *
 * 지금은 Electron `safeStorage`(Windows DPAPI 사용자 계정 바인딩 · macOS Keychain,
 * `electron/main.ts` IPC `secure:encrypt`)로 암호화한다 — 키가 코드에 없고 OS 가
 * 사용자 로그인 계정에 묶어 암호화한다.
 *
 * ★가짜로 "암호화했다"고 답하지 않는다(§178)★ OS 키링을 못 쓰는 환경(구버전 main,
 * 비-Electron 실행 등)이면 **저장을 건너뛴다** — 못 쓰는 암호화로 흉내만 내던
 * 종전 방식으로 되돌리지 않는다. 읽는 자리가 0곳이므로 건너뛰어도 기능은 그대로다.
 */
async function encryptPinSecurely(pwd: string): Promise<string | null> {
  const api = window.electronAPI
  if (!api?.secureEncrypt) return null
  try {
    const res = await api.secureEncrypt(pwd)
    return res?.ok && res.data ? res.data : null
  } catch {
    return null
  }
}

export default function Step3AccountPwd({ accountNo, onNext, onBack }: Props) {
  const [digits, setDigits] = useState<string[]>(['', '', '', ''])
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')
  // ★확인을 «못 한» 회(§178, 조각 ᵈʳᵛ-h⁴ᵐ¹ᶜ)★ 검증 실패(`bal.ok === false`)와 다르다.
  //   그쪽은 계좌가 답을 한 것이고, 이쪽은 **묻지도 못한** 것이다. null 이면 종전 화면 그대로.
  const [verifySkipped, setVerifySkipped] = useState<string | null>(null)
  const [bridgeStatus, setBridgeStatus] = useState<'checking' | 'connected' | 'disconnected'>('checking')
  const [bridgeAccount, setBridgeAccount] = useState<string>('')
  const inputRefs = useRef<(HTMLInputElement | null)[]>([])

  // 마운트 시 bridge 연결 + 계좌 확인
  useEffect(() => {
    inputRefs.current[0]?.focus()
    let cancelled = false
    fetchHealth()
      .then((h) => {
        if (cancelled) return
        if (h.connected) {
          setBridgeStatus('connected')
          setBridgeAccount(h.account_no || (h.accounts && h.accounts[0]) || '')
        } else {
          setBridgeStatus('disconnected')
        }
      })
      .catch(() => { if (!cancelled) setBridgeStatus('disconnected') })
    return () => { cancelled = true }
  }, [])

  const handleDigit = (index: number, value: string) => {
    const v = value.replace(/\D/g, '').slice(-1)
    const next = [...digits]
    next[index] = v
    setDigits(next)
    setError('')
    // 번호를 고치면 앞 회의 「확인 못 했다」는 낡은 말이다 — 지운다.
    setVerifySkipped(null)

    if (v && index < 3) {
      inputRefs.current[index + 1]?.focus()
    }
  }

  const handleKeyDown = (index: number, e: React.KeyboardEvent) => {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus()
    }
  }

  const handleConfirm = async () => {
    const pwd = digits.join('')
    if (pwd.length < 4) {
      setError('4자리를 모두 입력해주세요')
      return
    }
    setSaving(true)
    setVerifySkipped(null)
    try {
      const encrypted = await encryptPinSecurely(pwd)
      // 로컬 스토리지에 계좌별 암호화 저장 (실제 계좌번호 우선)
      // 암호화를 못 했으면 저장 자체를 건너뛴다 — 가짜 암호화로 흉내내지 않는다(§178).
      if (encrypted) {
        const realAccountNo = bridgeAccount || accountNo
        const storageKey = `alpha_acct_${realAccountNo}`
        localStorage.setItem(storageKey, JSON.stringify({ enc: encrypted, dt: Date.now() }))
      }

      // bridge 가 연결되어 있으면 잔고 조회로 계좌 검증
      if (bridgeStatus === 'connected') {
        try {
          const bal = await fetchBalance()
          if (!bal?.ok) {
            // ★브리지가 보낸 사유를 버리지 않는다(조각 ᵈʳᵛ-ᵃᶜᵛᶠᵃⁱˡʷʰʸ)★
            //   여태 이 자리는 `{"ok":false,"error":"not connected"}`(= 증권사
            //   로그인 전)에도 「계좌 검증 실패 — 키움 OCX 상태 확인 필요」 한 줄만
            //   띄우고 막았다. 고객은 할 일(브리지 창에서 로그인)을 듣지 못한 채
            //   가입 직후 첫 계좌 연결에서 멈췄고, 멀쩡한 계좌번호·비밀번호를
            //   지우고 다시 쳤다. ★막는 것은 종전 그대로★ — 말만 고친다.
            setError(accountVerifyFailText(bal))
            setSaving(false)
            return
          }
        } catch (e) {
          // ★확인하지 못한 것을 확인한 척하지 않는다(§178, 조각 ᵈʳᵛ-h⁴ᵐ¹ᶜ)★
          //   여태 이 자리는 예외를 통째로 버리고 아래 「저장 완료!」로 그대로 내려갔다.
          //   바로 위 `!bal.ok` 갈래가 「계좌 검증 실패」라고 **이름으로 말하며 막기**
          //   때문에, 넘어간다는 것은 고객에게 「검증을 통과했다」는 뜻이 된다 —
          //   실제로는 물어보지도 못한 회인데.
          //   ★막지는 않는다★ 브리지가 느린 것이 계좌 잘못이라는 근거는 없다.
          //   사유를 적고 [다시 확인]/[확인하지 않고 계속하기] 를 고객이 고른다.
          setVerifySkipped(accountVerifySkippedNote(e))
          setSaving(false)
          return
        }
      }

      setSaved(true)
      await new Promise((r) => setTimeout(r, 600))
      onNext()
    } catch {
      setError('저장 중 오류가 발생했습니다')
    } finally {
      setSaving(false)
    }
  }

  const handleSkip = () => {
    onNext()
  }

  return (
    <div className="bg-navy-900 border border-navy-700 rounded-2xl p-8 shadow-2xl">
      <div className="flex items-center gap-3 mb-6">
        <button onClick={onBack} className="text-slate-400 hover:text-slate-200 transition-colors">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <polyline points="15,18 9,12 15,6" />
          </svg>
        </button>
        <div>
          <h2 className="text-lg font-bold text-bright">계좌비밀번호</h2>
          <p className="text-xs text-slate-400">주문 시 사용할 계좌비밀번호를 입력하세요</p>
        </div>
      </div>

      {/* 계좌번호 표시 */}
      <div className="bg-navy-800 rounded-xl px-4 py-3 mb-6 flex items-center justify-between">
        <div>
          <div className="text-xxs text-slate-500 mb-0.5">
            {bridgeStatus === 'connected' ? '키움 OCX 인증 완료' : '선택된 계좌'}
          </div>
          <div className="text-sm font-mono text-slate-200 tracking-wider">
            {bridgeAccount || accountNo || '미연결'}
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          {bridgeStatus === 'connected' && (
            <>
              <div className="w-2 h-2 rounded-full bg-profit animate-pulse" />
              <span className="text-xxs text-profit">연결됨</span>
            </>
          )}
          {bridgeStatus === 'checking' && (
            <>
              <div className="w-2 h-2 rounded-full bg-warn animate-pulse" />
              <span className="text-xxs text-warn">확인 중</span>
            </>
          )}
          {bridgeStatus === 'disconnected' && (
            <>
              <div className="w-2 h-2 rounded-full bg-loss" />
              <span className="text-xxs text-loss">미연결</span>
            </>
          )}
        </div>
      </div>

      {/* PIN 입력 */}
      <div className="mb-6">
        <label className="text-xs text-slate-400 mb-3 block text-center">
          계좌비밀번호 4자리
        </label>
        <div className="flex gap-3 justify-center">
          {digits.map((d, i) => (
            <input
              key={i}
              ref={(el) => { inputRefs.current[i] = el }}
              type="password"
              inputMode="numeric"
              maxLength={1}
              value={d}
              onChange={(e) => handleDigit(i, e.target.value)}
              onKeyDown={(e) => handleKeyDown(i, e)}
              className={`w-14 h-14 text-center text-2xl font-bold rounded-xl border-2 bg-navy-800 text-slate-100
                transition-all outline-none
                ${d ? 'border-blue-500 bg-blue-600/10' : 'border-navy-600'}
                ${error ? 'border-loss' : ''}
                focus:border-blue-400 focus:bg-blue-600/5`}
            />
          ))}
        </div>
        {error && (
          <p className="text-center text-xxs text-loss mt-2">{error}</p>
        )}
      </div>

      {/* ★확인을 «못 한» 회 — 사유를 적고 고객이 고른다(조각 ᵈʳᵛ-h⁴ᵐ¹ᶜ)★
          검증 «실패»(`error`)와 다른 색·다른 말이다. 그쪽은 계좌가 답을 한 것이고
          이쪽은 묻지도 못한 것이라, 고객이 할 일이 다르다. */}
      {verifySkipped && (
        <div
          role="status"
          className="bg-warn/10 border border-warn/30 rounded-lg px-3 py-2.5 mb-5"
        >
          <div className="text-xxs font-semibold text-warn mb-1">⚠️ {ACCOUNT_VERIFY_SKIPPED_TITLE}</div>
          <p className="text-xxs text-slate-400 leading-relaxed">{verifySkipped}</p>
          <button
            onClick={() => { setVerifySkipped(null); onNext() }}
            className="mt-2 text-xxs text-slate-400 hover:text-slate-200 underline transition-colors"
          >
            {ACCOUNT_VERIFY_CONTINUE_LABEL}
          </button>
        </div>
      )}

      {/* ★보안 안내 — 그리고 이 4자리가 «어디까지» 가는가(조각 ᵈʳᵛ-ᵃᶜᶜᵖʷᵈ)★
          종전에는 첫 줄만 적었다. 그래서 「저장 완료!」를 본 고객은 계좌비밀번호를
          등록했다고 믿고 주문을 냈다가 `-301`(「계좌 비밀번호가 등록돼 있지 않습니다」)
          을 만났다 — 그 4자리는 키움에 닿지 않는다(`lib/accountPwdScope` 머리말의 셈).
          문장은 그 파일 한 벌이고 여기서는 그리기만 한다. */}
      <div
        data-testid="account_pwd_scope"
        className="flex items-start gap-2 bg-blue-600/5 border border-blue-500/20 rounded-lg px-3 py-2.5 mb-5"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0 mt-0.5 text-blue-400">
          <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
          <path d="M7 11V7a5 5 0 0 1 10 0v4" />
        </svg>
        <div>
          {accountPwdScopeNotes().map((note, i) => (
            <p
              key={i}
              className={`text-xxs leading-relaxed ${i === 0 ? 'text-slate-400' : 'text-warn mt-1.5'}`}
            >
              {note}
            </p>
          ))}
        </div>
      </div>

      {/* 버튼 */}
      <button
        onClick={handleConfirm}
        disabled={digits.join('').length < 4 || saving}
        className="w-full bg-alpha-500 hover:bg-alpha-600 disabled:opacity-40 text-white font-semibold py-2.5 rounded-lg transition-colors text-sm mb-2 flex items-center justify-center gap-2"
      >
        {saving ? (
          <>
            <svg className="animate-spin w-4 h-4" viewBox="0 0 24 24" fill="none">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
            </svg>
            저장 중...
          </>
        ) : saved ? (
          <>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <polyline points="20,6 9,17 4,12" />
            </svg>
            저장 완료!
          </>
        ) : (
          // 확인을 못 한 회에는 같은 버튼이 «다시 묻는» 손잡이다 — 이름을 그렇게 적는다.
          verifySkipped ? ACCOUNT_VERIFY_RETRY_LABEL : '확인 및 시작'
        )}
      </button>

      <button
        onClick={handleSkip}
        className="w-full text-xs text-slate-500 hover:text-slate-300 py-1 transition-colors"
      >
        나중에 입력하기
      </button>
    </div>
  )
}

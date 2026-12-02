/**
 * MyPageModal — 마이페이지 (#27)
 *
 * 흩어져 있던 비밀번호 변경·회원탈퇴·텔레그램·리포트를 한 곳으로 통합한다.
 *  - 내 정보(아이디는 변경 불가, 이메일만 변경 가능)
 *  - 비밀번호 변경 / 텔레그램 알림 / 일일 리포트 발송 (기존 모달·기능 재사용)
 *  - 회원탈퇴는 눈에 덜 띄게 맨 아래 작은 링크로 배치(대놓고 노출 금지)
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  fetchMyInfo, changeMyEmail, triggerDailyReport,
  type MyInfo,
} from '../../api/backend'
import { myPageInfoView, savedEmailText, type MyPageLoadStatus } from '../../lib/myPageInfoState'
import { emailChangeFieldNotice } from '../../lib/emailRule'
import { apiErrorText } from '../../lib/apiErrorText'
import { toastSuccess, toastError, toastInfo } from '../Toast'
import ChangePasswordModal from './ChangePasswordModal'
import DeleteAccountModal from './DeleteAccountModal'
import CryptoExchangeModal from './CryptoExchangeModal'
import TelegramModal from './TelegramModal'

export default function MyPageModal({ onClose }: { onClose: () => void }) {
  const [info, setInfo] = useState<MyInfo | null>(null)
  // ★로딩·실패·성공이 종전에는 화면에서 같은 모습이었다★ null 하나로 셋을 겸하면
  // 「값이 없다」와 「못 물어봤다」를 다시 가를 수 없다(§178).
  const [status, setStatus] = useState<MyPageLoadStatus>('loading')
  const [email, setEmail] = useState('')
  const [savingEmail, setSavingEmail] = useState(false)
  const [reporting, setReporting] = useState(false)

  const [showPw, setShowPw] = useState(false)
  const [showTelegram, setShowTelegram] = useState(false)
  const [showDelete, setShowDelete] = useState(false)
  const [showExchange, setShowExchange] = useState(false)

  // 언마운트 뒤 setState 를 막는 것은 종전 `alive` 플래그 그대로다.
  // [다시 시도] 가 같은 경로를 다시 타야 하므로 effect 밖으로 꺼냈다.
  const alive = useRef(true)
  useEffect(() => () => { alive.current = false }, [])

  const load = useCallback(async (): Promise<void> => {
    setStatus('loading')
    const r = await fetchMyInfo()
    if (!alive.current) return
    if (r.status === 'ok') {
      setInfo(r.info)
      setEmail(r.info.email || '')
    } else {
      setInfo(null)
      setEmail('')
    }
    setStatus(r.status)
  }, [])

  useEffect(() => { void load() }, [load])

  // ★누르기 전에 말한다 (2026-10-03 · 조각 ᵈʳᵛ-ᵉᵐᶜʰᵐʸᵖᵃᵍᵉ)★ 서버는 이 주소를
  //   `lead_spam_guard` 한 벌로 막는데(`auth.py:659`), 화면의 앞문은 「빈칸인가 ·
  //   종전과 같은가」 둘뿐이라 고객은 ★서버에 다녀와서야★ 거절을 들었다.
  //   판정·문장은 그 한 벌을 옮긴 `emailRule` 이 낸다 — 새 어휘 0글자다.
  const emailNotice = emailChangeFieldNotice(email)

  const saveEmail = async () => {
    const e = email.trim()
    if (!e || e === info?.email) { toastInfo('변경할 이메일을 입력하세요'); return }
    // ★단추가 잠겨 있어도 한 번 더 본다★ 잠금이 풀리는 길이 늘어도(엔터·자동완성)
    //   서버가 거절할 값이 조용히 나가지 않는다. 글자는 칸 아래 줄과 ★같은 하나★ 다.
    if (emailNotice) { toastError(emailNotice); return }
    setSavingEmail(true)
    try {
      const r = await changeMyEmail(e)
      // ★서버가 저장한 값을 그대로 되받아 화면에 싣는다★ 백엔드는 주소를 소문자로
      // 정규화해 저장한다 — 친 글자를 그대로 두면 창을 다시 열 때 값이 달라진다.
      const saved = savedEmailText(r?.email, e)
      toastSuccess('이메일이 변경되었습니다')
      setInfo((p) => (p ? { ...p, email: saved, email_verified: false } : p))
      setEmail(saved)
    } catch (err) {
      // ㋕ᵈ: 무엇이 실패했는지 말하고 사유만 싣는다.
      toastError(`이메일 변경 실패: ${apiErrorText(err, '잠시 후 다시 시도해주세요')}`)
    } finally {
      setSavingEmail(false)
    }
  }

  const sendReport = async () => {
    setReporting(true)
    toastInfo('일일 리포트 생성 중...')
    try {
      const r = await triggerDailyReport()
      if (r.ok) toastSuccess('일일 리포트 텔레그램 발송 완료')
      else toastError(r.error || '리포트 발송 실패 (텔레그램 연동 확인)')
    } finally {
      setReporting(false)
    }
  }

  // ★글자는 `myPageInfoView` 가 정한다★ 못 읽은 값은 `-`(비어 있음) 가 아니라
  // `—`(모름) 이고, 그 판정은 순수 함수 + 테스트로 못 박혀 있다.
  const view = myPageInfoView({
    status,
    username: info?.username,
    fullName: info?.full_name,
    email: info?.email,
  })

  const Row = ({ label, value }: { label: string; value: string }) => (
    <div className="flex items-center justify-between gap-2 py-1.5 border-b border-navy-800">
      <span className="text-xxs text-slate-500 shrink-0">{label}</span>
      {/* ★값칸은 ~380px(상자 460 − 보더 2 − p-5 40 − 라벨·gap) 인데 값의 길이를 코드가
          막지 않는다★ `username`·`full_name` 은 DB 상한(50·100자)뿐이고 폼·스키마에
          길이 검증이 없다(`schemas.py:7`). SSO 로 들어오는 이름은 홈페이지가 준 값
          그대로다(`gnuboard_sso.py:109`). `title` 은 레이아웃에 영향이 없다. */}
      <span className="text-xs text-slate-200 min-w-0 truncate" title={value}>{value}</span>
    </div>
  )

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 backdrop-blur-sm" onClick={onClose}>
      {/* ★상자만 px 로 굳으면 글씨를 키울수록 안이 좁아진다★ 460px 고정일 때 이메일 입력칸
          안쪽이 100% 332px → 145% 259.2px 으로 되레 줄어, 등록된 주소가 107px 잘렸다
          (내 정보를 못 읽었을 때의 안내 플레이스홀더는 160.9px). 28.75rem = 460/16 이라
          100% 는 전과 완전히 동일하고 배율만 함께 따라간다. */}
      <div
        className="bg-navy-900 border border-alpha-500/40 rounded-2xl w-[28.75rem] max-w-[94vw] max-h-[90vh] flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-navy-700 shrink-0">
          <h2 className="text-base font-bold text-bright">👤 마이페이지</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-bright hover:bg-navy-700 w-8 h-8 flex items-center justify-center rounded-lg transition-colors">✕</button>
        </div>

        <div className="flex-1 overflow-auto p-5 space-y-5">
          {/* 내 정보 */}
          <section>
            <div className="text-xxs text-slate-500 mb-1.5 font-semibold uppercase tracking-wider">내 정보</div>
            <Row label="아이디" value={view.usernameText} />
            <Row label="이름" value={view.fullNameText} />
            {view.note ? (
              <div className="mt-1.5 rounded-lg border border-navy-600 bg-navy-950 px-3 py-2">
                <div className="text-[0.625rem] text-slate-400 leading-relaxed">{view.note}</div>
                {view.showRetry && (
                  <button
                    onClick={() => { void load() }}
                    className="mt-1.5 px-2 py-1 rounded-md bg-navy-800 hover:bg-navy-700 border border-navy-600 text-[0.625rem] text-slate-200 transition-colors"
                  >다시 시도</button>
                )}
              </div>
            ) : (
              <div className="text-[0.625rem] text-slate-600 mt-1">아이디는 변경할 수 없습니다. 이메일만 아래에서 변경 가능합니다.</div>
            )}
          </section>

          {/* 이메일 변경 */}
          <section>
            <div className="text-xxs text-slate-500 mb-1.5 font-semibold uppercase tracking-wider">이메일 변경</div>
            <div className="flex items-center gap-2">
              {/* ★지금 걸린 주소를 못 보는 채로 바꾸게 두지 않는다★ 내 정보를 못 읽으면
                  이 칸은 빈칸이 되는데, 고객은 그걸 '등록된 이메일이 없다' 로 읽고
                  그 위에 새 주소를 쳐 넣는다. 중복 가드(`e === info?.email`)도 무력화된다. */}
              <input
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                type="email"
                disabled={!view.emailEditable}
                placeholder={view.emailEditable ? 'new@email.com' : '내 정보를 불러온 뒤 변경할 수 있습니다'}
                className="flex-1 min-w-0 bg-navy-950 border border-navy-600 rounded-lg px-3 py-2 text-sm text-slate-200 placeholder-slate-600 focus:outline-none focus:border-alpha-500 disabled:opacity-50 disabled:cursor-not-allowed"
              />
              <button
                onClick={saveEmail}
                disabled={savingEmail || !view.emailEditable || emailNotice !== null}
                className="shrink-0 px-3 py-2 rounded-lg bg-alpha-500 hover:bg-alpha-600 text-white text-xs font-bold transition-colors disabled:opacity-50"
              >
                {savingEmail ? '변경 중...' : '변경'}
              </button>
            </div>
            {/* ★잠긴 단추와 적힌 이유는 항상 짝이다★ 값이 없거나 멀쩡한 회는 0픽셀이다 —
                창을 연 순간부터 경고가 서 있으면 아직 아무것도 안 한 고객을 틀렸다고
                말하는 것이 된다. 색은 이 창이 ★이미 쓰는★ `text-warn`. */}
            {emailNotice && (
              <div className="mt-1.5 text-[0.625rem] text-warn leading-relaxed">{emailNotice}</div>
            )}
          </section>

          {/* 설정·기능 */}
          <section className="space-y-2">
            <div className="text-xxs text-slate-500 mb-1 font-semibold uppercase tracking-wider">설정 · 기능</div>
            <button onClick={() => setShowPw(true)} className="w-full flex items-center gap-2 px-3 py-2.5 rounded-lg bg-navy-800 hover:bg-navy-700 border border-navy-600 text-sm text-slate-200 transition-colors">🔒 비밀번호 변경</button>
            <button onClick={() => setShowTelegram(true)} className="w-full flex items-center gap-2 px-3 py-2.5 rounded-lg bg-navy-800 hover:bg-navy-700 border border-navy-600 text-sm text-slate-200 transition-colors">✈ 텔레그램 알림 설정</button>
            {/* ★서버가 이미 여기로 보내고 있었다★ 코인 잔고를 못 읽을 때 백엔드가 내는 사유가
                "PC 프로그램의 거래소 연결에서 API 키를 등록하면 표시됩니다"
                (`alpha-backend/app/api/routes/crypto.py:547`)인데, 그 화면을 여는 자리가
                PC 어디에도 없었다 — `CryptoExchangeModal` 은 아무도 import 하지 않는 고아였다. */}
            <button onClick={() => setShowExchange(true)} className="w-full flex items-center gap-2 px-3 py-2.5 rounded-lg bg-navy-800 hover:bg-navy-700 border border-navy-600 text-sm text-slate-200 transition-colors">🔗 코인 거래소 연결</button>
            <button onClick={sendReport} disabled={reporting} className="w-full flex items-center gap-2 px-3 py-2.5 rounded-lg bg-navy-800 hover:bg-navy-700 border border-navy-600 text-sm text-slate-200 transition-colors disabled:opacity-50">📊 일일 리포트 지금 발송</button>
          </section>

          {/* 회원탈퇴 — 눈에 덜 띄게 맨 아래 작은 링크 */}
          <div className="pt-2 text-center">
            <button onClick={() => setShowDelete(true)} className="text-[0.625rem] text-slate-600 hover:text-red-400/80 underline transition-colors">회원 탈퇴</button>
          </div>
        </div>
      </div>

      {showPw && <ChangePasswordModal onClose={() => setShowPw(false)} />}
      {showTelegram && <TelegramModal onClose={() => setShowTelegram(false)} />}
      {showDelete && <DeleteAccountModal onClose={() => setShowDelete(false)} />}
      {showExchange && <CryptoExchangeModal onClose={() => setShowExchange(false)} />}
    </div>
  )
}

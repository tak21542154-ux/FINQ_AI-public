// 라이센스 수기 연장 모달 (2026-09-06)
//
// 운영이 광고하는 결제 방식은 「수기 처리 모드」다 — 고객이 계좌이체로 입금하면
// 어드민이 손으로 라이센스를 연장한다(`GET /api/payment/prices` 의 note).
// 그런데 그 마지막 칸을 누를 화면이 어디에도 없었다: `POST /api/payment/manual-extend`
// 를 부르는 프론트가 0곳이었고, 「라이센스 관리」 화면은 읽기 전용 목록이었다.
// 입금을 확인해도 curl 이나 가계부봇(payment-bot) 을 쓸 줄 알아야 연장이 됐다.
//
// ★이 화면이 반드시 지켜야 할 것★ 백엔드는 연장에 실패해도 **HTTP 200** 을 준다.
// 실패는 본문의 `ok:false` 에 들어 있다(`status`: no_db / user_not_found /
// unknown_grade / invalid_days). 예외가 안 났다는 이유로 성공이라 말하면
// 예전에 고객을 앱 밖에 방치했던 그 가짜 성공(§178)을 화면에서 되풀이하게 된다.
// 그래서 `res.ok` 를 직접 보고, 실패면 백엔드가 준 사유를 그대로 띄운다.

import { useEffect, useState } from 'react'
import { useManualExtend, type ManualExtendResult, type MemberDetail } from '../hooks/useMembers'

// 등급 → 백엔드 GRADE_TO_LICENSE_TYPE / LICENSE_PRICES 와 같은 어휘.
// ★값을 여기서 바꾸지 마라★ 과금 기준은 백엔드가 갖는다. 여기는 표시용이다.
const GRADES = [
  { grade: 'gold', label: '골드', plan: 'starter', price: 5_000_000 },
  { grade: 'platinum', label: '플래티넘', plan: 'pro', price: 8_000_000 },
  { grade: 'diamond', label: '다이아', plan: 'vip', price: 11_000_000 },
] as const

// 회원 목록이 들고 있는 것은 플랜명(starter/pro/vip)이고, 연장 API 가 받는 것은
// 등급명(gold/platinum/diamond)이다. 지금 쓰던 플랜을 기본 선택으로 올려 준다.
function gradeFromPlan(licenseType?: string | null): string {
  const lower = (licenseType || '').toLowerCase()
  const byPlan = GRADES.find((g) => lower.includes(g.plan))
  if (byPlan) return byPlan.grade
  const byGrade = GRADES.find((g) => lower.includes(g.grade))
  return byGrade ? byGrade.grade : 'gold'
}

interface Props {
  member: MemberDetail | null
  onClose: () => void
}

export default function LicenseExtendModal({ member, onClose }: Props) {
  const [grade, setGrade] = useState('gold')
  const [days, setDays] = useState('30')
  const [memo, setMemo] = useState('')
  const [result, setResult] = useState<ManualExtendResult | null>(null)
  const [error, setError] = useState<string | null>(null)

  const extend = useManualExtend()

  useEffect(() => {
    if (!member) return
    setGrade(gradeFromPlan(member.license_type))
    setDays('30')
    setMemo('')
    setResult(null)
    setError(null)
  }, [member])

  if (!member) return null

  const dayNum = Number(days)
  const daysValid = Number.isInteger(dayNum) && dayNum > 0
  const picked = GRADES.find((g) => g.grade === grade)
  const done = result?.ok === true

  const submit = async () => {
    setResult(null)
    setError(null)
    try {
      const res = await extend.mutateAsync({
        customer_id: member.username,
        grade,
        days: dayNum,
        memo: memo.trim(),
      })
      // ★200 이라고 성공이 아니다★ 본문의 ok 를 봐야 한다.
      setResult(res)
    } catch (e: any) {
      setError(e?.message || '요청이 서버에 닿지 못했습니다.')
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
      <div
        className="w-full max-w-md rounded-xl bg-navy-800 border border-navy-700 shadow-card overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-navy-700 flex items-center justify-between">
          <div>
            <div className="text-sm font-bold text-white">🔑 라이센스 수기 연장</div>
            <div className="text-xxs text-slate-500 mt-0.5">계좌이체 입금을 확인한 뒤 누르세요</div>
          </div>
          <button onClick={onClose} className="text-slate-500 hover:text-white text-lg leading-none">✕</button>
        </div>

        <div className="p-5 flex flex-col gap-4">
          {/* 대상 회원 — 누구를 연장하는지 착각하지 않도록 그대로 보여 준다 */}
          <div className="rounded-lg bg-navy-850 border border-navy-700 px-4 py-3">
            <div className="text-xxs text-slate-500 font-bold uppercase tracking-wider mb-1">대상 회원</div>
            <div className="text-sm font-medium text-slate-200">{member.username}</div>
            <div className="text-xxs text-slate-500">{member.email}</div>
            <div className="text-xxs text-slate-400 mt-2 tabular-nums">
              현재 {member.license_type || '라이센스 없음'} ·{' '}
              {member.license_status === 'active' ? '활성' : member.license_status || '만료'} · 만료일{' '}
              {member.license_end_date ? member.license_end_date.slice(0, 10) : '—'}
            </div>
          </div>

          {done ? (
            <div className="rounded-lg bg-profit/10 border border-profit/40 px-4 py-3 text-xs text-slate-200 flex flex-col gap-1">
              <div className="font-bold text-profit">✅ 라이센스를 연장했습니다</div>
              <div className="tabular-nums">
                {result?.username || member.username} · {result?.license_type || '—'} · {result?.extend_days ?? dayNum}일
              </div>
              <div className="tabular-nums">
                만료일 {result?.prev_end_date ? `${result.prev_end_date} → ` : ''}
                <span className="font-bold text-white">{result?.extended_until || 'N/A'}</span>
              </div>
              {result?.license_key && (
                <div className="text-xxs text-slate-500 font-mono break-all">키 {result.license_key}</div>
              )}
            </div>
          ) : (
            <>
              {/* 등급 */}
              <div>
                <div className="text-xxs text-slate-500 font-bold uppercase tracking-wider mb-2">입금 등급</div>
                <div className="grid grid-cols-3 gap-2">
                  {GRADES.map((g) => (
                    <button
                      key={g.grade}
                      onClick={() => setGrade(g.grade)}
                      className={`px-2 py-2 rounded-lg text-xxs font-bold border transition-all ${
                        grade === g.grade
                          ? 'bg-gradient-to-r from-alpha-red to-red-700 text-white border-transparent shadow-glow-red'
                          : 'bg-navy-850 border-navy-700 text-slate-400 hover:text-white hover:border-navy-600'
                      }`}
                    >
                      <div>{g.label}</div>
                      <div className="font-normal opacity-80 tabular-nums">{(g.price / 10_000).toLocaleString()}만원</div>
                    </button>
                  ))}
                </div>
                {picked && (
                  <div className="text-xxs text-slate-500 mt-2">
                    {picked.label}({picked.grade}) 는 <span className="text-slate-300 font-bold">{picked.plan}</span> 플랜으로
                    들어갑니다 — 목록의 「등급」 칸에 그 이름이 뜹니다.
                  </div>
                )}
              </div>

              {/* 일수 */}
              <div>
                <div className="text-xxs text-slate-500 font-bold uppercase tracking-wider mb-2">연장 일수</div>
                <input
                  type="number"
                  min={1}
                  value={days}
                  onChange={(e) => setDays(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-navy-850 border border-navy-700 text-sm text-slate-200 tabular-nums focus:outline-none focus:border-alpha-red"
                />
                {!daysValid && <div className="text-xxs text-loss mt-1">1 이상의 일수를 넣어 주세요.</div>}
              </div>

              {/* 메모 */}
              <div>
                <div className="text-xxs text-slate-500 font-bold uppercase tracking-wider mb-2">메모 (텔레그램에 같이 갑니다)</div>
                <input
                  value={memo}
                  onChange={(e) => setMemo(e.target.value)}
                  placeholder="예: 9/6 국민 500만원 입금 확인"
                  className="w-full px-3 py-2 rounded-lg bg-navy-850 border border-navy-700 text-sm text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-alpha-red"
                />
              </div>

              {/* 실패 — 백엔드가 준 사유를 그대로 낸다 */}
              {result && result.ok === false && (
                <div className="rounded-lg bg-loss/10 border border-loss/40 px-4 py-3 text-xs text-slate-200">
                  <div className="font-bold text-loss">⚠️ 연장되지 않았습니다</div>
                  <div className="mt-1">{result.message || result.status || '사유를 알 수 없습니다.'}</div>
                  <div className="text-xxs text-slate-500 mt-1">고객 라이센스는 그대로입니다 — 다시 확인 후 시도해 주세요.</div>
                </div>
              )}
              {error && (
                <div className="rounded-lg bg-loss/10 border border-loss/40 px-4 py-3 text-xs text-slate-200">
                  <div className="font-bold text-loss">⚠️ 요청 실패</div>
                  <div className="mt-1">{error}</div>
                </div>
              )}
            </>
          )}
        </div>

        <div className="px-5 py-4 border-t border-navy-700 flex justify-end gap-2">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-xs font-bold bg-navy-850 border border-navy-700 text-slate-400 hover:text-white hover:border-navy-600 transition-all"
          >
            {done ? '닫기' : '취소'}
          </button>
          {!done && (
            <button
              onClick={submit}
              disabled={extend.isPending || !daysValid}
              className="px-4 py-2 rounded-lg text-xs font-bold bg-gradient-to-r from-alpha-red to-red-700 text-white shadow-glow-red disabled:opacity-40 disabled:shadow-none transition-all"
            >
              {extend.isPending ? '연장 중…' : `${dayNum || 0}일 연장`}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

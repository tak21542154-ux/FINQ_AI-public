// 플랫폼 전역 킬스위치 (2026-10-18)
//
// 사고(거래소 API 오류 · 전략 버그로 주문이 잘못 나가는 상황) 시 어드민이
// 전체(또는 자산군별) 신규 주문을 즉시 멈출 화면. 백엔드 판정은 한 곳
// (`app/services/platform_halt.py`)이고, 이 화면은 그 상태를 읽고 토글만 한다 —
// 여기서 새 판정을 짓지 않는다.
//
// API: GET /api/admin/platform/status, POST /api/admin/platform/halt
// (`alpha-backend/app/api/routes/admin.py`)
//
// ★민감한 기능이다★ 실수로 누르면 전체 고객의 주문이 멈춘다 — 토글 하나도
// 확인 다이얼로그 없이 바로 적용하지 않는다(둘 다 거쳐야 한다: ①스위치/버튼
// ②확인 모달의 「확인」 클릭).

import { useMemo, useState } from 'react'
import {
  ASSET_CLASS_OPTIONS,
  usePlatformStatus,
  useSetPlatformHalt,
} from '../hooks/usePlatformHalt'
import { LoadingSpinner } from '../components/QueryWrapper'

type PendingAction =
  | { kind: 'halt-all'; reason: string }
  | { kind: 'halt-partial'; classes: string[]; reason: string }
  | { kind: 'release' }

export default function PlatformHalt() {
  const status = usePlatformStatus()
  const setHalt = useSetPlatformHalt()

  const [reason, setReason] = useState('')
  const [selectedClasses, setSelectedClasses] = useState<string[]>([])
  const [pending, setPending] = useState<PendingAction | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const s = status.data
  const isHalted = !!s?.trading_halted
  const haltedClasses = s?.halted_asset_classes ?? []
  const isFullHalt = isHalted && haltedClasses.length === 0

  const haltedLabels = useMemo(
    () =>
      haltedClasses.map(
        (c) => ASSET_CLASS_OPTIONS.find((o) => o.value === c)?.label ?? c
      ),
    [haltedClasses]
  )

  const toggleClass = (v: string) => {
    setSelectedClasses((prev) =>
      prev.includes(v) ? prev.filter((x) => x !== v) : [...prev, v]
    )
  }

  const runAction = async (action: PendingAction) => {
    setActionError(null)
    try {
      if (action.kind === 'halt-all') {
        await setHalt.mutateAsync({ halted: true, asset_classes: null, reason: action.reason })
      } else if (action.kind === 'halt-partial') {
        await setHalt.mutateAsync({
          halted: true,
          asset_classes: action.classes,
          reason: action.reason,
        })
      } else {
        await setHalt.mutateAsync({ halted: false })
      }
      setPending(null)
    } catch (e: any) {
      setActionError(e?.message ?? '요청이 서버에 닿지 못했습니다.')
    }
  }

  return (
    <div className="max-w-3xl">
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-2xl font-bold">🛑 플랫폼 긴급 정지 (킬스위치)</h2>
      </div>

      <p className="text-xs text-gray-500 mb-4">
        거래소 API 오류 · 전략 버그로 주문이 잘못 나가는 사고가 났을 때, 전체(또는 자산군별)
        신규 주문을 즉시 멈춥니다. 이미 접수된 주문·보유 중인 포지션에는 영향이 없습니다 —
        <b>신규 주문 진입만</b> 막습니다.
      </p>

      {status.isError && (
        <div className="mb-4 px-4 py-3 rounded-lg text-sm bg-red-500/10 border border-red-500/40 text-red-300">
          ⚠️ 현재 정지 상태를 불러오지 못했습니다 ({status.error?.message || '서버 응답 없음'}) —
          실제로 정지되어 있는지 알 수 없습니다. 상태를 확인하기 전에는 토글하지 마세요.
        </div>
      )}

      {status.isLoading ? (
        <LoadingSpinner />
      ) : (
        <>
          {/* 현재 상태 */}
          <div
            className={`rounded-xl p-4 mb-5 border ${
              isHalted
                ? 'bg-alpha-red/10 border-alpha-red/50'
                : 'bg-alpha-surface border-alpha-border'
            }`}
          >
            <div className="flex items-center justify-between">
              <div>
                <div className={`text-lg font-bold ${isHalted ? 'text-alpha-red' : 'text-alpha-green'}`}>
                  {isHalted
                    ? isFullHalt
                      ? '🛑 전체 정지 중'
                      : `🛑 부분 정지 중 — ${haltedLabels.join(', ')}`
                    : '✅ 정상 운영 중'}
                </div>
                {isHalted && (
                  <div className="text-xs text-gray-400 mt-1 space-y-0.5">
                    {s?.halted_reason && <div>사유: {s.halted_reason}</div>}
                    <div>
                      {s?.halted_by && `${s.halted_by} · `}
                      {s?.halted_at ? new Date(s.halted_at).toLocaleString() : ''}
                    </div>
                  </div>
                )}
              </div>
              {isHalted && (
                <button
                  onClick={() => setPending({ kind: 'release' })}
                  disabled={setHalt.isPending}
                  className="px-3 py-1.5 rounded text-xs font-bold bg-alpha-green text-white disabled:opacity-50"
                >
                  정지 해제
                </button>
              )}
            </div>
          </div>

          {actionError && (
            <div className="mb-4 px-4 py-3 rounded-lg text-sm bg-red-500/10 border border-red-500/40 text-red-300">
              ⚠️ 요청 실패: {actionError}
            </div>
          )}

          {/* 사유 입력 (공통) */}
          <div className="mb-4">
            <label className="text-xs text-gray-400 block mb-1">
              정지 사유 (선택 — 기록되고, 막힌 주문 화면에 고객/운영자에게 그대로 보여집니다)
            </label>
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="예: 키움 API 장애로 임시 정지"
              className="w-full px-3 py-2 rounded bg-alpha-surface border border-alpha-border text-sm text-gray-200 placeholder:text-gray-600"
            />
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {/* 전체 긴급정지 */}
            <div className="bg-alpha-surface border border-alpha-border rounded-xl p-4">
              <div className="text-sm font-bold mb-1">전체 긴급정지</div>
              <div className="text-xs text-gray-500 mb-3">모든 자산군의 신규 주문을 막습니다.</div>
              <button
                onClick={() => setPending({ kind: 'halt-all', reason })}
                disabled={setHalt.isPending || isFullHalt}
                className="w-full px-3 py-2 rounded text-sm font-bold bg-alpha-red text-white disabled:opacity-40"
              >
                {isFullHalt ? '전체 정지 중' : '🛑 전체 정지'}
              </button>
            </div>

            {/* 자산군별 부분 정지 */}
            <div className="bg-alpha-surface border border-alpha-border rounded-xl p-4">
              <div className="text-sm font-bold mb-1">자산군별 부분 정지</div>
              <div className="text-xs text-gray-500 mb-3">선택한 자산군만 신규 주문을 막습니다.</div>
              <div className="grid grid-cols-2 gap-1.5 mb-3">
                {ASSET_CLASS_OPTIONS.map((o) => {
                  const currentlyHalted = haltedClasses.includes(o.value)
                  return (
                    <label
                      key={o.value}
                      className={`flex items-center gap-1.5 text-xs px-2 py-1 rounded border cursor-pointer ${
                        currentlyHalted
                          ? 'border-alpha-red/50 bg-alpha-red/10 text-alpha-red'
                          : 'border-alpha-border text-gray-300'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={selectedClasses.includes(o.value)}
                        onChange={() => toggleClass(o.value)}
                      />
                      {o.label}
                      {currentlyHalted && <span className="ml-auto text-[10px]">정지중</span>}
                    </label>
                  )
                })}
              </div>
              <button
                onClick={() => setPending({ kind: 'halt-partial', classes: selectedClasses, reason })}
                disabled={setHalt.isPending || selectedClasses.length === 0}
                className="w-full px-3 py-2 rounded text-sm font-bold bg-amber-600 text-white disabled:opacity-40"
              >
                선택 자산군 정지 ({selectedClasses.length})
              </button>
            </div>
          </div>
        </>
      )}

      {pending && (
        <ConfirmModal
          pending={pending}
          busy={setHalt.isPending}
          onCancel={() => setPending(null)}
          onConfirm={() => runAction(pending)}
        />
      )}
    </div>
  )
}

function ConfirmModal({
  pending,
  busy,
  onCancel,
  onConfirm,
}: {
  pending: PendingAction
  busy: boolean
  onCancel: () => void
  onConfirm: () => void
}) {
  const { title, message, confirmLabel, danger } = describe(pending)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={onCancel}>
      <div
        className="w-full max-w-md rounded-xl bg-navy-800 border border-navy-700 shadow-card overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-navy-700">
          <div className="text-sm font-bold text-white">{title}</div>
        </div>
        <div className="p-5 text-sm text-slate-300 whitespace-pre-line">{message}</div>
        <div className="px-5 py-4 border-t border-navy-700 flex justify-end gap-2">
          <button
            onClick={onCancel}
            disabled={busy}
            className="px-4 py-2 rounded-lg text-xs font-bold bg-navy-850 border border-navy-700 text-slate-400 hover:text-white hover:border-navy-600 transition-all disabled:opacity-50"
          >
            취소
          </button>
          <button
            onClick={onConfirm}
            disabled={busy}
            className={`px-4 py-2 rounded-lg text-xs font-bold text-white transition-all disabled:opacity-40 ${
              danger ? 'bg-alpha-red' : 'bg-alpha-green'
            }`}
          >
            {busy ? '처리 중…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}

function describe(p: PendingAction): {
  title: string
  message: string
  confirmLabel: string
  danger: boolean
} {
  if (p.kind === 'halt-all') {
    return {
      title: '⚠️ 전체 긴급정지',
      message:
        '정말 전체 자산군의 신규 주문을 멈추시겠습니까?\n\n' +
        '모든 고객의 신규 주문 진입(예약매매·시스템트레이딩·수동 주문 포함)이 즉시 막힙니다.' +
        (p.reason ? `\n\n사유: ${p.reason}` : '\n\n사유를 입력하지 않았습니다.'),
      confirmLabel: '전체 정지 적용',
      danger: true,
    }
  }
  if (p.kind === 'halt-partial') {
    const labels = p.classes
      .map((c) => ASSET_CLASS_OPTIONS.find((o) => o.value === c)?.label ?? c)
      .join(', ')
    return {
      title: '⚠️ 자산군 부분 정지',
      message:
        `선택한 자산군(${labels})의 신규 주문을 멈추시겠습니까?\n\n` +
        '해당 자산군 고객들의 신규 주문 진입만 막힙니다. 다른 자산군은 그대로 동작합니다.' +
        (p.reason ? `\n\n사유: ${p.reason}` : '\n\n사유를 입력하지 않았습니다.'),
      confirmLabel: '부분 정지 적용',
      danger: true,
    }
  }
  return {
    title: '정지 해제',
    message: '긴급 정지를 해제하고 정상 운영으로 돌리시겠습니까?\n신규 주문이 다시 접수됩니다.',
    confirmLabel: '해제',
    danger: false,
  }
}

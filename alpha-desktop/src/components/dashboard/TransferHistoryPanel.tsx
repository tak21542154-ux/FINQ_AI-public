// 입출금 내역 패널 — 잔고 대시보드용 (2026-07-11)
//
// 회장님 요구: 잔고 대시보드에서 모든 인스턴스의 입금/출금 내역을 한눈에 파악.
//
// - GET /api/transfers (READ-ONLY) 로 전체 인스턴스의 거래소별 입출금 내역 통합 표시
// - 타입 배지: 입금=초록(profit) / 출금=빨강(loss)
// - 지원 어댑터: 코인원/업비트. 미지원 인스턴스(KIS 모의·빗썸 구API 등)는
//   supported=false 사유를 하단에 정직하게 표기 — 가짜 데이터 표시 금지(§178)
// - 자동 새로고침 없음. 수동 새로고침 버튼 1개.

import { useCallback, useEffect, useState } from 'react'
import {
  fetchTransferHistory,
  getAuthToken,
  type TransferHistoryResp,
  type TransferItem,
} from '../../api/backend'
import { apiErrorText } from '../../lib/apiErrorText'
import { KR_EXCHANGE_LABEL as EXCHANGE_LABEL } from '../../api/coinmarket'
import {
  TRANSFER_DAYS_CHOICES,
  TRANSFER_DAYS_DEFAULT,
  TRANSFER_LIMIT_DEFAULT,
  clampTransferDays,
  transferEmptyView,
  transferMoreView,
  transferPeriodNote,
  transferTruncationView,
} from '../../lib/transferHistoryState'

// 거래소 원문 상태 → 한글 축약 (모르는 값은 원문 그대로 — 가짜 해석 금지)
const STATUS_LABEL: Record<string, string> = {
  // coinone (KRW/coin)
  DEPOSIT_COMPLETE: '완료', DEPOSIT_SUCCESS: '완료', DEPOSIT_WAIT: '대기',
  DEPOSIT_PROCESSING: '처리중', DEPOSIT_FAILED: '실패', DEPOSIT_FAIL: '실패',
  DEPOSIT_REFUND: '환불', DEPOSIT_REJECT: '거절',
  WITHDRAWAL_COMPLETE: '완료', WITHDRAWAL_SUCCESS: '완료', WITHDRAWAL_WAIT: '대기',
  WITHDRAWAL_PROCESSING: '처리중', WITHDRAWAL_FAILED: '실패', WITHDRAWAL_FAIL: '실패',
  WITHDRAWAL_REGISTER: '접수', WITHDRAWAL_REFUND: '환불', REFUND_COMPLETE: '환불완료',
  // upbit
  ACCEPTED: '완료', DONE: '완료', PROCESSING: '처리중', WAITING: '대기',
  CANCELLED: '취소', REJECTED: '거절', REFUNDED: '환불', REFUNDING: '환불중',
}

function fmtAmount(t: TransferItem): string {
  if (t.currency === 'KRW') return `${Math.round(t.amount).toLocaleString()} 원`
  return `${t.amount.toLocaleString(undefined, { maximumFractionDigits: 8 })} ${t.currency}`
}

function fmtTime(iso: string): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('ko-KR', {
    year: '2-digit', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit',
  })
}

export default function TransferHistoryPanel() {
  const [data, setData] = useState<TransferHistoryResp | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // 이번에 화면에 그려진 응답이 어떤 limit 으로 온 것인지. [더 보기] 로 올라간다.
  // ★성공한 조회에서만 갱신한다★ 실패한 요청의 limit 을 기억하면 배너가
  // 받지도 못한 건수를 받은 것처럼 계산한다.
  const [limit, setLimit] = useState(TRANSFER_LIMIT_DEFAULT)
  // 화면에 그려진 응답이 몇 일치인지. 기간 버튼으로 바뀐다(라우트는 1~90 을 받는다).
  // ★limit 과 같은 이유로 성공한 조회에서만 갱신한다★ 실패한 요청의 기간을 헤더에
  // 적으면 30일치 표 위에 '최근 90일' 이 붙는다.
  const [days, setDays] = useState(TRANSFER_DAYS_DEFAULT)

  const load = useCallback(async (
    nextDays: number = TRANSFER_DAYS_DEFAULT,
    nextLimit: number = TRANSFER_LIMIT_DEFAULT,
  ) => {
    if (!getAuthToken()) {
      setData(null)
      setError('로그인이 필요합니다.')
      return
    }
    setLoading(true)
    setError(null)
    try {
      // 라우트 범위(1~90) 밖으로는 절대 안 보낸다 — 422 는 고객에게 그냥 '조회 실패' 다.
      const res = await fetchTransferHistory(undefined, clampTransferDays(nextDays), nextLimit)
      setData(res)
      setLimit(nextLimit)
      setDays(nextDays)
    } catch (e) {
      // 실패는 오류로 정직 표기 (가짜/캐시 데이터 위장 금지)
      // ★사유만 남긴다★ `fetchTransferHistory` 는 `apiFetch` 로 끝나는 래퍼라 실패가
      // `/api/transfers?days=30 → 500: {"detail":"…"}` 로 온다. 내부 API 경로와 JSON
      // 껍데기는 고객이 읽을 말이 아니다 — 빈 상태 첫 줄이 이미 '입출금 내역을 불러오지
      // 못했습니다' 라고 말하므로 여기는 **왜** 만 실으면 된다(조각 ㋕ᶠ¹⁴ —
      // 같은 모양의 형제 `trading/BacktestPreviewModal:119` 와 한 벌).
      setError(apiErrorText(e, '잠시 후 다시 시도해주세요'))
    } finally {
      setLoading(false)
    }
  }, [])

  // 최초 1회만 로드 — 자동 새로고침 없음(수동 버튼으로만 갱신)
  useEffect(() => { load(TRANSFER_DAYS_DEFAULT) }, [load])

  const transfers = data?.transfers ?? []
  const unsupported = (data?.instances ?? []).filter((s) => !s.supported)
  const failed = (data?.instances ?? []).filter((s) => s.supported && s.error)
  // 서버가 최신순으로 자른 뒤 보낸 것인지 — 자르기 전 건수(instances[].count)와 대조한다.
  // 잘렸는데 말하지 않으면 고객은 표 끝을 '30일치 전부' 로 읽는다(§178).
  const truncated = transferTruncationView(data?.instances ?? [], transfers.length)
  // 잘렸다고 말만 하고 끝내지 않는다 — 라우트가 받는 limit(1~500)을 올려 실제로 더 받는다.
  const more = truncated ? transferMoreView(limit, truncated.fetched, truncated.shown) : null
  // 90일(거래소 상한)까지 넓혔으면 그렇다고 말한다 — 표를 '전체 내역' 으로 읽으면
  // 그 이전 입출금을 '없었던 것' 으로 단정하게 된다(§178). 상한 아래에서는 null.
  const periodNote = transferPeriodNote(days)

  return (
    <div className="panel p-3">
      {/* 헤더 + 수동 새로고침 */}
      <div className="flex items-center justify-between gap-2 flex-wrap mb-2">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xxs text-slate-500">입출금 내역 (최근 {days}일 · 전체 인스턴스)</span>
          {data && (
            <span className="text-xxs text-slate-600">
              {new Date(data.server_time).toLocaleTimeString('ko-KR')} 기준
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          {/* ★기간 선택★ 종전에는 30일이 박혀 있어 거래소가 주는 90일치 중 60일분을
              고객이 볼 방법이 없었다. 기간을 바꾸는 것은 거래소를 다시 부르는 새 조회라
              [더 보기] 로 넓혀 둔 limit 은 기본값으로 돌아간다. */}
          {TRANSFER_DAYS_CHOICES.map((d) => (
            <button
              key={d}
              onClick={() => load(d)}
              disabled={loading || d === days}
              className={`text-xxs rounded px-1.5 py-0.5 border transition-colors ${
                d === days
                  ? 'border-alpha-500 bg-alpha-500/20 text-white'
                  : 'border-navy-700 text-slate-400 hover:text-white hover:border-alpha-500/40 disabled:opacity-50'
              }`}
            >
              {d}일
            </button>
          ))}
        <button
          /* 새로고침은 고객이 지금 보고 있는 범위를 그대로 다시 받는다 —
             기간도 건수도 누르는 순간 30일·100건으로 되돌아가면 안 된다. */
          onClick={() => load(days, limit)}
          disabled={loading}
          className="text-xxs text-alpha-400 hover:text-white hover:bg-alpha-500 border border-alpha-500/40 rounded px-2 py-0.5 transition-colors disabled:opacity-50"
        >
          {loading ? '조회 중…' : '↻ 새로고침'}
        </button>
        </div>
      </div>

      {/* 상한 기간에서만 나온다 — 그 아래에서는 고객이 더 넓힐 수 있으므로 할 말이 없다. */}
      {periodNote && !error && (
        <div className="mb-1.5 text-xxs text-slate-500">{periodNote}</div>
      )}

      {/* 본문: 오류 / 로딩 / 빈상태(다섯 갈래) / 테이블 */}
      {error ? (
        <div className="h-24 flex items-center justify-center text-xs text-loss text-center px-2">
          입출금 내역을 불러오지 못했습니다.<br />{error}
        </div>
      ) : !data ? (
        /* 아직 응답을 못 받았다 — 0건과 구별한다. 종전에는 첫 렌더 한 프레임 동안
           '최근 30일 입출금 내역이 없습니다' 가 스쳤다(재 본 적 없는 사실). */
        <div className="h-24 flex items-center justify-center text-xs text-slate-500">
          입출금 내역을 불러오는 중…
        </div>
      ) : transfers.length === 0 ? (
        /* ★0건은 하나가 아니다★ 미연결·미지원·조회실패·부분실패·진짜 0건을
           한 문장으로 뭉개면 있었던 입금·출금을 '없다' 고 단정하게 된다(§178).
           서버가 이미 실어 보내는 instances[].supported/error 로 가른다. */
        (() => {
          const v = transferEmptyView(data.instances ?? [], days)
          return (
            <div className="h-24 flex flex-col items-center justify-center gap-1 text-center px-2">
              <div className={`text-xs ${v.kind === 'empty' ? 'text-slate-500' : 'text-slate-300'}`}>
                {v.note}
              </div>
              {v.hint && <div className="text-xxs text-slate-500">{v.hint}</div>}
            </div>
          )
        })()
      ) : (
        <>
        {/* ★표가 전부가 아니면 그렇다고 말한다★ 서버는 최신순으로 자르므로
            빠진 것은 늘 더 오래된 건이다 — 30일 전 입금·출금이 조용히 사라진다. */}
        {truncated && (
          <div className="mb-1.5 px-2 py-1 rounded border border-warn/30 bg-warn/10 text-xxs text-warn">
            <div className="flex items-center justify-between gap-2">
              <span>{truncated.note}</span>
              {more?.kind === 'more' && (
                <button
                  onClick={() => load(days, more.nextLimit)}
                  disabled={loading}
                  className="shrink-0 border border-warn/40 rounded px-1.5 py-0.5 hover:bg-warn/20 transition-colors disabled:opacity-50"
                >
                  {loading ? '불러오는 중…' : `↓ ${more.label}`}
                </button>
              )}
            </div>
            {/* ★서버 상한에서 멈추면 버튼 대신 사유를 낸다★ 눌러도 아무 일이 없는
                버튼을 남겨 두면 고객이 '다 봤다' 로 읽는다(§178). */}
            {more?.kind === 'at_server_max' && (
              <div className="mt-0.5 text-slate-400">{more.note}</div>
            )}
          </div>
        )}
        {/* ★높이를 px 로 박으면 큰 글씨 설정에서 표가 오히려 좁아진다★
            글씨는 `applyAccessibility` 가 html font-size 를 %로 키워 rem 을 따라
            커지는데(`useAccessibilityStore.ts:62`) 이 상자만 260px 로 굳어 있어,
            실측(창폭 3 × 배율 4 = 12조합) 한 번에 보이는 건수가
            100% 6건 → 115% 5건 → 130%·145% **4건** 으로 줄었다.
            16.25rem 은 100% 에서 260px 과 같은 값이라 기본 설정은 0px 변화다. */}
        <div className="overflow-auto" style={{ maxHeight: '16.25rem' }}>
          <table className="w-full text-xxs">
            <thead className="text-slate-500">
              <tr>
                <th className="text-left py-1">구분</th>
                <th className="text-left py-1">통화</th>
                <th className="text-right py-1">금액</th>
                <th className="text-center py-1">상태</th>
                <th className="text-right py-1">시각</th>
                <th className="text-left py-1 pl-3">인스턴스</th>
              </tr>
            </thead>
            <tbody>
              {transfers.map((t, i) => {
                const isDeposit = t.type === 'deposit'
                return (
                  <tr key={`${t.instance_id}-${t.tx_id || i}`} className="border-t border-navy-800">
                    <td className="py-1.5">
                      <span
                        className={`inline-block px-1.5 py-0.5 rounded border text-xxs ${
                          isDeposit
                            ? 'bg-profit/20 text-profit border-profit/30'
                            : 'bg-loss/20 text-loss border-loss/30'
                        }`}
                      >
                        {isDeposit ? '입금' : '출금'}
                      </span>
                    </td>
                    <td className="py-1.5 text-slate-200 font-medium">{t.currency || '—'}</td>
                    <td className={`py-1.5 text-right font-mono ${isDeposit ? 'text-profit' : 'text-loss'}`}>
                      {isDeposit ? '+' : '-'}{fmtAmount(t)}
                    </td>
                    <td className="py-1.5 text-center text-slate-400">
                      {STATUS_LABEL[t.status] ?? t.status ?? '—'}
                    </td>
                    <td className="py-1.5 text-right text-slate-400 font-mono">{fmtTime(t.timestamp)}</td>
                    <td className="py-1.5 pl-3 text-slate-300">
                      {t.instance_name}
                      <span className="text-slate-500 ml-1">
                        ({EXCHANGE_LABEL[t.exchange] ?? t.exchange})
                      </span>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        </>
      )}

      {/* 미지원/오류 인스턴스 — 정직 표기 (가짜 데이터 대체 금지) */}
      {(unsupported.length > 0 || failed.length > 0) && (
        <div className="mt-2 pt-2 border-t border-navy-800 space-y-0.5">
          {unsupported.map((s) => (
            <div key={s.instance_id} className="text-xxs text-slate-500">
              <span className="text-slate-400">{s.instance_name}</span>
              <span className="ml-1">({EXCHANGE_LABEL[s.exchange] ?? s.exchange})</span>
              <span className="ml-1.5">— 미지원: {s.reason ?? '입출금 내역 조회 미지원'}</span>
            </div>
          ))}
          {failed.map((s) => (
            <div key={s.instance_id} className="text-xxs text-warn">
              <span>{s.instance_name}</span>
              <span className="ml-1.5">— 조회 실패: {s.error}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

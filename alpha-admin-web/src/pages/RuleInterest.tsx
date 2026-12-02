import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import api from '../lib/api'
import PageHeader from '../components/ui/PageHeader'
import EmptyState from '../components/ui/EmptyState'
import { LoadingSpinner } from '../components/QueryWrapper'

// ─────────────────────────────────────────────────────────────
// 백엔드 계약 (get_current_admin 인증)
//   GET /api/admin/rule-interest/summary?days=N → SummaryResp
// 홈페이지(finqai.php) '내 규칙 만들기' 빌더에서 방문자가 고른 조합 집계.
// §178: 실데이터만 표시한다. 수집된 게 없으면 정직한 빈상태(가짜 수치 금지).
// ─────────────────────────────────────────────────────────────

interface NamedCount { value: string; count: number; name?: string | null }
interface DayRow { date: string; count: number; check: number }
interface ComboRow { asset: string; entry: string; exec: string; risk: string; count: number }
interface CheckedComboRow { market: string; name?: string | null; entry: string; count: number }
interface SummaryResp {
  days: number
  total: number
  by_asset: NamedCount[]
  by_entry: NamedCount[]
  by_exec: NamedCount[]
  by_risk: NamedCount[]
  by_source?: NamedCount[]
  by_day?: DayRow[]
  by_checked_market?: NamedCount[]
  by_checked_strict?: NamedCount[]
  by_checked_bar?: NamedCount[]
  top_combos: ComboRow[]
  top_checked_combos?: CheckedComboRow[]
  disclaimer?: string
}

// 빌더 UI 의 값 → 사람이 읽는 이름. 랜딩/앱과 동일 문구를 쓴다(채널 간 표기 불일치 방지).
// 유입 지점 — 어디서 이 규칙이 기록됐는지. 'check' 는 랜딩에서 실제 시세로
// 조건을 확인까지 해 본 경우로, 규칙만 만든 사람보다 관심도가 높은 신호다.
const SOURCE_LABEL: Record<string, string> = {
  builder: '규칙 빌더',
  preset: '전략 프리셋에서 불러옴',
  check: '실제 시세로 확인까지 함',
  scan: '여러 종목에 한꺼번에 적용해 봄',
  share: '규칙 공유',
  landing: '랜딩',
  trial: '무료체험 화면',
}

// 조건 확인에 쓴 종목 — 랜딩 칩. 랜딩이 국내주식 전 종목으로 열려서 여기 없는 코드도
// 들어온다. 그런 코드의 이름은 **서버가 상장목록에서 붙여 준다**(name). 서버도 모르면
// 코드를 그대로 보여 준다 — 이름을 지어내지 않는다.
const MARKET_LABEL: Record<string, string> = {
  'KRW-BTC': '비트코인', 'KRW-ETH': '이더리움', 'KRW-XRP': '리플', 'KRW-SOL': '솔라나',
  '005930': '삼성전자', '000660': 'SK하이닉스', '035420': 'NAVER', '005380': '현대차',
  AAPL: '애플', NVDA: '엔비디아', TSLA: '테슬라', BTCUSDT: 'BTC(글로벌)',
}

// 조건 강도 — 지표 기준값을 얼마나 조여 봤는가. 어느 쪽이 낫다는 뜻이 아니다.
const STRICT_LABEL: Record<string, string> = {
  loose: '느슨하게 (기준 완화)',
  base: '기본',
  tight: '엄격하게 (기준 강화)',
  custom: '직접 조정 (프리셋 밖 숫자)',
}

// 봉 단위 — 같은 규칙도 주 단위로 보면 신호가 훨씬 드물다. 어느 쪽이 낫다는 뜻이 아니다.
const BAR_LABEL: Record<string, string> = {
  day: '일봉 (하루 단위)',
  week: '주봉 (주 단위)',
  month: '월봉 (월 단위)',
}

const LABEL: Record<string, string> = {
  stock: '주식', coin: '코인',
  rsi: 'RSI 과매도 반등', golden: '골든크로스', volume: '거래량 돌파',
  volatility: '변동성 돌파', bollinger: '볼린저밴드 하단 반등', macd: 'MACD 상향 돌파',
  split: '3회 분할 매수', once: '한 번에 매수', split5: '5회 분할 매수',
  both: '목표·손절 자동 청산', target: '목표 도달 청산',
  trailing: '추적 손절(트레일링)', stop: '손절만 설정',
}
const label = (v: string) => LABEL[v] ?? v

function Bars({ title, rows, total }: { title: string; rows: NamedCount[]; total: number }) {
  return (
    <div className="panel p-4">
      <h3 className="text-sm font-bold text-white mb-3">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-xs text-gray-500">수집된 데이터가 없습니다.</p>
      ) : (
        <div className="flex flex-col gap-2">
          {rows.map((r) => {
            const pct = total > 0 ? Math.round((r.count / total) * 100) : 0
            return (
              <div key={r.value}>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-gray-300">{label(r.value)}</span>
                  <span className="text-gray-400 font-mono">{r.count}건 · {pct}%</span>
                </div>
                <div className="h-2 rounded bg-[#2a2a4a] overflow-hidden">
                  <div className="h-full rounded bg-[#e94560]" style={{ width: `${pct}%` }} />
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

/** 일자별 추이 — 전체 건수(막대)와 '실제 시세로 확인까지 한' 건수(진한 막대)를 겹쳐 본다.
 *  값이 없는 날은 백엔드가 0 으로 채워 주므로, 빈 날을 빼먹어 추세가 촘촘해 보이는 왜곡이 없다. */
function Trend({ rows }: { rows: DayRow[] }) {
  const max = Math.max(1, ...rows.map((r) => r.count))
  const w = 640, h = 120, pad = 6
  const bw = rows.length ? (w - pad * 2) / rows.length : 0
  const total = rows.reduce((a, r) => a + r.count, 0)

  return (
    <div className="panel p-4">
      <div className="flex items-baseline justify-between mb-3">
        <h3 className="text-sm font-bold text-white">일자별 추이</h3>
        <span className="text-[11px] text-gray-500">최대 {max}건/일 · 합계 {total}건</span>
      </div>
      {total === 0 ? (
        <p className="text-xs text-gray-500">이 기간에 기록된 선택이 없습니다.</p>
      ) : (
        <>
          <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="w-full" style={{ height: 120 }}
               role="img" aria-label="일자별 규칙 선택 건수 추이">
            {rows.map((r, i) => {
              const x = pad + i * bw
              const bh = (r.count / max) * (h - pad * 2)
              const ch = (r.check / max) * (h - pad * 2)
              return (
                <g key={r.date}>
                  <rect x={x} y={h - pad - bh} width={Math.max(1, bw - 1)} height={bh} fill="#4a4a7a" />
                  {ch > 0 && (
                    <rect x={x} y={h - pad - ch} width={Math.max(1, bw - 1)} height={ch} fill="#e94560" />
                  )}
                </g>
              )
            })}
          </svg>
          <div className="flex items-center gap-4 mt-2 text-[11px] text-gray-500">
            <span className="flex items-center gap-1.5"><i className="inline-block w-3 h-2 rounded-sm bg-[#4a4a7a]" /> 전체</span>
            <span className="flex items-center gap-1.5"><i className="inline-block w-3 h-2 rounded-sm bg-[#e94560]" /> 실제 시세로 확인까지 함</span>
            <span className="ml-auto font-mono">{rows[0]?.date} ~ {rows[rows.length - 1]?.date}</span>
          </div>
        </>
      )}
    </div>
  )
}

export default function RuleInterest() {
  const [days, setDays] = useState(30)

  const { data, isLoading, isError, error } = useQuery<SummaryResp>({
    queryKey: ['rule-interest-summary', days],
    queryFn: () => api.get('/api/admin/rule-interest/summary', { days }),
  })

  return (
    <div>
      <PageHeader
        icon="🧩"
        title="규칙 빌더 관심도"
        subtitle="홈페이지 '내 규칙 만들기'에서 방문자가 실제로 고른 조합입니다. 어떤 조건에 관심이 몰리는지 보고 프리셋·마케팅 우선순위를 정할 수 있습니다."
        actions={
          <div className="flex gap-1">
            {[7, 30, 90].map((d) => (
              <button
                key={d}
                onClick={() => setDays(d)}
                className={`px-3 py-1.5 rounded text-xs font-bold transition-all ${
                  days === d ? 'bg-[#e94560] text-white' : 'bg-[#16213e] border border-[#2a2a4a] text-gray-400 hover:text-white'
                }`}
              >
                최근 {d}일
              </button>
            ))}
          </div>
        }
      />

      {isLoading && <LoadingSpinner />}

      {isError && (
        <EmptyState
          icon="⚠️"
          title="데이터를 불러오지 못했습니다"
          description={(error as Error)?.message || '백엔드에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.'}
        />
      )}

      {data && data.total === 0 && (
        <EmptyState
          icon="📭"
          title="아직 수집된 선택이 없습니다"
          description={`최근 ${data.days}일간 홈페이지 규칙 빌더에서 기록된 선택이 없습니다. 방문자가 프리셋을 불러오거나 체험 신청 버튼을 누르면 이곳에 쌓입니다.`}
        />
      )}

      {data && data.total > 0 && (
        <div className="flex flex-col gap-4">
          <div className="panel p-4">
            <div className="text-xs text-gray-500">최근 {data.days}일 수집</div>
            <div className="text-3xl font-bold text-white mt-1">{data.total.toLocaleString('ko-KR')}건</div>
          </div>

          {data.by_day && data.by_day.length > 0 && <Trend rows={data.by_day} />}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Bars title="자산" rows={data.by_asset} total={data.total} />
            <Bars title="진입 조건" rows={data.by_entry} total={data.total} />
            <Bars title="실행 방식" rows={data.by_exec} total={data.total} />
            <Bars title="리스크 관리" rows={data.by_risk} total={data.total} />
          </div>

          {data.by_checked_strict && data.by_checked_strict.length > 0 && (
            <Bars
              title="조건 강도 — 기준을 얼마나 조여 봤나"
              rows={data.by_checked_strict.map((r) => ({ ...r, value: STRICT_LABEL[r.value] ?? r.value }))}
              total={data.by_checked_strict.reduce((a, x) => a + x.count, 0)}
            />
          )}
          {data.by_checked_bar && data.by_checked_bar.length > 0 && (
            <Bars
              title="봉 단위 — 하루 단위로 봤나, 주 단위로 봤나"
              rows={data.by_checked_bar.map((r) => ({ ...r, value: BAR_LABEL[r.value] ?? r.value }))}
              total={data.by_checked_bar.reduce((a, x) => a + x.count, 0)}
            />
          )}
          {data.top_checked_combos && data.top_checked_combos.length > 0 && (
            <div className="panel p-4">
              <h3 className="text-sm font-bold text-white mb-1">어느 종목에 어느 조건을 걸어 봤나</h3>
              <p className="text-[11px] text-gray-500 mb-3">
                종목별·조건별 집계를 따로 보면 "삼성전자를 많이 봤다"와 "골든크로스를 많이 봤다"까지만 알 수 있습니다.
                상담에 쓰이는 건 그 조합입니다.
              </p>
              <div className="flex flex-col gap-1.5">
                {data.top_checked_combos.map((r) => (
                  <div key={`${r.market}-${r.entry}`} className="flex items-center gap-2 text-xs">
                    <span className="text-gray-300 flex-1 truncate">
                      {MARKET_LABEL[r.market] ?? r.name ?? r.market}
                      <span className="ml-1 text-[10px] text-gray-500">{r.market}</span>
                      <span className="mx-1.5 text-gray-600">·</span>
                      {label(r.entry)}
                    </span>
                    <span className="font-bold text-white tabular-nums">{r.count}건</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          {data.by_checked_market && data.by_checked_market.length > 0 && (
            <div className="panel p-4">
              <h3 className="text-sm font-bold text-white mb-1">실제 시세로 확인한 종목</h3>
              <p className="text-[11px] text-gray-500 mb-3">
                방문자가 자기 조건을 어떤 종목에 적용해 봤는지입니다. 확인까지 하지 않은 기록은 빠져 있습니다.
              </p>
              <div className="flex flex-col gap-2">
                {data.by_checked_market.map((r) => {
                  const base = data.by_checked_market!.reduce((a, x) => a + x.count, 0)
                  const pct = base > 0 ? Math.round((r.count / base) * 100) : 0
                  return (
                    <div key={r.value}>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-gray-300">
                          {MARKET_LABEL[r.value] ?? r.name ?? r.value}
                          {(MARKET_LABEL[r.value] || r.name) && (
                            <span className="ml-1 text-[10px] text-gray-500">{r.value}</span>
                          )}
                        </span>
                        <span className="text-gray-400 font-mono">{r.count}건 · {pct}%</span>
                      </div>
                      <div className="h-2 rounded bg-[#2a2a4a] overflow-hidden">
                        <div className="h-full rounded bg-[#e94560]" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {data.by_source && data.by_source.length > 0 && (
            <div className="panel p-4">
              <h3 className="text-sm font-bold text-white mb-3">유입 지점</h3>
              <div className="flex flex-col gap-2">
                {data.by_source.map((r) => {
                  const pct = data.total > 0 ? Math.round((r.count / data.total) * 100) : 0
                  const strong = r.value === 'check'
                  return (
                    <div key={r.value}>
                      <div className="flex justify-between text-xs mb-1">
                        <span className={strong ? 'text-[#e94560] font-bold' : 'text-gray-300'}>
                          {SOURCE_LABEL[r.value] ?? r.value}
                        </span>
                        <span className="text-gray-400 font-mono">{r.count}건 · {pct}%</span>
                      </div>
                      <div className="h-2 rounded bg-[#2a2a4a] overflow-hidden">
                        <div className={`h-full rounded ${strong ? 'bg-[#e94560]' : 'bg-[#4a4a7a]'}`} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  )
                })}
              </div>
              <p className="text-[11px] text-gray-500 mt-3 leading-relaxed">
                '실제 시세로 확인까지 함' 은 방문자가 랜딩에서 자기 조건을 실제 시세에 적용해 본 경우입니다.
                규칙만 만든 경우보다 관심도가 높은 신호로 보시면 됩니다.
              </p>
            </div>
          )}

          <div className="panel p-4">
            <h3 className="text-sm font-bold text-white mb-3">인기 조합 TOP</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-gray-500 border-b border-[#2a2a4a]">
                    <th className="text-left py-2 font-medium">자산</th>
                    <th className="text-left py-2 font-medium">진입</th>
                    <th className="text-left py-2 font-medium">실행</th>
                    <th className="text-left py-2 font-medium">리스크</th>
                    <th className="text-right py-2 font-medium">선택</th>
                  </tr>
                </thead>
                <tbody>
                  {data.top_combos.map((c, i) => (
                    <tr key={i} className="border-b border-[#2a2a4a]/50">
                      <td className="py-2 text-gray-300">{label(c.asset)}</td>
                      <td className="py-2 text-gray-300">{label(c.entry)}</td>
                      <td className="py-2 text-gray-300">{label(c.exec)}</td>
                      <td className="py-2 text-gray-300">{label(c.risk)}</td>
                      <td className="py-2 text-right text-white font-mono">{c.count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {data.disclaimer && (
            <p className="text-[11px] text-gray-500 leading-relaxed">※ {data.disclaimer}</p>
          )}
        </div>
      )}
    </div>
  )
}

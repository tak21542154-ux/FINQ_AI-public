/**
 * BrokerPicker — 자산군 계층형 증권사/거래소 선택 (2026-07 재설계, 공용)
 *
 * 흐름: 대분류(주식/코인/선물옵션) → 소분류(국내·해외 / 현물·선물) → 거래소 →
 *       로그인 방식(각 방식 옆 ? 물음표로 상세 연결 가이드)
 * 앱키/시크릿 입력은 이 컴포넌트가 아니라, 선택 결과(needsKey)에 따라 소비처가 렌더한다.
 *
 * 온보딩(Step2Broker)·인스턴스추가(InstanceAddModal) 공용.
 */
import { useEffect, useMemo, useState } from 'react'
import type { AssetClass } from '../../types'
import { BROKERS } from '../../types'
import {
  CATEGORIES, LOGIN_METHODS, BROKER_GUIDE_URL, loginMethodNotice,
  brokersInSub, loginMethodsForBroker, loginMethodIsMoot, subNotice,
  type LoginMethodId,
} from '../../lib/brokerCatalog'
import { brokerSupport, unsupportedBrokersNote } from '../../lib/brokerSupport'
import {
  assetSupportMatrix, blockedLiveSummary, withQuoteSources, delayedQuoteSummary,
  quoteColumnNotice, type QuoteFetchState,
} from '../../lib/assetSupportMatrix'
import { fetchQuoteSources, type QuoteSourceRow } from '../../api/backend'

export interface BrokerSelection {
  categoryId: string
  subId: string
  brokerId: string
  assetClass: AssetClass | ''
  loginMethod: LoginMethodId | ''
}

export const EMPTY_SELECTION: BrokerSelection = {
  categoryId: '', subId: '', brokerId: '', assetClass: '', loginMethod: '',
}

interface Props {
  value: BrokerSelection
  onChange: (s: BrokerSelection) => void
  /** 컴팩트(모달) vs 넉넉(온보딩) — 간격만 미세 조정 */
  dense?: boolean
}

/** 표 칸 색 — 되는 것(초록)·되지만 조건이 붙는 것(노랑)·안 되는 것(빨강)을 가른다. */
function cellClass(state: 'ok' | 'limited' | 'no' | 'pending'): string {
  if (state === 'ok') return 'text-emerald-300'
  if (state === 'limited') return 'text-warn'
  if (state === 'no') return 'text-rose-300'
  return 'text-slate-500'
}

function cellIcon(state: 'ok' | 'limited' | 'no' | 'pending'): string {
  if (state === 'ok') return '✅'
  if (state === 'limited') return '⚠️'
  if (state === 'no') return '⛔'
  return '⏳'
}

export default function BrokerPicker({ value, onChange, dense }: Props) {
  const [guideOpen, setGuideOpen] = useState<LoginMethodId | ''>('')
  // ★고르기 전에 견주어 볼 자리★ 종전에는 자산군을 고르고 들어가 봐야만
  // 「실주문이 안 나간다」를 알 수 있었다(BACKLOG ⓐ-3).
  const [matrixOpen, setMatrixOpen] = useState(false)

  const category = CATEGORIES.find((c) => c.id === value.categoryId)
  const sub = category?.subs.find((s) => s.id === value.subId)
  const brokers = useMemo(() => (sub && sub.ready ? brokersInSub(sub) : []), [sub])
  const broker = BROKERS.find((b) => b.id === value.brokerId)
  const methods = useMemo(
    () => (broker ? loginMethodsForBroker(broker.id, broker.assetClass) : []),
    [broker],
  )
  const notice = useMemo(() => subNotice(sub), [sub])
  // 방식을 **물어볼 이유가 있는가** — 없으면 ④ 칸 자체를 그리지 않는다(아래 주석 참고).
  const methodMoot = useMemo(
    () => (broker ? loginMethodIsMoot(broker.id, broker.assetClass) : false),
    [broker],
  )
  // ★방식이 조용히 사라지지 않게 한다★ 앱키 주소가 실재하지 않는 증권사는 위
  // `loginMethodsForBroker` 가 'openapi' 를 안 준다 — 사유를 안 적으면 고객은
  // 「왜 앱키 칸이 없지」 하고 만다(§178). 해당 없으면 null 이라 0줄이다.
  const methodNotice = useMemo(
    () => (broker ? loginMethodNotice(broker.id, broker.assetClass) : null),
    [broker],
  )
  // ★시세 출처는 서버만 안다(BACKLOG ⓐ-3″)★ 국내주식이 장중 실시간(KIS)인지
  // 전일 종가(일봉)인지는 운영 환경변수가 정한다. 못 받으면 null 로 남겨
  // **시세 칸 자체를 그리지 않는다** — '확인 중' 으로 채우면 없는 사실을 말하게 된다.
  const [quoteSources, setQuoteSources] = useState<QuoteSourceRow[] | null>(null)
  // ★못 물어본 것을 '실시간이다' 처럼 보이게 두지 않는다(BACKLOG ①ᶜ)★ 종전에는
  // 실패해도 null 이라 열이 조용히 사라졌다 — 성공과 실패가 같은 그림이었다.
  const [quoteFetch, setQuoteFetch] = useState<QuoteFetchState | 'idle'>('idle')
  useEffect(() => {
    if (!matrixOpen || quoteFetch !== 'idle') return
    let alive = true
    setQuoteFetch('loading')
    fetchQuoteSources().then((rows) => {
      if (!alive) return
      setQuoteSources(rows)
      setQuoteFetch(rows ? 'ok' : 'failed')
    })
    return () => { alive = false }
  }, [matrixOpen, quoteFetch])
  // 「다시 시도」 — 실패한 채로 열을 영영 못 보는 일이 없게. (닫았다 열지 않아도 된다)
  const retryQuoteSources = () => { setQuoteSources(null); setQuoteFetch('idle') }

  const baseMatrix = useMemo(() => assetSupportMatrix(), [])
  const matrix = useMemo(
    () => withQuoteSources(baseMatrix, quoteSources), [baseMatrix, quoteSources],
  )
  const blockedNote = useMemo(() => blockedLiveSummary(matrix), [matrix])
  const delayedNote = useMemo(() => delayedQuoteSummary(matrix), [matrix])
  const hasQuoteColumn = matrix.some((r) => r.quote)
  const quoteNote = useMemo(
    () => (quoteFetch === 'idle' ? null : quoteColumnNotice(quoteFetch, matrix)),
    [quoteFetch, matrix],
  )
  // 백엔드에 어댑터가 없는 증권사 안내 — 없으면 null(아무 말도 하지 않는다).
  const missingNote = useMemo(() => unsupportedBrokersNote(brokers), [brokers])

  const gap = dense ? 'space-y-3' : 'space-y-4'

  // ── 단계별 선택 핸들러 (하위 선택 초기화) ──────────────────────────────────
  const pickCategory = (id: string) =>
    onChange({ ...EMPTY_SELECTION, categoryId: id })

  const pickSub = (subId: string) => {
    const s = category?.subs.find((x) => x.id === subId)
    onChange({ ...value, subId, brokerId: '', assetClass: '', loginMethod: '' })
    if (!s?.ready) setGuideOpen('')
  }

  const pickBroker = (brokerId: string) => {
    // ★백엔드에 붙을 수 없는 증권사는 고르게 두지 않는다★ (brokerSupport 참조)
    // 고르면 계좌는 만들어지는데 인스턴스가 영영 시작되지 않는다.
    if (!brokerSupport(brokerId).selectable) return
    const b = BROKERS.find((x) => x.id === brokerId)
    const ms = b ? loginMethodsForBroker(b.id, b.assetClass) : []
    // 로그인 방식이 하나뿐이면 자동 선택(카드는 계속 노출 — ? 가이드 확인 가능)
    onChange({
      ...value,
      brokerId,
      assetClass: b?.assetClass ?? '',
      loginMethod: ms.length === 1 ? ms[0] : '',
    })
    setGuideOpen('')
  }

  const pickMethod = (m: LoginMethodId) =>
    onChange({ ...value, loginMethod: m })

  const stepLabel = (n: number, text: string) => (
    <div className="flex items-center gap-2 mb-2">
      <span className="w-5 h-5 rounded-full bg-blue-600/25 text-blue-300 text-xxs font-bold flex items-center justify-center shrink-0">{n}</span>
      <span className="text-xs text-slate-400 font-medium">{text}</span>
    </div>
  )

  return (
    <div className={gap}>
      {/* ① 대분류 */}
      <div>
        {stepLabel(1, '무엇을 거래하시나요?')}
        <div className="grid grid-cols-3 gap-2">
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => pickCategory(c.id)}
              className={[
                'py-2.5 rounded-lg border transition-all text-center',
                value.categoryId === c.id
                  ? 'bg-blue-600/20 border-blue-500 text-blue-200 font-semibold'
                  : 'bg-navy-950 border-navy-600 text-slate-400 hover:border-navy-500 hover:text-slate-300',
              ].join(' ')}
            >
              <div className="text-lg leading-none mb-0.5">{c.icon}</div>
              <div className="text-sm">{c.label}</div>
            </button>
          ))}
        </div>

        {/* 자산군별 지원 표 — 고르기 전에 견줄 수 있게 (BACKLOG ⓐ-3) */}
        <button
          type="button"
          onClick={() => setMatrixOpen((v) => !v)}
          className="mt-2 text-xxs text-slate-400 hover:text-slate-200 underline underline-offset-2"
        >
          {matrixOpen ? '자산군별로 무엇이 되는지 닫기' : '자산군별로 무엇이 되는지 보기'}
        </button>
        {matrixOpen && (
          <div className="mt-2 rounded-lg border border-navy-600 bg-navy-950 p-2">
            {blockedNote && (
              <p className="text-xxs text-warn bg-warn/10 border border-warn/25 rounded px-2 py-1.5 mb-2 leading-relaxed">
                ⚠️ {blockedNote}
              </p>
            )}
            {delayedNote && (
              <p className="text-xxs text-warn bg-warn/10 border border-warn/25 rounded px-2 py-1.5 mb-2 leading-relaxed">
                ⚠️ {delayedNote}
              </p>
            )}
            {/* ★「시세」 열이 없는 이유를 적는다(§178 · BACKLOG ①ᶜ)★ 못 물어본 것을
                조용히 넘어가면 실시간과 구별되지 않는다. 값은 지어내지 않는다. */}
            {quoteNote && (
              <p
                className={[
                  'text-xxs rounded px-2 py-1.5 mb-2 leading-relaxed border',
                  quoteNote.tone === 'warn'
                    ? 'text-warn bg-warn/10 border-warn/25'
                    : 'text-slate-400 bg-navy-900 border-navy-600',
                ].join(' ')}
              >
                {quoteNote.tone === 'warn' ? '⚠️ ' : '⏳ '}{quoteNote.text}
                {quoteNote.retry && (
                  <button
                    type="button"
                    onClick={retryQuoteSources}
                    className="ml-1 underline underline-offset-2 hover:text-slate-200"
                  >
                    다시 시도
                  </button>
                )}
              </p>
            )}
            <table className="w-full text-xxs">
              <thead>
                <tr className="text-slate-500">
                  <th className="text-left font-medium py-1 pr-2">자산군</th>
                  <th className="text-left font-medium py-1 pr-2">모의투자</th>
                  <th className="text-left font-medium py-1 pr-2">실전 주문</th>
                  {hasQuoteColumn && (
                    <th className="text-left font-medium py-1">시세</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {matrix.map((r) => (
                  <tr key={r.id} className="border-t border-navy-700/60 align-top">
                    <td className="py-1 pr-2 text-slate-300 whitespace-nowrap">{r.icon} {r.label}</td>
                    <td className={['py-1 pr-2 leading-relaxed', cellClass(r.paper.state)].join(' ')}>
                      {cellIcon(r.paper.state)} {r.paper.text}
                    </td>
                    <td className={['py-1 pr-2 leading-relaxed', cellClass(r.live.state)].join(' ')}>
                      {cellIcon(r.live.state)} {r.live.text}
                    </td>
                    {/* ★모르는 칸은 비워 둔다(§178)★ 서버가 그 자산군을 모르면 아무 말도 하지 않는다. */}
                    {hasQuoteColumn && (
                      <td className={['py-1 leading-relaxed', r.quote ? cellClass(r.quote.state) : ''].join(' ')}>
                        {r.quote ? `${cellIcon(r.quote.state)} ${r.quote.text}` : ''}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
            {/* ★검증됐다고 말하지 않는다(§178)★ 이 표는 '주문이 전송되는 경로가 있는가' 다. */}
            <p className="mt-2 text-xxs text-slate-500 leading-relaxed">
              「전송됩니다」는 주문이 나가는 경로가 있다는 뜻입니다 — 실제 체결은 증권사·거래소 계좌 상태와 장 시간에 따릅니다.
            </p>
          </div>
        )}
      </div>

      {/* ② 소분류 */}
      {category && (
        <div>
          {stepLabel(2, category.id === 'coin' ? '현물 / 선물' : '국내 / 해외')}
          <div className="grid grid-cols-2 gap-2">
            {category.subs.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => pickSub(s.id)}
                className={[
                  'py-2.5 rounded-lg border transition-all text-center relative',
                  value.subId === s.id
                    ? 'bg-blue-600/20 border-blue-500 text-blue-200 font-semibold'
                    : 'bg-navy-950 border-navy-600 text-slate-400 hover:border-navy-500 hover:text-slate-300',
                  !s.ready ? 'opacity-70' : '',
                ].join(' ')}
              >
                <span className="text-sm">{s.icon} {s.label}</span>
                {!s.ready && (
                  <span className="ml-1 text-xxs text-warn">· 준비중</span>
                )}
              </button>
            ))}
          </div>
          {/* 소분류 고지 — ★ready 여부와 무관하게 note 가 있으면 반드시 보여 준다★
              종전에는 `!sub.ready` 일 때만 그려서, ready=true 인 국내 선물·옵션의
              「실주문 미전송」 경고가 화면에 한 번도 닿지 않았다(2026-09-06 실측). */}
          {notice && (
            <p className={[
              'mt-2 text-xxs rounded-lg px-3 py-2 leading-relaxed',
              notice.kind === 'limited'
                ? 'text-alpha-200 bg-alpha-900/40 border border-alpha-500/40'
                : 'text-warn bg-warn/10 border border-warn/25',
            ].join(' ')}>
              {notice.icon} <b>{notice.label}</b> — {notice.text}
            </p>
          )}
        </div>
      )}

      {/* ③ 거래소/증권사 */}
      {sub && sub.ready && (
        <div>
          {stepLabel(3, value.categoryId === 'stock' ? '증권사 선택' : '거래소 선택')}
          {/* auto-rows-fr — 이름 길이가 제각각(`LS증권 (이베스트)` vs `KB증권`)이라 줄마다
              높이가 갈렸다. 배율 115%부터 첫 줄 60.6px / 둘째 줄 40.5px(145%는 75.9 / 50.5).
              줄 높이를 맞춰 칸이 어긋나 보이지 않게 한다. 폭·글자·잘림은 그대로다. */}
          <div className="grid grid-cols-3 auto-rows-fr gap-2">
            {brokers.map((b) => {
              const sup = brokerSupport(b.id)
              return (
                <button
                  key={b.id}
                  type="button"
                  disabled={!sup.selectable}
                  title={sup.selectable ? undefined : `${b.name} — ${sup.text}`}
                  onClick={() => pickBroker(b.id)}
                  className={[
                    'px-2 py-2 rounded-lg text-xs border transition-all text-center leading-tight',
                    !sup.selectable
                      ? 'bg-navy-950/60 border-navy-700 text-slate-600 cursor-not-allowed'
                      : value.brokerId === b.id
                        ? 'bg-blue-600/20 border-blue-500 text-blue-300 font-semibold'
                        : 'bg-navy-950 border-navy-600 text-slate-400 hover:border-navy-500 hover:text-slate-300',
                  ].join(' ')}
                >
                  {b.name}
                  {!sup.selectable && (
                    <span className="block text-xxs text-warn/80 mt-0.5">· {sup.badge}</span>
                  )}
                </button>
              )
            })}
          </div>
          {/* 미연동 증권사 고지 — ★없는 것을 있다고 하지 않는다(§178)★
              화면 목록에는 있지만 백엔드에 어댑터가 0건인 증권사가 있다(2026-09-06 실측).
              고르면 계좌만 만들어지고 인스턴스는 영영 시작되지 않는다. */}
          {missingNote && (
            <p className="mt-2 text-xxs rounded-lg px-3 py-2 leading-relaxed text-warn bg-warn/10 border border-warn/25">
              {missingNote.icon} <b>{missingNote.label}</b> — {missingNote.text}
            </p>
          )}
        </div>
      )}

      {/* ④ 로그인(연결) 방식 + ? 상세 가이드
          ★고를 것이 없으면 묻지 않는다(BACKLOG ㋐-2ᵃ¹ᵃ‴¹ᵐ¹)★ 백엔드가
          `connection_type` 을 읽지도 않는 브로커(`mock`)에 방식을 물으면, 고객은
          🔌 HTS(OCX) 를 눌러 「영웅문 설치 + Bridge 가동」 안내를 읽게 된다.
          값은 `handleBroker` 가 이미 하나뿐인 방식으로 채워 둔다. */}
      {broker && methods.length > 0 && !methodMoot && (
        <div>
          {stepLabel(4, '로그인(연결) 방식')}
          {methodNotice && (
            <p className="mb-2 text-xxs rounded-lg px-3 py-2 leading-relaxed text-warn bg-warn/10 border border-warn/25">
              {methodNotice.icon} <b>{methodNotice.label}</b> — {methodNotice.text}
            </p>
          )}
          <div className="space-y-2">
            {methods.map((mid) => {
              const m = LOGIN_METHODS[mid]
              const active = value.loginMethod === mid
              const open = guideOpen === mid
              return (
                <div key={mid}>
                  <div
                    className={[
                      'flex items-start gap-2 p-2.5 rounded-lg border transition-all cursor-pointer',
                      active ? 'bg-blue-600/15 border-blue-500' : 'bg-navy-950 border-navy-600 hover:border-navy-500',
                    ].join(' ')}
                    onClick={() => pickMethod(mid)}
                  >
                    {/* 라디오 */}
                    <span className={[
                      'mt-0.5 w-4 h-4 rounded-full border-2 shrink-0 flex items-center justify-center',
                      active ? 'border-blue-400' : 'border-navy-500',
                    ].join(' ')}>
                      {active && <span className="w-2 h-2 rounded-full bg-blue-400" />}
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className={`text-sm font-semibold ${active ? 'text-blue-200' : 'text-slate-300'}`}>
                        {m.label}
                      </div>
                      <div className="text-xxs text-slate-500 mt-0.5 leading-relaxed">{m.short}</div>
                    </div>
                    {/* ? 물음표 — 상세 가이드 토글 */}
                    <button
                      type="button"
                      title="연결 방법 자세히 보기"
                      onClick={(e) => { e.stopPropagation(); setGuideOpen(open ? '' : mid) }}
                      className={[
                        'w-5 h-5 rounded-full text-xs font-bold flex items-center justify-center shrink-0 transition-colors',
                        open ? 'bg-blue-500 text-white' : 'bg-navy-700 text-slate-300 hover:bg-navy-600',
                      ].join(' ')}
                    >
                      ?
                    </button>
                  </div>

                  {/* 상세 가이드 패널 */}
                  {open && (
                    <div className="mt-1 bg-blue-600/10 border border-blue-500/30 rounded-lg px-3 py-3">
                      <div className="text-xs font-semibold text-blue-200 mb-2">📖 {m.guideTitle}</div>
                      <ol className="space-y-1.5">
                        {m.guideSteps.map((step, i) => (
                          <li key={i} className="flex gap-2 text-xxs text-blue-100/85 leading-relaxed">
                            <span className="text-blue-400 font-bold shrink-0">{i + 1}.</span>
                            <span>{step}</span>
                          </li>
                        ))}
                      </ol>
                      {BROKER_GUIDE_URL[broker.id] && m.needsKey && (
                        <a
                          href={BROKER_GUIDE_URL[broker.id]}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="mt-2 inline-block text-xxs text-blue-300 underline hover:text-blue-200"
                        >
                          ↗ {broker.name} 발급 페이지 열기
                        </a>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

/**
 * 전략종목 이미지 업로드 (2026-07)
 *
 * 운영자가 매일 장 종료 후 '전략종목 이미지'(또는 종목명 텍스트)를 올리면
 *   → 백엔드 POST /api/ai/image-propose 가 OCR로 종목명 추출 → 종목코드 매칭 →
 *     종목별 전략 제안(실지표 파생 참고 파라미터) 산출 →
 *   → [텔레그램 발송]으로 고객에게 "N개 종목 전략 등록?" 배치 [예]/[아니오] 알림.
 *
 * OCR 엔진(pytesseract/easyocr) 미설치 환경에서는 '종목명 텍스트' 입력으로 폴백.
 *
 * ⚠️ 정직 원칙(§178): 제안값은 실지표 파생 참고 파라미터. 매수추천·수익보장·자동매매 아님.
 *    매칭 실패 종목은 제외로 명시하며 가짜 종목을 만들지 않는다.
 *    실제 등록/[예]는 고객 본인이 텔레그램에서 명시 동의할 때만.
 */
import { useRef, useState } from 'react'
import { API_BASE } from '../lib/config'
import PageHeader from '../components/ui/PageHeader'
import Button from '../components/ui/Button'

// ── 백엔드 응답 타입 (POST /api/ai/image-propose) ─────────────────────────────
interface Suggested {
  drop_pct?: number
  tiers?: number
  multiplier?: number
  take_profit_pct?: number
  stop_loss_pct?: number
}

interface ProposeItem {
  code: string
  name: string
  asset?: string
  score?: number | null
  reason?: string
  suggested?: Suggested
}

interface BroadcastResultRow {
  user_id?: number | null
  chat_id?: string
  username?: string | null
  ok?: boolean
  would_send?: boolean
  proposal_id?: string
  reason?: string
}

interface TelegramResult {
  sent?: boolean | number
  ok?: boolean
  count?: number
  reason?: string
  // 브로드캐스트(다수 고객) 집계
  mode?: 'broadcast' | 'single'
  target?: string
  dry_run?: boolean
  count_items?: number
  recipients_total?: number
  unlinked_excluded?: number
  requested_missing?: Array<number | string>
  planned?: number
  failed?: number
  results?: BroadcastResultRow[]
  [k: string]: unknown
}

type SendTarget = 'all' | 'segment' | 'users' | 'master'

interface ImageProposeResponse {
  ok: boolean
  reason?: string
  ocr_path?: string
  match_source?: string
  recognized_names?: string[]
  matched_count?: number
  excluded_count?: number
  unmatched?: string[]
  items?: ProposeItem[]
  telegram?: TelegramResult
}

// ── 다중부(멀티파트) 요청 — 공용 api 클라이언트는 JSON 전용이라 여기서 직접 처리 ──
// (토큰 키 alpha_token · Authorization Bearer 는 lib/api.ts 와 동일 규약)
async function postImagePropose(
  file: File | null,
  opts: {
    symbols?: string
    sendTelegram: boolean
    target?: SendTarget
    segment?: string
    userIds?: string
    dryRun?: boolean
  },
): Promise<ImageProposeResponse> {
  const form = new FormData()
  if (file) form.append('file', file)
  if (opts.symbols) form.append('symbols', opts.symbols)
  form.append('send_telegram', String(opts.sendTelegram))
  if (opts.target) form.append('target', opts.target)
  if (opts.segment) form.append('segment', opts.segment)
  if (opts.userIds) form.append('user_ids', opts.userIds)
  if (opts.dryRun !== undefined) form.append('dry_run', String(opts.dryRun))

  const token = localStorage.getItem('alpha_token')
  const headers: Record<string, string> = {}
  if (token) headers['Authorization'] = `Bearer ${token}`
  // Content-Type 은 지정하지 않는다 — 브라우저가 boundary 를 붙여야 함.

  const res = await fetch(`${API_BASE}/api/ai/image-propose`, {
    method: 'POST',
    headers,
    body: form,
  })

  if (!res.ok) {
    const body = await res.text().catch(() => '')
    // FastAPI 는 {detail: "..."} 형태로 에러를 준다 — 가능하면 detail 만 추출.
    let msg = body
    try {
      const j = JSON.parse(body)
      if (j?.detail) msg = typeof j.detail === 'string' ? j.detail : JSON.stringify(j.detail)
    } catch {
      /* plain text */
    }
    throw new Error(`API ${res.status}: ${msg}`)
  }
  return res.json()
}

const fmt = (n: number | null | undefined, digits = 0) =>
  n === null || n === undefined ? '-' : n.toFixed(digits)

export default function StrategyImagePropose() {
  const [file, setFile] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [symbolsText, setSymbolsText] = useState('')
  const [analyzing, setAnalyzing] = useState(false)
  const [sending, setSending] = useState(false)
  const [result, setResult] = useState<ImageProposeResponse | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [sendMsg, setSendMsg] = useState<{ ok: boolean; text: string } | null>(null)
  // ── 발송 대상 선택 (전체 / 세그먼트 / 특정 사용자 / 마스터 검증) ──
  const [target, setTarget] = useState<SendTarget>('all')
  const [segment, setSegment] = useState('')
  const [userIds, setUserIds] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)

  const onPickFile = (f: File | null) => {
    setFile(f)
    setResult(null)
    setError(null)
    setSendMsg(null)
    if (previewUrl) URL.revokeObjectURL(previewUrl)
    setPreviewUrl(f ? URL.createObjectURL(f) : null)
  }

  const canSubmit = (!!file || !!symbolsText.trim()) && !analyzing && !sending

  // ── [분석] 인식 실행 (텔레그램 발송 없음, 결과만 확인) ─────────────────────────
  const handleAnalyze = async () => {
    if (!file && !symbolsText.trim()) {
      setError('이미지를 선택하거나 종목명 텍스트를 입력하세요.')
      return
    }
    setAnalyzing(true)
    setError(null)
    setResult(null)
    setSendMsg(null)
    try {
      const res = await postImagePropose(file, {
        symbols: symbolsText.trim() || undefined,
        sendTelegram: false,
      })
      setResult(res)
      if (!res.ok) setError(res.reason || '인식/매칭 결과가 없습니다.')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setAnalyzing(false)
    }
  }

  // ── [텔레그램 발송/미리보기] 대상 고객에게 배치 확인 [예]/[아니오] 발송 ───────────
  //  dryRun=true 면 실제 발송 없이 '대상 수'만 미리보기(§178: 발송 위조 금지).
  const runSend = async (dryRun: boolean) => {
    if (!file && !symbolsText.trim()) return
    setSending(true)
    setSendMsg(null)
    try {
      const res = await postImagePropose(file, {
        symbols: symbolsText.trim() || undefined,
        sendTelegram: true,
        target,
        segment: target === 'segment' ? segment.trim() || undefined : undefined,
        userIds: target === 'users' ? userIds.trim() || undefined : undefined,
        dryRun,
      })
      setResult(res)
      const tg = res.telegram

      // 단건(특정 chat) 경로
      if (tg?.mode === 'single') {
        if (tg.sent) {
          const cnt = tg.count ?? res.matched_count ?? 0
          setSendMsg({ ok: true, text: `특정 chat 으로 ${cnt}개 종목 배치 확인 발송 완료.` })
        } else {
          setSendMsg({ ok: false, text: tg.reason || '텔레그램 발송 실패 (봇 토큰/chat_id/네트워크 확인).' })
        }
        return
      }

      // 브로드캐스트(다수 고객) 경로 — 정직 집계
      const total = tg?.recipients_total ?? 0
      const unlinked = tg?.unlinked_excluded ?? 0
      const excl = unlinked > 0 ? ` · 미연결 제외 ${unlinked}명` : ''
      if (tg?.dry_run) {
        if (total > 0) {
          setSendMsg({
            ok: true,
            text: `[미리보기] 발송 대상 ${total}명(연결된 고객)${excl}. 실제 발송은 아직 하지 않았습니다. [발송]을 누르면 전송됩니다.`,
          })
        } else {
          setSendMsg({
            ok: false,
            text: `[미리보기] 발송 대상(연결된 고객)이 0명입니다${excl}. ${tg?.reason || '고객이 앱에서 텔레그램 연결을 완료해야 대상에 포함됩니다.'}`,
          })
        }
        return
      }

      const sent = typeof tg?.sent === 'number' ? tg.sent : 0
      const failed = tg?.failed ?? 0
      if (sent > 0) {
        setSendMsg({
          ok: true,
          text: `${sent}명에게 배치 확인 발송 완료${failed > 0 ? ` · 실패 ${failed}명` : ''}${excl}. 고객이 [예] 누르면 본인 계정에 일괄 등록됩니다.`,
        })
      } else {
        setSendMsg({
          ok: false,
          text: total === 0
            ? `발송 대상(연결된 고객)이 0명입니다${excl}. ${tg?.reason || ''}`
            : `발송 실패 ${failed}명 (봇 토큰/네트워크 확인).`,
        })
      }
    } catch (e) {
      setSendMsg({ ok: false, text: e instanceof Error ? e.message : String(e) })
    } finally {
      setSending(false)
    }
  }

  const handlePreview = () => runSend(true)
  const handleSendTelegram = () => runSend(false)

  const items = result?.ok ? result.items ?? [] : []

  return (
    <div className="p-6 min-h-screen">
      <PageHeader
        icon="🖼️"
        title="전략종목 이미지 업로드"
        subtitle="종목명 이미지(또는 텍스트) → OCR 인식·종목 매칭 → 제안전략 산출 → 고객 텔레그램으로 배치 등록 확인 발송"
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* ── 좌: 입력 ── */}
        <section className="bg-alpha-surface border border-alpha-border rounded-xl shadow-card p-5 space-y-4">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">① 종목 입력</h2>

          {/* 이미지 선택 */}
          <div>
            <label className="text-xxs text-slate-500 mb-1.5 block font-semibold uppercase tracking-wider">
              종목명 이미지
            </label>
            <div
              onClick={() => fileInputRef.current?.click()}
              className="border border-dashed border-navy-600 hover:border-accent rounded-xl p-4 text-center cursor-pointer transition-colors bg-navy-950/50"
            >
              {previewUrl ? (
                <img src={previewUrl} alt="미리보기" className="max-h-52 mx-auto rounded-lg" />
              ) : (
                <div className="text-slate-500 text-xs py-6">
                  클릭하여 이미지 선택 (종목명이 보이는 캡처/사진)
                </div>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => onPickFile(e.target.files?.[0] ?? null)}
              />
            </div>
            {file && (
              <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400">
                <span className="truncate">{file.name}</span>
                <button onClick={() => onPickFile(null)} className="text-slate-500 hover:text-loss shrink-0 ml-2">
                  제거
                </button>
              </div>
            )}
          </div>

          {/* 텍스트 폴백 */}
          <div>
            <label className="text-xxs text-slate-500 mb-1.5 block font-semibold uppercase tracking-wider">
              종목명 텍스트{' '}
              <span className="text-slate-600 normal-case">(OCR 미설치/보정용 — 줄바꿈·쉼표 구분)</span>
            </label>
            <textarea
              value={symbolsText}
              onChange={(e) => setSymbolsText(e.target.value)}
              placeholder={'예)\n삼성전자\nSK하이닉스\nNAVER'}
              rows={4}
              className="w-full bg-navy-950 border border-navy-600 rounded-lg px-3 py-2 text-xs text-slate-200 placeholder-slate-600 focus:outline-none focus:border-accent resize-none"
            />
          </div>

          <Button variant="primary" fullWidth loading={analyzing} disabled={!canSubmit} onClick={handleAnalyze}>
            {analyzing ? '분석 중…' : '🔎 분석'}
          </Button>

          <p className="text-[10px] text-slate-500 leading-relaxed border-t border-navy-800 pt-3">
            ⚠️ 인식된 종목은 매수 추천이 아니며, 투자 판단과 그 결과(수익·손실)의 책임은 투자자 본인에게 있습니다.
            제안값은 실지표에서 파생한 참고 파라미터로, 자동매매·투자자문·수익보장이 아닙니다.
            고객이 텔레그램에서 [예]로 명시 동의할 때만 예약이 등록됩니다.
          </p>
        </section>

        {/* ── 우: 결과 ── */}
        <section className="bg-alpha-surface border border-alpha-border rounded-xl shadow-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">② 인식 결과</h2>
            {result?.ok && (
              <span className="text-xs text-slate-300">
                <b className="text-accent-bright">{result.matched_count ?? items.length}개 매칭</b>
                {(result.excluded_count ?? 0) > 0 && (
                  <span className="text-slate-500"> · 제외 {result.excluded_count}개</span>
                )}
              </span>
            )}
          </div>

          {/* 에러 */}
          {error && (
            <div className="bg-warn/10 border border-warn/30 rounded-lg px-3 py-2 text-[11px] text-warn leading-relaxed">
              {error}
              {result?.recognized_names && result.recognized_names.length > 0 && (
                <div className="mt-1 text-slate-400">인식된 이름: {result.recognized_names.join(', ')}</div>
              )}
            </div>
          )}

          {/* 초기 안내 */}
          {!result && !error && (
            <div className="text-slate-500 text-xs py-10 text-center">
              이미지 또는 종목명 텍스트를 입력하고 [분석]을 누르면
              <br />
              인식된 종목과 제안전략이 여기에 표시됩니다.
            </div>
          )}

          {/* 메타 (OCR 경로 / 매칭 소스) */}
          {result && (result.ocr_path || result.match_source) && (
            <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
              {result.ocr_path && (
                <span className="px-1.5 py-0.5 rounded bg-navy-800 text-slate-400">OCR: {result.ocr_path}</span>
              )}
              {result.match_source && (
                <span className="px-1.5 py-0.5 rounded bg-navy-800 text-slate-400">매칭: {result.match_source}</span>
              )}
            </div>
          )}

          {/* 매칭 종목 목록 + 제안전략 */}
          {result?.ok && items.length > 0 && (
            <div className="space-y-2 max-h-[420px] overflow-auto pr-1">
              {items.map((it) => {
                const s = it.suggested
                return (
                  <div key={it.code} className="rounded-lg border border-navy-700 bg-navy-950/40 px-3 py-2">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-semibold text-slate-100 truncate">{it.name || it.code}</span>
                        <span className="text-slate-500 font-mono text-[11px] shrink-0">{it.code}</span>
                      </div>
                      {it.score !== null && it.score !== undefined && (
                        <span className="text-[10px] text-accent-bright font-mono shrink-0 tabular-nums">
                          score {fmt(it.score, 1)}
                        </span>
                      )}
                    </div>
                    {s && (
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums">
                        <div>
                          <span className="text-slate-500">하락 </span>
                          <span className="text-slate-200">-{fmt(s.drop_pct, 1)}%</span>
                        </div>
                        <div>
                          <span className="text-slate-500">차수 </span>
                          <span className="text-slate-200">{fmt(s.tiers)}차</span>
                        </div>
                        <div>
                          <span className="text-slate-500">배수 </span>
                          <span className="text-slate-200">{fmt(s.multiplier, 1)}배</span>
                        </div>
                        <div>
                          <span className="text-slate-500">목표 </span>
                          <span className="text-profit">+{fmt(s.take_profit_pct, 1)}%</span>
                        </div>
                        <div>
                          <span className="text-slate-500">손절 </span>
                          <span className="text-loss">-{fmt(s.stop_loss_pct, 1)}%</span>
                        </div>
                      </div>
                    )}
                    {it.reason && (
                      <div className="text-slate-500 text-[10px] mt-1 truncate" title={it.reason}>
                        {it.reason}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}

          {/* 제외된 종목 (정직 표기) */}
          {result && result.unmatched && result.unmatched.length > 0 && (
            <div className="text-[10px] text-slate-500 border-t border-navy-800 pt-2 leading-relaxed">
              <span className="text-warn">매칭 실패(제외):</span> {result.unmatched.join(', ')}
              <div className="text-slate-600 mt-0.5">
                상장 종목과 매칭되지 않은 이름은 제외되며, 없는 종목을 임의로 만들지 않습니다.
              </div>
            </div>
          )}

          {/* ── 발송 ── */}
          {result?.ok && items.length > 0 && (
            <div className="border-t border-navy-800 pt-3 space-y-2">
              {/* 발송 대상 선택 */}
              <div>
                <label className="text-xxs text-slate-500 mb-1.5 block font-semibold uppercase tracking-wider">
                  발송 대상
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {([
                    ['all', '전체'],
                    ['segment', '세그먼트'],
                    ['users', '특정 사용자'],
                    ['master', '마스터 검증'],
                  ] as [SendTarget, string][]).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setTarget(val)}
                      className={
                        'px-2 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors ' +
                        (target === val
                          ? 'bg-accent/20 border-accent text-accent-bright'
                          : 'bg-navy-950 border-navy-700 text-slate-400 hover:border-navy-500')
                      }
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {target === 'segment' && (
                <input
                  value={segment}
                  onChange={(e) => setSegment(e.target.value)}
                  placeholder="라이선스 등급 (예: vip, pro, gold)"
                  className="w-full bg-navy-950 border border-navy-600 rounded-lg px-3 py-2 text-xs text-slate-200 placeholder-slate-600 focus:outline-none focus:border-accent"
                />
              )}
              {target === 'users' && (
                <input
                  value={userIds}
                  onChange={(e) => setUserIds(e.target.value)}
                  placeholder="대상 사용자 ID (쉼표/공백 구분, 예: 12, 34 56)"
                  className="w-full bg-navy-950 border border-navy-600 rounded-lg px-3 py-2 text-xs text-slate-200 placeholder-slate-600 focus:outline-none focus:border-accent"
                />
              )}

              <div className="grid grid-cols-2 gap-2">
                <Button variant="secondary" fullWidth loading={sending} disabled={sending || analyzing} onClick={handlePreview}>
                  {sending ? '확인 중…' : '👁️ 대상 미리보기'}
                </Button>
                <Button variant="primary" fullWidth loading={sending} disabled={sending || analyzing} onClick={handleSendTelegram}>
                  {sending ? '발송 중…' : `📤 발송 · ${items.length}개`}
                </Button>
              </div>
              {sendMsg && (
                <div
                  className={
                    sendMsg.ok
                      ? 'bg-green-600/10 border border-green-500/30 rounded-lg px-3 py-2 text-[11px] text-green-300 leading-relaxed'
                      : 'bg-warn/10 border border-warn/30 rounded-lg px-3 py-2 text-[11px] text-warn leading-relaxed'
                  }
                >
                  {sendMsg.text}
                </div>
              )}
              <p className="text-[10px] text-slate-500 leading-relaxed">
                발송 시 고객 텔레그램으로 “N개 종목 전략 등록하시겠습니까?” 배치 확인([예]/[아니오])이 전송됩니다.
                여기서 신규 주문은 실행되지 않으며, 고객이 [예]를 눌러야 예약매매가 등록됩니다.
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  )
}

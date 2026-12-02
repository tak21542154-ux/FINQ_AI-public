/**
 * CommunityWriteModal — 커뮤니티 글쓰기(익명) (2026-07)
 *
 * 제목·카테고리·(선택)종목태그·본문 → POST /api/community/posts.
 * 성공 시 백엔드가 AI 애널리스트 댓글을 즉시 달고 상세를 반환 → onCreated(id) 로
 * 상위(CommunityPanel)가 목록을 새로고침하고 해당 글 상세를 연다.
 *
 * ⚠️ 정직 원칙(§178) / 컴플라이언스: 익명 게시판이며 투자자문·수익보장·종목추천 단정이 아니다.
 *   금지 용어를 피하고 '시스템트레이딩' 표현만 사용한다.
 */
import { useMemo, useState } from 'react'
import {
  createCommunityPost,
  addMyCommunityPostId,
  getAuthToken,
  fetchAccountSummary,
} from '../../api/backend'
import { searchStocks } from '../../data/stocks'
import { toastSuccess, toastError } from '../Toast'
import { apiErrorText } from '../../lib/apiErrorText'
import { COMMUNITY_CATEGORY_DEFAULT, COMMUNITY_CATEGORIES } from '../../lib/communityCategories'

interface Props {
  onClose: () => void
  onCreated: (postId: number) => void
}

export default function CommunityWriteModal({ onClose, onCreated }: Props) {
  const [category, setCategory] = useState<string>(COMMUNITY_CATEGORY_DEFAULT)
  const [symbol, setSymbol] = useState('')
  const [symbolName, setSymbolName] = useState('')   // 자동완성 선택 종목명(표시용)
  const [symbolFocus, setSymbolFocus] = useState(false)
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [attaching, setAttaching] = useState(false)

  // #33: 종목 태그 자동완성 — 코드/종목명/별칭 부분일치(로컬 종목 마스터). 입력이 이미 선택 코드면 숨김.
  const suggestions = useMemo(() => {
    const q = symbol.trim()
    if (!q || (symbolName && symbol === symbol.toUpperCase() && /^\d{6}$/.test(symbol))) return []
    return searchStocks(q, 8)
  }, [symbol, symbolName])

  const pickStock = (code: string, name: string) => {
    setSymbol(code)
    setSymbolName(name)
    setSymbolFocus(false)
  }

  // #34: '자랑' 수익률 첨부 — 서버 집계(당일/누적)를 본문에 사실 그대로 삽입(§178, 수익보장 아님).
  const attachProfit = async (kind: 'daily' | 'total') => {
    if (!getAuthToken()) { toastError('로그인이 필요합니다'); return }
    setAttaching(true)
    try {
      const s = await fetchAccountSummary()
      if (!s) { toastError('수익 정보를 불러올 수 없습니다'); return }
      const rate = kind === 'daily' ? s.daily_profit_rate : s.total_profit_rate
      const amt = kind === 'daily' ? s.daily_profit : s.total_profit
      if (rate == null && amt == null) { toastError('표시할 수익 데이터가 없습니다'); return }
      const label = kind === 'daily' ? '오늘' : '누적'
      const rateStr = rate != null ? `${rate >= 0 ? '+' : ''}${rate.toFixed(2)}%` : '-'
      const amtStr = amt != null ? `${amt >= 0 ? '+' : ''}${Math.round(amt).toLocaleString('ko-KR')}원` : ''
      const line = `\n📊 ${label} 수익률 ${rateStr}${amtStr ? ` (${amtStr})` : ''}`
      setContent((c) => (c + line).trimStart())
      toastSuccess(`${label} 수익률을 본문에 첨부했습니다`)
    } catch (e) {
      toastError(`수익 정보 첨부 실패: ${apiErrorText(e, '잠시 후 다시 시도해주세요')}`)
    } finally {
      setAttaching(false)
    }
  }

  const onSubmit = async () => {
    if (!getAuthToken()) {
      toastError('로그인이 필요합니다')
      return
    }
    if (!title.trim() || !content.trim()) {
      toastError('제목과 내용을 입력하세요')
      return
    }
    setSubmitting(true)
    try {
      const post = await createCommunityPost({
        category,
        symbol: symbol.trim().toUpperCase(),
        title: title.trim(),
        content: content.trim(),
      })
      addMyCommunityPostId(post.id) // 본인글 삭제 버튼 노출용(로컬)
      toastSuccess('글이 등록됐습니다')
      onCreated(post.id)
    } catch (e) {
      toastError(`글 등록 실패: ${apiErrorText(e, '잠시 후 다시 시도해주세요')}`)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="bg-navy-900 border border-alpha-500/40 rounded-2xl w-[520px] max-w-[94vw] max-h-[90vh] flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 헤더 */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-navy-700 shrink-0">
          <div>
            <h2 className="text-base font-bold text-bright">✍️ 글쓰기</h2>
            <p className="text-[0.6875rem] text-slate-400 mt-0.5">
              익명으로 등록됩니다
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-bright hover:bg-navy-700 w-8 h-8 flex items-center justify-center rounded-lg transition-colors"
          >
            ✕
          </button>
        </div>

        {/* 본문 */}
        <div className="flex-1 overflow-auto p-5 space-y-4">
          {/* 카테고리 */}
          <div>
            <label className="text-xxs text-slate-500 mb-1.5 block font-semibold uppercase tracking-wider">
              카테고리
            </label>
            <div className="flex flex-wrap gap-2">
              {COMMUNITY_CATEGORIES.map((c) => (
                <button
                  key={c}
                  onClick={() => setCategory(c)}
                  className={[
                    'px-3 py-1.5 rounded-full text-xs transition-colors border',
                    category === c
                      ? 'bg-alpha-500 border-alpha-500 text-white font-bold'
                      : 'bg-navy-800 border-navy-600 text-slate-300 hover:border-alpha-500/60',
                  ].join(' ')}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          {/* 종목 태그(선택) — #33 자동완성(종목명/코드/별칭) */}
          <div className="relative">
            <label className="text-xxs text-slate-500 mb-1.5 block font-semibold uppercase tracking-wider">
              종목 태그 <span className="text-slate-600 normal-case">(선택 · 종목명·코드로 검색)</span>
            </label>
            <input
              value={symbolName ? `${symbolName} (${symbol})` : symbol}
              onChange={(e) => { setSymbol(e.target.value); setSymbolName(''); setSymbolFocus(true) }}
              onFocus={() => setSymbolFocus(true)}
              onBlur={() => setTimeout(() => setSymbolFocus(false), 150)}
              placeholder="예: 삼성전자, 삼성, 005930"
              className="w-full bg-navy-950 border border-navy-600 rounded-lg px-3 py-2 text-sm text-slate-200 placeholder-slate-600 focus:outline-none focus:border-alpha-500"
            />
            {symbolFocus && suggestions.length > 0 && (
              <div className="absolute z-20 left-0 right-0 mt-1 bg-navy-900 border border-navy-600 rounded-lg shadow-2xl max-h-52 overflow-auto">
                {suggestions.map((st) => (
                  <button
                    key={st.code}
                    type="button"
                    onMouseDown={(e) => { e.preventDefault(); pickStock(st.code, st.name) }}
                    className="w-full flex items-center justify-between px-3 py-2 text-left hover:bg-navy-800 border-b border-navy-800 last:border-0"
                  >
                    <span className="text-sm text-slate-200">{st.name}</span>
                    <span className="text-xxs text-slate-500 font-mono">{st.code} · {st.market}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* #34: '자랑' 카테고리 — 내 수익률 첨부(서버 집계 실데이터) */}
          {category === '자랑' && (
            <div className="flex items-center gap-2 flex-wrap bg-navy-950/60 border border-navy-700 rounded-lg px-3 py-2">
              <span className="text-xxs text-slate-400">📊 내 수익률 올리기</span>
              <button
                type="button"
                disabled={attaching}
                onClick={() => attachProfit('daily')}
                className="px-2.5 py-1 rounded-md text-xxs bg-navy-800 border border-navy-600 text-slate-200 hover:border-alpha-500 disabled:opacity-50"
              >
                오늘 수익률
              </button>
              <button
                type="button"
                disabled={attaching}
                onClick={() => attachProfit('total')}
                className="px-2.5 py-1 rounded-md text-xxs bg-navy-800 border border-navy-600 text-slate-200 hover:border-alpha-500 disabled:opacity-50"
              >
                누적 수익률
              </button>
              <span className="text-[0.5625rem] text-slate-600">본문에 실제 수익 데이터를 삽입합니다</span>
            </div>
          )}

          {/* 제목 */}
          <div>
            <label className="text-xxs text-slate-500 mb-1.5 block font-semibold uppercase tracking-wider">
              제목
            </label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={200}
              placeholder="제목을 입력하세요"
              className="w-full bg-navy-950 border border-navy-600 rounded-lg px-3 py-2 text-sm text-slate-200 placeholder-slate-600 focus:outline-none focus:border-alpha-500"
            />
          </div>

          {/* 본문 */}
          <div>
            <label className="text-xxs text-slate-500 mb-1.5 block font-semibold uppercase tracking-wider">
              내용
            </label>
            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="내용을 자유롭게 적어주세요"
              rows={7}
              className="w-full bg-navy-950 border border-navy-600 rounded-lg px-3 py-2 text-sm text-slate-200 placeholder-slate-600 focus:outline-none focus:border-alpha-500 resize-none"
            />
          </div>

          {/* 컴플라이언스 고지 (§178) */}
          <p className="text-[0.5625rem] text-slate-500 leading-tight border-t border-navy-800 pt-2">
            ⚠️ 커뮤니티는 익명 이용자 간 의견 공유 공간입니다. 특정 종목의 수익을 보장하거나
            매수/매도를 권유하는 게시물은 삼가주세요. 투자 판단과 그 결과의 책임은 본인에게 있습니다.
          </p>
        </div>

        {/* 푸터 */}
        <div className="flex items-center gap-2 px-5 py-3.5 border-t border-navy-700 shrink-0">
          <div className="flex-1" />
          <button
            onClick={onClose}
            disabled={submitting}
            className="px-4 py-2 rounded-lg bg-navy-800 hover:bg-navy-700 border border-navy-600 text-slate-300 text-sm transition-colors disabled:opacity-50"
          >
            취소
          </button>
          <button
            onClick={onSubmit}
            disabled={submitting || !title.trim() || !content.trim()}
            className="px-5 py-2 rounded-lg bg-alpha-500 hover:bg-alpha-600 text-white text-sm font-bold transition-colors disabled:opacity-50"
          >
            {submitting ? '등록 중...' : '등록하기'}
          </button>
        </div>
      </div>
    </div>
  )
}

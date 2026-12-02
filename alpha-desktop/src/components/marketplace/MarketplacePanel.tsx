/**
 * MarketplacePanel — Phase C1 전략마켓 (조건식/전략 '설정 공유' 마켓플레이스)
 *
 * 회원이 만든 조건식·전략 '설정값(템플릿)'을 둘러보고 상세 미리보기·복제하고,
 * 내 것을 공유/해제하는 목록 화면. 데이터는 전부 백엔드 /api/marketplace 실응답.
 *
 * ⚠️ 컴플라이언스:
 *   - 투자자문·매수추천·리딩이 아닌 "설정 공유" 프레임 유지 — notice 고지문 상시 노출.
 *   - 용어: 시스템 트레이딩 ('자동매매' 표기 금지). 수익보장 뉘앙스 금지.
 * §178 정직 원칙: 로딩 스켈레톤 / 오류 정직 표기 / 빈 목록 빈상태. 가짜 데이터 금지.
 */
import { useEffect, useState } from 'react'
import {
  listMarketplaceTemplatesRated, deleteMarketplaceTemplate, getAuthToken,
  type MarketplaceListRespRated, type MarketplaceTemplateItem, type MarketplaceTemplateType,
} from '../../api/backend'
import { toastSuccess, toastError } from '../Toast'
import { apiErrorText } from '../../lib/apiErrorText'
import TemplateDetailModal from './TemplateDetailModal'
import ShareTemplateModal from './ShareTemplateModal'

// 헤더 부제 — 이 패널로 무엇을 할 수 있는지(미리보고 복제) 말하는 유일한 자리다.
// `truncate` 인데 상자가 플로팅 창 폭을 따라간다(`ToolWindow.tsx:27` 최소 360px, 기본 900px).
// 최소폭이면 100%에서도 '으로 복제', 145%에서 '— 미리보고 내 것으로 복제' 가 통째로 잘리는데
// `title` 이 없어 hover 로도 못 읽었다 — 문구를 한 벌로 두고 그대로 title 에 건다.
const MARKET_SUBTITLE = '회원이 공유한 조건식·전략 설정 템플릿 — 미리보고 내 것으로 복제'

const PAGE_SIZE = 12

// 백엔드 notice 미도착(로딩/오류) 시에도 고지문은 비우지 않는다 — 기본 문구 상시.
export const DEFAULT_MARKET_NOTICE =
  '전략마켓은 회원이 만든 조건식·전략의 "설정값"을 공유하는 공간입니다. 게시물은 투자자문·매수추천·수익보장이 아니며, '
  + '복제한 설정의 사용(등록·시스템 트레이딩)과 그 결과의 책임은 투자자 본인에게 있습니다.'

export const TYPE_LABEL: Record<MarketplaceTemplateType, string> = {
  condition: '조건식',
  strategy: '전략',
}

// 자산군 표기 — 전략(asset_class 7종)과 조건식(universe: stock|coin|all) 값을 모두 수용.
// ★여기 있던 표는 PC 의 네 번째 어휘였고 `futures` 를 '해외선물' 이라 적고 있었다★
//   이 코드베이스의 `futures` 는 코인 선물이다(백엔드 unified_registry.py:94,310 이
//   CCXT 거래소로 보낸다). 이름을 새로 만들지 않고 PC 한 벌(`lib/assetClassLabel`)로
//   옮겼다 — 상세/공유 모달이 이 이름으로 import 해 오므로 재수출한다.
import { marketAssetLabel } from '../../lib/assetClassLabel'
import { marketplaceLiveOrderBlockedBadge } from '../../lib/liveOrderBlockedNotice'
export { marketAssetLabel }

function typeBadgeCls(t: MarketplaceTemplateType): string {
  return t === 'condition'
    ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
    : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
}

export default function MarketplacePanel() {
  // ── 필터/정렬/페이지 ─────────────────────────────────────────────────────
  const [type, setType] = useState<'' | MarketplaceTemplateType>('')
  const [assetClass, setAssetClass] = useState('')
  const [qInput, setQInput] = useState('')   // 입력 중 텍스트
  const [q, setQ] = useState('')             // 실제 적용된 검색어(Enter/버튼으로 확정)
  const [sort, setSort] = useState<'latest' | 'popular' | 'rating'>('latest')
  const [page, setPage] = useState(1)

  // ── 데이터 ───────────────────────────────────────────────────────────────
  const [resp, setResp] = useState<MarketplaceListRespRated | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  // ── 모달/삭제확인 ────────────────────────────────────────────────────────
  const [detailId, setDetailId] = useState<number | null>(null)
  const [shareOpen, setShareOpen] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null)
  const [deleting, setDeleting] = useState(false)

  const loggedIn = !!getAuthToken()

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError('')
    listMarketplaceTemplatesRated({
      type: type || undefined,
      asset_class: assetClass || undefined,
      q: q || undefined,
      sort,
      page,
      page_size: PAGE_SIZE,
    })
      .then((r) => { if (!cancelled) setResp(r) })
      .catch((e) => {
        if (!cancelled) {
          setResp(null)
          setError(apiErrorText(e, '잠시 후 다시 시도해주세요'))
        }
      })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [type, assetClass, q, sort, page, reloadKey])

  const items = resp?.items ?? []
  const total = resp?.total ?? 0
  const totalPages = Math.max(1, Math.ceil(total / (resp?.page_size || PAGE_SIZE)))
  const reload = () => setReloadKey((k) => k + 1)

  const applySearch = () => { setPage(1); setQ(qInput.trim()) }

  const handleUnshare = async (t: MarketplaceTemplateItem) => {
    setDeleting(true)
    try {
      await deleteMarketplaceTemplate(t.id)
      toastSuccess(`공유 해제됨 — ${t.title}`)
      setConfirmDeleteId(null)
      reload()
    } catch (e) {
      toastError(`공유 해제 실패: ${apiErrorText(e, '잠시 후 다시 시도해주세요')}`)
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="panel h-full overflow-hidden flex flex-col p-2 gap-1.5">
      {/* ── 헤더 ── */}
      <div className="flex items-center gap-2 shrink-0">
        <div className="leading-tight min-w-0">
          <div className="text-xs font-bold text-alpha-400">🏪 전략마켓</div>
          <div className="text-[0.5625rem] text-slate-500 truncate" title={MARKET_SUBTITLE}>
            {MARKET_SUBTITLE}
          </div>
        </div>
        <button
          type="button"
          disabled={!loggedIn}
          onClick={() => setShareOpen(true)}
          className="ml-auto shrink-0 px-3 py-1.5 rounded-md bg-alpha-500 hover:bg-alpha-600 text-xxs font-bold text-white disabled:opacity-50 transition-colors"
          title={loggedIn ? '내 조건식/전략 설정을 공유합니다' : '로그인 후 공유할 수 있습니다'}
        >
          + 내 설정 공유하기
        </button>
      </div>

      {/* ── 고지문 (상시 노출 — 백엔드 notice 우선, 없으면 기본 문구) ── */}
      <div className="shrink-0 rounded-md border border-warn/25 bg-warn/5 px-2.5 py-1.5">
        <p className="text-[0.5625rem] text-slate-400 leading-relaxed">⚠️ {resp?.notice || DEFAULT_MARKET_NOTICE}</p>
        {resp?.disclaimer && resp.disclaimer !== resp.notice && (
          <p className="text-[0.5625rem] text-slate-500 leading-relaxed mt-0.5">{resp.disclaimer}</p>
        )}
      </div>

      {/* ── 필터/검색/정렬 ── */}
      <div className="shrink-0 flex items-center gap-1.5 flex-wrap">
        <select
          value={type}
          onChange={(e) => { setPage(1); setType(e.target.value as '' | MarketplaceTemplateType) }}
          className="bg-navy-800 border border-navy-600 rounded px-1.5 py-1 text-xxs text-slate-300"
          title="유형 필터"
        >
          <option value="">전체 유형</option>
          <option value="condition">조건식</option>
          <option value="strategy">전략</option>
        </select>
        <select
          value={assetClass}
          onChange={(e) => { setPage(1); setAssetClass(e.target.value) }}
          className="bg-navy-800 border border-navy-600 rounded px-1.5 py-1 text-xxs text-slate-300"
          title="자산군 필터"
        >
          <option value="">전체 자산군</option>
          <option value="stock">주식</option>
          <option value="crypto">코인</option>
          <option value="futures">선물</option>
        </select>
        <div className="flex items-center flex-1 min-w-[140px] max-w-[280px]">
          <input
            value={qInput}
            onChange={(e) => setQInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') applySearch() }}
            placeholder="제목/설명 검색"
            className="flex-1 min-w-0 bg-navy-800 border border-navy-600 rounded-l px-2 py-1 text-xxs text-slate-200 placeholder:text-slate-600"
          />
          <button
            type="button"
            onClick={applySearch}
            className="px-2 py-1 rounded-r bg-navy-700 border border-l-0 border-navy-600 text-xxs text-slate-300 hover:bg-navy-600"
          >
            검색
          </button>
        </div>
        <div className="ml-auto flex items-center gap-0.5">
          {(['latest', 'popular', 'rating'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => { setPage(1); setSort(s) }}
              className={`px-2 py-1 rounded text-xxs transition-colors ${
                sort === s
                  ? 'bg-alpha-500/20 border border-alpha-500/40 text-alpha-200 font-semibold'
                  : 'bg-navy-800 border border-navy-600 text-slate-400 hover:text-slate-200'
              }`}
            >
              {s === 'latest' ? '최신순' : s === 'popular' ? '인기순' : '평점순'}
            </button>
          ))}
        </div>
      </div>

      {/* ── 목록 본문 ── */}
      <div className="flex-1 overflow-y-auto min-h-0">
        {/* 로딩 스켈레톤 */}
        {loading && (
          <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(15rem, 100%), 1fr))' }}>
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="rounded-lg border border-navy-700 bg-navy-900/50 p-2.5 animate-pulse">
                <div className="h-3 w-16 bg-navy-700 rounded mb-2" />
                <div className="h-3.5 w-3/4 bg-navy-700 rounded mb-1.5" />
                <div className="h-2.5 w-full bg-navy-800 rounded mb-1" />
                <div className="h-2.5 w-2/3 bg-navy-800 rounded" />
              </div>
            ))}
          </div>
        )}

        {/* 오류 — 정직 표기 */}
        {!loading && error && (
          <div className="min-h-full flex flex-col items-center justify-center gap-2 text-center py-10">
            <div className="text-2xl">⚠️</div>
            <div className="text-xs font-semibold text-loss">템플릿 목록을 불러오지 못했습니다</div>
            <div className="text-[0.625rem] text-slate-500 max-w-[80%] break-words">{error}</div>
            <button
              type="button"
              onClick={reload}
              className="mt-1 px-3 py-1 rounded bg-navy-800 border border-navy-600 text-xxs text-slate-300 hover:bg-navy-700"
            >
              다시 시도
            </button>
          </div>
        )}

        {/* 빈 목록 */}
        {!loading && !error && items.length === 0 && (
          <div className="min-h-full flex flex-col items-center justify-center gap-1.5 text-center py-10">
            <div className="text-3xl">🏪</div>
            <div className="text-xs font-semibold text-slate-300">
              {q || type || assetClass ? '조건에 맞는 템플릿이 없습니다' : '아직 공유된 템플릿이 없습니다'}
            </div>
            <div className="text-[0.625rem] text-slate-500">
              {q || type || assetClass
                ? '필터/검색어를 바꿔보세요.'
                : '내 조건식·전략 설정을 처음으로 공유해보세요.'}
            </div>
          </div>
        )}

        {/* 카드 그리드 */}
        {!loading && !error && items.length > 0 && (
          <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(15rem, 100%), 1fr))' }}>
            {items.map((t) => (
              <div
                key={t.id}
                onClick={() => setDetailId(t.id)}
                className="cursor-pointer rounded-lg border border-navy-700 bg-navy-900/50 hover:border-alpha-500/50 p-2.5 flex flex-col gap-1 transition-colors"
                title="클릭하면 상세 미리보기가 열립니다"
              >
                {/* ★㋿⁴¹ — 줄1 뱃지 3개는 px→rem 으로 열었다(재고 넣었다)★
                    셋 다 `shrink-0` 이고 `truncate` 형제가 없어 커지면 카드 밖으로 넘칠 수 있는
                    자리라 하네스로 쟀다(`_preview_market_trunc_*`, 6케이스 × 4배율 × px/rem ×
                    상자 2 = 96케이스). 결과: **줄1 가로 넘침 0건**. 최악(조건식·주식+코인·내 템플릿)
                    이 145% rem 에서 170.7px, 그때 카드 안쪽은 269px(탭 4열)·298px(플로팅 1열).
                    입력은 닫힌 집합만 썼다 — TYPE_LABEL 2개 · marketAssetLabel(지금은
                    `lib/assetClassLabel` 한 벌) 9개 · 아래 '내 템플릿' 리터럴. 한 벌로 옮기며
                    이름이 길어진 칸이 있지만(`해외선물`→`코인 선물`) 최악은 그대로 `주식+코인`
                    이다 — 공백은 한글 한 글자보다 좁아 5글자 최악을 넘지 않는다. 폭·`title` 은
                    안 건드렸다. */}
                <div className="flex items-center gap-1.5">
                  <span className={`px-1 rounded-sm border text-[0.5rem] font-bold shrink-0 ${typeBadgeCls(t.template_type)}`}>
                    {TYPE_LABEL[t.template_type] ?? t.template_type}
                  </span>
                  <span className="text-[0.5625rem] text-slate-500 shrink-0">{marketAssetLabel(t.asset_class)}</span>
                  {t.is_mine && (
                    <span className="ml-auto px-1 rounded-sm border border-alpha-500/40 bg-alpha-500/15 text-[0.5rem] font-bold text-alpha-300 shrink-0">
                      내 템플릿
                    </span>
                  )}
                </div>
                {/* ★열어 보기 전에 보인다★ 국내 선물·옵션 템플릿은 담아 등록해도 주문이 증권사로
                    나가지 않는다(`_LIVE_ORDER_ENABLED=False`). 종전에는 이 카드도 상세도 그 말을
                    한 마디도 안 해서, 고객이 그 사실을 처음 보는 것은 복제해 등록 폼까지 간 뒤였다.
                    판정·문구는 한 벌(`lib/liveOrderBlockedNotice`)이고, 아니면 `null` 이라 이 줄이
                    아예 안 그려진다.
                    ★줄1(뱃지 3개)에 끼워 넣지 않았다★ 그 줄은 셋 다 `shrink-0` 이고 `truncate`
                    형제가 없어 ㋿⁴¹ 에서 하네스로 재 둔 자리다(최악 145% 170.7px / 안쪽 269px).
                    거기에 7글자 뱃지를 더하면 그 실측이 무효가 되고 카드 밖으로 넘칠 수 있다 —
                    다시 재지 않아도 되게 제 줄로 뺐다(가로로 넘칠 형제가 없다). */}
                {marketplaceLiveOrderBlockedBadge(t.asset_class) && (
                  <div className="text-[0.5625rem] font-bold text-amber-300 leading-tight">
                    {marketplaceLiveOrderBlockedBadge(t.asset_class)}
                  </div>
                )}
                {/* ★이름을 한 줄로 잘라 덮지 않는다★ 종전에는 `truncate` 라 카드 안쪽 약 220px
                    (`minmax(min(15rem,100%),1fr)` − `p-2.5` 20 — 100% 에서 240px 과 같다)에
                    text-xs=14px(tailwind.config.js:101) 한글
                    **약 15자**만 보였는데, 공유 입력칸은 `maxLength={80}`(ShareTemplateModal.tsx:238)
                    이라 80자까지 들어온다. 게다가 카드 바깥 div 의 title(="클릭하면 상세 미리보기가
                    열립니다")이 hover 를 가로채 **잘린 이름을 읽을 방법이 아예 없었다.**
                    바로 아래 설명문이 쓰는 두 줄 clamp 를 그대로 쓰고(새 어휘 0개), 두 줄도 넘치는
                    긴 이름을 위해 이 요소에만 title 을 붙여 부모 안내문을 덮는다. */}
                <div
                  className="text-xs font-semibold text-slate-200 leading-snug"
                  style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}
                  title={t.title}
                >
                  {t.title}
                </div>
                {t.description && (
                  <div
                    className="text-[0.625rem] text-slate-500 leading-snug"
                    style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}
                  >
                    {t.description}
                  </div>
                )}
                {/* ★㋿⁶⁰ — ㋿⁴¹ 이 「전환 불가」로 닫았던 줄이다. 원인은 글자가 아니라 **트랙**이었다★
                    ㋿⁴¹ 의 관찰은 맞았다 — 트랙만 px 고정(`minmax(240px,1fr)`)이고 카드 `p-2.5`·
                    패널 `p-2`·`gap-2` 는 rem 이라 **배율을 올릴수록 카드 안쪽이 좁아졌다.**
                    그래서 글자만 rem 으로 바꾸면 `shrink-0` 셋(복제·평점·날짜)이 넘쳤다.
                    ㋿⁶⁰ 이 :217·:262 트랙을 `minmax(min(15rem,100%),1fr)` 로 돌려 그 원인을 없앴다.
                    `min(…,100%)` 는 장식이 아니다 — 그냥 `15rem` 이면 플로팅 창 최소폭(360)에서
                    145% 트랙 348px 이 상자 329px 을 넘어 **그리드가 가로로 19px 삐져나간다**(실측).
                    실측(`_measure_mktcard.cjs`, 상자 4 × 배율 4 × 트랙 3 × 글자 2 × 내용 3 = 288케이스):
                      · 현행 트랙 + rem 글자 = 넘침 **5건**(㋿⁴¹ 이 본 그것) · `15rem` 단독 = **3건**
                      · `min(15rem,100%)` + rem 글자 = **0/48**, 최소 여유 26.67px(플로팅최소 145% 최악)
                      · **100% 는 여섯 조합이 소수점까지 전부 동일** — 기본 화면 0픽셀 변화.
                    배율을 올리면 열이 줄고(탭1280 5→3) 카드가 넓어진다 = 큰글씨의 뜻 그대로다. */}
                <div className="mt-auto pt-1 flex items-center gap-2 text-[0.5625rem] text-slate-500">
                  <span className="truncate">👤 {t.owner_name || '익명'}</span>
                  <span className="shrink-0">📥 복제 {t.clone_count}</span>
                  {/* C2 별점 — avg 소수 1자리 + 건수. 없으면 정직하게 '평점 없음' */}
                  {t.avg_rating != null ? (
                    <span className="shrink-0 font-semibold text-amber-300">
                      ★ {Number(t.avg_rating).toFixed(1)}
                      <span className="font-normal text-slate-500"> ({t.rating_count ?? 0})</span>
                    </span>
                  ) : (
                    <span className="shrink-0 text-slate-600">평점 없음</span>
                  )}
                  <span className="ml-auto font-mono shrink-0">
                    {t.created_at ? String(t.created_at).slice(0, 10) : ''}
                  </span>
                </div>
                {/* 내 템플릿 — 공유 해제 (2단계 확인) */}
                {t.is_mine && (
                  <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                    {confirmDeleteId === t.id ? (
                      <>
                        <button
                          type="button"
                          disabled={deleting}
                          onClick={() => handleUnshare(t)}
                          className="px-2 py-0.5 rounded bg-loss/20 border border-loss/40 text-[0.625rem] font-semibold text-loss hover:bg-loss/30 disabled:opacity-50"
                        >
                          {deleting ? '해제 중...' : '해제 확인'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-0.5 rounded bg-navy-800 border border-navy-600 text-[0.625rem] text-slate-400 hover:text-slate-200"
                        >
                          취소
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(t.id)}
                        className="px-2 py-0.5 rounded bg-navy-800 border border-navy-600 text-[0.625rem] text-slate-500 hover:text-loss hover:border-loss/40"
                        title="이 템플릿의 공유를 해제합니다 (마켓에서 내림)"
                      >
                        공유 해제
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ── 페이지네이션 ── */}
      {!loading && !error && total > 0 && (
        <div className="shrink-0 flex items-center justify-center gap-2 pt-0.5">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="px-2 py-0.5 rounded bg-navy-800 border border-navy-600 text-xxs text-slate-300 hover:bg-navy-700 disabled:opacity-40"
          >
            ‹ 이전
          </button>
          <span className="text-[0.625rem] text-slate-500 font-mono">
            {page} / {totalPages} <span className="text-slate-600">(총 {total}개)</span>
          </span>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="px-2 py-0.5 rounded bg-navy-800 border border-navy-600 text-xxs text-slate-300 hover:bg-navy-700 disabled:opacity-40"
          >
            다음 ›
          </button>
        </div>
      )}

      {/* ── 상세 모달 (미리보기 + 복제 + 백테스트) ── */}
      <TemplateDetailModal
        templateId={detailId}
        onClose={() => setDetailId(null)}
        onChanged={reload}
      />

      {/* ── 공유 모달 ── */}
      {shareOpen && (
        <ShareTemplateModal
          onClose={() => setShareOpen(false)}
          onShared={() => {
            setShareOpen(false)
            setSort('latest')
            setPage(1)
            reload()
          }}
        />
      )}
    </div>
  )
}

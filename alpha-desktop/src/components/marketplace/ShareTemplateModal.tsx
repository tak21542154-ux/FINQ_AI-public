/**
 * ShareTemplateModal — 내 조건식/전략 설정을 전략마켓에 공유 (Phase C1)
 *
 * 소스 선택(내 조건식 = /api/condition 목록 · 내 예약 전략 = /api/strategies/scheduled 목록)
 * + 제목/설명 입력 → POST /api/marketplace/templates.
 *
 * ⚠️ 컴플라이언스: 공유되는 것은 '설정값'뿐(계좌·주문·수익 정보 미포함 — 백엔드가 강제).
 *   투자자문·매수추천·수익보장 표현 금지 — 안내문으로 상시 고지.
 * §178: 목록 로딩/오류/빈 상태 정직 표기. 가짜 데이터 금지.
 */
import { useEffect, useState } from 'react'
import {
  listScheduled, shareMarketplaceTemplate, getAuthToken,
  type ScheduledStrategyDto, type MarketplaceTemplateType,
} from '../../api/backend'
import { listConditions, ruleSummary, type ConditionDto } from '../condition/conditionApi'
import { conditionRuleSummaryJoin } from '../../lib/conditionRuleJoin'
import { toastSuccess, toastError } from '../Toast'
import { marketAssetLabel } from './MarketplacePanel'
import { dcaTemplateSpecShort } from '../../lib/dcaPreviewText'
import { exitSavedTpPctText } from '../../lib/exitGate'
import { apiErrorText } from '../../lib/apiErrorText'
import AutoHoldBadge from '../trading/AutoHoldBadge'
import { autoHoldApplies } from '../../lib/autoHoldNote'

export interface ShareTemplateModalProps {
  onClose: () => void
  onShared?: () => void
}

// ★`entering`·`exiting` 도 빠져 있었다(2026-09-27 · 조각 ᵈʳᵛ-ˢᵖˡⁱᵗˡᵃᵇ)★ 공유할 전략을
//   고르는 목록이라 `?? s.status` 로 내부 코드가 그대로 보였다.
const STATUS_LABEL: Record<string, string> = {
  pending_entry: '진입 대기',
  entered: '진입 완료',
  entering: '분할매수 중',
  exiting: '분할매도 중',
  paused: '일시정지',
  exited: '청산 완료',
  expired: '만료',
  cancelled: '취소',
}

// 전략 1줄 요약 — 설정 파라미터만 표기(수익 수치 아님)
function strategySummary(s: ScheduledStrategyDto): string {
  const parts: string[] = []
  parts.push(`목표 ${exitSavedTpPctText({ takeProfitPct: s.take_profit_pct })} · 손절 -${Math.abs(s.stop_loss_pct)}%`)
  if ((s.dca_max_tiers ?? 1) > 1) {
    parts.push(dcaTemplateSpecShort({ tiers: s.dca_max_tiers, dropPct: s.dca_drop_pct }))
  }
  if (s.recursive) parts.push('반복')
  return parts.join(' · ')
}

export default function ShareTemplateModal({ onClose, onShared }: ShareTemplateModalProps) {
  const [kind, setKind] = useState<MarketplaceTemplateType>('condition')

  // 소스 목록 — null=로딩 중, []=빈/실패(에러 문구 별도)
  const [conds, setConds] = useState<ConditionDto[] | null>(null)
  const [condError, setCondError] = useState('')
  const [strats, setStrats] = useState<ScheduledStrategyDto[] | null>(null)
  const [stratError, setStratError] = useState('')

  const [selCondId, setSelCondId] = useState<number | null>(null)
  const [selStratId, setSelStratId] = useState<number | null>(null)

  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const loggedIn = !!getAuthToken()

  /**
   * 고른 전략이 «자동보유선»으로 파는 전략인가.
   *
   * ★2026-09-03 배선이 이어졌다★ 직전까지는
   * `alpha-backend/app/api/routes/marketplace.py:64 STRATEGY_SETTING_FIELDS` 에
   * `auto_hold_*` 가 한 칸도 없어서, 자동보유선 전략을 공유하면 게시되는 것이
   * **엔진이 평가조차 하지 않는** `목표선(익절)/손절선` 뿐이었다
   * (`scheduled_strategy_engine.py:3002~3030` 이 자동보유선 분기에서 매 폴링 `return`).
   * 이제 그 화이트리스트에 `auto_hold_enabled`·`_first_pct`·`_step_pct`·`_scale_pct`
   * 넷이 들어가고(`auto_hold_level` 은 런타임 값이라 제외), 상세(`TemplateDetailModal`)가
   * 그 행을 보여주며, 복제하면 `StrategyForm` 프리필이 보유선을 '자동보유선' 으로 채운다.
   * ★그래도 배지는 남긴다★ 공유하는 사람은 «내가 지금 무엇을 올리는가»를 알아야 한다 —
   * 바로 위 요약 한 줄(`strategySummary`)이 여전히 저장된 TP/SL 만 말하기 때문이다.
   */
  const selectedStrat = kind === 'strategy' && selStratId != null
    ? (strats ?? []).find((s) => s.id === selStratId) ?? null
    : null
  const selectedIsAutoHold = !!selectedStrat && autoHoldApplies({
    enabled: selectedStrat.auto_hold_enabled,
    firstPct: selectedStrat.auto_hold_first_pct,
    stepPct: selectedStrat.auto_hold_step_pct,
    scalePct: selectedStrat.auto_hold_scale_pct,
    level: selectedStrat.auto_hold_level,
  })

  useEffect(() => {
    if (!loggedIn) return
    let cancelled = false
    listConditions()
      .then((r) => { if (!cancelled) { setConds(r.items); setCondError('') } })
      .catch((e) => {
        if (!cancelled) { setConds([]); setCondError(apiErrorText(e, '잠시 후 다시 시도해주세요')) }
      })
    listScheduled()
      .then((r) => { if (!cancelled) { setStrats(r); setStratError('') } })
      .catch((e) => {
        if (!cancelled) { setStrats([]); setStratError(apiErrorText(e, '잠시 후 다시 시도해주세요')) }
      })
    return () => { cancelled = true }
  }, [loggedIn])

  const selectCondition = (c: ConditionDto) => {
    setSelCondId(c.id)
    if (!title.trim()) setTitle(c.name)
  }
  const selectStrategy = (s: ScheduledStrategyDto) => {
    setSelStratId(s.id)
    if (!title.trim()) setTitle(`${s.symbol_name || s.symbol} 전략 설정`)
  }

  const handleSubmit = async () => {
    if (!getAuthToken()) { toastError('로그인이 필요합니다'); return }
    const sourceId = kind === 'condition' ? selCondId : selStratId
    if (sourceId == null) { toastError(kind === 'condition' ? '공유할 조건식을 선택해주세요' : '공유할 전략을 선택해주세요'); return }
    if (!title.trim()) { toastError('제목을 입력해주세요'); return }
    setSubmitting(true)
    try {
      await shareMarketplaceTemplate({
        title: title.trim(),
        description: description.trim() || undefined,
        source: { kind, id: sourceId },
      })
      toastSuccess('템플릿을 공유했습니다 — 전략마켓에 게시됨')
      onShared?.()
    } catch (e) {
      toastError(`공유 실패: ${apiErrorText(e, '잠시 후 다시 시도해주세요')}`)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[55] flex items-center justify-center bg-black/75 backdrop-blur-sm" onClick={onClose}>
      <div
        className="bg-navy-900 border border-navy-700 rounded-2xl w-[560px] max-w-[94vw] max-h-[88vh] flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* ── 헤더 ── */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-navy-700 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-bright">내 설정 공유하기</h2>
            <p className="text-xxs text-slate-400 mt-0.5">
              조건식 규칙·전략 파라미터 등 <b>설정값만</b> 공유됩니다 — 계좌·주문·수익 정보 미포함
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-bright hover:bg-navy-700 w-8 h-8 flex items-center justify-center rounded-lg transition-colors shrink-0"
            aria-label="닫기"
          >
            ✕
          </button>
        </div>

        {/* ── 본문 ── */}
        <div className="flex-1 overflow-auto p-5 space-y-3">
          {!loggedIn && (
            <div className="bg-warn/10 border border-warn/30 rounded-md px-2.5 py-1.5 text-xxs text-warn">
              로그인 후 공유할 수 있습니다.
            </div>
          )}

          {/* 소스 유형 탭 */}
          <div className="flex gap-1">
            {(['condition', 'strategy'] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setKind(k)}
                className={`flex-1 py-1.5 rounded-md text-xxs font-semibold transition-colors ${
                  kind === k
                    ? 'bg-alpha-500 text-white'
                    : 'bg-navy-800 border border-navy-600 text-slate-400 hover:border-alpha-500/60'
                }`}
              >
                {k === 'condition' ? '🔍 내 조건식' : '📅 내 예약 전략'}
              </button>
            ))}
          </div>

          {/* ── 소스 선택 목록 ── */}
          <div className="rounded-lg border border-navy-700 bg-navy-900/60 max-h-[15rem] overflow-y-auto">
            {kind === 'condition' ? (
              conds === null ? (
                <div className="px-3 py-4 text-center text-xxs text-slate-500 animate-pulse">조건식 목록 불러오는 중...</div>
              ) : condError ? (
                <div className="px-3 py-4 text-center text-xxs text-warn break-words">조건식 목록 조회 실패: {condError}</div>
              ) : conds.length === 0 ? (
                <div className="px-3 py-4 text-center text-xxs text-slate-500">
                  저장된 조건식이 없습니다 — 조건검색 탭에서 먼저 만들어주세요.
                </div>
              ) : (
                conds.map((c, i) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => selectCondition(c)}
                    className={`w-full text-left px-3 py-2 flex flex-col items-stretch gap-0.5 transition-colors ${i > 0 ? 'border-t border-navy-800' : ''} ${
                      selCondId === c.id ? 'bg-alpha-500/15' : 'hover:bg-navy-800/60'
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <span className={`w-3 h-3 rounded-full border shrink-0 ${
                        selCondId === c.id ? 'bg-alpha-500 border-alpha-500' : 'border-slate-600'
                      }`} />
                      {/* ★이름은 잘려도 hover 로 끝까지 읽혀야 한다★ 여기서 고르는 것은
                          **마켓플레이스에 공개할 대상**이라, 잘못 고르면 다른 조건식이 남에게 나간다.
                          이름은 사용자가 짓는 값이고 상한은 서버의 100자뿐인데(`conditionCloneName.ts`
                          CONDITION_NAME_MAX · `condition_search.py:42`), 이 칸은 `truncate` 한 줄에
                          `title` 도 없었다 — 부모 `<button>` 에도 없어 **잘린 뒤를 볼 방법이 아예 없었다.**
                          상자는 카드 `w-[560px]`(px 고정)라 배율을 올릴수록 되레 줄어든다.
                          실측(Electron·Pretendard, 프리셋 이름으로 만든 100자):
                          100% 436.9px 상자에 748.2px(42% 안 보임) · 145% 는 397.3px 에 1084.9px(63%).
                          같은 문자열을 `ConditionSearchPanel:617` 이 이미 고친 한 벌(두 줄 clamp + title)을
                          그대로 쓴다(새 어휘 0개). 폭은 안 건드린다 — 23자까지는 지금도 한 줄에 다 보인다.
                          ★같은 카드의 전략 갈래(`:229`·`:237`)는 재고 그대로 뒀다★ 종목명·요약은
                          값이 KRX 상장명과 고정 서식이라 4배율 × 굵기 2 에서 잘림 0 이었다. */}
                      <span
                        className="min-w-0 text-xxs font-semibold text-slate-200 line-clamp-2 break-words leading-snug"
                        title={c.name}
                      >{c.name}</span>
                      <span className="ml-auto text-[0.5625rem] text-slate-600 shrink-0">{marketAssetLabel(c.universe)}</span>
                    </div>
                    {/* ★규칙 요약은 hover 로 끝까지 읽을 수 있어야 한다★ 여기서 고르는 두
                        조건식은 이름이 비슷해도 규칙이 다를 수 있고, 그 차이를 말해 주는 줄은
                        이것 하나뿐이다 — 그런데 잘린 뒤를 볼 방법이 없었다(부모 `<button>` 에도
                        title 이 없다). 상자는 카드 `w-[560px]`(px 고정) − `p-5` − 목록 테두리 −
                        행 `px-3` − `pl-[18px]` 라 **100% 배율에서 492px** 이고, 규칙은
                        `ConditionSearchPanel:230` 이 **10개까지** 허용한다. 실측(Electron,
                        Pretendard): `RSI(period=14) 이하 30` 등 실제 `ruleSummary` 문자열 기준
                        규칙 3개 = 543.7px(51.7px 잘림) · 4개 = 772.5px(280.5px 잘림).
                        큰 글씨에서는 더 나빠진다 — 카드만 px 고정이라 안쪽 여백이 rem 으로
                        커지면서 상자가 145% 에서 **463.2px 로 줄어든다.**
                        폭은 안 건드린다(1~2개 규칙은 지금도 다 보이고, 줄 넘침은 0이다).
                        ★큰글씨 배율(9px→0.5625rem)의 맞바꿈을 숨기지 않는다(§178)★ 실측
                        (Electron·Pretendard 실적재, 목록 8행이라 세로 스크롤바 4px 선 상태):
                        상자는 100% 470.0px · 145% 441.2px(카드만 px 고정이라 `p-5` 가 커지며 줄어든다).
                        기본 규칙 `RSI(period=14) 이하 30` 3개(70자)는 130% 까지 전부 보이고
                        145% 에서만 65자로 준다(필요 463.3 > 칸 441.2). 잘린 뒤는 이 칸의
                        `title` 로 그대로 읽힌다 — 그래서 9px 고정 대신 13.05px 로 커지는 쪽을 택했다.
                        ★이음말은 조건식 빌더의 규칙 행 칩과 **같은 낱말**이어야 한다★ 종전에는
                        이 줄만 영문 ` AND ` 로 규칙을 이어서, 마켓플레이스에 공개할 조건식을
                        고르는 그 순간에 「규칙을 전부 만족해야 하나」를 영문 불연산자로 읽었다.
                        ★한 줄 `truncate` 라 이음말 길이가 바로 잘림이다 — 재서 바꿨다★ 실측
                        (`_measure_condsumand.cjs` · 큰글씨 네 배율 × 규칙 묶음 다섯 = 40칸 전수):
                        ` AND `(5글자)→` 및 `(3글자)로 넘침이 **40칸 전부 줄고**(늘어난 칸 0개)
                        130%·기본규칙 3개는 **잘림이 아예 사라진다**(16.7px → 0px · 칸 458px).
                        한 줄 높이는 40칸 전부 종전과 같다. */}
                    <div className="pl-[18px] text-[0.5625rem] text-slate-500 truncate" title={c.rules.map(ruleSummary).join(conditionRuleSummaryJoin())}>
                      {c.rules.map(ruleSummary).join(conditionRuleSummaryJoin())}
                    </div>
                  </button>
                ))
              )
            ) : (
              strats === null ? (
                <div className="px-3 py-4 text-center text-xxs text-slate-500 animate-pulse">예약 전략 목록 불러오는 중...</div>
              ) : stratError ? (
                <div className="px-3 py-4 text-center text-xxs text-warn break-words">전략 목록 조회 실패: {stratError}</div>
              ) : strats.length === 0 ? (
                <div className="px-3 py-4 text-center text-xxs text-slate-500">
                  등록된 예약 전략이 없습니다 — 전략매매 폼에서 먼저 등록해주세요.
                </div>
              ) : (
                strats.map((s, i) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => selectStrategy(s)}
                    className={`w-full text-left px-3 py-2 flex flex-col items-stretch gap-0.5 transition-colors ${i > 0 ? 'border-t border-navy-800' : ''} ${
                      selStratId === s.id ? 'bg-alpha-500/15' : 'hover:bg-navy-800/60'
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <span className={`w-3 h-3 rounded-full border shrink-0 ${
                        selStratId === s.id ? 'bg-alpha-500 border-alpha-500' : 'border-slate-600'
                      }`} />
                      <span className="text-xxs font-semibold text-slate-200 truncate">
                        {s.symbol_name || s.symbol}
                        <span className="ml-1 text-[0.5625rem] text-slate-600 font-mono">{s.symbol}</span>
                      </span>
                      <span className="ml-auto text-[0.5625rem] text-slate-500 shrink-0">
                        {marketAssetLabel(s.asset_class)} · {STATUS_LABEL[s.status] ?? s.status}
                      </span>
                    </div>
                    {/* ★이 칸은 `title` 이 없어도 된다 — 실측으로 확인했다★ `strategySummary` 는
                        코드로 상한이 잡힌다(물타기 회차 ≤10 · 하락 ≤50% — `StrategyForm:626-627`).
                        가장 긴 갈래(`목표 … · 손절 … · 물타기 10차(하락 0% — 1차만 실행) · 반복`, 46자)도
                        145% 에서 344.6px 로 칸 441.2px 안에 다 들어간다(여유 96.6px ≈ 7자).
                        잘리지 않으니 hover 로 되살릴 것이 없다 — 안 잘리는 칸에 `title` 을 붙이지 않는다. */}
                    <div className="pl-[18px] text-[0.5625rem] text-slate-500 truncate">{strategySummary(s)}</div>
                    {/* ★요약 한 줄이 저장된 TP/SL 만 말한다 — 자동보유선 전략에는 거짓이다★
                        예약매매 목록·전략매매 현황·전략 파라미터와 **같은 배지 한 벌**을 쓴다
                        (`AutoHoldBadge`). 꺼진 전략·구버전 서버는 침묵하므로 안 쓰는 고객
                        화면은 0픽셀도 안 바뀐다. */}
                    <div className="pl-[18px]">
                      {/* ★`compact` — 이 화면은 ⟪집는⟫ 자리다(2026-10-14)★ 전략을 ⟪읽는⟫
                          PC 세 화면(「전략」 목록·전략 상세·예약매매 패널)은 이제
                          `autoHoldNote` 문단을 글자로 적는데, 여기 줄들은
                          `text-[0.5625rem]`·`truncate` 로 한 줄씩 서 있고 공유할
                          템플릿은 아직 안 돌아 `auto_hold_level` 이 0 이라 그 문단이
                          「되밀림 전량청산선은 없습니다」 로 끝난다 — ★집는 데 도움 0★.
                          이 한 곳만 종전 그대로다(이 줄은 0픽셀 바뀜). */}
                      <AutoHoldBadge s={s} compact />
                    </div>
                  </button>
                ))
              )
            )}
          </div>

          {/* ── 제목/설명 ── */}
          <div className="space-y-1.5">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="템플릿 제목 (예: RSI 과매도 + 거래량 급증 조건)"
              maxLength={80}
              className="w-full bg-navy-800 border border-navy-600 rounded-md px-2.5 py-1.5 text-xs text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-alpha-500"
            />
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="설명 (선택) — 어떤 설정인지 소개해주세요. 수익 보장·매수 추천 표현은 게시가 제한될 수 있습니다."
              rows={3}
              maxLength={500}
              className="w-full bg-navy-800 border border-navy-600 rounded-md px-2.5 py-1.5 text-xxs text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-alpha-500 resize-none"
            />
          </div>
        </div>

        {/* ── 고지 + 액션 ── */}
        <div className="px-5 py-3 border-t border-navy-700 shrink-0 space-y-2.5">
          {selectedIsAutoHold && (
            <div className="bg-warn/10 border border-warn/30 rounded-md px-2.5 py-1.5 text-xxs text-warn leading-relaxed">
              고른 전략은 <b>자동보유선</b>으로 파는 전략입니다 — 위 요약 한 줄은 저장된
              목표선·손절선만 말하지만, 게시본에는 <b>자동보유선 설정(첫 목표·상향 스텝·
              매도 비중)이 함께 담깁니다.</b> 복제한 회원의 전략 폼도 자동보유선으로 채워집니다.
            </div>
          )}
          <p className="text-[0.625rem] text-slate-500 leading-relaxed">
            ⚠️ 공유 템플릿은 투자자문·매수추천·수익보장이 아닌 <b>설정 공유</b>입니다.
            다른 회원이 복제한 설정의 사용과 그 결과의 책임은 각 투자자 본인에게 있습니다.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-navy-800 hover:bg-navy-700 border border-navy-600 text-slate-300 text-xs rounded-lg transition-colors"
            >
              취소
            </button>
            <button
              type="button"
              disabled={submitting || !loggedIn}
              onClick={handleSubmit}
              className="px-5 py-2 bg-alpha-500 hover:bg-alpha-600 text-white text-xs font-bold rounded-lg transition-colors disabled:opacity-50"
            >
              {submitting ? '공유 중...' : '공유하기'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

/**
 * AccessibilitySettings — 접근성 설정 모달 (Phase D3: 큰글씨 · 색약 모드 · 라이트/다크 테마)
 *
 * 고령 투자자 배려. 모든 변경은 재시작 없이 즉시 적용되어 화면 전체가 미리보기가 되고,
 * localStorage(useAccessibilityStore) 영속으로 재시작 후에도 유지된다.
 *
 * 적용 범위:
 *  - 글자 크기: html root font-size % 스케일 → tailwind rem 파생 값(text-*, 여백 등) 일괄 확대
 *  - 색약 모드: profit/loss CSS 변수 스왑 → 텍스트·뱃지·카드·버튼의 손익 색 전환
 *    (캔버스 차트의 캔들·잔량바 색은 CSS 가 닿지 않아 기본색(빨강/파랑) 유지)
 *  - 테마: html.light 토글 → navy/slate 계열 CSS 변수를 라이트 팔레트로 스왑(기본 다크)
 *    (캔버스 차트 배경·격자는 다크 기준 그대로 — 라이트에서도 차트 영역은 어둡게 남는다)
 *
 * 진입점: TitleBar 의 [👁 접근성] 버튼 (로그인 화면에서도 사용 가능)
 */
import { useState } from 'react'
import {
  useAccessibilityStore, FONT_SCALE_OPTIONS, THEME_OPTIONS,
  type FontScale, type ThemeMode,
} from '../../store/useAccessibilityStore'
import { useLayoutStore } from '../../store/useLayoutStore'
// 조각 ⓑ-3ᵖᶜ — 이 PC 에 7일간 담아 두는 오류 기록을, 게시판 글쓰기로 들어가지 않고도
// 여기서 보고 지운다. 무엇을 말할지·무엇을 지울지는 전부 `lib/recentErrors` 의 순수
// 규칙이 정한다(폰의 설정 화면과 같은 한 벌).
import {
  recentErrors,
  mergeRecentErrorsByText,
  recentErrorStoredValue,
  recentErrorSettingsBody,
  recentErrorClearConfirm,
  recentErrorClearedNote,
  type RecentError,
} from '../../lib/recentErrors'

// 글자 크기 라디오 버튼 (선택=크림슨)
function ScaleRadio({ active, label, sub, onClick }: {
  active: boolean; label: string; sub: string; onClick: () => void
}) {
  return (
    <button
      type="button" role="radio" aria-checked={active} onClick={onClick}
      className={`flex-1 px-2 py-2.5 rounded-lg border text-center transition-colors ${
        active
          ? 'bg-alpha-500 border-alpha-500 text-white'
          : 'bg-navy-800 border-navy-600 text-slate-300 hover:border-alpha-500/60'
      }`}
    >
      <div className="text-sm font-bold leading-tight">{label}</div>
      <div className={`text-xxs mt-0.5 ${active ? 'text-white/80' : 'text-slate-500'}`}>{sub}</div>
    </button>
  )
}

export default function AccessibilityModal({ onClose }: { onClose: () => void }) {
  const fontScale = useAccessibilityStore((s) => s.fontScale)
  const colorblind = useAccessibilityStore((s) => s.colorblind)
  const theme = useAccessibilityStore((s) => s.theme)
  const boldText = useAccessibilityStore((s) => s.boldText)
  const reduceMotion = useAccessibilityStore((s) => s.reduceMotion)
  const setFontScale = useAccessibilityStore((s) => s.setFontScale)
  const setColorblind = useAccessibilityStore((s) => s.setColorblind)
  const setTheme = useAccessibilityStore((s) => s.setTheme)
  const setBoldText = useAccessibilityStore((s) => s.setBoldText)
  const setReduceMotion = useAccessibilityStore((s) => s.setReduceMotion)
  const reset = useAccessibilityStore((s) => s.reset)
  // #26: 레이아웃 설정을 이 '설정' 모달에서 함께 진입(별도 버튼 통합).
  const setShowLayoutModal = useLayoutStore((s) => s.setShowLayoutModal)

  /* ── 이 PC 에 담긴 오류 기록 (조각 ⓑ-3ᵖᶜ) ─────────────────────────────
     ★왜 설정에도 있어야 하나★ [지우기]·[본문에 붙이기] 는 여태 「오류신고·건의」
     **글쓰기 칸에만** 있었다(`SupportBoardPanel` — 그 밖 호출부 0곳, grep 실측).
     글을 쓸 생각이 없는 고객은 제 PC 에 무엇이 7일간 담겨 있는지 볼 길도, 치울
     길도 없었다. 폰은 앞 회차(`81d7ffeca`)에 설정에 달았고 PC 만 남아 있었다. */
  /* ★같은 문장은 한 줄로 모아서 본다 (조각 ⓐ-1ᵃ¹′)★ 담긴 줄은 다듬기 전 원문으로
     묶여 있어(`crashLogEntry`) **똑같은 문장이 두 줄**로 나왔고, 각각 한 번씩인 것처럼
     보였다. 멈춘 화면은 이미 문장으로 모아 세므로(`crashRepeatCount`) 숫자가 어긋났다.
     담는 규칙은 안 건드린다 — 여기서 모아 읽는다(`mergeRecentErrorsByText`). */
  const [errItems, setErrItems] = useState<RecentError[]>(() =>
    mergeRecentErrorsByText(recentErrors.list()),
  )
  const [errOpen, setErrOpen] = useState(false)
  const [errConfirmClear, setErrConfirmClear] = useState(false)
  const [errClearedNote, setErrClearedNote] = useState<string | null>(null)

  /**
   * ★누를 때 다시 읽는다★ 모달을 연 뒤에 뜬 오류가 있을 수 있다. 「없음」이라고
   * 적힌 줄을 눌렀는데 실제로는 담겨 있으면, 그게 거짓말이 된다.
   */
  const toggleErrors = () => {
    const next = !errOpen
    if (next) setErrItems(mergeRecentErrorsByText(recentErrors.list()))
    setErrOpen(next)
    setErrConfirmClear(false)
  }

  /**
   * ★되묻고 나서만 지운다★ 서버에 없는 기록이라 되돌릴 수 없다
   * (§178 — 「휴지통으로 갑니다」 같은 말을 지어내지 않는다).
   * ★여기엔 본문이 없다★ 글쓰기 칸이 아니므로 「본문에 붙인 것」 이야기를 꺼내지
   * 않는다(`recentErrorClearedNote` 의 둘째 값이 `false` 인 이유다).
   */
  const clearErrors = () => {
    const cleared = errItems.length
    recentErrors.clear()
    setErrItems([])
    setErrConfirmClear(false)
    setErrClearedNote(recentErrorClearedNote(cleared, false))
  }

  const errClearConfirm = recentErrorClearConfirm(errItems)

  // 재사용 토글 스위치
  const Toggle = ({ on, onClick, title }: { on: boolean; onClick: () => void; title: string }) => (
    <button
      type="button" role="switch" aria-checked={on} onClick={onClick} title={title}
      className={`relative shrink-0 w-11 h-6 rounded-full transition-colors ${on ? 'bg-alpha-500' : 'bg-navy-600'}`}
    >
      <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-5' : ''}`} />
    </button>
  )

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />

      <div className="relative z-10 w-[27.5rem] max-h-[92vh] flex flex-col bg-navy-900 border border-navy-700 rounded-2xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-3.5 border-b border-navy-700 shrink-0">
          <h2 className="text-base font-bold text-bright">⚙ 설정 (화면 · 접근성)</h2>
          <button
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-full text-slate-500 hover:text-slate-200 hover:bg-navy-700 transition-colors"
          >✕</button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-auto px-6 py-5 space-y-6">
          {/* ── 화면 배치(레이아웃) — #26 이 설정 모달에서 함께 진입 ─────────── */}
          <section>
            <div className="text-xs font-semibold text-alpha-300 mb-2">화면 배치</div>
            <button
              type="button"
              onClick={() => { setShowLayoutModal(true); onClose() }}
              className="w-full flex items-center justify-between px-3 py-2.5 rounded-lg bg-navy-800 hover:bg-navy-700 border border-navy-600 text-sm text-slate-200 transition-colors"
            >
              <span>🗔 워크스페이스 레이아웃 (패널 구성·크기)</span>
              <span className="text-slate-500">›</span>
            </button>
          </section>

          {/* ── 데이터 — 이 PC 에 담긴 오류 기록 (조각 ⓑ-3ᵖᶜ) ─────────────
              ★담긴 것이 없어도 줄을 그린다★ 게시판 글쓰기 칸에서는 「붙일 것이 있을
              때만」 그리는 것이 맞지만, 설정은 「내 PC 에 무엇이 담겨 있나」를 보러
              오는 자리다 — 안 그리면 「없다」와 「이 앱은 그런 것을 안 보여 준다」를
              구별할 수 없다(`recentErrorStoredValue`). */}
          <section>
            <div className="text-xs font-semibold text-alpha-300 mb-2">데이터</div>
            <button
              type="button"
              aria-expanded={errOpen}
              onClick={toggleErrors}
              className="w-full flex items-center justify-between px-3 py-2.5 rounded-lg bg-navy-800 hover:bg-navy-700 border border-navy-600 text-sm text-slate-200 transition-colors"
            >
              <span>🐞 이 PC 에 담긴 오류 기록</span>
              <span className="flex items-center gap-2">
                <span className="text-xxs text-slate-400">{recentErrorStoredValue(errItems)}</span>
                <span className="text-slate-500">{errOpen ? '⌄' : '›'}</span>
              </span>
            </button>

            {errOpen && (
              <div className="mt-2 px-3 py-2.5 rounded-lg bg-navy-800/60 border border-navy-700">
                {/* 몇 건인지가 아니라 **무엇이 담겨 있는지**를 그대로 보여 준다.
                    줄을 고르고 자르는 규칙은 `recentErrorBlock` 이 이미 정한 것을 쓴다. */}
                <div className="max-h-40 overflow-auto whitespace-pre-wrap break-words text-[0.625rem] text-slate-400 leading-relaxed font-mono">
                  {recentErrorSettingsBody(errItems)}
                </div>

                {/* ★지울 것이 없으면 손잡이 자체를 안 그린다★ */}
                {errClearConfirm && !errConfirmClear && (
                  <div className="mt-2 flex justify-end">
                    <button
                      type="button"
                      onClick={() => setErrConfirmClear(true)}
                      className="px-2.5 py-1 rounded border border-navy-600 text-xxs text-slate-400 hover:text-slate-200 hover:border-slate-500"
                    >지우기</button>
                  </div>
                )}

                {/* ★되돌릴 수 없다★ 한 번 더 묻고, 무엇이 사라지는지 그대로 적는다 */}
                {errClearConfirm && errConfirmClear && (
                  <div className="mt-2 pt-2 border-t border-navy-700 flex items-start gap-2">
                    <div className="flex-1 min-w-0 text-[0.625rem] text-slate-400 leading-relaxed">
                      {errClearConfirm}
                    </div>
                    <button
                      type="button"
                      onClick={() => setErrConfirmClear(false)}
                      className="shrink-0 px-2.5 py-1 rounded border border-navy-600 text-xxs text-slate-400 hover:text-slate-200"
                    >그만두기</button>
                    <button
                      type="button"
                      onClick={clearErrors}
                      className="shrink-0 px-2.5 py-1 rounded border border-alpha-500/60 text-xxs text-alpha-300 hover:text-bright hover:bg-alpha-600/20"
                    >지웁니다</button>
                  </div>
                )}

                {/* 지운 뒤에 남기는 한 줄 — 지운 것이 없으면 애초에 `null` 이다 */}
                {errClearedNote && (
                  <div className="mt-2 text-[0.625rem] text-slate-500 leading-relaxed">{errClearedNote}</div>
                )}
              </div>
            )}
          </section>

          {/* ── 글자 크기 ─────────────────────────────────────── */}
          <section>
            <div className="text-xs font-semibold text-alpha-300 mb-2">글자 크기</div>
            <div role="radiogroup" aria-label="글자 크기" className="flex gap-2">
              {FONT_SCALE_OPTIONS.map((o) => (
                <ScaleRadio
                  key={o.value}
                  active={fontScale === o.value}
                  label={o.label}
                  sub={o.sub}
                  onClick={() => setFontScale(o.value as FontScale)}
                />
              ))}
            </div>
            {/* 미리보기 — root font-size 스케일이라 이 문장 자체가 즉시 커진다 */}
            <div className="mt-2.5 px-3 py-2.5 rounded-lg bg-navy-800 border border-navy-700">
              <div className="text-xxs text-slate-500 mb-1">미리보기</div>
              <div className="text-sm text-slate-100">
                오늘의 평가손익 <span className="text-profit font-bold font-mono">+5.2%</span> · 시스템 트레이딩 대기 중
              </div>
            </div>
          </section>

          {/* ── 화면 테마 (다크/라이트) ───────────────────────── */}
          <section>
            <div className="text-xs font-semibold text-alpha-300 mb-2">화면 테마</div>
            <div role="radiogroup" aria-label="화면 테마" className="flex gap-2">
              {THEME_OPTIONS.map((o) => (
                <ScaleRadio
                  key={o.value}
                  active={theme === o.value}
                  label={o.label}
                  sub={o.sub}
                  onClick={() => setTheme(o.value as ThemeMode)}
                />
              ))}
            </div>
            {/* 미리보기 — navy/slate 변수 참조라 테마 전환 즉시 이 카드 자체가 바뀐다 */}
            <div className="mt-2.5 px-3 py-2.5 rounded-lg bg-navy-800 border border-navy-700">
              <div className="text-xxs text-slate-500 mb-1">미리보기</div>
              <div className="text-sm text-slate-100">
                패널 배경과 <span className="text-bright font-bold">본문 글자</span> 색이 함께 바뀝니다
              </div>
            </div>
            <div className="mt-2 text-xxs text-slate-500 leading-relaxed">
              ※ 차트 영역(캔들·호가 잔량 막대)은 라이트 테마에서도 어두운 배경이 유지됩니다.
            </div>
          </section>

          {/* ── 색약 모드 ─────────────────────────────────────── */}
          <section>
            <div className="flex items-center justify-between mb-2">
              <div>
                <div className="text-xs font-semibold text-alpha-300">색약 모드</div>
                <div className="text-xxs text-slate-500 mt-0.5">
                  수익/손실 색을 적록색약도 구분하기 쉬운 주황/하늘색으로 바꿉니다
                </div>
              </div>
              {/* 토글 스위치 */}
              <button
                type="button" role="switch" aria-checked={colorblind}
                onClick={() => setColorblind(!colorblind)}
                className={`relative shrink-0 w-11 h-6 rounded-full transition-colors ${
                  colorblind ? 'bg-alpha-500' : 'bg-navy-600'
                }`}
                title={colorblind ? '색약 모드 끄기' : '색약 모드 켜기'}
              >
                <span
                  className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                    colorblind ? 'translate-x-5' : ''
                  }`}
                />
              </button>
            </div>
            {/* 색 견본 — profit/loss 토큰을 그대로 써서 토글 즉시 색이 바뀐다 */}
            <div className="flex gap-2">
              <span className="flex-1 text-center px-3 py-2 rounded-lg bg-profit/10 border border-profit/30 text-profit text-sm font-bold font-mono">
                수익 +5.2%
              </span>
              <span className="flex-1 text-center px-3 py-2 rounded-lg bg-loss/10 border border-loss/30 text-loss text-sm font-bold font-mono">
                손실 -3.1%
              </span>
            </div>
            <div className="mt-2 text-xxs text-slate-500 leading-relaxed">
              ※ 차트의 캔들·호가 잔량 막대 색은 거래소 표준(빨강/파랑)이 그대로 유지됩니다.
            </div>
          </section>

          {/* ── 굵은 글씨 (#24) ───────────────────────────────── */}
          <section>
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-semibold text-alpha-300">굵은 글씨</div>
                <div className="text-xxs text-slate-500 mt-0.5">본문 글자를 더 굵게 표시해 가독성을 높입니다</div>
              </div>
              <Toggle on={boldText} onClick={() => setBoldText(!boldText)} title={boldText ? '굵은 글씨 끄기' : '굵은 글씨 켜기'} />
            </div>
          </section>

          {/* ── 모션 줄이기 (#24) ─────────────────────────────── */}
          <section>
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-semibold text-alpha-300">모션 줄이기</div>
                <div className="text-xxs text-slate-500 mt-0.5">화면 전환·깜빡임 애니메이션을 최소화합니다(어지러움 완화)</div>
              </div>
              <Toggle on={reduceMotion} onClick={() => setReduceMotion(!reduceMotion)} title={reduceMotion ? '모션 줄이기 끄기' : '모션 줄이기 켜기'} />
            </div>
          </section>

          <div className="text-xxs text-slate-500">
            설정은 즉시 적용되며, 프로그램을 다시 실행해도 유지됩니다.
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-3.5 border-t border-navy-700 bg-navy-950/50 shrink-0">
          <button
            onClick={reset}
            className="px-3 py-2 text-xxs text-slate-500 hover:text-slate-300 transition-colors"
          >🔄 기본값 복원</button>
          <button
            onClick={onClose}
            className="px-6 py-2 text-xs font-bold rounded-lg bg-alpha-500 hover:bg-alpha-600 text-white transition-colors"
          >확인</button>
        </div>
      </div>
    </div>
  )
}

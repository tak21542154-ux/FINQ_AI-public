/**
 * FactInterpText — 서버가 문장 앞에 붙여 보내는 `[사실]`/`[해석]` 을 블록으로 갈라 그린다.
 *
 * ★한 벌로 두는 이유★ 같은 라벨 규약을 쓰는 화면이 둘이다 —
 * 통합 대시보드 「AI 조언」(`UnifiedDashboard.tsx`, `ai_insights.py`) 과
 * 매매화면 테마 창 「AI 분석」(`ThemePanel.tsx`, `market.py:502` — 조언 쪽 한 벌을
 * 그대로 쓴다고 서버에 적혀 있다). 표시를 두 벌로 두면 한쪽만 고쳐져 갈린다.
 *
 * ★파싱이 어긋나도 글자는 안 사라진다★ 라벨이 없으면 `plain` 한 덩어리로 원문을
 * 그대로 그린다(`splitFactInterp` 의 fallback). 구버전 서버가 라벨 없이 보내도
 * 고객 화면은 예전과 같다.
 */
import { splitFactInterp, KIND_BADGE, type FactInterpKind } from '../../lib/factInterpBlocks'

const BADGE_CLASS: Record<FactInterpKind, string> = {
  fact: 'bg-slate-700/60 text-slate-200 border-slate-500',
  interp: 'bg-warn/15 text-warn border-warn/40',
  plain: '',
}
const BADGE_TITLE: Record<FactInterpKind, string> = {
  fact: '보유 데이터에서 그대로 읽었거나 산수만 한 값입니다.',
  interp: '위 값을 근거로 핀큐AI 규칙이 내린 분류입니다 — 예측이나 투자자문이 아닙니다.',
  plain: '',
}

export interface FactInterpTextProps {
  text: string | null | undefined
  /** 바깥 컨테이너에 얹을 클래스(레이아웃 용). */
  className?: string
  /**
   * 본문 글자 클래스. 화면마다 글자 크기·색이 다르다 —
   * 대시보드는 `text-xs text-slate-300`, 테마 창은 `text-xxs text-slate-200`.
   */
  textClassName?: string
}

export default function FactInterpText({
  text,
  className = '',
  textClassName = 'text-xs text-slate-300',
}: FactInterpTextProps) {
  const blocks = splitFactInterp(text)
  if (blocks.length === 0) return null
  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      {blocks.map((b, i) => (
        <div key={i} className="flex items-start gap-1.5">
          {b.kind !== 'plain' && (
            <span
              className={`text-xxs px-1 py-0.5 rounded border shrink-0 leading-none mt-0.5 ${BADGE_CLASS[b.kind]}`}
              title={BADGE_TITLE[b.kind]}
            >
              {KIND_BADGE[b.kind]}
            </span>
          )}
          <span className={`${textClassName} leading-relaxed min-w-0 whitespace-pre-line`}>{b.text}</span>
        </div>
      ))}
    </div>
  )
}

// 📚 초보자 그래프 가이드 (2026-07)
//
// '투자분석' 탭 우측 접이식 교육 패널. 캔들·이평선·RSI·거래량·지지저항 등
// 차트 읽는 법을 초보자에게 쉬운 말로 설명한다. 섹션별 아코디언(펼치면 설명·팁).
//
// 데이터: GET /api/guide/graph (백엔드 동시구현). 미배포/실패 시 아래 내장 기본
// 가이드로 폴백한다 — 이는 우리가 직접 작성한 '교육 콘텐츠'이며 가짜 시세가 아니므로
// §178(가짜 데이터 금지)에 저촉되지 않는다. 톤: 교육용 참고, 투자판단은 본인 책임.

import { useEffect, useState } from 'react'
import { fetchGraphGuide, type GraphGuideSection } from '../../api/backend'

// 내장 기본 가이드 — 백엔드 미연결 시 폴백(자체 저작 교육 콘텐츠).
const DEFAULT_SECTIONS: GraphGuideSection[] = [
  {
    key: 'candle',
    title: '캔들(봉) 읽기',
    summary: '하나의 봉은 일정 시간 동안의 시가·고가·저가·종가를 담습니다.',
    points: [
      '몸통 위아래 꼬리(선)는 그 시간의 최고가·최저가입니다.',
      'KRX 관례상 이 앱은 상승 봉을 빨강, 하락 봉을 파랑으로 표시합니다.',
      '몸통이 길수록 매수·매도 힘의 차이가 컸다는 뜻입니다.',
    ],
    tip: '긴 위꼬리는 고점에서 팔린 흔적, 긴 아래꼬리는 저점에서 받쳐진 흔적일 수 있습니다.',
  },
  {
    key: 'ma',
    title: '이동평균선(이평선)',
    summary: '최근 N일 종가의 평균을 이은 선으로, 추세의 방향을 부드럽게 보여줍니다.',
    points: [
      '단기선(5·20)이 장기선(60·120) 위에 있으면 상승 흐름(정배열)으로 봅니다.',
      '반대로 단기선이 장기선 아래면 하락 흐름(역배열)입니다.',
      '가격이 이평선에서 멀어질수록 되돌림(수렴) 가능성을 함께 봅니다.',
    ],
    tip: '이평선은 과거의 평균일 뿐 미래를 보장하지 않습니다. 방향 참고용으로만 쓰세요.',
  },
  {
    key: 'rsi',
    title: 'RSI (상대강도지수)',
    summary: '0~100 사이 값으로 최근 상승·하락의 세기를 나타냅니다.',
    points: [
      '보통 70 이상이면 과매수, 30 이하면 과매도 구간으로 해석합니다.',
      '과매수·과매도라고 곧바로 반대로 움직이는 것은 아닙니다.',
      '강한 추세장에서는 한쪽에 오래 머무를 수 있습니다.',
    ],
    tip: 'RSI는 단독보다 추세·거래량과 함께 볼 때 신뢰도가 올라갑니다.',
  },
  {
    key: 'volume',
    title: '거래량',
    summary: '얼마나 많은 물량이 거래됐는지를 막대로 보여줍니다.',
    points: [
      '가격이 오를 때 거래량이 늘면 상승에 힘이 실린 것으로 봅니다.',
      '거래량 없이 오르는 상승은 힘이 약할 수 있습니다.',
      '급등·급락 구간의 거래량 급증은 관심이 몰린 신호입니다.',
    ],
    tip: '거래량은 "가격 움직임의 진심"을 확인하는 보조 지표로 활용하세요.',
  },
  {
    key: 'support',
    title: '지지선·저항선',
    summary: '가격이 자주 멈추거나 되돌려진 가격대입니다.',
    points: [
      '아래에서 받쳐주는 가격대가 지지선, 위에서 눌리는 가격대가 저항선입니다.',
      '저항을 뚫으면 그 자리가 새 지지선이 되기도 합니다.',
      '여러 번 확인된 선일수록 시장 참여자들이 많이 의식합니다.',
    ],
    tip: '선은 정확한 한 점이 아니라 "구간"으로 넉넉하게 보는 편이 현실적입니다.',
  },
]

interface GraphGuidePanelProps {
  /** 닫기 버튼 콜백 — 부모가 패널을 접을 때 사용 (없으면 닫기 버튼 미표시) */
  onClose?: () => void
}

export default function GraphGuidePanel({ onClose }: GraphGuidePanelProps) {
  const [sections, setSections] = useState<GraphGuideSection[]>(DEFAULT_SECTIONS)
  const [openKey, setOpenKey] = useState<string | null>(DEFAULT_SECTIONS[0]?.key ?? null)
  const [source, setSource] = useState<'backend' | 'builtin'>('builtin')

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const g = await fetchGraphGuide()
      if (cancelled) return
      if (g && Array.isArray(g.sections) && g.sections.length) {
        setSections(g.sections)
        setSource('backend')
        setOpenKey(g.sections[0].key)
      }
      // 실패/미배포면 내장 기본 가이드 유지 (조용한 폴백)
    })()
    return () => { cancelled = true }
  }, [])

  return (
    <div className="panel h-full flex flex-col overflow-hidden">
      <div className="panel-header shrink-0">
        <span className="text-alpha-400 text-xs font-bold">📚 초보자 그래프 가이드</span>
        {onClose && (
          <button
            onClick={onClose}
            className="text-slate-500 hover:text-slate-200 text-xs px-1"
            title="가이드 접기"
          >
            ✕
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto min-h-0 p-2 space-y-1.5">
        {sections.map((s) => {
          const open = openKey === s.key
          return (
            <div key={s.key} className="rounded-lg border border-navy-700 bg-navy-850 overflow-hidden">
              <button
                onClick={() => setOpenKey(open ? null : s.key)}
                className="w-full flex items-center gap-2 px-2.5 py-2 text-left hover:bg-navy-800 transition-colors"
              >
                <span className={`text-slate-500 text-xxs transition-transform ${open ? 'rotate-90' : ''}`}>
                  ▶
                </span>
                <span className="text-xs font-semibold text-slate-200 flex-1">{s.title}</span>
              </button>
              {open && (
                <div className="px-3 pb-2.5 pt-0.5 space-y-2">
                  <p className="text-xxs text-slate-400 leading-relaxed">{s.summary}</p>
                  {s.points?.length > 0 && (
                    <ul className="space-y-1">
                      {s.points.map((p, i) => (
                        <li key={i} className="flex gap-1.5 text-xxs text-slate-300 leading-relaxed">
                          <span className="text-alpha-500 shrink-0">•</span>
                          <span>{p}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {s.tip && (
                    <div className="flex gap-1.5 rounded-md bg-navy-800 border border-navy-700 px-2 py-1.5">
                      <span className="text-xxs shrink-0">💡</span>
                      <span className="text-xxs text-slate-400 leading-relaxed">{s.tip}</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* 교육용 고지 — 투자권유·수익보장 아님 (상시 노출) */}
      <div className="shrink-0 border-t border-navy-700 px-3 py-1.5">
        <p className="text-[0.5625rem] text-slate-600 leading-snug">
          교육용 참고 자료입니다. 특정 종목의 매수·매도 권유나 수익 보장이 아니며,
          모든 투자 판단과 책임은 본인에게 있습니다.
          {source === 'builtin' && ' (기본 가이드 표시 중)'}
        </p>
      </div>
    </div>
  )
}

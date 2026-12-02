/**
 * LayoutModal — 워크스페이스 레이아웃 설정 (명세서 3.1.1)
 *
 * 사용자가 패널 표시/숨김, 컬럼 preset 을 조정. 변경사항은 localStorage 에 즉시 영속.
 */
import { useLayoutStore, type ColumnPreset, type PanelVisibility, COLUMN_PRESETS } from '../../store/useLayoutStore'

/**
 * Toggle — 온/오프 스위치 (오버플로우 근본 수정 v17)
 *
 * [기존 버그] 토글 <button> 이 flex 라벨 안에서 shrink 되어 트랙 폭(w-10=40px)이
 *   줄어드는데, knob 은 절대위치 + translate-x-5(20px) 고정이라 좁아진 트랙 밖으로
 *   knob 이 삐져나갔다. (모달을 넘치는 게 아니라 '트랙 안'에서 knob 이 튀어나온 것.)
 * [수정] 트랙에 shrink-0 을 줘 40px 를 절대 보장 + knob 오프셋을 px 로 명시.
 *   트랙 40 = 좌패딩2 + knob16 + 이동20 + 우여백2 → knob 이 항상 트랙 안.
 */
function Toggle({ on, onClick }: { on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={[
        'relative shrink-0 w-10 h-5 rounded-full transition-colors',
        on ? 'bg-profit' : 'bg-navy-600',
      ].join(' ')}
      aria-pressed={on}
    >
      <span
        className="absolute top-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform"
        // 좌여백 2px(left:2) 기준 + on 이면 20px 이동 → 트랙(40) 안에 항상 수납
        style={{ left: '2px', transform: on ? 'translateX(20px)' : 'translateX(0)' }}
      />
    </button>
  )
}

// v15 재배치 — 호가열(호가+재무) / 주문열(세로 전체) / 메인열(차트+포트폴리오)
const PANEL_LABELS: Record<keyof PanelVisibility, string> = {
  orderBook: '호가창 (좌측 상단)',
  chart: '차트 (메인 상단)',
  orderPanel: '주문 패널 (호가 옆, 세로 전체)',
  finance: '재무/뉴스 패널 (호가 아래)',
  portfolio: '포트폴리오 패널 (차트 아래)',
  paperTrading: '모의투자 모드 (주문 열을 모의투자로 — 증권사 계정 불필요)',
}

const PRESET_LABELS: Record<ColumnPreset, { title: string; desc: string }> = {
  default: { title: '기본', desc: '호가 200 / 주문 260 / 메인 1fr' },
  'wide-chart': { title: '차트 강조', desc: '호가 180 / 주문 240 (메인 ↑)' },
  compact: { title: '컴팩트', desc: '호가 170 / 주문 220 (좁은 모니터)' },
}

export default function LayoutModal() {
  const {
    panels,
    columnPreset,
    showTopAddon,
    togglePanel,
    setColumnPreset,
    toggleTopAddon,
    resetLayout,
    setShowLayoutModal,
  } = useLayoutStore()

  const close = () => setShowLayoutModal(false)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={close} />

      {/*
       * [v18 수정] 높이 상한 + 본문 스크롤 — 이 모달만 형제들과 달리 없었다.
       *   부모가 `items-center` 라 카드가 창보다 높으면 위·아래로 동시에 삐져나가는데,
       *   카드는 `overflow-hidden` 이고 본문에 스크롤이 없어 밖으로 나간 부분에 닿을 방법이
       *   없었다. 실측(창높이 1040/900/800/730 × 글씨배율 100/115/130/145%, 16조합):
       *   16조합 중 9조합에서 창 밖으로 나갔고, 그중 7조합은 ✕·헤더·[기본값으로 초기화]·
       *   [완료] 가 **통째로** 화면 밖이었다(최대 437.7px). 1366x768 노트북(콘텐츠 730px)은
       *   글씨 배율 100% 에서도 8.6px 넘쳤다. 후: 16조합 전부 창밖 0px.
       *   `max-h-[90vh] flex flex-col` + 헤더/푸터 `shrink-0` + 본문 `overflow-y-auto min-h-0`
       *   는 EnvSettings·Payment·InstanceAdd·Help·RemoteSupport·Backtest·Strategy 일곱 모달이
       *   이미 쓰는 그 꼴이다(이 모달만 빠져 있었다).
       *
       * [조각 ㋿⁷⁵] 폭도 고정이었다 — `w-[480px]` → `w-[min(30rem,92vw)]`.
       *   30rem 은 배율 100% 에서 정확히 480px 이라 기본 화면은 한 픽셀도 안 바뀐다.
       *   고정일 때는 안쪽 여백(`px-6`·`gap-2`·`p-2`)만 rem 으로 커져 `grid-cols-3`(:105)
       *   한 칸이 배율과 **반대로** 줄었다 — 136.66 → 127.06px(글자몫 119 → 101.8).
       *   실측(창 1280x800 · 실제 dist CSS · 배율 100/115/130/145):
       *   컬럼 비율 설명이 130%부터 2 → **3줄**, 「모의투자 모드 (…)」 라벨이 115%부터
       *   1 → **2줄** 로 갈라져 본문 세로 스크롤이 19 → **448px** 가 됐다.
       *   후: 칸 199.06px · 설명 4배율 전부 2줄 · 라벨 전부 1줄 · 스크롤 448 → 342px.
       *   새는 곳은 전·후 모두 0 이었다(상자밖·가로잘림·행넘침 전부 0) — 이건 넘침이
       *   아니라 **접힘**이 문제인 자리다.
       */}
      <div className="relative z-10 w-[min(30rem,92vw)] max-h-[90vh] flex flex-col bg-navy-900 border border-navy-700 rounded-2xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-navy-700 shrink-0">
          <div>
            <h2 className="text-base font-bold text-bright">⚙ 워크스페이스 레이아웃</h2>
            <p className="text-xxs text-slate-500 mt-0.5">
              패널 표시/숨김, 컬럼 비율 — 자동 저장 + 다음 실행 시 복원
            </p>
          </div>
          <button
            onClick={close}
            className="w-8 h-8 flex items-center justify-center rounded-full text-slate-500 hover:text-slate-200 hover:bg-navy-700 transition-colors"
          >
            ✕
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-5 space-y-5 overflow-y-auto min-h-0">
          {/* 컬럼 preset */}
          <section>
            <div className="text-xs text-slate-400 mb-2 font-medium">컬럼 비율</div>
            <div className="grid grid-cols-3 gap-2">
              {(Object.keys(COLUMN_PRESETS) as ColumnPreset[]).map((p) => {
                const meta = PRESET_LABELS[p]
                const isActive = columnPreset === p
                return (
                  <button
                    key={p}
                    onClick={() => setColumnPreset(p)}
                    className={[
                      'p-2 rounded-lg border text-left transition-all',
                      isActive
                        ? 'bg-alpha/15 border-alpha-500 text-alpha-400 font-semibold'
                        : 'bg-navy-950 border-navy-600 text-slate-400 hover:border-navy-500 hover:text-slate-300',
                    ].join(' ')}
                  >
                    <div className="text-sm">{meta.title}</div>
                    <div className="text-xxs text-slate-500 mt-1">{meta.desc}</div>
                  </button>
                )
              })}
            </div>
          </section>

          {/* 패널 visibility */}
          <section>
            <div className="text-xs text-slate-400 mb-2 font-medium">패널 표시 여부</div>
            <div className="space-y-1.5">
              {(Object.keys(panels) as Array<keyof PanelVisibility>).map((key) => (
                <div
                  key={key}
                  className="flex items-center justify-between gap-3 py-2 px-3 bg-navy-950 border border-navy-600 rounded-lg hover:border-navy-500 transition-colors"
                >
                  {/* 라벨은 남는 폭에서 줄바꿈/말줄임 — 토글을 밀어내지 않음 */}
                  <span className="text-xs text-slate-300 min-w-0 flex-1">{PANEL_LABELS[key]}</span>
                  <Toggle on={panels[key]} onClick={() => togglePanel(key)} />
                </div>
              ))}
            </div>
          </section>

          {/* 상단 추가 영역 (AI 추천 + 코인 티커) */}
          <section>
            <div className="flex items-center justify-between gap-3 py-2 px-3 bg-navy-950 border border-navy-600 rounded-lg hover:border-navy-500 transition-colors">
              <div className="min-w-0 flex-1">
                <div className="text-xs text-slate-300">상단 부가 영역</div>
                <div className="text-xxs text-slate-500 mt-0.5">AI 추천 + 코인 티커 표시</div>
              </div>
              <Toggle on={showTopAddon} onClick={toggleTopAddon} />
            </div>
          </section>

          {/* v17 — 세로 크기 조절 안내 (호가창↔재무) */}
          <section>
            <p className="text-xxs text-slate-500 leading-relaxed">
              💡 호가창과 재무/뉴스 사이의 세로 크기는 두 패널 사이의
              가로 핸들을 드래그하여 조절할 수 있습니다. (좌우 열 너비는 열 사이 세로 핸들)
            </p>
          </section>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-navy-700 bg-navy-950/50 shrink-0">
          <button
            onClick={resetLayout}
            className="px-3 py-2 text-xxs text-slate-500 hover:text-slate-300 transition-colors"
          >
            🔄 기본값으로 초기화
          </button>
          <button
            onClick={close}
            className="px-5 py-2 text-xs font-semibold rounded-lg bg-alpha-500 hover:bg-alpha-600 text-white transition-colors"
          >
            완료
          </button>
        </div>
      </div>
    </div>
  )
}

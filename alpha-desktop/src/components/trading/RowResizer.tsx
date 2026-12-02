/**
 * RowResizer — 세로 크기 조절 핸들 (v17 호가창↔재무 / v18 차트↔포트폴리오)
 *
 * 회장님 피드백: "호가창이 너무 작다 → 호가창과 그 아래 재무/뉴스 패널의 크기를
 * 사용자가 자유롭게 줄이고 늘릴 수 있게" — 세로 행 리사이저.
 * v18: 동일 핸들을 차트↔포트폴리오(잔고) 분할에도 재사용(비율 prop 주입).
 *
 * ColumnResizer(가로 열 리사이저) 패턴을 세로로 옮긴 것.
 * 마우스 세로 드래그 → 컨테이너 높이 대비 비율 갱신.
 * px 가 아닌 비율로 저장해 창 높이가 바뀌어도 배치가 유지된다.
 *
 * ratio/onRatioChange 를 넘기면 그 값으로 동작하고, 생략하면 기본 hogaRowRatio 사용.
 */
import { useRef, useEffect, useState } from 'react'
import { useLayoutStore } from '../../store/useLayoutStore'

interface Props {
  // 분할 대상 전체 높이를 재는 기준 컨테이너 (상단+핸들+하단을 감싼 요소)
  containerRef: React.RefObject<HTMLElement>
  // 상단 비율(0~1) 갱신 콜백. 생략 시 호가창↔재무(setHogaRowRatio) 사용.
  onRatioChange?: (r: number) => void
  title?: string
}

export default function RowResizer({ containerRef, onRatioChange, title }: Props) {
  const setHogaRowRatio = useLayoutStore((s) => s.setHogaRowRatio)
  // prop 우선, 없으면 호가 기본 세터. 드래그 위치는 커서로만 계산(현재값 불필요).
  const setRatio = onRatioChange ?? setHogaRowRatio
  const [isDragging, setIsDragging] = useState(false)
  // 드래그 시작 시점의 컨테이너 top/height 를 캐시 (매 move 마다 재측정 방지)
  const rectRef = useRef<{ top: number; height: number }>({ top: 0, height: 0 })

  useEffect(() => {
    if (!isDragging) return

    const onMove = (e: MouseEvent) => {
      const { top, height } = rectRef.current
      if (height <= 0) return
      // 커서의 컨테이너 내 상대 위치 → 상단(호가창/차트) 비율
      const next = (e.clientY - top) / height
      setRatio(next)
    }

    const onUp = () => {
      setIsDragging(false)
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
    }

    document.body.style.cursor = 'row-resize'
    document.body.style.userSelect = 'none'
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
  }, [isDragging, setRatio])

  const onMouseDown = (e: React.MouseEvent) => {
    e.preventDefault()
    const el = containerRef.current
    if (el) {
      const r = el.getBoundingClientRect()
      rectRef.current = { top: r.top, height: r.height }
    }
    setIsDragging(true)
  }

  return (
    <div
      onMouseDown={onMouseDown}
      className={[
        'group cursor-row-resize flex items-center justify-center',
        'h-1 hover:bg-blue-500/40 transition-colors',
        isDragging ? 'bg-blue-500/60' : 'bg-navy-700/30',
      ].join(' ')}
      title={title ?? '드래그하여 호가창 / 재무 세로 크기 조절'}
      style={{ zIndex: 10 }}
    >
      <div
        className={[
          'w-12 h-0.5 rounded transition-colors',
          isDragging ? 'bg-blue-300' : 'bg-navy-500 group-hover:bg-blue-400',
        ].join(' ')}
      />
    </div>
  )
}

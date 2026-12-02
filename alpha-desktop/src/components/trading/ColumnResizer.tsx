/**
 * ColumnResizer — 패널 사이 드래그 핸들 (v14 polish — 명세서 3.1.1)
 *
 * 마우스 드래그로 좌/우 패널 너비 조절. useLayoutStore 의 customColumns 업데이트.
 * 드래그 시작 → mousemove 로 deltaX 추적 → 좌/우 px 갱신.
 */
import { useRef, useEffect, useState } from 'react'
import {
  useLayoutStore,
  COL_MIN_LEFT,
  COL_MAX_LEFT,
  COL_MIN_RIGHT,
  COL_MAX_RIGHT,
} from '../../store/useLayoutStore'

interface Props {
  // v15 재배치 — left 핸들 = 호가열(호가창+재무) 너비, right 핸들 = 주문열 너비 조절
  // 두 핸들 모두 조절 대상 열의 '오른쪽'에 위치 (호가열 | left핸들 | 주문열 | right핸들 | 메인열)
  side: 'left' | 'right'
}

export default function ColumnResizer({ side }: Props) {
  const { customColumns, setCustomColumns } = useLayoutStore()
  const [isDragging, setIsDragging] = useState(false)
  const startXRef = useRef(0)
  const startValueRef = useRef(0)

  useEffect(() => {
    if (!isDragging) return

    const onMove = (e: MouseEvent) => {
      const dx = e.clientX - startXRef.current
      if (side === 'left') {
        // left 핸들을 오른쪽으로 끌면 호가열 넓어짐
        setCustomColumns({ left: startValueRef.current + dx })
      } else {
        // v15 재배치 — 주문열이 핸들의 왼쪽에 있으므로
        // right 핸들을 오른쪽으로 끌면 주문열 넓어짐 (구 레이아웃과 방향 반대)
        setCustomColumns({ right: startValueRef.current + dx })
      }
    }

    const onUp = () => {
      setIsDragging(false)
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
    }

    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
  }, [isDragging, side, setCustomColumns])

  const onMouseDown = (e: React.MouseEvent) => {
    e.preventDefault()
    startXRef.current = e.clientX
    startValueRef.current = side === 'left' ? customColumns.left : customColumns.right
    setIsDragging(true)
  }

  // min/max 범위 표시 (현재 값이 끝에 닿으면 점선 표시)
  const isAtMin = side === 'left'
    ? customColumns.left <= COL_MIN_LEFT + 1
    : customColumns.right <= COL_MIN_RIGHT + 1
  const isAtMax = side === 'left'
    ? customColumns.left >= COL_MAX_LEFT - 1
    : customColumns.right >= COL_MAX_RIGHT - 1

  return (
    <div
      onMouseDown={onMouseDown}
      className={[
        'group cursor-col-resize flex items-center justify-center',
        'w-1 hover:bg-blue-500/40 transition-colors',
        isDragging ? 'bg-blue-500/60' : 'bg-navy-700/30',
      ].join(' ')}
      title={`드래그하여 ${side === 'left' ? '호가 영역' : '주문 패널'} 너비 조절`}
      style={{ zIndex: 10 }}
    >
      <div
        className={[
          'h-12 w-0.5 rounded transition-colors',
          isDragging ? 'bg-blue-300' : 'bg-navy-500 group-hover:bg-blue-400',
          (isAtMin || isAtMax) && !isDragging ? 'opacity-30' : '',
        ].join(' ')}
      />
    </div>
  )
}

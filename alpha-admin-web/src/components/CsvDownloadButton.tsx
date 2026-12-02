// v17 — 어드민 CSV 다운로드 버튼 (공통)
//
// 백엔드 /api/admin/export/*.csv 엔드포인트 호출 → 브라우저 다운로드.
// JWT 토큰을 query string 또는 Authorization 헤더 둘 다 지원 위해 fetch + blob 사용.

import { useState } from 'react'
import { useAuthStore } from '../stores/authStore'

interface Props {
  /** /api/admin/export/users.csv 등 — query string 포함 가능 */
  endpoint: string
  /** 버튼 라벨 (기본 "CSV 내보내기") */
  label?: string
  /** Tailwind variant */
  variant?: 'default' | 'compact'
}

export default function CsvDownloadButton({ endpoint, label = '📊 CSV 내보내기', variant = 'default' }: Props) {
  const token = useAuthStore((s) => s.token)
  const [downloading, setDownloading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleDownload = async () => {
    setDownloading(true)
    setError(null)
    try {
      const res = await fetch(endpoint, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)

      // Content-Disposition 에서 파일명 추출
      const cd = res.headers.get('content-disposition') || ''
      const match = cd.match(/filename="([^"]+)"/)
      const filename = match ? match[1] : 'alpha_export.csv'

      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = filename
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
    } catch (e: any) {
      setError(e?.message || 'CSV 다운로드 실패')
    } finally {
      setDownloading(false)
    }
  }

  const isCompact = variant === 'compact'
  return (
    <div className="inline-flex flex-col items-end gap-1">
      <button
        onClick={handleDownload}
        disabled={downloading}
        className={[
          isCompact
            ? 'px-2 py-1 text-xxs'
            : 'px-3 py-1.5 text-xs',
          'rounded border border-emerald-500/40 text-emerald-300',
          'hover:bg-emerald-500/10 transition-colors',
          'disabled:opacity-50',
        ].join(' ')}
      >
        {downloading ? '다운로드 중...' : label}
      </button>
      {error && (
        <span className="text-xxs text-loss">⚠ {error}</span>
      )}
    </div>
  )
}

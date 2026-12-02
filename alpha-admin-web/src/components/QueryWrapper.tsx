import { ReactNode } from 'react'

interface Props {
  isLoading: boolean
  isError: boolean
  error?: Error | null
  children: ReactNode
}

export function LoadingSpinner() {
  return (
    <div className="flex items-center justify-center py-20">
      <div className="w-8 h-8 border-2 border-alpha-red border-t-transparent rounded-full animate-spin" />
    </div>
  )
}

export function ErrorMessage({ message }: { message?: string }) {
  return (
    <div className="flex items-center justify-center py-20">
      <div className="text-center">
        <p className="text-red-400 text-lg mb-1">⚠️ 데이터를 불러올 수 없습니다</p>
        <p className="text-gray-500 text-sm">{message || '서버 연결을 확인하세요.'}</p>
      </div>
    </div>
  )
}

export default function QueryWrapper({ isLoading, isError, error, children }: Props) {
  if (isLoading) return <LoadingSpinner />
  if (isError) return <ErrorMessage message={error?.message} />
  return <>{children}</>
}

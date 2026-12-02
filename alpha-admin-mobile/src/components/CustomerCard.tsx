import type { Customer } from '../api'

interface CustomerCardProps {
  customer: Customer
  onClick?: () => void
}

const gradeColors: Record<string, string> = {
  플래티넘: 'bg-purple-100 text-purple-700',
  골드: 'bg-yellow-100 text-yellow-700',
  실버: 'bg-gray-100 text-gray-600',
  체험: 'bg-blue-100 text-blue-600',
}

export default function CustomerCard({ customer, onClick }: CustomerCardProps) {
  const dDayColor = customer.dDay <= 7 ? 'text-red-500' : 'text-alpha-muted'
  const gradeClass = gradeColors[customer.grade] || 'bg-gray-100 text-gray-600'

  return (
    <div
      onClick={onClick}
      className="bg-white rounded-xl p-4 shadow-sm active:scale-[0.98] transition-transform cursor-pointer"
    >
      <div className="flex items-center justify-between mb-2">
        <span className="font-bold text-alpha-text">{customer.name}</span>
        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${gradeClass}`}>
          {customer.grade}
        </span>
      </div>
      <div className="flex items-center gap-3 text-sm">
        <span className={`font-medium ${dDayColor}`}>D-{customer.dDay}</span>
        <span className="text-alpha-muted">{customer.phone}</span>
      </div>
      <div className="text-xs text-alpha-muted mt-1">{customer.broker}</div>
    </div>
  )
}

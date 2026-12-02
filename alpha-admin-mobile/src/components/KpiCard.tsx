interface KpiCardProps {
  icon: string
  label: string
  value: string | number
  sub?: string
  color?: string
}

export default function KpiCard({ icon, label, value, sub, color = 'bg-white' }: KpiCardProps) {
  return (
    <div className={`${color} rounded-2xl p-4 shadow-sm flex flex-col gap-1`}>
      <div className="flex items-center gap-2">
        <span className="text-lg">{icon}</span>
        <span className="text-xs text-alpha-muted font-medium">{label}</span>
      </div>
      <div className="text-2xl font-bold text-alpha-text">{value}</div>
      {sub && <div className="text-xs text-alpha-muted">{sub}</div>}
    </div>
  )
}

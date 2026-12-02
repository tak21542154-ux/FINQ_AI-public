interface HeaderProps {
  title: string
  icon?: string
  right?: React.ReactNode
}

export default function Header({ title, icon, right }: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 bg-alpha-red text-white px-4 py-3 flex items-center justify-between shadow-md">
      <div className="flex items-center gap-2">
        {icon && <span className="text-lg">{icon}</span>}
        <h1 className="text-lg font-bold">{title}</h1>
      </div>
      {right && <div>{right}</div>}
    </header>
  )
}

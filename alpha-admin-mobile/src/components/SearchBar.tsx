import { useState } from 'react'

interface SearchBarProps {
  placeholder?: string
  onSearch: (query: string) => void
}

export default function SearchBar({ placeholder = '검색...', onSearch }: SearchBarProps) {
  const [value, setValue] = useState('')

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    onSearch(value.trim())
  }

  return (
    <form onSubmit={handleSubmit} className="px-4 py-2">
      <div className="relative">
        <input
          type="text"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={placeholder}
          className="w-full bg-white rounded-xl px-4 py-3 pl-10 text-sm border border-gray-200 focus:outline-none focus:border-alpha-red transition-colors"
        />
        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-alpha-muted text-sm">🔍</span>
      </div>
    </form>
  )
}

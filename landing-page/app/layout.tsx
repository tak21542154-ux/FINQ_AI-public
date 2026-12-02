import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: '알파시스템 — 나 대신 월급 벌어오는 AI 자동매매',
  description: '코딩 없이 3분 설정. 알파시스템이 24시간 주식시장을 분석하고 자동으로 수익을 만들어냅니다. 1,247명이 이미 시작했습니다.',
  keywords: ['자동매매', '시스템트레이딩', '알고리즘 투자', '주식 자동화', '알파시스템'],
  authors: [{ name: '알파시스템' }],
  openGraph: {
    title: '알파시스템 — 나 대신 월급 벌어오는 AI 자동매매',
    description: '코딩 없이 3분 설정. 자동으로 수익을 만들어내는 AI 시스템트레이딩 플랫폼.',
    type: 'website',
  },
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="ko" className="dark" suppressHydrationWarning>
      <head>
        <link
          rel="preconnect"
          href="https://cdn.jsdelivr.net"
          crossOrigin="anonymous"
        />
        <link
          rel="preconnect"
          href="https://fonts.googleapis.com"
        />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
      </head>
      <body suppressHydrationWarning>
        {children}
      </body>
    </html>
  )
}

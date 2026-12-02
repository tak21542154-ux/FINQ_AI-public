'use client'

import { TrendingUp } from 'lucide-react'

export default function FooterSection() {
  return (
    <footer className="bg-[#070A14] border-t border-white/5 py-16">
      <div className="max-w-6xl mx-auto px-6">
        <div className="grid md:grid-cols-4 gap-8 mb-12">
          {/* Brand */}
          <div className="md:col-span-2">
            <div className="flex items-center gap-2 mb-4">
              <div className="w-8 h-8 rounded-lg bg-gradient-cta flex items-center justify-center">
                <TrendingUp className="w-4 h-4 text-white" />
              </div>
              <span className="font-bold text-white text-lg">알파시스템</span>
            </div>
            <p className="text-slate-500 text-sm leading-relaxed mb-4 max-w-sm">
              나 대신 월급 벌어오는 AI 자동매매 시스템.<br />
              코딩 없이 3분 설정으로 자동 수익을 시작하세요.
            </p>
            <p className="text-slate-600 text-xs">
              주식회사 알파시스템 | 대표이사 | 서울특별시 강남구<br />
              사업자등록번호: 123-45-67890 | 금융위원회 등록번호: 12345
            </p>
          </div>

          {/* Links */}
          <div>
            <h4 className="text-white font-semibold text-sm mb-4">서비스</h4>
            <ul className="space-y-2.5">
              {['기능 소개', '요금제', 'FAQ', '블로그', '도움말 센터'].map((item) => (
                <li key={item}>
                  <a href="#" className="text-slate-500 hover:text-white text-sm transition-colors">{item}</a>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h4 className="text-white font-semibold text-sm mb-4">회사</h4>
            <ul className="space-y-2.5">
              {['회사 소개', '채용', '파트너십', '개인정보처리방침', '이용약관'].map((item) => (
                <li key={item}>
                  <a href="#" className="text-slate-500 hover:text-white text-sm transition-colors">{item}</a>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="border-t border-white/5 pt-8 flex flex-col md:flex-row items-center justify-between gap-4">
          <p className="text-slate-600 text-xs">
            © 2026 알파시스템. All rights reserved.
          </p>
          <p className="text-slate-700 text-xs text-center md:text-right leading-relaxed">
            투자는 원금 손실의 위험이 있습니다. 과거 수익률이 미래 수익을 보장하지 않습니다.<br />
            본 서비스는 투자 권유가 아닌 자동화 도구 제공 서비스입니다.
          </p>
        </div>
      </div>
    </footer>
  )
}

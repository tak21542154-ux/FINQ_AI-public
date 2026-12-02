'use client'

import { motion, useInView, AnimatePresence } from 'framer-motion'
import { useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'

const faqs = [
  {
    q: '코딩을 전혀 몰라도 사용할 수 있나요?',
    a: '네, 전혀 문제없습니다. 알파시스템은 비개발자를 위해 설계되었습니다. 전략 선택 후 예산 입력만으로 자동매매가 시작됩니다. 대부분의 사용자가 설정에 3분 이내 걸립니다.',
  },
  {
    q: '원금 손실 위험은 없나요?',
    a: '투자에는 항상 위험이 따릅니다. 다만 알파시스템은 자동 손절, VaR 기반 리스크 관리, 포지션 사이징을 통해 손실을 최소화합니다. 모의투자 모드로 먼저 충분히 테스트해보실 것을 권장합니다.',
  },
  {
    q: '어떤 증권사와 연동되나요?',
    a: '키움증권, 미래에셋증권, 삼성증권, NH투자증권, 토스증권 등 국내 주요 증권사와 연동됩니다. KIS API(한국투자증권)를 통한 안전한 연동을 지원합니다.',
  },
  {
    q: '언제든지 해지할 수 있나요?',
    a: '네, 언제든 해지 가능합니다. 위약금이나 해지 수수료는 없습니다. 또한 30일 내 사용이 만족스럽지 않으시면 전액 환불해드립니다.',
  },
  {
    q: '수익률을 보장해주나요?',
    a: '수익률을 보장하는 것은 금융법상 불법입니다. 과거 백테스트 기준 연평균 20~40% 수익률을 보여왔지만, 시장 상황에 따라 결과는 다를 수 있습니다. 실제 과거 운용 성과 데이터를 투명하게 공개하고 있습니다.',
  },
  {
    q: 'Pro 플랜과 VIP 플랜의 주요 차이는 무엇인가요?',
    a: 'Pro는 KOSPI/KOSDAQ + 나스닥까지 지원하며 AI 전략 최적화를 제공합니다. VIP는 암호화폐 시장 지원, 맞춤형 전략 개발, 전용 매니저 배정, 월간 1:1 컨설팅이 추가됩니다. 월 수익 목표가 200만원 이상이라면 VIP를 추천합니다.',
  },
  {
    q: '법적으로 문제없는 서비스인가요?',
    a: '알파시스템은 금융위원회에 등록된 투자자문사이며, 금융감독원 신고를 완료한 합법적 서비스입니다. ISO 27001 보안 인증을 보유하고 있어 개인정보와 자금 안전을 보장합니다.',
  },
  {
    q: '해외 주식도 자동매매가 가능한가요?',
    a: '나스닥, S&P500 등 미국 주식은 Starter 이상 플랜부터 지원됩니다. 해외 암호화폐(비트코인, 이더리움 등)는 VIP 플랜에서 지원됩니다.',
  },
]

export default function FAQSection() {
  const ref = useRef(null)
  const inView = useInView(ref, { once: true, margin: '-100px' })
  const [openIdx, setOpenIdx] = useState<number | null>(null)

  return (
    <section id="faq" className="py-24 bg-[#070A14] relative">
      <div className="absolute inset-0 grid-pattern opacity-20" />
      <div className="max-w-3xl mx-auto px-6 relative">
        <motion.div
          ref={ref}
          initial={{ opacity: 1 }}
          animate={inView ? { opacity: 1, y: 0 } : {}}
          className="text-center mb-12"
        >
          <span className="inline-block glass rounded-full px-4 py-1.5 text-sm text-slate-400 mb-4 border border-white/5">
            자주 묻는 질문
          </span>
          <h2 className="text-3xl md:text-4xl font-bold text-white mb-4">
            궁금한 점이 있으신가요?
          </h2>
          <p className="text-slate-400">더 궁금한 점은 카카오톡 채널로 문의해주세요.</p>
        </motion.div>

        <div className="space-y-3">
          {faqs.map((faq, i) => (
            <motion.div
              key={i}
              initial={{ opacity: 1 }}
              animate={inView ? { opacity: 1, y: 0 } : {}}
              transition={{ delay: 0.1 + i * 0.06 }}
              className="glass rounded-xl border border-white/5 overflow-hidden"
            >
              <button
                className="w-full flex items-center justify-between p-5 text-left cursor-pointer hover:bg-white/3 transition-colors"
                onClick={() => setOpenIdx(openIdx === i ? null : i)}
              >
                <span className="text-white font-medium text-sm leading-snug pr-4">{faq.q}</span>
                <ChevronDown
                  className={`w-4 h-4 text-slate-400 flex-shrink-0 transition-transform duration-300 ${openIdx === i ? 'rotate-180 text-accent' : ''}`}
                />
              </button>

              <AnimatePresence>
                {openIdx === i && (
                  <motion.div
                    initial={{ height: 0, opacity: 1 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 1 }}
                    transition={{ duration: 0.3, ease: 'easeInOut' }}
                    className="overflow-hidden"
                  >
                    <div className="px-5 pb-5 border-t border-white/5 pt-4">
                      <p className="text-slate-400 text-sm leading-relaxed">{faq.a}</p>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  )
}

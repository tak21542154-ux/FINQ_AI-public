'use client'

import { motion } from 'framer-motion'
import { useInView } from 'framer-motion'
import { useRef } from 'react'
import { UserPlus, Settings, TrendingUp } from 'lucide-react'

const steps = [
  {
    num: '01',
    icon: UserPlus,
    title: '무료 가입',
    desc: '이메일만으로 30초 가입. 별도 서류 없이 바로 시작할 수 있습니다.',
    detail: '증권사 연동은 선택 사항. 먼저 모의투자로 체험해보세요.',
    color: 'from-accent to-accent-hover',
  },
  {
    num: '02',
    icon: Settings,
    title: '전략 선택 & 설정',
    desc: '20가지 검증된 전략 중 내 스타일에 맞는 전략을 선택하세요.',
    detail: '공격형, 안정형, 배당형 등 목적에 맞게 선택 가능. 설정 3분.',
    color: 'from-success to-emerald-400',
  },
  {
    num: '03',
    icon: TrendingUp,
    title: '자동 수익 창출',
    desc: 'AI가 24시간 시장을 감시하며 자동으로 매매합니다.',
    detail: '알림으로 체결 내역 확인. 수익률 대시보드로 실시간 모니터링.',
    color: 'from-accent to-success',
  },
]

export default function HowItWorksSection() {
  const ref = useRef(null)
  const inView = useInView(ref, { once: true, margin: '-100px' })

  return (
    <section id="how-it-works" className="py-24 bg-[#070A14] relative">
      <div className="absolute inset-0 grid-pattern opacity-20" />
      <div className="max-w-5xl mx-auto px-6 relative">
        <motion.div
          ref={ref}
          initial={{ opacity: 1 }}
          animate={inView ? { opacity: 1, y: 0 } : {}}
          className="text-center mb-16"
        >
          <span className="inline-block glass rounded-full px-4 py-1.5 text-sm text-slate-400 mb-4 border border-white/5">
            작동 원리
          </span>
          <h2 className="text-3xl md:text-4xl font-bold text-white mb-4">
            딱 3단계로<br />
            <span className="gradient-text-profit">자동 수익 시스템</span> 완성
          </h2>
          <p className="text-slate-400">가입부터 첫 수익까지 평균 설정 시간: <span className="text-white font-mono font-semibold">3분</span></p>
        </motion.div>

        {/* Steps */}
        <div className="relative">
          {/* Connector Line */}
          <div className="hidden md:block absolute top-16 left-1/2 -translate-x-1/2 w-2/3 h-0.5 bg-gradient-to-r from-accent/30 via-success/30 to-accent/30" />

          <div className="grid md:grid-cols-3 gap-8">
            {steps.map((step, i) => (
              <motion.div
                key={i}
                initial={{ opacity: 1 }}
                animate={inView ? { opacity: 1, y: 0 } : {}}
                transition={{ delay: 0.2 + i * 0.2 }}
                className="relative flex flex-col items-center text-center"
              >
                {/* Step Number Circle */}
                <div className={`relative w-16 h-16 rounded-full bg-gradient-to-br ${step.color} flex items-center justify-center mb-6 z-10`}>
                  <step.icon className="w-7 h-7 text-white" />
                  <div className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-[#070A14] border border-accent/40 flex items-center justify-center">
                    <span className="text-accent text-xs font-mono font-bold">{step.num}</span>
                  </div>
                </div>

                {/* Content */}
                <div className="glass rounded-xl p-5 border border-white/5 w-full">
                  <h3 className="text-white font-bold text-lg mb-2">{step.title}</h3>
                  <p className="text-slate-300 text-sm mb-3 leading-relaxed">{step.desc}</p>
                  <p className="text-slate-500 text-xs leading-relaxed">{step.detail}</p>
                </div>
              </motion.div>
            ))}
          </div>
        </div>

        {/* Bottom CTA */}
        <motion.div
          initial={{ opacity: 1 }}
          animate={inView ? { opacity: 1, y: 0 } : {}}
          transition={{ delay: 0.8 }}
          className="text-center mt-12"
        >
          <a href="#pricing" className="btn-cta inline-flex">
            지금 바로 시작하기 →
          </a>
          <p className="text-slate-500 text-sm mt-3">신용카드 불필요 · 무료로 체험</p>
        </motion.div>
      </div>
    </section>
  )
}

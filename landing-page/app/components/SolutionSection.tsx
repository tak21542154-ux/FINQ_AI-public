'use client'

import { motion } from 'framer-motion'
import { useInView } from 'framer-motion'
import { useRef } from 'react'
import { CheckCircle2, TrendingUp, Lock, Clock } from 'lucide-react'

const solutions = [
  {
    icon: TrendingUp,
    title: 'AI 기반 자동 분석',
    desc: 'AI가 수백 개 종목을 24시간 모니터링하며 최적의 매수·매도 타이밍을 자동으로 포착합니다.',
    color: 'text-accent',
    bg: 'bg-accent/10',
  },
  {
    icon: Clock,
    title: '3분 설정, 자동 운영',
    desc: '복잡한 코딩 없이 전략을 선택하고 예산만 입력하면 끝. 나머지는 시스템이 알아서 합니다.',
    color: 'text-success',
    bg: 'bg-success/10',
  },
  {
    icon: Lock,
    title: '검증된 리스크 관리',
    desc: '손절 라인, 포지션 크기, 분산투자를 자동 관리해 원금 손실 리스크를 최소화합니다.',
    color: 'text-warning',
    bg: 'bg-warning/10',
  },
]

export default function SolutionSection() {
  const ref = useRef(null)
  const inView = useInView(ref, { once: true, margin: '-100px' })

  return (
    <section id="solution" className="py-24 relative overflow-hidden">
      <div className="absolute inset-0 bg-gradient-to-b from-[#070A14] to-[#0A0E1A]" />
      <div className="max-w-6xl mx-auto px-6 relative">
        <motion.div
          ref={ref}
          initial={{ opacity: 1 }}
          animate={inView ? { opacity: 1, y: 0 } : {}}
          className="text-center mb-16"
        >
          <span className="inline-block glass rounded-full px-4 py-1.5 text-sm text-accent mb-4 border border-accent/20">
            알파시스템 솔루션
          </span>
          <h2 className="text-3xl md:text-4xl font-bold text-white mb-4">
            전문 트레이더의 알고리즘을<br />
            <span className="gradient-text-blue">누구나 쉽게</span> 사용하세요
          </h2>
          <p className="text-slate-400 text-lg max-w-2xl mx-auto">
            블룸버그, 트레이딩뷰에서 쓰는 그 기술.<br />
            이제 월 3만원으로 내 계좌에서 돌립니다.
          </p>
        </motion.div>

        <div className="grid md:grid-cols-3 gap-6 mb-16">
          {solutions.map((sol, i) => (
            <motion.div
              key={i}
              initial={{ opacity: 1 }}
              animate={inView ? { opacity: 1, y: 0 } : {}}
              transition={{ delay: 0.2 + i * 0.15 }}
              className="glass rounded-2xl p-6 border border-white/5 hover:border-accent/20 transition-all group"
            >
              <div className={`${sol.bg} w-12 h-12 rounded-xl flex items-center justify-center mb-4 group-hover:scale-110 transition-transform`}>
                <sol.icon className={`w-6 h-6 ${sol.color}`} />
              </div>
              <h3 className="text-white font-bold text-lg mb-2">{sol.title}</h3>
              <p className="text-slate-400 text-sm leading-relaxed">{sol.desc}</p>
            </motion.div>
          ))}
        </div>

        {/* Comparison */}
        <motion.div
          initial={{ opacity: 1 }}
          animate={inView ? { opacity: 1, y: 0 } : {}}
          transition={{ delay: 0.6 }}
          className="glass rounded-2xl p-8 border border-white/5"
        >
          <h3 className="text-center text-white font-bold text-xl mb-8">알파시스템 vs 기존 방법</h3>
          <div className="grid md:grid-cols-3 gap-6">
            {[
              { label: '직접 트레이딩', items: ['24시간 모니터링 필요', '감에 의존한 매매', '심리적 스트레스', '높은 손실 위험'], bad: true },
              { label: '알파시스템', items: ['24시간 자동 운영', 'AI 기반 데이터 매매', '설정 후 방치 가능', '리스크 자동 관리'], bad: false, highlight: true },
              { label: '코딩 직접 개발', items: ['파이썬/개발 필수', '수개월의 개발 기간', '유지보수 부담', '증권사 API 연동 복잡'], bad: true },
            ].map((col, i) => (
              <div
                key={i}
                className={`rounded-xl p-5 ${col.highlight ? 'border-2 border-accent bg-accent/5' : 'border border-white/5 bg-white/2'}`}
              >
                <p className={`font-semibold mb-4 text-center ${col.highlight ? 'text-accent' : 'text-slate-400'}`}>
                  {col.label}
                  {col.highlight && <span className="ml-2 text-xs bg-accent text-white rounded-full px-2 py-0.5">추천</span>}
                </p>
                <ul className="space-y-2">
                  {col.items.map((item, j) => (
                    <li key={j} className="flex items-center gap-2 text-sm">
                      <CheckCircle2 className={`w-4 h-4 flex-shrink-0 ${col.highlight ? 'text-success' : 'text-danger/50'}`} />
                      <span className={col.highlight ? 'text-white' : 'text-slate-500'}>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </motion.div>
      </div>
    </section>
  )
}

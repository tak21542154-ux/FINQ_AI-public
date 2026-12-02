'use client'

import { motion, useInView } from 'framer-motion'
import { useRef } from 'react'
import { ArrowRight, Zap, Shield, TrendingUp } from 'lucide-react'

interface FinalCTASectionProps {
  onTrialClick?: () => void
}

export default function FinalCTASection({ onTrialClick }: FinalCTASectionProps) {
  const ref = useRef(null)
  const inView = useInView(ref, { once: true, margin: '-100px' })

  return (
    <section id="final-cta" className="py-24 relative overflow-hidden">
      <div className="absolute inset-0 bg-gradient-to-br from-[#0A0E1A] via-[#0F172A] to-[#0A0E1A]" />
      {/* Glow */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[400px] rounded-full bg-accent/10 blur-3xl pointer-events-none" />
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[300px] h-[200px] rounded-full bg-success/5 blur-2xl pointer-events-none" />

      <div className="max-w-3xl mx-auto px-6 relative text-center" ref={ref}>
        <motion.div
          initial={{ opacity: 1 }}
          animate={inView ? { opacity: 1, scale: 1 } : {}}
          transition={{ duration: 0.7 }}
        >
          <div className="inline-flex items-center gap-2 glass rounded-full px-4 py-2 mb-8 border border-accent/20">
            <div className="w-2 h-2 rounded-full bg-success animate-pulse" />
            <span className="text-sm text-slate-300">지금 바로 시작 가능합니다</span>
          </div>

          <h2 className="text-4xl md:text-5xl font-bold text-white mb-6 leading-tight tracking-tight">
            오늘 밤 잠든 사이에도<br />
            <span className="gradient-text-profit">돈이 들어오게 하세요</span>
          </h2>

          <p className="text-slate-400 text-lg mb-10 max-w-xl mx-auto leading-relaxed">
            알파시스템은 지금 이 순간도 누군가의 계좌에서<br />
            수익을 만들고 있습니다.
          </p>

          <div className="flex flex-col sm:flex-row gap-4 justify-center mb-8">
            <a href="#pricing" className="btn-cta flex items-center justify-center gap-2 w-full sm:w-auto text-lg px-8 py-4">
              <Zap className="w-5 h-5" />
              지금 무료로 시작하기
              <ArrowRight className="w-5 h-5" />
            </a>
          </div>

          {/* Trust Points */}
          <div className="flex flex-wrap justify-center gap-6">
            {[
              { icon: Shield, text: '30일 환불 보장' },
              { icon: TrendingUp, text: '신용카드 불필요' },
              { icon: Zap, text: '3분 설정 완료' },
            ].map(({ icon: Icon, text }) => (
              <div key={text} className="flex items-center gap-2 text-slate-400 text-sm">
                <Icon className="w-4 h-4 text-success" />
                {text}
              </div>
            ))}
          </div>
        </motion.div>
      </div>
    </section>
  )
}

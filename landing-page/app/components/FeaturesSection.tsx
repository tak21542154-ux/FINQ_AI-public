'use client'

import { motion } from 'framer-motion'
import { useInView } from 'framer-motion'
import { useRef } from 'react'
import { Brain, BarChart3, Bell, ShieldCheck, Repeat2, LineChart, Globe, Smartphone } from 'lucide-react'

const features = [
  {
    icon: Brain,
    title: 'AI 매매 전략 엔진',
    desc: '머신러닝 기반으로 시장 패턴을 학습하며 지속 진화하는 자동매매 알고리즘',
    badge: 'CORE',
    color: 'text-accent',
    bg: 'bg-accent/10',
  },
  {
    icon: ShieldCheck,
    title: '자동 리스크 관리',
    desc: '손절가 자동 설정, 포지션 사이징, VaR 기반 위험 노출 자동 제한',
    badge: 'SAFETY',
    color: 'text-success',
    bg: 'bg-success/10',
  },
  {
    icon: BarChart3,
    title: '백테스팅 시뮬레이터',
    desc: '10년치 과거 데이터로 전략 성과를 먼저 검증. 실전 투입 전 충분한 테스트',
    badge: 'PRO',
    color: 'text-warning',
    bg: 'bg-warning/10',
  },
  {
    icon: Bell,
    title: '실시간 알림',
    desc: '카카오톡·이메일로 매수/매도 체결, 손익 현황을 즉시 알림',
    badge: 'FREE',
    color: 'text-accent',
    bg: 'bg-accent/10',
  },
  {
    icon: LineChart,
    title: '멀티 전략 운영',
    desc: '여러 전략을 동시에 운영해 분산투자 효과. 리스크 최소화, 수익 극대화',
    badge: 'PRO',
    color: 'text-success',
    bg: 'bg-success/10',
  },
  {
    icon: Repeat2,
    title: '자동 리밸런싱',
    desc: '목표 포트폴리오 비중 유지를 위한 자동 리밸런싱. 마음 편한 장기투자',
    badge: 'PRO',
    color: 'text-warning',
    bg: 'bg-warning/10',
  },
  {
    icon: Globe,
    title: '국내외 시장 지원',
    desc: 'KOSPI/KOSDAQ + 나스닥/S&P500 + 암호화폐까지 멀티 마켓 지원',
    badge: 'VIP',
    color: 'text-accent',
    bg: 'bg-accent/10',
  },
  {
    icon: Smartphone,
    title: '모바일 앱',
    desc: 'iOS·안드로이드 앱으로 어디서나 포트폴리오 현황 확인 및 전략 관리',
    badge: 'PRO',
    color: 'text-success',
    bg: 'bg-success/10',
  },
]

const badgeColors: Record<string, string> = {
  CORE: 'bg-accent/20 text-accent',
  SAFETY: 'bg-success/20 text-success',
  PRO: 'bg-purple-500/20 text-purple-400',
  FREE: 'bg-slate-500/20 text-slate-400',
  VIP: 'bg-warning/20 text-warning',
}

export default function FeaturesSection() {
  const ref = useRef(null)
  const inView = useInView(ref, { once: true, margin: '-100px' })

  return (
    <section id="features" className="py-24 relative">
      <div className="absolute inset-0 bg-gradient-to-b from-[#0A0E1A] to-[#070A14]" />
      <div className="max-w-6xl mx-auto px-6 relative">
        <motion.div
          ref={ref}
          initial={{ opacity: 1 }}
          animate={inView ? { opacity: 1, y: 0 } : {}}
          className="text-center mb-16"
        >
          <span className="inline-block glass rounded-full px-4 py-1.5 text-sm text-slate-400 mb-4 border border-white/5">
            핵심 기능
          </span>
          <h2 className="text-3xl md:text-4xl font-bold text-white mb-4">
            전문 투자자가 쓰는 도구,<br />
            <span className="gradient-text-blue">이제 당신 손 안에</span>
          </h2>
          <p className="text-slate-400 max-w-xl mx-auto">
            헤지펀드 수준의 자동화 시스템을<br />
            월 구독료로 사용하세요
          </p>
        </motion.div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {features.map((feat, i) => (
            <motion.div
              key={i}
              initial={{ opacity: 1 }}
              animate={inView ? { opacity: 1, y: 0 } : {}}
              transition={{ delay: 0.1 + i * 0.07 }}
              className="glass rounded-xl p-5 border border-white/5 hover:border-accent/20 transition-all group cursor-default"
            >
              <div className="flex items-start justify-between mb-4">
                <div className={`${feat.bg} w-10 h-10 rounded-lg flex items-center justify-center group-hover:scale-110 transition-transform`}>
                  <feat.icon className={`w-5 h-5 ${feat.color}`} />
                </div>
                <span className={`text-xs font-mono font-semibold rounded-full px-2 py-0.5 ${badgeColors[feat.badge] || ''}`}>
                  {feat.badge}
                </span>
              </div>
              <h3 className="text-white font-semibold text-sm mb-2">{feat.title}</h3>
              <p className="text-slate-500 text-xs leading-relaxed">{feat.desc}</p>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  )
}

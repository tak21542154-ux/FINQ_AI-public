'use client'

import { motion, useInView } from 'framer-motion'
import { useRef, useState } from 'react'
import { Check, Zap, Star } from 'lucide-react'

interface PricingSectionProps {
  onTrialClick?: () => void
}

const plans = [
  {
    name: 'Free',
    price: 0,
    period: '영원히',
    desc: '자동매매를 처음 시작하는 분들을 위한 체험 플랜',
    features: [
      '1개 전략 운영',
      '모의투자 지원',
      '기본 알림 (이메일)',
      '5개 종목 추적',
      '일간 리포트',
    ],
    cta: '무료로 시작',
    popular: false,
    color: 'border-white/10',
    btnClass: 'border border-white/20 text-white hover:bg-white/5',
  },
  {
    name: 'Starter',
    price: 29900,
    period: '월',
    desc: '첫 자동매매 수익을 경험하고 싶은 직장인을 위한 플랜',
    features: [
      '3개 전략 동시 운영',
      '실전 자동매매',
      '카카오톡 알림',
      '20개 종목 추적',
      '주간 분석 리포트',
      '손절/익절 자동화',
    ],
    cta: '시작하기',
    popular: false,
    color: 'border-accent/20',
    btnClass: 'border border-accent text-accent hover:bg-accent/10',
  },
  {
    name: 'Pro',
    price: 49900,
    period: '월',
    desc: '진지하게 부수입을 늘리고 싶은 분들을 위한 추천 플랜',
    features: [
      '10개 전략 동시 운영',
      '백테스팅 무제한',
      '멀티 시장 지원 (코스피/나스닥)',
      '100개 종목 추적',
      '실시간 리포트 + 알림',
      '자동 리밸런싱',
      'AI 전략 최적화',
      '우선 고객지원',
    ],
    cta: '지금 시작하기',
    popular: true,
    color: 'border-accent',
    btnClass: 'btn-cta w-full justify-center',
  },
  {
    name: 'VIP',
    price: 99900,
    period: '월',
    desc: '수익을 극대화하는 헤비유저와 소형 펀드를 위한 플랜',
    features: [
      '무제한 전략 운영',
      '전 시장 지원 (해외+암호화폐)',
      '전용 AI 모델',
      '맞춤형 전략 개발',
      '전용 매니저 배정',
      '월간 1:1 컨설팅',
      'API 접근 권한',
      'SLA 보장 (99.9% 업타임)',
    ],
    cta: '문의하기',
    popular: false,
    color: 'border-warning/20',
    btnClass: 'border border-warning/50 text-warning hover:bg-warning/10',
  },
]

export default function PricingSection({ onTrialClick }: PricingSectionProps) {
  const ref = useRef(null)
  const inView = useInView(ref, { once: true, margin: '-100px' })
  const [annually, setAnnually] = useState(false)

  return (
    <section id="pricing" className="py-24 relative overflow-hidden">
      <div className="absolute inset-0 bg-gradient-to-b from-[#070A14] to-[#0A0E1A]" />
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full max-w-3xl h-px bg-gradient-to-r from-transparent via-accent/30 to-transparent" />

      <div className="max-w-6xl mx-auto px-6 relative">
        <motion.div
          ref={ref}
          initial={{ opacity: 1 }}
          animate={inView ? { opacity: 1, y: 0 } : {}}
          className="text-center mb-12"
        >
          <span className="inline-block glass rounded-full px-4 py-1.5 text-sm text-slate-400 mb-4 border border-white/5">
            요금제
          </span>
          <h2 className="text-3xl md:text-4xl font-bold text-white mb-4">
            투명한 요금,<br />
            <span className="gradient-text-blue">숨겨진 수수료 없음</span>
          </h2>
          <p className="text-slate-400 mb-8">언제든 플랜 변경 가능 · 해지 위약금 없음 · 30일 환불 보장</p>

          {/* Toggle */}
          <div className="inline-flex items-center gap-3 glass rounded-full px-4 py-2 border border-white/10">
            <span className={`text-sm ${!annually ? 'text-white' : 'text-slate-500'}`}>월간</span>
            <button
              onClick={() => setAnnually(!annually)}
              className={`relative w-10 h-5 rounded-full transition-colors cursor-pointer ${annually ? 'bg-accent' : 'bg-slate-600'}`}
            >
              <span className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white transition-transform ${annually ? 'translate-x-5' : ''}`} />
            </button>
            <span className={`text-sm ${annually ? 'text-white' : 'text-slate-500'}`}>
              연간
              <span className="ml-1.5 text-xs text-success font-semibold">20% 할인</span>
            </span>
          </div>
        </motion.div>

        {/* Plans Grid */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5 items-start">
          {plans.map((plan, i) => (
            <motion.div
              key={i}
              initial={{ opacity: 1 }}
              animate={inView ? { opacity: 1, y: 0 } : {}}
              transition={{ delay: 0.1 + i * 0.1 }}
              className={`relative rounded-2xl p-6 border ${plan.color} glass transition-all ${
                plan.popular ? 'pricing-card-popular' : ''
              }`}
            >
              {/* Popular Badge */}
              {plan.popular && (
                <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                  <div className="flex items-center gap-1 bg-accent text-white text-xs font-semibold px-3 py-1 rounded-full">
                    <Star className="w-3 h-3 fill-white" />
                    가장 인기
                  </div>
                </div>
              )}

              {/* Plan Name & Desc */}
              <div className="mb-5">
                <h3 className="text-white font-bold text-lg mb-1">{plan.name}</h3>
                <p className="text-slate-500 text-xs leading-relaxed">{plan.desc}</p>
              </div>

              {/* Price */}
              <div className="mb-5">
                {plan.price === 0 ? (
                  <div className="flex items-baseline gap-1">
                    <span className="text-4xl font-bold text-white font-mono">0</span>
                    <span className="text-slate-400 text-sm">원</span>
                  </div>
                ) : (
                  <div>
                    {annually && (
                      <p className="text-slate-500 text-sm line-through mb-0.5 font-mono">
                        ₩{plan.price.toLocaleString()}
                      </p>
                    )}
                    <div className="flex items-baseline gap-1">
                      <span className="text-4xl font-bold text-white font-mono">
                        {annually ? Math.floor(plan.price * 0.8).toLocaleString() : plan.price.toLocaleString()}
                      </span>
                      <span className="text-slate-400 text-sm">원/{plan.period}</span>
                    </div>
                    {annually && (
                      <p className="text-success text-xs mt-1 font-mono">
                        연 {Math.floor(plan.price * 0.8 * 12).toLocaleString()}원
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* CTA */}
              {plan.popular ? (
                <a href="#" className={`${plan.btnClass} flex items-center gap-2 rounded-button px-4 py-3 text-sm font-semibold cursor-pointer mb-5 text-center`}>
                  <Zap className="w-4 h-4" />
                  {plan.cta}
                </a>
              ) : plan.name === 'Free' && onTrialClick ? (
                <button onClick={onTrialClick} className={`${plan.btnClass} flex items-center justify-center rounded-button px-4 py-3 text-sm font-semibold cursor-pointer mb-5 transition-all`}>
                  {plan.cta}
                </button>
              ) : (
                <a href="#" className={`${plan.btnClass} flex items-center justify-center rounded-button px-4 py-3 text-sm font-semibold cursor-pointer mb-5 transition-all`}>
                  {plan.cta}
                </a>
              )}

              {/* Features */}
              <ul className="space-y-2.5">
                {plan.features.map((feat, j) => (
                  <li key={j} className="flex items-start gap-2 text-sm">
                    <Check className={`w-4 h-4 flex-shrink-0 mt-0.5 ${plan.popular ? 'text-success' : 'text-slate-500'}`} />
                    <span className={plan.popular ? 'text-slate-200' : 'text-slate-400'}>{feat}</span>
                  </li>
                ))}
              </ul>
            </motion.div>
          ))}
        </div>

        {/* Bottom Note */}
        <motion.p
          initial={{ opacity: 1 }}
          animate={inView ? { opacity: 1 } : {}}
          transition={{ delay: 0.7 }}
          className="text-center text-slate-500 text-sm mt-10"
        >
          모든 플랜은 30일 환불 보장 · 언제든 업그레이드/다운그레이드 가능
        </motion.p>
      </div>
    </section>
  )
}

'use client'

import { motion, useInView } from 'framer-motion'
import { useRef, useEffect, useState } from 'react'
import { Star, TrendingUp } from 'lucide-react'

const stats = [
  { value: 1247, suffix: '명', label: '현재 사용자' },
  { value: 73.2, suffix: '%', label: '평균 승률', decimal: true },
  { value: 2.4, suffix: '억', label: '누적 수익금', decimal: true },
  { value: 4.9, suffix: '/5', label: '평균 만족도', decimal: true },
]

const reviews = [
  {
    name: '김민준',
    job: '직장인 / 서울',
    rating: 5,
    text: '3개월 사용했는데 월 평균 38만원 수익 중입니다. 코딩 전혀 모르는데도 설정 5분만에 돌아가요. 진짜 "나 대신 벌어오는 직원" 느낌.',
    profit: '+38만원/월',
    color: '#3B82F6',
  },
  {
    name: '이수진',
    job: '프리랜서 / 부산',
    rating: 5,
    text: '주식 손실만 2년 봤는데, 알파시스템 쓰고 나서 첫 달부터 흑자 전환됐어요. 리스크 관리가 자동으로 돼서 밤에 불안하지 않아요.',
    profit: '+61만원/월',
    color: '#10B981',
  },
  {
    name: '박성훈',
    job: '자영업자 / 인천',
    rating: 5,
    text: 'Pro 플랜으로 6개월째 쓰는 중. 가게 일 하면서 신경 안 써도 계좌가 알아서 불어나고 있어요. 진심으로 강추합니다.',
    profit: '+127만원/6개월',
    color: '#F59E0B',
  },
  {
    name: '정유진',
    job: '간호사 / 대전',
    rating: 5,
    text: '야근이 많아서 주식 볼 시간이 없었는데, 알파시스템 이후로 자면서도 수익이 나요. VIP 플랜 업그레이드하길 잘한 것 같아요.',
    profit: '+89만원/월',
    color: '#8B5CF6',
  },
]

function Counter({ value, suffix, decimal }: { value: number; suffix: string; decimal?: boolean }) {
  const [count, setCount] = useState(0)
  const ref = useRef(null)
  const inView = useInView(ref, { once: true })

  useEffect(() => {
    if (!inView) return
    const duration = 1500
    const steps = 60
    const increment = value / steps
    let current = 0
    const timer = setInterval(() => {
      current += increment
      if (current >= value) {
        setCount(value)
        clearInterval(timer)
      } else {
        setCount(current)
      }
    }, duration / steps)
    return () => clearInterval(timer)
  }, [inView, value])

  return (
    <span ref={ref} className="font-mono">
      {decimal ? count.toFixed(1) : Math.floor(count).toLocaleString()}
      {suffix}
    </span>
  )
}

export default function SocialProofSection() {
  const ref = useRef(null)
  const inView = useInView(ref, { once: true, margin: '-100px' })

  return (
    <section id="social-proof" className="py-24 bg-[#070A14] relative">
      <div className="absolute inset-0 grid-pattern opacity-20" />
      <div className="max-w-6xl mx-auto px-6 relative">
        <motion.div
          ref={ref}
          initial={{ opacity: 1 }}
          animate={inView ? { opacity: 1, y: 0 } : {}}
          className="text-center mb-16"
        >
          <span className="inline-block glass rounded-full px-4 py-1.5 text-sm text-slate-400 mb-4 border border-white/5">
            실제 사용자 후기
          </span>
          <h2 className="text-3xl md:text-4xl font-bold text-white mb-4">
            이미 <span className="gradient-text-profit">1,247명</span>이<br />
            자동 수익을 만들고 있습니다
          </h2>
        </motion.div>

        {/* Stats Row */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-16">
          {stats.map((stat, i) => (
            <motion.div
              key={i}
              initial={{ opacity: 1 }}
              animate={inView ? { opacity: 1, scale: 1 } : {}}
              transition={{ delay: 0.1 + i * 0.1 }}
              className="glass rounded-xl p-6 text-center border border-white/5"
            >
              <p className="text-3xl font-bold gradient-text-profit mb-1">
                <Counter value={stat.value} suffix={stat.suffix} decimal={stat.decimal} />
              </p>
              <p className="text-slate-400 text-sm">{stat.label}</p>
            </motion.div>
          ))}
        </div>

        {/* Review Cards */}
        <div className="grid md:grid-cols-2 gap-5">
          {reviews.map((review, i) => (
            <motion.div
              key={i}
              initial={{ opacity: 1 }}
              animate={inView ? { opacity: 1, y: 0 } : {}}
              transition={{ delay: 0.3 + i * 0.1 }}
              className="glass rounded-xl p-6 border border-white/5 hover:border-accent/20 transition-all"
            >
              <div className="flex items-start justify-between mb-4">
                <div className="flex items-center gap-3">
                  <div
                    className="w-10 h-10 rounded-full flex items-center justify-center font-bold text-white text-sm"
                    style={{ backgroundColor: review.color + '33', border: `1.5px solid ${review.color}40` }}
                  >
                    <span style={{ color: review.color }}>{review.name[0]}</span>
                  </div>
                  <div>
                    <p className="text-white font-semibold text-sm">{review.name}</p>
                    <p className="text-slate-500 text-xs">{review.job}</p>
                  </div>
                </div>
                <div className="flex items-center gap-1 bg-success/10 rounded-lg px-2.5 py-1">
                  <TrendingUp className="w-3.5 h-3.5 text-success" />
                  <span className="text-success text-xs font-mono font-semibold">{review.profit}</span>
                </div>
              </div>

              <div className="flex gap-0.5 mb-3">
                {Array.from({ length: review.rating }).map((_, j) => (
                  <Star key={j} className="w-4 h-4 fill-warning text-warning" />
                ))}
              </div>

              <p className="text-slate-300 text-sm leading-relaxed">{review.text}</p>
            </motion.div>
          ))}
        </div>

        {/* Trust Badges */}
        <motion.div
          initial={{ opacity: 1 }}
          animate={inView ? { opacity: 1 } : {}}
          transition={{ delay: 0.8 }}
          className="flex flex-wrap justify-center gap-6 mt-12"
        >
          {['금융위원회 등록 자문사', 'ISO 27001 보안 인증', '금융감독원 신고 완료', '개인정보보호 우수기관'].map((badge) => (
            <div key={badge} className="flex items-center gap-2 text-slate-500 text-xs">
              <div className="w-1.5 h-1.5 rounded-full bg-success" />
              {badge}
            </div>
          ))}
        </motion.div>
      </div>
    </section>
  )
}

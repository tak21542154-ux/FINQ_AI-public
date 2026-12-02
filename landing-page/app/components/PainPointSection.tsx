'use client'

import { motion } from 'framer-motion'
import { useInView } from 'framer-motion'
import { useRef } from 'react'
import { XCircle } from 'lucide-react'

const pains = [
  {
    text: '월급만으로는 부족한데, 뭘 해야 할지 모르겠다',
    sub: '물가는 오르는데 월급은 제자리',
  },
  {
    text: '주식 투자 해봤는데, 감으로 하니까 매번 손실',
    sub: '멘탈만 망가지고 계좌는 녹아내려',
  },
  {
    text: '자동매매? 코딩을 배워야 한다며?',
    sub: '파이썬 공부했지만 실전엔 못 써먹음',
  },
  {
    text: '사기 같은 서비스에 이미 돈을 잃었다',
    sub: '리딩방, 유료 리포트... 다 소용없었다',
  },
]

export default function PainPointSection() {
  const ref = useRef(null)
  const inView = useInView(ref, { once: true, margin: '-100px' })

  return (
    <section id="pain-point" className="py-24 bg-[#070A14] relative">
      <div className="absolute inset-0 grid-pattern opacity-30" />
      <div className="max-w-4xl mx-auto px-6 relative">
        <motion.div
          ref={ref}
          initial={{ opacity: 1 }}
          animate={inView ? { opacity: 1, y: 0 } : {}}
          transition={{ duration: 0.6 }}
          className="text-center mb-12"
        >
          <span className="inline-block glass rounded-full px-4 py-1.5 text-sm text-slate-400 mb-4 border border-white/5">
            혹시 이런 고민하고 계신가요?
          </span>
          <h2 className="text-3xl md:text-4xl font-bold text-white leading-tight">
            투자 하고 싶지만<br />
            <span className="gradient-text-blue">어디서부터 시작해야 할지</span> 모르겠다
          </h2>
        </motion.div>

        <div className="grid md:grid-cols-2 gap-4">
          {pains.map((pain, i) => (
            <motion.div
              key={i}
              initial={{ opacity: 1 }}
              animate={inView ? { opacity: 1, x: 0 } : {}}
              transition={{ delay: 0.2 + i * 0.1, duration: 0.5 }}
              className="glass rounded-xl p-5 border border-danger/10 hover:border-danger/20 transition-colors group"
            >
              <div className="flex gap-3">
                <XCircle className="w-5 h-5 text-danger/60 flex-shrink-0 mt-0.5 group-hover:text-danger transition-colors" />
                <div>
                  <p className="text-white font-medium leading-snug mb-1">{pain.text}</p>
                  <p className="text-slate-500 text-sm">{pain.sub}</p>
                </div>
              </div>
            </motion.div>
          ))}
        </div>

        <motion.p
          initial={{ opacity: 1 }}
          animate={inView ? { opacity: 1, y: 0 } : {}}
          transition={{ delay: 0.7 }}
          className="text-center text-slate-400 mt-10 text-lg"
        >
          이 고민들, 이제{' '}
          <span className="text-white font-semibold">알파시스템이 해결해드립니다.</span>
        </motion.p>
      </div>
    </section>
  )
}

'use client'

import { motion } from 'framer-motion'
import { ArrowRight, TrendingUp, Shield, Zap } from 'lucide-react'

const chartData = [32, 28, 45, 38, 52, 48, 65, 58, 72, 68, 85, 80, 95, 90, 108]

export default function HeroSection() {
  return (
    <section className="relative min-h-screen flex items-center overflow-hidden" id="hero">
      {/* Background */}
      <div className="absolute inset-0 bg-gradient-to-br from-[#0A0E1A] via-[#0F172A] to-[#0A0E1A]" />
      <div className="absolute inset-0 grid-pattern opacity-50" />
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[600px] bg-gradient-radial-blue opacity-40 pointer-events-none" />

      {/* Animated Orbs */}
      <motion.div
        animate={{ scale: [1, 1.2, 1], opacity: [0.3, 0.5, 0.3] }}
        transition={{ duration: 4, repeat: Infinity }}
        className="absolute top-20 right-1/4 w-64 h-64 rounded-full bg-accent/10 blur-3xl pointer-events-none"
      />
      <motion.div
        animate={{ scale: [1, 1.3, 1], opacity: [0.2, 0.4, 0.2] }}
        transition={{ duration: 5, repeat: Infinity, delay: 1 }}
        className="absolute bottom-20 left-1/4 w-48 h-48 rounded-full bg-success/10 blur-3xl pointer-events-none"
      />

      <div className="relative max-w-6xl mx-auto px-6 pt-32 pb-20 w-full">
        <div className="grid lg:grid-cols-2 gap-12 items-center">
          {/* Left Content */}
          <div>
            {/* Badge */}
            <motion.div
              initial={{ opacity: 1 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1 }}
              className="inline-flex items-center gap-2 glass rounded-full px-4 py-2 mb-6 border border-accent/20"
            >
              <div className="w-2 h-2 rounded-full bg-success animate-pulse" />
              <span className="text-sm text-slate-300">실시간 자동매매 시스템 운영 중</span>
            </motion.div>

            {/* Headline */}
            <motion.h1
              initial={{ opacity: 1 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2, duration: 0.7 }}
              className="text-4xl md:text-5xl lg:text-[3.5rem] font-bold text-white leading-tight tracking-tight mb-6"
            >
              나 대신{' '}
              <span className="gradient-text-profit">월급 벌어오는</span>
              <br />
              직원을 만드세요
            </motion.h1>

            {/* Subheading */}
            <motion.p
              initial={{ opacity: 1 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.4 }}
              className="text-slate-400 text-lg leading-relaxed mb-8"
            >
              코딩 없이 설정 3분.<br />
              알파시스템이 24시간 주식시장을 분석하고,<br />
              자동으로 수익을 만들어냅니다.
            </motion.p>

            {/* CTA Group */}
            <motion.div
              initial={{ opacity: 1 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.5 }}
              className="flex flex-col sm:flex-row gap-4 mb-8"
            >
              <a href="#pricing" className="btn-cta flex items-center justify-center gap-2 w-full sm:w-auto">
                무료로 시작하기
                <ArrowRight className="w-5 h-5" />
              </a>
              <a
                href="#how-it-works"
                className="flex items-center justify-center gap-2 glass rounded-button px-6 py-4 text-slate-300 hover:text-white hover:border-accent/30 border border-white/10 transition-all cursor-pointer"
              >
                작동 원리 보기
              </a>
            </motion.div>

            {/* Social Proof Mini */}
            <motion.div
              initial={{ opacity: 1 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.7 }}
              className="flex items-center gap-4"
            >
              <div className="flex -space-x-2">
                {['#3B82F6', '#10B981', '#F59E0B', '#EF4444', '#8B5CF6'].map((color, i) => (
                  <div
                    key={i}
                    className="w-8 h-8 rounded-full border-2 border-[#0A0E1A] flex items-center justify-center text-white text-xs font-bold"
                    style={{ backgroundColor: color }}
                  >
                    {['K', 'L', 'P', 'S', 'J'][i]}
                  </div>
                ))}
              </div>
              <div className="text-sm text-slate-400">
                <span className="text-white font-semibold font-mono">1,247명</span>이 이미 시작했습니다
              </div>
            </motion.div>
          </div>

          {/* Right: Dashboard Mock */}
          <motion.div
            initial={{ opacity: 1 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.4, duration: 0.8 }}
            className="hidden lg:block"
          >
            <div className="relative">
              {/* Main Dashboard */}
              <div className="glass rounded-2xl p-6 border border-white/10">
                {/* Header */}
                <div className="flex items-center justify-between mb-6">
                  <div>
                    <p className="text-slate-400 text-xs mb-1">오늘의 수익</p>
                    <p className="text-2xl font-bold text-white font-mono">
                      +<span className="gradient-text-profit">₩ 124,500</span>
                    </p>
                  </div>
                  <div className="bg-success/10 rounded-lg px-3 py-1.5 flex items-center gap-1.5">
                    <TrendingUp className="w-4 h-4 text-success" />
                    <span className="text-success text-sm font-mono font-semibold">+8.3%</span>
                  </div>
                </div>

                {/* Chart */}
                <div className="relative h-32 mb-4">
                  <svg viewBox="0 0 300 120" className="w-full h-full">
                    <defs>
                      <linearGradient id="chartGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#10B981" stopOpacity="0.3" />
                        <stop offset="100%" stopColor="#10B981" stopOpacity="0" />
                      </linearGradient>
                    </defs>
                    <path
                      d={`M ${chartData.map((v, i) => `${i * 20},${120 - v}`).join(' L ')} L ${(chartData.length - 1) * 20},120 L 0,120 Z`}
                      fill="url(#chartGrad)"
                    />
                    <path
                      d={`M ${chartData.map((v, i) => `${i * 20},${120 - v}`).join(' L ')}`}
                      fill="none"
                      stroke="#10B981"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <motion.circle
                      cx={(chartData.length - 1) * 20}
                      cy={120 - chartData[chartData.length - 1]}
                      r="5"
                      fill="#10B981"
                      animate={{ scale: [1, 1.4, 1] }}
                      transition={{ duration: 1.5, repeat: Infinity }}
                    />
                  </svg>
                </div>

                {/* Stats Row */}
                <div className="grid grid-cols-3 gap-3">
                  {[
                    { label: '총 수익', value: '+2,340,000', unit: '원' },
                    { label: '승률', value: '73.2', unit: '%' },
                    { label: '거래 수', value: '1,847', unit: '건' },
                  ].map((stat) => (
                    <div key={stat.label} className="bg-white/5 rounded-lg p-3 text-center">
                      <p className="text-slate-400 text-xs mb-1">{stat.label}</p>
                      <p className="text-white font-mono font-semibold text-sm">
                        {stat.value}
                        <span className="text-slate-400 text-xs ml-0.5">{stat.unit}</span>
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Floating Cards */}
              <motion.div
                animate={{ y: [0, -8, 0] }}
                transition={{ duration: 3, repeat: Infinity }}
                className="absolute -top-4 -right-4 glass rounded-xl p-3 border border-success/20 flex items-center gap-2"
              >
                <Zap className="w-4 h-4 text-success" />
                <div>
                  <p className="text-xs text-slate-400">매수 체결</p>
                  <p className="text-white text-xs font-mono font-semibold">삼성전자 +2.1%</p>
                </div>
              </motion.div>

              <motion.div
                animate={{ y: [0, 8, 0] }}
                transition={{ duration: 3.5, repeat: Infinity, delay: 0.5 }}
                className="absolute -bottom-4 -left-4 glass rounded-xl p-3 border border-accent/20 flex items-center gap-2"
              >
                <Shield className="w-4 h-4 text-accent" />
                <div>
                  <p className="text-xs text-slate-400">리스크 관리</p>
                  <p className="text-white text-xs font-mono font-semibold">손실률 0.8%</p>
                </div>
              </motion.div>
            </div>
          </motion.div>
        </div>

        {/* Ticker Bar */}
        <motion.div
          initial={{ opacity: 1 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 1 }}
          className="mt-16 border-t border-white/5 pt-8 overflow-hidden"
        >
          <div className="flex gap-8 animate-ticker whitespace-nowrap">
            {['KOSPI +1.2%', 'KOSDAQ +0.8%', '삼성전자 ▲72,100', 'SK하이닉스 ▲125,000', 'NAVER ▲195,500', 'KAKAO ▲48,200', 'LG에너지솔루션 ▲398,000', 'KOSPI +1.2%', 'KOSDAQ +0.8%', '삼성전자 ▲72,100', 'SK하이닉스 ▲125,000', 'NAVER ▲195,500', 'KAKAO ▲48,200', 'LG에너지솔루션 ▲398,000'].map((item, i) => (
              <span key={i} className="text-sm text-success/70 font-mono flex-shrink-0">{item}</span>
            ))}
          </div>
        </motion.div>
      </div>
    </section>
  )
}

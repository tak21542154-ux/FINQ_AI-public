'use client'

import { useState, useEffect } from 'react'
import { motion } from 'framer-motion'
import { TrendingUp, Menu, X } from 'lucide-react'

export default function Navbar() {
  const [scrolled, setScrolled] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 20)
    window.addEventListener('scroll', handleScroll)
    return () => window.removeEventListener('scroll', handleScroll)
  }, [])

  const navItems = [
    { label: '기능', href: '#features' },
    { label: '후기', href: '#social-proof' },
    { label: '요금제', href: '#pricing' },
    { label: 'FAQ', href: '#faq' },
  ]

  return (
    <motion.nav
      initial={{ y: -80 }}
      animate={{ y: 0 }}
      transition={{ duration: 0.5 }}
      style={{ position: 'fixed', top: 0, left: 0, right: 0, zIndex: 50, transition: 'all 0.3s' }}
      className={scrolled ? 'glass border-b border-white/5' : ''}
    >
      <div style={{ maxWidth: '72rem', margin: '0 auto', padding: '1rem 1.5rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        {/* Logo */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <div style={{ width: '2rem', height: '2rem', borderRadius: '0.5rem', background: 'linear-gradient(135deg, #3B82F6 0%, #2563EB 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <TrendingUp style={{ width: '1rem', height: '1rem', color: 'white' }} />
          </div>
          <span style={{ fontWeight: 700, color: 'white', fontSize: '1.125rem', letterSpacing: '-0.02em' }}>알파시스템</span>
        </div>

        {/* Desktop Nav */}
        <div style={{ display: 'none' }} className="hidden md:flex" >
          <div style={{ display: 'flex', alignItems: 'center', gap: '2rem' }}>
            {navItems.map((item) => (
              <a key={item.href} href={item.href} style={{ color: '#94A3B8', textDecoration: 'none', fontSize: '0.875rem', transition: 'color 0.2s' }}
                onMouseEnter={e => (e.currentTarget.style.color = 'white')}
                onMouseLeave={e => (e.currentTarget.style.color = '#94A3B8')}
              >
                {item.label}
              </a>
            ))}
          </div>
        </div>

        {/* Desktop CTA */}
        <div className="hidden md:flex" style={{ alignItems: 'center', gap: '0.75rem' }}>
          <a href="#pricing" style={{ color: '#94A3B8', fontSize: '0.875rem', textDecoration: 'none' }}>로그인</a>
          <a href="#pricing" className="btn-cta" style={{ fontSize: '0.875rem', padding: '0.6rem 1.25rem' }}>무료 시작하기</a>
        </div>

        {/* Mobile Toggle */}
        <button className="md:hidden" style={{ background: 'none', border: 'none', color: '#94A3B8', cursor: 'pointer' }} onClick={() => setMobileOpen(!mobileOpen)}>
          {mobileOpen ? <X style={{ width: '1.5rem', height: '1.5rem' }} /> : <Menu style={{ width: '1.5rem', height: '1.5rem' }} />}
        </button>
      </div>

      {/* Mobile Menu */}
      {mobileOpen && (
        <motion.div initial={{ opacity: 1 }} animate={{ opacity: 1, y: 0 }}
          className="glass md:hidden"
          style={{ borderTop: '1px solid rgba(255,255,255,0.05)', padding: '1rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}
        >
          {navItems.map((item) => (
            <a key={item.href} href={item.href} style={{ color: '#CBD5E1', fontSize: '0.875rem', textDecoration: 'none' }} onClick={() => setMobileOpen(false)}>
              {item.label}
            </a>
          ))}
          <a href="#pricing" className="btn-cta" style={{ textAlign: 'center', justifyContent: 'center' }}>무료 시작하기</a>
        </motion.div>
      )}
    </motion.nav>
  )
}

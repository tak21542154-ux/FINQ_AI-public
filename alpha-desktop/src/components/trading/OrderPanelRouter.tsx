// 자산군별 주문 패널 디스패처 (v9 — 2026-05-10)
//
// 우선순위:
// 1) 활성 인스턴스(activeInstance.assetClass) 가 있으면 그 자산군 사용
// 2) 활성 인스턴스가 없으면 selectedStock.code 형태로 추정
//    - 6자리 숫자 (KRX 코드) → stock
//    - 'KRW-...' 또는 '/' 포함 → crypto
// 3) 그 외 fallback → stock (기본값)

import { useAppStore } from '../../store/useAppStore'
import { brokerAssetClass } from '../../types'
import OrderPanel from './OrderPanel'
import CoinOrderPanel from './CoinOrderPanel'
import DerivativesOrderPanel from './DerivativesOrderPanel'

function looksLikeCryptoCode(code?: string | null): boolean {
  if (!code) return false
  const c = code.trim().toUpperCase()
  if (c.startsWith('KRW-') || c.startsWith('USDT-') || c.startsWith('BTC-')) return true
  if (c.includes('/')) return true       // BTC/KRW, ETH/USDT 형식
  if (/^[A-Z]{2,6}USDT$/.test(c)) return true  // BTCUSDT, ETHUSDT
  return false
}

function looksLikeKrxCode(code?: string | null): boolean {
  if (!code) return false
  return /^\d{6}$/.test(code.trim())
}

export default function OrderPanelRouter() {
  const instances = useAppStore((s) => s.instances)
  const activeInstanceId = useAppStore((s) => s.activeInstanceId)
  const selectedStock = useAppStore((s) => s.selectedStock)

  const active = instances.find((i) => i.id === activeInstanceId)

  // 1) 인스턴스 자산군 우선
  const fromInstance = active?.assetClass ?? (active ? brokerAssetClass(active.brokerType) : undefined)

  // 2026-07: 국내 선물옵션(kr_futures/kr_options)은 전용 DerivativesOrderPanel.
  //   broker(kis/hantu)가 주식과 공유되므로 인스턴스 명시 자산군으로만 판별한다.
  if (fromInstance === 'kr_futures' || fromInstance === 'kr_options') {
    return <DerivativesOrderPanel />
  }

  // 2) 종목코드 패턴 추정 (인스턴스 자산군이 없거나 mismatch 인 경우)
  // v10.2 — us_stock → stock 패널, spot → crypto 패널 (UI 재사용)
  let resolved: 'stock' | 'crypto' | 'futures' = 'stock'
  if (fromInstance === 'crypto' || fromInstance === 'spot') resolved = 'crypto'
  else if (fromInstance === 'futures') resolved = 'futures'
  else if (fromInstance === 'us_stock' || fromInstance === 'stock') resolved = 'stock'
  else {
    if (looksLikeCryptoCode(selectedStock?.code)) resolved = 'crypto'
    else if (looksLikeKrxCode(selectedStock?.code)) resolved = 'stock'
  }

  if (resolved === 'crypto' || resolved === 'futures') {
    return <CoinOrderPanel />
  }
  return <OrderPanel />
}

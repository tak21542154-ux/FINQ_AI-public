// 선택된 종목 글로벌 store — Context 기반
// 정보 탭에서 클릭 → 시세 탭에서 자동 표시

import React, { createContext, useContext, useState } from 'react';
import type { QuotePriceSource } from '../lib/orderbookFailNote';

// 자산군 — 시세 탭이 실데이터 소스를 고르는 기준 (기본 'stock')
export type SelectedAssetClass = 'stock' | 'us_stock' | 'crypto' | 'spot' | 'futures';

export interface SelectedStock {
  code: string;
  name: string;
  assetClass?: SelectedAssetClass;
  price: number;
  change: number;
  changePct: number;
  volume: number;
  // ★이 `price` 를 **어디서 얻었는가**★ 국내주식은 현재가도 호가 라우트에서 오는데,
  // 그게 막히면 시세 탭이 일봉 오늘 행의 종가로 대신 채운다(`lib/stockQuoteFallback`).
  // 시세 탭은 그때 「일봉 종가 · 실시간 아님」 배지를 다는데, 그 사실이 **store 를 타고
  // 주문 화면까지 가지 않아** 주문 폼은 그 지연된 값을 지정가 칸에 말없이 미리 채웠다.
  // `undefined` 는 «모른다» 다 — 모르면 화면이 아무 말도 하지 않는다(§178).
  priceSource?: QuotePriceSource;
  open?: number;
  high?: number;
  low?: number;
  base?: number;
  upper?: number;
  lower?: number;
  per?: number;
  pbr?: number;
}

// 초기값은 가격 0 (미로딩) — 실시세는 시세 탭 진입 시 백엔드에서 채운다.
// 가짜 초기 가격을 넣지 않는다 (정직 원칙).
const DEFAULT_STOCK: SelectedStock = {
  code: '000390',
  name: '삼화페인트',
  assetClass: 'stock',
  price: 0,
  change: 0,
  changePct: 0,
  volume: 0,
};

interface SelectedContextValue {
  stock: SelectedStock;
  setStock: (s: SelectedStock) => void;
}

const SelectedContext = createContext<SelectedContextValue | null>(null);

export function SelectedStockProvider({ children }: { children: React.ReactNode }) {
  const [stock, setStock] = useState<SelectedStock>(DEFAULT_STOCK);
  return (
    <SelectedContext.Provider value={{ stock, setStock }}>
      {children}
    </SelectedContext.Provider>
  );
}

export function useSelectedStock(): SelectedContextValue {
  const ctx = useContext(SelectedContext);
  if (!ctx) throw new Error('useSelectedStock must be inside SelectedStockProvider');
  return ctx;
}

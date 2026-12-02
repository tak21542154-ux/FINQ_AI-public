// 자산군별 차트 패널 디스패처 (v9 — 2026-05-10)
//
// OrderPanelRouter 와 동일한 로직으로 ChartPanel(주식) / CoinChartPanel(코인) 라우팅.

import { useAppStore } from '../../store/useAppStore'
import { brokerAssetClass } from '../../types'
import ChartPanel from './ChartPanel'
import CoinChartPanel from './CoinChartPanel'

function looksLikeCryptoCode(code?: string | null): boolean {
  if (!code) return false
  const c = code.trim().toUpperCase()
  if (c.startsWith('KRW-') || c.startsWith('USDT-') || c.startsWith('BTC-')) return true
  if (c.includes('/')) return true
  if (/^[A-Z]{2,6}USDT$/.test(c)) return true
  return false
}

function looksLikeKrxCode(code?: string | null): boolean {
  if (!code) return false
  return /^\d{6}$/.test(code.trim())
}

export default function ChartPanelRouter() {
  const instances = useAppStore((s) => s.instances)
  const activeInstanceId = useAppStore((s) => s.activeInstanceId)
  const selectedStock = useAppStore((s) => s.selectedStock)

  const active = instances.find((i) => i.id === activeInstanceId)
  const fromInstance = active?.assetClass ?? (active ? brokerAssetClass(active.brokerType) : undefined)

  // 2026-07: 국내 선물옵션(kr_futures/kr_options) — 전용 차트 소스가 아직 없다.
  //   가짜 캔들/시세를 만들지 않는다(정직 원칙 §178). 빈상태 안내로 대체한다
  //   (기존 KRX 주식 차트를 오용해 '데이터 없음'만 반복 노출 금지).
  //
  // ★「실키 연동 후 제공됩니다」를 뺐다 — 고객이 할 수 있는 일처럼 읽혔다★
  //   (2026-09-20 실측 · 소스로 셌다 · 추측 0건) 이 갈래는 `fromInstance` 가
  //   `kr_futures`·`kr_options` 이면 **무조건** 선다 — 자격증명을 보는 줄이 이 함수에
  //   한 줄도 없다. 즉 고객이 KIS 앱키·시크릿을 넣어도 이 화면은 그대로다.
  //   막는 것은 «시세 TR 을 아직 안 붙였다» 는 제품 쪽 사실이지 고객의 키가 아니다.
  //   어휘는 주문 쪽 한 벌(`liveOrderBlockedNotice`·`backendOrderFailText`)과 맞춘다.
  if (fromInstance === 'kr_futures' || fromInstance === 'kr_options') {
    return (
      <div className="panel h-full flex flex-col">
        <div className="panel-header shrink-0">
          <span className="text-alpha-400 text-xs font-bold">📊 선물옵션 차트</span>
          <span className="text-xxs text-slate-500 ml-2">국내 · KIS</span>
        </div>
        {/* ★`min-h-0` 이 없으면 이 안내는 패널을 뚫고 자란다★ 이 패널의 부모는
            `TradingScreen.tsx:292` 의 `overflow-hidden min-h-0` 셀이고, 높이는
            메인열을 `chartRowRatio` 로 나눈 몫이다 — 호가열(`:242`)과 달리
            **`minHeight:120` 이 없어** `ROW_MIN_RATIO 0.2` 까지 눌린다.
            `flex-1` 만 걸면 flex 항목의 `min-height:auto` 가 내용만큼 자라,
            넘친 만큼이 **스크롤바도 없이 잘려 나간다.**
            실측(2026-09-04, 조각 ㋿⁸⁸ — Electron 오프스크린 + 빌드된 실제 CSS,
            폭 496~1264 × 높이 80~460 × 배율 100~145%, `_measure_chartcol.cjs`):
            이 안내는 아이콘+제목+3줄 설명이라 본문만 **100% 에서 231.9px** 이다.
            96개 조합 중 **56개에서 마지막 줄이 잘리고 스크롤도 없어 읽을 길이
            아예 없었다.** ★배율 100% 에서도 났다★ — 폭과 무관하게 높이 160px 이면
            32.5px, 110px 이면 82.5px 이 잘리고 마지막 줄이 통째로 안 보였다.
            고침 뒤 96개 조합 **전부** 읽을 수 있다(넘치면 세로 스크롤).
            ★`min-h-full` 은 가운데 정렬을 지키려고 있다★ 안 넘칠 때의 화면은
            종전과 같고, `items-center` 만 두면 넘친 **윗**부분(아이콘·제목)을
            스크롤로도 못 읽는다.
            호가창 `OrderBookNotice`(㋿⁸⁶)·재무 `emptyBox`(㋿⁸⁷)와 같은 한 벌이다. */}
        <div className="flex-1 min-h-0 overflow-y-auto">
          <div className="min-h-full flex flex-col items-center justify-center gap-2 p-6 text-center">
            <div className="text-3xl opacity-40">📉</div>
            <div className="text-xs text-slate-300 font-semibold">선물옵션 차트는 아직 제공되지 않습니다</div>
            <div className="text-xxs text-slate-500 leading-relaxed max-w-xs">
              국내 선물·옵션 시세는 아직 연결되어 있지 않습니다 — 증권사 앱키를 연동하셔도
              지금은 같습니다. 가짜 캔들·시세를 만들지 않으며(정직 원칙), 실데이터 연동
              전까지 차트는 비워 둡니다. 연결되면 알려 드립니다.
            </div>
          </div>
        </div>
      </div>
    )
  }

  // v10.2 — us_stock 은 stock 패널, spot 은 crypto 패널로 UI 재사용
  let resolved: 'stock' | 'crypto' | 'futures' = 'stock'
  if (fromInstance === 'crypto' || fromInstance === 'spot') resolved = 'crypto'
  else if (fromInstance === 'futures') resolved = 'futures'
  else if (fromInstance === 'us_stock' || fromInstance === 'stock') resolved = 'stock'
  else {
    if (looksLikeCryptoCode(selectedStock?.code)) resolved = 'crypto'
    else if (looksLikeKrxCode(selectedStock?.code)) resolved = 'stock'
  }

  if (resolved === 'crypto' || resolved === 'futures') {
    return <CoinChartPanel />
  }
  return <ChartPanel />
}

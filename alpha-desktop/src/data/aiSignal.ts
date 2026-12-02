// 등락률 규칙 신호 — **오늘 등락률 하나만** 보고 구간을 나눈 표시다.
//
// ★예전에 이 파일이 화면에 내보내던 것 세 가지가 §178 위반이었다(2026-08-28 실측)★
//  ① 화면 라벨이 「AI 시그널」이었다. 이 함수는 모델을 호출하지 않는다 —
//     `stock.changeRate` 하나로 if 다섯 줄을 탈 뿐이다. 진짜 AI 분석은 따로 있다
//     (`api/backend.ts` `POST /api/ai/stock-analysis`, 그쪽은 `source:'ai'|'rule'` 로
//     AI 미연동 여부를 이미 정직하게 밝힌다). 이 배지는 그 이름을 빌려 쓰고 있었다.
//  ② `confidence` 는 분기마다 손으로 박아 둔 상수(0.85/0.65/0.60/0.55)였는데
//     화면은 그것을 `85%` 로 띄웠다. 아무것도 재지 않은 숫자를 고객은 모델의
//     확신도로 읽는다. → 필드를 통째로 없앴다. 확률 대신 **판정을 만든 기준**을 낸다.
//  ③ 사유 문구가 사실과 달랐고 행동을 지시했다. `상승 추세 + 양호한 거래량` 은
//     거래량을 한 번도 보지 않고 한 말이고(이 함수에 `stock.volume` 이 없다),
//     `손절 검토`·`추가 매수 보류` 는 투자자문 표현이다(컴플라이언스 금지).
//     → 구간 사실 서술로 바꿨다.
//
// 판정 규칙(kind)과 경계값은 한 줄도 바꾸지 않았다 — 배지가 달라지지 않는다.

import type { Stock } from '../types'

export type SignalKind = 'BUY' | 'HOLD' | 'SELL' | 'STRONG_BUY' | 'STRONG_SELL'

export interface AISignal {
  kind: SignalKind
  /** 이 판정을 만든 등락률 구간. 화면이 그대로 띄운다(지어낸 확신도를 대신한다). */
  basis: string
}

export function calcSignal(stock: Stock): AISignal {
  const rate = stock.changeRate || 0

  if (rate >= 5)  return { kind: 'STRONG_BUY',  basis: '등락률 +5% 이상' }
  if (rate >= 2)  return { kind: 'BUY',         basis: '등락률 +2% ~ +5%' }
  if (rate <= -5) return { kind: 'STRONG_SELL', basis: '등락률 -5% 이하' }
  if (rate <= -2) return { kind: 'SELL',        basis: '등락률 -5% ~ -2%' }
  return { kind: 'HOLD', basis: '등락률 -2% ~ +2%' }
}

export const SIGNAL_COLOR: Record<SignalKind, string> = {
  STRONG_BUY:  'bg-profit text-white',
  BUY:         'bg-profit/20 text-profit border border-profit/30',
  HOLD:        'bg-slate-600/30 text-slate-300 border border-slate-600/40',
  SELL:        'bg-loss/20 text-loss border border-loss/30',
  STRONG_SELL: 'bg-loss text-white',
}

export const SIGNAL_LABEL: Record<SignalKind, string> = {
  STRONG_BUY:  '강매수',
  BUY:         '매수',
  HOLD:        '관망',
  SELL:        '매도',
  STRONG_SELL: '강매도',
}

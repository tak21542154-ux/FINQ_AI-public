# Alpha System - PC 웹 트레이딩

알파시스템 기획서 9영역 기반의 PC 웹 트레이딩 화면

## 기술 스택

- **Next.js 14** (App Router)
- **TypeScript**
- **Tailwind CSS**

## 화면 구성 (9영역)

| 영역 | 컴포넌트 | 설명 |
|------|----------|------|
| 1 | `TopToolbar` | α 로고, 종목검색, 실행/중지 토글, 일괄매도, 증권사 연결상태 |
| 2 | `OrderBook` | 10호가 매수/매도 잔량, 시가/고가/저가/기준/PER/PBR |
| 3 | `QuickExecution` | 동시매입/잔고매도/멀티설정 |
| 4 | `OrderPanel` | 일반주문/전략 탭, 종목코드/수량/가격, 매수/매도/취소 |
| 5 | `CandleChart` | SVG 캔들차트 + 이평선(MA5/20/60) + 거래량 |
| 6 | `InfoTabs` | 재무/뉴스/공시/메모 탭 |
| 7 | `Portfolio` | 잔고/체결/미체결/전략/관심종목/수익현황/수익추이 |
| 8 | `StatusBar` | 코스피/코스닥, 원격지원, 고객센터 |

## 디자인

- **다크테마**: `#1a1a2e`
- **매수 컬러**: `#FF231F`
- **매도 컬러**: `#007AFF`
- **Mock 데이터**: 삼성전자 기준 시뮬레이션

## 실행

```bash
npm install
npm run dev
# → http://localhost:3000
```

## 빌드

```bash
npm run build
npm start
```

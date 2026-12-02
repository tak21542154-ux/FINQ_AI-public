// 조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ¹′ 실측 하네스 — 계좌 「체결」 표 「수량」 열에 단위를 붙여도 되는가.
//
// 항목이 「★다만 열 폭을 먼저 재라★ 그 표는 5열 고정 flex 라(cellNum 이 flex: 0.8)
// 단위 글자가 붙으면 부분체결 줄의 보조 수량(orderedQtyText)과 함께 줄이 접힐 수 있다.
// 폭을 안 재고 붙이면 수량이 잘려 더 못 읽게 된다」로 못박은 그 실측이다.
//
// 재현하는 폭 사슬 (app/(tabs)/account.tsx):
//   화면폭 W
//   - tableWrap.paddingHorizontal Spacing.xl(16) × 2 = 32
//   - Card(padding={false}) borderWidth hairline(0.5) × 2 = 1
//   - dataRow.paddingHorizontal Spacing.lg(12) × 2 = 24
//   => 행 콘텐츠 폭 = W - 57
//   체결 표 flex: 주문번호 1 · 종목명 1.5 · 구분 0.8 · 수량 0.8 · 가격 1.2 (합 5.3)
//   => 수량 열 = (W-57) * 0.8 / 5.3
//   cellNum = fontSize 12(FontSize.sm) / fontWeight 600(FontWeight.semibold)
//   cellSub = fontSize 11(FontSize.xs) / fontWeight 400
const { app, BrowserWindow } = require('electron')
const fs = require('fs')

const WIDTHS = [320, 360, 390, 412]   // 소형 · 안드로이드 상용 · iPhone 14 · Pixel
const FLEX = { order: 1, name: 1.5, kind: 0.8, qty: 0.8, price: 1.2 }
const FLEX_SUM = Object.values(FLEX).reduce((a, b) => a + b, 0)

// 수량 칸에 실제로 오는 문자열 — executedQtyText 출력 그대로.
const QTY = ['3', '10', '1,200', '12,000', '0.5', '1.5', '0.0001', '0.00012345']
const UNITS = ['', '주', '개', '계약']
// 보조 줄(cellSub)에 오는 문자열 — orderedQtyText 출력 그대로.
const SUB = ['주문 10', '주문 12,000', '주문 0.001', '주문 10개', '주문 12,000주', '주문 0.001개']

app.disableHardwareAcceleration()
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 500, height: 400, webPreferences: { offscreen: true } })
  await win.loadURL('data:text/html,<html><body></body></html>')
  const measure = async (texts, size, weight) => win.webContents.executeJavaScript(`
    (() => {
      const c = document.createElement('canvas').getContext('2d');
      c.font = '${weight} ${size}px Roboto, "Helvetica Neue", Arial, sans-serif';
      const out = {};
      for (const t of ${JSON.stringify(texts)}) out[t] = c.measureText(t).width;
      return out;
    })()`)

  const all = []
  for (const q of QTY) for (const u of UNITS) all.push(q + u)
  const wNum = await measure(all, 12, 600)
  const wSub = await measure(SUB, 11, 400)

  const rows = []
  for (const W of WIDTHS) {
    const col = (W - 57) * FLEX.qty / FLEX_SUM
    for (const q of QTY) {
      const rec = { W, col: +col.toFixed(1), qty: q }
      for (const u of UNITS) {
        const key = u || '(없음)'
        rec[key] = { w: +wNum[q + u].toFixed(1), fits: wNum[q + u] <= col }
      }
      rows.push(rec)
    }
  }
  const subRows = WIDTHS.map(W => {
    const col = (W - 57) * FLEX.qty / FLEX_SUM
    const o = { W, col: +col.toFixed(1) }
    for (const s of SUB) o[s] = { w: +wSub[s].toFixed(1), fits: wSub[s] <= col }
    return o
  })
  fs.writeFileSync('_account_qtycol_measured.json', JSON.stringify({ rows, subRows }, null, 1))
  console.log(JSON.stringify({ rows, subRows }, null, 1))
  app.quit()
})

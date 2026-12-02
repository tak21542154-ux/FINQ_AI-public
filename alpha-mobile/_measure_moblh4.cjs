// 게이트 `scripts/check_mobile_literal_lineheight.py` 의 BASELINE(기존 채무) 4건 —
// `AIStockAnalysisModal.tsx` 의 commentText · sectionNote · sectionRowsNote · disclaimer —
// 를 ⟪실제로 새는지⟫ 재는 하네스. `check_mobile_literal_lineheight.py` 머리주석이 적어 둔
// 순서(비율 → 줄수 → 글리프 잉크) 중 마지막 단계다.
//
// ★무엇을 재는가★ 한글은 Latin 처럼 글자마다 ascender/descender 가 들쭉날쭉하지 않고
// 음절(글리프) 전체가 거의 균일한 높이다 — 그래서 "이 문장이 실제로 쓰는 글자"가 아니라
// ⟪현대 한글 음절 전체(U+AC00~U+D7A3, 11,172자)에서 가장 깊은 잉크⟫ 를 스캔해 진짜 상한을
// 잡는다. 실제로 렌더되는 문장(각주의 ⚠️ 포함)도 따로 재서 비교한다 — §178: 문장을 지어
// 꾸미지 않고, 폰트가 낼 수 있는 진짜 최댓값으로 잰다.
//
// 재는 자리(소스 그대로, `AIStockAnalysisModal.tsx` styles):
//   commentText      fs 12(sm)  · lh 22
//   sectionNote      fs 10(xxs) · lh 18
//   sectionRowsNote  fs 10(xxs) · lh 18
//   disclaimer       fs 10(xxs) · lh 16  (실제 렌더: "⚠️ " + 문장)
//
// old = 지금 소스(lineHeight 가 안드로이드 글씨배율에 안 커진다)
// fix = scaledLineHeight(lh, fontScale) 적용(src/lib/scaledLineHeight.ts 와 같은 셈)
//
// 실행(이 폴더엔 electron 의존성이 없다 — alpha-desktop 의 바이너리를 빌려 쓴다):
//   cd alpha-mobile && "../alpha-desktop/node_modules/electron/dist/electron.exe" _measure_moblh4.cjs
const { app, BrowserWindow } = require('electron')
app.disableHardwareAcceleration()
const fs = require('fs')
const path = require('path')

const FONT_PATH = 'C:/Windows/Fonts/NotoSansKR-VF.ttf'
const SCALES = [100, 115, 130, 145, 160, 200] // 안드로이드 글자크기+디스플레이크기 합산 상한권

const CASES = [
  { key: 'commentText', where: "styles.commentText", fs: 12, lh: 22 },
  { key: 'sectionNote', where: "styles.sectionNote", fs: 10, lh: 18 },
  { key: 'sectionRowsNote', where: "styles.sectionRowsNote", fs: 10, lh: 18 },
  { key: 'disclaimer', where: "styles.disclaimer", fs: 10, lh: 16 },
]
const VARIANTS = ['old', 'fix']
const scaledLH = (lh, scale) => (scale / 100 <= 1 ? lh : Math.round(lh * (scale / 100)))

function pageFor() {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  @font-face{font-family:"NotoSansKR";font-weight:100 900;font-style:normal;
    src:url("file:///${FONT_PATH}") format("truetype-variations");}
  *{box-sizing:border-box;margin:0;padding:0}
  body{background:#111}
  </style></head><body><canvas id="c" width="10" height="10"></canvas></body></html>`
}

// 현대 한글 음절 전체(U+AC00~U+D7A3)를 기준 픽셀 크기로 한 번 스캔해 「실제 잉크」 가
// fontSize 대비 몇 배까지 치솟는지(ascent·descent 각각) 잡는다 — 글자 자체는 지어내지
// 않고 유니코드 블록 전체를 쓴다.
async function scanHangulInkRatio(win) {
  const REF_PX = 500 // 정밀도용 — ascent/descent 비는 폭에 선형이라 크게 잡아 오차를 줄인다.
  return win.webContents.executeJavaScript(`(async () => {
    await document.fonts.load('400 ${REF_PX}px "NotoSansKR"')
    const cv = document.getElementById('c'); const g = cv.getContext('2d')
    g.font = '400 ${REF_PX}px "NotoSansKR"'
    g.textBaseline = 'alphabetic'
    let maxAsc = 0, maxDesc = 0, worstAscCh = '', worstDescCh = ''
    for (let cp = 0xAC00; cp <= 0xD7A3; cp++) {
      const ch = String.fromCodePoint(cp)
      const m = g.measureText(ch)
      if (m.actualBoundingBoxAscent > maxAsc) { maxAsc = m.actualBoundingBoxAscent; worstAscCh = ch }
      if (m.actualBoundingBoxDescent > maxDesc) { maxDesc = m.actualBoundingBoxDescent; worstDescCh = ch }
    }
    const fm = g.measureText('가')
    return {
      ascRatio: maxAsc / ${REF_PX}, descRatio: maxDesc / ${REF_PX},
      worstAscCh, worstDescCh,
      fontAscRatio: fm.fontBoundingBoxAscent / ${REF_PX},
      fontDescRatio: fm.fontBoundingBoxDescent / ${REF_PX},
    }
  })()`)
}

// 실제 렌더 문장(각주 ⚠️ 포함)도 따로 재서 음절 스캔값과 비교— 이모지가 한글 스캔보다
// 더 깊이 샐 수도 있어 둘 다 봐야 한다.
async function probeRealText(win, text, px) {
  return win.webContents.executeJavaScript(`(() => {
    const cv = document.getElementById('c'); const g = cv.getContext('2d')
    g.font = ${JSON.stringify(`400 ${px}px "NotoSansKR", "Segoe UI Emoji", sans-serif`)}
    g.textBaseline = 'alphabetic'
    const m = g.measureText(${JSON.stringify(text)})
    return { asc: m.actualBoundingBoxAscent, desc: m.actualBoundingBoxDescent }
  })()`)
}

function cutFor(L, A, D, inkAsc, inkDesc) {
  const base = (L - (A + D)) / 2 + A
  const inkTop = base - inkAsc, inkBot = base + inkDesc
  return { cutTop: Math.max(0, -inkTop), cutBottom: Math.max(0, inkBot - L) }
}

const DEFAULT_DISCLAIMER =
  '본 분석은 투자 참고용이며 매수추천·투자자문이 아닙니다. 투자 판단과 책임은 본인에게 있습니다.'
const REAL_TEXT = {
  commentText: '표시할 분석이 없습니다.',
  sectionNote: '일봉 데이터 없음 — 장 시작 전이거나 거래정지 종목입니다.',
  sectionRowsNote: '호가 잔량 없음 — 현재가만 제공합니다.',
  disclaimer: '⚠️ ' + DEFAULT_DISCLAIMER,
}

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 430, height: 300, show: false, webPreferences: { offscreen: true } })
  // data: URL 로 띄우면 file:// 폰트 src 가 교차출처로 막혀 @font-face 가 조용히
  // 실패한다(Q-019 `_measure_trnholdouttally.cjs` 와 같은 이유로 임시 파일을 쓴다).
  const tmpHtml = path.join(__dirname, '_moblh4_tmp.html')
  fs.writeFileSync(tmpHtml, pageFor(), 'utf8')
  await win.loadFile(tmpHtml)
  try { fs.unlinkSync(tmpHtml) } catch {}

  const hangul = await scanHangulInkRatio(win)
  console.log('=== 현대 한글 음절 전체(11,172자) 스캔 ===')
  console.log(JSON.stringify(hangul, null, 1))

  const rows = []
  for (const v of VARIANTS) {
    for (const c of CASES) {
      for (const s of SCALES) {
        const px = (c.fs * s) / 100
        const L = v === 'fix' ? scaledLH(c.lh, s) : c.lh
        const A = hangul.fontAscRatio * px, D = hangul.fontDescRatio * px
        const inkAscHangul = hangul.ascRatio * px, inkDescHangul = hangul.descRatio * px
        const real = await probeRealText(win, REAL_TEXT[c.key], px)
        const inkAsc = Math.max(inkAscHangul, real.asc)
        const inkDesc = Math.max(inkDescHangul, real.desc)
        const cut = cutFor(L, A, D, inkAsc, inkDesc)
        rows.push({
          variant: v, case: c.key, where: c.where, scale: s,
          lineBox: L, fontPx: +px.toFixed(2),
          naturalBox: +(A + D).toFixed(2),
          inkAscHangul: +inkAscHangul.toFixed(2), inkDescHangul: +inkDescHangul.toFixed(2),
          inkAscReal: +real.asc.toFixed(2), inkDescReal: +real.desc.toFixed(2),
          cutTop: +cut.cutTop.toFixed(2), cutBottom: +cut.cutBottom.toFixed(2),
          cut: +(cut.cutTop + cut.cutBottom).toFixed(2),
        })
      }
    }
  }

  fs.writeFileSync(path.join(__dirname, '_moblh4_measured.json'), JSON.stringify({ hangul, rows }, null, 1), 'utf8')

  console.log('\n=== 케이스별 결과 ===')
  for (const v of VARIANTS) {
    const r = rows.filter((x) => x.variant === v)
    const bad = r.filter((x) => x.cut > 0)
    console.log(`\n-- ${v} -- ${r.length}행 · ★잘림 ${bad.length}행★`)
    r.forEach((x) => {
      const mark = x.cut > 0 ? '★' : ' '
      console.log(`  ${mark} ${x.case} ${x.scale}%  글자 ${x.fontPx}px / 줄상자 ${x.lineBox}px ` +
        `(자연 ${x.naturalBox}) 잉크(한글) ↑${x.inkAscHangul} ↓${x.inkDescHangul} ` +
        `잉크(실문장) ↑${x.inkAscReal} ↓${x.inkDescReal} ⇒ 위 ${x.cutTop} · 아래 ${x.cutBottom}`)
    })
  }

  const oldBad = rows.filter((x) => x.variant === 'old' && x.cut > 0)
  const fixBad = rows.filter((x) => x.variant === 'fix' && x.cut > 0)
  console.log(`\n요약 — old 잘림 ${oldBad.length}행 · fix 잘림 ${fixBad.length}행`)
  app.exit(oldBad.length === 0 ? 0 : (fixBad.length === 0 ? 2 : 1))
  // exit 0 = old 그대로도 안전(BASELINE 해소 가능) · 2 = old 는 새지만 scaledLineHeight 로 고쳐짐 · 1 = fix 로도 못 막음(추가 조치 필요)
})

/**
 * verify-lazy-chunk.cjs — 빌드 산출물이 file:// 에서 실제로 뜨는지 확인한다.
 *
 * ★왜 필요한가★ TradingScreen 을 React.lazy 로 분리하면서, 이 앱에 **처음으로**
 * 모듈 간 동적 import 가 생겼다. 그 전에는 청크가 하나라 파일 간 import 자체가 없었다.
 * 프로덕션 렌더러는 loadFile() 로 file:// 에서 뜨는데, Chromium 은 file:// 을 opaque
 * origin 으로 보아 모듈 import 를 CORS 로 막는 경우가 있다. 막히면 로그인 직후
 * 매매 화면이 영원히 안 뜬다 — tsc/build 는 전부 통과하므로 빌드로는 절대 못 잡는다.
 *
 * 실행: npx electron scripts/verify-lazy-chunk.cjs
 * 종료코드 0 = 정상, 1 = 실패(원인 출력)
 */
const { app, BrowserWindow } = require('electron')
const path = require('path')
const fs = require('fs')

const DIST = path.join(__dirname, '..', 'dist')
const errors = []
let lazyResult = null

app.on('ready', async () => {
  const win = new BrowserWindow({
    show: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false },
  })

  win.webContents.on('console-message', (_e, level, message) => {
    if (level >= 2) errors.push(`console(${level}): ${message}`)
  })
  win.webContents.on('did-fail-load', (_e, code, desc, url) => {
    errors.push(`did-fail-load: ${code} ${desc} ${url}`)
  })

  try {
    await win.loadFile(path.join(DIST, 'index.html'))
  } catch (e) {
    errors.push(`loadFile 실패: ${e.message}`)
    return finish(1)
  }

  // 지연 청크 파일명을 실제 빌드 산출물에서 찾는다(해시가 매 빌드 바뀜).
  const chunk = fs.readdirSync(path.join(DIST, 'assets'))
    .find((f) => f.startsWith('TradingScreen-') && f.endsWith('.js'))
  if (!chunk) {
    errors.push('TradingScreen 청크를 찾지 못했다 — 코드 분할이 안 된 빌드')
    return finish(1)
  }

  // ★핵심★ 렌더러 안에서 실제로 동적 import 를 걸어 본다.
  lazyResult = await win.webContents.executeJavaScript(`
    import('./assets/${chunk}')
      .then((m) => ({ ok: true, keys: Object.keys(m).slice(0, 5) }))
      .catch((e) => ({ ok: false, error: String(e && e.message || e) }))
  `)

  // 루트에 실제로 그려졌는지 (흰 화면이면 렌더 실패)
  const rootHtmlLen = await win.webContents.executeJavaScript(
    `document.getElementById('root') ? document.getElementById('root').innerHTML.length : -1`
  )

  // 폰트가 **실제로 로드됐는지**. 콘솔에 오류가 없다는 것과 폰트가 적용됐다는 것은
  // 다르다 — 예전엔 @font-face src 가 CSS 파일을 가리켜 조용히 system-ui 로 떨어졌다.
  // ★check() 가 아니라 load() 로 확인한다★ check() 는 '지금 화면에서 쓰이는가' 를
  // 보므로, 선언은 멀쩡한데 그 화면에 안 쓰이는 폰트(JetBrains Mono 는 .mono 클래스
  // 전용)를 실패로 잡는다. load() 는 실제로 파일을 받아 파싱까지 해 보므로
  // '번들에 있고 유효한가' 를 정확히 판정한다.
  const fonts = await win.webContents.executeJavaScript(`
    (async () => {
      const want = ['Pretendard Variable', 'Pretendard', 'JetBrains Mono']
      const loaded = [], failed = []
      for (const f of want) {
        try {
          const faces = await document.fonts.load('16px "' + f + '"')
          if (faces.length > 0) loaded.push(f)
          else failed.push(f + ' (@font-face 선언 없음)')
        } catch (e) {
          failed.push(f + ' (' + String(e && e.message || e) + ')')
        }
      }
      return { ok: failed.length === 0, loaded, failed }
    })()
  `)

  console.log('--- 검증 결과 ---')
  console.log('지연 청크    :', chunk)
  console.log('동적 import  :', lazyResult.ok ? 'OK' : `실패 — ${lazyResult.error}`)
  console.log('root 렌더    :', rootHtmlLen > 0 ? `${rootHtmlLen}자` : '비어 있음(흰 화면)')
  console.log('폰트 로드    :', fonts.ok
    ? `OK (${fonts.loaded.join(', ')})`
    : `실패 — ${fonts.failed.join(' / ')}`)
  if (errors.length) {
    console.log('콘솔 오류    :')
    errors.slice(0, 10).forEach((e) => console.log('  -', e))
  } else {
    console.log('콘솔 오류    : 없음')
  }

  finish(lazyResult.ok && rootHtmlLen > 0 && fonts.ok ? 0 : 1)
})

function finish(code) {
  app.exit(code)
}

/**
 * externalOpen — 앱이 «바깥 주소»를 열 때의 한 벌 판정 (순수)
 *
 * ★2026-09-16 실측 — 추측 0건, 소스로 셌다★
 *
 * PC 앱의 바깥 링크는 **거의 다** 기본 브라우저로 나간다
 * (`window.electronAPI.openExternal` → `ipcMain 'open-external'` → `shell.openExternal`).
 * `LoginScreen`(이용약관·개인정보·상담) · `MyLicenseModal` · `EnvSettingsModal`(OCX
 * 내려받기) · `UpdateNotice`(내려받기) 가 그 길을 쓴다.
 *
 * 그런데 **세 자리만** 그 길을 안 탔다 —
 *   · `BrokerPicker.tsx:420` 「↗ <증권사> 발급 페이지 열기」 → `<a target="_blank">`
 *     (앱 전체에서 `target="_blank"` 는 이 한 곳뿐이다)
 *   · `FinancePanel.tsx:106` 네이버 금융·뉴스 링크 → `window.open(url, '_blank')` 2곳
 *
 * 메인 창(`electron/main.ts:322`)에는 `setWindowOpenHandler` 가 **없었다.** 핸들러가
 * 없으면 Electron 은 그 요청을 **앱 안의 새 BrowserWindow** 로 연다 — 저장소에 깔린
 * `electron/electron.d.ts`(v31)가 `did-create-window` 와 함께 그렇게 적는다:
 * 「options 는 features 문자열 → **부모에게서 물려받은 보안 webPreferences** →
 * `setWindowOpenHandler` 가 준 값 순으로 합쳐진다」.
 * 메인 창은 `frame: false` · `titleBarStyle: 'hidden'` 이라 그렇게 열린 창에는
 * **주소창도 뒤로가기도 없다.** 고객이 키움·한투 포털에 로그인해 앱키를 받으려면
 * 평소 브라우저에 저장된 로그인·비밀번호 관리자가 있어야 하는데, 그 창에는 없다.
 *
 * 같은 판단은 이미 **소셜 로그인 창**에 적혀 있었다(`main.ts:516`) —
 * 「새창 요청은 전부 거부(무제한 창 열림·피싱 창 차단). 필요한 링크는 기본
 * 브라우저로 연다」. 메인 창에만 그 규칙이 없었다.
 *
 * 이 파일은 그 규칙의 **판정부**다. 메인 프로세스에서 쓰므로 DOM 을 건드리지 않는다.
 */

/**
 * 기본 브라우저로 내보내도 되는 주소인가.
 *
 * ★`http`·`https` 만 참이다★ `shell.openExternal` 은 OS 핸들러를 부르므로
 * `file:` 는 탐색기를, 낯선 스킴은 등록된 아무 프로그램이나 띄울 수 있다.
 * `javascript:`·`data:`·`about:blank` 는 열 것이 아니라 막을 것이다.
 */
export function isExternalWebUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false
  return /^https?:\/\/[^/?#\s]/i.test(url.trim())
}

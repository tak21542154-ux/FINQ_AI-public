/**
 * ocxSetup — 키움 OpenAPI+(OCX) 설치를 고객이 설정 화면에서 다시 부른다 (조각 ㋙′).
 *
 * 왜 있나 — 실측(2026-09-02 08:1x 회차, 코드를 쓰기 전에 센 것):
 *   `electron/main.ts` 의 `ensureKiwoomInstalled()` 는 최초 1회만 묻고 결과를
 *   `ocx_setup.json`(`userData`)에 남긴 뒤 **다시 묻지 않는다**(`:89` `if (flag && flag.handled) return false`).
 *   설치 안내에서 「나중에」를 누르면 `declined` 가 박히고, 그 뒤로는
 *   · `ipcMain` 채널에도(=`window:*`·`open-external`·`social:login`·`app:info`·`updater:*`·`boot:retry-step` 뿐)
 *   · 어떤 화면에도(`grep -rn "키움" src --include=*.tsx` → 조건검색·로그인·도움말·주문·BootProgress 뿐)
 *   되돌릴 자리가 없었다. 유일한 복구가 `%APPDATA%` 의 JSON 을 고객이 손으로 지우는 것이라,
 *   국내주식을 영웅문 OCX 방식으로 쓰려던 고객은 사실상 길이 막혔다.
 *   부팅 토스트의 `skip` 줄에 억지로 버튼을 넣지 않는다 — `skip` 은 실패가 아니다(§178).
 *   되돌리는 자리는 **설정(환경설정 모달)** 이다.
 *
 * §178 — 여기 있는 함수는 전부 '무엇을 그릴 수 있나' 를 판정한다. 채널이 없는 실행
 *   (구버전 preload · 브라우저 dev)이나 OCX 자체가 없는 OS 에서는 버튼을 그리지 않는다.
 *   눌러도 아무 일이 안 나는 버튼은 '다시 해 볼 수 있다' 는 거짓말이다.
 */
import { BROKER_GUIDE_URL } from './brokerCatalog'

/** main 이 답하는 지금 상태. `flag` 는 `ocx_setup.json` 의 `result` 값. */
export interface OcxStatus {
  /** OCX 를 쓸 수 있는 OS 인가(win32 만 참). */
  supported: boolean
  /** 시스템에 khopenapi.ocx / opstarter 가 실제로 있는가. */
  present: boolean
  /** 'installed' | 'present' | 'declined' | 'no-source' | null(아직 한 번도 안 물음) */
  flag: string | null
}

/** 다시 설치를 시도한 결과. */
export interface OcxSetupResult {
  ok: boolean
  result: string
}

/** preload 가 채널을 실제로 열어 줬을 때만 참. */
export function canAskOcxSetup(api: unknown): boolean {
  const a = api as { getOcxStatus?: unknown; setupOcxAgain?: unknown } | null | undefined
  return typeof a?.getOcxStatus === 'function' && typeof a?.setupOcxAgain === 'function'
}

/**
 * [설치 다시 시도] 버튼을 그릴 것인가.
 * 이미 깔려 있으면 다시 할 것이 없고, OCX 를 못 쓰는 OS 면 눌러도 아무 일이 안 난다.
 */
export function canRetryOcxSetup(status: OcxStatus | null): boolean {
  if (!status) return false
  return status.supported && !status.present
}

/** 고객이 읽는 지금 상태 한 줄. 상태를 모르면 모른다고 적는다(§178). */
export function ocxStatusText(status: OcxStatus | null): string {
  if (!status) return '상태 확인 중…'
  if (!status.supported) return '이 운영체제에서는 사용할 수 없습니다 (국내주식 OCX 는 Windows 전용)'
  if (status.present) return '설치됨 — 국내주식(영웅문 OCX) 연결을 쓸 수 있습니다'
  switch (status.flag) {
    case 'declined':
      return '설치하지 않음 — 안내에서 [나중에] 를 선택했거나 설치가 끝나지 않았습니다'
    case 'no-source':
      return '설치 안 됨 — 설치 파일을 찾지 못했습니다 (키움 OpenAPI+ 를 먼저 받아 주세요)'
    case 'installed':
      return '설치했다고 기록돼 있으나 지금은 모듈이 보이지 않습니다 — 다시 설치해 주세요'
    default:
      return '설치 안 됨 — 국내주식(영웅문 OCX) 연결은 아직 쓸 수 없습니다'
  }
}

/** 다시 시도한 뒤 고객에게 보여줄 한 줄. 실패는 실패라고 적는다(§178). */
export function ocxSetupResultText(r: OcxSetupResult | null): string {
  if (!r) return '설치 요청을 보내지 못했습니다'
  if (r.ok) return '키움 OpenAPI+ 설치 완료 — 국내주식 연결을 쓸 수 있습니다'
  switch (r.result) {
    case 'busy':
      return '부팅 절차가 도는 중입니다 — 잠시 후 다시 눌러 주세요'
    case 'unsupported':
      return '이 운영체제에서는 설치할 수 없습니다 (Windows 전용)'
    case 'no-source':
      return '설치 파일을 찾지 못했습니다 — 키움 OpenAPI+ 설치본을 준비한 뒤 다시 눌러 주세요'
    case 'declined':
      return '설치가 끝나지 않았습니다 — 안내 창에서 [지금 설치] 와 관리자 권한(UAC)을 허용해 주세요'
    default:
      return '설치하지 못했습니다 — 잠시 후 다시 시도해 주세요'
  }
}

/**
 * 설치 요청이 **앱 밖으로 나가지도 못한** 갈래 (2026-09-07, 조각 ㉠²).
 *
 * ★지어낸 문제가 아니다★ `EnvSettingsModal.tsx:109` 의 `catch` 가
 * `` toastError(`설치 요청 실패 — ${String(e)}`) `` 였다. 여기 오는 것은 서버 응답이
 * 아니라 **Electron IPC 가 던진 Error** 다 — 메인 프로세스의 핸들러가 없거나 죽으면
 * Chromium 이 「Error invoking remote method '…': …」 같은 영어를 준다.
 * `String(e)` 는 거기에 `Error: ` 접두사까지 얹었다.
 *
 * ★사유를 버리지 않는다★ 우리가 아는 것은 「요청을 보내지 못했다」 하나뿐이라
 * 원인을 고르지 않고(§178), 앱이 준 말은 괄호로 남긴다 — 문의할 때 그 문장이
 * 유일한 단서다. 없으면 없다고 적는다.
 */
export function ocxSetupThrowText(err: unknown): string {
  const anyErr = err as { message?: unknown } | null | undefined
  const raw = anyErr && typeof anyErr === 'object' ? anyErr.message : err
  const msg = String(raw ?? '').trim()
  const head = `${ocxSetupResultText(null)} — 앱을 다시 시작한 뒤 다시 눌러 주세요`
  if (!msg || msg === '[object Object]' || msg === 'undefined' || msg === 'null') {
    return `${head} (앱이 사유를 알려주지 않았습니다)`
  }
  return `${head} (${msg})`
}

/**
 * 조각 ㋙″ — `no-source` 인 고객에게 [설치 다시 시도] 는 막다른 길이다.
 *
 * `findKWApiSource()` 가 설치본을 못 찾으면 몇 번을 눌러도 같은 자리로 돌아온다.
 * 사유는 적히지만 **고객이 다음에 할 일이 화면에 없다** — 그래서 여기서 끝난다.
 *
 * ★URL 을 새로 만들지 않았다(§178)★ 아래 주소는 앱이 증권사 '?' 가이드에서 이미
 * 쓰는 것(`brokerCatalog.BROKER_GUIDE_URL.kiwoom`)을 그대로 가져온 것이다.
 * 없는 주소를 추측해 적는 것은 안내가 아니라 거짓말이다.
 */
export const OCX_DOWNLOAD_URL = BROKER_GUIDE_URL.kiwoom

/** 바깥 브라우저를 열어 줄 수 있는 실행인가. 못 열면 링크를 그리지 않는다(§178). */
export function canOpenOcxDownload(api: unknown): boolean {
  const a = api as { openExternal?: unknown } | null | undefined
  return typeof a?.openExternal === 'function' && !!OCX_DOWNLOAD_URL
}

/**
 * 내려받기 자리를 줄 것인가 — **설치본이 없어서 막힌 갈래에만** 준다.
 * `declined`(안내를 닫음)·UAC 거절은 파일이 PC 에 있으니 다시 누르면 되는 갈래라,
 * 거기까지 링크를 뿌리면 '받아야 한다' 는 잘못된 안내가 된다.
 * 방금 누른 결과가 `no-source` 면 상태가 아직 안 갱신됐어도 준다.
 */
export function needsOcxDownload(
  status: OcxStatus | null,
  lastResult: OcxSetupResult | null = null,
): boolean {
  if (lastResult && !lastResult.ok && lastResult.result === 'no-source') return true
  if (!status) return false
  return status.supported && !status.present && status.flag === 'no-source'
}

/** 내려받기 자리에 적는 한 줄 — 받은 다음에 무엇을 해야 하는지까지 적는다. */
export function ocxDownloadHintText(): string {
  return '설치 파일이 이 PC 에 없습니다 — 키움 OpenAPI+ 를 받아 설치한 뒤 [설치 다시 시도] 를 눌러 주세요'
}

/**
 * strategyModalSubtitle — 「전략매매 등록 — 환경설정」 모달 헤더 밑줄(부제) 문구.
 *
 * ★왜 있나 — 지어낸 문제가 아니다. 코드를 쓰기 전에 조각이 못박은 것부터 읽었다★
 *
 * 예전 부제는 `activeInst` **유무** 하나로 갈렸다:
 *   `activeInst ? '<브로커> · <자산군> · 조건 도달 시 자동 매매(사전동의)'
 *               : '⚠️ 증권사/거래소 인스턴스를 먼저 연결하세요'`
 *
 * 그런데 **로그아웃인데 `activeInst` 가 있는 상태가 실제로 된다.**
 * `InstanceAddModal.tsx` 는 `getAuthToken()` 이 없으면 백엔드 호출을 건너뛰고
 * **`backendId` 없는 로컬 인스턴스만** 만든다("백엔드 미인증 — 로컬 인스턴스만 추가").
 * 그 상태에서 이 모달을 열면 경고가 아니라 브로커 이름이 뜬다 — 즉 **다 됐다고 읽힌다.**
 *
 * 게다가 `StrategyForm` 의 미로그인/미연결 배너는 `inline &&` 조건이라
 * **모달 모드에서는 뜨지 않는다.** 그래서 고객은 폼을 전부 채우고 [등록]을 누른 뒤에야
 * `handleSave` 의 「로그인이 필요합니다」 토스트를 본다 — 그 앞의 입력이 전부 헛일이 된다.
 *
 * 그래서 판정을 `StrategyForm`·`handleSave` 와 **같은 순서**로 맞춘다:
 *   ① 로그인(`getAuthToken()`) → ② 계좌 연결(`activeInst?.backendId`) → ③ 준비됨.
 * 로그인이 없는 것과 계좌가 안 붙은 것은 ★고객이 할 일이 다르다★ —
 * 앞은 로그인, 뒤는 계좌 연결이다. 문구도 다른 다섯 자리와 같은 말을 쓴다.
 *
 * ★컴플라이언스★ 준비됨 문구에서 「자동 매매」를 쓰지 않는다(CLAUDE.md 절대 원칙:
 * '자동매매' 금지 → '시스템 트레이딩'). 뜻은 그대로다 — 사전동의가 있어야만,
 * 조건에 도달했을 때 등록해 둔 전략이 실행된다.
 */
import { INSTANCE_ADD_WHERE } from './instanceStartGuide'

export type StrategyModalSubtitleInput = {
  /** `getAuthToken()` 이 있나 — 로그인 상태 */
  loggedIn: boolean
  /** `activeInstance?.backendId` 가 있나 — 백엔드에 붙은 계좌인가(로컬 전용이면 false) */
  hasAccount: boolean
  /** 화면에 뜨는 브로커 이름. 준비됐을 때만 쓴다. */
  brokerName?: string
  /** 화면에 뜨는 자산군. 준비됐을 때만 쓴다. */
  assetClass?: string
}

export type StrategyModalSubtitle = {
  text: string
  /** 아직 등록할 수 없는 상태인가 — 경고색으로 띄울지 판단한다. */
  blocked: boolean
}

export function strategyModalSubtitle(input: StrategyModalSubtitleInput): StrategyModalSubtitle {
  if (!input.loggedIn) {
    return {
      text: '⚠️ 로그인이 필요합니다 — 로그인해야 증권사/거래소 계좌를 연결할 수 있습니다.',
      blocked: true,
    }
  }
  if (!input.hasAccount) {
    return {
      text: `⚠️ 증권사/거래소 계좌를 먼저 연결하세요 — ${INSTANCE_ADD_WHERE} 에서 만들 수 있습니다.`,
      blocked: true,
    }
  }
  const head = [input.brokerName, input.assetClass].filter(Boolean).join(' · ')
  const tail = '조건 도달 시 사전동의 기반 시스템 트레이딩'
  return { text: head ? `${head} · ${tail}` : tail, blocked: false }
}

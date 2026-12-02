// 보유 종목 가격 변동 알림 — 평균단가 대비 ±2% / ±5% / ±10% 도달 시 텔레그램 발송
// 같은 종목 같은 임계값은 1시간 cooldown — 스팸 방지
//
// ★제목이 잰 값을 잰 대로 부른다(조각 ᵃ²′²¹ᵃ″)★ 여기서 재는 `profitRate` 는 키움 잔고의
// 「수익률(%)」 = **평균단가 대비 누적 평가손익률**이지 오늘 등락이 아니다(근거는
// `priceAlertMeasure` 주석). 종전 제목 「10% 하락」은 오늘 폭락한 것으로 읽혔다.

import { useEffect, useRef } from 'react'
import { useAppStore } from '../store/useAppStore'
import { getAuthToken } from '../api/backend'
import { API_BASE } from '../lib/config'
import { priceAlertScope } from '../lib/priceAlertScope'
import { priceAlertMeasure } from '../lib/priceAlertMeasure'
import {
  priceAlertSendAllowed, priceAlertAttemptSlot, priceAlertSentSlot,
  type PriceAlertSendSlot,
} from '../lib/priceAlertSendGate'
import {
  priceAlertOutcomeFromResponse, priceAlertSavedByResponse, priceAlertShouldNotice,
  priceAlertUndeliveredNotice, type PriceAlertSendOutcome,
} from '../lib/priceAlertUndeliveredNotice'
import { priceAlertMissLog, priceAlertShouldLog } from '../lib/priceAlertMissLog'
import { toast } from '../components/Toast'

const THRESHOLDS = [2, 5, 10] as const  // % 단계

const BACKEND_BASE = API_BASE

interface AlertState {
  lastFired: Record<string, Record<number, PriceAlertSendSlot>>
  /**
   * 「끝내 못 보냈다」를 화면에 **이미 말했는가**(조각 ᵈʳᵛ-h⁴ᵐ¹ᵉ¹).
   * 한 실행에 한 번만 말한다 — 보유가 열 종목이어도 원인은 하나라서
   * 열 줄을 띄울 값이 없고, 장중에 시끄럽지 않아야 한다.
   */
  noticed: boolean
}

/**
 * 알림 한 건을 보내고 **어떻게 끝났는지**를 돌려준다.
 *
 * ★종전에는 `Promise<void>` 였다★ 그래서 부르는 쪽이 「보냈다」고 단정하고 1시간
 * 쿨다운을 찍었는데, 이 경로는 **200 인데 본문이 `{ok:false}`** 인 회(chat_id 미등록·
 * 알림 꺼짐·텔레그램 API 실패)가 있고 401·403·5xx 도 그대로 삼켰다.
 * 무엇이 안 됐는지는 `lib/priceAlertSendGate` 머리말에 셌다.
 *
 * ★확인하지 못한 것을 «보냈다» 로 바꾸지 않는다(§178)★ 새 규칙을 이 훅에 손수 적지
 * 않았다 — 읽는 규칙은 `priceAlertOutcomeFromResponse` 한 벌로 두어 시험으로 못 박았다.
 *
 * ★종전에는 `Promise<boolean>` 이었다(조각 ᵈʳᵛ-h⁴ᵐ¹ᵉ¹)★ 「못 보냈다」만 알고 **왜** 인지는
 * 버렸다. 그래서 세 번이 다 실패해도 화면이 할 말을 고를 수 없었다 — 갈래를 들고 나온다.
 *
 * ★`saved` 도 같이 들고 나온다(조각 ᵈʳᵛ-h⁴ᵐ¹ᵉ³ᵇ)★ 이 경로는 2026-09-23(`0da6ef69d`)부터
 * 텔레그램에 못 넣은 회에도 **앱 알림함에 그 도달을 남긴다.** 그 사실을 버리면 화면은
 * 「연동을 확인하세요」만 말하게 되고, 고객은 **이미 앱 안에 있는 알림**을 못 찾는다.
 * 「보냈는가」와 **따로** 든다 — 적혔다고 「보냈다」로 바꾸지 않는다(§178).
 */
interface MarketAlertResult {
  outcome: PriceAlertSendOutcome
  /** 서버가 `saved:true` 라고 **말해 준** 회만 참이다. 모르는 회는 거짓이다. */
  saved: boolean
}

async function sendMarketAlert(title: string, body: string): Promise<MarketAlertResult> {
  const token = getAuthToken()
  // 아직 로그인 전이다 — 보낼 길이 없다. 「보냈다」가 아니므로 쿨다운을 태우지 않는다.
  if (!token) return { outcome: 'no_token', saved: false }
  try {
    const res = await fetch(`${BACKEND_BASE}/api/user/telegram/market-alert`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ title, body }),
    })
    const respBody: unknown = await res.json().catch(() => null)
    return {
      outcome: priceAlertOutcomeFromResponse(res.ok, res.status, respBody),
      saved: priceAlertSavedByResponse(res.ok, respBody),
    }
  } catch {
    // 응답을 못 받았다 — 서버가 이미 보냈는지도, 알림함에 남겼는지도 **모른다**.
    // 「보냈다」로도 「남겼다」로도 안 적는다.
    return { outcome: 'no_answer', saved: false }
  }
}

export function usePriceAlerts() {
  const positions = useAppStore((s) => s.positions)
  const stateRef = useRef<AlertState>({ lastFired: {}, noticed: false })

  // ★어느 계좌의 보유로 난 말인가(조각 ᵃ²′²¹ᵃ′)★ `positions` 는 키움 브리지가 로그인한
  // **한 계좌** 몫이고, 그 로그인은 모의투자 서버일 수도 있다. 알림 문구에 그 근거가
  // 0건이었다 — 텔레그램 기록은 화면보다 오래 남는다(`priceAlertScope` 주석).
  // ★깨우는 조건은 그대로 둔다★ 이 값들을 effect 의존성에 넣으면 계좌 목록이 30초
  // 폴링으로 들어올 때마다 발송 루프가 한 번 더 돌고, 같은 회가 쿨다운에 막혀 조용히
  // 사라진다. 발송 시점을 바꾸지 않으려고 ref 로만 읽는다(값은 매 렌더 최신이다).
  const scopeRef = useRef({
    kind: useAppStore.getState().bridgeServerKind,
    accounts: useAppStore.getState().bridgeAccounts,
    accountNo: useAppStore.getState().bridgeAccountNo,
  })
  scopeRef.current = {
    kind: useAppStore((s) => s.bridgeServerKind),
    accounts: useAppStore((s) => s.bridgeAccounts),
    accountNo: useAppStore((s) => s.bridgeAccountNo),
  }

  useEffect(() => {
    const scope = priceAlertScope(
      scopeRef.current.kind,
      scopeRef.current.accounts,
      scopeRef.current.accountNo,
    )
    const now = Date.now()
    for (const p of positions) {
      const rate = Math.abs(p.profitRate || 0)
      if (rate < THRESHOLDS[0]) continue

      // 도달한 가장 큰 임계값 찾기
      let crossed: number | null = null
      for (const t of THRESHOLDS) {
        if (rate >= t) crossed = t
      }
      if (!crossed) continue

      const lastByCode = stateRef.current.lastFired[p.code] || {}
      // ★보낸 회만 1시간을 쓴다★ 확인하지 못한 회는 1분 뒤 다시 본다(셋까지).
      if (!priceAlertSendAllowed(lastByCode[crossed], now)) continue

      // 알림 발송
      const measure = priceAlertMeasure(p.profitRate, crossed)
      const title = `${measure.emoji} ${scope.titlePrefix}${p.name} ${measure.headline}`
      const body = [
        `종목: ${p.name}(${p.code})`,
        `현재가: ${p.currentPrice.toLocaleString()}원`,
        `평균가: ${p.avgPrice.toLocaleString()}원`,
        `${measure.profitLabel}: ${p.profit >= 0 ? '+' : ''}${p.profit.toLocaleString()}원`
        + ` (${p.profitRate.toFixed(2)}%)`,
        measure.measuredLine,
        ...scope.basisLines,
      ].join('\n')
      // ★시도 기록을 «먼저» 찍는다★ 1초 폴링이 응답을 기다리는 사이에 같은 회를
      // 또 보내지 않게 하려는 것이다(종전 코드도 같은 이유로 곧바로 찍었다).
      const mark = (slot: PriceAlertSendSlot) => {
        const cur = stateRef.current.lastFired[p.code] || {}
        stateRef.current.lastFired[p.code] = { ...cur, [crossed]: slot }
      }
      const attemptAt = now
      const threshold = crossed
      const stockName = p.name
      const attemptSlot = priceAlertAttemptSlot(lastByCode[crossed], attemptAt)
      mark(attemptSlot)
      void sendMarketAlert(title, body).then(({ outcome, saved }) => {
        if (outcome === 'delivered') {
          mark(priceAlertSentSlot(stateRef.current.lastFired[p.code]?.[threshold], attemptAt))
          return
        }
        // 못 보낸 회는 위에 찍힌 시도 기록을 그대로 둔다 — 1분 뒤 다시 본다.
        // ★셋을 다 쓰면 그 도달은 영영 안 간다 — 조용히 넘기지 않는다(조각 ᵈʳᵛ-h⁴ᵐ¹ᵉ¹)★
        // ★토스트는 8초 뒤 사라진다 — 그 전에 먼저 «담는다»(조각 ᵈʳᵛ-h⁴ᵐ¹ᵉ²)★
        // 담는 조건은 말하는 조건과 다르다: 토스트는 한 실행에 한 번이지만 기록은
        // **종목마다** 남아야 한다(「어느 알림이 안 왔나」가 그 목록의 전부다).
        // 저장이 막힌 환경에서도 이 줄은 던지지 않는다 — 기록은 부수적이다.
        // ★서버가 「알림함에 남겼다」고 말해 준 것도 같이 담는다(조각 ᵈʳᵛ-h⁴ᵐ¹ᵉ³ᵇ¹)★
        // 그 사실은 종전에 **8초짜리 토스트에만** 있었다 — 나중에 이 목록을 열어
        // 되돌아보는 고객은 사유만 읽고, 이미 앱 안에 있는 그 알림을 못 찾았다.
        if (priceAlertShouldLog(attemptSlot)) {
          priceAlertMissLog.record(
            { code: p.code, stockName, threshold, outcome, savedToInbox: saved }, attemptAt,
          )
        }
        // 말할지 말지도, 무슨 말을 할지도 `priceAlertUndeliveredNotice` 한 벌이 정한다.
        if (!priceAlertShouldNotice(attemptSlot, stateRef.current.noticed)) return
        const notice = priceAlertUndeliveredNotice(outcome, stockName, saved)
        if (!notice) return
        stateRef.current.noticed = true
        toast(
          notice.text, 'warn', 8000,
          // 고칠 자리가 있는 갈래에서만 데려간다 — 없는 길을 누르게 하지 않는다.
          notice.openMyPage ? () => useAppStore.getState().setShowMyPage(true) : undefined,
          notice.warning || null,
        )
      })
    }
  }, [positions])
}

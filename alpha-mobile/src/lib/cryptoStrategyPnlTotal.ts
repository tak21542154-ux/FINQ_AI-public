/**
 * cryptoStrategyPnlTotal — 코인 홈의 「전략 누적」 합계가 **무엇을 더한 값인지**
 * 스스로 말하게 한다 (순수)
 *
 * ★2026-09-12 실측(BACKLOG ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ³ᵃ¹ᵃ¹ᵃ²ᵇ¹ᵇ³ᵇ 를 재다가 나온 자리)★
 * 추측 0건, 폰·백엔드 소스로 셌다.
 *
 * ① **같은 화면이 한 줄에서는 안 그린 숫자를, 합계에서는 더하고 있었다.**
 *    전략 카드 한 줄은 손익을 «도는 전략» 에만 그린다
 *    (`crypto-home.tsx` — `s.enabled && !stale && s.pnl !== null`, 여기서
 *    `stale` 은 `cryptoStrategyStaleRun(s.enabled, s.engineLost)`). 이유는 그
 *    파일에 적혀 있다 — 「안 도는 전략의 손익은 «지금 벌고 있는 돈» 으로 읽힌다」.
 *    그런데 합계는 `strategies.filter(s => s.enabled && s.pnl !== null)` 이라
 *    **`stale` 을 거르지 않았다.** 즉 화면이 방금 못 믿겠다고 판단해 지운 숫자가
 *    바로 위 「전략 누적(원)」과 잔고 카드의 「전략 누적 +N원」에는 들어갔다.
 *
 * ② **그 숫자는 잰 값이 아닐 수 있다.** 목록 라우트는 러너가 없으면 DB 에 남은
 *    값을 그대로 내보낸다(`crypto.py` — `pnl=runtime.pnl if runtime else
 *    float(settings.get("pnl", 0))`). 러너는 메모리에만 살고 부팅 때 되살아나지
 *    않으므로(`cryptoStrategyStaleRun` 머리말), 배포·재시작 뒤의 `pnl` 은
 *    **마지막으로 적힌 값이거나 0** 이다. 합계에 그것을 섞으면 §178 위반이다.
 *
 * ★판정을 새로 만들지 않는다★ 「이 전략이 지금 도는가」는 `cryptoStrategyStaleRun`
 * 한 벌이 이미 판정한다. 이 파일은 그 판정을 **부르기만** 한다 — 두 벌이 되면
 * 한 줄과 합계가 또 갈린다(그게 이 조각이 고치는 병이다).
 *
 * ★모르면 빼되, 뺐다는 사실은 말한다★ `engineLost` 가 `null` 인 회차(옛 백엔드)는
 * 「멈췄다」고 단정하지 않으므로 종전대로 **더한다**. 빼는 것은 서버가 증명한
 * 경우뿐이다.
 */

import { cryptoStrategyStaleRun } from './cryptoStrategyStaleRun'

/** 합계를 낼 때 보는 칸만. `CryptoStrategyRow` 가 그대로 들어맞는다. */
export interface CryptoPnlRow {
  enabled: boolean
  pnl: number | null
  engineLost: boolean | null
}

export interface CryptoPnlTotal {
  /** 합계에 실제로 들어간 줄 수. `0` 이면 `total` 은 화면에 쓰면 안 된다. */
  counted: number
  /** 켜 두셨지만 러너가 사라져 «지금 벌고 있는 돈» 이 아닌 줄 수. */
  stale: number
  /** 도는데도 서버가 손익을 안 준 줄 수. */
  unknown: number
  /** `counted` 줄만 더한 값. */
  total: number
  /**
   * 뺀 줄이 있을 때만 서는 한 줄. **없으면 `null`** — 그 흔한 경우
   * 화면은 종전과 한 픽셀도 다르지 않다.
   */
  note: string | null
}

/**
 * 켜 둔 코인 전략들의 누적 손익 합계와, 그 합계가 무엇을 뺀 값인지.
 *
 * @param rows 서버에서 받은 전략 줄 전부(꺼 둔 것 포함 — 여기서 고른다).
 */
export function cryptoStrategyPnlTotal(rows: readonly CryptoPnlRow[]): CryptoPnlTotal {
  let counted = 0
  let stale = 0
  let unknown = 0
  let total = 0

  for (const r of rows) {
    // 꺼 둔 전략은 애초에 합계의 대상이 아니다 — 뺐다고 말할 것도 없다.
    if (!r.enabled) continue
    if (cryptoStrategyStaleRun(r.enabled, r.engineLost) !== null) {
      stale += 1
      continue
    }
    if (r.pnl === null) {
      unknown += 1
      continue
    }
    counted += 1
    total += r.pnl
  }

  return { counted, stale, unknown, total, note: buildNote(counted, stale, unknown) }
}

function buildNote(counted: number, stale: number, unknown: number): string | null {
  if (stale === 0 && unknown === 0) return null

  if (counted === 0) {
    // 숫자 자리에 「—」 가 서는 회차다. 왜 비었는지까지 말해야 빈 상태가 사실이 된다.
    if (stale > 0 && unknown > 0) {
      return `켜 두신 전략 중 ${stale}개는 멈춰 있고 ${unknown}개는 손익을 받지 못해 합계를 낼 수 없습니다.`
    }
    if (stale > 0) {
      return `켜 두신 전략 ${stale}개가 모두 멈춰 있어 더할 손익이 없습니다.`
    }
    return `켜 두신 전략 ${unknown}개의 손익을 서버가 주지 않아 합계를 낼 수 없습니다.`
  }

  if (stale > 0 && unknown > 0) {
    return `지금 도는 전략 ${counted}개만 더한 값입니다 — 멈춰 있는 ${stale}개와 손익을 받지 못한 ${unknown}개는 빼고 셌습니다.`
  }
  if (stale > 0) {
    return `지금 도는 전략 ${counted}개만 더한 값입니다 — 멈춰 있는 ${stale}개의 손익은 빼고 셌습니다.`
  }
  return `손익을 받은 전략 ${counted}개만 더한 값입니다 — 손익을 받지 못한 ${unknown}개는 빼고 셌습니다.`
}

/**
 * 토글이 **성공한 직후** 그 줄의 `pnl` 이 무엇이 되어야 하는가 (순수)
 *
 * ★2026-09-12 실측 — BACKLOG ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ³ᵃ¹ᵃ¹ᵃ²ᵇ¹ᵇ³ᵇ¹ᵃ¹ 이 가리킨 자리★
 *
 * 폰은 토글이 성공하면 `setStrategies` 로 그 줄만 갈아 끼우고 목록을 다시 안 부른다
 * (`app/(tabs)/crypto-home.tsx` `toggleStrategy`). 직전 조각이 `engineLost` 는
 * 되돌렸지만 **`pnl` 은 받아 둔 옛 값 그대로** 들고 갔다. 그래서 이런 일이 났다:
 *
 *   꺼 둔 전략의 `pnl` 은 **지난 회차의 마지막 값**이다 — 목록 라우트가 러너가
 *   없으면 DB 에 적힌 값을 그대로 낸다(`crypto.py` — `pnl=runtime.pnl if runtime
 *   else float(settings.get("pnl", 0))`, 그 자리는 [중지] 가 적는다).
 *   꺼져 있는 동안에는 카드가 손익을 안 그리므로(`s.enabled && ...`) 안 보이다가,
 *   [시작] 을 누르는 순간 `enabled` 가 true 가 되고 ⛔ 도 풀려
 *   **그 옛 숫자가 «지금 이 전략이 벌고 있는 돈»으로 튀어나왔다** — 카드 한 줄에도,
 *   「전략 누적(원)」 타일과 잔고 카드의 합계에도. 화면을 당겨 새로 고치면 그제야
 *   새 러너의 실제 값으로 **뚝 떨어졌다**.
 *
 * ★그래서 옳은 값은 무엇인가 — 「모름」이다(§178)★ 시작 라우트(`crypto.py`
 * `start_strategy`)의 응답에는 `pnl` 칸이 **아예 없다**(`ok`·`strategy_id`·
 * `status`·`message` 넷뿐). 새 러너는 `StrategyState(pnl=0.0)` 으로 나지만
 * 그 0 은 우리가 응답에서 «받은» 것이 아니다 — 지어내지 않는다. 중지 쪽도 같다:
 * 응답이 `pnl` 을 주기는 하지만 폰이 그 몸통을 버리므로(아래 남은 조각) 이 자리에서
 * 아는 것이 없다. 어느 쪽이든 답은 하나 — **모름**.
 *
 * ★판정을 새로 만들지 않는다★ `null` 은 이미 「서버가 손익을 안 줬다」로
 * 온 화면이 다룬다 — 카드 한 줄은 그 줄을 안 그리고, 위 `cryptoStrategyPnlTotal`
 * 의 `unknown` 갈래가 합계에서 빼면서 **뺐다는 사실을 한 줄로 말한다**.
 * 다음 새로고침이 진짜 값을 채운다.
 *
 * 인자가 없는 것은 실수가 아니다 — [시작]·[중지] 어느 쪽도 이 자리에서 잰 값이
 * 없다는 뜻이다. 한쪽이라도 «재게» 되면 그때 인자가 생긴다.
 */
export function cryptoPnlAfterToggle(): number | null {
  return null
}

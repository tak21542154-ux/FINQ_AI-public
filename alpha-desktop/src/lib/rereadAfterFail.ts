/**
 * rereadAfterFail — 「한 번 읽고 마는 목록」이 **실패한 회에는 다시 나가게** 하는 판정 한 벌 (순수)
 *
 * ★왜 한 벌로 뺐는가 (2026-09-26 · BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽ᶠᵒᶜ⁾ 의 남은 조각)★
 * PC 에는 `if (x !== null) return` 으로 막아 둔 «한 번만 읽기» 가 여러 자리에 있다.
 * 그 가드는 **성공과 실패를 갈라 쥐지 않는다** — 조회가 실패하면 값이 `null` 에
 * 머물고, deps 도 그 `null` 뿐이라 **한 칸도 안 바뀌어** 다시 나갈 길이 없다.
 * `ScheduledStrategyPanel` 머리말이 스스로 「한 번 실패하면 이 패널을 떠날 때까지
 * 대조가 한 글자도 안 섰다」고 적어 둔 것이 그 결함이다.
 *
 * ★폰과 같은 병이고, 고침의 «다시 읽을 때» 만 다르다★ 폰은 탭을 떠나도 화면이
 * 언마운트되지 않아 `lib/focusReread.shouldRereadOnFocus` 가 **포커스**를 잣대로 쓴다
 * (expo-router 의 `useFocusEpoch`). PC 에는 그 개념이 없으므로, 이 패널이 **이미
 * 가진 주기 조회**(`setVisibleInterval(load, 15000)` — 창이 가려지면 멈추고 다시
 * 보이면 즉시 한 번 돈다)를 그 신호로 쓴다. 즉 PC 고객은 **패널을 떠나지 않아도**
 * 통신이 돌아오면 다음 틱에 회복된다.
 *
 * ★규약★
 *   · `need` 가 거짓이면 **한 번도 안 묻는다.** 저사양 PC 에서 화면에 그릴 것이
 *     없는 목록을 긁지 않는다(부르는 쪽이 「읽을 이유가 있는가」를 먼저 센다).
 *   · `have` 가 참이면 **다시 안 묻는다.** 종전의 「한 번 받으면 끝」을 그대로 지킨다.
 *   · 아직 한 번도 안 읽었으면(`lastAttemptAt === 0`) 곧바로 읽는다.
 *   · 실패해서 손이 빈 회에는 **`minRetryMs` 마다 한 번만** 다시 읽는다. 주기 조회가
 *     15초인 자리에 얹어도 호출이 그 주기로 늘지 않는다.
 *   · 부르는 쪽은 읽기를 **시작할 때** `lastAttemptAt` 을 `now` 로 올린다 — 그래야
 *     날아가 있는 동안 같은 조회가 두 번 나가지 않는다.
 */
export function shouldRereadAfterFail(input: {
  /** 이 목록을 읽어야 할 이유가 화면에 있는가. 없으면 호출 0회다. */
  need: boolean
  /** 이미 손에 값을 들고 있는가(= 한 번 성공했는가). */
  have: boolean
  /** 마지막으로 조회를 **시작한** 시각(ms). 아직 안 읽었으면 `0`. */
  lastAttemptAt: number
  /** 지금(ms). */
  now: number
  /** 실패한 뒤 다시 묻기까지 최소 간격(ms). */
  minRetryMs: number
}): boolean {
  if (!input.need) return false
  if (input.have) return false
  if (input.lastAttemptAt === 0) return true
  return input.now - input.lastAttemptAt >= input.minRetryMs
}

/**
 * 넥스트레이드 회원 목록(`GET /api/venues`) 조회가 **실패한 뒤** 다시 묻기까지
 * 최소 간격(ms).
 *
 * ★왜 이 파일에 있는가 (2026-10-03 · 조각 ᵈʳᵛ-ⁿˣᵗˡˢᵗ)★ 이 값은 여태
 * `ScheduledStrategyPanel` 안의 지역 상수였다. 같은 조회를 하는 화면이 둘이 되는
 * 순간 사본이 둘이 되고, 한쪽만 고치면 **같은 고객의 두 화면이 서로 다른 속도로
 * 회복한다** — 「통신이 돌아오면 1분 안에 붉은 글자가 사라진다」가 화면마다 달라진다.
 * 판정(`shouldRereadAfterFail`)과 **같은 자리**에 둔다.
 *
 * 두 화면의 주기 조회는 15초(패널)·5초(매매화면 전략 목록)인데, 그 주기로 같이
 * 늘리지 않으려고 1분으로 둔다.
 */
export const NXT_MEMBERS_RETRY_MS = 60_000

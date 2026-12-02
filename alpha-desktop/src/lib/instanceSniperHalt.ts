/**
 * 계좌를 멈출 때 «코인 봇에게 무슨 일이 있었는지» 를 고객 말로 옮기는 규칙 한 곳.
 *
 * ★왜 따로인가★ [정지] 와 [일시정지] 는 서로 다른 판정이지만, 코인 봇
 * (WILD_SNIPER)에게 일어나는 일은 **완전히 같다** — 백엔드가 두 갈래 모두에서
 * `halt_sniper_for_instance` 를 부르고 결과를 `sniper` 로 실어 준다. 문구가 갈리면
 * 같은 사실을 정지에서는 말하고 일시정지에서는 안 말하는 일이 생긴다.
 *
 * ★고친 것(2026-09-06 조각 ⓠ-1ᵖ″)★ 백엔드는 이 칸을 이미 싣고 있었는데 PC·폰 어느
 * 화면도 읽지 않았다(grep 0건). 그래서 고객은 ⑴ 봇이 정말 멈췄는지 ⑵ **거래소에
 * 포지션이 그대로 남아 있는지** ⑶ 다시 [시작] 해도 봇은 안 켜진다는 것을 알 수 없었다.
 * 청산은 일부러 하지 않으므로(고객이 지시한 적 없는 실자금 처분이다) **남은 포지션은
 * 반드시 말해야 한다.**
 *
 * ★폰과 같은 말 한 벌이다★ `alpha-mobile/src/lib/instanceSniperHalt.ts` 와 문구가 같다.
 */

/** `halt_sniper_for_instance` 가 돌려주는 칸 — 값은 전부 «모를 수 있다». */
export interface InstanceSniperHaltLike {
  checked?: unknown
  was_running?: unknown
  stopped?: unknown
  still_running?: unknown
  open_positions?: unknown
  error?: unknown
}

/** 서버가 봇 얘기를 했을 때만 객체를 돌려준다(옛 서버·배열·null 은 전부 무시). */
export function sniperOf(
  res: { sniper?: unknown } | null | undefined,
): InstanceSniperHaltLike | null {
  const s = res?.sniper
  return s !== null && typeof s === 'object' && !Array.isArray(s)
    ? (s as InstanceSniperHaltLike)
    : null
}

/** 봇이 아직 도는가 — 서버가 «그렇다» 고 말했을 때만 true(모르면 true 라고 하지 않는다). */
export function sniperStillRunning(res: { sniper?: unknown } | null | undefined): boolean {
  return sniperOf(res)?.still_running === true
}

/**
 * 거래소에 남은 포지션 — ★멈춤은 청산이 아니다★
 * 백엔드는 일부러 청산하지 않는다. 남아 있다는 사실을 말하지 않으면 고객은 포지션을
 * 든 채로 「멈췄다」는 말만 믿고 자리를 뜬다.
 */
function positionsText(s: InstanceSniperHaltLike, stillRunning: boolean): string {
  const syms = Array.isArray(s.open_positions)
    ? s.open_positions
        .filter((x): x is string => typeof x === 'string' && x.trim() !== '')
        .map((x) => x.trim())
    : []
  if (syms.length === 0) return ''
  const head = syms.slice(0, 3).join(', ')
  const more = syms.length > 3 ? ` 외 ${syms.length - 3}건` : ''
  // ★봇이 아직 도는 회에 「멈추기만 했을 뿐」 이라고 하면 거짓이다★ 그 회의 포지션은
  //   «그대로 남은 것» 이 아니라 **지금도 늘거나 바뀌는 것**이다.
  if (stillRunning) {
    return (
      ` 거래소에 포지션 ${syms.length}건이 남아 있습니다(${head}${more}) — ` +
      '봇이 아직 돌고 있어 이 포지션은 더 늘거나 바뀔 수 있습니다. ' +
      '거래소에서 직접 확인해 주세요.'
    )
  }
  return (
    ` 거래소에 포지션 ${syms.length}건이 그대로 남아 있습니다(${head}${more}) — ` +
    '멈추기만 했을 뿐 청산하지 않았습니다. 거래소에서 직접 확인해 주세요.'
  )
}

/**
 * 서버가 실어 보낸 «왜 못 멈췄는가» 한 토막 — 없으면 아무 말도 하지 않는다.
 *
 * ★2026-09-25 실측 — 이 칸을 읽는 자리가 PC·폰 합쳐 0곳이었다(추측 0건)★
 *   `halt_sniper_for_instance`(`instance_manager.py:951`)는 `error` 를 두 자리에서
 *   채운다 :: ⑴ `sniper_registry` import 실패 ⑵ `sniper_registry.stop()` 이 던진 예외
 *   (`result["error"] = str(exc) or exc.__class__.__name__`). 두 화면의
 *   `InstanceSniperHaltLike` 는 `error` 를 **선언만 해 두고 한 번도 읽지 않았다.**
 *   백엔드는 같은 자리에서 「★봇이 계속 주문할 수 있다★」로 로그를 남기는데,
 *   고객이 보는 토스트·알림에는 그 사유가 한 글자도 없었다.
 */
function whyText(s: InstanceSniperHaltLike): string {
  const e = typeof s.error === 'string' ? s.error.trim() : ''
  return e ? ` (사유: ${e})` : ''
}

/**
 * 계좌는 멈췄는데 **봇만 못 멈춘** 회에 반드시 서야 하는 말.
 *
 * ★2026-09-25 실측 — 그 회에 화면은 아무 말도 안 했다(추측 0건 · 백엔드 소스로 셌다)★
 *   `stop_instance`(`instance_manager.py:2065`)는 봇 정지와 엔진 정지를 **따로** 잰다.
 *   엔진이 멈추면 라우트는 `status:'stopped'` 를 내고, 봇이 못 멈춘 사실은
 *   `sniper.still_running` 에만 실린다(`reason` 칸은 **엔진** 것이라 이 회에는 없다).
 *   그런데 `sniperText` 의 아직-도는 갈래는 「서버 `reason` 이 말해 준다」고 믿고
 *   남은 포지션만 보탰다 — 그래서 고객이 읽은 것은 「인스턴스를 중지했습니다.」 한 줄
 *   뿐이었고, 거래소에서는 실자금 봇이 계속 주문을 냈다(§178).
 *   `status:'stop_failed'` 회에만 호출부가 그 말을 먼저 했다 — 그 회에는
 *   `ledWithStillRunning` 으로 겹쳐 말하지 않는다.
 */
export const SNIPER_STILL_RUNNING_LEAD =
  ' 코인 자동 봇(WILD_SNIPER)은 멈추지 않았습니다 — 거래소에서 계속 주문이 나갈 수 있습니다.'

/**
 * 이 봇의 화면이 **PC 에 실제로 적혀 있는 이름** 한 벌.
 *
 * ★2026-09-20 실측 — 「스나이퍼」는 PC 어디에도 안 적혀 있었다(추측 0건)★
 *   `git grep '스나이퍼' alpha-desktop/src` 로 세니 나온 것은 전부 주석이고,
 *   렌더되는 글자는 `WildSniperPanel.tsx:215` 「WILD_SNIPER — 코인 전용」 ·
 *   `:255` 「WILD_SNIPER」 뿐이다.
 *
 * ★2026-09-23 실측 — 그때 고른 **탭 이름이 틀렸다**(추측 0건 · `git grep` 으로 셌다)★
 *   그 회차는 「실시간매매」를 「실시간 매매」로 띄어 쓰는 것까지만 쟀고, **그 탭이 맞는
 *   탭인지는 안 쟀다.** `WildSniperPanel` 은 PC 에 import 한 곳·렌더 한 곳뿐이고
 *   (`TradingScreen.tsx:33`·`:403`), 그 렌더는 `{mainTab === 'sniper' && (`
 *   (`:401`) **안**이다 — 「실시간 매매」 탭(`mainTab === 'trading'`, `:206`)에는
 *   이 패널이 **0곳**이다. 즉 고객은 안내대로 실시간 매매 탭을 훑어도 봇을 못 찾았다.
 *   맞는 탭은 `MAIN_TABS` 의 `{ id: 'sniper', label: 'SNIPER 시그널' }`
 *   (`TradingScreen.tsx:72`)이다.
 *   ★새 어휘를 짓지 않는다★ 「SNIPER 시그널」은 탭줄이 이미 그리는 그 글자다.
 *   화면에 없는 이름을 짚으면 고객은 그 자리를 못 찾는다(`ᵈʳᵛ-n`·`ᵈʳᵛ-p` 와 같은 자리).
 *
 * ★폰과 같은 꼴이다★ `alpha-mobile/src/lib/instanceSniperHalt.ts` 는 이미
 *   「「시스템」 탭의 「SNIPER 시그널」 화면」이라 **제 기기의 맞는 탭**을 짚고 있었다 —
 *   PC 만 옛 탭에 남아 있었다.
 *
 * ★한 벌로 둔다★ 계좌 목록 줄(`instanceBotRowNote`)도 이것을 import 한다 —
 *   두 벌로 두면 한쪽만 고쳐질 때 같은 자리를 서로 다르게 부른다.
 */
export const SNIPER_SCREEN_NAME = '「SNIPER 시그널」 탭의 「WILD_SNIPER」 패널'

/**
 * 코인 봇에게 무슨 일이 있었는지 한 줄 — ★모르면 아무 말도 하지 않는다(§178)★
 *
 * @param opts.ledWithStillRunning 호출부가 「봇이 아직 돌고 있다」를 **이미 앞세웠는가**
 *   (`status:'stop_failed'`·`'pause_failed'` 갈래). 참이면 그 말을 겹쳐 하지 않는다.
 *   기본값은 거짓이다 — 성공 갈래(`'stopped'`·`'paused'`)에서는 아무도 말해 주지 않으므로
 *   여기서 반드시 말해야 한다.
 */
export function sniperText(
  res: { sniper?: unknown } | null | undefined,
  opts?: { ledWithStillRunning?: boolean },
): string {
  const s = sniperOf(res)
  if (!s) return '' // 서버가 봇 얘기를 하지 않았다 — 지어내지 않는다
  const why = whyText(s)

  // 레지스트리를 들여다보지도 못했다 — 「멈췄다」도 「돈다」도 말할 수 없다.
  if (s.checked === false) {
    return (
      ` 코인 자동 봇(WILD_SNIPER)이 멈췄는지는 확인하지 못했습니다${why} — ` +
      `${SNIPER_SCREEN_NAME}에서 직접 확인해 주세요.`
    )
  }
  // ★아직 도는 갈래 — 실자금이 계속 움직인다★ 호출부가 이미 앞세운 회만 겹쳐 말하지 않는다.
  if (s.still_running === true) {
    return (
      (opts?.ledWithStillRunning ? '' : SNIPER_STILL_RUNNING_LEAD) +
      why +
      ` ${SNIPER_SCREEN_NAME}에서 [정지] 를 눌러 직접 멈춰 주세요.` +
      positionsText(s, true)
    )
  }

  if (s.stopped === true) {
    return (
      ' 코인 자동 봇(WILD_SNIPER)도 함께 멈췄습니다 — 다시 [시작] 을 눌러도 봇은 ' +
      `자동으로 켜지지 않으니 ${SNIPER_SCREEN_NAME}에서 직접 켜 주세요.` +
      // 멈추기는 했는데 그 과정에서 서버가 사유를 실었다 — 삼키지 않는다.
      (why ? ` 다만 정지 과정에서 오류가 있었습니다${why} — 거래소에서 포지션을 확인해 주세요.` : '') +
      positionsText(s, false)
    )
  }
  // 이 계좌에 뜬 봇이 없었다 — 멈췄다고도, 돈다고도 하지 않는다.
  // ★다만 서버가 사유를 실었으면 그것은 말한다★ 봇이 떠 있지 않았는데 `stop()` 이
  //   던진 회가 여기로 온다(`was_running:false` · `stopped:false`).
  if (why) {
    return (
      ` 코인 자동 봇(WILD_SNIPER)을 멈추는 중 오류가 있었습니다${why} — ` +
      `${SNIPER_SCREEN_NAME}에서 봇이 꺼져 있는지 직접 확인해 주세요.` +
      positionsText(s, false)
    )
  }
  return positionsText(s, false)
}

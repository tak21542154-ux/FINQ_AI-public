/**
 * 계좌 카드 한 장이 «이 계좌의 코인 봇은 지금 어떤가» 를 말하는 규칙 한 곳(폰).
 *
 * ★왜 필요한가(2026-09-07 조각 38 이 세고 폰에 안 옮긴 자리 ⓐ) — 추측 0건, 소스로 셌다★
 * 봇(WILD_SNIPER)은 계좌 런타임 «밖»에서 도는 별개의 asyncio 루프고, 그것을 멈추는
 * 자리가 봇 자신 말고도 넷 더 있다(`instance_manager` · `license_service` · 탈퇴):
 *   · `instance_stopped` / `instance_paused` — 고객이 «계좌» 에서 [정지]/[일시정지].
 *   · `account_locked`  — 이용 기간 만료·어드민 정지. **고객은 아무것도 누른 적이 없다.**
 *   · `account_deleted` — 본인 탈퇴.
 * 조각 37 이 이 네 갈래를 고객 말로 옮겼고 조각 38 이 **PC 계좌 목록**에 그 말을
 * 놓았지만, 폰 계좌 목록(`app/(tabs)/instances.tsx`)에서는 `sniper` grep **0건** —
 * 봇을 한 글자도 언급하지 않았다. 그래서 폰만 쓰는 고객은
 *   · 계좌를 [정지] 했을 때 그 순간의 토스트를 놓치면 봇이 함께 꺼진 것을 모르고,
 *   · 계정이 잠겨 꺼졌으면 **토스트조차 없다** — 누른 적이 없으니까.
 * 반대 갈래도 있다: `halt_sniper_for_instance` 가 봇을 못 멈추면 계좌는 '중지' 인데
 * 봇은 계속 돈다(`still_running`) — ★실계좌에서 주문이 계속 나간다★.
 *
 * ★모르면 아무 말도 하지 않는다(§178)★
 * · 상태를 못 물었으면(요청 실패·아직 안 옴) `null` — 「멈춰 있다」고 하지 않는다.
 * · 멈춰 있는데 사유 기록이 없으면 `null` — 「한 번도 안 켠 계좌」와 「기록이 없는
 *   계좌」를 화면이 가를 근거가 없다. 코인 계좌 전부에 「봇 멈춤」을 붙이면 봇을
 *   쓰지 않는 고객에게 없는 문제를 만들어 내는 것이다.
 *
 * ★사유 문장을 새로 만들지 않았다★ 판정·문구는 스나이퍼 화면이 쓰는 한 벌
 * (`sniperHaltNotice` → `sniperLastHaltView`)을 그대로 부른다. 다만 그 `detail` 은
 * 「아래 「진행 포지션」」처럼 **스나이퍼 화면의 자리**를 가리키므로 계좌 카드에
 * 그대로 옮기지 않는다 — 여기 없는 것을 가리키게 된다.
 *
 * ★PC 판(`alpha-desktop/src/lib/instanceBotRowNote.ts`)과 다른 두 가지★
 * ⑴ `title`(마우스 툴팁)이 없다 — 폰에는 hover 가 없어 쓰는 곳이 없다. 대신 전문을
 *    그대로 카드에 적는다(`deadInstanceNotice` 를 폰이 다루는 방식과 같다).
 * ⑵ 가리키는 자리가 다르다 — 폰의 스나이퍼는 **활성 계좌**를 보므로(`sniper.tsx:78`
 *    `activeInstance`), 「이 계좌를 눌러 활성으로 바꾼 뒤 시스템 탭 › SNIPER 시그널」
 *    이라고 적는다. PC 는 계좌 이름을 눌러 실시간매매 화면으로 간다.
 */
import { sniperLastHaltView, type SniperLastHaltRecord } from './sniperLastHalt'

/** `GET /api/sniper/{id}/status` 가 주는 모양 — 값은 전부 «모를 수 있다». */
export interface InstanceBotStatusLike {
  running?: unknown
  snapshot?: { halted_reason?: string | null; config?: SniperLastHaltRecord['config'] } | null
  last_halt?: SniperLastHaltRecord | null
}

export interface InstanceBotRowNote {
  /** 계좌 이름 옆에 붙는 표식. */
  mark: string
  /** 카드에 펼치는 전문. `tone` 이 `running` 이면 `null`(줄을 만들지 않는다). */
  text: string | null
  /**
   * · `running` — 봇이 돌고 있다(계좌도 가동 중이라 어긋난 것이 없다).
   * · `alert`   — ★계좌는 멈췄는데 봇은 아직 돈다★ 실자금이 계속 움직인다.
   * · `halted`  — 봇이 멈춰 있고, 왜 멈췄는지 기록이 있다.
   */
  tone: 'running' | 'alert' | 'halted'
}

/** 멈출 때 거래소에 남아 있던 포지션 — ★멈춤은 청산이 아니다★ */
function positionsText(syms: string[] | null): string {
  if (!syms || syms.length === 0) return ''
  const head = syms.slice(0, 3).join(', ')
  const more = syms.length > 3 ? ` 외 ${syms.length - 3}건` : ''
  return (
    ` 멈출 때 포지션 ${syms.length}건이 거래소에 남아 있었습니다(${head}${more}) — ` +
    '청산하지 않았으니 거래소에서 직접 확인해 주세요.'
  )
}

/**
 * 계좌 카드가 할 말. 할 말이 없으면 `null`(종전 화면 그대로 · 0픽셀).
 *
 * @param status     `getSniperStatus` 응답. 못 물었으면 `null`/`undefined`.
 * @param instStatus 계좌 상태(`running`|`paused`|`stopped`|…). 어긋남 판정에만 쓴다.
 */
export function instanceBotRowNote(
  status: InstanceBotStatusLike | null | undefined,
  instStatus?: string,
): InstanceBotRowNote | null {
  if (!status || typeof status !== 'object') return null // 못 물었다 — 지어내지 않는다

  if (status.running === true) {
    // ★계좌를 멈췄는데 봇이 남아 도는 갈래★ 백엔드가 `still_running` 으로 이미
    //   말하던 사실인데(정지 응답 한 번뿐), 그 뒤로는 어느 화면도 말하지 않았다.
    if (instStatus === 'stopped' || instStatus === 'paused') {
      const label = instStatus === 'paused' ? '일시정지' : '중지'
      const text =
        `계좌는 「${label}」인데 코인 봇(WILD_SNIPER)은 아직 돌고 있습니다 — ` +
        '실계좌에서 주문이 계속 나갈 수 있습니다. 이 계좌를 눌러 활성으로 바꾼 뒤 ' +
        '시스템 탭 › 「SNIPER 시그널」에서 [정지] 를 눌러 직접 멈추고, ' +
        '거래소에서 포지션을 확인하세요.'
      return { mark: '⛔', text, tone: 'alert' }
    }
    return {
      mark: '🤖',
      text: null, // 어긋난 것이 없다 — 카드에 줄을 새로 만들지 않는다
      tone: 'running',
    }
  }

  // 멈춰 있다. 사유는 ⑴ 설정 행에 남은 기록(`last_halt`, 서버 재시작 뒤에도 남는다)
  // ⑵ 아직 레지스트리에 있는 봇의 스냅샷 순으로 본다 — 둘 다 없으면 아무 말도 안 한다.
  const rec: SniperLastHaltRecord | null =
    status.last_halt && typeof status.last_halt === 'object'
      ? status.last_halt
      : status.snapshot && typeof status.snapshot === 'object'
        ? { halted_reason: status.snapshot.halted_reason, config: status.snapshot.config ?? null }
        : null
  const view = sniperLastHaltView(rec)
  if (!view) return null // 왜 멈췄는지 모른다 — 「봇 멈춤」이라 단정하지 않는다

  const when = view.when ? ` (${view.when})` : ''
  const text =
    `코인 봇(WILD_SNIPER)이 멈춰 있습니다${when} — ${view.notice.title}` +
    positionsText(view.openPositions) +
    ' 자세한 안내와 다시 시작은 이 계좌를 눌러 활성으로 바꾼 뒤 ' +
    '시스템 탭 › 「SNIPER 시그널」에 있습니다.'
  return { mark: '🤖', text, tone: 'halted' }
}

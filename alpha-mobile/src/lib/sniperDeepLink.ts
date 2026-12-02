// 「SNIPER 봇」 푸시를 눌러 들어왔을 때 «어느 봇» 을 보여 줄지 — 규칙만 담는다
// (이동도 조회도 하지 않는다).
//
// ★왜 필요한가(실측 2026-09-20)★ 봇은 푸시에 제 인스턴스 번호를 싣는다
// (`app/engine/wild_sniper.py:1000` = `{"type":"sniper_bot","instance_id":"7"}`).
// 그런데 `app/(tabs)/sniper.tsx` 에 `useLocalSearchParams` 가 **0건**이었고
// (`git grep` 으로 셌다), `pushRoute.ts` 의 표에도 이 종류가 **없었다** — 그래서
// 알림을 눌러도 **아무 데도 가지 않았다**. 고객은 알림을 받고도 계좌 탭에서 그
// 계좌를 손수 활성으로 바꾼 뒤 시스템 탭 › 「SNIPER 시그널」로 직접 들어가야 했다.
//
// ★이 화면은 «활성 계좌» 의 봇만 그린다★ `sniper.tsx` 는 `activeInstance.id` 로만
// 조회한다(`api.getSniperStatus(activeInstance.id)`). 그래서 번호를 못 읽은 채
// 이 화면으로 보내면 **알림과 다른 봇**이 열릴 수 있다 — 지금(아무 데도 안 감)보다
// 나쁘다. 번호가 있을 때만 잇고, 번호가 있으면 그 계좌를 활성으로 바꾼다.

import { instanceDeepLinkId } from './instanceDeepLink'
import { INSTANCE_LIST_WHERE } from './instanceStartGuide'

/**
 * 짚어 줄 인스턴스 번호. 다룰 수 없으면 `null` — **아무 봇도 짚지 않는다**.
 *
 * ★판정을 새로 만들지 않는다★ 「푸시가 실어 온 인스턴스 번호를 어떻게 읽는가」는
 * `instanceDeepLinkId` 한 벌이 이미 한다(자동 시작 실패 푸시가 쓰던 그것).
 * 같은 값을 두 벌로 읽으면 한쪽만 고쳐질 때 두 알림이 서로 다르게 움직인다.
 */
export function sniperDeepLinkId(raw: unknown): number | null {
  return instanceDeepLinkId(raw)
}

/**
 * 알림이 가리킨 번호가 **지금 목록에 없을 때** 화면 위에 붙일 한 줄.
 * 할 말이 없으면 `null` — **아무 줄도 그리지 않는다**.
 *
 * @param id      알림이 실어 온 인스턴스 번호(못 읽었으면 `null`).
 * @param found   그 번호가 지금 목록에 있는가.
 * @param counted 목록을 실제로 읽었는가(`instances.length > 0`).
 *
 * ★넓혀 말하지 않는다(§178)★
 * · 목록을 아직 못 읽었으면 아무 말도 하지 않는다 — 「없다」고 단정할 근거가 없다.
 * · 목록에 없어도 「삭제됐다」고 단정하지 않는다. 다른 계정으로 로그인했거나 아직
 *   못 읽은 것일 수도 있다. 고객이 지금 할 수 있는 일만 가리킨다.
 * · 이 줄이 뜨는 회에는 화면이 **다른 계좌의 봇**을 그리고 있다 — 그 사실을 적는다.
 *   적지 않으면 고객은 알림이 말한 그 봇을 보고 있다고 믿는다.
 *
 * ★가라고 하는 자리는 «계좌를 고를 수 있는» 자리여야 한다(2026-09-23 · 조각 ᵈʳᵛ-o¹ᵇ⁷)★
 * 종전에는 「계좌 탭에서 계좌를 고른 뒤」라고 적었다. 이름은 실재하지만
 * (하단 탭 「계좌」) **그 화면에는 계좌를 고르는 자리가 0곳이다** — `setActive` 를
 * 부르는 곳은 `app/(tabs)/instances.tsx` 뿐이고(`git grep` 으로 셌다), 그 화면은
 * 탭줄에 없다(`_layout.tsx` 가 `href: null`). 하단 「계좌」 탭은 잔고·체결·미체결·
 * 수익현황 화면이다. 그래서 고객은 시킨 대로 가서 **고를 것을 못 찾는다.**
 * `ᵈʳᵛ-o¹ᵇ⁵`(`orderAccountPicker`)·`ᵈʳᵛ-o¹ᵇ⁶`(`phoneOrderAccount`)가 고친 것과
 * **같은 이름의 세 번째 사본**이다 — 자리 이름은 `INSTANCE_LIST_WHERE` 한 벌을
 * 가져다 쓴다(여기서 짓지 않는다).
 */
export function sniperDeepLinkNote(
  id: number | null,
  found: boolean,
  counted: boolean,
): string | null {
  if (id === null) return null
  if (!counted) return null
  if (found) return null
  return (
    `알림이 가리킨 계좌(#${id})를 계좌 목록에서 찾지 못했습니다 — ` +
    `아래는 지금 선택된 계좌의 봇입니다. ${INSTANCE_LIST_WHERE} 에서 계좌를 고른 뒤 다시 열어 주세요.`
  )
}

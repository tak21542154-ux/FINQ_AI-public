/**
 * fillAccountTag — 체결 토스트가 «어느 계좌의 체결인가» 를 말하는 규칙 (순수).
 *
 * ★왜 있나★ `FillToast` 는 체결마다 계좌 «이름» 만 적었다
 * (`/api/instances/fills/recent` 의 `instance_name`). 실계좌와 모의계좌를 둘 다
 * 두고 이름을 비슷하게 지은 고객에게 그 한 줄은 **돈이 실제로 나갔는지** 를
 * 말해 주지 못한다 — 체결 토스트에서 그것보다 중요한 정보는 없다.
 *
 * ★두 벌 어휘를 만들지 않았다★ 모의 계좌를 부르는 말은 거래내역
 * (`MyLogsPanel` 의 「모의」 배지)과 같은 글자를 쓴다.
 *
 * ★그런데 «없음» 의 뜻은 화면마다 다르다★ 거래내역의 `TradeLog.is_mock` 은
 * `nullable=False` 라 항상 알려져 있어서 배지가 없으면 실계좌다. 체결은 다르다 —
 * 계좌를 못 찾았거나 구 백엔드면 `is_mock` 이 **None** 으로 온다. 그래서 이
 * 화면에서는 실계좌도 배지를 달고, **배지가 없다 = 모른다** 로 둔다.
 * 모르는 것을 실계좌로 읽히게 두면 §178 위반이다.
 */

/** 스토어의 계좌 한 줄 중 이 판정에 필요한 것만. */
export interface FillAccountRow {
  backendId?: number
  isMock?: boolean
}

/**
 * 이 체결이 모의계좌의 것인가.
 *
 * 서버가 실어 준 값이 우선이다. 구 백엔드(값 없음)면 스토어의 계좌 목록에서
 * 같은 백엔드 id 를 찾아 대신 가른다. 둘 다 없으면 **null(모른다)** —
 * false 로 떨어뜨리면 «실제로 돈이 나갔다» 는 말이 된다.
 */
export function resolveFillIsMock(
  serverIsMock: boolean | null | undefined,
  instanceId: number | null | undefined,
  rows: FillAccountRow[] | null | undefined,
): boolean | null {
  if (typeof serverIsMock === 'boolean') return serverIsMock
  if (typeof instanceId !== 'number' || !rows) return null
  const hit = rows.find((r) => r.backendId === instanceId)
  if (!hit || typeof hit.isMock !== 'boolean') return null
  return hit.isMock
}

export interface FillAccountTag {
  /** 배지 글자. null 이면 배지를 그리지 않는다(= 모른다). */
  label: '모의' | '실계좌' | null
  /** 마우스를 올렸을 때의 설명. label 이 null 이면 null. */
  title: string | null
  /** 실제로 돈이 나가는 계좌인가 — 색을 고르는 근거. */
  live: boolean
}

/** 모의/실계좌 판정 → 배지. 모르면 아무 말도 하지 않는다. */
export function fillAccountTag(isMock: boolean | null | undefined): FillAccountTag {
  if (isMock === true) {
    return { label: '모의', title: '모의투자 계좌의 체결입니다 — 실제 돈은 나가지 않았습니다.', live: false }
  }
  if (isMock === false) {
    return { label: '실계좌', title: '실계좌의 체결입니다 — 실제 자금이 움직였습니다.', live: true }
  }
  return { label: null, title: null, live: false }
}

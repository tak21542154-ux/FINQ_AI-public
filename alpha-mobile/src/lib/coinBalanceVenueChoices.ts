/**
 * 폰 코인 홈이 「잔고를 어느 거래소에서 볼지」 **고를 칸**을 세우는 판정 (순수).
 *
 * ★왜 필요한가 — 서버는 옳게 고르지 않는데, 화면에는 고를 수단이 없었다★
 * `GET /api/crypto/balance` 의 `_resolve_balance_exchange`(`crypto.py`)는
 * 호출자가 거래소를 말하지 않았을 때 이렇게 정한다:
 *
 *   · 업비트가 연결돼 있으면 업비트
 *   · 연결된 것이 **하나뿐**이면 그것
 *   · 그 밖(0건이거나, 업비트 없이 **여럿**)이면 고르지 않고 `upbit` 로 둔다
 *
 * 마지막 줄은 §178 상 옳다 — 어느 계좌를 뜻하는지 서버가 알 수 없으니 지어내지
 * 않는다. 그런데 폰 코인 홈은 `/api/crypto/balance` 를 **쿼리 없이** 부르므로
 * (`crypto-home.tsx`), 업비트 없이 빗썸·코인원을 둘 다 연결한 고객은 새로고침을
 * 몇 번 하든 **영영 「업비트 API 키가 연결되어 있지 않아…」만 본다.** 키는 이미
 * 연결돼 있는데도 잔고를 한 번도 못 본다.
 *
 * 사유 문구는 이미 「지금 연결된 거래소는 빗썸 · 코인원 입니다」라고 말해 준다.
 * 그건 **글자**일 뿐 옮겨 갈 수단이 아니었다 — 라우트는 `?exchange=` 를 이미 받는다.
 * 화면에 없던 것은 «목록» 하나뿐이었고, 그것을 서버가 `linked_exchanges` 로 낸다.
 *
 * ★사유 문구를 되파싱하지 않는다★ 문구는 사람 말이라 바뀐다. 코드로 온 것만 읽는다.
 * ★없는 거래소를 만들지 않는다★ 서버가 준 코드만 쓰고, 이름은 `brokerLabel` 한 벌을
 *   그대로 쓴다(표·계좌 카드와 같은 어휘).
 */

import { brokerLabel } from './brokerLabel'

/** 판정에 필요한 최소 필드만 본다(`CryptoBalance` 부분집합). */
export interface VenueChoiceInput {
  /** 이 응답을 **어느 거래소에서** 읽었나. 예전 서버는 안 준다. */
  exchange?: string | null
  /** 지금 연결해 둔 거래소 코드 전부. 예전 서버는 안 준다. */
  linked_exchanges?: string[] | null
}

export interface VenueChoice {
  /** `?exchange=` 로 그대로 보낼 코드. */
  id: string
  /** 화면에 적을 이름 — `brokerLabel` 한 벌. */
  label: string
}

function norm(v: unknown): string {
  return typeof v === 'string' ? v.trim().toLowerCase() : ''
}

/**
 * **지금 보고 있는 곳 말고, 눌러서 옮겨 갈 수 있는 거래소들.**
 *
 * 빈 배열이면 화면은 아무 칸도 세우지 않는다 — 고를 것이 없는데 고르라고 하지 않는다.
 * (연결이 0건인 고객, 한 곳만 연결한 고객, 예전 서버 응답 전부 여기에 해당한다.)
 */
export function balanceVenueChoices(b: VenueChoiceInput | null | undefined): VenueChoice[] {
  const linked = b?.linked_exchanges
  if (!Array.isArray(linked)) return []
  const current = norm(b?.exchange)
  const out: VenueChoice[] = []
  const seen = new Set<string>()
  for (const raw of linked) {
    const id = norm(raw)
    if (!id) continue
    if (id === current) continue
    if (seen.has(id)) continue
    seen.add(id)
    out.push({ id, label: brokerLabel(id) })
  }
  return out
}

/**
 * 고를 칸 위에 한 줄 적을 안내. 고를 것이 없으면 `null` — 없는 문단을 만들지 않는다.
 *
 * ★「연결돼 있다」를 대신 말하지 않는다★ 이 문장은 **서버가 준 목록**만 근거로 한다.
 */
export function venueChoiceHint(choices: readonly VenueChoice[]): string | null {
  if (choices.length === 0) return null
  return '연결해 둔 다른 거래소의 잔고를 볼 수 있습니다.'
}

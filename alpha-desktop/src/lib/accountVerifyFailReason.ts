// 온보딩 3단계 「계좌 비밀번호」 — 브리지가 **답을 줬는데 `ok:false` 인 회**에 할 말
// (2026-10-16 · 조각 `ᵈʳᵛ-ᵃᶜᵛᶠᵃⁱˡʷʰʸ`)
//
// ★지어낸 문제가 아니다 — 소스로 셌다(추측 0건)★
// `components/login/Step3AccountPwd.tsx` 의 `handleConfirm` 은 브리지가 붙어 있으면
// `fetchBalance()` 로 계좌를 확인한다. 갈래가 셋인데 **둘만 사유를 말했다** ::
//   ⑴ `fetchBalance` 가 **던진** 회 → `accountVerifySkipped` 가 사유를 적고
//      [다시 확인]/[확인하지 않고 계속하기] 두 손잡이를 준다(조각 `ᵈʳᵛ-h⁴ᵐ¹ᶜ`).
//   ⑵ `bal.ok === true` → 다음 걸음.
//   ⑶ **`bal.ok === false`** → `setError('계좌 검증 실패 — 키움 OCX 상태 확인 필요')`
//      한 줄로 **막는다**. 그런데 그 회에 브리지는 사유를 **함께 보냈다** —
//      `{"ok": false, "error": "not connected"}`(`bridge_server.py:1075`)이고
//      그것은 「영웅문(증권사)에 로그인 전」 이라는 뜻이다. 화면은 그 칸을 **버렸다**.
//
// ★왜 고객에게 해로운가★ ⑶ 은 ⑴ 보다 **더 확실한** 회인데 화면이 **더 적게** 말했다.
//   · 「키움 OCX 상태 확인 필요」 는 **무엇을 하라는 말이 아니다** — 고객은 OCX 가
//     무엇인지 모르고, 할 일(증권사 로그인)은 한 글자도 적혀 있지 않다.
//   · 그 한 줄은 온보딩을 **막는다**(`return`). 즉 고객은 사유도 모르고 다음 걸음으로도
//     못 간다 — 가입 직후 처음 계좌를 붙이는 그 자리에서 멈춘다.
//   · ★「계좌 검증 실패」 는 사실이 아닐 수 있다★ `not connected` 는 **계좌가 아니라
//     증권사 로그인** 이야기다. 계좌 잘못이라고 적으면 고객은 멀쩡한 계좌번호·
//     비밀번호를 지우고 다시 친다(§178 — 모르는 것을 단정하지 않는다).
//
// ★같은 사정을 말하는 자리가 이미 둘 있었다 — 이 자리만 안 봤다★
//   · `hooks/useBridgePortfolio.ts:154` 가 `bal.error.includes('not connected')` 로
//     사정을 가린다(잔고 탭·주문패널이 그 사정으로 말한다).
//   · 백엔드 어댑터도 진작부터 싣는다 — `kiwoom_bridge_broker.py:243`
//     `f"키움 브리지 잔고 조회 실패 — {data.get('error') or '사유 미상'}"`.
//
// ★새 어휘를 짓지 않는다★ `not connected` 의 문장은 `balanceSummaryState` 의 한 벌
// (`balanceUnloadedNote('not_connected')`)을 **그대로** 부른다 — 베껴 두면 한쪽만
// 고쳐진 채 갈라진다. 사정을 모르는 회는 **종전 문장 0글자 바뀜**이다.
//
// ★막는 것을 풀지 않는다★ 이 조각은 **말만 고친다**. ⑶ 은 종전처럼 막고(`return`),
// 손잡이를 더하지도 않는다 — 계좌가 주문을 받을 수 있는지 확인하지 못한 채
// 온보딩을 통과시킬지는 이 레인이 혼자 정할 몫이 아니다.
import { balanceUnloadedNote } from './balanceSummaryState'

/**
 * 사정을 **한 글자도 못 건진** 회에 쓸 말 — 종전 화면 문장 그대로다(0글자 바뀜).
 * 지어내지 않고 아는 것만 적는다(§178).
 */
export const ACCOUNT_VERIFY_FAIL_FALLBACK = '계좌 검증 실패 — 키움 OCX 상태 확인 필요'

/** 브리지가 보낸 원문을 실을 때의 앞 토막 — 종전 화면이 쓰던 그 낱말이다. */
export const ACCOUNT_VERIFY_FAIL_HEAD = '계좌 검증 실패'

/** 브리지가 `ok:false` 와 함께 보내는 꼴 — 쓰는 칸은 `error` 하나뿐이다. */
export interface BridgeBalanceFail {
  ok?: boolean
  error?: unknown
}

/**
 * 브리지 원문 → 「증권사 로그인 전」 인가.
 *
 * ★판정을 새로 짓지 않는다★ `hooks/useBridgePortfolio.ts` 가 쓰는 그 잣대
 * (`error` 에 `not connected` 가 들어 있는가)와 **같다**. 두 곳이 다르게 세면
 * 같은 응답에 잔고 탭과 온보딩이 서로 다른 말을 한다.
 */
export function bridgeBalanceNotConnected(bal: BridgeBalanceFail | null | undefined): boolean {
  const raw = bal?.error
  return typeof raw === 'string' && raw.includes('not connected')
}

/**
 * `bal.ok === false` 인 회에 온보딩 3단계가 띄울 **한 줄**.
 *
 * ① `not connected` → `balanceSummaryState` 의 한 벌 문장 그대로
 *    (`balanceUnloadedNote('not_connected')` — ★글자는 여기 적지 않는다★. 주석에
 *    베껴 두어도 한쪽만 고쳐진 채 갈라지므로 시험 1건이 그것을 막는다.)
 *    · ★여기서 「계좌 검증 실패」 라고 말하지 않는다★ — 확인하지 못한 것은 증권사
 *    로그인이고 계좌가 아니다(§178).
 * ② 뜻을 모르는 원문이 왔으면 **원문을 그대로 싣는다** — 번역을 지어내지 않는다.
 * ③ 아무것도 못 건지면 종전 문장 그대로(`ACCOUNT_VERIFY_FAIL_FALLBACK`).
 */
export function accountVerifyFailText(bal: BridgeBalanceFail | null | undefined): string {
  if (bridgeBalanceNotConnected(bal)) return balanceUnloadedNote('not_connected')
  const raw = bal?.error
  const msg = typeof raw === 'string' ? raw.trim() : ''
  if (!msg) return ACCOUNT_VERIFY_FAIL_FALLBACK
  return `${ACCOUNT_VERIFY_FAIL_HEAD} — ${msg}`
}

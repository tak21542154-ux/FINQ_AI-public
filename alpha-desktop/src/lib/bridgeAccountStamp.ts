/**
 * 브리지가 **지금 로그인해 있는 계좌번호**를 인스턴스에 채워 넣을지 판정한다
 * (2026-09-04 조각 ㋿¹²⁴ — BACKLOG 의 ㋿¹²³′).
 *
 * ★왜 필요한가★ 데스크톱에서 계좌를 추가하는 유일한 화면(`InstanceAddModal`)은
 * 계좌번호를 **아예 받지 않는다** — `account_no: ''` 를 못박아 보낸다. 회장님 지시로
 * 이름·계좌번호 입력칸이 제거돼 있어 되살릴 수도 없고, 이미 만들어진 인스턴스의 빈
 * 계좌번호를 고객이 채울 화면도 없다(전수 확인). 그래서 고객 화면 여섯 곳이
 * 「등록 계좌: 키움증권 (-)」 로 남는다 — 조건검색 등록 확인창(`RegisterConfirmModal`)과
 * AI 추천 카드(`AIRecommendations`)까지 포함이라, **주문을 등록하기 전에 어느 계좌로
 * 나가는지 확인할 방법이 없었다.**
 *
 * ★재료는 이미 와 있다★ 브리지 `/balance` 응답에 계좌번호가 실려 있고(조각 ㋿¹²³ 이
 * 파서를 고쳐 스토어 `bridgeAccountNo` 까지 들어와 있다), 앱은 「키움 인스턴스가 하나면
 * 그 보유는 그 계좌 것」 이라는 판정을 **이미 하고 있다**(`UnifiedDashboard.tsx:629`).
 * 여기서 하는 일은 그 같은 판정으로 **번호도 함께 채우는 것**뿐이다 — 새 가정 0개.
 *
 * ★모르면 안 채운다(§178)★ 아래 네 가지 중 하나라도 걸리면 `null` 이고, 화면은 종전
 * 그대로 `-` 를 유지한다. 짐작으로 계좌번호를 적으면 **틀린 계좌를 확인 창에 띄우는
 * 것**이라 비워 두는 것보다 나쁘다.
 */
import { normalizeAccountNo } from './bridgeBalance'

export interface StampCandidate {
  id: string
  brokerType: string
  accountNo?: string | null
}

/**
 * 브리지 계좌번호를 채워 넣을 인스턴스를 고른다. 없으면 `null`.
 *
 * 조건(전부 만족할 때만):
 *  ① 브리지가 계좌번호로 볼 수 있는 값을 실었다(숫자 6자리 이상 — `normalizeAccountNo`).
 *  ② 키움 인스턴스가 **정확히 하나**다. 둘 이상이면 브리지가 그중 어느 쪽에 로그인해
 *     있는지 이 값만으로는 모른다(실계좌+모의계좌가 그 경우다) — 안 채운다.
 *  ③ 그 인스턴스에 아직 계좌번호가 없다. 이미 적혀 있으면 **덮지 않는다** — 백엔드나
 *     고객이 적은 값이 우선이고, 다르다면 그건 이 함수가 판정할 일이 아니다.
 *  ④ 그 번호를 이미 들고 있는 다른 인스턴스가 없다. 있으면 같은 계좌가 두 줄에
 *     찍혀 화면이 스스로 모순된다.
 */
export function pickAccountStampTarget<T extends StampCandidate>(
  instances: T[],
  bridgeAccountNo: string | null | undefined,
): T | null {
  const target = normalizeAccountNo(bridgeAccountNo)
  if (target === null) return null                                      // ①

  const kiwoom = instances.filter((i) => i.brokerType === 'kiwoom')
  if (kiwoom.length !== 1) return null                                  // ②

  const inst = kiwoom[0]
  if (normalizeAccountNo(inst.accountNo) !== null) return null          // ③

  const taken = instances.some(
    (i) => i.id !== inst.id && normalizeAccountNo(i.accountNo) === target,
  )
  if (taken) return null                                                // ④

  return inst
}

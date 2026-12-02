// 배치 등록에서 **일부만 실패했을 때** 고객에게 할 말 (2026-09-02, 조각 ㋕ᵈ⁗)
//
// ★지어낸 문제가 아니다★ `components/modals/ImageProposeModal.tsx` 의
// `handleRegisterBatch` 는 종목별 `createScheduled` 실패를
//   `catch (e) { fail += 1; console.warn(...) }`
// 로 잡아 **사유를 통째로 버렸다.** 고객이 본 것은 「3개 전략 등록 완료 · 5개 실패」
// 또는 「등록에 실패했습니다」 뿐이고, 왜 실패했는지는 개발자 콘솔에만 있었다.
// 이미지 한 장으로 N종목을 한 번에 거는 화면이라 사유가 없으면 무엇을 고쳐야
// 다시 될지 알 수 없다(§178 — 결과만 말하고 사유를 숨기지 않는다).
//
// 사유 문장 자체를 만드는 것은 이 파일이 아니다 — 부르는 쪽이 `apiErrorText` 로
// 이미 걷어낸 문장을 넘긴다. 여기가 하는 것은 **여러 개를 한 줄로 줄이는 것**뿐이다.

/**
 * 실패 사유들 → 토스트 한 줄. 실패가 없으면 `null`.
 *
 * ① 같은 사유가 반복되면 한 번만 말한다 — N종목이 같은 이유로 걸리는 것이 보통이다.
 * ② 사유가 여러 가지면 첫 사유 + `외 N가지` — 토스트에 다 넣으면 아무것도 안 읽힌다.
 * ③ 빈 문자열은 사유가 아니다. 전부 비었으면 개수만 말한다(지어내지 않는다).
 */
export function batchRegisterFailText(reasons: string[]): string | null {
  const failCount = reasons.length
  if (failCount === 0) return null

  const distinct: string[] = []
  for (const r of reasons) {
    const t = (r ?? '').trim()
    if (!t || distinct.includes(t)) continue
    distinct.push(t)
  }

  if (distinct.length === 0) return `${failCount}개 등록 실패`
  if (distinct.length === 1) return `${failCount}개 등록 실패 — ${distinct[0]}`
  return `${failCount}개 등록 실패 — ${distinct[0]} 외 ${distinct.length - 1}가지`
}

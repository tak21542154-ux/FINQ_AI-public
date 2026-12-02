// 폰 「주문」 매수·매도 탭의 [다시 조회] (2026-09-05, 조각 ㋿¹⁹⁵ᶠ′²ᵃ)
//
// ★고객이 겪던 것★ 매수가능 금액도 보유 수량도 **탭에 들어올 때 딱 한 번**만 조회했다
//   (`app/order.tsx` 의 `useEffect(… side === 'buy')` / `useEffect(… side === 'sell')` —
//   의존값이 `side` 뿐이라 탭을 이미 열어 둔 채로는 두 번 다시 두드리지 않는다).
//   고객이 다른 화면에서 주문을 내고 돌아와도 화면의 금액·수량은 **낡은 채로 남고**,
//   [최대]·[전량] 은 그 낡은 수로 채운다 — 넘치는 수량이 되어 증권사가 거절한다.
//   고칠 방법이 앱을 껐다 켜는 것뿐이었다.
//
// ★새 모양을 짓지 않는다★ 정정/취소 탭에는 이미 [다시 조회] 가 있다
//   (`app/order.tsx` `styles.pendingReload` — `refresh` 아이콘 + 「다시 조회」, 표 오른쪽 끝).
//   매수·매도 탭에도 **그 버튼 그대로** 놓는다. 이 파일은 언제 그것을 내보일지만 정한다.
//
// ★둘을 따로 고치지 않는다★ 매수(현금)와 매도(보유)는 두드리는 라우트가 다를 뿐
//   「낡은 수를 다시 잰다」는 규칙이 같다. 판정을 한 벌로 둬서 한쪽만 고쳐지는 일이 없게 한다.
//
// ★살아 있는 색의 죽은 버튼을 만들지 않는다★ 이 화면의 병이 그것이었다([정정]·[취소]·
//   [가]·「대출일」 — 눌러도 아무 일도 안 하는 버튼들). 두드릴 곳이 없을 때는 **아예 안
//   보인다**: 계좌가 없으면 매수 라우트(`/api/instances/{id}/stock-balance`)는 성립하지도
//   않고 `loadStockBalance` 가 즉시 return 하며, 매도 안내줄도 「계좌를 먼저 선택하면…」이라
//   다시 조회한다고 풀릴 일이 아니다(모자란 것은 조회가 아니라 계좌 선택이다).

/** 정정/취소 탭이 쓰는 그 글자. 새로 짓지 않았다. */
export const RELOAD_LABEL = '다시 조회';

export type ReloadControl =
  /** 지금은 내보이지 않는다. `why` 는 사람이 읽는 사유(테스트·리뷰용, 화면에 안 쓴다). */
  | { kind: 'hidden'; why: string }
  /** 눌러서 다시 잴 수 있다. */
  | { kind: 'shown'; label: string };

export interface ReloadInput {
  /** 지금 재는 중인가(`state.kind === 'loading'`). */
  loading: boolean;
  /** 주문이 나갈 인스턴스. 없으면 물어볼 곳도, 걸러 낼 근거도 없다. */
  instanceId: number | null;
}

export const RELOAD_HIDDEN_LOADING = '이미 재는 중이라 또 두드릴 것이 없습니다.';
export const RELOAD_HIDDEN_NO_INSTANCE =
  '계좌가 선택되지 않아 두드릴 곳이 없습니다 — 다시 조회한다고 풀리지 않습니다.';

/**
 * 매수 탭(매수가능 금액)과 매도 탭(보유 수량)이 **같이** 쓰는 판정.
 *
 * 실패했을 때도 내보인다 — 못 읽은 것이야말로 다시 재 볼 값이다
 * (정정/취소 탭이 `pending.kind !== 'loading'` 로 세운 규칙 그대로).
 */
export function balanceReloadControl(input: ReloadInput): ReloadControl {
  if (input.loading) return { kind: 'hidden', why: RELOAD_HIDDEN_LOADING };
  if (input.instanceId == null) return { kind: 'hidden', why: RELOAD_HIDDEN_NO_INSTANCE };
  return { kind: 'shown', label: RELOAD_LABEL };
}

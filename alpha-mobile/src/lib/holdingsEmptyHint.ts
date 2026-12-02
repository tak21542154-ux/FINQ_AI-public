// 「보유 종목이 없습니다」 아래 한 줄 — 왜 비었는지를 «아는 만큼만» 말한다 (2026-09-17)
//
// ── 실측으로 찾은 것 ────────────────────────────────────────────────────────
// 장중에 폰 계좌 › 잔고를 열었더니 이렇게 떠 있었다:
//     「보유 종목이 없습니다 / **계좌를 연결하면** 실시간 잔고가 표시됩니다.」
// 그런데 그 계정(`qaverify2026`)은 **이미 계좌를 연결했다.** 모의투자 인스턴스가
// 가동 중이고 홈 화면에 모의 잔고 1,000만원이 떠 있었다. 아직 체결이 없어 보유
// 종목이 0건일 뿐이다.
//
// 그 한 줄은 **고정 문자열**이었다(`account.tsx` 의 `emptyHint=`). 연결 여부를
// 보지 않고 언제나 「연결하면」이라고 말한다 — 이미 한 일을 또 하라고 시키는 셈이라,
// 고객은 자기가 뭔가 잘못했다고 읽고 멀쩡한 설정을 다시 건드린다(§178).
//
// ★화면은 이미 알고 있었다★ `account.tsx` 는 `useInstances()` 로 `activeInstance`
// 를 들고 있으면서 그 값을 이 문장에 쓰지 않았다. 아는 것을 안 쓴 것이다.
//
// ── 무엇을 말하고, 무엇을 «말하지 않나» ────────────────────────────────────
//   · 연결돼 있다      → 「아직 체결된 종목이 없습니다」 (사실 · 할 일 없음)
//   · 연결이 없다      → 종전 문구 그대로 (틀린 적이 없던 갈래다)
//   · **모른다**       → 이유를 말하지 않는다. 목록을 아직 못 읽었거나(로딩 중)
//                        읽다 실패한 회다 — 그때 「연결하면」이라고 하면 서버가
//                        잠깐 흔들린 것을 고객 잘못으로 돌린다.

/** 계좌(인스턴스) 목록에 대해 우리가 아는 것. `src/store/instances` 가 그대로 준다. */
export interface InstancesKnowledge {
  /** 목록을 읽는 중인가. */
  loading?: boolean;
  /** 마지막 조회가 남긴 사유. 있으면 «못 읽었다». */
  error?: string | null;
  /** 읽어 낸 계좌 수. 못 읽었으면 0 일 수 있으니 혼자서는 판단 근거가 아니다. */
  count?: number;
}

/** 연결 여부를 **말할 수 있는가**. 셋 중 하나다. */
export type ConnectionKnown = 'connected' | 'none' | 'unknown';

/** 종전 문구 — 연결이 정말 없을 때만 쓴다. 글자 그대로 남긴다. */
export const HOLDINGS_EMPTY_HINT_NO_ACCOUNT = '계좌를 연결하면 실시간 잔고가 표시됩니다.';

/** 연결돼 있는데 0건일 때. ★할 일을 시키지 않는다 — 사실만 말한다★ */
export const HOLDINGS_EMPTY_HINT_CONNECTED =
  '아직 체결된 종목이 없습니다. 매매가 체결되면 여기에 표시됩니다.';

/**
 * 계좌 연결 상태를 «말할 수 있는지» 판정한다.
 *
 * ★0건을 「없다」로 읽지 않는다★ 읽는 중이거나 읽다 실패한 회에도 `count` 는 0 이다.
 * 그 0 은 「계좌가 없다」가 아니라 「아직 모른다」다.
 */
export function connectionKnown(k: InstancesKnowledge | null | undefined): ConnectionKnown {
  const count = k?.count ?? 0;
  if (count > 0) return 'connected';        // 읽어 낸 것이 있으면 확실하다
  if (k?.loading) return 'unknown';
  if (k?.error) return 'unknown';
  if (!k) return 'unknown';                 // 아무것도 안 넘어온 회
  return 'none';
}

/**
 * 「보유 종목이 없습니다」 아래에 붙일 한 줄. 모르면 `null`(아무 말도 안 붙는다).
 */
export function holdingsEmptyHint(k: InstancesKnowledge | null | undefined): string | null {
  switch (connectionKnown(k)) {
    case 'connected':
      return HOLDINGS_EMPTY_HINT_CONNECTED;
    case 'none':
      return HOLDINGS_EMPTY_HINT_NO_ACCOUNT;
    default:
      return null;
  }
}

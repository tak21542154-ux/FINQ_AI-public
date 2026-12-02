// 조건검색 결과 행의 [예약 매매 등록] 이 **등록할 수 없을 때 무슨 말을 하는지** 정한다.
// (2026-09-26, 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽ʳᵗ⁾ — `--twins` 미독 짝
//  PC `registerTargetView` ↔ 폰 `conditionScanErrorText` 을 읽어서 났다)
//
// ★지어낸 문제가 아니다 — 소스로 셌다★ `app/condition-search.tsx` 의
// `registerScheduled` 는 `instances.filter(...)` 가 비면 **무조건**
//   「〈자산군〉 인스턴스가 없습니다 … 먼저 해당 자산군의 증권사·거래소를 연결해야
//    합니다」 + [연결하러 가기]
// 를 띄웠다. 그런데 그 목록은 이 화면이 **한 번도 못 읽었을 수 있다** —
// 스토어(`src/store/instances.tsx`)는 조회가 실패하면 목록을 `[]` 로 **비우고**
// `error` 에 사유만 남기고, 받는 중인 회에도 `[]` 다. 즉 계좌를 걸어 둔 고객이
// 세션이 끊긴 날·망이 나쁜 날에 「없다」는 단정을 듣고 **[연결하러 가기] 로 같은
// 계좌를 또 만들러 갔다**(§178 — 거짓 단정 + 추가 유도가 한 창에 있다).
//
// ★같은 화면이 이미 그 규칙을 적어 두고도 이 자리에서만 안 지켰다★ 바로 위
// `liveAccountsKnown`(=`instancesError === null && !(instancesLoading && 목록이 비었음)`)
// 이 「못 읽은 회와 계좌가 없는 회를 가른다(§178)」고 적혀 있는데, 등록 버튼은
// 그 값을 한 번도 안 봤다. PC 에 난 같은 거짓은 `registerTargetView` 의 `unloaded`
// 갈래가 고쳤고(「못 읽은 동안은 «없다» 고 하지 않고 추가로도 보내지 않는다」),
// 이것이 그 쌍둥이다.
//
// ★새 어휘를 만들지 않는다★ 못 읽음 갈래의 머리말은 같은 화면이 칩 아래에서 쓰는
// 문장의 머리말 한 벌(`liveAccountsUnreadLead`)을 그대로 쓴다 — 같은 원인을 같은
// 말로 해야 고객이 두 문제로 읽지 않는다. 「없다」 갈래의 두 문장은 **종전 그대로**다.
import { LIVE_ACCOUNTS_UNREAD_LEAD, liveAccountsUnreadLead } from './holdingsScanScope';

export type RegisterScheduledTargetKind =
  /** 이 자산군 계좌를 찾았다 — 창을 띄우지 않고 종전 흐름으로 간다. */
  | 'ready'
  /** 계좌 목록을 한 번도 못 읽었다 — 없는 것인지 모른다. */
  | 'unread'
  /** 읽었고 이 자산군 계좌가 정말로 없다 — 추가하러 보내도 되는 유일한 갈래. */
  | 'missing';

export interface RegisterScheduledTargetView {
  kind: RegisterScheduledTargetKind;
  /** 알림창 제목. `ready` 면 빈 문자열. */
  title: string;
  /** 알림창 본문. `ready` 면 빈 문자열. */
  body: string;
  /** 「연결하러 가기」(계좌 추가)를 낼지. ★못 읽은 회에는 내지 않는다★ */
  showConnect: boolean;
  /** 「계좌 목록 보기」를 낼지 — 못 읽은 회에만. 그 화면이 사유와 다시 읽기를 준다. */
  showAccounts: boolean;
}

export function registerScheduledTargetView(input: {
  /** 이 자산군에 맞는 인스턴스 수. */
  matchCount: number;
  /** 목록을 실제로 읽었는가(`liveAccountsKnown`). */
  accountsKnown: boolean;
  /** 스토어가 적어 둔 실패 사유(`instancesError`). 받는 중인 회에는 없다. */
  reason?: string | null;
  /** 자산군 이름표(국내주식·해외주식·코인(원화마켓)). */
  assetLabel: string;
  /** 종목 — 「없다」 갈래 문장에만 쓴다. */
  itemLabel: string;
}): RegisterScheduledTargetView {
  if ((input.matchCount ?? 0) > 0) {
    return { kind: 'ready', title: '', body: '', showConnect: false, showAccounts: false };
  }

  // ★플래그보다 데이터가 우선★ 맞는 계좌가 하나라도 있으면 위에서 이미 `ready` 다.
  // 여기서 갈리는 것은 「없다」와 「모른다」뿐이다.
  if (!input.accountsKnown) {
    return {
      kind: 'unread',
      // 제목은 본문 머리말과 **같은 말** 한 벌이다(새 어휘 0줄).
      title: LIVE_ACCOUNTS_UNREAD_LEAD,
      body:
        `${liveAccountsUnreadLead(input.reason)} — ${input.assetLabel} 계좌가 있는지 없는지`
        + ' 알 수 없습니다. 목록을 읽은 뒤에 등록하세요 — 지금 계좌를 추가하면'
        + ' 이미 연결해 둔 계좌가 두 개가 될 수 있습니다.',
      showConnect: false,
      showAccounts: true,
    };
  }

  return {
    kind: 'missing',
    title: `${input.assetLabel} 인스턴스가 없습니다`,
    body:
      `${input.itemLabel} 는 ${input.assetLabel} 종목입니다. 예약 매매는 인스턴스의 `
      + '자산군으로 등록되므로, 먼저 해당 자산군의 증권사·거래소를 연결해야 합니다.',
    showConnect: true,
    showAccounts: false,
  };
}

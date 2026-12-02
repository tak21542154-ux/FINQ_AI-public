/**
 * 예약 전략의 「거래소(Venue)」 칸이 **이 계좌의 증권사로 실제로 통하는지**를
 * 화면이 말하게 하는 한 벌.
 *
 * ★왜 필요한가 — 소스로 쟀다(BACKLOG ㋐-2ᵃ¹ᵃᵛ³ᵃ¹ᵇ)★
 *   · `venue` 는 **체결 거래소 지정이 아니다.** `alpha-backend/app/adapters/` 전수
 *     grep 으로 `venue` **0건** — 주문 어댑터는 이 값을 받지도 않는다. 이 값이 하는
 *     일은 엔진의 **주문 접수 시간대**를 가르는 것 하나뿐이다
 *     (`_kr_offhours_note`, `engine/scheduled_strategy_engine.py:2044` →
 *      `app/core/venues.py`): krx 09:00~15:30 · nxt 08:00~20:00 · auto(SOR) 08:00~20:00.
 *   · 즉 `nxt` 든 `auto` 든 엔진은 **20:00 까지** 조건을 보고 주문을 낸다. 그 계좌의
 *     증권사가 넥스트레이드 회원이 아니면 15:30~20:00 사이의 주문은 거절된다.
 *   · 그리고 그 거절이 **3연속** 쌓이면 서킷브레이커가 전략을 **영구 정지**시킨다
 *     — 자동 재개가 없다(같은 함수의 docstring ㉡).
 *
 * ★모르는 것을 있다고 적지 않는다(§178)★ 회원 목록은 서버가 준
 * `GET /api/venues` 의 `nxt_member_brokers` 뿐이고, 백엔드가 그 표에 스스로
 * "2026-05 기준 — 정보용" 이라고 적어 두었다(`app/core/venues.py:170`). 그래서
 *   · 목록이 **아직 오는 중**이면(`null`) 한 글자도 안 그린다.
 *   · 목록 조회가 **실패로 끝났으면**(`membersFailed`) 「확인하지 못했습니다」 라고
 *     적는다 — 회원인지 아닌지는 단정하지 않는다. 종전에는 실패도 침묵이었고,
 *     재시도가 없어 그 침묵이 화면이 닫힐 때까지 이어졌다.
 *   · 목록에 없다고 「회원이 아니다」 라고 단정하지 않는다 — 「목록에 없다」 고만
 *     적고, 그래서 무엇이 일어날 수 있는지와 빠져나갈 길(KRX)을 함께 준다.
 * 막지도 않는다 — 목록이 낡아 회원인데 빠졌을 수 있고, 먼저 막으면 NXT 회원
 * 고객의 장전·장후 매매를 통째로 없앤다.
 */

import { nxtMemberListText } from './venuesState';

/** 서버 목록과 대조한 결과. `unknown` 은 목록을 못 받은 것이지 「비회원」이 아니다. */
export type NxtMemberVerdict = 'member' | 'unlisted' | 'unknown';

/**
 * 이 증권사 id 가 서버가 준 넥스트레이드 회원 목록에 있는가.
 *
 * @param brokerType 계좌의 `broker_type` (`GET /api/instances`)
 * @param members    `GET /api/venues` 의 `nxt_member_brokers`. 아직 못 받았으면 `null`.
 */
export function nxtMemberVerdict(
  brokerType: string | null | undefined,
  members: ReadonlyArray<string> | null | undefined,
): NxtMemberVerdict {
  if (!members) return 'unknown';
  const id = (brokerType ?? '').trim().toLowerCase();
  if (!id) return 'unknown';
  return members.some((m) => (m ?? '').trim().toLowerCase() === id) ? 'member' : 'unlisted';
}

export interface NxtVenueNote {
  /** `warn` 은 붉은 상자, `ok` 는 옅은 한 줄. */
  tone: 'ok' | 'warn';
  text: string;
}

/**
 * 지금 고른 거래소 칸 아래에 그릴 한 줄. 그릴 말이 없으면 `null`.
 *
 * ★`krx` 에는 아무 말도 안 한다★ 09:00~15:30 만 접수하므로 회원이든 아니든
 * 거절이 쌓이는 구간 자체가 없다. 경고할 것이 없는데 경고하면 다음번 진짜
 * 경고를 안 읽게 된다.
 *
 * ★`mock`(모의투자)에도 안 한다★ 실주문이 나가지 않으므로 거절도 정지도 없다.
 */
export function nxtVenueNote(args: {
  assetClass: string | null | undefined;
  venue: 'krx' | 'nxt' | 'auto';
  brokerType: string | null | undefined;
  members: ReadonlyArray<string> | null | undefined;
  /** 이름표 한 벌. 모르는 id 는 **그대로** 돌려주는 것이어야 한다(`brokerLabel`). */
  label: (id: string) => string;
  /**
   * 회원 목록 조회가 **실패로 끝났는가**(`api.getVenues()` 가 던졌다).
   *
   * ★`members: null` 이 두 가지를 겹쳐 쥐고 있었다★ 「아직 오는 중」과 「받기 실패」가
   * 같은 `null` 이라, 실패한 회에도 화면이 **아직 오는 중처럼** 한 글자도 안 그렸다.
   * 조회는 한 번만 하고 재시도가 없으므로(`useEffect` deps 가 `nxtMembers` 다)
   * 그 침묵은 **그 화면이 닫힐 때까지** 이어진다. 안 넘기면 종전과 똑같다.
   * PC `alpha-desktop/src/lib/nxtVenueNote.ts` 와 같은 판정이다.
   */
  membersFailed?: boolean;
}): NxtVenueNote | null {
  const { assetClass, venue, brokerType, members, label, membersFailed } = args;
  if (assetClass !== 'stock') return null;          // KRX·NXT 시간표는 국내주식에만 쓴다
  if (venue === 'krx') return null;                 // 넓히지 않는다 — 잴 것이 없다
  const id = (brokerType ?? '').trim().toLowerCase();
  if (!id || id === 'mock') return null;

  const verdict = nxtMemberVerdict(id, members);
  const name = label(id);
  if (verdict === 'unknown') {
    // ★모르면 «모른다» 고 말한다 — 「없다」 로 바꿔 적지 않는다(§178)★ 조회가
    //   실패로 끝난 회에만 적는다(오는 중이면 종전 그대로 한 글자도 안 그린다 —
    //   깜빡이지 않게). 회원인지 아닌지는 **한 글자도 단정하지 않고**, 지금 고른
    //   칸이 무슨 시간대로 주문을 내는지와 확실히 피하는 길(KRX)만 말한다.
    if (!membersFailed) return null;
    const pickedUnknown = venue === 'nxt' ? 'NXT' : '자동 (SOR)';
    return {
      tone: 'warn',
      text:
        `거래소 정보를 받지 못해 ${name} 가 넥스트레이드 회원인지 확인하지 못했습니다. ` +
        `지금 고른 「${pickedUnknown}」 는 20:00까지 주문을 내므로, 회원이 아니면 15:30 이후 주문이 거절될 수 있습니다. ` +
        `거절이 3회 연속 쌓이면 전략이 자동 정지되고 다시 켜지지 않습니다. ` +
        `그 구간에 주문을 내지 않으려면 「KRX」 를 고르세요.`,
    };
  }

  if (verdict === 'member') {
    // 고객이 NXT 를 **직접 골랐을 때만** 확인해 준다. 기본값(auto)에까지 붙이면
    // 아무 일도 없는 화면에 줄만 는다.
    if (venue !== 'nxt') return null;
    return { tone: 'ok', text: `${name} 는 넥스트레이드 회원 목록에 있습니다 — 08:00~20:00 접수.` };
  }

  const picked = venue === 'nxt' ? 'NXT' : '자동 (SOR)';
  // ★어디가 회원인지도 같이 적는다 (2026-09-23 · BACKLOG ᵈʳᵛ-o¹ᵈ)★ 종전에는
  //   「목록에 없습니다 … 증권사에 확인하세요」 로 끝나, 등록 폼에서 이 경고를 읽는
  //   고객은 **회원이 어디인지 모른 채** 판단해야 했다(「🏛 거래소 정보」 화면까지
  //   가야 알 수 있다). 목록은 폼이 이미 받아 둔 것 그대로다 — 지어내지 않는다.
  const memberList = nxtMemberListText(members, label);
  return {
    tone: 'warn',
    text:
      `${name} 는 서버가 준 넥스트레이드 회원 목록에 없습니다. ` +
      `지금 고른 「${picked}」 는 20:00까지 주문을 내므로, 15:30 이후 주문이 거절될 수 있습니다. ` +
      `거절이 3회 연속 쌓이면 전략이 자동 정지되고 다시 켜지지 않습니다. ` +
      `그 구간에 주문을 내지 않으려면 「KRX」 를 고르세요. ` +
      `(목록은 정보용이라 회원인데 빠져 있을 수 있습니다 — 증권사에 확인하세요.)` +
      (memberList ? ` ${memberList}` : ''),
  };
}

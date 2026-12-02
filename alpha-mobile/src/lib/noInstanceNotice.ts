/**
 * 「예약 매매를 걸 계좌가 **하나도 없는**」 고객에게 하는 말 (2026-09-16).
 *
 * ── 왜 생겼나(에뮬레이터 실측) ─────────────────────────────────────────────
 * 갓 가입한 계정으로 「예약 매매 등록」을 열었다. 맨 위 「인스턴스 *」 칸에는
 *
 *     인스턴스 탭에서 먼저 추가하세요.        ← 글자뿐, 누를 곳이 없다
 *
 * 만 있었다. 그래도 아래 폼은 전부 채울 수 있다 — 종목·거래소·진입 조건·진입가·
 * 사이즈·TP/SL·유효기간·법적 동의·서명까지. 그리고 「전략 등록」을 누르면
 *
 *     인스턴스 선택 — 먼저 인스턴스를 **선택**하세요.
 *
 * 고를 것이 **하나도 없는** 사람에게 「선택하세요」라고 한다.
 *
 * ★바로 옆 갈래는 이미 이 함정을 피하고 있었다★ `onSubmit` 은
 * 「계좌는 있는데 전부 죽어 있는」 경우를 따로 잡아 사유를 적는다 — 그 주석이
 * 이렇게 적혀 있다: 「"고르세요" 가 거짓이 되는 경우가 있다 … 그때 「고르세요」
 * 라고만 말하면 고객은 목록을 뒤지다 만다(§178)」.
 * **계좌가 0개인 갈래에는 그 배려가 없었다.** 목록을 뒤질 것조차 없는 쪽이다.
 *
 * ── 이 파일이 하는 일 ──────────────────────────────────────────────────────
 * 「없다」와 「안 골랐다」를 가르고, 없을 때는 **만들러 갈 곳**까지 준다.
 * 판정은 한 벌이라 칸 안의 빈 문구와 등록 버튼의 경고가 어긋나지 않는다.
 */

// ★못 읽은 회의 머리말은 새로 짓지 않는다★ 같은 원인(목록을 못 읽었다)을 이미
// 말하는 자리가 있다 — 조건검색 화면의 칩 아래 문장과 [예약 매매 등록] 창이 쓰는
// `liveAccountsUnreadLead` 한 벌이다. 같은 일을 다른 말로 하면 고객이 두 문제로 읽는다.
import { LIVE_ACCOUNTS_UNREAD_LEAD, liveAccountsUnreadLead } from './holdingsScanScope';

/** 계좌를 만들러 가는 곳. 「시스템」 탭의 「새 인스턴스」 카드가 이미 쓰는 길이다. */
export const INSTANCE_ADD_ROUTE = '/instance-add';

/** 칸 안에 적는 한 줄 — 누를 수 있다는 것이 드러나야 한다. */
export const NO_INSTANCE_INLINE_TEXT = '등록된 계좌가 없습니다 · 계좌 추가하기';

/** 등록을 눌렀을 때 뜨는 알림. */
export interface NoInstanceAlert {
  title: string;
  body: string;
  /** 알림에서 계좌 만들기로 보내는 버튼 이름. */
  confirmLabel: string;
}

/**
 * 계좌가 **하나도 없을 때** 할 말.
 *
 * ★「선택하세요」라고 하지 않는다★ 고를 것이 없다. 무엇이 없고 무엇을 하면
 * 되는지를 적는다.
 */
export function noInstanceAlert(): NoInstanceAlert {
  return {
    title: '등록된 계좌가 없습니다',
    body:
      '예약 매매는 주문을 낼 계좌가 있어야 걸 수 있습니다.\n\n' +
      '증권사·거래소 계좌를 먼저 등록해 주세요. 지금 채우신 조건은 사라지지 않습니다.',
    confirmLabel: '계좌 추가하기',
  };
}

/**
 * 계좌는 **있는데 전부 «붙을 수 없는 증권사»** 일 때 할 말.
 *
 * ★없는 탭을 가리키고 있었다 — 소스로 셌다(2026-09-23). 추측 0건.★
 *   종전 문장은 「… 인스턴스 탭에서 연동된 증권사로 계좌를 등록해 주세요」였다.
 *   **폰 탭줄에 「인스턴스」는 0곳이다** — `app/(tabs)/_layout.tsx` 가 그리는 다섯은
 *   홈·`SYSTEM_TAB_LABEL`·계좌·`INFO_TAB_LABEL`·시세뿐이고, `instances` 는
 *   `href: null` 로 **탭줄에서 빠져 있다**(`scheduled`·`sniper`·`crypto-home` 과 같다).
 *   즉 고객은 시킨 대로 탭줄을 훑어도 그 이름을 영영 못 찾는다.
 *
 * ★게다가 «누를 곳» 도 없었다★ 바로 옆 `none` 갈래는 이미 [계좌 추가하기] 로
 *   `INSTANCE_ADD_ROUTE` 에 보내는데, 이 갈래만 **글자뿐**이었다 — 이 파일 머리말이
 *   적어 둔 바로 그 함정(「글자뿐, 누를 곳이 없다」)이 형제 갈래에 남아 있었다.
 *
 * ★새 어휘를 짓지 않는다★ 보내는 곳도 버튼 이름도 위 `noInstanceAlert` 와 한 벌이다.
 */
export function allDeadInstanceAlert(): NoInstanceAlert {
  return {
    title: '등록할 수 있는 계좌가 없습니다',
    body:
      '계좌가 모두 아직 연동되지 않은 증권사로 만들어져 있습니다.\n\n' +
      '연동된 증권사로 계좌를 하나 더 등록해 주세요. 지금 채우신 조건은 사라지지 않습니다.',
    confirmLabel: '계좌 추가하기',
  };
}

/**
 * 계좌 목록을 **보러** 가는 곳(추가하러 가는 곳이 아니다).
 *
 * ★못 읽은 회에 [계좌 추가하기] 를 내면 안 된다★ 이미 걸어 둔 계좌를 한 번 더
 * 만들게 한다. 그 회에 보낼 곳은 목록 화면이다 — 거기가 사유와 다시 읽기를 준다.
 * 조건검색 화면의 [계좌 목록 보기] 가 이미 쓰는 길과 **같은 한 벌**이다(사본 0개).
 */
export const INSTANCE_LIST_ROUTE = '/(tabs)/instances';

/**
 * 목록을 **못 읽은** 회에 「인스턴스 *」 칸 안에 적는 한 줄.
 *
 * ★「없습니다」라고 하지 않는다★ 스토어는 조회가 실패하면 목록을 `[]` 로 비우므로
 * (`src/store/instances.tsx` 의 `rereadInstances` 가 그 규약을 적어 뒀다) 그 회의
 * 0개는 「없다」가 아니라 「모른다」다. 그리고 누르면 **다시 읽는다** — 종전 칸은
 * 계좌 추가로 보냈고, 그것이 계좌를 두 개로 만드는 길이었다.
 */
export const INSTANCES_UNREAD_INLINE_TEXT = `${LIVE_ACCOUNTS_UNREAD_LEAD} · 다시 읽기`;

/**
 * 계좌 목록을 **못 읽은** 회에 등록을 누르면 뜨는 알림.
 *
 * ★`noInstanceAlert` 와 갈라야 하는 이유★ 저쪽은 「계좌가 없다」는 **단정**이고
 * [계좌 추가하기] 로 보낸다. 목록을 못 읽은 회에 그 창이 뜨면 이미 계좌를 걸어 둔
 * 고객이 같은 계좌를 또 만든다(§178 — 거짓 단정 + 추가 유도가 한 창에 있다).
 * 같은 거짓을 조건검색 화면에서 고친 것이 `registerScheduledTargetView` 의 `unread`
 * 갈래이고, 이것이 그 쌍둥이다 — 머리말·사유 표기가 그것과 한 벌이다.
 */
export function instancesUnreadAlert(reason?: string | null): NoInstanceAlert {
  return {
    title: LIVE_ACCOUNTS_UNREAD_LEAD,
    body:
      `${liveAccountsUnreadLead(reason)} — 계좌가 있는지 없는지 알 수 없습니다.\n\n`
      + '목록을 읽은 뒤에 등록하세요. 지금 계좌를 추가하면 이미 연결해 둔 계좌가'
      + ' 두 개가 될 수 있습니다. 지금 채우신 조건은 사라지지 않습니다.',
    confirmLabel: '계좌 목록 보기',
  };
}

/**
 * 계좌 목록을 보고 **어느 갈래인지** 정한다.
 *
 * - `unread`    — 목록을 **못 읽었다.** 0개인지 아닌지 모른다(§178).
 * - `none`      — 계좌가 0개. 만들러 보내야 한다.
 * - `all-dead`  — 계좌는 있는데 주문이 나갈 수 있는 것이 0개(기존 갈래).
 * - `not-picked`— 고를 수 있는 것이 있는데 아직 안 골랐다(기존 갈래).
 * - `ok`        — 고른 것이 있다.
 *
 * ★`ok` 는 «골랐을 때» 만이다★ 목록이 있다고 통과시키지 않는다.
 *
 * ★`unread` 는 «0개일 때» 만 갈린다★ 계좌가 하나라도 손에 있으면 그것은 **읽은
 * 것**이라 「모른다」고 할 이유가 없다 — 플래그보다 데이터가 우선이다
 * (`registerScheduledTargetView` 가 같은 순서로 가른다).
 */
export type InstancePickState = 'unread' | 'none' | 'all-dead' | 'not-picked' | 'ok';

export function instancePickState(args: {
  /** 전체 계좌 수. */
  total: number;
  /** 그중 주문이 나갈 수 있는 계좌 수. */
  live: number;
  /** 지금 고른 것이 있나. */
  picked: boolean;
  /**
   * 목록을 실제로 읽었는가(`instancesError === null && !(loading && 목록이 비었음)`).
   * ★안 넘기면 «읽었다» 다★ 종전 부르는 자리들의 판정이 한 글자도 안 바뀐다.
   */
  accountsKnown?: boolean;
}): InstancePickState {
  const total = Number.isFinite(args.total) ? args.total : 0;
  const live = Number.isFinite(args.live) ? args.live : 0;
  if (args.picked) return 'ok';
  if (total <= 0) return args.accountsKnown === false ? 'unread' : 'none';
  if (live <= 0) return 'all-dead';
  return 'not-picked';
}

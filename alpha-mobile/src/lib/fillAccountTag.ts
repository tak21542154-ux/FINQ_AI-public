/**
 * fillAccountTag(폰) — 체결 알림이 «어느 계좌의 체결인가» 를 말하는 규칙 (순수).
 *
 * ★왜 있나 — 2026-09-07 실측(BACKLOG ⓐ-3ᵖ³⁷). 추측 0건, 소스로 셌다★
 * PC 는 직전 회차(`d48694729`)에서 고쳤는데 **폰이 그대로 남아 있었다**:
 *   · `src/ui/FillToast.tsx` 는 체결마다 계좌 «이름» 만 적었다(`instance_name`).
 *   · 게다가 폰은 `fireLocalNotification()` 으로 **로컬 알림까지** 띄운다 —
 *     앱을 안 보고 있을 때 고객이 읽는 것은 그 알림 제목 한 줄뿐인데,
 *     그 줄은 「매수 체결」이라고만 했다. 실계좌와 모의계좌를 둘 다 두고 이름을
 *     비슷하게 지은 고객에게 그것은 **돈이 실제로 나갔는지** 를 말해 주지 못한다.
 * 백엔드는 이미 `is_mock` 을 함께 준다(`/api/instances/fills/recent`) — 폰은
 * 프론트만 고치면 된다.
 *
 * ★두 벌 어휘를 만들지 않았다★ 「모의 / 실계좌」라는 말과 뱃지 색은 계좌 화면이
 * 이미 쓰는 것 그대로다(`app/(tabs)/account.tsx` 의 `holdingOrigin`·`originTag`).
 * 설명 문장은 PC 의 `alpha-desktop/src/lib/fillAccountTag.ts` 와 **같은 글자**다 —
 * 같은 체결을 PC 와 폰이 다르게 부르면 안 된다.
 *
 * ★그런데 «없음» 의 뜻은 화면마다 다르다★ 거래내역의 `TradeLog.is_mock` 은
 * `nullable=False` 라 항상 알려져 있어서 뱃지가 없으면 실계좌다. 체결은 다르다 —
 * 계좌를 못 찾았거나 구 백엔드면 `is_mock` 이 **없이** 온다. 그래서 이 화면에서는
 * 실계좌도 뱃지를 달고, **뱃지가 없다 = 모른다** 로 둔다. 모르는 것을 실계좌로
 * 읽히게 두면 §178 위반이다.
 */

/** 스토어(`useInstances`)의 계좌 한 줄 중 이 판정에 필요한 것만. */
export interface FillAccountRow {
  /** `InstanceDto.id` — 체결의 `instance_id` 와 같은 백엔드 id 다. */
  id?: number;
  /** `InstanceDto.is_mock`. 구 백엔드면 아예 없다. */
  is_mock?: boolean | null;
}

/**
 * 이 체결이 모의계좌의 것인가.
 *
 * 서버가 실어 준 값이 우선이다. 구 백엔드(값 없음)면 스토어의 계좌 목록에서
 * 같은 id 를 찾아 대신 가른다. 둘 다 없으면 **null(모른다)** — false 로
 * 떨어뜨리면 «실제로 돈이 나갔다» 는 말이 된다.
 */
export function resolveFillIsMock(
  serverIsMock: boolean | null | undefined,
  instanceId: number | null | undefined,
  rows: FillAccountRow[] | null | undefined,
): boolean | null {
  if (typeof serverIsMock === 'boolean') return serverIsMock;
  if (typeof instanceId !== 'number' || !rows) return null;
  const hit = rows.find((r) => r.id === instanceId);
  if (!hit || typeof hit.is_mock !== 'boolean') return null;
  return hit.is_mock;
}

export interface FillAccountTag {
  /** 뱃지 글자. null 이면 뱃지를 그리지 않는다(= 모른다). */
  label: '모의' | '실계좌' | null;
  /** 한 문장 설명(스크린리더·접근성 라벨). label 이 null 이면 null. */
  note: string | null;
  /** 실제로 돈이 나가는 계좌인가 — 색을 고르는 근거. */
  live: boolean;
}

/** PC(`alpha-desktop/src/lib/fillAccountTag.ts`)와 같은 문장을 쓴다. */
export const FILL_ACCOUNT_PAPER_NOTE = '모의투자 계좌의 체결입니다 — 실제 돈은 나가지 않았습니다.';
export const FILL_ACCOUNT_LIVE_NOTE = '실계좌의 체결입니다 — 실제 자금이 움직였습니다.';

/** 모의/실계좌 판정 → 뱃지. 모르면 아무 말도 하지 않는다. */
export function fillAccountTag(isMock: boolean | null | undefined): FillAccountTag {
  if (isMock === true) return { label: '모의', note: FILL_ACCOUNT_PAPER_NOTE, live: false };
  if (isMock === false) return { label: '실계좌', note: FILL_ACCOUNT_LIVE_NOTE, live: true };
  return { label: null, note: null, live: false };
}

/**
 * 로컬 알림 제목 — 앱을 안 보고 있을 때 고객이 읽는 **유일한** 줄이다.
 *
 * 화면 뱃지와 **같은 글자**를 앞에 붙인다(「실계좌 매수 체결」). 모르면 붙이지
 * 않는다 — 종전 그대로 「매수 체결」이다. 여기서 지어내면 알림은 되돌릴 수 없다.
 */
export function fillNotificationTitle(
  side: 'buy' | 'sell' | string,
  isMock: boolean | null | undefined,
): string {
  const dir = side === 'buy' ? '매수' : '매도';
  const { label } = fillAccountTag(isMock);
  return label ? `${label} ${dir} 체결` : `${dir} 체결`;
}

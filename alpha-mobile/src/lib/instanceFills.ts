/**
 * instanceFills(폰) — 계좌 「체결」 탭이 «예약매매가 낸 체결» 을 그 자리에서
 * 보여 주는 한 벌 (순수).
 *
 * ★왜 있나(2026-09-18 · 소스로 셌다 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³³ᶜ⁴)★
 * 계좌 「체결」 표가 읽는 장부는 두 곳뿐이다 — DB `Order`(EXECUTED/PARTIAL)와
 * **가동 중인 모의투자 인스턴스**의 `broker.orders` (`account.py` `/executed`).
 * `.orders` 를 가진 어댑터가 `mock_broker` 하나라서, 실증권사·거래소로 나간
 * 체결은 **구조적으로 한 줄도** 담기지 않는다(`executedScope` 주석에 소스 위치까지
 * 적혀 있다). 표는 그 사실을 꼬리에 정직하게 적어 두었지만 「그럼 어디서 보나」의
 * 답은 **「증권사·거래소 앱에서 확인해 주세요」** 한 줄뿐인 막다른 골목이었다.
 * PC 는 앞 회차(`10f4f9e72`)에서 이 골목을 닫았고 **폰만 남아 있었다.**
 *
 * ★백엔드 0줄이다★ 예약매매 체결을 주는 라우트는 이미 있고
 * (`GET /api/instances/fills/recent` · `instances.py:423`), 폰의 체결 토스트
 * (`src/ui/FillToast.tsx`)와 클라이언트 함수(`api.getRecentFills`)가 **이미 쓰고
 * 있다.** 같은 응답을 계좌 화면에서 한 번 더 읽을 뿐이다.
 *
 * ★PC 사본이 아니라 «폰의 범위» 다★ PC 의 같은 이름 파일은 **선택된 계좌 하나**의
 * 체결만 거른다(포트폴리오 패널이 계좌별 화면이기 때문). 폰 계좌 탭은 그렇지 않다 —
 * 잔고·체결·미체결 전부 **가동 중인 인스턴스 전체를 합산**한 화면이다
 * (`api.getHoldings()`·`getExecuted()` 에 인스턴스 파라미터가 0개). 여기서 한
 * 계좌로 거르면 **있는 줄을 숨기는** 쪽으로 틀린다. 그래서 거르지 않고, 대신 줄마다
 * 어느 계좌의 것인지를 적는다(계좌 이름 + 모의/실계좌 뱃지).
 *
 * ★무엇이 담기는지 한 글자도 넘겨 말하지 않는다(§178)★ 그 라우트가 읽는 것은
 * `ScheduledStrategy` 의 진입·청산 체결 컬럼과 코인 봇(`SniperBotTrade`) 사이클
 * **뿐**이다. 고객이 손으로 낸 주문(`/api/instances/{id}/order`)은 **거기에 없다.**
 *
 * ★코인 봇 청산은 이제 함께 담는다(2026-09-18 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³³ᶜ⁴)★ 그 체결은
 * `SniperBotTrade` 에 남아 있는데 이 칸이 그 표를 안 읽어, 봇만 켠 고객에게 이 칸은
 * 밤새 몇 번을 청산해도 늘 「0건」 이었다. 라우트에는 앞 회차(`91f3effa8`)가 이미
 * `include_bot` 을 두었고 PC 는 그때 갈라 냈다 — **폰만 남아 있었다.** 그래서 칸
 * 이름도 PC 와 같은 「전략·봇 체결」 로 다시 정한다. 그래도 「체결 전부」 라고는
 * 부르지 않는다 — 손으로 낸 주문이 여전히 빠져 있고, 고객이 없는 줄을 「안 나갔다」
 * 로 읽으면 그 오독이 곧 실자금 이중주문이다.
 *
 * ★창도 밝힌다★ 라우트의 `limit`(기본 50)이 걸린 뒤 잘린다 — 계좌 「체결」 표가
 * `executedCapNote` 로 이미 말하고 있는 그 한계와 같은 종류다.
 */
import { apiErrorText } from './apiErrorText';
import { isSameKstDay, kstDayTimeLabel, kstTimeLabel } from './kstLabel';
import type { RecentFill } from '../api/client';

/** 이 칸이 요청하는 `limit`. 라우트 기본값과 같은 수다. */
export const INSTANCE_FILLS_LIMIT = 50;

/**
 * 칸 제목 — 위 「체결」 표(다른 장부)와 제목에서 가른다. PC 와 같은 글자다.
 *
 * ★이름을 다시 정했다(2026-09-18 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³³ᶜ⁴)★ 이 칸은 이제 코인 봇
 * (WILD_SNIPER) 청산도 담는다. 「예약매매 체결」 이라고 둔 채 봇 줄을 넣으면 제목이
 * 곧 거짓말이 된다 — 그래서 **두 장부를 한 이름으로** 부른다(PC 와 같은 글자).
 */
export const INSTANCE_FILLS_TITLE = '전략·봇 체결';

/**
 * 꼬리말 — 이 칸에 **무엇이 없는지**를 먼저 말한다. 없는 줄을 「안 나갔다」로 읽는
 * 것을 막는 문장이라, 건수가 0건이든 아니든 늘 함께 선다.
 *
 * ★남은 구멍은 **손으로 낸 주문** 하나다★ `/api/instances/{id}/order` 는 `Order` 행도
 * `ScheduledStrategy` 행도 안 남겨 이 제품 안 어느 장부에도 없다(`ᶜᵖⁿ-b²`). 그
 * 사실을 계속 적어 둔다 — 없는 줄을 「안 나갔다」로 읽는 것을 막는 말이다.
 */
export const INSTANCE_FILLS_SCOPE_NOTE =
  '예약매매(전략)와 코인 봇이 낸 체결입니다 — 손으로 낸 주문은 이 칸에 없습니다. '
  + `최근 체결 ${INSTANCE_FILLS_LIMIT}건까지 봅니다.`;

/** 물어봐서 «한 건도 없었다» 는 회. 「체결이 없다」가 아니라 창을 함께 말한다. */
export const INSTANCE_FILLS_EMPTY =
  `최근 체결 ${INSTANCE_FILLS_LIMIT}건 안에 전략·봇 체결이 없습니다.`;

export type InstanceFillsState =
  /** 아직 안 물어봤다 — 0픽셀. */
  | { kind: 'idle' }
  | { kind: 'loading' }
  /** 물어봐서 받은 목록(0건 포함). */
  | { kind: 'list'; rows: RecentFill[] }
  /** 못 물어봤다 — 사유를 문장으로 쥔다. 「없다」와 절대 뭉치지 않는다(§178). */
  | { kind: 'unknown'; note: string };

/** 최신이 위로. `ts` 는 ISO8601 문자열이라 사전순 비교가 곧 시각순이다. */
function newestFirst(a: RecentFill, b: RecentFill): number {
  return (b.ts || '').localeCompare(a.ts || '');
}

/**
 * 응답 → 그릴 줄. **0건이어도 `list`** 다 — 물어본 회이기 때문이다.
 * 응답 자체가 없거나 모양이 아니면 `unknown`(못 물어봤다).
 *
 * ★계좌로 거르지 않는다★ 위 주석의 이유다 — 이 화면은 인스턴스 전체 합산이다.
 */
export function instanceFillsState(
  resp: { fills?: RecentFill[] | null } | null | undefined,
): InstanceFillsState {
  if (!resp || !Array.isArray(resp.fills)) {
    return { kind: 'unknown', note: instanceFillsReasonNote(null) };
  }
  const rows = resp.fills.filter((f) => !!f).slice().sort(newestFirst);
  return { kind: 'list', rows };
}

/** 못 물어본 회의 문장. 사유를 아는 만큼만 적는다. */
export function instanceFillsReasonNote(reason: string | null | undefined): string {
  const r = (reason || '').trim();
  const tail = r ? ` (${r})` : '';
  return `최근 체결을 불러오지 못했습니다 — 체결이 없다는 뜻이 아닙니다.${tail}`;
}

/**
 * **던져진 예외**(네트워크 끊김·5xx·타임아웃) → 고객이 읽을 한 문장.
 *
 * ★지어낸 문제가 아니다 · 소스로 셌다(2026-09-20 조각 ᵈʳᵛ-c)★ 계좌 화면은 이 칸의
 * 실패를 `catch` 에서 **손수** `` `error: ${rf.reason.message}` `` 로 지어 넘겼고
 * (`app/(tabs)/account.tsx`), `instanceFillsReasonNote` 는 받은 것을 **괄호에 그대로**
 * 넣는다. `src/api/client.ts:242` 가 던지는 말은 `API Error: <상태코드> — <본문>` 이라
 * 고객이 읽은 것은 「… (error: API Error: 500 — …)」 였고, 서버에 닿지도 못한 회는
 * 「(error: Network request failed)」 라는 **영어**였다.
 *
 * ★PC 가 먼저 닫은 자리다★ `alpha-desktop/src/lib/instanceFills.ts` 의 같은 이름
 * 함수(2026-09-19 조각 ᵝ¹ᵅ¹ᵃ)와 **합치는 방식까지 같은 한 벌**이다 — 사유가 있으면
 * 그 문장만, 없으면 사유 자리를 통째로 뺀다(§178). 형제 칸 「미체결」 이 폰에서 쓰는
 * 길과도 같다(`coinOpenOrders.openOrdersThrownNote`).
 */
export function instanceFillsThrownNote(err: unknown): string {
  const reason = apiErrorText(err, '').trim();
  return instanceFillsReasonNote(null) + (reason ? ` ${reason}` : '');
}

/** 줄의 매수/매도 — 위 표(계좌 「체결」)의 「구분」 칸과 **같은 글자**를 쓴다. */
export function instanceFillSideLabel(side: string | null | undefined): '매수' | '매도' {
  return (side || '').trim().toLowerCase() === 'sell' ? '매도' : '매수';
}

/**
 * 체결 시각 표기 — 오늘 것은 `HH:MM KST`, 다른 날은 `MM/DD HH:MM KST`.
 * (위 「체결」 표는 «당일» 장부지만 이 칸은 그렇지 않다 — 며칠 전 체결이 섞인다.)
 * 못 읽히는 값은 지어내지 않고 빈 문자열이다.
 *
 * ★KST 로 못 박는다(2026-09-25 · 소스로 셌다 · 추측 0건 · 조각 ᵈʳᵛ-h⁴ᵐ⁶¹)★
 * 종전에는 `new Date(ts).getHours()` 라 **기기 시간대**로 찍고 **시간대 표기는
 * 0글자**였다. 이 줄이 말하는 것은 「내 전략·봇이 **언제 체결됐는가**」이고, 그것은
 * 고객 폰의 사정이 아니라 **한국거래소·거래소에서 일어난 일**이다. 폰 시간대가
 * KST 가 아닌 고객(해외 체류·기기 설정)은 장이 열리지도 않은 시각에 국내주식이
 * 체결된 것으로 읽었고, 표기가 없으니 **어긋난 줄도 몰랐다** — 증권사 앱의 체결
 * 내역과 맞춰 볼 수도 없었다. 같은 앱의 예약매매 카드 점검 시각·고객센터 글 시각은
 * 이미 KST 라(`kstTimeLabel`·`kstStampLabel`) **한 앱 안에 두 시간대가 섞여** 있었다.
 *
 * ★새 어휘를 0줄 지었다★ 내는 글자는 이 앱이 이미 쓰는 두 꼴 그대로다 —
 * `kstTimeLabel`(`15:42 KST`) · `kstDayTimeLabel`(`09/11 15:42 KST`). 날짜를 가르는
 * 잣대도 같은 한 벌이다(`isSameKstDay`) — 시각만 KST 로 옮기고 「오늘인가」를 기기
 * 날짜로 재면 자정 언저리에 섞인 답이 나온다.
 * PC(`alpha-desktop/src/lib/instanceFills.ts`)도 같은 글자를 낸다.
 */
export function instanceFillTimeText(ts: string | null | undefined, now?: Date): string {
  const raw = (ts || '').trim();
  if (!raw) return '';
  const hm = kstTimeLabel(raw);
  if (!hm) return '';
  return isSameKstDay(raw, now || new Date()) ? hm : kstDayTimeLabel(raw);
}

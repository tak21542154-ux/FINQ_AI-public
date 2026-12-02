// 간편 모의투자에서 **마지막으로 연습한 자산군** 기억 (2026-09-10, 조각 ㋐-2ᵃ¹ᵃ‴¹ᵐ³ᵃ³ᵈ⁴)
//
// ★왜 필요한가 — 실측★ `app/paper-account.tsx:113` 은 `useState('kr_stock')` 이고
// 기억하는 자리가 어디에도 없었다(`alpha-mobile` 전체에 `paper_last_market` 0건).
// 간편 모의투자 계좌는 **자산군마다 따로** 저장되므로(`paper_trading_service.py`
// `_row(user_id, market)`), 코인만 연습하는 고객은 「모의투자 (간편)」을 열 때마다
// 손대지 않은 **국내주식** 계좌(시드 1천만·거래 0건·삼성전자)로 열렸고, 제 계좌를
// 보려면 매번 자산군 칸을 다시 눌러야 했다. 5자산군 전부가 같은 처지다.
//
// ★기기에만 적는다★ 서버에 「마지막 자산군」을 두는 자리는 없다. 이건 권한도
// 데이터도 아니고 **어느 칸을 먼저 펼칠지**일 뿐이라, 실패해도 종전 기본값
// (국내주식)으로 가면 그만이다 — 그래서 던지지 않는다(`myCommunityPosts.ts` 와 같은 꼴).
import AsyncStorage from '@react-native-async-storage/async-storage';
import { PAPER_MARKETS, type PaperMarket } from '../api/client';
import { asPaperMarket } from './paperPracticeTarget';

const KEY = 'paper_last_market';

/** 아무것도 기억하지 못했을 때 여는 칸. 종전 화면의 기본값 그대로다. */
export const DEFAULT_PAPER_MARKET: PaperMarket = 'kr_stock';

/**
 * 기억해 둔 자산군. **없거나 · 못 읽거나 · 지금은 없는 칸이면 `null`.**
 *
 * ★읽은 값을 검사 없이 쓰지 않는다★ 기기에 남은 글자는 예전 버전이 적은 것일 수
 * 있다. 칸이 사라진 뒤에도 그대로 쓰면 `PAPER_MARKETS[m]` 이 `undefined` 가 되어
 * 화면이 빈 글자를 그린다 — `asPaperMarket` 이 `hasOwnProperty` 로 가른다.
 */
export async function getLastPaperMarket(): Promise<PaperMarket | null> {
  try {
    return asPaperMarket(await AsyncStorage.getItem(KEY));
  } catch {
    return null;
  }
}

/** 고객이 고른 칸을 적는다. 실패해도 연습을 막지 않는다(다음에 기본값으로 열릴 뿐). */
export async function rememberLastPaperMarket(market: PaperMarket): Promise<void> {
  if (!Object.prototype.hasOwnProperty.call(PAPER_MARKETS, market)) return;
  try {
    await AsyncStorage.setItem(KEY, market);
  } catch {
    // 기기 저장 실패는 고객에게 알릴 것이 없다 — 이번 연습은 그대로 된다.
  }
}

/**
 * 화면이 **처음** 열 칸을 정한다(순수).
 *
 * ★부른 쪽이 정한 것이 기억을 이긴다★ `?market=` 은 「인스턴스」 카드가 「이
 * 자산군에서 연습하세요」라고 **방금 가리킨 것**이다(조각 ᵐ³ᵃ³ᵈ). 거기에
 * 지난번 기억을 덮어씌우면 누른 것과 다른 칸이 열려 「내가 누른 것이 저건가」가 된다.
 *
 * `restore` 가 `false` 면 화면은 기기 저장을 **읽지도 않는다** — 읽어 봐야
 * 쓸 데가 없고, 그 사이 고객이 칸을 바꾸면 되레 덮어쓸 위험만 는다.
 */
export function initialPaperMarket(param: unknown): {
  market: PaperMarket;
  restore: boolean;
} {
  const fromParam = asPaperMarket(param);
  return fromParam !== null
    ? { market: fromParam, restore: false }
    : { market: DEFAULT_PAPER_MARKET, restore: true };
}

/**
 * **되살린 칸을 지금 적용해야 하는가**(순수). 적용할 칸이거나, 그냥 두라는 `null`.
 *
 * 화면이 뜬 **뒤에** 기기 저장의 답이 온다(AsyncStorage 는 비동기다). 그 사이에
 * 벌어진 일 때문에 되살리면 안 되는 갈래가 셋이라, 화면마다 따로 적지 않고 한 벌로 둔다.
 *
 * ⑴ **기억이 없거나 못 읽었다**(`remembered === null`) — 종전 기본값 그대로 둔다.
 * ⑵ **고객이 이미 칸을 골랐다**(`picked`) — 방금 누른 칸이 저 혼자 되돌아가면 안 된다.
 * ⑶ **되살릴 칸이 지금 칸과 같다** — 「같은 값이니 무해하다」가 아니다. 부르는 쪽은
 *    칸을 바꾸면서 딸린 상태(입력한 수량 · 이미 받아 둔 성과)를 함께 되돌리는데,
 *    바뀐 것이 없는데 그 일이 일어나면 **고객이 방금 한 입력이 사라지고 화면이
 *    이유 없이 다시 로딩으로 돌아간다.**
 */
export function restoredPaperMarket(opts: {
  remembered: PaperMarket | null;
  current: PaperMarket;
  picked: boolean;
}): PaperMarket | null {
  const { remembered, current, picked } = opts;
  if (remembered === null || picked) return null;
  return remembered === current ? null : remembered;
}

/**
 * **되살린 칸으로 열렸을 때 그 이유를 말하는 한 줄**(순수). 할 말이 없으면 빈 문자열.
 *
 * ★왜 필요한가 (조각 ㋐-2ᵃ¹ᵃ‴¹ᵐ³ᵃ³ᵈ⁴ᵃ¹)★ 「모의투자 성과」는 종전에 **언제나**
 * 국내주식으로 열렸다 — 고객이 「내가 안 골랐는데 왜 이 칸인가」를 물을 일이
 * 없었다. 기억을 되살리기 시작한 지금은 코인 칸이 켜진 채로 열릴 수 있고,
 * 화면은 세그먼트가 그 칸에 켜져 있다는 것 말고 아무 말도 하지 않았다.
 * 켜진 칸만 보고서는 「이게 내 기본값인가 · 지난번에 뭘 눌렀나 · 고장인가」를
 * 가를 수 없다.
 *
 * ★고객이 칸을 «직접» 누른 뒤에는 사라져야 한다★ 그때부터는 스스로 고른 칸이라
 * 설명할 것이 없다 — 부르는 쪽이 `null` 을 넘긴다.
 */
export function restoredMarketNote(restored: PaperMarket | null): string {
  const label = restoredMarketLabel(restored);
  return label === null
    ? ''
    : `마지막으로 연습한 «${label}» 계좌를 열었습니다. 다른 자산군은 위에서 고르세요.`;
}

/**
 * 같은 일을 **«모의투자 (간편)» 연습 화면**에서 하는 한 줄**(순수)**.
 * 할 말이 없으면 빈 문자열 — 위와 같은 잣대다.
 *
 * ★왜 문장이 다른가 (조각 ㋐-2ᵃ¹ᵃ‴¹ᵐ³ᵃ³ᵈ⁴ᵃ¹ᵇ)★ 성과 화면은 **보는 숫자만** 바뀐다.
 * 연습 화면은 칸이 되살아나면 **주문창까지 함께 새로 잡힌다** — 수량은 `1` 로
 * 돌아가고(`setQty('1')`), 종목은 그 자산군의 것으로 바뀐다
 * (`useEffect([market, usesOwnPicker])` → `nextPaperCode`). 그 사실을 빼면 고객은
 * 「내가 적어 둔 수량·종목이 왜 사라졌나」를 따로 물게 된다.
 */
export function restoredPracticeMarketNote(restored: PaperMarket | null): string {
  const label = restoredMarketLabel(restored);
  return label === null
    ? ''
    : `마지막으로 연습한 «${label}» 계좌를 열었습니다. 종목·수량도 이 자산군의 것으로 새로 잡혔습니다. 다른 자산군은 위에서 고르세요.`;
}

/**
 * 되살린 칸의 **이름**. 말할 것이 없으면 `null`.
 *
 * 기기에 남은 글자가 지금은 없는 칸일 수 있다(`asPaperMarket` 이 이미 거르지만
 * 이 함수들은 그것을 거치지 않은 값으로도 불릴 수 있다). 이름을 모르면 말하지 않는다.
 * ★`in`·truthy 로 재면 안 된다★ `'toString'` 은 프로토타입에 있어 통과해 버리고,
 * 그러면 문장에 `undefined` 가 그대로 박힌다 — `asPaperMarket` 과 같은 잣대를 쓴다.
 */
function restoredMarketLabel(restored: PaperMarket | null): string | null {
  if (restored === null) return null;
  if (!Object.prototype.hasOwnProperty.call(PAPER_MARKETS, restored)) return null;
  return PAPER_MARKETS[restored].label;
}

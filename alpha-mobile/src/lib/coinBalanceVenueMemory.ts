// 폰 코인 홈이 **고른 거래소를 기억**한다 (2026-09-11, 조각 ᵃ⁴-①′ᵐ¹ᶜ³ᵇ²)
//
// ★왜 필요한가 — 실측★ 직전 조각(`beb5800bb`)이 「빗썸 잔고 보기」 칩을 세워,
// 업비트 없이 여럿을 연결한 고객도 마침내 제 잔고를 볼 수 있게 됐다. 그런데
// 그 선택은 `crypto-home.tsx` 의 `useState` 하나에만 산다 — 탭을 옮겼다 오거나
// 앱을 껐다 켜면 `null` 로 돌아가고, 화면은 다시 거래소를 **말하지 않고** 부른다.
// 서버는 그러면 (옳게) 고르지 않고 `upbit` 로 두므로(`_resolve_balance_exchange`),
// 빗썸·코인원만 쓰는 고객은 **코인 탭을 열 때마다** 「업비트 API 키가 연결되어
// 있지 않아…」를 먼저 보고 칩을 한 번 더 눌러야 한다. 잔고는 하루에도 몇 번씩
// 보는 화면이라 그 한 번이 매번이다.
//
// ★기기에만 적는다★ 서버에 「기본 거래소」 칸은 **없다**(2026-09-11 실측 —
// `ExchangeCredential` 에 그런 열이 0건, `/api/crypto/exchange-key` 도 받지 않는다).
// 이건 권한도 잔고도 아니고 **어느 계좌를 먼저 펼칠지**일 뿐이라, 실패해도 종전
// 동작(서버가 고름)으로 가면 그만이다 — 그래서 던지지 않는다
// (`lastPaperMarket.ts` 와 같은 꼴).
import AsyncStorage from '@react-native-async-storage/async-storage';
import { brokerLabel } from './brokerLabel';

const KEY = 'coin_balance_venue';

/**
 * 기기에 남은 글자를 **`?exchange=` 에 실어도 되는 코드**로 좁힌다(순수).
 * 아니면 `null` — 종전 동작(서버가 고름)으로 간다.
 *
 * ★읽은 값을 검사 없이 URL 에 싣지 않는다★ 여기 남은 글자는 예전 버전이 적었거나
 * 손상된 것일 수 있다. 거래소 코드의 생김새(`upbit`·`bithumb`·`coinone`)만 통과시킨다 —
 * 고정 표로 막지 않는 것은 서버가 거래소를 더할 때 **폰만 조용히 못 따라가는**
 * 일(조각 ㋐ 가 센 바로 그 자리)을 또 만들지 않기 위해서다. 최종 판정은 서버가 한다.
 */
export function asVenueCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const v = raw.trim().toLowerCase();
  return /^[a-z][a-z0-9_]{1,31}$/.test(v) ? v : null;
}

/** 기억해 둔 거래소. **없거나 · 못 읽거나 · 생김새가 아니면 `null`.** */
export async function getRememberedVenue(): Promise<string | null> {
  try {
    return asVenueCode(await AsyncStorage.getItem(KEY));
  } catch {
    return null;
  }
}

/** 고객이 누른 곳을 적는다. 실패해도 이번 조회를 막지 않는다(다음에 안 되살아날 뿐). */
export async function rememberVenue(venue: string): Promise<void> {
  const code = asVenueCode(venue);
  if (code === null) return;
  try {
    await AsyncStorage.setItem(KEY, code);
  } catch {
    // 기기 저장 실패는 고객에게 알릴 것이 없다 — 지금 보고 있는 잔고는 그대로다.
  }
}

/** 기억을 지운다. 끊긴 거래소를 계속 되살리지 않기 위해서다. */
export async function forgetVenue(): Promise<void> {
  try {
    await AsyncStorage.removeItem(KEY);
  } catch {
    // 지우지 못해도 아래 `staleRememberedVenue` 가 매번 다시 걸러 낸다.
  }
}

/**
 * **기억해 둔 곳이 지금은 연결돼 있지 않은가**(순수). 그렇다면 잊어야 한다.
 *
 * ★왜 필요한가 — 기억은 한 방향 문이 될 수 있다★ 빗썸을 골라 둔 고객이 나중에
 * 빗썸 키를 끊고 업비트만 남기면, 화면은 계속 `?exchange=bithumb` 을 실어 부르고
 * **매번 빈 상태로 열린다.** 칩으로 되돌아갈 수는 있지만(서버가 두 갈래 모두에
 * `linked_exchanges` 를 싣는다 — `crypto.py`), 그건 고객이 **매번** 고쳐 주는 것이다.
 * 끊긴 것이 확인되면 기억을 버리고 서버가 고르게 둔다.
 *
 * ★«안 잰 회차»에는 잊지 않는다★ 조회가 실패했거나(`load !== 'ok'`), 목록 자체가
 * 안 온 예전 서버 응답이면 「연결이 끊겼다」를 **알 수 없다**. 모르는 것을 근거로
 * 고객의 선택을 지우지 않는다(§178). 빈 배열도 마찬가지로 두지 않는다 — 그건
 * 「전부 끊겼다」일 수도, 이 서버가 아직 안 채우는 칸일 수도 있다.
 */
export function staleRememberedVenue(opts: {
  venue: string | null;
  load: string;
  linked: readonly string[] | null | undefined;
}): boolean {
  const { venue, load, linked } = opts;
  if (venue === null || load !== 'ok') return false;
  if (!Array.isArray(linked) || linked.length === 0) return false;
  return !linked.some((e) => asVenueCode(e) === venue);
}

/**
 * **되살린 곳으로 열렸을 때 그 이유를 말하는 한 줄**(순수). 할 말이 없으면 빈 문자열.
 *
 * ★왜 필요한가★ 종전 코인 홈은 **언제나** 서버가 고른 곳으로 열렸다 — 고객이
 * 「내가 안 골랐는데 왜 이 계좌인가」를 물을 일이 없었다. 기억을 되살리기 시작한
 * 지금은 업비트를 연결해 둔 고객이라도 **빗썸** 잔고로 열릴 수 있다. 잔고 제목이
 * 거래소 이름을 말하긴 하지만(`cryptoBalanceLabel`), 그것만 보고서는 「이게 기본값인가 ·
 * 지난번에 뭘 눌렀나 · 고장인가」를 가를 수 없다 — 숫자가 평소와 다르게 보이는
 * 화면에서 그 셋은 전혀 다른 일이다.
 *
 * ★서버가 «실제로 그곳에서 읽었을 때»만 말한다(§178)★ 응답의 `exchange` 와 어긋나면
 * 우리가 실은 값이 아니라 **서버가 정한 곳**을 보고 있는 것이므로 아무 말도 하지 않는다.
 * ★고객이 «직접» 칩을 누른 뒤에는 사라진다★ 그때부터는 스스로 고른 곳이라 설명할 것이 없다.
 *
 * ★«아래에서 고르세요» 는 칸이 실제로 설 때만 적는다(§178 · BACKLOG ᵈʳᵛ-o¹ᵇ⁸)★
 * 고를 칸(`venueChoices`)은 **눌러서 옮겨 갈 곳이 하나라도 있을 때만** 선다
 * (`balanceVenueChoices` — 그 파일이 스스로 「고를 것이 없는데 고르라고 하지 않는다」고
 * 적어 두었다). 그런데 이 한 줄은 그 수를 안 보고 **언제나** 「아래에서 고르세요」라고
 * 했다. 기억은 남았는데 고를 곳이 사라진 회 — ⑴ 두 곳을 연결해 칩으로 골라 둔 뒤 한
 * 곳의 키를 끊어 **연결이 하나만 남은** 고객(`staleRememberedVenue` 는 기억해 둔 그곳이
 * 아직 연결돼 있으므로 기억을 지우지 않는다) · ⑵ `linked_exchanges` 를 안 주는 예전
 * 서버 — 에는 **아래에 아무 칸도 없는데** 고객이 화면을 훑는다. 그 회에는 왜 이곳으로
 * 열렸는지만 말하고 길안내를 붙이지 않는다.
 *
 * @param otherVenueCount 지금 **아래에 설 칩의 수**(`balanceVenueChoices(...).length`).
 *   모르면 0 — 재 보지 않은 것을 「있다」고 가리키지 않는다.
 */
export function restoredVenueNote(
  restored: string | null,
  shownExchange?: string | null,
  otherVenueCount = 0,
): string {
  const code = asVenueCode(restored);
  if (code === null) return '';
  if (asVenueCode(shownExchange) !== code) return '';
  const head = `지난번에 고른 «${brokerLabel(code)}» 잔고를 열었습니다.`;
  return otherVenueCount > 0 ? `${head} 다른 거래소는 아래에서 고르세요.` : head;
}

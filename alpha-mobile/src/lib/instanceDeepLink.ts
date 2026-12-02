// 「자동 시작 실패」 푸시를 눌러 들어왔을 때 «어느 계좌» 를 짚어 줄지 — 규칙만 담는다.
//
// ★왜 필요한가(실측 2026-09-06)★ 서버는 이 푸시에 번호와 개수를 싣는다
// (`instance_start_push.py:77` = `{"type":"instance_auto_start_failed",
// "instance_id":"7","count":"3"}`). 그런데 `app/(tabs)/instances.tsx` 에는
// `useLocalSearchParams` 가 **0건**이었다 — 화면이 파라미터를 받는 입구 자체가
// 없었다. 그래서 알림을 눌러도 **목록까지만** 갔고, 계좌가 여러 개인 고객은
// 어느 카드가 못 떴는지 카드를 하나씩 열어 보며 찾아야 했다.
// 못 뜬 사유는 이미 그 카드에 붙어 있다(백엔드 `start_failure_notice()` →
// 인스턴스의 `stop_notice`). 짚어 주기만 하면 된다.
//
// expo-router 의 `useLocalSearchParams()` 는 값을 `string | string[] | undefined`
// 로 준다(같은 키가 두 번 오면 배열이다). 여기서 그 모든 꼴을 한 번에 다듬는다.

/** 양의 정수 파라미터만 돌려준다. 아니면 `null`. */
function positiveIntParam(raw: unknown): number | null {
  // 같은 키가 두 번 실렸으면 마지막 것이 이번 이동의 값이다.
  const one = Array.isArray(raw) ? raw[raw.length - 1] : raw;
  const text =
    typeof one === 'string' ? one.trim()
      : typeof one === 'number' && Number.isSafeInteger(one) ? String(one)
        : '';
  if (!/^[0-9]{1,15}$/.test(text)) return null;
  const n = Number(text);
  if (!Number.isSafeInteger(n) || n <= 0) return null;
  return n;
}

/**
 * 짚어 줄 인스턴스 번호. 다룰 수 없으면 `null` — **아무 카드도 짚지 않는다**.
 *
 * ★엉뚱한 카드를 짚지 않는다★ 숫자꼴이 아니면 버린다. 목록까지만 간 지금과 같아질
 * 뿐이고, 없는 번호를 억지로 짚으면 지금보다 나쁘다.
 */
export function instanceDeepLinkId(raw: unknown): number | null {
  return positiveIntParam(raw);
}

/**
 * 알림 시점에 «못 뜬 인스턴스가 모두 몇 개였는지». 모르면 `null`.
 *
 * 서버는 못 뜬 것만 세어 싣는다(`instance_start_push.auto_start_failure_message`).
 * 값이 없거나 숫자꼴이 아니면 개수를 지어내지 않는다(§178).
 */
export function instanceDeepLinkCount(raw: unknown): number | null {
  return positiveIntParam(raw);
}

/**
 * 목록 위에 붙일 한 줄. 할 말이 없으면 `null` — **아무 줄도 그리지 않는다**.
 *
 * @param id    알림이 실어 보낸 인스턴스 번호.
 * @param count 알림 시점에 못 뜬 인스턴스 총 개수(모르면 `null`).
 * @param found 그 번호가 지금 목록에 있는가.
 *
 * ★넓혀 말하지 않는다(§178)★
 * · 목록에 없어도 「삭제됐다」고 단정하지 않는다 — 아직 못 읽었거나 다른 계정일 수도
 *   있다. 고객이 지금 할 수 있는 일(목록에서 직접 보기)만 가리킨다.
 * · 짚어 준 카드 하나로 「이것만 실패했다」로 읽히지 않게, 알림이 개수를 실어 왔고
 *   그것이 둘 이상이면 나머지가 있다는 사실을 반드시 적는다.
 * · 개수는 **알림 시점**의 것이다 — 그 뒤에 다시 켜졌을 수 있으므로 지금 몇 개가
 *   멈춰 있다고 말하지 않는다.
 */
export function instanceDeepLinkNote(args: {
  id: number;
  count: number | null;
  found: boolean;
}): string | null {
  const { id, count, found } = args;
  const rest = count !== null && count >= 2
    ? `알림 시점에 자동으로 시작되지 못한 인스턴스는 모두 ${count}개였습니다 — 나머지도 목록에서 확인해 주세요.`
    : null;

  if (found) return rest; // 카드를 짚어 줬으니, 더 있을 때만 말한다.

  const head =
    `알림에서 연 인스턴스 #${id} 을(를) 목록에서 찾지 못했습니다 — 아래 목록에서 직접 확인해 주세요.`;
  return rest ? `${head}\n${rest}` : head;
}

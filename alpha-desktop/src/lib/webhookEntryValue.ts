/**
 * webhookEntryValue — 「웹훅 만들기」 진입 가격 칸의 ★고객이 읽는 사유★ 한 벌.
 *
 * ★왜 따로 세우나★ 이 사유는 `WebhookPanel` 의 `validate()` 안에 글자로 박혀 있었고
 * 「진입 가격(entry_value)을 입력하세요.」 라고 적었다 — `entry_value` 는 **백엔드
 * 전략 설정의 칸 이름**(`WebhookStrategyConfig.entry_value`)이고 PC 화면에 그렇게
 * 적힌 글자는 0건이다. 바로 위 라벨은 「진입 가격 *」 이라 고객이 맞출 글자가 없었다.
 *
 * ★형제 경로는 이미 한국어다★ 같은 칸을 받는 예약매매 쪽
 * (`scheduledEntry.scheduledEntryValueError`)은 「진입 가격 입력」 으로 영문이 0건이다.
 * 웹훅 경로만 뒤에 남아 있었다.
 *
 * ★새 낱말 0개★ 「진입 가격」은 그 칸의 라벨(`WebhookPanel.tsx:411`) 그대로이고
 * 「…을 입력하세요.」는 같은 `validate()` 의 형제 두 줄(웹훅 이름·종목 코드)이
 * 이미 쓰는 꼴이다.
 */

/** 값을 받아야 하는 진입 조건인가. 웹훅은 `market`(시장가)만 값을 쓰지 않는다. */
export function webhookEntryNeedsValue(entryType: string): boolean {
  return entryType !== 'market'
}

/**
 * 진입 가격 칸 대조 — 문제가 있으면 **고객에게 띄울 한국어 한 줄**, 없으면 null.
 *
 * 판정은 종전과 한 글자도 다르지 않다(`!(Number(raw) > 0)`) — 빈 칸·숫자 아닌 글자·
 * 0 이하를 모두 막는다. 바뀐 것은 ★무엇이라고 말하는가★ 뿐이다.
 */
export function webhookEntryValueError(entryType: string, raw: string): string | null {
  if (!webhookEntryNeedsValue(entryType)) return null
  if (Number(raw) > 0) return null
  return '진입 가격을 입력하세요.'
}

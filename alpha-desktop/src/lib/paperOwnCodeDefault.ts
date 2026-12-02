/**
 * paperOwnCodeDefault — 모의투자 패널(4자산군: 코인·해외주식·글로벌 현물/선물)이
 * 종목 목록을 처음 받았을 때 고를 기본 종목.
 *
 * ★실측(2026-11-02) — 메인 화면이 KRW-BTC 를 보고 있는데 모의투자 패널은 "지오드넷
 * (KRW-GEOD)" 으로 열렸다★ `PaperTradingPanel.tsx` 는 종전엔 서버가 준 목록의
 * **첫 종목**(`items[0]`)을 무조건 기본값으로 꽂았다 — 그 목록의 정렬 순서가
 * 고객이 보던 종목과 무관해서, 코인 탭에 들어올 때마다(자산군을 바꿨다 돌아오는
 * 포함 — `[market]` 의존 효과가 매번 다시 돈다) 메인 화면과 다른 엉뚱한 종목으로
 * 열렸다. 고객이 "또 나온다"고 느낀 것이 이것이다.
 *
 * ★메인에서 이미 고른 종목을 **그 목록 안에 실제로 있을 때만** 쓴다★ 메인이
 * 국내주식을 보던 중이었거나 다른 자산군의 코드라서 이 목록에 없으면, 그 코드를
 * 밀어 넣는 것은 "있지도 않은 종목이 골라졌다"는 거짓이 된다(§178) — 그때는
 * 종전처럼 목록 첫 종목으로 물러난다.
 */
export function paperOwnCodeDefault(
  items: readonly { code: string }[],
  globalCode: string | null | undefined,
): string {
  if (globalCode && items.some((it) => it.code === globalCode)) return globalCode
  return items[0]?.code || ''
}

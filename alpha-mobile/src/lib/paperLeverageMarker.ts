/**
 * paperLeverageMarker — 모의투자 ⟪자산군을 고르는 그 자리⟫ 에 «레버리지 계좌» 를 적는다
 * (2026-10-16 · BACKLOG 조각 `ᵈʳᵛ-ᵖᵃᵖʳˡᵛʳᵉᵈ`)
 *
 * ★고객이 겪던 것 — 소스로 셌다(§178 · 추측 0건)★
 * 폰 「모의투자」 주문 화면의 자산군 전환 단추 다섯 가운데 ⟪글로벌 선물⟫ 하나만
 * 레버리지 계좌다(`api/client.ts` `PAPER_MARKETS.futures.leveraged = true` — 그 칸의
 * 주석이 「증거금·청산가를 함께 보여줘야 한다」 고 적어 두었다). 그런데 그 단추는
 * ★그 사실을 0글자★ 로 두었다(`app/paper-account.tsx` 세그먼트는 `label` 만 그렸다).
 *
 *  ⑴ ★PC 는 같은 자리에 적고 있었다★ `alpha-desktop/src/components/trading/
 *    PaperTradingPanel.tsx:514` 가 같은 세그먼트에서 `PAPER_MARKETS[m].leveraged &&
 *    <span>레버리지</span>` 를 그린다 — ★폰만 0글자★ 였다.
 *  ⑵ ★폰에서 그 말을 하는 다른 자리는 ⟪접혀 있다⟫★ `src/ui/PaperMarketCompare.tsx:109`
 *    가 배지를 그리지만 그 패널은 `useState(false)` 로 ★기본이 접힘★ 이고
 *    (`:38` — 「펼칠 때만 조회한다」), `src/ui/PaperGoLivePanel.tsx:170` 도 같은 꼴이다
 *    ⇒ 화면을 켠 그대로의 고객에게는 ★레버리지라는 글자가 한 자도 없다★.
 *  ⑶ ★막아 주는 경고는 ⟪매도⟫ 갈래뿐이다★ `app/paper-account.tsx:851` 의 숏 경고는
 *    `meta.leveraged && side === 'sell' && heldQty === 0` 이라, ⟪매수⟫ 로 레버리지
 *    롱을 여는 고객은 주문을 넣기 전까지 아무 말도 못 듣는다(청산가 카드 `:896` 는
 *    ★포지션이 생긴 뒤★ 에 선다).
 *
 * ★새 글자를 짓지 않는다★ 적는 말은 PC 가 그 자리에 쓰는 「레버리지」 ★그대로★ 다
 * (시험이 PC 소스를 읽어 같은 글자인지 센다 — 사본이 아니라 못질이다).
 *
 * ★모르면 한 글자도 안 적는다(§178)★ 표에 없는 값·빈 값·`null` 은 전부 `null` 이다.
 * 「기타」·「아마도 레버리지」 같은 말로 뭉개면 고객이 무엇을 보는지 알 수 없게 된다.
 */
import { PAPER_MARKETS } from '../api/client';

/** PC 가 그 자리에 쓰는 글자 그대로. 새 어휘 0개. */
export const PAPER_LEVERAGE_MARKER = '레버리지';

/**
 * 이 모의투자 자산군이 레버리지 계좌인가 — 적을 글자, 아니면 `null`.
 *
 * ★판정을 화면에 두지 않는다★ `leveraged` 를 읽는 `if` 가 화면에 흩어지면
 * 한쪽만 고쳐져 두 자리가 다른 말을 한다(이 화면이 종전부터 지키는 규율).
 */
export function paperLeverageMarker(
  market: string | null | undefined,
): string | null {
  const id = (market ?? '').trim();
  if (!id) return null;
  const table = PAPER_MARKETS as Record<string, { leveraged?: boolean } | undefined>;
  const meta = table[id];
  if (!meta) return null;               // 표에 없다 — 지어내지 않는다
  return meta.leveraged === true ? PAPER_LEVERAGE_MARKER : null;
}

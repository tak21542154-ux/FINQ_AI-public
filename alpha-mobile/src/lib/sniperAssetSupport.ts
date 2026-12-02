/**
 * sniperAssetSupport — 「WILD_SNIPER 를 쓸 수 있는 자산군은 어디까지인가」 한 곳(폰, 순수)
 *
 * ★왜 생겼나(2026-09-07 조각 39 가 «집기 전에 재라»고 남긴 자리 ⓒ) — 추측 0건, 소스로 셌다★
 * 같은 질문에 세 곳이 **서로 다른 답**을 하고 있었다:
 *   · 백엔드 `app/api/routes/sniper.py:80` `_check_ownership`
 *                                   → `crypto | futures | spot` **셋 다 받는다.**
 *     (config·start·stop·status·trades **전 라우트**가 이 함수 하나를 지난다.)
 *   · PC   `alpha-desktop/src/components/trading/WildSniperPanel.tsx:40`
 *                                   → `crypto | futures | spot` — 백엔드와 같다.
 *   · 폰   `app/(tabs)/sniper.tsx:77`  → `crypto | futures` — **`spot` 만 빠져 있었다.**
 * 폰은 `spot` 계좌를 **만들게 해 준다** — `BROKERS`(`src/api/client.ts:1960`)에
 * 바이낸스 현물 · 바이비트 현물 · Coinbase · Kraken · KuCoin 다섯이 `assetClass: 'spot'`
 * 으로 있다. 그렇게 만든 계좌를 활성으로 두고 「SNIPER 시그널」을 열면 화면은
 * 「코인 인스턴스 전용 — Binance · Upbit · Bithumb 등에서만 작동합니다」라고 했다.
 * ★그 말은 사실이 아니다★ 서버는 그 계좌의 봇을 받고, 같은 계좌를 PC 로 열면 그대로
 * 켜진다. 즉 되는 기능을 폰만 막고, 막은 이유까지 틀리게 적고 있었다.
 *
 * ★규칙을 한 벌로 둔다★ 폰에서 이 질문을 하는 자리가 둘이다 —
 * 「SNIPER 시그널」 화면과, 계좌 목록이 «어느 계좌의 봇 상태를 물을까» 를 고르는 곳
 * (`app/(tabs)/instances.tsx` `botTargets`, 조각 39). 둘이 갈리면 계좌 목록은
 * 봇 얘기를 적어 놓고 정작 그 화면은 안 열리는 일이 생긴다.
 *
 * ★모르는 값은 지어내지 않는다(§178)★ 자산군을 못 읽었으면 「안 됩니다」가 아니라
 * 그냥 못 읽었다고만 적는다. 이름을 모르는 자산군은 `assetClassLabel` 규칙대로
 * 내부 코드를 그대로 보여 준다 — 없는 이름을 만들지 않는다.
 */
import { assetClassLabelOrNull } from './assetClassLabel'

/** 백엔드 `_check_ownership`(`routes/sniper.py:80`)이 받는 자산군 — 그대로 옮긴 것. */
export const SNIPER_ASSET_CLASSES = ['crypto', 'spot', 'futures'] as const

/** 이 자산군의 계좌에서 WILD_SNIPER 를 쓸 수 있는가. 모르면 `false`. */
export function isSniperAsset(ac: string | null | undefined): boolean {
  const id = (ac ?? '').trim().toLowerCase()
  if (!id) return false
  return (SNIPER_ASSET_CLASSES as readonly string[]).includes(id)
}

export interface SniperUnsupportedNotice {
  title: string
  description: string
}

/**
 * 쓸 수 없는 계좌를 열었을 때 화면에 적을 말.
 * 쓸 수 있는 계좌면 `null` — 부르는 쪽이 이 값으로 갈래를 가른다.
 */
export function sniperUnsupportedNotice(
  ac: string | null | undefined,
): SniperUnsupportedNotice | null {
  if (isSniperAsset(ac)) return null

  const supported = SNIPER_ASSET_CLASSES
    .map((c) => assetClassLabelOrNull(c))
    .filter((n): n is string => !!n)
    .join(' · ')

  const id = (ac ?? '').trim()
  if (!id) {
    // ★못 읽은 것과 안 되는 것을 가른다★ 자산군을 모르는 채로 「이 계좌는 안 됩니다」
    //   라고 하면, 잠깐 못 읽은 것뿐인데 고객은 계좌를 잘못 만들었다고 믿는다.
    return {
      title: '계좌 종류를 확인하지 못했습니다',
      description: `이 계좌가 어떤 자산군인지 아직 읽지 못했습니다. 당겨서 다시 시도해주세요. SNIPER 는 ${supported} 계좌에서 사용할 수 있습니다.`,
    }
  }

  const name = assetClassLabelOrNull(id) ?? id
  return {
    title: '코인 계좌 전용',
    description: `이 계좌는 «${name}» 입니다. SNIPER 는 ${supported} 계좌에서만 작동합니다.`,
  }
}

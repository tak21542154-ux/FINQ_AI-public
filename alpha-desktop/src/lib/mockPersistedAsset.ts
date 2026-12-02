/**
 * mockPersistedAsset — **멎어 있는 모의투자 계좌**의 평가금액을 서버 응답에서 읽는 한 벌.
 *
 * ★왜 있나(2026-09-18 · BACKLOG `ᶜᵖⁿ-b⁶ᵃ⁴ˣ²ᵃ¹ᵃ′¹` · 소스로 셌다)★
 * 백엔드 동기화 루프(`instance_sync_engine.run_instance_sync_loop`)는
 * `status.in_(["running","paused"])` 인 인스턴스만 돈다. 그래서 **[정지] 한 모의투자
 * 계좌는 스냅샷이 영영 오지 않고**, 화면은 그 줄을 「평가금액은 계좌 동기화가 끝나면
 * 표시됩니다 — 아직 받지 못했습니다」(`ASSET_UNSYNCED_NOTE`)로만 적었다. 연습으로
 * 며칠 굴린 계좌를 껐다 켜면 자기가 얼마를 만들었는지 **앱 안에서 볼 길이 0곳**이었다.
 *
 * ★그런데 값은 이미 와 있었다★ 백엔드 `_to_response`(`api/routes/instances.py`)는
 * `config` 를 **통째로** 실어 보내고, 모의 주문이 나갈 때마다 서버가 그 안에
 * `mock_state = {account, orders, snapshots}` 를 영속화한다(`instances.py` — v10.8).
 * `snapshots[i]` 는 `{ts, total_asset, balance, stock_value, pnl, realized_pnl, partial}`
 * 로, **그때 실시세로 실제 평가한 값**이다(`adapters/mock_broker._record_snapshot`).
 * 즉 새 라우트도 새 계약도 필요 없다 — 오던 것을 안 읽고 있었을 뿐이다.
 *
 * ★지금 값이라고 말하지 않는다(§178)★ 이건 «마지막으로 잰» 값이다. 그래서 금액과
 * 함께 **그 봉의 시각(`asOf`)을 반드시 같이** 돌려준다. 시각을 못 읽으면 금액도 버린다 —
 * 언제 잰 값인지 모르는 숫자를 평가금액 칸에 세우면, 한 달 전 연습 결과가 오늘 잔고로
 * 읽힌다. 부르는 쪽은 이 `asOf` 로 「지금 값이 아님」 한 줄을 세운다.
 *
 * ★원화로 정산하는 모의 계좌만 읽는다★ 같은 원화 숫자를 달러 칸에 넣으면 합계가
 * 조용히 틀어진다 — 합계는 `sumByCurrency` → `scheduledCurrency(assetClass)` 로 통화가
 * 갈린다. 읽어도 되는 자산군은 **서버가 재서 실어 보내는 것**과 **그 값의 통화** 둘 다
 * 확인된 자리뿐이고, 2026-09-18 에 백엔드 소스로 세어 보니 그것은 둘이다:
 *   · `stock`  — `MockBroker`(+`KiwoomBridgeBroker._mock`) · `kr_stock` 원화마켓
 *   · `crypto` — `PaperCryptoBroker`(`MockBroker` 하위) · `crypto` **원화마켓**
 *                (`paper_trading_service.MARKETS['crypto']` 에 `currency` 키가 없어
 *                 `DEFAULT_CURRENCY='KRW'` · 시드도 1천만원)
 * `us_stock`·`spot`·`futures` 는 **읽을 것이 애초에 없다** — 그 자산군의 어댑터
 * (`KisOverseasBroker`·`AlpacaBroker`·`SpotCCXTAdapter`·`CCXTAdapter`)에는
 * `dump_state` 가 없어(`app/` 전수 grep — 정의는 위 둘뿐) 서버의 영속화 갈래
 * (`instances.py` — `hasattr(broker,'dump_state')`)를 아예 지나지 않는다. 즉 그 셋은
 * 「통화가 달라 안 읽는」 것이자 「올 값이 없는」 자리다. 자산군을 모르는 행도 같다 —
 * 모르는 것을 원화로 단정하지 않는다.
 */

import { kstStampLabel } from './scheduledFailAt'

/** `config['mock_state']['snapshots'][i]` 한 줄 중 이 파일이 쓰는 칸만. */
type MockSnapshotLike = {
  ts?: unknown
  total_asset?: unknown
  partial?: unknown
}

/** 서버가 준 계좌 행 중 이 판정에 필요한 칸만. */
export interface MockAssetRowLike {
  is_mock?: boolean | null
  asset_class?: string | null
  config?: Record<string, unknown> | null
}

export interface MockPersistedAsset {
  /** 그때 실시세로 평가한 총 평가금액(원). */
  totalAsset: number
  /** 그 평가를 한 시각 — 서버가 적은 ISO 문자열 그대로. */
  asOf: string
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v)
}

/**
 * 이 값을 읽어도 되는 자산군 — **원화로 정산하는 모의 계좌** 둘뿐이다(머리말 근거).
 * 여기에 자산군을 더하려면 ⑴ 서버가 그 자산군에 `mock_state` 를 정말 쓰는지와
 * ⑵ 그 `total_asset` 의 통화가 `scheduledCurrency` 와 같은지를 **둘 다** 세어야 한다.
 */
const KRW_PAPER_ASSET_CLASSES = ['stock', 'crypto']

/**
 * 멎은 모의 계좌가 **마지막으로 잰** 평가금액. 읽을 근거가 없으면 `null`.
 *
 * 뒤에서부터 훑어 **금액과 시각이 둘 다 있는** 첫 봉을 쓴다 — 마지막 봉만 보면
 * 서버가 한 칸이라도 흘린 회에 값이 통째로 사라진다(있는 것을 없다고 말하는 것).
 *
 * ★반쪽 평가는 건너뛴다(§178)★ `partial === true` 인 봉은 그때 시세를 못 받은 보유
 * 종목이 **금액에서 빠진** 것이다(`mock_broker.get_account_summary` → `valuation`).
 * 그 숫자를 평가금액 칸에 세우면 고객은 자기 연습 계좌가 줄어든 줄로 읽는다. 온전한
 * 봉이 하나도 없으면 값을 내지 않고 종전대로 「아직 받지 못했습니다」로 둔다.
 */
export function mockPersistedAsset(row: MockAssetRowLike): MockPersistedAsset | null {
  if (row.is_mock !== true) return null
  // 자산군을 안 실어 준 옛 행은 원화로 읽지 않는다 — 모르는 것을 원화로 단정하면
  // 달러 계좌가 조용히 섞인다. 원화로 정산하는 것을 «아는» 자산군만 읽는다.
  if (!KRW_PAPER_ASSET_CLASSES.includes(row.asset_class ?? '')) return null

  const state = (row.config ?? {})['mock_state']
  if (!state || typeof state !== 'object') return null
  const snaps = (state as Record<string, unknown>)['snapshots']
  if (!Array.isArray(snaps)) return null

  for (let i = snaps.length - 1; i >= 0; i -= 1) {
    const s = snaps[i] as MockSnapshotLike | null
    if (!s || typeof s !== 'object') continue
    const asOf = s.ts
    if (typeof asOf !== 'string' || asOf.trim() === '') continue
    if (!isFiniteNumber(s.total_asset)) continue
    if (s.partial === true) continue
    return { totalAsset: s.total_asset, asOf }
  }
  return null
}

/**
 * `asOf`(ISO) 를 화면에 적을 `26/09/17 15:30 KST` 꼴로. 못 읽으면 원문 그대로.
 *
 * ★무엇이 틀렸었나(2026-09-25 · 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹` · 소스로 셌다 · 추측 0건)★ 이 글자는
 * `new Date(asOf).getMonth()/getDate()/getHours()` 라 **기기 시간대**로 찍히고, 게다가
 * **어느 시간대인지 한 글자도 안 적혀 있었다.** 그런데 이 봉을 찍는 자리는
 * `adapters/mock_broker._record_snapshot` 의 `datetime.now(timezone.utc)` 라 **UTC** 고,
 * 그 시각이 뜻하는 것은 「내 연습 계좌가 **언제 마지막으로 재졌는가**」 — 고객 기기의
 * 사정이 아니라 **한국거래소·거래소 시간표 위에서 일어난 일**이다(마지막 모의 주문이
 * 체결된 그 순간이다). 그래서 기기 시간대가 KST 가 아닌 고객(해외 체류·기기 설정)은
 * ⑴ 장이 열리지도 않은 시각에 마지막으로 쟀다고 읽고 ⑵ 표기가 없으니 어긋난 줄도 몰라
 * ⑶ 같은 화면의 다른 시각들과 맞춰 볼 수도 없었다.
 *
 * ★한 화면에 두 시간대가 섞여 있었다★ 이 줄이 서는 자리는 통합 대시보드 계좌 행
 * (`UnifiedDashboard:581`) 하나인데, 같은 화면의 상태바 시계(`kstClockLabel`)·예약매매
 * 카드 점검 시각(`kstTimeLabel`)·「전략·봇 체결」 줄(`instanceFillTimeText`)은 **이미 KST**
 * 다. 폰도 같은 자리가 하나(`app/(tabs)/instances.tsx:799`)이고 그 카드의 예약매매·
 * 고객센터 시각은 이미 KST 다 — 같은 회차가 닫은 `instanceFillTimeText` 와 **같은 부류**다.
 *
 * ★새 산술 0줄★ 글자 꼴·시간대 계산은 `scheduledFailAt.kstStampLabel` **한 벌**을
 * 그대로 부른다(폰은 `kstLabel.kstStampLabel` — 두 앱이 같은 글자를 낸다).
 * 해(年)가 붙는 쪽을 쓰는 이유: 멎은 모의 계좌는 **몇 달·해를 넘겨** 그대로 있을 수 있어
 * 「그날 안의 일」이 아니다 — 이 줄 자체가 「지금 값이 아니다」를 말하는 줄이다.
 * 그 함수는 offset 이 안 붙은 문자열도 UTC 로 읽는다(`parseFailAt`).
 *
 * ★못 읽는 값은 종전대로 원문 그대로다(§178)★ 서버가 뭐라고 했는지를 지어내 덮지 않는다.
 */
export function mockAssetAsOfText(asOf: string): string {
  return kstStampLabel(asOf) || asOf
}

/**
 * 그 숫자가 **지금 값이 아니라는** 한 줄.
 *
 * ★기다려서 풀리는 갈래가 아니다★ 서버 동기화는 멎은 계좌를 아예 안 돈다. 그래서
 * `ASSET_UNSYNCED_NOTE`(「동기화가 끝나면 표시됩니다」)와 같은 말을 하면 안 된다 —
 * 고객이 할 수 있는 일은 **[시작]** 이다.
 */
export function mockPersistedAssetNote(asOf: string): string {
  return (
    `모의투자 계좌가 ${mockAssetAsOfText(asOf)}에 마지막으로 잰 평가금액입니다 ` +
    '— 지금 값이 아닙니다. [시작] 하면 지금 값으로 갱신됩니다.'
  )
}

/**
 * 스냅샷이 도착한 뒤에도 «마지막으로 잰» 꼬리말을 남겨 둘 것인가
 * (2026-09-25, 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹`).
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다(추측 0건)★ 이 값을 세우는 자리는
 * `mergeInstanceRows` **하나**이고, 그것을 부르는 곳은 부팅 하이드레이트와
 * `reloadInstances` 뿐이다(`git grep mergeInstanceRows` — 맞는 자리 2곳).
 * 그런데 멎어 있던 모의 계좌를 고객이 [시작] 하면 백엔드 동기화 엔진이
 * `running` 이 된 그 계좌를 돌기 시작하고(`instance_sync_engine.py` —
 * `status IN ('running','paused')`), 1~3초 뒤 스냅샷이 `hooks/useBackendWS.ts`
 * 로 들어와 **평가금액을 지금 값으로 갈아 준다.** 그 자리는 `totalAsset` 과
 * `assetSynced` 만 갈고 `mockAssetAsOf` 는 **안 거뒀다.**
 *
 * ★그래서 고객이 읽던 것★ 통합 대시보드의 그 행은 `mockAssetAsOf` 가 있으면
 * 다른 사유보다 **먼저** 이 꼬리말을 세운다(`UnifiedDashboard.tsx` 의
 * `staleLinkNoteOf` — 첫 줄이다). 즉 방금 [시작] 을 눌러 **지금 값이 들어온**
 * 계좌 옆에 「… 9월 17일 15:30 에 마지막으로 잰 평가금액입니다 — 지금 값이
 * 아닙니다. **[시작] 하면 지금 값으로 갱신됩니다.**」가 그대로 남았다. 방금
 * 시작한 고객에게 시작하라고 말하는 줄이고, 지금 값을 옛 값이라고 하는 줄이다(§178).
 * 목록을 다시 읽기 전까지 — 실질적으로 **그 세션 내내** — 안 사라진다.
 *
 * ★폰은 이미 거둔다★ `alpha-mobile/src/store/instances.tsx` 의 `APPLY_SYNC` 가
 * `snap.asset != null` 일 때 `mockAsset`·`mockAssetAsOf` 를 `undefined` 로 눕힌다.
 * PC 사본만 안 움직였다 — 「한쪽이 이미 고친 자국」 부류다.
 *
 * ★금액을 못 받은 회는 한 글자도 안 바꾼다(§178)★ 스냅샷에 `asset` 이 없으면
 * 우리가 아는 것은 여전히 그 옛 봉뿐이다. 위 `assetSynced` 규약과 같은 잣대다.
 *
 * @param current  지금 그 행이 쥔 `mockAssetAsOf`
 * @param snapAsset 스냅샷이 실어 온 평가금액(`undefined`·`null` 이면 못 받은 것)
 */
export function mockAssetAsOfAfterSync(
  current: string | undefined,
  snapAsset: number | null | undefined,
): string | undefined {
  return snapAsset === undefined || snapAsset === null ? current : undefined
}

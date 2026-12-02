/**
 * mockPersistedAsset — **멎어 있는 모의투자 계좌**의 평가금액을 서버 응답에서 읽는 한 벌.
 *
 * ★왜 있나(2026-09-18 · BACKLOG `ᶜᵖⁿ-b⁶ᵃ⁴ˣ²ᵃ¹ᵃ′¹ᵃ` · 소스로 셌다)★
 * 백엔드 동기화 루프(`instance_sync_engine.run_instance_sync_loop`)는
 * `status.in_(["running","paused"])` 인 인스턴스만 돈다. 그래서 **[정지] 한 모의투자
 * 계좌는 스냅샷이 영영 오지 않고**, 폰 계좌 카드의 「평가」 칸은 store 가 접어 둔
 * `asset = 0`(`SET_INSTANCES` 의 `existing?.asset ?? 0`)을 그대로 그렸다 — 연습으로
 * 며칠 굴린 계좌를 껐다 켜면 **「평가 0」** 이었다. 0 은 「거래소가 준 0」이 아닌데
 * 화면은 그 둘을 한 글자도 구별하지 않았다(§178).
 *
 * ★그런데 값은 이미 와 있었다★ 백엔드 `_to_response`(`api/routes/instances.py`)는
 * `config` 를 **통째로** 실어 보내고(폰 `InstanceDto.config` 로 이미 들어온다), 모의
 * 주문이 나갈 때마다 서버가 그 안에 `mock_state = {account, orders, snapshots}` 를
 * 영속화한다. `snapshots[i]` 는 `{ts, total_asset, balance, stock_value, pnl,
 * realized_pnl, partial}` 로, **그때 실시세로 실제 평가한 값**이다
 * (`adapters/mock_broker._record_snapshot`). 새 라우트도 새 계약도 필요 없다.
 *
 * ★PC 와 같은 판정 한 벌이다★ `alpha-desktop/src/lib/mockPersistedAsset.ts` 가 같은
 * 규칙을 먼저 세웠다(`547178fef`). 두 앱이 같은 계좌를 놓고 다른 금액을 적지 않도록
 * **규칙을 베끼지 말고 같은 값으로** 맞춘다 — 여기 문턱을 바꾸면 PC 것도 같이 본다.
 *
 * ★지금 값이라고 말하지 않는다(§178)★ 이건 «마지막으로 잰» 값이다. 그래서 금액과
 * 함께 **그 봉의 시각(`asOf`)을 반드시 같이** 돌려준다. 시각을 못 읽으면 금액도 버린다 —
 * 언제 잰 값인지 모르는 숫자를 평가 칸에 세우면, 한 달 전 연습 결과가 오늘 잔고로
 * 읽힌다. 부르는 쪽은 이 `asOf` 로 「지금 값이 아님」 한 줄을 세운다.
 *
 * ★원화로 정산하는 모의 계좌만 읽는다★ 같은 원화 숫자를 달러 칸에 넣으면 폰의
 * 합계·자산군 배분이 조용히 틀어진다. 읽어도 되는 자산군은 **서버가 재서 실어 보내는
 * 것**과 **그 값의 통화** 둘 다 확인된 자리뿐이고, 2026-09-18 에 백엔드 소스로 세어
 * 보니 그것은 둘이다:
 *   · `stock`  — `MockBroker`(+`KiwoomBridgeBroker._mock`) · `kr_stock` 원화마켓
 *   · `crypto` — `PaperCryptoBroker`(`MockBroker` 하위) · `crypto` **원화마켓**
 *                (`paper_trading_service.MARKETS['crypto']` 에 `currency` 키가 없어
 *                 `DEFAULT_CURRENCY='KRW'` · 시드도 1천만원)
 * `us_stock`·`spot`·`futures` 는 **읽을 것이 애초에 없다** — 그 자산군의 어댑터
 * (`KisOverseasBroker`·`AlpacaBroker`·`SpotCCXTAdapter`·`CCXTAdapter`)에는
 * `dump_state` 가 없어(`app/` 전수 grep — 정의는 위 둘뿐) 서버의 영속화 갈래
 * (`instances.py` — `hasattr(broker,'dump_state')`)를 아예 지나지 않는다. 즉 그 셋은
 * 「통화가 달라 안 읽는」 것이자 「올 값이 없는」 자리다. 자산군을 모르는 행도 같다 —
 * 모르는 것을 원화로 단정하지 않는다(BACKLOG `ᶜᵖⁿ-b⁶ᵃ⁴ˣ²ᵃ¹ᵃ′¹ᵇ`).
 */

import { kstStampLabel } from './kstLabel';

/** `config['mock_state']['snapshots'][i]` 한 줄 중 이 파일이 쓰는 칸만. */
type MockSnapshotLike = {
  ts?: unknown;
  total_asset?: unknown;
  partial?: unknown;
};

/** 서버가 준 인스턴스 행 중 이 판정에 필요한 칸만(`InstanceDto` 가 그대로 들어맞는다). */
export interface MockAssetRowLike {
  is_mock?: boolean | null;
  asset_class?: string | null;
  config?: Record<string, unknown> | null;
}

export interface MockPersistedAsset {
  /** 그때 실시세로 평가한 총 평가금액(원). */
  totalAsset: number;
  /** 그 평가를 한 시각 — 서버가 적은 ISO 문자열 그대로. */
  asOf: string;
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

/**
 * 이 값을 읽어도 되는 자산군 — **원화로 정산하는 모의 계좌** 둘뿐이다(머리말 근거).
 * 여기에 자산군을 더하려면 ⑴ 서버가 그 자산군에 `mock_state` 를 정말 쓰는지와
 * ⑵ 그 `total_asset` 의 통화가 화면의 통화 갈래와 같은지를 **둘 다** 세어야 한다.
 */
const KRW_PAPER_ASSET_CLASSES = ['stock', 'crypto'];

/**
 * 멎은 모의 계좌가 **마지막으로 잰** 평가금액. 읽을 근거가 없으면 `null`.
 *
 * 뒤에서부터 훑어 **금액과 시각이 둘 다 있는** 첫 봉을 쓴다 — 마지막 봉만 보면
 * 서버가 한 칸이라도 흘린 회에 값이 통째로 사라진다(있는 것을 없다고 말하는 것).
 *
 * ★반쪽 평가는 건너뛴다(§178)★ `partial === true` 인 봉은 그때 시세를 못 받은 보유
 * 종목이 **금액에서 빠진** 것이다(`mock_broker.get_account_summary` → `valuation`).
 * 그 숫자를 평가 칸에 세우면 고객은 자기 연습 계좌가 줄어든 줄로 읽는다. 온전한
 * 봉이 하나도 없으면 값을 내지 않고 종전 그대로 둔다.
 */
export function mockPersistedAsset(row: MockAssetRowLike): MockPersistedAsset | null {
  if (row.is_mock !== true) return null;
  // 자산군을 안 실어 준 옛 행은 원화로 읽지 않는다 — 모르는 것을 원화로 단정하면
  // 달러 계좌가 조용히 섞인다. 원화로 정산하는 것을 «아는» 자산군만 읽는다.
  if (!KRW_PAPER_ASSET_CLASSES.includes(row.asset_class ?? '')) return null;

  const state = (row.config ?? {})['mock_state'];
  if (!state || typeof state !== 'object') return null;
  const snaps = (state as Record<string, unknown>)['snapshots'];
  if (!Array.isArray(snaps)) return null;

  for (let i = snaps.length - 1; i >= 0; i -= 1) {
    const s = snaps[i] as MockSnapshotLike | null;
    if (!s || typeof s !== 'object') continue;
    const asOf = s.ts;
    if (typeof asOf !== 'string' || asOf.trim() === '') continue;
    if (!isFiniteNumber(s.total_asset)) continue;
    if (s.partial === true) continue;
    return { totalAsset: s.total_asset, asOf };
  }
  return null;
}

/**
 * 이 카드에 그 «마지막으로 잰» 값을 세울 것인가.
 *
 * ★이미 아는 값을 덮지 않는다★ 이번 세션에 스냅샷을 한 번이라도 받았거나
 * (`lastSyncAt > 0`) 이미 0 아닌 금액을 쥐고 있으면 **그쪽이 더 최신**이다. 멎기
 * 직전에 받아 둔 값이 남아 있는 회가 그렇다 — 거기에 옛 봉을 덮어쓰면 화면이
 * 뒤로 간다.
 *
 * @param row   서버가 준 그 인스턴스 행
 * @param known 폰이 이미 쥐고 있는 것(`asset` 은 스냅샷이 없으면 0 으로 접혀 있다)
 */
export function mockCardAsset(
  row: MockAssetRowLike,
  known: { asset?: number | null; lastSyncAt?: number | null },
): MockPersistedAsset | null {
  if ((known.lastSyncAt ?? 0) > 0) return null;
  if ((known.asset ?? 0) !== 0) return null;
  return mockPersistedAsset(row);
}

/**
 * `asOf`(ISO) 를 화면에 적을 `26/09/17 15:30 KST` 꼴로. 못 읽으면 원문 그대로.
 *
 * ★무엇이 틀렸었나(2026-09-25 · 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹` · 소스로 셌다 · 추측 0건)★ 이 글자는
 * `new Date(asOf).getMonth()/getDate()/getHours()` 라 **기기 시간대**로 찍히고, 게다가
 * **어느 시간대인지 한 글자도 안 적혀 있었다.** 그런데 이 봉을 찍는 자리는
 * `adapters/mock_broker._record_snapshot` 의 `datetime.now(timezone.utc)` 라 **UTC** 고,
 * 그 시각이 뜻하는 것은 「내 연습 계좌가 **언제 마지막으로 재졌는가**」 — 고객 기기의
 * 사정이 아니라 **거래소 시간표 위에서 일어난 일**이다. 폰 시간대가 KST 가 아닌 고객
 * (해외 체류·기기 설정)은 장이 열리지도 않은 시각에 마지막으로 쟀다고 읽고, 표기가
 * 없으니 어긋난 줄도 몰랐다.
 *
 * ★한 카드에 두 시간대가 섞여 있었다★ 이 줄이 서는 자리는 계좌 카드
 * (`app/(tabs)/instances.tsx:799`) 하나인데, 같은 카드의 예약매매·고객센터·
 * 「전략·봇 체결」 시각은 **이미 KST** 다 — 같은 회차가 닫은 `instanceFillTimeText` 와
 * **같은 부류**다. PC 도 같은 자리가 하나(`UnifiedDashboard:581`)고 같이 고쳤다.
 *
 * ★새 산술 0줄★ 글자 꼴·시간대 계산은 `kstLabel.kstStampLabel` **한 벌**을 그대로
 * 부른다(PC 는 `scheduledFailAt.kstStampLabel` — 두 앱이 같은 글자를 낸다).
 * 해(年)가 붙는 쪽을 쓰는 이유: 멎은 모의 계좌는 **몇 달·해를 넘겨** 그대로 있을 수 있어
 * 「그날 안의 일」이 아니다. 그 함수는 offset 이 안 붙은 문자열도 UTC 로 읽는다
 * (`parseServerTime`).
 *
 * ★못 읽는 값은 종전대로 원문 그대로다(§178)★ 서버가 뭐라고 했는지를 지어내 덮지 않는다.
 */
export function mockAssetAsOfText(asOf: string): string {
  return kstStampLabel(asOf) || asOf;
}

/**
 * 그 숫자가 **지금 값이 아니라는** 한 줄.
 *
 * ★기다려서 풀리는 갈래가 아니다★ 서버 동기화는 멎은 계좌를 아예 안 돈다. 그래서
 * 「당겨서 새로고침해 주세요」(`syncFreshness` 의 문장들)와 같은 말을 하면 안 된다 —
 * 고객이 할 수 있는 일은 **[시작]** 이다.
 *
 * ★PC 와 한 글자도 다르지 않다★ 같은 계좌를 두 앱에서 보는 고객이 서로 다른 말을
 * 읽지 않도록, `alpha-desktop` 의 `mockPersistedAssetNote` 와 같은 문장을 쓴다.
 */
export function mockPersistedAssetNote(asOf: string): string {
  return (
    `모의투자 계좌가 ${mockAssetAsOfText(asOf)}에 마지막으로 잰 평가금액입니다 ` +
    '— 지금 값이 아닙니다. [시작] 하면 지금 값으로 갱신됩니다.'
  );
}

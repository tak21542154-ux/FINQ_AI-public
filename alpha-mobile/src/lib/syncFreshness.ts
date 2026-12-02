// syncFreshness — 「화면에 서 있는 평가금액은 언제 받은 값인가」 한 줄.
//
// ★왜 필요한가(§178)★ 인스턴스 탭의 「총 평가금액」·「오늘 손익」은 백엔드
// sync 엔진이 WS 로 밀어 주는 스냅샷에서만 나온다. 그런데 스냅샷이 끊겨도
// 화면의 숫자는 그 자리에 그대로 서 있었다 — 고객은 그것을 **지금 값**으로
// 읽는다. 실제로 끊기는 경우: 백엔드 sync 루프가 멎음 · 폰이 망을 잃음 ·
// WS 가 끊긴 채 재연결 못 함.
//
// ★얼마나 자주 와야 정상인가(실측 — 추측 0건)★ 백엔드 루프는 `running`·
// `paused` 인스턴스를 자산군 주기마다 방송한다
// (`alpha-backend/app/services/instance_sync_engine.py:31` —
//  코인·현물·선물 1초 · 국내/해외 증권사 3초). 그래서 30초는 **10~30 주기를
// 통째로 놓친 것**이고, 정상 동작에서는 나올 수 없는 간격이다.
//
// ★서버 `ts` 가 아니라 '폰이 받은 시각' 으로 잰다★ 스냅샷의 `ts` 는 서버 시계다.
// 폰 시계와 몇 분씩 어긋나면 그 오차가 그대로 「몇 초 전」에 실려 거짓말이 된다.
// 여기서 묻는 것은 「이 숫자를 마지막으로 **받은** 지 얼마인가」라서, 폰이 받은
// 시각으로 재면 시계 오차가 아예 끼지 않는다. (store 의 `lastSyncTs`(서버 ts)는
// 그대로 둔다 — 뜻이 다른 값이다.)

/** 이 시간을 넘게 아무 스냅샷도 안 오면 낡은 것으로 본다(초). */
export const SYNC_STALE_AFTER_SEC = 30;

export type SyncFreshness =
  /** sync 대상 인스턴스가 없다 — 값이 안 오는 것이 정상이라 아무 말도 하지 않는다. */
  | { kind: 'idle' }
  /** 돌고 있는데 한 번도 못 받았다 — 화면의 0 은 잰 값이 아니다. */
  | { kind: 'never'; note: string }
  /** 방금 받은 값이다. */
  | { kind: 'fresh'; secondsAgo: number }
  /** 받은 지 오래됐다 — 화면의 숫자는 그때 값이다. */
  | { kind: 'stale'; secondsAgo: number; note: string };

/** 경과 초 → 사람이 읽는 길이. 올림하지 않는다(없던 시간을 만들지 않는다). */
export function elapsedText(seconds: number): string {
  const s = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  if (s < 60) return `${s}초`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}분`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}시간`;
  return `${Math.floor(h / 24)}일`;
}

/**
 * 한 번도 못 받은 갈래의 문구.
 * ★0 을 잰 값처럼 말하지 않는다★ store 는 스냅샷이 없으면 `asset` 을 0 으로
 * 두는데(`src/store/instances.tsx` `SET_INSTANCES`), 그 0 은 거래소가 준 0 이
 * 아니라 **아직 아무것도 못 받았다** 는 뜻이다.
 */
export const SYNC_NEVER_NOTE =
  '운영 중인 인스턴스가 있지만 평가금액을 아직 받지 못했습니다. 위 숫자는 받은 값이 아닙니다 — 당겨서 새로고침해 주세요.';

/** 낡은 갈래의 문구. */
export function syncStaleNote(secondsAgo: number): string {
  return `${elapsedText(secondsAgo)} 전에 받은 값입니다. 그 뒤로 갱신이 오지 않았습니다 — 당겨서 새로고침해 주세요.`;
}

/**
 * @param syncingCount 백엔드 sync 루프가 도는 인스턴스 수(`running` + `paused`).
 *                     0 이면 값이 안 오는 것이 정상이다.
 * @param lastSyncAt   폰이 마지막 스냅샷을 받은 시각(초). 한 번도 못 받았으면 0.
 * @param nowSec       지금(초).
 */
export function syncFreshness(input: {
  syncingCount: number;
  lastSyncAt: number;
  nowSec: number;
}): SyncFreshness {
  const { syncingCount, lastSyncAt, nowSec } = input;
  if (!(syncingCount > 0)) return { kind: 'idle' };
  if (!Number.isFinite(lastSyncAt) || lastSyncAt <= 0) {
    return { kind: 'never', note: SYNC_NEVER_NOTE };
  }
  // 폰 시계가 뒤로 감기면(수동 변경·NTP 보정) 음수가 나온다 — 없던 미래를
  // 말하지 않고 0 으로 눕힌다.
  const secondsAgo = Math.max(0, (Number.isFinite(nowSec) ? nowSec : 0) - lastSyncAt);
  if (secondsAgo <= SYNC_STALE_AFTER_SEC) return { kind: 'fresh', secondsAgo };
  return { kind: 'stale', secondsAgo, note: syncStaleNote(secondsAgo) };
}

/**
 * 인스턴스 카드 한 장이 자기 숫자의 낡음을 말할 문장. 말할 것이 없으면 `null`.
 *
 * ★왜 필요한가(조각 ㋿¹⁸²″)★ 탭 위쪽의 낡음 안내는 store 가 인스턴스 전체를
 * `Math.max(lastSyncAt)` 로 접은 **최댓값 하나**로 판정한다
 * (`src/store/instances.tsx`). 그래서 셋 중 하나만 스냅샷이 끊기고 나머지가
 * 최신이면 탭 판정은 `fresh` 이고 **화면은 아무 말도 하지 않는다** — 그 하나의
 * 카드에 서 있는 「평가·손익·수익률」은 낡은 값인데 고객은 지금 값으로 읽는다.
 *
 * ★인스턴스별 `lastSyncAt` 이 이 뜻을 갖는 것을 백엔드에서 확인했다(실측)★
 * `_sync_one` 은 실패 갈래마다 `None` 을 돌려주고, 루프는 `dict` 인 것만
 * broadcast 한다(`instance_sync_engine.py` `_sync_loop`). 즉 **실패한 인스턴스는
 * 아무것도 방송하지 않고, 옛 값을 다시 방송하지도 않는다.** 그러므로 그 인스턴스의
 * `lastSyncAt` 이 멈춰 있다는 것은 곧 「그 뒤로 받은 값이 없다」와 같은 말이다.
 *
 * ★같은 말을 두 번 하지 않는다★ 탭 전체 줄이 이미 떠 있으면(`stale`·`never`)
 * 카드는 아무 말도 하지 않는다. 이 함수가 여는 자리는 **탭 줄이 조용한데 이
 * 카드만 끊긴 구멍** 하나뿐이다 — 탭 줄이 뜨던 화면은 종전과 한 글자도 같다.
 *
 * ★새 문구를 만들지 않는다★ 문장은 위 `SYNC_NEVER_NOTE`·`syncStaleNote` 한 벌
 * 그대로다(카드에서도 안내 줄은 숫자 **아래**에 서므로 「위 숫자는」이 맞다).
 *
 * @param tabKind      탭 전체 판정의 갈래(`syncFreshness(...).kind`).
 * @param status       이 인스턴스의 상태. `running`·`paused` 만 백엔드가 sync 한다
 *                     (`instance_sync_engine.py` 의 `status.in_(["running","paused"])`).
 * @param lastSyncAt   이 인스턴스의 스냅샷을 폰이 마지막으로 받은 시각(초). 없으면 0.
 * @param nowSec       지금(초).
 */
export function instanceSyncNote(input: {
  tabKind: SyncFreshness['kind'];
  status: string;
  lastSyncAt: number;
  nowSec: number;
}): string | null {
  const { tabKind, status, lastSyncAt, nowSec } = input;
  // 탭이 이미 말했다 — 두 번 말하지 않는다.
  if (tabKind === 'stale' || tabKind === 'never') return null;
  // 멈춘 인스턴스는 값이 안 오는 것이 정상이라 낡을 것이 없다.
  if (status !== 'running' && status !== 'paused') return null;
  const f = syncFreshness({ syncingCount: 1, lastSyncAt, nowSec });
  if (f.kind === 'never' || f.kind === 'stale') return f.note;
  return null;
}

/**
 * 합계(「총 평가금액」·「오늘 손익」)와 「자산군 배분」이 **어떤 값들로 이루어졌는지**
 * 한 줄. 말할 것이 없으면 `null`.
 *
 * ★왜 필요한가(조각 ㋿¹⁸⁵″)★ 위 `instanceSyncNote` 로 카드 한 장은 자기 낡음을
 * 말하게 됐지만, 그 카드의 숫자는 **여전히 합계에 그대로 더해진다**
 * (`src/store/instances.tsx` 의 `totalAsset`·`totalPnl`·`byAssetClass[ac].asset`).
 * 고객은 화면 맨 위 「총 평가금액」을 지금 값으로 읽고, 그 아래 「자산군 배분」의
 * 비율(`stat.asset / totalAsset`)도 그 합계로 계산된다.
 *
 * ★빼지 않는다 — 세어서 붙인다(판정 근거)★
 * · 낡은 인스턴스를 합계에서 **빼면** 총자산이 고객의 실제 자산보다 작아진다.
 *   화면이 「내 돈이 줄었다」고 말하는 셈이라 낡은 값보다 더 나쁘다.
 * · 한 번도 못 받은 인스턴스는 store 가 `asset` 을 **0 으로 두므로**
 *   (`SET_INSTANCES` 의 `existing?.asset ?? 0`) 이미 빠져 있는 것과 같다 —
 *   빼는 조작은 값을 한 글자도 바꾸지 못하고, 그 0 이 「거래소가 준 0」이 아니라는
 *   사실만 여전히 안 말한다(§178).
 * 그래서 숫자는 종전 그대로 두고, **무엇이 섞여 있는지**를 옆에 적는다.
 *
 * ★같은 말을 두 번 하지 않는다★ 탭 전체 줄이 이미 떠 있으면(`stale`·`never`)
 * `null` 이다 — `instanceSyncNote` 와 같은 규약이라, 그 화면은 종전과 한 글자도 같다.
 *
 * ★멈춘 인스턴스는 세지 않는다★ 백엔드가 sync 하는 것은 `running`·`paused` 뿐이라
 * (`instance_sync_engine.py` 의 `status.in_(["running","paused"])`) `stopped`·`error`
 * 는 값이 안 오는 것이 정상이다. 그것을 낡았다고 세면 그게 거짓말이다.
 *
 * ★화면마다 «무엇에» 섞여 있는지가 다르다★ (2026-09-12 조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ³ᵃ¹ᵃ¹ᵃ²ᵇ¹ᵇ³)
 * 같은 판정을 두 화면이 쓰는데 **화면에 있는 것이 다르다.** 인스턴스 탭에는
 * 「총 평가금액」 KPI 와 그 아래 「자산군 배분」이 둘 다 있지만, 홈의 큰 자산 카드에는
 * 자산군 배분이 **없다**. 한 문장을 그대로 내면 화면에 없는 것을 가리키게 된다(§178).
 * `scope` 가 그 한 대목만 가른다 — 기본값은 `'instances'` 라 탭 문장은 한 글자도
 * 안 바뀐다(표로 못박았다).
 *
 * @param tabKind   탭 전체 판정의 갈래(`syncFreshness(...).kind`).
 * @param instances 인스턴스마다 상태와 「폰이 마지막으로 받은 시각」(초, 없으면 0).
 * @param nowSec    지금(초).
 * @param scope     이 줄이 붙는 화면. 안 주면 종전대로 인스턴스 탭 문장.
 */
export type AggregateSyncScope = 'instances' | 'home';

export function aggregateSyncNote(input: {
  tabKind: SyncFreshness['kind'];
  instances: { status: string; lastSyncAt: number }[];
  nowSec: number;
  scope?: AggregateSyncScope;
}): string | null {
  const { tabKind, instances, nowSec, scope = 'instances' } = input;
  // 탭이 이미 전체를 두고 말했다 — 두 번 말하지 않는다.
  if (tabKind === 'stale' || tabKind === 'never') return null;

  let staleCount = 0;
  let neverCount = 0;
  for (const inst of instances || []) {
    if (inst.status !== 'running' && inst.status !== 'paused') continue;
    const f = syncFreshness({ syncingCount: 1, lastSyncAt: inst.lastSyncAt, nowSec });
    if (f.kind === 'never') neverCount += 1;
    else if (f.kind === 'stale') staleCount += 1;
  }
  if (staleCount === 0 && neverCount === 0) return null;

  // ★경과 시간을 이 줄에 적지 않는다★ 낡은 계좌가 여럿이면 저마다 경과가
  // 다르다 — 하나의 경과를 여럿에 붙이면 없던 사실이 된다(§178). 가장 오래된 것을
  // 「최대 N 전」으로 적으면 `elapsedText` 가 내림하므로 그 상한이 실제로는
  // 깨진다(5분59초를 「5분」으로 적는다). 경과는 각 카드의 `instanceSyncNote` 가
  // 이미 제 것으로 말한다 — 여기서는 「몇 개가 섞였는가」만 말한다.
  const parts: string[] = [];
  if (staleCount > 0) parts.push(`갱신이 끊긴 계좌 ${staleCount}개의 값`);
  if (neverCount > 0) parts.push(`아직 한 번도 받지 못한 계좌 ${neverCount}개의 0`);
  // 홈의 큰 자산 카드에는 「자산군 배분」이 없다 — 없는 것을 가리키지 않는다.
  const where =
    scope === 'home'
      ? '이 카드의 숫자(내 투자·오늘 손익)에는'
      : '위 합계(총 평가금액·오늘 손익)와 아래 자산군 배분에는';
  return `${where} ${parts.join(', ')}이 들어 있습니다 — 당겨서 새로고침해 주세요.`;
}

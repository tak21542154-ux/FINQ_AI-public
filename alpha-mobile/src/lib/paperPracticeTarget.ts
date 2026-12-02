/**
 * paperPracticeTarget — 「모의투자 매매」가 **담지 않는** 모의 계좌의 자산군을
 * 「모의투자 (간편)」의 **어느 칸**에서 연습할 수 있는지 (순수)
 * (조각 ㋐-2ᵃ¹ᵃ‴¹ᵐ³ᵃ³ᵈ, §178)
 *
 * ★BACKLOG ᵐ³ᵃ³ 가 적어 둔 단정이 틀렸다 — 2026-09-10 실측★
 *   ᵐ³ᵃ³ 는 「코인·해외주식 모의 계좌로 수동 주문을 폰에서 할 길은 지금도 **0곳**」
 *   이라고 적어 두었다. 폰 소스로 세 보니 그렇지 않다 — `app/paper-account.tsx`
 *   (「모의투자 (간편)」)는 `PaperMarket` **다섯 칸 전부**를 돈다
 *   (`api/client.ts:2554` `kr_stock | crypto | us_stock | spot | futures`,
 *   `PAPER_MARKETS` `:2570`). 종목 검색·시세·주문·초기화가 자산군마다 따로 있고
 *   계좌도 자산군별로 분리 저장된다.
 *   「인스턴스에 붙은 모의 계좌로」 주문할 길이 0곳인 것은 그대로 맞다 —
 *   간편 모의투자는 **별개의 연습 계좌**다. 그래서 이 모듈은 「같은 계좌」라고
 *   말하지 않는다. 갈 곳을 알려 주기만 한다.
 *
 * ★고치기 전에 있던 것★ 빠진 계좌를 말해 주는 문단(`mockTradingScopeNote`)이
 *   가리키는 곳은 «시스템 › 인스턴스» **하나**였다. 거기서 되는 것은 잔고 보기와
 *   [초기화] 뿐이라, 코인 모의 계좌만 가진 고객은 **연습할 수 있는 화면이
 *   폰 안에 있는데도** 그 화면 이름을 어디서도 듣지 못했다.
 *
 * ★없는 길을 있다고 하지 않는다(§178)★ `kr_futures`·`kr_options`(PC 에서 만든
 *   국내 선물·옵션)와 자산군을 못 받은 계좌는 간편 모의투자에도 칸이 **없다**.
 *   그 몫은 따로 세어 「여기에도 없다」고 적는다.
 *
 * 이 모듈은 **판정·문장만** 한다. 주문·조회·초기화 호출 경로는 한 줄도 건드리지 않는다.
 */

import { PAPER_MARKETS, type PaperMarket } from '../api/client';
import { assetClassLabel } from './assetClassLabel';

/** 「모의투자 (간편)」 화면의 경로. 문장과 버튼이 같은 값을 쓴다. */
export const PAPER_ACCOUNT_PATH = '/paper-account';

/** 그 화면의 이름 — 「시스템」 탭 카드에 적힌 글자 그대로다(지어내지 않는다). */
export const PAPER_ACCOUNT_TITLE = '모의투자 (간편)';

/**
 * 인스턴스의 `asset_class` → 간편 모의투자의 자산군 칸.
 *
 * ★임의로 짝지은 것이 아니다★ 네 개(`us_stock`·`crypto`·`spot`·`futures`)는
 * 백엔드가 인스턴스에 쓰는 키와 `PaperMarket` 키가 **같은 글자**다. 국내주식만
 * 인스턴스는 `stock`, 간편 모의투자는 `kr_stock` 으로 이름이 갈린다.
 */
const ASSET_CLASS_TO_PAPER_MARKET: Record<string, PaperMarket> = {
  stock: 'kr_stock',
  us_stock: 'us_stock',
  crypto: 'crypto',
  spot: 'spot',
  futures: 'futures',
};

/**
 * 아는 자산군이면 간편 모의투자의 칸, 칸이 없으면 `null`.
 *
 * ★`in`·첨자로 표를 묻지 않는다★ 둘 다 **프로토타입까지** 뒤져서,
 * `asset_class` 가 `'toString'` 이면 표에 없는데도 함수 하나를 돌려준다.
 * 그 값이 그대로 `PAPER_MARKETS[m].label` 로 흘러가면 화면이 `undefined` 를 그린다.
 * 그래서 **제 것인지**만 묻는다(`asPaperMarket` 도 같은 이유로 같은 꼴이다).
 */
export function paperMarketForAssetClass(ac: string | null | undefined): PaperMarket | null {
  const id = (ac ?? '').trim().toLowerCase();
  if (!id) return null;
  if (!Object.prototype.hasOwnProperty.call(ASSET_CLASS_TO_PAPER_MARKET, id)) return null;
  return ASSET_CLASS_TO_PAPER_MARKET[id];
}

/**
 * 라우트 파라미터(`?market=`)로 들어온 값이 실제 자산군 칸인지 가른다.
 * `expo-router` 는 같은 키가 두 번 오면 배열을 주므로 `unknown` 을 받는다.
 * 모르는 값이면 `null` — 화면은 종전 기본값(국내주식)으로 간다.
 */
export function asPaperMarket(v: unknown): PaperMarket | null {
  const raw = Array.isArray(v) ? v[0] : v;
  if (typeof raw !== 'string') return null;
  const id = raw.trim();
  return Object.prototype.hasOwnProperty.call(PAPER_MARKETS, id) ? (id as PaperMarket) : null;
}

export interface PracticeTarget {
  market: PaperMarket;
  /**
   * 버튼에 적을 이름 — **간편 모의투자 화면의 칸 이름**(`PAPER_MARKETS[m].label`)이다.
   * 인스턴스 쪽 이름표(`코인 KR`)를 쓰지 않는 이유: 이 버튼을 누르면 그 화면의
   * 칸이 골라진 채 열린다. 버튼 글자와 고객이 도착해서 보는 칸 글자가 달라지면
   * 「내가 누른 것이 저건가」를 다시 재게 된다.
   */
  label: string;
  /** 그 자산군으로 빠진 모의 계좌 수. */
  count: number;
}

export interface PracticeTargets {
  /** 간편 모의투자에 칸이 있는 자산군 — **처음 나온 차례** 그대로다. */
  targets: PracticeTarget[];
  /** 칸이 없는 자산군의 계좌 수(국내 선물·옵션·자산군 미상). */
  unavailable: number;
  /** 칸이 없는 자산군 이름을 센 그대로 — 「국내 선물 1개」. 없으면 빈 문자열. */
  unavailableBreakdown: string;
}

export interface PracticeScopedInstance {
  asset_class?: string | null;
}

/**
 * 빠진 계좌를 「연습할 수 있는 칸」과 「칸이 없는 것」으로 가른다.
 * 정렬하지 않는다 — 임의 순서가 순위처럼 읽히지 않게 한다.
 */
export function paperPracticeTargets(
  excluded: readonly PracticeScopedInstance[] | null | undefined,
): PracticeTargets {
  const order: PaperMarket[] = [];
  const counts = new Map<PaperMarket, number>();
  const missOrder: string[] = [];
  const missCounts = new Map<string, number>();
  let unavailable = 0;

  for (const i of excluded ?? []) {
    const market = paperMarketForAssetClass(i?.asset_class);
    if (market) {
      if (!counts.has(market)) order.push(market);
      counts.set(market, (counts.get(market) ?? 0) + 1);
      continue;
    }
    unavailable += 1;
    // 이름을 모르면 지어내지 않는다 — 폰의 한 벌이 내부 코드를 그대로 적고,
    // 값이 아예 없으면 '자산군 미상' 으로 센다.
    const name = assetClassLabel(i?.asset_class) || '자산군 미상';
    if (!missCounts.has(name)) missOrder.push(name);
    missCounts.set(name, (missCounts.get(name) ?? 0) + 1);
  }

  return {
    targets: order.map((m) => ({
      market: m,
      label: PAPER_MARKETS[m].label,
      count: counts.get(m) ?? 0,
    })),
    unavailable,
    unavailableBreakdown: missOrder.map((n) => `${n} ${missCounts.get(n)}개`).join(' · '),
  };
}

/**
 * 빠진 계좌 문단에 **덧붙일** 한두 줄. 덧붙일 사실이 없으면 `null` 이다
 * (빠진 것이 없거나, 빠진 것이 전부 간편 모의투자에도 칸이 없을 때).
 *
 * ★말하지 않는 것★ 「같은 계좌로 연습할 수 있다」고 하지 않는다 — 간편 모의투자는
 * 인스턴스와 **별개의 연습 계좌**다. 그 사실을 한 줄로 함께 적는다.
 */
export function paperPracticeNote(
  excluded: readonly PracticeScopedInstance[] | null | undefined,
): string | null {
  const { targets, unavailable, unavailableBreakdown } = paperPracticeTargets(excluded);
  if (targets.length === 0) return null;
  const names = targets.map((t) => t.label).join(' · ');
  const lines = [
    `그 자산군은 «${PAPER_ACCOUNT_TITLE}» 에서 실시세로 연습할 수 있습니다 — ${names}.`,
    '인스턴스 계좌와는 별개의 연습 계좌입니다(잔고가 섞이지 않습니다).',
  ];
  if (unavailable > 0) {
    lines.push(`${unavailableBreakdown} 는 거기에도 칸이 없습니다.`);
  }
  return lines.join('\n');
}

/**
 * **그 칸이 골라진 채 열리는 경로**(순수). 모르는 칸이면 파라미터를 안 붙인다.
 *
 * ★왜 한 벌로 모으는가 (조각 ㋐-2ᵃ¹ᵃ‴¹ᵐ³ᵃ³ᵈ⁴ᵃ²)★ 이 경로를 만드는 자리가 둘이 됐다 —
 * 「모의투자 매매」의 「빠진 계좌」 문단과 「모의투자 성과」의 이동 버튼이다.
 * 한쪽만 `?market=` 을 붙이면 같은 버튼처럼 보이는 둘이 다른 칸으로 열린다.
 *
 * ★없는 칸을 보내지 않는다(§178)★ 표에 없는 값을 그대로 실어 보내면
 * 받는 쪽 `asPaperMarket` 이 어차피 거르고 기본값으로 간다 — 그러면 주소에만
 * 거짓 칸 이름이 남는다. 모르면 파라미터 없이 본다.
 */
export function paperAccountPathFor(market: PaperMarket): string {
  if (!Object.prototype.hasOwnProperty.call(PAPER_MARKETS, market)) return PAPER_ACCOUNT_PATH;
  return `${PAPER_ACCOUNT_PATH}?market=${encodeURIComponent(market)}`;
}

/**
 * **그 칸으로 가는 버튼에 적을 글자**(순수). 칸 이름을 그대로 쓴다.
 *
 * 버튼 글자와 도착해서 보는 칸 글자가 달라지면 「내가 누른 것이 저건가」를
 * 다시 재게 된다 — 그래서 경로와 같은 잣대를 쓴다. 이름을 모르면 지어내지 않고
 * 화면 이름만 적는다(그때 경로도 칸을 안 고른다 — 둘이 같이 침묵한다).
 */
export function paperAccountLinkLabel(market: PaperMarket): string {
  if (!Object.prototype.hasOwnProperty.call(PAPER_MARKETS, market)) return PAPER_ACCOUNT_TITLE;
  return `${PAPER_ACCOUNT_TITLE} › ${PAPER_MARKETS[market].label}`;
}

/** 버튼에 적을 글자. 칸 이름을 그대로 쓴다. */
export function practiceButtonLabel(t: PracticeTarget): string {
  return paperAccountLinkLabel(t.market);
}

/** 그 칸이 골라진 채 열리는 경로. */
export function practiceButtonPath(t: PracticeTarget): string {
  return paperAccountPathFor(t.market);
}

/**
 * 성과 화면이 «연습하러 가는 길»을 보여야 하는가 (순수).
 * (조각 ㋐-2ᵃ¹ᵃ‴¹ᵐ³ᵃ³ᵈ⁴ᵃ²¹)
 *
 * ★고치기 전에 있던 것 — 2026-09-10 실측★ 「모의투자 성과」의
 * [… 에서 연습하기] 는 `{!loading && data && (…)}` **안**에 있었다. 성과 조회가
 * 실패한 회차에는 화면에 `EmptyState`(「성과를 불러오지 못했습니다」 + [다시 시도])
 * 만 남고 **연습으로 가는 길이 0곳**이었다 — 서버가 흔들리는 그때가 오히려
 * 「그럼 연습이나 해 볼까」 하는 자리인데, 고객은 탭을 되짚어 나가야 했다.
 *
 * ★BACKLOG 가 「보고 정할 일」로 남긴 물음의 답 — «나눠 쓰지 않는다»★
 * `EmptyState`(`src/ui/EmptyState.tsx`)는 액션을 **한 자리**만 받는다
 * (`actionLabel` + `onAction`, `children` 없음 — 2026-09-10 소스로 셌다).
 * 그 한 자리를 [다시 시도] 와 나눠 쓰면 **되돌리는 길**을 뺏는 것이라 더 나쁘다.
 * 그래서 연습 링크는 `EmptyState` **밖**, 성공 때와 **같은 자리**(맨 아래)에 둔다 —
 * 성공·실패에서 버튼이 자리를 옮기지 않아야 「같은 버튼」으로 읽힌다.
 *
 * ★조회 중에는 안 보인다★ 그때는 스켈레톤이 서 있고 곧 둘 중 하나로 갈린다.
 * 깜빡이는 버튼을 만들지 않는다.
 *
 * ★§178 — 아무 말도 못 하는 회차에는 아무 말도 안 한다★ 조회가 끝났는데
 * 숫자도 사유도 없는 상태(실제 배선상 나지 않지만)에서는 `false` 다.
 */
export function showsPracticeLink(s: {
  loading: boolean;
  hasData: boolean;
  loadError: string;
}): boolean {
  if (s.loading) return false;
  if (s.hasData) return true;
  return typeof s.loadError === 'string' && s.loadError.trim() !== '';
}

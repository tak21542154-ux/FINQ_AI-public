// 폰 '전략마켓' 목록 화면이 무엇을 그릴지 가르는 판정 (2026-08-28)
//
// ★왜 이 파일이 생겼나 — 실패 한 번이 이미 읽은 목록을 통째로 지웠다★
// `app/marketplace.tsx` 의 렌더는 이랬다:
//
//   loading ? <스켈레톤> : error ? <목록을 불러오지 못했습니다> : items.length === 0 ? … : <카드들>
//
// `error` 는 **첫 페이지만의 것이 아니다.** `load(page + 1, true)`([더 보기])와
// 당겨서 새로고침이 같은 `setError` 를 쓴다. 그래서 20개를 읽어 스크롤해 내려간
// 고객이 [더 보기] 를 눌렀다가 한 번 실패하면, 손에 이미 들고 있던 **20개가
// 화면에서 사라지고** 스크롤 위치도 잃는다. 남는 것은 실패 카드 하나뿐이고,
// 거기 달린 [다시 시도] 는 `load(1, false)` 라 보던 자리로 못 돌아간다.
// 폰은 지하철·엘리베이터에서 요청 하나가 흔히 죽는다 — 드문 경우가 아니다.
//
// ★같은 규칙이 이 폴더에 이미 있다★ `workflowListState.ts` 가 적어 둔 것:
//   "플래그보다 데이터가 우선 — 하나라도 손에 있으면 어떤 경우에도 그린다.
//    새로고침이 한 번 실패했다고 이미 받아 둔 진짜 목록을 지우면 안 된다."
// 전략마켓만 그 규칙 밖에 있었다.
//
// ★그렇다고 실패를 숨기지도 않는다(§178)★ 목록은 남기되 **띠 하나로 사유를
// 그대로 알린다.** 사유 문장은 새로 짓지 않고 시세·계좌 쪽 한 벌(`quoteFailNote`)을
// 그대로 쓴다 — 규칙을 두 벌로 두지 않는다.
//
// ★필터가 바뀐 뒤의 실패는 '목록 유지' 가 아니다★ 조건식/전략·정렬·검색어가 바뀌면
// 손에 든 카드는 **다른 질문의 답**이다. 그건 화면이 비우고 오므로(itemCount 0)
// 여기서는 자연히 `failed` 로 떨어진다. 남은 목록에 안 맞는 필터칩을 씌우지 않는다.

import { quoteFailNote, type QuoteRoute } from './quoteFailNote';

/** 이 화면이 두드리는 라우트. 문의가 오면 이 한 줄로 어디가 막혔는지 갈린다. */
export const MARKETPLACE_ROUTE: QuoteRoute = {
  label: '전략마켓 목록',
  path: '/api/marketplace/templates',
};

/**
 * 화면이 그릴 것.
 * · `loading` — 첫 조회(또는 필터·정렬·검색어가 바뀐 뒤의 재조회) 중. 스켈레톤.
 * · `list`    — 손에 카드가 있다. 무조건 그린다.
 * · `failed`  — 그릴 카드가 없고, 마지막 조회가 막혔다.
 * · `empty`   — 그릴 카드가 없고, 조회는 됐는데 0건이다.
 */
export type MarketplaceListStage = 'loading' | 'list' | 'failed' | 'empty';

export interface MarketplaceStaleNotice {
  title: string;
  /** 받은 사유 + 어느 라우트가 막혔는지 */
  note: string;
}

export interface MarketplaceListView {
  stage: MarketplaceListStage;
  /**
   * 카드를 지우지 않고 실패만 알리는 띠. `stage === 'list'` 이고 마지막 조회가
   * 막혔을 때만 붙는다. 그릴 것이 없어 `failed` 로 간 경우엔 null — 그때는
   * 실패가 화면 본문이라 띠를 겹쳐 두 번 말하지 않는다.
   */
  stale: MarketplaceStaleNotice | null;
}

export const MARKETPLACE_FAILED_TITLE = '목록을 불러오지 못했습니다';
export const MARKETPLACE_STALE_TITLE = '목록을 새로 불러오지 못했습니다';

export interface MarketplaceListInput {
  /** 손에 든 카드 수 */
  itemCount: number;
  /** 첫 페이지 재조회 중인가(당겨서 새로고침·[더 보기] 는 여기가 아니다) */
  loading: boolean;
  /** 마지막 조회가 던진 값. 없으면 null */
  error: unknown;
}

/**
 * 전략마켓 목록 화면이 무엇을 그릴지 가른다.
 *
 * 순서가 규칙이다:
 *  ① 스켈레톤이 먼저다 — 필터를 바꾼 직후 옛 답을 새 필터칩 아래 두지 않는다.
 *  ② ★그다음은 데이터다★ 카드가 하나라도 있으면 어떤 실패에도 지우지 않고,
 *    사유는 띠로 붙여 보낸다.
 *  ③ 그릴 것이 없을 때만 실패/빈 목록을 가른다 — 둘은 고객이 할 일이 다르다.
 */
export function marketplaceListView(input: MarketplaceListInput): MarketplaceListView {
  if (input.loading) return { stage: 'loading', stale: null };

  if (input.itemCount > 0) {
    return {
      stage: 'list',
      stale: input.error
        ? { title: MARKETPLACE_STALE_TITLE, note: quoteFailNote(MARKETPLACE_ROUTE, input.error) }
        : null,
    };
  }

  if (input.error) {
    return {
      stage: 'failed',
      stale: null,
    };
  }

  return { stage: 'empty', stale: null };
}

/** `failed` 본문에 적을 사유. 화면이 두 벌로 짓지 않게 여기서 낸다. */
export function marketplaceFailNote(error: unknown): string {
  return quoteFailNote(MARKETPLACE_ROUTE, error);
}

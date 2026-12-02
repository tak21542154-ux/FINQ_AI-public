/**
 * 예약 매매 탭이 **목록을 못 받았을 때** 무엇을 그려도 되는지 정한다.
 *
 * ★고치기 전에 있던 것★ `app/(tabs)/scheduled.tsx:66` 의 `load()` 가
 * `api.listScheduled()` 실패를 `catch { setItems(MOCK_SCHEDULED) }` 로 받았다.
 * `MOCK_SCHEDULED` 는 `[]` 라 가짜 전략이 뜨지는 않았지만, 빈 배열이 화면에서
 * **계좌 사실로 읽혔다**(§178).
 *  · 탭줄 — 「진행중 (0)」 · 「종료 (0)」. 세어 본 적이 없는 숫자다.
 *  · 본문 — 「진행중인 전략이 없습니다 / 하단 [+ 새 전략 등록] 버튼으로 시작」.
 *    감시중인 예약 전략이 실제로 돌고 있어도 이 문장이 뜬다. 고객은 전략이
 *    사라진 줄 알고 **같은 전략을 다시 등록한다** — 서버가 살아나면 같은 종목에
 *    진입 조건이 두 벌 걸린다.
 *  · ★캐시까지 지웠다★ 마운트 직후 `loadScheduledCache()` 가 저장본으로 채워 둔
 *    목록을 그 빈 배열이 덮었다. 그런데 `fromCache` 는 `true` 로 남아
 *    「저장된 목록 표시 중 · 최신 상태로 갱신하는 중…」 배너가 **빈 화면 위에**
 *    계속 떠 있었다 — 저장본을 보여 준다고 말하면서 아무것도 안 보여 준다.
 *
 * ★조회 실패와 '예약한 전략이 없음' 은 다른 것이다★ 라우트는 전략이 없으면
 * 200 으로 빈 목록을 준다(`alpha-backend/app/api/routes/strategies.py`).
 * 그건 진짜 계좌 사실이라 「전략이 없습니다」로 그려도 되고 [+ 새 전략 등록] 도
 * 내밀어야 한다. 그 둘을 갈라 준다.
 *
 * 이 모듈은 판정만 한다. 등록·취소·재지정 호출 경로는 한 줄도 건드리지 않는다.
 */

export type ScheduledListTone =
  /** 첫 조회가 아직 안 끝났다. */
  | 'loading'
  /** 조회가 실패했고 보여 줄 것이 하나도 없다 — 예약 전략이 있는지 **모른다**. */
  | 'failed'
  /** 조회는 실패했지만 저장본(또는 직전 응답)이 손에 있다 — 낡았을 수 있다. */
  | 'stale'
  /** 조회는 됐고, 예약한 전략이 정말 하나도 없다. */
  | 'empty'
  /** 조회가 됐고 목록이 있다. */
  | 'ready';

export interface ScheduledListInput {
  /** 조회를 한 번이라도 **끝냈는가**(성공·실패 무관). */
  attempted?: boolean;
  /** 마지막 조회가 **성공**했는가(목록이 비어 있어도 성공일 수 있다). */
  fetched?: boolean;
  /** 마지막 조회 실패 사유(서버가 준 문장). 없으면 붙이지 않는다. */
  errorText?: string | null;
  /** 지금 화면이 들고 있는 목록이 로컬 저장본인가. */
  fromCache?: boolean;
  /** 지금 화면이 들고 있는 전체 건수. */
  itemCount?: number;
}

export interface ScheduledListView {
  tone: ScheduledListTone;
  /** 탭 옆 `(n)` 을 **숫자로** 그려도 되는가. 세어 본 적이 없으면 안 그린다. */
  showCounts: boolean;
  /** 「전략이 없습니다」 라는 **계좌 사실** 문구를 써도 되는가. */
  showEmptyBox: boolean;
  /** 수치 대신 놓을 한 줄. 무엇을 해야 값이 나오는지 말한다. */
  notice: string | null;
  /** 상단 배너 문구(없으면 배너 자체를 안 그린다). */
  cacheHint: string | null;
}

const NOTICE_FAILED = '예약 전략 목록을 불러오지 못했습니다 — 아래로 당겨 다시 시도해주세요.';
const HINT_LOADING = '저장된 목록 표시 중 · 최신 상태로 갱신하는 중…';
const HINT_STALE = '저장된 목록입니다 · 최신 상태를 받지 못했습니다';

/** 사유가 있으면 괄호로 덧붙인다. 지어내지 않는다. */
function withReason(base: string, errorText?: string | null): string {
  const reason = (errorText ?? '').trim();
  return reason ? `${base} (${reason})` : base;
}

/**
 * ★'모른다' 를 '없다' 로 그리지 않는다★ 이 함수의 유일한 규칙이다.
 *
 * ★데이터가 플래그보다 우선★ 목록을 이미 들고 있으면 마지막 조회가 실패했어도
 * 그것으로 그린다 — 폴링 한 번이 끊겼다고 실제로 감시 중인 전략을 숨기지 않는다.
 * 대신 낡았을 수 있다는 말을 배너로 붙인다.
 */
export function scheduledListView(input: ScheduledListInput): ScheduledListView {
  const count = Math.max(0, Math.trunc(Number(input.itemCount ?? 0)) || 0);
  const attempted = input.attempted === true;
  const fetched = input.fetched === true;

  if (count > 0) {
    if (!fetched && attempted) {
      return {
        tone: 'stale',
        showCounts: true,
        showEmptyBox: false,
        notice: null,
        cacheHint: withReason(HINT_STALE, input.errorText),
      };
    }
    return {
      tone: 'ready',
      showCounts: true,
      showEmptyBox: false,
      notice: null,
      // 저장본을 띄운 채 아직 응답을 못 받은 구간에서만 '갱신하는 중' 이 맞다.
      cacheHint: input.fromCache === true && !fetched ? HINT_LOADING : null,
    };
  }

  if (fetched) {
    return {
      tone: 'empty',
      showCounts: true,
      showEmptyBox: true,
      notice: null,
      cacheHint: null,
    };
  }

  if (attempted) {
    return {
      tone: 'failed',
      showCounts: false,
      showEmptyBox: false,
      notice: withReason(NOTICE_FAILED, input.errorText),
      cacheHint: null,
    };
  }

  return {
    tone: 'loading',
    showCounts: false,
    showEmptyBox: false,
    notice: null,
    cacheHint: null,
  };
}

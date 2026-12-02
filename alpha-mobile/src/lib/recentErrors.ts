// recentErrors — 고객에게 떴다가 사라진 오류를 **다시 볼 수 있게** 담아 두는 자리 — 폰
// (2026-09-10, 조각 ⓑ-1″)
//
// ★지어낸 문제가 아니다 — 소스로 셌다★
// · 앞 회차(`7f2f4306a`)가 붙인 전역 오류 배너(`src/ui/GlobalErrorToast.tsx`)는
//   **9초 뒤 사라진다**(`AUTO_HIDE_MS`). 그 배너가 하는 말이
//   `GLOBAL_ERROR_REPORT_NOTE` — 「…설정 › 고객 지원 › 「오류신고·건의」에 남겨
//   주세요」다. 즉 **앱이 고객에게 시킨 일을 할 재료를 앱이 지우고 있었다.**
// · 오류 경계 화면(`AppErrorBoundary`)에는 [오류 내용 복사]가 있는데 배너 쪽에는
//   아무 기록도 남지 않았다(이 파일이 생기기 전 폰 `recentErrors` grep **0건**).
// · 게시판 글쓰기(`app/support.tsx`)의 본문 칸은 빈 `TextInput` 하나였다 —
//   붙여 넣을 것을 주는 자리 0곳.
//
// ★이 파일이 하는 일★ 담는 규칙과 「무엇을 적을지」만 정한다. 순수하다 — 시계는
// 밖에서 넣고, 화면은 모른다.
//
// ★PC 와 한 벌★ `alpha-desktop/src/lib/recentErrors.ts` 와 같은 규칙이다. 갈리는
// 것은 어디에 담긴 것인지 말하는 자리 하나뿐이다(PC → 「이 PC 에서」, 폰 → 「이
// 폰에서」). 같은 사실을 기기마다 다르게 설명하지 않는다.
//
// ★§178 — 없는 것을 말하지 않는다★
// · **서버로 보내지 않는다.** 이 앱에는 오류를 보내는 코드가 없다(`/api/track`
//   호출부 0건, 실측). 그러므로 화면도 「접수됐다」고 말하면 안 된다 — 여기 있는
//   것은 **이 폰에서** 뜬 것뿐이다.
// · 앱을 껐다 켜도 이제 **안 사라진다**(조각 ⓑ-1‴, `recentErrorsStore`). 담아 두는
//   곳은 이 폰뿐이고 7일이 지나면 버린다 — 그 사실을 화면이 그대로 적는다.
// · **되풀이를 지어서 세지 않는다.** 배너가 문지기(`createNoticeGate`)에 막혀
//   안 떴어도 실제로 일어난 일이므로 횟수는 올린다 — 대신 「몇 번 떴는가」가 아니라
//   「몇 번 일어났는가」라고 적는다.
// · 길이 제한에 걸려 뺀 것이 있으면 **뺐다고 적는다**(조용히 자르지 않는다).

import AsyncStorage from '@react-native-async-storage/async-storage';

import { createAsyncRecentErrorStore, type RecentErrorStore } from './recentErrorsStore';
import { CRASH_STATUS_ONLY_REASON, CRASH_TITLE } from './appCrashNotice';
import { GLOBAL_ERROR_TITLE } from './globalErrorNotice';
import { kstStampLabel } from './kstLabel';

/**
 * 담아 둔 줄의 문장을 **지금 버전이 쓰는 글자**로 올린다 (조각 ⓐ-1ᵃ¹′ᵃ²′ᵃ).
 *
 * ★지어낸 문제가 아니다★ 담긴 줄의 문장을 이번 것으로 맞추는 일(`adopt`)은 그 오류가
 * **또 났을 때만** 일어난다. 그래서 앱을 올린 뒤 **다시 안 나는** 오류는 「이 폰에
 * 담아 둔 오류」에 **옛 글자 그대로** 7일간 남았다. 바로 앞 회차(조각 ⓐ-1ᵃ¹″)가 사유
 * `(500)` 을 `서버에서 오류가 돌아왔습니다 (500)` 으로 고쳤으므로, 그 전에 담긴 줄은
 * 지금도 목록에서 **`(500)` 이라는 숫자 하나**로 읽힌다.
 *
 * ★오로지 우리가 적은 그 한 꼴만 올린다★ 앞이 우리 제목 둘(`CRASH_TITLE`·
 * `GLOBAL_ERROR_TITLE`) 중 하나이고 사유가 **정확히 `(세 자리 숫자)`** 일 때만이다.
 * 서버가 준 사유는 한 글자도 안 건드린다 — 괄호가 들어 있어도(`한도 초과 (일일 100건)`)
 * 전체가 그 꼴이 아니므로 안 걸린다. 열쇠도 안 건드린다(담는 규칙은 그대로다).
 *
 * ★PC 와 한 벌★ `alpha-desktop/src/lib/recentErrors.ts` 의 같은 이름 함수와 **같은
 * 글자**를 돌려준다(제목·사유 상수가 양쪽 다 한 벌이다).
 *
 * ★§178 — 없는 것을 지어내지 않는다★ 숫자는 그대로 남긴다. 더하는 것은 그 숫자가
 * 무엇이었는지 한 마디뿐이고, 그것은 지금 버전이 같은 오류에 실제로 적는 글자와 같다.
 */
export function upgradeStoredErrorText(text: string): string {
  if (typeof text !== 'string') return text;
  for (const title of [CRASH_TITLE, GLOBAL_ERROR_TITLE]) {
    const head = `${title} — `;
    if (!text.startsWith(head)) continue;
    const only = /^\((\d{3})\)$/.exec(text.slice(head.length));
    return only ? `${head}${CRASH_STATUS_ONLY_REASON} (${only[1]})` : text;
  }
  return text;
}

/** 한 사유당 한 줄. 같은 사유가 다시 나면 줄을 늘리지 않고 횟수·마지막 시각만 올린다. */
export type RecentError = {
  /**
   * 이 줄을 처음 담을 때 쓴 열쇠(`globalErrorNotice` 의 key).
   * ★같은 줄인지는 이제 열쇠가 아니라 `text` 로 가른다★ 열쇠는 갈리는데 고객이
   * 읽는 문장은 같은 일이 있어서다(조각 ⓐ-1ᵃ¹′ᵃ) — 이미 담긴 줄의 열쇠는 바꾸지
   * 않으므로 저장소에 있던 7일치가 딴 줄이 되지 않는다.
   */
  key: string;
  /** 고객이 읽는 문장. 배너에 떴던 것과 같은 글자다. */
  text: string;
  /** 처음 일어난 때(ms). */
  firstAtMs: number;
  /** 마지막으로 일어난 때(ms). */
  lastAtMs: number;
  /** 실제로 일어난 횟수(배너가 안 뜬 것도 센다). */
  count: number;
};

/**
 * 하루 종일 켜 두는 앱이라 한정한다. 넘치면 **오래된 것부터** 버린다.
 * ★세는 단위는 「고객이 읽는 문장」이다★ 스무 칸은 **서로 다른 오류 스무 가지**다.
 */
export const RECENT_ERRORS_LIMIT = 20;

export type RecentErrorLog = {
  /** 오류 하나를 담는다. 열쇠가 같거나 **문장이 같으면** 횟수를 올린다. */
  record: (key: string, text: string, nowMs: number) => void;
  /** **최근 것이 먼저**. 길이에 걸릴 때 최근 것을 지키려고 이 순서다. */
  list: () => RecentError[];
  clear: () => void;
  /**
   * 담아 둔 것을 저장소에서 읽어 온다. **딱 한 번만 읽는다** — 두 번 불러도 같은
   * 약속을 돌려준다. 저장소를 안 준 판에서는 곧바로 끝난다.
   *
   * ★폰은 왜 이 손잡이가 따로 필요한가★ PC(`localStorage`)는 담는 그 자리에서 읽어
   * 올 수 있지만 폰의 `AsyncStorage` 는 비동기다. `list()` 는 화면이 그리는 도중에
   * 부르는 자리라 기다릴 수 없으므로, **읽어 오는 일을 밖에서 기다리게** 한다.
   */
  hydrate: () => Promise<void>;
};

export type RecentErrorLogOptions = {
  /** 담아 둘 곳. 안 주면 예전과 한 글자도 다르지 않다(메모리에만 남는다). */
  store?: RecentErrorStore;
  /** 시계. 보관기간을 재는 데만 쓴다. */
  now?: () => number;
};

export function createRecentErrorLog(
  limit = RECENT_ERRORS_LIMIT,
  opts: RecentErrorLogOptions = {},
): RecentErrorLog {
  const byKey = new Map<string, RecentError>();
  /**
   * 고객이 읽는 문장 → 그 문장을 담고 있는 줄의 열쇠 (조각 ⓐ-1ᵃ¹′ᵃ).
   *
   * ★왜 있는가★ 열쇠는 갈리는데 문장은 같은 일이 실제로 일어난다(폰은 네트워크
   * 실패가 `Network request failed`(네이티브)·`Failed to fetch`(웹)로 오고
   * `TypeError`/`Error` 로도 갈리는데 `apiErrorText` 는 그 넷을 한 문장으로 모은다).
   * 이 표가 없으면 **같은 문장이 한도 20칸 중 두 칸 이상을 먹어** 고객이 어제 겪은
   * **다른** 오류가 먼저 밀려났다.
   */
  const byText = new Map<string, string>();
  const store = opts.store;
  const now = opts.now ?? (() => Date.now());
  /** 「지웠다」가 몇 번 있었는지. 읽어 오는 도중에 지워졌으면 읽은 것을 버린다. */
  let clearedTimes = 0;
  let hydrating: Promise<void> | null = null;
  /** 저장소를 읽는 중인가. 읽는 동안은 담아 두기를 미룬다(덮어쓰기 방지). */
  let loading = false;

  /** 새 줄을 놓는다. 문장 표도 함께 맞춘다(가리키던 열쇠가 없어졌으면 덮는다). */
  const place = (it: RecentError) => {
    byKey.set(it.key, it);
    byText.set(it.text, it.key);
  };

  /** 열쇠가 다르더라도 **고객이 읽는 문장이 같으면 같은 줄**이다. */
  const found = (key: string, text: string): RecentError | undefined => {
    const byOwnKey = byKey.get(key);
    if (byOwnKey) return byOwnKey;
    const alias = byText.get(text);
    return alias === undefined ? undefined : byKey.get(alias);
  };

  /**
   * 담긴 줄의 문장을 **고객이 방금 화면에서 읽은 글자**로 바꾼다.
   *
   * ★왜 바꾸나 (조각 ⓐ-1ᵃ¹′ᵃ²′)★ 담을 때 줄을 묶는 열쇠는 멈춘 화면 쪽이
   * `crash:<이름>: <메시지>` 로 **다듬기 전 원문**이라 앱을 올려도 그대로인데,
   * `text` 는 다듬은 문장이라 **다듬는 규칙이 바뀌면 갈린다.** 종전에는 `record` 가
   * 횟수·마지막 시각만 올리고 문장은 안 건드려서, 같은 오류가 또 나도 목록에는
   * **옛 버전의 문장**이 7일간 남았다 — 고객이 방금 배너에서 읽은 글자와 「이 폰에
   * 담아 둔 오류」의 글자가 서로 달랐다. `merge()` 는 이미 이번 것으로 덮고 있었으니
   * 같은 저장소를 두 손잡이가 서로 다른 규칙으로 다루고 있었다. **덮는 쪽으로
   * 맞춘다** — 화면이 지금 쓰는 글자가 고객이 읽는 글자다.
   *
   * ★그 문장을 이미 다른 줄이 갖고 있으면 거둬들인다 (조각 ⓐ-1ᵃ¹′ᵃ²)★ 문장 표는
   * 문장 하나에 줄 하나만 가리키므로, 덮기만 하면 나머지 한 줄이 어느 표에도 안
   * 걸린 채 한도 20칸 중 한 칸만 먹는다. 살아남는 열쇠는 **이번 실행이 실제로 담는
   * 열쇠**다.
   *
   * ★§178 — 지어내지 않는다★ 더하는 것은 거둬들인 줄에 실제로 적혀 있던 횟수뿐이고,
   * 처음은 가장 오래된 값·마지막은 가장 나중 값이다. **거둬들일 줄이 없으면 종전과
   * 한 글자도 다르지 않다.**
   */
  const adopt = (prev: RecentError, text: string) => {
    if (prev.text === text) return;
    const takenKey = byText.get(text);
    const taken =
      takenKey === undefined || takenKey === prev.key ? undefined : byKey.get(takenKey);
    if (byText.get(prev.text) === prev.key) byText.delete(prev.text);
    prev.text = text;
    if (taken) {
      prev.count += taken.count;
      if (taken.firstAtMs < prev.firstAtMs) prev.firstAtMs = taken.firstAtMs;
      if (taken.lastAtMs > prev.lastAtMs) prev.lastAtMs = taken.lastAtMs;
      byKey.delete(taken.key);
    }
    byText.set(text, prev.key);
  };

  /**
   * 넘치면 **오래된 것부터** 버린다(Map 은 넣은 순서를 지킨다).
   * ★세는 단위는 「문장」이다★ `byKey` 의 줄은 문장마다 하나이므로 한도 20은
   * 이제 **서로 다른 오류 스무 가지**를 뜻한다.
   */
  const trim = () => {
    while (byKey.size > limit) {
      const oldest = byKey.keys().next();
      if (oldest.done) break;
      const gone = byKey.get(oldest.value);
      byKey.delete(oldest.value);
      if (gone && byText.get(gone.text) === gone.key) byText.delete(gone.text);
    }
  };

  /**
   * ★읽어 오는 **중**에는 담아 두지 않는다★ 폰의 읽기는 비동기다. 그 사이에 오류가
   *   나서 곧바로 저장하면, **지난 실행의 기록을 아직 읽지도 않은 채 덮어쓴다** —
   *   고치려던 것(앱을 껐다 켜도 남는 것)이 바로 그 자리에서 무너진다. 읽기가
   *   끝나면 합친 결과를 그때 한 번 담는다(`hydrate` 의 `finally`).
   */
  const persist = () => {
    if (!store) return;
    if (loading) return;
    try {
      void store.save([...byKey.values()]);
    } catch {
      // 담아 두기는 부수적이다. 실패해도 이번 실행의 기록은 메모리에 그대로 있다.
    }
  };

  /**
   * 읽어 온 것과 **이미 이 실행에서 담긴 것**을 합친다.
   * ★덮지 않는다★ 폰은 읽어 오는 사이에도 오류가 날 수 있다. 그때 읽은 것으로
   *   통째로 갈아 끼우면 방금 일어난 오류가 사라지고, 반대로 무시하면 지난 실행의
   *   기록이 사라진다 — 같은 열쇠는 **횟수를 더하고** 처음/마지막 시각을 넓힌다.
   */
  const merge = (loaded: RecentError[]) => {
    const live = [...byKey.values()];
    byKey.clear();
    byText.clear();
    // 읽어 온 것을 먼저 놓고, 이번 실행 것을 뒤에 들인다 — 뒤에 든 것이 **최근 자리**다.
    // 문장이 같으면 여기서 한 줄로 모이므로, 이미 담겨 있던 7일치에 갈린 줄이 있어도
    // 한도 20칸이 문장 스무 가지를 뜻하게 된다(조각 ⓐ-1ᵃ¹′ᵃ).
    for (const it of loaded) {
      // 담긴 문장이 옛 버전 글자면 **지금 글자로 올려서** 들인다(조각 ⓐ-1ᵃ¹′ᵃ²′ᵃ).
      // 올린 문장이 이미 다른 줄에 있으면 아래 합치기가 한 줄로 모은다.
      const text = upgradeStoredErrorText(it.text);
      const prev = found(it.key, text);
      if (!prev) {
        place(text === it.text ? { ...it } : { ...it, text });
        continue;
      }
      prev.count += it.count;
      if (it.firstAtMs < prev.firstAtMs) prev.firstAtMs = it.firstAtMs;
      if (it.lastAtMs > prev.lastAtMs) prev.lastAtMs = it.lastAtMs;
      byKey.delete(prev.key);
      byKey.set(prev.key, prev);
    }
    for (const it of live) {
      const prev = found(it.key, it.text);
      if (!prev) {
        place(it);
        continue;
      }
      prev.count += it.count;
      if (it.firstAtMs < prev.firstAtMs) prev.firstAtMs = it.firstAtMs;
      if (it.lastAtMs > prev.lastAtMs) prev.lastAtMs = it.lastAtMs;
      // 문장은 **이번 실행 것**을 쓴다 — 고객이 방금 화면에서 본 글자다.
      // (덮을 때 그 문장의 임자가 이미 있으면 거둬들이는 일까지 `adopt` 가 한다.)
      adopt(prev, it.text);
      byKey.delete(prev.key);
      byKey.set(prev.key, prev);
    }
    trim();
  };

  /**
   * 저장소에 담아 둔 7일치를 **한 번만** 읽어 와 지금 메모리에 합친다.
   *
   * ★`record` 도 이것을 부른다★ 안 부르면 담는 일이 곧 **지우는 일**이 된다 —
   *   `persist` 는 「지금 메모리에 있는 것」을 저장소에 **통째로 덮어쓰므로**,
   *   읽어 오기 전에 한 건을 담으면 그 한 건만 남고 나머지가 사라진다.
   */
  const hydrate = (): Promise<void> => {
    if (hydrating) return hydrating;
    if (!store) {
      hydrating = Promise.resolve();
      return hydrating;
    }
    const startedAfter = clearedTimes;
    loading = true;
    hydrating = (async () => {
      try {
        let loaded: RecentError[] = [];
        try {
          loaded = await store.load(now());
        } catch {
          loaded = [];
        }
        // 읽어 오는 사이에 고객이 지웠으면 읽은 것을 되살리지 않는다.
        if (clearedTimes !== startedAfter) return;
        if (loaded.length > 0) merge(loaded);
      } finally {
        // 읽는 동안 미뤄 둔 것을 여기서 한 번에 담는다 — 읽기 성공/실패·지움
        // 어느 쪽이든 **지금 메모리에 있는 것**이 저장소에 그대로 적힌다.
        loading = false;
        persist();
      }
    })();
    return hydrating;
  };

  return {
    record(key, text, nowMs) {
      // ★담기 전에 「읽어 오기」를 먼저 걸어 둔다★ 이것이 없으면 아래 `persist` 가
      //   저장소를 **이번 한 건으로 덮어써** 담아 둔 7일치를 지운다. 앱이 켜지며
      //   바로 멈춘 회(오류 화면이 배너 대신 서서 `hydrate` 를 부른 자리가 0곳인 회)가
      //   실제로 그 회다. 걸어 두면 `loading` 이 곧바로 켜져 `persist` 가 미뤄지고,
      //   읽어 온 7일치에 이번 것이 합쳐진 뒤(`merge`) 한 번에 담긴다.
      //   이미 다 읽어 온 뒤라면 아무 일도 하지 않는다(같은 약속을 돌려준다).
      void hydrate();
      // 열쇠가 갈려도 **문장이 같으면 그 줄**이다 — 담긴 줄의 열쇠는 그대로 둔다
      // (이미 담아 둔 7일치가 딴 줄이 되지 않게).
      const prev = found(key, text);
      if (prev) {
        prev.count += 1;
        prev.lastAtMs = nowMs;
        // 문장은 **이번에 고객이 본 글자**로 맞춘다 — 열쇠로 찾았을 때만 갈릴 수 있다
        // (문장으로 찾았으면 이미 같은 글자다). 조각 ⓐ-1ᵃ¹′ᵃ²′.
        adopt(prev, text);
        // 최근 것이 앞에 서도록 자리를 다시 잡는다(Map 은 넣은 순서를 지킨다).
        byKey.delete(prev.key);
        byKey.set(prev.key, prev);
        persist();
        return;
      }
      place({ key, text, firstAtMs: nowMs, lastAtMs: nowMs, count: 1 });
      trim();
      persist();
    },
    list() {
      return [...byKey.values()].reverse();
    },
    clear() {
      // 지웠다가 저장소에서 되살아나면 고객은 「안 지워졌다」고 본다.
      clearedTimes += 1;
      byKey.clear();
      byText.clear();
      persist();
    },
    hydrate,
  };
}

/**
 * 앱 전체가 함께 쓰는 하나. 듣는 자리(`installGlobalErrorNotice`)와 오류 경계
 * (`AppErrorBoundary`)가 채운다. **이 폰에 담아 둔다** — 앱을 껐다 켜도 사라지지
 * 않는다(보관 규칙은 `recentErrorsStore` 에 적혀 있다).
 */
export const recentErrors: RecentErrorLog = createRecentErrorLog(RECENT_ERRORS_LIMIT, {
  store: createAsyncRecentErrorStore(AsyncStorage),
});

/**
 * ★목록이 같은 문장을 여러 줄로 보여 주고 있었다 (조각 ⓐ-1ᵃ¹′)★
 *
 * ★실측 — 추측 0건, 담는 자리의 열쇠 규칙을 셌다★ 담을 때 줄을 묶는 열쇠는 두
 * 갈래에서 온다:
 *  · 배너(`globalErrorNotice`) — `key` 가 **다듬은 사유 그대로**다. 문장 하나에 줄
 *    하나라 여기서는 갈리지 않는다.
 *  · 멈춘 화면(`crashLogEntry:207`) — `key` 는 `crash:<이름>: <메시지>` 로 **다듬기
 *    전 원문**인데 `text` 는 다듬은 문장이다.
 *
 * ★폰에서 실제로 겹치는 갈래★ 앞 회차(`23d3fc272`)가 센 대로, 이 앱이 던지는 꼴
 * (`API Error: <코드> — <사유>`)에는 **경로가 없어** 경로를 버리는 갈래가 일어나지
 * 않는다. 그래도 ① 네트워크 실패가 `Network request failed`(네이티브) ·
 * `Failed to fetch`(웹) · `Load failed` 를 **하나의** `NETWORK_FAIL_TEXT` 로 모으고
 * (`appCrashNotice.ts:218`), 같은 실패가 `TypeError` 로도 `Error` 로도 오므로
 * **서로 다른 열쇠가 같은 문장이 되는 일은 일어난다.** Expo 는 네이티브·웹 둘 다
 * 도므로 한 폰에서 두 문구가 다 나온다.
 *
 * 그래서 고객이 「오류신고·건의」 글쓰기의 [본문에 붙이기] 를 누르거나 설정의
 * 「이 폰에 담아 둔 오류」를 열면 **똑같은 문장이 두 줄**로 나오고, 되풀이가 아니라
 * 각각 한 번씩인 것처럼 보였다(횟수 1 이면 `line()` 이 아무 말도 안 한다). 멈춘
 * 화면은 이미 문장으로 모아 세므로(`crashRepeatCount`) 거기서 읽은 「2번째」와
 * 목록의 숫자가 **서로 어긋났다.**
 *
 * ★담는 규칙은 0줄 건드린다★ 열쇠를 바꾸면 이 폰에 이미 담긴 7일치
 * (`recentErrorsStore`)가 통째로 딴 줄이 되고 PC 와도 갈린다. 고칠 자리는 **보여
 * 주는 쪽**이다 — 화면이 「이 오류」라고 부르는 것은 고객이 읽는 그 문장이다.
 *
 * ★§178 — 지어내지 않는다★
 * · 주어진 순서를 지킨다. 목록은 **최근 것이 먼저**라, 모인 줄은 그 문장을 가장
 *   최근에 본 자리에 선다.
 * · 횟수가 숫자가 아닌 줄은 **1로 세지 않는다**. 모아도 쓸 수 있는 값이 하나도
 *   없으면 원래 값을 **그대로 둔다**(0 이라고 우기지 않는다).
 * · 시각도 숫자가 아니면 버리지 않고 **읽을 수 있는 쪽을 남긴다**.
 * · 줄이 하나뿐이면 **종전과 같은 값**이다.
 *
 * ★PC 와 한 벌★ `alpha-desktop/src/lib/recentErrors.ts` 의 같은 이름 함수와 같은
 * 규칙이다. 모인 줄의 `key` 는 그 문장을 가장 최근에 담은 줄의 열쇠이므로, 이
 * 결과로 저장소를 고치면 안 된다 — 보여 주기·세기 전용이다.
 */
export function mergeRecentErrorsByText(
  items: readonly RecentError[] | null | undefined,
): RecentError[] {
  if (!items) return [];
  /** 쓸 수 있는 횟수만 센다. 아니면 0 — 모르는 값을 1로 세지 않는다. */
  const times = (n: unknown): number =>
    typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  const at = new Map<string, RecentError>();
  const out: RecentError[] = [];
  for (const it of items) {
    if (!it) continue;
    const kept = at.get(it.text);
    if (!kept) {
      const copy = { ...it };
      at.set(it.text, copy);
      out.push(copy);
      continue;
    }
    const sum = times(kept.count) + times(it.count);
    // 둘 다 못 읽을 값이면 원래 값을 그대로 둔다(0 이라고 적지 않는다).
    if (sum > 0) kept.count = sum;
    if (Number.isFinite(it.firstAtMs)) {
      kept.firstAtMs = Number.isFinite(kept.firstAtMs)
        ? Math.min(kept.firstAtMs, it.firstAtMs)
        : it.firstAtMs;
    }
    if (Number.isFinite(it.lastAtMs)) {
      kept.lastAtMs = Number.isFinite(kept.lastAtMs)
        ? Math.max(kept.lastAtMs, it.lastAtMs)
        : it.lastAtMs;
    }
  }
  return out;
}

/**
 * 「최근 오류 n건」 한 줄. 담긴 것이 없으면 `null` — 화면은 그 줄을 **안 그린다**.
 *
 * ★건수와 횟수를 가른다★ 서로 다른 사유가 몇 가지인지와, 그것이 모두 몇 번
 * 일어났는지는 다른 값이다. 같은 사유가 되풀이됐을 때만 뒤쪽을 덧붙인다.
 */
export function recentErrorSummary(items: RecentError[]): string | null {
  if (items.length === 0) return null;
  const times = items.reduce((sum, it) => sum + it.count, 0);
  if (times > items.length) return `최근 오류 ${items.length}건 · 모두 ${times}번 일어났습니다`;
  return `최근 오류 ${items.length}건`;
}

/**
 * 어디에 있는 기록인지 그대로 적는다 — 서버에 있는 것이 아니다.
 * ★얼마나 남는지까지 적는다★ 앞 문구는 「앱을 끄면 사라집니다」였는데, 이제 안
 * 사라진다. 거짓이 된 말을 그대로 두지 않는다(§178).
 */
export const RECENT_ERRORS_WHERE =
  '이 폰에서 알림으로 떴던 오류입니다. 서버로 보내진 적이 없어 붙이지 않으면 운영자는 볼 수 없습니다. 이 폰에만 7일간 남습니다.';

export type RecentErrorBlock = {
  /** 본문에 붙일 원문. 담을 게 없으면 빈 문자열. */
  text: string;
  /** 길이 제한 때문에 뺀 건수. */
  omitted: number;
};

// ★`toLocaleString` 을 쓰지 않는다★ Hermes 는 ICU 없이 빌드되면 로케일을 무시하고
//   제각각으로 적는다. 게시판에 붙는 글자라 기기마다 갈리면 안 된다.
// ★기기 시간대로 찍지도 않는다(2026-09-24)★ 이 글자는 `recentErrorBlock` 으로
//   **오류신고 글 본문에 실려 운영자에게 간다**(`app/support.tsx`). 운영자는 KST 로
//   보는데 종전에는 `getHours()` 라 폰 시간대를 그대로 따랐고, **어느 시간대인지
//   한 글자도 안 적혀 있었다** — KST 가 아닌 폰의 고객은 같은 오류를 운영자와 다른
//   시각으로 부르면서 어긋난 줄도 몰랐다. PC 는 이미 KST 로 못 박아 적는다
//   (`alpha-desktop/src/lib/scheduledFailAt.kstStampLabel`) — 같은 글자를 쓴다.
function stamp(ms: number): string {
  return kstStampLabel(ms);
}

/** 「몇 번 일어났는가」는 실제로 되풀이됐을 때만 적는다(1번이면 아무 말 안 한다). */
function line(it: RecentError, fmt: (ms: number) => string): string {
  const at = fmt(it.lastAtMs);
  const head = at ? `- [${at}] ` : '- ';
  if (it.count <= 1) return `${head}${it.text}`;
  const first = fmt(it.firstAtMs);
  const span = first && first !== at ? `, 처음 ${first}` : '';
  return `${head}${it.text} (${it.count}번 일어남${span})`;
}

/** 줄바꿈 하나. 파일에 직접 적으면 편집 도중 깨지기 쉬워 상수로 둔다. */
const NL = '\n';

export const RECENT_ERRORS_HEADING = '--- 이 폰에서 최근에 뜬 오류 ---';

/**
 * 본문에 붙일 덩어리를 만든다. `maxChars` 안에 **온전한 줄만** 담고, 못 담은 건수는
 * 마지막에 사실대로 적는다(중간에서 잘라 놓고 아무 말 안 하지 않는다).
 */
export function recentErrorBlock(
  items: RecentError[],
  maxChars = 2_000,
  fmt: (ms: number) => string = stamp,
): RecentErrorBlock {
  if (items.length === 0) return { text: '', omitted: 0 };

  const lines = items.map((it) => line(it, fmt));

  // 1차 — 「뺐다」는 줄 없이 담아 본다. 다 담기면 그 줄은 애초에 필요 없다.
  const first = fit(lines, maxChars, 0);
  if (first.omitted === 0) {
    return { text: [RECENT_ERRORS_HEADING, ...first.kept].join(NL), omitted: 0 };
  }

  // 2차 — 뺀 것이 생겼으니 그 사실을 적을 자리를 **먼저 떼어 두고** 다시 담는다.
  //       (자리를 안 떼면 그 한 줄 때문에 `maxChars` 를 넘긴다.)
  const noteRoom = omittedNote(items.length).length + 1;
  const second = fit(lines, maxChars, noteRoom);
  if (second.kept.length === 0) return { text: '', omitted: items.length };
  return {
    text: [RECENT_ERRORS_HEADING, ...second.kept, omittedNote(second.omitted)].join(NL),
    omitted: second.omitted,
  };
}

/** 앞(=최근)에서부터 온전한 줄만 담는다. 한 줄이 안 들어가도 뒤의 짧은 줄은 담는다. */
function fit(
  lines: string[],
  maxChars: number,
  reserved: number,
): { kept: string[]; omitted: number } {
  const kept: string[] = [];
  let used = RECENT_ERRORS_HEADING.length + reserved;
  let omitted = 0;
  for (const l of lines) {
    if (used + l.length + 1 > maxChars) {
      omitted += 1;
      continue;
    }
    kept.push(l);
    used += l.length + 1;
  }
  return { kept, omitted };
}

function omittedNote(n: number): string {
  return `(길이 제한으로 오래된 ${n}건은 빠졌습니다)`;
}

/**
 * 이미 쓰던 글 뒤에 덩어리를 잇는다. 고객이 적어 둔 글은 **한 글자도 안 지운다**.
 * 붙일 것이 없으면 원문 그대로 돌려준다.
 */
export function appendRecentErrorBlock(content: string, block: string): string {
  if (!block) return content;
  const base = content.replace(/\s+$/, '');
  return base ? `${base}\n\n${block}\n` : `${block}\n`;
}

/**
 * 「지우기」를 누르면 되묻는 한 줄. 담긴 것이 없으면 `null` — 지울 것이 없으면
 * 손잡이 자체를 안 그린다.
 *
 * ★되돌릴 수 없다는 것을 숨기지 않는다(§178)★ 이 기록은 **서버에 없다**(보내는
 * 코드가 이 앱에 0건). 그러므로 여기서 지우면 운영자도 고객도 다시 볼 길이 없다.
 * 「휴지통으로 갑니다」 같은 말을 지어내지 않는다.
 *
 * ★PC 와 한 벌★ `alpha-desktop/src/lib/recentErrors.ts` 의 같은 이름 함수와 같은
 * 사실을 말한다. 갈리는 것은 기기를 가리키는 말(이 폰 / 이 PC)뿐이다 —
 * `RECENT_ERRORS_WHERE` 가 이미 그렇게 갈라 적고 있다.
 */
export function recentErrorClearConfirm(items: RecentError[]): string | null {
  if (items.length === 0) return null;
  return `오류 ${items.length}건을 이 폰에서 지웁니다. 서버에 없는 기록이라 지우면 다시 볼 수 없습니다.`;
}

/**
 * 지운 뒤에 남길 한 줄. 지운 것이 없으면 `null`.
 *
 * ★이미 본문에 붙인 것까지 지웠다고 하지 않는다★ `clear()` 가 비우는 것은 담아 둔
 * 곳뿐이고, 고객이 본문에 붙여 둔 글자는 그대로 있다. 그대로 접수하면 운영자에게
 * 간다 — 그 사실을 적어 두지 않으면 「지웠으니 안 갈 것」이라 읽는다.
 */
export function recentErrorClearedNote(cleared: number, attached: boolean): string | null {
  if (cleared <= 0) return null;
  const head = `이 폰에 담아 둔 오류 ${cleared}건을 지웠습니다.`;
  if (!attached) return head;
  return `${head} 본문에 이미 붙인 내용은 그대로 있습니다 — 함께 접수하지 않으려면 본문에서 지워 주세요.`;
}

/**
 * 설정 화면 줄의 오른쪽에 적을 값 (조각 ⓑ-3ᵇ).
 *
 * ★여기서는 담긴 것이 없어도 적는다★ 글쓰기 칸의 「최근 오류」는 **붙일 것이 있을
 * 때만** 그리는 자리라 없으면 안 그리는 것이 맞다. 그런데 설정은 「내 폰에 무엇이
 * 담겨 있나」를 **보러 오는** 자리다 — 여기서 줄을 안 그리면 고객은 「없다」와
 * 「이 앱은 그런 것을 안 보여 준다」를 구별할 수 없다. 「없음」도 답이다.
 */
export function recentErrorStoredValue(items: RecentError[]): string {
  if (items.length === 0) return '없음';
  return `${items.length}건`;
}

/**
 * 담긴 것이 없을 때 하는 말. 「없다」로 끝내지 않고 **무엇이 담기게 되는지**까지
 * 적는다 — 설정에 이 줄이 왜 있는지 알 수 없으면 없는 것과 같다.
 * ★§178★ 서버로 보내지 않는다는 사실을 여기서도 그대로 적는다.
 */
export const RECENT_ERRORS_NONE =
  '이 폰에 담아 둔 오류 기록이 없습니다. 오류 알림이 뜨면 이 폰에만 7일간 담아 둡니다 — 서버로 보내지 않습니다.';

/**
 * 설정에서 열어 볼 본문. **몇 건인지가 아니라 무엇이 담겨 있는지**를 보여 준다.
 *
 * ★왜 건수만으로는 모자란가★ 이 조각이 고치는 것은 「글을 쓸 생각이 없는 고객이
 * 제 폰에 무엇이 담겨 있는지 볼 길이 없다」는 것이다. 「3건」만 적으면 그 셋이
 * 무엇인지는 여전히 글쓰기로 들어가야만 볼 수 있다.
 *
 * ★잘랐으면 잘랐다고 적는다★ 줄을 고르는 일은 `recentErrorBlock` 이 이미 그렇게
 * 한다 — 그대로 쓴다(같은 규칙을 두 번 적지 않는다).
 */
export function recentErrorSettingsBody(
  items: RecentError[],
  maxChars = 1_200,
  fmt?: (ms: number) => string,
): string {
  if (items.length === 0) return RECENT_ERRORS_NONE;
  const block = fmt ? recentErrorBlock(items, maxChars, fmt) : recentErrorBlock(items, maxChars);
  // 한 줄도 못 담을 만큼 길면 **담긴 것이 없다고 하지 않는다** — 있는데 여기 못 적는
  // 것뿐이므로 그대로 적고, 온전히 볼 수 있는 자리를 가리킨다.
  if (!block.text) {
    return `오류 ${items.length}건이 담겨 있습니다. 한 건도 여기에 다 적을 수 없을 만큼 길어, 「오류신고·건의」 글쓰기에서 [본문에 붙이기] 로 확인해 주세요.\n\n${RECENT_ERRORS_WHERE}`;
  }
  return `${block.text}\n\n${RECENT_ERRORS_WHERE}`;
}

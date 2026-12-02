// 화면 밖으로 샌 오류를 **듣는** 자리 — 폰 (2026-09-10, 조각 ⓑ-1)
//
// 무엇을 말할지는 전부 `globalErrorNotice.ts`(순수)에 있다. 여기서는 듣고 넘긴다.
// `react-native` 를 import 하지 않는다 — 그래야 vitest(node)에서 그대로 잴 수 있고,
// 듣는 통로 두 개를 밖에서 갈아 끼울 수 있다.
//
// ★PC 와 배선이 다르다★ React Native 에는 `window.onerror` 도
// `unhandledrejection` 이벤트도 없다. 대신 두 곳이다:
//  ⑴ `global.ErrorUtils.setGlobalHandler` — 핸들러·`setTimeout` 안에서 던져진 오류.
//  ⑵ 거절(rejection) 추적기 — `.catch` 없이 샌 promise.
//     ★운영 빌드에서는 이게 아예 꺼져 있다★ RN 0.76 의
//     `Libraries/Core/polyfillPromise.js:33` 은 `__DEV__` 일 때만
//     `HermesInternal.enablePromiseRejectionTracker(...)` 를 부른다. 그래서 켜는 일도
//     여기서 한다.
//
// ★기존 동작을 뺏지 않는다★
// · `ErrorUtils` 의 **먼저 있던 핸들러를 그대로 이어 부른다.** 치명 오류의 처리
//   (네이티브 크래시 보고 등)를 이 파일이 바꾸지 않는다. 알리기가 먼저다 — 이어
//   부른 쪽이 앱을 끝낼 수 있기 때문이다.
// · 거절 추적기를 켜면 개발 빌드의 LogBox 노란 상자를 대신하게 된다. 그래서
//   `console.warn` 으로 RN 이 쓰던 것과 같은 문장을 남긴다 — 개발자가 보던 줄이
//   사라지지 않게.

import { globalErrorNotice, createNoticeGate, type NoticeGate } from './globalErrorNotice';
import { recentErrors, type RecentErrorLog } from './recentErrors';

type GlobalErrorHandler = (err: unknown, isFatal?: boolean) => void;

export type ErrorUtilsLike = {
  getGlobalHandler?: () => GlobalErrorHandler | undefined | null;
  setGlobalHandler: (handler: GlobalErrorHandler) => void;
};

export type RejectionTrackerOptions = {
  allRejections: boolean;
  onUnhandled: (id: unknown, rejection: unknown) => void;
  onHandled: (id: unknown) => void;
};

/** Hermes 의 `enablePromiseRejectionTracker` 와 같은 모양. */
export type EnableRejectionTracker = (options: RejectionTrackerOptions) => void;

type Options = {
  /** 화면에 알리는 방법. 이 앱에는 전역 토스트가 없어 **반드시 넣는다.** */
  notify: (text: string, warning: string) => void;
  /** 시계. 기본은 `Date.now`. */
  now?: () => number;
  /** 되풀이 묶기. 기본은 같은 사유 60초·서로 다른 사유 2초 간격. */
  gate?: NoticeGate;
  /** 기본은 `globalThis.ErrorUtils`. 없으면 그 통로만 건너뛴다. */
  errorUtils?: ErrorUtilsLike | null;
  /** 기본은 `globalThis.HermesInternal.enablePromiseRejectionTracker`. */
  enableRejectionTracker?: EnableRejectionTracker | null;
  /** 콘솔에 남기는 방법(테스트에서 갈아 끼운다). 기본은 `console.warn`. */
  warn?: (message: string) => void;
  /** 사라진 배너를 다시 볼 수 있게 담아 두는 곳. 기본은 앱 공용 하나. */
  log?: RecentErrorLog;
};

function defaultErrorUtils(): ErrorUtilsLike | null {
  const eu = (globalThis as { ErrorUtils?: unknown }).ErrorUtils as ErrorUtilsLike | undefined;
  return eu && typeof eu.setGlobalHandler === 'function' ? eu : null;
}

function defaultRejectionTracker(): EnableRejectionTracker | null {
  const hermes = (globalThis as { HermesInternal?: unknown }).HermesInternal as
    | { enablePromiseRejectionTracker?: EnableRejectionTracker }
    | undefined;
  const fn = hermes?.enablePromiseRejectionTracker;
  return typeof fn === 'function' ? fn.bind(hermes) : null;
}

/**
 * 두 귀를 붙인다. 되돌려 주는 함수를 부르면 다시 뗀다.
 *
 * ★거절 추적기는 «끄는» 길이 없다★ Hermes 에는 disable 이 없다. 그래서 뗄 때는
 * 우리 쪽을 **말하지 않는 상태**로 돌린다(추적 자체는 남는다 — 정직하게 적는다).
 */
export function installGlobalErrorNotice(opts: Options): () => void {
  const now = opts.now ?? (() => Date.now());
  const gate = opts.gate ?? createNoticeGate();
  const warn = opts.warn ?? ((m: string) => console.warn(m));
  const log = opts.log ?? recentErrors;
  const errorUtils = opts.errorUtils === undefined ? defaultErrorUtils() : opts.errorUtils;
  const enableTracker =
    opts.enableRejectionTracker === undefined
      ? defaultRejectionTracker()
      : opts.enableRejectionTracker;

  let stopped = false;

  const announce = (err: unknown) => {
    if (stopped) return;
    const notice = globalErrorNotice(err);
    if (!notice) return;
    // ★문지기보다 **먼저** 담는다★ 배너가 안 떠도 일어난 것은 일어난 것이다.
    //   고객이 게시판에 옮겨 적을 때 「몇 번 일어났는지」가 사라지면 안 된다.
    //   담다가 터져도 알림까지 죽이지 않는다.
    try {
      log.record(notice.key, notice.text, now());
    } catch {
      /* 기록은 부수적이다 — 알리기를 막지 않는다 */
    }
    if (!gate(notice.key, now())) return;
    try {
      opts.notify(notice.text, notice.warning);
    } catch {
      /* 알리다가 또 터지면 여기서 멈춘다 — 오류 알림이 오류를 낳게 두지 않는다 */
    }
  };

  // ⑴ 던져진 오류
  let restoreHandler: (() => void) | null = null;
  if (errorUtils) {
    const prev =
      typeof errorUtils.getGlobalHandler === 'function' ? errorUtils.getGlobalHandler() : null;
    const handler: GlobalErrorHandler = (err, isFatal) => {
      announce(err);
      // ★먼저 있던 처리를 그대로 이어 부른다★ 치명 오류를 우리가 삼키면 크래시
      //   보고가 사라진다. 이어 부르다 터져도 우리 쪽은 이미 알린 뒤다.
      if (typeof prev === 'function') {
        try {
          prev(err, isFatal);
        } catch {
          /* 이전 핸들러의 실패까지 우리가 되풀이해 알리지는 않는다 */
        }
      }
    };
    errorUtils.setGlobalHandler(handler);
    restoreHandler = () => {
      if (typeof prev === 'function') errorUtils.setGlobalHandler(prev);
    };
  }

  // ⑵ 샌 거절
  if (enableTracker) {
    try {
      enableTracker({
        allRejections: true,
        onUnhandled: (id, rejection) => {
          if (stopped) return;
          // RN 이 운영 빌드에서 쓰던 것과 같은 문장 — 개발자가 보던 줄을 뺏지 않는다.
          let detail = '';
          try {
            const anyR = rejection as { message?: unknown } | null;
            detail =
              anyR && typeof anyR === 'object' && anyR.message != null
                ? String(anyR.message)
                : String(rejection);
          } catch {
            detail = '';
          }
          try {
            warn(`Possible unhandled promise rejection (id: ${String(id)}):\n${detail}`);
          } catch {
            /* 콘솔이 막힌 환경에서도 알리기는 이어 간다 */
          }
          announce(rejection);
        },
        // ★뒤늦게 잡힌 거절을 다시 떠들지 않는다★ 이미 띄운 토스트를 거둘 길이
        //   없으므로, 여기서 할 수 있는 정직한 일은 아무 말도 안 하는 것뿐이다.
        onHandled: () => {},
      });
    } catch {
      /* 추적기를 못 켜면 그 통로만 없다 — 던져진 오류 쪽은 그대로 듣는다 */
    }
  }

  return () => {
    stopped = true;
    if (restoreHandler) restoreHandler();
  };
}

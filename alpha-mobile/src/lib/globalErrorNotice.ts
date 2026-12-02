// 화면 **밖에서** 샌 오류를 고객에게 알리는 규칙 — 폰 (2026-09-10, 조각 ⓑ-1)
//
// ★지어낸 문제가 아니다 — 소스로 셌다★
// · 앞 회차가 붙인 `AppErrorBoundary`(커밋 `374044afe`)는 **렌더 중** 오류만 잡는다.
//   버튼 핸들러·`setTimeout`·await 밖으로 샌 거절(rejection)은 경계에 안 걸린다.
// · 그 샌 것을 듣는 곳이 이 앱에 **0곳**이었다(`ErrorUtils` grep 0건, 실측).
// · ★폰은 PC 보다 더 조용하다★ `node_modules/react-native/Libraries/Core/
//   polyfillPromise.js:33` 을 읽어 확인한 그대로, RN 0.76 은 거절 추적기를
//   **`__DEV__` 일 때만** 켠다. 운영 빌드(Hermes)에서는 `.catch` 없이 샌 거절이
//   콘솔에도 안 찍히고 **완전히 사라진다** — 고객은 버튼을 눌러도 아무 일이 없는
//   화면만 본다.
//
// ★이 파일이 하는 일★ 「알릴지 말지」와 「무엇을 말할지」만 정한다. 듣기는
// `installGlobalErrorNotice.ts`, 그리기는 `src/ui/GlobalErrorToast.tsx` 가 한다.
// 순수 함수라 화면 없이 못박을 수 있다.
//
// ★PC 와 한 벌★ `alpha-desktop/src/lib/globalErrorNotice.ts` 와 같은 규칙이다.
// 제목은 **글자까지 같다** — 같은 사고를 기기마다 다르게 설명하지 않는다.
// 갈리는 것 하나: 게시판으로 가는 길 이름이 폰에서는 「설정 › 고객 지원 ›
// 오류신고·건의」다(`app/settings.tsx` → `app/support.tsx`, 실측).
//
// ★§178 — 모르는 것은 적지 않는다★
// · 사유를 못 뽑으면 사유 줄 없이 **실패했다는 사실만** 적는다("알 수 없는 오류"로
//   빈칸을 채우지 않는다).
// · **접수되었다고 말하지 않는다.** 이 앱은 오류를 서버로 보내지 않는다
//   (`sendBeacon`·`/api/track` 호출부 0건, 실측 — 이 항목의 ⓒ 가 그 자리다).
// · **매매가 멈췄다고도, 멀쩡하다고도 단정하지 않는다.** 이 자리가 아는 것은
//   「방금 하던 일 하나가 실패했다」뿐이다.

import { crashReason } from './appCrashNotice';

/** 사유를 못 뽑았을 때도 이 한 줄은 사실이다 — 무언가 하나가 실패했다. */
export const GLOBAL_ERROR_TITLE = '작업 중 오류가 나서 멈췄습니다';

/** ★"접수되었습니다" 라고 하지 않는다(§178)★ 보내는 코드가 없다. */
export const GLOBAL_ERROR_REPORT_NOTE =
  '이 오류는 자동으로 접수되지 않습니다 — 같은 일이 되풀이되면 설정 › 고객 지원 › 「오류신고·건의」에 남겨 주세요.';

/**
 * 알리지 **않을** 오류인지 본다. 알리지 않으면 그 사유를 돌려준다(테스트가 읽는다).
 *
 * ★고객이 겪은 실패가 아닌 것만 거른다★ 잡음을 줄이려고 진짜 실패를 삼키면
 * 이 조각이 고치려던 「조용히 사라짐」을 그대로 되풀이하는 셈이다.
 *
 * ★PC 에 있던 ResizeObserver 거르기는 여기 없다★ 폰에는 그 API 자체가 없다
 * (`ResizeObserver` grep 0건). 날 수 없는 오류를 거르는 코드는 적지 않는다.
 */
export function ignoreGlobalErrorReason(err: unknown): string | null {
  const anyErr = err as { name?: unknown; message?: unknown } | null | undefined;
  const name = anyErr && typeof anyErr === 'object' ? String(anyErr.name ?? '') : '';
  let message = '';
  try {
    message =
      anyErr && typeof anyErr === 'object' ? String(anyErr.message ?? '') : String(err ?? '');
  } catch {
    message = '';
  }

  // ⑴ 우리가 **일부러 끊은** 요청. `src/api/client.ts:95` 의 `timedFetch` 가 시간초과에
  //    `ctl.abort()` 하고, `requestResend.ts` 가 그 `AbortError` 를 잡아 한 번 더 보낸다.
  //    고객이 시킨 일이 실패한 게 아니라 **우리가 취소한 것**이다.
  //    ★이름이 남아 있을 때와 런타임이 쓴 그 두 문장만 본다★ "aborted" 가 들어간
  //    문장을 통째로 거르면 서버가 「…중단되었습니다」라고 준 **진짜 실패**까지 삼킨다.
  if (name === 'AbortError') return 'aborted';
  if (/^The (operation was aborted|user aborted a request)\b/i.test(message.trim())) {
    return 'aborted';
  }

  return null;
}

export type GlobalErrorNoticeText = {
  /** 토스트 본문. 사유를 못 뽑았으면 제목만이다. */
  text: string;
  /** 본문과 갈라 그릴 한 줄(접수되지 않는다는 사실). */
  warning: string;
  /** 같은 오류가 되풀이될 때 묶어 세기 위한 열쇠. */
  key: string;
};

/**
 * 오류 → 고객이 읽을 토스트. 알리지 않을 것이면 `null`.
 *
 * 사유 뽑기는 `crashReason` 을 그대로 쓴다 — 내부 API 경로(`/api/…`)와 JSON 껍데기를
 * 벗기는 규칙을 두 벌로 만들지 않는다.
 */
export function globalErrorNotice(err: unknown): GlobalErrorNoticeText | null {
  if (ignoreGlobalErrorReason(err) !== null) return null;
  const reason = crashReason(err);
  return {
    text: reason ? `${GLOBAL_ERROR_TITLE} — ${reason}` : GLOBAL_ERROR_TITLE,
    warning: GLOBAL_ERROR_REPORT_NOTE,
    key: reason ?? GLOBAL_ERROR_TITLE,
  };
}

export type NoticeGate = (key: string, nowMs: number) => boolean;

/**
 * 되풀이를 묶는 문지기.
 *
 * ★왜 필요한가★ 이 앱도 시세·체결·인스턴스를 초 단위로 폴링한다. 그 루프 하나가
 * 샌 거절을 내면 같은 문장이 몇 초마다 다시 뜬다 — 고객에게는 알림이 아니라 방해다.
 * · 같은 사유는 `cooldownMs` 동안 한 번만 (기본 60초)
 * · 서로 다른 사유가 한꺼번에 터져도 `minGapMs` 보다 촘촘히는 안 띄운다 (기본 2초)
 *
 * ★삼키는 것이 아니라 미루는 것이다★ 시간이 지나면 같은 사유도 다시 뜬다 — 문제가
 * 이어지고 있다는 사실 자체를 감추지 않기 위해서다. 시계는 밖에서 넣는다(테스트).
 */
export function createNoticeGate(cooldownMs = 60_000, minGapMs = 2_000): NoticeGate {
  const seen = new Map<string, number>();
  let lastAt = Number.NEGATIVE_INFINITY;

  return (key: string, nowMs: number): boolean => {
    const prev = seen.get(key);
    if (prev !== undefined && nowMs - prev < cooldownMs) return false;
    if (nowMs - lastAt < minGapMs) return false;
    seen.set(key, nowMs);
    lastAt = nowMs;
    // 오래된 열쇠는 버린다(오래 켜 두는 앱이라 무한정 쌓이면 안 된다).
    if (seen.size > 50) {
      for (const [k, t] of seen) {
        if (nowMs - t >= cooldownMs) seen.delete(k);
      }
    }
    return true;
  };
}

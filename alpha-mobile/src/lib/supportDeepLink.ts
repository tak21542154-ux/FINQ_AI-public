// 「운영자 답변」 푸시를 눌러 들어왔을 때 «어느 글» 을 펴 줄지 — 규칙만 담는다.
//
// ★왜 필요한가(실측 2026-09-06)★ 서버는 답변 푸시에 글 번호를 싣는다
// (`support_push.py:50` = `{"type":"support_reply","post_id":"12"}`). 그런데
// `app/support.tsx` 는 파라미터를 하나도 받지 않았다(`useLocalSearchParams` 0건).
// 그래서 알림을 눌러도 **내 글 목록까지만** 갔다 — 글이 여러 개면 고객이 어느 글에
// 답이 달렸는지 다시 찾아야 했다.
//
// expo-router 의 `useLocalSearchParams()` 는 값을 `string | string[] | undefined`
// 로 준다(같은 키가 두 번 오면 배열이다). 여기서 그 모든 꼴을 한 번에 다듬는다.

/** 다룰 수 있는 글 번호만 돌려준다. 아니면 `null` — **아무 글도 열지 않는다**. */
export function supportDeepLinkPostId(raw: unknown): number | null {
  // 같은 키가 두 번 실렸으면 마지막 것이 이번 이동의 값이다.
  const one = Array.isArray(raw) ? raw[raw.length - 1] : raw;
  const text =
    typeof one === 'string' ? one.trim()
      : typeof one === 'number' && Number.isSafeInteger(one) ? String(one)
        : '';
  if (!/^[0-9]{1,15}$/.test(text)) return null;
  const n = Number(text);
  if (!Number.isSafeInteger(n) || n <= 0) return null;
  return n;
}

/**
 * 그 글을 못 열었을 때 목록 위에 붙일 한 줄.
 *
 * ★없앤 척도, 연 척도 하지 않는다(§178)★ 서버가 준 사유를 그대로 적고, 글이
 * 사라졌다고 단정하지 않는다 — 잠깐 못 읽은 것일 수도 있다. 고객이 지금 할 수
 * 있는 일(목록에서 직접 찾기)은 이미 아래에 있으므로 거기를 가리킨다.
 */
export function supportDeepLinkFailNote(postId: number, reason?: string | null): string {
  const why = (reason ?? '').trim();
  return (
    `알림에서 연 글 #${postId} 을(를) 열지 못했습니다` +
    (why ? ` — ${why}` : '') +
    '\n아래 목록에서 직접 찾아 주세요.'
  );
}

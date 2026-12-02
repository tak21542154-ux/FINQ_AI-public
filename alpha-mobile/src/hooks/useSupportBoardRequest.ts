// 오류 화면이 남긴 「고객 게시판을 열어 달라」 쪽지를 집어 이동한다. (2026-09-12, 조각 ⓐ-2)
//
// ★왜 여기서 집나★ 쪽지를 남기는 `AppErrorBoundary` 는 `<Stack>` 이 언마운트된 자리에
// 떠 있어 이동을 시킬 수 없다(`src/lib/supportOpenRequest.ts` 머리말). `retry()` 로
// 다시 뜬 트리에서 **네비게이터가 이동을 받을 수 있게 된 뒤** 한 번만 집는다.
//
// ★`usePushTapRouting` 과 같은 자리·같은 문지기(`ready`)★ 마운트 직후의 `router.push`
// 는 삼켜질 수 있어, 그 훅이 이미 쓰던 `appReady` 를 그대로 쓴다.

import { useEffect } from 'react';
import { router } from 'expo-router';
import {
  takeSupportBoardOpen,
  supportBoardHrefFor,
} from '../lib/supportOpenRequest';

// 보낼 곳은 `lib/supportOpenRequest.supportBoardHrefFor` 가 정한다 — 접수한 글 번호를
// 알면 **그 글**, 모르면 종전대로 **글쓰기가 열린** 게시판이다(조각 ⓐ-2ᵐᵒᵇ²ᵇ¹·ⓐ-3⁴).
// 여기는 그대로 따라간다.

/**
 * @param ready 라우터가 이동을 받을 수 있는 상태인가. `false` 동안에는 **쪽지를 집지도
 *              않는다** — 집어 버리기만 하고 못 가면 쪽지가 사라져 영영 안 열린다.
 */
export function useSupportBoardRequest(ready: boolean = true): void {
  useEffect(() => {
    if (!ready) return;
    // 집는 즉시 지워진다(한 번 쓰고 버린다).
    const req = takeSupportBoardOpen(Date.now());
    if (!req.open) return;
    try {
      router.push(supportBoardHrefFor(req.postId) as never);
    } catch {
      // 이동만 못 한 것이다 — 앱을 넘어뜨리지 않는다. 고객은 오류 화면에서 읽은
      // 대로 설정 › 고객 지원 › 「오류신고·건의」로 직접 갈 수 있다.
    }
  }, [ready]);
}

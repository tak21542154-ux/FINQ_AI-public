import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import api from '../api/client';
import {
  supportUnreadCount,
  loadSupportSeen,
  writeSupportSeen,
  pruneSeen,
  onSupportSeenChanged,
} from '../lib/supportUnread';

/**
 * useSupportUnread — 「운영자 답변이 새로 달린 내 글」 수. 배지를 그리는 화면이 쓴다.
 *
 * ★PC 와 다른 점은 언제 묻는가 하나다★ PC 는 창이 떠 있는 동안 3분마다 묻는다
 * (`ToolTabsBar`). 폰에서 그렇게 하면 화면을 떠난 뒤에도 배터리와 데이터를 먹는다
 * (`useFocusInterval` 주석의 그 결함이다). 게시판 답변은 초 단위로 급한 값이 아니므로
 * **화면에 들어올 때 한 번**만 묻는다 — 타이머를 걸지 않는다.
 *
 * ★모르면 말하지 않는다(§178)★ 로그인이 아니면 0 이다(남의 글을 셀 수 없다).
 * 조회에 실패하면 배지를 0 으로 내리지 않고 **직전 값을 그대로 둔다** — 없는 답을
 * 만들지도, 온 답을 지우지도 않는다.
 */
export function useSupportUnread(): number {
  const [unread, setUnread] = useState(0);
  // 화면을 떠난 뒤 늦게 도착한 응답이 배지를 되살리지 않게 한다.
  const alive = useRef(true);

  const tick = useCallback(async () => {
    if (!api.hasToken()) { if (alive.current) setUnread(0); return; }
    try {
      const r = await api.listSupportPosts({ page: 1, size: 50 });
      if (!alive.current) return;
      const posts = r.data?.posts ?? [];
      const stored = await loadSupportSeen();
      // 오래된 기록은 버려 지도가 무한히 커지지 않게 한다.
      const seen = pruneSeen(stored.map, posts.map((p) => p.id));
      // ★읽지 못한 지도 위에 쓰지 않는다★ 그 회에 쥔 것은 빈 지도가 아니라 **모르는**
      // **지도**다. 여기서 쓰면 배지를 그리려고 화면에 들어온 것만으로 이 기기의 읽음
      // 표시가 통째로 지워져, 이미 답을 읽어 둔 글들이 영영 「새 답변」으로 남는다.
      // 안 쓰면 잃는 것은 이번 한 회의 가지치기뿐이다 — 다음에 읽히면 그때 버린다.
      if (stored.ok) await writeSupportSeen(seen);
      if (!alive.current) return;
      setUnread(supportUnreadCount(posts, seen));
    } catch {
      // 조회 실패 — 직전 값을 그대로 둔다(§178).
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      alive.current = true;
      void tick();
      // 게시판에서 글을 읽고 돌아오면 즉시 다시 센다(배지가 남아 있으면 못 믿는다).
      const off = onSupportSeenChanged(() => { void tick(); });
      return () => { alive.current = false; off(); };
    }, [tick]),
  );

  useEffect(() => () => { alive.current = false; }, []);

  return unread;
}

/**
 * 서버 로그 시각 → **KST 로 못 박아** 적는 한 벌(내 기록 › 접속 · 매매 · 감사).
 *
 * ★왜 생겼나(2026-09-20 실측 · 소스로 셌다)★ 세 화면이 각자 ISO 문자열을
 * `slice(5, 16)` 로 **잘라서** 그렸다(`accessLogView.accessLogTime` ·
 * `app/trade-logs.tsx` · `app/my-audit.tsx`). 그런데 백엔드는 셋 다
 * `datetime.now(timezone.utc)` 로 적고 `isoformat()` 을 그대로 내려보낸다
 * (`models/access_log.py:23,47` → `routes/access_logs.py:203` ·
 * `models/trade_log.py:26,77` → `routes/trade_logs.py:51` ·
 * `services/audit_service.py:123`). 운영 DB 는 Postgres(`requirements.txt:40`)라
 * 그 값은 `...T04:52:41+00:00` 처럼 **UTC 오프셋이 붙어** 온다 — 문자열을 자르면
 * 오프셋을 버리고 **UTC 를 그대로 한국 시각인 양** 그린다. 즉 13:52 에 한 로그인이
 * 폰에서 `04:52` 로 보였다. 보안 화면에서 이 아홉 시간은 「내가 안 한 새벽 로그인이
 * 있다」로 읽힌다.
 *
 * ★두 번째 결함 — 기기 시간대였다(2026-09-27 · 소스로 셌다 · 추측 0건)★ 위 고침은
 * `new Date(s)` + `getHours()` 였다. 그래서 남은 것이 둘이다 ::
 *   ⓐ **기기 시간대로 찍고 시간대 표기가 0글자였다.** 해외 체류·기기 설정이 KST 가
 *     아닌 고객은 같은 접속·같은 체결을 운영자·PC 와 **다른 시각**으로 부르면서,
 *     어느 쪽이 맞는지 알 방법이 0곳이었다. PC 는 2026-09-27 부터 같은 세 탭을
 *     `2026-09-25 09:05:07 KST` 로 못 박았다(`alpha-desktop/src/lib/scheduledFailAt.
 *     kstLogStampLabel` · 「📜 내 기록」).
 *   ⓑ **offset 이 없는 문자열을 현지시각으로 오해했다.** 컬럼이 `TIMESTAMP`(naive)
 *     인 자리가 있어(`db/runtime_migrations.py`) 응답에 offset 이 빠질 수 있는데,
 *     JS 기본 파싱은 그 값을 기기 로컬로 읽는다 — `parseServerTime` 이 그 갈래를 쥔다.
 *
 * ★새 규칙·새 함수를 0개 지었다(§178)★ 이 폴더가 이미 쓰는 KST 한 벌을 부른다 —
 * `kstLabel.kstDayTimeLabel`(`09/14 13:52 KST`). 폰의 체결 시각
 * (`instanceFills.instanceFillTimeText`)·AI 스캔 시각(`app/ai-picks.tsx`)이 이미 그
 * 글자이므로, 이 세 화면이 한 앱 안에서 **같은 잣대**가 된다.
 *
 * ★왜 PC 와 «글자» 까지 같게 하지 않았나★ PC 는 `2026-09-25 09:05:07 KST`(23자)다.
 * 폰의 이 줄은 `rowHead` 안에서 종목명(`flex: 1`)과 폭을 다투는 칸이다 —
 * 스타일 토큰으로 셈해 보면(360dp 기기 · `row` margin 16×2 + padding 12×2 → 속폭
 * 304dp · `rowEvent` 74dp 고정) 15자인 이 꼴은 시각 칸에 ~90dp 를 쓰고 종목명에
 * ~140dp 를 남기는데, PC 꼴(23자)은 ~138dp 를 먹어 종목명을 ~92dp 로 밀어낸다.
 * **KST 라는 사실은 같게, 자리를 차지하는 꼴은 화면에 맞게** 둔다.
 * (★픽셀로 실측한 것은 아니다 — 토큰으로 셈했다§178★)
 *
 * ★§178★ 못 읽히는 값은 지어내지 않는다 — 원문을 자른 종전 모양을 그대로 되읊는다.
 */
import { kstDayTimeLabel } from './kstLabel';

export function serverLogTime(iso: string | null | undefined): string {
  const s = (iso || '').trim();
  if (!s) return '-';
  const kst = kstDayTimeLabel(s);
  if (kst) return kst;
  // 못 읽히는 값에 시각을 지어 붙이지 않는다 — 원문을 그대로 보여 준다(§178).
  return s.slice(5, 16).replace('T', ' ') || '-';
}

import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { timelineRowSubtitleLines } from './timelineRowSubtitleLines';

/**
 * ★폰 「전략·체결 타임라인」 체결 줄의 제목이 ★수량을 말줄임으로 먹었다★ (조각 ᵈʳᵛ-ᵗˡⁿᶠˡˡᶜᵘʳ¹ ㈟)
 *
 * ★고객이 겪던 일★ 코인·선물 체결 줄이 「BTC/USDT:USDT 매수 0.00…」 으로 서서
 * **몇 개 샀는지가 안 보였다**. 제목이 `numberOfLines={1}` 인데, 그 제목은 서버가
 * 「{종목} {구분} {수량}」 으로 조립해 보내는 글자라 ★잘리는 끝이 바로 수량★ 이다.
 *
 * ★무엇이 이걸 키웠나★ `aaf82c1ca`(「내 기록」 체결 줄에 단위·통화를 세운 조각)가
 * 제목에 단위를 붙여 글자를 늘렸다 — 그 조각이 고친 거짓(달러를 「원」이라 부르던 것)은
 * 맞는 수정이고, 그 대가로 **다섯 자리가 새로 잘렸다**(실측: `_measure_mobtlfill.cjs`).
 *
 * ★이 파일이 재는 것 셋★
 *   ⑴ 화면이 실제로 제목을 두 줄까지 세우는가 — 배선이 빠지면 고객 화면은 안 바뀐다.
 *      폰 화면은 vitest 렌더 대상이 아니라 **소스를 읽는다**. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178 — 안 잰 것을 잰 것처럼 적지 않는다).
 *   ⑵ 보충줄(`subtitle`)은 종전 그대로 두 줄인가 — 실측에서 열여섯 칸 전부 한 줄로
 *      들어가 고칠 것이 0개였다. 같이 건드리지 않았음을 못 박는다.
 *   ⑶ ★서버가 정말 수량을 맨 뒤에 붙이는가★ — 이 조각의 전제다. 백엔드가 순서를
 *      바꿔 수량이 가운데로 가면 이 시험의 근거가 사라지므로 거기서 터져야 한다.
 */

/**
 * ★통짜 경로를 적지 않는다★ `scripts/check_tracked_imports.py` 가 tracked 소스에서
 * `from '…'` 꼴을 정규식으로 긁어 이 시험 파일의 import 로 읽는다. 조각으로 조립한다.
 */
const SCREEN = ['app', 'timeline.tsx'].join('/');
const BACKEND = ['..', '..', '..', 'alpha-backend', 'app', 'services', 'audit_service.py'].join('/');

function readScreen(): string {
  const p = join(__dirname, '../..', SCREEN);
  if (!existsSync(p)) throw new Error(`화면 소스를 못 찾았다: ${SCREEN}`);
  return readFileSync(p, 'utf8');
}

describe('체결 줄 제목 클램프 — 수량이 말줄임에 먹히지 않는다', () => {
  it('⑴ 제목이 두 줄까지 선다(`numberOfLines={2}`)', () => {
    const src = readScreen();
    const m = src.match(/<Text style=\{styles\.title\} numberOfLines=\{(\d+)\}>/);
    expect(m, '제목 `<Text style={styles.title}>` 를 못 찾았다').toBeTruthy();
    // 1 이면 종전 결함 그대로다 — 수량이 잘린다.
    expect(Number(m![1]), '제목이 한 줄 클램프로 되돌아갔다 — 수량이 잘린다').toBe(2);
  });

  it('⑵ 보충줄은 종전대로 두 줄이다(이 조각은 고칠 것이 0개였다)', () => {
    // ★못 박는 자리를 옮겼다 — «소스의 글자» 에서 «그 한 벌의 답» 으로★ (2026-10-08 · ㊂)
    //   이 조각이 지키려던 사실은 「제목 클램프를 푸는 것이 보통 보충줄을 넓히지 않았다」 다 —
    //   그걸 잴 때 여섯 살·열여섯 칸이 전부 한 줄에 들었다(사유가 안 실린 체결·활동 줄).
    //   뒷날 조각(`ᵈʳᵛ-ᵇˡᵏᵈᵇᵘʸ¹` ㊂)은 ⟪차단 사유가 실린 줄⟫ 만 재서 3줄로 폈다 —
    //   `styles.subtitle` 에는 이제 붙박이 수가 없고 한 벌이 줄 수를 정한다.
    //   그래서 여기서는 ★그 한 벌이 ⟪차단이 아닌 줄⟫ 에 여전히 2 를 돌리는가★ 를 박는다.
    const src = readScreen();
    const m = src.match(/<Text style=\{styles\.subtitle\} numberOfLines=\{([^}]+)\}>/);
    expect(m, '보충줄 `<Text style={styles.subtitle}>` 를 못 찾았다').toBeTruthy();
    expect(m![1], '보충줄의 줄 수는 한 벌이 정한다').toBe('timelineRowSubtitleLines(item.raw)');
    // 체결·사유·활동 기록·구버전 서버 — 이 조각이 본 그 줄들은 여전히 2줄이다.
    expect(timelineRowSubtitleLines({ result: 'SUCCESS' })).toBe(2);
    expect(timelineRowSubtitleLines({ type: 'STRATEGY_PAUSE' })).toBe(2);
    expect(timelineRowSubtitleLines(undefined)).toBe(2);
  });

  it('⑶ 서버가 수량을 제목 ★맨 뒤★ 에 붙인다 — 그래서 잘리는 끝이 수량이다', () => {
    const p = join(__dirname, BACKEND);
    if (!existsSync(p)) throw new Error('백엔드 `audit_service.py` 를 못 찾았다');
    const py = readFileSync(p, 'utf8');
    // `title = f"{sym} {_action_label(action)}"` 뒤에 수량을 **덧붙인다**(`+=`).
    expect(py, '제목 조립 꼴이 바뀌었다').toMatch(/title\s*=\s*f"\{sym\}\s*\{_action_label\(action\)\}"/);
    expect(py, '수량이 제목 맨 뒤에 붙지 않는다 — 이 조각의 전제가 깨졌다')
      .toMatch(/title\s*\+=\s*f"\s*\{_fill_qty_text\(qty,\s*ac\)\}"/);
  });
});

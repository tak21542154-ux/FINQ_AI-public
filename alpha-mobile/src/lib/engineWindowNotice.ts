/**
 * [시작] 을 «누르기 전에» 목록 위에 서 있는 고지 — 폰 (2026-09-17 · BACKLOG P00 ①-1ᵇ²).
 *
 * ★PC 의 짝이다★ `alpha-desktop/src/lib/engineWindowNotice.ts` 와 같은 규약이고
 * 같은 백엔드 한 자리(`GET /api/instances/engine-window`)를 본다. PC 는 `9b72cd81b`
 * 에서 이미 섰고 폰은 배선이 0줄이었다 — 폰으로만 켜는 고객은 여전히 누른 «뒤»
 * Alert 로만 들었다(`c96ff6273`).
 *
 * ★왜 누른 뒤로는 모자란가★ 저녁·주말에 켜면 매매 엔진 스케줄러가 첫 바퀴에 끝나
 * 몇 초 뒤 서버가 '중지' 로 정정하고, **그 한 번에** 이 계좌의 예약매매 전략이 함께
 * 일시정지된다(자동 재개 없음 — 다음 개장 아침에 꺼진 채로 있다). 고객이 겪는
 * 실손해는 그 한 번이라, 말하는 시점을 누르기 전으로 옮겨야 없어진다.
 *
 * ★문장을 폰이 짓지 않는다★ 요일·시각 판정도 시간표도 백엔드 한 벌이다
 * (`scheduler.market_closed_pre_start_note`). 폰이 제 시계로 다시 재면 ⑴ 시간표
 * 상수가 바뀔 때 화면만 낡고 ⑵ 고객 휴대폰 시계·시간대가 틀어져 있으면 서버와 다른
 * 말을 한다. 여기서 정하는 것은 **띄울지 말지**뿐이다.
 */
export interface EngineWindowLike {
  /** 'after_close' | 'closed' | null. 문구는 `note` 에 다 들어 있다. */
  state?: string | null;
  /** 고객에게 그대로 보일 한 줄. 할 말이 없으면 없다(장중·구버전 백엔드). */
  note?: string | null;
}

export interface EngineWindowNotice {
  mark: string;
  text: string;
}

/**
 * 목록 위에 걸 한 줄. 띄울 것이 없으면 `null`(0픽셀).
 *
 * @param win  `GET /api/instances/engine-window` 응답. 아직 못 물었거나 못 받았으면
 *             `null` — **모르는 동안은 아무 말도 하지 않는다**(§178). 「확인 중」
 *             같은 말도 하지 않는다: 장중에는 영영 뜰 말이 없어 그 자리가 늘
 *             어수선해진다.
 * @param instanceCount 계좌 수. 0 이면 누를 [시작] 버튼 자체가 없어 할 말이 없다.
 */
export function engineWindowNotice(
  win: EngineWindowLike | null | undefined,
  instanceCount: number,
): EngineWindowNotice | null {
  if (!win) return null;
  if (!(instanceCount > 0)) return null;
  const note = typeof win.note === 'string' ? win.note.trim() : '';
  if (!note) return null;
  return { mark: '⚠', text: note };
}

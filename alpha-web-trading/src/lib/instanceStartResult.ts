/**
 * instanceStartResult.ts — 웹 트레이딩 ⟪왼쪽 기둥 계좌 목록⟫ 의 [시작] 결과를
 * ★고객 말로★ 옮기는 한 벌. 화면에서 판정을 만들지 않는다(§178).
 *
 * ★왜 웹에 생겼는가(2026-10-16 에 소스로 셌다 · 추측 0건)★
 *  ⑴ ★백엔드 `POST /api/instances/{id}/start` 는 ⟪실패해도 HTTP 200⟫ 이다★
 *    라우트(`app/api/routes/instances.py:843`)는 `instance_manager.start_instance`
 *    가 돌려준 dict 를 ★그대로★ 내려보내고, 그 dict 는 실패한 회에
 *    `{status:'error', reason}` 이다(`instance_manager.py:2294`).
 *    ⇒ `res.ok` 만 보는 화면은 ★안 켜진 계좌를 켜졌다고 읽는다★.
 *  ⑵ ★켜졌는데도 ⟪주문이 거절될 계좌⟫ 를 서버가 미리 말해 준다★
 *    `auth_note`(증권사가 키를 거절했다 · `:2329`)와 `market_note`(장이 닫혀
 *    곧 스스로 중지된다 · `:2332`)가 `{status:'started'}` 에 함께 실린다.
 *  ⑶ ★그런데 웹은 그 셋을 ⟪0글자⟫ 로 버렸다★ 종전 `MultiInstancePanel.toggleStatus`
 *    는 `if (!res.ok) throw` 뒤 본문을 ★한 칸도 읽지 않고★ 목록만 다시 읽었다 —
 *    고객은 ⒜ 「오류」 뱃지의 ⟪사유⟫ 도 ⒝ 「실행중」 초록 옆의 ⟪키가 거절됐다⟫ 도
 *    ⒞ ⟪몇 초 뒤 스스로 중지된다⟫ 도 읽을 자리가 없었다. PC 는
 *    `src/lib/instanceStartResult.ts`, 폰은 `src/lib/instanceStartResult.ts` 로
 *    ★진작 말하고 있었다★(같은 한 라우트다).
 *
 * ★글자를 새로 짓지 않았다★ `text` 네 갈래는 PC `alpha-desktop/src/lib/
 *  instanceStartResult.ts` 와 ★한 글자도 같다★(폰도 같은 글자다 — 제목만 폰이
 *  Alert 용으로 따로 쥔다). ★시험이 PC 소스를 읽어 견준다★ — 사본이 아니라 못질이다.
 *
 * ★이 한 벌이 ⟪하지 않는 일⟫★ `fetch`·주문 전송·상태 쓰기가 ★0건★ 이다(순수함수).
 *  ⟪다시 읽어라⟫ 고 시키지도 않는다 — `unknown` 깃발만 켜고, 목록을 다시 읽는 일은
 *  화면 몫이다(웹 화면은 종전부터 그 자리에서 `GET /api/instances` 를 다시 읽는다).
 */

export interface InstanceStartResultLike {
  status?: string | null;
  reason?: string | null;
  /** 켜지긴 했는데 **곧 꺼질** 자리라는 것을 서버가 미리 알려 준 한 줄. 없으면 말하지 않는다. */
  market_note?: string | null;
  /** 켜지긴 했는데 **증권사가 키를 거절했다** 는 것을 서버가 알려 준 한 줄. 없으면 말하지 않는다. */
  auth_note?: string | null;
}

export interface InstanceStartVerdict {
  /** 이 요청 뒤 인스턴스가 실제로 돌고 있는가 — 목록 상태를 'running' 으로 바꿔도 되는지 */
  running: boolean;
  /** 고객에게 적을 한 줄 */
  text: string;
  /** 초록으로 적어도 되는가 — 켜졌지만 쪽지가 붙은 회는 `false` 다 */
  ok: boolean;
  /** 서버가 ⟪무엇을 했는지⟫ 를 말해 주지 않은 갈래인가 — 실패(`error`)와 다른 것이다 */
  unknown: boolean;
}

/** 실계좌 [시작] 이 실패했을 때 적는 글자의 머리 — PC 와 같은 글자다. */
export const INSTANCE_START_FAIL_LEAD = '시작하지 못했습니다';

/** 서버가 준 사유 한 줄 — 없거나 빈 문자열이면 지어내지 않는다. */
function reasonText(res: InstanceStartResultLike | null | undefined): string {
  const r = typeof res?.reason === 'string' ? res.reason.trim() : '';
  return r ? ` 사유: ${r}` : '';
}

export function instanceStartVerdict(
  res: InstanceStartResultLike | null | undefined,
): InstanceStartVerdict {
  const status = typeof res?.status === 'string' ? res.status.trim() : '';

  if (status === 'started') {
    // ★두 쪽지를 «둘 다» 옮긴다 — 하나를 고르면 나머지가 사라진다★
    //   인증 쪽지가 먼저다(그쪽이 고객이 손으로 고쳐야 하는 일이다).
    const authNote = typeof res?.auth_note === 'string' ? res.auth_note.trim() : '';
    const note = typeof res?.market_note === 'string' ? res.market_note.trim() : '';
    const notes = [authNote, note].filter((n) => n.length > 0);
    if (notes.length > 0) {
      return {
        running: true,
        ok: false,
        unknown: false,
        text: `인스턴스를 시작했습니다. ${notes.join(' ')}`,
      };
    }
    return { running: true, ok: true, unknown: false, text: '인스턴스를 시작했습니다.' };
  }
  if (status === 'already_running') {
    // 이미 돌고 있었다 — 거짓이 아니고, 목록을 '가동중' 으로 맞추는 것이 맞다.
    return { running: true, ok: true, unknown: false, text: '이미 가동 중인 인스턴스입니다.' };
  }
  if (status === 'error') {
    return {
      running: false,
      ok: false,
      unknown: false,
      text:
        `${INSTANCE_START_FAIL_LEAD} — 증권사/거래소에 연결되지 않아 매매가 시작되지 않았습니다.` +
        reasonText(res) +
        ' API 키·시크릿·계좌번호와 거래소 IP 허용 설정을 확인해 주세요.',
    };
  }

  // ★모르는 응답을 성공으로 읽지 않는다(§178)★ 서버가 무엇을 했는지 모르면
  //   '가동중' 으로 바꾸지 않고, 모른다는 사실을 그대로 말한다.
  return {
    running: false,
    ok: false,
    unknown: true,
    text: status
      ? `시작 결과를 알 수 없습니다(서버 응답: ${status}).`
      : '시작 결과를 알 수 없습니다.',
  };
}

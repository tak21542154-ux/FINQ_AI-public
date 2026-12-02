/**
 * 인스턴스 [시작] 결과를 고객 말로 옮기는 규칙 — 화면에서 판정을 만들지 않는다.
 *
 * ★왜 필요한가★ 백엔드 `POST /api/instances/{id}/start` 는 **실패해도 HTTP 200** 이다.
 * 어댑터가 붙지 않아 엔진이 뜨지 못하면 본문이 `{status:'error', reason}` 으로 온다
 * (`instance_manager.start_instance`). api 클라이언트는 HTTP 상태만 보고 던지므로
 * **예외가 안 났다고 성공이라 읽으면** 화면만 '가동중' 이 되고 주문은 한 건도 안 나간다.
 *
 * ★PC 와 같은 규칙 한 벌이다★ 데스크톱 `src/lib/instanceStartResult.ts` 와 문구까지
 * 같다 — 같은 계좌를 PC 로 켜면 「시작하지 못했습니다」, 폰으로 켜면 「시작 요청」이면
 * 고객은 어느 쪽을 믿어야 할지 알 수 없다.
 *
 * ★넓혀 말하지 않는다★ 백엔드가 이 실패를 내는 갈래는 엔진이 **뜨지 못한** 경우뿐이라
 * 매매가 없었다는 것은 확실하다. 그 이상(주문이 나갔을 수도 있다 / 키가 틀렸다)으로
 * 단정하지 않고, 서버가 준 사유가 있으면 **그대로** 옮긴다.
 */
export interface InstanceStartResultLike {
  status?: string | null;
  reason?: string | null;
  /**
   * 켜지긴 했는데 **곧 꺼질** 자리라는 것을 서버가 미리 알려 준 한 줄(2026-09-17).
   * 장 마감 뒤·주말에 시작하면 매매 엔진 스케줄러가 첫 바퀴에 끝나고, 몇 초 뒤
   * 서버가 '중지' 로 정정하면서 이 인스턴스의 예약매매 전략까지 함께 일시정지한다.
   * 장중이거나 구버전 백엔드면 **없다** — 없으면 종전 문구 그대로다(§178 — 모르면
   * 말하지 않는다). 문장을 여기서 짓지 «않는다»: 시간표는 백엔드 상수가 정한다
   * (`scheduler.market_closed_start_note`).
   */
  market_note?: string | null;
  /**
   * 켜지긴 했는데 **증권사가 키를 거절했다** 는 것을 서버가 알려 준 한 줄(2026-10-04).
   *
   * ★왜 생겼나★ 백엔드 `_init_broker` 는 인증 검증(`get_balance` 1회)이 실패하면
   * `status="error"` 를 적고 **예외 없이** 돌아온다. 그런데 「시작 실패」 갈래는
   * 어댑터가 `None` 일 때만 들어가고, 이 회는 어댑터가 만들어져 있어 그 갈래로
   * 가지 않는다 — 그 error 는 `rt.status = "running"` 이 덮고 응답은
   * `{status:'started'}` 다. 그래서 고객은 **키가 거절된 계좌를 '가동중' 으로**
   * 보고, 주문이 전부 거절될 때까지 그 사실을 알 길이 없었다.
   *
   * ★시작을 막는 쪽지가 아니다★ 이 거절은 호출 제한·일시 장애처럼 **다시 물으면
   * 통하는** 것일 수 있다. 그래서 `running` 은 그대로 `true` 다 — 켠 것은 켰다.
   * 구버전 백엔드거나 검증이 통한 회에는 **없다**(§178 — 모르면 말하지 않는다).
   * 문장을 여기서 짓지 «않는다»: 증권사가 한 말은 백엔드 한 벌이 옮긴다
   * (`instance_manager.broker_auth_start_note`).
   */
  auth_note?: string | null;
}

export interface InstanceStartVerdict {
  /** 이 요청 뒤 인스턴스가 실제로 돌고 있는가 — 목록 상태를 'running' 으로 바꿔도 되는지 */
  running: boolean;
  /** 고객에게 띄울 제목 한 줄 */
  title: string;
  /** 고객에게 띄울 본문 한 줄 */
  text: string;
  /**
   * 서버가 무엇을 했는지 **모르는** 회인가. (2026-09-20 · BACKLOG ᵈʳᵛ-a⁵ᵃ′)
   * ★여기서 «다시 읽어라» 고 시키지 않는다★ 이 판정은 순수함수라 네트워크를 못 탄다 —
   * 대신 이 깃발을 켜서 **화면이 그 자리에서 목록을 다시 읽고** 그 결과 한 문장
   * (`instanceStatusReread.instanceStatusRereadNote`)을 이어 붙이게 한다.
   */
  unknown: boolean;
  /**
   * 아무 말 없이 넘어가도 되는가. 켜지긴 했지만 곧 꺼질 자리에서는 `false` 다 —
   * 폰은 성공하면 여태 **아무것도 띄우지 않았다.** 그대로 두면 고객은 저녁에
   * [시작] 을 누르고 목록이 스스로 '중지' 로 돌아가는 것만 본다(2026-09-16 실측).
   * PC 는 같은 자리에서 초록 ✓ 대신 ⚠ 로 띄운다(`d90f34567`).
   */
  ok: boolean;
}

/**
 * 실계좌 [시작] 이 되돌아왔을 때 폰이 **실제로 띄우는 Alert 제목**.
 *
 * ★왜 상수인가 (2026-09-20 · 조각 ʷʳᵈ-a⁵ᵃ′)★ 「이 계좌는 시작할 수 없다」고 미리
 * 알려 주는 고지(`deadInstanceNotice`)가 이 이름을 **손수 적고 있었고**, 해외주식
 * 갈래만 「증권사 연결 실패」라는 **어느 화면에도 없는 이름**을 적었다. 고지가
 * 가리키는 이름은 고객이 실제로 보게 될 그 글자여야 한다 — 한 벌로 둔다.
 */
export const INSTANCE_START_FAIL_TITLE = '시작 실패';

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
    // ★켠 것은 사실이다 — 그런데 «곧 꺼진다» 는 것도 사실이다(2026-09-17)★
    //   서버는 200 을 만드는 순간 이미 그것을 알고 있다. 알면서 말하지 않는 것도
    //   거짓이다(§178). 서버가 쪽지를 주면 **그대로 옮긴다** — 화면이 요일·시각으로
    //   다시 계산하면 시간표 상수가 바뀔 때 폰만 낡는다.
    // ★두 쪽지를 «둘 다» 옮긴다 — 하나를 고르면 나머지가 사라진다★
    //   장 마감 뒤에 키가 거절된 계좌를 켜면 서버는 둘을 함께 보낸다. 인증 쪽지가
    //   먼저다(그쪽이 고객이 손으로 고쳐야 하는 일이다) — 제목도 그쪽을 따른다.
    const authNote = typeof res?.auth_note === 'string' ? res.auth_note.trim() : '';
    const note = typeof res?.market_note === 'string' ? res.market_note.trim() : '';
    const notes = [authNote, note].filter((n) => n.length > 0);
    if (notes.length > 0) {
      return {
        running: true,
        ok: false,
        unknown: false,
        title: authNote ? '시작했지만 주문이 거절될 수 있습니다' : '시작했지만 곧 중지됩니다',
        text: `인스턴스를 시작했습니다. ${notes.join(' ')}`,
      };
    }
    return { running: true, ok: true, unknown: false, title: '시작', text: '인스턴스를 시작했습니다.' };
  }
  if (status === 'already_running') {
    // 이미 돌고 있었다 — 거짓이 아니고, 목록을 '가동중' 으로 맞추는 것이 맞다.
    return { running: true, ok: true, unknown: false, title: '시작', text: '이미 가동 중인 인스턴스입니다.' };
  }
  if (status === 'error') {
    return {
      running: false,
      ok: false,
      unknown: false,
      title: INSTANCE_START_FAIL_TITLE,
      text:
        '시작하지 못했습니다 — 증권사/거래소에 연결되지 않아 매매가 시작되지 않았습니다.' +
        reasonText(res) +
        ' API 키·시크릿·계좌번호와 거래소 IP 허용 설정을 확인해 주세요.',
    };
  }

  // ★모르는 응답을 성공으로 읽지 않는다(§178)★ 서버가 무엇을 했는지 모르면
  //   '가동중' 으로 바꾸지 않고, 모른다는 사실을 그대로 말한다.
  // ★여기서 «다시 읽어라» 고 시키지 않는다 (2026-09-20 · BACKLOG ᵈʳᵛ-a⁵ᵃ′)★ 이 알림이
  //   뜨는 폰 화면(`app/(tabs)/instances.tsx`)은 실패한 갈래마다 **이미** `refresh()` 를
  //   부른다 — 앱이 방금 한 일을 고객에게 또 시키는 말이었다. 대신 `unknown` 을 켜서
  //   화면이 그 결과를 한 문장으로 이어 붙이게 한다.
  return {
    running: false,
    ok: false,
    unknown: true,
    title: '시작 결과 불명',
    text: status
      ? `시작 결과를 알 수 없습니다(서버 응답: ${status}).`
      : '시작 결과를 알 수 없습니다.',
  };
}

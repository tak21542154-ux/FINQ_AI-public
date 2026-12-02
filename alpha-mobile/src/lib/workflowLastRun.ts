/**
 * 「⚡ AI 자동화」 카드가 **정의된 시각에 돈 결과**를 보여 줄 때 쓰는 판정 (2026-10-02).
 *
 * ── ★왜 생겼나 — 소스로 셌다(추측 0건)★ ─────────────────────────────────────
 * 자동 실행은 **실제로 된다**(`alpha-backend/main.py` 의 lifespan 이
 * `run_workflow_scheduler_loop` 를 띄우고, `on_demand_only` 가 아닌 워크플로우를
 * 매분 점검해 due 면 돌린다). 결과도 **실제로 남는다**(`executor.run_workflow` 가
 * `RUNS_DIR/<run_id>.json` 에 `output_md` 까지 써 둔다).
 *
 * ★그런데 고객은 그 결과를 **0번** 봤다★ ::
 *   · 결과를 보내는 유일한 갈래가 `scheduler._push_to_telegram` 이고, 그 함수가 부르는
 *     `telegram_alert.send_telegram_alert` 는 chat_id 를 하나로 고정한다 — **운영자**다.
 *     푸시·알림함 발송은 그 경로에 0건이다(`aiWorkflowsIntro` 머리주석에서 센 수).
 *   · 서버에 `GET /{name}/logs` 가 있고 `api/client.ts:getWorkflowLogs` 까지 있는데,
 *     ★이 저장소에서 그 함수를 부르는 화면이 0곳이었다★(grep).
 * ⇒ 스위치를 켜 둔 고객이 「고장났다」고 읽던 자리다. 결과는 서버에 쌓여 있었고,
 *   그걸 화면에 꺼내 오는 줄이 0줄이었다.
 *
 * ── ★무엇을 바꿨나★ ────────────────────────────────────────────────────────
 * 화면이 카드마다 `getWorkflowLogs(name, 3)` 를 부르고, 그중 **보여 줄 한 건**을 고르는
 * 판정을 이 파일이 한다. 판정을 화면 밖으로 꺼낸 이유는 ⑴ 시험이 네트워크 없이 규칙만
 * 못질할 수 있고 ⑵ 「무엇을 못 받았는지」 를 §178 대로 적을 자리가 한 곳이기 때문이다.
 *
 * ★없는 것을 지어내지 않는다(§178)★
 * · 로그를 **못 받은** 회(`runs === null`)와 **받았는데 0건**인 회를 구분한다.
 *   앞은 사유를 적고, 뒤는 「아직 돈 적이 없다」 를 적는다 — 둘은 다른 사실이다.
 * · `status !== 'completed'` 이거나 `output_md` 가 빈 기록은 **결과로 세지 않는다**.
 * · 시각은 서버가 준 `finished_at`(epoch 초) 하나만 쓴다. 기기 시계로 「방금」 같은
 *   상대 시각을 만들지 않는다 — 폰 시계가 틀리면 거짓이 된다.
 *
 * ★서버가 남의 결과를 주지 않는다는 전제★ `/logs` 는 2026-10-02 에 인증 필수가 되고
 * `executor.is_run_visible_to` 로 ⑴ 본인 실행 ⑵ `user_id is None` 공용 실행만
 * 돌려주게 바뀌었다(그 전에는 인증 0건 · 남의 `output_md` 가 그대로 나왔다).
 * 그래서 이 파일은 `user_id` 로 **다시 걸러내지 않고**, 라벨에만 쓴다.
 *
 * ── ★2026-10-02 에 칸이 하나 늘었다 — `enabled`(스위치) ★ ────────────────────
 * ★스위치는 **아무 일도 하지 않았다**(소스로 셌다·추측 0건)★ `/{name}/enable` 이
 * 쌓아 둔 상태(`registry.list_enabled_for_user`)를 ★읽는 코드가 0곳★ 이었다 —
 * `scheduler.list_due_workflows` 는 `list_workflows()`(전부)를 돌고, `/logs` 도
 * 그 목록을 안 읽었다. 그래서 **끈 고객 화면에도** 공용 실행 결과가 날마다 쌓였다.
 * ⇒ 같은 날 `/logs` 가 그 목록을 끼웠다(`executor.is_run_visible_to`) :: 켜 둔
 *   워크플로우의 「정의된 시각」 결과만 내려온다. ★본인이 「지금 실행」 으로 받은
 *   결과는 꺼 둔 채로도 내려온다★ — 직접 누른 결과를 스위치가 가리면 그건 다른 거짓이다.
 *
 * ★그래서 이 판정에 `enabled` 가 필요하다★ 서버가 걸러 주므로 꺼 둔 카드는
 * 공용 실행이 **0건**으로 내려온다 — 그 회에 「아직 그 시각이 안 지났다」 고 적으면
 * ★거짓★ 이다(시각은 지났고, 꺼 두었을 뿐이다). 그래서 꺼진 카드는 **꺼졌다고**
 * 적고 켜는 법을 적는다. ★이 파일은 서버를 다시 안 믿고 거르지 않는다★ — 거르기는
 * 서버 몫이고, 여기서는 «무슨 말을 적을지» 만 가른다.
 *
 * ★서버가 그 워크플로우를 **여전히 돌린다는 것**은 바뀌지 않았다★ 스케줄러 0줄 ·
 *   발송 횟수 0줄. 바뀐 것은 «그 결과가 **누구 화면에** 가는가» 다 — 그래서 이
 *   안내문은 「실행이 멈춘다」 고 **적지 않는다**(§178).
 *
 * ★새 어휘 0글자★ 「최근 결과」(`ai-workflows.tsx` 의 `outputTitle` 글자) ·
 *   「지금 실행」(같은 화면 실행 버튼) · 「정의된 시각」(같은 화면 맨 윗줄).
 */

/** `WorkflowRunResp` 중 이 판정이 실제로 읽는 칸만. */
export interface WorkflowRunLike {
  user_id?: number | null;
  finished_at?: number | null;
  status?: string | null;
  output_md?: string | null;
}

export interface WorkflowLastRunView {
  /** 결과 상자 제목 — 「최근 결과 · <어떻게> <언제>」 */
  title: string;
  /** 본문. 빈 문자열이면 보여 줄 결과가 없다는 뜻(`body === ''` 는 안내문 자리). */
  body: string;
  /** 결과가 실제로 있는가. false 면 제목만 적고 본문은 안내문이다. */
  hasOutput: boolean;
}

const KST_OFFSET_MIN = 9 * 60;

/**
 * epoch 초 → 「10/02 08:30」. ★KST 고정★ 이다.
 *
 * 기기 표준시로 찍지 않는 이유 — 워크플로우 schedule 은 전부 KST 로 적혀 있고
 * (`definitions/*.yaml` 의 `평일 08:30 KST`), 고객이 카드에서 바로 위의 「📅 평일
 * 08:30 KST」 와 눈으로 맞춰 본다. 기기가 다른 표준시면 두 수가 어긋나 보인다.
 */
export function formatRunTimeKST(epochSeconds: number | null | undefined): string {
  if (typeof epochSeconds !== 'number' || !Number.isFinite(epochSeconds) || epochSeconds <= 0) {
    return '';
  }
  const d = new Date((epochSeconds + KST_OFFSET_MIN * 60) * 1000);
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mi = String(d.getUTCMinutes()).padStart(2, '0');
  return `${mm}/${dd} ${hh}:${mi}`;
}

/** 이 기록이 결과로 셀 만한가 — 실패·빈 출력은 결과가 아니다. */
function isUsableRun(run: WorkflowRunLike | null | undefined): boolean {
  if (!run) return false;
  if (run.status && run.status !== 'completed') return false;
  return typeof run.output_md === 'string' && run.output_md.trim().length > 0;
}

/**
 * 보여 줄 한 건을 고른다. 서버가 최신순으로 주지만 그 순서에 기대지 않고
 * `finished_at` 이 가장 큰 것을 고른다(없는 칸은 0으로 본다).
 */
export function pickLatestRun<T extends WorkflowRunLike>(
  runs: readonly T[] | null | undefined,
): T | null {
  if (!runs || runs.length === 0) return null;
  let best: T | null = null;
  for (const r of runs) {
    if (!isUsableRun(r)) continue;
    if (best === null || (r.finished_at ?? 0) > (best.finished_at ?? 0)) best = r;
  }
  return best;
}

/**
 * 카드의 결과 상자에 **무엇을 적을지**.
 *
 * @param runs       서버에서 받은 실행 기록. ★못 받았으면 `null`★ (0건과 다르다)
 * @param justRan    이번 회에 「지금 실행」 으로 받아 쥔 출력(있으면 그것이 가장 최신이다)
 * @param scheduled  이 워크플로우가 정의된 시각에 **자동으로 도는가**
 *                   (`!on_demand_only`). 온디맨드면 「아직 돈 적 없다」 를 다르게 적는다.
 * @param enabled    고객이 이 워크플로우 스위치를 **켜 두었는가**. 꺼 두면 서버가
 *                   「정의된 시각」 결과를 안 내려주므로(위 머리주석) 0건인 이유가
 *                   «아직 안 지났다» 가 아니라 «꺼 두었다» 다 — 그걸 적는다.
 * @returns 상자를 그리지 않을 회면 `null`.
 */
export function workflowLastRunView(opts: {
  runs: readonly WorkflowRunLike[] | null | undefined;
  justRan?: string | null;
  scheduled: boolean;
  enabled?: boolean;
}): WorkflowLastRunView | null {
  const { runs, justRan, scheduled, enabled = true } = opts;

  // ⑴ 이번 회에 직접 돌린 결과가 있으면 그것이 가장 최신이다 — 서버를 다시 안 묻는다.
  if (typeof justRan === 'string' && justRan.trim().length > 0) {
    return { title: '최근 결과 · 지금 실행', body: justRan, hasOutput: true };
  }

  // ⑵ 로그를 못 받은 회 — 「결과가 없다」 고 하지 않는다(§178). 상자를 안 그린다.
  //    (화면이 목록 자체를 못 받은 회의 안내는 `workflowListState` 가 따로 적는다.)
  if (runs == null) return null;

  const latest = pickLatestRun(runs);
  if (latest) {
    const how = latest.user_id == null ? '정의된 시각' : '지금 실행';
    const when = formatRunTimeKST(latest.finished_at);
    return {
      title: when ? `최근 결과 · ${how} ${when}` : `최근 결과 · ${how}`,
      body: (latest.output_md ?? '').trim(),
      hasOutput: true,
    };
  }

  // ⑶ 받았는데 0건 — 왜 0건인지가 **둘**이다. 섞어 적으면 거짓이 된다.
  if (!scheduled) return null;
  // ⑶-ᵃ 꺼 두었다 — 시각은 지났을 수 있다. 「아직 안 지났다」 고 적지 않는다.
  //      ★「실행이 멈춘다」 고도 적지 않는다★ 서버는 여전히 돈다(머리주석).
  if (!enabled) {
    return {
      title: '최근 결과',
      body: "꺼져 있습니다. 켜면 정의된 시각에 돈 결과가 여기에 표시됩니다. '지금 실행' 은 꺼 둔 채로도 쓸 수 있습니다.",
      hasOutput: false,
    };
  }
  // ⑶-ᵇ 켜 두었는데 0건 — «아직 그 시각이 안 지났다» 가 사실이다.
  return {
    title: '최근 결과',
    body: "아직 실행된 결과가 없습니다. 정의된 시각이 지나면 여기에 표시됩니다. '지금 실행' 으로 먼저 받아 볼 수 있습니다.",
    hasOutput: false,
  };
}

export default workflowLastRunView;

/**
 * 「⚡ AI 자동화」 카드가 **정의된 시각에 돈 결과**를 적는 규칙을 못질한다.
 *
 * 2026-10-02 실측 — 자동 실행은 되고 결과도 `RUNS_DIR` 에 쌓이는데, 그 결과를 화면으로
 * 꺼내 오는 줄이 **0줄**이었다(`getWorkflowLogs` 를 부르는 화면 0곳). 이 시험은 ⑴ 못 받은
 * 회와 0건인 회를 섞지 않는지 ⑵ 실패·빈 출력을 결과로 세지 않는지 ⑶ 시각이 KST 로
 * 찍히는지를 본다. 서버쪽 짝은 `alpha-backend/tests/test_v92_endpoints.py` 의
 * `test_workflows_logs_*`(인증·소유자 판정)다.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import {
  workflowLastRunView,
  pickLatestRun,
  formatRunTimeKST,
} from './workflowLastRun';

const run = (over: Record<string, unknown> = {}) => ({
  user_id: null,
  finished_at: 1_759_000_000,
  status: 'completed',
  output_md: '# 결과\n본문',
  ...over,
});

describe('★못 받은 것과 0건을 섞지 않는다(§178)★', () => {
  it('로그를 못 받은 회(null)에는 상자를 그리지 않는다 — 「없다」 고 말하지 않는다', () => {
    expect(workflowLastRunView({ runs: null, scheduled: true })).toBeNull();
    expect(workflowLastRunView({ runs: undefined, scheduled: true })).toBeNull();
  });

  it('0건이면 «아직 없다 + 언제 생긴다» 를 적는다 — 자동으로 도는 워크플로우', () => {
    const v = workflowLastRunView({ runs: [], scheduled: true });
    expect(v).not.toBeNull();
    expect(v!.hasOutput).toBe(false);
    expect(v!.body).toContain('정의된 시각');
    expect(v!.body).toContain('지금 실행');
  });

  it('온디맨드 워크플로우는 0건일 때 상자를 안 그린다 — 기다릴 시각이 없다', () => {
    expect(workflowLastRunView({ runs: [], scheduled: false })).toBeNull();
  });
});

describe('결과로 세는 것 / 안 세는 것', () => {
  it('실패한 실행은 결과가 아니다', () => {
    const v = workflowLastRunView({
      runs: [run({ status: 'failed', output_md: '깨진 결과' })],
      scheduled: true,
    });
    expect(v!.hasOutput).toBe(false);
  });

  it('출력이 빈 실행은 결과가 아니다', () => {
    expect(pickLatestRun([run({ output_md: '   ' })])).toBeNull();
    expect(pickLatestRun([run({ output_md: null })])).toBeNull();
  });

  it('여러 건이면 finished_at 이 가장 큰 것을 고른다 — 서버 순서에 기대지 않는다', () => {
    const picked = pickLatestRun([
      run({ finished_at: 1_000, output_md: '옛것' }),
      run({ finished_at: 9_000, output_md: '새것' }),
      run({ finished_at: 5_000, output_md: '중간' }),
    ]);
    expect(picked!.output_md).toBe('새것');
  });

  it('새것이 실패면 그 앞의 성공한 것을 고른다', () => {
    const picked = pickLatestRun([
      run({ finished_at: 9_000, status: 'failed', output_md: 'x' }),
      run({ finished_at: 5_000, output_md: '성공한 결과' }),
    ]);
    expect(picked!.output_md).toBe('성공한 결과');
  });
});

describe('★어떻게 돈 결과인지를 말한다★', () => {
  it('user_id 가 없으면 「정의된 시각」 — 스케줄러가 돌린 것이다', () => {
    const v = workflowLastRunView({ runs: [run({ user_id: null })], scheduled: true });
    expect(v!.title).toContain('정의된 시각');
    expect(v!.hasOutput).toBe(true);
  });

  it('user_id 가 있으면 「지금 실행」 — 본인이 눌러 돌린 것이다', () => {
    const v = workflowLastRunView({ runs: [run({ user_id: 7 })], scheduled: true });
    expect(v!.title).toContain('지금 실행');
  });

  it('이번 회에 직접 돌린 출력이 있으면 그것이 가장 최신이다', () => {
    const v = workflowLastRunView({
      runs: [run({ output_md: '서버에 있던 옛 결과' })],
      justRan: '방금 받은 결과',
      scheduled: true,
    });
    expect(v!.body).toBe('방금 받은 결과');
    expect(v!.title).toContain('지금 실행');
  });

  it('빈 문자열을 「지금 실행」 결과로 치지 않는다', () => {
    const v = workflowLastRunView({ runs: [], justRan: '   ', scheduled: true });
    expect(v!.hasOutput).toBe(false);
  });
});

describe('시각은 KST 고정 — 카드의 「📅 평일 08:30 KST」 와 눈으로 맞춰 본다', () => {
  it('epoch 를 KST 월/일 시:분 으로 찍는다', () => {
    // 2026-10-02 08:30 KST = 2026-10-01 23:30 UTC (python: datetime(…, tz=+09).timestamp())
    expect(formatRunTimeKST(1_790_897_400)).toBe('10/02 08:30');
    // 한 주 뒤 — 같은 시각이 날짜만 바뀌어 찍힌다(오프셋이 섞이면 여기서 깨진다)
    expect(formatRunTimeKST(1_790_897_400 + 7 * 86_400)).toBe('10/09 08:30');
  });

  it('시각 칸이 비면 제목에 시각을 적지 않는다 — 0으로 만들어 찍지 않는다', () => {
    const v = workflowLastRunView({ runs: [run({ finished_at: null })], scheduled: true });
    expect(v!.title).toBe('최근 결과 · 정의된 시각');
    expect(formatRunTimeKST(0)).toBe('');
    expect(formatRunTimeKST(undefined)).toBe('');
  });
});

describe('서버가 남의 결과를 주지 않는 전제를 못질한다', () => {
  const BACKEND = join(__dirname, '..', '..', '..', 'alpha-backend');

  it('`/logs` 는 인증이 필수이고 viewer_id 로 걸러 준다', () => {
    const route = readFileSync(join(BACKEND, 'app/api/routes/ai_workflows.py'), 'utf-8');
    const logsBlock = route.slice(route.indexOf('/{name}/logs'));
    expect(logsBlock).toContain('Depends(get_current_user)');
    expect(logsBlock).toContain('viewer_id=current_user.id');
  });

  it('소유자 판정이 서버에 있다 — 없어지면 이 화면이 남의 결과를 그린다', () => {
    const executor = readFileSync(join(BACKEND, 'app/ai/workflows/executor.py'), 'utf-8');
    expect(executor).toContain('def is_run_visible_to(');
  });
});

describe('★스위치가 결과를 가른다 — 꺼 둔 회를 「아직 안 지났다」 고 적지 않는다★', () => {
  // 2026-10-02 실측 — 스위치는 `user_enables.json` 에만 쌓이고 ★읽는 코드가 0곳★
  // 이었다. 같은 날 `/logs` 가 그걸 읽기 시작해, 꺼 둔 워크플로우의 「정의된 시각」
  // 결과는 내려오지 않는다 — 그 회에 「아직 그 시각이 안 지났다」 고 적으면 거짓이다.
  it('꺼 두고 0건이면 «꺼져 있다» 를 적는다 — 「아직 없다」 를 적지 않는다', () => {
    const v = workflowLastRunView({ runs: [], scheduled: true, enabled: false });
    expect(v).not.toBeNull();
    expect(v!.hasOutput).toBe(false);
    expect(v!.body).toContain('꺼져 있습니다');
    expect(v!.body).not.toContain('아직 실행된 결과가 없습니다');
  });

  it('꺼진 회에도 켜는 뜻과 「지금 실행」 길을 같이 적는다', () => {
    const v = workflowLastRunView({ runs: [], scheduled: true, enabled: false });
    expect(v!.body).toContain('켜면');
    expect(v!.body).toContain('정의된 시각');
    expect(v!.body).toContain('지금 실행');
  });

  it('★「자동 실행이 멈춘다」 고 적지 않는다(§178)★ — 서버는 여전히 돈다', () => {
    const v = workflowLastRunView({ runs: [], scheduled: true, enabled: false });
    expect(v!.body).not.toMatch(/멈춤|멈춥|중단|실행되지 않/);
  });

  it('켜 두고 0건이면 종전 그대로 «아직 없다 + 언제 생긴다» 다', () => {
    const v = workflowLastRunView({ runs: [], scheduled: true, enabled: true });
    expect(v!.body).toContain('아직 실행된 결과가 없습니다');
  });

  it('칸을 안 주면 종전과 똑같다 — 다른 호출자 영향 0건', () => {
    expect(workflowLastRunView({ runs: [], scheduled: true })!.body)
      .toBe(workflowLastRunView({ runs: [], scheduled: true, enabled: true })!.body);
  });

  it('★꺼 뒀어도 내가 직접 누른 결과는 그대로 적는다★ — 스위치가 그걸 가리면 다른 거짓이다', () => {
    const mine = run({ user_id: 7 });
    const v = workflowLastRunView({ runs: [mine], scheduled: true, enabled: false });
    expect(v!.hasOutput).toBe(true);
    expect(v!.title).toContain('지금 실행');
    const now = workflowLastRunView({ runs: [], justRan: '# 방금', scheduled: true, enabled: false });
    expect(now!.hasOutput).toBe(true);
  });

  it('온디맨드 카드는 스위치와 무관하게 상자를 안 그린다', () => {
    expect(workflowLastRunView({ runs: [], scheduled: false, enabled: false })).toBeNull();
  });
});

describe('서버가 스위치를 실제로 읽는다 — 안 읽으면 위 안내문이 거짓이 된다', () => {
  const BE = join(__dirname, '..', '..', '..', 'alpha-backend');

  it('`/logs` 가 켜짐 목록을 끼워 넣는다', () => {
    const route = readFileSync(join(BE, 'app/api/routes/ai_workflows.py'), 'utf-8');
    // ★맨 위 요약 주석이 아니라 **함수 본문**에서 센다★ — `'/{name}/logs'` 로
    // 자르면 모듈 docstring 부터 잘려 `/enabled` 엔드포인트까지 들어온다(헐렁하다).
    const logsBlock = route.slice(route.indexOf('def logs('));
    expect(logsBlock).toContain('viewer_enabled=');
    expect(logsBlock).toContain('list_enabled_for_user(current_user.id)');
  });

  it('판정 함수가 그 목록을 받는다', () => {
    const executor = readFileSync(join(BE, 'app/ai/workflows/executor.py'), 'utf-8');
    expect(executor).toMatch(/def is_run_visible_to\([\s\S]*?viewer_enabled/);
  });
});

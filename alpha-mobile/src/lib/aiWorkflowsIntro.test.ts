/**
 * 「⚡ AI 자동화」 맨 윗줄이 **오지 않는 알림을 약속하지 않는지** 못질한다.
 *
 * 2026-10-02 실측 — 그 자리에 「… 결과를 **텔레그램/푸시로 발송합니다**」가 박혀
 * 있었는데 고객에게 닿는 채널은 **0개**였다 ::
 *   · 자동 실행은 `app/ai/workflows/scheduler.py` 하나이고, 그 결과를 보내는 유일한
 *     갈래가 `_push_to_telegram` → `telegram_alert.send_telegram_alert` 다.
 *     그 함수는 chat_id 를 **하나로 고정**해 보낸다(운영자) — 고객 계정을 안 본다.
 *   · 푸시·알림함은 그 경로에 **0건**이다(`fcm`·`inbox`·`Notification` grep 0).
 *
 * ★이 시험은 «글귀만» 보지 않는다★ 아래 `백엔드 소스로 다시 센다` 묶음이 실제
 * 백엔드 파일을 읽어, 채널이 생기면 **글귀와 같이** 깨지게 해 둔다.
 * (짝: `aiWorkflowsLineHeights.test.ts` 가 같은 줄의 **줄 높이**를 못 박는다.)
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import {
  workflowsIntroText,
  WORKFLOW_RESULT_CHANNELS,
  WORKFLOW_RESULT_PATH,
  WORKFLOW_RESULT_VIEW,
} from './aiWorkflowsIntro';
import { workflowLastRunView } from './workflowLastRun';

const BACKEND = join(__dirname, '..', '..', '..', 'alpha-backend');
const read = (rel: string) => readFileSync(join(BACKEND, rel), 'utf-8');

describe('★오지 않는 것을 «온다» 고 하지 않는다★', () => {
  it('「텔레그램」 을 한 글자도 적지 않는다 — 고객 채널이 아니다', () => {
    expect(workflowsIntroText()).not.toContain('텔레그램');
  });

  it('결과가 푸시·알림으로 «온다» 고 하지 않는다', () => {
    const t = workflowsIntroText();
    expect(t).toContain('오지 않');
    expect(t).not.toMatch(/푸시[^.]*로 (발송|전송)/);
  });

  it('고객에게 닿는 채널 한 벌이 비어 있다 — 비었으면 비었다고 적는다', () => {
    expect(WORKFLOW_RESULT_CHANNELS).toHaveLength(0);
  });
});

describe('사실인 것은 지우지 않는다', () => {
  it('정의된 시각에 자동 실행된다는 것은 그대로 말한다', () => {
    const t = workflowsIntroText();
    expect(t).toContain('정의된 시각');
    expect(t).toContain('자동 실행');
  });

  it('결과가 **쌓여 있는 자리**로 보낸다 — 카드의 「최근 결과」', () => {
    // 2026-10-02 — 이 줄은 종전에 「지금 실행」 이 결과를 보는 **유일한** 길이라
    // 그렇게 적었다. 자동 실행 결과를 같은 상자에 꺼내 온 뒤로는 사실이 아니다.
    expect(WORKFLOW_RESULT_VIEW).toBe('최근 결과');
    expect(workflowsIntroText()).toContain(WORKFLOW_RESULT_VIEW);
  });

  it('「지금 실행」 길도 안 없어졌다 — 아직 안 돈 회의 안내문이 그 길을 적는다', () => {
    expect(WORKFLOW_RESULT_PATH).toBe('지금 실행');
    const empty = workflowLastRunView({ runs: [], scheduled: true });
    expect(empty!.body).toContain(WORKFLOW_RESULT_PATH);
  });

  it('「반드시」 같은 단정을 쓰지 않는다', () => {
    expect(workflowsIntroText()).not.toMatch(/반드시|무조건|항상/);
  });
});

describe('백엔드 소스로 다시 센다 — 채널이 생기면 여기서 깨진다', () => {
  const scheduler = read('app/ai/workflows/scheduler.py');
  const executor = read('app/ai/workflows/executor.py');
  const route = read('app/api/routes/ai_workflows.py');
  const all = scheduler + executor + route;

  it('워크플로우 경로에 푸시·알림함 발송이 0건이다', () => {
    // 생기면 맨 윗줄의 「오지 않고」 가 거짓이 된다 — 그때 같이 고치라고 여기서 깨진다.
    expect(all).not.toMatch(/_fcm_push|_save_.*inbox|NotificationModel|send_push/);
  });

  it('텔레그램 발송은 고객 계정을 보지 않는다 — chat_id 가 고정이다', () => {
    expect(scheduler).toContain('send_telegram_alert');
    const alert = read('app/services/telegram_alert.py');
    // `send_telegram_alert(message)` 는 user_id 를 받지 않는다 — 받게 되면 이 줄이 깨진다.
    expect(alert).toMatch(/def send_telegram_alert\(message: str\) -> bool:/);
    expect(alert).toContain('TELEGRAM_ALERT_CHAT_ID');
  });

  it('고객이 등록한 알림 채널(webhook)을 이 경로가 읽지 않는다', () => {
    expect(all).not.toMatch(/alert_channel|webhook/i);
  });
});

describe('★스위치가 하는 일을 적는다 — 2026-10-02 에 실제로 하게 됐다★', () => {
  it('「켜 둔 것만」 표시된다고 적는다', () => {
    const t = workflowsIntroText();
    expect(t).toContain('켜 둔 것만');
    expect(t).toContain(WORKFLOW_RESULT_VIEW);
  });

  it('★자동 실행이 «멈춘다» 고는 적지 않는다(§178)★ — 서버는 여전히 돌린다', () => {
    const t = workflowsIntroText();
    expect(t).toContain('자동 실행됩니다');
    expect(t).not.toMatch(/멈춤|멈춥|중단|실행되지 않/);
  });

  it('★서버가 그 스위치를 실제로 읽는다★ — 안 읽으면 이 글귀가 거짓이 된다', () => {
    const route = read('app/api/routes/ai_workflows.py');
    // ★함수 본문에서 센다★ 모듈 docstring 부터 자르면 `/enabled` 엔드포인트의
    // 같은 호출이 걸려, 게이트를 떼도 초록이 된다(2026-10-02 에 되돌려 확인했다).
    const logsBlock = route.slice(route.indexOf('def logs('));
    expect(logsBlock).toContain('list_enabled_for_user(current_user.id)');
    expect(read('app/ai/workflows/executor.py')).toMatch(
      /def is_run_visible_to\([\s\S]*?viewer_enabled/,
    );
  });

  it('★스케줄러는 그대로 전부 돌린다 — 그래서 「멈춘다」 고 안 적는다★', () => {
    const sched = read('app/ai/workflows/scheduler.py');
    // 이 사실이 바뀌면(스케줄러가 켜짐을 읽게 되면) 맨 윗줄을 다시 적어야 한다.
    expect(sched).toContain('list_workflows()');
    expect(sched).not.toContain('list_enabled_for_user');
  });
});

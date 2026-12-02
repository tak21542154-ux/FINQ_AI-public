import { describe, it, expect } from 'vitest';
import { communityBlockState, communityUnblockState, communityClearBlocksState, communityBlockCountState, settle, type BlockReply, type BlocksCountReply, type ClearBlocksReply, type Settled } from './communityBlockState';

const ok = (data: BlockReply): Settled<BlockReply> => ({ data, err: null });
const fail = (err: unknown = new Error('500')): Settled<BlockReply> => ({ data: null, err });

describe('communityBlockState', () => {
  it('서버가 blocked 를 못 박으면 차단으로 본다', () => {
    const s = communityBlockState({ result: ok({ blocked: true }) });
    expect(s.blocked).toBe(true);
    expect(s.failed).toBe(false);
    expect(s.title).toContain('차단했습니다');
  });

  it('★차단돼도 화면에 남을 문구가 있다★ (이 조각이 고친 것 — 예전에는 Alert 를 닫으면 바로 목록으로 튕겼다)', () => {
    const s = communityBlockState({ result: ok({ blocked: true }) });
    expect(s.title).not.toBeNull();
    expect(s.desc).not.toBeNull();
    // 무엇이 달라지는지를 이름으로 말한다 — 목록에서 빠진다는 사실
    expect(s.desc).toContain('목록에서 빠집니다');
  });

  it('★2xx 라도 blocked 가 없으면 차단됐다고 말하지 않는다★ (§178 성공 위장 금지)', () => {
    const s = communityBlockState({ result: ok({}) });
    expect(s.blocked).toBe(false);
    expect(s.failed).toBe(true);
    expect(s.title).toContain('확인되지 않았습니다');
  });

  it('본문이 아예 없어도 차단됐다고 말하지 않는다', () => {
    const s = communityBlockState({ result: ok(null) });
    expect(s.blocked).toBe(false);
    expect(s.failed).toBe(true);
  });

  it('blocked:false 는 차단이 아니다', () => {
    const s = communityBlockState({ result: ok({ blocked: false }) });
    expect(s.blocked).toBe(false);
    expect(s.failed).toBe(true);
  });

  it('★실패가 조용히 사라지지 않는다★ 서버가 준 사유를 그대로 쓴다', () => {
    // 백엔드는 자기차단·AI 글을 400 으로 막고 사유를 이름으로 준다(`community.py:352~354`)
    const s = communityBlockState({ result: fail(new Error('API Error: 400 — 자기 자신은 차단할 수 없습니다.')) });
    expect(s.failed).toBe(true);
    expect(s.desc).toContain('자기 자신은 차단할 수 없습니다.');
    expect(s.desc).toContain('아직 차단되지 않았습니다');
  });

  it('사유가 없는 오류도 지어내지 않는다', () => {
    const s = communityBlockState({ result: fail({}) });
    expect(s.failed).toBe(true);
    expect(s.desc).toContain('알 수 없는 오류');
  });

  it('★확인되지 않았으면 목록으로 보내지 않는다★ (확인 못 한 채 화면이 사라지면 안 된다)', () => {
    expect(communityBlockState({ result: ok({ blocked: true }) }).canLeave).toBe(true);
    expect(communityBlockState({ result: ok({}) }).canLeave).toBe(false);
    expect(communityBlockState({ result: fail() }).canLeave).toBe(false);
  });

  it('settle 은 던지는 요청을 값으로 바꾼다 — 화면이 스피너로 되돌아가지 않게', async () => {
    const good = await settle<BlockReply>(Promise.resolve({ blocked: true }));
    expect(communityBlockState({ result: good }).blocked).toBe(true);

    const bad = await settle<BlockReply>(Promise.reject(new Error('네트워크 연결 없음')));
    const s = communityBlockState({ result: bad });
    expect(s.failed).toBe(true);
    expect(s.desc).toContain('네트워크 연결 없음');
  });
});

describe('communityUnblockState (되돌리기)', () => {
  it('서버가 blocked:false 를 못 박아야 해제로 본다', () => {
    const s = communityUnblockState({ result: ok({ blocked: false }) });
    expect(s.unblocked).toBe(true);
    expect(s.failed).toBe(false);
    expect(s.desc).toContain('목록에 다시 나옵니다');
  });

  it('★2xx 를 받았다고 해제됐다고 말하지 않는다★ (§178)', () => {
    // 봉투가 비었거나 blocked 가 true 로 남아 있으면 해제된 것이 아니다
    expect(communityUnblockState({ result: ok({}) }).unblocked).toBe(false);
    expect(communityUnblockState({ result: ok({ blocked: true }) }).unblocked).toBe(false);
    expect(communityUnblockState({ result: ok(null) }).failed).toBe(true);
    expect(communityUnblockState({ result: ok({}) }).desc).toContain('다시 해제해도 문제되지 않습니다');
  });

  it('실패하면 사유를 그대로 쓰고 아직 차단 상태임을 밝힌다', () => {
    const s = communityUnblockState({ result: fail(new Error('API Error: 404 — 글을 찾을 수 없습니다.')) });
    expect(s.failed).toBe(true);
    expect(s.desc).toContain('글을 찾을 수 없습니다.');
    expect(s.desc).toContain('아직 차단된 상태입니다');
  });

  it('사유가 없는 오류도 지어내지 않는다', () => {
    expect(communityUnblockState({ result: fail({}) }).desc).toContain('알 수 없는 오류');
  });

  it('settle 은 던지는 해제 요청도 값으로 바꾼다', async () => {
    const bad = await settle<BlockReply>(Promise.reject(new Error('네트워크 연결 없음')));
    const s = communityUnblockState({ result: bad });
    expect(s.failed).toBe(true);
    expect(s.desc).toContain('네트워크 연결 없음');
  });
});


describe('communityClearBlocksState (전부 해제 — 글 번호를 잃은 고객의 유일한 되돌림)', () => {
  const okc = (data: ClearBlocksReply): Settled<ClearBlocksReply> => ({ data, err: null });
  const failc = (err: unknown = new Error('500')): Settled<ClearBlocksReply> => ({ data: null, err });

  it('남은 차단이 0 이라고 서버가 못 박아야 해제로 본다', () => {
    const s = communityClearBlocksState({ result: okc({ removed: 3, count: 0 }) });
    expect(s.cleared).toBe(true);
    expect(s.failed).toBe(false);
    expect(s.count).toBe(0);
    expect(s.desc).toContain('3명');
    expect(s.desc).toContain('다시 나옵니다');
  });

  it('풀 것이 없었으면 해제했다고 말하지 않는다', () => {
    const s = communityClearBlocksState({ result: okc({ removed: 0, count: 0 }) });
    expect(s.cleared).toBe(true);
    expect(s.title).toContain('해제할 차단이 없었습니다');
  });

  it('★§178★ count 를 안 주면 풀렸다고 하지 않는다', () => {
    expect(communityClearBlocksState({ result: okc({}) }).cleared).toBe(false);
    expect(communityClearBlocksState({ result: okc(null) }).failed).toBe(true);
    expect(communityClearBlocksState({ result: okc({}) }).count).toBeNull();
  });

  it('일부만 풀렸으면 남은 수를 그대로 말한다', () => {
    const s = communityClearBlocksState({ result: okc({ removed: 1, count: 2 }) });
    expect(s.cleared).toBe(false);
    expect(s.failed).toBe(true);
    expect(s.count).toBe(2);
    expect(s.desc).toContain('2명');
  });

  it('실패하면 사유를 그대로 쓰고 차단이 남아 있음을 밝힌다', () => {
    const s = communityClearBlocksState({ result: failc(new Error('네트워크 연결 없음')) });
    expect(s.failed).toBe(true);
    expect(s.desc).toContain('네트워크 연결 없음');
    expect(s.desc).toContain('그대로 남아 있습니다');
  });

  it('settle 은 던지는 전부해제 요청도 값으로 바꾼다', async () => {
    const bad = await settle<ClearBlocksReply>(Promise.reject(new Error('API Error: 401')));
    expect(communityClearBlocksState({ result: bad }).cleared).toBe(false);
  });
});

// ── 조각 ㉠³ — 사유가 영어로 나가던 것 ────────────────────────────────
// `api/client.ts` 는 `API Error: <상태코드> — <사유>` 로 던지고, 서버까지 못 가면
// React Native 가 `Network request failed` 를 던진다. 그 값이 화면 문장 안에
// 괄호로 그대로 박혀 나갔다. 이제 `lib/apiErrorText` 를 거친다.
describe('communityBlockState — 사유를 고객이 읽을 말로 (조각 ㉠³)', () => {
  it('차단 실패가 서버에 닿지도 못한 것이면 한국어로 말한다', () => {
    const s = communityBlockState({ result: fail(new Error('Network request failed')) });
    expect(s.desc).toContain('서버에 연결하지 못했습니다');
    expect(s.desc).not.toContain('Network request failed');
  });

  it('해제 실패도 같은 규칙 한 벌이다', () => {
    const s = communityUnblockState({ result: fail(new Error('Network request failed')) });
    expect(s.desc).toContain('서버에 연결하지 못했습니다');
    expect(s.desc).not.toContain('Network request failed');
  });
});


// ── 차단 수를 «읽지 못한» 회 ──────────────────────────────────────────────
// 왜 생겼나 — 설정 > 커뮤니티의 「차단한 작성자」 줄이 실패를 `catch {}` 로 삼키고
// 수만 `null` 로 두었다. 그래서 ⑴ 사유가 어디에도 안 남고 ⑵ 그 자리에서 다시
// 물어볼 길이 «화면을 나갔다 오는 것» 뿐이었고 ⑶ 서버가 수를 안 줘도 그것을
// 「undefined명」 으로 그렸다.

const cOk = (data: BlocksCountReply): Settled<BlocksCountReply> => ({ data, err: null });
const cFail = (err: unknown = new Error('API Error: 500 — 서버 오류')): Settled<BlocksCountReply> =>
  ({ data: null, err });

describe('communityBlockCountState', () => {
  it('아직 안 읽은 회는 «조회 불가» 라고 단정하지 않는다', () => {
    const s = communityBlockCountState({ result: null });
    expect(s.value).toBe('읽는 중…');
    expect(s.failed).toBe(false);
    expect(s.canRetry).toBe(false);
    expect(s.canClear).toBe(false);
  });

  it('못 읽은 회는 사유를 이름으로 말하고 [다시 시도] 를 낸다', () => {
    const s = communityBlockCountState({ result: cFail() });
    expect(s.count).toBeNull();
    expect(s.failed).toBe(true);
    expect(s.value).toBe('조회 불가');
    expect(s.canRetry).toBe(true);
    expect(s.canClear).toBe(false);
    // `API Error: 500 — ` 접두사는 고객에게 안 보인다(`apiErrorText`).
    expect(s.desc).toContain('서버 오류');
    expect(s.desc).not.toContain('API Error');
  });

  it('전화가 끊긴 회도 그 사유 그대로', () => {
    const s = communityBlockCountState({ result: cFail(new Error('Network request failed')) });
    expect(s.failed).toBe(true);
    expect(s.desc).not.toContain('Network request failed');
  });

  it('★원인을 고르지 않는다★ 사유를 이름으로 말한 뒤 «로그인·네트워크를 확인하라» 고 단정하지 않는다', () => {
    // 세 갈래 — 서버가 넘어진 회 · 닿지 못한 회 · 세션이 만료된 회.
    const descs = [
      communityBlockCountState({ result: cFail() }).desc,
      communityBlockCountState({ result: cFail(new Error('Network request failed')) }).desc,
      communityBlockCountState({
        result: cFail(new Error('API Error: 401 — Not authenticated')),
      }).desc,
    ];
    for (const d of descs) {
      // 확인되지 않은 원인을 확인된 것처럼 말하지 않는다(§178).
      expect(d).not.toContain('로그인 및 네트워크 상태를 확인');
      expect(d).not.toContain('네트워크 상태를 확인한 뒤');
      // 그래도 할 일 한 줄은 남는다 — 이 조회는 다시 눌러도 같은 일이 두 번 안 일어난다.
      expect(d).toContain('다시 시도해 주세요');
    }
    // 세션이 만료된 회는 그 사유가 «로그인» 을 말한다 — 사유를 지우는 것이 아니다.
    expect(descs[2]).toContain('로그인');
  });

  it('형제 셋과 같은 말을 쓴다 — 사유 뒤 꼬리말이 갈라져 있지 않다', () => {
    const count = communityBlockCountState({ result: cFail() }).desc;
    const block = communityBlockState({ result: fail() }).desc;
    const unblock = communityUnblockState({ result: fail() }).desc;
    for (const d of [count, block, unblock]) {
      expect(d).toContain('다시 시도해 주세요.');
      expect(d).not.toContain('상태를 확인한 뒤');
    }
  });

  it('★2xx 인데 수가 없으면 「undefined명」 이라고 적지 않는다★', () => {
    const s = communityBlockCountState({ result: cOk({}) });
    expect(s.count).toBeNull();
    expect(s.failed).toBe(true);
    expect(s.value).toBe('조회 불가');
    expect(s.value).not.toContain('undefined');
    expect(s.canRetry).toBe(true);
    // 사유가 없으면 지어내지 않는다 — 괄호 사유가 붙지 않는다.
    expect(s.desc).toContain('서버가 차단 수를 알려주지 않았습니다');
  });

  it('0명은 실패가 아니다 — [다시 시도] 도 [모두 해제] 도 없다', () => {
    const s = communityBlockCountState({ result: cOk({ count: 0 }) });
    expect(s.count).toBe(0);
    expect(s.failed).toBe(false);
    expect(s.value).toBe('0명');
    expect(s.canRetry).toBe(false);
    expect(s.canClear).toBe(false);
  });

  it('차단이 있으면 수를 적고 [모두 해제] 를 낸다', () => {
    const s = communityBlockCountState({ result: cOk({ count: 3 }) });
    expect(s.count).toBe(3);
    expect(s.value).toBe('3명');
    expect(s.canClear).toBe(true);
    expect(s.canRetry).toBe(false);
    expect(s.desc).toContain('3명');
  });

  it('진행 중인 일이 줄에 먼저 적힌다 — 해제 중 > 다시 읽는 중', () => {
    expect(
      communityBlockCountState({ result: cOk({ count: 3 }), clearing: true, reloading: true }).value,
    ).toBe('해제 중…');
    expect(
      communityBlockCountState({ result: cFail(), reloading: true }).value,
    ).toBe('다시 읽는 중…');
  });

  it('★다시 읽는 중에도 실패 사실을 지우지 않는다★ 사유와 [다시 시도] 는 그대로다', () => {
    const s = communityBlockCountState({ result: cFail(), reloading: true });
    expect(s.failed).toBe(true);
    expect(s.canRetry).toBe(true);
  });
});

import { describe, it, expect } from 'vitest';
import {
  accessEventLabel,
  accessEventTone,
  accessDeviceLabel,
  accessDeviceFilters,
  accessFilterVisible,
  accessEventFilters,
  accessLogsEmptyState,
  accessLogTime,
  accessLogWhere,
  accessClientAppLabel,
  accessClientAppFilters,
  ACCESS_EVENT_FILTERS,
  accessLogKey,
  appendAccessLogs,
  accessLogMoreView,
  ACCESS_LOG_PAGE_SIZE,
  ACCESS_DAYS_OPTIONS,
  refreshAccessLogs,
} from './accessLogView';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

describe('accessEventLabel', () => {
  it('백엔드가 적는 세 값을 고객 말로 옮긴다', () => {
    expect(accessEventLabel('login')).toBe('로그인');
    expect(accessEventLabel('login_fail')).toBe('로그인 실패');
    expect(accessEventLabel('token_refresh')).toBe('토큰 갱신');
  });

  it('옛 표기(login_failed·refresh)도 같은 이름으로 읽는다', () => {
    expect(accessEventLabel('login_failed')).toBe('로그인 실패');
    expect(accessEventLabel('refresh')).toBe('토큰 갱신');
  });

  it('★§178★ 모르는 이벤트는 지어내지 않고 원문을 적는다', () => {
    expect(accessEventLabel('weird_new_event')).toBe('weird_new_event');
    expect(accessEventLabel('')).toBe('-');
  });
});

describe('accessEventTone', () => {
  it('로그인 실패만 눈에 띄는 갈래다 — 보안 화면에서 봐야 할 줄이다', () => {
    expect(accessEventTone('login_fail')).toBe('bad');
    expect(accessEventTone('login_failed')).toBe('bad');
    expect(accessEventTone('login')).toBe('good');
    // 토큰 갱신은 앱이 알아서 내는 기록이라 가장 많다 — 강조하면 볼 줄을 가린다.
    expect(accessEventTone('token_refresh')).toBe('muted');
  });
});

describe('ACCESS_EVENT_FILTERS', () => {
  it('★§178★ 백엔드가 실제로 적지 않는 갈래는 올리지 않는다', () => {
    const values = ACCESS_EVENT_FILTERS.map((f) => f.value);
    // `email_change` 도 백엔드가 **실제로 적는다** — `auth.py` `change_my_email` 의
    // `_log_access(request, "email_change")`. 아래 시험이 그 파이썬 줄을 직접 읽는다.
    expect(values).toEqual([
      '', 'login', 'login_fail', 'token_refresh', 'logout',
      'password_reset_request', 'password_reset', 'password_change', 'email_change',
    ]);
  });

  it('★로그아웃도 칩에서 좁힐 수 있다 — 두 기기가 적는데 못 고르면 안 된다★', () => {
    // ★2026-09-30(조각 ᵈʳᵛ-ˡᵒᵍᵒᵘᵗᵃᶜˡ²)★ 이 자리는 바로 앞 회차까지
    // `not.toContain('logout')` 이었다. 그 규칙을 **지우지 않고 뒤집는다** —
    // 까닭이 바뀌었기 때문이다. 옛 까닭은 「일곱일 때 [구분] 줄이 몇 줄로 접히는지
    // 안 쟀다」였고, 이번에 `_measure_mobevbar.cjs` 로 32꼴 전부를 쟀다:
    // 줄이 느는 자리는 4꼴뿐이고 가장 나쁜 자리(360px·145%)는 한 톨도 안 깎인다.
    // 값이 적히는 곳: 폰 `store/auth.ts` `logout('user')` · PC `clearAuth('logout')`.
    const values = ACCESS_EVENT_FILTERS.map((f) => f.value);
    expect(values).toContain('logout');
    // ★차례도 PC 와 같아야 한다★ 세 차례를 다 재 보니 줄 수가 똑같아(32꼴 전부)
    // 줄로는 고를 것이 없었다. 그래서 PC 를 따라 「토큰 갱신」 뒤에 세운다 —
    // 두 기기를 오가는 고객이 같은 자리에서 같은 손잡이를 찾는다.
    expect(values.indexOf('logout')).toBe(values.indexOf('token_refresh') + 1);
  });

  it('★§178 — 세션 만료는 여기 없다★ 고객이 누른 회만 「로그아웃」으로 좁혀진다', () => {
    // `session-expired` 는 고객이 [로그아웃] 을 누른 적이 없는 회라 기록 자체를
    // 안 적는다(조각 ᵈʳᵛ-ˡᵒᵍᵒᵘᵗᵃᶜˡ). 그러니 칩에도 그 갈래가 서면 안 된다 —
    // 서면 고객은 「내가 누른 것」과 「밀려난 것」을 같은 칩에서 읽게 된다.
    const values = ACCESS_EVENT_FILTERS.map((f) => f.value);
    expect(values).not.toContain('session_expired');
    expect(values).not.toContain('session-expired');
  });

  it('★비밀번호가 바뀐 두 갈래를 칩에서 좁힐 수 있다 — 적히는데 못 고르면 안 된다★', () => {
    // 2026-09-30(조각 ᵈʳᵛ-ᵖʷᵃᶜˡᵒᵍ)부터 `password_reset.py` 의 세 자리가 실제로 적는다.
    // 적히는 갈래를 칩에 안 올리면 고객은 토큰 갱신 수십 줄을 눈으로 헤쳐야 한다.
    const values = ACCESS_EVENT_FILTERS.map((f) => f.value);
    expect(values).toContain('password_reset');
    expect(values).toContain('password_change');
    // ★한 칩으로 뭉개지 않았다★ 「변경」만 좁혀 보는 길이 남아야 한다 —
    // 그 줄은 «현재 비밀번호를 아는 누군가가 바꿨다» 는 뜻이다.
    // ★2026-09-30(조각 ᵈʳᵛ-ᵖʷʳᵛᵉᑫ¹) 둘 → 셋★ 「재설정 요청」이 올라왔다. 규칙은
    // «뭉개지 마라» 이고 세 값이 각각 서면 더 지켜진다 — PC 도 같은 길을 갔다.
    expect(values.filter((v) => v.startsWith('password_'))).toHaveLength(3);
  });

  it('★백엔드가 그 두 값을 실제로 받는다 — 고르면 400 이 되면 안 된다★', () => {
    // 칩 값은 `GET /api/access-logs` 의 `event` 로 그대로 나간다. 파이썬을 직접 읽는다.
    const py = readFileSync(
      join(__dirname, '../../../alpha-backend/app/api/routes/access_logs.py'), 'utf8',
    );
    const m = py.match(/VALID_EVENTS = \{([^}]*)\}/);
    expect(m, 'VALID_EVENTS 를 못 찾았다').toBeTruthy();
    for (const f of ACCESS_EVENT_FILTERS) {
      if (!f.value) continue;
      expect(m![1], `${f.value} 를 백엔드가 안 받는다`).toContain(`"${f.value}"`);
    }
  });

  it('★칩에 없어도 목록의 줄은 한국어로 선다★', () => {
    for (const ev of ['password_reset', 'password_change']) {
      expect(accessEventLabel(ev), `${ev} 가 원문 영문으로 뜬다`).not.toBe(ev);
      expect(accessEventLabel(ev)).toMatch(/비밀번호/);
    }
    // 두 사건은 **서로 다른 이름**이어야 한다 — 재설정은 현재 비밀번호를 모르는
    // 사람도 할 수 있고 변경은 아는 사람만 한다. 보안 화면에서 그 둘을 한 이름으로
    // 뭉개면 고객이 «내가 한 것인지» 를 가를 수 없다. PC 와 같은 글자다.
    expect(accessEventLabel('password_reset')).toBe('비밀번호 재설정');
    expect(accessEventLabel('password_change')).toBe('비밀번호 변경');
  });

  // ── 이메일 변경 (2026-09-30 · 조각 ᵈʳᵛ-ᵉᵐᵃⁱˡᵃᶜˡ) ──
  //
  // ★왜 폰에도 이름표가 서야 하나★ 이메일 주소를 바꾸는 화면은 **PC `MyPageModal`
  // 하나뿐**이고 폰에는 0곳이다. 그런데 접속 기록은 **계정 단위**라 폰만 쓰는 고객도
  // 그 줄을 본다 — 「내 PC 가 아닌 어딘가에서 내 이메일이 갈렸다」가 바로 그 고객이
  // 물어야 할 것이다. 이름표가 없으면 그 자리에 영문 `email_change` 가 뜬다.
  it('★백엔드가 실제로 `email_change` 를 적는다★', () => {
    const py = readFileSync(
      join(__dirname, '../../../alpha-backend/app/api/routes/auth.py'), 'utf8',
    );
    expect(py, 'change_my_email 이 접속 기록을 안 남긴다').toMatch(
      /_log_access\(request, "email_change"/,
    );
    const al = readFileSync(
      join(__dirname, '../../../alpha-backend/app/api/routes/access_logs.py'), 'utf8',
    );
    const m = al.match(/VALID_EVENTS = \{([^}]*)\}/);
    expect(m, 'VALID_EVENTS 를 못 찾았다').toBeTruthy();
    expect(m![1], 'email_change 를 백엔드가 안 받는다').toContain('"email_change"');
  });

  it('★목록의 줄은 한국어로 선다 — 「이메일 변경」★', () => {
    expect(accessEventLabel('email_change'), 'email_change 가 원문 영문으로 뜬다')
      .not.toBe('email_change');
    expect(accessEventLabel('email_change')).toBe('이메일 변경');
    // PC 와 **같은 글자**여야 한다 — 같은 사실을 두 기기가 다르게 말하면 둘 중 하나가
    // 곧 거짓이 된다(두 앱은 소스를 공유하지 않는다).
    const pc = readFileSync(
      join(__dirname, '../../../alpha-desktop/src/lib/accessLogView.ts'), 'utf8',
    );
    expect(pc).toContain("case 'email_change': return { label: '이메일 변경'");
  });

  // ★뒤집은 단정(2026-09-30 · 조각 ᵈʳᵛ-ᵉᵐᵃⁱˡᵃᶜˡ¹)★ 여기 있던 `not.toContain` 은
  // «영원히 올리지 마라» 가 아니라 «재고 올려라» 였다. 그 까닭(「일곱 → 여덟을 안 쟀다」)
  // 이 사라졌다 — `_measure_mobevbar.cjs` 에 `ship8` 을 더해 **32꼴 전부**를 쟀고,
  // 가장 나쁜 자리(360px·145%)가 3줄·4.34칸 **그대로**이며 32꼴 어디서도 3줄을 넘지
  // 않았다. 그래서 지우지 않고 **긍정 단정**으로 세운다.
  it('★폰 칩에 「이메일 변경」이 선다 — 재고 올렸다★', () => {
    expect(ACCESS_EVENT_FILTERS.map((f) => f.value)).toContain('email_change');
    expect(ACCESS_EVENT_FILTERS.find((f) => f.value === 'email_change')?.label)
      .toBe('이메일 변경');
  });

  it('★차례가 PC 셀렉트와 같다 — 「비밀번호 변경」 바로 뒤★', () => {
    const vals = ACCESS_EVENT_FILTERS.map((f) => f.value);
    expect(vals.indexOf('email_change')).toBe(vals.indexOf('password_change') + 1);
    // 두 기기의 손잡이 차례가 갈리면 화면을 옮겨 다니는 고객이 그것을 다시 찾아야 한다.
    // PC 쪽 표를 직접 읽어 못 박는다(두 앱은 소스를 공유하지 않는다).
    const pc = readFileSync(
      join(__dirname, '../../../alpha-desktop/src/lib/accessLogView.ts'), 'utf8',
    );
    const pcVals = [...pc.matchAll(/\{ value: '([a-z_]*)', label: '[^']*' \}/g)]
      .map((m) => m[1]);
    expect(pcVals.indexOf('email_change')).toBe(pcVals.indexOf('password_change') + 1);
  });


  // ── 재설정 «요청» (2026-09-30 · 조각 ᵈʳᵛ-ᵖʷʳᵛᵉᑫ) ──
  //
  // ★왜 폰에도 이름표가 서야 하나★ 비밀번호를 되찾는 두 길(이메일 코드·SMS 인증번호)
  // 은 폰에도 있고, 기록은 **계정 단위**다. 이름표가 없으면 그 자리에 영문
  // `password_reset_request` 가 뜬다. 여태 이 화면에 서던 「비밀번호 재설정」은
  // **코드를 맞혀 실제로 바뀐 회**만이라, 탈취자가 못 맞히면 한 줄도 안 남았다.
  it('★목록의 줄은 한국어로 선다 — 「비밀번호 재설정 요청」★', () => {
    expect(accessEventLabel('password_reset_request'), '원문 영문으로 뜬다')
      .not.toBe('password_reset_request');
    expect(accessEventLabel('password_reset_request')).toBe('비밀번호 재설정 요청');
    // 재설정 «성공» 과 **다른 이름**이어야 한다 — 보안 화면에서 다른 사건이다.
    expect(accessEventLabel('password_reset_request'))
      .not.toBe(accessEventLabel('password_reset'));
    // PC 와 **같은 글자**여야 한다(두 앱은 소스를 공유하지 않는다).
    const pc = readFileSync(
      join(__dirname, '../../../alpha-desktop/src/lib/accessLogView.ts'), 'utf8',
    );
    expect(pc).toContain(
      "case 'password_reset_request': return { label: '비밀번호 재설정 요청'",
    );
  });

  it('★이 줄은 「로그인 실패」와 같은 무게로 눈에 띈다★ 바뀐 뒤에는 이미 늦다', () => {
    // «내가 안 했으면 지금 당장 봐야 하는» 회다. `muted` 로 두면 토큰 갱신에 파묻힌다.
    expect(accessEventTone('password_reset_request')).toBe('bad');
    expect(accessEventTone('password_reset_request')).toBe(accessEventTone('login_fail'));
    // 성공한 재설정은 그대로 조용하다 — 그때는 이미 지난 일이다.
    expect(accessEventTone('password_reset')).toBe('muted');
  });

  // ★뒤집은 단정(2026-09-30 · 조각 ᵈʳᵛ-ᵖʷʳᵛᵉᑫ¹)★ 여기 있던 `not.toContain` 은
  // «영원히 올리지 마라» 가 아니라 «재고 올려라» 였다. 그 까닭(「여덟 → 아홉을 안 쟀다」)
  // 이 사라졌다 — `_measure_mobevbar.cjs` 에 `ship9`·`ship9s`·`ship9e`·`scroll9` 넷을
  // 더해 **32꼴 전부**를 쟀다. 앞선 두 조각과 달리 이번엔 **접은 채로는 안 됐다**
  // (360·130%↑ 에서 4줄 · 미리 걸어 둔 「3줄을 넘으면 세우지 마라」에 걸렸다).
  // 그래서 칩을 포기하는 대신 **접는 것을 그만뒀다** — 그러면 32꼴 전부 1줄이고
  // 목록이 오히려 늘어난다. 아래 시험이 그 «안 접는다»를 화면에서 직접 읽어 못 박는다.
  it('★폰 칩에 「비밀번호 재설정 요청」이 선다 — 재고 올렸다★', () => {
    const values = ACCESS_EVENT_FILTERS.map((f) => f.value);
    expect(values).toContain('password_reset_request');
    expect(ACCESS_EVENT_FILTERS.find((f) => f.value === 'password_reset_request')?.label)
      .toBe('비밀번호 재설정 요청');
  });

  it('★차례가 PC 셀렉트와 같다 — 「비밀번호 재설정」 바로 앞★', () => {
    const vals = ACCESS_EVENT_FILTERS.map((f) => f.value);
    // 「요청 → 재설정」이 실제로 일어나는 차례다. 뒤에 서면 고객이 시간을 거꾸로 읽는다.
    expect(vals.indexOf('password_reset_request')).toBe(vals.indexOf('password_reset') - 1);
    // PC 쪽 표를 직접 읽어 못 박는다(두 앱은 소스를 공유하지 않는다).
    const pc = readFileSync(
      join(__dirname, '../../../alpha-desktop/src/lib/accessLogView.ts'), 'utf8',
    );
    expect(pc).toContain("{ value: 'password_reset_request', label: '비밀번호 재설정 요청' }");
    const pcVals = [...pc.matchAll(/\{ value: '([a-z_]*)', label: '[^']*' \}/g)]
      .map((m) => m[1]);
    expect(pcVals.indexOf('password_reset_request')).toBe(pcVals.indexOf('password_reset') - 1);
  });

  it('★아홉째 칩이 목록을 깎지 않는다 — [구분] 줄은 접지 않고 옆으로 민다★', () => {
    // ★이 시험이 지키는 것★ 아홉째 칩을 세울 수 있었던 **유일한 까닭**이 「그 줄이
    // 더는 접히지 않는다」다(32꼴 전부 1줄 · 목록이 +0.36~+0.84칸 늘었다).
    // 누가 이 줄을 `filterRow`(flexWrap: 'wrap')로 되돌리면 360px·130%↑ 폰에서
    // [구분] 이 **4줄**이 되고 목록이 3.40칸까지 깎인다 — 칩을 세운 근거가 사라진다.
    const screen = readFileSync(join(__dirname, '../../app/access-logs.tsx'), 'utf8');
    // [구분] 줄만 본다. [기간]·[기기] 는 접혀도 되는 줄이라 종전 `filterRow` 그대로다.
    const m = screen.match(/구분:<\/Text>([\s\S]{0,400})/);
    expect(m, '[구분] 줄을 못 찾았다').toBeTruthy();
    expect(m![1], '[구분] 칩이 옆으로 미는 줄에 안 들어 있다').toContain('<ScrollView');
    expect(m![1], '[구분] 칩 줄이 horizontal 이 아니다').toContain('horizontal');
    // ★[구분] 을 감싼 **그** 줄이 안 접는 줄이어야 한다★ 스타일이 파일 어딘가에
    // 있는 것만으로는 부족하다 — 바깥 `<View>` 가 `filterRow`(flexWrap: 'wrap') 로
    // 되돌아가면 `<ScrollView>` 가 그 안에 남아 있어도 줄은 다시 접힌다.
    const before = screen.slice(0, screen.indexOf('구분:</Text>')).slice(-200);
    expect(before, '[구분] 을 감싼 줄이 filterRowScroll 이 아니다')
      .toContain('styles.filterRowScroll');
    expect(before, '[구분] 을 감싼 줄이 접는 줄(filterRow)로 돌아갔다')
      .not.toContain('styles.filterRow}');
    const st = screen.match(/filterRowScroll: \{([\s\S]*?)\}/);
    expect(st, 'filterRowScroll 스타일을 못 찾았다').toBeTruthy();
    expect(st![1], 'filterRowScroll 에 flexWrap 이 있다 — 다시 접힌다').not.toContain('flexWrap');
  });

  it('칩 이름은 줄의 이름표와 같은 글자다 — 고른 것과 읽는 것이 갈리면 안 된다', () => {
    for (const f of ACCESS_EVENT_FILTERS) {
      if (!f.value) continue;
      expect(f.label).toBe(accessEventLabel(f.value));
    }
  });
});

describe('accessDeviceLabel', () => {
  it('백엔드 parse_device_type() 이 내는 다섯 값을 옮긴다', () => {
    expect(accessDeviceLabel('desktop')).toBe('데스크톱');
    expect(accessDeviceLabel('mobile')).toBe('모바일');
    expect(accessDeviceLabel('tablet')).toBe('태블릿');
    expect(accessDeviceLabel('bot')).toBe('봇/스크립트');
    expect(accessDeviceLabel('unknown')).toBe('알 수 없음');
  });

  it('옛 행의 web 도 읽고, 대소문자를 가리지 않는다', () => {
    expect(accessDeviceLabel('web')).toBe('웹');
    expect(accessDeviceLabel('Desktop')).toBe('데스크톱');
  });

  it('★§178★ 모르는 기기는 원문 그대로', () => {
    expect(accessDeviceLabel('watch')).toBe('watch');
    expect(accessDeviceLabel('')).toBe('-');
  });
});

describe('accessDeviceFilters', () => {
  it('★§178★ 갈래를 화면이 짓지 않는다 — 서버가 준 것만 칩이 된다', () => {
    expect(accessDeviceFilters(['mobile', 'desktop'])).toEqual([
      { value: '', label: '전체' },
      { value: 'mobile', label: '모바일' },
      { value: 'desktop', label: '데스크톱' },
    ]);
  });

  it('서버가 그 칸을 안 주는 옛 백엔드면 [전체] 하나만 남는다 — 화면은 그 줄을 감춘다', () => {
    expect(accessDeviceFilters(undefined)).toEqual([{ value: '', label: '전체' }]);
    expect(accessDeviceFilters([])).toHaveLength(1);
  });

  it('빈 값·중복은 칩을 만들지 않는다', () => {
    const opts = accessDeviceFilters(['mobile', 'mobile', '', '  ']);
    expect(opts.map((o) => o.value)).toEqual(['', 'mobile']);
  });

  // ★기간을 좁혀 고른 기기가 목록에서 밀려난 회 (2026-09-26, 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵃᵈᶠ)★
  // `device_types` 는 기간을 적용한 뒤 센 값이라(`access_logs.py`) 실제로 일어난다.
  it('지금 고른 기기가 목록에 없으면 칩을 남긴다 — 되돌아갈 길이 사라지지 않는다', () => {
    const opts = accessDeviceFilters(['desktop'], 'mobile');
    expect(opts.map((o) => o.value)).toEqual(['', 'desktop', 'mobile']);
    expect(opts.find((o) => o.value === 'mobile')?.label).toBe('모바일');
  });

  it('★칩 줄이 통째로 사라지지 않는다★ 남은 갈래가 0개라도 [전체]+고른 것 둘이다', () => {
    // 화면은 `length > 1` 일 때만 칩 줄을 그린다 — 여기서 1이면 [전체] 로 돌아갈 길이 0곳이다.
    const opts = accessDeviceFilters([], 'mobile');
    expect(opts.map((o) => o.value)).toEqual(['', 'mobile']);
    expect(opts.length).toBeGreaterThan(1);
    expect(accessDeviceFilters(undefined, 'tablet').map((o) => o.value)).toEqual(['', 'tablet']);
  });

  it('고른 기기가 이미 목록에 있으면 칩이 두 번 서지 않는다', () => {
    expect(accessDeviceFilters(['mobile', 'desktop'], 'mobile').map((o) => o.value))
      .toEqual(['', 'mobile', 'desktop']);
  });

  it('★안 넘기면 종전과 한 글자도 같다★ [전체] 를 고른 회에는 아무것도 안 붙는다', () => {
    expect(accessDeviceFilters(['mobile'], '')).toEqual(accessDeviceFilters(['mobile']));
    expect(accessDeviceFilters(['mobile'], '  ').map((o) => o.value)).toEqual(['', 'mobile']);
  });
});

describe('accessLogsEmptyState', () => {
  it('전체 0건은 기간을 넓히라고 한다', () => {
    const s = accessLogsEmptyState('', '');
    expect(s.title).toBe('접속 기록이 없습니다');
    expect(s.description).toContain('기간을 넓혀');
  });

  it('★보안 화면의 0건은 «답»이다★ 로그인 실패로 좁힌 0건을 전체 0건과 같이 말하지 않는다', () => {
    const s = accessLogsEmptyState('login_fail', '');
    expect(s.title).toBe('「로그인 실패」 기록이 없습니다');
    expect(s.description).toContain('「로그인 실패」');
    expect(s.title).not.toBe(accessLogsEmptyState('', '').title);
  });

  it('기기로 좁힌 0건도 갈라서 말한다', () => {
    const s = accessLogsEmptyState('', 'mobile');
    expect(s.title).toBe('「모바일」 에서 들어온 기록이 없습니다');
    expect(s.description).toContain('기기를 「전체」로');
  });

  it('둘 다 좁혔으면 둘 다 되읊는다 — 어느 쪽을 풀지 고객이 고를 수 있어야 한다', () => {
    const s = accessLogsEmptyState('login', 'tablet');
    expect(s.title).toBe('「태블릿」의 「로그인」 기록이 없습니다');
    expect(s.description).toContain('둘 중 하나를');
  });

  it('★§178★ 모르는 값으로 좁혀도 지어내지 않고 원문을 되읊는다', () => {
    expect(accessLogsEmptyState('logout', '').title).toBe('「로그아웃」 기록이 없습니다');
    expect(accessLogsEmptyState('', 'watch').title).toBe('「watch」 에서 들어온 기록이 없습니다');
  });
});

describe('accessLogTime', () => {
  it('MM/DD HH:MM KST 모양으로 적는다', () => {
    expect(accessLogTime('2026-09-14T04:52:41+09:00')).toMatch(/^\d{2}\/\d{2} \d{2}:\d{2} KST$/);
  });

  // ★KST 로 못 박아 적는다★ 종전에는 ISO 문자열을 잘라 써서 서버가 붙여 준 UTC
  // 오프셋을 버렸고(13:52 에 한 로그인이 폰에서 04:52 로 보였다), 그 다음에는 **기기
  // 시간대**로 찍으면서 시간대를 0글자 적었다 — 해외 체류·기기 설정이 KST 가 아닌
  // 고객은 PC·운영자와 다른 시각을 보면서 어긋난 줄도 몰랐다.
  it('★같은 순간이면 오프셋 표기가 달라도 같은 줄이다★', () => {
    expect(accessLogTime('2026-09-14T04:52:41+00:00')).toBe(accessLogTime('2026-09-14T13:52:41+09:00'));
  });

  it('★기기 시간대가 아니라 KST 다★ — 어느 기계에서도 같은 글자다', () => {
    expect(accessLogTime('2026-09-14T04:52:41+00:00')).toBe('09/14 13:52 KST');
  });

  it('★§178★ 시각이 없으면 지어내지 않는다', () => {
    expect(accessLogTime(null)).toBe('-');
    expect(accessLogTime(undefined)).toBe('-');
    expect(accessLogTime('')).toBe('-');
  });
});

describe('accessLogWhere', () => {
  // ★입력은 «서버가 실제로 주는 모양» 이어야 한다★ 종전 시험은 `'203.0'` 을 넣었는데
  // 서버는 그런 값을 준 적이 없다(`ip_prefix()` 는 4옥텟이 아니면 `None` 을 준다).
  // 그 탓에 화면이 `.*` 를 덧붙여 `203.0.x.x.*` 를 그리는 것을 못 잡았다.
  it('서버가 준 IP 앞자리를 그대로 적는다 — 가림표를 덧붙이지 않는다', () => {
    expect(accessLogWhere('mobile', '203.0.x.x')).toBe('모바일 · 203.0.x.x');
  });

  it('IPv6 앞자리도 서버가 준 그대로 적는다', () => {
    expect(accessLogWhere('desktop', '2001:db8:x')).toBe('데스크톱 · 2001:db8:x');
  });

  it('★§178★ 없는 조각은 빼고 적는다 — 빈 자리를 채우지 않는다', () => {
    expect(accessLogWhere('desktop', null)).toBe('데스크톱');
    expect(accessLogWhere(null, '10.1.x.x')).toBe('10.1.x.x');
    expect(accessLogWhere(null, null)).toBe('');
  });
});

// ── [기기] 자리가 ⟪앱⟫ 을 말한다 (2026-10-13 · 조각 ᵈʳᵛ-ʷᵉᵇʳᵉᵃᶜʰ ㊁) ─────────────
//
// ★왜★ `device_type` 이 내는 값은 다섯인데 PC 프로그램(Electron)도 웹 브라우저도 둘 다
// `desktop` 이다. 보안 화면에서 고객이 가리고 싶은 바로 그 둘이 같은 한 글자였다.
// 서버는 `client_app` 을 줄마다 내려주는데(`routes/access_logs.py:334`·`:349`) PC 표는
// 2026-10-13 부터 읽고 **폰은 0회** 읽었다 — 같은 기록을 두 기기가 다르게 읽던 자리다.
describe('accessClientAppLabel — 어느 앱에서 들어왔나', () => {
  it('백엔드가 내는 여섯 값을 고객 말로 옮긴다', () => {
    expect(accessClientAppLabel('pc-app')).toBe('PC 프로그램');
    expect(accessClientAppLabel('mobile-app')).toBe('휴대폰 앱');
    expect(accessClientAppLabel('admin-web')).toBe('어드민 웹');
    expect(accessClientAppLabel('homepage')).toBe('홈페이지');
    expect(accessClientAppLabel('browser')).toBe('웹 브라우저');
    expect(accessClientAppLabel('unknown')).toBe('알 수 없음');
  });

  it('★§178★ 모르는 값은 지어내지 않고 원문을 적는다', () => {
    expect(accessClientAppLabel('web-trading')).toBe('web-trading');
    expect(accessClientAppLabel('')).toBe('-');
  });

  it('백엔드가 내는 갈래를 소스에서 직접 읽어 견준다 — 표가 두 벌로 갈리지 않게', () => {
    const route = readFileSync(
      join(__dirname, '../../../alpha-backend/app/api/routes/access_logs.py'),
      'utf8',
    );
    for (const v of ['pc-app', 'mobile-app', 'admin-web', 'homepage', 'browser', 'unknown']) {
      expect(route).toContain(v);
    }
  });

  it('PC 와 한 글자도 다르지 않다 — PC 소스에서 직접 읽어 견준다', () => {
    const pc = readFileSync(join(__dirname, '../../../alpha-desktop/src/lib/accessLogView.ts'), 'utf8');
    expect(pc).toContain("case 'pc-app': return 'PC 프로그램'");
    expect(pc).toContain("case 'browser': return '웹 브라우저'");
    expect(pc).toContain("case 'mobile-app': return '휴대폰 앱'");
  });

  it('★§178★ 서버가 안 내는 `web-trading` 을 폰이 지어내지 않는다', () => {
    const lib = readFileSync(join(__dirname, './accessLogView.ts'), 'utf8');
    expect(lib).not.toContain("case 'web-trading'");
  });
});

describe('accessLogWhere — 앱을 알면 그 이름이 기기 이름 자리에 선다', () => {
  it('PC 프로그램과 웹 브라우저가 갈린다 — 종전에는 둘 다 「데스크톱」이었다', () => {
    expect(accessLogWhere('desktop', '203.0.x.x', 'pc-app')).toBe('PC 프로그램 · 203.0.x.x');
    expect(accessLogWhere('desktop', '203.0.x.x', 'browser')).toBe('웹 브라우저 · 203.0.x.x');
  });

  it('폰 앱에서 온 접속도 제 이름으로 적힌다', () => {
    expect(accessLogWhere('mobile', '203.0.x.x', 'mobile-app')).toBe('휴대폰 앱 · 203.0.x.x');
  });

  it('★앱 이름과 기기 이름을 같이 적지 않는다★ 「PC 프로그램」 이 이미 데스크톱을 말한다', () => {
    expect(accessLogWhere('desktop', null, 'pc-app')).toBe('PC 프로그램');
  });

  it('★옛 행은 한 글자도 안 바뀐다★ 그 칸이 비면 종전 기기 이름이다', () => {
    expect(accessLogWhere('desktop', '203.0.x.x', null)).toBe('데스크톱 · 203.0.x.x');
    expect(accessLogWhere('desktop', '203.0.x.x', '')).toBe('데스크톱 · 203.0.x.x');
    expect(accessLogWhere('desktop', '203.0.x.x', '   ')).toBe('데스크톱 · 203.0.x.x');
  });

  it('★안 넘기면 종전과 한 글자도 같다★ 옛 백엔드(칸 없음)에 붙어도 같다', () => {
    expect(accessLogWhere('desktop', '203.0.x.x')).toBe('데스크톱 · 203.0.x.x');
    expect(accessLogWhere(undefined, undefined, undefined)).toBe('');
  });

  it('기기도 앱도 모르면 IP 앞자리만 적는다 — 빈 자리를 채우지 않는다(§178)', () => {
    expect(accessLogWhere(null, '10.1.x.x', null)).toBe('10.1.x.x');
  });

  it('모르는 앱 값이 오면 원문이 서고 IP 는 그대로 이어 붙는다', () => {
    expect(accessLogWhere('desktop', '10.1.x.x', 'web-trading')).toBe('web-trading · 10.1.x.x');
  });
});

describe('접속 기록 화면이 그 칸을 ⟪실제로⟫ 읽는다 (배선)', () => {
  it('화면이 `client_app` 을 한 벌에 넘긴다 — 넘기지 않으면 글자가 안 바뀐다', () => {
    const screen = readFileSync(join(__dirname, '../../app/access-logs.tsx'), 'utf8');
    expect(screen).toContain('accessLogWhere(it.device_type, it.ip_prefix, it.client_app)');
  });

  it('API 타입에 그 칸이 있다 — ★`?` 를 지우면 옛 백엔드에서 깨진다★', () => {
    const client = readFileSync(join(__dirname, '../api/client.ts'), 'utf8');
    expect(client).toContain('client_app?: string | null;');
  });
});

// ── [더 보기] — 100건 너머 (조각 ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ³ᵃ³ᵃ²ᵃ²ᵃ) ────────────────────────

const row = (at: string | null, event = 'login', device = 'mobile', ip = '203.0.x.x') => ({
  event, device_type: device, ip_prefix: ip, created_at: at,
});

describe('accessLogKey — `id` 없는 줄을 가리키는 열쇠', () => {
  it('서버가 주는 네 칸을 그대로 잇는다', () => {
    expect(accessLogKey(row('2026-09-14T01:02:03.456789+00:00')))
      .toBe('2026-09-14T01:02:03.456789+00:00|login|mobile|203.0.x.x');
  });

  it('한 칸이라도 다르면 다른 열쇠다', () => {
    const at = '2026-09-14T01:02:03.456789+00:00';
    expect(accessLogKey(row(at, 'login'))).not.toBe(accessLogKey(row(at, 'login_fail')));
    expect(accessLogKey(row(at, 'login', 'mobile'))).not.toBe(accessLogKey(row(at, 'login', 'desktop')));
  });

  it('★§178★ 시각이 없으면 열쇠를 짓지 않는다 — 못 거르는 것은 못 거른다고 한다', () => {
    expect(accessLogKey(row(null))).toBeNull();
    expect(accessLogKey(row(''))).toBeNull();
  });
});

describe('appendAccessLogs — offset 페이징의 겹침을 없앤다', () => {
  const a = row('2026-09-14T03:00:00.100000+00:00');
  const b = row('2026-09-14T02:00:00.200000+00:00');
  const c = row('2026-09-14T01:00:00.300000+00:00');

  it('겹치지 않으면 순서 그대로 잇는다', () => {
    expect(appendAccessLogs([a, b], [c])).toEqual([a, b, c]);
  });

  it('읽는 중에 새 기록이 생겨 같은 줄이 다시 와도 두 번 그리지 않는다', () => {
    expect(appendAccessLogs([a, b], [b, c])).toEqual([a, b, c]);
  });

  it('한쪽이 비어도 손에 든 줄을 잃지 않는다', () => {
    expect(appendAccessLogs([], [a])).toEqual([a]);
    expect(appendAccessLogs([a], [])).toEqual([a]);
  });

  it('★§178★ 시각이 없어 열쇠를 못 만든 줄은 거르지 않는다 — 조용히 지우지 않는다', () => {
    const noAt = row(null);
    expect(appendAccessLogs([noAt], [noAt])).toEqual([noAt, noAt]);
  });
});

describe('accessLogMoreView — 목록 끝에 무엇을 그릴지', () => {
  const base = { shown: 100, total: 543, lastPageCount: 100, loadingMore: false, error: null };

  it('더 있으면 몇 건 중 몇 건인지 적어 누를 자리를 준다', () => {
    const v = accessLogMoreView(base);
    expect(v.stage).toBe('more');
    expect(v.label).toContain('543');
    expect(v.label).toContain('100');
    expect(v.note).toBeNull();
  });

  it('다 봤으면 끝이라고 말한다', () => {
    expect(accessLogMoreView({ ...base, shown: 543 }).stage).toBe('end');
  });

  it('그릴 줄이 없으면 아무것도 안 붙인다 — 빈 상태는 본문의 몫이다', () => {
    const v = accessLogMoreView({ ...base, shown: 0, total: 0, lastPageCount: 0 });
    expect(v.stage).toBe('hidden');
    expect(v.label).toBeNull();
  });

  it('부르는 중이면 부르는 중이라고 한다', () => {
    expect(accessLogMoreView({ ...base, loadingMore: true }).stage).toBe('loading');
  });

  it('★다음 페이지가 막혀도 목록은 남는다★ 사유를 그대로 붙이고 다시 시도할 자리를 준다', () => {
    const v = accessLogMoreView({ ...base, error: new Error('Network request failed') });
    expect(v.stage).toBe('failed');
    expect(v.label).toBe('다시 시도');
    expect(v.note && v.note.length > 0).toBe(true);
  });

  it('방금 받은 페이지가 비었으면 아무 일도 안 하는 버튼을 남기지 않는다', () => {
    expect(accessLogMoreView({ ...base, lastPageCount: 0 }).stage).toBe('end');
  });

  it('★§178★ total 을 못 받았으면 건수를 지어내지 않는다 — 가득 찼는지로만 가른다', () => {
    const full = accessLogMoreView({ ...base, total: null, lastPageCount: ACCESS_LOG_PAGE_SIZE });
    expect(full.stage).toBe('more');
    expect(full.label).toBe('더 보기');
    const partial = accessLogMoreView({ ...base, shown: 40, total: null, lastPageCount: 40 });
    expect(partial.stage).toBe('end');
  });
});


describe('refreshAccessLogs — 당겨서 새로고침이 펼쳐 둔 뒷페이지를 지우면 안 된다', () => {
  /** `n` 초 자리로 구분되는 한 줄. 열쇠는 `created_at|event|device|ip`. */
  const r = (n: number, ev = 'token_refresh') => ({
    event: ev,
    device_type: 'mobile',
    ip_prefix: '1.2',
    created_at: `2026-09-14T00:00:${String(n).padStart(2, '0')}.123456+00:00`,
  });
  const page = (from: number, count: number) =>
    Array.from({ length: count }, (_, i) => r(from - i));

  it('다시 받은 1페이지를 앞에 두고 겹치지 않는 옛 줄만 뒤에 잇는다', () => {
    const prev = [r(3), r(2), r(1)];
    const firstPage = [r(4), r(3), r(2)];
    const out = refreshAccessLogs({ prev, firstPage, prevLastPageCount: 100 });
    expect(out.reset).toBe(false);
    expect(out.dropped).toBe(0);
    expect(out.items.map((x) => x.created_at)).toEqual(
      [r(4), r(3), r(2), r(1)].map((x) => x.created_at),
    );
  });

  it('★300건을 펼쳐 둔 고객이 당겨도 100건으로 되돌아가지 않는다★', () => {
    const prev = page(300, 300);
    const out = refreshAccessLogs({ prev, firstPage: page(301, 100), prevLastPageCount: 100 });
    expect(out.reset).toBe(false);
    expect(out.items.length).toBe(301);
    // 「여기가 끝인가」 판정이 이어지게 종전 마지막 페이지 수를 그대로 든다.
    expect(out.lastPageCount).toBe(100);
  });

  it('★앞이 하나도 안 겹치면 구멍 난 목록을 그리지 않는다★ 되돌아가고 버린 수를 말한다', () => {
    const prev = page(100, 100);
    const out = refreshAccessLogs({ prev, firstPage: page(9999, 100), prevLastPageCount: 100 });
    expect(out.reset).toBe(true);
    expect(out.dropped).toBe(100);
    expect(out.items.length).toBe(100);
  });

  it('1페이지가 비면 옛 줄을 남기지 않는다 — 「없다」가 거짓이 되면 안 된다', () => {
    const out = refreshAccessLogs({ prev: [r(2), r(1)], firstPage: [], prevLastPageCount: 2 });
    expect(out.items).toEqual([]);
    expect(out.dropped).toBe(2);
    expect(out.lastPageCount).toBe(0);
  });

  it('손에 든 게 없으면 그냥 1페이지다', () => {
    const out = refreshAccessLogs({ prev: [], firstPage: [r(2), r(1)], prevLastPageCount: null });
    expect(out.items.length).toBe(2);
    expect(out.lastPageCount).toBe(2);
    expect(out.reset).toBe(false);
  });

  it('손에 든 게 1페이지 분량뿐이면 방금 받은 1페이지가 곧 마지막 페이지다', () => {
    const out = refreshAccessLogs({ prev: [r(2), r(1)], firstPage: [r(3), r(2), r(1)], prevLastPageCount: 2 });
    expect(out.lastPageCount).toBe(3);
  });

  it('★§178★ 시각이 빈 줄은 열쇠를 못 만든다 — 거르지 않고 남긴다', () => {
    const noKey = { event: 'login', device_type: 'mobile', ip_prefix: '1.2', created_at: '' };
    const out = refreshAccessLogs({ prev: [r(2), noKey, r(1)], firstPage: [r(3), r(2)], prevLastPageCount: 3 });
    expect(out.reset).toBe(false);
    expect(out.items).toContain(noKey);
    expect(out.items.length).toBe(4);
  });

  it('★§178★ 손에 든 줄이 전부 잴 수 없는 줄이면 「끊겼다」로 읽지 않는다 — 버리지 않는다', () => {
    const noKey1 = { event: 'login', device_type: 'mobile', ip_prefix: '1.2', created_at: '' };
    const noKey2 = { event: 'logout', device_type: 'mobile', ip_prefix: '1.2', created_at: null };
    const out = refreshAccessLogs({ prev: [noKey1, noKey2], firstPage: [r(9)], prevLastPageCount: 2 });
    expect(out.reset).toBe(false);
    expect(out.dropped).toBe(0);
    expect(out.items.length).toBe(3);
  });

  it('같은 줄을 두 번 그리지 않는다 — 겹치는 줄은 방금 받은 쪽만 남는다', () => {
    const prev = [r(3), r(2)];
    const out = refreshAccessLogs({ prev, firstPage: [r(3), r(2)], prevLastPageCount: 2 });
    expect(out.items.length).toBe(2);
  });
});

// ── 기간 칩 표 · 0건 문구가 «못 지킬 말» 을 안 한다 (조각 ᵈʳᵛ-ᵃᶜˡᵈᵃʸˢᶠ) ──────────
//
// ★여기서 못박는 것★ 이 화면의 기간 칩은 `[7, 30, 90]` 을 **손으로 적고** 있었고,
// 0건 문구는 네 갈래 전부 「기간을 넓혀 보세요」로 끝났다 — 90일 칩에 선 고객에게는
// 넓힐 칩이 한 개도 없다. 보안 화면에서 그것은 「로그인 실패 0건」이라는 답까지
// 못 믿게 만든다.
const ACCESS_LOGS_SCREEN = readFileSync(join(__dirname, '../../app/access-logs.tsx'), 'utf8');
const MAXP = { days: 90, maxDays: 90 };
const MIDP = { days: 30, maxDays: 90 };

describe('ACCESS_DAYS_OPTIONS — 칩 표가 한 곳에 있다', () => {
  it('`1일` 칩이 있다 — 폰만 쓰는 고객도 「오늘」로 좁힐 수 있다', () => {
    expect([...ACCESS_DAYS_OPTIONS]).toEqual([1, 7, 30, 90]);
  });

  it('PC 표와 같다 — PC 소스에서 직접 읽어 견준다(두 화면이 다시 갈리지 않게)', () => {
    const pc = readFileSync(join(__dirname, '../../../alpha-desktop/src/lib/accessLogView.ts'), 'utf8');
    const m = pc.match(/export const ACCESS_DAYS_OPTIONS = \[([^\]]*)\]/);
    expect(m).not.toBeNull();
    const pcDays = m![1].split(',').map((t) => Number(t.trim()));
    expect([...ACCESS_DAYS_OPTIONS]).toEqual(pcDays);
  });

  it('라우트가 `days=1` 을 받는다 — 파이썬 줄을 직접 읽어 못 박는다', () => {
    const route = readFileSync(
      join(__dirname, '../../../alpha-backend/app/api/routes/access_logs.py'),
      'utf8',
    );
    // `ge=1` 이 아니면 가장 짧은 칩이 422 를 받는다 — 칩을 세워도 0건조차 못 본다.
    expect(route).toContain('days: Optional[int] = Query(None, ge=1, le=365)');
    const min = Math.min(...ACCESS_DAYS_OPTIONS);
    expect(min).toBeGreaterThanOrEqual(1);
    expect(Math.max(...ACCESS_DAYS_OPTIONS)).toBeLessThanOrEqual(365);
  });

  it('★기본값은 그대로 30일이다★ 첫 화면을 「오늘」로 좁히지 않는다', () => {
    expect(ACCESS_LOGS_SCREEN).toContain('useState(30)');
  });

  it('짧은 것부터 선다 — 칩 줄의 왼쪽이 짧은 기간이다', () => {
    const sorted = [...ACCESS_DAYS_OPTIONS].sort((a, b) => a - b);
    expect([...ACCESS_DAYS_OPTIONS]).toEqual(sorted);
  });

  it('화면이 이 상수로 칩을 그린다 — 손으로 적은 표는 0곳이다', () => {
    expect(ACCESS_LOGS_SCREEN).toContain('ACCESS_DAYS_OPTIONS.map((d) => (');
    expect(ACCESS_LOGS_SCREEN).not.toContain('{[7, 30, 90].map((d) => (');
  });

  it('화면이 상한을 손으로 안 적는다 — 표에서 뽑는다', () => {
    // 이 줄이 없으면 함수만 고친 셈이고 고객이 보는 문장은 한 글자도 안 바뀐다.
    expect(ACCESS_LOGS_SCREEN).toContain('maxDays: Math.max(...ACCESS_DAYS_OPTIONS)');
    expect(ACCESS_LOGS_SCREEN).not.toContain('accessLogsEmptyState(applied.event, applied.device)');
  });
});

describe('accessLogsEmptyState — 상한 기간에서는 「넓혀」를 안 적는다', () => {
  it('네 갈래 전부 — 상한에서 「기간을 넓혀」가 0번 선다', () => {
    for (const e of [
      accessLogsEmptyState('', '', MAXP),
      accessLogsEmptyState('login_fail', '', MAXP),
      accessLogsEmptyState('', 'mobile', MAXP),
      accessLogsEmptyState('login_fail', 'mobile', MAXP),
    ]) {
      expect(e.description).not.toContain('기간을 넓혀');
    }
  });

  it('네 갈래 전부 — 왜 못 넓히는지를 칩에 적힌 글자로 적는다', () => {
    const max = Math.max(...ACCESS_DAYS_OPTIONS);
    for (const e of [
      accessLogsEmptyState('', '', MAXP),
      accessLogsEmptyState('login_fail', '', MAXP),
      accessLogsEmptyState('', 'mobile', MAXP),
      accessLogsEmptyState('login_fail', 'mobile', MAXP),
    ]) {
      expect(e.description).toContain(`기간은 이미 가장 긴 「${max}일」입니다.`);
      // 「최근 90일」은 PC 매매일지 셀렉트의 글자다 — 폰 칩은 「90일」이라 적는다.
      expect(e.description).not.toContain('최근 90일');
    }
  });

  it('상한이 아닌 회는 한 글자도 안 바뀌었다', () => {
    for (const [ev, dv] of [['', ''], ['login_fail', ''], ['', 'mobile'], ['login_fail', 'mobile']]) {
      expect(accessLogsEmptyState(ev, dv, MIDP)).toEqual(accessLogsEmptyState(ev, dv));
      expect(accessLogsEmptyState(ev, dv, MIDP).description).toContain('기간을 넓혀');
    }
  });

  it('★§178★ 상한을 모르면 「이미 가장 길다」고 단정하지 않는다 — 종전 문장 그대로다', () => {
    for (const p of [undefined, {}, { days: 90 }, { maxDays: 90 }, { days: null, maxDays: 90 }, { days: 90, maxDays: null }, { days: Number.NaN, maxDays: 90 }]) {
      expect(accessLogsEmptyState('login_fail', 'mobile', p as any))
        .toEqual(accessLogsEmptyState('login_fail', 'mobile'));
    }
  });

  it('★`>=` 다★ 저장된 옛 `days` 가 상한 밖(365)으로 들어와도 넓힐 칩은 0개다', () => {
    const e = accessLogsEmptyState('login_fail', '', { days: 365, maxDays: 90 });
    expect(e.description).not.toContain('기간을 넓혀');
    expect(e.description).toContain('기간은 이미 가장 긴');
  });

  it('그 사실을 한 회에 한 번만 적는다 — 기기+구분이 같이 걸린 회도 한 번이다', () => {
    const d = accessLogsEmptyState('login_fail', 'mobile', MAXP).description;
    expect(d.match(/기간은 이미 가장 긴/g) ?? []).toHaveLength(1);
  });

  it('★할 일을 0개로 만들지 않는다★ 상한에서도 되돌릴 손잡이는 그대로 시킨다', () => {
    expect(accessLogsEmptyState('login_fail', '', MAXP).description).toContain('구분을 「전체」로 되돌려');
    expect(accessLogsEmptyState('', 'mobile', MAXP).description).toContain('기기를 「전체」로 되돌려');
    expect(accessLogsEmptyState('login_fail', 'mobile', MAXP).description).toContain('둘 중 하나를 「전체」로 되돌려');
  });

  it('PC 와 같은 말을 한다 — 상한 문장을 PC 소스에서 직접 읽어 견준다', () => {
    const pc = readFileSync(join(__dirname, '../../../alpha-desktop/src/lib/accessLogView.ts'), 'utf8');
    expect(pc).toContain('기간은 이미 가장 긴 「${period!.maxDays as number}일」입니다.');
  });
});


// ── [구분] 칩 — 반드시 0건인 갈래를 없앤다(2026-09-30 · 조각 ᵈʳᵛ-ᵃᶜˡᵉᵛᵖʳᵉˢ¹) ──
describe('accessEventFilters — 고를 수 있는데 반드시 0건인 칩을 없앤다(§178)', () => {
  it('서버가 준 갈래만 세운다 — 기록에 없는 다섯은 안 뜬다', () => {
    const opts = accessEventFilters(['login', 'login_fail', 'token_refresh']);
    expect(opts.map((o) => o.value)).toEqual(['', 'login', 'login_fail', 'token_refresh']);
    for (const gone of ['logout', 'password_reset_request', 'password_reset', 'password_change', 'email_change']) {
      expect(opts.map((o) => o.value)).not.toContain(gone);
    }
  });

  it('★그래서 줄이 안 넘친다★ 흔한 계정에서 칩이 아홉 → 넷이 된다', () => {
    // 실측(`_measure_mobevbar.cjs`)의 3~5개·368~679px 은 **아홉 칩** 값이고, 이제
    // 그것이 상한이다 — 부분집합은 그보다 넓어질 수 없다(새로 잰 것이 아니다 · §178).
    expect(ACCESS_EVENT_FILTERS).toHaveLength(9);
    expect(accessEventFilters(['login', 'login_fail', 'token_refresh'])).toHaveLength(4);
  });

  it('차례는 `ACCESS_EVENT_FILTERS` 표 그대로다 — 서버가 준 차례에 안 기댄다', () => {
    // 서버가 거꾸로 줘도 화면 차례는 표가 정한다(이름표와 차례가 한 자리에 있어야 한다).
    const opts = accessEventFilters(['email_change', 'login_fail', 'login']);
    expect(opts.map((o) => o.value)).toEqual(['', 'login', 'login_fail', 'email_change']);
  });

  it('★[전체] 는 언제나 맨 앞에 있다★ 좁힌 것을 되돌릴 유일한 길이다', () => {
    for (const p of [[], ['login'], ['login', 'unknown'], undefined]) {
      expect(accessEventFilters(p as string[] | undefined)[0]).toEqual({ value: '', label: '전체' });
    }
  });

  it('★지금 고른 갈래는 목록에서 빠져도 칩을 남긴다★ 안 그러면 되돌아갈 길이 없다', () => {
    // `events` 는 기간을 적용한 뒤 센 값이라(`access_logs.py`) 실제로 일어난다 —
    // 30일로 「비밀번호 변경」을 고른 뒤 1일로 좁히면 그 갈래가 목록에서 사라진다.
    const opts = accessEventFilters(['login'], 'password_change');
    expect(opts.map((o) => o.value)).toContain('password_change');
    // 이름표는 표에 적힌 그대로 되읊는다(사본을 두 벌로 만들지 않는다).
    expect(opts.find((o) => o.value === 'password_change')!.label).toBe('비밀번호 변경');
  });

  it('고른 갈래가 목록에도 있으면 두 번 뜨지 않는다', () => {
    const opts = accessEventFilters(['login', 'login_fail'], 'login_fail');
    expect(opts.filter((o) => o.value === 'login_fail')).toHaveLength(1);
  });

  it('★표에 없는데 기록에는 있는 값도 올린다(§178 — 있는 것을 감추지 않는다)★', () => {
    // `record_access` 는 `VALID_EVENTS` 밖의 값을 `unknown` 으로 적는다.
    const opts = accessEventFilters(['login', 'unknown']);
    expect(opts.map((o) => o.value)).toEqual(['', 'login', 'unknown']);
    // 이름표를 지어내지 않는다 — 표 안의 그 줄도 같은 글자로 그려진다.
    expect(opts.find((o) => o.value === 'unknown')!.label).toBe(accessEventLabel('unknown'));
  });

  it('★옛 백엔드(칸을 안 주는)에서는 종전과 한 글자도 같다★ «모른다» ≠ «없다»', () => {
    expect(accessEventFilters(undefined)).toEqual(ACCESS_EVENT_FILTERS);
    // 빈 배열은 «한 건도 없다» 고 **말해 준 것**이라 다르게 다룬다.
    expect(accessEventFilters([]).map((o) => o.value)).toEqual(['']);
  });

  it('빈 문자열·공백만 든 값은 갈래로 세우지 않는다', () => {
    expect(accessEventFilters(['login', '', '  ']).map((o) => o.value)).toEqual(['', 'login']);
    expect(accessEventFilters(['login'], '  ').map((o) => o.value)).toEqual(['', 'login']);
  });

  it('★PC 와 같은 판정 한 벌이다★ 두 앱은 소스를 공유하지 않아 소스를 직접 읽어 견준다', () => {
    const pc = readFileSync(
      join(__dirname, '../../../alpha-desktop/src/lib/accessLogView.ts'), 'utf8',
    );
    expect(pc, 'PC 에 같은 이름의 판정이 없다').toContain('export function accessEventFilters(');
    // 갈림길 셋이 같은 글자로 서 있어야 한다 — 하나라도 갈리면 두 기기가 같은 계정에
    // 대해 다른 갈래를 세운다.
    expect(pc, '«모른다» 를 «없다» 로 읽는 줄이 갈렸다').toContain('if (present === undefined) return ACCESS_EVENT_FILTERS');
    expect(pc, '고른 갈래를 남기는 줄이 갈렸다').toContain('if (sel) have.add(sel)');
    expect(pc, '표에 없는 값을 뒤에 붙이는 줄이 갈렸다').toContain('[...have].filter((v) => !placed.has(v)).sort()');
  });

  it('★백엔드가 그 칸을 실제로 내려준다★ 안 주면 화면이 아홉 칩으로 되돌아간다', () => {
    const py = readFileSync(
      join(__dirname, '../../../alpha-backend/app/api/routes/access_logs.py'), 'utf8',
    );
    expect(py, 'events 칸을 안 내려준다').toMatch(/"events":\s*events/);
    expect(py, 'events 를 좁힌 뒤에 센다 — 되돌아갈 칩이 사라진다').toMatch(
      /base\.with_entities\(AccessLog\.event\)\.distinct\(\)/,
    );
  });

  it('★폰 화면이 그 칸을 실제로 쓴다★ 아홉을 박아 두던 옛 줄이 남으면 안 된다', () => {
    const screen = readFileSync(join(__dirname, '../../app/access-logs.tsx'), 'utf8');
    expect(screen, '판정을 안 쓴다').toContain('accessEventFilters(eventTypes, event)');
    // ★`?? []` 를 붙이면 안 된다★ 안 준 회(`undefined`)를 «한 건도 없다» 로 바꿔 읽는다.
    expect(screen, 'events 를 안 받는다').toContain('setEventTypes(r.data.events)');
    expect(screen, 'undefined 를 빈 배열로 바꿔 읽는다').not.toContain('r.data.events ?? []');
    // 아홉 갈래를 그대로 박아 두던 옛 줄이 남아 있으면 안 된다.
    expect(screen, '옛 줄이 남아 있다').not.toContain('ACCESS_EVENT_FILTERS.map(');
    // 좁혀 둔 회에는 줄을 반드시 그린다 — 안 그리면 「전체」로 되돌아갈 길이 없다.
    // ★그 판정은 이제 `accessFilterVisible` 한 벌이 든다(조각 ᵈʳᵛ-ᵃᶜˡᵈᵛᵛⁱˢ)★
    expect(screen, '좁혀 둔 회에 줄이 사라진다').toContain('accessFilterVisible(eventChips, event)');
  });

  it('★API 타입이 그 칸을 «있을 수도 없을 수도» 로 들고 있다★', () => {
    const client = readFileSync(join(__dirname, '../api/client.ts'), 'utf8');
    const head = client.slice(client.indexOf('export interface MyAccessLogsResp'));
    const body = head.slice(0, head.indexOf('}'));
    expect(head, 'MyAccessLogsResp 를 못 찾았다').toBeTruthy();
    // `?` 가 없으면 옛 백엔드 응답이 타입과 안 맞고, 화면이 `undefined` 갈림길을 잃는다.
    expect(body, 'events 칸이 없거나 필수다').toContain('events?: string[];');
  });
});

describe('accessFilterVisible — 좁히기 줄을 그릴 회인가 (조각 ᵈʳᵛ-ᵃᶜˡᵈᵛᵛⁱˢ)', () => {
  const SCREEN = readFileSync(join(__dirname, '../../app/access-logs.tsx'), 'utf8');

  it('좁힐 것이 하나뿐이면 안 그린다 — 골라도 [전체] 와 한 줄도 다르지 않다', () => {
    expect(accessFilterVisible([{ value: '' }], '')).toBe(false);
    // ★이것이 흔한 계정이다★ 기기를 하나만 쓰면 목록은 늘 [전체]+하나다.
    expect(accessFilterVisible(accessDeviceFilters(['desktop']), '')).toBe(false);
  });

  it('좁힐 것이 둘 이상이면 그린다', () => {
    expect(accessFilterVisible(accessDeviceFilters(['desktop', 'mobile']), '')).toBe(true);
  });

  it('★고른 것이 있으면 반드시 그린다★ 안 그리면 「전체」로 되돌아갈 길이 없다', () => {
    const opts = accessDeviceFilters([], 'mobile');
    expect(opts.map((o) => o.value)).toEqual(['', 'mobile']);
    expect(accessFilterVisible(opts, 'mobile')).toBe(true);
  });

  it('공백만 든 선택은 «고른 것이 없다» 로 읽는다', () => {
    expect(accessFilterVisible([{ value: '' }, { value: 'desktop' }], '  ')).toBe(false);
  });

  it('★화면이 [구분]·[기기] 둘 다 이 한 벌로 판정한다★', () => {
    expect(SCREEN).toContain('accessFilterVisible(eventChips, event)');
    expect(SCREEN).toContain('accessFilterVisible(deviceChips, device)');
    // 옛 조건이 그리는 자리에 남아 있으면 안 된다 — [기기] 가 갈려 있던 까닭이다.
    expect(SCREEN, '[기기] 줄의 옛 `> 1` 이 남아 있다').not.toContain('{deviceChips.length > 1 ?');
  });

  it('★PC 와 같은 한 벌이다★ 두 기기가 갈리면 한쪽만 또 고쳐진다', () => {
    const pc = readFileSync(
      join(__dirname, '../../../alpha-desktop/src/lib/accessLogView.ts'), 'utf8',
    );
    expect(pc, 'PC 에 `accessFilterVisible` 이 없다').toContain('export function accessFilterVisible(');
    // 판정 두 줄이 글자까지 같은지 본다(사본이 갈리면 PC·폰이 다르게 보인다).
    expect(pc).toContain("if ((selected || '').trim() !== '') return true");
    expect(pc).toContain('return options.length > 2');
  });
});

// ── [앱] 칩 줄 — 「내 PC 프로그램」과 「웹 브라우저」를 가려 본다 (조각 ᵈʳᵛ-ʷᵉᵇʳᵉᵃᶜʰ ㊂-ⓑ) ──
describe('accessClientAppFilters', () => {
  it('서버가 준 갈래만 세운다 — 여섯을 박아 두지 않는다(§178)', () => {
    const o = accessClientAppFilters(['pc-app', 'browser']);
    expect(o.map((x) => x.value)).toEqual(['', 'pc-app', 'browser']);
    expect(o.map((x) => x.label)).toEqual(['전체', 'PC 프로그램', '웹 브라우저']);
  });

  it('★안 준 회(옛 백엔드)는 [전체] 하나뿐이고 줄이 안 그려진다★', () => {
    expect(accessClientAppFilters(undefined).map((x) => x.value)).toEqual(['']);
    expect(accessFilterVisible(accessClientAppFilters(undefined), '')).toBe(false);
    // ★PC 프로그램만 쓰는 흔한 계정★ 갈래가 하나면 골라도 [전체] 와 한 줄도 같다.
    expect(accessFilterVisible(accessClientAppFilters(['pc-app']), '')).toBe(false);
    expect(accessFilterVisible(accessClientAppFilters(['pc-app', 'browser']), '')).toBe(true);
  });

  it('빈 값·중복·공백을 거른다', () => {
    const o = accessClientAppFilters(['pc-app', 'pc-app', '', '  ', ' browser ']);
    expect(o.map((x) => x.value)).toEqual(['', 'pc-app', 'browser']);
  });

  it('★고른 갈래가 목록에서 빠져도 칩을 남긴다★ 기간을 좁힌 회에 되돌아갈 길이다', () => {
    const o = accessClientAppFilters(['pc-app'], 'browser');
    expect(o.map((x) => x.value)).toEqual(['', 'pc-app', 'browser']);
    expect(accessFilterVisible(o, 'browser')).toBe(true);
  });

  it('모르는 값은 이름을 지어내지 않고 원문을 적는다(§178)', () => {
    expect(accessClientAppFilters(['weird-new-app'])[1].label).toBe('weird-new-app');
  });

  it('★글자가 PC 와 한 글자도 다르지 않다★ 같은 접속을 두 기기에서 맞춰 봐야 한다', () => {
    const pc = readFileSync(
      join(__dirname, '../../../alpha-desktop/src/lib/accessLogView.ts'), 'utf8',
    );
    expect(pc, 'PC 에 그 한 벌이 없다').toContain('export function accessClientAppFilters(');
    // 여섯 이름은 `accessClientAppLabel` 한 벌이 든다 — 그 글자가 갈리면 못 맞춰 본다.
    for (const v of ['pc-app', 'mobile-app', 'admin-web', 'homepage', 'browser', 'unknown']) {
      expect(pc).toContain(`case '${v}': return '${accessClientAppLabel(v)}'`);
    }
  });
});

describe('폰 화면이 [앱] 칩 줄을 실제로 세운다 (조각 ᵈʳᵛ-ʷᵉᵇʳᵉᵃᶜʰ ㊂-ⓑ)', () => {
  it('서버가 준 갈래로만 칩을 세운다 — 손으로 적은 표는 0곳이다', () => {
    expect(ACCESS_LOGS_SCREEN).toContain('accessClientAppFilters(clientApps, clientApp)');
    expect(ACCESS_LOGS_SCREEN).toContain('setClientApps(r.data.client_apps ?? [])');
  });

  it('★같은 판정 한 벌로 그릴 회를 가른다★ 갈래 하나뿐인 계정에서는 0픽셀이다', () => {
    expect(ACCESS_LOGS_SCREEN).toContain('accessFilterVisible(clientAppChips, clientApp)');
  });

  it('★고른 앱을 서버로 보낸다★ 안 보내면 칩을 눌러도 목록이 한 줄도 안 바뀐다', () => {
    // 1페이지·[더 보기] **둘 다** 넘겨야 뒤페이지에 안 좁힌 줄이 섞이지 않는다.
    expect(ACCESS_LOGS_SCREEN.match(/clientApp \|\| undefined/g) ?? []).toHaveLength(2);
    const client = readFileSync(join(__dirname, '../api/client.ts'), 'utf8');
    expect(client).toContain("params.set('client_app', clientApp)");
  });

  it('★빈 상태가 셋째 칸을 되읊는다★ 되돌릴 칩이 선 회에 「기간을 넓혀」만 뜨면 안 된다', () => {
    expect(ACCESS_LOGS_SCREEN).toContain('}, applied.clientApp);');
    expect(ACCESS_LOGS_SCREEN).toContain("{ event: '', device: '', clientApp: '' }");
  });
});

describe('accessLogsEmptyState — 좁히는 칸이 셋이 되었다 (조각 ᵈʳᵛ-ʷᵉᵇʳᵉᵃᶜʰ ㊂-ⓑ)', () => {
  it('★종전 네 꼴은 한 글자도 안 바뀐다★ 사본으로 들고 못 박는다', () => {
    expect(accessLogsEmptyState('', '', MIDP)).toEqual({
      title: '접속 기록이 없습니다',
      description: '서버 조회에 성공했고, 선택한 기간에 로그인·토큰 갱신 기록이 0건입니다. 기간을 넓혀 다시 보실 수 있습니다.',
    });
    expect(accessLogsEmptyState('login_fail', '', MIDP)).toEqual({
      title: '「로그인 실패」 기록이 없습니다',
      description: '서버 조회에 성공했고, 「로그인 실패」 로 좁힌 결과가 선택한 기간 안에 0건입니다. 구분을 「전체」로 되돌리거나 기간을 넓혀 보세요.',
    });
    expect(accessLogsEmptyState('', 'mobile', MIDP)).toEqual({
      title: '「모바일」 에서 들어온 기록이 없습니다',
      description: '서버 조회에 성공했고, 「모바일」 로 좁힌 결과가 선택한 기간 안에 0건입니다. 기기를 「전체」로 되돌리거나 기간을 넓혀 보세요.',
    });
    expect(accessLogsEmptyState('login_fail', 'mobile', MIDP)).toEqual({
      title: '「모바일」의 「로그인 실패」 기록이 없습니다',
      description: '서버 조회에 성공했고, 「모바일」 + 「로그인 실패」 로 좁힌 결과가 선택한 기간 안에 0건입니다. 둘 중 하나를 「전체」로 되돌리거나 기간을 넓혀 보세요.',
    });
  });

  it('★안 넘기면 종전과 똑같다★ 넷째 인자가 없는 자리는 한 글자도 안 바뀐다', () => {
    for (const [ev, dv] of [['', ''], ['login_fail', ''], ['', 'desktop'], ['login', 'tablet']]) {
      expect(accessLogsEmptyState(ev, dv, MIDP, '')).toEqual(accessLogsEmptyState(ev, dv, MIDP));
    }
  });

  it('앱만 좁혀 0건이면 ⟪앱을⟫ 되돌리라고 적는다', () => {
    const e = accessLogsEmptyState('', '', MIDP, 'browser');
    expect(e.title).toBe('「웹 브라우저」 에서 들어온 기록이 없습니다');
    expect(e.description).toContain('앱을 「전체」로 되돌리거나 기간을 넓혀 보세요.');
  });

  it('★기기+앱 둘이면 「둘 중 하나」 — 한 칸 이름만 적으면 되돌려도 0건이다★', () => {
    const e = accessLogsEmptyState('', 'desktop', MIDP, 'browser');
    expect(e.title).toBe('「데스크톱」 + 「웹 브라우저」 에서 들어온 기록이 없습니다');
    expect(e.description).toContain('「데스크톱」 + 「웹 브라우저」 로 좁힌');
    expect(e.description).toContain('둘 중 하나를 「전체」로 되돌리거나');
  });

  it('★셋 다 좁혀 0건이면 「셋 중 하나」★', () => {
    const e = accessLogsEmptyState('login_fail', 'desktop', MIDP, 'browser');
    expect(e.title).toBe('「데스크톱」 + 「웹 브라우저」의 「로그인 실패」 기록이 없습니다');
    expect(e.description).toContain('셋 중 하나를 「전체」로 되돌리거나');
  });

  it('★상한 기간에서는 「넓혀」를 안 적는다 — 새 갈래도 같은 규칙이다★', () => {
    for (const e of [
      accessLogsEmptyState('', '', MAXP, 'browser'),
      accessLogsEmptyState('', 'desktop', MAXP, 'browser'),
      accessLogsEmptyState('login_fail', 'desktop', MAXP, 'browser'),
    ]) {
      expect(e.description).not.toContain('기간을 넓혀');
      expect(e.description).toContain('기간은 이미 가장 긴 「90일」입니다.');
    }
  });

  it('되읊는 차례가 화면·PC 와 같다 — 기기 → 앱 → 구분', () => {
    const e = accessLogsEmptyState('login_fail', 'desktop', MIDP, 'browser');
    const d = e.description;
    expect(d.indexOf('데스크톱')).toBeLessThan(d.indexOf('웹 브라우저'));
    expect(d.indexOf('웹 브라우저')).toBeLessThan(d.indexOf('로그인 실패'));
  });

  it('모르는 앱 값은 원문을 되읊는다(§178 — 지어내지 않는다)', () => {
    expect(accessLogsEmptyState('', '', MIDP, 'weird-app').title)
      .toBe('「weird-app」 에서 들어온 기록이 없습니다');
  });
});

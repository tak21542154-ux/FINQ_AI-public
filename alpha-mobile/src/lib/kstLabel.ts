/**
 * 서버가 준 시각 한 벌을 **KST 로 못 박아** 적는 산술 — 폰 몫(순수).
 *
 * ★왜 여기로 모으나(2026-09-24 · 소스로 셌다 · 추측 0건)★ 이 산술은 원래
 * `scheduledFailAt.ts` 안에만 있었고, 그 파일 이름이 「실패 시각」이라 다른 화면이
 * 부르기 어려웠다. 그래서 폰의 나머지 시각 자리들은 `new Date(x).toLocaleTimeString(…)`
 * 으로 **기기 시간대**에 그대로 떨어져 있었다(`BACKLOG.md` `ᵈʳᵛ-h⁴ᵐ⁶²¹ᵃ¹` 가 센 그대로).
 * 규칙을 두 벌로 만들지 않으려고 산술을 이리 옮기고, `scheduledFailAt` 은 이 한 벌을
 * 부르기만 한다.
 *
 * ★`Intl` 을 쓰지 않는다★ 폰은 Hermes 위에서 돌고 이 저장소의 `alpha-mobile` 어디에도
 * `timeZone` 을 넘기는 자리가 **0건**이라, 그 경로가 기기에서 실제로 동작하는지 확인된
 * 바가 없다. 확인 못 한 것에 기대어 시각을 적으면 9시간 어긋난 값을 자신 있게 찍게 된다.
 * KST 는 서머타임이 없는 고정 +09:00 이므로, epoch 에 9시간을 더해 UTC 로 읽으면 어떤
 * 런타임에서도 같은 값이 나온다.
 *
 * ★시간대가 안 붙은 문자열은 UTC 로 읽는다★ 서버는 모두 `datetime.now(timezone.utc)` 로
 * 쓰지만 컬럼이 `TIMESTAMP`(naive) 인 자리가 있어(`db/runtime_migrations.py`) 응답에
 * offset 이 빠질 수 있다. 그때 JS 기본 파싱은 그 값을 **기기 로컬 시각**으로 읽어
 * KST 기기에서도 9시간 어긋난다 — 그래서 offset 이 없으면 `Z` 를 붙여 읽는다.
 *
 * ★§178 — 모르는 것은 지어내지 않는다★ 값이 없거나 날짜로 읽히지 않으면 **빈 문자열**을
 * 돌려준다. 부르는 화면은 빈 문자열이면 그 자리를 아예 그리지 않는다.
 */

/** `Z` · `+09:00` · `-0500` 처럼 시간대가 붙어 있는가. */
const HAS_OFFSET = /(?:Z|[+-]\d{2}:?\d{2})$/i;

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/** 서버가 준 ISO 문자열 → Date. 못 읽으면 null(지어내지 않는다). */
export function parseServerTime(iso?: string | null): Date | null {
  if (typeof iso !== 'string') return null;
  const raw = iso.trim();
  if (!raw) return null;
  // 'YYYY-MM-DD HH:MM:SS'(공백 구분) 도 서버가 낼 수 있다 → 'T' 로 맞춘다.
  const t = raw.replace(' ', 'T');
  const d = new Date(HAS_OFFSET.test(t) ? t : `${t}Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** 서버 시각 → KST 로 옮긴 Date(UTC 게터로 읽어야 한다). 못 읽으면 null. */
function toKst(iso?: string | null): Date | null {
  const d = parseServerTime(iso);
  return d ? new Date(d.getTime() + KST_OFFSET_MS) : null;
}

/** `09/11 15:42 KST` — 못 읽으면 빈 문자열. PC `scheduledFailAtLabel` 과 같은 꼴이다. */
export function kstDayTimeLabel(iso?: string | null): string {
  const k = toKst(iso);
  if (!k) return '';
  return `${pad2(k.getUTCMonth() + 1)}/${pad2(k.getUTCDate())} `
    + `${pad2(k.getUTCHours())}:${pad2(k.getUTCMinutes())} KST`;
}

/**
 * `15:42 KST` — 날짜 없이 시:분만. 못 읽으면 빈 문자열.
 *
 * 날짜를 빼는 자리에만 쓴다 — 같은 카드에 날짜가 이미 있거나(예약 전략 카드의 점검
 * 진단은 「지금 도는 전략」의 최근 점검이다) 하루 안의 일이 분명한 자리다.
 */
export function kstTimeLabel(iso?: string | null): string {
  const k = toKst(iso);
  if (!k) return '';
  return `${pad2(k.getUTCHours())}:${pad2(k.getUTCMinutes())} KST`;
}

/**
 * `26/09/24 13:38 KST` — 날짜까지 붙은 **일어난 때** 한 칸. 못 읽으면 빈 문자열.
 *
 * ★왜 필요한가(2026-09-24 · 소스로 셌다 · 추측 0건)★ 폰의 고객센터 게시판 두 자리가
 * **기기 시간대**로, 그리고 **시간대를 한 글자도 안 적고** 시각을 찍고 있었다 ::
 *   · `app/support.tsx` 의 `when()` — 글·답변의 `created_at`. **고객이 읽는다.**
 *   · `src/lib/recentErrors.ts` 의 `stamp()` — 「이 폰에서 최근에 뜬 오류」 시각.
 *     이 글자는 `recentErrorBlock` 으로 **오류신고 글 본문에 실려 운영자에게 간다.**
 * 운영자는 KST 로 본다. 그래서 폰 시간대가 KST 가 아닌 고객(해외 체류·기기 설정)은
 * 같은 글·같은 오류를 운영자와 **다른 시각으로** 부르면서, 시간대 표기가 없으니
 * 어긋난 줄도 모른다. `created_at` 은 `DateTime(timezone=True)` 라 운영(Postgres)에서는
 * offset 이 붙지만 SQLite 에서는 안 붙는다 — `parseServerTime` 이 그 갈래도 쥔다.
 *
 * ★PC 와 같은 글자다★ `alpha-desktop/src/lib/scheduledFailAt.kstStampLabel` 이 같은 꼴을
 * 내고, PC 고객센터 패널·오류신고 본문이 이미 그것을 쓴다. 같은 오류가 기기마다 다른
 * 글자로 서면 운영자가 두 벌을 맞춰 읽어야 한다.
 *
 * ★`kstDayTimeLabel` 과 왜 나누나★ 저쪽은 날짜에 **해(年)가 없다**(그날 안의 일이라
 * 필요 없다). 이쪽은 기록이 여러 날에 걸쳐 쌓이므로 해가 있어야 한다.
 *
 * @param at 서버가 준 ISO 문자열 · epoch ms · `Date` 를 모두 받는다(오류 기록은 폰이
 *   제 손으로 찍은 epoch ms 다).
 */
export function kstStampLabel(at?: Date | number | string | null): string {
  const d = typeof at === 'string' ? parseServerTime(at)
    : at instanceof Date ? at
      : typeof at === 'number' ? new Date(at)
        : null;
  if (!d || Number.isNaN(d.getTime())) return '';
  const k = new Date(d.getTime() + KST_OFFSET_MS);
  return `${pad2(k.getUTCFullYear() % 100)}/${pad2(k.getUTCMonth() + 1)}/${pad2(k.getUTCDate())} `
    + `${pad2(k.getUTCHours())}:${pad2(k.getUTCMinutes())} KST`;
}

/**
 * 두 시각이 **KST 로 같은 날**인가. 못 읽는 값이 하나라도 있으면 `false`.
 *
 * ★왜 여기에 더하나(2026-09-25 · 소스로 셌다 · 조각 ᵈʳᵛ-h⁴ᵐ⁶¹)★ 「오늘 것은 시:분,
 * 다른 날은 월/일 시:분」으로 가르는 자리(`instanceFills.instanceFillTimeText`)가
 * **기기 시간대의 날짜**로 갈랐다. 시각을 KST 로 적으면서 «오늘인가» 만 기기 날짜로
 * 재면, KST 자정 언저리 체결에 **KST 시각 + 기기 날짜** 라는 섞인 답이 나온다.
 * 날짜를 가르는 규칙도 시각을 적는 규칙과 **같은 한 벌**이어야 한다.
 *
 * PC `alpha-desktop/src/lib/scheduledFailAt.isSameKstDay` 와 같은 판정이다.
 */
export function isSameKstDay(
  a?: Date | number | string | null,
  b?: Date | number | string | null,
): boolean {
  const key = (at?: Date | number | string | null): string => {
    const d = typeof at === 'string' ? parseServerTime(at)
      : at instanceof Date ? at
        : typeof at === 'number' ? new Date(at)
          : null;
    if (!d || Number.isNaN(d.getTime())) return '';
    const k = new Date(d.getTime() + KST_OFFSET_MS);
    return `${k.getUTCFullYear()}-${pad2(k.getUTCMonth() + 1)}-${pad2(k.getUTCDate())}`;
  };
  const ka = key(a);
  return ka !== '' && ka === key(b);
}

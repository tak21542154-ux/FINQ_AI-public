/**
 * 복사 글자의 «칸 이름» 이 프로그램 화면과 같은지 대조한다 (110회차)
 *
 * ★96회차에 사람이 눈으로 맞춰 둔 것을 기계가 지킨다★
 *   96·98·109회차에 걸쳐 랜딩의 「설정 그대로 복사」 는 데스크톱 «전략 등록» 화면의
 *   칸 이름·단위를 그대로 적도록 맞췄다. 그런데 데스크톱에서 칸 이름을 바꾸면
 *   랜딩 글자는 **조용히** 틀려진다 — 아무 것도 깨지지 않고, 옮겨 적는 사람만 헤맨다.
 *
 * ★무엇을 검사하나★
 *   `finqai.php` 의 `ruleTextLines()` 가 적는 `add('<칸 이름>', …)` 을 모두 뽑아,
 *   그 이름이 `StrategyForm.tsx` 안에 **한 번이라도 나오는지** 본다.
 *   느슨해 보이지만 이 검사가 잡으려는 것은 정확히 «이름이 사라졌다» 이다.
 *
 * ★거짓 실패를 만들지 않는다★
 *   전략 등록 화면의 칸이 **아닌** 것(이 페이지에서만 쓰는 말·확인해 본 조건 등)은
 *   `NOT_A_FIELD` 에 사유와 함께 적어 둔다. 목록에 없는 새 이름이 생기면 실패한다 —
 *   «칸인지 아닌지» 를 사람이 한 번 판단하게 만드는 것이 이 검사의 목적이다.
 *
 * 사용: node tools/verify_field_names.mjs
 * 종료코드: 0 통과 / 1 어긋남 / 2 파일을 못 읽음(대조 불가 — 통과로 위장하지 않는다)
 */
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
/* 인자로 경로를 주면 그것을 본다 — 검사기가 «정말 잡는지» 시험할 때 쓴다 */
const LANDING = process.argv[2] ? resolve(process.argv[2]) : resolve(HERE, '..', 'finqai.php');
const FORM = process.argv[3] ? resolve(process.argv[3]) : resolve(HERE, '..', '..', 'alpha-desktop', 'src', 'components', 'trading', 'StrategyForm.tsx');

/** 전략 등록 화면의 칸이 아닌 것 — 왜 아닌지까지 남긴다 */
const NOT_A_FIELD = {
  '조건 강도': '조건식 자체의 설정(랜딩에서 고르는 값)이라 등록 화면에 칸이 없다',
  '봉 단위': '조건식 자체의 설정이라 등록 화면에 칸이 없다',
  '직접 조정': '랜딩에서만 쓰는 조정값 — 등록 화면에 칸이 없다',
  '두 번째 조건': '조건식 결합은 랜딩 확인용 — 등록 화면은 조건식 하나를 고른다',
  '보유수량': '목표선 칸에 딸린 드롭다운(라벨이 아니라 title 로만 있다)',
  '만료': '등록 화면에 있는 칸이지만 라벨이 아닌 보조 문구(span)로 붙어 있다',
  '종목': '이 페이지에서 «확인해 본 조건» — 규칙의 일부가 아니다',
  '기간': '이 페이지에서 «확인해 본 조건» — 규칙의 일부가 아니다',
  '신호': '이 페이지에서 «확인해 본 조건» — 규칙의 일부가 아니다',
};

function read(path, what) {
  try {
    return readFileSync(path, 'utf8');
  } catch (e) {
    console.error(`✗ ${what} 를 읽지 못했습니다: ${path}`);
    console.error('  대조하지 못한 것을 «통과» 라고 적지 않습니다(§178).');
    process.exit(2);
  }
}

const landing = read(LANDING, '랜딩');
const form = read(FORM, '데스크톱 전략 등록 화면');

/* ruleTextLines() 안의 add('이름', …) 만 본다 — 다른 곳의 add 를 끌어오지 않게 범위를 자른다 */
const start = landing.indexOf('function ruleTextLines()');
if (start < 0) {
  console.error('✗ 랜딩에서 ruleTextLines() 를 찾지 못했습니다 — 복사 기능이 사라졌거나 이름이 바뀌었습니다.');
  process.exit(1);
}
const end = landing.indexOf('window.__finqRuleText', start);
const body = landing.slice(start, end > start ? end : start + 8000);

const names = [];
const re = /add\('([^']+)'/g;
let m;
while ((m = re.exec(body)) !== null) {
  if (!names.includes(m[1])) names.push(m[1]);
}

if (!names.length) {
  console.error('✗ 복사 글자에서 칸 이름을 하나도 뽑지 못했습니다 — 검사기가 헛돌고 있습니다.');
  process.exit(1);
}

const missing = [];
const skipped = [];
for (const n of names) {
  if (form.includes(n)) continue;
  if (NOT_A_FIELD[n]) { skipped.push([n, NOT_A_FIELD[n]]); continue; }
  missing.push(n);
}

console.log(`[칸 이름 대조] 복사 글자 ${names.length}개 · 등록 화면에서 확인 ${names.length - skipped.length - missing.length}개 · 칸 아님 ${skipped.length}개`);
for (const [n, why] of skipped) console.log(`   – ${n} — ${why}`);

if (missing.length) {
  console.error(`✗ 등록 화면에서 찾지 못한 이름 ${missing.length}건:`);
  for (const n of missing) console.error(`   - ${n}`);
  console.error('  데스크톱에서 칸 이름이 바뀌었거나, 랜딩이 없는 칸을 적고 있습니다.');
  console.error('  둘 중 하나를 맞추거나, 칸이 아니라면 NOT_A_FIELD 에 사유와 함께 적으십시오.');
  process.exit(1);
}

console.log('✓ 복사 글자의 칸 이름이 모두 전략 등록 화면에 있습니다.');
process.exit(0);

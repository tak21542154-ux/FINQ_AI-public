/**
 * 백엔드 주소를 가리키는 **이름이 값과 어긋나지 않는지** 못질한다.
 *
 * ── 왜 생겼나 — 이 이름이 실제로 사람을 속였다(2026-09-17) ─────────────────
 * `config.ts` 의 상수 이름이 **`RENDER_API_BASE`** 였고 주석은 「프로덕션 백엔드
 * (Render)」였다. 그런데 값은 진작 `https://api.krai.co.kr`(AWS Lightsail)다.
 *
 * 그 어긋남이 낳은 실제 피해 — 「운영(Render)에 KIS 시세 키가 없어 국내 실시간
 * 시세·10호가가 고객에게 안 켜졌다」는 진단이 **몇 주 동안 사실로 통했다.**
 * 2026-09-16 에 운영을 직접 물어보니 `quote.configured: true` 였다. 운영은
 * Render 가 아니고, 키는 켜져 있었다. 이름과 주석이 그 오해를 떠받치고 있었다.
 *
 * ★값이 바뀌면 이름도 바꾼다★ 이 파일은 그것을 강제한다 — 죽은 호스트 이름이
 * 코드 어디서도 «살아 있는 값» 을 가리키지 못하게 한다.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const MOBILE_CONFIG = resolve(__dirname, 'config.ts');
const DESKTOP_CONFIG = resolve(
  __dirname, '../../../alpha-desktop/src/lib/config.ts',
);

function read(p: string): string {
  return readFileSync(p, 'utf8');
}

/** 주석을 뺀 «실제로 도는» 코드. 근거를 적은 주석은 옛 이름을 인용한다. */
function live(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
}

/** `const NAME = 'https://…'` 꼴을 전부 뽑는다. */
function hostConstants(src: string): Array<{ name: string; url: string }> {
  return [...live(src).matchAll(/const\s+(\w+)\s*=\s*'(wss?:\/\/[^']+|https?:\/\/[^']+)'/g)]
    .map((m) => ({ name: m[1], url: m[2] }));
}

const FILES = [
  { label: '폰', src: read(MOBILE_CONFIG) },
  { label: 'PC', src: read(DESKTOP_CONFIG) },
];

describe('★죽은 호스트 이름이 살아 있는 값을 가리키지 않는다★', () => {
  // 지금은 안 쓰는데 이름에는 남기 쉬운 것들.
  const DEAD_NAMES = ['RENDER', 'RAILWAY', 'HEROKU', 'ALPHASYSTEM', 'NGROK'];

  it('두 파일을 실제로 읽는다 — 헛돌면 아래가 무의미하다', () => {
    for (const f of FILES) expect(f.src.length).toBeGreaterThan(200);
    expect(hostConstants(FILES[0].src).length).toBeGreaterThan(1);
    expect(hostConstants(FILES[1].src).length).toBeGreaterThan(1);
  });

  it('주소 상수 이름에 죽은 호스트 이름이 없다', () => {
    for (const f of FILES) {
      for (const c of hostConstants(f.src)) {
        for (const dead of DEAD_NAMES) {
          expect(
            c.name.toUpperCase().includes(dead),
            `${f.label}: 상수 ${c.name} 이(가) ${c.url} 를 가리키는데 이름은 ${dead} 다`,
          ).toBe(false);
        }
      }
    }
  });

  it('★되돌아오면 걸리는 자리★ 옛 이름 셋은 더 이상 없다', () => {
    for (const f of FILES) {
      const l = live(f.src);
      expect(l).not.toContain('RENDER_API');
      expect(l).not.toContain('RENDER_WS');
    }
  });
});

describe('운영 주소 자체', () => {
  it('폰·PC 가 같은 운영 백엔드를 가리킨다', () => {
    const pick = (src: string, re: RegExp) =>
      hostConstants(src).filter((c) => re.test(c.name)).map((c) => c.url);
    expect(pick(FILES[0].src, /^PROD_API/)).toEqual(['https://api.krai.co.kr']);
    expect(pick(FILES[1].src, /^PROD_API/)).toEqual(['https://api.krai.co.kr']);
  });

  it('죽은 주소가 값으로 남아 있지 않다', () => {
    for (const f of FILES) {
      const l = live(f.src);
      expect(l).not.toContain('onrender.com');
      expect(l).not.toContain('railway.app');
      expect(l).not.toContain('api.alphasystem');
    }
  });
});

describe('이 시험이 실제로 무엇을 잡는지(변이 확인)', () => {
  it('종전 이름이었다면 걸린다', () => {
    const before = "const RENDER_API_BASE = 'https://api.krai.co.kr'";
    const found = hostConstants(before);
    expect(found).toHaveLength(1);
    expect(found[0].name.toUpperCase().includes('RENDER')).toBe(true);
  });

  it('지금 이름은 통과한다', () => {
    const now = "const PROD_API_BASE = 'https://api.krai.co.kr'";
    expect(hostConstants(now)[0].name.toUpperCase().includes('RENDER')).toBe(false);
  });

  it('주석 제거가 헛돌지 않는다 — 걷어내도 상수는 남는다', () => {
    for (const f of FILES) {
      expect(live(f.src)).toContain('api.krai.co.kr');
    }
  });
});

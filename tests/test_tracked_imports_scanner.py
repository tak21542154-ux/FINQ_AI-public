# -*- coding: utf-8 -*-
"""`check_tracked_imports` 는 ★문 문맥★ 의 import 만 센다.

BACKLOG 조각 `ᵍᵃᵗᵉ-ᶜᵏ²`. 종전 검사기는 `from '…'` 꼴을 정규식으로 통째로 주워
★문자열 리터럴 안에 적힌 글자★까지 import 로 셌다. 이 저장소의 시험은 배선을
소스에서 읽어 못박으므로(`expect(src).toContain("from './x'")`) 그 오탐이 회차마다
새로 났고, 피하려고 시험 쪽을 `${…}` 로 비트는 일이 반복됐다. 오탐으로 무뎌진
게이트는 ★진짜 깨진 import 를 「원래 그렇다」로 통과시킨다★ — 그래서 여기에
못을 박는다. 아래 ‹센다› 묶음이 하나라도 빠지면 `git add` 누락이 새어 나간다.
"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "scripts"))

from check_tracked_imports import module_specifiers  # noqa: E402


class Test센다:
    def test_평범한_import(self):
        assert module_specifiers("import { a } from './a'\n") == ["./a"]

    def test_부작용_import(self):
        assert module_specifiers("import './polyfill'\n") == ["./polyfill"]

    def test_타입_import(self):
        assert module_specifiers("import type { A } from './types'\n") == ["./types"]

    def test_여러_줄로_접힌_import(self):
        src = "import {\n  a,\n  b,\n} from './wide'\n"
        assert module_specifiers(src) == ["./wide"]

    def test_export_from(self):
        assert module_specifiers("export { a } from './a'\n") == ["./a"]
        assert module_specifiers("export * from './b'\n") == ["./b"]

    def test_require(self):
        assert module_specifiers("const a = require('./a')\n") == ["./a"]

    def test_지연_로딩_동적_import(self):
        """★종전 정규식은 이걸 0건 셌다★ — `import(` 의 괄호에 걸려 빠졌다.

        커밋되지 않은 화면을 `lazy(() => import('./screens/X'))` 로 불러오면
        tsc·build·vitest 가 전부 통과하고 고객 화면만 빈 채로 나간다.
        """
        src = "const S = lazy(() => import('./screens/TradingScreen'))\n"
        assert module_specifiers(src) == ["./screens/TradingScreen"]

    def test_await_동적_import(self):
        src = "const { x } = await import('./webhookAssetSwitch')\n"
        assert module_specifiers(src) == ["./webhookAssetSwitch"]

    def test_상대경로_아닌_것은_안_센다(self):
        assert module_specifiers("import React from 'react'\n") == []


class Test안_센다:
    def test_시험이_읽어_못박는_문자열(self):
        """★이것이 종전 오탐의 정체다★ 시험 파일 기준으로 풀려 「없는 경로」가 됐다."""
        src = 'expect(src).toContain("from \'./lib/signupVerifyCodeRule\'")\n'
        assert module_specifiers(src) == []

    def test_홑따옴표_바깥_겹따옴표(self):
        src = "expect(HOOK).toContain(\"import { k } from '../lib/wsReauth'\")\n"
        assert module_specifiers(src) == []

    def test_줄_주석(self):
        src = "// import { usePushSetup } from '../src/hooks/usePushSetup';\n"
        assert module_specifiers(src) == []

    def test_블록_주석(self):
        src = "/*\n * 사용: import { useT } from '../i18n';\n */\n"
        assert module_specifiers(src) == []

    def test_주석이_붙은_실제_import_는_센다(self):
        src = "// 아래는 진짜다\nimport { a } from './a'  // 쓴다\n"
        assert module_specifiers(src) == ["./a"]

    def test_정규식_리터럴의_따옴표에_끌려가지_않는다(self):
        """`/['\"]/` 의 따옴표를 문자열 시작으로 읽으면 뒤의 진짜 import 가 묻힌다."""
        src = "const re = /from ['\\\"](.+)['\\\"]/\nimport { a } from './a'\n"
        assert module_specifiers(src) == ["./a"]

    def test_나눗셈_뒤의_import_도_센다(self):
        src = "const r = total / count\nimport { a } from './a'\n"
        assert module_specifiers(src) == ["./a"]

    def test_JSX_속성_문자열(self):
        assert module_specifiers('<img src="./logo.png" />\n') == []

    def test_그냥_경로_문자열(self):
        assert module_specifiers("const p = './data/file.json'\n") == []


class Test동적_경로:
    def test_템플릿_보간은_건너뛸_수_있게_남는다(self):
        """번들러 산출물의 `./${n}` 은 호출부가 `${` 로 걸러낸다 — 그 표식을 남긴다."""
        out = module_specifiers("const m = await import(`./chunk-${id}.js`)\n")
        assert out == ["./chunk-${}.js"]
        assert "${" in out[0]

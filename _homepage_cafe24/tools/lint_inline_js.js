/* lint_inline_js.js — 랜딩·체험의 인라인 JS 에서 '정의되지 않은 식별자' 를 잡는다.
 *
 * 왜 만들었나
 *   최근 세 번의 사고가 전부 이 유형이었고, `node --check` 로는 하나도 못 잡았다.
 *     · renderMatrix(results,…) 인데 rows.forEach 를 써서 매트릭스 전체가 죽었다
 *     · IntersectionObserver 대상을 숨은 요소로 잡아 자동 실행이 한 번도 안 돌았다(다른 유형)
 *     · SRC_LABEL 중복 등
 *   문법은 맞으니 통과하고, 브라우저에서 눌러 봐야만 드러난다. 그 사이 라이브에 나간다.
 *
 * 어떻게
 *   TypeScript 컴파일러(어드민에 이미 있다)를 **파서로만** 써서 스코프 트리를 만들고,
 *   어느 스코프에서도 선언되지 않았고 브라우저 전역도 아닌 식별자를 보고한다.
 *   타입 검사가 아니라 이름 해석만 한다 — 오탐을 줄이려고 읽기 참조만 본다.
 *
 * 사용:  node _homepage_cafe24/tools/lint_inline_js.js [파일...]
 * 종료코드 0 = 통과, 1 = 미해결 식별자 발견.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const TS_PATH = path.join(__dirname, '..', '..', 'alpha-admin-web', 'node_modules', 'typescript');
let ts;
try {
  ts = require(TS_PATH);
} catch (e) {
  console.error('TypeScript 를 찾지 못했습니다(파서로만 씁니다):', TS_PATH);
  process.exit(0);   // 도구가 없다고 개발을 막지는 않는다
}

/* 브라우저·표준 전역 — 여기 없는 이름만 의심한다. 모르면 조용히 넘기는 편이 낫다
   (오탐이 많으면 아무도 안 본다). */
const GLOBALS = new Set([
  'window', 'document', 'navigator', 'location', 'history', 'screen', 'console',
  'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'requestAnimationFrame',
  'fetch', 'URL', 'URLSearchParams', 'Blob', 'File', 'FormData', 'Image', 'Event',
  'CustomEvent', 'IntersectionObserver', 'MutationObserver', 'ResizeObserver',
  'localStorage', 'sessionStorage', 'alert', 'confirm', 'prompt', 'atob', 'btoa',
  'Object', 'Array', 'String', 'Number', 'Boolean', 'Math', 'JSON', 'Date', 'RegExp',
  'Error', 'TypeError', 'Promise', 'Map', 'Set', 'WeakMap', 'WeakSet', 'Symbol',
  'parseInt', 'parseFloat', 'isNaN', 'isFinite', 'encodeURIComponent', 'decodeURIComponent',
  'encodeURI', 'decodeURI', 'NaN', 'Infinity', 'undefined', 'globalThis',
  'HTMLAnchorElement', 'HTMLElement', 'Node', 'NodeList', 'DOMParser', 'XMLHttpRequest',
  'performance', 'crypto', 'structuredClone', 'queueMicrotask', 'AbortController',
  'matchMedia', 'getComputedStyle', 'scrollTo', 'scrollBy', 'innerWidth', 'innerHeight',
  'devicePixelRatio', 'CanvasRenderingContext2D', 'Intl', 'TextEncoder', 'TextDecoder',
]);

function extractBlocks(html) {
  const out = [];
  const re = /<script(?![^>]*application\/ld)(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g;
  let m;
  while ((m = re.exec(html))) {
    const code = m[1];
    if (!code.trim() || code.includes('<?php')) continue;   // PHP 섞인 블록은 파싱 불가
    const line = html.slice(0, m.index).split('\n').length;
    out.push({ code, line });
  }
  return out;
}

function collectDeclared(node, set) {
  /* 이 스코프에서 선언되는 이름들 */
  const walk = (n, top) => {
    if (!n) return;
    switch (n.kind) {
      case ts.SyntaxKind.VariableDeclaration:
        if (n.name && n.name.kind === ts.SyntaxKind.Identifier) set.add(n.name.text);
        break;
      case ts.SyntaxKind.FunctionDeclaration:
        if (n.name) set.add(n.name.text);
        return;                              // 본문은 그 함수 스코프에서 본다
      case ts.SyntaxKind.Parameter:
        if (n.name && n.name.kind === ts.SyntaxKind.Identifier) set.add(n.name.text);
        break;
      case ts.SyntaxKind.CatchClause:
        if (n.variableDeclaration && n.variableDeclaration.name) set.add(n.variableDeclaration.name.text);
        break;
      case ts.SyntaxKind.FunctionExpression:
      case ts.SyntaxKind.ArrowFunction:
        if (!top) return;                    // 중첩 함수 본문은 건너뛴다
        break;
      default:
        break;
    }
    ts.forEachChild(n, (c) => walk(c, false));
  };
  ts.forEachChild(node, (c) => walk(c, false));
}

function lintBlock(code, startLine, file, problems) {
  const sf = ts.createSourceFile('inline.js', code, ts.ScriptTarget.ES5, true, ts.ScriptKind.JS);

  const scopeStack = [];
  const pushScope = (node) => {
    const s = new Set();
    // 함수 자신의 파라미터·본문 선언
    if (node.parameters) node.parameters.forEach((p) => {
      if (p.name && p.name.kind === ts.SyntaxKind.Identifier) s.add(p.name.text);
    });
    if (node.name && node.name.kind === ts.SyntaxKind.Identifier) s.add(node.name.text);
    if (node.body) collectDeclared(node.body, s);
    s.add('arguments');
    s.add('this');
    scopeStack.push(s);
  };

  const rootScope = new Set();
  collectDeclared(sf, rootScope);
  scopeStack.push(rootScope);

  const known = (name) => GLOBALS.has(name) || scopeStack.some((s) => s.has(name));

  const isFn = (n) => n.kind === ts.SyntaxKind.FunctionDeclaration ||
                      n.kind === ts.SyntaxKind.FunctionExpression ||
                      n.kind === ts.SyntaxKind.ArrowFunction ||
                      n.kind === ts.SyntaxKind.MethodDeclaration;

  const visit = (node) => {
    if (isFn(node)) {
      pushScope(node);
      ts.forEachChild(node, visit);
      scopeStack.pop();
      return;
    }
    if (node.kind === ts.SyntaxKind.Identifier) {
      const p = node.parent;
      if (!p) return;
      // 선언·속성·라벨 등은 참조가 아니다
      if (p.kind === ts.SyntaxKind.PropertyAccessExpression && p.name === node) return;
      if (p.kind === ts.SyntaxKind.PropertyAssignment && p.name === node) return;
      if (p.kind === ts.SyntaxKind.ShorthandPropertyAssignment) return;
      if (p.kind === ts.SyntaxKind.VariableDeclaration && p.name === node) return;
      if (p.kind === ts.SyntaxKind.Parameter && p.name === node) return;
      if (p.kind === ts.SyntaxKind.FunctionDeclaration && p.name === node) return;
      if (p.kind === ts.SyntaxKind.FunctionExpression && p.name === node) return;
      if (p.kind === ts.SyntaxKind.MethodDeclaration && p.name === node) return;
      if (p.kind === ts.SyntaxKind.LabeledStatement) return;
      if (p.kind === ts.SyntaxKind.BreakStatement || p.kind === ts.SyntaxKind.ContinueStatement) return;
      if (p.kind === ts.SyntaxKind.CatchClause) return;

      const name = node.text;
      if (!known(name)) {
        const pos = sf.getLineAndCharacterOfPosition(node.getStart(sf));
        problems.push({ file, line: startLine + pos.line, name });
      }
      return;
    }
    ts.forEachChild(node, visit);
  };

  ts.forEachChild(sf, visit);
}

const files = process.argv.slice(2);
if (!files.length) {
  console.error('사용: node lint_inline_js.js <html/php 파일...>');
  process.exit(2);
}

const problems = [];
let blocks = 0;
for (const f of files) {
  const html = fs.readFileSync(f, 'utf8');
  for (const b of extractBlocks(html)) {
    blocks++;
    lintBlock(b.code, b.line, path.basename(f), problems);
  }
}

/* 같은 이름이 여러 번 나오면 한 번만 보고한다 — 목록이 길면 아무도 안 읽는다 */
const seen = new Set();
const uniq = problems.filter((p) => {
  const k = p.file + ':' + p.name;
  if (seen.has(k)) return false;
  seen.add(k);
  return true;
});

if (uniq.length) {
  console.log('✗ 정의되지 않은 식별자 ' + uniq.length + '건 (블록 ' + blocks + '개 검사)');
  uniq.forEach((p) => console.log('  - ' + p.file + ':' + p.line + '  ' + p.name));
  process.exit(1);
}
console.log('✓ 인라인 JS 이름 해석 통과 — 블록 ' + blocks + '개, 미해결 식별자 0건');

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * 배선 잣대가 읽는 소스 파일을 LF 로 맞춰 돌려준다.
 *
 * 이 저장소는 `core.autocrlf=true` 로 체크아웃하므로 워킹트리 파일이 CRLF 일 수 있다.
 * 여러 줄 토막을 찾는 잣대가 개행문자 때문에 배선과 무관하게 빨갛게 되는 것을 막는다.
 */
export function readSourceForWiring(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
}

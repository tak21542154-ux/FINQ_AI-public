/**
 * mergeSearchResults — 번들 검색 결과와 백엔드 검색 결과를 합친다.
 *
 * ★왜 분리했나★ StockInfoBar 안에 인라인으로 있어 테스트가 없었다. 규칙이 세 개나
 * 되는데(순서·중복·상한) 조용히 깨지면 검색창이 이상해지고, 그걸 알아채기 어렵다.
 *
 * 규칙:
 *   ① **번들이 먼저** — 즉시 뜨고 오프라인에서도 되며 별칭(약칭) 검색이 붙어 있다.
 *   ② 코드가 겹치면 **번들 쪽을 남긴다** — 별칭 정보가 더 낫다.
 *   ③ 상한을 넘기면 자른다 — 드롭다운이 화면을 다 먹으면 안 된다.
 *
 * 백엔드가 실패하면 `remote` 가 빈 배열로 들어와 번들 결과만 남는다 — 검색이 죽지 않는다.
 */
export interface MergeItem {
  code: string
  name: string
  meta: string
}

export function mergeSearchResults(
  local: MergeItem[],
  remote: MergeItem[],
  limit = 12,
): MergeItem[] {
  const seen = new Set(local.map((l) => l.code))
  const merged = [...local]
  for (const r of remote) {
    if (seen.has(r.code)) continue   // ② 번들 쪽을 남긴다
    seen.add(r.code)
    merged.push(r)
  }
  return merged.slice(0, limit)      // ③
}

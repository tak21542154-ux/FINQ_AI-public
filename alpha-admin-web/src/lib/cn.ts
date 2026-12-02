// 클래스 이름 합치기 — clsx 대체 (외부 의존성 0)

type Cls = string | undefined | null | false | 0

export default function cn(...args: Cls[]): string {
  return args.filter(Boolean).join(' ')
}

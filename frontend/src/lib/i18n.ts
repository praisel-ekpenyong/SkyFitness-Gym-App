export const dateLocale = (): string => 'en-GB'

export function t(s: string, ...args: unknown[]): string {
  return s.replace(/\{(\d+)\}/g, (m, i) => (Number(i) < args.length ? String(args[Number(i)]) : m))
}

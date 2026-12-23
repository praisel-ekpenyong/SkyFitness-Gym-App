export function goalDeltaColor(meaning: 'toward' | 'away' | 'neutral', delta: number | null | undefined): string {
  if (meaning === 'toward') return 'var(--acc-text)'
  if (meaning === 'away') return 'var(--red-text)'
  return delta ? 'var(--label)' : 'var(--label-2)'
}

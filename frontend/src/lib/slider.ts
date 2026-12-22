export const sliderPercent = (value: number, min: number, max: number): number => Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100))

export function sliderValueAtX(clientX: number, left: number, width: number, min: number, max: number, step: number): number {
  const f = Math.min(1, Math.max(0, (clientX - left) / width))
  const raw = min + f * (max - min)
  const snapped = Math.round(raw / step) * step
  return Math.min(max, Math.max(min, Math.round(snapped * 1000) / 1000))
}

export const sliderSteppedValue = (value: number, delta: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, Math.round((value + delta) * 1000) / 1000))

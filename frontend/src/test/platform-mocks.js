import { vi } from 'vitest'

const stubFunctions = actual => Object.fromEntries(
  Object.entries(actual).map(([name, value]) => [name, typeof value === 'function' ? vi.fn() : value]),
)

export const mockSound = actual => stubFunctions(actual)

export const stubPlatformModule = actual => stubFunctions(actual)

export const mockMobile = (actual, overrides = {}) => ({
  ...stubFunctions(actual),
  MOBILE: false,
  syncReminder: vi.fn(async () => true),
  shareExport: vi.fn(async () => {}),
  ...overrides,
})

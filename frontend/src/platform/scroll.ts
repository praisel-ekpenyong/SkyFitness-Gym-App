import { wantsLessMotion } from './less-motion.ts'

export const scrollToTop = (): void => window.scrollTo({ top: 0, behavior: wantsLessMotion() ? 'instant' : 'smooth' })

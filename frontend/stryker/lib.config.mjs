import { layer, LIB_TESTS } from './base.mjs'

export default layer('lib', ['src/lib/**/*.{js,ts}'], LIB_TESTS())

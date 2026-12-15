import { definePolicy } from '@santi020k/pawl'
import standard from '@santi020k/pawl-policy'

export default definePolicy({
  extends: standard,
  engine: 'biome',
  formatter: 'biome',
  maxWarnings: 0,
  testRunners: { node: ['scripts/*.test.mjs'], playwright: ['tests/**/*.spec.ts'] },
  biomeOptions: { '@typescript-eslint/consistent-type-imports': { style: 'auto' } }
})

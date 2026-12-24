import { definePolicy } from '@santi020k/pawl'
import standard from '@santi020k/pawl-policy'

export default definePolicy({
  extends: standard,
  engine: 'biome',
  formatter: 'biome',
  maxWarnings: 0,
  ignore: ['!.agents', '.og-cache.json', 'public/og/manifest.json'],
  testRunners: { node: ['scripts/*.test.mjs'], playwright: ['tests/**/*.spec.ts'] },
  biomeOptions: { '@typescript-eslint/consistent-type-imports': { style: 'auto' } }
})

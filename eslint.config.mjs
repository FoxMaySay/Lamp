/**
 * ESLint flat config: antfu's preset covers TypeScript, Vue, JSON, YAML and Markdown.
 *
 * The Electron main/preload processes use the global `process`, so that one preset rule stays off.
 * The pnpm YAML rule would rewrite pnpm-workspace.yaml with release-policy keys that have nothing
 * to do with formatting.
 * Build output lives outside the source tree and is never linted.
 * The skill under `.agents/skills/` is a verbatim vendor copy, so lint must not reformat it.
 */
import antfu from '@antfu/eslint-config'

export default antfu(
  {
    vue: true,
    typescript: true,
    ignores: [
      'out/**',
      'dist/**',
      '.pnpm-store/**',
      '.agents/skills/**',
    ],
  },
  {
    rules: {
      'node/prefer-global/process': 'off',
      'pnpm/yaml-enforce-settings': 'off',
    },
  },
)

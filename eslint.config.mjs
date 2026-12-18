/**
 * ESLint flat config: antfu's preset covers TypeScript, Vue, JSON, YAML and Markdown.
 *
 * Two preset rules stay off: Electron main/preload use the global `process` normally, and the
 * pnpm YAML settings rule would rewrite pnpm-workspace.yaml with release-policy keys that have
 * nothing to do with formatting.
 *
 * Build output lives outside the source tree and is never linted; lint-staged feeds staged files
 * to this same config, so a commit formats exactly what it touches.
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
    ],
  },
  {
    rules: {
      'node/prefer-global/process': 'off',
      'pnpm/yaml-enforce-settings': 'off',
    },
  },
)

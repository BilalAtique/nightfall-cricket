import js from '@eslint/js'
import globals from 'globals'
export default [
  { ignores: ['dist/**', '.work/**'] },
  js.configs.recommended,
  { languageOptions: { globals: globals.browser } },
  { files: ['tests/**', 'tools/**'], languageOptions: { globals: globals.node } },
]

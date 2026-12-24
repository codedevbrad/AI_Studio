import { builtinModules } from 'node:module'
import js from '@eslint/js'
import hooks from 'eslint-plugin-react-hooks'
import ts from 'typescript-eslint'
import { defineConfig } from 'eslint/config'

const packages = (...names) => names.flatMap((name) => ['/' + name, '/' + name + '/**'])
const layer = (name) => ['**/' + name, '**/' + name + '/**']
const node = ['/node:*', ...packages(...builtinModules)]
const desktop = packages('electron', 'chokidar', 'electron-vite')
const ui = packages('react', 'react-dom', 'pixi.js', 'zustand', '@')
const main = layer('main')
const preload = layer('preload')
const renderer = layer('renderer')
const boundaries = (files, group) => ({
  files,
  rules: {
    'no-restricted-imports': ['error', {
      patterns: [{ group, message: 'Respect the process boundaries in ARCHITECTURE.md.' }],
    }],
  },
})

export default defineConfig(
  { ignores: ['out/**', 'dist/**', 'coverage/**'] },
  js.configs.recommended,
  { files: ['scripts/*.{cjs,mjs}'], languageOptions: { globals: {
    process: 'readonly', console: 'readonly', setTimeout: 'readonly',
  } } },
  { files: ['**/*.{ts,tsx}'], extends: [ts.configs.recommended] },
  {
    files: ['src/renderer/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': hooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
    },
  },
  boundaries(['src/renderer/**/*.{ts,tsx}'], [...node, ...desktop, ...main, ...preload]),
  boundaries(['src/shared/**/*.ts'], [...node, ...desktop, ...ui, ...main, ...preload, ...renderer]),
  boundaries(['src/preload/**/*.ts'], [...node, ...ui, ...packages('chokidar'), ...main, ...renderer]),
  boundaries(['src/main/**/*.ts'], [...ui, ...preload, ...renderer]),
)

import type { Metadata } from './inspiration'

export const formats = ['Image', 'GIF', 'Video', 'Animation clip']

export function creativeBrief(fields: Metadata, format: string) {
  if (!formats.includes(format) || !fields.prompt.trim()) throw Error('Missing format or prompt.')
  const { title, prompt, categories, styles, themes, collections } = fields
  return [
    'Create one original ' + format.toLowerCase() + ' for the studio-wide AI Studio Inspiration Library.',
    'Use this brief as creative input. Do not edit a game or start a paid provider.',
    JSON.stringify({ title, prompt, categories, styles, themes, collections }, null, 2),
    'When the file is ready locally, follow docs/inspiration.md in AI Studio.',
    'Run npm run --silent inspiration -- import with JSON on stdin, adding the absolute path and source credit to the fields above.',
    'Report the returned reference ID. If generation or local file access is unavailable, explain what is missing.',
  ].join('\n')
}

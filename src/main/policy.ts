export const builtPage = 'studio://app/index.html'

export function developmentPage(server: string): string {
  const url = new URL(server)
  if (
    url.protocol !== 'http:' ||
    url.hostname !== '127.0.0.1' ||
    !url.port ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  ) {
    throw new Error('Expected the local AI Studio development server')
  }
  return url.href
}

// Only Vite's emitted entry point and flat, hashed assets are public.
export function rendererFile(requestUrl: string): string | null {
  const url = new URL(requestUrl)
  if (url.protocol !== 'studio:' || url.host !== 'app' || url.username || url.password) {
    return null
  }
  if (url.pathname === '/index.html') return 'index.html'
  if (!/^\/assets\/[\w.-]+\.(?:js|css|woff2|png|svg|webp)$/.test(url.pathname)) return null
  return url.pathname.slice(1)
}

export function checkRequest(
  frame: { url: string } | null,
  mainFrame: { url: string },
  expectedPage: string,
  args: unknown[],
  expectedCount = 0,
): void {
  if (frame !== mainFrame || frame.url !== expectedPage || args.length !== expectedCount) {
    throw new Error('Invalid studio request')
  }
}

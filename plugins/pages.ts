import fs from 'node:fs'
import path from 'node:path'
import type { Connect, Plugin, ViteDevServer } from 'vite'
import { renderTwig } from './twig.ts'

const PAGES_DIR = 'src/pages'

interface BoundPages {
  htmlToTwig: Map<string, string>
  destByHtml: Map<string, string>
}

function forwardSlashes(value: string) {
  return value.replaceAll('\\', '/')
}

function discoverPages(root: string) {
  const pagesRoot = path.resolve(root, PAGES_DIR)

  if (!fs.existsSync(pagesRoot)) {
    throw new Error(`${PAGES_DIR} is missing`)
  }

  const destToSrc = new Map<string, string>()

  function visit(directory: string) {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const fullPath = path.join(directory, entry.name)

      if (entry.isDirectory()) {
        visit(fullPath)
        continue
      }

      if (!entry.isFile() || !entry.name.endsWith('.twig')) {
        continue
      }

      const src = forwardSlashes(path.relative(root, fullPath))
      const dest = forwardSlashes(path.relative(pagesRoot, fullPath)).replace(/\.twig$/, '.html')

      if (dest.startsWith('/') || dest.split('/').includes('..')) {
        throw new Error(`page dest must stay inside the project: ${dest}`)
      }

      if (src.startsWith('/') || src.split('/').includes('..')) {
        throw new Error(`page src must stay inside the project: ${src}`)
      }

      if (destToSrc.has(dest)) {
        throw new Error(`pages share dest ${dest}`)
      }

      destToSrc.set(dest, src)
    }
  }

  visit(pagesRoot)

  if (destToSrc.size === 0) {
    throw new Error(`${PAGES_DIR} has no twig pages`)
  }

  return destToSrc
}

function bindPages(root: string, destToSrc: Map<string, string>): BoundPages {
  const htmlToTwig = new Map<string, string>()
  const destByHtml = new Map<string, string>()

  for (const [dest, src] of destToSrc) {
    const htmlId = forwardSlashes(path.resolve(root, dest))
    const twigPath = forwardSlashes(path.resolve(root, src))

    htmlToTwig.set(htmlId, twigPath)
    destByHtml.set(htmlId, dest)
  }

  return { htmlToTwig, destByHtml }
}

function pathnameFromRequest(request: Connect.IncomingMessage) {
  const raw = request.originalUrl ?? request.url ?? '/'
  const withoutQuery = raw.split('?')[0] ?? '/'
  const relative = withoutQuery.startsWith('/') ? withoutQuery.slice(1) : withoutQuery

  if (relative === '' || relative.endsWith('/')) {
    return `${relative}index.html`
  }

  return relative
}

function unwrapViteId(url: string) {
  const prefix = '/@id/'

  if (!url.startsWith(prefix)) {
    return url
  }

  return url.slice(prefix.length).replaceAll('__x00__', '\0')
}

async function invalidateInlineModules(server: ViteDevServer, html: string) {
  const graph = server.environments.client.moduleGraph

  for (const match of html.matchAll(/(?:src|href)="([^"]*html-proxy[^"]*)"/g)) {
    const url = match[1]

    if (!url) {
      continue
    }

    const unwrapped = unwrapViteId(url)
    const byId = graph.getModuleById(unwrapped)

    if (byId) {
      graph.invalidateModule(byId)
      continue
    }

    const byUrl = await graph.getModuleByUrl(unwrapped)

    if (byUrl) {
      graph.invalidateModule(byUrl)
    }
  }
}

function stripPreload(html: string, fileName: string) {
  const base = path.posix.basename(fileName)
  const regexp = new RegExp(`<link\\b[^>]*${base}[^>]*>\\s*`, 'g')

  return html.replace(regexp, (tag) => {
    if (!tag.includes('modulepreload')) {
      return tag
    }

    return ''
  })
}

function inlineChunkName(id: string) {
  if (id.includes('inline-css')) {
    return null
  }

  let hash = 0

  for (const char of id) {
    hash = Math.imul(hash, 31) + char.charCodeAt(0)
  }

  return `inline-${(hash >>> 0).toString(36)}`
}

function isInlineJsModule(id: string) {
  return id.includes('html-proxy') && !id.includes('inline-css')
}

function isInlineOnlyChunk(chunk: { moduleIds: Array<string> }) {
  return chunk.moduleIds.length > 0 && chunk.moduleIds.every((id) => isInlineJsModule(id))
}

function htmlDir(htmlFileName: string) {
  const dir = path.posix.dirname(htmlFileName)

  if (dir === '.') {
    return ''
  }

  return dir
}

function rebaseImports(code: string, fromFile: string, toFile: string) {
  const fromDir = path.posix.dirname(fromFile)
  const toDir = htmlDir(toFile)

  return code.replace(/(?<=(?:import|from)\s*)(["'])(\.\.?\/[^"']+)\1/g, (_full, quote: string, spec: string) => {
    const absolute = path.posix.normalize(path.posix.join(fromDir, spec))
    let relative = path.posix.relative(toDir, absolute)

    if (!relative.startsWith('.')) {
      relative = `./${relative}`
    }

    return `${quote}${relative}${quote}`
  })
}

function escapeInlineScript(code: string) {
  return code.replaceAll('</script', '<\\/script')
}

function stripChunkImport(code: string, importedFile: string) {
  const base = path.posix.basename(importedFile)
  return code.replace(new RegExp(`import\\s*["']\\./${base}["']\\s*;?`, 'g'), '')
}

function bundleMentions(fileName: string, bundle: Record<string, { type: string, fileName?: string, source?: string | Uint8Array, code?: string }>) {
  const base = path.posix.basename(fileName)
  const needle = `./${base}`

  for (const item of Object.values(bundle)) {
    if (item.type === 'chunk' && item.fileName !== fileName && item.code?.includes(needle)) {
      return true
    }

    if (item.type === 'asset' && typeof item.source === 'string' && item.source.includes(needle)) {
      return true
    }
  }

  return false
}

function inlineProxyChunks(
  html: string,
  htmlFileName: string,
  originalNames: Array<string>,
  bundle: Record<string, { type: string, fileName: string, code?: string, imports?: Array<string>, facadeModuleId?: string | null }>,
  inlineChunks: Set<string>,
) {
  let result = html
  const consumed = new Set<string>()

  for (const fileName of inlineChunks) {
    const chunk = bundle[fileName]

    if (!chunk || chunk.type !== 'chunk' || !chunk.code) {
      continue
    }

    const base = path.posix.basename(fileName)
    const scriptPattern = new RegExp(`<script type="module"[^>]*src="[^"]*${base}"[^>]*>\\s*</script>`)

    if (!scriptPattern.test(result)) {
      continue
    }

    const inlined = escapeInlineScript(rebaseImports(chunk.code, fileName, htmlFileName))

    result = result.replace(scriptPattern, `<script type="module">${inlined}</script>`)
    result = stripPreload(result, fileName)
    consumed.add(fileName)
  }

  for (const item of Object.values(bundle)) {
    if (item.type !== 'chunk' || !item.facadeModuleId || !item.code || !item.imports) {
      continue
    }

    const facade = forwardSlashes(item.facadeModuleId)

    if (!originalNames.some((name) => forwardSlashes(name) === facade)) {
      continue
    }

    for (const imported of item.imports) {
      if (!inlineChunks.has(imported) || consumed.has(imported)) {
        continue
      }

      const importedChunk = bundle[imported]

      if (!importedChunk?.code) {
        continue
      }

      item.code = stripChunkImport(item.code, imported)

      const inlined = escapeInlineScript(rebaseImports(importedChunk.code, imported, htmlFileName))

      result = result.replace('</head>', `<script type="module">${inlined}</script></head>`)
      result = stripPreload(result, imported)
      consumed.add(imported)
    }
  }

  return result
}

function watchPages(server: ViteDevServer, pagesRoot: string, htmlToTwig: Map<string, string>, onChange: () => void) {
  const directories = new Set<string>([pagesRoot])

  for (const twigPath of htmlToTwig.values()) {
    directories.add(path.dirname(twigPath))
    server.watcher.add(twigPath)
  }

  for (const directory of directories) {
    server.watcher.add(directory)
  }

  server.watcher.on('add', (added) => {
    if (!forwardSlashes(added).endsWith('.twig')) {
      return
    }

    onChange()
    server.watcher.add(added)
  })

  server.watcher.on('unlink', (removed) => {
    if (!forwardSlashes(removed).endsWith('.twig')) {
      return
    }

    onChange()
  })

  server.watcher.on('change', (changed) => {
    if (!forwardSlashes(changed).endsWith('.twig')) {
      return
    }

    server.ws.send({ type: 'full-reload' })
  })
}

export function pagesPlugin(): Plugin {
  let htmlToTwig = new Map<string, string>()
  let destByHtml = new Map<string, string>()
  let devEnvironment = false
  let projectRoot = process.cwd()

  function loadPages(root: string) {
    const bound = bindPages(root, discoverPages(root))

    htmlToTwig = bound.htmlToTwig
    destByHtml = bound.destByHtml

    for (const twigPath of htmlToTwig.values()) {
      if (!fs.existsSync(twigPath)) {
        throw new Error(`page src not found: ${path.relative(root, twigPath)}`)
      }
    }
  }

  function templateNamespaces() {
    return {
      layouts: forwardSlashes(path.resolve(projectRoot, 'src/layouts')),
    }
  }

  function twigContext(dest: string) {
    const depth = Math.max(dest.split('/').length - 1, 0)

    return {
      dev_environment: devEnvironment,
      href_root: depth === 0 ? './' : '../'.repeat(depth),
    }
  }

  function renderPage(twigPath: string, dest: string, onFile: (file: string) => void) {
    return renderTwig(twigPath, onFile, twigContext(dest), templateNamespaces())
  }

  return {
    name: 'twig-pages',
    enforce: 'pre',
    config(userConfig) {
      projectRoot = path.resolve(userConfig.root ?? process.cwd())
      loadPages(projectRoot)

      const base = userConfig.base === undefined || userConfig.base === '/' ? './' : userConfig.base

      return {
        appType: 'mpa',
        base,
        build: {
          rolldownOptions: {
            input: [...htmlToTwig.keys()],
            output: {
              codeSplitting: {
                groups: [
                  {
                    name: inlineChunkName,
                    debugName: 'inline-script',
                    test: /html-proxy/,
                    minSize: 0,
                    minShareCount: 1,
                  },
                ],
              },
            },
          },
        },
      }
    },
    configResolved(config) {
      projectRoot = config.root
      devEnvironment = config.command === 'serve'
      loadPages(projectRoot)
    },
    resolveId(id) {
      const normalized = forwardSlashes(id)

      if (htmlToTwig.has(normalized)) {
        return normalized
      }
    },
    load(id) {
      const twigPath = htmlToTwig.get(forwardSlashes(id))

      if (!twigPath) {
        return
      }

      if (fs.existsSync(id)) {
        this.error(`page dest collides with a file on disk: ${id}`)
      }

      const dest = destByHtml.get(forwardSlashes(id))

      if (!dest) {
        return
      }

      return renderPage(twigPath, dest, (file) => {
        this.addWatchFile(file)
      })
    },
    configureServer(server) {
      watchPages(server, path.resolve(projectRoot, PAGES_DIR), htmlToTwig, () => {
        loadPages(projectRoot)
      })

      return () => {
        server.middlewares.use(async (request, response, next) => {
          const pathname = pathnameFromRequest(request)
          const htmlId = forwardSlashes(path.resolve(server.config.root, pathname))
          const twigPath = htmlToTwig.get(htmlId)

          if (!twigPath) {
            next()
            return
          }

          const html = await server.transformIndexHtml(`/${pathname}`, renderPage(twigPath, pathname, (file) => {
            server.watcher.add(file)
          }))

          await invalidateInlineModules(server, html)

          response.statusCode = 200
          response.setHeader('Content-Type', 'text/html; charset=utf-8')
          response.end(html)
        })
      }
    },
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        for (const item of Object.values(bundle)) {
          if (item.type !== 'asset') {
            continue
          }

          const names = item.originalFileNames.length > 0
            ? item.originalFileNames
            : item.originalFileName
              ? [item.originalFileName]
              : []

          for (const name of names) {
            const dest = destByHtml.get(forwardSlashes(name))

            if (dest) {
              item.fileName = dest
              break
            }
          }
        }

        const inlineChunks = new Set<string>()

        for (const item of Object.values(bundle)) {
          if (item.type === 'chunk' && isInlineOnlyChunk(item)) {
            inlineChunks.add(item.fileName)
          }
        }

        for (const item of Object.values(bundle)) {
          if (item.type !== 'asset' || typeof item.source !== 'string' || !item.fileName.endsWith('.html')) {
            continue
          }

          const names = item.originalFileNames.length > 0
            ? item.originalFileNames
            : item.originalFileName
              ? [item.originalFileName]
              : []

          item.source = inlineProxyChunks(item.source, item.fileName, names, bundle, inlineChunks)
        }

        for (const fileName of inlineChunks) {
          if (!bundleMentions(fileName, bundle)) {
            delete bundle[fileName]
          }
        }
      },
    },
  }
}

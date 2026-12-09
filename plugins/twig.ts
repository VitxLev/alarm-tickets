import fs from 'node:fs'
import path from 'node:path'
import Twig from 'twig'

export function renderTwig(
  twigPath: string,
  onFile: (file: string) => void,
  context: Record<string, unknown>,
  namespaces: Record<string, string> = {},
) {
  const seen = new Set<string>()

  function note(file: fs.PathOrFileDescriptor) {
    if (typeof file !== 'string' || !file.endsWith('.twig')) {
      return
    }

    const resolved = path.resolve(file)

    if (seen.has(resolved)) {
      return
    }

    seen.add(resolved)
    onFile(resolved)
  }

  const readFileSync = fs.readFileSync

  fs.readFileSync = new Proxy(readFileSync, {
    apply(target, thisArg, args: [fs.PathOrFileDescriptor, ...Array<unknown>]) {
      const file = args[0]

      note(file)

      return Reflect.apply(target, thisArg, args)
    },
  })
  Twig.cache(false)

  try {
    note(twigPath)

    const source = readFileSync(twigPath, 'utf8')
    const template = Twig.twig({
      data: source,
      path: twigPath,
      async: false,
      rethrow: true,
      namespaces,
    })
    const html = template.render(context)

    if (typeof html !== 'string') {
      throw new Error(`twig render did not return html for ${twigPath}`)
    }

    return html
  } finally {
    fs.readFileSync = readFileSync
  }
}

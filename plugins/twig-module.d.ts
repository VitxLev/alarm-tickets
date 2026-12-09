declare module 'twig' {
  type TwigTemplate = {
    render: (context: Record<string, unknown>) => string
  }

  type TwigApi = {
    cache: (enabled: boolean) => void
    twig: (options: {
      data: string
      path: string
      async: false
      rethrow: true
      namespaces?: Record<string, string>
    }) => TwigTemplate
  }

  const twig: TwigApi
  export default twig
}

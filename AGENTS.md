# AGENTS.md

Static site rendered with Twig. Setup and commands are in `README.md`. The Bun version is pinned in `mise.toml`; do not install Bun separately.

`docs/design.md` is a product reference for a future ticketing system. It is not a work plan and it does not describe the site that exists now.

## Where things are

| Path | What |
|---|---|
| `src/pages/**/*.twig` | Pages. The folder tree is the HTML tree: `src/pages/lorem/index.twig` → `lorem/index.html` |
| `src/layouts/main.twig` | Shared layout. A page uses it with `{% extends "@layouts/main.twig" %}` |
| `src/styles.css` | Tailwind entry. No hand-written CSS |
| `plugins/` | Vite plugin that finds pages and renders Twig |
| `README.md` | How to install mise and run the project |

## Pages

Utility classes go in the templates, the Tailwind way. `src/styles.css` uses `source(none)`, so Tailwind only sees paths listed in `@source`. Those are `*.html`, `*.js`, `*.ts`, and `*.twig`. A new file type that contains classes has to be added there, or its styles will not be generated.

Links between pages use `{{ href_root }}`, not a root-absolute `/`. Nested pages need a different prefix; the plugin sets it.

Twig here is the [twig.js](https://github.com/twigjs/twig.js) port, not Symfony. `extends`, `block`, and `embed` work. A tag from the Symfony docs that does nothing is missing from this port.

## Process

- Dependencies only through `bun add` and `bun remove`. Do not edit `package.json` by hand.
- Do not add the `typescript` package. Typecheck with `bun check`. Bun and Vite already compile TypeScript.
- Do not hand-edit `bun.lock`.
- After page or style changes, look at the running `bun run dev` or run `bun run build`.

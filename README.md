# alarm-tickets

Простой дижок статики.

Шаблоны лежат в `src/pages`, общий слои/layouts в `src/layouts`, стили собирает Tailwind.

Локально это поднимает Vite.

Версия Bun записана в `mise.toml`. Её ставит mise, отдельно Bun ставить не нужно: иначе в терминале легко оказаться не на той версии.

## Один раз на компьютере

Нужен [mise](https://mise.jdx.dev). Дальше он сам поставит Bun 1.4.5, когда вы откроете этот проект.

### macOS

Если есть Homebrew:

```sh
brew install mise
```

Без Homebrew подойдёт установщик:

```sh
curl https://mise.run | sh
```

### Linux

```sh
curl https://mise.run | sh
```

### Windows

В PowerShell:

```powershell
winget install jdx.mise
```

Если winget нет, тот же установщик:

```powershell
irm https://mise.jdx.dev/install.ps1 | iex
```

## Включить mise в терминале

Пока эта строка не попадает в конфиг оболочки, команда `bun` после установки не находится. Добавьте её один раз и откройте терминал заново.

zsh, в том числе на macOS и в Git Bash на Windows:

```sh
echo 'eval "$(mise activate zsh)"' >> ~/.zshrc
```

bash:

```sh
echo 'eval "$(mise activate bash)"' >> ~/.bashrc
```

PowerShell:

```powershell
echo "mise activate pwsh | Out-String | Invoke-Expression" >> $PROFILE
```

Если файла профиля ещё нет, PowerShell сначала попросит его создать. После правки закройте окно терминала и откройте новое.

## В этом проекте

Из корня репозитория:

```sh
mise trust
mise install
bun install
bun run dev
```

`mise trust` нужен один раз: mise не читает `mise.toml` из чужой папки, пока вы сами это не разрешите. `mise install` ставит Bun той версии, которая указана в файле. `bun install` ставит зависимости из lock-файла.

Сервер разработки печатает адрес в терминале. Обычно это http://localhost:5173/. Остановка: Ctrl+C.

Собрать готовые файлы в `dist`:

```sh
bun run build
```

Эту папку можно открыть как обычный статический сайт. В git она не коммитится.

## Где что лежит

Страница — это файл `src/pages/**/*.twig`. Папки повторяются на выходе: `src/pages/lorem/index.twig` становится `lorem/index.html`. Общая оболочка страниц — `src/layouts/main.twig`, страницы подключают её через `extends`.

## Документация

- [mise](https://mise.jdx.dev) ставит тулинг нужной версии.
- [Bun](https://bun.com/docs) запускает команды и ставит зависимости.
- [Vite](https://vite.dev/guide/) поднимает сервер разработки и собирает `dist`.
- [Tailwind](https://tailwindcss.com/docs) — классы в шаблонах. Подключение к Vite описано в [их инструкции для Vite](https://tailwindcss.com/docs/installation/using-vite).
- [Twig](https://twig.symfony.com/doc/) — синтаксис шаблонов: `extends`, `block`, `embed`. В проекте стоит не Symfony, а порт [twig.js](https://github.com/twigjs/twig.js). Часть тегов, фильтров и расширений из документации Symfony здесь отсутствует. Если конструкция из той документации молча не срабатывает, её в этом порте нет.


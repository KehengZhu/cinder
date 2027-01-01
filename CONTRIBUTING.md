# Contributing

Bug reports and pull requests are welcome, in English or Chinese. For a larger change, please open an issue first.

## Setup

You need Node.js 22 or later.

```sh
npm ci
npm run dev
```

Open <http://localhost:5173/?mock> for a demo library that needs no server. Use the arrow keys, Enter and Escape as the remote. Without `?mock`, you can sign in to a real server. Add `&video=<address>` to give the demo library something to play.

| Command | What it does |
|---|---|
| `npm run check` | Checks the types |
| `npm run package` | Builds the release package in `out/` |
| `npm run deploy` | Builds with IMDb's ratings included and installs it on your own TV over SSH |
| `npm run server -- <address> <user>` | Signs Cinder on the TV in to a server |
| `npm run tmdb` | Gives Cinder on the TV the TMDB API key in `~/.config/cinder/tmdb-key` |
| `npm run opensubtitles` | The same for the OpenSubtitles API key in `~/.config/cinder/opensubtitles-key` |

`deploy`, `server`, `tmdb` and `opensubtitles` need a rooted TV that `ssh lgtv` reaches. Use `-- --host=<name>` for another SSH host, and `npm run deploy -- --launch` to open Cinder afterward.

IMDb's data is for personal use only. Never publish a package built with `npm run deploy`.

## Where things are

| Folder | Contents |
|---|---|
| `src/api` | Emby, the lists behind the recommendations, TMDB, OpenSubtitles, and the demo library |
| `src/nav` | Focus and remote control keys |
| `src/platform` | What only the TV can do |
| `src/player` | Playback, subtitles and speeds |
| `src/screens`, `src/ui` | Pages and shared components |
| `src/state` | Settings, session, caches, recommendations and text in both languages |
| `webos` | App metadata, icons, and the script that updates ratings on the TV |
| `site` | The project page. `scripts/site.mjs` adds the Homebrew Channel repository. |

## Guidelines

- Try the change with the arrow keys alone, and on a TV if you can. Say in the pull request which you did.
- Smooth movement matters most. Avoid layout work while focus moves, and large see-through layers.
- `src/styles/global.css` reaches every page, the player too. Name the page in a rule that is meant for one, such as `.settings .lines`.
- Put off what can wait with `whenCalm()` from `src/ui/calm.ts`. It runs once nothing moves.
- Movement first, then the page, then its pictures. A page that is not painted yet slides in as gray shapes (`src/ui/Pane.tsx`), and posters wait in `reveal()` until the slide ends.
- Do not fade colors on what gets focus. That paints again in every frame, while `transform` and `opacity` do not.
- A page that is built but does not show carries `data-off`. It is see-through rather than hidden, so that the TV keeps what it painted. `src/ui/Pane.tsx` says which pages may do so.
- Add text to both languages in `src/state/i18n.ts`.
- Use American English in code, comments and documentation.

## Releasing

1. Set the version with `npm version <version> --no-git-tag-version`.
2. Add a section for it to `CHANGELOG.md`. It becomes the release notes.
3. Commit, then push a matching tag, such as `v0.3.0`.

The Release workflow builds the package, publishes the release, and updates the Homebrew Channel repository.

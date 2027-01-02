<p align="center"><img src="webos/icon-130.png" width="110" alt=""></p>
<h1 align="center">Cinder</h1>
<p align="center">A fast, cinematic Emby client for LG webOS TVs.</p>
<p align="center">
  <a href="https://github.com/KehengZhu/cinder/releases/latest"><img src="https://img.shields.io/github/v/release/KehengZhu/cinder?color=f4622e" alt="Latest release"></a>
  <a href="https://github.com/KehengZhu/cinder/actions/workflows/ci.yml"><img src="https://github.com/KehengZhu/cinder/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/KehengZhu/cinder" alt="MIT license"></a>
</p>
<p align="center"><b>English</b> · <a href="README.zh-CN.md">简体中文</a></p>

![The Movies page: the focused trending title fills the screen above a row of posters](docs/images/trending.jpg)

## Highlights

- **Made for the remote.** Every screen works with the arrow keys, OK and Back, and pages stay built, so switching between them is instant.
- **Something for tonight.** Home continues what you were watching and picks what to watch next: For You Tonight with the reason for each title, Top 10 Today, what is new and good in your library, and titles by mood.
- **Every library on its own.** Each one opens with what is popular, best rated and new in it, and you move from one library to the next without going back.
- **More to browse.** Movies and TV Shows open with rows of recommendations: Trending Now, Because You Watched, popular titles by genre, new releases and the best rated. Every title is in your library. Move onto one to see its artwork, story, rating, quality and cast.
- **Original quality.** Cinder plays the original file through the TV's own video pipeline and never asks the server to transcode.
- **One entry per title.** Copies of a movie or show in several qualities appear once, with a version menu.
- **Chinese and English subtitles together.** When a file has both, Cinder can show one above the other. With a key, it can [find what is missing online](#opensubtitles-key-optional).
- **Playback speed from 0.75× to 2×**, with sound. Cinder picks speeds that fit the screen's refresh rate to avoid stutter.
- **The rest you expect.** Continue Watching, Up Next, next-episode autoplay, Skip Intro, favorites, search, and audio and subtitle menus. The interface is in English and Simplified Chinese.

| | |
|---|---|
| ![Home](docs/images/home.jpg) | ![Details](docs/images/detail.jpg) |

<sub>The screenshots show the built-in demo library. Its titles and artwork are made up.</sub>

## Requirements

- An LG TV with **webOS 25**. Cinder is developed and tested on a rooted 65QNED85T. Older versions of webOS have an older browser engine and are not supported.
- An **Emby** server the TV can reach.
- The TV must accept apps from outside the LG store, through either the [Homebrew Channel](https://www.webosbrew.org/) or LG's free [Developer Mode](https://webostv.developer.lge.com/develop/getting-started/developer-mode-app). Root is optional. [See what it adds.](#what-root-adds)

## Install

### Homebrew Channel (recommended)

Everything happens on the TV, and updates show up there too.

1. Open **Homebrew Channel** and go to **Settings** → **Add repository**.
2. Enter this address:

   ```
   https://kehengzhu.github.io/cinder/repo.json
   ```
3. Go back to the app list, open **Cinder** and select **Install**.

### Developer Mode, with a computer

No root and no command line needed.

1. Install the **Developer Mode** app from the LG store, sign in with a free LG developer account, and turn on **Dev Mode Status** and **Key Server**.
2. Install [webOS Dev Manager](https://github.com/webosbrew/dev-manager-desktop/releases/latest) on your computer (Windows, macOS or Linux) and add your TV.
3. Download the `.ipk` file from the [latest release](https://github.com/KehengZhu/cinder/releases/latest).
4. In Dev Manager, open **Apps**, select **Install**, and pick the file.

LG ends a Developer Mode session after a while and then removes the apps installed through it. Dev Manager can renew the session.

<details>
<summary><b>Command line</b></summary>

With [Node.js](https://nodejs.org/) and a TV already set up for `ares-cli`:

```sh
npx -p @webos-tools/cli ares-install --device <name> app.cinder.tv_<version>_all.ipk
```
</details>

### Sign in

Open Cinder and enter your server's address, your username and your password. An address like `192.168.1.20` is enough: Cinder tries the usual Emby ports.

To use more than one server, or more than one user, choose **Settings** → **Add Server**. OK on a saved server switches to it without the password, and holding OK removes it.

### TMDB key (optional)

With a free API key from [TMDB](https://www.themoviedb.org/settings/api), Cinder also shows what is popular in Chinese, Top 10 Today follows TMDB's daily ranking, and the picks made from what you watched use TMDB's recommendations instead of your server's similar titles. It also replaces backgrounds that are too small for the screen with larger ones. Enter the key in **Settings** → **TMDB API Key**. Without one, whatever needs TMDB stays hidden.

### OpenSubtitles key (optional)

With an API key from [OpenSubtitles](https://www.opensubtitles.com/consumers), entered in **Settings** → **OpenSubtitles API Key**, the player's **Subtitles** menu gets **Find Subtitles Online**. It looks for Chinese and English subtitles, shows the best of each and keeps what you choose on the TV. A free key alone allows 5 downloads a day, and more with your free account: put the key in `~/.config/cinder/opensubtitles-key` on your computer and run `npm run opensubtitles`, which asks for your user name and password and sends all three to the TV. A subtitle that is on the TV already does not count again.

### Update

In the Homebrew Channel, open Cinder and select **Update**. Otherwise, install the new `.ipk` over the old one. You stay signed in either way.

## What root adds

Cinder works without root. On a rooted TV with the Homebrew Channel's root service, it also does this:

| Feature | What it does |
|---|---|
| IMDb ratings | Downloads IMDb's public ratings to the TV and refreshes them weekly. Without it, Cinder shows your server's ratings. |
| HDR Brightness Boost | Lifts dark HDR video while it plays, then restores your picture settings. Off by default. |
| Steadier fast playback | Turns off TruMotion for Cinder while a video plays at a speed that fits the screen, then turns it back on. |

## Privacy

Cinder has no analytics, no ads and no account of its own. It talks to:

- **your Emby server**, for everything about your library. The sign-in token is stored on the TV; your password is not.
- **Cinemeta**, once a day, for the public lists behind the recommendations. The matching happens on your own server, and nothing about you or your library is sent to Cinemeta.
- **TMDB**, only if you enter a key. Cinder sends the key and the TMDB numbers of movies and shows: for Because You Watched, one you watched recently or have in your favorites; for larger backgrounds, those you look at whose background is too small. When your server passes on TMDB's pictures, Cinder gets them from TMDB itself.
- **OpenSubtitles**, only if you enter a key, and only when you look for subtitles or play something you chose them for. Cinder sends the key, the IMDb or TMDB number of the movie or show, and the season and episode. If you gave it your account there, it signs in with it. That password is stored on the TV, since a sign-in lasts only a day, so use one you use nowhere else.
- **IMDb**, once a week on rooted TVs, to download its ratings file.

## Troubleshooting

| Problem | Try this |
|---|---|
| “Can’t reach that server” | Enter the full address with its port, such as `http://192.168.1.20:8096`. Check that the TV is on the same network. |
| “This TV can’t play this file” | The TV does not support the file's format, and Cinder never transcodes. Pick another version if there is one. |
| A row of recommendations is missing | Your library has too few of its titles, or the TV could not reach the lists. Cinder tries again every hour. |
| Cinder disappeared from the TV | The Developer Mode session ended. Renew it and install Cinder again. |

Something else? [Open an issue.](https://github.com/KehengZhu/cinder/issues)

## Development

```sh
npm ci
npm run dev        # then open http://localhost:5173/?mock for the demo library
npm run package    # builds out/app.cinder.tv_<version>_all.ipk
```

[CONTRIBUTING.md](CONTRIBUTING.md) covers the code, installing on a TV, and releases. Changes are listed in the [changelog](CHANGELOG.md).

## License

[MIT](LICENSE). The package includes the [Inter](https://rsms.me/inter/) typeface (SIL Open Font License) and [Solid](https://www.solidjs.com/) (MIT).

This product uses the TMDB API but is not endorsed or certified by TMDB.

Cinder is an independent project. It is not affiliated with Emby, LG, IMDb, TMDB or OpenSubtitles.

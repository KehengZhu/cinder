# Changelog

Versions follow [Semantic Versioning](https://semver.org/).

## Unreleased

### Added

- Remove from Continue Watching: hold OK on a card in that row, or use the new button on the title's page, which also puts it back. Your place in it is kept, and it returns once you play it again. For a show, the next episode does not take its place.
- Several servers: **Settings** lists every server you signed in to, and OK switches to one without asking for the password again. **Add Server** signs in to another, or to the same one as someone else. Hold OK on a server to remove it. This takes the place of Sign Out.
- Episodes with several files: the version button on a show's page lists those of the episode it plays next, and holding OK on any episode lists those of that one and plays the one you choose. A choice stays with its episode.
- Subtitles that are pictures (PGS), as discs have them, show in MKV files. The TV accepts them but draws nothing, so Cinder reads them from the file and draws them itself. That needs an index of them in the file, which some files lack.
- A sharp file without Chinese subtitles can take them from another version of the same title, if that is an MKV file of the same length. The version menu and the subtitle menu say so.
- Recommendations and the rows of a library work on servers that ignore the ids they are asked for, when the numbers of their titles are made from those of TMDB.
- Your OpenSubtitles account, for more downloads in a day than the key alone allows: `npm run opensubtitles` asks for it and sends it to the TV.
- Dolby Vision files of profile 5 play where the TV shows Dolby Vision. Cinder asks the TV, and counts such a file as one that can't be opened only if it doesn't.

### Changed

- OK on an episode opens a page of its own, with its name, description, files and Play, instead of playing it at once. OK on another episode there goes on to that one, and Back leaves the show from any of them. Mark as Watched on that page is for the episode alone, no longer for the whole show.
- The version button says so when the TV can't open the file.
- The version button shows for titles with a single file too, with its resolution, range and bitrate. OK on it tells the codec, size and subtitles.
- The sharpest version plays first, not the one with the highest resolution. Cinder now weighs the picture's bitrate, codec and frame rate against its size, so a 4K file with too few bits comes after a good 1080p one. Prefer SDR Versions, and then subtitles, decide between versions that are about as sharp. A version you chose yourself stays chosen.
- Cinder no longer reads through a library, which some servers forbid. The rows of a library come from the public lists: the server is only asked which of those titles the library has, once a day and only when you open it. Resting on a library, or on the tabs of its orders, asks for nothing. Just Added looks at the latest 50 movies and shows once a day, and the pictures of the libraries change once a week.
- With more than four files, the version menu first shows those that differ in what they are good for: Best for You, Sharpest and Less Data. All Versions lists the rest, and says which ones the TV cannot open or may have to stop for.
- A file that needs more than the line to the server carries is no longer the first choice. Cinder starts from 45 Mbps and learns from what you play: a film that plays on without a stop raises it, one that stops again and again lowers it.
- The subtitle menu lists Chinese first, then English, then the other languages. A track you chose for the file yourself comes before them all.
- Subtitles are the same size and in the same place whether Cinder or the TV draws them: smaller than the TV had them, a little larger than Cinder did.
- A file you can follow comes before a sharper one you cannot: with subtitles in your language that show, burned into the picture as its name says, or spoken in it. The version menu marks subtitles that may not show, the player says so, and text comes before pictures in the subtitle menu.
- Between files that look the same, the one whose Chinese and English subtitles say what they are plays first. A file with several unnamed Chinese tracks comes after them, since its languages are often labeled wrong. A file the TV refused comes last for a month.
- The version menu lists the best first and shows the video bitrate of each file, as does the version button. A bitrate that cannot be right, because the server has the length of the file wrong, is worked out again or left out. Files that are otherwise alike show their names.

### Fixed

- Back no longer leaves the film when the controls went away by themselves just as it was pressed. It is taken as meant for them, and pressing it again leaves.
- Some servers list several files of a title but always send the first, whichever is chosen. Cinder finds that out the first time it matters and lists only the file that can be had, so a choice no longer leads to another file without a word. It looks again after a week.
- Pictures no longer take many seconds on servers that pass on TMDB's under the names they have there. With a TMDB key they come straight from TMDB, or from the server when that fails. A larger background that does not come soon gives way to the server's own.
- When the title you come back from has left the page, focus goes to the one next to it instead of the tabs at the top.
- Home, the recommendations and the rows of a library no longer stay empty on servers that act like Emby but look up titles by id in another place.
- A file the TV cannot open no longer comes first: disc images, and Dolby Vision files of profile 5, which some servers call SDR. When the TV refuses a file all the same, Cinder plays another version of the title.
- A film starts although the server needs a second try to get its file from where it is kept. Before, the player said that the TV cannot play it, and the file came last for a month.
- Subtitles inside a file show on servers that give out no text for them: the TV then draws them itself, in one language at a time.
- A subtitle track you choose is remembered for that very file, so one whose languages are labeled wrong needs to be put right only once. Tracks with the same name are numbered.
- Chinese subtitles show when a file has only another kind of Chinese than the one chosen last. A track chosen in a file with doubtful labels no longer changes the language looked for in others.
- Subtitles kept on the TV are no longer mixed up between servers that use the same numbers for different files.

## 0.8.0 - 2027-01-01

### Added

- Find Subtitles Online, in the player's subtitle menu once you enter an OpenSubtitles API key in Settings: Chinese and English only, the best of each first, and more on request. Subtitles that were machine-translated, are for another episode or come in parts are left out, and one that ends long before the film gives way to the next. Chinese and English from different places are shown together. What you choose is used again the next time you play the file.

### Changed

- Smoother tabs. A page that is not ready slides in as gray shapes. Its titles and text follow once nothing moves, and the picture behind it comes last. Before, all of that happened during the slide.
- Genres in By Genre switch at once: the rows beside the open one are ready before you get there.
- The next library in the direction you are going is made ready sooner.
- Holding Left or Right in the player moves the bar in every frame and speeds up smoothly the longer you hold, up to a speed that suits the length of the film. Before, it moved in steps, a few times a second. A tap is still 10 seconds.
- The player's controls are drawn before you first ask for them, so the first press of Up no longer stutters. Its buttons and menus have less to draw as well.
- Subtitles in the player have a slightly lighter shadow, which the TV draws faster.

## 0.7.0 - 2026-12-31

### Added

- Below a title's artwork stands its name in plain type, since the artwork is often in another language or hard to read. A title without artwork shows its name large, as before.
- A description that is cut off ends in More. Up from Play goes to it, and OK opens all of it in a card beside it.
- With a TMDB key, a title whose background on the server is less than 1920 pixels wide, or missing, gets a larger one from TMDB. Nothing on the server changes.

### Changed

- Backgrounds are sharper: they are painted at 1920 by 1080 instead of 1280 by 720.

## 0.6.0 - 2026-12-31

### Added

- Down on the seek bar puts the player's controls away, as Back does. From the buttons, Down goes to the seek bar first.

### Fixed

- The time a film ends moves on while it is paused.

## 0.5.2 - 2026-12-31

### Fixed

- The player's controls: the title and episode are on two lines again, the buttons are back on the right, and no dark band lies behind them. This was broken since 0.4.0.
- The name of a button is centered above it.
- Long subtitles no longer run into the card for the next episode, and subtitles no longer run into the time shown while seeking.
- "Loading subtitles" no longer lies on the seek bar.
- The seek bar no longer jumps back for a moment when a seek ends.
- With subtitles in two languages, the Chinese line stays in place when the English one comes or goes.

## 0.5.1 - 2026-12-31

### Changed

- Smoother movement on the TV. Going from one tab or library to the next no longer stops halfway: the pages used last keep what was painted of them, and pages nobody has opened yet are painted ahead.
- Moving along or between rows repaints only the card that changes, not the whole row.
- Whatever can wait, such as building the next row, fetching ahead or changing the picture behind a page, waits until nothing moves.
- A library or title opens sooner after OK. A title's episodes, cast and similar titles are built once its first screen is in.
- Posters show as soon as they are ready instead of fading in, and are always asked for as JPEG, which the TV reads faster.
- Graphics memory held by the pages is given back while a video plays.

### Fixed

- A title with a rarely used letter no longer makes the TV lay out the whole page again.

## 0.5.0 - 2026-12-31

### Added

- Each library opens with rows of its own titles: Popular Now, Must-See, new releases and By Genre. A row with too few titles is left out. All its titles follow, the popular ones first.
- The names of all libraries stay at the top of the page. Rest on one to open it, without going back first. A button beside them leads back to Libraries.
- Settings ends with About Cinder: the version, and a QR code that leads to this repository.

### Changed

- Switching between pages, libraries, sort orders and seasons no longer waits for the server. Lists are kept on the TV, also after the app is closed, and are read again only when the library has changed, something was watched, or a day has passed. What is next to the focus is fetched ahead.
- Libraries with nothing to play, such as a page of notices, are hidden.
- What is kept has a limit: 60 lists in memory and 150 on the TV, none older than a month. Signing out clears it.
- Shorter Chinese wording for popular titles.

### Fixed

- Moving along the episodes of a season no longer loses the focus.

## 0.4.1 - 2026-12-31

### Changed

- Just Added leaves out obscure titles. A title needs thousands of ratings on IMDb or a place on one of the popular lists.

### Fixed

- Opening a library shows its own titles. Since 0.3.0 it opened with recommendations from all libraries, so Apple TV, for example, looked like TV Shows.

## 0.4.0 - 2026-12-31

### Added

- Home picks something to watch. Below Continue Watching come For You Tonight, which says what each title was picked for, Top 10 Today, Just Added with only the new and well-rated titles from all libraries, By Mood, and Saved for Later with your unwatched favorites. Films and shows are mixed.

### Changed

- Continue Watching includes the next episode of the shows you follow and lists each title once, last watched first. It replaces Up Next.
- The rows of recently added titles, one for each library, are gone from Home. Each library still opens with its latest titles.
- Libraries show their own name over artwork from one of their titles. The server's covers often have a name in another language drawn into them.
- Genres are in the language of the interface, whatever language the server has them in.

### Fixed

- Going back to Home from another tab also moves the focus to Home.
- Age ratings such as "US:PG-13 / US:Rated PG-13" are shortened to "PG-13".

## 0.3.0 - 2026-12-31

### Added

- Rows of recommendations on Movies and TV Shows, all from your library: Because You Watched, popular titles by genre, new releases, and the best rated. All Movies and All TV Shows moved below them.
- An optional TMDB API key in Settings. It adds titles in Chinese and improves Because You Watched. Without a key, whatever needs TMDB stays hidden.

### Changed

- Sort orders, genres and seasons open as soon as focus rests on them, without OK.
- Titles added to your library can show up in the recommendations within hours, not the next day.

### Removed

- Chinese Wikipedia as a source for Trending Now. Wikidata turns requests from TVs away. With a TMDB key, new titles in Chinese take its place.

## 0.2.0 - 2026-12-31

The first public release.

### Added

- Trending Now fills the top of Movies and TV Shows. The focused title shows its artwork, story, rating, year, length or number of episodes, quality, director and cast.
- A repository for the Homebrew Channel, so Cinder can be installed and updated on the TV.

### Changed

- The package no longer includes IMDb's ratings. Rooted TVs download them about a minute after the first start.
- Long Chinese titles are set smaller, so they fit on fewer lines.

### Fixed

- Descriptions that start with spaces no longer look indented.

# Changelog

Versions follow [Semantic Versioning](https://semver.org/).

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

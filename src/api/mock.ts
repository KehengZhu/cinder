// A made-up library for working on the interface without a server: open the dev server with ?mock, or with ?mock=many for one with many libraries.
import { type ChartKind, type ChartSource, GENRES, type Lists } from './charts'
import { HttpError } from './emby'
import type { Item, MediaServer, MediaSource } from './types'

const T = 600_000_000
const names = ['The Long Meridian', 'Salt and Static', 'Northbound', 'A Quiet Engine', 'Harbor Lights', 'Paper Suns', 'The Cartographer', 'Winterline', 'Low Orbit', 'Ninth Street', 'Glass Country', 'The Understudy', 'Ember Season', 'Far Shore', '长夜列车', 'Blue Hour', 'Second Winter', 'Foxglove', 'The Signal House', 'Driftwood']
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)
const plots = [
  'Six months from Mars, a navigator learns the ship has been following a course nobody plotted.',
  'The broadcast tower on the salt flats went silent thirty years ago. Its new keeper still picks up a nightly show, whose host reads tomorrow’s weather without a single mistake, until the forecast mentions him by name.',
  'When a retired surveyor finds an unfinished map in her late brother’s workshop, she follows its last line north, through towns that no longer appear on any chart.',
  'A mechanic is hired to silence the last steam engine in the valley, and starts to hear what it has been covering up.',
  'The lighthouse is about to be automated. A daughter comes back to talk her father off the island, and finds another version of the night her mother vanished in his logbook.',
  'After the sun goes out, a paper cutter hangs a new one over the hill each morning. Her hands have begun to shake, so she passes the scissors to a granddaughter who has never seen daylight.',
  'A mapmaker is paid to leave one valley off every map. Then someone writes to ask for directions.',
  'Two rival plow drivers share the only cabin on the pass for the longest storm in a century.',
  'Ninety days before the station is brought down, its last two engineers start counting sunrises. At the thousandth, someone knocks on the empty docking bay.',
  'A night bus driver notices that one passenger has boarded at the same stop for eleven years and never got off.',
  'In a city where every wall is transparent, privacy is the only contraband. A smuggler of bricks gets a new order: one room, for the mayor, that nobody can see into.',
  'She has understudied the same role for twenty years. On opening night the lead is missing, and the audience is too.',
  'A fire lookout and a radio operator who have never met agree on one lie to save a town.',
  'A ferry pilot crosses the strait every day toward a shore that is a little farther each time.',
  '暴雪封山，末班列车停在两站之间。乘务员清点人数时，发现车上多出一位没有车票的旅客，而他说出了每个人此行的目的地。',
  'Between sunset and dark, for exactly one hour, a village can hear the people it has lost.',
  'By their second winter in the woods, a father and son have learned to split logs, read tracks, and not talk about the first one. Then the snow stops, and there is a third set of footprints.',
  'A gardener inherits a greenhouse where nothing has ever been planted, and everything is in bloom.',
  'Every ship on the coast answers to one signal house. Tonight it is giving orders of its own.',
  'A beachcomber finds the same bottle every spring, each time with a longer letter.',
]
const art = import.meta.glob<string>('./mock-art/*.jpg', { eager: true, query: '?url', import: 'default' })
const make = (n: number, Type: string): Item => ({
  Id: `${Type}-${n}`, Name: names[n % names.length], Type, Overview: plots[n % names.length], ProductionYear: 2012 + (n % 14), OfficialRating: n % 5 === 4 ? 'PG' : ['PG-13', 'TV-MA', 'R'][n % 3], CommunityRating: 6.43 + (n % 28) / 10,
  ProviderIds: { Tmdb: String(n + 1) }, PremiereDate: new Date(Date.now() - n * 9 * 86_400_000).toISOString(),
  RunTimeTicks: Type === 'Series' ? undefined : (92 + n * 3) * T, Genres: [['Drama', 'Mystery'], ['Science Fiction', 'Thriller'], ['Adventure', '剧情'], ['Comedy', 'Romance'], ['Animation', 'Family']][n % 5], ImageTags: { Primary: 'x' }, BackdropImageTags: ['x'], UserData: {},
  People: ['Mara Ellison', 'Tomas Reyes', 'Ines Okafor', 'Jun Takeda', 'Oskar Lind', 'Priya Anand', 'Cole Barrett', 'Lena Fuchs'].map((Name, i) => ({ Id: `p${i}`, Name, Type: i === 7 ? 'Director' : 'Actor', Role: ['Edith', 'Marlow', 'Captain Voss', 'The Clerk', 'Anders', 'Dr. Rao', 'Wes', 'Director'][i] })),
})
const movies = Array.from({ length: 140 }, (_, i) => make(i, 'Movie'))
const shows = Array.from({ length: 60 }, (_, i) => make(i + 7, 'Series'))
const episode = (s: Item, season: number, e: number): Item => ({ ...make(hash(s.Id) % 50 + e, 'Episode'), Id: `${s.Id}-s${season}e${e}`, Name: ['Pilot Light', 'The Ferryman', 'Old Weather', 'Two Keys', 'Undertow', 'Halfway House', 'The Ledger', 'Landfall'][e - 1], SeriesId: s.Id, SeriesName: s.Name, SeasonId: `${s.Id}-s${season}`, SeriesPrimaryImageTag: 'x', IndexNumber: e, ParentIndexNumber: season, RunTimeTicks: (44 + e) * T, UserData: { Played: season === 1 && e < 3 } })
const sources = (i: Item): MediaSource[] => ['4K HDR', '1080p'].map((Name, k) => ({ Id: `${i.Id}-${k}`, Name, Container: 'mkv', RunTimeTicks: i.RunTimeTicks, Bitrate: k ? 8e6 : 24e6, Size: ((k ? 1e6 : 3e6) * (i.RunTimeTicks ?? 0)) / 1e7, MediaStreams: [{ Index: 0, Type: 'Video', Codec: 'hevc', Width: k ? 1920 : 3840, Height: k ? 1080 : 2160, VideoRange: k ? 'SDR' : 'HDR' }, { Index: 1, Type: 'Audio', Codec: 'eac3', Language: 'eng', DisplayTitle: 'English Dolby Digital+ 5.1' }, { Index: 2, Type: 'Audio', Codec: 'aac', Language: 'chi', Title: '国语', DisplayTitle: 'Chinese AAC stereo' }, { Index: 3, Type: 'Subtitle', Codec: 'srt', Language: 'eng', DisplayTitle: 'English', IsTextSubtitleStream: true }, { Index: 4, Type: 'Subtitle', Codec: 'srt', Language: 'chi', Title: '简体', DisplayTitle: 'Chinese Simplified', IsTextSubtitleStream: true }] }))
const resume = [movies[2], episode(shows[1], 1, 4), movies[5], episode(shows[5], 2, 1), movies[10]].map((x, i) => ({ ...x, UserData: { PlaybackPositionTicks: (x.RunTimeTicks ?? 0) * (0.2 + i * 0.15), LastPlayedDate: new Date(Date.now() - i * 36 * 3_600_000).toISOString() } }))
const hidden = new Set<string>()
const favorites = new Set([shows[3], movies[5], movies[14], shows[9]].map((x) => x.Id))
const many = ['国际电影', '华语电影', '欧美剧', '大陆剧', '港台剧', '亚洲剧', '日剧', '纪录片', '动漫', '综艺', '真人秀', '少儿', 'Netflix'].map((Name, n): Item => ({ Id: `lib-${n}`, Name, Type: 'CollectionFolder', CollectionType: n < 2 ? 'movies' : n === 7 || n === 8 ? undefined : 'tvshows', ImageTags: { Primary: 'x' } }))
const later = <V,>(v: V) => new Promise<V>((r) => setTimeout(() => r(v), 60))
const find = (id: string): Item => {
  const m = id.match(/^(Series-\d+)-s(\d)e(\d)$/)
  const it = m ? episode(shows.find((s) => s.Id === m[1])!, +m[2], +m[3]) : [...movies, ...shows].find((x) => x.Id === id)!
  return { ...it, UserData: { ...(resume.find((r) => r.Id === id)?.UserData ?? it.UserData), IsFavorite: favorites.has(id) }, MediaSources: it.Type === 'Series' ? undefined : sources(it) }
}

/** What a library holds. Of many, each has other titles, and one has only a few. */
const shelf = (l: { parentId?: string; types: string }) => {
  const n = Number(l.parentId?.match(/^lib-(\d+)$/)?.[1] ?? NaN), all = l.types === 'Movie' ? movies : l.types === 'Series' ? shows : [...movies.slice(0, 40), ...shows]
  return Number.isNaN(n) ? all : n === 9 ? all.slice(0, 4) : all.filter((_, i) => i % 3 !== n % 3)
}

export const mockServer: MediaServer = {
  views: () => later(new URLSearchParams(location.search).get('mock') === 'many' ? many : [{ Id: 'm', Name: 'Movies', Type: 'CollectionFolder', CollectionType: 'movies' }, { Id: 't', Name: 'TV Shows', Type: 'CollectionFolder', CollectionType: 'tvshows' }]),
  resume: () => later(resume.filter((x) => !hidden.has(x.Id))), nextUp: (id) => later(id ? [episode(shows.find((s) => s.Id === id)!, 1, 3)] : [1, 3, 9, 14].map((n, i) => ({ ...episode(shows[n], 1, 3), UserData: { LastPlayedDate: new Date(Date.now() - (i + 1) * 40 * 3_600_000).toISOString() } }))),
  added: (type) => later((type === 'Movie' ? movies : shows).slice(0, 40).map((x, n) => ({ ...x, DateCreated: new Date(Date.now() - n * 7_200_000).toISOString() }))),
  library: (l) => {
    const all = l.favorites ? [...shows, ...movies].filter((x) => favorites.has(x.Id)) : shelf(l)
    const by = l.sortBy.split(',')[0], key = (x: Item) => (by === 'SortName' ? x.Name : by === 'PremiereDate' ? x.ProductionYear! : by === 'CommunityRating' ? x.CommunityRating! : 0)
    const sorted = [...all].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0) * (l.sortOrder === 'Descending' ? -1 : 1))
    return later({ Items: sorted.slice(l.start, l.start + l.limit), TotalRecordCount: all.length })
  },
  byIds: (ids) => later(ids.flatMap((id) => [...movies, ...shows].find((x) => x.Id === id) ?? [])),
  search: (s) => later([...movies.slice(0, 20), ...shows.slice(0, 20)].filter((x) => x.Name.toLowerCase().includes(s.toLowerCase()))),
  item: (id) => later(find(id)), seasons: (id) => later([1, 2].map((n) => ({ Id: `${id}-s${n}`, Name: `Season ${n}`, Type: 'Season', IndexNumber: n }))),
  episodes: (id, s) => later([1, 2, 3, 4, 5, 6, 7, 8].map((e) => episode(shows.find((x) => x.Id === id)!, s?.endsWith('2') ? 2 : 1, e))),
  versions: async (i) => i.Type === 'Series' ? [{ key: i.Id, item: i, source: sources(movies[0])[1], episodes: 16 }] : sources(i).map((source) => ({ key: `${i.Id}:${source.Id}`, item: i, source })),
  similar: (id) => later((id.startsWith('Movie') ? movies : shows).slice(20, 34)), played: (type) => later((type === 'Movie' ? movies : shows).slice(8, 9)),
  find: (type, wanted) => later((type === 'Movie' ? movies : shows).filter((x) => wanted.some((w) => w.tmdb === x.ProviderIds!.Tmdb))),
  details: (type, ids) => later((type === 'Movie' ? movies.map((m) => ({ ...m, MediaSources: sources(m) })) : shows.map((s) => ({ ...s, RecursiveItemCount: 16 }))).filter((x) => ids.includes(x.Id))),
  setFavorite: async (id, on) => { if (on) favorites.add(id); else favorites.delete(id) }, setPlayed: async () => {}, setHidden: async (id, on) => { if (on) hidden.add(id); else hidden.delete(id) }, playback: (id) => later({ sources: sources(find(id)), playSessionId: 'x' }),
  streamUrl: () => new URLSearchParams(location.search).get('video') ?? '', subtitleUrl: (_i, _s, n) => 'data:text/vtt,' + encodeURIComponent(`WEBVTT\n\n00:00:01.000 --> 00:00:09.000\n${n === 4 ? '她说那张地图从来没有画完。' : 'She said the map\nwas never finished.'}\n\n00:00:10.000 --> 00:10:00.000\n${n === 4 ? '我们得一直往北走。' : 'We have to keep going north.'}`), report: async () => {},
  saveSubtitle: async (_i, _s, id) => { if (new URLSearchParams(location.search).has('nosubs')) throw new HttpError(403, 'subtitles'); return later(id.startsWith('en') ? 5 : 4) },
  findSubtitles: (_i, _s, l) => later(['WEB-DL-Ember', 'BluRay-Harbor', 'HDTV-Salt'].map((x, n) => ({ id: `${l}-${n}`, name: `The.Long.Meridian.1080p.${x}`, language: l === 'en' ? 'en' : (['simplified', 'both', 'traditional'] as const)[n], downloads: 42_000 >> (n * 3), impaired: n === 2 }))),
  // Backdrops are fetched by a worker made from a blob, which needs the whole address.
  image: (id, kind) => new URL(art[`./mock-art/${String(Number(id.match(/\d+/)![0]) % names.length).padStart(2, '0')}-${kind === 'Primary' && !/e\d$/.test(id) ? 'poster' : 'wide'}.jpg`], location.href).href,
}

/** Made-up lists, so the demo needs no network either. Each row starts at another picture. */
const lists = (make: (from: number) => Lists): Record<ChartKind, Lists> => ({ Movie: make(1), Series: make(8) })
const run = (from: number, n = 20) => Array.from({ length: n }, (_, i) => ({ tmdb: String(from + ((i * 7) % 20)) }))
export const mockCharts: ChartSource = {
  popular: () => later(lists((n) => ({ trending: run(n + 20) }))),
  others: (tmdbKey) => later(lists((n) => ({ ...Object.fromEntries(GENRES.map((g, i) => [g, run(n + i * 3 + 1, 12 + i)])), ...(tmdbKey && { chinese: run(n + 14, 9) }), new: run(n + 5) }))),
}

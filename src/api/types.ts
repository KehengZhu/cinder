import type { ProviderIds } from './charts'
import type { Version } from './versions'

export interface Session { server: string; token: string; userId: string; userName: string; serverName: string }

export interface UserData { PlaybackPositionTicks?: number; PlayedPercentage?: number; Played?: boolean; IsFavorite?: boolean; UnplayedItemCount?: number }

export interface MediaStream {
  Index: number; Type: 'Video' | 'Audio' | 'Subtitle' | string; Codec?: string; Language?: string; Title?: string
  DisplayTitle?: string; IsDefault?: boolean; IsForced?: boolean; IsExternal?: boolean; IsTextSubtitleStream?: boolean
  Channels?: number; RealFrameRate?: number; AverageFrameRate?: number; Width?: number; Height?: number; VideoRange?: string; ExtendedVideoType?: string; DeliveryUrl?: string
}

export interface MediaSource {
  Id: string; Name?: string; Container?: string; Size?: number; Bitrate?: number; RunTimeTicks?: number
  MediaStreams?: MediaStream[]; DefaultAudioStreamIndex?: number; DefaultSubtitleStreamIndex?: number
  SupportsDirectPlay?: boolean; SupportsDirectStream?: boolean
}

export interface Chapter { StartPositionTicks: number; Name?: string; MarkerType?: string }
export interface Person { Id: string; Name: string; Role?: string; Type?: string; PrimaryImageTag?: string }

export interface Item {
  Id: string; Name: string; Type: string; CollectionType?: string; Overview?: string; Taglines?: string[]
  ProductionYear?: number; OfficialRating?: string; CommunityRating?: number; RunTimeTicks?: number; Genres?: string[]
  SeriesId?: string; SeriesName?: string; SeasonId?: string; IndexNumber?: number; ParentIndexNumber?: number
  ImageTags?: Record<string, string>; BackdropImageTags?: string[]
  ParentBackdropItemId?: string; ParentBackdropImageTags?: string[]; ParentLogoItemId?: string; ParentLogoImageTag?: string
  SeriesPrimaryImageTag?: string; UserData?: UserData; People?: Person[]; Chapters?: Chapter[]; MediaSources?: MediaSource[]
  PremiereDate?: string; ChildCount?: number; RecursiveItemCount?: number; ProviderIds?: Record<string, string>
  /** The best version on the server. Not from the server: see state/recommend.ts. */
  Quality?: { resolution: string; range: 'SDR' | 'HDR' | 'Dolby Vision' }
}

export interface ItemPage { Items: Item[]; TotalRecordCount: number }

export interface LibraryQuery { parentId?: string; favorites?: boolean; types: string; start: number; limit: number; sortBy: string; sortOrder: 'Ascending' | 'Descending' }
export interface PlaybackReport { itemId: string; sourceId: string; playSessionId: string; positionTicks: number; paused: boolean; rate: number; audioIndex?: number; subtitleIndex?: number }

/** What the screens need from a media server. Emby implements it now; Jellyfin can later. */
export interface MediaServer {
  views(): Promise<Item[]>
  resume(): Promise<Item[]>
  nextUp(seriesId?: string): Promise<Item[]>
  latest(parentId: string): Promise<Item[]>
  library(q: LibraryQuery): Promise<ItemPage>
  search(term: string): Promise<Item[]>
  item(id: string): Promise<Item>
  seasons(seriesId: string): Promise<Item[]>
  episodes(seriesId: string, seasonId?: string): Promise<Item[]>
  similar(id: string, limit?: number): Promise<Item[]>
  /** What was played last, latest first: films, or the shows of the episodes. Titles hardly begun are left out. */
  played(type: 'Movie' | 'Series'): Promise<Item[]>
  /** Every copy the library has of these titles, in no order and with little more than their ids. Titles it lacks are left out. */
  find(type: 'Movie' | 'Series', wanted: ProviderIds[]): Promise<Item[]>
  /** These items with people and, for films, files. */
  details(type: 'Movie' | 'Series', ids: string[]): Promise<Item[]>
  /** Every version of a film or show, the given one included. */
  versions(item: Item): Promise<Version[]>
  setFavorite(id: string, on: boolean): Promise<void>
  setPlayed(id: string, on: boolean): Promise<void>
  playback(id: string): Promise<{ sources: MediaSource[]; playSessionId: string }>
  streamUrl(itemId: string, source: MediaSource, playSessionId: string): string
  subtitleUrl(itemId: string, sourceId: string, index: number): string
  report(kind: 'start' | 'progress' | 'stop', r: PlaybackReport): Promise<void>
  image(id: string, kind: 'Primary' | 'Backdrop' | 'Logo' | 'Thumb', tag: string, width: number): string
}

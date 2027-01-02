import { createSignal } from 'solid-js'

const en = {
  movies: 'Movies', shows: 'TV Shows', home: 'Home', search: 'Search', settings: 'Settings', continueWatching: 'Continue Watching', forYou: 'For You Tonight', topToday: 'Top {0} Today', justAdded: 'Just Added', byMood: 'By Mood', saved: 'Saved for Later',
  moodLight: 'Easy Laughs', moodTwisty: 'Mind-Bending', moodTense: 'Edge of Your Seat', moodWarm: 'Heartwarming', moodShort: 'Under 100 Minutes', moodFamily: 'For the Whole Family',
  play: 'Play', resume: 'Resume', playFromStart: 'Play from Beginning', more: 'More', fullStory: 'Full Description', episodes: 'Episodes', season: 'Season {0}', episodeShort: 'S{0} E{1}',
  watched: 'Watched', markWatched: 'Mark as Watched', addFavorite: 'Add to Favorites', favorite: 'In Favorites', cast: 'Cast & Crew', similar: 'More Like This', version: 'Version', suggested: 'Best for You', sharpest: 'Sharpest', lightest: 'Less Data', allVersions: 'All {0} Versions…', cantOpen: 'This TV can’t open it', unknownFile: 'The server knows nothing more about it', mayStop: 'May stop to load', takeOff: 'Remove from Continue Watching', putBack: 'Return to Continue Watching', takenOff: 'Removed. It returns when you play it again.',
  minutesLeft: '{0} min left', hoursMinutes: '{0} hr {1} min', minutes: '{0} min',
  signIn: 'Sign In', server: 'Server Address', user: 'Username', password: 'Password', signingIn: 'Signing in…', welcome: 'Sign in to your Emby server',
  badLogin: 'That username or password didn’t work.', noServer: 'Can’t reach that server. Check the address and try again.',
  searchHint: 'Movies, shows and episodes', noResults: 'No results for “{0}”', empty: 'Nothing here yet', failed: 'Something went wrong', retry: 'Try Again',
  sortName: 'Title', sortAdded: 'Recently Added', sortYear: 'Release Date', sortRating: 'Rating', trending: 'Trending Now', director: 'Director', starring: 'Starring', dolbyVision: 'Dolby Vision', comma: ', ', allIn: 'All {0}',
  becauseWatched: 'Because You Watched {0}', becauseLiked: 'Because You Like {0}', byGenre: 'By Genre', hotNow: 'Popular Now', mustSee: 'Must-See', newTitles: 'New Releases', byType: 'By Genre', sortHot: 'Popular', newReleases: 'New Releases', newShows: 'New Shows', topRated: 'Top Rated',
  sciFi: 'Sci-Fi', action: 'Action', crime: 'Crime', comedy: 'Comedy', animation: 'Animation', horror: 'Horror', romance: 'Romance', chinese: 'Chinese', documentary: 'Documentary',
  adventure: 'Adventure', thriller: 'Thriller', mystery: 'Mystery', fantasy: 'Fantasy', family: 'Family', kids: 'Kids', history: 'History', war: 'War', drama: 'Drama', music: 'Music', western: 'Western', reality: 'Reality', sport: 'Sport',
  tmdbKey: 'TMDB API Key', tmdbKeyHint: 'Optional. Adds Chinese titles and sharper backgrounds, and improves Because You Watched', tmdbBad: 'TMDB didn’t accept that key', tmdbDown: 'Can’t reach TMDB. Try again later.', tmdbNotice: 'This product uses the TMDB API but is not endorsed or certified by TMDB.',
  audio: 'Audio', subtitles: 'Subtitles', speed: 'Speed', off: 'Off', nextEpisode: 'Next Episode', skipIntro: 'Skip Intro', normal: 'Normal',
  cantPlay: 'This TV can’t play this file, and the server doesn’t convert video.', otherVersion: 'This TV can’t open that version. Playing another one.', speedFailed: 'Speed can’t be changed for this video', audioFailed: 'Couldn’t switch the audio track',
  about: 'About Cinder', aboutText: 'A fast, cinematic Emby client for LG webOS TVs. Free and open source.', aboutScan: 'Scan for the source code, new versions, and to report a problem.',
  language: 'Language', hdrBoost: 'HDR Brightness Boost', hdrBoostHint: 'Lifts dark HDR video while it plays, then restores your picture settings', preferSdr: 'Prefer SDR Versions', preferSdrHint: 'Among versions that are about as sharp',
  autoNext: 'Play Next Episode Automatically', on: 'On', account: 'Account', endsAt: 'Ends at {0}',
  favorites: 'Favorites', zhSubs: 'Chinese subtitles', enSubs: 'English subtitles', dualSubs: 'Chinese and English subtitles', noSubs: 'No subtitles', pictureOnly: '{0} as pictures', lent: 'From another version', lentSubs: 'Chinese subtitles from another version', pictureSubtitles: 'These subtitles are pictures. The TV may not show them.', episodeCount: '{0} episodes', libraries: 'Libraries', dual: 'Chinese + English', loadingSubtitles: 'Loading subtitles…', back: 'Back', track: 'Track {0}', mandarin: 'Mandarin', cantonese: 'Cantonese', simplified: 'Simplified Chinese', traditional: 'Traditional Chinese', forced: 'Forced', subtitlesFailed: 'These subtitles can’t be shown', oneSubtitle: 'This server doesn’t give out the text of subtitles, so only one language can be shown',
  online: 'Online Subtitles', findOnline: 'Find Subtitles Online…', looking: 'Looking for subtitles…', noneOnline: 'No Chinese or English subtitles found', moreResults: 'More Results', downloads: '{0} downloads', trusted: 'Trusted', exactMatch: 'Made for this file',
  subtitleSetup: 'Your server doesn’t let you download subtitles', subtitleSetupHint: 'Enter a free OpenSubtitles API key in Settings to get them directly.', subtitleKeyBad: 'OpenSubtitles didn’t accept your API key', subtitleLimit: 'You’ve reached today’s OpenSubtitles download limit', subtitleDown: 'Can’t get subtitles right now. Try again later.',
  subtitleKey: 'OpenSubtitles API Key', subtitleKeyHint: 'Optional. Finds Chinese and English subtitles online while you watch', subtitleAs: 'With the account of {0}',
  active: 'Active', addServer: 'Add Server', addServerHint: 'OK switches to a saved server. Hold OK to remove it.', confirmRemove: 'Remove {0}?', remove: 'Remove', sessionExpired: 'Your sign-in to {0} ended',
}
export type Key = keyof typeof en

const zh: Record<Key, string> = {
  movies: '电影', shows: '剧集', home: '首页', search: '搜索', settings: '设置', continueWatching: '继续观看', forYou: '今晚为你推荐', topToday: '今日热门 Top {0}', justAdded: '片库上新', byMood: '按心情选', saved: '收藏待看',
  moodLight: '轻松一刻', moodTwisty: '烧脑悬疑', moodTense: '紧张刺激', moodWarm: '温暖治愈', moodShort: '100 分钟以内', moodFamily: '全家一起看',
  play: '播放', resume: '继续播放', playFromStart: '从头播放', more: '更多', fullStory: '完整简介', episodes: '剧集', season: '第 {0} 季', episodeShort: '第 {0} 季 第 {1} 集',
  watched: '已看完', markWatched: '标记为已看', addFavorite: '收藏', favorite: '已收藏', cast: '演职人员', similar: '相似内容', version: '版本', suggested: '推荐', sharpest: '最高画质', lightest: '省流量', allVersions: '全部版本（{0}）…', cantOpen: '电视打不开', unknownFile: '服务器没有更多信息', mayStop: '可能卡顿', takeOff: '从“继续观看”中移除', putBack: '放回“继续观看”', takenOff: '已移除，再次播放后会重新出现',
  minutesLeft: '剩余 {0} 分钟', hoursMinutes: '{0} 小时 {1} 分钟', minutes: '{0} 分钟',
  signIn: '登录', server: '服务器地址', user: '用户名', password: '密码', signingIn: '正在登录…', welcome: '登录你的 Emby 服务器',
  badLogin: '用户名或密码不正确。', noServer: '无法连接服务器，请检查地址后重试。',
  searchHint: '电影、剧集和单集', noResults: '没有找到“{0}”', empty: '这里还没有内容', failed: '出了点问题', retry: '重试',
  sortName: '标题', sortAdded: '最近添加', sortYear: '上映日期', sortRating: '评分', trending: '热门', director: '导演', starring: '主演', dolbyVision: '杜比视界', comma: '、', allIn: '全部{0}',
  becauseWatched: '因为你看过《{0}》', becauseLiked: '因为你收藏了《{0}》', byGenre: '分类热门', hotNow: '热门', mustSee: '口碑必看', newTitles: '近期上线', byType: '按类型', sortHot: '最热', newReleases: '近期新片', newShows: '近期新剧', topRated: '高分佳作',
  sciFi: '科幻', action: '动作', crime: '犯罪', comedy: '喜剧', animation: '动画', horror: '恐怖', romance: '爱情', chinese: '华语', documentary: '纪录片',
  adventure: '冒险', thriller: '惊悚', mystery: '悬疑', fantasy: '奇幻', family: '家庭', kids: '儿童', history: '历史', war: '战争', drama: '剧情', music: '音乐', western: '西部', reality: '真人秀', sport: '体育',
  tmdbKey: 'TMDB API 密钥', tmdbKeyHint: '选填，增加华语推荐和更清晰的背景图，并让“因为你看过”更准', tmdbBad: 'TMDB 不接受这个密钥', tmdbDown: '连不上 TMDB，请稍后再试。', tmdbNotice: '本产品使用 TMDB API，但未获得 TMDB 的认可或认证。',
  audio: '音轨', subtitles: '字幕', speed: '倍速', off: '关闭', nextEpisode: '下一集', skipIntro: '跳过片头', normal: '正常',
  cantPlay: '电视无法播放此文件，服务器也不进行转码。', otherVersion: '电视打不开这个版本，改放另一个', speedFailed: '此视频无法调整倍速', audioFailed: '无法切换音轨',
  about: '关于 Cinder', aboutText: 'LG 电视上的 Emby 客户端，免费开源。', aboutScan: '扫码可以查看源代码、下载新版本和反馈问题。',
  language: '语言', hdrBoost: 'HDR 提亮', hdrBoostHint: '播放偏暗的 HDR 视频时提亮画面，结束后恢复原设置', preferSdr: '优先 SDR 版本', preferSdrHint: '同一清晰度有多个版本时优先选用',
  autoNext: '自动播放下一集', on: '开启', account: '账户', endsAt: '{0} 结束',
  favorites: '收藏', zhSubs: '中文字幕', enSubs: '英文字幕', dualSubs: '中英字幕', noSubs: '无字幕', pictureOnly: '{0}（图片）', lent: '来自其他版本', lentSubs: '中文字幕（来自其他版本）', pictureSubtitles: '这是图片字幕，电视可能显示不出来', episodeCount: '{0} 集', libraries: '媒体库', dual: '中英双语', loadingSubtitles: '正在加载字幕…', back: '返回', track: '轨道 {0}', mandarin: '国语', cantonese: '粤语', simplified: '简体中文', traditional: '繁体中文', forced: '强制', subtitlesFailed: '无法显示此字幕',
  online: '在线字幕', findOnline: '在线查找字幕…', looking: '正在查找字幕…', noneOnline: '没有找到中文或英文字幕', moreResults: '更多结果', downloads: '{0}次下载', trusted: '可信来源', exactMatch: '与此文件完全匹配',
  oneSubtitle: '服务器不提供字幕文本，只能显示一种语言', subtitleSetup: '服务器不允许你下载字幕', subtitleSetupHint: '在设置里填写免费的 OpenSubtitles API 密钥，就能直接获取。', subtitleKeyBad: 'OpenSubtitles 不接受你的 API 密钥', subtitleLimit: '今天的 OpenSubtitles 下载次数已用完', subtitleDown: '暂时无法获取字幕，请稍后再试。',
  subtitleKey: 'OpenSubtitles API 密钥', subtitleKeyHint: '选填，播放时可在线查找中英文字幕', subtitleAs: '使用账号 {0}',
  active: '使用中', addServer: '添加服务器', addServerHint: '在已保存的服务器上按确认键切换，长按移除', confirmRemove: '移除 {0}？', remove: '移除', sessionExpired: '{0} 的登录已失效',
}

export type Lang = 'en' | 'zh'
const [lang, setLangSignal] = createSignal<Lang>(localStorage.getItem('cinder.lang') === 'zh' ? 'zh' : 'en')
export { lang }
export function setLang(l: Lang) { localStorage.setItem('cinder.lang', l); document.documentElement.lang = l === 'zh' ? 'zh-CN' : 'en'; setLangSignal(l) }
export const t = (k: Key, ...a: (string | number)[]) => (lang() === 'zh' ? zh : en)[k].replace(/\{(\d)\}/g, (_, i) => String(a[+i] ?? ''))

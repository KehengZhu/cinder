// Servers name genres in whatever language their data came in, so one genre has several names, and
// some names stand for two: "Drama", "剧情", "Sci-Fi & Fantasy".
const NAMES = [
  ['sciFi', /sci-?fi|science fiction|科幻/i], ['action', /action|动作|動作/i], ['adventure', /advent|冒险|冒險/i], ['crime', /crime|犯罪/i], ['comedy', /comed|喜剧|喜劇/i],
  ['animation', /anim|动画|動畫|动漫/i], ['horror', /horror|恐怖/i], ['romance', /roman|爱情|愛情/i], ['documentary', /docu|纪录|紀錄/i], ['thriller', /thrill|suspense|惊悚|驚悚/i],
  ['mystery', /myst|悬疑|懸疑|推理/i], ['fantasy', /fantas|奇幻|魔幻/i], ['family', /famil|家庭/i], ['kids', /kids|child|儿童|兒童/i], ['history', /histor|历史|歷史/i],
  ['war', /\bwar\b|战争|戰爭/i], ['drama', /drama|剧情|劇情/i], ['music', /music|音乐|音樂|歌舞/i], ['western', /western|西部/i], ['reality', /reality|真人秀/i], ['sport', /sport|运动|運動|体育/i],
] as const
export type GenreName = (typeof NAMES)[number][0]
/** The genres a server's name for one stands for. None when it is not known. */
export const named = (genre: string): GenreName[] => NAMES.filter(([, r]) => r.test(genre)).map(([n]) => n)
export const genresOf = (i: { Genres?: string[] }) => new Set((i.Genres ?? []).flatMap(named))

/** The age rating alone. Some files name its country too, or say it twice: "US:PG-13 / US:Rated PG-13". */
export const certificate = (i: { OfficialRating?: string }) => i.OfficialRating?.split('/')[0].replace(/^\s*[a-z]{2}\s*:\s*/i, '').replace(/^rated\s+/i, '').trim()

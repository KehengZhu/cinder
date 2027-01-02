// What a 2025 LG set plays from the original file. The server does not transcode, so no
// transcoding profile is offered and an unsupported file fails with a clear message instead.
export const deviceProfile = {
  // Kept in step with the client name in emby.ts, so a whitelisting server sees one consistent client.
  Name: 'Infuse',
  MaxStreamingBitrate: 200_000_000,
  MaxStaticBitrate: 200_000_000,
  DirectPlayProfiles: [
    { Type: 'Video', Container: 'mp4,m4v,mov,mkv,webm,ts,m2ts,mpegts', VideoCodec: 'h264,hevc,av1,vp9,mpeg2video', AudioCodec: 'aac,ac3,eac3,mp3,flac,opus,vorbis,pcm,pcm_s16le,pcm_s24le,dts,dca,truehd' },
    { Type: 'Video', Container: 'avi', VideoCodec: 'h264,mpeg4', AudioCodec: 'aac,ac3,mp3' },
  ],
  TranscodingProfiles: [],
  ContainerProfiles: [],
  CodecProfiles: [],
  SubtitleProfiles: ['srt', 'subrip', 'vtt', 'ass', 'ssa', 'mov_text'].map((Format) => ({ Format, Method: 'External' }))
    .concat(['pgssub', 'dvdsub', 'dvbsub'].map((Format) => ({ Format, Method: 'Embed' }))),
}

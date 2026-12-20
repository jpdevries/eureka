---
"@markuptips/eureka-server": minor
"@markuptips/eureka-html": patch
"@markuptips/eureka-core": patch
"@markuptips/eureka-css": patch
---

A YouTube channel as a read-only media source (spec 11 §4.2): `createYouTubeSource({ channelId, apiKey })` lists the
channel's playlists as folders and its uploads at the root, every video a `.youtube` pseudo-file whose `absoluteURL`
is the watch page, with `title`, `duration` and a `youtube` object (`videoId`, `captions`, `embeddable`, `embedUrl`)
for a host that renders its own player. Thumbnails are proxied from `i.ytimg.com` through the preview route with 16:9
renditions; the API key never reaches the page; one quota unit per 50 videos, listings cached fifteen minutes. CLI
`--youtube-channel` with `YOUTUBE_API_KEY`. Any other kind of file a source pictures now shows that picture in the row
(02 HTML-66d), and `.youtube` gets the video glyph. The `embed` media kind for playing hosted video in place is
proposed in 02 HTML-66h, not built.

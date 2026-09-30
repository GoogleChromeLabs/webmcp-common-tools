# Media Streaming (`media-streaming`)

Video and music streaming: find and play films, series, uploads, live streams, songs and podcasts; manage watchlists, playlists and followed creators. Video and music keep separate search/play tools (distinct id spaces and filters), play_music accepts a free-text query so 'play X' is one call, and list_library answers 'continue watching' with ready-to-play ids.

Examples: youtube.com, netflix.com, spotify.com, twitch.tv, primevideo.com, disneyplus.com, tiktok.com. Schema.org: VideoObject, Movie, TVSeries, Episode, MusicRecording, MusicAlbum, MusicPlaylist, MusicGroup, PodcastEpisode, Collection, ItemList, Person.

## Tools

Legend: [R] read-only, [W] mutating, [C] consequential, [U] returns untrusted content, [A] requires sign-in.

```ts
// [R] Search films, series, episodes, uploads and live streams. Results carry videoId, type, seasons, access (included/rent/buy) and creatorId, so play_video, add_to_watchlist or follow_creator can be called directly. Omit query to browse by genre or sort.
search_videos(query?: string, videoType?: "Movie"|"TVSeries"|"Episode"|"VideoObject", genre?: string, live?: boolean, maxDurationMinutes?: integer, sort?: "relevance"|"newest"|"popular"|"rating", limit?: integer, cursor?: string) => { items: VideoSummary[], nextCursor?: string }

// [RU] Details for one title: synopsis, cast, and for a series the episode list of a season (each with its own videoId and progress). Use for 'what is it about', cast or episode questions; not needed before play_video.
get_video(videoId: string, seasonNumber?: integer) => { video: VideoSummary, description?: string, actor?: string[], director?: string, episodes?: { videoId: string, seasonNumber: integer, episodeNumber: integer, name: string, duration?: string, progressPercent?: number }[] }

// [W] Start playback of a video in the page. For a series pass seasonNumber/episodeNumber inline; omit startAtSeconds to resume where the user left off. Never rents or buys: if access requires purchase it returns playbackStatus requires_purchase and a url.
play_video(videoId: string, seasonNumber?: integer, episodeNumber?: integer, startAtSeconds?: integer) => { playbackStatus: "playing"|"requires_purchase"|"unavailable", videoId: string, name?: string, seasonNumber?: integer, episodeNumber?: integer, positionSeconds?: integer, url?: string }

// [WA] Save a video to the user's watchlist (My List / Watch later) to watch later.
add_to_watchlist(videoId: string) => { videoId: string, inWatchlist: boolean, numberOfItems?: integer }

// [R] Search songs, albums, playlists, artists and podcasts. Results carry trackId / albumId / playlistId / creatorId for play_music, add_to_playlist or follow_creator. For plain 'play X' requests call play_music with a query instead.
search_music(query: string, type?: "MusicRecording"|"MusicAlbum"|"MusicPlaylist"|"MusicGroup"|"PodcastSeries"|"PodcastEpisode", limit?: integer, cursor?: string) => { items: MusicSummary[], nextCursor?: string }

// [W] Start audio playback. Pass one id (trackId, albumId, playlistId or creatorId for artist radio) or just a query like 'lofi beats' or 'Taylor Swift' to play the best match in one call. Returns what is now playing.
play_music(query?: string, trackId?: string, albumId?: string, playlistId?: string, creatorId?: string, shuffle?: boolean) => { playbackStatus: "playing"|"unavailable", trackId?: string, name?: string, byArtist?: string, playingFrom?: string }

// [WA] Create a new playlist, optionally seeded with tracks or videos. Private unless isPublic is true. Returns playlistId for add_to_playlist.
create_playlist(name: string, trackIds?: string[], videoIds?: string[], isPublic?: boolean) => { playlistId: string, name: string, numTracks?: integer, url?: string }

// [WA] Add songs (trackIds) or videos (videoIds) to one of the user's playlists. Find playlistId with list_library (collection 'playlists').
add_to_playlist(playlistId: string, trackIds?: string[], videoIds?: string[]) => { playlistId: string, name?: string, numTracks: integer }

// [RA] The user's own collections: continue_watching (with progress), watchlist, history, playlists, liked_tracks or following. Items carry ready-to-use ids, so 'resume my show' is list_library then play_video.
list_library(collection: "continue_watching"|"watchlist"|"history"|"playlists"|"liked_tracks"|"following", query?: string, limit?: integer, cursor?: string) => { items: LibraryItem[], nextCursor?: string }

// [WA] Follow a channel, streamer or artist (free subscribe/follow) so their new uploads, streams or releases appear for the user. Never starts a paid membership.
follow_creator(creatorId: string, notify?: boolean) => { creatorId: string, name?: string, isFollowing: boolean }

```

## Entities

```ts
type VideoSummary = { videoId: string, name: string, videoType: "Movie"|"TVSeries"|"Episode"|"VideoObject", creator?: Creator, duration?: string, datePublished?: string, genre?: string, numberOfSeasons?: integer, contentRating?: string, isLiveBroadcast?: boolean, access?: "included"|"free_with_ads"|"rent"|"buy", url?: string }
type Creator = { creatorId: string, name: string }
type MusicSummary = { type: "MusicRecording"|"MusicAlbum"|"MusicPlaylist"|"MusicGroup"|"PodcastSeries"|"PodcastEpisode", trackId?: string, albumId?: string, playlistId?: string, creatorId?: string, name: string, byArtist?: string, duration?: string, datePublished?: string }
type LibraryItem = { itemType: "Movie"|"TVSeries"|"Episode"|"VideoObject"|"MusicRecording"|"MusicAlbum"|"MusicPlaylist"|"MusicGroup"|"Person", videoId?: string, trackId?: string, albumId?: string, playlistId?: string, creatorId?: string, name: string, seasonNumber?: integer, episodeNumber?: integer, progressPercent?: number, numTracks?: integer, lastPlayedAt?: string }
```

## CUJs (optimal paths)

- **Find and play a title or episode** (high, 2 calls): `search_videos({ query: $user.query })` → `play_video({ videoId: $steps.0.items.0.videoId, seasonNumber: $user.seasonNumber, episodeNumber: $user.episodeNumber })`
- **Continue watching a show** (high, 2 calls): `list_library({ collection: "continue_watching", query: $user.query })` → `play_video({ videoId: $steps.0.items.0.videoId })`
- **Play a song, artist, album or mood** (high, 1 call): `play_music({ query: $user.query })`
- **Watch a live stream** (medium, 2 calls): `search_videos({ query: $user.query, live: true })` → `play_video({ videoId: $steps.0.items.0.videoId })`
- **Add a title to my watchlist** (medium, 2 calls): `search_videos({ query: $user.query })` → `add_to_watchlist({ videoId: $steps.0.items.0.videoId })`
- **Ask about a title's plot, cast or episodes** (medium, 2 calls): `search_videos({ query: $user.query })` → `get_video({ videoId: $steps.0.items.0.videoId })`
- **Follow an artist or subscribe to a channel** (medium, 2 calls): `search_music({ query: $user.query, type: "MusicGroup" })` → `follow_creator({ creatorId: $steps.0.items.0.creatorId })`
- **Add the song I'm listening to to one of my playlists** (medium, 2 calls): `list_library({ collection: "playlists", query: $user.query })` → `add_to_playlist({ playlistId: $steps.0.items.0.playlistId, trackIds: $user.trackIds })`
- **Create a new playlist** (low, 1 call): `create_playlist({ name: $user.name })`

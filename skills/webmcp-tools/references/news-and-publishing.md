# News & Publishing (`news-and-publishing`)

News sites and portals: top headlines by section/edition, article search and reading, saving for later, following topics, newsletters, and live sports scores. Headline and search results carry a publisher summary and topic ids, so most questions are answered without get_article and follow_topic needs no extra lookup.

Examples: nytimes.com, cnn.com, bbc.com, theguardian.com, espn.com, foxnews.com, msn.com, yahoo.com. Schema.org: Article, NewsArticle, LiveBlogPosting, OpinionNewsArticle, Periodical, Thing, SportsEvent, SportsTeam.

## Tools

Legend: [R] read-only, [W] mutating, [C] consequential, [U] returns untrusted content, [A] requires sign-in.

```ts
// [R] Current top stories, optionally for one section or regional edition, ranked as on the front page. Each item has a summary, so 'what's the news' is one call; pass articleId to get_article for the full story.
get_headlines(articleSection?: string, edition?: string, location?: string, limit?: integer) => { articles: ArticleSummary[] }

// [R] Search the archive by keywords with optional section, author and date range. Results include the publisher summary and topic ids (about) for follow_topic; call get_article only for the full text.
search_articles(query: string, articleSection?: string, author?: string, startDate?: string, endDate?: string, articleType?: "NewsArticle"|"LiveBlogPosting"|"OpinionNewsArticle"|"AnalysisNewsArticle"|"ReviewNewsArticle"|"VideoObject", sort?: "relevance"|"newest", limit?: integer, cursor?: string) => { articles: ArticleSummary[], nextCursor?: string }

// [RU] Full text (or format 'summary' for key points only) of one article by articleId or URL, including the latest entries of a live blog. Use format 'summary' when the user wants a recap.
get_article(articleId: string, format?: "summary"|"full") => { article: ArticleSummary, keyPoints?: string[], articleBody?: string, wordCount?: integer, liveUpdates?: { dateModified?: string, text?: string }[] }

// [WA] Save an article to the user's reading list to read later.
save_article(articleId: string) => { articleId: string, saved: boolean }

// [RA] The user's reading list, most recently saved first, with summaries and articleIds for get_article.
list_saved_articles(query?: string, limit?: integer, cursor?: string) => { articles: ArticleSummary[], nextCursor?: string }

// [WA] Follow a topic, person, team or author (topicId from an article's about list) so new stories appear in the user's feed and, optionally, as alerts.
follow_topic(topicId: string, alerts?: boolean) => { topicId: string, name?: string, isFollowing: boolean }

// [W] Sign the user up for a free email newsletter by the name shown on the site (e.g. 'The Morning'), using the account email unless one is given. Never starts a paid subscription.
subscribe_newsletter(newsletter: string, email?: string) => { newsletter: string, subscriptionStatus: "subscribed"|"pending_confirmation"|"already_subscribed", frequency?: string }

// [R] Live, final and upcoming games for a league and/or team on a date (default today), with scores, game clock and TV broadcast. Answers 'did X win' or 'when do they play next' in one call.
get_scores(league?: string, team?: string, date?: string) => { games: ({ name: string, league?: string, startDate: string, eventStatus?: "EventScheduled"|"EventPostponed"|"EventCancelled"|"EventRescheduled", statusDetail?: string, homeTeam: string, awayTeam: string, homeScore?: integer, awayScore?: integer, broadcast?: string })[] }

```

## Entities

```ts
type ArticleSummary = { articleId: string, headline: string, articleType?: "NewsArticle"|"LiveBlogPosting"|"OpinionNewsArticle"|"AnalysisNewsArticle"|"ReviewNewsArticle"|"VideoObject", description?: string, articleSection?: string, author?: string, datePublished: string, about?: { topicId: string, name: string }[], isAccessibleForFree?: boolean, url: string }
```

## CUJs (optimal paths)

- **What's in the news?** (high, 1 call): `get_headlines()`
- **Read one of today's top stories in a section** (high, 2 calls): `get_headlines({ articleSection: $user.articleSection })` → `get_article({ articleId: $steps.0.articles.0.articleId })`
- **Catch up on the latest about a topic** (high, 1 call): `search_articles({ query: $user.query, sort: "newest" })`
- **Summarize the article I'm reading** (high, 1 call): `get_article({ articleId: $user.articleId, format: "summary" })`
- **Check a team's score or next game** (high, 1 call): `get_scores({ team: $user.team })`
- **Save an article for later** (medium, 2 calls): `search_articles({ query: $user.query })` → `save_article({ articleId: $steps.0.articles.0.articleId })`
- **Read something from my reading list** (medium, 2 calls): `list_saved_articles({ query: $user.query })` → `get_article({ articleId: $steps.0.articles.0.articleId })`
- **Follow a topic I'm reading about** (medium, 2 calls): `search_articles({ query: $user.query })` → `follow_topic({ topicId: $steps.0.articles.0.about.0.topicId })`
- **Sign up for a newsletter** (low, 1 call): `subscribe_newsletter({ newsletter: $user.newsletter })`

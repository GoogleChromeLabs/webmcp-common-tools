# Search & Reference (`search-and-reference`)

Web search engines, maps and reference sites: web/news/image search, local places and directions, encyclopedia articles, dictionary definitions and Q&A. Results carry snippets, abstracts, open-now status and top answers so most questions are answered in one call; directions take free-text origin/destination, so no geocoding step is needed.

Examples: google.com, bing.com, duckduckgo.com, wikipedia.org, baidu.com, yandex.ru, naver.com, fandom.com, quora.com, imdb.com. Schema.org: WebPage, ImageObject, Place, LocalBusiness, Trip, Article, DefinedTerm, Question, Answer.

## Tools

Legend: [R] read-only, [W] mutating, [C] consequential, [U] returns untrusted content, [A] requires sign-in.

```ts
// [RU] General web search. Returns ranked pages with snippets and, when available, a featured answer that often resolves the question without opening a page. Use resultType for news or videos, freshness for recent results and site to search within one domain.
search_web(query: string, resultType?: "web"|"news"|"videos", freshness?: "day"|"week"|"month"|"year", site?: string, inLanguage?: string, limit?: integer, cursor?: string) => { featuredAnswer?: { snippet?: string, url?: string }, results: { name: string, url: string, snippet?: string, publisher?: string, datePublished?: string }[], nextCursor?: string }

// [RU] Image search. Returns image and thumbnail URLs with size, source page and license so the user can view, download or cite them.
search_images(query: string, size?: "small"|"medium"|"large"|"wallpaper", imageType?: "photo"|"clipart"|"line_drawing"|"animated"|"transparent", license?: "any"|"creative_commons"|"commercial", limit?: integer) => { images: { name?: string, contentUrl: string, thumbnailUrl?: string, width?: integer, height?: integer, hostPageUrl: string, license?: string }[] }

// [R] Find businesses, landmarks or addresses by name or category near a location. Each result includes placeId, address, rating, openNow and today's hours, which answers most 'is it open / where is the nearest' questions without get_place.
search_places(query: string, location?: string, openNow?: boolean, minRating?: number, priceRange?: "$"|"$$"|"$$$"|"$$$$", sort?: "relevance"|"distance"|"rating", limit?: integer) => { places: PlaceSummary[] }

// [RU] Full details for one place: weekly opening hours, website, amenities, popular times and recent reviews. Use when the user asks about reviews, weekly hours or specifics not in search_places results.
get_place(placeId: string) => { place: PlaceSummary, openingHours?: string[], url?: string, amenityFeature?: string[], busyNow?: string, reviews?: { ratingValue?: number, reviewBody?: string, datePublished?: string }[] }

// [R] Route between two places by car, transit, walking or bike, with travel time (including live traffic), distance and turn-by-turn steps. Origin and destination accept free text or a place address from search_places; origin defaults to the user's current location.
get_directions(origin?: string, destination: string, travelMode?: "driving"|"transit"|"walking"|"bicycling", departureTime?: string, arrivalTime?: string, avoid?: ("tolls"|"highways"|"ferries")[]) => { routes: { summary: string, durationMinutes: integer, trafficDelayMinutes?: integer, distance: string, departureTime?: string, arrivalTime?: string, steps?: object[] }[], mapUrl?: string }

// [RU] Search encyclopedia or wiki articles by topic. Each result includes the lead abstract, which answers most 'who/what is' questions directly; use get_article for a specific section or the full text.
search_articles(query: string, inLanguage?: string, limit?: integer) => { articles: { articleId: string, headline: string, abstract?: string, isDisambiguation?: boolean, url: string }[] }

// [RU] Read an encyclopedia/wiki article: infobox facts, table of contents and section text. Pass section to get just one section, or inLanguage to switch to another language edition.
get_article(articleId: string, section?: string, inLanguage?: string) => { articleId: string, headline: string, inLanguage?: string, infobox?: Record<string, string>, tableOfContents?: string[], sections?: { name?: string, text?: string }[], availableLanguages?: string[], dateModified?: string, url: string }

// [R] Dictionary lookup for a word or phrase: pronunciation, senses by part of speech with example sentences, synonyms and etymology.
get_definition(term: string, inLanguage?: string) => { term: string, pronunciation?: string, senses: { partOfSpeech?: string, definition: string, usageExamples?: string[] }[], synonyms?: string[], etymology?: string }

// [RU] Search a Q&A community for questions matching the user's question. Each result includes its top answers inline (text, upvotes), so reading answers needs no second call.
search_questions(query: string, answersPerQuestion?: integer, sort?: "relevance"|"newest"|"most_answers", limit?: integer) => { questions: { questionId: string, name: string, answerCount?: integer, url: string, answers?: object[] }[] }

```

## Entities

```ts
type PlaceSummary = { placeId: string, name: string, category?: string, address: string, distance?: string, ratingValue?: number, reviewCount?: integer, priceRange?: string, openNow?: boolean, hoursToday?: string, telephone?: string }
```

## CUJs (optimal paths)

- **Search the web for an answer** (high, 1 call): `search_web({ query: $user.query })`
- **Find a nearby place and check if it's open** (high, 1 call): `search_places({ query: $user.query, openNow: true })`
- **Get directions or travel time** (high, 1 call): `get_directions({ destination: $user.destination, travelMode: $user.travelMode })`
- **Read reviews or weekly hours for a place** (medium, 2 calls): `search_places({ query: $user.query, location: $user.location })` → `get_place({ placeId: $steps.0.places.0.placeId })`
- **Quick encyclopedia lookup ('who/what is X')** (high, 1 call): `search_articles({ query: $user.query })`
- **Read a specific section of an article** (medium, 2 calls): `search_articles({ query: $user.query })` → `get_article({ articleId: $steps.0.articles.0.articleId, section: $user.section })`
- **Define a word** (medium, 1 call): `get_definition({ term: $user.term })`
- **Find images of something** (medium, 1 call): `search_images({ query: $user.query })`
- **See what people answered to a question** (low, 1 call): `search_questions({ query: $user.query })`

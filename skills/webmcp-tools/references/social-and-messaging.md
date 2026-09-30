# Social & Messaging (`social-and-messaging`)

Social networks, communities and messengers: read feeds and threads, find and follow people, publish posts, reply, like, report, and send direct messages. Anywhere a person is targeted, personId also accepts an @handle, so 'DM @sam' or 'follow @nasa' is one call; list_conversations returns recent messages inline, so reading a chat needs no second call.

Examples: facebook.com, instagram.com, x.com, reddit.com, tiktok.com, linkedin.com, whatsapp.com, discord.com. Schema.org: SocialMediaPosting, Comment, Person, Message, Conversation, Notification.

Extensions: Notification (Schema.org has no type for an activity notification (mention, reply, like, follow) delivered to a user.)

## Tools

Legend: [R] read-only, [W] mutating, [C] consequential, [U] returns untrusted content, [A] requires sign-in.

```ts
// [RU] Posts from the user's home feed, or from one person's profile (personId or @handle) or one community. Each post has postId for reply_to_post / like_post and the author's personId.
get_feed(feed?: "home"|"following"|"popular", personId?: string, communityId?: string, limit?: integer, cursor?: string) => { posts: PostSummary[], nextCursor?: string }

// [RU] Search public posts and discussions by keywords, optionally within a community or by one author. Returns postId, text and engagement; call get_post to read the replies.
search_posts(query: string, communityId?: string, personId?: string, sort?: "relevance"|"newest"|"top", since?: string, limit?: integer, cursor?: string) => { posts: PostSummary[], nextCursor?: string }

// [RU] One post with its top comments (thread). Use to read or summarize a discussion; each comment has a commentId for reply_to_post or like_post.
get_post(postId: string, commentSort?: "top"|"newest", commentLimit?: integer) => { post: PostSummary, comments: { commentId: string, author: PersonRef, text: string, datePublished?: string, likeCount?: integer }[] }

// [RU] Find people, pages or accounts by name or handle. Returns personId, handle, follower count and whether the user already follows them, for follow_person or send_message. Not needed when the user gives an @handle.
search_people(query: string, limit?: integer) => { people: { personId: string, name: string, handle?: string, bio?: string, followerCount?: integer, isVerified?: boolean, isFollowing?: boolean }[] }

// [WA] Follow (or send a connection/follow request to) a person or account. personId also accepts an @handle, so no search is needed when the user names a handle.
follow_person(personId: string) => { personId: string, name?: string, followStatus: "following"|"requested" }

// [WCA] Publish a new post under the user's name to their profile/feed or a community. Only call with text the user wrote or explicitly approved; if they asked for a draft, show it instead.
write_post(text: string, headline?: string, communityId?: string, audience?: "public"|"followers"|"friends"|"connections") => { postId: string, datePublished?: string, url?: string }

// [WCA] Publicly reply to a post, or to one of its comments via commentId. Publishes under the user's name.
reply_to_post(postId: string, commentId?: string, text: string) => { commentId: string, url?: string }

// [WA] Like, heart or upvote a post (or one of its comments via commentId). Set liked false to undo.
like_post(postId: string, commentId?: string, liked?: boolean) => { postId: string, isLiked: boolean, likeCount?: integer }

// [WCA] Send a private message. Use conversationId to reply in an existing chat or group (from list_conversations), or personId / @handle to message someone directly (a chat is created if needed). Only send text the user wrote or approved.
send_message(conversationId?: string, personId?: string, text: string) => { messageId: string, conversationId: string, dateSent?: string }

// [RUA] The user's chats and groups, most recent first, each with unread count and its latest messages inline (raise messageLimit to read a whole chat). Filter by person/group name or unreadOnly. Provides conversationId for send_message.
list_conversations(query?: string, unreadOnly?: boolean, messageLimit?: integer, limit?: integer, cursor?: string) => { conversations: { conversationId: string, name: string, participants?: PersonRef[], unreadCount: integer, messages?: object[] }[], nextCursor?: string }

// [RUA] The user's recent notifications (mentions, replies, likes, follows), newest first. Mention/reply items carry postId so the agent can reply_to_post directly.
list_notifications(type?: "mention"|"reply"|"like"|"follow", unreadOnly?: boolean, limit?: integer) => { notifications: ({ type: "mention"|"reply"|"like"|"follow", actor: PersonRef, postId?: string, text?: string, dateCreated: string, isRead?: boolean })[] }

// [WCA] Report a post (or comment) to the site's moderators for spam, harassment or other policy violations. Only when the user explicitly asks to report.
report_post(postId: string, commentId?: string, reason: "spam"|"harassment"|"hate"|"violence"|"misinformation"|"nudity"|"self_harm"|"impersonation"|"scam"|"other", details?: string) => { reportId: string, reportStatus: "received"|"content_removed" }

```

## Entities

```ts
type PostSummary = { postId: string, author: PersonRef, communityId?: string, headline?: string, text?: string, datePublished: string, likeCount?: integer, commentCount?: integer, isLiked?: boolean, url?: string }
type PersonRef = { personId: string, name: string, handle?: string }
```

## CUJs (optimal paths)

- **Catch up on my feed** (high, 1 call): `get_feed()`
- **Post an update** (high, 1 call): `write_post({ text: $user.text })`
- **Send someone a direct message by handle** (high, 1 call): `send_message({ personId: $user.personId, text: $user.text })`
- **Read my unread messages** (high, 1 call): `list_conversations({ unreadOnly: true })`
- **Find and follow someone by name** (medium, 2 calls): `search_people({ query: $user.query })` → `follow_person({ personId: $steps.0.people.0.personId })`
- **Find a discussion and read what people say** (medium, 2 calls): `search_posts({ query: $user.query })` → `get_post({ postId: $steps.0.posts.0.postId })`
- **Like someone's latest post** (medium, 2 calls): `get_feed({ personId: $user.personId })` → `like_post({ postId: $steps.0.posts.0.postId })`
- **Reply to someone who mentioned me** (medium, 2 calls): `list_notifications({ type: "mention" })` → `reply_to_post({ postId: $steps.0.notifications.0.postId, text: $user.text })`
- **Report the post I'm looking at** (low, 1 call): `report_post({ postId: $user.postId, reason: $user.reason })`

# Productivity (mail, calendar, docs, meetings) (`productivity`)

Web mail, calendars, cloud documents and online meetings: find/read/reply to email, find a free time and schedule a meeting, join the next meeting, and find, create or share documents. Replies are their own tool keyed by messageId (recipients and threading are implied, never guessed), drafts are the non-consequential alternative to sending, and calendar events carry meetingId so 'join my next meeting' is two calls.

Examples: live.com, office.com, yahoo.com, zoom.us, notion.so, dropbox.com, canva.com. Schema.org: EmailMessage, Event, Schedule, DigitalDocument, VirtualLocation.

## Tools

Legend: [R] read-only, [W] mutating, [C] consequential, [U] returns untrusted content, [A] requires sign-in.

```ts
// [RUA] Search the user's mailbox by keywords and filters (sender, unread, attachments, date range). Results carry messageId, sender, subject and a snippet — enough to call reply_to_email directly; use get_email only when the full body is needed.
search_emails(query?: string, from?: string, isUnread?: boolean, hasAttachment?: boolean, startDate?: string, endDate?: string, folder?: "inbox"|"sent"|"drafts"|"archive"|"all", limit?: integer, cursor?: string) => { messages: EmailSummary[], nextCursor?: string }

// [RUA] Full content of one email: recipients, body and attachment list. Use when the user wants the message read or summarized beyond the search snippet.
get_email(messageId: string) => { message: EmailSummary, toRecipient?: string[], ccRecipient?: string[], body: string, attachments?: { name?: string, encodingFormat?: string, contentSize?: string }[] }

// [WCA] Compose and immediately send a new email. Only call when the user explicitly asked to send; use create_email_draft when they want to review first, and reply_to_email to answer an existing message.
send_email(toRecipient: string[], ccRecipient?: string[], subject: string, body: string) => { messageId: string, conversationId?: string, dateSent: string }

// [WCA] Send a reply in the thread of an existing message (recipients and subject are derived from it). Only call when the user asked to reply/send; to prepare a reply for review use create_email_draft with replyToMessageId.
reply_to_email(messageId: string, body: string, replyAll?: boolean) => { messageId: string, conversationId?: string, dateSent: string }

// [WA] Save a new email or a reply (replyToMessageId) as a draft and open it for the user to review and send. Nothing is sent. Prefer this whenever the user says draft, prepare or 'let me check first'.
create_email_draft(toRecipient?: string[], ccRecipient?: string[], subject?: string, body: string, replyToMessageId?: string) => { draftId: string, url: string }

// [RUA] List events on the user's calendar in a date range (default: from now), soonest first. Each event includes attendees, RSVP status and meetingId/joinUrl, so join_meeting can follow directly.
list_calendar_events(startDate?: string, endDate?: string, query?: string, limit?: integer, cursor?: string) => { events: EventSummary[], nextCursor?: string }

// [RA] Find time slots in a date range when the user and the given attendees are all free for the requested duration. Returns candidate startDate/endDate pairs to pass to create_calendar_event; books nothing.
check_calendar_availability(attendees?: string[], startDate: string, endDate: string, durationMinutes: integer, workingHoursOnly?: boolean, limit?: integer) => { slots: { startDate: string, endDate: string, unavailableAttendees?: string[] }[], scheduleTimezone?: string }

// [WCA] Add an event to the user's calendar, optionally with an online meeting link. If attendees are included, invitations are sent to them immediately — only do that when the user asked to schedule/invite. Use check_calendar_availability first when no time was given.
create_calendar_event(name: string, startDate: string, endDate: string, attendees?: string[], location?: string, description?: string, addConferencing?: boolean) => { event: EventSummary, invitationsSent?: integer }

// [W] Join an online meeting in the page by meetingId (from list_calendar_events), meeting number or join link. Starts muted with video off by default; the browser handles camera/mic permission.
join_meeting(meetingId: string, startMuted?: boolean, startVideoOff?: boolean) => { meetingId: string, name?: string, status: "joined"|"waiting_room"|"not_started", joinUrl?: string }

// [RUA] Search the user's files, docs, pages and designs by keywords, type, owner or recency (sort=recent with no query lists recent files). Results carry documentId and url, ready for share_document or opening.
search_documents(query?: string, fileType?: "document"|"spreadsheet"|"presentation"|"pdf"|"image"|"design"|"page"|"folder", owner?: string, sharedWithMe?: boolean, modifiedAfter?: string, sort?: "relevance"|"recent", limit?: integer, cursor?: string) => { documents: DocumentSummary[], nextCursor?: string }

// [WA] Create a new private document, spreadsheet, presentation, page or design, optionally with initial text, and open it. Returns documentId for share_document.
create_document(fileType: "document"|"spreadsheet"|"presentation"|"page"|"design", name?: string, text?: string) => { documentId: string, name?: string, url: string }

// [WCA] Grant people access to a document (viewer/commenter/editor) and/or change link sharing; recipients are notified by default. Only call when the user asked to share.
share_document(documentId: string, recipients?: string[], role?: "viewer"|"commenter"|"editor", linkAccess?: "restricted"|"organization"|"anyone_with_link", notify?: boolean, message?: string) => { documentId: string, shareUrl: string, linkAccess?: string, sharedWith?: { email?: string, role?: string }[] }

```

## Entities

```ts
type EmailSummary = { messageId: string, conversationId: string, sender: { name?: string, email: string }, subject: string, snippet?: string, dateReceived: string, isUnread?: boolean, hasAttachment?: boolean }
type EventSummary = { eventId: string, name: string, startDate: string, endDate: string, location?: string, organizer?: string, attendees?: ({ email: string, rsvpResponse?: "RsvpResponseYes"|"RsvpResponseNo"|"RsvpResponseMaybe"|"none" })[], meetingId?: string, joinUrl?: string, eventStatus?: "EventScheduled"|"EventCancelled"|"EventRescheduled"|"EventPostponed" }
type DocumentSummary = { documentId: string, name: string, fileType: "document"|"spreadsheet"|"presentation"|"pdf"|"image"|"design"|"page"|"folder"|"other", author?: string, dateModified?: string, snippet?: string, url: string }
```

## CUJs (optimal paths)

- **Find and read (or summarize) an email** (high, 2 calls): `search_emails({ query: $user.query })` → `get_email({ messageId: $steps.0.messages.0.messageId })`
- **Reply to someone's email** (high, 2 calls): `search_emails({ from: $user.from })` → `reply_to_email({ messageId: $steps.0.messages.0.messageId, body: $user.body })`
- **Send a new email** (high, 1 call): `send_email({ toRecipient: $user.toRecipient, subject: $user.subject, body: $user.body })`
- **Draft an email for the user to review** (medium, 1 call): `create_email_draft({ toRecipient: $user.toRecipient, subject: $user.subject, body: $user.body })`
- **Find a time when everyone is free** (medium, 1 call): `check_calendar_availability({ attendees: $user.attendees, startDate: $user.startDate, endDate: $user.endDate, durationMinutes: $user.durationMinutes })`
- **Schedule a meeting with a video link** (high, 1 call): `create_calendar_event({ name: $user.name, startDate: $user.startDate, endDate: $user.endDate, attendees: $user.attendees, addConferencing: true })`
- **Join my next meeting** (high, 2 calls): `list_calendar_events({ limit: 1 })` → `join_meeting({ meetingId: $steps.0.events.0.meetingId })`
- **Find a file and share it with someone** (medium, 2 calls): `search_documents({ query: $user.query })` → `share_document({ documentId: $steps.0.documents.0.documentId, recipients: $user.recipients })`
- **Create a new document with starter content** (medium, 1 call): `create_document({ fileType: $user.fileType, name: $user.name, text: $user.text })`

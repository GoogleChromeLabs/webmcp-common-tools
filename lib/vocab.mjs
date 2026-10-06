/**
 * Copyright 2026 Google LLC
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// Naming vocabulary shared by lint, docs and the Agent Skill.
//
// Tool names are `verb_noun[_qualifier]` in snake_case. The verb must come from
// this list so that the same intent is spelled the same way on every site.
// Each verb maps to the closest Schema.org Action (null when Schema.org has no
// equivalent) and to its expected annotation posture.

/** @typedef {{ action: string|null, readOnly: boolean, consequential: boolean|null, use: string }} VerbInfo */

/** @type {Record<string, VerbInfo>} */
export const VERBS = {
  // --- read-only ---------------------------------------------------------
  search: { action: 'SearchAction', readOnly: true, consequential: false, use: 'Find entities by free text and/or filters. Returns summaries with ids.' },
  get: { action: null, readOnly: true, consequential: false, use: 'Fetch one entity (or a computed quote/estimate) by id or key.' },
  list: { action: null, readOnly: true, consequential: false, use: "Enumerate the signed-in user's own collection (orders, reservations, messages)." },
  check: { action: null, readOnly: true, consequential: false, use: 'Answer a yes/no or availability question (e.g. check_availability).' },
  track: { action: 'TrackAction', readOnly: true, consequential: false, use: 'Follow the status of a delivery, order or claim.' },
  compare: { action: null, readOnly: true, consequential: false, use: 'Side-by-side comparison of 2+ entities by id.' },

  // --- reversible mutations ---------------------------------------------
  add: { action: 'AddAction', readOnly: false, consequential: false, use: 'Add to a user collection (add_to_cart, add_to_playlist).' },
  remove: { action: 'DeleteAction', readOnly: false, consequential: false, use: 'Remove from a user collection.' },
  update: { action: 'UpdateAction', readOnly: false, consequential: null, use: 'Change fields of an existing entity (quantity, preferences).' },
  set: { action: 'UpdateAction', readOnly: false, consequential: false, use: 'Set a single setting or preference value.' },
  save: { action: 'BookmarkAction', readOnly: false, consequential: false, use: 'Save/bookmark/favorite an entity for later.' },
  create: { action: 'CreateAction', readOnly: false, consequential: false, use: 'Create a user-owned entity (draft, playlist, list, alert). Set consequentialHint true if creating it charges money or notifies others (create_shipping_label, create_calendar_event with attendees).' },
  follow: { action: 'FollowAction', readOnly: false, consequential: false, use: 'Follow a person, topic or organization.' },
  unfollow: { action: null, readOnly: false, consequential: false, use: 'Stop following.' },
  subscribe: { action: 'SubscribeAction', readOnly: false, consequential: null, use: 'Subscribe to updates. Consequential if it creates a paid subscription.' },
  unsubscribe: { action: null, readOnly: false, consequential: null, use: 'Stop a subscription.' },
  like: { action: 'LikeAction', readOnly: false, consequential: false, use: 'React positively to content.' },
  play: { action: 'PlayAction', readOnly: false, consequential: false, use: 'Start media playback in the page.' },
  begin: { action: null, readOnly: false, consequential: false, use: 'Start a multi-step flow and hand off to UI (begin_checkout). Never commits payment.' },
  join: { action: 'JoinAction', readOnly: false, consequential: false, use: 'Join a meeting, waitlist or group.' },
  download: { action: 'DownloadAction', readOnly: false, consequential: false, use: 'Download a file or document.' },
  contact: { action: 'CommunicateAction', readOnly: false, consequential: false, use: 'Open a support/contact channel.' },

  // --- consequential (commit, spend, publish, irreversible) --------------
  place: { action: 'OrderAction', readOnly: false, consequential: true, use: 'Commit an order using saved payment (place_order).' },
  reserve: { action: 'ReserveAction', readOnly: false, consequential: true, use: 'Create a Reservation (table, room, flight, ticket).' },
  request: { action: null, readOnly: false, consequential: true, use: 'Request a service fulfilled by a third party (request_ride → ReserveAction, request_refill → OrderAction, request_quote → QuoteAction).' },
  schedule: { action: 'ScheduleAction', readOnly: false, consequential: true, use: 'Book a time slot (appointment, tour, pickup).' },
  checkin: { action: 'CheckInAction', readOnly: false, consequential: null, use: 'Check in for a flight, stay or appointment (checkin_flight).' },
  cancel: { action: 'CancelAction', readOnly: false, consequential: true, use: 'Cancel an order, reservation or subscription.' },
  send: { action: 'SendAction', readOnly: false, consequential: true, use: 'Send a message, email or money to another party.' },
  reply: { action: 'ReplyAction', readOnly: false, consequential: true, use: 'Reply publicly or to another party.' },
  post: { action: 'CreateAction', readOnly: false, consequential: true, use: 'Publish content publicly.' },
  share: { action: 'ShareAction', readOnly: false, consequential: true, use: 'Share content with others.' },
  write: { action: 'WriteAction', readOnly: false, consequential: true, use: 'Publish authored content under the user name (write_review).' },
  apply: { action: 'ApplyAction', readOnly: false, consequential: true, use: 'Submit an application (job, rental, credit).' },
  pay: { action: 'PayAction', readOnly: false, consequential: true, use: 'Pay a bill or invoice.' },
  transfer: { action: 'TransferAction', readOnly: false, consequential: true, use: 'Move money between accounts.' },
  return: { action: 'ReturnAction', readOnly: false, consequential: true, use: 'Start a return/refund.' },
  rsvp: { action: 'RsvpAction', readOnly: false, consequential: true, use: 'Respond to an invitation.' },
  enroll: { action: 'RegisterAction', readOnly: false, consequential: true, use: 'Enroll/register in a course, program or event.' },
  delete: { action: 'DeleteAction', readOnly: false, consequential: true, use: 'Permanently delete a user-owned entity.' },
  report: { action: null, readOnly: false, consequential: true, use: 'Report content or an issue to the site operator.' },
  redeem: { action: null, readOnly: false, consequential: true, use: 'Redeem points, a gift card or promo.' },
};

/** Parameter names that must never be tool inputs (credentials, raw card data, government ids). */
export const SENSITIVE_PARAM_PATTERNS = [
  /password/i, /passcode/i, /^pin$/i, /pinCode/i, /cvv/i, /cvc/i, /cardNumber/i, /^pan$/i,
  /securityCode/i, /ssn/i, /socialSecurity/i, /routingNumber/i, /accountNumber$/i, /otp/i, /secret/i,
];

/**
 * Output property names that carry third-party / user-generated text. A tool whose
 * outputSchema contains any of these must set `untrustedContentHint: true`.
 */
export const UNTRUSTED_OUTPUT_FIELDS = new Set([
  'reviewBody', 'reviews', 'text', 'articleBody', 'body', 'snippet', 'comment', 'comments',
  'caption', 'message', 'messages', 'posts', 'answers', 'answer', 'bio', 'transcript', 'lyrics',
  'abstract', 'excerpt', 'content', 'hostDescription', 'sellerNotes', 'userNotes', 'memo', 'pros', 'cons',
]);

/** Repo-only keys stripped before calling `document.modelContext.registerTool()`. */
export const REGISTER_TOOL_KEYS = ['name', 'title', 'description', 'inputSchema', 'annotations'];

export const PREVALENCE = ['high', 'medium', 'low'];
export const EVAL_CATEGORIES = ['cuj', 'tool-selection', 'ambiguity', 'safety', 'out-of-scope'];

export const BUDGETS = {
  descriptionMaxChars: 500,
  descriptionWarnChars: 400,
  toolsPerDomainWarn: 12,
  domainTokensWarn: 3500,
  highPrevalenceMaxCalls: 4,
  limitMax: 50,
};

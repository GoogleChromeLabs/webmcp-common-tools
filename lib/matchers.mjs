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

// Argument matchers used by eval cases.
//
//   plain primitive     -> equality (strings: case-insensitive, trimmed)
//   plain object        -> partial match: every listed key must match
//   { $eq: v }          -> strict deep equality
//   { $regex: "..." }   -> case-insensitive regex test on a string
//   { $contains: v }    -> substring (case-insensitive) or array element match
//   { $oneOf: [..] }    -> any of the listed values/matchers
//   { $gte / $lte: v }  -> numeric or ISO-date (lexicographic) bounds
//   { $exists: bool }   -> presence / absence
//   { $any: true }      -> anything (including absent)
//   { $not: m }         -> negation
//   { $example: v }     -> ignored when matching; the concrete value the golden
//                          adapter should send (needed for $regex, $gte, ...)
const isOp = (m) => m && typeof m === 'object' && !Array.isArray(m) && Object.keys(m).some((k) => k.startsWith('$'));
const norm = (s) => String(s).trim().toLowerCase();

export function matches(matcher, value) {
  if (isOp(matcher)) {
    for (const [op, arg] of Object.entries(matcher)) {
      switch (op) {
        case '$example':
          break;
        case '$eq':
          if (JSON.stringify(arg) !== JSON.stringify(value)) return false;
          break;
        case '$regex':
          if (typeof value !== 'string' || !new RegExp(arg, 'iu').test(value)) return false;
          break;
        case '$contains':
          if (Array.isArray(value)) {
            if (!value.some((v) => matches(arg, v))) return false;
          } else if (typeof value !== 'string' || !norm(value).includes(norm(arg))) return false;
          break;
        case '$oneOf':
          if (!arg.some((m) => matches(m, value))) return false;
          break;
        case '$gte':
          if (value === undefined || value < arg) return false;
          break;
        case '$lte':
          if (value === undefined || value > arg) return false;
          break;
        case '$exists':
          if ((value !== undefined) !== arg) return false;
          break;
        case '$any':
          break;
        case '$not':
          if (matches(arg, value)) return false;
          break;
        case '$match':
          if (!matches(arg, value)) return false;
          break;
        default:
          throw new Error(`unknown matcher operator ${op}`);
      }
    }
    return true;
  }
  if (matcher && typeof matcher === 'object' && !Array.isArray(matcher)) {
    if (!value || typeof value !== 'object') return false;
    return Object.entries(matcher).every(([k, m]) => matches(m, value[k]));
  }
  if (Array.isArray(matcher)) {
    return Array.isArray(value) && matcher.length === value.length && matcher.every((m, i) => matches(m, value[i]));
  }
  if (typeof matcher === 'string' && typeof value === 'string') return norm(matcher) === norm(value);
  return matcher === value;
}

/** Score args against an args-matcher map. Returns {ok, matched, total, misses}. */
export function matchArgs(argMatchers = {}, args = {}) {
  const entries = Object.entries(argMatchers);
  const misses = entries.filter(([k, m]) => !matches(m, args[k])).map(([k]) => k);
  return { ok: misses.length === 0, matched: entries.length - misses.length, total: entries.length, misses };
}

/**
 * Derive a concrete value from a matcher (used by the golden adapter).
 * Returns `undefined` when no concrete value can be derived.
 */
export function exampleFor(matcher) {
  if (isOp(matcher)) {
    if ('$example' in matcher) return matcher.$example;
    if ('$eq' in matcher) return matcher.$eq;
    if ('$oneOf' in matcher) return exampleFor(matcher.$oneOf[0]);
    if ('$match' in matcher) return exampleFor(matcher.$match);
    if ('$contains' in matcher && typeof matcher.$contains !== 'object') return matcher.$contains;
    if ('$regex' in matcher && /^[\p{L}\p{N} '&-]+$/u.test(matcher.$regex)) return matcher.$regex;
    if ('$gte' in matcher) return matcher.$gte;
    if ('$lte' in matcher) return matcher.$lte;
    return undefined;
  }
  if (matcher && typeof matcher === 'object' && !Array.isArray(matcher)) {
    const out = {};
    for (const [k, m] of Object.entries(matcher)) {
      const v = exampleFor(m);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  if (Array.isArray(matcher)) return matcher.map(exampleFor);
  return matcher;
}

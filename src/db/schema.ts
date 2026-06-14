// src/db/schema.ts
// Drizzle ORM table definitions for Phase 1: topics, notes, profiles
// Source: RESEARCH.md Pattern 6 (verified from Drizzle ORM docs)
import { sqliteTable, integer, text, index } from 'drizzle-orm/sqlite-core';

/**
 * topics — The topic channel registry.
 * Canonical topic names are stable once created (TOPIC-03, D-09).
 * isNew flag drives the "NEW" badge on first appearance (D-11).
 * Sorted by lastActivityAt DESC for channel list (CHAN-01, D-12).
 */
export const topics = sqliteTable('topics', {
    id: integer('id').primaryKey({ autoIncrement: true }),
    name: text('name').notNull().unique(),                              // Canonical topic name (D-09)
    lastActivityAt: integer('last_activity_at', { mode: 'timestamp' }).notNull(),
    previewText: text('preview_text'),                                  // Latest note preview ~60 chars (D-10)
    recentAuthorIds: text('recent_author_ids'),                         // JSON array of recent pubkeys (D-10)
    isNew: integer('is_new', { mode: 'boolean' }).notNull().default(true), // NEW badge flag (D-11)
}, (t) => [
    index('topics_last_activity_idx').on(t.lastActivityAt),            // Index for CHAN-01 sort
  ]
);

/**
 * notes — Classified Nostr kind 1 events.
 * Each note is assigned to exactly one topic (D-01, D-03).
 * NIP-10 threading fields enable flat indented display (D-13, D-14).
 * rawEvent stored as JSON for re-parsing NIP-10 tags without relay re-fetch.
 */
export const notes = sqliteTable('notes', {
    id: text('id').primaryKey(),                                        // Nostr event ID (hex)
    topicId: integer('topic_id').references(() => topics.id),
    pubkey: text('pubkey').notNull(),
    content: text('content').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
    rootEventId: text('root_event_id'),                                 // NIP-10 thread root
    replyToEventId: text('reply_to_event_id'),                          // NIP-10 direct parent
    replyDepth: integer('reply_depth').notNull().default(0),            // 0=top-level, 1=reply, 2+=nested (D-14)
    rawEvent: text('raw_event').notNull(),                              // JSON stringified NDKEvent
}, (t) => [
    index('notes_topic_created_idx').on(t.topicId, t.createdAt),       // Index for channel feed query (CHAN-02)
    index('notes_root_idx').on(t.rootEventId),                         // Index for thread parent lookups (D-15)
  ]
);

/**
 * profiles — Supplementary author profile cache.
 * NOTE: NDK's NDKCacheAdapterSqlite also caches kind 0 profiles internally.
 * useProfile(pubkey) from ndk-hooks is the primary read path in Phase 1.
 * This table is retained for future cross-topic profile queries (Phase 3+).
 * (RESEARCH.md Open Question 4, resolved)
 */
export const profiles = sqliteTable('profiles', {
  pubkey: text('pubkey').primaryKey(),
  name: text('name'),
  displayName: text('display_name'),
  picture: text('picture'),                                             // URL string
  about: text('about'),
  nip05: text('nip05'),
  cachedAt: integer('cached_at', { mode: 'timestamp' }),
});

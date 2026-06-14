// src/db/client.ts
// Drizzle ORM singleton over expo-sqlite.
// Source: RESEARCH.md Pattern 6 + Drizzle docs (orm.drizzle.team)
//
// IMPORTANT: This is a SEPARATE database from NDK's ndk-cache.db.
// The two SQLite files coexist independently in documentDirectory.
// NEVER pass this db instance to NDKCacheAdapterSqlite.
import { openDatabaseSync } from 'expo-sqlite';
import { drizzle } from 'drizzle-orm/expo-sqlite';
import * as schema from './schema';

// Module-level singleton — openDatabaseSync is synchronous and should only be called once.
// Calling it multiple times with the same name returns the same underlying file but
// wastes handles. The singleton pattern ensures one connection for the app lifetime.
const sqlite = openDatabaseSync('app.db');

export const db = drizzle(sqlite, { schema });

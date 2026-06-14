// src/components/ChannelRow.tsx
// Channel list row — D-10 (avatar strip + name + timestamp + preview) + D-11 (NEW badge).
// Composes existing shadcn/react-native-reusables primitives per CLAUDE.md.
// Avatar strip shows up to 4 recent authors resolved via useProfile.
// NEW badge renders only when channel.isNew is true (dismissed by parent on press).

import React from 'react';
import { Pressable, View } from 'react-native';
import { useProfile } from '@nostr-dev-kit/ndk-hooks';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Text } from '@/components/ui/text';
import { formatRelativeTime } from '@/src/lib/time';

// ── Types ──────────────────────────────────────────────────────────────────────

export interface ChannelRowChannel {
  id: number;
  name: string;
  lastActivityAt: Date;
  previewText: string | null;
  recentAuthorIds: string | null; // JSON-serialised string[]
  isNew: boolean;
}

interface ChannelRowProps {
  channel: ChannelRowChannel;
  onPress: () => void;
}

// ── Author avatar — one circle per pubkey ─────────────────────────────────────
// Renders a single Avatar using useProfile for the picture URL.
// Falls back to pubkey initials when no picture is available.

function AuthorAvatar({ pubkey }: { pubkey: string }) {
  const profile = useProfile(pubkey);
  const initials = pubkey.slice(0, 2).toUpperCase();

  return (
    <Avatar alt="author avatar" className="size-8 border border-white" style={{ marginRight: -6 }}>
      {profile?.picture ? (
        <AvatarImage source={{ uri: profile.picture }} />
      ) : null}
      <AvatarFallback>
        <Text className="text-xs font-semibold text-foreground">{initials}</Text>
      </AvatarFallback>
    </Avatar>
  );
}

// ── ChannelRow ────────────────────────────────────────────────────────────────

export function ChannelRow({ channel, onPress }: ChannelRowProps) {
  // T-03-03: guard malformed JSON with try/catch (threat model)
  let authorIds: string[] = [];
  try {
    if (channel.recentAuthorIds) {
      const parsed = JSON.parse(channel.recentAuthorIds);
      if (Array.isArray(parsed)) {
        authorIds = parsed;
      }
    }
  } catch {
    // malformed JSON — fall back to empty array
    authorIds = [];
  }

  // D-10: cap avatar strip at 4 authors
  const cappedAuthors = authorIds.slice(0, 4);

  return (
    <Pressable
      onPress={onPress}
      className="flex-row items-center px-4 py-3 border-b border-border active:bg-muted"
      accessibilityRole="button"
      accessibilityLabel={`Channel: ${channel.name}`}
    >
      {/* D-10: Avatar strip — overlapping circles, capped at 4 */}
      <View className="flex-row items-center mr-3" style={{ minWidth: cappedAuthors.length > 0 ? 44 : 32 }}>
        {cappedAuthors.length > 0 ? (
          cappedAuthors.map((pubkey) => (
            <AuthorAvatar key={pubkey} pubkey={pubkey} />
          ))
        ) : (
          // Fallback when no authors yet: single placeholder circle
          <Avatar alt="no authors yet" className="size-8 bg-muted">
            <AvatarFallback>
              <Text className="text-xs text-muted-foreground">?</Text>
            </AvatarFallback>
          </Avatar>
        )}
      </View>

      {/* Main content: name + timestamp + preview */}
      <View className="flex-1 min-w-0">
        {/* Top row: topic name + relative timestamp */}
        <View className="flex-row items-center justify-between mb-0.5">
          <Text
            className="text-base font-semibold text-foreground flex-1 mr-2"
            numberOfLines={1}
          >
            {channel.name}
          </Text>

          <View className="flex-row items-center gap-2 shrink-0">
            {/* D-11: NEW badge — shown until tapped */}
            {channel.isNew && (
              <Badge variant="default" className="px-1.5 py-0">
                <Text className="text-[10px] font-bold text-primary-foreground">NEW</Text>
              </Badge>
            )}
            <Text className="text-xs text-muted-foreground">
              {formatRelativeTime(channel.lastActivityAt)}
            </Text>
          </View>
        </View>

        {/* Preview text — one line, truncated ~60 chars */}
        <Text
          className="text-sm text-muted-foreground"
          numberOfLines={1}
        >
          {channel.previewText ?? ''}
        </Text>
      </View>
    </Pressable>
  );
}

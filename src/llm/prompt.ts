// src/llm/prompt.ts
// Classification prompt builder for the on-device LLM topic classifier.
// Source: RESEARCH.md Pattern 4 (Classification Prompt Design), PATTERNS.md src/llm/prompt.ts
//
// Security mitigations (RESEARCH.md Security Domain, T-02-01, T-02-02):
//   - Note content placed AFTER all instructions (prompt injection mitigation)
//   - Note content truncated to 400 chars (DoS / context overflow mitigation)
//   - Null bytes stripped (null-byte injection mitigation)
//   - Registry truncated to last 80 topics (context window budget: n_ctx 1024)

// Registry truncation: last 80 by lastActivityAt DESC (resolved discretion item).
// 80 topics × ~4 tokens each = ~320 tokens. With ~80 token system overhead and
// ~100 tokens for 400-char note content, total input stays under 500 tokens —
// leaves ~500 tokens headroom within n_ctx: 1024.
const MAX_REGISTRY_TOPICS = 80;

/**
 * Build a classification prompt for the Qwen2.5-0.5B-Instruct model.
 *
 * @param noteContent - Raw Nostr note content from relay (untrusted)
 * @param topicRegistry - Current canonical topic names from the topics table
 * @returns Prompt string ending with "TOPIC:" for the LLM to complete
 *
 * Design decisions:
 *   D-05: Specific fine-grained topics (e.g. "Bitcoin Lightning", "AI Coding Tools")
 *   D-07: Pure discovery — registry may be empty on first call
 *   D-08: Full registry in prompt for in-prompt deduplication
 *   D-09: LLM instructed to match canonical names exactly
 */
export function buildClassificationPrompt(
  noteContent: string,
  topicRegistry: string[]
): string {
  // Truncate registry to most recent 80 topics (MAX_REGISTRY_TOPICS)
  // The caller passes topics sorted by lastActivityAt DESC; slice(-80) takes the tail
  // which represents the most recently active topics (D-08, Pitfall 5)
  const registrySlice = topicRegistry.slice(-MAX_REGISTRY_TOPICS);
  const registryList = registrySlice.length > 0
    ? registrySlice.join('\n')
    : '(empty — this is the first note)';

  // Security: strip null bytes and truncate to 400 chars before prompt injection
  // T-02-01 (prompt injection): note content placed AFTER all instructions
  // T-02-02 (DoS): content capped at 400 chars to stay within context window
  const safeContent = noteContent
    .replace(/\0/g, '')
    .slice(0, 400);

  // Note content is placed AFTER all instructions to prevent prompt injection (T-02-01)
  // stop tokens on the completion side prevent any instruction override attempts
  return `You are a topic classifier. Assign the note below to exactly ONE topic.

EXISTING TOPICS:
${registryList}

RULES:
1. If the note fits an existing topic, return EXACTLY that topic name.
2. If no existing topic fits, invent a new specific topic name (2–4 words, e.g. "Bitcoin Lightning", "Nostr Protocol Dev", "AI Coding Tools").
3. Return ONLY the topic name. No explanation. No punctuation. No quotes.

NOTE:
${safeContent}

TOPIC:`;
}

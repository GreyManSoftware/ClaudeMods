/** The person's newest prompt, as typed; null until they send one. */
export type LastMessage = string | null

/** Claude's final answer from each turn since that prompt, oldest first. */
export type Replies = readonly string[]

declare module 'claude-code' {
  interface PluginState {
    'whatnow': { text: LastMessage; replies: Replies }
  }
}

import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

const PANE = 'whatnow'
const message = atom({ plugin: 'whatnow', key: 'text' } as const, null)
const replies = atom({ plugin: 'whatnow', key: 'replies' } as const, [])

/** Prompts typed in the terminal, over Remote Control, and in the desktop app. */
const PERSON: ReadonlySet<string> = new Set(['composer', 'bridge', 'sdk'])
/** The desktop app sends its own notes as `sdk` prompts too, alone or around what the person typed. */
const APP_NOTES =
  /<(system-reminder|side-sessions-event|ci-monitor-event|artifact-view-context|bash-input|bash-stdout|bash-stderr)\b[^>]*>[\s\S]*?<\/\1>/g
const PASTE_TAGS = /<\/?pasted_content\b[^>]*>/g
const PREVIEW_WORDS = 15
/** Background events can add turns for hours after a prompt; this bounds what is kept. */
const MAX_REPLIES = 10

/** What the person wrote themselves; empty when the app wrote the whole prompt. */
const typedText = (text: string) => text.replace(APP_NOTES, '').replace(PASTE_TAGS, '').trim()

/** Keeps the first reply, which answers the message itself, and the newest ones after it. */
const addReply = (list: readonly string[], answer: string) => {
  const all = [...list, answer]

  return all.length > MAX_REPLIES ? [...all.slice(0, 1), ...all.slice(1 - MAX_REPLIES)] : all
}

const preview = (text: string) => {
  const words = text.trim().split(/\s+/)

  return words.length > PREVIEW_WORDS ? `${words.slice(0, PREVIEW_WORDS).join(' ')}…` : words.join(' ')
}

const openPane = async ($: EngineInterface) => {
  await $.ui.open({ id: PANE, title: 'WhatNow?' })
  // A pane left open keeps its old position; a surface that can't move it just stays put.
  await $.ui.scroll({ in: PANE, to: 'start' }).catch(() => undefined)
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'jump',
      description: "Open your last message and Claude's reply, from the start",
      immediate: true,
    })

    return next(e)
  })

  on('command.run', { command: 'jump' }, async $ => {
    await openPane($)

    return {}
  })

  on('prompt.submit', async ($, e, next) => {
    const text = PERSON.has(e.origin.kind) && !e.isMeta && !e.command ? typedText(e.text) : ''

    if (text !== '') {
      await update($, message, () => text, { lasts: 'transcript' })
      await update($, replies, () => [], { lasts: 'transcript' })
    }

    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined && e.answer.trim() !== '') {
      await update($, replies, list => addReply(list, e.answer), { lasts: 'transcript' })
    }

    return next(e)
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Markdown, Text } = $.ui.resolve(e)
    const last = await read($, message)
    const answers = await read($, replies)

    return (
      <Box flexDirection="column" gap="md">
        <Text italic dimColor>
          {last ?? 'Your next message will show here.'}
        </Text>
        {last !== null && answers.length === 0 && <Text dimColor>No reply yet.</Text>}
        {answers.length > 0 && <Markdown text={answers.join('\n\n---\n\n')} />}
      </Box>
    )
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const last = await read($, message)

    if (last === null || e.props.hasSurvey) {
      return next(e)
    }

    const { Box, Button, Text } = $.ui.resolve(e)

    return (
      <Box gap="sm" justifyContent="space-between">
        <Text dimColor italic maxLines={1}>
          {preview(last)}
        </Text>
        <Button key="open" label="Open" onPress={() => openPane($)} />
      </Box>
    )
  })

  // Rows stack in load order, which puts this one on the wrong side of the others: move it to the other end.
  on('ui.render', { component: 'AbovePromptList' }, ($, e, next) => {
    const { rows } = e.props
    const own = rows.filter(row => row.plugin === 'whatnow')
    const others = rows.filter(row => row.plugin !== 'whatnow')
    const isFirst = rows[0]?.plugin === 'whatnow'

    return next({ ...e, props: { ...e.props, rows: isFirst ? [...others, ...own] : [...own, ...others] } })
  })
}

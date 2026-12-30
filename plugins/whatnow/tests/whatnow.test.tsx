import { expect, test } from 'claude-code/testing'

const BAND = {
  plugin: 'whatnow',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 10,
    bodyColumns: 80,
    scroll: { offset: 0, bodyRows: 10 },
    view: {},
  },
} as const

const PANE = {
  plugin: 'whatnow',
  component: 'Pane',
  requestId: 'whatnow',
  props: {
    title: 'WhatNow?',
    isFocused: false,
    bodyColumns: 60,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 20 },
    view: {},
  },
} as const

const typed = (text: string) => ({ text, wait: false, origin: { kind: 'sdk' } }) as const
const ended = (answer: string, agentId?: string) =>
  ({ answer, durationMs: 1, isAborted: false, turnId: 't', reason: 'answer', ...(agentId && { agentId }) }) as const

for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
  test(`the pane shows the message and the replies to it on ${surface}`, async ($, on) => {
    on('prompt.submit', (_, e) => ({ text: e.text }))
    on('turn.complete', (_, e) => ({ text: e.answer }))

    await $.prompt.submit(typed('old question'))
    await $.turn.complete(ended('old answer'))
    await $.prompt.submit(typed('find the portal'))
    await $.prompt.submit({ text: 'agent report', wait: false, origin: { kind: 'peer' } })
    const ui = await $.ui.mount({ ...PANE, surface })
    expect(await ui.find({ type: 'Text', text: /No reply yet/ })).toBeDefined()

    await $.turn.complete(ended('subagent answer', 'a1'))
    await $.turn.complete(ended('first answer'))
    await $.turn.complete(ended('second answer'))
    expect((await ui.find({ type: 'Text', text: /portal/ }))?.text).toBe('find the portal')
    expect((await ui.find({ type: 'Markdown' }))?.props.text).toBe('first answer\n\n---\n\nsecond answer')
    await ui.unmount()
  })
}

test("the app's own notes don't replace the message", async ($, on) => {
  const note = '<system-reminder>\nThe session "Worker" finished a turn.\n</system-reminder>'
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('turn.complete', (_, e) => ({ text: e.answer }))

  await $.prompt.submit(typed(`${note}\n\nfix the <b>login</b> page\n<pasted_content id="1">log line</pasted_content>`))
  await $.turn.complete(ended('fixed it'))
  await $.prompt.submit(typed(`${note}\n<side-sessions-event>\nWorker is idle.\n</side-sessions-event>`))
  await $.prompt.submit(typed('<bash-input>ls</bash-input><bash-stdout>a</bash-stdout><bash-stderr></bash-stderr>'))

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /login/ }))?.text).toBe('fix the <b>login</b> page\nlog line')
  expect((await ui.find({ type: 'Markdown' }))?.props.text).toBe('fixed it')
  await ui.unmount()
})

test('a long run of replies keeps the first and the newest', async ($, on) => {
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('turn.complete', (_, e) => ({ text: e.answer }))

  await $.prompt.submit(typed('go'))
  for (let i = 1; i <= 13; i++) {
    await $.turn.complete(ended(`r${i}`))
  }

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const text = (await ui.find({ type: 'Markdown' }))?.props.text
  expect(text).toBe(['r1', 'r5', 'r6', 'r7', 'r8', 'r9', 'r10', 'r11', 'r12', 'r13'].join('\n\n---\n\n'))
  await ui.unmount()
})

test('the button and /jump both open the pane', async ($, on) => {
  const opened: string[] = []
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('command.register', () => ({ value: { command: 'jump' } }))
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('ui.open', (_, e) => {
    opened.push(e.id)
    return { value: { isPlaced: true } }
  })

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.prompt.submit(typed('hello'))
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  await ui.press({ key: 'open' })
  await $.command.run({
    command: 'jump',
    args: '',
    origin: { kind: 'sdk' },
    presentation: { isFullscreen: false, columns: 80 },
  })
  expect(opened).toEqual(['whatnow', 'whatnow'])
  await ui.unmount()
})

test('the row shows the first 15 words, in italics', async ($, on) => {
  const words = Array.from({ length: 20 }, (_, i) => `w${i + 1}`)
  on('prompt.submit', (_, e) => ({ text: e.text }))

  await $.prompt.submit(typed(words.join(' ')))
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  const shown = await ui.find({ type: 'Text', text: /w1/ })
  expect(shown?.text).toBe(`${words.slice(0, 15).join(' ')}…`)
  expect(shown?.props.italic).toBe(true)
  await ui.unmount()
})

for (const [from, to] of [
  [['usage-band', 'whatnow'], ['whatnow', 'usage-band']],
  [['whatnow', 'usage-band'], ['usage-band', 'whatnow']],
] as const) {
  test(`swaps ${from.join(' over ')}`, async ($, on) => {
    let settled: string[] = []
    on('ui.render', { component: 'AbovePromptList' }, ($, e) => {
      settled = e.props.rows.map(row => row.plugin)
      const { Text } = $.ui.resolve(e)

      return <Text>band</Text>
    })

    const ui = await $.ui.mount({
      plugin: 'whatnow',
      component: 'AbovePromptList',
      surface: 'desktop',
      props: { ...BAND.props, rows: from.map(plugin => ({ plugin, tree: null })) },
    } as never)
    expect(settled).toEqual([...to])
    await ui.unmount()
  })
}

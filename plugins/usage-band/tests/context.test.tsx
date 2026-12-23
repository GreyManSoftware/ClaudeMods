import { expect, mock, test } from 'claude-code/testing'
import type { SessionContextUsage } from 'claude-code'

const BAND = {
  plugin: 'usage-band',
  component: 'AbovePrompt',
  surface: 'desktop',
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

// Only the window the breakdown measures against matters to the mod; the rest of its shape is filler.
const breakdown = (rawMaxTokens: number) =>
  ({ rawMaxTokens, maxTokens: rawMaxTokens, totalTokens: 0, categories: [] }) as unknown as SessionContextUsage['breakdown']

const CASES: readonly { name: string; context: SessionContextUsage; shows: string }[] = [
  {
    name: 'a smaller auto-compact window sets the percentage, not the model window',
    context: { tokens: 280_000, window: 1_000_000, percent: 28, breakdown: breakdown(400_000) },
    shows: '70%',
  },
  {
    name: 'an auto-compact window as large as the model window changes nothing',
    context: { tokens: 280_000, window: 1_000_000, percent: 28, breakdown: breakdown(1_000_000) },
    shows: '28%',
  },
  {
    name: 'without a breakdown the model window is used',
    context: { tokens: 280_000, window: 1_000_000, percent: 28 },
    shows: '28%',
  },
  {
    name: 'without a token count the percentage is unknown',
    context: { window: 1_000_000, breakdown: breakdown(400_000) },
    shows: '?%',
  },
]

for (const { name, context, shows } of CASES) {
  test(name, async ($, on) => {
    mock.clock(on)
    mock.store(on)
    const asked: unknown[] = []
    on('session.usage', (_, e) => {
      asked.push(e.breakdown)
      return { value: { startedAt: 0, context, rateLimits: [] } }
    })
    on('session.start', (_, e) => ({ cwd: e.cwd }))

    await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
    const ui = await $.ui.mount(BAND)

    // With no rate limits and no turn yet, context is the only percentage drawn.
    expect((await ui.find({ type: 'Text', text: /%$/ }))?.text).toBe(shows)
    expect(asked[0]).toBe('summary')
    await ui.unmount()
  })
}

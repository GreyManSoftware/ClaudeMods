import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, SessionContextUsage } from 'claude-code'

import type { Limit, SharedLayout, SharedLimits, Snapshot, Variant } from '../types'

const snapshot = atom({ plugin: 'usage-band', key: 'snapshot' } as const, null)
const now = atom({ plugin: 'usage-band', key: 'now' } as const, 0)
const variant = atom({ plugin: 'usage-band', key: 'variant' } as const, 'compact')
const isHidden = atom({ plugin: 'usage-band', key: 'isHidden' } as const, false)

const VARIANTS: readonly Variant[] = ['compact', 'heat', 'bars', 'chips', 'detailed']

type Level = 'success' | 'warning' | 'error' | 'subtle'

const label = (kind: string): string => {
  if (kind === 'five_hour') return 'Session'
  if (kind === 'seven_day') return 'Week'
  if (kind === 'spend_limit') return 'Spend'
  // Per-model weekly windows, e.g. seven_day_opus.
  const rest = kind.replace(/^seven_day_?/, '').replace(/_/g, ' ')
  return kind.startsWith('seven_day') ? `Week ${rest.charAt(0).toUpperCase()}${rest.slice(1)}` : kind
}

// Usage: low under 50%, medium 50-79%, high from 80%.
const level = (pct: number | undefined): Level =>
  pct === undefined ? 'subtle' : pct >= 80 ? 'error' : pct >= 50 ? 'warning' : 'success'

// Cache hit rate runs the other way: high is good.
const hitLevel = (pct: number | undefined): Level =>
  pct === undefined ? 'subtle' : pct >= 80 ? 'success' : pct >= 50 ? 'warning' : 'error'

const bar = (pct: number, width: number): string => {
  const filled = Math.max(0, Math.min(width, Math.round((pct / 100) * width)))
  return '█'.repeat(filled) + '░'.repeat(width - filled)
}

const tokens = (n: number | undefined): string =>
  n === undefined ? '?' : n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : `${n}`

const span = (ms: number): string => {
  const m = Math.max(0, Math.round(ms / 60_000))
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  if (h < 48) return `${h}h ${m % 60}m`
  return `${Math.floor(h / 24)}d ${h % 24}h`
}

const resetsIn = (limit: Limit, at: number): string =>
  limit.resetsAt ? `resets in ${span(Date.parse(limit.resetsAt) - at)}` : ''

// Share of the last turn's prompt tokens the cache served.
const hitRate = (snap: Snapshot): number | undefined => {
  const read = snap.lastCacheRead ?? 0
  const total = read + (snap.lastCacheWrite ?? 0) + (snap.lastInput ?? 0)
  return total > 0 ? Math.round((read / total) * 100) : undefined
}

const hitText = (pct: number | undefined): string => (pct === undefined ? '—' : `${pct}% hit`)

// The window that fills up is the auto-compact one, which can be smaller than the model's. Only the breakdown
// has it; without one, the model's window is the best there is.
const windowOf = (context: SessionContextUsage): number => {
  const compactAt = context.breakdown?.rawMaxTokens
  return compactAt !== undefined && Number.isFinite(compactAt) && compactAt > 0 ? compactAt : context.window
}

// `context.percent` is measured against the model's window, so the share is worked out here instead.
const percentOf = (used: number | undefined, window: number): number | undefined =>
  used === undefined || !(window > 0) ? undefined : Math.min(100, Math.round((used / window) * 100))

// Rate limits arrive only with a session's own API responses, so an idle session's go stale. A session that
// just got a reply shares its reading through $.store, and every session shows whichever reading is newest.
async function refresh($: EngineInterface, startedAt: number, fromResponse?: Partial<Snapshot>) {
  // A summary breakdown is estimated locally: it sends no token-count requests.
  const usage = await $.session.usage({ breakdown: 'summary' })
  const contextWindow = windowOf(usage.context)
  const at = await $.clock.now()
  const own: Limit[] = usage.rateLimits.map(l => ({ kind: l.kind, percentUsed: l.percentUsed, resetsAt: l.resetsAt }))

  if (fromResponse && own.length > 0) {
    const reading: SharedLimits = { at, limits: own }
    await $.store.set('limits', reading)
  }
  const shared = (await $.store.get('limits')) as SharedLimits | undefined

  await update($, snapshot, prev => {
    const ownAt = fromResponse ? at : prev?.limitsAt ?? 0
    const isSharedNewer = shared !== undefined && shared.at > ownAt
    return {
      ...(prev ?? { limits: [], contextWindow }),
      ...fromResponse,
      contextPercent: percentOf(usage.context.tokens, contextWindow),
      contextTokens: usage.context.tokens,
      contextWindow,
      limits: isSharedNewer ? shared.limits : own,
      limitsAt: isSharedNewer ? shared.at : ownAt,
      costUsd: usage.cost?.usd,
    }
  })

  // Every session starts compact; a layout picked in any open session after this one started is followed.
  const picked = (await $.store.get('layout')) as SharedLayout | undefined
  if (picked && picked.at > startedAt && VARIANTS.includes(picked.variant)) {
    await update($, variant, () => picked.variant)
  }

  await update($, now, () => at)
}

export const register: Register = on => {
  let tick: { cancel: () => void } | undefined
  let startedAt = 0

  on('session.start', async ($, e, next) => {
    const result = await next(e)
    startedAt = await $.clock.now()
    await update($, variant, () => 'compact')
    await refresh($, startedAt)
    tick?.cancel()
    // Picks up other sessions' readings and layout choice; the summary breakdown makes no API calls.
    tick = $.clock.every(60_000, () => void refresh($, startedAt))
    return result
  })

  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    // Subagents run on their own caches; only the main loop's matters here.
    if (e.agentId === undefined && e.usage) {
      await refresh($, startedAt, {
        lastCacheRead: e.usage.cache_read_input_tokens,
        lastCacheWrite: e.usage.cache_creation_input_tokens,
        lastInput: e.usage.input_tokens,
        model: e.usage.model,
      })
    }
    return result
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const snap = await read($, snapshot)
    if (e.props.hasSurvey || snap === null || (await read($, isHidden))) {
      return next(e)
    }

    const { Box, Button, Text } = $.ui.resolve(e)
    const at = (await read($, now)) || (await $.clock.now())
    const v = await read($, variant)
    const ctx = snap.contextPercent
    const hit = hitRate(snap)

    const controls = (
      <Box key="controls" flexDirection="row" gap={1}>
        <Button
          key="layout"
          plain
          dimColor
          label={`◐ ${v}`}
          onPress={async () => {
            const nextVariant = VARIANTS[(VARIANTS.indexOf(v) + 1) % VARIANTS.length] ?? 'compact'
            await update($, variant, () => nextVariant)
            const layout: SharedLayout = { variant: nextVariant, at: await $.clock.now() }
            await $.store.set('layout', layout)
          }}
        />
        <Button key="hide" plain dimColor label="✕" onPress={() => update($, isHidden, () => true)} />
      </Box>
    )

    if (v === 'heat') {
      // Solid colour blocks: the fill is the level, so it reads at a glance.
      const block = (key: string, name: string, value: string, color: Level) => (
        <Box key={key} flexDirection="row">
          <Text backgroundColor={color} color="inverseText" bold>
            {` ${name} ${value} `}
          </Text>
        </Box>
      )
      return (
        <Box flexDirection="row" justifyContent="space-between" alignItems="center">
          <Box flexDirection="row" gap={1} flexWrap="wrap">
            {block('ctx', 'Context', `${ctx ?? '?'}%`, level(ctx))}
            {snap.limits.map(l => block(l.kind, label(l.kind), `${l.percentUsed}%`, level(l.percentUsed)))}
            {block('cache', 'Cache', hitText(hit), hitLevel(hit))}
          </Box>
          {controls}
        </Box>
      )
    }

    if (v === 'compact') {
      return (
        <Box flexDirection="row" justifyContent="space-between">
          <Box flexDirection="row" gap={1}>
            <Text dimColor>Context</Text>
            <Text color={level(ctx)}>{ctx ?? '?'}%</Text>
            {snap.limits.map(l => (
              <Box key={l.kind} flexDirection="row" gap={1}>
                <Text dimColor>· {label(l.kind)}</Text>
                <Text color={level(l.percentUsed)}>{l.percentUsed}%</Text>
              </Box>
            ))}
            <Text dimColor>· Cache</Text>
            <Text color={hitLevel(hit)}>{hitText(hit)}</Text>
          </Box>
          {controls}
        </Box>
      )
    }

    if (v === 'bars') {
      const row = (key: string, name: string, pct: number, color: Level, tail: string) => (
        <Box key={key} flexDirection="row" gap={1}>
          <Text dimColor>{name.padEnd(12)}</Text>
          <Text color={color} mono>{bar(pct, 20)}</Text>
          <Text color={color} tabular>{tail}</Text>
        </Box>
      )
      return (
        <Box flexDirection="column">
          <Box flexDirection="row" justifyContent="space-between">
            {row('ctx', 'Context', ctx ?? 0, level(ctx), `${ctx ?? '?'}% · ${tokens(snap.contextTokens)}/${tokens(snap.contextWindow)}`)}
            {controls}
          </Box>
          {snap.limits.map(l => row(l.kind, label(l.kind), l.percentUsed, level(l.percentUsed), `${l.percentUsed}% · ${resetsIn(l, at)}`))}
          {row('cache', 'Cache', hit ?? 0, hitLevel(hit), hitText(hit))}
        </Box>
      )
    }

    if (v === 'chips') {
      const chip = (key: string, name: string, value: string, color: Level) => (
        <Box key={key} borderStyle="round" borderColor={color} paddingX={1} flexDirection="row" gap={1}>
          <Text dimColor>{name}</Text>
          <Text color={color} bold>{value}</Text>
        </Box>
      )
      return (
        <Box flexDirection="row" justifyContent="space-between" alignItems="center">
          <Box flexDirection="row" gap={1} flexWrap="wrap">
            {chip('ctx', 'Context', `${ctx ?? '?'}%`, level(ctx))}
            {snap.limits.map(l => chip(l.kind, label(l.kind), `${l.percentUsed}%`, level(l.percentUsed)))}
            {chip('cache', 'Cache', hitText(hit), hitLevel(hit))}
          </Box>
          {controls}
        </Box>
      )
    }

    // detailed
    return (
      <Box flexDirection="column">
        <Box flexDirection="row" justifyContent="space-between">
          <Box flexDirection="row" gap={1}>
            <Text dimColor>Context</Text>
            <Text color={level(ctx)}>
              {ctx ?? '?'}% ({tokens(snap.contextTokens)} of {tokens(snap.contextWindow)})
            </Text>
            {snap.model ? <Text dimColor>· {snap.model}</Text> : null}
            {snap.costUsd !== undefined ? <Text dimColor>· ${snap.costUsd.toFixed(2)} this session</Text> : null}
          </Box>
          {controls}
        </Box>
        <Box flexDirection="row" gap={2} flexWrap="wrap">
          {snap.limits.map(l => (
            <Box key={l.kind} flexDirection="row" gap={1}>
              <Text dimColor>{label(l.kind)}</Text>
              <Text color={level(l.percentUsed)}>{l.percentUsed}%</Text>
              <Text dimColor>{resetsIn(l, at)}</Text>
            </Box>
          ))}
        </Box>
        <Box flexDirection="row" gap={1}>
          <Text dimColor>Cache, last turn</Text>
          <Text color={hitLevel(hit)}>{hitText(hit)}</Text>
          {snap.lastCacheRead !== undefined ? (
            <Text dimColor>
              · {tokens(snap.lastCacheRead)} read, {tokens(snap.lastCacheWrite)} written, {tokens(snap.lastInput)} uncached
            </Text>
          ) : null}
        </Box>
      </Box>
    )
  })
}

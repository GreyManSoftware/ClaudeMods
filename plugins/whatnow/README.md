# WhatNow?

Install, at the prompt of a terminal session:

```
/plugin install whatnow --marketplace GreyManSoftware/ClaudeMods
```

In the desktop app, or for other ways to install, see the [repository README](../../README.md#install).

Shows the first 15 words of your last message in a row above the prompt box, so you can see what you asked while
Claude works. **Open**, or `/jump`, opens a side pane with the whole message and Claude's replies to it, from the start.

- Only messages you send count: slash commands, messages from other agents and the desktop app's own notes (such as
  "a session finished a turn") are ignored, and notes the app adds around your message are left out.
- The pane keeps the final answer of each turn since that message: up to 10, the first and the latest nine.
- With other mods' rows above the prompt, this one swaps ends: it moves to the opposite end from where it loaded.
  The position is relative, so it can differ between machines.

Tested on Claude Code 2.1.358.

## Files

- `.claude-plugin/plugin.json`: manifest.
- `hooks/hooks.json`: points the engine at the hooks module.
- `hooks/register.tsx`: the mod. Keeps your message on `prompt.submit` and the replies on `turn.complete`, registers
  `/jump` on `session.start`, and draws on `ui.render` for `AbovePrompt`, `AbovePromptList` and its own `Pane`.
- `types/index.d.ts`: the `$.state` contract for the values it keeps.
- `tests/whatnow.test.tsx`: pane, app note, reply limit, button, preview and row order tests; run
  `claude plugin test plugins/whatnow`.

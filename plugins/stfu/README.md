# stfu

An output style for Claude Code. Claude works quietly instead of narrating each step, then ends the turn with a short
summary:

- what changed, and why
- discoveries or breakages that led to a decision
- anything that needs you, or that was skipped or not checked

Errors, failed tests, security warnings and approval requests are never shortened, and you still get full detail
whenever you ask for it.

## Install

```bash
claude plugin marketplace add GreyManSoftware/ClaudeMods
```

```bash
claude plugin install stfu@claude-mods --scope user
```

## Turn it on

Installing only makes the style available. After a restart or `/reload-plugins`, choose it with:

```
/output-style stfu:stfu
```

In the desktop app, choose it under **Output style** in the menu by the session title. Choose another style there to
turn it off.

## Change it

The whole style is one file, [`output-styles/stfu.md`](output-styles/stfu.md). To make your own version, copy it to
`~/.claude/output-styles/`, change its `name`, edit it, and restart.

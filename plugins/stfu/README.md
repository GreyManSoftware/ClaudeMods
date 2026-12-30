# stfu

Your agent giving you its life story? Won't shut up? Can't wait to spend a billion output tokens on shit you won't even read? **Get them to stfu!**

`stfu` is a Claude Code output style. It cuts the running commentary and asks Claude to finish with a short summary of

- what changed and why
- what broke or influenced a decision
- anything that needs your input or still needs checking

The style tells Claude to report errors, failed tests, security warnings and approval requests in full.
Want the long version? Just ask.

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

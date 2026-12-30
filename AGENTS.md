# Agent guide

This Claude Code marketplace lists hook-module UI plugins and output styles. Read this before installing,
using or changing a plugin.

## Using a mod

- Install: `claude plugin marketplace add GreyManSoftware/ClaudeMods`, then
  `claude plugin install <mod>@claude-mods --scope user`. User scope applies to every new session; already-open
  sessions need `/reload-plugins` or an app restart.
- Check what is installed and where it is read from: `claude plugin list`.
- Turn one off without uninstalling: set `"enabledPlugins": { "<mod>@claude-mods": false }` in
  `~/.claude/settings.json`, or `claude plugin uninstall <mod>@claude-mods` to remove it.
- UI plugins use hooks to draw bands, panes or status entries. Output styles use Markdown files under
  `output-styles/` and need no hooks. Follow the plugin's README to select a style after installation.

## Changing or adding a mod

- One folder per mod under `plugins/<mod>/`, laid out as in the root README, and one entry for it in
  `.claude-plugin/marketplace.json` (`"source": "./plugins/<mod>"`). The folder name, the manifest `name` and the
  marketplace entry `name` match.
- Load the `plugin-authoring` skill before writing hooks code: it points at this engine build's API types
  (`claude-code.d.ts`) and examples. Grep the types for the event or `$` call you need rather than guessing.
- Values kept in `$.state` are declared in `types/index.d.ts` under the mod's name, and the manifest names that
  file in `"types"`.
- Pass `$` only to functions declared at the top level of the module; the validator rejects it otherwise.
- Bump `version` in the mod's `plugin.json` for every change users should receive.
- Before committing: `claude plugin validate plugins/<mod>` (and `claude plugin validate .` for the marketplace)
  must pass. Do not commit `plugins/<mod>/.claude-plugin/types/`; the engine generates it (it is git-ignored).
- Never commit secrets, personal email addresses or machine-specific paths.

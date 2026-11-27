# hyper-filter

Press **Ctrl+Alt+F** in Hyper to open a live filter over the terminal buffer (output and earlier commands).

- Search syntax: `a | b` = OR, `a & b` = AND (`&` binds tighter: `a & b | c` = `(a AND b) OR c`), `!a` excludes a term. Terms may contain spaces (`connection refused`). Escape with a backslash: `\|`, `\&`, `\!`, `\\`.
- Toggle buttons: **Aa** match case, **W** whole words, **.\*** regex (the whole box is then one normal regex; `W` still applies). Button states and the ▲/▼ counts persist; the search text is cleared each time the filter opens.
- Matching keywords are **highlighted** in every shown line.
- **▲ / ▼** boxes: lines of context above / below each hit.
- Hidden stretches appear as `...v +10 | 37 hidden lines | ...^ +10`. Click `...v` to reveal more lines under the hit above, `...^` for lines above the hit below, or the middle text to reveal the whole gap. Only that spot expands.
- The filter panel fills the top of the pane; the last few terminal rows (`terminalRows`) stay visible below it, so you can click there and keep typing commands as normal. Esc closes the panel only when the filter box has focus.
- Live: new output is filtered as it arrives (stays pinned to bottom unless you scroll up).
- Hotkey: closed -> opens; focus in the terminal strip -> jumps to the filter box; focus in the filter -> closes. `Esc` in the filter also closes. Double-click a line to close the filter and jump to it in the terminal.
- Selecting text before pressing the hotkey prefills the filter with it.

## Install (Windows)

Local (from this repo): run `.\install.ps1` (links the plugin folder to the repo; `-Copy` copies instead), then add to `%APPDATA%\Hyper\.hyper.js`:

```js
localPlugins: ['hyper-filter'],
```


## Changing the key binding

Hyper has no settings GUI; its settings are `%APPDATA%\Hyper\.hyper.js` (Hyper menu: Edit > Preferences opens it). Set the hotkey there, inside `config:`:

```js
hyperFilter: { hotkey: 'ctrl+shift+f' }              // one binding
hyperFilter: { hotkey: ['ctrl+shift+f', 'alt+f'] }   // several
```

Format: modifiers `ctrl`, `shift`, `alt`, `cmd`/`meta` plus one key, joined by `+`. Restart or reload Hyper after changing it. Avoid keys Hyper already uses (e.g. Ctrl+Shift+R is its reload).

## Config (optional, in `.hyper.js` `config:`)

```js
hyperFilter: {
  hotkey: 'ctrl+alt+f',
  terminalRows: 5,       // terminal rows kept visible below the filter panel
  expandStep: 10,        // lines per click on ...v / ...^
  contextBefore: 2,
  contextAfter: 2,
  caseSensitive: false,  // initial Aa / W / .* states (saved choices override these)
  wholeWord: false,
  regex: false,
  followOutput: true,
  refreshMs: 120,
  highlightColor: '#ffd33d',
  highlightTextColor: '#000000',
}
```

Notes: reads xterm's scrollback buffer (so limited by Hyper's `scrollback` setting); colors from the original output are not preserved in the filtered view.

## Publishing (npm / Hyper plugin registry)

Hyper discovers plugins on npm by the `hyper`/`hyperterm` keywords (already in `package.json`). To publish:
1. Add `repository`, `author` and `homepage` to `package.json`, and check the name is free: `npm view hyper-filter`.
2. `npm test`, then `npm publish`.
3. Users then add `plugins: ['hyper-filter']` to `.hyper.js` (or run `hyper i hyper-filter`).
4. Optionally open a PR to add it to the `awesome-hyper` list.

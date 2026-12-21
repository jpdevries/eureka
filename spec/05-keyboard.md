# 05. Keyboard

Status: draft. The binding table is normative data in
[`data/keymap.json`](data/keymap.json); this document states the rules
around it.

## 1. Bindings

- **KEY-A1** Implementations MUST import `data/keymap.json` and honour
  every binding whose `when` condition holds. Hosts MAY override
  individual bindings through configuration; an override replaces the
  `keys` array for that action.
- **KEY-A1a** A row-scoped host action (01 CON-12a) MAY carry `keys`,
  its shortcut slot: chords in the keymap's notation that fire while the
  row (or a control in its toolbar) has focus and the action applies to
  that row's entry, like KEY-20..23, and activate the action for that one
  entry. A chord equal to any built-in binding's chord (in either scope,
  after host overrides; `Mod` counts as both Control and Meta), to `Tab`,
  or to a chord an earlier host action took is dropped with a console
  warning naming the action and the binding it collides with; the
  action's other chords and its button stay. Bulk-only actions take no
  keys (a warning if given). Host shortcuts are part of the keymap the
  instance runs on, so they carry hints and `aria-keyshortcuts` (02
  HTML-96) and appear in the shortcuts reference (KEY-A5) under "With an
  item focused", after the built-in row bindings, described by the
  action's label.
- **KEY-A2** Instance-scoped bindings fire only when focus is inside the
  instance root. Row-scoped bindings fire only when a listing row, or a
  control inside its actions toolbar, has focus. Nothing is bound on
  `document` or `window`. v2 bound every shortcut globally through
  Mousetrap and additionally bound Enter, Backspace, Alt+Space and Ctrl+R
  once per mounted row; v3 binds once per instance.
- **KEY-A3** Bindings MUST NOT fire while focus is in a text input,
  textarea, contenteditable or `<select>`, except `Escape` and the
  explicit `focusFilter` chord.
- **KEY-A4** The v2 Control-based chords (`ctrl+f`, `ctrl+n`, `ctrl+u`,
  `ctrl+r`, `ctrl+shift+n`) collide with browser commands on Windows and
  Linux. v3 defaults move them to `Alt+Shift` and `F2` as listed in the
  data file. A host MAY restore the v2 chords for macOS-only audiences.
- **KEY-A5** A shortcuts reference MUST be reachable from the UI and
  generated from the same data file, so overrides (KEY-A1) show up in it.
  v3: the `?` binding (KEY-15, not in text fields) and a "Keyboard
  Shortcuts" button (keyboard icon) beside the "Media Content" heading open a dialog (02 HTML-95) listing
  every active binding under "Anywhere in the browser" and "With an item
  focused", with the toolbar movement of KEY-B2 appended, and the tree's
  keys (KEY-B13) under "In the directory tree"; bindings for
  features the host turned off, and `when`-conditional bindings whose
  condition does not hold, are left out. The welcome notification ends
  with "Press ? for keyboard shortcuts." Controls with a binding also show
  it inline (02 HTML-96). Modifier names follow the platform (Option on a
  Mac).

## 2. Focus management

- **KEY-B1** The listing rows form one tab stop with a roving tabindex
  (02 HTML-63). ArrowDown/ArrowUp move between rows, Home/End to the
  first/last row, PageDown/PageUp by a page (KEY-B1b). Moving focus to a row updates the focused item in
  state (and therefore the path bar and the Choose button). This is the
  WAI-ARIA grid pattern, so the listing is exposed as a grid at Level 1+
  (HTML-60) and carries a one-sentence description of these keys. v2 gave
  every row `tabindex="0"`; v3 trades Tab-per-row for the arrow keys so a
  5,000-item listing stays one stop. In a windowed listing (10 PERF-12)
  Home and End reach the first and last item even when their rows are not
  rendered yet: the element renders that block, then focuses the row.
- **KEY-B1a** In the thumb, grid and masonry modes the rows are drawn
  in two dimensions, so all four arrow keys move, by what is drawn
  rather than by DOM order: ArrowUp/ArrowDown (KEY-25/26) to the nearest
  tile above or below that overlaps the focused tile's column,
  ArrowLeft/ArrowRight (KEY-33/32) to the nearest tile beside it,
  preferring the one whose middle is closest to the focused tile's (so
  moving across a masonry layout keeps its height). At an edge the key
  does nothing, as in the ARIA grid pattern; Home/End still go to the
  first/last item in sort order. Directions are visual, so they need no
  mirroring under `dir="rtl"`. ArrowRight therefore does not enter a
  row toolbar in these modes (there is none; HTML-71 puts the actions
  in the row menu, KEY-29), and the shortcuts reference (KEY-A5) lists
  KEY-32/33 instead of the toolbar movement. Through 3.0.0-alpha.1 the
  tiles kept the table's Up/Down-by-DOM-order movement: in masonry's
  column fallback (04 LAY-34) that walked down one column and jumped to
  the top of the next, in grid ArrowDown moved sideways, and
  ArrowLeft/ArrowRight did nothing (found in VQA, multiple choice in
  masonry).
- **KEY-B1b** PageDown and PageUp (KEY-25a/26a) on a row move focus by one
  page of the listing's scroller: the lines of the focused row's pitch that
  fit it, times the items on the focused row's line (one in table and
  list), and the listing scrolls the distance the focus moved, so the
  focused item keeps its place on screen and what was under it is the next
  page (the ARIA grid pattern's Page keys). At the first or last item
  nothing moves; in a windowed listing (10 PERF-12c) the target's block is
  rendered first. From the rest of the instance (the toolbar, the filter,
  the heading) PageUp, PageDown, Home and End page the listing body while
  it scrolls on its own (04 LAY-12), by a page and to its ends, as the same
  keys page a page: in the wide frame the page does not scroll, so without
  this a keyboard user had no way to page the listing from outside it. A
  text field's or a select's own use of Home and End (and a select's of the
  Page keys), a part that scrolls on its own (the tree) and every key while
  the page or a host's box around the instance is what scrolls the listing
  are left to the browser. The shortcuts reference (KEY-A5) lists the two
  row bindings. Through 3.0.0-alpha.10 the Page keys were the browser's,
  which in the wide frame paged the listing body only from a focused row
  or its toolbar, without moving the focus.
- **KEY-B2** From a focused row, Tab moves into that row's actions
  toolbar (when visible), then out of the listing. The toolbar is a single
  tab stop with a roving tabindex: ArrowLeft/ArrowRight move between its
  controls (wrapping), Home/End to the first/last control. As in a grid,
  ArrowRight on the row itself moves into the first control and ArrowLeft
  on the first control returns to the row; ArrowUp/ArrowDown from a
  control move to the adjacent row. Shift+Tab reverses. So a listing costs at most two tab stops
  (the current row and its toolbar) however many rows and actions it has;
  every toolbar action also has a row-scoped shortcut (KEY-20..23).
- **KEY-B3** After an item is deleted, focus moves to the row that took
  its place (the next row, or the previous one for the last row, or the
  empty-state message when none remain).
- **KEY-B3a** After a move (02 HTML-91a, HTML-91b), focus moves as
  after a delete (KEY-B3): to the row that took the first moved row's
  place, the previous one for the last row, or the empty-state message;
  when focus was not in the listing (a drag), it stays where it is.
  After a copy nothing leaves the listing and focus returns to the
  control that opened the dialog (KEY-B5), or stays put after a drag.
  Move to… and Copy to… on a focused row (KEY-23a `Alt+Shift+M`,
  KEY-23b `Alt+Shift+Y`) open the dialog with that row as its opener.
  They follow KEY-A4's `Alt+Shift` scheme; C is left for hosts (a "Copy
  URL" action is the usual one, KEY-A1a) and R for a refresh. The outcome is read from the notification (02 HTML-20).
- **KEY-B4** After a rename, focus returns to the renamed row. After a
  directory change, focus stays on the control that caused it (the
  directory selector, a tree item, a tree bar button) and the first row
  becomes the listing's tab stop; the item focus in state is cleared, so
  the path bar empties and Choose is disabled until a row is focused. (An
  earlier draft moved focus to the first row; that made every navigation
  also a selection and pulled focus away from the tree.)
- **KEY-B5** Opening a dialog moves focus into it; closing it returns
  focus to the control that opened it (native `<dialog>` behaviour).
  Escape closes the topmost dialog.
- **KEY-B5a Escape belongs to the innermost layer** (a host dialog
  around the browser). Escape acts on the first of these that applies
  and on nothing else: the topmost dialog of the instance closes
  (KEY-B5); the row menu closes (KEY-B9); the filter, while it has focus
  and holds text, is cleared, by the element and so in every engine
  (only some browsers clear a search field themselves), with focus
  staying in it and the new count announced; the checked items are
  unchecked (KEY-14: with the filter empty and focus outside a text
  field). When the instance uses the key it MUST stop the key's
  propagation, and cancel it unless closing is the browser's own doing
  (a native dialog). When none of the four applies the instance MUST
  leave the key alone, neither cancelled nor stopped. A host that shows
  the browser in a dialog of its own therefore closes on an Escape
  nothing inside used and stays open on one something did: a native `<dialog>` because the
  browser closes only the topmost and does not close on a cancelled
  key, a scripted one because the key never bubbles to it. Before
  3.0.0-alpha.25 the instance cancelled every Escape on a row, so a
  native host dialog could not be closed from the listing, and let
  Escape in its own dialogs bubble, so a scripted one closed with them.
  A host dialog that hears keys before the instance can (a listener in
  the capture phase on the document, as some dialog libraries use)
  calls `dismiss()` (07 STATE-52b) from its own Escape handler and
  stays open when that returns true. The instance does not listen on
  the window to get there first: KEY-A2 stands.
- **KEY-B6a** Go to folder (KEY-07a, `Alt+Shift+G`; 02 HTML-11a)
  moves focus to the "Go to folder" input and selects its text. Finder's
  Shift+Command+G is Find Previous in every browser and Control+Shift+G
  is Find Previous on Windows and Linux, so v3 follows KEY-A4's
  `Alt+Shift` scheme; G is not a browser or screen reader command with
  Alt+Shift. Like every chord it does not fire inside a text field
  (KEY-A3). In the input, Enter goes, the datalist's arrow keys pick a
  suggestion, Tab moves on, and Escape keeps its instance meaning.
- **KEY-B6b** Refresh (KEY-07b, `Alt+Shift+R`; 02 HTML-11b) re-fetches
  the current folder in place (07 STATE-22) and leaves focus where it
  is. Control+R and F5 reload the page in every browser, so v3 follows
  KEY-A4's `Alt+Shift` scheme; R is not a browser or screen reader
  command with Alt+Shift. If the focused row is gone from the new
  listing, focus moves to the row that took its place, as after a delete
  (KEY-B3).
- **KEY-B6** Activating "Try another search" focuses the filter;
  activating "upload some files" opens the file picker; activating the
  source panel toggle leaves focus on the toggle. Closing the panel by
  its shortcut (KEY-01) while focus is inside it moves focus to the
  toggle: the panel is hidden, and focus left on a hidden control drops
  to the document body, from where the next Tab starts at the top of the
  page. Focus outside the panel stays where it is.
- **KEY-B9** The row menu (KEY-29, Shift+F10 or the ContextMenu key;
  right-click does the same) exists in the thumb, grid and masonry modes,
  where the row toolbar is not shown (HTML-71); in table and list the
  toolbar is one ArrowRight away and the binding does nothing. It opens
  with focus on the first item;
  ArrowUp/ArrowDown move with wrap, Home/End jump, a letter moves to the
  next item starting with it, Enter and Space activate, Escape and Tab
  close and return focus to the row. An item that opens a dialog returns
  focus to the row when the dialog closes (KEY-B5 treats the row as the
  opener).
- **KEY-B8** Download (KEY-30, `Alt+Shift+D`, when `allowDownload`)
  activates the focused row's Download link, so the browser's own
  download handling applies (the `download` attribute, HTML-68).
- **KEY-B11** Play/Pause (KEY-31, `Alt+P`) toggles playback of the
  focused animated item (02 HTML-66b); it does nothing on a still item.
- **KEY-B10** Expand (KEY-21, `Alt+Space`) opens the Quick Preview of
  the focused item (02 HTML-97). In single mode Space alone does the
  same (KEY-21a), as in a file manager's quick look; in multiple mode
  Space stays the checkbox (KEY-24), which is what Space is on a
  checkbox everywhere. With `quickPreview` off (01) KEY-21a is not
  bound, Space in single mode selects the item as before, and KEY-21
  opens the item in the row's named browsing context, the same name the
  Expand link targets (02 HTML-68), so the keyboard and the link share
  one tab per item. On Windows `Alt+Space` is also the window's system
  menu; whether the page hears it first is untested, and a host there
  can rebind `expandItem` (KEY-A1).
- **KEY-B12 Keys and the Quick Preview.** Focus starts on Close, so
  Space or Enter closes the preview at once: Space on a row and Space
  again is open and shut. Escape closes it (KEY-B5). A held key acts
  once: the key repeats of Space and Enter do not shut a preview they
  opened, and on a row or on the Expand link they do nothing, so a held
  key neither reopens a preview it shut nor chooses or ticks again and
  again. The Space that opened the preview is released on Close, which
  MUST NOT take that for a press. Space on the Expand link activates
  it, as on a button, since it opens a dialog. Keys inside the body
  belong to the body: a video's own keys, the scroller's, a host
  element's.
- **KEY-B13 The directory tree is one tab stop** (02 HTML-32), driven
  as the WAI-ARIA tree view pattern describes:
  - ArrowDown and ArrowUp move to the next and previous item that is
    shown, without wrapping. Home and End move to the first and the last.
  - ArrowRight on a closed directory opens it, and focus stays; on an
    open one it moves to the first subdirectory; on a directory without
    subdirectories it does nothing. Opening a directory the server has
    not expanded fetches that level (11 MS-43).
  - ArrowLeft on an open directory closes it, and focus stays; on a
    closed one, or one without subdirectories, it moves to the parent.
    The root is always open and has no parent.
  - Enter or Space goes into the directory, and focus stays on its item
    (KEY-B4). A held key acts once.
  - A printable character moves to the next shown item whose name
    starts with it, wrapping; characters typed within half a second of
    each other are matched together. A character that is bound in the
    keymap (`/`, `?`) keeps its binding.
  - Tab enters the tree at the item the keyboard was last on. Once the
    directory or the source changes, or when that item is no longer
    shown, Tab enters at the current directory, or at its nearest
    ancestor that is shown. Tab and Shift+Tab leave the tree.
  - PageUp and PageDown are left to the browser, which scrolls the tree
    (KEY-B1b). Keys held with Shift, Control, Alt or Meta are not the
    tree's, apart from Shift with a character.
  - A click on a disclosure opens or closes the directory and puts focus
    on its item.
  - Going into a directory opens it (07, `tree.open` takes the current
    directory and its ancestors), so a user without arrow keys, on a
    touch screen reader for one, reaches every directory by activating
    items. Such a user cannot close a directory: the disclosure is the
    pointer's (02 HTML-32).
  - A redraw MUST NOT move the focused item in the document, since that
    drops its focus: the disclosure and the plain folder icon are keyed,
    so the redraw that swaps one for the other (a directory opened for
    the first time that holds no subdirectories) leaves the item where
    it is.

  The shortcuts reference (KEY-A5) lists these keys under "In the
  directory tree". Not built: `*` to open every sibling, and mirroring
  ArrowRight and ArrowLeft in a right-to-left locale.
- **KEY-B7** Double-click or double-tap on a media cell chooses the item;
  Enter on the focused row selects and chooses it; on a folder row (02 HTML-62) Enter opens the folder instead, since a folder is never chosen. In single mode Space (KEY-21a) opens the Quick Preview of the focused row, which selects it without choosing it, so a keyboard user can still mark an item, keep arrowing, and commit with Choose (with `quickPreview` off, Space selects and a second Space unselects, KEY-24); in multiple mode Space toggles the checkbox. The grid is one tab stop in every mode (02 HTML-63): Tab enters it at the remembered row, arrows move inside, and the only further stop belonging to an item is its toolbar (table, list) or its tile menu button (thumb, grid, masonry; 02 HTML-71a). There MUST be no action that
  is available only by double-click.

## 3. Visible focus

- **KEY-C1** Every focusable element has a visible focus indicator with
  at least 3:1 contrast against adjacent colours in every theme (08),
  including forced-colors mode where the system `Highlight` colour is
  used. v2 relied on `outline: 1px solid var(--active)`; v3 uses
  `:focus-visible` and a 2px outline with offset.

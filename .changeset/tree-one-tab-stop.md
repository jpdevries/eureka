---
"@markuptips/eureka-core": minor
"@markuptips/eureka-html": minor
"@markuptips/eureka-css": minor
"@markuptips/eureka": minor
---

The directory tree is one tab stop, moved through with the arrow keys (05 KEY-B13, 02 HTML-32).

Through alpha.29 every directory in the source panel was two tab stops, its disclosure and its name, so a panel with
25 directories put up to 50 stops before the listing. The tree now follows the WAI-ARIA tree view pattern:

- Tab enters the tree at the current directory, or at the item the keyboard was last on, and one more Tab leaves it.
- ArrowDown and ArrowUp move between the directories that are shown; Home and End go to the first and last.
- ArrowRight opens a directory, then moves to its first subdirectory. ArrowLeft closes it, then moves to its parent.
- Enter or Space goes into the directory, with focus kept on it.
- Typing a character moves to the next directory whose name starts with it.
- The shortcuts reference lists these keys under "In the directory tree".

**Markup changed.** The root node is `role="tree"`. A directory's name is `<span class="eureka__tree-link"
role="treeitem">` (it was a `<button>` with the same class), with `aria-level`, `aria-posinset`, `aria-setsize`,
`aria-expanded` and, for the current directory, `aria-current="page"` as before. Its children list is `role="group"`.
The `<details>` disclosure stays for the pointer, hidden from assistive technology and out of the tab order; a click on
it leaves focus on the directory's item. A host selector written as `button.eureka__tree-link` no longer matches:
select by the class.

# @mrktps/eureka-server

## 3.0.0-alpha.3

### Minor Changes

- [#169](https://github.com/jpdevries/eureka/pull/169) [`1473270`](https://github.com/jpdevries/eureka/commit/1473270904db4721a3f94b281b9a7ed5dd37c455) Thanks [@jpdevries](https://github.com/jpdevries)! - Hosting the Level 0 page inside another app's layout. `renderFragment(ctx, options)` renders the Level 0 form alone,
  or inside `<eureka-browser>` with `enhance`, for a host's own `renderPage`; `createDefaultRenderer` is now that
  fragment inside `renderDocument`, and takes `mainId` (as `renderDocument` does) so a skip link can target `<main>`.
  The handler reads a `application/x-www-form-urlencoded` POST on the page route as it reads the multipart form, so a
  test client or a host form without files is recognised.

### Patch Changes

- Updated dependencies [[`1473270`](https://github.com/jpdevries/eureka/commit/1473270904db4721a3f94b281b9a7ed5dd37c455)]:
  - @mrktps/eureka-html@3.0.0-alpha.3
  - @mrktps/eureka@3.0.0-alpha.3
  - @mrktps/eureka-core@3.0.0-alpha.3
  - @mrktps/eureka-css@3.0.0-alpha.3

## 3.0.0-alpha.2

### Patch Changes

- Updated dependencies []:
  - @mrktps/eureka@3.0.0-alpha.2
  - @mrktps/eureka-core@3.0.0-alpha.2
  - @mrktps/eureka-html@3.0.0-alpha.2
  - @mrktps/eureka-css@3.0.0-alpha.2

## 3.0.0-alpha.1

### Patch Changes

- First published alpha of Eureka 3: the framework-free core, the HTML
  renderers, the stylesheet, the `<eureka-browser>` element, the React
  wrapper and the reference Node server, as specified in `spec/` and
  verified by the conformance suite (Level 0, enhanced and narrow projects,
  axe clean). Highlights since the 2.0 line: one spec and one conformance
  suite for every implementation, native dialogs and masonry without
  JavaScript layout, a worker for parsing, sorting and filtering (5,000
  items in about a second), keyboard navigation as a WAI-ARIA grid with a
  built-in shortcuts reference, message catalogs as files, and a React 19
  adapter. See `docs/migrating-from-v2.md`.
- Updated dependencies []:
  - @mrktps/eureka-core@3.0.0-alpha.1
  - @mrktps/eureka-css@3.0.0-alpha.1
  - @mrktps/eureka-html@3.0.0-alpha.1
  - @mrktps/eureka@3.0.0-alpha.1

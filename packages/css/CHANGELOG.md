# @markuptips/eureka-css

## 3.0.0-alpha.20

### Patch Changes

- [#223](https://github.com/jpdevries/eureka/pull/223) [`af4187b`](https://github.com/jpdevries/eureka/commit/af4187b5c40a6c90614353cdbe5fddfc92d69735) Thanks [@jpdevries](https://github.com/jpdevries)! - First release published from CI with npm trusted publishing, so every package now carries a provenance attestation. The `eureka-server` bin entry is normalised to `dist/cli.js`.

## 3.0.0-alpha.19

### Patch Changes

- [#220](https://github.com/jpdevries/eureka/pull/220) [`a361777`](https://github.com/jpdevries/eureka/commit/a361777dbfe0bf21862a9c6098cc173d22f14738) Thanks [@jpdevries](https://github.com/jpdevries)! - The packages are published under the `@markuptips` scope (`@markuptips/eureka`, `@markuptips/eureka-core`, `@markuptips/eureka-html`, `@markuptips/eureka-css`, `@markuptips/eureka-react`, `@markuptips/eureka-server`, `@markuptips/eureka-data-grid`), following the organisation's rename from mrktps. Nothing was published under `@mrktps`; imports, `package.json` dependencies and the install instructions change scope, nothing else.

## 3.0.0-alpha.18

## 3.0.0-alpha.17

## 3.0.0-alpha.16

## 3.0.0-alpha.15

## 3.0.0-alpha.14

## 3.0.0-alpha.13

## 3.0.0-alpha.12

## 3.0.0-alpha.11

## 3.0.0-alpha.10

## 3.0.0-alpha.9

## 3.0.0-alpha.8

## 3.0.0-alpha.7

## 3.0.0-alpha.6

## 3.0.0-alpha.5

## 3.0.0-alpha.4

## 3.0.0-alpha.3

## 3.0.0-alpha.2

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

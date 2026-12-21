# Releasing Eureka 3

The `@markuptips/eureka*` packages version together (a Changesets `fixed` group) and
publish from `main` (the default branch; `v3` was the working branch until
2026-11-28 and `release-2.0` keeps Eureka 2, tagged `v0.0.129`). Node 22, npm workspaces.

`@changesets/cli` is pinned to the 2.x line: 3.x moves applied changesets
into `.changeset/pre/` during pre-release mode, which `changesets/action`
cannot read yet (it treats the folder as a legacy changeset and fails).
With 2.x, applied changesets stay in `.changeset/` and `pre.json` lists
them; they feed the aggregated changelog when the line leaves alpha.

## Every change

1. Make the change, with its spec amendment and tests.
2. `npx changeset` and describe it. Pick the bump for the group; while
   the 3.x line is in alpha pre-release mode every bump produces the next
   `3.0.0-alpha.N`.
3. Commit the `.changeset/*.md` file with the change.

CI (`.github/workflows/ci.yml`) runs on every push and pull request to
`main`: typecheck, unit tests, build, schema validation, a dry-run `npm pack`
of every package, and the v3 conformance suite in Chromium, uploading the
Playwright results on failure.

## Publishing

Two workflows, so a push never publishes by itself:

- `.github/workflows/release.yml` ("Version packages") runs on every push
  to `main`. With pending changesets it opens or updates the **Version
  packages** pull request (`npm run version-packages`: versions, internal
  dependency ranges, `CHANGELOG.md` files). Merging that PR lands the bump.
- `.github/workflows/publish.yml` ("Publish to npm") is started by hand
  from the Actions tab or with `gh workflow run publish.yml --ref main`. It
  typechecks, tests, builds, refuses to run while changesets are pending,
  then `changeset publish` releases every package whose version is not on
  npm yet (with provenance, tagged `alpha` while in pre mode) and pushes
  the git tags. It authenticates with npm trusted publishing (below), so
  the job needs no secret.

### Authentication: npm trusted publishing

The publish job holds no npm token. npm **trusted publishing** lets a
GitHub Actions workflow prove its identity with an OIDC token instead
(`permissions: id-token: write` in `publish.yml`); the registry accepts a
publish when the token's repository, workflow file and environment match a
trusted publisher configured on the package. Provenance comes with it.
Requirements, all met by the workflow: npm CLI 11.5.1 or later (the job
runs `npm install -g npm@latest`, since Node 22 ships npm 10), Node 22.14
or later, `registry-url` set in `actions/setup-node`, no `NODE_AUTH_TOKEN`
on the publish step, and each package's `repository.url` naming this
repository exactly (`git+https://github.com/markuptips/eureka.git`, with
`repository.directory` pointing at the package).

Setup once per package, on npmjs.com (needs the account's 2FA, so it is a
maintainer's job, not CI's). The packages have to exist first, which they
do since `3.0.0-alpha.19` was published by hand on 2026-12-20. For each of
`@markuptips/eureka`, `@markuptips/eureka-core`, `@markuptips/eureka-html`,
`@markuptips/eureka-css`, `@markuptips/eureka-react`,
`@markuptips/eureka-server` and `@markuptips/eureka-data-grid`:

1. Open the package page → **Settings** → **Trusted publishing** → add a
   publisher, provider **GitHub Actions**.
2. Fill in (every field is case-sensitive, and npm does not check them
   against GitHub when saving, so a typo only shows up as a failed publish):
   - Organization or user: `markuptips`
   - Repository: `eureka`
   - Workflow filename: `publish.yml` (just the filename; it must exist in
     `.github/workflows/` on the ref the workflow runs from)
   - Environment name: `npm` (the publish job runs in that GitHub
     environment; the `NPM_TOKEN` secret it used to hold can be deleted)
3. **Allowed actions**: tick direct **`npm publish`**. Configurations
   created after 2026-09-03 default to staged publishing only, where every
   version waits on a maintainer's 2FA approval; `changeset publish` runs
   plain `npm publish`, so it needs the direct action. Tick **Allow npm
   dist-tag** too: every publish moves `latest` (see "`latest` follows
   every publish" below), and without it the tag has to be moved by hand.
   The `npm trust github` command has no flag for it (npm 12.2), so this
   one is set on npmjs.com.
4. Save. A new configuration **expires if its first successful publish
   does not happen within 2 days**, after which it can neither be used nor
   edited and has to be deleted and recreated. So configure all seven in
   one sitting and run "Publish to npm" for the next alpha right away.
   A configuration cannot be edited later either: to change one, delete
   it and add it again.

Each package allows up to ten trusted publishers, so the configuration
can be repeated for another workflow file or environment if the flow
changes. Trusted publishing covers `npm publish` and `npm dist-tag` only;
`npm ci` in the job needs no token because every dependency is public.

### `latest` follows every publish

`changeset publish` in pre-release mode tags what it publishes `alpha` and
leaves `latest` where it was, so an untagged `npm install
@markuptips/eureka` would keep getting whichever version was published
first. The rule here is that **every publish moves `latest` to the version
just published**, for all seven packages, alpha or not:

```bash
for p in eureka-core eureka-html eureka-css eureka eureka-react eureka-server eureka-data-grid; do npm dist-tag add @markuptips/$p@3.0.0-alpha.31 latest; done
```

Run it once the registry shows the new version for every package (it lags
the workflow by a few minutes), from a machine logged in to npm (`npm
login`, 2FA), and check with `npm view @markuptips/eureka dist-tags`.

From CI: a trusted publisher can run `npm dist-tag` with the job's OIDC
identity when **Allow npm dist-tag** is ticked on it (npm 11.21 or 12.2 and
later; off by default). With that ticked on all seven packages, this step
after "Publish" in `publish.yml` does it, and the loop above is no longer
needed:

```yaml
      - name: Point latest at the published version
        run: |
          for dir in packages/*/; do
            name=$(node -p "require('./${dir}package.json').name")
            version=$(node -p "require('./${dir}package.json').version")
            npm dist-tag add "$name@$version" latest
          done
```

Until both are in place the tag is moved by hand after each publish.

### By hand

When CI cannot publish (no trusted publisher yet, an expired one, an npm
outage):

```bash
npm login                  # 2FA prompt
npm run build
npm run version-packages   # if changesets are pending
npx changeset publish      # publishes and tags
git push --follow-tags
```

A local publish cannot produce provenance, and npm applies
`publishConfig` over command-line flags, so with `"provenance": true` in
every `package.json` it fails with "Automatic provenance generation not
supported for provider: null". Remove the `provenance` line from each
`publishConfig` (the seven packages under `packages/`) before `changeset
publish` and restore it afterwards (`git checkout -- packages/*/package.json`,
once any version bump is committed); do not commit the removal. Versions published by hand carry no attestation
on npmjs.com; the next CI publish does.

## Leaving alpha

```bash
npx changeset pre exit
npx changeset             # a major changeset for the 3.0.0 release notes
npm run version-packages  # 3.0.0-alpha.N -> 3.0.0
```

Then `npm dist-tag add @markuptips/eureka@3.0.0 latest` is not needed:
`changeset publish` tags non-prerelease versions `latest` and prerelease
versions `alpha`.

## What ships

Each package's `files` list: built `dist/`, the TypeScript `src/`, and
for `@markuptips/eureka-core` the `i18n/` catalogs, for `@markuptips/eureka-css` the `assets/`
icon sprite, for `@markuptips/eureka` the `demo/` page, for
`@markuptips/eureka-data-grid` the `demo/` server and static builder. `dist/` is gitignored
and produced by `npm run build`, so publishing always runs the build first.
`npm pack --dry-run -w packages/element` shows the exact file list.

The legacy `eureka-browser` package (2.0, `release-2.0` branch) is not
part of this flow and keeps its own version line.

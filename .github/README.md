# Orca (Mambattu fork)

A fork of [stablyai/orca](https://github.com/stablyai/orca) that tracks upstream stable releases and adds a few things of its own. Everything not listed here is upstream Orca, unchanged: see the [upstream README](https://github.com/stablyai/orca#readme) and [docs](https://orca.dev/docs).

## What this fork adds

### Local tasks

A task queue kept as Markdown files in `~/.orca/tasks` (or `ORCA_LOCAL_TASKS_DIR`) on the host running Orca. The Tasks view has a Local tab, and agents work the queue through the CLI:

```sh
orca local-tasks next --slots 1 --json
orca local-tasks claim <id> --as <name> --json
orca local-tasks renew <id> --as <name> --json
orca local-tasks update <id> --status done --json
```

Claims are leases, so a crashed agent's task becomes claimable again. The workflow is documented in [`src/cli/skills/guides/orca-cli/references/local-tasks.md`](../src/cli/skills/guides/orca-cli/references/local-tasks.md), and bundled with the Orca CLI skill guide.

### Own release channel

- Builds update from [Mambattu/cetus releases](https://github.com/Mambattu/cetus/releases), never from upstream binaries.
- A fork release is cut for each new upstream stable tag, rebased onto it with the fork's commits carried on top.
- macOS builds are signed with the Mambattu team identity.

### Install

macOS via Homebrew:

```sh
brew install --cask Mambattu/tap/orca
```

Or download from the [releases page](https://github.com/Mambattu/cetus/releases).

## Staying in sync

[`fork-sync.yml`](workflows/fork-sync.yml) carries `main`'s fork commits onto each new upstream tag and opens a sync PR; approving it lands the PR on `main` and tags it, and [`fork-release.yml`](workflows/fork-release.yml) builds and publishes the release. A conflict opens an issue and pauses releases until it is resolved by hand. Upstream's other workflows are disabled in this repo.

This file lives in `.github/` so GitHub shows it on the repo page while the root `README.md` stays identical to upstream.

## License

MIT, as upstream. See [LICENSE](../LICENSE).

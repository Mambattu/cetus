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

Claims are leases, so a crashed agent's task becomes claimable again. The workflow is documented in [`skill-guides/orca-cli/references/local-tasks.md`](skill-guides/orca-cli/references/local-tasks.md), and bundled with the Orca CLI skill guide.

### Own release channel

- Builds update from [Mambattu/orca releases](https://github.com/Mambattu/orca/releases), never from upstream binaries.
- A fork release is cut for each new upstream stable tag, rebased onto it with the fork's commits carried on top.
- macOS builds are signed with the Mambattu team identity.

### Install

macOS via Homebrew:

```sh
brew install --cask Mambattu/tap/orca
```

Or download from the [releases page](https://github.com/Mambattu/orca/releases).

## Staying in sync

[`fork-sync.yml`](.github/workflows/fork-sync.yml) rebases `release` onto each new upstream tag and [`fork-release.yml`](.github/workflows/fork-release.yml) builds and publishes it. A rebase conflict opens an issue and pauses releases until it is resolved by hand. Upstream's other workflows are disabled in this repo.

## License

MIT, as upstream. See [LICENSE](LICENSE).

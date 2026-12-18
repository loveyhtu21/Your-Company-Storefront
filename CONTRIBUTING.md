# Contributing

Thanks for wanting to improve the storefront.

## Licensing of contributions

Anything you contribute to this repository is accepted under the same [MIT License](LICENSE) that covers the rest of the code. By opening a pull request you confirm that you wrote the change, or that you have the right to submit it under that license, and that you are happy for it to be released that way.

There is no separate contributor agreement to sign.

## Before you open a pull request

- Read [`AGENTS.md`](AGENTS.md) for the architecture and the conventions this codebase follows
- Run `pnpm typecheck` and `pnpm build`
- Keep the change focused on one thing

## What belongs here, and what does not

This repository is a template that every fork pulls updates from, so the useful changes are the ones that help everyone:

- Bug fixes
- Accessibility and performance improvements
- New settings, where a fork currently has to edit shared code to get something

Your own store's branding, copy and styling belong in your fork, not here. If you find yourself editing shared code to change something about your own store, that usually means the template is missing a setting. Open an issue describing what you needed, and the setting can be added here instead. That is what keeps your fork easy to update.

## Reporting a security problem

Do not open a public issue. See [SECURITY.md](SECURITY.md).

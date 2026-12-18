# Documentation

Comprehensive documentation for the Skutally Storefront.

## Contents

| Document | Purpose |
|----------|---------|
| [architecture.md](./architecture.md) | Full system architecture, tech stack, design system, API integration |
| [component-patterns.md](./component-patterns.md) | shadcn/ui built-in behaviors to avoid duplication |
| [bounties/](./bounties/) | Future feature specifications (21 features) |
| [test-plans/](./test-plans/) | Manual test plans for QA |
| [troubleshooting/](./troubleshooting/) | Known issues and workarounds |

## Quick Start

For AI assistants and new developers:

1. Start with [AGENTS.md](../AGENTS.md) for quick reference
2. Read [architecture.md](./architecture.md) for full system understanding
3. Check [component-patterns.md](./component-patterns.md) before using shadcn/ui components

## Adding Documentation

| Type | Location | Format |
|------|----------|--------|
| Architecture changes | `architecture.md` | Append to relevant section |
| New features | `bounties/FEATURE_NAME.md` | Use existing bounties as template |
| Test plans | `test-plans/feature-name.md` | Use `_template.md` |
| Known issues | `troubleshooting/COMPONENT_ISSUE.md` | Use README template |

## For Cursor IDE

Reference docs with @ syntax:

```
@docs/architecture.md
@docs/component-patterns.md
@docs/test-plans/
```

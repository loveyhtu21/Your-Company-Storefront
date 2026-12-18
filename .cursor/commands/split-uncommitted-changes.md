# Split Uncommitted Changes into Multiple PRs

> Reusable AI workflow for organizing uncommitted changes into separate, focused branches and pull requests.

## When to Use

Use this workflow when you have:
- Multiple unrelated changes in your working directory
- Changes that should be reviewed/merged separately
- A mix of features, fixes, and documentation updates

## Prerequisites

- Uncommitted changes in your working directory
- GitHub CLI (`gh`) installed and authenticated
- Clean git state (no ongoing rebase/merge)

---

## The Prompts

### Step 1: Analyze and Group Changes

```
Do a summary of uncommitted changes, group the changes by a particular section or type.
The goal is to create multiple branches and pull requests from the grouped output.
```

**What happens:**
- AI analyzes all modified, added, and untracked files
- Groups changes by feature/type (e.g., "Intercom Integration", "Documentation", "Config")
- Presents a summary table with suggested branch names
- Identifies files with mixed changes (like `.env.example`) that span multiple groups

**Output example:**
| Group | Branch Name | Files |
|-------|-------------|-------|
| Feature | `feature/intercom-chat` | `app/components/intercom/`, `app/root.tsx` |
| Docs | `docs/developer-experience` | `README.md`, `.env.example` (partial) |
| Config | `config/google-maps-env` | `.cursor/context.md`, `.env.example` (partial) |

---

### Step 2: Execute the Split

Choose one of:

**Cherry-pick approach** (recommended for clean separation):
```
Cherry-pick approach and continue
```

**Merge approach** (simpler, some overlap allowed):
```
Merge approach and continue
```

**What happens (cherry-pick):**
1. Stashes all current changes as backup
2. Creates each branch from `master`
3. Selectively stages only the files for that branch
4. For shared files (like `.env.example`), creates partial versions
5. Commits with descriptive messages
6. Repeats for each group

**Handling conflicts:**
- If a file spans multiple groups, AI will create partial versions
- You may need to resolve merge conflicts when rebasing later branches

---

### Step 3: Create PRs and Merge

```
Create PRs and merge to master
```

**What happens:**
1. Pushes each branch to origin
2. Creates PR with descriptive title and body
3. Merges PRs in order (squash merge, deletes branch)
4. Rebases subsequent branches if conflicts arise
5. Updates local `master` with all changes

---

## Tips

### Before starting
- Run `git status` to review all changes
- Consider if any changes are dependencies of others (merge those first)

### During the workflow
- Review the groupings before confirming
- You can ask to modify groupings: "Move X to the docs group instead"

### After completion
- Verify with `git log --oneline -5` that all PRs merged correctly
- Run `pnpm typecheck` and `pnpm lint` to ensure nothing broke

---

## Example Session

```
User: Do a summary of uncommitted changes, group the changes by a particular section or type.
      The goal is to create multiple branches and pull requests from the grouped output.

AI: [Shows grouped summary with 3 branches]

User: Cherry-pick approach and continue

AI: [Creates 3 branches with separate commits]

User: Create PRs and merge to master

AI: [Pushes, creates PRs #6, #7, #8, merges all to master]
```

---

## Related Workflows

- [Cart Functionality Test Plan](../troubleshooting/BACKEND_CART_ISSUES.md)
- [Architecture Overview](../architecture.md)

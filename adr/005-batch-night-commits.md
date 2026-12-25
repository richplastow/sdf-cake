# ADR 005: A batch night commits locally, on a branch of its own

- **Status:** accepted, 25 December 2026
- **Decided by:** the Lead Developer, who asked for the six plans of the
  WebGPU renderer to be orchestrated as one batch, with the batch skills
  first written for another of their repos

It makes one exception to CLAUDE.md’s rule that no agent commits.

## Context

Until now every plan ran on its own: `/orchestrate-plan` took it through
review, implementation and a quality check, left the work uncommitted, and
stopped for the Lead Developer’s manual QA. A run took 10 to 34 minutes for
plans 30 to 33; the gate after each one, a person at a browser, set the
pace. A stretch of work of several plans can instead run unattended in one
night, with one Manual QA pass in the morning, and a history that keeps
one commit a plan.

Those two aims cannot both hold while no agent commits: the second plan of
a night would land on the first plan’s uncommitted work, and the plans
could no longer be told apart, reviewed apart or undone apart.

## Decision

1. **The `/orchestrate-batch` session commits, and nothing else does.** It
   commits on a local branch it cuts for the batch, `batch-<NN>`, named
   after the batch’s first plan, from the night’s start until the Lead
   Developer merges that branch: each plan that lands, a parked plan’s
   note, the batch’s Manual QA document, and each fix asked for at the
   morning’s walk.
2. **It never pushes, merges or rewrites.** The merge and every push stay
   the Lead Developer’s, since `main` is the published site. A mistake is
   mended by a new commit or a `git revert`, never an amend, a rebase or a
   reset.
3. **No subagent commits, stages or stashes,** as before. A plan
   orchestrator leaves its plan’s work in the tree, and the batch session
   commits it.
4. **One commit a plan,** with the subject a plan’s commit has always had
   (`feat: implements <plan>`), holding the plan’s work and the `docs/`
   it builds.
5. **The exception starts with this file.** A night commits only where
   this ADR is in `HEAD`, put there by the Lead Developer’s own commit.
6. **Everything else in CLAUDE.md’s rule stands:** outside a batch night
   no agent commits, and `/done-batch`’s change is the Lead Developer’s
   to commit.

## Consequences

- A night’s decisions become cheap to undo: each plan is one commit, so
  one `git revert` removes it. That is what lets a night decide and record
  where a single run stops and asks.
- `main` is untouched until the Lead Developer merges, and a bad night is
  one branch deleted.
- The Lead Developer reviews a night’s work as commits, after the fact,
  where they used to review a diff before committing it. The Manual QA
  document lists each commit, and the final quality check on every plan
  stays as the independent read.
- `CLAUDE.md` and `.claude/` are git-ignored, so no commit holds a plan’s
  edit to them: the night keeps a copy of `CLAUDE.md` before each plan,
  and names every such edit in the morning’s message.
- The repo gains a branch in its workflow, but a local one only: nothing
  but `main` is ever pushed.
- The rule has one holder. Should a second kind of session ever need to
  commit, that is a new ADR, not a wider reading of this one.

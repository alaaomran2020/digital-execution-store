# Rollback: main back to where it was, in minutes

Nothing in this work is on `main`, and nothing is deployed. So the rollback for the
current state is a no-op: `main` never moved. The commands below are for the case
where someone does merge a delivery branch into `main` and it has to come off.

## 1. Find the last good commit on main

    git fetch origin main
    git log --oneline -5 origin/main          # note the SHA you want main back at
    git tag backup/pre-merge-$(date +%Y%m%d-%H%M) origin/main   # a marker before touching anything

## 2. Undo the merge (keeps history, one command)

    git checkout main
    git pull --ff-only
    git revert -m 1 <merge-commit-sha>        # -m 1 = keep the branch main came from
    git push origin main

A revert is preferred over a force-push: it leaves the record of what happened, and it
does not rewrite anyone's history.

## 3. Or point main back at the backup tag (only if a revert is impossible)

    git checkout main
    git reset --hard backup/pre-merge-YYYYMMDD-HHMM
    git push --force-with-lease origin main

`--force-with-lease` refuses if someone else pushed in the meantime; a plain `--force`
would throw their work away.

## 4. Per-branch rollback, without touching main

| what | how |
| --- | --- |
| the security hardening merge | `git revert -m 1 4b23c2a` |
| the sign-up counter fix | `git revert 036a75c` |
| the KV file store and the 25 MiB cap | `git revert 4c16e1d` |
| the JSON-only order rule | `git revert 1e3a67a` |
| the gate fixes (hero limit, paused suites) | `git revert e564447` |
| the SEO metadata | `git revert db0f3ae` then `node qa/storefront-build.mjs --write` |

The last one needs the rebuild: the product pages are generated, so reverting the
template without regenerating them leaves the tree inconsistent and the drift check
fails on purpose.

## 5. If a deployment exists and has to come off

Cloudflare keeps the previous deployment. In the dashboard: Workers & Pages → the
project → Deployments → the previous one → *Rollback*. That is seconds, and it does
not touch the domain. If the domain was moved, point it back at the old host from the
DNS record captured in step 0 of the migration plan (`تصوير سجل الـDNS الحالي`).

## What cannot be rolled back

- Orders, customers and packages written to KV are data, not code. A code rollback
  does not delete them, and it should not: they belong to buyers.
- A sent message to a buyer is sent. That is why nothing here sends anything.

#!/usr/bin/env bash
# Vercel's Ignored Build Step: exit 0 skips the deployment, 1 builds it.
# The work site releases from main, and builds only when a commit changes
# work/ or the kit it shares with the site, site/kit/ (a few times a week): its data comes live from GitHub, so pool
# and checklist updates need no build. Dependency bumps wait for the next one.
echo "VERCEL_GIT_COMMIT_REF=${VERCEL_GIT_COMMIT_REF:-}"
if [ "${VERCEL_GIT_COMMIT_REF:-}" != main ]; then
  echo "not main: skipping"
  exit 0
fi
# A group lands as several commits in one push, and Vercel builds only the
# last, so compare with the last deployed commit, not just HEAD^.
base="${VERCEL_GIT_PREVIOUS_SHA:-HEAD^}"
echo "comparing with $base"
if ! git cat-file -e "$base^{commit}" 2>/dev/null; then
  git fetch -q --depth=100 origin main 2>/dev/null || true
fi
if ! git rev-parse -q --verify "$base^{commit}" >/dev/null ||
  ! git diff --quiet "$base" HEAD -- . ../site/kit; then
  echo "main changed the work site: building"
  exit 1
fi
echo "main left the work site alone: skipping"
exit 0

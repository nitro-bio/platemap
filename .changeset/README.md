# Changesets

Add a changeset with `pnpm changeset` in any pull request that changes the
published package. To release, run `pnpm changeset version` and merge the
resulting version bump and CHANGELOG to main. The "Publish to npm" workflow
then publishes that version automatically, with provenance, and creates the
`vX.Y.Z` tag and GitHub release. Merges that don't change the version publish
nothing.

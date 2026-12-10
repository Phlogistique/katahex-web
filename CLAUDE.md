# Working on this repository

- Commit and push directly to `main`. No branches, no pull requests.
- Before pushing a change under `ui/`, run `npm run check` in `ui/` (a few minutes); CI runs it on every push to `main` and does not deploy the pages if it fails. When it fails on `src/templates/data/`, it has regenerated the files: commit them if the change is intended.

# Kirakara Player vendor

`js/`, `LICENSE` and `README.upstream.md` are copied verbatim from
[FMPeach/Kirakara-Player](https://github.com/FMPeach/Kirakara-Player).

- Pinned commit: see `UPSTREAM.json`
- Integrity manifest: `MANIFEST.sha256`
- Do not edit vendored files. Changes must be made upstream or in the adapter
  `frontend/lib/kirakara-player-parser.ts`.

Update the vendored engine after reviewing upstream releases:

```powershell
node scripts/sync-kirakara-player.mjs            # clone current upstream main
node scripts/sync-kirakara-player.mjs --ref <tag-or-commit>
node scripts/sync-kirakara-player.mjs --source ..\work\Kirakara-Player-reference
```

`frontend/vendor/kirakara-player/vendor.test.ts` fails whenever a vendored file
differs from `MANIFEST.sha256`, so silent local edits cannot slip through.

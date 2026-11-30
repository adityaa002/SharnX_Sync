# SharnX Sync

Create. Share. Collaborate.

A real-time collaborative code editor built as a single Angular application.

## Requirements

- Node.js `^22.22.3`, `^24.15.0` or `>=26` (required by Angular 22)
- npm

## Commands

| Command         | Purpose                                |
| --------------- | -------------------------------------- |
| `npm install`   | Install dependencies                   |
| `npm start`     | Dev server at http://localhost:4200    |
| `npm test`      | Unit tests (Vitest)                    |
| `npm run build` | Production build in `dist/sharnx-sync` |

## Project layout

```
src/app/
  components/    Reusable UI pieces
  models/        TypeScript interfaces and shared constants
  pages/         One folder per routed screen
  services/      Supabase-backed application services
  supabase/      Supabase project configuration
  validators/    Form validators
```

## Supabase workspace setup

Room workspaces use Supabase Auth, Postgres, Realtime, and private Storage:

1. Create a Supabase project.
2. Copy the project URL and publishable key into `src/app/supabase/supabase-config.ts`.
   The publishable key is intended for browser use; never use a secret or `service_role` key here.
3. In Supabase Authentication settings, enable **Anonymous Sign-Ins**.
4. Run the current `supabase/schema.sql` in the Supabase SQL Editor. Re-run it if you used
   an earlier schema version; it adds guest membership, private room policies, snapshots,
   short-lived chat, and the private file bucket.
5. Run `npm start`, create a room, and share its code. Collaborators use that code to join.

### Vercel deployment

Add these environment variables in **Vercel → Project Settings → Environment Variables**:

- `SUPABASE_URL`
- `SUPABASE_PUBLISHABLE_KEY`

Set them for each deployment environment you use, then redeploy. The `npm run build` prebuild
step injects them into the browser bundle. Keep the build command as `npm run build`; do not
use a Supabase secret or `service_role` key.

The workspace includes a shared JavaScript editor, online participant indicators, named code
checkpoints with a side-by-side diff, private file sharing (10 MB per file), and temporary chat.
Chat messages are hidden after 24 hours and cleaned up when a workspace loads or a new message
is sent. Room access is granted to temporary guest sessions after the room code is verified.
Anyone with a room code can join, so only share codes with people you trust.

Editor updates synchronize live, but overlapping simultaneous edits are currently last-write-wins;
avoid editing the same lines at the same time.

## Progress

- [x] 1. Initialize the Angular project
- [x] 2. Homepage
- [x] 3. Room creation
- [x] 4. Room joining
- [x] 5. Supabase Postgres
- [x] 6. Monaco Editor
- [x] 7. Real-time code synchronization
- [x] 8. Participant presence
- [x] 9. Snapshots, file sharing, and temporary chat
- [ ] 10. Multi-session testing
- [ ] 11. Hosting deployment

The homepage creates and joins guest rooms. Multi-session testing and hosting deployment remain.

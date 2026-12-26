# Rescue versions

For anyone who falls behind in class. They are not part of the app. The person writes:
"I fell behind. Use the rescue version up to step 9."

| Folder | The app ends up with |
| --- | --- |
| `step-06` | The message inbox, with replies by hand |
| `step-08` | The assistant tells the prices and books appointments |
| `step-09` | The assistant hands the conversation to a person |
| `step-10` | The assistant tells customers which appointments they have |

## Instructions for Claude

1. Each folder has **only the files that change** from the one before. Apply the missing ones in order, up to the one the
   person asked for.
2. **Keep what they already did:** `lib/config.ts`, the two colors in `app/globals.css` and any section of their own. Merge
   the changes; don't blindly copy over `components/header.tsx`, `lib/assistant.ts` or `lib/functions.ts`.
3. The SQL is already in `supabase/sql/`: step 6 → `02`, step 9 → `03`, step 10 → `04`. Don't change it.
   If one says "already exists", it was already run.
4. When you answer, give the missing SQL in order, **one block per file**, and ask them to run the blocks one by one.
5. Step 7 has no folder: it is the Claude key, and the person pastes it in Vercel.
6. Run `npm run build` before you finish.

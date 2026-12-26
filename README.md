# Messages

An assistant that answers your business's WhatsApp: it tells the prices, books the appointment and calls you when a person is needed. Made by you with help from Claude.

Practice app of the Certidemy class. Use made-up names and phone numbers.

## How to start

To keep this page, open each link in another tab: **Ctrl + click** (on a Mac, **Cmd + click**).

1. **Create your copy:** [click here to create your repository](https://github.com/new?template_owner=calicoj-dev&template_name=messages-starter) and call it `messages-` plus your business's name.
2. **Publish it:** in [Vercel](https://vercel.com/new), import your copy and press **Deploy**.
3. **Open your link.** The app tells you which step is next.
4. **Later:** connect the [Supabase](https://supabase.com/dashboard) database, the Claude key and the WhatsApp keys. The app shows you where.

You don't need a Meta account to try it: the **Try** page is a practice phone.

The Claude and WhatsApp keys are secret. They go only in Vercel: never in GitHub, in a chat or in the code.

## Where things are

| I want to change | It is in |
| --- | --- |
| The business, the opening hours and the assistant's name | `lib/config.ts` |
| The colors | `app/globals.css` |
| What the assistant knows and how it talks | `lib/assistant.ts` |
| What the assistant can do | `lib/functions.ts` |
| The database tables | `supabase/sql/` |

You don't have to edit these files: ask Claude for the change. The rules it follows are in [`AGENTS.md`](AGENTS.md).

How is your app doing? Open `/api/status` at the end of your link.

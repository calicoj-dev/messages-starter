import { ASSISTANT, BUSINESS } from "@/lib/config";

// Meta asks for the link of a privacy page to publish the WhatsApp connection.
export default function Privacy() {
  return (
    <article className="max-w-xl space-y-4">
      <h1 className="text-2xl font-semibold">Privacy</h1>
      <p>When you write to {BUSINESS.name} on WhatsApp, {ASSISTANT} answers you. {ASSISTANT} is an artificial intelligence assistant. You can ask for a person at any time.</p>
      <h2 className="text-lg font-semibold">What we keep</h2>
      <p>Your name on WhatsApp, your phone if WhatsApp shows it, the messages of the conversation and your appointments. Only the business sees them.</p>
      <h2 className="text-lg font-semibold">What we use it for</h2>
      <p>To answer you and to book your appointments. The messages go through WhatsApp, from Meta, and through Claude, from Anthropic, which writes the answers. We don't sell your data.</p>
      <h2 className="text-lg font-semibold">How to delete it</h2>
      <p>Write to us in the same chat and ask us to delete your data.</p>
      <p className="text-stone-600">This is a practice app. Don't write real health data, cards or documents.</p>
    </article>
  );
}

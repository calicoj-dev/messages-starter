import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";

// The key lives in Vercel. This file only runs on the server: the key never reaches the phone.
const KEY = (process.env.ANTHROPIC_API_KEY ?? "").trim();
const MODEL = "claude-haiku-5-5";
const ROUNDS = 6; // How many times it can ask for functions before it answers.

export const claudeConnected = () => KEY.startsWith("sk-ant-");

export type Message = { from: "customer" | "assistant"; text: string };

// What a function returns: "said" is for the person, "answer" is for Claude.
export type Result = { said: string; answer: Record<string, unknown> };
export type Step = Result & { function: string; data: unknown };

export type AssistantFunction = {
  name: string;
  description: string;
  data: z.ZodObject;
  run: (data: never) => Promise<Result>;
};

// Defines a function that Claude can ask for. The data arrives already checked against the shape in "data".
export function defineFunction<E extends z.ZodObject>(f: { name: string; description: string; data: E; run: (data: z.infer<E>) => Promise<Result> }): AssistantFunction {
  return f as unknown as AssistantFunction;
}

// Talks with Claude. Claude never touches the database: it asks for a function, the app runs it and tells Claude the result.
export async function converse(messages: Message[], instructions: string, functions: AssistantFunction[]): Promise<{ text: string; steps: Step[] } | { error: string; steps: Step[] }> {
  const steps: Step[] = [];
  if (!claudeConnected()) return { error: "The Claude key is not connected yet.", steps };
  const claude = new Anthropic({ apiKey: KEY, timeout: 25_000, maxRetries: 1 });
  const chat: Anthropic.MessageParam[] = messages.map((m) => ({ role: m.from === "customer" ? "user" : "assistant", content: m.text }));
  const tools: Anthropic.Tool[] = functions.map((f) => ({
    name: f.name,
    description: f.description,
    strict: true,
    input_schema: z.toJSONSchema(f.data) as Anthropic.Tool.InputSchema,
  }));

  try {
    for (let round = 0; round < ROUNDS; round++) {
      const r = await claude.messages.create({ model: MODEL, max_tokens: 4000, system: instructions, output_config: { effort: "low" }, ...(tools.length ? { tools } : {}), messages: chat });
      const requests = r.content.filter((b) => b.type === "tool_use");
      if (r.stop_reason !== "tool_use" || requests.length === 0) {
        const text = r.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n").trim();
        return text ? { text, steps } : { error: "I could not answer that. Write it another way.", steps };
      }
      const results: Anthropic.ToolResultBlockParam[] = [];
      for (const p of requests) {
        const step = await runFunction(functions, p.name, p.input);
        steps.push(step);
        results.push({ type: "tool_result", tool_use_id: p.id, content: JSON.stringify(step.answer), is_error: "error" in step.answer });
      }
      chat.push({ role: "assistant", content: r.content }, { role: "user", content: results });
    }
    return { error: "I got tangled up with that question. Please make it shorter.", steps };
  } catch (e) {
    return { error: explain(e), steps };
  }
}

async function runFunction(functions: AssistantFunction[], name: string, data: unknown): Promise<Step> {
  const f = functions.find((x) => x.name === name);
  const checked = f?.data.safeParse(data);
  if (!f || !checked?.success) return { function: name, data, said: "Asked for something that does not exist", answer: { error: "That function does not exist or some data is missing." } };
  try {
    return { function: name, data: checked.data, ...(await f.run(checked.data as never)) };
  } catch (e) {
    console.error(name, e);
    return { function: name, data: checked.data, said: "A function failed", answer: { error: "The function failed. Tell the person to try again later." } };
  }
}

// Turns the most common errors into clear messages. The key never appears in them.
function explain(e: unknown): string {
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return "The Claude key does not work: it was copied wrong or it was deleted.";
  if (e instanceof Anthropic.RateLimitError) return "There are many messages at the same time. Wait a moment and try again.";
  if (e instanceof Anthropic.BadRequestError && e.message.includes("usage limits")) return "The key reached its spending limit.";
  if (e instanceof Anthropic.APIConnectionError) return "Claude took too long to answer. Try again.";
  console.error("converse", e instanceof Anthropic.APIError ? e.status : e);
  return "Something failed while answering. Try again.";
}

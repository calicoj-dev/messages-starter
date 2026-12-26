import "server-only";
import type { Conversation } from "@/lib/attend";
import type { AssistantFunction } from "@/lib/claude";

// Everything the assistant can do. If it is not on this list, it cannot do it.
// For now the list is empty: the assistant only talks.
export const functionsFor = (_chat: Conversation): AssistantFunction[] => [];

import { assistantConversationsLimiter } from "@/server/api-limiters";
import { getAssistantAccess } from "@/server/assistant-access";
import { readBoundedJson } from "@/server/bounded-body";
import { jsonError, noStoreHeaders, uuidPattern } from "@/server/role-access";
import type { Json } from "@/types/database";

type ConversationMessage = { role: "user" | "assistant"; content: string };
const maxMessages = 120;
const maxUserMessageLength = 2_000;
const maxAssistantMessageLength = 8_000;
const maxConversationBytes = 60_000;

async function getAuthenticatedClient(request: Request) {
  const access = await getAssistantAccess(true);
  if ("response" in access && access.response) return { response: access.response } as const;
  const user = access.user;
  if (!user) return { response: jsonError("Sign in with a renter account to access chat history.", 401) } as const;
  const expectedOwner = request.headers.get("X-Assistant-Owner");
  if (expectedOwner !== user.id) return { response: jsonError("Your account changed. Reload before accessing chats.", 409) } as const;
  return { supabase: access.supabase, user };
}

function parseMessages(value: unknown): ConversationMessage[] | null {
  if (!Array.isArray(value) || value.length < 2 || value.length > maxMessages) return null;
  const messages: ConversationMessage[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return null;
    const role = (item as { role?: unknown }).role;
    const content = (item as { content?: unknown }).content;
    if ((role !== "user" && role !== "assistant") || typeof content !== "string" || !content.trim()) return null;
    const maxMessageLength = role === "user" ? maxUserMessageLength : maxAssistantMessageLength;
    if (content.length > maxMessageLength) return null;
    messages.push({ role, content: content.trim() });
  }

  const serializedBytes = new TextEncoder().encode(JSON.stringify(messages)).byteLength;
  return serializedBytes <= maxConversationBytes && messages.some((message) => message.role === "user") ? messages : null;
}

function conversationTitle(messages: ConversationMessage[]) {
  const firstQuestion = messages.find((message) => message.role === "user")?.content.replace(/\s+/g, " ").trim();
  return firstQuestion ? firstQuestion.slice(0, 60) : "New chat";
}

function conversationPreview(messages: ConversationMessage[]) {
  const lastMessage = messages.at(-1);
  if (!lastMessage) return "";
  const sender = lastMessage.role === "assistant" ? "AbangCebu assistant" : "You";
  return `${sender}: ${lastMessage.content.replace(/\s+/g, " ").trim()}`.slice(0, 140);
}

function serializeConversation(row: { id: string; title: string; messages: Json; created_at: string; updated_at: string }) {
  const messages = parseMessages(row.messages);
  return {
    id: row.id,
    title: row.title,
    preview: messages ? conversationPreview(messages) : "",
    messages: messages ?? [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function checkRateLimit(request: Request, userId: string): Response | null {
  const limit = assistantConversationsLimiter.checkDetailed(request, userId);
  if (limit.allowed) return null;
  return Response.json(
    { error: "Too many conversation requests. Please wait a moment and try again." },
    { status: 429, headers: { ...noStoreHeaders, "Retry-After": String(limit.retryAfterSeconds) } },
  );
}

async function readJsonOrReply(
  request: Request,
  maxBytes: number,
  tooLargeError: string,
  invalidError: string,
): Promise<{ data: unknown } | { response: Response }> {
  const parsed = await readBoundedJson(request, maxBytes);
  if (!parsed.ok) {
    return {
      response: jsonError(
        parsed.reason === "too_large" ? tooLargeError : invalidError,
        parsed.reason === "too_large" ? 413 : 400,
      ),
    };
  }
  return { data: parsed.data };
}

export async function GET(request: Request) {
  const authenticated = await getAuthenticatedClient(request);
  if ("response" in authenticated) return authenticated.response;

  const rateLimited = checkRateLimit(request, authenticated.user.id);
  if (rateLimited) return rateLimited;

  const id = new URL(request.url).searchParams.get("id");
  if (id) {
    if (!uuidPattern.test(id)) return jsonError("This chat could not be found.", 400);
    const { data, error } = await authenticated.supabase.from("assistant_conversations")
      .select("id,title,messages,created_at,updated_at")
      .eq("id", id)
      .eq("user_id", authenticated.user.id)
      .maybeSingle();
    if (error) return jsonError("Chat history is unavailable right now.", 503);
    if (!data) return jsonError("This chat could not be found.", 404);
    return Response.json({ conversation: serializeConversation(data) }, { headers: noStoreHeaders });
  }

  const { data, error } = await authenticated.supabase.from("assistant_conversations")
    .select("id,title,messages,created_at,updated_at")
    .eq("user_id", authenticated.user.id)
    .order("updated_at", { ascending: false })
    .limit(30);
  if (error) return jsonError("Chat history is unavailable right now.", 503);

  const conversations = (data ?? []).map((row) => {
    const saved = serializeConversation(row);
    return { id: saved.id, title: saved.title, preview: saved.preview, createdAt: saved.createdAt, updatedAt: saved.updatedAt };
  });
  return Response.json({ conversations }, { headers: noStoreHeaders });
}

export async function POST(request: Request) {
  const authenticated = await getAuthenticatedClient(request);
  if ("response" in authenticated) return authenticated.response;

  const rateLimited = checkRateLimit(request, authenticated.user.id);
  if (rateLimited) return rateLimited;

  const parsed = await readJsonOrReply(request, 128 * 1024, "This conversation is too large to save.", "Send a valid conversation.");
  if ("response" in parsed) return parsed.response;
  const body = parsed.data;
  const messages = body && typeof body === "object" ? parseMessages((body as { messages?: unknown }).messages) : null;
  if (!messages) return jsonError("This conversation is invalid or too long to save.", 400);

  const { data, error } = await authenticated.supabase.from("assistant_conversations")
    .insert({ title: conversationTitle(messages), messages: messages as unknown as Json })
    .select("id,title,messages,created_at,updated_at")
    .single();
  if (error?.code === "54000") {
    return jsonError("You have reached the 50-conversation limit. Delete an old chat to save a new one.", 409);
  }
  if (error || !data) return jsonError("Chat history could not be saved.", 503);
  return Response.json({ conversation: serializeConversation(data) }, { status: 201, headers: noStoreHeaders });
}

export async function PATCH(request: Request) {
  const authenticated = await getAuthenticatedClient(request);
  if ("response" in authenticated) return authenticated.response;

  const rateLimited = checkRateLimit(request, authenticated.user.id);
  if (rateLimited) return rateLimited;

  const parsed = await readJsonOrReply(request, 128 * 1024, "This conversation is too large to save.", "Send a valid conversation.");
  if ("response" in parsed) return parsed.response;
  const body = parsed.data;
  const id = body && typeof body === "object" ? (body as { id?: unknown }).id : undefined;
  const messages = body && typeof body === "object" ? parseMessages((body as { messages?: unknown }).messages) : null;
  if (typeof id !== "string" || !uuidPattern.test(id) || !messages) {
    return jsonError("This conversation is invalid or too long to save.", 400);
  }

  const { data, error } = await authenticated.supabase.from("assistant_conversations")
    .update({ messages: messages as unknown as Json })
    .eq("id", id)
    .eq("user_id", authenticated.user.id)
    .select("id,title,messages,created_at,updated_at")
    .maybeSingle();
  if (error) return jsonError("Chat history could not be updated.", 503);
  if (!data) return jsonError("This chat could not be found.", 404);
  return Response.json({ conversation: serializeConversation(data) }, { headers: noStoreHeaders });
}

export async function DELETE(request: Request) {
  const authenticated = await getAuthenticatedClient(request);
  if ("response" in authenticated) return authenticated.response;

  const rateLimited = checkRateLimit(request, authenticated.user.id);
  if (rateLimited) return rateLimited;

  const parsed = await readJsonOrReply(request, 16 * 1024, "Request body is too large.", "Choose a chat to delete.");
  if ("response" in parsed) return parsed.response;
  const body = parsed.data;
  const id = body && typeof body === "object" ? (body as { id?: unknown }).id : undefined;
  if (typeof id !== "string" || !uuidPattern.test(id)) return jsonError("Choose a valid chat to delete.", 400);

  const { data, error } = await authenticated.supabase.from("assistant_conversations")
    .delete()
    .eq("id", id)
    .eq("user_id", authenticated.user.id)
    .select("id")
    .maybeSingle();
  if (error) return jsonError("This chat could not be deleted.", 503);
  if (!data) return jsonError("This chat could not be found.", 404);
  return Response.json({ success: true }, { headers: noStoreHeaders });
}

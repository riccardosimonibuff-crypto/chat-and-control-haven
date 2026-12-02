import { z } from "zod";

export const telegramUpdate = z.object({
  update_id: z.number().int().nonnegative().safe(),
  message: z.object({
    message_id: z.number().int(),
    from: z.object({ id: z.number().int().safe(), is_bot: z.boolean().optional() }).optional(),
    chat: z.object({ id: z.number().int().safe(), type: z.string() }),
    text: z.string().max(4096).optional(),
  }).optional(),
});
export function isAllowedTelegramChat(message: z.infer<typeof telegramUpdate>["message"], allowed: string) {
  return !!message && message.chat.type === "private" && String(message.chat.id) === allowed
    && String(message.from?.id) === allowed && message.from?.is_bot !== true;
}
export async function hashPairingCode(code: string) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code));
  return Array.from(new Uint8Array(hash), (v) => v.toString(16).padStart(2, "0")).join("");
}
export async function webhookSecret(key: string) { return hashPairingCode(`telegram-webhook:${key}`); }
export function splitTelegramText(text: string) {
  // Array.from preserves surrogate pairs such as emoji.
  const chars = Array.from(text);
  return Array.from({ length: Math.ceil(chars.length / 2000) }, (_, i) => chars.slice(i * 2000, (i + 1) * 2000).join(""));
}

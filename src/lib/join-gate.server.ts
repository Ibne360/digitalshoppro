/**
 * Forced-join gate: users must join the required channel/group before using the bot.
 * Server-only.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { getChatMember, type InlineButton } from "./telegram.server";
import type { Lang } from "./i18n.server";

export type JoinTarget = {
  key: "channel" | "group";
  chat: string;
  url: string;
  label: string;
};

const OK_STATUS = new Set(["member", "administrator", "creator", "restricted"]);

const TEXTS: Record<
  Lang,
  { title: string; desc: string; channel: string; group: string; verify: string; fail: string; ok: string }
> = {
  en: {
    title: "Join the required community",
    desc: "Join both spaces below, then tap ✅ Verify to continue.",
    channel: "Join Channel",
    group: "Join Group",
    verify: "Verify",
    fail: "You have not joined yet. Please join and tap Verify again.",
    ok: "Verified! Welcome aboard.",
  },
  bn: {
    title: "প্রয়োজনীয় কমিউনিটিতে যোগ দিন",
    desc: "নিচের দুটিতেই যোগ দিন, তারপর ✅ ভেরিফাই চাপুন।",
    channel: "চ্যানেলে যোগ দিন",
    group: "গ্রুপে যোগ দিন",
    verify: "ভেরিফাই",
    fail: "আপনি এখনো যোগ দেননি। যোগ দিয়ে আবার ভেরিফাই চাপুন।",
    ok: "ভেরিফাই সম্পন্ন! স্বাগতম।",
  },
  hi: {
    title: "आवश्यक कम्युनिटी जॉइन करें",
    desc: "नीचे दोनों जॉइन करें, फिर ✅ वेरीफाई दबाएँ।",
    channel: "चैनल जॉइन करें",
    group: "ग्रुप जॉइन करें",
    verify: "वेरीफाई",
    fail: "आपने अभी तक जॉइन नहीं किया। जॉइन करके फिर वेरीफाई दबाएँ।",
    ok: "वेरीफाई हो गया! स्वागत है।",
  },
  ur: {
    title: "مطلوبہ کمیونٹی میں شامل ہوں",
    desc: "نیچے دونوں میں شامل ہوں، پھر ✅ تصدیق دبائیں۔",
    channel: "چینل جوائن کریں",
    group: "گروپ جوائن کریں",
    verify: "تصدیق",
    fail: "آپ ابھی شامل نہیں ہوئے۔ شامل ہو کر دوبارہ تصدیق دبائیں۔",
    ok: "تصدیق ہوگئی! خوش آمدید۔",
  },
  ar: {
    title: "انضم إلى المجتمع المطلوب",
    desc: "انضم إلى الاثنين أدناه ثم اضغط ✅ تحقق للمتابعة.",
    channel: "انضم إلى القناة",
    group: "انضم إلى المجموعة",
    verify: "تحقق",
    fail: "لم تنضم بعد. انضم ثم اضغط تحقق مرة أخرى.",
    ok: "تم التحقق! أهلاً بك.",
  },
  vi: {
    title: "Tham gia cộng đồng bắt buộc",
    desc: "Tham gia cả hai bên dưới, sau đó nhấn ✅ Xác minh.",
    channel: "Tham gia Kênh",
    group: "Tham gia Nhóm",
    verify: "Xác minh",
    fail: "Bạn chưa tham gia. Hãy tham gia rồi nhấn Xác minh lại.",
    ok: "Đã xác minh! Chào mừng bạn.",
  },
};

function linkFor(chat: string, url: string) {
  if (url) return url;
  const handle = chat.replace(/^@/, "");
  return /^-?\d+$/.test(handle) ? "" : `https://t.me/${handle}`;
}

/** Settings cache (30s) — force-join config rarely changes. */
let targetsCache: { at: number; targets: JoinTarget[] } | null = null;
/** Users already verified recently; skips a Telegram round-trip on every tap. */
const verifiedUntil = new Map<number, number>();
const VERIFIED_TTL = 30 * 60_000;

export function clearJoinGateCache() {
  targetsCache = null;
  verifiedUntil.clear();
}

async function requiredTargets(): Promise<JoinTarget[]> {
  if (targetsCache && Date.now() - targetsCache.at < 30_000) return targetsCache.targets;
  const { data } = await supabaseAdmin
    .from("bot_settings")
    .select("key,value")
    .in("key", [
      "force_join_enabled",
      "required_channel",
      "required_channel_url",
      "required_group",
      "required_group_url",
    ]);

  const map: Record<string, string> = {};
  for (const row of data ?? []) map[row.key as string] = ((row.value as string) ?? "").trim();

  const cache = (targets: JoinTarget[]) => {
    targetsCache = { at: Date.now(), targets };
    return targets;
  };

  if (map.force_join_enabled === "off") return cache([]);

  const targets: JoinTarget[] = [];
  if (map.required_channel) {
    const url = linkFor(map.required_channel, map.required_channel_url);
    if (url) targets.push({ key: "channel", chat: map.required_channel, url, label: "channel" });
  }
  if (map.required_group) {
    const url = linkFor(map.required_group, map.required_group_url);
    if (url) targets.push({ key: "group", chat: map.required_group, url, label: "group" });
  }
  return cache(targets);
}

type MemberState = "yes" | "no" | "unknown";

async function memberState(chat: string, telegramId: number): Promise<MemberState> {
  try {
    const result = await getChatMember(chat, telegramId);
    return OK_STATUS.has(result.status) ? "yes" : "no";
  } catch (error) {
    const text = String(error);
    // Bot is not admin in the chat / chat misconfigured → we cannot verify.
    if (/chat not found|bot is not a member|not enough rights|CHAT_ADMIN_REQUIRED|member list is inaccessible/i.test(text)) {
      console.warn(`Force-join check unavailable for ${chat}: ${text}`);
      return "unknown";
    }
    return "no";
  }
}

/**
 * Returns null when the user may proceed, otherwise the join prompt to display.
 * When `verifying` is true, chats the bot cannot inspect are treated as passed,
 * so a misconfigured bot never traps the user permanently.
 */
export async function joinGate(
  telegramId: number,
  lang: Lang,
  verifying = false,
  persistedVerifiedUntil = 0,
): Promise<{ text: string; rows: InlineButton[][] } | null> {
  const targets = await requiredTargets();
  if (!targets.length) return null;

  // The database marker survives serverless cold starts; the Map handles warm requests.
  const cached = verifiedUntil.get(telegramId);
  if (!verifying && Math.max(cached ?? 0, persistedVerifiedUntil) > Date.now()) return null;

  const states = await Promise.all(targets.map((target) => memberState(target.chat, telegramId)));
  const passed = states.every((s) => (verifying ? s !== "no" : s === "yes"));
  if (passed) {
    verifiedUntil.set(telegramId, Date.now() + VERIFIED_TTL);
    return null;
  }
  verifiedUntil.delete(telegramId);

  const copy = TEXTS[lang] ?? TEXTS.en;
  const rows: InlineButton[][] = targets.map((target) => [
    {
      text: target.key === "channel" ? `📢 ${copy.channel}` : `💬 ${copy.group}`,
      url: target.url,
    },
  ]);
  rows.push([{ text: `✅ ${copy.verify}`, callback_data: "joinverify" }]);

  return { text: `📢 <b>${copy.title}</b>\n\n${copy.desc}`, rows };
}

export function joinCopy(lang: Lang) {
  return TEXTS[lang] ?? TEXTS.en;
}

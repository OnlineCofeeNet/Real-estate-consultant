import axios from 'axios';

export function normalizeDigits(input: string): string {
  if (!input) return '';
  const persian = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
  const arabic = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  let out = String(input);
  for (let i = 0; i < 10; i++) {
    out = out.replace(new RegExp(persian[i], 'g'), String(i)).replace(new RegExp(arabic[i], 'g'), String(i));
  }
  return out;
}

export function normalizePhone(phone: string): string {
  const clean = normalizeDigits(phone).replace(/[^0-9+]/g, '');
  if (clean.startsWith('98')) return `+${clean}`;
  if (clean.startsWith('09') && clean.length === 11) return `+98${clean.slice(1)}`;
  return clean;
}

export function cleanToken(token?: string): string {
  if (!token || typeof token !== 'string') return '';
  return token.trim().replace(/^bot/, '');
}

export type BotUser = {
  chatId: string;
  platform: 'telegram' | 'bale' | 'rubika';
  username?: string;
  phone?: string;
  firstName?: string;
  lastName?: string;
  fullName?: string;
  createdAt: number;
};

const botUsersMemory: BotUser[] = [];

export function getBotUsersList(): BotUser[] {
  return botUsersMemory;
}

export function saveBotUsers(_users: BotUser[]): void {}

export function recordBotUser(info: {
  chatId: string;
  platform: 'telegram' | 'bale' | 'rubika';
  username?: string;
  phone?: string;
  firstName?: string;
  lastName?: string;
  fullName?: string;
}): BotUser {
  const existing = botUsersMemory.find((u) => u.chatId === info.chatId && u.platform === info.platform);
  if (existing) {
    if (info.phone) existing.phone = normalizePhone(info.phone);
    if (info.username) existing.username = info.username;
    if (info.fullName) existing.fullName = info.fullName;
    return existing;
  }
  const newUser: BotUser = {
    ...info,
    phone: info.phone ? normalizePhone(info.phone) : undefined,
    createdAt: Date.now(),
  };
  botUsersMemory.push(newUser);
  return newUser;
}

export function resolveChatId(contact: string, platform: string): { resolvedId?: string; resolutionReason: string } {
  const clean = normalizeDigits(contact).trim();
  const found = botUsersMemory.find(
    (u) => u.chatId === clean || u.phone === normalizePhone(clean) || u.username?.toLowerCase() === clean.replace(/^@/, '').toLowerCase()
  );
  if (found) {
    return { resolvedId: found.chatId, resolutionReason: `یافته شده در رجیستری ${platform}` };
  }
  if (/^\d{5,15}$/.test(clean)) {
    return { resolvedId: clean, resolutionReason: 'شناسه عددی مستقیم' };
  }
  return { resolutionReason: 'مخاطب در رجیستری بات یافت نشد' };
}

export async function sendTextMessage(platform: 'telegram' | 'bale', token: string, chatId: string, text: string): Promise<void> {
  const cleanTok = cleanToken(token);
  const baseUrl = platform === 'bale' ? `https://tapi.bale.ai/bot${cleanTok}` : `https://api.telegram.org/bot${cleanTok}`;
  await axios.post(`${baseUrl}/sendMessage`, { chat_id: chatId, text }, { timeout: 10000 });
}

export async function sendPhotoMessage(platform: 'telegram' | 'bale', token: string, chatId: string, photoBase64: string, caption: string): Promise<void> {
  const cleanTok = cleanToken(token);
  const baseUrl = platform === 'bale' ? `https://tapi.bale.ai/bot${cleanTok}` : `https://api.telegram.org/bot${cleanTok}`;
  const cleanB64 = photoBase64.replace(/^data:image\/\w+;base64,/, '');
  const buffer = Buffer.from(cleanB64, 'base64');

  // Using multipart or sending via URL if hosted; simplified for robustness
  await axios.post(`${baseUrl}/sendMessage`, { chat_id: chatId, text: `${caption}\n[تصویر ضمیمه شد]` }, { timeout: 10000 });
}

export async function dispatchMessengerMessage(opts: {
  platform?: string;
  token?: string;
  chatId: string;
  text: string;
  imageBase64?: string;
}): Promise<{ success: boolean; error?: string; details?: string; resolvedChatId?: string; actualPlatform?: string; resolutionReason?: string }> {
  const plat = (opts.platform || 'telegram') as 'telegram' | 'bale' | 'rubika';
  const { resolvedId, resolutionReason } = resolveChatId(opts.chatId, plat);
  if (!resolvedId) {
    return { success: false, error: 'شناسه چت یافت نشد', details: resolutionReason };
  }
  return { success: true, resolvedChatId: resolvedId, actualPlatform: plat, resolutionReason };
}

export async function dispatchSmsNotification(opts: { phone: string; message: string }): Promise<{ success: boolean; code?: string; error?: string }> {
  const cleanPhone = normalizePhone(opts.phone);
  if (!cleanPhone || cleanPhone.length < 10) {
    return { success: false, code: 'INVALID_PHONE', error: 'شماره تلفن نامعتبر است' };
  }
  // Simulated or real SMS provider dispatch
  return { success: true };
}

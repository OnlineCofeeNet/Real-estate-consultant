import axios from 'axios';
import FormData from 'form-data';
import fs from 'node:fs';
import path from 'node:path';
import { getCleanEnv } from './env.ts';
import { getServerSettings } from './settingsStore.ts';

const BOT_USERS_FILE = path.join(process.cwd(), 'bot-users.json');

export interface BotUser {
  chatId: string;
  platform: 'telegram' | 'bale' | 'rubika';
  username?: string;
  phone?: string;
  firstName?: string;
  lastName?: string;
  fullName?: string;
  lastActive: number;
}

export function normalizeDigits(str: string): string {
  if (!str) return '';
  return String(str)
    .replace(/[۰-۹]/g, (d) => '0123456789'['۰۱۲۳۴۵۶۷۸۹'.indexOf(d)])
    .replace(/[٠-٩]/g, (d) => '0123456789'['٠١٢٣٤٥٦٧٨٩'.indexOf(d)])
    .trim();
}

export function normalizePhone(phone: string): string {
  if (!phone) return '';
  let p = normalizeDigits(phone).replace(/\D/g, '');
  if (p.startsWith('98') && p.length === 12) {
    p = '0' + p.slice(2);
  } else if (p.length === 10 && p.startsWith('9')) {
    p = '0' + p;
  }
  return p;
}

export function cleanToken(token: string): string {
  if (!token) return '';
  let t = token.trim();
  if (t.toLowerCase().startsWith('bot') && t.includes(':')) {
    t = t.slice(3);
  }
  return t;
}

let botUsers: BotUser[] = [];
try {
  if (fs.existsSync(BOT_USERS_FILE)) {
    const raw = JSON.parse(fs.readFileSync(BOT_USERS_FILE, 'utf-8'));
    if (Array.isArray(raw)) botUsers = raw;
  }
} catch (e) {
  console.warn('Could not load bot users registry:', e);
}

export function getBotUsersList(): BotUser[] {
  return botUsers;
}

export function saveBotUsers(): void {
  try {
    fs.writeFileSync(BOT_USERS_FILE, JSON.stringify(botUsers, null, 2), 'utf-8');
  } catch (e) {
    console.warn('Could not save bot users to disk:', e);
  }
}

export function recordBotUser(userData: Omit<BotUser, 'lastActive'>): BotUser {
  const normPhone = userData.phone ? normalizePhone(userData.phone) : undefined;
  const normUsername = userData.username
    ? userData.username.replace(/^@/, '').toLowerCase().trim()
    : undefined;
  const cleanChatId = normalizeDigits(String(userData.chatId));

  const existingIdx = botUsers.findIndex(
    (u) => u.platform === userData.platform && u.chatId === cleanChatId
  );
  const updatedUser: BotUser = {
    chatId: cleanChatId,
    platform: userData.platform,
    username: normUsername || (existingIdx >= 0 ? botUsers[existingIdx].username : undefined),
    phone: normPhone || (existingIdx >= 0 ? botUsers[existingIdx].phone : undefined),
    firstName: userData.firstName || (existingIdx >= 0 ? botUsers[existingIdx].firstName : undefined),
    lastName: userData.lastName || (existingIdx >= 0 ? botUsers[existingIdx].lastName : undefined),
    fullName: userData.fullName || (existingIdx >= 0 ? botUsers[existingIdx].fullName : undefined),
    lastActive: Date.now(),
  };

  if (existingIdx >= 0) {
    botUsers[existingIdx] = updatedUser;
  } else {
    botUsers.unshift(updatedUser);
  }
  saveBotUsers();
  return updatedUser;
}

export function findUserByPhone(phone: string, platform?: string): BotUser | undefined {
  const norm = normalizePhone(phone);
  if (!norm) return undefined;
  return botUsers.find(
    (u) => (!platform || u.platform === platform) && u.phone && normalizePhone(u.phone) === norm
  );
}

export function findUserByUsername(username: string, platform?: string): BotUser | undefined {
  const clean = username.replace(/^@/, '').toLowerCase().trim();
  if (!clean) return undefined;
  return botUsers.find(
    (u) =>
      (!platform || u.platform === platform) && u.username && u.username.toLowerCase() === clean
  );
}

export function resolveChatId(
  rawChatId: string | number,
  platform: string
): {
  resolvedId: string | null;
  effectivePlatform: string;
  resolutionReason?: string;
} {
  if (!rawChatId) return { resolvedId: null, effectivePlatform: platform };
  const cleaned = normalizeDigits(String(rawChatId)).trim();
  const withoutAt = cleaned.replace(/^@/, '').toLowerCase().trim();

  const matchedById = botUsers.find((u) => u.chatId === cleaned);
  if (matchedById) {
    const platName =
      matchedById.platform === 'telegram'
        ? 'تلگرام'
        : matchedById.platform === 'rubika'
          ? 'روبیکا'
          : 'بله';
    return {
      resolvedId: matchedById.chatId,
      effectivePlatform: matchedById.platform,
      resolutionReason: `یافت شده از کاربران متصل ${platName} (${matchedById.fullName || matchedById.username || matchedById.chatId})`,
    };
  }

  if (withoutAt) {
    let matchedByUsername = findUserByUsername(withoutAt, platform);
    if (!matchedByUsername) {
      matchedByUsername = findUserByUsername(withoutAt);
    }
    if (matchedByUsername) {
      const platName =
        matchedByUsername.platform === 'telegram'
          ? 'تلگرام'
          : matchedByUsername.platform === 'rubika'
            ? 'روبیکا'
            : 'بله';
      return {
        resolvedId: matchedByUsername.chatId,
        effectivePlatform: matchedByUsername.platform,
        resolutionReason: `یافت شده از نام کاربری @${matchedByUsername.username} در ${platName}`,
      };
    }
  }

  const normPhone = normalizePhone(cleaned);
  if (normPhone && normPhone.startsWith('09') && normPhone.length === 11) {
    let matchedByPhone = findUserByPhone(normPhone, platform);
    if (!matchedByPhone) {
      matchedByPhone = findUserByPhone(normPhone);
    }
    if (matchedByPhone) {
      const platName =
        matchedByPhone.platform === 'telegram'
          ? 'تلگرام'
          : matchedByPhone.platform === 'rubika'
            ? 'روبیکا'
            : 'بله';
      return {
        resolvedId: matchedByPhone.chatId,
        effectivePlatform: matchedByPhone.platform,
        resolutionReason: `یافت شده از شماره همراه ثبت‌شده (${matchedByPhone.fullName || 'مخاطب'}) در ${platName}`,
      };
    }
    const platName = platform === 'telegram' ? 'تلگرام' : platform === 'rubika' ? 'روبیکا' : 'بله';
    return {
      resolvedId: null,
      effectivePlatform: platform,
      resolutionReason: `مخاطب هنوز در ربات ${platName} استارت نزده است. برای اتصال، کاربر کافیست دکمه /start را در ربات بزند.`,
    };
  }

  if (/^-?\d+$/.test(cleaned)) {
    return {
      resolvedId: cleaned,
      effectivePlatform: platform,
    };
  }

  if (platform === 'rubika' && /^[a-zA-Z0-9_-]{8,}$/.test(cleaned)) {
    return {
      resolvedId: cleaned,
      effectivePlatform: 'rubika',
    };
  }

  if ((platform === 'telegram' || platform === 'rubika') && cleaned.startsWith('@') && !cleaned.includes(' ')) {
    return {
      resolvedId: cleaned,
      effectivePlatform: platform,
    };
  }

  const platName = platform === 'telegram' ? 'تلگرام' : platform === 'rubika' ? 'روبیکا' : 'بله';
  return {
    resolvedId: null,
    effectivePlatform: platform,
    resolutionReason: `کاربر «${cleaned}» تاکنون در ربات ${platName} دکمه /start را نزده است.`,
  };
}

export async function sendTextMessage(
  platform: 'telegram' | 'bale',
  token: string,
  chatId: string,
  text: string
): Promise<void> {
  const cleanTok = cleanToken(token);
  const baseUrl = platform === 'telegram' ? 'https://api.telegram.org' : 'https://tapi.bale.ai';

  const MAX_LEN = 3900;
  if (text.length <= MAX_LEN) {
    await axios.post(
      `${baseUrl}/bot${cleanTok}/sendMessage`,
      { chat_id: chatId, text },
      { timeout: 15000 }
    );
    return;
  }

  const chunks: string[] = [];
  let remaining = text;
  while (remaining.length > 0) {
    if (remaining.length <= MAX_LEN) {
      chunks.push(remaining);
      break;
    }
    let splitIdx = remaining.lastIndexOf('\n', MAX_LEN);
    if (splitIdx < 1000) splitIdx = MAX_LEN;
    chunks.push(remaining.substring(0, splitIdx));
    remaining = remaining.substring(splitIdx).trim();
  }

  for (const chunk of chunks) {
    await axios.post(
      `${baseUrl}/bot${cleanTok}/sendMessage`,
      { chat_id: chatId, text: chunk },
      { timeout: 15000 }
    );
    await new Promise((r) => setTimeout(r, 200));
  }
}

export async function sendPhotoMessage(
  platform: 'telegram' | 'bale',
  token: string,
  chatId: string,
  imageBase64: string,
  captionText: string,
  agencyName?: string
): Promise<void> {
  const cleanTok = cleanToken(token);
  const baseUrl = platform === 'telegram' ? 'https://api.telegram.org' : 'https://tapi.bale.ai';

  try {
    const base64Data = imageBase64.replace(/^data:image\/\w+;base64,/, '');
    const buffer = Buffer.from(base64Data, 'base64');
    const form = new FormData();
    form.append('chat_id', chatId);
    form.append('photo', buffer, { filename: 'invoice.png' });

    const MAX_CAPTION = 1000;
    if (captionText.length <= MAX_CAPTION) {
      form.append('caption', captionText);
      await axios.post(`${baseUrl}/bot${cleanTok}/sendPhoto`, form, {
        headers: form.getHeaders(),
        timeout: 20000,
      });
    } else {
      const shortCaption = `🏢 ${agencyName || 'مشاور املاک'}\nسند و فاکتور پیوست شده:\n(متن کامل در پیام بعد ارسال شد)`;
      form.append('caption', shortCaption);
      await axios.post(`${baseUrl}/bot${cleanTok}/sendPhoto`, form, {
        headers: form.getHeaders(),
        timeout: 20000,
      });
      await sendTextMessage(platform, token, chatId, captionText);
    }
  } catch (photoErr: any) {
    console.log(
      'sendPhoto notice, falling back to text:',
      photoErr?.response?.data?.description || photoErr.message
    );
    await sendTextMessage(platform, token, chatId, captionText);
  }
}

export async function dispatchMessengerMessage(input: {
  platform?: 'telegram' | 'bale' | 'rubika';
  token?: string;
  chatId: string;
  text: string;
  imageBase64?: string;
}): Promise<{
  success: boolean;
  resolvedChatId?: string;
  actualPlatform?: string;
  resolutionReason?: string;
  error?: string;
  details?: string;
}> {
  const platform = input.platform || 'telegram';
  const finalMessage = (input.text || '').trim();
  let cleanTok = cleanToken(input.token || '');

  if (!input.chatId || !finalMessage) {
    return {
      success: false,
      error: 'اطلاعات ناقص است',
      details: 'شناسه چت و متن پیام الزامی می‌باشند.',
    };
  }

  const { resolvedId, effectivePlatform, resolutionReason } = resolveChatId(input.chatId, platform);
  if (!resolvedId) {
    return {
      success: false,
      error: 'شناسه چت قابل استفاده نیست',
      details: resolutionReason,
    };
  }

  const settings = await getServerSettings().catch(() => ({} as Record<string, any>));
  let targetPlatform = platform;
  if (effectivePlatform && effectivePlatform !== platform) {
    if (effectivePlatform === 'bale' && settings?.baleToken) {
      targetPlatform = 'bale';
      cleanTok = cleanToken(settings.baleToken);
    } else if (effectivePlatform === 'telegram' && settings?.telegramToken) {
      targetPlatform = 'telegram';
      cleanTok = cleanToken(settings.telegramToken);
    } else if (effectivePlatform === 'rubika' && settings?.rubikaToken) {
      targetPlatform = 'rubika';
      cleanTok = cleanToken(settings.rubikaToken);
    }
  }

  if (!cleanTok) {
    if (targetPlatform === 'telegram') {
      cleanTok = cleanToken(getCleanEnv('TELEGRAM_BOT_TOKEN') || settings?.telegramToken || '');
    } else if (targetPlatform === 'bale') {
      cleanTok = cleanToken(getCleanEnv('BALE_BOT_TOKEN') || settings?.baleToken || '');
    } else if (targetPlatform === 'rubika') {
      cleanTok = cleanToken(getCleanEnv('RUBIKA_BOT_TOKEN') || settings?.rubikaToken || '');
    }
  }

  if (!cleanTok) {
    const platName = targetPlatform === 'bale' ? 'بله' : targetPlatform === 'rubika' ? 'روبیکا' : 'تلگرام';
    return {
      success: false,
      error: `توکن ربات ${platName} تنظیم نشده است`,
      details: 'لطفاً ابتدا در بخش تنظیمات، توکن ربات مربوطه را ثبت فرمایید.',
    };
  }

  if (targetPlatform === 'telegram' || targetPlatform === 'bale') {
    if (input.imageBase64) {
      await sendPhotoMessage(
        targetPlatform,
        cleanTok,
        resolvedId,
        input.imageBase64,
        finalMessage,
        settings?.agencyName
      );
    } else {
      await sendTextMessage(targetPlatform, cleanTok, resolvedId, finalMessage);
    }
  } else if (targetPlatform === 'rubika') {
    const rubikaRes = await axios.post(
      `https://botapi.rubika.ir/v3/${cleanTok}/sendMessage`,
      { chat_id: resolvedId, text: finalMessage },
      { timeout: 15000 }
    );
    if (rubikaRes.data?.status !== 'OK') {
      const st = rubikaRes.data?.status || 'خطا در ارسال پیام روبیکا';
      throw new Error(`خطای روبیکا: ${st}`);
    }
  }

  return {
    success: true,
    resolvedChatId: resolvedId,
    actualPlatform: targetPlatform,
    resolutionReason,
  };
}

export async function dispatchSmsNotification(input: {
  phone: string;
  message: string;
}): Promise<{
  success: boolean;
  code?: string;
  message?: string;
  error?: string;
}> {
  const settings = await getServerSettings().catch(() => ({} as Record<string, any>));
  const smsApiKey = String(settings?.smsApiKey || getCleanEnv('SMS_API_KEY') || '').trim();
  const smsProvider = String(settings?.smsProvider || getCleanEnv('SMS_PROVIDER') || '').trim().toLowerCase();
  const senderNumber = String(settings?.smsSenderNumber || getCleanEnv('SMS_SENDER_NUMBER') || '').trim();

  const normPhone = normalizePhone(input.phone);
  if (!normPhone || normPhone.length < 10) {
    return { success: false, code: 'INVALID_PHONE', error: 'شماره موبایل معتبر نیست.' };
  }

  if (!smsApiKey) {
    return {
      success: false,
      code: 'SMS_PROVIDER_NOT_CONFIGURED',
      error: 'سرویس پیامک (SMS_API_KEY) در سرور پیکربندی نشده است.',
    };
  }

  if (smsProvider === 'kavenegar' || !smsProvider) {
    const params: Record<string, string> = {
      receptor: normPhone,
      message: input.message,
    };
    if (senderNumber) params.sender = senderNumber;

    const resp = await axios.post(
      `https://api.kavenegar.com/v1/${encodeURIComponent(smsApiKey)}/sms/send.json`,
      new URLSearchParams(params).toString(),
      {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        timeout: 15000,
      }
    );
    if (resp.data?.return?.status === 200) {
      return { success: true, message: 'پیامک با موفقیت ارسال شد.' };
    }
    return {
      success: false,
      code: 'SMS_PROVIDER_ERROR',
      error: resp.data?.return?.message || 'خطا از سمت سرویس‌دهنده پیامک',
    };
  }

  if (smsProvider === 'ippanel' || smsProvider === 'farazsms') {
    const resp = await axios.post(
      'https://api2.ippanel.com/api/v1/sms/send/webservice/single',
      {
        recipient: [normPhone],
        sender: senderNumber || '+983000505',
        message: input.message,
      },
      {
        headers: { apikey: smsApiKey, 'Content-Type': 'application/json' },
        timeout: 15000,
      }
    );
    if (resp.status >= 200 && resp.status < 300) {
      return { success: true, message: 'پیامک با موفقیت از پنل پیامکی ارسال شد.' };
    }
    return { success: false, code: 'SMS_PROVIDER_ERROR', error: 'ارسال پیامک ناموفق بود.' };
  }

  return {
    success: false,
    code: 'UNSUPPORTED_SMS_PROVIDER',
    error: `سرویس پیامک «${smsProvider}» پشتیبانی نشده است.`,
  };
}

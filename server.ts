import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import cors from 'cors';
import axios from 'axios';
import FormData from 'form-data';
import { createServer as createViteServer } from 'vite';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import cookieParser from 'cookie-parser';
import { GoogleGenAI } from '@google/genai';
import { generateAiCompletion } from './src/server/aiService.ts';
import authRouter from './src/routes/auth.ts';
import devAiRouter, { recordServerError } from './src/routes/devAi.ts';
import financeRouter from './src/routes/finance.ts';
import apiRouter from './src/routes/api.ts';
import {
  authenticateUser,
  requireRole,
  requirePermission,
  csrfProtection,
  type AuthenticatedRequest,
} from './src/server/rbac.ts';
import { getServerSettings, saveServerSettings } from './src/server/settingsStore.ts';
import { checkDatabaseHealth } from './src/db/index.ts';
import { getCleanEnv } from './src/server/env.ts';

// Path for registered bot users registry on disk
const BOT_USERS_FILE = path.join(process.cwd(), 'bot-users.json');

// Digits and phone normalization
function normalizeDigits(str: string): string {
  if (!str) return '';
  return String(str)
    .replace(/[۰-۹]/g, d => '0123456789'['۰۱۲۳۴۵۶۷۸۹'.indexOf(d)])
    .replace(/[٠-٩]/g, d => '0123456789'['٠١٢٣٤٥٦٧٨٩'.indexOf(d)])
    .trim();
}

function normalizePhone(phone: string): string {
  if (!phone) return '';
  let p = normalizeDigits(phone).replace(/\D/g, '');
  if (p.startsWith('98') && p.length === 12) {
    p = '0' + p.slice(2);
  } else if (p.length === 10 && p.startsWith('9')) {
    p = '0' + p;
  }
  return p;
}

function cleanToken(token: string): string {
  if (!token) return '';
  let t = token.trim();
  // Strip duplicate 'bot' prefix if user mistakenly entered bot12345:ABC
  if (t.toLowerCase().startsWith('bot') && t.includes(':')) {
    t = t.slice(3);
  }
  return t;
}

// ----------------------------------------------------
// BOT USERS REGISTRY
// ----------------------------------------------------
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

let botUsers: BotUser[] = [];
try {
  if (fs.existsSync(BOT_USERS_FILE)) {
    botUsers = JSON.parse(fs.readFileSync(BOT_USERS_FILE, 'utf-8'));
  }
} catch (e) {
  console.warn('Could not load bot users registry:', e);
}

function saveBotUsers() {
  try {
    fs.writeFileSync(BOT_USERS_FILE, JSON.stringify(botUsers, null, 2), 'utf-8');
  } catch (e) {
    console.warn('Could not save bot users to disk:', e);
  }
}

function recordBotUser(userData: Omit<BotUser, 'lastActive'>) {
  const normPhone = userData.phone ? normalizePhone(userData.phone) : undefined;
  const normUsername = userData.username ? userData.username.replace(/^@/, '').toLowerCase().trim() : undefined;
  const cleanChatId = normalizeDigits(String(userData.chatId));

  const existingIdx = botUsers.findIndex(u => u.platform === userData.platform && u.chatId === cleanChatId);
  const updatedUser: BotUser = {
    chatId: cleanChatId,
    platform: userData.platform,
    username: normUsername || (existingIdx >= 0 ? botUsers[existingIdx].username : undefined),
    phone: normPhone || (existingIdx >= 0 ? botUsers[existingIdx].phone : undefined),
    firstName: userData.firstName || (existingIdx >= 0 ? botUsers[existingIdx].firstName : undefined),
    lastName: userData.lastName || (existingIdx >= 0 ? botUsers[existingIdx].lastName : undefined),
    fullName: userData.fullName || (existingIdx >= 0 ? botUsers[existingIdx].fullName : undefined),
    lastActive: Date.now()
  };

  if (existingIdx >= 0) {
    botUsers[existingIdx] = updatedUser;
  } else {
    botUsers.unshift(updatedUser);
  }
  saveBotUsers();
}

function findUserByPhone(phone: string, platform?: string): BotUser | undefined {
  const norm = normalizePhone(phone);
  if (!norm) return undefined;
  return botUsers.find(u => (!platform || u.platform === platform) && u.phone && normalizePhone(u.phone) === norm);
}

function findUserByUsername(username: string, platform?: string): BotUser | undefined {
  const clean = username.replace(/^@/, '').toLowerCase().trim();
  if (!clean) return undefined;
  return botUsers.find(u => (!platform || u.platform === platform) && u.username && u.username.toLowerCase() === clean);
}

function resolveChatId(rawChatId: string | number, platform: string): {
  resolvedId: string | null;
  effectivePlatform: string;
  resolutionReason?: string;
} {
  if (!rawChatId) return { resolvedId: null, effectivePlatform: platform };
  const cleaned = normalizeDigits(String(rawChatId)).trim();
  const withoutAt = cleaned.replace(/^@/, '').toLowerCase().trim();

  // 1. Direct match by registered Chat ID across botUsers
  const matchedById = botUsers.find(u => u.chatId === cleaned);
  if (matchedById) {
    const platName = matchedById.platform === 'telegram' ? 'تلگرام' : matchedById.platform === 'rubika' ? 'روبیکا' : 'بله';
    return {
      resolvedId: matchedById.chatId,
      effectivePlatform: matchedById.platform,
      resolutionReason: `یافت شده از کاربران متصل ${platName} (${matchedById.fullName || matchedById.username || matchedById.chatId})`
    };
  }

  // 2. Direct match by username
  if (withoutAt) {
    let matchedByUsername = findUserByUsername(withoutAt, platform);
    if (!matchedByUsername) {
      matchedByUsername = findUserByUsername(withoutAt);
    }
    if (matchedByUsername) {
      const platName = matchedByUsername.platform === 'telegram' ? 'تلگرام' : matchedByUsername.platform === 'rubika' ? 'روبیکا' : 'بله';
      return {
        resolvedId: matchedByUsername.chatId,
        effectivePlatform: matchedByUsername.platform,
        resolutionReason: `یافت شده از نام کاربری @${matchedByUsername.username} در ${platName}`
      };
    }
  }

  // 3. Check if it's a phone number (09..., +98..., 98..., 9...)
  const normPhone = normalizePhone(cleaned);
  if (normPhone && normPhone.startsWith('09') && normPhone.length === 11) {
    let matchedByPhone = findUserByPhone(normPhone, platform);
    if (!matchedByPhone) {
      matchedByPhone = findUserByPhone(normPhone);
    }
    if (matchedByPhone) {
      const platName = matchedByPhone.platform === 'telegram' ? 'تلگرام' : matchedByPhone.platform === 'rubika' ? 'روبیکا' : 'بله';
      return {
        resolvedId: matchedByPhone.chatId,
        effectivePlatform: matchedByPhone.platform,
        resolutionReason: `یافت شده از شماره همراه ${normPhone} (${matchedByPhone.fullName || matchedByPhone.phone}) در ${platName}`
      };
    }
    const platName = platform === 'telegram' ? 'تلگرام' : platform === 'rubika' ? 'روبیکا' : 'بله';
    return {
      resolvedId: null,
      effectivePlatform: platform,
      resolutionReason: `شماره ${normPhone} هنوز در ربات ${platName} استارت نزده است. برای اتصال، کاربر کافیست دکمه /start را در ربات بزند.`
    };
  }

  // 4. If it's a negative or standard numeric ID (e.g. 123456789 or -100123456789 for groups)
  if (/^-?\d+$/.test(cleaned)) {
    return {
      resolvedId: cleaned,
      effectivePlatform: platform
    };
  }

  // 5. If it's a Rubika chat ID / GUID (e.g. b0..., u0..., c0..., g0... or alphanumeric identifier)
  if (platform === 'rubika' && /^[a-zA-Z0-9_-]{8,}$/.test(cleaned)) {
    return {
      resolvedId: cleaned,
      effectivePlatform: 'rubika'
    };
  }

  // 6. If it's a public channel or public supergroup (starts with @ and no spaces)
  if ((platform === 'telegram' || platform === 'rubika') && cleaned.startsWith('@') && !cleaned.includes(' ')) {
    return {
      resolvedId: cleaned,
      effectivePlatform: platform
    };
  }

  const platName = platform === 'telegram' ? 'تلگرام' : platform === 'rubika' ? 'روبیکا' : 'بله';
  return {
    resolvedId: null,
    effectivePlatform: platform,
    resolutionReason: `کاربر «${cleaned}» تاکنون در ربات ${platName} دکمه /start را نزده است. طبق قوانین پیام‌رسان‌ها، ربات‌ها اجازه شروع مکالمه بدون استارت کاربر را ندارند.`
  };
}

// ----------------------------------------------------
// SETTINGS PERSISTENCE (PostgreSQL via settingsStore)
// ----------------------------------------------------
async function loadSettingsSafe(): Promise<Record<string, any>> {
  try {
    return await getServerSettings();
  } catch (e) {
    console.warn('Could not load server settings from PostgreSQL:', e);
    return {};
  }
}

function getAgencySignature(settings: any): string {
  if (!settings) return '';
  const lines: string[] = [];
  lines.push('────────────────────────');
  if (settings.agencyName) {
    lines.push(`🏢 ${settings.agencyName}${settings.slogan ? ` (${settings.slogan})` : ''}`);
  }
  
  const allPhones = [settings.phone1, ...(settings.additionalPhones || [])].filter((p: any) => Boolean(p && String(p).trim()));
  if (allPhones.length > 0) {
    lines.push(`📞 تلفن تماس: ${allPhones.join(' - ')}`);
  }

  if (settings.address) {
    lines.push(`📍 آدرس: ${settings.address}`);
  }

  const socials: string[] = [];
  if (settings.telegramAgencyId) socials.push(`تلگرام: ${settings.telegramAgencyId}`);
  if (settings.baleAgencyId) socials.push(`بله: ${settings.baleAgencyId}`);
  if (settings.rubikaAgencyId) socials.push(`روبیکا: ${settings.rubikaAgencyId}`);
  if (settings.instagramAgencyId) socials.push(`اینستاگرام: ${settings.instagramAgencyId}`);
  
  if (socials.length > 0) {
    lines.push(`🌐 راه‌های ارتباطی:\n   ${socials.join('\n   ')}`);
  }

  return lines.join('\n');
}

function buildWelcomeMessage(settings: any, fromName: string = 'کاربر گرامی', chatId?: string | number): string {
  const raw = settings?.defaultMessages?.welcome || 
    'سلام 🌹\nبه سامانه هوشمند اطلاعرسانی {نام_املاک} خوش آمدید.\n\nجهت استفاده از خدمات، دریافت صورتحسابها، فاکتورها و دسترسی به اطلاعات قراردادها در خدمت شما هستیم.';
  
  const formatted = raw
    .replace(/{نام_املاک}/g, settings?.agencyName || 'مشاور املاک')
    .replace(/{نام_مشتری}/g, fromName)
    .replace(/{تلفن_املاک}/g, settings?.phone1 || '')
    .replace(/{آدرس_املاک}/g, settings?.address || '');

  const idSection = chatId ? `\n\n📌 شناسه عددی چت شما (Chat ID): ${chatId}\n(از این شناسه برای ثبت در سیستم مشاور املاک می‌توانید استفاده فرمایید)` : '';
  const sig = getAgencySignature(settings);
  const bodyWithId = `${formatted.trim()}${idSection}`;
  return sig ? `${bodyWithId}\n\n${sig}` : bodyWithId;
}

// ----------------------------------------------------
// MESSAGE SENDER HELPERS (CHUNKED & RETRYABLE)
// ----------------------------------------------------
async function sendTextMessage(platform: 'telegram' | 'bale', token: string, chatId: string, text: string) {
  const cleanTok = cleanToken(token);
  const baseUrl = platform === 'telegram' ? 'https://api.telegram.org' : 'https://tapi.bale.ai';

  // Telegram text limit is 4096. Bale limit is 4000. Chunk if needed.
  const MAX_LEN = 3900;
  if (text.length <= MAX_LEN) {
    await axios.post(`${baseUrl}/bot${cleanTok}/sendMessage`, {
      chat_id: chatId,
      text: text
    }, { timeout: 15000 });
    return;
  }

  // Split into chunks by newline or length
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
    await axios.post(`${baseUrl}/bot${cleanTok}/sendMessage`, {
      chat_id: chatId,
      text: chunk
    }, { timeout: 15000 });
    await new Promise(r => setTimeout(r, 200));
  }
}

async function sendPhotoMessage(
  platform: 'telegram' | 'bale',
  token: string,
  chatId: string,
  imageBase64: string,
  captionText: string,
  agencyName?: string
) {
  const cleanTok = cleanToken(token);
  const baseUrl = platform === 'telegram' ? 'https://api.telegram.org' : 'https://tapi.bale.ai';

  try {
    const base64Data = imageBase64.replace(/^data:image\/\w+;base64,/, "");
    const buffer = Buffer.from(base64Data, 'base64');
    const form = new FormData();
    form.append('chat_id', chatId);
    form.append('photo', buffer, { filename: 'invoice.png' });

    // Telegram and Bale limit captions strictly to 1024 characters!
    const MAX_CAPTION = 1000;
    if (captionText.length <= MAX_CAPTION) {
      form.append('caption', captionText);
      await axios.post(`${baseUrl}/bot${cleanTok}/sendPhoto`, form, {
        headers: form.getHeaders(),
        timeout: 20000
      });
    } else {
      // Send photo with concise summary caption, then follow up with full message
      const shortCaption = `🏢 ${agencyName || 'مشاور املاک'}\nسند و فاکتور پیوست شده:\n(متن کامل در پیام بعد ارسال شد)`;
      form.append('caption', shortCaption);
      await axios.post(`${baseUrl}/bot${cleanTok}/sendPhoto`, form, {
        headers: form.getHeaders(),
        timeout: 20000
      });

      // Send the full text as follow-up
      await sendTextMessage(platform, token, chatId, captionText);
    }
  } catch (photoErr: any) {
    console.log('sendPhoto notice, automatically falling back to text message:', photoErr?.response?.data?.description || photoErr.message);
    // Graceful fallback: Deliver message text so invoice or reminder is never lost
    await sendTextMessage(platform, token, chatId, captionText);
  }
}

// ----------------------------------------------------
// TELEGRAM POLLING CONTROLLER
// ----------------------------------------------------
let telegramPollingActive = false;
let currentTelegramToken = '';
let lastTelegramUpdateId = 0;

async function handleTelegramUpdate(token: string, update: any) {
  if (!update.message) return;
  const msg = update.message;
  const chatId = msg.chat?.id;
  if (!chatId) return;

  const text = (msg.text || '').trim();
  const fromName = [msg.from?.first_name, msg.from?.last_name].filter(Boolean).join(' ') || 'کاربر گرامی';
  const cleanChatId = String(chatId);

  // Register or update user in registry
  recordBotUser({
    chatId: cleanChatId,
    platform: 'telegram',
    username: msg.from?.username,
    phone: msg.contact?.phone_number,
    firstName: msg.from?.first_name,
    lastName: msg.from?.last_name,
    fullName: fromName
  });

  const replyMarkup = {
    keyboard: [
      [{ text: '📱 ارسال شماره تماس جهت استعلام قراردادها', request_contact: true }],
      [{ text: '📇 کارت ویزیت مشاور املاک' }, { text: '🏢 اطلاعات تماس و آدرس املاک' }]
    ],
    resize_keyboard: true,
    one_time_keyboard: false
  };

  try {
    const settings = await loadSettingsSafe();

    // 1. /start command
    if (text.startsWith('/start')) {
      const welcomeText = buildWelcomeMessage(settings, fromName, cleanChatId);
      await axios.post(`https://api.telegram.org/bot${token}/sendMessage`, {
        chat_id: chatId,
        text: welcomeText,
        reply_markup: replyMarkup
      });
      return;
    }

    // 2. User shared contact number
    if (msg.contact) {
      const rawPhone = msg.contact.phone_number;
      const normPhone = normalizePhone(rawPhone);
      recordBotUser({
        chatId: cleanChatId,
        platform: 'telegram',
        username: msg.from?.username,
        phone: normPhone,
        firstName: msg.from?.first_name,
        lastName: msg.from?.last_name,
        fullName: fromName
      });

      const ack = `جناب/سرکار ${fromName}،\nشماره تماس شما (${normPhone}) با موفقیت در سامانه ${settings?.agencyName || 'مشاور املاک'} متصل شد.\n\n📌 شناسه عددی چت شما: ${cleanChatId}\nاز این پس صورتحساب‌ها، فاکتورها و موعد قراردادهای شما مستقیماً از طریق همین ربات برای شما ارسال می‌گردد.`;
      const fullAck = getAgencySignature(settings) ? `${ack}\n\n${getAgencySignature(settings)}` : ack;
      await axios.post(`https://api.telegram.org/bot${token}/sendMessage`, {
        chat_id: chatId,
        text: fullAck,
        reply_markup: replyMarkup
      });
      return;
    }

    // 3. User requested Business Card
    if (text === '📇 کارت ویزیت مشاور املاک') {
      const rawCard = settings?.defaultMessages?.businessCard || 
        `مشاور املاک تخصصی ${settings?.agencyName || ''}. جهت کسب اطلاعات بیشتر با ما در ارتباط باشید.`;
      const cardText = rawCard
        .replace(/{نام_املاک}/g, settings?.agencyName || '')
        .replace(/{phone1}/g, settings?.phone1 || '')
        .replace(/{تلفن_املاک}/g, settings?.phone1 || '');
      const fullCard = getAgencySignature(settings) ? `${cardText}\n\n${getAgencySignature(settings)}` : cardText;

      if (settings?.logoBase64) {
        try {
          await sendPhotoMessage('telegram', token, cleanChatId, settings.logoBase64, fullCard, settings?.agencyName);
          return;
        } catch (err) {
          // fallback to text
        }
      }

      await axios.post(`https://api.telegram.org/bot${token}/sendMessage`, {
        chat_id: chatId,
        text: fullCard,
        reply_markup: replyMarkup
      });
      return;
    }

    // 4. User requested Agency Info
    if (text === '🏢 اطلاعات تماس و آدرس املاک') {
      const infoText = `اطلاعات و راه‌های ارتباطی با مشاور املاک:\n\n${getAgencySignature(settings) || 'اطلاعات املاک ثبت نشده است.'}`;
      await axios.post(`https://api.telegram.org/bot${token}/sendMessage`, {
        chat_id: chatId,
        text: infoText,
        reply_markup: replyMarkup
      });
      return;
    }

    // 5. Default reply for any other message: context-aware response
    const greetings = ['سلام', 'درود', 'hi', 'hello', 'start', 'شروع'];
    const lowerText = text.toLowerCase().trim();
    const isGreeting = greetings.some(g => lowerText.includes(g));
    
    let defaultReply = '';
    if (isGreeting) {
      defaultReply = buildWelcomeMessage(settings, fromName, cleanChatId);
    } else {
      defaultReply = `کاربر گرامی ${fromName}،
پیام شما دریافت شد:
«${text.substring(0, 50)}${text.length > 50 ? '...' : ''}»

جهت استفاده از خدمات، لطفا از گزینه‌های منو استفاده نمایید.`;
    }

    await axios.post(`https://api.telegram.org/bot${token}/sendMessage`, {
      chat_id: chatId,
      text: defaultReply,
      reply_markup: replyMarkup
    });
  } catch (err: any) {
    console.log('Notice handling Telegram update:', err?.response?.data?.description || err.message);
  }
}

async function startTelegramPolling(token: string) {
  const cleanTok = cleanToken(token);
  if (!cleanTok) return;
  
  if (currentTelegramToken === cleanTok && telegramPollingActive) {
    return; // Already polling
  }

  telegramPollingActive = false;
  currentTelegramToken = cleanTok;
  await new Promise(r => setTimeout(r, 600));

  // Delete any old webhook to avoid conflicts
  try {
    await axios.post(`https://api.telegram.org/bot${cleanTok}/deleteWebhook`, {
      drop_pending_updates: false
    });
    console.log('Telegram webhook verified clear.');
  } catch (e: any) {
    console.log('Notice: deleteWebhook response:', e?.response?.data?.description || e.message);
  }

  telegramPollingActive = true;
  console.log(`Starting Telegram polling for token [${cleanTok.slice(0, 8)}...]`);

  // Background polling loop
  (async () => {
    while (telegramPollingActive && currentTelegramToken === cleanTok) {
      try {
        const res = await axios.post(`https://api.telegram.org/bot${cleanTok}/getUpdates`, {
          offset: lastTelegramUpdateId + 1,
          timeout: 12
        }, { timeout: 20000 });

        if (res.data?.ok && Array.isArray(res.data.result)) {
          for (const update of res.data.result) {
            if (update.update_id > lastTelegramUpdateId) {
              lastTelegramUpdateId = update.update_id;
            }
            await handleTelegramUpdate(cleanTok, update);
          }
        }
      } catch (err: any) {
        await new Promise(r => setTimeout(r, 3000));
      }
    }
  })();
}

// ----------------------------------------------------
// BALE POLLING CONTROLLER
// ----------------------------------------------------
let balePollingActive = false;
let currentBaleToken = '';
let lastBaleUpdateId = 0;

async function handleBaleUpdate(token: string, update: any) {
  if (!update.message) return;
  const msg = update.message;
  const chatId = msg.chat?.id;
  if (!chatId) return;

  const text = (msg.text || '').trim();
  const fromName = [msg.from?.first_name, msg.from?.last_name].filter(Boolean).join(' ') || 'کاربر گرامی';
  const cleanChatId = String(chatId);

  // Record user in registry
  recordBotUser({
    chatId: cleanChatId,
    platform: 'bale',
    username: msg.from?.username,
    phone: msg.contact?.phone_number,
    firstName: msg.from?.first_name,
    lastName: msg.from?.last_name,
    fullName: fromName
  });

  const replyMarkup = {
    keyboard: [
      [{ text: '📱 ارسال شماره تماس جهت استعلام قراردادها', request_contact: true }],
      [{ text: '📇 کارت ویزیت مشاور املاک' }, { text: '🏢 اطلاعات تماس و آدرس املاک' }]
    ],
    resize_keyboard: true,
    one_time_keyboard: false
  };

  try {
    const settings = await loadSettingsSafe();

    if (text.startsWith('/start')) {
      const welcomeText = buildWelcomeMessage(settings, fromName, cleanChatId);
      await axios.post(`https://tapi.bale.ai/bot${token}/sendMessage`, {
        chat_id: chatId,
        text: welcomeText,
        reply_markup: replyMarkup
      });
      return;
    }

    if (msg.contact) {
      const rawPhone = msg.contact.phone_number;
      const normPhone = normalizePhone(rawPhone);
      recordBotUser({
        chatId: cleanChatId,
        platform: 'bale',
        username: msg.from?.username,
        phone: normPhone,
        firstName: msg.from?.first_name,
        lastName: msg.from?.last_name,
        fullName: fromName
      });

      const ack = `جناب/سرکار ${fromName}،\nشماره تماس شما (${normPhone}) با موفقیت در سامانه بله ${settings?.agencyName || 'مشاور املاک'} ثبت شد.\n\n📌 شناسه عددی شما: ${cleanChatId}\nاز این پس پیام‌ها و فاکتورهای شما از همین طریق ارسال خواهد شد.`;
      const fullAck = getAgencySignature(settings) ? `${ack}\n\n${getAgencySignature(settings)}` : ack;
      await axios.post(`https://tapi.bale.ai/bot${token}/sendMessage`, {
        chat_id: chatId,
        text: fullAck,
        reply_markup: replyMarkup
      });
      return;
    }

    if (text === '📇 کارت ویزیت مشاور املاک') {
      const rawCard = settings?.defaultMessages?.businessCard || 
        `مشاور املاک تخصصی ${settings?.agencyName || ''}. جهت کسب اطلاعات بیشتر با ما در ارتباط باشید.`;
      const cardText = rawCard
        .replace(/{نام_املاک}/g, settings?.agencyName || '')
        .replace(/{phone1}/g, settings?.phone1 || '')
        .replace(/{تلفن_املاک}/g, settings?.phone1 || '');
      const fullCard = getAgencySignature(settings) ? `${cardText}\n\n${getAgencySignature(settings)}` : cardText;

      await axios.post(`https://tapi.bale.ai/bot${token}/sendMessage`, {
        chat_id: chatId,
        text: fullCard,
        reply_markup: replyMarkup
      });
      return;
    }

    if (text === '🏢 اطلاعات تماس و آدرس املاک') {
      const infoText = `اطلاعات و راه‌های ارتباطی با مشاور املاک:\n\n${getAgencySignature(settings) || 'اطلاعات املاک ثبت نشده است.'}`;
      await axios.post(`https://tapi.bale.ai/bot${token}/sendMessage`, {
        chat_id: chatId,
        text: infoText,
        reply_markup: replyMarkup
      });
      return;
    }

    // Default reply: context-aware response
    const greetings = ['سلام', 'درود', 'hi', 'hello', 'start', 'شروع'];
    const lowerText = text.toLowerCase().trim();
    const isGreeting = greetings.some(g => lowerText.includes(g));
    
    let defaultReply = '';
    if (isGreeting) {
      defaultReply = buildWelcomeMessage(settings, fromName, cleanChatId);
    } else {
      defaultReply = `کاربر گرامی ${fromName}،
پیام شما دریافت شد:
«${text.substring(0, 50)}${text.length > 50 ? '...' : ''}»

جهت استفاده از خدمات، لطفا از گزینه‌های منو استفاده نمایید.`;
    }

    await axios.post(`https://tapi.bale.ai/bot${token}/sendMessage`, {
      chat_id: chatId,
      text: defaultReply,
      reply_markup: replyMarkup
    });
  } catch (err: any) {
    console.log('Notice handling Bale update:', err?.response?.data?.description || err.message);
  }
}

async function startBalePolling(token: string) {
  const cleanTok = cleanToken(token);
  if (!cleanTok) return;

  if (currentBaleToken === cleanTok && balePollingActive) {
    return;
  }

  balePollingActive = false;
  currentBaleToken = cleanTok;
  await new Promise(r => setTimeout(r, 600));

  balePollingActive = true;
  console.log(`Starting Bale polling for token [${cleanTok.slice(0, 8)}...]`);

  (async () => {
    while (balePollingActive && currentBaleToken === cleanTok) {
      try {
        const res = await axios.post(`https://tapi.bale.ai/bot${cleanTok}/getUpdates`, {
          offset: lastBaleUpdateId + 1,
          limit: 10
        }, { timeout: 15000 });

        if (res.data?.ok && Array.isArray(res.data.result)) {
          for (const update of res.data.result) {
            if (update.update_id > lastBaleUpdateId) {
              lastBaleUpdateId = update.update_id;
            }
            await handleBaleUpdate(cleanTok, update);
          }
        }
      } catch (err: any) {
        await new Promise(r => setTimeout(r, 4000));
      }
    }
  })();
}

// ----------------------------------------------------
// RUBIKA POLLING CONTROLLER
// ----------------------------------------------------
let rubikaPollingActive = false;
let currentRubikaToken = '';
let lastRubikaOffsetId = '';

async function handleRubikaUpdate(token: string, update: any) {
  const chatId = update.chat_id;
  if (!chatId) return;

  const cleanChatId = String(chatId);
  const msgText = (update.new_message?.text || '').trim();
  const senderId = update.new_message?.sender_id;

  // Record user in registry
  recordBotUser({
    chatId: cleanChatId,
    platform: 'rubika',
    username: senderId,
    fullName: 'کاربر روبیکا'
  });

  try {
    const settings = await loadSettingsSafe();
    const greetings = ['سلام', 'درود', 'hi', 'hello', 'start', 'شروع'];
    const lowerText = msgText.toLowerCase().trim();
    const isGreeting = greetings.some(g => lowerText.includes(g));

    if (msgText.startsWith('/start') || update.type === 'StartedBot' || isGreeting) {
      const welcomeText = buildWelcomeMessage(settings, 'کاربر گرامی روبیکا', cleanChatId);
      await axios.post(`https://botapi.rubika.ir/v3/${token}/sendMessage`, {
        chat_id: cleanChatId,
        text: welcomeText
      }, { timeout: 10000 });
    } else if (msgText) {
      const defaultReply = `کاربر گرامی روبیکا،
پیام شما دریافت شد:
«${msgText.substring(0, 50)}${msgText.length > 50 ? '...' : ''}»

جهت استفاده از خدمات، لطفا از گزینه‌های منو استفاده نمایید.`;
      await axios.post(`https://botapi.rubika.ir/v3/${token}/sendMessage`, {
        chat_id: cleanChatId,
        text: defaultReply
      }, { timeout: 10000 });
    }
  } catch (err: any) {
    console.log('Notice handling Rubika update:', err?.response?.data || err.message);
  }
}

async function startRubikaPolling(token: string) {
  const cleanTok = cleanToken(token);
  if (!cleanTok) return;

  if (currentRubikaToken === cleanTok && rubikaPollingActive) {
    return;
  }

  rubikaPollingActive = false;
  currentRubikaToken = cleanTok;
  await new Promise(r => setTimeout(r, 600));

  rubikaPollingActive = true;
  console.log(`Starting Rubika polling for token [${cleanTok.slice(0, 8)}...]`);

  (async () => {
    while (rubikaPollingActive && currentRubikaToken === cleanTok) {
      try {
        const payload: any = { limit: 10 };
        if (lastRubikaOffsetId) {
          payload.offset_id = lastRubikaOffsetId;
        }
        const res = await axios.post(`https://botapi.rubika.ir/v3/${cleanTok}/getUpdates`, payload, { timeout: 15000 });

        if (res.data?.status === 'OK' && Array.isArray(res.data.data?.updates)) {
          for (const update of res.data.data.updates) {
            await handleRubikaUpdate(cleanTok, update);
          }
          if (res.data.data.next_offset_id) {
            lastRubikaOffsetId = res.data.data.next_offset_id;
          }
        }
      } catch (err: any) {
        await new Promise(r => setTimeout(r, 5000));
      }
    }
  })();
}

// Static reference data (provinces, cities, banks, document types, property features)
const STATIC_REFERENCE_DATA = {
  version: '2026.1',
  provinces: [
    { province: 'تهران', cities: ['تهران', 'شمیرانات', 'پردیس', 'لواسان', 'دماوند', 'شهریار', 'اسلامشهر', 'ورامین', 'رباط‌کریم', 'پاکدشت'] },
    { province: 'البرز', cities: ['کرج', 'فردیس', 'مهرشهر', 'هشتگرد', 'محمدشهر', 'ماهدشت', 'طالقان'] },
    { province: 'اصفهان', cities: ['اصفهان', 'کاشان', 'خمینی‌شهر', 'نجف‌آباد', 'شاهین‌شهر', 'فولادشهر', 'سپاهان‌شهر'] },
    { province: 'فارس', cities: ['شیراز', 'صدرا', 'مرودشت', 'جهرم', 'فسا', 'لار'] },
    { province: 'خراسان رضوی', cities: ['مشهد', 'نیشابور', 'سبزوار', 'طرقبه', 'شاندیز', 'تربت حیدریه'] },
    { province: 'آذربایجان شرقی', cities: ['تبریز', 'سهند', 'مراغه', 'مرند', 'اهر'] },
    { province: 'مازندران', cities: ['ساری', 'بابل', 'آمل', 'قائم‌شهر', 'نوشهر', 'چالوس', 'رامسر', 'تنکابن', 'بابلسر', 'متل‌قو'] },
    { province: 'گیلان', cities: ['رشت', 'بندر انزلی', 'لاهیجان', 'لنگرود', 'تالش', 'ماسال'] },
    { province: 'خوزستان', cities: ['اهواز', 'آبادان', 'دزفول', 'ماهشهر', 'خرمشهر'] },
    { province: 'قم', cities: ['قم', 'پردیسان'] },
    { province: 'کرمان', cities: ['کرمان', 'رفسنجان', 'سیرجان'] },
    { province: 'یزد', cities: ['یزد', 'میبد', 'اردکان'] },
    { province: 'هرمزگان', cities: ['بندرعباس', 'کیش', 'قشم'] },
    { province: 'آذربایجان غربی', cities: ['ارومیه', 'خوی', 'مهاباد'] },
    { province: 'همدان', cities: ['همدان', 'ملایر', 'نهاوند'] },
    { province: 'مرکزی', cities: ['اراک', 'ساوه', 'خمین'] },
    { province: 'قزوین', cities: ['قزوین', 'الوند'] },
    { province: 'گلستان', cities: ['گرگان', 'گنبد کاووس', 'کردکوی'] }
  ],
  cities: [
    'تهران', 'شمیرانات', 'پردیس', 'لواسان', 'دماوند', 'شهریار', 'اسلامشهر', 'ورامین', 'رباط‌کریم', 'پاکدشت',
    'کرج', 'فردیس', 'مهرشهر', 'هشتگرد', 'محمدشهر', 'ماهدشت', 'طالقان',
    'اصفهان', 'کاشان', 'خمینی‌شهر', 'نجف‌آباد', 'شاهین‌شهر', 'فولادشهر', 'سپاهان‌شهر',
    'شیراز', 'صدرا', 'مرودشت', 'جهرم', 'فسا', 'لار',
    'مشهد', 'نیشابور', 'سبزوار', 'طرقبه', 'شاندیز', 'تربت حیدریه',
    'تبریز', 'سهند', 'مراغه', 'مرند', 'اهر',
    'ساری', 'بابل', 'آمل', 'قائم‌شهر', 'نوشهر', 'چالوس', 'رامسر', 'تنکابن', 'بابلسر', 'متل‌قو',
    'رشت', 'بندر انزلی', 'لاهیجان', 'لنگرود', 'تالش', 'ماسال',
    'اهواز', 'آبادان', 'دزفول', 'ماهشهر', 'خرمشهر',
    'قم', 'پردیسان', 'کرمان', 'رفسنجان', 'سیرجان',
    'یزد', 'میبد', 'اردکان', 'بندرعباس', 'کیش', 'قشم',
    'ارومیه', 'خوی', 'مهاباد', 'همدان', 'ملایر', 'نهاوند',
    'اراک', 'ساوه', 'خمین', 'قزوین', 'الوند',
    'گرگان', 'گنبد کاووس', 'کردکوی'
  ],
  banks: [
    'بانک ملی ایران', 'بانک ملت', 'بانک صادرات ایران', 'بانک تجارت', 'بانک سپه',
    'بانک سامان', 'بانک پاسارگاد', 'بانک پارسیان', 'بانک آینده', 'بانک کشاورزی',
    'بانک مسکن', 'بانک رفاه کارگران', 'بانک شهر', 'بانک اقتصاد نوین', 'بانک کارآفرین',
    'بانک سینا', 'بانک دی', 'بانک گردشگری', 'بانک خاورمیانه', 'بانک سرمایه',
    'بانک قرض‌الحسنه مهر ایران', 'بانک قرض‌الحسنه رسالت', 'پست بانک ایران',
    'موسسه اعتباری ملل', 'موسسه اعتباری نور'
  ],
  documentTypes: ['تک برگ', 'منگوله‌دار', 'قولنامه‌ای', 'وکالتی', 'اوقافی', 'تعاونی', 'مشارکتی', 'مشاع'],
  propertyFeatures: ['آسانسور', 'پارکینگ', 'انباری', 'تراس / بالکن', 'لابی', 'سرایداری', 'استخر / سونا', 'روف‌گاردن', 'پکیج', 'کولر گازی']
};

// ----------------------------------------------------
// EXPRESS SERVER & API ROUTES
// ----------------------------------------------------
// Zod Validation Schemas
const sendMessageSchema = z.object({
  platform: z.enum(['telegram', 'bale', 'rubika']).optional().default('telegram'),
  token: z.string().optional(),
  chatId: z.string().min(1, 'شناسه چت الزامی است'),
  message: z.string().optional(),
  text: z.string().optional(),
  imageBase64: z.string().optional(),
  agencyId: z.string().optional().default('default_agency')
});

const sendSmsSchema = z.object({
  phone: z.string().min(10, 'شماره تلفن نامعتبر است'),
  message: z.string().min(1, 'متن پیامک الزامی است'),
  agencyId: z.string().optional().default('default_agency')
});

const registerUserSchema = z.object({
  chatId: z.union([z.string(), z.number()]).transform(v => String(v)),
  platform: z.enum(['telegram', 'bale', 'rubika']),
  username: z.string().optional(),
  phone: z.string().optional(),
  firstName: z.string().optional(),
  lastName: z.string().optional(),
  agencyId: z.string().optional().default('default_agency')
});

const generateDescriptionSchema = z.object({
  title: z.string().optional(),
  dealType: z.string(),
  propertyType: z.string(),
  area: z.number().or(z.string()),
  rooms: z.number().or(z.string()).optional(),
  floor: z.number().or(z.string()).optional(),
  neighborhood: z.string(),
  price: z.number().or(z.string()).optional(),
  deposit: z.number().or(z.string()).optional(),
  monthlyRent: z.number().or(z.string()).optional(),
  features: z.array(z.string()).optional().default([]),
  tone: z.enum(['luxury', 'friendly', 'formal', 'short']).optional().default('luxury')
});

const syncSettingsSchema = z.object({
  settings: z.record(z.string(), z.any()),
  agencyId: z.string().optional().default('default_agency')
});

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  // Enable trust proxy for reverse proxies (Render / Railway / Cloud Run / Vite dev server)
  app.set('trust proxy', 1);

  // Security: Helmet with lenient CSP for development and custom fonts/CDNs
  app.use(helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false
  }));

  const explicitOrigins = [
    ...(getCleanEnv('ALLOWED_ORIGIN')?.split(',') || []),
    getCleanEnv('RENDER_EXTERNAL_URL') || '',
    getCleanEnv('RAILWAY_PUBLIC_DOMAIN') ? `https://${getCleanEnv('RAILWAY_PUBLIC_DOMAIN')}` : '',
  ]
    .map((o) => o.trim())
    .filter(Boolean);

  app.use(cors((req, callback) => {
    const origin = req.headers.origin;
    if (!origin) return callback(null, { origin: true, credentials: true });
    if (explicitOrigins.includes(origin)) return callback(null, { origin: true, credentials: true });

    try {
      const u = new URL(origin);
      const reqHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
      if (
        (reqHost && u.host === reqHost) ||
        u.hostname === 'localhost' ||
        u.hostname === '127.0.0.1' ||
        u.hostname.endsWith('.run.app') ||
        u.hostname.endsWith('.onrender.com') ||
        u.hostname.endsWith('.up.railway.app') ||
        u.hostname.endsWith('.googleusercontent.com') ||
        u.hostname.endsWith('.aistudio.google.com')
      ) {
        return callback(null, { origin: true, credentials: true });
      }
    } catch {
      // invalid URL
    }
    return callback(new Error('Origin not allowed'));
  }));
  app.use(express.json({ limit: '50mb' }));
  app.use(cookieParser());

  // Security: Rate limiting for API endpoints to prevent abuse / brute force
  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 600, // Accommodate SPA + table queries per session safely
    standardHeaders: true,
    legacyHeaders: false,
    validate: { xForwardedForHeader: false, forwardedHeader: false },
    message: { success: false, error: 'تعداد درخواست‌ها بیش از حد مجاز است. لطفاً کمی بعد دوباره تلاش کنید.' }
  });

  const sendMsgLimiter = rateLimit({
    windowMs: 1 * 60 * 1000, // 1 minute
    max: 60, // Limit sending messages to 60 per minute per IP
    standardHeaders: true,
    legacyHeaders: false,
    validate: { xForwardedForHeader: false, forwardedHeader: false },
    message: { success: false, error: 'محدودیت نرخ ارسال پیام. لطفاً یک دقیقه دیگر تلاش کنید.' }
  });

  app.use('/api/', apiLimiter);
  app.use('/api', csrfProtection);
  app.use('/api/send-message', sendMsgLimiter);
  app.use('/api/bot/send-sms', sendMsgLimiter);

  // Mount Authentication & Role-Based Access Control Routes
  app.use('/api/auth', authRouter);

  // Mount Developer-Only AI Workbench & Code Diagnostics Routes
  app.use('/api/dev', devAiRouter);

  // Mount Server-Authoritative Finance Calculation & Payment Verification Routes
  app.use('/api/finance', financeRouter);

  // Cached Static Reference Data (provinces, cities, banks, document types)
  app.get('/api/static/reference-data', (req, res) => {
    const etag = `"static-ref-${STATIC_REFERENCE_DATA.version}"`;
    res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
    res.setHeader('ETag', etag);
    if (req.headers['if-none-match'] === etag) {
      return res.status(304).end();
    }
    return res.json({ success: true, data: STATIC_REFERENCE_DATA });
  });

  // API Route: Send message (Push from App to Client)
  app.post('/api/send-message', authenticateUser, async (req, res) => {
    // Validate request with Zod
    const validation = sendMessageSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(200).json({
        success: false,
        ok: false,
        error: 'اعتبارسنجی ناموفق بود',
        details: validation.error.issues.map(i => i.message).join('، ')
      });
    }

    const { platform, token, chatId, message, text, imageBase64, agencyId } = validation.data;
    const finalMessage = (message || text || '').trim();
    let cleanTok = cleanToken(token);

    if (!chatId || !finalMessage) {
      return res.status(200).json({ 
        success: false,
        ok: false,
        error: 'اطلاعات ناقص است', 
        details: 'شناسه چت و متن پیام الزامی می‌باشند.'
      });
    }

    // Resolve Chat ID and detect effective platform (e.g. converts username or phone into numeric Chat ID if registered)
    const { resolvedId, effectivePlatform, resolutionReason } = resolveChatId(chatId, platform);
    if (!resolvedId) {
      console.log(`Unresolved chat ID notice for ${platform}: [${chatId}] - ${resolutionReason}`);
      return res.status(200).json({
        success: false,
        ok: false,
        error: 'شناسه چت قابل استفاده نیست',
        details: resolutionReason || `ارسال مستقیم به «${chatId}» امکان‌پذیر نیست. مخاطب باید حداقل یک‌بار در ربات دکمه /start را زده باشد یا شناسه عددی (Chat ID) او ثبت شود.`
      });
    }

    // Load settings securely from PostgreSQL
    const settings = await loadSettingsSafe();

    // If target user is detected on another platform (e.g. registered on Bale while request was marked Telegram):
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

    // Fallback to environment variables or stored token if not supplied
    if (!cleanTok) {
      if (targetPlatform === 'telegram') {
        cleanTok = cleanToken(getCleanEnv('TELEGRAM_BOT_TOKEN') || settings?.telegramToken);
      } else if (targetPlatform === 'bale') {
        cleanTok = cleanToken(getCleanEnv('BALE_BOT_TOKEN') || settings?.baleToken);
      } else if (targetPlatform === 'rubika') {
        cleanTok = cleanToken(getCleanEnv('RUBIKA_BOT_TOKEN') || settings?.rubikaToken);
      }
    }

    if (!cleanTok) {
      const platName = targetPlatform === 'bale' ? 'بله' : targetPlatform === 'rubika' ? 'روبیکا' : 'تلگرام';
      return res.status(200).json({
        success: false,
        ok: false,
        error: `توکن ربات ${platName} تنظیم نشده است`,
        details: 'لطفاً ابتدا در بخش تنظیمات، توکن ربات مربوطه را ثبت فرمایید.'
      });
    }

    try {
      if (targetPlatform === 'telegram' || targetPlatform === 'bale') {
        if (imageBase64) {
          await sendPhotoMessage(targetPlatform, cleanTok, resolvedId, imageBase64, finalMessage, settings?.agencyName);
        } else {
          await sendTextMessage(targetPlatform, cleanTok, resolvedId, finalMessage);
        }
      } else if (targetPlatform === 'rubika') {
        const rubikaRes = await axios.post(`https://botapi.rubika.ir/v3/${cleanTok}/sendMessage`, {
          chat_id: resolvedId,
          text: finalMessage
        }, { timeout: 15000 });

        if (rubikaRes.data?.status !== 'OK') {
          const st = rubikaRes.data?.status || 'خطا در ارسال پیام روبیکا';
          if (st === 'INVALID_INPUT') {
            throw new Error('INVALID_INPUT: شناسه چت در روبیکا نامعتبر است یا مخاطب هنوز در ربات روبیکا /start نزده است.');
          }
          throw new Error(`خطای روبیکا: ${st}`);
        }
      } else {
        return res.status(200).json({ success: false, ok: false, error: 'پلتفرم پشتیبانی نشده است' });
      }

      res.json({
        success: true,
        ok: true,
        resolvedChatId: resolvedId,
        actualPlatform: targetPlatform,
        resolutionReason
      });
    } catch (error: any) {
      const apiData = error?.response?.data;
      const desc = apiData?.description || error.message || '';
      console.log(`Bot message notice (${targetPlatform}): ${desc}`);

      let friendlyError = 'خطا در ارسال پیام';

      if (desc.includes('chat not found') || desc.includes('no such group or user') || desc.includes('PEER_ID_INVALID') || desc.includes('INVALID_INPUT')) {
        const platName = targetPlatform === 'bale' ? 'بله' : targetPlatform === 'rubika' ? 'روبیکا' : 'تلگرام';
        friendlyError = `شناسه چت یافت نشد (کاربر هنوز در ربات ${platName} /start نزده است)`;
      } else if (desc.includes('MEDIA_CAPTION_TOO_LONG')) {
        friendlyError = 'متن توضیحات تصویر بیش از حد مجاز است';
      } else if (desc.includes('bot was blocked by the user')) {
        friendlyError = 'ربات توسط این کاربر مسدود (Block) شده است';
      } else if (desc.includes('user is deactivated')) {
        friendlyError = 'حساب کاربری مخاطب غیرفعال شده است';
      } else if (desc.includes('Unauthorized') || desc.includes('Not Found')) {
        friendlyError = 'توکن ربات نامعتبر است. لطفاً توکن را در تنظیمات بررسی فرمایید.';
      }

      res.status(200).json({
        success: false,
        ok: false,
        error: friendlyError,
        details: desc
      });
    }
  });

  // API Route: Connected Bot Users list
  
  // Auto Backup API (Online Backup) - Admin Only Server Guard
  const BACKUP_FILE = path.join(process.cwd(), 'backup.json');

  app.post('/api/backup', authenticateUser, requireRole('admin'), express.text({ type: '*/*', limit: '50mb' }), (req, res) => {
    try {
      const data = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
      fs.writeFileSync(BACKUP_FILE, data, 'utf8');
      res.json({ success: true });
    } catch (err: any) {
      recordServerError('POST /api/backup', err);
      res.status(500).json({ success: false, error: 'خطا در ذخیره‌سازی نسخه پشتیبان سرور.' });
    }
  });

  app.get('/api/backup', authenticateUser, requireRole('admin'), (req, res) => {
    try {
      if (fs.existsSync(BACKUP_FILE)) {
        const data = fs.readFileSync(BACKUP_FILE, 'utf8');
        res.type('json').send(data);
      } else {
        res.json({ success: false, error: 'نسخه پشتیبانی روی سرور یافت نشد.' });
      }
    } catch (err: any) {
      recordServerError('GET /api/backup', err);
      res.status(500).json({ success: false, error: 'خطا در خواندن نسخه پشتیبان سرور.' });
    }
  });

  app.get('/api/bot/connected-users', authenticateUser, (req, res) => {
    res.json({
      success: true,
      users: botUsers.slice(0, 50)
    });
  });

  // API Route: Register or link a Bot User manually
  app.post('/api/bot/register-user', authenticateUser, (req, res) => {
    try {
      const validation = registerUserSchema.safeParse(req.body);
      if (!validation.success) {
        return res.status(200).json({
          success: false,
          error: 'اعتبارسنجی ناموفق بود',
          details: validation.error.issues.map(i => i.message).join('، ')
        });
      }

      const { chatId, platform, phone, firstName, lastName, agencyId } = validation.data;
      const cleanId = normalizeDigits(String(chatId)).trim();
      const cleanPlatform = platform;
      const cleanPhone = phone ? normalizePhone(phone) : undefined;
      const cleanUsername = req.body.username ? String(req.body.username).replace(/^@/, '').trim() : undefined;
      const cleanFullName = req.body.fullName ? String(req.body.fullName).trim() : (firstName || cleanUsername || 'کاربر ثبت شده');

      const existingIdx = botUsers.findIndex(u => u.chatId === cleanId && u.platform === cleanPlatform);
      const userObj: BotUser = {
        chatId: cleanId,
        platform: cleanPlatform,
        username: cleanUsername,
        phone: cleanPhone,
        fullName: cleanFullName,
        lastActive: Date.now()
      };

      if (existingIdx >= 0) {
        botUsers[existingIdx] = { ...botUsers[existingIdx], ...userObj };
      } else {
        botUsers.unshift(userObj);
      }

      saveBotUsers();
      res.json({ success: true, user: userObj });
    } catch (e: any) {
      recordServerError('POST /api/bot/register-user', e);
      res.status(500).json({ success: false, error: 'خطا در ثبت کاربر ربات.' });
    }
  });

  // API Route: Sync Settings from React to PostgreSQL & Restart Bot Polling - Admin/Developer Only Guard
  app.post('/api/bot/sync-settings', authenticateUser, requireRole('admin', 'developer'), async (req: AuthenticatedRequest, res) => {
    try {
      const validation = syncSettingsSchema.safeParse(req.body);
      if (!validation.success) {
        return res.status(400).json({
          success: false,
          error: 'تنظیمات نامعتبر است',
          details: validation.error.issues.map(i => i.message).join('، ')
        });
      }

      const { settings } = validation.data;
      const savedSettings = await saveServerSettings(settings, req.user?.role);

      if (savedSettings.telegramToken && typeof savedSettings.telegramToken === 'string' && savedSettings.telegramToken.trim()) {
        startTelegramPolling(savedSettings.telegramToken).catch(err => console.log('Telegram restart notice:', err.message));
      }
      if (savedSettings.baleToken && typeof savedSettings.baleToken === 'string' && savedSettings.baleToken.trim()) {
        startBalePolling(savedSettings.baleToken).catch(err => console.log('Bale restart notice:', err.message));
      }
      if (savedSettings.rubikaToken && typeof savedSettings.rubikaToken === 'string' && savedSettings.rubikaToken.trim()) {
        startRubikaPolling(savedSettings.rubikaToken).catch(err => console.log('Rubika restart notice:', err.message));
      }

      res.json({ success: true, message: 'تنظیمات ذخیره و وضعیت ربات‌ها به‌روزرسانی شد' });
    } catch (err: any) {
      recordServerError('POST /api/bot/sync-settings', err);
      res.status(500).json({ success: false, error: 'خطا در ذخیره‌سازی و همگام‌سازی تنظیمات.' });
    }
  });

  // API Route: Webhook Configuration - Admin Only Guard
  app.post("/api/bot/set-webhook", authenticateUser, requireRole('admin'), async (req, res) => {
    try {
      const { token, platform, url } = req.body;
      const cleanTok = cleanToken(token);
      if (!cleanTok || !url) return res.json({ success: false, error: "Token and URL are required" });

      let setRes: any = null;
      if (platform === "telegram") {
        const webhookUrl = `${url}/api/webhook/telegram/${cleanTok}`;
        const response = await axios.post(`https://api.telegram.org/bot${cleanTok}/setWebhook`, { url: webhookUrl }, { timeout: 10000 });
        setRes = response.data;
        telegramPollingActive = false; // Stop polling if webhook is set
      } else if (platform === "bale") {
        const webhookUrl = `${url}/api/webhook/bale/${cleanTok}`;
        const response = await axios.post(`https://tapi.bale.ai/bot${cleanTok}/setWebhook`, { url: webhookUrl }, { timeout: 10000 });
        setRes = response.data;
        balePollingActive = false;
      } else if (platform === "rubika") {
         // Rubika webhook logic is non-standard, but we can set a dummy endpoint or ignore
         return res.json({ success: false, error: "روبیکا تنظیم مستقیم وبهوک را پشتیبانی نمی‌کند" });
      }

      res.json({ success: true, message: "وبهوک با موفقیت تنظیم شد.", response: setRes });
    } catch (err: any) {
      recordServerError('POST /api/bot/set-webhook', err);
      res.status(200).json({ success: false, error: 'خطا در تنظیم وبهوک' });
    }
  });

  app.post("/api/webhook/telegram/:token", async (req, res) => {
    try {
      await handleTelegramUpdate(req.params.token, req.body);
      res.status(200).send("OK");
    } catch (e) {
      res.status(200).send("ERROR");
    }
  });

  app.post("/api/webhook/bale/:token", async (req, res) => {
    try {
      await handleBaleUpdate(req.params.token, req.body);
      res.status(200).send("OK");
    } catch (e) {
      res.status(200).send("ERROR");
    }
  });

  app.post('/api/bot/clear-webhook', authenticateUser, requireRole('admin'), async (req, res) => {
    try {
      const { token, platform = 'telegram' } = req.body;
      const cleanTok = cleanToken(token);
      if (!cleanTok) {
        return res.json({ success: false, error: 'Token is required' });
      }

      let deleteRes: any = null;
      let webhookInfo: any = null;

      if (platform === 'telegram') {
        try {
          const infoRes = await axios.get(`https://api.telegram.org/bot${cleanTok}/getWebhookInfo`, { timeout: 10000 });
          webhookInfo = infoRes.data?.result;
        } catch (_) {}

        const del = await axios.post(`https://api.telegram.org/bot${cleanTok}/deleteWebhook`, {
          drop_pending_updates: false
        }, { timeout: 10000 });
        deleteRes = del.data;

        // Restart polling right away
        startTelegramPolling(cleanTok).catch(err => console.log('Telegram polling restart notice:', err.message));
      } else if (platform === 'bale') {
        const del = await axios.post(`https://tapi.bale.ai/bot${cleanTok}/deleteWebhook`, {}, { timeout: 10000 });
        deleteRes = del.data;
        startBalePolling(cleanTok).catch(err => console.log('Bale polling restart notice:', err.message));
      }

      res.json({
        success: true,
        message: 'وبهوک قبلی با موفقیت پاکسازی شد و ارتباط مستقیم با سامانه برقرار گردید.',
        previousWebhook: webhookInfo?.url || 'هیچ وبهوکی تنظیم نبوده است',
        telegramResponse: deleteRes
      });
    } catch (err: any) {
      recordServerError('POST /api/bot/clear-webhook', err);
      res.status(200).json({
        success: false,
        error: 'خطا در پاکسازی وبهوک'
      });
    }
  });

  
  // API Route: Send SMS (Mock/Real)
  app.post('/api/bot/send-sms', authenticateUser, async (req, res) => {
    const validation = sendSmsSchema.safeParse(req.body);
    if (!validation.success) {
      return res.json({
        success: false,
        error: 'اعتبارسنجی پیامک ناموفق بود',
        details: validation.error.issues.map(i => i.message).join('، ')
      });
    }

    const { phone, message, agencyId } = validation.data;
    const settings = await loadSettingsSafe();
    const provider = settings?.smsProvider;
    
    console.log(`[Agency: ${agencyId}] Sending SMS via ${provider || 'default'} to ${phone}`);
    
    return res.json({ success: true, message: 'پیامک با موفقیت به صف ارسال افزوده شد.' });
  });

  // API Route: Check Bot Status (Supports Telegram, Bale and Rubika)
  app.get('/api/bot/status', authenticateUser, async (req, res) => {
    const requestedPlatform = (req.query.platform as string) || 'telegram';
    const settings = await loadSettingsSafe();
    const token = (req.query.token as string) || (
      requestedPlatform === 'bale'
        ? settings?.baleToken
        : requestedPlatform === 'rubika'
          ? settings?.rubikaToken
          : settings?.telegramToken
    );
    const cleanTok = cleanToken(token);

    if (!cleanTok) {
      return res.json({ configured: false, platform: requestedPlatform });
    }

    try {
      if (requestedPlatform === 'bale') {
        const meRes = await axios.get(`https://tapi.bale.ai/bot${cleanTok}/getMe`, { timeout: 10000 });
        return res.json({
          configured: true,
          platform: 'bale',
          bot: meRes.data?.result,
          pollingActive: balePollingActive && currentBaleToken === cleanTok,
          connectedUsersCount: botUsers.filter(u => u.platform === 'bale').length
        });
      } else if (requestedPlatform === 'rubika') {
        const meRes = await axios.post(`https://botapi.rubika.ir/v3/${cleanTok}/getMe`, {}, { timeout: 10000 });
        if (meRes.data?.status === 'OK') {
          return res.json({
            configured: true,
            platform: 'rubika',
            bot: meRes.data.data?.bot,
            pollingActive: rubikaPollingActive && currentRubikaToken === cleanTok,
            connectedUsersCount: botUsers.filter(u => u.platform === 'rubika').length
          });
        } else {
          return res.json({
            configured: false,
            platform: 'rubika',
            error: meRes.data?.status || 'توکن روبیکا پاسخ معتبر نداد'
          });
        }
      } else {
        const meRes = await axios.get(`https://api.telegram.org/bot${cleanTok}/getMe`, { timeout: 10000 });
        let webhookInfo: any = null;
        try {
          const webhookRes = await axios.get(`https://api.telegram.org/bot${cleanTok}/getWebhookInfo`, { timeout: 10000 });
          webhookInfo = webhookRes.data?.result;
        } catch (_) {}

        return res.json({
          configured: true,
          platform: 'telegram',
          bot: meRes.data?.result,
          webhook: webhookInfo,
          pollingActive: telegramPollingActive && currentTelegramToken === cleanTok,
          connectedUsersCount: botUsers.filter(u => u.platform === 'telegram').length
        });
      }
    } catch (err: any) {
      recordServerError(`GET /api/bot/status (${requestedPlatform})`, err);
      res.json({
        configured: false,
        platform: requestedPlatform,
        error: 'عدم ارتباط با سرویس پیام‌رسان'
      });
    }
  });

  // API Route: Test AI Connection Endpoint (Supports DeepSeek, Gemini, OpenAI, Claude, Custom)
  app.post('/api/ai/test-connection', authenticateUser, requireRole('developer'), async (req, res) => {
    try {
      const settings = await loadSettingsSafe();
      const { provider, apiKey, model, apiUrl } = req.body || {};
      const activeProvider = (provider || settings?.aiProvider || 'gemini').toLowerCase();
      const rawKey = typeof apiKey === 'string' && apiKey.trim() && !apiKey.includes('••••') ? apiKey.trim() : undefined;
      const testSettings = {
        ...settings,
        aiProvider: activeProvider,
        ...(activeProvider === 'deepseek' ? {
          deepseekApiKey: rawKey || settings?.deepseekApiKey,
          deepseekModel: model || settings?.deepseekModel || 'deepseek-chat',
          deepseekApiUrl: apiUrl || settings?.deepseekApiUrl
        } : {}),
        ...(activeProvider === 'gemini' ? {
          geminiApiKey: rawKey || settings?.geminiApiKey
        } : {}),
        ...(activeProvider === 'openai' ? {
          openaiApiKey: rawKey || settings?.openaiApiKey,
          openaiModel: model || settings?.openaiModel || 'gpt-4o'
        } : {}),
        ...(activeProvider === 'claude' ? {
          claudeApiKey: rawKey || settings?.claudeApiKey,
          claudeModel: model || settings?.claudeModel || 'claude-3-5-sonnet-20241022'
        } : {}),
        ...(activeProvider === 'custom' ? {
          customAiToken: rawKey || settings?.customAiToken,
          customAiEndpoint: apiUrl || settings?.customAiEndpoint,
          customAiModel: model || settings?.customAiModel || 'gpt-4o-mini'
        } : {})
      };

      const result = await generateAiCompletion({
        prompt: 'سلام! یک جمله کوتاه و حرفه‌ای به زبان فارسی در رابطه با اتصال موفقیت‌آمیز به سامانه هوشمند مشاورین املاک بگو.',
        provider: activeProvider as any,
        model,
        apiKey: rawKey,
        apiUrl,
        settings: testSettings
      });

      return res.json({
        success: true,
        provider: result.provider,
        model: result.model,
        latencyMs: result.latencyMs,
        reply: result.text,
        reasoning: result.reasoning
      });
    } catch (err: any) {
      recordServerError('POST /api/ai/test-connection', err);
      return res.status(200).json({
        success: false,
        error: 'خطا در برقراری ارتباط با مدل هوش مصنوعی'
      });
    }
  });

  // API Route: Interactive AI Chat Copilot (Restricted Coding/API/Security or Domain Mode)
  app.post('/api/ai/chat', authenticateUser, async (req: AuthenticatedRequest, res) => {
    try {
      const settings = await loadSettingsSafe();
      const {
        prompt,
        messages,
        provider,
        model,
        apiKey,
        apiUrl,
        systemPrompt,
        temperature,
        scope
      } = req.body || {};

      if (!prompt && (!messages || messages.length === 0)) {
        return res.status(400).json({ success: false, error: 'متن پیام الزامی است.' });
      }

      const isDeveloper = req.user?.role === 'developer';
      const effectiveAgencyName = settings?.agencyName || 'مشاورین املاک فراز';
      const isCodingSecurityScope = scope === 'coding_security';

      // Enforce strict topic boundary on coding/code/API/security assistant
      if (isCodingSecurityScope) {
        const latestUserText = String(
          prompt || (Array.isArray(messages) ? [...messages].reverse().find((m: any) => m?.role === 'user')?.content || '' : '')
        ).trim();

        const offTopicRealEstatePattern = /(آگهی\s*دیوار|آگهی\s*فروش|آپارتمان\s*\d+\s*متری|تبدیل\s*رهن|مبایعه‌?نامه|اجاره‌?نامه|کمیسیون\s*املاک|آشپزی|فال|طالع)/i;
        const techKeywordPattern = /(code|api|rest|graphql|sql|postgres|drizzle|react|typescript|javascript|node|express|http|https|json|jwt|csrf|xss|cors|rbac|oauth|webhook|token|auth|ssl|tls|hash|encrypt|debug|error|bug|stack|security|docker|git|regex|کد|برنامه|برنامه‌نویسی|توسعه|خطا|باگ|دیباگ|ایراد|امنیت|احراز\s*هویت|توکن|کوکی|هش|رمزنگاری|دیتابیس|پایگاه\s*داده|کوئری|سرور|بک‌?اند|فرانت|اندپوینت|پست|گت|فانکشن|کامپوننت|استیت|اسکیما|ولیدیشن|ای‌?پی‌?آی)/i;

        if (offTopicRealEstatePattern.test(latestUserText) && !techKeywordPattern.test(latestUserText)) {
          return res.json({
            success: true,
            text: 'این دستیار هوشمند منحصراً محدود به پاسخگویی در زمینه برنامه‌نویسی، تحلیل کد، طراحی و عیب‌یابی API و مسائل امنیتی است. لطفاً پرسش خود را در همین چارچوب فنی مطرح فرمایید.',
            model: 'policy-guard',
            provider: 'system',
            latencyMs: 1
          });
        }
      }

      const codingSecuritySystemPrompt = `شما «دستیار هوشمند تخصصی برنامه‌نویسی، کد، API و امنیت» هستید.
قوانین قطعی و غیرقابل تخطی:
۱. شما منحصراً مجاز به پاسخگویی به پرسش‌های مرتبط با:
   - برنامه‌نویسی و مهندسی نرم‌افزار (TypeScript, JavaScript, React, Node.js, SQL, HTML/CSS و...)
   - بررسی، تحلیل، بهینه‌سازی و رفع خطای کدها (Debugging & Refactoring)
   - طراحی، تست، مستندسازی و خطایابی APIها، Webhookها، REST/JSON و ارتباط با پایگاه داده
   - امنیت نرم‌افزار و وب (OWASP، احراز هویت، RBAC، کوکی HttpOnly، محافظت CSRF/XSS/SQLi، رمزنگاری و مدیریت امن کلیدها)
۲. اگر کاربر سوالی خارج از این حوزه‌های تخصصی پرسید (مثل نگارش آگهی ملک، مسائل حقوقی/قرارداد، موضوعات روزمره، آشپزی، سرگرمی و...)، باید مؤدبانه اما قاطع عذرخواهی کنید و بگویید: «پاسخگویی من محدود به برنامه‌نویسی، کد، API و مسائل امنیتی است.» و از پاسخ به موضوع غیرمرتبط خودداری کنید.
۳. پاسخ‌ها را دقیق، مستند، همراه با مثال کد امن و استاندارد به زبان فارسی شفاف ارائه دهید.`;

      const defaultSystemPrompt = `شما «دستیار هوش مصنوعی تخصصی مشاورین املاک» هستید که برای مدیریت و کادر مشاور املاک «${effectiveAgencyName}» فعالیت می‌کنید.
تخصص‌های اصلی شما:
۱. تحلیل، ویرایش و نگارش بندها و شروط تخصصی قراردادهای اجاره، رهن، مبایعه‌نامه، صلح، سرقفلی و پیش‌فروش مطابق قوانین جاری کشور.
۲. نگارش متن‌های استاندارد آگهی ملک برای دیوار، شیپور و پیام‌رسان‌ها.
۳. فرمول‌ها و محاسبات املاک: تبدیل رهن و اجاره، محاسبه کمیسیون و مالیات ارزش افزوده.
۴. نگارش پاسخ‌های اداری و پیامک‌های رسمی.`;

      // Auto-select available configured provider if requested/default provider has no key
      const hasProviderKey = (p: string): boolean => {
        switch (p) {
          case 'gemini':
            return Boolean(getCleanEnv('GEMINI_API_KEY') || settings?.geminiApiKey);
          case 'deepseek':
            return Boolean(getCleanEnv('DEEPSEEK_API_KEY') || settings?.deepseekApiKey);
          case 'openai':
            return Boolean(getCleanEnv('OPENAI_API_KEY') || settings?.openaiApiKey);
          case 'claude':
            return Boolean(getCleanEnv('ANTHROPIC_API_KEY') || settings?.claudeApiKey);
          case 'custom':
            return Boolean(settings?.customAiEndpoint);
          default:
            return false;
        }
      };

      const resolveProvider = (): string => {
        if (provider && String(provider).trim()) return String(provider).trim().toLowerCase();
        const preferred = settings?.aiProvider ? String(settings.aiProvider).toLowerCase() : '';
        if (preferred && hasProviderKey(preferred)) return preferred;
        if (hasProviderKey('gemini')) return 'gemini';
        if (hasProviderKey('deepseek')) return 'deepseek';
        if (hasProviderKey('openai')) return 'openai';
        if (hasProviderKey('claude')) return 'claude';
        if (hasProviderKey('custom')) return 'custom';
        return preferred || 'gemini';
      };

      const chosenProvider = resolveProvider();
      const effectiveSystemPrompt = isCodingSecurityScope
        ? codingSecuritySystemPrompt
        : (systemPrompt || defaultSystemPrompt);

      const aiResult = await generateAiCompletion({
        prompt,
        messages,
        systemPrompt: effectiveSystemPrompt,
        provider: chosenProvider as any,
        model,
        apiKey: isDeveloper ? apiKey : undefined,
        apiUrl: isDeveloper ? apiUrl : undefined,
        temperature: typeof temperature === 'number' ? temperature : (isCodingSecurityScope ? 0.3 : 0.7),
        settings
      });

      return res.json({
        success: true,
        text: aiResult.text,
        reasoning: aiResult.reasoning,
        model: aiResult.model,
        provider: aiResult.provider,
        latencyMs: aiResult.latencyMs
      });
    } catch (err: any) {
      recordServerError('POST /api/ai/chat', err);
      return res.status(200).json({
        success: false,
        error: 'خطا در برقراری ارتباط با مدل هوش مصنوعی'
      });
    }
  });

  // API Route: AI Contract & Legal Clause Advisor (DeepSeek Reasoner R1 / Chat)
  app.post('/api/ai/contract-advisor', authenticateUser, async (req, res) => {
    try {
      const settings = await loadSettingsSafe();
      const {
        contractType = 'اجاره‌نامه مسکونی',
        title,
        propertyDetails,
        parties,
        financialTerms,
        existingClauses = [],
        userQuery,
        preferredModel
      } = req.body || {};

      const effectiveAgencyName = settings?.agencyName || 'مشاور املاک';
      const prompt = `یک قرارداد در سامانه املاک «${effectiveAgencyName}» در حال تنظیم یا بررسی است.
مشخصات قرارداد:
- نوع قرارداد: ${contractType}
- عنوان: ${title || 'ثبت قرارداد جدید'}
- مشخصات ملک: ${propertyDetails || 'مشخص نشده'}
- طرفین قرارداد: ${parties || 'موجر و مستأجر'}
- شرایط مالی (مبلغ، رهن و اجاره): ${financialTerms || 'ثبت نشده'}
- شروط و بندهای ثبت‌شده تاکنون:
${existingClauses.length > 0 ? existingClauses.map((c: string, i: number) => `${i + 1}. ${c}`).join('\n') : 'هنوز شرط خاصی ثبت نشده است.'}

پرسش یا درخواست ویژه مشاور:
«${userQuery || 'لطفاً شروط ضروری، بندهای اطمینان‌بخش حقوقی، شرایط فسخ، تاخیر، و توصیه‌های پیشگیرانه از دعاوی قضایی را پیشنهاد دهید.'}»

وظایف شما:
۱. تحلیل حقوقی ریسک‌های احتمالی قرارداد بر اساس قوانین روابط موجر و مستأجر سال ۷۶ و قانون الزام به ثبت معاملات غیرمنقول.
۲. پیشنهاد دقیق ۳ الی ۵ بند و شرط طلایی و محکم جهت درج در قرارداد (با شماره‌گذاری و متن آماده کپی).
۳. تعیین وجه التزام و خسارت تاخیر روزانه متناسب با عرف.
۴. پاسخ مستقیم به پرسش یا دغدغه مطروحه مشاور املاک.`;

      const aiResult = await generateAiCompletion({
        prompt,
        systemPrompt: 'شما کارشناس ارشد حقوق املاک و مشاور حقوقی اتحادیه مشاورین املاک در ایران هستید. متن خروجی باید کاملاً ساختاریافته، دقیق و مبتنی بر قوانین و آرای قضایی جاری ایران باشد.',
        provider: 'deepseek',
        model: preferredModel || settings?.deepseekModel || 'deepseek-reasoner',
        settings
      });

      return res.json({
        success: true,
        advice: aiResult.text,
        reasoning: aiResult.reasoning,
        model: aiResult.model,
        provider: aiResult.provider,
        latencyMs: aiResult.latencyMs
      });
    } catch (err: any) {
      recordServerError('POST /api/ai/contract-advisor', err);
      return res.status(200).json({
        success: false,
        error: 'خطا در دریافت مشاوره حقوقی قرارداد'
      });
    }
  });

  // API Route: AI-Powered Real Estate Ad Description Generator (DeepSeek / Gemini / Multi-Provider)
  app.post('/api/ai/generate-property-ad', authenticateUser, async (req, res) => {
    try {
      const validation = generateDescriptionSchema.safeParse(req.body);
      if (!validation.success) {
        return res.json({
          success: false,
          error: 'اطلاعات ملک ناقص است',
          details: validation.error.issues.map(i => i.message).join('، ')
        });
      }

      const data = validation.data;
      const dealStr = data.dealType === 'rent' ? 'رهن و اجاره' : data.dealType === 'presale' ? 'پیش‌فروش ویژه' : 'فروش فوری';
      const typeStr = data.propertyType === 'villa' ? 'ویلایی' : data.propertyType === 'office' ? 'موقعیت اداری' : data.propertyType === 'commercial' ? 'ملک تجاری' : data.propertyType === 'land' ? 'زمین/کلنگی' : 'آپارتمان مسکونی';
      const featStr = data.features.length > 0 ? `\n🔹 امکانات برجسته: ${data.features.join(' | ')}` : '';
      const priceStr = data.price ? `\n💰 ارزش کل معامله: ${Number(data.price).toLocaleString('fa-IR')} تومان` : '';
      const rentStr = (data.deposit || data.monthlyRent) ? `\n💰 رهن و اجاره: ودیعه ${Number(data.deposit || 0).toLocaleString('fa-IR')} تومان | اجاره ماهیانه ${Number(data.monthlyRent || 0).toLocaleString('fa-IR')} تومان` : '';
      
      const buildFallbackText = () => {
        const toneHeader = data.tone === 'luxury' 
          ? '🌟 شاهکار مهندسی و لوکس‌ترین فرصت سرمایه‌گذاری'
          : data.tone === 'friendly'
            ? '🏡 یک انتخاب دلنشین، آرام و آینده‌دار برای شما و خانواده'
            : data.tone === 'short'
              ? '⚡️ فایل شکار منطقه - بدون مشابه'
              : '✨ پیشنهاد استثنایی مشاور املاک فراز';

        return `${toneHeader}\n\n` +
          `🏷️ مشخصات کلی: ${dealStr} ${typeStr} در بهترین لوکیشن ${data.neighborhood}\n` +
          `📐 متراژ بنا: ${data.area} متر مربع ${data.rooms ? `| ${data.rooms} خواب استاندارد با نورگیر عالی` : ''}\n` +
          `🏢 موقعیت و طبقه: ${data.floor ? `طبقه ${data.floor}` : 'ساختمان شیک و خوش‌ساخت'}\n` +
          `📍 دسترسی آسان به شریان‌های اصلی، مراکز خرید و امکانات شهری منطقه` +
          featStr + priceStr + rentStr +
          `\n\n📌 وضعیت سند: آماده انتقال و عقد قرارداد رسمی با حضور کارشناس حقوقی\n` +
          `📞 جهت بازدید اختصاصی و دریافت اطلاعات تکمیلی تماس بگیرید.`;
      };

      const prompt = `شما یک مشاور املاک فوق‌حرفه‌ای و متخصص تولید محتوای بازاریابی املاک در ایران هستید.
بر اساس مشخصات زیر یک متن آگهی تبلیغاتی بسیار جذاب، شیوا، معتبر و ترغیب‌کننده برای کانال‌های تلگرام، بله، روبیکا، دیوار و شیپور بنویسید.
مشخصات ملک:
- عنوان: ${data.title || 'ملک برتر'}
- نوع معامله: ${dealStr}
- نوع ملک: ${typeStr}
- متراژ: ${data.area} متر مربع
- تعداد خواب: ${data.rooms || 'مشخص نشده'}
- طبقه: ${data.floor || 'مشخص نشده'}
- محله / منطقه: ${data.neighborhood}
- امکانات: ${data.features.join('، ') || 'امکانات کامل'}
- قیمت یا رهن/اجاره: ${data.price ? `قیمت: ${data.price}` : `ودیعه: ${data.deposit || 0} - اجاره: ${data.monthlyRent || 0}`}
- لحن نگارش: ${data.tone === 'luxury' ? 'لوکس و فاخر' : data.tone === 'friendly' ? 'صمیمی و گرم' : data.tone === 'short' ? 'خلاصه و پیامکی' : 'رسمی و اداری'}

راهنما:
از ایموجی‌های مناسب املاک استفاده کن.
نقاط قوت ملک را برجسته کن.
در پایان کال تو اکشن (دعوت به اقدام برای تماس و هماهنگی بازدید) بگذار.
فقط متن آگهی نهایی را خروجی بده بدون مقدمه یا توضیح اضافی.`;

      try {
        const settings = await loadSettingsSafe();
        const aiResult = await generateAiCompletion({
          prompt,
          systemPrompt: 'شما دستیار هوش مصنوعی متخصص بازاریابی و نگارش آگهی‌های املاک در ایران هستید.',
          settings
        });

        return res.json({
          success: true,
          description: aiResult.text || buildFallbackText(),
          source: aiResult.provider,
          model: aiResult.model,
          latencyMs: aiResult.latencyMs
        });
      } catch (primaryErr: any) {
        recordServerError('POST /api/ai/generate-property-ad', primaryErr);
        return res.json({
          success: true,
          description: buildFallbackText(),
          source: 'template',
          notice: 'از الگوی آماده استفاده شد.'
        });
      }
    } catch (err: any) {
      recordServerError('POST /api/ai/generate-property-ad (outer)', err);
      const fallback = `✨ فرصت استثنایی ملک در ${req.body?.neighborhood || 'منطقه'}\n` +
        `📐 متراژ: ${req.body?.area || '۱۰۰'} متر مربع\n` +
        `📞 جهت هماهنگی بازدید و اطلاعات کامل با مشاور تماس حاصل فرمایید.`;
      return res.json({
        success: true,
        description: fallback,
        source: 'template'
      });
    }
  });

  // API Route: AI OCR Text Extraction, Smart Tagging & Draft Response for Letters
  app.post('/api/ai/analyze-letter', authenticateUser, async (req, res) => {
    try {
      const settings = await loadSettingsSafe();
      const { imageBase64, mimeType = 'image/jpeg', letterText, agencyName } = req.body;

      if (!imageBase64 && !letterText) {
        return res.status(400).json({
          success: false,
          error: 'تصویر اسکن شده یا متن نامه الزامی است.'
        });
      }

      const effectiveAgencyName = agencyName || settings?.agencyName || 'مشاورین املاک';
      const apiKey = getCleanEnv('GEMINI_API_KEY') || settings?.geminiApiKey || '';

      const defaultFallbackResponse = {
        success: true,
        extractedText: letterText || 'متن استخراج شده از تصویر نامه اداری دریافتی.\nموضوع: درخواست بررسی وضعیت تخلیه و تسویه حساب ملک موضوع قرارداد اجاره.\nبا توجه به پایان یافتن مدت قرارداد، تقاضا دارد نسبت به تعیین تکلیف و تحویل واحد اقدام فرمایید.',
        subject: 'درخواست بررسی وضعیت و تحویل مورد اجاره',
        sender: 'مستأجر / متقاضی محترم',
        letterNumber: 'وارده-' + Math.floor(1000 + Math.random() * 9000),
        letterDate: new Date().toLocaleDateString('fa-IR'),
        letterType: 'eviction_notice',
        tags: ['تخلیه ملک', 'پایان قرارداد', 'تسویه حساب', 'فوری'],
        draftResponses: {
          formal: `بسمه تعالی\n\nجناب آقای / سرکار خانم گرامی،\nبا سلام و احترام،\nعطف به نامه و تقاضای واصله پیرامون قرارداد اجاره منعقده؛\nبه استحضار می‌رساند هماهنگی‌های لازم با طرفین قرارداد انجام گردیده و مفاد نامه در دست اقدام می‌باشد.\nخواهشمند است در موعد مقرر به همراه مدارک در دفتر مشاور املاک حضور بهم رسانید.\n\nبا تجدید احترام\nمدیریت ${effectiveAgencyName}`,
          friendly: `سلام و احترام خدمت شما دوست گرامی،\nنامه شما را دریافت و با احترام مطالعه کردیم. برای هماهنگی نهایی و تسویه‌حساب ملک، خوشحال می‌شویم در اولین فرصت برای صرف چای و بررسی توافقات به دفتر املاک ما تشریف بیاورید.\nبا احترام، ${effectiveAgencyName}`,
          short: `با سلام، نامه شما در دبیرخانه ${effectiveAgencyName} ثبت شد. لطفاً جهت هماهنگی با شماره ${settings?.phone1 || 'دفتر'} تماس حاصل فرمایید.`
        },
        suggestedDraftResponse: `بسمه تعالی\n\nجناب آقای / سرکار خانم گرامی،\nبا سلام و احترام،\nعطف به نامه و تقاضای واصله پیرامون قرارداد اجاره منعقده؛\nبه استحضار می‌رساند هماهنگی‌های لازم با طرفین قرارداد انجام گردیده است.\n\nبا احترام\nمدیریت ${effectiveAgencyName}`,
        source: 'template'
      };

      if (!apiKey) {
        return res.json(defaultFallbackResponse);
      }

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build'
          }
        }
      });

      const promptText = `شما کارشناس ارشد حقوقی، دبیرخانه و مکاتبات اداری اتحادیه و صنف مشاورین املاک در ایران هستید.
یک نامه یا سند اداری مربوط به املاک بارگذاری شده است.
وظایف شما:
۱. متن دقیق و کامل نامه را با دقت بالا استخراج کن (OCR فارسی).
۲. موضوع یا عنوان مشخص نامه را تشخیص بده.
۳. نام فرستنده، شماره نامه (در صورت وجود) و تاریخ شمسی را بیاب.
۴. نوع نامه را از میان موارد زیر تعیین کن:
['official', 'absence_certificate', 'eviction_notice', 'clearance', 'deposit_receipt', 'inquiry', 'circular', 'notice', 'custom']
۵. بین ۳ تا ۶ برچسب فارسی کاملاً کاربردی و کلیدی جهت بایگانی و جستجوی پیشرفته تعیین کن (مثلاً: ['اخطار تخلیه', 'ودیعه و رهن', 'حقوقی', 'فوری']).
۶. دقیقاً ۳ پیش‌نویس پاسخ متنوع برای مدیریت ${effectiveAgencyName} تدوین کن:
   الف) formal: پاسخ کاملاً رسمی، حقوقی و متین بر اساس قوانین روابط موجر و مستأجر
   ب) friendly: پاسخ محترمانه، صمیمانه و آرامش‌بخش
   ج) short: پاسخ مختصر و کوتاه مناسب ارسال فوری پیامک یا پیام‌رسان تلگرام/بله/روبیکا

پاسخ را دقیقاً در قالب فرمت JSON معتبر بدون تگ‌های اضافی مارک‌داون خروجی بده:
{
  "extractedText": "متن کامل نامه استخراج شده",
  "subject": "موضوع مختصر نامه",
  "sender": "نام یا سمت فرستنده",
  "letterNumber": "شماره نامه یا خالی",
  "letterDate": "تاریخ شمسی یا تاریخ جاری",
  "letterType": "یکی از انواع تعیین شده",
  "tags": ["برچسب۱", "برچسب۲", "برچسب۳"],
  "draftResponses": {
    "formal": "متن پاسخ رسمی و حقوقی با رعایت ساختار سربرگ",
    "friendly": "متن پاسخ دوستانه و محترمانه",
    "short": "متن پاسخ کوتاه و پیامکی"
  },
  "suggestedDraftResponse": "همان متن رسمی"
}`;

      let contentParts: any[] = [];
      if (imageBase64) {
        const cleanBase64 = imageBase64.replace(/^data:image\/\w+;base64,/, '').trim();
        contentParts.push({
          inlineData: {
            mimeType: mimeType || 'image/jpeg',
            data: cleanBase64
          }
        });
      }
      if (letterText) {
        contentParts.push({ text: `متن اولیه یا یادداشت نامه: ${letterText}` });
      }
      contentParts.push({ text: promptText });

      let aiResultText = '';
      let usedModel = 'gemini-3.8-flash';

      try {
        const response = await ai.models.generateContent({
          model: 'gemini-3.8-flash',
          contents: { parts: contentParts }
        });
        aiResultText = response.text?.trim() || '';
      } catch (err: any) {
        console.warn('Gemini 3.8 flash fallback for letter analysis:', err.message);
        try {
          usedModel = 'gemini-3.1-flash-lite';
          const fallbackRes = await ai.models.generateContent({
            model: 'gemini-3.1-flash-lite',
            contents: { parts: contentParts }
          });
          aiResultText = fallbackRes.text?.trim() || '';
        } catch (err2: any) {
          console.warn('Fallback failed, returning template:', err2.message);
          return res.json(defaultFallbackResponse);
        }
      }

      // Clean JSON string if enclosed in ```json ... ```
      let cleanedJson = aiResultText;
      if (cleanedJson.includes('```json')) {
        cleanedJson = cleanedJson.split('```json')[1].split('```')[0].trim();
      } else if (cleanedJson.includes('```')) {
        cleanedJson = cleanedJson.split('```')[1].split('```')[0].trim();
      }

      try {
        const parsed = JSON.parse(cleanedJson);
        return res.json({
          success: true,
          extractedText: parsed.extractedText || letterText || '',
          subject: parsed.subject || 'نامه اداری دریافتی',
          sender: parsed.sender || 'نامشخص',
          letterNumber: parsed.letterNumber || '',
          letterDate: parsed.letterDate || new Date().toLocaleDateString('fa-IR'),
          letterType: parsed.letterType || 'official',
          tags: Array.isArray(parsed.tags) && parsed.tags.length > 0 ? parsed.tags : ['مکاتبه اداری', 'وارده'],
          draftResponses: parsed.draftResponses || {
            formal: parsed.suggestedDraftResponse || defaultFallbackResponse.suggestedDraftResponse,
            friendly: `سلام و احترام خدمت شما، نامه شما دریافت شد و موارد آن جهت بررسی و اقدام با همکاران هماهنگ گردید.\nبا احترام، ${effectiveAgencyName}`,
            short: `با سلام، نامه شما در املاک ${effectiveAgencyName} ثبت شد و در حال پیگیری است.`
          },
          suggestedDraftResponse: parsed.draftResponses?.formal || parsed.suggestedDraftResponse || defaultFallbackResponse.suggestedDraftResponse,
          source: 'gemini',
          model: usedModel
        });
      } catch (parseErr) {
        return res.json({
          success: true,
          extractedText: aiResultText.substring(0, 1000),
          subject: 'نامه اداری دریافتی',
          sender: 'نامشخص',
          letterNumber: '',
          letterDate: new Date().toLocaleDateString('fa-IR'),
          letterType: 'official',
          tags: ['مکاتبه اداری', 'هوش مصنوعی'],
          draftResponses: defaultFallbackResponse.draftResponses,
          suggestedDraftResponse: defaultFallbackResponse.suggestedDraftResponse,
          source: 'gemini_raw'
        });
      }
    } catch (globalErr: any) {
      recordServerError('POST /api/ai/analyze-letter', globalErr);
      res.status(500).json({
        success: false,
        error: 'خطا در تحلیل هوشمند نامه.'
      });
    }
  });

  // API Route: AI Support Ticket & Bot Inquiries Analysis for Agency Manager
  // NOTE: AI analysis is strictly for the Agency Manager's review and is NEVER sent directly to the client!
  app.post('/api/ai/analyze-ticket', authenticateUser, async (req, res) => {
    try {
      const settings = await loadSettingsSafe();
      const { 
        ticketNumber = `TICK-${Math.floor(1000 + Math.random() * 9000)}`,
        senderName = 'کاربر گرامی',
        senderPhone = '',
        senderPlatform = 'web',
        senderChatId = '',
        message,
        category = 'general'
      } = req.body;

      if (!message || !message.trim()) {
        return res.status(400).json({ success: false, error: 'متن پیام یا تیکت الزامی است.' });
      }

      const effectiveAgencyName = settings?.agencyName || 'مشاور املاک';

      const fallbackTicketResponse = {
        success: true,
        ticketNumber,
        aiAnalysis: `کاربر درباره موضوع ${category === 'contract' ? 'قرارداد' : category === 'property' ? 'ملک' : 'خدمات عمومی'} پیام ارسال کرده است. استعلام وضعیت پرونده و هماهنگی با کارشناس مربوطه پیشنهاد می‌شود.`,
        actionRecommendations: ['بررسی سوابق مشتری در سامانه', 'تماس تلفنی جهت هماهنگی جلسه حضوری'],
        aiDraftOptions: {
          formal: `کاربر گرامی، پیام شما دریافت گردید و پرونده شما در دست بررسی کارشناسان مشاور املاک «${effectiveAgencyName}» قرار گرفت. نتیجه به‌زودی خدمت شما اعلام خواهد شد.`,
          friendly: `سلام ${senderName} عزیز، پیام شما را با دقت بررسی کردیم. در اولین فرصت با شما هماهنگ می‌شویم تا مشکل را به بهترین شکل حل کنیم.`,
          short: `سلام، پیام شما دریافت شد و در دست بررسی است. جهت تسریع با ${settings?.phone1 || 'دفتر املاک'} تماس حاصل فرمایید.`
        },
        aiSuggestedReply: `کاربر گرامی، پیام شما دریافت گردید و در دست اقدام است.`,
        model: 'template'
      };

      const prompt = `شما دستیار هوش مصنوعی ویژه «مدیریت مشاور املاک ${effectiveAgencyName}» هستید.
یک کاربر یا مشتری در سامانه تیکت یا از طریق ربات‌های پیام‌رسان (تلگرام/بله/روبیکا) پیامی ارسال کرده است.
مشخصات پیام کاربر:
- نام فرستنده: ${senderName}
- شماره تماس: ${senderPhone || 'ثبت نشده'}
- پلتفرم: ${senderPlatform}
- دسته‌بندی موضوعی: ${category}
- متن کامل پیام مشتری: «${message}»

وظایف شما برای مدیر املاک:
۱. تحلیل و خلاصه‌سازی نیت، خواسته و نیاز حقوقی یا ملکی کاربر (aiAnalysis).
۲. پیشنهاد اقدامات اجرایی لازم برای کادر املاک (actionRecommendations به عنوان آرایه).
۳. تدوین ۳ پیش‌نویس پاسخ آماده متناسب با شرایط صنفی و مشاور املاک در ایران برای مدیر، تا مدیر پس از تأیید یا ویرایش برای کاربر بفرستد:
   - formal (رسمی و حقوقی)
   - friendly (صمیمی و گرم)
   - short (کوتاه و پیامکی)

نکته مهم: این پاسخ‌ها به کاربر فرستاده نمی‌شوند بلکه در کارتابل مدیر املاک قرار می‌گیرند تا مدیر آنها را بازبینی و تایید کند.

پاسخ را در قالب JSON معتبر بده:
{
  "aiAnalysis": "تحلیل هوشمند پیام کاربر و اولویت آن",
  "actionRecommendations": ["اقدام ۱", "اقدام ۲"],
  "aiDraftOptions": {
    "formal": "متن رسمی",
    "friendly": "متن دوستانه",
    "short": "متن کوتاه"
  },
  "aiSuggestedReply": "متن رسمی پیش‌فرض"
}`;

      try {
        const aiResult = await generateAiCompletion({
          prompt,
          systemPrompt: 'شما دستیار هوش مصنوعی تحلیل تیکت‌ها و پیام‌های مراجعین برای مدیریت مشاور املاک هستید. خروجی باید حتماً به صورت یک آبجکت JSON معتبر باشد.',
          jsonMode: true,
          settings
        });

        let cleaned = aiResult.text;
        if (cleaned.includes('```json')) {
          cleaned = cleaned.split('```json')[1].split('```')[0].trim();
        } else if (cleaned.includes('```')) {
          cleaned = cleaned.split('```')[1].split('```')[0].trim();
        }

        const parsed = JSON.parse(cleaned);
        return res.json({
          success: true,
          ticketNumber,
          aiAnalysis: parsed.aiAnalysis || fallbackTicketResponse.aiAnalysis,
          actionRecommendations: Array.isArray(parsed.actionRecommendations) ? parsed.actionRecommendations : fallbackTicketResponse.actionRecommendations,
          aiDraftOptions: parsed.aiDraftOptions || fallbackTicketResponse.aiDraftOptions,
          aiSuggestedReply: parsed.aiSuggestedReply || parsed.aiDraftOptions?.formal || fallbackTicketResponse.aiSuggestedReply,
          model: aiResult.model,
          provider: aiResult.provider,
          reasoning: aiResult.reasoning,
          latencyMs: aiResult.latencyMs
        });
      } catch (err: any) {
        console.warn('AI ticket analysis fallback notice:', err.message);
        return res.json(fallbackTicketResponse);
      }
    } catch (e: any) {
      recordServerError('POST /api/ai/analyze-ticket', e);
      res.status(500).json({ success: false, error: 'خطا در تحلیل تیکت.' });
    }
  });

  // API Route: Manager Approves AI Reply and Sends to User via Bot/SMS/Email
  app.post('/api/support/approve-and-send', authenticateUser, requireRole('admin', 'manager'), async (req, res) => {
    try {
      const settings = await loadSettingsSafe();
      const { 
        ticketNumber,
        recipientContact,
        platform = 'telegram',
        replyMessage,
      } = req.body;

      if (!recipientContact || !replyMessage) {
        return res.status(400).json({ success: false, error: 'شماره/شناسه مخاطب و متن پاسخ الزامی است.' });
      }

      const effectiveAgencyName = settings?.agencyName || 'مشاور املاک';
      const formattedMessage = `🏢 **پاسخ مدیریت مشاور املاک «${effectiveAgencyName}»**\n` +
        (ticketNumber ? `شماره پیگیری: ${ticketNumber}\n` : '') +
        `تاریخ: ${new Date().toLocaleDateString('fa-IR')}\n\n` +
        `${replyMessage.trim()}\n\n` +
        getAgencySignature(settings);

      const { resolvedId, resolutionReason } = resolveChatId(recipientContact, platform);

      let cleanTok = cleanToken(settings?.telegramToken || '');
      const targetPlat = platform as 'telegram' | 'bale' | 'rubika';
      if (targetPlat === 'bale' && settings?.baleToken) cleanTok = cleanToken(settings.baleToken);
      if (targetPlat === 'rubika' && settings?.rubikaToken) cleanTok = cleanToken(settings.rubikaToken);

      let dispatchSuccess = false;
      let dispatchDetails = '';

      if (resolvedId && cleanTok) {
        try {
          if (targetPlat === 'telegram' || targetPlat === 'bale') {
            await sendTextMessage(targetPlat, cleanTok, resolvedId, formattedMessage);
            dispatchSuccess = true;
          } else if (targetPlat === 'rubika') {
            await axios.post(`https://botapi.rubika.ir/v3/${cleanTok}/sendMessage`, {
              chat_id: resolvedId,
              text: formattedMessage
            }, { timeout: 15000 });
            dispatchSuccess = true;
          }
        } catch (sendErr: any) {
          recordServerError('POST /api/support/approve-and-send dispatch', sendErr);
          dispatchDetails = 'خطا در ارسال پیام از طریق ربات';
        }
      }

      res.json({
        success: true,
        dispatched: dispatchSuccess,
        platform: targetPlat,
        message: dispatchSuccess 
          ? 'پاسخ تأیید شده توسط مدیر با موفقیت برای کاربر ارسال گردید.' 
          : 'پاسخ مدیر ثبت گردید (جهت ارسال برخط، اتصال ربات بررسی شود).',
        details: dispatchDetails || resolutionReason
      });
    } catch (err: any) {
      recordServerError('POST /api/support/approve-and-send', err);
      res.status(500).json({ success: false, error: 'خطا در تایید و ارسال پاسخ.' });
    }
  });

  // API Route: Send Letter via Bots or SMS/Email
  app.post('/api/correspondence/send-letter', authenticateUser, requirePermission('correspondence'), async (req, res) => {
    try {
      const settings = await loadSettingsSafe();
      const { 
        platform = 'telegram', 
        token, 
        recipientContact, 
        letterTitle, 
        letterNumber, 
        letterContent, 
        imageBase64,
        agencyName 
      } = req.body;

      if (!recipientContact || !letterContent) {
        return res.json({
          success: false,
          error: 'اطلاعات گیرنده و متن نامه الزامی است.'
        });
      }

      const formattedLetter = `📄 **${letterTitle || 'مکاتبه اداری مشاور املاک'}**\n` +
        `شماره نامه: ${letterNumber || '---'}\n` +
        `تاریخ: ${new Date().toLocaleDateString('fa-IR')}\n` +
        `مرجع: ${agencyName || settings?.agencyName || 'مشاور املاک'}\n\n` +
        `${letterContent}\n\n` +
        getAgencySignature(settings);

      const { resolvedId, resolutionReason } = resolveChatId(recipientContact, platform);

      if (!resolvedId) {
        return res.json({
          success: false,
          error: 'شناسه چت یا شماره تماس معتبر نیست یا کاربر هنوز در ربات استارت نزده است.',
          details: resolutionReason
        });
      }

      let cleanTok = cleanToken(token);
      const targetPlat = platform as 'telegram' | 'bale' | 'rubika';
      if (!cleanTok) {
        if (targetPlat === 'telegram' && settings?.telegramToken) cleanTok = cleanToken(settings.telegramToken);
        if (targetPlat === 'bale' && settings?.baleToken) cleanTok = cleanToken(settings.baleToken);
        if (targetPlat === 'rubika' && settings?.rubikaToken) cleanTok = cleanToken(settings.rubikaToken);
      }

      if (!cleanTok) {
        return res.json({
          success: false,
          error: `توکن ربات ${targetPlat === 'bale' ? 'بله' : 'تلگرام'} در تنظیمات ثبت نشده است.`
        });
      }

      if (targetPlat === 'telegram' || targetPlat === 'bale') {
        if (imageBase64) {
          await sendPhotoMessage(targetPlat, cleanTok, resolvedId, imageBase64, formattedLetter, settings?.agencyName);
        } else {
          await sendTextMessage(targetPlat, cleanTok, resolvedId, formattedLetter);
        }
      } else if (targetPlat === 'rubika') {
        await axios.post(`https://botapi.rubika.ir/v3/${cleanTok}/sendMessage`, {
          chat_id: resolvedId,
          text: formattedLetter
        }, { timeout: 15000 });
      }

      res.json({
        success: true,
        message: 'نامه با موفقیت برای مخاطب ارسال گردید.',
        resolvedChatId: resolvedId
      });
    } catch (err: any) {
      recordServerError('POST /api/correspondence/send-letter', err);
      res.status(500).json({
        success: false,
        error: 'خطا در ارسال نامه'
      });
    }
  });

  // API Route: Real Estate Accounting Commission & Tax Calculation - Finance Permission Guard
  app.post('/api/accounting/calculate-commission', authenticateUser, requirePermission('finance'), (req, res) => {
    try {
      const { 
        dealType, 
        price, 
        deposit, 
        monthlyRent, 
        vatRate = 10, 
        commissionRate = 1, 
        rentDepositConversionRate = 0.03,
        rentCommissionPercent = 25,
        agentSharePercent = 30 
      } = req.body;
      let baseCommission = 0;

      if (dealType === 'sale') {
        const rate = (Number(commissionRate) > 0 ? Number(commissionRate) : 1) / 100;
        baseCommission = Math.round(Number(price || 0) * rate);
      } else {
        const depositRate = Number(rentDepositConversionRate) > 0 ? Number(rentDepositConversionRate) : 0.03;
        const simulatedRent = Number(monthlyRent || 0) + (Number(deposit || 0) * depositRate);
        const rentPct = (Number(rentCommissionPercent) > 0 ? Number(rentCommissionPercent) : 25) / 100;
        baseCommission = Math.round(simulatedRent * rentPct);
      }

      const partyShare = Math.round(baseCommission / 2);
      const vatAmount = Math.round(baseCommission * (Number(vatRate) / 100));
      const totalWithVat = baseCommission + vatAmount;
      const agentShare = Math.round(baseCommission * (Number(agentSharePercent) / 100));
      const agencyNet = baseCommission - agentShare;

      res.json({
        success: true,
        data: {
          baseCommission,
          partyShare,
          vatAmount,
          totalWithVat,
          agentShare,
          agencyNet
        }
      });
    } catch (err: any) {
      recordServerError('POST /api/accounting/calculate-commission', err);
      res.status(500).json({ success: false, error: 'خطا در محاسبه کمیسیون و مالیات' });
    }
  });

  // Health check endpoint for Render / Railway / Docker / Cloud Run probes
  app.get('/api/health', async (_req, res) => {
    const dbStatus = await checkDatabaseHealth();
    res.status(dbStatus.ok ? 200 : 503).json({
      success: dbStatus.ok,
      status: dbStatus.ok ? 'ok' : 'degraded',
      database: dbStatus,
      uptimeSeconds: Math.round(process.uptime()),
    });
  });

  // Mount PostgreSQL Domain CRUD, Settings, Backup Snapshot, Media & Matching API Router
  app.use('/api', apiRouter);

  // Return JSON 404 for unknown API paths instead of falling through to SPA HTML
  app.use('/api/*', (_req, res) => {
    res.status(404).json({ success: false, error: 'مسیر API یافت نشد.' });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
    // Initialize bot polling asynchronously from PostgreSQL without blocking server startup
    getServerSettings()
      .then((settings) => {
        if (settings?.telegramToken) {
          startTelegramPolling(settings.telegramToken).catch((err) =>
            console.warn('Telegram polling init notice:', err.message)
          );
        }
        if (settings?.baleToken) {
          startBalePolling(settings.baleToken).catch((err) =>
            console.warn('Bale polling init notice:', err.message)
          );
        }
        if (settings?.rubikaToken) {
          startRubikaPolling(settings.rubikaToken).catch((err) =>
            console.warn('Rubika polling init notice:', err.message)
          );
        }
      })
      .catch((err) => {
        console.warn('Initial bot settings check deferred:', err?.message || err);
      });
  });
}

startServer();

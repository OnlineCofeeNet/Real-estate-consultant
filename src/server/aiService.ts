import axios from 'axios';
import dns from 'node:dns/promises';
import net from 'node:net';
import { GoogleGenAI } from '@google/genai';
import { getCleanEnv } from './env.ts';

export interface AiChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface AiCompletionOptions {
  prompt?: string;
  messages?: AiChatMessage[];
  systemPrompt?: string;
  jsonMode?: boolean;
  settings?: any;
  provider?: 'deepseek' | 'gemini' | 'openai' | 'claude' | 'custom';
  model?: string;
  temperature?: number;
  apiKey?: string;
  apiUrl?: string;
}

export interface AiCompletionResult {
  text: string;
  provider: 'deepseek' | 'gemini' | 'openai' | 'claude' | 'custom' | 'template';
  model: string;
  reasoning?: string;
  latencyMs?: number;
}

const MAX_AI_MESSAGES = 30;
const MAX_AI_MESSAGE_CHARS = 8000;

function isPrivateOrLocalIp(ip: string): boolean {
  if (!ip) return true;
  const cleaned = ip.toLowerCase().trim();
  if (cleaned === '::1' || cleaned === '::' || cleaned.startsWith('fe80:') || cleaned.startsWith('fc') || cleaned.startsWith('fd')) {
    return true;
  }
  if (cleaned.startsWith('::ffff:')) {
    return isPrivateOrLocalIp(cleaned.slice(7));
  }
  const parts = cleaned.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return net.isIP(cleaned) === 6 ? true : false;
  }
  const [a, b] = parts;
  if (a === 10 || a === 127 || a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

export async function assertSafeExternalAiUrl(rawUrl: string): Promise<string> {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    throw new Error('آدرس سرویس هوش مصنوعی نمی‌تواند خالی باشد.');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('آدرس سرور هوش مصنوعی معتبر نیست.');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('پروتکل آدرس هوش مصنوعی باید https یا http باشد.');
  }
  if (process.env.NODE_ENV === 'production' && parsed.protocol !== 'https:') {
    throw new Error('در محیط عملیاتی فقط آدرس‌های امن HTTPS برای سرویس هوش مصنوعی مجاز هستند.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('آدرس هوش مصنوعی نباید شامل نام کاربری یا رمز عبور باشد.');
  }

  const host = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    throw new Error('دسترسی به آدرس‌های داخلی و شبکه محلی برای سرویس هوش مصنوعی مجاز نیست.');
  }

  if (net.isIP(host)) {
    if (isPrivateOrLocalIp(host)) {
      throw new Error('آدرس IP خصوصی یا لوکال برای سرویس هوش مصنوعی مسدود است.');
    }
    return parsed.toString();
  }

  try {
    const records = await dns.lookup(host, { all: true });
    if (!records || records.length === 0) {
      throw new Error('دامنه سرویس هوش مصنوعی قابل شناسایی نیست.');
    }
    for (const rec of records) {
      if (isPrivateOrLocalIp(rec.address)) {
        throw new Error('دامنه وارد شده به آدرس شبکه داخلی یا خصوصی اشاره دارد و مسدود شد.');
      }
    }
  } catch (err: any) {
    if (err?.message?.includes('مسدود') || err?.message?.includes('خصوصی')) {
      throw err;
    }
    // Fail closed when DNS resolution blocks or fails
    throw new Error('اعتبارسنجی DNS برای آدرس سرور هوش مصنوعی ناموفق بود.');
  }

  return parsed.toString();
}

export function sanitizeCallerMessages(messages?: AiChatMessage[]): Array<{ role: 'user' | 'assistant'; content: string }> {
  if (!Array.isArray(messages)) return [];
  const filtered: Array<{ role: 'user' | 'assistant'; content: string }> = [];
  for (const m of messages) {
    if (!m || typeof m.content !== 'string') continue;
    // Security: strictly reject/strip caller-supplied 'system' role overrides
    if (m.role !== 'user' && m.role !== 'assistant') continue;
    const content = m.content.trim().slice(0, MAX_AI_MESSAGE_CHARS);
    if (!content) continue;
    filtered.push({ role: m.role, content });
  }
  return filtered.slice(-MAX_AI_MESSAGES);
}

/**
 * Call DeepSeek AI completion endpoint (OpenAI compatible API)
 * Supports both deepseek-chat (V3) and deepseek-reasoner (R1)
 */
async function callDeepSeek(options: AiCompletionOptions): Promise<AiCompletionResult> {
  const startTime = Date.now();
  const settings = options.settings || {};
  const apiKey = (options.apiKey || settings.deepseekApiKey || getCleanEnv('DEEPSEEK_API_KEY') || '').trim();

  if (!apiKey) {
    throw new Error('کلید API هوش مصنوعی دیپ‌سیک (DeepSeek API Key) تنظیم نشده است. لطفاً در تنظیمات سیستم یا پنجره دستیار، کلید را وارد نمایید.');
  }

  const model = options.model || settings.deepseekModel || 'deepseek-chat';

  let endpoint = (options.apiUrl || settings.deepseekApiUrl || getCleanEnv('DEEPSEEK_BASE_URL') || 'https://api.deepseek.com').trim();
  if (endpoint.endsWith('/')) {
    endpoint = endpoint.slice(0, -1);
  }
  if (!endpoint.includes('/chat/completions')) {
    endpoint = `${endpoint}/chat/completions`;
  }
  endpoint = await assertSafeExternalAiUrl(endpoint);

  const formattedMessages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [];
  if (options.systemPrompt && options.systemPrompt.trim()) {
    formattedMessages.push({ role: 'system', content: options.systemPrompt.trim() });
  }

  const callerHistory = sanitizeCallerMessages(options.messages);
  if (callerHistory.length > 0) {
    formattedMessages.push(...callerHistory);
  } else if (options.prompt && options.prompt.trim()) {
    formattedMessages.push({ role: 'user', content: options.prompt.trim().slice(0, MAX_AI_MESSAGE_CHARS) });
  } else {
    throw new Error('هیچ پیام یا درخواستی برای ارسال به دیپ‌سیک مشخص نشده است.');
  }

  const requestBody: Record<string, any> = {
    model,
    messages: formattedMessages,
    stream: false
  };

  if (model !== 'deepseek-reasoner') {
    requestBody.temperature = typeof options.temperature === 'number' ? options.temperature : 0.7;
  }

  if (options.jsonMode && model !== 'deepseek-reasoner') {
    requestBody.response_format = { type: 'json_object' };
  }

  const response = await axios.post(endpoint, requestBody, {
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`
    },
    timeout: 70000
  });

  const choice = response.data?.choices?.[0];
  const message = choice?.message;
  const content = message?.content || '';
  const reasoning = message?.reasoning_content;

  if (!content && !reasoning) {
    throw new Error('پاسخی از سرور دیپ‌سیک دریافت نشد.');
  }

  return {
    text: content || reasoning || '',
    provider: 'deepseek',
    model,
    reasoning,
    latencyMs: Date.now() - startTime
  };
}

/**
 * Call Google Gemini completion
 */
async function callGemini(options: AiCompletionOptions): Promise<AiCompletionResult> {
  const startTime = Date.now();
  const settings = options.settings || {};
  const apiKey = (options.apiKey || settings.geminiApiKey || getCleanEnv('GEMINI_API_KEY') || '').trim();

  if (!apiKey) {
    throw new Error('کلید API گوگل جیمینای در متغیرهای محیطی یا تنظیمات یافت نشد.');
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build'
      }
    }
  });

  const callerHistory = sanitizeCallerMessages(options.messages);
  let userContent = (options.prompt || '').trim().slice(0, MAX_AI_MESSAGE_CHARS);
  if (callerHistory.length > 0) {
    userContent = callerHistory
      .map((m) => `${m.role === 'user' ? 'کاربر' : 'دستیار'}: ${m.content}`)
      .join('\n\n');
  }

  const fullPrompt = options.systemPrompt?.trim()
    ? `${options.systemPrompt.trim()}\n\n${userContent}`
    : userContent;

  const genConfig = options.jsonMode ? { responseMimeType: 'application/json' } : undefined;
  let usedModel = options.model || 'gemini-3.8-flash';
  try {
    const res = await ai.models.generateContent({
      model: usedModel,
      contents: fullPrompt,
      ...(genConfig ? { config: genConfig } : {}),
    });
    return {
      text: res.text?.trim() || '',
      provider: 'gemini',
      model: usedModel,
      latencyMs: Date.now() - startTime
    };
  } catch {
    usedModel = 'gemini-3.1-flash-lite';
    const fallbackRes = await ai.models.generateContent({
      model: 'gemini-3.1-flash-lite',
      contents: fullPrompt,
      ...(genConfig ? { config: genConfig } : {}),
    });
    return {
      text: fallbackRes.text?.trim() || '',
      provider: 'gemini',
      model: usedModel,
      latencyMs: Date.now() - startTime
    };
  }
}

/**
 * Call OpenAI (ChatGPT) completion
 */
async function callOpenAI(options: AiCompletionOptions): Promise<AiCompletionResult> {
  const startTime = Date.now();
  const settings = options.settings || {};
  const apiKey = (options.apiKey || settings.openaiApiKey || getCleanEnv('OPENAI_API_KEY') || '').trim();

  if (!apiKey) {
    throw new Error('کلید API اوپن‌ای‌آی (OpenAI API Key) تنظیم نشده است.');
  }

  const model = options.model || settings.openaiModel || 'gpt-4o';
  const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [];
  if (options.systemPrompt?.trim()) {
    messages.push({ role: 'system', content: options.systemPrompt.trim() });
  }

  const callerHistory = sanitizeCallerMessages(options.messages);
  if (callerHistory.length > 0) {
    messages.push(...callerHistory);
  } else if (options.prompt?.trim()) {
    messages.push({ role: 'user', content: options.prompt.trim().slice(0, MAX_AI_MESSAGE_CHARS) });
  }

  const response = await axios.post('https://api.openai.com/v1/chat/completions', {
    model,
    messages,
    temperature: typeof options.temperature === 'number' ? options.temperature : 0.7
  }, {
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`
    },
    timeout: 45000
  });

  const content = response.data?.choices?.[0]?.message?.content || '';
  return {
    text: content,
    provider: 'openai',
    model,
    latencyMs: Date.now() - startTime
  };
}

/**
 * Call Anthropic Claude completion
 */
async function callClaude(options: AiCompletionOptions): Promise<AiCompletionResult> {
  const startTime = Date.now();
  const settings = options.settings || {};
  const apiKey = (options.apiKey || settings.claudeApiKey || getCleanEnv('ANTHROPIC_API_KEY') || '').trim();

  if (!apiKey) {
    throw new Error('کلید API کلود (Anthropic Claude) تنظیم نشده است.');
  }

  const callerHistory = sanitizeCallerMessages(options.messages);
  const userPrompt = (options.prompt || callerHistory.filter((m) => m.role === 'user').map((m) => m.content).join('\n') || '').slice(0, MAX_AI_MESSAGE_CHARS);

  const claudeModel = options.model || settings.claudeModel || 'claude-3-5-sonnet-20241022';

  const response = await axios.post('https://api.anthropic.com/v1/messages', {
    model: claudeModel,
    max_tokens: 4096,
    system: options.systemPrompt || '',
    messages: [{ role: 'user', content: userPrompt }]
  }, {
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01'
    },
    timeout: 60000
  });

  const content = response.data?.content?.[0]?.text || '';
  return {
    text: content,
    provider: 'claude',
    model: claudeModel,
    latencyMs: Date.now() - startTime
  };
}

/**
 * Call Custom AI endpoint (with strict SSRF URL/DNS validation)
 */
async function callCustom(options: AiCompletionOptions): Promise<AiCompletionResult> {
  const startTime = Date.now();
  const settings = options.settings || {};
  const rawEndpoint = options.apiUrl || settings.customAiEndpoint;
  const token = options.apiKey || settings.customAiToken;

  if (!rawEndpoint || !rawEndpoint.trim()) {
    throw new Error('آدرس سرور اختصاصی هوش مصنوعی (Custom Endpoint) تنظیم نشده است.');
  }

  const endpoint = await assertSafeExternalAiUrl(rawEndpoint);

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token && token.trim()) {
    headers['Authorization'] = token.trim().startsWith('Bearer ') ? token.trim() : `Bearer ${token.trim()}`;
  }

  const callerHistory = sanitizeCallerMessages(options.messages);
  const promptText = (options.prompt || callerHistory.map((m) => m.content).join('\n') || '').slice(0, MAX_AI_MESSAGE_CHARS);
  const customModel = options.model || settings.customAiModel || 'gpt-4o-mini';

  const outboundMessages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
    ...(options.systemPrompt?.trim() ? [{ role: 'system' as const, content: options.systemPrompt.trim() }] : []),
    ...(callerHistory.length > 0 ? callerHistory : [{ role: 'user' as const, content: promptText }]),
  ];

  const response = await axios.post(endpoint, {
    model: customModel,
    prompt: promptText,
    system: options.systemPrompt,
    messages: outboundMessages,
  }, { headers, timeout: 60000 });

  let text = '';
  if (typeof response.data === 'string') {
    text = response.data;
  } else if (response.data?.choices?.[0]?.message?.content) {
    text = response.data.choices[0].message.content;
  } else if (response.data?.text) {
    text = response.data.text;
  } else if (response.data?.output) {
    text = response.data.output;
  } else {
    text = JSON.stringify(response.data);
  }

  return {
    text,
    provider: 'custom',
    model: customModel,
    latencyMs: Date.now() - startTime
  };
}

/**
 * Main AI dispatcher: automatically routes to DeepSeek, Gemini, OpenAI, Claude or Custom
 * based on system settings or explicitly requested provider.
 */
export async function generateAiCompletion(options: AiCompletionOptions): Promise<AiCompletionResult> {
  const settings = options.settings || {};
  const provider = (options.provider || settings.aiProvider || (getCleanEnv('DEEPSEEK_API_KEY') ? 'deepseek' : 'gemini')).toLowerCase();

  switch (provider) {
    case 'deepseek':
      return await callDeepSeek(options);

    case 'openai':
      return await callOpenAI(options);

    case 'claude':
      return await callClaude(options);

    case 'custom':
      return await callCustom(options);

    case 'gemini':
    default:
      return await callGemini(options);
  }
}

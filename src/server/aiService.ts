import { GoogleGenAI } from '@google/genai';
import axios from 'axios';
import { getCleanEnv } from './env.ts';

export function sanitizeCallerMessages(messages: any[]): any[] {
  if (!Array.isArray(messages)) return [];
  return messages.filter((m) => m && typeof m === 'object' && m.role !== 'system');
}

export async function assertSafeExternalAiUrl(urlStr: string): Promise<void> {
  if (!urlStr || typeof urlStr !== 'string') {
    throw new Error('URL نامعتبر است.');
  }
  let u: URL;
  try {
    u = new URL(urlStr);
  } catch {
    throw new Error('فرمت URL نامعتبر است.');
  }

  if (u.protocol !== 'https:' && u.protocol !== 'http:') {
    throw new Error('پروتکل URL مجاز نیست.');
  }

  const hostname = u.hostname.toLowerCase();
  if (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '0.0.0.0' ||
    hostname === '169.254.169.254' ||
    hostname.startsWith('10.') ||
    hostname.startsWith('192.168.') ||
    hostname.endsWith('.internal')
  ) {
    throw new Error('دسترسی به منابع داخلی و محلی ممنوع است (SSRF Guard).');
  }
}

export async function generateAiCompletion(options: {
  prompt: string;
  systemPrompt?: string;
  provider?: string;
  model?: string;
  messages?: any[];
  jsonMode?: boolean;
  settings?: Record<string, any>;
}): Promise<{ text: string; provider: string; model: string; latencyMs: number; reasoning?: string }> {
  const started = Date.now();
  const settings = options.settings || {};
  const apiKey = getCleanEnv('GEMINI_API_KEY') || settings.geminiApiKey || '';

  if (!apiKey) {
    return {
      text: 'کلید API هوش مصنوعی در سرور تنظیم نشده است.',
      provider: 'template',
      model: 'fallback',
      latencyMs: Date.now() - started,
    };
  }

  const ai = new GoogleGenAI({ apiKey });
  const modelName = options.model || 'gemini-3.8-flash';
  const systemPrompt = options.systemPrompt || 'شما دستیار هوش مصنوعی مشاور املاک هستید.';

  try {
    const res = await ai.models.generateContent({
      model: modelName,
      contents: options.prompt,
      config: {
        systemInstruction: systemPrompt,
        ...(options.jsonMode ? { responseMimeType: 'application/json' } : {}),
      },
    });

    return {
      text: res.text || '',
      provider: 'gemini',
      model: modelName,
      latencyMs: Date.now() - started,
    };
  } catch (err: any) {
    console.error('AI completion error:', err);
    throw new Error('خطا در ارتباط با سرویس هوش مصنوعی.');
  }
}

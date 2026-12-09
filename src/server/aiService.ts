import axios from 'axios';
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
  
  // Format URL: if user provided custom URL, ensure it has /chat/completions or /v1/chat/completions
  let endpoint = (options.apiUrl || settings.deepseekApiUrl || getCleanEnv('DEEPSEEK_BASE_URL') || 'https://api.deepseek.com').trim();
  if (endpoint.endsWith('/')) {
    endpoint = endpoint.slice(0, -1);
  }
  if (!endpoint.includes('/chat/completions')) {
    endpoint = `${endpoint}/chat/completions`;
  }

  const formattedMessages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [];

  if (options.messages && options.messages.length > 0) {
    // Has multi-turn history
    if (options.systemPrompt && !options.messages.some(m => m.role === 'system')) {
      formattedMessages.push({ role: 'system', content: options.systemPrompt.trim() });
    }
    for (const msg of options.messages) {
      formattedMessages.push({
        role: msg.role,
        content: msg.content.trim()
      });
    }
  } else if (options.prompt) {
    if (options.systemPrompt && options.systemPrompt.trim()) {
      formattedMessages.push({ role: 'system', content: options.systemPrompt.trim() });
    }
    formattedMessages.push({ role: 'user', content: options.prompt.trim() });
  } else {
    throw new Error('هیچ پیام یا درخواستی برای ارسال به دیپ‌سیک مشخص نشده است.');
  }

  const requestBody: Record<string, any> = {
    model,
    messages: formattedMessages,
    stream: false
  };

  // Only set temperature if not using deepseek-reasoner (R1 doesn't support custom temperature in official specs)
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
    timeout: 70000 // DeepSeek R1 reasoning may take up to 70s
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

  let fullPrompt = options.prompt || '';
  if (options.messages && options.messages.length > 0) {
    fullPrompt = options.messages.map(m => `${m.role === 'user' ? 'کاربر' : m.role === 'system' ? 'دستورالعمل سیستم' : 'دستیار'}: ${m.content}`).join('\n\n');
  }

  if (options.systemPrompt && !fullPrompt.includes(options.systemPrompt)) {
    fullPrompt = `${options.systemPrompt}\n\n${fullPrompt}`;
  }

  let usedModel = options.model || 'gemini-3.8-flash';
  try {
    const res = await ai.models.generateContent({
      model: usedModel,
      contents: fullPrompt
    });
    return {
      text: res.text?.trim() || '',
      provider: 'gemini',
      model: usedModel,
      latencyMs: Date.now() - startTime
    };
  } catch (err: any) {
    usedModel = 'gemini-3.1-flash-lite';
    const fallbackRes = await ai.models.generateContent({
      model: 'gemini-3.1-flash-lite',
      contents: fullPrompt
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

  if (options.messages && options.messages.length > 0) {
    if (options.systemPrompt && !options.messages.some(m => m.role === 'system')) {
      messages.push({ role: 'system', content: options.systemPrompt.trim() });
    }
    messages.push(...options.messages);
  } else {
    if (options.systemPrompt) {
      messages.push({ role: 'system', content: options.systemPrompt });
    }
    if (options.prompt) {
      messages.push({ role: 'user', content: options.prompt });
    }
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

  const userPrompt = options.prompt || options.messages?.filter(m => m.role === 'user').map(m => m.content).join('\n') || '';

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
 * Call Custom AI endpoint
 */
async function callCustom(options: AiCompletionOptions): Promise<AiCompletionResult> {
  const startTime = Date.now();
  const settings = options.settings || {};
  const endpoint = options.apiUrl || settings.customAiEndpoint;
  const token = options.apiKey || settings.customAiToken;

  if (!endpoint || !endpoint.trim()) {
    throw new Error('آدرس سرور اختصاصی هوش مصنوعی (Custom Endpoint) تنظیم نشده است.');
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token && token.trim()) {
    headers['Authorization'] = token.trim().startsWith('Bearer ') ? token.trim() : `Bearer ${token.trim()}`;
  }

  const promptText = options.prompt || options.messages?.map(m => m.content).join('\n') || '';

  const customModel = options.model || settings.customAiModel || 'gpt-4o-mini';

  const response = await axios.post(endpoint.trim(), {
    model: customModel,
    prompt: promptText,
    system: options.systemPrompt,
    messages: options.messages || [
      ...(options.systemPrompt ? [{ role: 'system', content: options.systemPrompt }] : []),
      { role: 'user', content: promptText }
    ]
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

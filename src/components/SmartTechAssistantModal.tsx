import React, { useState, useEffect, useRef } from 'react';
import {
  Bot,
  Code2,
  ShieldCheck,
  Send,
  User,
  Copy,
  Check,
  Trash2,
  X,
  RefreshCw,
  Terminal,
  Webhook,
  Database,
  Lock
} from 'lucide-react';
import axios from 'axios';
import { toast } from 'react-hot-toast';
import { db, useLiveQuery } from '../db/db';
import { useSubmitLock } from '../hooks/useSubmitLock';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  model?: string;
  latencyMs?: number;
  timestamp: number;
}

interface SmartTechAssistantModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const WELCOME_MESSAGE: ChatMessage = {
  id: 'tech-welcome',
  role: 'assistant',
  content: `سلام! من **دستیار هوشمند فنی** هستم.

حوزه پاسخگویی من **منحصراً** محدود به موارد زیر است:
- 💻 **برنامه‌نویسی و مهندسی کد** (TypeScript, JavaScript, React, Node.js, SQL و...)
- 🔍 **تحلیل، بازبینی و رفع خطاهای کد (Debugging)**
- 🔌 **طراحی، تست و عیب‌یابی APIها و Webhookها**
- 🛡️ **امنیت نرم‌افزار و شبکه** (احراز هویت، RBAC، CSRF، XSS، SQL Injection، رمزنگاری)

لطفاً پرسش فنی خود را بنویسید یا کد/خطای خود را ارسال کنید.`,
  timestamp: Date.now(),
};

const QUICK_PROMPTS = [
  {
    label: 'بررسی امنیتی و باگ کد',
    icon: Code2,
    prompt: 'این قطعه کد را از نظر باگ‌های منطقی، تایپ‌اسکریپت و آسیب‌پذیری‌های امنیتی بررسی و نسخه اصلاح‌شده را ارائه کن:\n\n',
  },
  {
    label: 'طراحی و تست API REST',
    icon: Webhook,
    prompt: 'بهترین الگوی طراحی، اعتبارسنجی Zod و مدیریت کدهای خطا برای یک اندپوینت REST API در Express + TypeScript چیست؟',
  },
  {
    label: 'امنیت احراز هویت و CSRF/XSS',
    icon: Lock,
    prompt: 'برای امن‌سازی نشست‌های کاربری با کوکی HttpOnly، محافظت CSRF و جلوگیری از XSS در React و Express چه استانداردهایی را باید رعایت کرد؟',
  },
  {
    label: 'بهینه‌سازی کوئری PostgreSQL',
    icon: Database,
    prompt: 'چطور می‌توان کوئری‌های PostgreSQL را با Drizzle ORM ایندکس‌گذاری و بهینه کرد و جلوی SQL Injection را گرفت؟',
  },
];

export const SmartTechAssistantModal: React.FC<SmartTechAssistantModalProps> = ({
  isOpen,
  onClose,
}) => {
  const settings = useLiveQuery(() => db.settings.get(1));
  const isDark = Boolean(settings?.darkMode);

  const [messages, setMessages] = useState<ChatMessage[]>([WELCOME_MESSAGE]);
  const [input, setInput] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const { runWithLock, isLocked } = useSubmitLock();
  const isSending = isLocked('send-tech-chat');

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen]);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 120);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleCopy = async (id: string, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
      toast.success('متن پاسخ کپی شد');
    } catch {
      toast.error('امکان کپی خودکار وجود ندارد');
    }
  };

  const handleClear = () => {
    setMessages([{ ...WELCOME_MESSAGE, timestamp: Date.now() }]);
    toast.success('تاریخچه گفتگو پاک شد');
  };

  const handleSend = async (overrideText?: string) => {
    const text = (overrideText ?? input).trim();
    if (!text) return;

    await runWithLock('send-tech-chat', async () => {
      const userMsg: ChatMessage = {
        id: `user-${Date.now()}`,
        role: 'user',
        content: text,
        timestamp: Date.now(),
      };

      const nextMessages = [...messages, userMsg];
      setMessages(nextMessages);
      if (!overrideText) setInput('');

      try {
        const historyPayload = nextMessages
          .filter((m) => m.id !== 'tech-welcome')
          .slice(-10)
          .map((m) => ({
            role: m.role,
            content: m.content,
          }));

        const { data } = await axios.post('/api/ai/chat', {
          scope: 'coding_security',
          messages: historyPayload,
        });

        if (!data?.success) {
          throw new Error(data?.error || 'خطا در دریافت پاسخ از دستیار هوشمند');
        }

        const assistantMsg: ChatMessage = {
          id: `assistant-${Date.now()}`,
          role: 'assistant',
          content: data.text || 'پاسخی دریافت نشد.',
          model: data.model,
          latencyMs: data.latencyMs,
          timestamp: Date.now(),
        };
        setMessages((prev) => [...prev, assistantMsg]);
      } catch (err: any) {
        const errMsg =
          err?.response?.data?.error ||
          err?.message ||
          'خطا در ارتباط با سرویس دستیار هوشمند';
        toast.error(errMsg);
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: 'assistant',
            content: `⚠️ ${errMsg}`,
            timestamp: Date.now(),
          },
        ]);
      }
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  return (
    <div
      className="fixed inset-0 bg-slate-950/65 backdrop-blur-sm z-[110] flex items-center justify-center p-2 sm:p-4"
      dir="rtl"
    >
      <div
        className={`w-full max-w-3xl h-[86vh] max-h-[760px] rounded-3xl shadow-2xl border flex flex-col overflow-hidden ${
          isDark
            ? 'bg-slate-900 border-slate-700 text-slate-100'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        {/* Header */}
        <div className="bg-gradient-to-l from-slate-900 via-indigo-950 to-slate-900 text-white px-5 py-4 flex items-center justify-between border-b border-indigo-500/30 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-indigo-500/20 border border-indigo-400/40 flex items-center justify-center text-indigo-300 shadow-inner">
              <Bot size={22} />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-black text-base tracking-tight">دستیار هوشمند</h2>
                <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 px-2 py-0.5 rounded-lg">
                  <ShieldCheck size={12} />
                  تخصصی کد، API و امنیت
                </span>
              </div>
              <p className="text-[11px] text-slate-300 mt-0.5">
                محدوده پاسخگویی: منحصراً برنامه‌نویسی، تحلیل کد، API و مسائل امنیتی
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleClear}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-slate-200 transition-colors cursor-pointer"
              title="پاک کردن گفتگو"
            >
              <Trash2 size={16} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-white/10 hover:bg-rose-500/30 text-slate-200 hover:text-white transition-colors cursor-pointer"
              title="بستن"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Restricted Scope Banner & Quick Prompts */}
        <div
          className={`px-4 py-2.5 border-b flex flex-col gap-2 shrink-0 ${
            isDark ? 'bg-slate-800/70 border-slate-700' : 'bg-slate-50 border-slate-200'
          }`}
        >
          <div className="flex items-center gap-2 text-[11px] font-bold text-indigo-600 dark:text-indigo-300">
            <Terminal size={13} className="shrink-0" />
            <span>
              این دستیار فقط به سوالات برنامه‌نویسی، بررسی کد، طراحی API و امنیت نرم‌افزار پاسخ می‌دهد.
            </span>
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none">
            {QUICK_PROMPTS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => {
                    if (item.prompt.endsWith('\n\n')) {
                      setInput(item.prompt);
                      inputRef.current?.focus();
                    } else {
                      void handleSend(item.prompt);
                    }
                  }}
                  disabled={isSending}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap border transition-all cursor-pointer disabled:opacity-50 ${
                    isDark
                      ? 'bg-slate-900 border-slate-700 text-slate-200 hover:border-indigo-400'
                      : 'bg-white border-slate-200 text-slate-700 hover:border-indigo-400 hover:text-indigo-700'
                  }`}
                >
                  <Icon size={13} className="text-indigo-500 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Messages Area */}
        <div
          className={`flex-1 overflow-y-auto p-4 space-y-4 ${
            isDark ? 'bg-slate-950/50' : 'bg-slate-50/40'
          }`}
        >
          {messages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <div
                key={msg.id}
                className={`flex items-start gap-2.5 ${isUser ? 'flex-row-reverse' : 'flex-row'}`}
              >
                <div
                  className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 shadow-xs ${
                    isUser
                      ? 'bg-emerald-600 text-white'
                      : 'bg-indigo-600 text-white'
                  }`}
                >
                  {isUser ? <User size={16} /> : <Code2 size={16} />}
                </div>

                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-3 text-xs sm:text-[13px] leading-relaxed shadow-2xs border ${
                    isUser
                      ? 'bg-emerald-600 text-white border-emerald-500 rounded-tr-sm'
                      : isDark
                        ? 'bg-slate-800 border-slate-700 text-slate-100 rounded-tl-sm'
                        : 'bg-white border-slate-200 text-slate-800 rounded-tl-sm'
                  }`}
                >
                  <div className="whitespace-pre-wrap break-words">{msg.content}</div>

                  {!isUser && msg.id !== 'tech-welcome' && (
                    <div
                      className={`mt-2.5 pt-2 border-t flex items-center justify-between gap-3 text-[10px] ${
                        isDark ? 'border-slate-700 text-slate-400' : 'border-slate-100 text-slate-400'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleCopy(msg.id, msg.content)}
                        className="inline-flex items-center gap-1 hover:text-indigo-500 font-bold transition-colors cursor-pointer"
                      >
                        {copiedId === msg.id ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
                        <span>{copiedId === msg.id ? 'کپی شد' : 'کپی پاسخ'}</span>
                      </button>
                      {msg.latencyMs ? (
                        <span className="font-mono" dir="ltr">
                          {msg.latencyMs}ms
                        </span>
                      ) : null}
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {isSending && (
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
                <RefreshCw size={15} className="animate-spin" />
              </div>
              <div
                className={`px-4 py-2.5 rounded-2xl text-xs font-bold border ${
                  isDark
                    ? 'bg-slate-800 border-slate-700 text-indigo-300'
                    : 'bg-white border-slate-200 text-indigo-700'
                }`}
              >
                در حال تحلیل فنی و آماده‌سازی پاسخ...
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Input Box */}
        <div
          className={`p-3 sm:p-4 border-t shrink-0 ${
            isDark ? 'bg-slate-900 border-slate-700' : 'bg-white border-slate-200'
          }`}
        >
          <div className="flex items-end gap-2">
            <textarea
              ref={inputRef}
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="سوال برنامه‌نویسی، خطای کد، طراحی API یا موضوع امنیتی خود را بنویسید... (Enter برای ارسال)"
              className={`flex-1 resize-none rounded-2xl border px-3.5 py-2.5 text-xs sm:text-sm outline-none transition-colors ${
                isDark
                  ? 'bg-slate-800 border-slate-700 text-slate-100 placeholder:text-slate-500 focus:border-indigo-500'
                  : 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white'
              }`}
            />
            <button
              type="button"
              onClick={() => void handleSend()}
              disabled={!input.trim() || isSending}
              className="px-4 py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
            >
              {isSending ? <RefreshCw size={16} className="animate-spin" /> : <Send size={16} />}
              <span className="hidden sm:inline">ارسال</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

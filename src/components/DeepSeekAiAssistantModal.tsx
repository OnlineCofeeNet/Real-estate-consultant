import React, { useState, useEffect, useRef } from 'react';
import { 
  Sparkles, 
  Send, 
  Bot, 
  User, 
  Copy, 
  Check, 
  RefreshCw, 
  Trash2, 
  X, 
  Sliders, 
  ExternalLink, 
  BrainCircuit, 
  Scale, 
  FileText, 
  Calculator, 
  ShieldAlert, 
  Key, 
  Eye, 
  EyeOff, 
  AlertCircle,
  HelpCircle,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import axios from 'axios';
import { toast } from 'react-hot-toast';
import { db, useLiveQuery } from '../db/db';
import { getSession } from '../services/auth';
import { useSubmitLock } from '../hooks/useSubmitLock';

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  reasoning?: string;
  model?: string;
  latencyMs?: number;
  timestamp: number;
}

interface DeepSeekAiAssistantModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialPrompt?: string;
  initialContext?: string;
}

export const DeepSeekAiAssistantModal: React.FC<DeepSeekAiAssistantModalProps> = ({
  isOpen,
  onClose,
  initialPrompt,
  initialContext
}) => {
  const settings = useLiveQuery(() => db.settings.get(1));
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 'welcome-1',
      role: 'assistant',
      content: `سلام! من دستیار هوش مصنوعی **DeepSeek (دیپ‌سیک)** تخصصی صنف مشاورین املاک هستم. 

می‌توانید برای موارد زیر از من کمک بگیرید:
- 📝 **نگارش آگهی‌های جذاب و پربازدید** برای دیوار، شیپور، تلگرام و اینستاگرام
- ⚖️ **مشاوره و تدوین شروط محکم حقوقی** در قراردادهای اجاره، فروش، پیش‌فروش و سرقفلی
- 💰 **محاسبات کمیسیون، ارزش افزوده و فرمول‌های تبدیل رهن و اجاره**
- ✍️ **بازنویسی پیام‌ها و مکاتبات اداری با موجران و متقاضیان**

چگونه می‌توانم در فایلینگ یا معاملات امروز به شما کمک کنم؟`,
      timestamp: Date.now(),
      model: 'deepseek-chat'
    }
  ]);

  const [input, setInput] = useState('');
  const [selectedModel, setSelectedModel] = useState<'deepseek-chat' | 'deepseek-reasoner'>('deepseek-chat');
  const [showConfig, setShowConfig] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [serverKeyConfigured, setServerKeyConfigured] = useState<boolean>(false);
  const [showApiKey, setShowApiKey] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedReasoningIds, setExpandedReasoningIds] = useState<Record<string, boolean>>({});
  const { runWithLock, isLocked } = useSubmitLock();
  const isLoading = isLocked('send-chat');
  const isSavingKey = isLocked('save-key');

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const isDeveloper = getSession()?.role === 'developer';

  // Sync non-secret model preference & query server key status if developer
  useEffect(() => {
    if (settings?.deepseekModel === 'deepseek-reasoner' || settings?.deepseekModel === 'deepseek-chat') {
      setSelectedModel(settings.deepseekModel);
    }
  }, [settings]);

  useEffect(() => {
    if (isOpen && isDeveloper) {
      axios.get('/api/dev/ai-keys/status')
        .then(({ data }) => {
          if (data?.success) {
            setServerKeyConfigured(Boolean(data.keys?.deepseek?.configured));
          }
        })
        .catch(() => {});
    }
  }, [isOpen, isDeveloper]);

  const hasInitializedPromptRef = useRef(false);

  // Handle initial prompt if opened with context (run only once per open)
  useEffect(() => {
    if (!isOpen) {
      hasInitializedPromptRef.current = false;
      return;
    }
    if (isOpen && !hasInitializedPromptRef.current) {
      hasInitializedPromptRef.current = true;
      if (initialPrompt) {
        setInput(initialPrompt);
      }
      if (initialContext) {
        // Add context as a brief notice
        setMessages(prev => [
          ...prev,
          {
            id: `ctx-${Date.now()}`,
            role: 'assistant',
            content: `📌 **زمینه اطلاعات لود شده:**\n${initialContext}`,
            timestamp: Date.now()
          }
        ]);
      }
    }
  }, [isOpen, initialPrompt, initialContext]);

  // Auto-scroll
  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen]);

  // Focus input on open
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 150);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const hasApiKey = serverKeyConfigured;

  const handleSendMessage = async (customText?: string) => {
    const textToSend = (customText || input).trim();
    if (!textToSend) return;

    await runWithLock('send-chat', async () => {
      // Check if API key is missing for developer
      if (isDeveloper && !hasApiKey && !apiKeyInput.trim()) {
        setShowConfig(true);
        toast.error('لطفاً ابتدا کلید API هوش مصنوعی DeepSeek را در سرور ثبت کنید.');
        return;
      }

    const userMessage: Message = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: textToSend,
      timestamp: Date.now()
    };

    const newMessages = [...messages, userMessage];
    setMessages(newMessages);
    setInput('');

    try {
      // Build conversation payload for multi-turn
      const historyPayload = newMessages
        .filter(m => m.id !== 'welcome-1' && !m.id.startsWith('ctx-'))
        .slice(-8)
        .map(m => ({
          role: m.role,
          content: m.content
        }));

      const res = await axios.post('/api/ai/chat', {
        messages: historyPayload,
        provider: 'deepseek',
        model: selectedModel,
        apiKey: apiKeyInput.trim() || undefined
      });

      if (res.data?.success) {
        const assistantMessage: Message = {
          id: `ai-${Date.now()}`,
          role: 'assistant',
          content: res.data.text,
          reasoning: res.data.reasoning,
          model: res.data.model || selectedModel,
          latencyMs: res.data.latencyMs,
          timestamp: Date.now()
        };
        setMessages(prev => [...prev, assistantMessage]);

        // Auto-expand reasoning if present for deepseek-reasoner
        if (res.data.reasoning) {
          setExpandedReasoningIds(prev => ({ ...prev, [assistantMessage.id]: true }));
        }
      } else {
        toast.error(res.data?.error || 'خطا در برقراری ارتباط با DeepSeek');
        setMessages(prev => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: 'assistant',
            content: `⚠️ متاسفانه در ارتباط با DeepSeek مشکلی پیش آمد: ${res.data?.error || 'خطای ناشناخته'}\n\nلطفاً از صحت کلید API و اینترنت خود اطمینان حاصل فرمایید.`,
            timestamp: Date.now()
          }
        ]);
      }
    } catch (err: any) {
      const errMsg = err.response?.data?.error || err.message;
      toast.error(`خطا: ${errMsg}`);
      setMessages(prev => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          content: `⚠️ خطا در ارسال درخواست به سرور دیپ‌سیک: ${errMsg}`,
          timestamp: Date.now()
        }
      ]);
    }
    });
  };

  const handleSaveApiKey = async () => {
    if (!apiKeyInput.trim()) {
      toast.error('لطفاً کلید API را وارد فرمایید.');
      return;
    }

    await runWithLock('save-key', async () => {
      const toastId = toast.loading('در حال تست و ذخیره امن کلید DeepSeek در سرور...');
      try {
        const testRes = await axios.post('/api/ai/test-connection', {
          provider: 'deepseek',
          apiKey: apiKeyInput.trim(),
          model: selectedModel
        });

        if (!testRes.data?.success) {
          toast.error(`خطا در اعتبارسنجی کلید: ${testRes.data?.error || 'نامعتبر'}`, { id: toastId });
          return;
        }

        // Store secret key strictly on server
        await axios.post('/api/dev/ai-keys', {
          aiProvider: 'deepseek',
          deepseekApiKey: apiKeyInput.trim(),
          deepseekModel: selectedModel
        });

        // Save only non-secret model choice locally in Dexie
        const currentSettings = await db.settings.get(1);
        if (currentSettings) {
          await db.settings.update(1, {
            deepseekApiKey: undefined,
            deepseekModel: selectedModel,
            aiProvider: 'deepseek'
          });
        }

        setServerKeyConfigured(true);
        setApiKeyInput('');
        toast.success(`کلید DeepSeek تایید و به‌صورت امن در سرور ذخیره شد! (${testRes.data?.latencyMs || 0}ms)`, { id: toastId });
        setShowConfig(false);
      } catch (err: any) {
        toast.error(`خطا در ذخیره: ${err.message}`, { id: toastId });
      }
    });
  };

  const handleCopyText = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    toast.success('متن در کلیپ‌بورد کپی شد');
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleClearChat = () => {
    if (window.confirm('آیا از پاک کردن تاریخچه گفتگو با هوش مصنوعی اطمینان دارید؟')) {
      setMessages([
        {
          id: 'welcome-reset',
          role: 'assistant',
          content: 'گفتگو پاک‌سازی شد. هر سوالی در رابطه با املاک، آگهی‌ها یا قراردادها دارید بفرمایید.',
          timestamp: Date.now(),
          model: selectedModel
        }
      ]);
    }
  };

  const toggleReasoning = (msgId: string) => {
    setExpandedReasoningIds(prev => ({
      ...prev,
      [msgId]: !prev[msgId]
    }));
  };

  // Quick Preset Actions
  const presets = [
    {
      title: 'نگارش آگهی ملک',
      icon: FileText,
      color: 'text-blue-600 bg-blue-50 border-blue-200 hover:bg-blue-100',
      prompt: 'یک متن آگهی فروش آپارتمان ۱۲۰ متری ۲ خواب، طبقه سوم، فول امکانات (پارکینگ، انباری، آسانسور، بالکن)، نوساز و بسیار خوش‌نقشه در بهترین لوکیشن منطقه با لحن جذاب و ترغیب‌کننده برای دیوار بنویس.'
    },
    {
      title: 'تحلیل شروط قرارداد',
      icon: Scale,
      color: 'text-amber-600 bg-amber-50 border-amber-200 hover:bg-amber-100',
      prompt: 'برای یک قرارداد اجاره مسکونی، شرط خسارت تاخیر روزانه تخلیه (وجه التزام) و شرط اسقاط کافه خیارات به همراه حق ورود موجر جهت بازدید قبل از پایان قرارداد را با انشای استاندارد حقوقی بنویس.'
    },
    {
      title: 'محاسبه تبدیل رهن و اجاره',
      icon: Calculator,
      color: 'text-emerald-600 bg-emerald-50 border-emerald-200 hover:bg-emerald-100',
      prompt: 'فرمول عرفی تبدیل رهن به اجاره (هر ۱۰۰ میلیون تومان معادل ۳ میلیون تومان اجاره) را توضیح بده و رهن کامل ۸۰۰ میلیون تومانی را با تبدیل به ۲۰۰ میلیون ودیعه و مابقی اجاره ماهیانه محاسبه کن.'
    },
    {
      title: 'استدلال حقوقی R1',
      icon: BrainCircuit,
      color: 'text-purple-600 bg-purple-50 border-purple-200 hover:bg-purple-100',
      prompt: 'اگر مستأجر پس از اتمام مدت قرارداد اجاره ملک را تخلیه نکند و تقاضای ودیعه را قبل از تخلیه داشته باشد، روند قانونی دریافت دستور تخلیه فوری طبق ماده ۲ قانون روابط موجر و مستأجر سال ۱۳۷۶ چگونه است؟'
    }
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in" dir="rtl">
      <div className="bg-white w-full max-w-4xl h-[92vh] max-h-[820px] rounded-3xl shadow-2xl flex flex-col overflow-hidden border border-slate-200">
        
        {/* Header */}
        <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-blue-900 text-white p-4 sm:px-6 flex items-center justify-between shrink-0 shadow-md">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-blue-500 to-indigo-600 flex items-center justify-center shadow-lg border border-white/20">
              <Sparkles className="w-5 h-5 text-white animate-spin-slow" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-extrabold text-base sm:text-lg tracking-tight flex items-center gap-1.5">
                  هوش مصنوعی DeepSeek
                </h3>
                <span className="text-[10px] bg-blue-500/30 text-blue-200 border border-blue-400/30 font-bold px-2 py-0.5 rounded-full">
                  دیپ‌سیک املاک
                </span>
                {selectedModel === 'deepseek-reasoner' && (
                  <span className="hidden sm:inline-flex items-center gap-1 text-[10px] bg-purple-500/30 text-purple-200 border border-purple-400/30 font-bold px-2 py-0.5 rounded-full">
                    <BrainCircuit size={11} />
                    R1 Reasoner (استدلال عمیق)
                  </span>
                )}
              </div>
              <p className="text-xs text-blue-200/80 mt-0.5">
                دستیار هوشمند نگارش آگهی، تحلیل حقوقی و قراردادها
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Model Selector */}
            <div className="hidden sm:flex items-center bg-slate-800/80 border border-slate-700 rounded-xl p-1 text-xs">
              <button
                type="button"
                onClick={() => setSelectedModel('deepseek-chat')}
                className={`px-2.5 py-1 rounded-lg font-bold transition-all ${
                  selectedModel === 'deepseek-chat'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-300 hover:text-white'
                }`}
                title="DeepSeek-V3: پاسخ سریع، خلاقانه برای آگهی و محتوا"
              >
                V3 Chat
              </button>
              <button
                type="button"
                onClick={() => setSelectedModel('deepseek-reasoner')}
                className={`px-2.5 py-1 rounded-lg font-bold transition-all flex items-center gap-1 ${
                  selectedModel === 'deepseek-reasoner'
                    ? 'bg-purple-600 text-white shadow-xs'
                    : 'text-slate-300 hover:text-white'
                }`}
                title="DeepSeek-R1: استدلال عمیق حقوقی و شروط پیچیده قرارداد"
              >
                <BrainCircuit size={13} />
                R1 Reasoner
              </button>
            </div>

            {/* Config Button (Developer only) */}
            {isDeveloper && (
              <button
                type="button"
                onClick={() => setShowConfig(!showConfig)}
                className={`p-2 rounded-xl transition-all ${
                  showConfig || !hasApiKey
                    ? 'bg-amber-500 text-white shadow-sm'
                    : 'bg-white/10 hover:bg-white/20 text-white'
                }`}
                title="تنظیمات کلید API دیپ‌سیک"
              >
                <Sliders size={18} />
              </button>
            )}

            {/* Clear Chat */}
            <button
              type="button"
              onClick={handleClearChat}
              className="p-2 bg-white/10 hover:bg-white/20 text-white rounded-xl transition-all"
              title="پاک‌سازی گفتگو"
            >
              <Trash2 size={18} />
            </button>

            {/* Close Button */}
            <button
              type="button"
              onClick={onClose}
              className="p-2 bg-white/10 hover:bg-red-500/80 text-white rounded-xl transition-all"
              title="بستن"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Missing API Key Alert or Configuration Drawer (Developer only) */}
        {isDeveloper && (showConfig || !hasApiKey) && (
          <div className="bg-gradient-to-r from-amber-50 via-blue-50 to-indigo-50 border-b border-amber-200/80 p-4 transition-all animate-fade-in shrink-0">
            <div className="max-w-3xl mx-auto space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded-lg bg-amber-500 text-white flex items-center justify-center font-bold text-xs">
                    <Key size={14} />
                  </div>
                  <h4 className="font-bold text-sm text-slate-800">
                    تنظیم کلید دسترسی هوش مصنوعی DeepSeek (API Key)
                  </h4>
                </div>
                <a
                  href="https://platform.deepseek.com"
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs text-blue-600 hover:text-blue-800 font-bold flex items-center gap-1 bg-white px-2.5 py-1 rounded-lg border border-blue-200 shadow-2xs hover:underline"
                >
                  <span>دریافت رایگان کلید از سایت DeepSeek</span>
                  <ExternalLink size={12} />
                </a>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2 relative">
                  <input
                    type={showApiKey ? 'text' : 'password'}
                    placeholder="sk-..."
                    dir="ltr"
                    value={apiKeyInput}
                    onChange={e => setApiKeyInput(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono text-left focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowApiKey(!showApiKey)}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
                  >
                    {showApiKey ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isSavingKey}
                    onClick={handleSaveApiKey}
                    className="flex-1 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold text-xs py-2 px-3 rounded-xl transition-colors shadow-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Check size={14} />
                    <span>{isSavingKey ? 'در حال ذخیره...' : 'تست و ذخیره کلید'}</span>
                  </button>
                  {hasApiKey && (
                    <button
                      type="button"
                      onClick={() => setShowConfig(false)}
                      className="text-slate-500 hover:text-slate-700 p-2 text-xs font-bold"
                    >
                      بستن
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between text-[11px] text-slate-600 pt-1">
                <span>
                  مدل فعال: <strong>{selectedModel === 'deepseek-reasoner' ? 'DeepSeek R1 (استدلال تفکری)' : 'DeepSeek V3 (چت سریع)'}</strong>
                </span>
                <span className="text-slate-500">
                  کلید API مستقیماً در پایگاه داده اختصاصی نرم‌افزار املاک شما ذخیره می‌گردد.
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Quick Presets Bar */}
        <div className="bg-slate-50 border-b border-slate-200 p-2.5 px-4 overflow-x-auto shrink-0 flex items-center gap-2 scrollbar-thin">
          <span className="text-[11px] font-bold text-slate-400 shrink-0 ml-1">پیشنهادهای سریع:</span>
          {presets.map((preset, idx) => {
            const IconComponent = preset.icon;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  setInput(preset.prompt);
                  if (preset.title.includes('R1')) {
                    setSelectedModel('deepseek-reasoner');
                  }
                }}
                className={`text-xs px-2.5 py-1 rounded-xl border flex items-center gap-1.5 font-bold transition-all shrink-0 cursor-pointer shadow-2xs ${preset.color}`}
              >
                <IconComponent size={13} />
                <span>{preset.title}</span>
              </button>
            );
          })}
        </div>

        {/* Chat Messages Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 bg-slate-50/50">
          {messages.map((msg) => {
            const isUser = msg.role === 'user';
            const isReasoningExpanded = Boolean(expandedReasoningIds[msg.id]);

            return (
              <div
                key={msg.id}
                className={`flex gap-3 ${isUser ? 'flex-row-reverse' : 'flex-row'}`}
              >
                {/* Avatar */}
                <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 text-white shadow-xs ${
                  isUser 
                    ? 'bg-emerald-600' 
                    : 'bg-gradient-to-tr from-blue-600 to-indigo-600'
                }`}>
                  {isUser ? <User size={16} /> : <Bot size={16} />}
                </div>

                {/* Message Content Bubble */}
                <div className={`max-w-[85%] sm:max-w-[78%] rounded-2xl p-4 shadow-2xs space-y-2 text-sm leading-relaxed ${
                  isUser
                    ? 'bg-emerald-600 text-white rounded-tr-none'
                    : 'bg-white border border-slate-200/90 text-slate-800 rounded-tl-none shadow-sm'
                }`}>
                  {/* Model & Time Header for Assistant */}
                  {!isUser && (
                    <div className="flex items-center justify-between border-b border-slate-100 pb-2 text-[11px] text-slate-400">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-blue-700 flex items-center gap-1">
                          <Sparkles size={12} />
                          {msg.model || 'DeepSeek AI'}
                        </span>
                        {msg.latencyMs && (
                          <span className="font-mono text-[10px] text-slate-400">
                            {msg.latencyMs}ms
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => handleCopyText(msg.id, msg.content)}
                        className="text-slate-400 hover:text-slate-700 flex items-center gap-1 transition-colors cursor-pointer"
                        title="کپی متن پاسخ"
                      >
                        {copiedId === msg.id ? (
                          <>
                            <Check size={12} className="text-emerald-600" />
                            <span className="text-[10px] text-emerald-600 font-bold">کپی شد</span>
                          </>
                        ) : (
                          <>
                            <Copy size={12} />
                            <span className="text-[10px]">کپی</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}

                  {/* Chain of Thought / Reasoning Block (DeepSeek R1) */}
                  {!isUser && msg.reasoning && (
                    <div className="bg-purple-50/80 border border-purple-200 rounded-xl p-3 my-2 text-xs">
                      <button
                        type="button"
                        onClick={() => toggleReasoning(msg.id)}
                        className="w-full flex items-center justify-between text-purple-900 font-bold hover:text-purple-700 transition-colors"
                      >
                        <span className="flex items-center gap-1.5">
                          <BrainCircuit size={14} className="text-purple-600" />
                          <span>زنجیره تفکر و استدلال دیپ‌سیک (Chain of Thought - R1)</span>
                        </span>
                        {isReasoningExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                      </button>

                      {isReasoningExpanded && (
                        <div className="mt-2.5 pt-2 border-t border-purple-200/80 text-purple-950 font-sans whitespace-pre-wrap leading-relaxed max-h-60 overflow-y-auto pr-1 text-[11px] scrollbar-thin">
                          {msg.reasoning}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Main Text Content */}
                  <div className="whitespace-pre-wrap font-sans break-words">
                    {msg.content}
                  </div>
                </div>
              </div>
            );
          })}

          {/* Loading Indicator */}
          {isLoading && (
            <div className="flex gap-3 items-center">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white shadow-xs">
                <Bot size={16} />
              </div>
              <div className="bg-white border border-slate-200 rounded-2xl rounded-tl-none p-3.5 shadow-xs flex items-center gap-3 text-xs text-slate-600">
                <RefreshCw size={15} className="animate-spin text-blue-600" />
                <span>
                  {selectedModel === 'deepseek-reasoner' 
                    ? 'دیپ‌سیک R1 در حال تفکر و تحلیل عمیق حقوقی است...' 
                    : 'دیپ‌سیک در حال تولید پاسخ و نگارش است...'}
                </span>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Input Bar */}
        <div className="p-3 sm:p-4 bg-white border-t border-slate-200 shrink-0">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendMessage();
            }}
            className="flex items-end gap-2"
          >
            <div className="flex-1 relative bg-slate-50 border border-slate-300 focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-100 rounded-2xl transition-all">
              <textarea
                ref={inputRef}
                value={input}
                onChange={e => setInput(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSendMessage();
                  }
                }}
                rows={2}
                placeholder="سوال یا درخواست خود را بنویسید (مثلاً: نگارش آگهی، بررسی حقوقی بند قرارداد، محاسبه کمیسیون)..."
                className="w-full bg-transparent p-3 text-xs sm:text-sm outline-none resize-none max-h-32 text-slate-800"
              />

              <div className="flex items-center justify-between px-3 pb-2 pt-1 border-t border-slate-200/50 text-[11px] text-slate-400">
                <div className="flex items-center gap-2">
                  <span>Enter برای ارسال | Shift+Enter خط بعد</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${
                    selectedModel === 'deepseek-reasoner'
                      ? 'bg-purple-100 text-purple-700'
                      : 'bg-blue-100 text-blue-700'
                  }`}>
                    {selectedModel === 'deepseek-reasoner' ? 'DeepSeek R1' : 'DeepSeek V3'}
                  </span>
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoading || !input.trim()}
              className="h-12 w-12 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white flex items-center justify-center transition-all shadow-md disabled:opacity-40 disabled:cursor-not-allowed shrink-0 cursor-pointer"
              title="ارسال پیام به هوش مصنوعی"
            >
              <Send size={18} className="rotate-180" />
            </button>
          </form>
        </div>

      </div>
    </div>
  );
};

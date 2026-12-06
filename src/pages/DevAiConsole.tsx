import React, { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import toast from 'react-hot-toast';
import {
  Terminal,
  KeyRound,
  Sparkles,
  Play,
  FileCode2,
  Save,
  RotateCcw,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  Eye,
  EyeOff,
  Trash2,
  Wrench,
  Search,
  Copy,
  ShieldCheck,
  Cpu
} from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import type { Settings } from '../types';
import {
  getCapturedClientErrors,
  clearCapturedClientErrors,
  subscribeClientErrors,
  type ClientRuntimeError
} from '../utils/errorCapture';

type AiProviderId = 'gemini' | 'deepseek' | 'openai' | 'claude' | 'custom';

interface ServerErrorLog {
  id: string;
  timestamp: number;
  source: string;
  message: string;
  stack?: string;
}

export default function DevAiConsole() {
  const settingsData = useLiveQuery(() => db.settings.get(1));

  const [activeTab, setActiveTab] = useState<'troubleshoot' | 'apikeys'>('troubleshoot');

  // API Keys State
  const [aiForm, setAiForm] = useState({
    aiProvider: 'gemini' as AiProviderId,
    geminiApiKey: '',
    deepseekApiKey: '',
    deepseekModel: 'deepseek-chat',
    deepseekApiUrl: '',
    openaiApiKey: '',
    openaiModel: 'gpt-4o',
    claudeApiKey: '',
    claudeModel: 'claude-3-5-sonnet-20241022',
    customAiEndpoint: '',
    customAiToken: '',
    customAiModel: 'gpt-4o-mini'
  });
  const [showSecrets, setShowSecrets] = useState<Record<string, boolean>>({});
  const [savingKeys, setSavingKeys] = useState(false);
  const [testingProvider, setTestingProvider] = useState<string | null>(null);

  // Workbench State
  const [files, setFiles] = useState<string[]>([]);
  const [fileFilter, setFileFilter] = useState('');
  const [selectedFile, setSelectedFile] = useState<string>('');
  const [fileContent, setFileContent] = useState<string>('');
  const [originalFileContent, setOriginalFileContent] = useState<string>('');
  const [canRevert, setCanRevert] = useState(false);
  const [loadingFile, setLoadingFile] = useState(false);
  const [savingFile, setSavingFile] = useState(false);

  // Errors & TypeScript Check
  const [clientErrors, setClientErrors] = useState<ClientRuntimeError[]>(() => getCapturedClientErrors());
  const [serverErrors, setServerErrors] = useState<ServerErrorLog[]>([]);
  const [typecheckBusy, setTypecheckBusy] = useState(false);
  const [typecheckResult, setTypecheckResult] = useState<{ passed: boolean; output: string } | null>(null);

  // AI Diagnostics State
  const [diagnoseProvider, setDiagnoseProvider] = useState<AiProviderId>('gemini');
  const [diagnoseMode, setDiagnoseMode] = useState<'diagnose' | 'modify' | 'explain'>('diagnose');
  const [devPrompt, setDevPrompt] = useState('');
  const [errorInput, setErrorInput] = useState('');
  const [diagnosing, setDiagnosing] = useState(false);
  const [aiOutput, setAiOutput] = useState<{
    text: string;
    reasoning?: string;
    provider: string;
    model: string;
    latencyMs?: number;
    suggestedCode?: string | null;
  } | null>(null);

  useEffect(() => {
    if (settingsData) {
      const nextProvider = (settingsData.aiProvider || 'gemini') as AiProviderId;
      setAiForm({
        aiProvider: nextProvider,
        geminiApiKey: settingsData.geminiApiKey || '',
        deepseekApiKey: settingsData.deepseekApiKey || '',
        deepseekModel: settingsData.deepseekModel || 'deepseek-chat',
        deepseekApiUrl: settingsData.deepseekApiUrl || '',
        openaiApiKey: settingsData.openaiApiKey || '',
        openaiModel: settingsData.openaiModel || 'gpt-4o',
        claudeApiKey: settingsData.claudeApiKey || '',
        claudeModel: settingsData.claudeModel || 'claude-3-5-sonnet-20241022',
        customAiEndpoint: settingsData.customAiEndpoint || '',
        customAiToken: settingsData.customAiToken || '',
        customAiModel: settingsData.customAiModel || 'gpt-4o-mini'
      });
      setDiagnoseProvider(nextProvider);
    }
  }, [settingsData]);

  useEffect(() => {
    const unsub = subscribeClientErrors(() => {
      setClientErrors(getCapturedClientErrors());
    });
    loadWorkspaceFiles();
    loadServerErrors();
    return unsub;
  }, []);

  const loadWorkspaceFiles = async () => {
    try {
      const { data } = await axios.get('/api/dev/files');
      if (data?.success && Array.isArray(data.files)) {
        setFiles(data.files);
      }
    } catch {}
  };

  const loadServerErrors = async () => {
    try {
      const { data } = await axios.get('/api/dev/server-errors');
      if (data?.success && Array.isArray(data.errors)) {
        setServerErrors(data.errors);
      }
    } catch {}
  };

  const openFile = async (relPath: string) => {
    if (!relPath) return;
    setLoadingFile(true);
    try {
      const { data } = await axios.get('/api/dev/file', { params: { path: relPath } });
      if (data?.success) {
        setSelectedFile(data.path);
        setFileContent(data.content || '');
        setOriginalFileContent(data.content || '');
        setCanRevert(Boolean(data.canRevert));
      } else {
        toast.error(data?.error || 'خطا در خواندن فایل');
      }
    } catch (err: any) {
      toast.error(err.response?.data?.error || err.message || 'خطا در بارگذاری فایل');
    } finally {
      setLoadingFile(false);
    }
  };

  const handleSaveFile = async (contentOverride?: string) => {
    if (!selectedFile) {
      toast.error('ابتدا یک فایل را از فهرست انتخاب کنید.');
      return;
    }
    const contentToWrite = typeof contentOverride === 'string' ? contentOverride : fileContent;
    setSavingFile(true);
    try {
      const { data } = await axios.post('/api/dev/save-file', {
        path: selectedFile,
        content: contentToWrite
      });
      if (data?.success) {
        setFileContent(contentToWrite);
        setOriginalFileContent(contentToWrite);
        setCanRevert(Boolean(data.canRevert));
        toast.success(data.message || 'فایل با موفقیت ذخیره شد.');
      } else {
        toast.error(data?.error || 'ذخیره‌سازی فایل انجام نشد.');
      }
    } catch (err: any) {
      toast.error(err.response?.data?.error || err.message || 'خطا در ذخیره‌سازی فایل');
    } finally {
      setSavingFile(false);
    }
  };

  const handleRevertFile = async () => {
    if (!selectedFile) return;
    try {
      const { data } = await axios.post('/api/dev/revert-file', { path: selectedFile });
      if (data?.success) {
        setFileContent(data.content || '');
        setOriginalFileContent(data.content || '');
        setCanRevert(Boolean(data.canRevert));
        toast.success(data.message || 'فایل به نسخه قبلی بازگردانده شد.');
      } else {
        toast.error(data?.error || 'بازگردانی انجام نشد.');
      }
    } catch (err: any) {
      toast.error(err.response?.data?.error || err.message || 'خطا در بازگردانی فایل');
    }
  };

  const handleRunTypecheck = async () => {
    setTypecheckBusy(true);
    try {
      const { data } = await axios.post('/api/dev/typecheck');
      if (data?.success) {
        setTypecheckResult({ passed: Boolean(data.passed), output: data.output || '' });
        if (!data.passed && data.output) {
          setErrorInput(data.output);
          toast.error('خطاهای TypeScript شناسایی شد و در کادر خطا قرار گرفت.');
        } else {
          toast.success('بررسی کد بدون خطای TypeScript با موفقیت انجام شد.');
        }
      }
    } catch (err: any) {
      toast.error(err.response?.data?.error || err.message || 'خطا در اجرای بررسی TypeScript');
    } finally {
      setTypecheckBusy(false);
    }
  };

  const handleSaveApiKeys = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSavingKeys(true);
    try {
      const existing = await db.settings.get(1);
      const merged: Partial<Settings> = {
        ...(existing || {}),
        ...aiForm,
        updatedAt: Date.now()
      };
      if (existing?.id) {
        await db.settings.update(existing.id, merged);
      } else {
        await db.settings.put({ ...(merged as Settings), id: 1 });
      }

      const fullSettings = await db.settings.get(1);
      await axios.post('/api/bot/sync-settings', {
        settings: fullSettings || merged,
        agencyId: fullSettings?.agencyId || 'default_agency'
      });

      toast.success('کلیدهای API انواع هوش مصنوعی ذخیره و با سرور همگام‌سازی شدند.');
    } catch (err: any) {
      toast.error(err.response?.data?.error || err.message || 'خطا در ذخیره کلیدهای API');
    } finally {
      setSavingKeys(false);
    }
  };

  const handleTestProvider = async (provider: AiProviderId) => {
    setTestingProvider(provider);
    const toastId = toast.loading(`در حال تست اتصال به ${provider}...`);
    try {
      const payload: Record<string, any> = { provider };
      if (provider === 'gemini') payload.apiKey = aiForm.geminiApiKey;
      if (provider === 'deepseek') {
        payload.apiKey = aiForm.deepseekApiKey;
        payload.model = aiForm.deepseekModel;
        payload.apiUrl = aiForm.deepseekApiUrl;
      }
      if (provider === 'openai') {
        payload.apiKey = aiForm.openaiApiKey;
        payload.model = aiForm.openaiModel;
      }
      if (provider === 'claude') {
        payload.apiKey = aiForm.claudeApiKey;
        payload.model = aiForm.claudeModel;
      }
      if (provider === 'custom') {
        payload.apiKey = aiForm.customAiToken;
        payload.apiUrl = aiForm.customAiEndpoint;
        payload.model = aiForm.customAiModel;
      }

      const { data } = await axios.post('/api/ai/test-connection', payload);
      if (data?.success) {
        toast.success(`اتصال ${data.provider} (${data.model}) برقرار شد · ${data.latencyMs || 0}ms`, { id: toastId });
      } else {
        toast.error(data?.error || `اتصال به ${provider} ناموفق بود`, { id: toastId });
      }
    } catch (err: any) {
      toast.error(err.response?.data?.error || err.message || 'خطا در تست اتصال', { id: toastId });
    } finally {
      setTestingProvider(null);
    }
  };

  const handleDiagnose = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!devPrompt.trim() && !errorInput.trim() && !fileContent.trim()) {
      toast.error('لطفاً شرح مشکل، خطا یا کد فایل را وارد نمایید.');
      return;
    }

    setDiagnosing(true);
    try {
      const providerKeyMap: Record<AiProviderId, string> = {
        gemini: aiForm.geminiApiKey,
        deepseek: aiForm.deepseekApiKey,
        openai: aiForm.openaiApiKey,
        claude: aiForm.claudeApiKey,
        custom: aiForm.customAiToken
      };
      const providerModelMap: Record<AiProviderId, string | undefined> = {
        gemini: undefined,
        deepseek: aiForm.deepseekModel,
        openai: aiForm.openaiModel,
        claude: aiForm.claudeModel,
        custom: aiForm.customAiModel
      };
      const providerUrlMap: Record<AiProviderId, string | undefined> = {
        gemini: undefined,
        deepseek: aiForm.deepseekApiUrl,
        openai: undefined,
        claude: undefined,
        custom: aiForm.customAiEndpoint
      };

      const { data } = await axios.post('/api/dev/diagnose', {
        provider: diagnoseProvider,
        model: providerModelMap[diagnoseProvider],
        apiKey: providerKeyMap[diagnoseProvider] || undefined,
        apiUrl: providerUrlMap[diagnoseProvider] || undefined,
        mode: diagnoseMode,
        prompt: devPrompt,
        errorText: errorInput,
        filePath: selectedFile || undefined,
        fileContent: fileContent || undefined
      });

      if (data?.success) {
        setAiOutput({
          text: data.text,
          reasoning: data.reasoning,
          provider: data.provider,
          model: data.model,
          latencyMs: data.latencyMs,
          suggestedCode: data.suggestedCode
        });
        toast.success(`تحلیل توسط ${data.provider} (${data.model}) آماده شد.`);
      } else {
        toast.error(data?.error || 'دریافت پاسخ از هوش مصنوعی ناموفق بود.');
      }
    } catch (err: any) {
      toast.error(err.response?.data?.error || err.message || 'خطا در ارتباط با سرویس هوش مصنوعی');
    } finally {
      setDiagnosing(false);
    }
  };

  const filteredFiles = useMemo(() => {
    const q = fileFilter.trim().toLowerCase();
    if (!q) return files;
    return files.filter(f => f.toLowerCase().includes(q));
  }, [files, fileFilter]);

  const toggleSecret = (key: string) => {
    setShowSecrets(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const clearAllErrors = async () => {
    clearCapturedClientErrors();
    try {
      await axios.post('/api/dev/clear-errors');
      setServerErrors([]);
    } catch {}
    toast.success('فهرست خطاهای ثبت‌شده پاک شد.');
  };

  const isDirty = selectedFile && fileContent !== originalFileContent;

  return (
    <div className="space-y-6 pb-8" dir="rtl">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
            <Terminal size={22} />
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-black text-slate-900">
              کنسول هوش مصنوعی و عیب‌یابی توسعه‌دهنده (Development)
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              اختصاصی کاربر ۱ — تعریف کلید API انواع هوش مصنوعی، بررسی خطاهای برنامه‌نویسی و اعمال تغییرات مستقیم کد
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('troubleshoot')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer border ${
              activeTab === 'troubleshoot'
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <Wrench size={14} />
            <span>عیب‌یابی و تغییر کد با AI</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('apikeys')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer border ${
              activeTab === 'apikeys'
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <KeyRound size={14} />
            <span>تعریف کلیدهای API هوش مصنوعی</span>
          </button>

          <button
            type="button"
            onClick={handleRunTypecheck}
            disabled={typecheckBusy}
            className="px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
          >
            {typecheckBusy ? <RefreshCw size={14} className="animate-spin" /> : <Play size={14} />}
            <span>تست کامپایلر (tsc)</span>
          </button>
        </div>
      </div>

      {activeTab === 'apikeys' ? (
        <form onSubmit={handleSaveApiKeys} className="space-y-5">
          {/* Default Provider Banner */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center">
                <Cpu size={20} />
              </div>
              <div>
                <h2 className="text-sm font-black text-slate-900">سرویس‌دهنده پیش‌فرض سامانه</h2>
                <p className="text-xs text-slate-500">این سرویس‌دهنده به صورت پیش‌فرض برای عیب‌یابی و ابزارهای هوشمند سیستم استفاده می‌شود</p>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <select
                value={aiForm.aiProvider}
                onChange={e => setAiForm({ ...aiForm, aiProvider: e.target.value as AiProviderId })}
                className="border border-slate-200 bg-slate-50 rounded-xl px-3.5 py-2 text-xs font-bold text-slate-800 outline-none focus:border-indigo-500"
              >
                <option value="gemini">Google Gemini</option>
                <option value="deepseek">DeepSeek AI (V3 / R1)</option>
                <option value="openai">OpenAI (ChatGPT)</option>
                <option value="claude">Anthropic Claude</option>
                <option value="custom">Custom / OpenAI-Compatible Endpoint</option>
              </select>

              <button
                type="submit"
                disabled={savingKeys}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {savingKeys ? <RefreshCw size={14} className="animate-spin" /> : <Save size={14} />}
                <span>ذخیره همه کلیدها</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* 1. Google Gemini */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3.5">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-sm font-black text-slate-900">Google Gemini</h3>
                  <p className="text-[11px] text-slate-500">مناسب تحلیل سریع خطا، کدنویسی React/TS و پیشنهاد رفع باگ</p>
                </div>
                <button
                  type="button"
                  disabled={testingProvider === 'gemini'}
                  onClick={() => handleTestProvider('gemini')}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer"
                >
                  {testingProvider === 'gemini' ? 'در حال تست...' : 'تست اتصال'}
                </button>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Gemini API Key</label>
                <div className="relative">
                  <input
                    type={showSecrets.gemini ? 'text' : 'password'}
                    dir="ltr"
                    placeholder="AIzaSy..."
                    value={aiForm.geminiApiKey}
                    onChange={e => setAiForm({ ...aiForm, geminiApiKey: e.target.value })}
                    className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 pr-3 pl-9 font-mono text-xs text-left outline-none focus:border-indigo-500"
                  />
                  <button
                    type="button"
                    onClick={() => toggleSecret('gemini')}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showSecrets.gemini ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>
            </div>

            {/* 2. DeepSeek AI */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3.5">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-sm font-black text-slate-900">DeepSeek AI (V3 & R1 Reasoner)</h3>
                  <p className="text-[11px] text-slate-500">قدرتمند در استدلال کد، بازنویسی و رفع خطاهای پیچیده</p>
                </div>
                <button
                  type="button"
                  disabled={testingProvider === 'deepseek'}
                  onClick={() => handleTestProvider('deepseek')}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer"
                >
                  {testingProvider === 'deepseek' ? 'در حال تست...' : 'تست اتصال'}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">DeepSeek API Key</label>
                  <div className="relative">
                    <input
                      type={showSecrets.deepseek ? 'text' : 'password'}
                      dir="ltr"
                      placeholder="sk-..."
                      value={aiForm.deepseekApiKey}
                      onChange={e => setAiForm({ ...aiForm, deepseekApiKey: e.target.value })}
                      className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 pr-3 pl-9 font-mono text-xs text-left outline-none focus:border-indigo-500"
                    />
                    <button
                      type="button"
                      onClick={() => toggleSecret('deepseek')}
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {showSecrets.deepseek ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">مدل DeepSeek</label>
                  <select
                    value={aiForm.deepseekModel}
                    onChange={e => setAiForm({ ...aiForm, deepseekModel: e.target.value })}
                    className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 font-mono text-xs outline-none focus:border-indigo-500"
                  >
                    <option value="deepseek-chat">deepseek-chat (V3)</option>
                    <option value="deepseek-reasoner">deepseek-reasoner (R1)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Base URL (اختیاری)</label>
                <input
                  type="url"
                  dir="ltr"
                  placeholder="https://api.deepseek.com"
                  value={aiForm.deepseekApiUrl}
                  onChange={e => setAiForm({ ...aiForm, deepseekApiUrl: e.target.value })}
                  className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 font-mono text-xs text-left outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            {/* 3. OpenAI */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3.5">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-sm font-black text-slate-900">OpenAI (ChatGPT / GPT-4o)</h3>
                  <p className="text-[11px] text-slate-500">تحلیل کدهای React/Node و اصلاح تایپ‌های TypeScript</p>
                </div>
                <button
                  type="button"
                  disabled={testingProvider === 'openai'}
                  onClick={() => handleTestProvider('openai')}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer"
                >
                  {testingProvider === 'openai' ? 'در حال تست...' : 'تست اتصال'}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">OpenAI API Key</label>
                  <div className="relative">
                    <input
                      type={showSecrets.openai ? 'text' : 'password'}
                      dir="ltr"
                      placeholder="sk-proj-..."
                      value={aiForm.openaiApiKey}
                      onChange={e => setAiForm({ ...aiForm, openaiApiKey: e.target.value })}
                      className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 pr-3 pl-9 font-mono text-xs text-left outline-none focus:border-indigo-500"
                    />
                    <button
                      type="button"
                      onClick={() => toggleSecret('openai')}
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {showSecrets.openai ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">مدل OpenAI</label>
                  <select
                    value={aiForm.openaiModel}
                    onChange={e => setAiForm({ ...aiForm, openaiModel: e.target.value })}
                    className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 font-mono text-xs outline-none focus:border-indigo-500"
                  >
                    <option value="gpt-4o">gpt-4o</option>
                    <option value="gpt-4o-mini">gpt-4o-mini</option>
                    <option value="o3-mini">o3-mini</option>
                  </select>
                </div>
              </div>
            </div>

            {/* 4. Anthropic Claude */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3.5">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-sm font-black text-slate-900">Anthropic Claude</h3>
                  <p className="text-[11px] text-slate-500">تخصصی برای بازبینی کد، رفع خطاهای منطقی و ریفکتورینگ</p>
                </div>
                <button
                  type="button"
                  disabled={testingProvider === 'claude'}
                  onClick={() => handleTestProvider('claude')}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer"
                >
                  {testingProvider === 'claude' ? 'در حال تست...' : 'تست اتصال'}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Claude API Key</label>
                  <div className="relative">
                    <input
                      type={showSecrets.claude ? 'text' : 'password'}
                      dir="ltr"
                      placeholder="sk-ant-..."
                      value={aiForm.claudeApiKey}
                      onChange={e => setAiForm({ ...aiForm, claudeApiKey: e.target.value })}
                      className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 pr-3 pl-9 font-mono text-xs text-left outline-none focus:border-indigo-500"
                    />
                    <button
                      type="button"
                      onClick={() => toggleSecret('claude')}
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {showSecrets.claude ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">مدل Claude</label>
                  <select
                    value={aiForm.claudeModel}
                    onChange={e => setAiForm({ ...aiForm, claudeModel: e.target.value })}
                    className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 font-mono text-xs outline-none focus:border-indigo-500"
                  >
                    <option value="claude-3-5-sonnet-20241022">claude-3-5-sonnet-20241022</option>
                    <option value="claude-3-7-sonnet-20250219">claude-3-7-sonnet-20250219</option>
                    <option value="claude-3-5-haiku-20241022">claude-3-5-haiku-20241022</option>
                  </select>
                </div>
              </div>
            </div>

            {/* 5. Custom / OpenRouter / Local AI */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3.5 lg:col-span-2">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-sm font-black text-slate-900">سرویس اختصاصی یا سازگار با OpenAI (OpenRouter / Groq / Ollama / Proxy)</h3>
                  <p className="text-[11px] text-slate-500">امکان اتصال به هر نوع هوش مصنوعی دلخواه با آدرس Endpoint و کلید Bearer</p>
                </div>
                <button
                  type="button"
                  disabled={testingProvider === 'custom'}
                  onClick={() => handleTestProvider('custom')}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer"
                >
                  {testingProvider === 'custom' ? 'در حال تست...' : 'تست اتصال'}
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Endpoint URL</label>
                  <input
                    type="url"
                    dir="ltr"
                    placeholder="https://openrouter.ai/api/v1/chat/completions"
                    value={aiForm.customAiEndpoint}
                    onChange={e => setAiForm({ ...aiForm, customAiEndpoint: e.target.value })}
                    className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 font-mono text-xs text-left outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Bearer Token / API Key</label>
                  <div className="relative">
                    <input
                      type={showSecrets.custom ? 'text' : 'password'}
                      dir="ltr"
                      placeholder="sk-or-..."
                      value={aiForm.customAiToken}
                      onChange={e => setAiForm({ ...aiForm, customAiToken: e.target.value })}
                      className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 pr-3 pl-9 font-mono text-xs text-left outline-none focus:border-indigo-500"
                    />
                    <button
                      type="button"
                      onClick={() => toggleSecret('custom')}
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {showSecrets.custom ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">نام مدل (Model ID)</label>
                  <input
                    type="text"
                    dir="ltr"
                    placeholder="qwen/qwen-2.5-coder-32b-instruct"
                    value={aiForm.customAiModel}
                    onChange={e => setAiForm({ ...aiForm, customAiModel: e.target.value })}
                    className="w-full border border-slate-200 bg-slate-50 rounded-xl p-2.5 font-mono text-xs text-left outline-none focus:border-indigo-500"
                  />
                </div>
              </div>
            </div>
          </div>
        </form>
      ) : (
        <div className="space-y-5">
          {/* Typecheck Output Banner if executed */}
          {typecheckResult && (
            <div
              className={`border rounded-2xl p-4 text-xs ${
                typecheckResult.passed
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-rose-50 border-rose-200 text-rose-900'
              }`}
            >
              <div className="flex items-center justify-between mb-1.5">
                <span className="font-bold flex items-center gap-1.5">
                  {typecheckResult.passed ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
                  <span>نتیجه بررسی کامپایلر TypeScript</span>
                </span>
                <button
                  type="button"
                  onClick={() => setTypecheckResult(null)}
                  className="text-[11px] font-bold underline cursor-pointer"
                >
                  بستن
                </button>
              </div>
              <pre dir="ltr" className="font-mono text-[11px] whitespace-pre-wrap max-h-40 overflow-y-auto bg-white/70 p-2.5 rounded-xl border border-slate-200/70">
                {typecheckResult.output}
              </pre>
            </div>
          )}

          {/* Main Grid: File & Error Explorer (Left) + AI Debugger & Result (Right) */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            {/* Workspace File & Error Panel */}
            <div className="xl:col-span-5 space-y-4">
              {/* File Selector + Code Editor */}
              <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
                    <FileCode2 size={16} className="text-indigo-600" />
                    <span>فایل‌های کد پروژه</span>
                  </h2>
                  <div className="flex items-center gap-1.5">
                    {canRevert && (
                      <button
                        type="button"
                        onClick={handleRevertFile}
                        className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw size={12} />
                        <span>بازگردانی</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={!selectedFile || !isDirty || savingFile}
                      onClick={() => handleSaveFile()}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Save size={12} />
                      <span>ذخیره فایل</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="relative">
                    <input
                      type="text"
                      placeholder="جستجوی نام فایل..."
                      value={fileFilter}
                      onChange={e => setFileFilter(e.target.value)}
                      className="w-full border border-slate-200 bg-slate-50 rounded-xl pr-8 pl-3 py-2 text-xs outline-none focus:border-indigo-500"
                    />
                    <Search size={14} className="absolute right-2.5 top-2.5 text-slate-400" />
                  </div>

                  <select
                    dir="ltr"
                    value={selectedFile}
                    onChange={e => openFile(e.target.value)}
                    className="w-full border border-slate-200 bg-slate-50 rounded-xl px-2.5 py-2 font-mono text-xs text-slate-800 outline-none focus:border-indigo-500"
                  >
                    <option value="">-- انتخاب فایل برای بررسی یا ویرایش --</option>
                    {filteredFiles.map(f => (
                      <option key={f} value={f}>{f}</option>
                    ))}
                  </select>
                </div>

                <textarea
                  dir="ltr"
                  rows={14}
                  value={loadingFile ? '// در حال بارگذاری فایل...' : fileContent}
                  onChange={e => setFileContent(e.target.value)}
                  placeholder="یک فایل را از منوی بالا انتخاب کنید تا کد آن در اینجا بارگذاری شود..."
                  className="w-full border border-slate-200 bg-slate-950 text-slate-100 rounded-xl p-3 font-mono text-[11px] leading-relaxed outline-none focus:border-indigo-500 resize-y"
                />
              </div>

              {/* Captured Errors */}
              <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                    <AlertCircle size={15} className="text-rose-600" />
                    <span>خطاهای ثبت‌شده مرورگر و سرور ({clientErrors.length + serverErrors.length})</span>
                  </h3>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={loadServerErrors}
                      className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer"
                      title="بروزرسانی لاگ سرور"
                    >
                      <RefreshCw size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={clearAllErrors}
                      className="p-1.5 rounded-lg bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-600 cursor-pointer"
                      title="پاک کردن خطاها"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>

                {clientErrors.length === 0 && serverErrors.length === 0 ? (
                  <p className="text-xs text-slate-500 py-3 text-center bg-slate-50 rounded-xl border border-slate-100">
                    در حال حاضر خطای جدیدی ثبت نشده است.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-56 overflow-y-auto">
                    {serverErrors.map(err => (
                      <button
                        key={err.id}
                        type="button"
                        onClick={() => setErrorInput(`[Server: ${err.source}] ${err.message}\n${err.stack || ''}`)}
                        className="w-full text-right p-2.5 rounded-xl bg-rose-50/70 hover:bg-rose-100/70 border border-rose-200 transition-colors cursor-pointer"
                      >
                        <div className="flex items-center justify-between text-[10px] font-mono text-rose-700 mb-1">
                          <span>SERVER · {err.source}</span>
                          <span>{new Date(err.timestamp).toLocaleTimeString('fa-IR')}</span>
                        </div>
                        <p dir="ltr" className="text-[11px] font-mono text-slate-800 truncate">{err.message}</p>
                      </button>
                    ))}
                    {clientErrors.map(err => (
                      <button
                        key={err.id}
                        type="button"
                        onClick={() => setErrorInput(`[Client: ${err.source}] ${err.message}\n${err.stack || ''}`)}
                        className="w-full text-right p-2.5 rounded-xl bg-amber-50/70 hover:bg-amber-100/70 border border-amber-200 transition-colors cursor-pointer"
                      >
                        <div className="flex items-center justify-between text-[10px] font-mono text-amber-800 mb-1">
                          <span>CLIENT · {err.source}</span>
                          <span>{new Date(err.timestamp).toLocaleTimeString('fa-IR')}</span>
                        </div>
                        <p dir="ltr" className="text-[11px] font-mono text-slate-800 truncate">{err.message}</p>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* AI Diagnostics & Fix Panel */}
            <div className="xl:col-span-7 space-y-4">
              <form onSubmit={handleDiagnose} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                  <h2 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
                    <Sparkles size={16} className="text-indigo-600" />
                    <span>تحلیل، رفع باگ و اعمال تغییرات با هوش مصنوعی</span>
                  </h2>

                  <div className="flex items-center gap-2">
                    <select
                      value={diagnoseMode}
                      onChange={e => setDiagnoseMode(e.target.value as any)}
                      className="border border-slate-200 bg-slate-50 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-700 outline-none"
                    >
                      <option value="diagnose">رفع خطای برنامه‌نویسی</option>
                      <option value="modify">اعمال تغییر در کد</option>
                      <option value="explain">بررسی و تحلیل کد</option>
                    </select>

                    <select
                      value={diagnoseProvider}
                      onChange={e => setDiagnoseProvider(e.target.value as AiProviderId)}
                      className="border border-slate-200 bg-indigo-50 rounded-xl px-2.5 py-1.5 text-xs font-bold text-indigo-800 outline-none"
                    >
                      <option value="gemini">Google Gemini</option>
                      <option value="deepseek">DeepSeek AI</option>
                      <option value="openai">OpenAI (GPT)</option>
                      <option value="claude">Anthropic Claude</option>
                      <option value="custom">Custom Endpoint</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    توضیح خطا یا تغییر مورد نظر در برنامه:
                  </label>
                  <textarea
                    rows={3}
                    value={devPrompt}
                    onChange={e => setDevPrompt(e.target.value)}
                    placeholder="مثال: این خطای TypeScript را برطرف کن و کد اصلاح‌شده کامل را برگردان، یا قابلیت جدیدی به این کامپوننت اضافه کن..."
                    className="w-full border border-slate-200 bg-slate-50 rounded-xl p-3 text-xs outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    متن خطا / Stack Trace (اختیاری - می‌توانید از لیست خطاها انتخاب کنید):
                  </label>
                  <textarea
                    dir="ltr"
                    rows={3}
                    value={errorInput}
                    onChange={e => setErrorInput(e.target.value)}
                    placeholder="TypeError: Cannot read properties of undefined..."
                    className="w-full border border-slate-200 bg-slate-50 rounded-xl p-3 font-mono text-[11px] text-left outline-none focus:border-indigo-500"
                  />
                </div>

                <div className="flex items-center justify-between gap-3">
                  <span className="text-[11px] text-slate-500 flex items-center gap-1">
                    <ShieldCheck size={14} className="text-emerald-600" />
                    <span>{selectedFile ? `فایل انتخاب‌شده: ${selectedFile}` : 'بدون فایل انتخاب‌شده (تحلیل عمومی)'}</span>
                  </span>

                  <button
                    type="submit"
                    disabled={diagnosing}
                    className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-2 cursor-pointer"
                  >
                    {diagnosing ? <RefreshCw size={15} className="animate-spin" /> : <Sparkles size={15} />}
                    <span>{diagnosing ? 'در حال پردازش با هوش مصنوعی...' : 'ارسال به هوش مصنوعی'}</span>
                  </button>
                </div>
              </form>

              {/* AI Response Panel */}
              {aiOutput && (
                <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                      <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-800 font-mono border border-indigo-200">
                        {aiOutput.provider} · {aiOutput.model}
                      </span>
                      {typeof aiOutput.latencyMs === 'number' && (
                        <span className="text-slate-400 font-mono">{aiOutput.latencyMs}ms</span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(aiOutput.text);
                          toast.success('پاسخ در حافظه کپی شد.');
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Copy size={13} />
                        <span>کپی پاسخ</span>
                      </button>

                      {aiOutput.suggestedCode && selectedFile && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setFileContent(aiOutput.suggestedCode || '');
                              toast.success('کد پیشنهادی در ویرایشگر قرار گرفت. پس از بررسی می‌توانید ذخیره کنید.');
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-bold cursor-pointer"
                          >
                            درج در ویرایشگر
                          </button>

                          <button
                            type="button"
                            onClick={() => handleSaveFile(aiOutput.suggestedCode || '')}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <Save size={13} />
                            <span>اعمال مستقیم در فایل</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {aiOutput.reasoning && (
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs text-slate-700">
                      <div className="font-bold text-slate-600 mb-1">زنجیره استدلال مدل:</div>
                      <pre className="whitespace-pre-wrap font-sans text-[11px] leading-relaxed max-h-40 overflow-y-auto">
                        {aiOutput.reasoning}
                      </pre>
                    </div>
                  )}

                  <div className="bg-slate-50/60 border border-slate-200 rounded-xl p-4 text-xs text-slate-800 whitespace-pre-wrap leading-relaxed max-h-[480px] overflow-y-auto">
                    {aiOutput.text}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

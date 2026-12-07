import { Router, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import {
  authenticateUser,
  requireRole,
  type AuthenticatedRequest
} from '../server/rbac.ts';
import { generateAiCompletion } from '../server/aiService.ts';

const execFileAsync = promisify(execFile);
const router = Router();

const WORKSPACE_ROOT = path.resolve(process.cwd());
const ALLOWED_WRITE_PREFIXES = ['src/', 'server.ts', 'index.html'];
const FORBIDDEN_FILES = new Set([
  '.env',
  '.env.local',
  '.env.production',
  'users-store.json',
  'bot-settings.json',
  'bot-users.json',
  'backup.json'
]);

const SKIP_DIRS = new Set(['node_modules', 'dist', '.git', '.aistudio']);

export interface ServerErrorLog {
  id: string;
  timestamp: number;
  source: string;
  message: string;
  stack?: string;
}

const serverErrorBuffer: ServerErrorLog[] = [];
const MAX_BUFFER_SIZE = 50;

export function recordServerError(source: string, err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  const stack = err instanceof Error ? err.stack : undefined;
  serverErrorBuffer.unshift({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: Date.now(),
    source,
    message,
    stack
  });
  if (serverErrorBuffer.length > MAX_BUFFER_SIZE) {
    serverErrorBuffer.length = MAX_BUFFER_SIZE;
  }
}

// Undo history per relative file path (in-memory)
const fileSnapshots = new Map<string, string[]>();

function resolveSafeWorkspacePath(relPath: unknown): { absPath: string; normalizedRel: string } | null {
  if (typeof relPath !== 'string' || !relPath.trim()) return null;
  const cleaned = relPath.replace(/\\/g, '/').replace(/^\/+/, '').trim();
  if (!cleaned || cleaned.includes('\0')) return null;

  const baseName = path.posix.basename(cleaned);
  if (FORBIDDEN_FILES.has(baseName) || baseName.startsWith('.env')) {
    return null;
  }

  const absPath = path.resolve(WORKSPACE_ROOT, cleaned);
  if (absPath !== WORKSPACE_ROOT && !absPath.startsWith(WORKSPACE_ROOT + path.sep)) {
    return null;
  }

  const relFromRoot = path.relative(WORKSPACE_ROOT, absPath).replace(/\\/g, '/');
  if (relFromRoot.startsWith('..')) return null;

  return { absPath, normalizedRel: relFromRoot };
}

function collectSourceFiles(dirAbs: string, baseRel: string, out: string[], depth = 0) {
  if (depth > 5 || out.length > 400) return;
  let entries: fs.Dirent[] = [];
  try {
    entries = fs.readdirSync(dirAbs, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    if (SKIP_DIRS.has(entry.name) || entry.name.startsWith('.env')) continue;
    const childRel = baseRel ? `${baseRel}/${entry.name}` : entry.name;
    const childAbs = path.join(dirAbs, entry.name);

    if (entry.isDirectory()) {
      collectSourceFiles(childAbs, childRel, out, depth + 1);
    } else if (entry.isFile()) {
      if (/\.(tsx?|css|json|html)$/i.test(entry.name) && !FORBIDDEN_FILES.has(entry.name)) {
        out.push(childRel);
      }
    }
  }
}

function readCachedBotSettings(): Record<string, any> {
  try {
    const p = path.join(WORKSPACE_ROOT, 'bot-settings.json');
    if (fs.existsSync(p)) {
      return JSON.parse(fs.readFileSync(p, 'utf8'));
    }
  } catch {}
  return {};
}

function writeCachedBotSettings(nextSettings: Record<string, any>): void {
  const p = path.join(WORKSPACE_ROOT, 'bot-settings.json');
  fs.writeFileSync(p, JSON.stringify(nextSettings, null, 2), 'utf8');
}

function maskSecret(secret?: string): string {
  if (!secret || typeof secret !== 'string') return '';
  const clean = secret.trim();
  if (!clean) return '';
  if (clean.length <= 6) return '••••••';
  return `${clean.slice(0, 3)}••••••${clean.slice(-4)}`;
}

function isMaskedOrEmpty(val: unknown): boolean {
  if (typeof val !== 'string') return true;
  const trimmed = val.trim();
  return !trimmed || trimmed.includes('••••');
}

// Protect ALL developer routes strictly for User 1 (development / role === 'developer')
router.use(authenticateUser, requireRole('developer'));

// 1. List project source files
router.get('/files', (_req: AuthenticatedRequest, res: Response) => {
  try {
    const files: string[] = [];
    const srcDir = path.join(WORKSPACE_ROOT, 'src');
    if (fs.existsSync(srcDir)) {
      collectSourceFiles(srcDir, 'src', files);
    }
    for (const rootFile of ['server.ts', 'package.json', 'tsconfig.json', 'index.html']) {
      if (fs.existsSync(path.join(WORKSPACE_ROOT, rootFile))) {
        files.push(rootFile);
      }
    }
    files.sort((a, b) => a.localeCompare(b));
    return res.json({ success: true, files });
  } catch (err: any) {
    recordServerError('GET /api/dev/files', err);
    return res.status(500).json({ success: false, error: 'خطا در فهرست‌برداری فایل‌های پروژه' });
  }
});

// 2. Read a confined workspace file
router.get('/file', (req: AuthenticatedRequest, res: Response) => {
  const safe = resolveSafeWorkspacePath(req.query.path);
  if (!safe) {
    return res.status(400).json({ success: false, error: 'مسیر فایل نامعتبر یا غیرمجاز است.' });
  }

  try {
    if (!fs.existsSync(safe.absPath) || !fs.statSync(safe.absPath).isFile()) {
      return res.status(404).json({ success: false, error: 'فایل مورد نظر یافت نشد.' });
    }
    const content = fs.readFileSync(safe.absPath, 'utf8');
    const snapshotsCount = fileSnapshots.get(safe.normalizedRel)?.length || 0;
    return res.json({
      success: true,
      path: safe.normalizedRel,
      content,
      canRevert: snapshotsCount > 0
    });
  } catch (err: any) {
    recordServerError('GET /api/dev/file', err);
    return res.status(500).json({ success: false, error: 'خطا در خواندن فایل.' });
  }
});

// 3. Save modified code back to an allowed workspace source file (with snapshot backup)
router.post('/save-file', (req: AuthenticatedRequest, res: Response) => {
  const safe = resolveSafeWorkspacePath(req.body?.path);
  const content = req.body?.content;

  if (!safe) {
    return res.status(400).json({ success: false, error: 'مسیر فایل نامعتبر یا غیرمجاز است.' });
  }
  if (typeof content !== 'string') {
    return res.status(400).json({ success: false, error: 'محتوای کد باید متنی باشد.' });
  }

  const isAllowedTarget = ALLOWED_WRITE_PREFIXES.some(
    prefix => safe.normalizedRel === prefix || safe.normalizedRel.startsWith(prefix)
  );
  if (!isAllowedTarget) {
    return res.status(403).json({
      success: false,
      error: 'ویرایش فقط برای فایل‌های کد منبع (src/، server.ts، index.html) مجاز است.'
    });
  }

  try {
    if (fs.existsSync(safe.absPath)) {
      const previous = fs.readFileSync(safe.absPath, 'utf8');
      const stack = fileSnapshots.get(safe.normalizedRel) || [];
      stack.push(previous);
      if (stack.length > 10) stack.shift();
      fileSnapshots.set(safe.normalizedRel, stack);
    }

    fs.mkdirSync(path.dirname(safe.absPath), { recursive: true });
    fs.writeFileSync(safe.absPath, content, 'utf8');

    return res.json({
      success: true,
      path: safe.normalizedRel,
      canRevert: (fileSnapshots.get(safe.normalizedRel)?.length || 0) > 0,
      message: `تغییرات فایل ${safe.normalizedRel} با موفقیت ذخیره شد.`
    });
  } catch (err: any) {
    recordServerError('POST /api/dev/save-file', err);
    return res.status(500).json({ success: false, error: 'خطا در ذخیره‌سازی فایل.' });
  }
});

// 4. Revert last edit to a file
router.post('/revert-file', (req: AuthenticatedRequest, res: Response) => {
  const safe = resolveSafeWorkspacePath(req.body?.path);
  if (!safe) {
    return res.status(400).json({ success: false, error: 'مسیر فایل نامعتبر است.' });
  }

  const stack = fileSnapshots.get(safe.normalizedRel);
  if (!stack || stack.length === 0) {
    return res.status(404).json({ success: false, error: 'نسخه پشتیبان قبلی برای بازگردانی وجود ندارد.' });
  }

  try {
    const previous = stack.pop()!;
    fs.writeFileSync(safe.absPath, previous, 'utf8');
    return res.json({
      success: true,
      path: safe.normalizedRel,
      content: previous,
      canRevert: stack.length > 0,
      message: `فایل ${safe.normalizedRel} به نسخه قبلی بازگردانده شد.`
    });
  } catch (err: any) {
    recordServerError('POST /api/dev/revert-file', err);
    return res.status(500).json({ success: false, error: 'خطا در بازگردانی فایل.' });
  }
});

// 5. Run live TypeScript typecheck cleanly via execFile (no shell interpolation)
router.post('/typecheck', async (_req: AuthenticatedRequest, res: Response) => {
  try {
    await execFileAsync('npx', ['tsc', '--noEmit'], {
      cwd: WORKSPACE_ROOT,
      timeout: 45000,
      maxBuffer: 1024 * 1024 * 2
    });
    return res.json({
      success: true,
      passed: true,
      output: 'بررسی تایپ‌ها و ساختار کد با موفقیت انجام شد — هیچ خطای TypeScript یافت نشد.'
    });
  } catch (err: any) {
    const rawOutput = [err.stdout, err.stderr, err.message].filter(Boolean).join('\n').trim();
    return res.json({
      success: true,
      passed: false,
      output: rawOutput || 'خطاهای TypeScript شناسایی شد.'
    });
  }
});

// 6. Get & clear captured server runtime errors
router.get('/server-errors', (_req: AuthenticatedRequest, res: Response) => {
  return res.json({
    success: true,
    errors: serverErrorBuffer
  });
});

router.post('/clear-errors', (_req: AuthenticatedRequest, res: Response) => {
  serverErrorBuffer.length = 0;
  return res.json({ success: true });
});

// 7. AI Code Diagnosis, Bug Fixing & Feature Modification
router.post('/diagnose', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const {
      provider,
      model,
      apiKey,
      apiUrl,
      mode = 'diagnose',
      prompt,
      errorText,
      filePath,
      fileContent
    } = req.body || {};

    if (!prompt && !errorText && !fileContent) {
      return res.status(400).json({
        success: false,
        error: 'لطفاً شرح خطا، درخواست تغییر یا کد فایل را وارد کنید.'
      });
    }

    const cached = readCachedBotSettings();
    const effectiveProvider = (provider || cached.aiProvider || 'gemini').toLowerCase();
    const rawApiKey = isMaskedOrEmpty(apiKey) ? undefined : String(apiKey).trim();

    const effectiveSettings = {
      ...cached,
      aiProvider: effectiveProvider,
      ...(effectiveProvider === 'gemini' && rawApiKey ? { geminiApiKey: rawApiKey } : {}),
      ...(effectiveProvider === 'deepseek' && rawApiKey ? { deepseekApiKey: rawApiKey } : {}),
      ...(effectiveProvider === 'deepseek' && apiUrl ? { deepseekApiUrl: apiUrl } : {}),
      ...(effectiveProvider === 'deepseek' && model ? { deepseekModel: model } : {}),
      ...(effectiveProvider === 'openai' && rawApiKey ? { openaiApiKey: rawApiKey } : {}),
      ...(effectiveProvider === 'openai' && model ? { openaiModel: model } : {}),
      ...(effectiveProvider === 'claude' && rawApiKey ? { claudeApiKey: rawApiKey } : {}),
      ...(effectiveProvider === 'claude' && model ? { claudeModel: model } : {}),
      ...(effectiveProvider === 'custom' && rawApiKey ? { customAiToken: rawApiKey } : {}),
      ...(effectiveProvider === 'custom' && apiUrl ? { customAiEndpoint: apiUrl } : {}),
      ...(effectiveProvider === 'custom' && model ? { customAiModel: model } : {})
    };

    const systemPrompt = `شما یک مهندس ارشد نرم‌افزار Full-Stack (متخصص TypeScript، React، Vite، Tailwind CSS، Express، Dexie.js و امنیت وب) هستید که به کاربر توسعه‌دهنده (development) کمک می‌کنید خطاهای برنامه‌نویسی را ریشه‌یابی و برطرف کند یا تغییرات مورد نیاز کد را پیاده‌سازی نماید.

قوانین پاسخ‌دهی:
۱. توضیحات تحلیلی، علت خطا و مراحل را به زبان فارسی روان، دقیق و فنی بنویسید.
۲. در صورت ارائه کد اصلاح‌شده یا تغییر یافته برای فایل، **کد کامل و آماده اجرا**ی همان فایل یا بخش را در یک بلوک کد مشخص (\`\`\`tsx یا \`\`\`ts) ارائه دهید و هیچ‌گاه بخش‌هایی از کد را با "// ... باقی کد" خلاصه نکنید اگر قرار است مستقیماً جایگزین شود.
۳. همیشه نکات امنیتی (عدم افشای کلیدها، اعتبارسنجی ورودی و تایپ ایمن TypeScript) را رعایت کنید.`;

    const sections: string[] = [];
    sections.push(`حالت عملیات: ${mode === 'modify' ? 'اعمال تغییرات و بهبود کد' : mode === 'explain' ? 'تحلیل و بررسی ساختار کد' : 'عیب‌یابی و رفع خطای برنامه‌نویسی'}`);

    if (filePath) {
      sections.push(`مسیر فایل: ${filePath}`);
    }
    if (prompt && String(prompt).trim()) {
      sections.push(`درخواست / توضیح توسعه‌دهنده:\n${String(prompt).trim()}`);
    }
    if (errorText && String(errorText).trim()) {
      sections.push(`متن خطا / Stack Trace / خروجی کامپایلر:\n\`\`\`\n${String(errorText).trim().slice(0, 8000)}\n\`\`\``);
    }
    if (fileContent && String(fileContent).trim()) {
      sections.push(`محتوای فعلی فایل:\n\`\`\`ts\n${String(fileContent).slice(0, 24000)}\n\`\`\``);
    }

    const aiResult = await generateAiCompletion({
      prompt: sections.join('\n\n'),
      systemPrompt,
      provider: effectiveProvider as any,
      model,
      apiKey: rawApiKey,
      apiUrl,
      temperature: 0.2,
      settings: effectiveSettings
    });

    // Extract the largest/last fenced code block if available so the developer can preview or apply it directly
    let suggestedCode: string | null = null;
    const codeMatches = [...aiResult.text.matchAll(/```(?:tsx?|jsx?|css|json|html)?\n([\s\S]*?)```/g)];
    if (codeMatches.length > 0) {
      // Prefer the longest code block (likely full file replacement)
      suggestedCode = codeMatches.reduce((best, cur) =>
        cur[1].length > best.length ? cur[1] : best,
        ''
      ).trim();
    }

    return res.json({
      success: true,
      text: aiResult.text,
      reasoning: aiResult.reasoning,
      provider: aiResult.provider,
      model: aiResult.model,
      latencyMs: aiResult.latencyMs,
      suggestedCode
    });
  } catch (err: any) {
    recordServerError('POST /api/dev/diagnose', err);
    const errMsg = err?.response?.data?.error?.message || err?.response?.data?.error || err?.message;
    return res.status(200).json({
      success: false,
      error: errMsg || 'خطا در ارتباط با سرویس هوش مصنوعی انتخاب‌شده.'
    });
  }
});

// 8. Server-Side AI Keys Status (Never exposes plaintext keys to browser)
router.get('/ai-keys/status', (_req: AuthenticatedRequest, res: Response) => {
  const cached = readCachedBotSettings();
  const gemini = process.env.GEMINI_API_KEY || cached.geminiApiKey || '';
  const deepseek = process.env.DEEPSEEK_API_KEY || cached.deepseekApiKey || '';
  const openai = process.env.OPENAI_API_KEY || cached.openaiApiKey || '';
  const claude = process.env.ANTHROPIC_API_KEY || cached.claudeApiKey || '';
  const custom = cached.customAiToken || '';

  return res.json({
    success: true,
    aiProvider: cached.aiProvider || 'gemini',
    models: {
      deepseekModel: cached.deepseekModel || 'deepseek-chat',
      deepseekApiUrl: cached.deepseekApiUrl || 'https://api.deepseek.com',
      openaiModel: cached.openaiModel || 'gpt-4o',
      claudeModel: cached.claudeModel || 'claude-3-5-sonnet-20241022',
      customAiEndpoint: cached.customAiEndpoint || '',
      customAiModel: cached.customAiModel || 'gpt-4o-mini'
    },
    keys: {
      gemini: { configured: Boolean(gemini), masked: maskSecret(gemini), source: process.env.GEMINI_API_KEY ? 'env' : 'server' },
      deepseek: { configured: Boolean(deepseek), masked: maskSecret(deepseek), source: process.env.DEEPSEEK_API_KEY ? 'env' : 'server' },
      openai: { configured: Boolean(openai), masked: maskSecret(openai), source: process.env.OPENAI_API_KEY ? 'env' : 'server' },
      claude: { configured: Boolean(claude), masked: maskSecret(claude), source: process.env.ANTHROPIC_API_KEY ? 'env' : 'server' },
      custom: { configured: Boolean(custom), masked: maskSecret(custom), source: 'server' }
    }
  });
});

// 9. Store/Update AI Keys Strictly on Server (Developer-only)
router.post('/ai-keys', (req: AuthenticatedRequest, res: Response) => {
  try {
    const body = req.body || {};
    const cached = readCachedBotSettings();
    const updated: Record<string, any> = { ...cached };

    if (typeof body.aiProvider === 'string' && body.aiProvider.trim()) {
      updated.aiProvider = body.aiProvider.trim().toLowerCase();
    }

    const secretFieldMap: Array<[string, string]> = [
      ['geminiApiKey', 'geminiApiKey'],
      ['deepseekApiKey', 'deepseekApiKey'],
      ['openaiApiKey', 'openaiApiKey'],
      ['claudeApiKey', 'claudeApiKey'],
      ['customAiToken', 'customAiToken']
    ];

    for (const [inputKey, storeKey] of secretFieldMap) {
      if (Object.prototype.hasOwnProperty.call(body, inputKey)) {
        const val = body[inputKey];
        if (val === null) {
          delete updated[storeKey];
        } else if (typeof val === 'string' && !isMaskedOrEmpty(val)) {
          updated[storeKey] = val.trim();
        }
      }
    }

    const configFields = ['deepseekModel', 'deepseekApiUrl', 'openaiModel', 'claudeModel', 'customAiEndpoint', 'customAiModel'];
    for (const f of configFields) {
      if (typeof body[f] === 'string') {
        updated[f] = body[f].trim();
      }
    }

    writeCachedBotSettings(updated);
    return res.json({
      success: true,
      message: 'کلیدهای API به‌صورت امن در سرور ذخیره شدند.'
    });
  } catch (err: any) {
    recordServerError('POST /api/dev/ai-keys', err);
    return res.status(500).json({ success: false, error: 'خطا در ذخیره‌سازی امن کلیدهای هوش مصنوعی.' });
  }
});

export default router;

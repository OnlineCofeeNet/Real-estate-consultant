import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { AlertCircle, Check, LockKeyhole, ShieldCheck } from 'lucide-react';

export type OtpPhase = 'idle' | 'tracing' | 'merging' | 'sealed' | 'error';

export interface OtpVerificationHandle {
  triggerVerify: (overrideCode?: string) => Promise<void>;
  resetPhase: () => void;
}

interface OtpVerificationInputProps {
  length?: 4 | 5 | 6;
  value: string;
  onChange: (code: string) => void;
  /** Called during verification; return false or throw an Error if the OTP code is invalid. */
  onVerify: (code: string) => Promise<boolean | void>;
  /** Called right after the #22c55e seal tick & glow animation finishes. */
  onSealed?: () => void;
  disabled?: boolean;
  autoFocus?: boolean;
  error?: string;
  label?: string;
}

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

function normalizeNumericDigits(raw: string): string {
  return raw
    .split('')
    .map((ch) => {
      const pIdx = PERSIAN_DIGITS.indexOf(ch);
      if (pIdx !== -1) return String(pIdx);
      const aIdx = ARABIC_DIGITS.indexOf(ch);
      if (aIdx !== -1) return String(aIdx);
      return ch;
    })
    .join('')
    .replace(/\D/g, '');
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export const OtpVerificationInput = forwardRef<OtpVerificationHandle, OtpVerificationInputProps>(
  (
    {
      length = 5,
      value,
      onChange,
      onVerify,
      onSealed,
      disabled = false,
      autoFocus = true,
      error,
      label = 'کد تایید ۵ رقمی',
    },
    ref
  ) => {
    const [phase, setPhase] = useState<OtpPhase>('idle');
    const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
    const checkingRef = useRef(false);
    const mountedRef = useRef(true);
    const lastAutoCheckedRef = useRef<string>('');

    useEffect(() => {
      mountedRef.current = true;
      return () => {
        mountedRef.current = false;
      };
    }, []);

    const normalizedValue = normalizeNumericDigits(value).slice(0, length);
    const digits = Array.from({ length }, (_, idx) => normalizedValue[idx] ?? '');

    useEffect(() => {
      if (autoFocus && !disabled && phase === 'idle') {
        const timer = window.setTimeout(() => {
          inputRefs.current[0]?.focus();
        }, 60);
        return () => window.clearTimeout(timer);
      }
    }, [autoFocus, disabled, phase]);

    const runVerification = useCallback(
      async (candidateCode?: string) => {
        const code = normalizeNumericDigits(candidateCode ?? normalizedValue).slice(0, length);
        if (code.length < length || checkingRef.current || disabled || phase === 'sealed') {
          return;
        }

        checkingRef.current = true;
        const reducedMotion =
          typeof window !== 'undefined' &&
          window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

        try {
          // Phase 1: traceBorders (one lap per box sequentially) + server check in parallel
          setPhase('tracing');
          const traceDurationMs = reducedMotion ? 100 : (length - 1) * 110 + 440;

          const [verifyResult] = await Promise.all([
            onVerify(code),
            wait(traceDurationMs),
          ]);

          if (!mountedRef.current) return;

          if (verifyResult === false) {
            throw new Error('کد تایید نامعتبر است');
          }

          // Phase 2: mergeInto (all boxes glide and coalesce into center)
          setPhase('merging');
          await wait(reducedMotion ? 80 : 340);
          if (!mountedRef.current) return;

          // Phase 3: seal("#22c55e") (tick stroke + radial glow)
          setPhase('sealed');
          await wait(reducedMotion ? 320 : 920);
          if (!mountedRef.current) return;

          onSealed?.();
        } catch {
          if (!mountedRef.current) return;
          setPhase('error');
          await wait(440);
          if (!mountedRef.current) return;
          setPhase('idle');
          const focusIndex = Math.max(0, Math.min(length - 1, code.length - 1));
          window.setTimeout(() => {
            inputRefs.current[focusIndex]?.focus();
            inputRefs.current[focusIndex]?.select();
          }, 20);
        } finally {
          checkingRef.current = false;
        }
      },
      [disabled, length, normalizedValue, onSealed, onVerify, phase]
    );

    useImperativeHandle(
      ref,
      () => ({
        triggerVerify: (overrideCode?: string) => runVerification(overrideCode),
        resetPhase: () => {
          checkingRef.current = false;
          lastAutoCheckedRef.current = '';
          setPhase('idle');
        },
      }),
      [runVerification]
    );

    const updateDigitsAndFocus = (nextDigits: string[], nextFocusIndex: number | null) => {
      const joined = nextDigits.join('').slice(0, length);
      if (joined.length < length) {
        lastAutoCheckedRef.current = '';
      }
      onChange(joined);

      if (nextFocusIndex !== null && nextFocusIndex >= 0 && nextFocusIndex < length) {
        window.requestAnimationFrame(() => {
          inputRefs.current[nextFocusIndex]?.focus();
        });
      }

      if (
        joined.length === length &&
        lastAutoCheckedRef.current !== joined &&
        !disabled
      ) {
        lastAutoCheckedRef.current = joined;
        void runVerification(joined);
      }
    };

    const handleInputChange = (idx: number, rawInput: string) => {
      if (disabled || phase === 'tracing' || phase === 'merging' || phase === 'sealed') return;

      const cleaned = normalizeNumericDigits(rawInput);
      if (!cleaned) {
        const nextDigits = [...digits];
        nextDigits[idx] = '';
        updateDigitsAndFocus(nextDigits, null);
        return;
      }

      // Support multi-digit autofill / iOS SMS keyboard insertion cleanly
      if (cleaned.length > 1) {
        const nextDigits = [...digits];
        let cursor = idx;
        for (const ch of cleaned) {
          if (cursor >= length) break;
          nextDigits[cursor] = ch;
          cursor += 1;
        }
        updateDigitsAndFocus(nextDigits, Math.min(length - 1, cursor));
        return;
      }

      const nextDigits = [...digits];
      nextDigits[idx] = cleaned;
      updateDigitsAndFocus(nextDigits, idx + 1 < length ? idx + 1 : null);
    };

    const handleKeyDown = (idx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
      if (disabled || phase === 'tracing' || phase === 'merging' || phase === 'sealed') return;

      if (e.key === 'Backspace') {
        e.preventDefault();
        const nextDigits = [...digits];
        if (nextDigits[idx]) {
          nextDigits[idx] = '';
          updateDigitsAndFocus(nextDigits, idx);
        } else if (idx > 0) {
          nextDigits[idx - 1] = '';
          updateDigitsAndFocus(nextDigits, idx - 1);
        }
        return;
      }

      if (e.key === 'Delete') {
        e.preventDefault();
        const nextDigits = [...digits];
        nextDigits[idx] = '';
        updateDigitsAndFocus(nextDigits, idx);
        return;
      }

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (idx > 0) inputRefs.current[idx - 1]?.focus();
        return;
      }

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (idx < length - 1) inputRefs.current[idx + 1]?.focus();
        return;
      }

      if (e.key === 'Enter' && normalizedValue.length === length) {
        e.preventDefault();
        void runVerification(normalizedValue);
      }
    };

    const handlePaste = (idx: number, e: React.ClipboardEvent<HTMLInputElement>) => {
      if (disabled || phase === 'tracing' || phase === 'merging' || phase === 'sealed') return;
      e.preventDefault();
      const pasted = normalizeNumericDigits(e.clipboardData.getData('text'));
      if (!pasted) return;

      const startIdx = pasted.length >= length ? 0 : idx;
      const nextDigits = [...digits];
      let cursor = startIdx;
      for (const ch of pasted) {
        if (cursor >= length) break;
        nextDigits[cursor] = ch;
        cursor += 1;
      }
      updateDigitsAndFocus(nextDigits, Math.min(length - 1, cursor));
    };

    const isLocked = phase === 'tracing' || phase === 'merging' || phase === 'sealed' || disabled;
    const phaseClass =
      phase === 'tracing'
        ? 'otp-phase-tracing'
        : phase === 'merging'
        ? 'otp-phase-merging'
        : phase === 'sealed'
        ? 'otp-phase-sealed'
        : phase === 'error'
        ? 'otp-phase-error'
        : '';

    const hasError = phase === 'error' || Boolean(error);

    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
            <LockKeyhole size={14} className="text-emerald-600 shrink-0" />
            <span>{label}</span>
          </label>
          <span className="text-[11px] text-slate-500 font-medium tabular-nums">
            {normalizedValue.length} از {length} رقم
          </span>
        </div>

        {/* OTP Stage */}
        <div
          dir="ltr"
          className={`otp-stage relative flex items-center justify-center py-3 px-2 rounded-2xl border transition-colors overflow-visible ${
            phase === 'sealed'
              ? 'bg-emerald-50/70 border-emerald-300'
              : hasError
              ? 'bg-red-50/50 border-red-200'
              : 'bg-slate-50/80 border-slate-200'
          } ${phaseClass}`}
        >
          {/* Individual Digit Boxes */}
          <div className="flex items-center justify-center gap-2 sm:gap-3 relative z-10">
            {digits.map((digit, idx) => {
              const isFilled = Boolean(digit);
              return (
                <div
                  key={idx}
                  data-idx={idx}
                  data-len={length}
                  className="otp-box relative w-11.5 h-13.5 sm:w-13 sm:h-15 flex items-center justify-center"
                >
                  <input
                    ref={(el) => {
                      inputRefs.current[idx] = el;
                    }}
                    type="text"
                    inputMode="numeric"
                    autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                    aria-label={`رقم ${idx + 1} از ${length}`}
                    maxLength={length}
                    disabled={isLocked}
                    value={digit}
                    onChange={(e) => handleInputChange(idx, e.target.value)}
                    onKeyDown={(e) => handleKeyDown(idx, e)}
                    onPaste={(e) => handlePaste(idx, e)}
                    onFocus={(e) => e.currentTarget.select()}
                    placeholder="•"
                    className={`w-full h-full rounded-[14px] border-2 text-center font-mono tabular-nums text-xl sm:text-2xl font-black outline-none transition-all caret-emerald-600 placeholder:text-slate-300 ${
                      phase === 'tracing'
                        ? 'bg-white border-emerald-200 text-emerald-700'
                        : hasError
                        ? 'bg-white border-red-400 text-red-700 focus:ring-4 focus:ring-red-500/15'
                        : isFilled
                        ? 'bg-white border-emerald-500 text-slate-900 shadow-xs focus:ring-4 focus:ring-emerald-500/20'
                        : 'bg-white/90 border-slate-300 text-slate-900 focus:border-emerald-500 focus:bg-white focus:ring-4 focus:ring-emerald-500/15'
                    }`}
                  />

                  {/* Perimeter SVG Sweep (Phase 1: traceBorders) */}
                  <svg
                    viewBox="0 0 52 60"
                    fill="none"
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 w-full h-full"
                  >
                    <rect
                      x="1.5"
                      y="1.5"
                      width="49"
                      height="57"
                      rx="13"
                      ry="13"
                      pathLength={100}
                      stroke="#22c55e"
                      strokeWidth="2.75"
                      strokeLinecap="round"
                      className="otp-trace-rect"
                    />
                  </svg>
                </div>
              );
            })}
          </div>

          {/* Merged Unified Seal + Tick + Glow (Phase 3: seal("#22c55e")) */}
          {phase === 'sealed' && (
            <div className="absolute inset-0 flex items-center justify-center z-20 pointer-events-none">
              <div className="relative flex items-center justify-center">
                <div className="otp-seal-glow absolute -inset-5 rounded-full pointer-events-none" />
                <div className="otp-seal-badge relative flex items-center gap-2.5 px-5 py-2.5 rounded-full bg-white border-2 shadow-lg">
                  <span className="w-7 h-7 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0">
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      aria-hidden="true"
                      className="w-4 h-4"
                    >
                      <path
                        d="M5 13l4 4L19 7"
                        pathLength={100}
                        stroke="currentColor"
                        strokeWidth={3}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="otp-tick-path"
                      />
                    </svg>
                  </span>
                  <span className="text-xs sm:text-sm font-black text-emerald-700" dir="rtl">
                    کد تایید شد
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Accessible Status Row */}
        <div className="flex items-center justify-between text-[11px] font-semibold px-0.5 min-h-5">
          {phase === 'tracing' ? (
            <span className="text-emerald-700 flex items-center gap-1.5">
              <ShieldCheck size={14} className="animate-pulse shrink-0" />
              <span>در حال بررسی امنیتی کد تایید...</span>
            </span>
          ) : phase === 'merging' ? (
            <span className="text-emerald-700 flex items-center gap-1.5">
              <ShieldCheck size={14} className="shrink-0" />
              <span>تطبیق کامل — در حال ثبت تاییدیه...</span>
            </span>
          ) : phase === 'sealed' ? (
            <span className="text-emerald-700 flex items-center gap-1.5 font-bold">
              <Check size={14} className="shrink-0" />
              <span>احراز هویت OTP با موفقیت انجام شد</span>
            </span>
          ) : hasError ? (
            <span className="text-red-600 flex items-center gap-1.5">
              <AlertCircle size={14} className="shrink-0" />
              <span>{error || 'کد واردشده نامعتبر است؛ مجدداً بررسی نمایید.'}</span>
            </span>
          ) : (
            <span className="text-slate-500">
              با تکمیل ۵ رقم (یا جای‌گذاری کد)، بررسی خودکار آغاز می‌شود.
            </span>
          )}

          {normalizedValue.length > 0 && phase === 'idle' && !disabled && (
            <button
              type="button"
              onClick={() => {
                lastAutoCheckedRef.current = '';
                onChange('');
                inputRefs.current[0]?.focus();
              }}
              className="text-slate-500 hover:text-slate-800 underline underline-offset-2 cursor-pointer"
            >
              پاک کردن
            </button>
          )}
        </div>
      </div>
    );
  }
);

OtpVerificationInput.displayName = 'OtpVerificationInput';

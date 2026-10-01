import React, { useMemo, useState, useEffect } from 'react';
import moment from 'moment-jalaali';
import { X, RotateCcw, Sparkles } from 'lucide-react';

interface SeasonalEffectProps {
  seasonTheme?: 'auto' | 'spring' | 'summer' | 'autumn' | 'winter' | 'none';
  enabled?: boolean;
  durationSeconds?: number; // Requirement: exactly 10 seconds
  onTurnOff?: () => void;
}

export const SeasonalEffect: React.FC<SeasonalEffectProps> = ({ 
  seasonTheme = 'auto',
  enabled = true,
  durationSeconds = 10,
  onTurnOff
}) => {
  // Check localStorage for user manual off preference
  const [isManuallyTurnedOff, setIsManuallyTurnedOff] = useState<boolean>(() => {
    return localStorage.getItem('seasonal_effect_disabled') === 'true';
  });

  // 10-second active countdown state
  const [secondsRemaining, setSecondsRemaining] = useState<number>(durationSeconds);
  const [isEffectActive, setIsEffectActive] = useState<boolean>(true);
  const [isFadingOut, setIsFadingOut] = useState<boolean>(false);

  // Reset timer when season or duration changes
  useEffect(() => {
    if (!enabled || seasonTheme === 'none' || isManuallyTurnedOff) {
      setIsEffectActive(false);
      return;
    }

    setIsEffectActive(true);
    setIsFadingOut(false);
    setSecondsRemaining(durationSeconds);

    const timer = setInterval(() => {
      setSecondsRemaining((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          setIsFadingOut(true);
          setTimeout(() => {
            setIsEffectActive(false);
          }, 800);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [seasonTheme, enabled, isManuallyTurnedOff, durationSeconds]);

  // Determine effective season
  const effectiveSeason = useMemo(() => {
    if (seasonTheme === 'none') return 'none';
    if (seasonTheme && seasonTheme !== 'auto') return seasonTheme;

    // Detect Jalali month
    const jMonth = parseInt(moment().format('jMM'), 10);
    if (jMonth >= 1 && jMonth <= 3) return 'spring';
    if (jMonth >= 4 && jMonth <= 6) return 'summer';
    if (jMonth >= 7 && jMonth <= 9) return 'autumn';
    return 'winter';
  }, [seasonTheme]);

  const handleTurnOffImmediately = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsEffectActive(false);
    setIsManuallyTurnedOff(true);
    localStorage.setItem('seasonal_effect_disabled', 'true');
    if (onTurnOff) onTurnOff();
  };

  const handleReplayEffect = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsManuallyTurnedOff(false);
    localStorage.removeItem('seasonal_effect_disabled');
    setIsEffectActive(true);
    setIsFadingOut(false);
    setSecondsRemaining(durationSeconds);
  };

  if (!enabled || effectiveSeason === 'none' || !isEffectActive) {
    return null;
  }

  const seasonNameFa = 
    effectiveSeason === 'autumn' ? 'برگ‌ریزان پاییزی' :
    effectiveSeason === 'spring' ? 'شکوفه بهاری' :
    effectiveSeason === 'winter' ? 'دانه‌های برف زمستانی' : 'درخشش تابستانی';

  const seasonIcon = 
    effectiveSeason === 'autumn' ? '🍂' :
    effectiveSeason === 'spring' ? '🌸' :
    effectiveSeason === 'winter' ? '❄️' : '✨';

  return (
    <>
      {/* Floating 10-Second Countdown & Immediate Turn-Off Banner */}
      <div 
        className={`fixed bottom-4 left-4 z-50 flex items-center gap-2 bg-slate-900/90 hover:bg-slate-900 text-white px-3 py-1.5 rounded-full shadow-xl border border-slate-700/80 backdrop-blur-md text-[11px] font-bold transition-all duration-500 animate-in fade-in slide-in-from-bottom-3 ${
          isFadingOut ? 'opacity-0 scale-95' : 'opacity-100 scale-100'
        }`}
        dir="rtl"
      >
        <span className="text-amber-400 text-sm">{seasonIcon}</span>
        <span className="text-slate-200">افکت {seasonNameFa}:</span>
        <span className="bg-amber-500/20 text-amber-300 font-mono px-1.5 py-0.5 rounded-md text-[10px]">
          {secondsRemaining} ثانیه
        </span>
        <button
          type="button"
          onClick={handleTurnOffImmediately}
          className="mr-1 bg-rose-500/20 hover:bg-rose-500/40 text-rose-300 hover:text-white px-2 py-0.5 rounded-full text-[10px] flex items-center gap-1 transition-all cursor-pointer"
          title="خاموش کردن فوری این افکت"
        >
          <X size={11} />
          <span>خاموش کردن</span>
        </button>
      </div>

      {/* Floating Particles Area */}
      <div 
        className={`fixed inset-0 pointer-events-none overflow-hidden z-30 transition-opacity duration-700 ${
          isFadingOut ? 'opacity-0' : 'opacity-70'
        }`}
      >
        {effectiveSeason === 'autumn' && (
          <>
            {/* Falling Autumn Leaves - Exactly 10 seconds duration per cycle */}
            {[...Array(14)].map((_, i) => (
              <span
                key={i}
                className="absolute text-amber-500/85 animate-fall select-none"
                style={{
                  left: `${(i * 7) + (i % 3 * 2.5)}%`,
                  top: `-25px`,
                  animationDuration: `${5.5 + (i % 4) * 1.2}s`,
                  animationDelay: `${(i % 5) * 0.4}s`,
                  fontSize: `${14 + (i % 3) * 6}px`,
                  transform: `rotate(${(i * 45) % 360}deg)`
                }}
              >
                {i % 2 === 0 ? '🍂' : '🍁'}
              </span>
            ))}
          </>
        )}

        {effectiveSeason === 'spring' && (
          <>
            {/* Spring Flower Blossoms */}
            {[...Array(12)].map((_, i) => (
              <span
                key={i}
                className="absolute text-pink-400/85 animate-fall select-none"
                style={{
                  left: `${(i * 8.5) + (i % 2 * 3)}%`,
                  top: `-20px`,
                  animationDuration: `${6 + (i % 3) * 1.5}s`,
                  animationDelay: `${(i % 4) * 0.5}s`,
                  fontSize: `${13 + (i % 3) * 5}px`
                }}
              >
                🌸
              </span>
            ))}
          </>
        )}

        {effectiveSeason === 'winter' && (
          <>
            {/* Gentle Snowflakes */}
            {[...Array(16)].map((_, i) => (
              <span
                key={i}
                className="absolute text-sky-200/90 animate-fall select-none"
                style={{
                  left: `${(i * 6) + (i % 4 * 2)}%`,
                  top: `-20px`,
                  animationDuration: `${5 + (i % 5) * 1.2}s`,
                  animationDelay: `${(i % 4) * 0.4}s`,
                  fontSize: `${12 + (i % 4) * 4}px`
                }}
              >
                ❄️
              </span>
            ))}
          </>
        )}

        {effectiveSeason === 'summer' && (
          <>
            {/* Gentle Sun sparkles */}
            {[...Array(10)].map((_, i) => (
              <span
                key={i}
                className="absolute text-amber-300/60 animate-pulse select-none"
                style={{
                  left: `${(i * 10) + 5}%`,
                  top: `${15 + (i * 7)}%`,
                  animationDuration: `${2.5 + (i % 3)}s`,
                  fontSize: `${12 + (i % 2) * 4}px`
                }}
              >
                ✨
              </span>
            ))}
          </>
        )}

        {/* Global seasonal fall animation style */}
        <style>{`
          @keyframes seasonalFall {
            0% {
              transform: translateY(-20px) rotate(0deg) translateX(0px);
              opacity: 0;
            }
            15% {
              opacity: 0.9;
            }
            85% {
              opacity: 0.9;
            }
            100% {
              transform: translateY(105vh) rotate(360deg) translateX(35px);
              opacity: 0;
            }
          }
          .animate-fall {
            animation: seasonalFall linear infinite;
          }
        `}</style>
      </div>
    </>
  );
};

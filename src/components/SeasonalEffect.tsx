import React, { useMemo } from 'react';
import moment from 'moment-jalaali';

interface SeasonalEffectProps {
  seasonTheme?: 'auto' | 'spring' | 'summer' | 'autumn' | 'winter' | 'none';
}

export const SeasonalEffect: React.FC<SeasonalEffectProps> = ({ seasonTheme = 'auto' }) => {
  // Determine effective season
  const effectiveSeason = useMemo(() => {
    if (seasonTheme === 'none') return 'none';
    if (seasonTheme && seasonTheme !== 'auto') return seasonTheme;

    // Detect by Jalali month
    const jMonth = parseInt(moment().format('jMM'), 10);
    if (jMonth >= 1 && jMonth <= 3) return 'spring';
    if (jMonth >= 4 && jMonth <= 6) return 'summer';
    if (jMonth >= 7 && jMonth <= 9) return 'autumn';
    return 'winter';
  }, [seasonTheme]);

  if (effectiveSeason === 'none') return null;

  // Render gentle, non-blocking seasonal floating particles (pointer-events-none)
  return (
    <div className="fixed inset-0 pointer-events-none overflow-hidden z-30 opacity-70">
      {effectiveSeason === 'autumn' && (
        <>
          {/* Falling Autumn Leaves */}
          {[...Array(12)].map((_, i) => (
            <span
              key={i}
              className="absolute text-amber-500/80 animate-fall select-none"
              style={{
                left: `${(i * 8.5) + (i % 3 * 2)}%`,
                top: `-20px`,
                animationDuration: `${7 + (i % 5) * 2}s`,
                animationDelay: `${i * 0.7}s`,
                fontSize: `${14 + (i % 3) * 6}px`,
                transform: `rotate(${(i * 45) % 360}deg)`
              }}
            >
              🍂
            </span>
          ))}
        </>
      )}

      {effectiveSeason === 'spring' && (
        <>
          {/* Spring Flower Blossoms */}
          {[...Array(10)].map((_, i) => (
            <span
              key={i}
              className="absolute text-pink-400/80 animate-fall select-none"
              style={{
                left: `${(i * 10) + (i % 2 * 3)}%`,
                top: `-20px`,
                animationDuration: `${8 + (i % 4) * 2}s`,
                animationDelay: `${i * 0.8}s`,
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
          {[...Array(15)].map((_, i) => (
            <span
              key={i}
              className="absolute text-sky-200/90 animate-fall select-none"
              style={{
                left: `${(i * 6.5) + (i % 4 * 2)}%`,
                top: `-20px`,
                animationDuration: `${6 + (i % 6) * 1.5}s`,
                animationDelay: `${i * 0.5}s`,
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
          {[...Array(8)].map((_, i) => (
            <span
              key={i}
              className="absolute text-amber-300/60 animate-pulse select-none"
              style={{
                left: `${(i * 12) + 5}%`,
                top: `${15 + (i * 8)}%`,
                animationDuration: `${3 + (i % 3)}s`,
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
          20% {
            opacity: 0.85;
          }
          80% {
            opacity: 0.85;
          }
          100% {
            transform: translateY(105vh) rotate(360deg) translateX(40px);
            opacity: 0;
          }
        }
        .animate-fall {
          animation: seasonalFall linear infinite;
        }
      `}</style>
    </div>
  );
};

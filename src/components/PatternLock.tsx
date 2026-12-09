import React, { useState, useRef, useEffect, useCallback } from 'react';
import { RotateCcw, Check, AlertCircle, Lock } from 'lucide-react';

interface PatternLockProps {
  mode: 'setup' | 'verify';
  storedCode?: string;
  onVerifyPattern?: (patternCode: string) => Promise<void>;
  onSuccess?: () => void;
  onSave?: (patternCode: string) => void;
  onCancel?: () => void;
  title?: string;
  subtitle?: string;
}

// 9 dots in a 3x3 grid (0 to 8)
const DOT_COORDINATES = [
  { id: 0, x: 50, y: 50 },
  { id: 1, x: 150, y: 50 },
  { id: 2, x: 250, y: 50 },
  { id: 3, x: 50, y: 150 },
  { id: 4, x: 150, y: 150 },
  { id: 5, x: 250, y: 150 },
  { id: 6, x: 50, y: 250 },
  { id: 7, x: 150, y: 250 },
  { id: 8, x: 250, y: 250 },
];

export const PatternLock: React.FC<PatternLockProps> = ({
  mode,
  storedCode,
  onVerifyPattern,
  onSuccess,
  onSave,
  onCancel,
  title,
  subtitle
}) => {
  const [selectedDots, setSelectedDots] = useState<number[]>([]);
  const [isDrawing, setIsDrawing] = useState(false);
  const [currentCoord, setCurrentCoord] = useState<{ x: number; y: number } | null>(null);
  const [status, setStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [statusText, setStatusText] = useState<string>(
    mode === 'setup' ? 'حداقل ۴ نقطه را به هم متصل کنید' : 'الگوی ورود را رسم کنید'
  );
  const [firstAttemptCode, setFirstAttemptCode] = useState<string | null>(null);

  const svgRef = useRef<SVGSVGElement>(null);

  const getSvgCoordinates = useCallback((e: React.MouseEvent | React.TouchEvent | MouseEvent | TouchEvent) => {
    if (!svgRef.current) return null;
    const rect = svgRef.current.getBoundingClientRect();
    const clientX = 'touches' in e ? e.touches[0]?.clientX ?? 0 : e.clientX;
    const clientY = 'touches' in e ? e.touches[0]?.clientY ?? 0 : e.clientY;
    
    // Scale relative to 300x300 viewBox
    const x = ((clientX - rect.left) / rect.width) * 300;
    const y = ((clientY - rect.top) / rect.height) * 300;
    return { x, y };
  }, []);

  const findNearestDot = useCallback((x: number, y: number, threshold = 35) => {
    for (const dot of DOT_COORDINATES) {
      const dist = Math.hypot(dot.x - x, dot.y - y);
      if (dist <= threshold) return dot.id;
    }
    return null;
  }, []);

  const handleStart = (e: React.MouseEvent | React.TouchEvent) => {
    if (status !== 'idle') return;
    setIsDrawing(true);
    const coords = getSvgCoordinates(e);
    if (!coords) return;
    setCurrentCoord(coords);

    const dotId = findNearestDot(coords.x, coords.y);
    if (dotId !== null && !selectedDots.includes(dotId)) {
      setSelectedDots([dotId]);
    }
  };

  const handleMove = useCallback((e: MouseEvent | TouchEvent) => {
    if (!isDrawing) return;
    const coords = getSvgCoordinates(e);
    if (!coords) return;
    setCurrentCoord(coords);

    const dotId = findNearestDot(coords.x, coords.y);
    if (dotId !== null) {
      setSelectedDots((prev) => {
        if (!prev.includes(dotId)) {
          return [...prev, dotId];
        }
        return prev;
      });
    }
  }, [isDrawing, getSvgCoordinates, findNearestDot]);

  const handleEnd = useCallback(() => {
    if (!isDrawing) return;
    setIsDrawing(false);
    setCurrentCoord(null);

    if (selectedDots.length < 3) {
      setStatus('error');
      setStatusText('الگو بسیار کوتاه است (حداقل ۳ نقطه)');
      setTimeout(() => {
        setSelectedDots([]);
        setStatus('idle');
        setStatusText(mode === 'setup' ? 'الگو را رسم نمایید' : 'الگوی ورود را رسم کنید');
      }, 1000);
      return;
    }

    const patternString = selectedDots.join('-');

    if (mode === 'verify') {
      if (onVerifyPattern) {
        void (async () => {
          try {
            await onVerifyPattern(patternString);
            setStatus('success');
            setStatusText('الگو تایید شد!');
            setTimeout(() => {
              onSuccess?.();
            }, 400);
          } catch (err: any) {
            setStatus('error');
            setStatusText(err?.message || 'الگوی رسم شده نادرست است');
            setTimeout(() => {
              setSelectedDots([]);
              setStatus('idle');
              setStatusText('مجدداً تلاش نمایید');
            }, 1000);
          }
        })();
      } else if (storedCode && patternString === storedCode) {
        setStatus('success');
        setStatusText('الگو تایید شد!');
        setTimeout(() => {
          onSuccess?.();
        }, 500);
      } else {
        setStatus('error');
        setStatusText('الگوی رسم شده نادرست است');
        setTimeout(() => {
          setSelectedDots([]);
          setStatus('idle');
          setStatusText('مجدداً تلاش نمایید');
        }, 1000);
      }
    } else {
      // Setup Mode
      if (!firstAttemptCode) {
        setFirstAttemptCode(patternString);
        setSelectedDots([]);
        setStatusText('جهت تایید، همان الگو را مجدداً رسم کنید');
      } else {
        if (firstAttemptCode === patternString) {
          setStatus('success');
          setStatusText('الگوی جدید با موفقیت تایید شد');
          setTimeout(() => {
            onSave?.(patternString);
          }, 600);
        } else {
          setStatus('error');
          setStatusText('الگوها یکسان نبودند. لطفاً از ابتدا رسم کنید');
          setTimeout(() => {
            setFirstAttemptCode(null);
            setSelectedDots([]);
            setStatus('idle');
            setStatusText('حداقل ۴ نقطه را به هم متصل کنید');
          }, 1200);
        }
      }
    }
  }, [isDrawing, selectedDots, mode, storedCode, onVerifyPattern, firstAttemptCode, onSuccess, onSave]);

  useEffect(() => {
    const onWindowMove = (e: MouseEvent | TouchEvent) => handleMove(e);
    const onWindowUp = () => handleEnd();

    if (isDrawing) {
      window.addEventListener('mousemove', onWindowMove);
      window.addEventListener('touchmove', onWindowMove, { passive: false });
      window.addEventListener('mouseup', onWindowUp);
      window.addEventListener('touchend', onWindowUp);
    }

    return () => {
      window.removeEventListener('mousemove', onWindowMove);
      window.removeEventListener('touchmove', onWindowMove);
      window.removeEventListener('mouseup', onWindowUp);
      window.removeEventListener('touchend', onWindowUp);
    };
  }, [isDrawing, handleMove, handleEnd]);

  // Click on a dot directly for accessibility
  const handleDotClick = (id: number) => {
    if (status !== 'idle') return;
    if (!selectedDots.includes(id)) {
      setSelectedDots(prev => [...prev, id]);
    }
  };

  const handleReset = () => {
    setSelectedDots([]);
    setFirstAttemptCode(null);
    setStatus('idle');
    setStatusText(mode === 'setup' ? 'حداقل ۴ نقطه را به هم متصل کنید' : 'الگوی ورود را رسم کنید');
  };

  // Color selection according to status
  let lineColor = '#3b82f6'; // blue
  let dotActiveColor = '#2563eb';
  if (status === 'error') {
    lineColor = '#ef4444';
    dotActiveColor = '#dc2626';
  } else if (status === 'success') {
    lineColor = '#10b981';
    dotActiveColor = '#059669';
  }

  return (
    <div className="flex flex-col items-center justify-center p-4 select-none" dir="rtl">
      {title && <h3 className="text-base font-extrabold text-slate-800 mb-1">{title}</h3>}
      {subtitle && <p className="text-xs text-slate-500 mb-3">{subtitle}</p>}

      {/* Status indicator banner */}
      <div className={`px-4 py-1.5 rounded-full text-xs font-bold mb-4 flex items-center gap-1.5 transition-all ${
        status === 'error' ? 'bg-red-50 text-red-700 border border-red-200' :
        status === 'success' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' :
        'bg-slate-100 text-slate-700 border border-slate-200'
      }`}>
        {status === 'error' && <AlertCircle size={14} className="text-red-500" />}
        {status === 'success' && <Check size={14} className="text-emerald-500" />}
        {status === 'idle' && <Lock size={14} className="text-slate-400" />}
        <span>{statusText}</span>
      </div>

      {/* SVG Canvas for interactive pattern drawing */}
      <div className="relative w-64 h-64 sm:w-72 sm:h-72 bg-gradient-to-br from-slate-50 to-slate-100/80 rounded-3xl border-2 border-slate-200 shadow-inner p-2 touch-none">
        <svg
          ref={svgRef}
          viewBox="0 0 300 300"
          className="w-full h-full cursor-pointer"
          onMouseDown={handleStart}
          onTouchStart={handleStart}
        >
          {/* Lines connecting dots */}
          {selectedDots.map((dotId, index) => {
            if (index === 0) return null;
            const prevDot = DOT_COORDINATES[selectedDots[index - 1]];
            const currDot = DOT_COORDINATES[dotId];
            return (
              <line
                key={`line-${index}`}
                x1={prevDot.x}
                y1={prevDot.y}
                x2={currDot.x}
                y2={currDot.y}
                stroke={lineColor}
                strokeWidth={5}
                strokeLinecap="round"
                className="transition-colors duration-200"
              />
            );
          })}

          {/* Current line following finger/mouse */}
          {isDrawing && currentCoord && selectedDots.length > 0 && (
            <line
              x1={DOT_COORDINATES[selectedDots[selectedDots.length - 1]].x}
              y1={DOT_COORDINATES[selectedDots[selectedDots.length - 1]].y}
              x2={currentCoord.x}
              y2={currentCoord.y}
              stroke={lineColor}
              strokeWidth={4}
              strokeDasharray="4 4"
              strokeLinecap="round"
              opacity={0.7}
            />
          )}

          {/* 9 Grid Dots */}
          {DOT_COORDINATES.map((dot) => {
            const isSelected = selectedDots.includes(dot.id);
            return (
              <g 
                key={`dot-${dot.id}`} 
                onClick={() => handleDotClick(dot.id)}
                className="cursor-pointer"
              >
                {/* Outer touch target */}
                <circle
                  cx={dot.x}
                  cy={dot.y}
                  r={26}
                  fill={isSelected ? `${dotActiveColor}20` : 'transparent'}
                  className="transition-all duration-150"
                />
                
                {/* Outer ring */}
                <circle
                  cx={dot.x}
                  cy={dot.y}
                  r={isSelected ? 16 : 10}
                  fill="white"
                  stroke={isSelected ? dotActiveColor : '#94a3b8'}
                  strokeWidth={isSelected ? 3 : 2}
                  className="transition-all duration-150"
                />

                {/* Inner center dot */}
                <circle
                  cx={dot.x}
                  cy={dot.y}
                  r={isSelected ? 8 : 4}
                  fill={isSelected ? dotActiveColor : '#64748b'}
                  className="transition-all duration-150"
                />
              </g>
            );
          })}
        </svg>
      </div>

      {/* Action Controls */}
      <div className="flex items-center gap-2 mt-4 w-full max-w-xs">
        <button
          type="button"
          onClick={handleReset}
          className="flex-1 py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
        >
          <RotateCcw size={14} />
          <span>رسم مجدد</span>
        </button>

        {mode === 'setup' && selectedDots.length >= 3 && !firstAttemptCode && (
          <button
            type="button"
            onClick={handleEnd}
            className="flex-1 py-2 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors shadow-sm cursor-pointer"
          >
            <Check size={14} />
            <span>ادامه و تأیید</span>
          </button>
        )}

        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="py-2 px-3 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-500 text-xs font-bold transition-colors cursor-pointer"
          >
            انصراف
          </button>
        )}
      </div>
    </div>
  );
};

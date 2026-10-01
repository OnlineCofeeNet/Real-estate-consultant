import React, { useState, useEffect, useRef } from 'react';
import { Mic, MicOff, Sparkles, Volume2, Check, AlertCircle, RefreshCw } from 'lucide-react';
import toast from 'react-hot-toast';

interface VoiceSpeechToTextButtonProps {
  onTranscript: (text: string) => void;
  onFeaturesRecognized?: (features: string[]) => void;
  mode?: 'text' | 'features';
  className?: string;
  buttonLabel?: string;
}

// Common Persian Real Estate amenities to auto-match in features mode
const KNOWN_AMENITIES_MAP: Record<string, string[]> = {
  'پارکینگ': ['پارکینگ', 'پارکینک', 'پارک'],
  'آسانسور': ['آسانسور', 'اسانسور', 'بالابر'],
  'انباری': ['انباری', 'انبار'],
  'بالکن': ['بالکن', 'تراس', 'بهارخواب'],
  'استخر': ['استخر'],
  'سونا': ['سونا'],
  'جکوزی': ['جکوزی'],
  'لابی': ['لابی', 'لابی‌من', 'لابی من'],
  'روف گاردن': ['روف گاردن', 'روف‌گاردن', 'پشت بام سبز', 'بام سبز'],
  'کف پارکت': ['پارکت', 'کف پارکت', 'لمینت', 'کف لمینت'],
  'کف سرامیک': ['سرامیک', 'کف سرامیک'],
  'پکیج': ['پکیج', 'رادیاتور', 'گرمایش پکیج'],
  'اسپلیت': ['اسپلیت', 'اسپیلت', 'کولر گازی', 'داکت اسپلیت'],
  'درب ضد سرقت': ['درب ضد سرقت', 'در ضد سرقت'],
  'دوربین مداربسته': ['دوربین', 'دوربین مداربسته', 'دوربین مدار بسته'],
  'نگهبانی': ['نگهبانی', 'سرایداری', 'سرایدار', 'نگهبان'],
  'گاز رومیزی': ['گاز رومیزی', 'گاز صفحه ای', 'گاز صفحه‌ای'],
  'هود': ['هود', 'هود آشپزخانه'],
  'کابینت هایگلاس': ['هایگلاس', 'های گلاس', 'کابینت هایگلاس'],
  'کابینت ام دی اف': ['ام دی اف', 'ام‌دی‌اف', 'کابینت ام دی اف'],
  'سرویس فرنگی': ['سرویس فرنگی', 'توالت فرنگی', 'فرنگی'],
  'مستر': ['مستر', 'اتاق مستر', 'خواب مستر'],
  'باربیکیو': ['باربیکیو', 'کباب پز'],
  'آیفون تصویری': ['آیفون تصویری', 'ایفون تصویری'],
  'حیاط': ['حیاط', 'حیاط اختصاصی', 'باغچه'],
  'پاسیو': ['پاسیو', 'نورگیر']
};

export const VoiceSpeechToTextButton: React.FC<VoiceSpeechToTextButtonProps> = ({
  onTranscript,
  onFeaturesRecognized,
  mode = 'text',
  className = '',
  buttonLabel
}) => {
  const [isListening, setIsListening] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [supported, setSupported] = useState(true);
  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setSupported(false);
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = 'fa-IR'; // زبان شیرین فارسی

    recognition.onstart = () => {
      setIsListening(true);
    };

    recognition.onresult = (event: any) => {
      let currentInterim = '';
      let finalTranscript = '';

      for (let i = event.resultIndex; i < event.results.length; ++i) {
        const transcriptPart = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          finalTranscript += transcriptPart + ' ';
        } else {
          currentInterim += transcriptPart;
        }
      }

      setInterimText(currentInterim);

      if (finalTranscript.trim()) {
        const text = finalTranscript.trim();
        onTranscript(text);

        // If in features mode, automatically parse and match recognized amenities
        if (mode === 'features' && onFeaturesRecognized) {
          const matched: string[] = [];
          const lower = text.toLowerCase();

          Object.entries(KNOWN_AMENITIES_MAP).forEach(([featureName, keywords]) => {
            if (keywords.some(kw => lower.includes(kw.toLowerCase()))) {
              matched.push(featureName);
            }
          });

          if (matched.length > 0) {
            onFeaturesRecognized(matched);
            toast.success(`امکانات شناسایی شد: ${matched.join('، ')}`);
          }
        }
      }
    };

    recognition.onerror = (event: any) => {
      console.warn('Speech recognition error:', event.error);
      if (event.error !== 'no-speech') {
        setIsListening(false);
      }
    };

    recognition.onend = () => {
      setIsListening(false);
      setInterimText('');
    };

    recognitionRef.current = recognition;

    return () => {
      try {
        recognition.stop();
      } catch {}
    };
  }, [mode, onTranscript, onFeaturesRecognized]);

  const toggleListening = () => {
    if (!supported) {
      toast.error('مرورگر شما از تبدیل صوت به متن پشتیبانی نمی‌کند. لطفاً از مرورگرهای کروم، اج یا سافاری استفاده کنید.');
      return;
    }

    if (isListening) {
      try {
        recognitionRef.current?.stop();
      } catch {}
      setIsListening(false);
      setInterimText('');
      toast.success('ضبط صدا متوقف شد.');
    } else {
      try {
        recognitionRef.current?.start();
        setIsListening(true);
        toast('🎙️ در حال گوش دادن به زبان فارسی... لطفاً صحبت کنید.', {
          icon: '🎤',
          duration: 3500
        });
      } catch (err) {
        console.error(err);
      }
    }
  };

  const defaultTextLabel = mode === 'features' 
    ? 'دیکته صوتی امکانات ملک' 
    : 'دیکته صوتی توضیحات';

  return (
    <div className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={toggleListening}
        className={`px-3 py-1.5 rounded-xl font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs select-none ${
          isListening
            ? 'bg-rose-600 text-white animate-pulse ring-2 ring-rose-400/50 shadow-md'
            : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300'
        } ${className}`}
        title={isListening ? 'توقف ضبط صدا' : 'شروع دیکته و گفتار به متن فارسی'}
      >
        {isListening ? (
          <>
            <span className="relative flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-white"></span>
            </span>
            <MicOff size={14} className="shrink-0" />
            <span>در حال ضبط... (کلیک برای توقف)</span>
          </>
        ) : (
          <>
            <Mic size={14} className="shrink-0 text-emerald-600" />
            <span>{buttonLabel || defaultTextLabel}</span>
          </>
        )}
      </button>

      {/* Live Interim Transcript Bubble */}
      {isListening && interimText && (
        <span className="text-[11px] bg-rose-50 text-rose-800 border border-rose-200 px-2.5 py-1 rounded-lg animate-pulse font-medium">
          «{interimText}»
        </span>
      )}
    </div>
  );
};

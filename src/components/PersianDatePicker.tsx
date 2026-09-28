import React, { useState, useEffect, useRef } from 'react';
import moment from 'moment-jalaali';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, X, Clock } from 'lucide-react';
import { toPersianDigits, toEnglishDigits } from '../utils/format';

// Configure moment-jalaali to load Persian
moment.loadPersian({ dialect: 'persian-modern', usePersianDigits: false });

const PERSIAN_MONTHS = [
  'فروردین', 'اردیبهشت', 'خرداد',
  'تیر', 'مرداد', 'شهریور',
  'مهر', 'آبان', 'آذر',
  'دی', 'بهمن', 'اسفند'
];

const PERSIAN_WEEKDAYS = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'];

interface PersianDatePickerProps {
  value?: string; // Format: "1403/07/05" or "1403-07-05"
  onChange: (val: string) => void;
  placeholder?: string;
  label?: string;
  className?: string;
  disabled?: boolean;
  required?: boolean;
  minDate?: string;
  maxDate?: string;
}

export const PersianDatePicker: React.FC<PersianDatePickerProps> = ({
  value = '',
  onChange,
  placeholder = '۱۴۰۴/۰۱/۰۱',
  label,
  className = '',
  disabled = false,
  required = false
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Parse current date or default to today
  const getInitialJalali = () => {
    const clean = toEnglishDigits(value || '').replace(/-/g, '/').trim();
    if (clean && moment(clean, 'jYYYY/jMM/jDD').isValid()) {
      const m = moment(clean, 'jYYYY/jMM/jDD');
      return { year: m.jYear(), month: m.jMonth(), day: m.jDate() };
    }
    const today = moment();
    return { year: today.jYear(), month: today.jMonth(), day: today.jDate() };
  };

  const initial = getInitialJalali();
  const [viewYear, setViewYear] = useState<number>(initial.year);
  const [viewMonth, setViewMonth] = useState<number>(initial.month); // 0-11
  const [inputText, setInputText] = useState<string>(value ? toPersianDigits(value) : '');

  // Keep input text in sync with value
  useEffect(() => {
    setInputText(value ? toPersianDigits(value) : '');
    if (value) {
      const clean = toEnglishDigits(value).replace(/-/g, '/').trim();
      if (moment(clean, 'jYYYY/jMM/jDD').isValid()) {
        const m = moment(clean, 'jYYYY/jMM/jDD');
        setViewYear(m.jYear());
        setViewMonth(m.jMonth());
      }
    }
  }, [value]);

  // Close calendar when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  // Calculate calendar days
  const daysInMonth = moment.jDaysInMonth(viewYear, viewMonth);
  // First day of this Jalali month
  const firstDayOfMonth = moment(`${viewYear}/${viewMonth + 1}/1`, 'jYYYY/jMM/jDD');
  // In moment, Sunday is 0, Monday 1 ... Saturday is 6.
  // In Persian calendar, Saturday is day 0, Sunday is 1, ... Friday is 6.
  const dayOfWeekStandard = firstDayOfMonth.day(); // 0(Sun) to 6(Sat)
  const persianFirstDayOffset = (dayOfWeekStandard + 1) % 7; // Saturday -> 0, Sunday -> 1, ..., Friday -> 6

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear(prev => prev - 1);
      setViewMonth(11);
    } else {
      setViewMonth(prev => prev - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear(prev => prev + 1);
      setViewMonth(0);
    } else {
      setViewMonth(prev => prev + 1);
    }
  };

  const handleSelectDay = (day: number) => {
    const monthStr = String(viewMonth + 1).padStart(2, '0');
    const dayStr = String(day).padStart(2, '0');
    const formatted = `${viewYear}/${monthStr}/${dayStr}`;
    onChange(formatted);
    setInputText(toPersianDigits(formatted));
    setIsOpen(false);
  };

  const handleSelectToday = () => {
    const today = moment();
    const formatted = today.format('jYYYY/jMM/jDD');
    onChange(formatted);
    setInputText(toPersianDigits(formatted));
    setViewYear(today.jYear());
    setViewMonth(today.jMonth());
    setIsOpen(false);
  };

  const handleClear = () => {
    onChange('');
    setInputText('');
    setIsOpen(false);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setInputText(val);
    const eng = toEnglishDigits(val).replace(/-/g, '/').trim();
    if (eng === '') {
      onChange('');
    } else if (eng.length === 10 && moment(eng, 'jYYYY/jMM/jDD').isValid()) {
      onChange(eng);
      const m = moment(eng, 'jYYYY/jMM/jDD');
      setViewYear(m.jYear());
      setViewMonth(m.jMonth());
    }
  };

  // Selected value comparison
  const selectedMoment = value && moment(toEnglishDigits(value).replace(/-/g, '/'), 'jYYYY/jMM/jDD').isValid()
    ? moment(toEnglishDigits(value).replace(/-/g, '/'), 'jYYYY/jMM/jDD')
    : null;

  const todayMoment = moment();
  const isTodayMonth = todayMoment.jYear() === viewYear && todayMoment.jMonth() === viewMonth;
  const todayDay = todayMoment.jDate();

  return (
    <div className={`relative ${className}`} ref={containerRef} dir="rtl">
      {label && (
        <label className="block text-xs font-bold text-slate-700 mb-1">
          {label} {required && <span className="text-rose-500">*</span>}
        </label>
      )}

      <div className="relative flex items-center">
        <input
          type="text"
          value={inputText}
          onChange={handleInputChange}
          onClick={() => !disabled && setIsOpen(true)}
          placeholder={placeholder}
          disabled={disabled}
          required={required}
          className={`w-full bg-white border border-slate-200 rounded-xl px-3 py-2 pr-9 pl-8 text-sm text-slate-800 font-mono transition-all focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 ${
            disabled ? 'bg-slate-100 cursor-not-allowed opacity-60' : 'cursor-pointer'
          }`}
        />

        <button
          type="button"
          tabIndex={-1}
          onClick={() => !disabled && setIsOpen(!isOpen)}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-indigo-600 transition-colors"
        >
          <CalendarIcon size={16} />
        </button>

        {value && !disabled && (
          <button
            type="button"
            tabIndex={-1}
            onClick={handleClear}
            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-rose-500 transition-colors p-0.5"
            title="پاک کردن تاریخ"
          >
            <X size={14} />
          </button>
        )}
      </div>

      {/* Calendar Popover */}
      {isOpen && !disabled && (
        <div className="absolute z-50 mt-1 right-0 w-72 bg-white rounded-2xl shadow-xl border border-slate-200 p-3.5 animate-in fade-in zoom-in-95 duration-100 text-xs">
          {/* Header Month / Year controls */}
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <button
              type="button"
              onClick={handleNextMonth}
              className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-slate-100 text-slate-600 transition-colors"
              title="ماه بعد"
            >
              <ChevronRight size={16} />
            </button>

            <div className="flex items-center gap-1.5 font-bold text-slate-800">
              <select
                value={viewMonth}
                onChange={(e) => setViewMonth(Number(e.target.value))}
                className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-xs font-bold text-slate-800 focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer"
              >
                {PERSIAN_MONTHS.map((m, idx) => (
                  <option key={idx} value={idx}>{m}</option>
                ))}
              </select>

              <select
                value={viewYear}
                onChange={(e) => setViewYear(Number(e.target.value))}
                className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-xs font-bold text-slate-800 font-mono focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer"
              >
                {Array.from({ length: 60 }, (_, i) => 1390 + i).map((y) => (
                  <option key={y} value={y}>{toPersianDigits(y)}</option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={handlePrevMonth}
              className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-slate-100 text-slate-600 transition-colors"
              title="ماه قبل"
            >
              <ChevronLeft size={16} />
            </button>
          </div>

          {/* Weekday Labels */}
          <div className="grid grid-cols-7 gap-1 text-center py-2 text-[11px] font-bold text-slate-400">
            {PERSIAN_WEEKDAYS.map((w, idx) => (
              <span key={idx} className={idx === 6 ? 'text-rose-500' : ''}>{w}</span>
            ))}
          </div>

          {/* Days Grid */}
          <div className="grid grid-cols-7 gap-1 text-center">
            {/* Empty slots for start offset */}
            {Array.from({ length: persianFirstDayOffset }).map((_, idx) => (
              <div key={`empty-${idx}`} className="w-8 h-8" />
            ))}

            {/* Days of the month */}
            {Array.from({ length: daysInMonth }).map((_, idx) => {
              const day = idx + 1;
              const isSelected = selectedMoment &&
                selectedMoment.jYear() === viewYear &&
                selectedMoment.jMonth() === viewMonth &&
                selectedMoment.jDate() === day;

              const isToday = isTodayMonth && todayDay === day;
              const isFriday = (persianFirstDayOffset + idx) % 7 === 6;

              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => handleSelectDay(day)}
                  className={`w-8 h-8 rounded-xl flex items-center justify-center font-mono text-xs transition-all ${
                    isSelected
                      ? 'bg-indigo-600 text-white font-bold shadow-md shadow-indigo-200'
                      : isToday
                      ? 'border border-indigo-500 text-indigo-700 font-bold bg-indigo-50/50'
                      : isFriday
                      ? 'text-rose-600 hover:bg-rose-50'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {toPersianDigits(day)}
                </button>
              );
            })}
          </div>

          {/* Footer Quick Actions */}
          <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px]">
            <button
              type="button"
              onClick={handleSelectToday}
              className="flex items-center gap-1 text-indigo-600 hover:text-indigo-800 font-bold hover:underline"
            >
              <Clock size={12} /> امروز: {toPersianDigits(todayMoment.format('jYYYY/jMM/jDD'))}
            </button>

            {value && (
              <button
                type="button"
                onClick={handleClear}
                className="text-slate-400 hover:text-rose-500"
              >
                پاک کردن
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

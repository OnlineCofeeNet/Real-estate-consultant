import React, { useState } from 'react';
import { 
  Command, 
  X, 
  Keyboard, 
  RotateCcw, 
  Check, 
  Edit2, 
  Sparkles,
  Search,
  FilePlus,
  Navigation,
  SlidersHorizontal
} from 'lucide-react';
import { 
  DEFAULT_SHORTCUTS, 
  ShortcutDefinition, 
  getEffectiveShortcut, 
  saveCustomShortcut, 
  resetAllShortcuts 
} from '../hooks/useKeyboardShortcuts';
import toast from 'react-hot-toast';
import { useDebounce } from '../hooks/useDebounce';
import { useSubmitLock } from '../hooks/useSubmitLock';

interface KeyboardShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const KeyboardShortcutsModal: React.FC<KeyboardShortcutsModalProps> = ({ isOpen, onClose }) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [recordedCombo, setRecordedCombo] = useState<string>('');
  const [activeTab, setActiveTab] = useState<'all' | 'actions' | 'navigation' | 'system'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearchQuery = useDebounce(searchQuery, 300);
  const { isLocked, runWithLock } = useSubmitLock();

  if (!isOpen) return null;

  const handleStartRecord = (id: string) => {
    setEditingId(id);
    setRecordedCombo('');
  };

  const handleKeyDownRecord = (e: React.KeyboardEvent, id: string) => {
    e.preventDefault();
    e.stopPropagation();

    const parts: string[] = [];
    if (e.ctrlKey || e.metaKey) parts.push('ctrl');
    if (e.altKey) parts.push('alt');
    if (e.shiftKey) parts.push('shift');

    const keyName = e.key.toLowerCase();
    if (!['control', 'alt', 'shift', 'meta'].includes(keyName)) {
      parts.push(keyName);
    }

    const combo = parts.join('+');
    setRecordedCombo(combo);

    if (parts.length >= 2 || (parts.length === 1 && !['ctrl', 'alt', 'shift'].includes(parts[0]))) {
      saveCustomShortcut(id, combo);
      setEditingId(null);
      toast.success(`میانبر جدید برای «${DEFAULT_SHORTCUTS.find(s => s.id === id)?.title}» با کلید [${combo.toUpperCase()}] ذخیره شد.`);
    }
  };

  const handleReset = () => runWithLock('reset-shortcuts', async () => {
    resetAllShortcuts();
    setEditingId(null);
    toast.success('تمامی کلیدهای میانبر به حالت پیش‌فرض کارخانه بازنشانی شدند.');
  });

  const formatKeyDisplay = (keyCombo: string) => {
    return keyCombo
      .split('+')
      .map(k => {
        if (k === 'ctrl') return 'Ctrl';
        if (k === 'alt') return 'Alt';
        if (k === 'shift') return 'Shift';
        return k.toUpperCase();
      })
      .join(' + ');
  };

  const filteredShortcuts = DEFAULT_SHORTCUTS.filter(item => {
    const matchesTab = activeTab === 'all' || item.category === activeTab;
    const matchesSearch = !debouncedSearchQuery || 
      item.title.includes(debouncedSearchQuery) || 
      item.description.includes(debouncedSearchQuery) ||
      getEffectiveShortcut(item.id).includes(debouncedSearchQuery.toLowerCase());
    return matchesTab && matchesSearch;
  });

  return (
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in duration-200" 
      dir="rtl"
    >
      <div 
        className="w-full max-w-2xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[88vh] animate-in zoom-in-95 duration-200"
        role="dialog"
      >
        {/* Header */}
        <div className="bg-slate-900 p-4 sm:p-5 text-white flex items-center justify-between border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-purple-600/30 border border-purple-500/40 flex items-center justify-center text-purple-300">
              <Keyboard size={22} />
            </div>
            <div>
              <h2 className="text-base font-bold flex items-center gap-2">
                <span>کلیدهای میانبر و فرمان‌های سریع</span>
                <span className="text-[10px] bg-purple-500/20 text-purple-300 px-2 py-0.5 rounded-full border border-purple-500/30 font-mono">
                  Ctrl + K
                </span>
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                افزایش سرعت اپراتوری با کلیدهای فوری کیبورد و قابلیت تعریف و سفارشی‌سازی کلیدها
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X size={19} />
          </button>
        </div>

        {/* Toolbar & Filters */}
        <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="relative w-full sm:w-64">
            <Search size={15} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="جستجو در میانبرها..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full pr-9 pl-3 py-1.5 bg-white border border-slate-300 rounded-xl text-xs focus:outline-hidden focus:ring-2 focus:ring-purple-500/30"
            />
          </div>

          <div className="flex items-center gap-1.5 w-full sm:w-auto justify-end overflow-x-auto text-xs">
            <button
              type="button"
              onClick={() => setActiveTab('all')}
              className={`px-3 py-1.5 rounded-xl font-medium transition-all ${
                activeTab === 'all' ? 'bg-purple-600 text-white font-bold shadow-xs' : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              همه
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('actions')}
              className={`px-3 py-1.5 rounded-xl font-medium transition-all ${
                activeTab === 'actions' ? 'bg-purple-600 text-white font-bold shadow-xs' : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              عملیاتی (قرارداد/جستجو)
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('navigation')}
              className={`px-3 py-1.5 rounded-xl font-medium transition-all ${
                activeTab === 'navigation' ? 'bg-purple-600 text-white font-bold shadow-xs' : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              جابه‌جایی صفحات
            </button>
          </div>
        </div>

        {/* Shortcuts List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {filteredShortcuts.map(item => {
            const effectiveKey = getEffectiveShortcut(item.id);
            const isEditing = editingId === item.id;

            return (
              <div 
                key={item.id}
                className="p-3 rounded-2xl border border-slate-200 hover:border-purple-300 bg-white hover:bg-slate-50/70 transition-all flex items-center justify-between gap-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-800 text-xs sm:text-sm">{item.title}</span>
                    <span className={`text-[10px] px-2 py-0.2 rounded-full font-medium ${
                      item.category === 'actions' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' :
                      item.category === 'navigation' ? 'bg-sky-50 text-sky-700 border border-sky-200' :
                      'bg-purple-50 text-purple-700 border border-purple-200'
                    }`}>
                      {item.category === 'actions' ? 'عملیات' : item.category === 'navigation' ? 'ناوبری' : 'سیستم'}
                    </span>
                  </div>
                  <p className="text-slate-500 text-[11px] mt-0.5">{item.description}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {isEditing ? (
                    <div 
                      tabIndex={0}
                      onKeyDown={e => handleKeyDownRecord(e, item.id)}
                      className="px-3 py-1.5 bg-amber-50 border-2 border-dashed border-amber-400 rounded-xl text-xs font-mono font-bold text-amber-900 focus:outline-hidden animate-pulse cursor-pointer shadow-inner"
                      title="کلیدهای جدید را روی کیبورد فشار دهید..."
                    >
                      {recordedCombo ? formatKeyDisplay(recordedCombo) : 'کلید جدید را بفشارید...'}
                    </div>
                  ) : (
                    <kbd className="px-3 py-1.5 bg-slate-100 border border-slate-300 text-slate-800 rounded-xl text-xs font-mono font-bold shadow-2xs">
                      {formatKeyDisplay(effectiveKey)}
                    </kbd>
                  )}

                  <button
                    type="button"
                    onClick={() => handleStartRecord(item.id)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-purple-600 hover:bg-purple-50 transition-colors"
                    title="تغییر این کلید میانبر"
                  >
                    <Edit2 size={15} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3 text-xs">
          <button
            type="button"
            onClick={handleReset}
            disabled={isLocked('reset-shortcuts')}
            className="flex items-center gap-1.5 text-slate-600 hover:text-rose-600 px-3 py-1.5 rounded-xl hover:bg-rose-50 transition-colors disabled:opacity-50"
            title="بازنشانی همه کلیدها به پیش‌فرض"
          >
            <RotateCcw size={14} />
            <span>بازنشانی به پیش‌فرض</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl transition-colors shadow-xs"
          >
            بستن راهنما
          </button>
        </div>
      </div>
    </div>
  );
};

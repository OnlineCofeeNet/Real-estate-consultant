import React, { useState } from 'react';
import { 
  X, 
  Eye, 
  EyeOff, 
  RotateCcw, 
  CheckCircle2, 
  LayoutDashboard, 
  Building2, 
  FileText, 
  UserCheck, 
  Users, 
  Landmark, 
  Sparkles, 
  Database, 
  Info, 
  Settings as SettingsIcon, 
  HelpCircle,
  Sliders,
  Shield,
  Layers,
  BarChart3
} from 'lucide-react';
import { ALL_MENU_ITEMS, DEFAULT_MENU_VISIBILITY, type NavMenuItemConfig } from '../utils/menuConfig';
import { db, useLiveQuery } from '../db/db';
import toast from 'react-hot-toast';
import { useDebounce } from '../hooks/useDebounce';
import { useSubmitLock } from '../hooks/useSubmitLock';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  currentVisibility?: Record<string, boolean>;
}

export const MenuVisibilityModal: React.FC<Props> = ({ isOpen, onClose, currentVisibility }) => {
  const settings = useLiveQuery(() => db.settings.get(1));
  const showTopHeader = settings?.showTopHeader !== false;
  const showBottomNav = settings?.showBottomNav !== false;

  const [searchTerm, setSearchTerm] = useState('');
  const debouncedSearchTerm = useDebounce(searchTerm, 300);
  const { isLocked, runWithLock } = useSubmitLock();
  const [visibility, setVisibility] = useState<Record<string, boolean>>(() => {
    return { ...DEFAULT_MENU_VISIBILITY, ...(currentVisibility || {}) };
  });

  if (!isOpen) return null;

  const getIcon = (name: string, color?: string) => {
    const props = { size: 18, className: color || 'text-slate-600' };
    switch (name) {
      case 'LayoutDashboard': return <LayoutDashboard {...props} />;
      case 'Building2': return <Building2 {...props} />;
      case 'FileText': return <FileText {...props} />;
      case 'UserCheck': return <UserCheck {...props} />;
      case 'Users': return <Users {...props} />;
      case 'Landmark': return <Landmark {...props} />;
      case 'Sparkles': return <Sparkles {...props} />;
      case 'BarChart3': return <BarChart3 {...props} />;
      case 'Database': return <Database {...props} />;
      case 'Info': return <Info {...props} />;
      case 'Settings': return <SettingsIcon {...props} />;
      case 'HelpCircle': return <HelpCircle {...props} />;
      default: return <Layers {...props} />;
    }
  };

  const handleToggle = (itemId: string, canHide: boolean) => runWithLock(`toggle-${itemId}`, async () => {
    if (!canHide) {
      toast.error('منوی تنظیمات جهت دسترسی همیشگی به پیکربندی نمی‌تواند پنهان شود');
      return;
    }

    const currentVal = visibility[itemId] !== undefined ? visibility[itemId] : DEFAULT_MENU_VISIBILITY[itemId];
    const newVal = !currentVal;
    const updated = { ...visibility, [itemId]: newVal };
    setVisibility(updated);

    try {
      const currentSettings = await db.settings.get(1);
      if (currentSettings) {
        await db.settings.update(1, { menuVisibility: updated });
      } else {
        await db.settings.put({ id: 1, menuVisibility: updated } as any);
      }
      toast.success(newVal ? 'منو فعال شد و نمایش داده می‌شود' : 'منو از نوار کناری پنهان شد', { id: 'menu-vis-toast' });
    } catch {
      toast.error('خطا در ذخیره وضعیت منو');
    }
  });

  const handleShowAll = () => runWithLock('show-all', async () => {
    const allVisible: Record<string, boolean> = {};
    ALL_MENU_ITEMS.forEach(m => {
      allVisible[m.id] = true;
    });
    setVisibility(allVisible);
    try {
      const currentSettings = await db.settings.get(1);
      if (currentSettings) {
        await db.settings.update(1, { menuVisibility: allVisible });
      }
      toast.success('تمامی منوها فعال شدند');
    } catch {
      toast.error('خطا در اعمال تغییرات');
    }
  });

  const handleResetDefault = () => runWithLock('reset-default', async () => {
    setVisibility(DEFAULT_MENU_VISIBILITY);
    try {
      const currentSettings = await db.settings.get(1);
      if (currentSettings) {
        await db.settings.update(1, { menuVisibility: DEFAULT_MENU_VISIBILITY });
      }
      toast.success('چیدمان منوها به حالت استاندارد بازنشانی شد');
    } catch {
      toast.error('خطا در بازنشانی');
    }
  });

  const filteredItems = ALL_MENU_ITEMS.filter(item => 
    item.label.includes(debouncedSearchTerm) || item.description.includes(debouncedSearchTerm)
  );

  const visibleCount = ALL_MENU_ITEMS.filter(item => 
    item.id === 'settings' ? true : (visibility[item.id] !== undefined ? visibility[item.id] : item.defaultVisible)
  ).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200" dir="rtl">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
        
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center shadow-xs">
              <Sliders size={20} />
            </div>
            <div>
              <h3 className="font-bold text-slate-800 text-base flex items-center gap-2">
                مدیریت و سفارشی‌سازی منوها
                <span className="text-xs font-normal bg-purple-100 text-purple-800 px-2 py-0.5 rounded-full">
                  {visibleCount} از {ALL_MENU_ITEMS.length} منو فعال
                </span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">منوهای دلخواه را پنهان یا آشکار کنید تا محیط کاربری خلوت‌تر و سریع‌تر شود</p>
            </div>
          </div>
          <button 
            type="button" 
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        {/* Action Bar & Search */}
        <div className="p-4 border-b border-slate-100 bg-white flex flex-col sm:flex-row gap-3 items-center justify-between">
          <div className="relative w-full sm:w-64">
            <input
              type="text"
              placeholder="جستجو در بین منوها..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 outline-none focus:ring-2 focus:ring-purple-500"
            />
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
            <button
              type="button"
              onClick={handleShowAll}
              disabled={isLocked('show-all')}
              className="text-xs font-bold px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <Eye size={14} className="text-emerald-600" />
              نمایش همه
            </button>
            <button
              type="button"
              onClick={handleResetDefault}
              disabled={isLocked('reset-default')}
              className="text-xs font-bold px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <RotateCcw size={13} className="text-amber-600" />
              حالت پیش‌فرض
            </button>
          </div>
        </div>

        {/* Top Header & Bottom Nav Global Toggles (Requirement 2 & 3) */}
        <div className="px-5 py-3 bg-gradient-to-r from-purple-50 to-indigo-50 border-b border-purple-100 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="flex items-center justify-between bg-white p-2.5 rounded-xl border border-purple-200 shadow-2xs">
            <div className="flex items-center gap-2">
              <span className="p-1.5 rounded-lg bg-indigo-50 text-indigo-700">
                <Sliders size={15} />
              </span>
              <div>
                <span className="font-bold text-slate-800 block text-xs">منوی بالایی (Top Header)</span>
                <span className="text-[10px] text-slate-500">ساعت، تقویم و نام مشاور املاک</span>
              </div>
            </div>
            <button
              type="button"
              disabled={isLocked('toggle-top-header')}
              onClick={() => runWithLock('toggle-top-header', async () => {
                const nextVal = !showTopHeader;
                await db.settings.update(1, { showTopHeader: nextVal });
                toast.success(nextVal ? 'منوی بالایی فعال شد' : 'منوی بالایی پنهان شد');
              })}
              className={`px-3 py-1 rounded-lg font-bold text-xs flex items-center gap-1 transition-all disabled:opacity-50 ${
                showTopHeader 
                  ? 'bg-emerald-100 text-emerald-800' 
                  : 'bg-slate-200 text-slate-600'
              }`}
            >
              {showTopHeader ? <Eye size={12} className="text-emerald-600" /> : <EyeOff size={12} />}
              <span>{showTopHeader ? 'نمایش' : 'عدم نمایش'}</span>
            </button>
          </div>

          <div className="flex items-center justify-between bg-white p-2.5 rounded-xl border border-purple-200 shadow-2xs">
            <div className="flex items-center gap-2">
              <span className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700">
                <Layers size={15} />
              </span>
              <div>
                <span className="font-bold text-slate-800 block text-xs">نوار منوی پایینی (Bottom Nav)</span>
                <span className="text-[10px] text-slate-500">منوهای پایین در موبایل و تبلت</span>
              </div>
            </div>
            <button
              type="button"
              disabled={isLocked('toggle-bottom-nav')}
              onClick={() => runWithLock('toggle-bottom-nav', async () => {
                const nextVal = !showBottomNav;
                await db.settings.update(1, { showBottomNav: nextVal });
                toast.success(nextVal ? 'منوی پایینی فعال شد' : 'منوی پایینی پنهان شد');
              })}
              className={`px-3 py-1 rounded-lg font-bold text-xs flex items-center gap-1 transition-all disabled:opacity-50 ${
                showBottomNav 
                  ? 'bg-emerald-100 text-emerald-800' 
                  : 'bg-slate-200 text-slate-600'
              }`}
            >
              {showBottomNav ? <Eye size={12} className="text-emerald-600" /> : <EyeOff size={12} />}
              <span>{showBottomNav ? 'نمایش' : 'عدم نمایش'}</span>
            </button>
          </div>
        </div>

        {/* Notice for Backup */}
        <div className="px-5 py-2.5 bg-blue-50 border-b border-blue-100 flex items-center gap-2 text-[11px] text-blue-900">
          <Database size={15} className="text-blue-600 shrink-0" />
          <span>
            <strong>نکته کاربردی:</strong> منوی پشتیبان‌گیری به‌طور پیش‌فرض درون منوی «تنظیمات» ادغام شده است. شما می‌توانید با زدن کلید روبه‌روی آن، آن را به عنوان یک منوی مستقیم در نوار کناری نیز نمایش دهید.
          </span>
        </div>

        {/* Menu Items List */}
        <div className="p-4 overflow-y-auto space-y-2 flex-1 max-h-[55vh]">
          {filteredItems.map((item) => {
            const isVisible = item.id === 'settings' 
              ? true 
              : (visibility[item.id] !== undefined ? visibility[item.id] : item.defaultVisible);

            return (
              <div 
                key={item.id}
                className={`p-3 rounded-xl border transition-all flex items-center justify-between gap-3 ${
                  isVisible 
                    ? 'bg-slate-50/80 border-slate-200 hover:border-purple-300' 
                    : 'bg-slate-100/50 border-dashed border-slate-300 opacity-60'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className={`w-9 h-9 rounded-lg flex items-center justify-center bg-white border border-slate-200 shadow-2xs`}>
                    {getIcon(item.iconName, item.color)}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-slate-800">{item.label}</span>
                      {item.id === 'settings' && (
                        <span className="text-[10px] bg-slate-200 text-slate-700 px-1.5 py-0.5 rounded font-bold flex items-center gap-1">
                          <Shield size={10} />
                          همیشه فعال
                        </span>
                      )}
                      {item.id === 'backup' && (
                        <span className="text-[10px] bg-blue-100 text-blue-800 px-1.5 py-0.5 rounded font-bold">
                          در تنظیمات
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">{item.description}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={!item.canHide || isLocked(`toggle-${item.id}`)}
                    onClick={() => handleToggle(item.id, item.canHide)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                      !item.canHide
                        ? 'opacity-40 cursor-not-allowed bg-slate-200 text-slate-600'
                        : isVisible
                          ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200 cursor-pointer'
                          : 'bg-slate-200 text-slate-600 hover:bg-slate-300 cursor-pointer'
                    }`}
                  >
                    {isVisible ? (
                      <>
                        <Eye size={14} className="text-emerald-700" />
                        <span>نمایش</span>
                      </>
                    ) : (
                      <>
                        <EyeOff size={14} className="text-slate-500" />
                        <span>پنهان</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-xs text-slate-500">
          <span>تغییرات به صورت لحظه‌ای روی سایدبار و نوار پایین موبایل اعمال می‌شود.</span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl transition-colors cursor-pointer shadow-xs"
          >
            تأیید و بستن
          </button>
        </div>

      </div>
    </div>
  );
};

import React, { useState } from 'react';
import { NavLink, Outlet, Link, useLocation } from 'react-router-dom';
import { 
  LayoutDashboard, 
  FileText, 
  Users, 
  Settings, 
  HelpCircle, 
  Sparkles, 
  Landmark, 
  UserCheck, 
  Database, 
  Building2,
  Info,
  Sliders,
  Type,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  Menu,
  Eye,
  CheckCircle2,
  BarChart3,
  Mail,
  Keyboard,
  Layers,
  FolderOpen
} from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { TopHeader } from './TopHeader';
import { ALL_MENU_ITEMS, isMenuVisible, type NavMenuItemConfig } from '../utils/menuConfig';
import { MenuVisibilityModal } from './MenuVisibilityModal';
import { FontManagerModal } from './FontManagerModal';
import { KeyboardShortcutsModal } from './KeyboardShortcutsModal';
import { ChequeDueNotificationModal } from './ChequeDueNotificationModal';
import { SeasonalEffect } from './SeasonalEffect';
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts';

const Layout = () => {
  const settings = useLiveQuery(() => db.settings.get(1));
  const agencyName = settings?.agencyName || 'سامانه جامع املاک';
  const location = useLocation();

  // Sidebar collapse state
  const [isCollapsed, setIsCollapsed] = useState<boolean>(() => {
    return localStorage.getItem('sidebar_collapsed') === 'true';
  });

  // Accordion state for grouped menus
  const [isDealsOpen, setIsDealsOpen] = useState(true);
  const [isFinanceOpen, setIsFinanceOpen] = useState(true);

  // Modals
  const [isMenuModalOpen, setIsMenuModalOpen] = useState(false);
  const [isFontModalOpen, setIsFontModalOpen] = useState(false);
  const [isShortcutsModalOpen, setIsShortcutsModalOpen] = useState(false);

  const toggleCollapse = () => {
    const next = !isCollapsed;
    setIsCollapsed(next);
    localStorage.setItem('sidebar_collapsed', String(next));
  };

  // Keyboard shortcuts listener
  useKeyboardShortcuts({
    onOpenShortcutsModal: () => setIsShortcutsModalOpen(true),
    onToggleSidebar: toggleCollapse
  });

  const getMenuIcon = (iconName: string, color?: string, size = 18) => {
    const props = { size, className: color || 'text-slate-400' };
    switch (iconName) {
      case 'LayoutDashboard': return <LayoutDashboard {...props} />;
      case 'Building2': return <Building2 {...props} className="text-sky-400" />;
      case 'FileText': return <FileText {...props} className="text-blue-400" />;
      case 'UserCheck': return <UserCheck {...props} className="text-amber-400" />;
      case 'Users': return <Users {...props} className="text-indigo-400" />;
      case 'Landmark': return <Landmark {...props} className="text-emerald-400" />;
      case 'Sparkles': return <Sparkles {...props} className="text-purple-400" />;
      case 'BarChart3': return <BarChart3 {...props} className="text-rose-400" />;
      case 'Mail': return <Mail {...props} className="text-violet-400" />;
      case 'Database': return <Database {...props} className="text-blue-400" />;
      case 'Info': return <Info {...props} className="text-teal-400" />;
      case 'Settings': return <Settings {...props} />;
      case 'HelpCircle': return <HelpCircle {...props} />;
      default: return <Building2 {...props} />;
    }
  };

  // Filter visible menu items
  const visibleMenuItems = ALL_MENU_ITEMS.filter(item => 
    isMenuVisible(item.id, settings?.menuVisibility)
  );

  // Requirement 3: Subgroup "املاک و فایل‌ها - مشتریان - قرارداد و فاکتور - تطبیق هوشمند"
  const dealsGroupItems = visibleMenuItems.filter(i => 
    ['properties', 'customers', 'contracts', 'smartMatching'].includes(i.id)
  );

  // Requirement 4: "گزارش‌ها و آمار معاملات" inside accounting subgroup
  const financeGroupItems = visibleMenuItems.filter(i => 
    ['accounting', 'reports'].includes(i.id)
  );

  // Other single menu items
  const topStandaloneItems = visibleMenuItems.filter(i => 
    ['dashboard'].includes(i.id)
  );

  const middleStandaloneItems = visibleMenuItems.filter(i => 
    ['correspondence', 'agents'].includes(i.id)
  );

  const bottomSystemItems = visibleMenuItems.filter(i => 
    ['backup', 'about', 'settings', 'help'].includes(i.id)
  );

  // Transition effect from settings
  const transitionEffect = settings?.pageTransitionEffect || 'fade';
  const menuPosition = settings?.menuPosition || 'right';
  const mobileNavPosition = settings?.mobileNavPosition || 'bottom';

  return (
    <div 
      className={`flex h-screen bg-slate-50 text-slate-900 font-sans overflow-hidden ${
        menuPosition === 'left' ? 'flex-row-reverse' : 'flex-row'
      }`} 
      dir="rtl"
    >
      {/* Seasonal Ambient Effect */}
      <SeasonalEffect seasonTheme={settings?.seasonTheme || 'auto'} />

      {/* Cheque Due In-App Notification Modal on Entry */}
      <ChequeDueNotificationModal />

      {/* Side Navigation (Desktop) */}
      <aside 
        className={`hidden md:flex flex-col bg-slate-900 text-white shadow-xl z-20 shrink-0 transition-all duration-300 ${
          isCollapsed ? 'w-20' : 'w-64'
        } ${menuPosition === 'left' ? 'border-r border-slate-800' : 'border-l border-slate-800'}`}
      >
        {/* Sidebar Header */}
        <div className="px-4 py-4 flex items-center justify-between border-b border-slate-800">
          <div className="flex items-center gap-3 overflow-hidden">
            <div className="w-10 h-10 bg-emerald-500 rounded-xl flex items-center justify-center font-bold text-xl text-white shadow-sm shrink-0">
              {agencyName.charAt(0)}
            </div>
            {!isCollapsed && (
              <div className="truncate">
                <h1 className="text-sm font-bold leading-tight text-white truncate w-40">{agencyName}</h1>
                <p className="text-[10px] text-slate-400 mt-0.5 truncate">سامانه هوشمند املاک و فاکتور</p>
              </div>
            )}
          </div>
          
          <button
            type="button"
            onClick={toggleCollapse}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            title={isCollapsed ? 'گسترش منو' : 'جمع کردن منو'}
          >
            {isCollapsed ? <ChevronLeft size={18} /> : <ChevronRight size={18} />}
          </button>
        </div>
        
        {/* Navigation Items with Hierarchical Groups */}
        <nav className="flex-1 flex flex-col py-3 gap-1 px-2.5 overflow-y-auto overflow-x-hidden text-xs">
          
          {/* Dashboard */}
          {topStandaloneItems.map((item) => (
            <NavItem 
              key={item.id} 
              to={item.path} 
              icon={getMenuIcon(item.iconName, item.color)} 
              label={item.label}
              isCollapsed={isCollapsed}
            />
          ))}

          {/* Group 1: املاک و معاملات (Requirement 3: املاک، مشتریان، قرارداد، تطبیق هوشمند در یک زیرمجموعه) */}
          {dealsGroupItems.length > 0 && (
            <div className="mt-1 pt-1">
              {!isCollapsed ? (
                <div>
                  <button
                    type="button"
                    onClick={() => setIsDealsOpen(!isDealsOpen)}
                    className="w-full flex items-center justify-between px-3 py-1.5 text-[11px] font-bold text-slate-400 hover:text-slate-200 transition-colors rounded-lg"
                  >
                    <span className="flex items-center gap-1.5">
                      <FolderOpen size={14} className="text-sky-400" />
                      <span>عملیات املاک و معاملات</span>
                    </span>
                    <ChevronDown size={14} className={`transform transition-transform ${isDealsOpen ? 'rotate-180' : ''}`} />
                  </button>
                  {isDealsOpen && (
                    <div className="space-y-0.5 mt-0.5 pr-2 border-r-2 border-slate-800">
                      {dealsGroupItems.map(item => (
                        <NavItem 
                          key={item.id} 
                          to={item.path} 
                          icon={getMenuIcon(item.iconName, item.color, 16)} 
                          label={item.label}
                          isCollapsed={isCollapsed}
                        />
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-1 border-t border-slate-800/80 pt-1">
                  {dealsGroupItems.map(item => (
                    <NavItem 
                      key={item.id} 
                      to={item.path} 
                      icon={getMenuIcon(item.iconName, item.color)} 
                      label={item.label}
                      isCollapsed={isCollapsed}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Group 2: حسابداری و مالی (Requirement 4: گزارش‌ها و آمار معاملات در بخش حسابداری) */}
          {financeGroupItems.length > 0 && (
            <div className="mt-1 pt-1">
              {!isCollapsed ? (
                <div>
                  <button
                    type="button"
                    onClick={() => setIsFinanceOpen(!isFinanceOpen)}
                    className="w-full flex items-center justify-between px-3 py-1.5 text-[11px] font-bold text-slate-400 hover:text-slate-200 transition-colors rounded-lg"
                  >
                    <span className="flex items-center gap-1.5">
                      <Landmark size={14} className="text-emerald-400" />
                      <span>حسابداری و گزارش‌ها</span>
                    </span>
                    <ChevronDown size={14} className={`transform transition-transform ${isFinanceOpen ? 'rotate-180' : ''}`} />
                  </button>
                  {isFinanceOpen && (
                    <div className="space-y-0.5 mt-0.5 pr-2 border-r-2 border-slate-800">
                      {financeGroupItems.map(item => (
                        <NavItem 
                          key={item.id} 
                          to={item.path} 
                          icon={getMenuIcon(item.iconName, item.color, 16)} 
                          label={item.label}
                          isCollapsed={isCollapsed}
                          badge={item.id === 'reports' ? 'آمار' : undefined}
                        />
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-1 border-t border-slate-800/80 pt-1">
                  {financeGroupItems.map(item => (
                    <NavItem 
                      key={item.id} 
                      to={item.path} 
                      icon={getMenuIcon(item.iconName, item.color)} 
                      label={item.label}
                      isCollapsed={isCollapsed}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Section: مکاتبات و مباشرین */}
          <div className="mt-1 pt-1 border-t border-slate-800/80 space-y-1">
            {middleStandaloneItems.map((item) => (
              <NavItem 
                key={item.id} 
                to={item.path} 
                icon={getMenuIcon(item.iconName, item.color)} 
                label={item.label}
                isCollapsed={isCollapsed}
                badge={item.id === 'correspondence' ? 'سربرگ' : undefined}
              />
            ))}
          </div>

          {/* Section: سیستم و تنظیمات */}
          <div className="mt-auto pt-2 border-t border-slate-800/80 space-y-1">
            {bottomSystemItems.map((item) => (
              <NavItem 
                key={item.id} 
                to={item.path} 
                icon={getMenuIcon(item.iconName, item.color)} 
                label={item.label}
                isCollapsed={isCollapsed}
                badge={item.id === 'settings' ? 'تنظیمات' : undefined}
              />
            ))}
          </div>

        </nav>

        {/* Quick Customization Toolbar: Menu Visibility & Font Manager & Shortcuts */}
        <div className="px-2.5 py-2 border-t border-slate-800/80 bg-slate-950/40 flex flex-col gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => setIsShortcutsModalOpen(true)}
            className={`w-full flex items-center ${isCollapsed ? 'justify-center p-2' : 'justify-start px-3 py-1.5'} rounded-xl bg-slate-800/60 hover:bg-indigo-900/40 text-indigo-300 hover:text-indigo-100 transition-all font-medium border border-indigo-500/20 text-right`}
            title="کلیدهای میانبر سریع (Ctrl + K)"
          >
            <Keyboard size={15} className="text-indigo-400 shrink-0" />
            {!isCollapsed && (
              <div className="mr-2 flex items-center justify-between flex-1 truncate">
                <span className="text-[11px] truncate">کلیدهای میانبر</span>
                <span className="text-[9px] bg-slate-800 text-indigo-300 px-1 rounded font-mono">Ctrl+K</span>
              </div>
            )}
          </button>

          <button
            type="button"
            onClick={() => setIsMenuModalOpen(true)}
            className={`w-full flex items-center ${isCollapsed ? 'justify-center p-2' : 'justify-start px-3 py-1.5'} rounded-xl bg-slate-800/60 hover:bg-purple-900/40 text-purple-300 hover:text-purple-100 transition-all font-medium border border-purple-500/20 text-right`}
            title="پنهان و نمایش منوها"
          >
            <Sliders size={15} className="text-purple-400 shrink-0" />
            {!isCollapsed && (
              <span className="mr-2 text-[11px] truncate">تنظیم و پنهان‌سازی منوها</span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setIsFontModalOpen(true)}
            className={`w-full flex items-center ${isCollapsed ? 'justify-center p-2' : 'justify-start px-3 py-1.5'} rounded-xl bg-slate-800/60 hover:bg-emerald-900/40 text-emerald-300 hover:text-emerald-100 transition-all font-medium border border-emerald-500/20 text-right`}
            title="تغییر و افزودن انواع فونت‌ها"
          >
            <Type size={15} className="text-emerald-400 shrink-0" />
            {!isCollapsed && (
              <span className="mr-2 text-[11px] truncate">فونت‌ها و قلم</span>
            )}
          </button>
        </div>

        {/* Sidebar Footer */}
        <div className="p-3 border-t border-slate-800 text-[11px] text-slate-400 flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 overflow-hidden">
              <span className="w-2 h-2 bg-emerald-400 rounded-full animate-pulse shrink-0"></span>
              {!isCollapsed && <span className="truncate">ظرفیت: نامحدود (∞)</span>}
            </span>
            {!isCollapsed && (
              <span className="text-[10px] bg-slate-800 px-1.5 py-0.5 rounded text-emerald-400 font-bold shrink-0">
                Dexie DB
              </span>
            )}
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex flex-col flex-1 overflow-hidden">
        
        {/* Top Header with Live Persian Date & Clock across all devices */}
        <TopHeader 
          onOpenFontModal={() => setIsFontModalOpen(true)}
          onOpenMenuModal={() => setIsMenuModalOpen(true)}
          onOpenShortcutsModal={() => setIsShortcutsModalOpen(true)}
        />

        {/* Mobile Navigation Bar - Top position if configured */}
        {mobileNavPosition === 'top' && (
          <nav className="md:hidden sticky top-0 w-full bg-slate-900/95 backdrop-blur-md border-b border-slate-800 shadow-md flex justify-around items-center z-20 py-2 px-1">
            {visibleMenuItems.slice(0, 5).map((item) => (
              <MobileNavItem 
                key={item.id} 
                to={item.path} 
                icon={getMenuIcon(item.iconName, item.color, 17)} 
                label={item.label}
              />
            ))}
            <button
              type="button"
              onClick={() => setIsMenuModalOpen(true)}
              className="flex flex-col items-center justify-center py-1 px-1.5 text-slate-400 hover:text-purple-300 transition-colors"
              title="مدیریت منوها"
            >
              <Sliders size={17} className="text-purple-400" />
              <span className="text-[10px] mt-0.5 whitespace-nowrap font-medium">منوها</span>
            </button>
          </nav>
        )}

        {/* Page Content with Configurable Page Transition Effects */}
        <main className={`flex-1 overflow-y-auto p-3 sm:p-5 relative ${
          mobileNavPosition === 'bottom' ? 'pb-24 md:pb-6' : 'pb-6 pt-3 md:pt-5'
        }`}>
          <div 
            key={location.pathname}
            className={`max-w-7xl mx-auto h-full page-transition-${transitionEffect}`}
          >
            <Outlet />
          </div>
        </main>

        {/* Mobile Navigation Bar - Bottom position if configured (Default) */}
        {mobileNavPosition === 'bottom' && (
          <nav className="md:hidden fixed bottom-0 w-full bg-slate-900/95 backdrop-blur-md border-t border-slate-800 shadow-2xl flex justify-around items-center z-20 py-1.5 px-1">
            {visibleMenuItems.slice(0, 5).map((item) => (
              <MobileNavItem 
                key={item.id} 
                to={item.path} 
                icon={getMenuIcon(item.iconName, item.color, 18)} 
                label={item.label}
              />
            ))}
            <button
              type="button"
              onClick={() => setIsMenuModalOpen(true)}
              className="flex flex-col items-center justify-center py-1 px-1.5 text-slate-400 hover:text-purple-300 transition-colors"
              title="مدیریت منوها"
            >
              <Sliders size={18} className="text-purple-400" />
              <span className="text-[10px] mt-0.5 whitespace-nowrap font-medium">منوها</span>
            </button>
          </nav>
        )}
      </div>

      {/* Modals for Customization */}
      <MenuVisibilityModal
        isOpen={isMenuModalOpen}
        onClose={() => setIsMenuModalOpen(false)}
        currentVisibility={settings?.menuVisibility}
      />

      <FontManagerModal
        isOpen={isFontModalOpen}
        onClose={() => setIsFontModalOpen(false)}
        currentFont={settings?.font}
        currentFontSize={settings?.fontSize}
        customFonts={settings?.customFonts}
      />

      <KeyboardShortcutsModal
        isOpen={isShortcutsModalOpen}
        onClose={() => setIsShortcutsModalOpen(false)}
      />

      {/* Global CSS for Page Transitions */}
      <style>{`
        .page-transition-fade {
          animation: pageFadeIn 0.28s ease-out;
        }
        .page-transition-slide {
          animation: pageSlideIn 0.3s cubic-bezier(0.16, 1, 0.3, 1);
        }
        .page-transition-slide-up {
          animation: pageSlideUp 0.3s cubic-bezier(0.16, 1, 0.3, 1);
        }
        .page-transition-zoom {
          animation: pageZoomIn 0.28s cubic-bezier(0.16, 1, 0.3, 1);
        }
        .page-transition-flip {
          animation: pageFlipIn 0.35s ease-out;
          transform-origin: center top;
        }
        .page-transition-blur {
          animation: pageBlurIn 0.3s ease-out;
        }
        .page-transition-none {
          animation: none;
        }

        @keyframes pageFadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes pageSlideIn {
          from { opacity: 0; transform: translateX(35px); }
          to { opacity: 1; transform: translateX(0); }
        }
        @keyframes pageSlideUp {
          from { opacity: 0; transform: translateY(25px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes pageZoomIn {
          from { opacity: 0; transform: scale(0.96); }
          to { opacity: 1; transform: scale(1); }
        }
        @keyframes pageFlipIn {
          from { opacity: 0; transform: perspective(800px) rotateX(15deg); }
          to { opacity: 1; transform: perspective(800px) rotateX(0deg); }
        }
        @keyframes pageBlurIn {
          from { opacity: 0; filter: blur(6px); }
          to { opacity: 1; filter: blur(0px); }
        }
      `}</style>

    </div>
  );
};

// Desktop NavItem: strictly renders label once in desktop view
interface NavItemProps {
  to: string;
  icon: React.ReactNode;
  label: string;
  isCollapsed?: boolean;
  badge?: string;
}

const NavItem: React.FC<NavItemProps> = ({ 
  to, 
  icon, 
  label, 
  isCollapsed = false,
  badge
}) => {
  return (
    <NavLink
      to={to}
      title={isCollapsed ? label : undefined}
      className={({ isActive }) =>
        `flex items-center ${
          isCollapsed ? 'justify-center p-2.5 rounded-xl' : 'justify-start py-2 px-3 rounded-xl'
        } ${
          isActive 
            ? 'text-emerald-400 font-bold bg-slate-800 text-white shadow-xs border-r-2 border-emerald-400' 
            : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/70'
        } transition-all`
      }
    >
      <div className="shrink-0">{icon}</div>
      {!isCollapsed && (
        <div className="flex items-center justify-between flex-1 min-w-0 mr-2.5">
          <span className="hidden md:inline text-xs font-medium whitespace-nowrap truncate">{label}</span>
          {badge && (
            <span className="text-[9px] bg-slate-800/90 text-slate-300 px-1.5 py-0.5 rounded mr-1 truncate border border-slate-700">
              {badge}
            </span>
          )}
        </div>
      )}
    </NavLink>
  );
};

// Mobile NavItem: strictly renders label once for bottom mobile bar (Requirement 5)
interface MobileNavItemProps {
  to: string;
  icon: React.ReactNode;
  label: string;
}

const MobileNavItem: React.FC<MobileNavItemProps> = ({ to, icon, label }) => {
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        `flex flex-col items-center justify-center py-1 px-1.5 ${
          isActive 
            ? 'text-emerald-400 font-bold' 
            : 'text-slate-400 hover:text-slate-200'
        } transition-all`
      }
    >
      <div className="shrink-0">{icon}</div>
      <span className="text-[10px] mt-0.5 font-medium whitespace-nowrap truncate">{label}</span>
    </NavLink>
  );
};

export default Layout;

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
  FolderOpen,
  LayoutGrid,
  Terminal,
  X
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
import { getSession, canAccess, type AppPermission } from '../services/auth';
import { isGlassEnvironment } from '../utils/themeManager';

const MENU_PERMISSION_MAP: Record<string, AppPermission> = {
  dashboard: 'dashboard',
  properties: 'properties',
  board: 'properties',
  customers: 'customers',
  contracts: 'contracts',
  smartMatching: 'properties',
  accounting: 'finance',
  reports: 'reports',
  correspondence: 'correspondence',
  agents: 'users',
  settings: 'settings',
  backup: 'settings',
  devAi: 'developer'
};

const Layout = () => {
  const settings = useLiveQuery(() => db.settings.get(1));
  const agencyName = settings?.agencyName || 'سامانه جامع املاک';
  const location = useLocation();

  // Sidebar collapse state
  const [isCollapsed, setIsCollapsed] = useState<boolean>(() => {
    return localStorage.getItem('sidebar_collapsed') === 'true';
  });

  // Accordion state for grouped menus
  const [isDashboardOpen, setIsDashboardOpen] = useState(true);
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
      case 'LayoutGrid': return <LayoutGrid {...props} className="text-amber-400" />;
      case 'Sparkles': return <Sparkles {...props} className="text-purple-400" />;
      case 'BarChart3': return <BarChart3 {...props} className="text-rose-400" />;
      case 'Mail': return <Mail {...props} className="text-violet-400" />;
      case 'Database': return <Database {...props} className="text-blue-400" />;
      case 'Info': return <Info {...props} className="text-teal-400" />;
      case 'Settings': return <Settings {...props} />;
      case 'Terminal': return <Terminal {...props} className="text-indigo-400" />;
      case 'HelpCircle': return <HelpCircle {...props} />;
      default: return <Building2 {...props} />;
    }
  };

  const session = getSession();
  const userRole = session?.role || 'agent';

  // Filter visible menu items by settings visibility AND user role permission
  const visibleMenuItems = ALL_MENU_ITEMS.filter(item => {
    if (!isMenuVisible(item.id, settings?.menuVisibility)) return false;
    const requiredPermission = MENU_PERMISSION_MAP[item.id];
    if (requiredPermission && !canAccess(userRole, requiredPermission)) {
      return false;
    }
    return true;
  });

  // Requirement 5: "گزارش و آمار معاملات در زیر مجموعه داشبورد قرار گیرد"
  const dashboardGroupItems = visibleMenuItems.filter(i => 
    ['dashboard', 'reports'].includes(i.id)
  );

  // Requirement 4 & 7: "تطبیق هوشمند در زیر مجموعه املاک و فایل قرار گیرد" و منوی تابلو
  const dealsGroupItems = visibleMenuItems.filter(i => 
    ['properties', 'board', 'smartMatching', 'customers', 'contracts'].includes(i.id)
  );

  // Requirement: حسابداری و دفاتر مالی
  const financeGroupItems = visibleMenuItems.filter(i => 
    ['accounting'].includes(i.id)
  );

  const middleStandaloneItems = visibleMenuItems.filter(i => 
    ['correspondence', 'agents'].includes(i.id)
  );

  // About is moved exclusively into Help page (/help?tab=about) per user request
  const bottomSystemItems = visibleMenuItems.filter(i => 
    ['devAi', 'backup', 'settings', 'help'].includes(i.id)
  );

  // Transition effect and layout options from settings
  const transitionEffect = settings?.pageTransitionEffect || 'fade';
  
  // Requirement: امکان تغییر منو پایین به منوی کشویی چپ و یا منوی کشویی راست و یا منوی بالا
  const navLayout: 'bottom' | 'drawer_left' | 'drawer_right' | 'top' = 
    settings?.navLayout || 
    (settings?.mobileNavPosition === 'top' ? 'top' : (settings?.menuPosition === 'left' ? 'drawer_left' : 'drawer_right'));

  const menuPosition = navLayout === 'drawer_left' ? 'left' : (settings?.menuPosition || 'right');
  const showTopHeader = settings?.showTopHeader !== false;
  const showBottomNav = (settings?.showBottomNav !== false || navLayout === 'bottom') && navLayout !== 'top';
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const isGlassMode = isGlassEnvironment(settings);
  const isGradientMode = settings?.themeEffect === 'gradient';

  return (
    <div 
      className={`flex h-screen ${
        isGlassMode || isGradientMode ? 'bg-transparent' : 'bg-slate-50'
      } ${settings?.darkMode ? 'text-slate-100' : 'text-slate-900'} font-sans overflow-hidden ${
        menuPosition === 'left' ? 'flex-row-reverse' : 'flex-row'
      }`} 
      dir="rtl"
    >
      {/* Seasonal Ambient Effect - Strictly 10 seconds duration with manual off option */}
      <SeasonalEffect 
        seasonTheme={settings?.seasonTheme || 'auto'} 
        enabled={settings?.seasonalEffectEnabled !== false}
        durationSeconds={settings?.seasonalEffectDuration || 10}
      />

      {/* Cheque Due In-App Notification Modal on Entry */}
      <ChequeDueNotificationModal />

      {/* Side Navigation (Desktop) */}
      <aside 
        className={`hidden md:flex flex-col text-white shadow-xl z-20 shrink-0 transition-all duration-300 ${
          isGlassMode
            ? 'bg-slate-900/72 backdrop-blur-2xl border-white/15'
            : 'bg-slate-900 border-slate-800'
        } ${
          isCollapsed ? 'w-20' : 'w-64'
        } ${menuPosition === 'left' ? 'border-r' : 'border-l'}`}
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
          
          {/* Group 1: داشبورد و آمار معاملات (Requirement 5: گزارش و آمار معاملات در زیر مجموعه داشبورد) */}
          {dashboardGroupItems.length > 0 && (
            <div className="mt-0.5">
              {!isCollapsed ? (
                <div>
                  <button
                    type="button"
                    onClick={() => setIsDashboardOpen(!isDashboardOpen)}
                    className="w-full flex items-center justify-between px-3 py-1.5 text-[11px] font-bold text-slate-400 hover:text-slate-200 transition-colors rounded-lg"
                  >
                    <span className="flex items-center gap-1.5">
                      <LayoutDashboard size={14} className="text-emerald-400" />
                      <span>داشبورد و گزارش‌ها</span>
                    </span>
                    <ChevronDown size={14} className={`transform transition-transform ${isDashboardOpen ? 'rotate-180' : ''}`} />
                  </button>
                  {isDashboardOpen && (
                    <div className="space-y-0.5 mt-0.5 pr-2 border-r-2 border-slate-800">
                      {dashboardGroupItems.map(item => (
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
                <div className="space-y-1">
                  {dashboardGroupItems.map(item => (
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

          {/* Group 2: املاک و فایل‌ها (Requirement 4: تطبیق هوشمند در زیر مجموعه املاک و فایل) */}
          {dealsGroupItems.length > 0 && (
            <div className="mt-1 pt-1 border-t border-slate-800/80">
              {!isCollapsed ? (
                <div>
                  <button
                    type="button"
                    onClick={() => setIsDealsOpen(!isDealsOpen)}
                    className="w-full flex items-center justify-between px-3 py-1.5 text-[11px] font-bold text-slate-400 hover:text-slate-200 transition-colors rounded-lg"
                  >
                    <span className="flex items-center gap-1.5">
                      <Building2 size={14} className="text-sky-400" />
                      <span>املاک، فایل‌ها و تطبیق هوشمند</span>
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
                          badge={item.id === 'smartMatching' ? 'هوشمند' : item.id === 'board' ? 'تابلو' : undefined}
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

          {/* Group 3: حسابداری و مالی */}
          {financeGroupItems.length > 0 && (
            <div className="mt-1 pt-1 border-t border-slate-800/80">
              {!isCollapsed ? (
                <div>
                  <button
                    type="button"
                    onClick={() => setIsFinanceOpen(!isFinanceOpen)}
                    className="w-full flex items-center justify-between px-3 py-1.5 text-[11px] font-bold text-slate-400 hover:text-slate-200 transition-colors rounded-lg"
                  >
                    <span className="flex items-center gap-1.5">
                      <Landmark size={14} className="text-emerald-400" />
                      <span>حسابداری و چک‌ها</span>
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

        {/* Quick Customization Toolbar: Menu Visibility & Font Manager */}
        <div className="px-2.5 py-2 border-t border-slate-800/80 bg-slate-950/40 flex flex-col gap-1.5 text-xs">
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
        
        {/* Top Header with Live Persian Date & Clock across all devices (Requirement 2: قابلیت نمایش و عدم نمایش) */}
        {showTopHeader ? (
          <TopHeader 
            onOpenFontModal={() => setIsFontModalOpen(true)}
            onOpenMenuModal={() => setIsMenuModalOpen(true)}
            onHide={() => db.settings.update(1, { showTopHeader: false })}
            onToggleDrawer={() => setIsDrawerOpen(prev => !prev)}
            drawerSide={navLayout === 'drawer_left' ? 'left' : 'right'}
          />
        ) : (
          <div className="bg-slate-900 text-white px-3 sm:px-5 py-1.5 flex items-center justify-between text-xs border-b border-slate-800 transition-all z-10">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
              <span className="font-bold text-slate-200">{agencyName}</span>
              <span className="text-slate-500">|</span>
              <span className="text-slate-400 text-[11px] hidden sm:inline">منوی بالایی پنهان شده است</span>
            </div>
            <div className="flex items-center gap-2">
              {(navLayout === 'drawer_left' || navLayout === 'drawer_right') && (
                <button
                  type="button"
                  onClick={() => setIsDrawerOpen(true)}
                  className="flex items-center gap-1.5 px-3 py-1 bg-slate-800 hover:bg-slate-700 text-emerald-400 rounded-xl text-xs font-bold transition-all border border-slate-700 cursor-pointer"
                >
                  <Menu size={13} />
                  <span>منوی کشویی</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => db.settings.update(1, { showTopHeader: true })}
                className="flex items-center gap-1.5 px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
                title="نمایش مجدد منوی بالایی"
              >
                <Eye size={13} />
                <span>نمایش منوی بالایی</span>
              </button>
            </div>
          </div>
        )}

        {/* Requirement 4: منوی بالا (نوار ناوبری افقی بالای صفحه زیر هدر) */}
        {navLayout === 'top' && (
          <nav className={`${isGlassMode ? 'bg-slate-900/70 backdrop-blur-2xl border-white/15' : 'bg-slate-900/95 backdrop-blur-md border-slate-800'} border-b shadow-md px-3 py-2 flex items-center gap-1.5 overflow-x-auto scrollbar-none z-20 shrink-0`}>
            {visibleMenuItems.map((item) => {
              const isActive = location.pathname === item.path;
              return (
                <Link
                  key={item.id}
                  to={item.path}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
                    isActive
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800/80'
                  }`}
                >
                  {getMenuIcon(item.iconName, isActive ? 'text-white' : item.color, 15)}
                  <span>{item.label}</span>
                </Link>
              );
            })}
            <button
              type="button"
              onClick={() => setIsMenuModalOpen(true)}
              className="px-2.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1 text-purple-300 hover:text-white hover:bg-slate-800/80 border border-purple-500/30 whitespace-nowrap shrink-0 mr-auto cursor-pointer"
              title="تنظیم منوها"
            >
              <Sliders size={14} />
              <span>منوها</span>
            </button>
          </nav>
        )}

        {/* Page Content with Configurable Page Transition Effects */}
        <main className={`flex-1 overflow-y-auto p-3 sm:p-5 relative ${
          showBottomNav && navLayout === 'bottom' ? 'pb-24' : 'pb-6 pt-3 md:pt-5'
        }`}>
          <div 
            key={location.pathname}
            className={`max-w-7xl mx-auto h-full page-transition-${transitionEffect}`}
          >
            <Outlet />
          </div>
        </main>

        {/* Requirement 4: منوی پایین (Bottom Navigation Bar) */}
        {showBottomNav && navLayout === 'bottom' && (
          <nav className={`fixed bottom-0 left-0 right-0 ${isGlassMode ? 'bg-slate-900/72 backdrop-blur-2xl border-white/15' : 'bg-slate-900/95 backdrop-blur-md border-slate-800'} border-t shadow-2xl flex justify-around items-center z-30 py-1.5 px-1`}>
            {visibleMenuItems.slice(0, 6).map((item) => (
              <MobileNavItem 
                key={item.id} 
                to={item.path} 
                icon={getMenuIcon(item.iconName, item.color, 18)} 
                label={item.label}
              />
            ))}
            <button
              type="button"
              onClick={() => setIsDrawerOpen(true)}
              className="flex flex-col items-center justify-center py-1 px-1.5 text-slate-400 hover:text-purple-300 transition-colors cursor-pointer"
              title="سایر منوها و امکانات"
            >
              <LayoutGrid size={18} className="text-purple-400" />
              <span className="text-[10px] mt-0.5 whitespace-nowrap font-medium">سایر منوها</span>
            </button>
          </nav>
        )}
      </div>

      {/* Requirement 4: منوی کشویی چپ و منوی کشویی راست (Sliding Off-Canvas Drawer) */}
      {(isDrawerOpen || navLayout === 'drawer_left' || navLayout === 'drawer_right') && (
        <>
          {/* Backdrop Overlay */}
          {isDrawerOpen && (
            <div 
              className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs z-50 transition-opacity animate-fade-in"
              onClick={() => setIsDrawerOpen(false)}
            />
          )}

          {/* Sliding Drawer Container */}
          <div 
            className={`fixed top-0 bottom-0 w-72 max-w-[85vw] ${isGlassMode ? 'bg-slate-900/75 backdrop-blur-2xl border-white/15' : 'bg-slate-900 border-slate-800'} text-white shadow-2xl z-50 flex flex-col transition-transform duration-300 ease-in-out ${
              navLayout === 'drawer_left'
                ? `left-0 border-r ${isDrawerOpen ? 'translate-x-0' : '-translate-x-full'}`
                : `right-0 border-l ${isDrawerOpen ? 'translate-x-0' : 'translate-x-full'}`
            }`}
          >
            {/* Drawer Header */}
            <div className="p-4 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 bg-emerald-600 rounded-xl flex items-center justify-center font-bold text-white shadow-xs">
                  {agencyName.charAt(0)}
                </div>
                <div className="truncate">
                  <h3 className="font-bold text-sm text-white truncate max-w-[150px]">{agencyName}</h3>
                  <span className="text-[10px] text-emerald-400 font-bold">
                    {navLayout === 'drawer_left' ? 'منوی کشویی چپ' : 'منوی کشویی راست'}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsDrawerOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                title="بستن منو"
              >
                <X size={18} />
              </button>
            </div>

            {/* Drawer Navigation List */}
            <nav className="flex-1 overflow-y-auto p-3 space-y-1 text-xs">
              {visibleMenuItems.map((item) => {
                const isActive = location.pathname === item.path;
                return (
                  <Link
                    key={item.id}
                    to={item.path}
                    onClick={() => setIsDrawerOpen(false)}
                    className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl font-bold transition-all ${
                      isActive
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'text-slate-300 hover:text-white hover:bg-slate-800/80'
                    }`}
                  >
                    {getMenuIcon(item.iconName, isActive ? 'text-white' : item.color, 18)}
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>

            {/* Drawer Footer Actions */}
            <div className="p-3 border-t border-slate-800 bg-slate-950/60 flex items-center justify-between text-xs">
              <button
                type="button"
                onClick={() => {
                  setIsDrawerOpen(false);
                  setIsMenuModalOpen(true);
                }}
                className="flex items-center gap-1.5 text-purple-300 hover:text-purple-200 transition-colors cursor-pointer"
              >
                <Sliders size={14} />
                <span>پنهان/نمایش منوها</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsDrawerOpen(false);
                  setIsFontModalOpen(true);
                }}
                className="flex items-center gap-1.5 text-emerald-300 hover:text-emerald-200 transition-colors cursor-pointer"
              >
                <Type size={14} />
                <span>فونت‌ها</span>
              </button>
            </div>
          </div>
        </>
      )}

      {/* Floating Trigger Button for Drawer (when drawer is closed) */}
      {(navLayout === 'drawer_left' || navLayout === 'drawer_right') && !isDrawerOpen && (
        <button
          type="button"
          onClick={() => setIsDrawerOpen(true)}
          className={`fixed bottom-5 z-40 p-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl shadow-xl flex items-center gap-2 cursor-pointer transition-all hover:scale-105 active:scale-95 ${
            navLayout === 'drawer_left' ? 'left-5' : 'right-5'
          }`}
          title={navLayout === 'drawer_left' ? 'باز کردن منوی کشویی چپ' : 'باز کردن منوی کشویی راست'}
        >
          <Menu size={20} />
          <span className="text-xs font-black hidden sm:inline">
            {navLayout === 'drawer_left' ? 'منوی کشویی چپ' : 'منوی کشویی راست'}
          </span>
        </button>
      )}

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

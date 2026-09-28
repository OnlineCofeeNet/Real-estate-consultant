import { useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';

export interface ShortcutDefinition {
  id: string;
  defaultKey: string; // e.g. "ctrl+n"
  title: string;
  category: 'navigation' | 'actions' | 'system';
  description: string;
}

export const DEFAULT_SHORTCUTS: ShortcutDefinition[] = [
  { id: 'new_contract', defaultKey: 'ctrl+n', title: 'ثبت قرارداد جدید', category: 'actions', description: 'انتقال سریع به صفحه ثبت قرارداد و فاکتور' },
  { id: 'search_quick', defaultKey: 'ctrl+f', title: 'جستجو در سامانه', category: 'actions', description: 'تمرکز بر کادر جستجو یا باز کردن پنل جستجوی سراسری' },
  { id: 'shortcuts_help', defaultKey: 'ctrl+k', title: 'راهنمای کلیدهای میانبر', category: 'system', description: 'نمایش پنجره کلیدهای میانبر و سفارشی‌سازی' },
  { id: 'nav_dashboard', defaultKey: 'alt+d', title: 'رفتن به داشبورد', category: 'navigation', description: 'هدایت به صفحه اصلی و خلاصه آمار' },
  { id: 'nav_properties', defaultKey: 'alt+p', title: 'املاک و فایل‌ها', category: 'navigation', description: 'مشاهده لیست املاک و بایگانی فایل‌ها' },
  { id: 'nav_contracts', defaultKey: 'alt+c', title: 'قراردادها و فاکتورها', category: 'navigation', description: 'مشاهده فهرست قراردادهای رسمی' },
  { id: 'nav_customers', defaultKey: 'alt+u', title: 'مشتریان و متقاضیان', category: 'navigation', description: 'مشاهده بانک اطلاعات مشتریان' },
  { id: 'nav_accounting', defaultKey: 'alt+a', title: 'حسابداری و چک‌ها', category: 'navigation', description: 'ورود به بخش دفاتر مالی و وضعیت چک‌ها' },
  { id: 'nav_correspondence', defaultKey: 'alt+m', title: 'مکاتبات و نامه‌نگاری', category: 'navigation', description: 'ورود به دبیرخانه و صدور نامه‌های رسمی' },
  { id: 'nav_smart_matching', defaultKey: 'alt+s', title: 'تطبیق هوشمند', category: 'navigation', description: 'تطبیق خودکار نیاز متقاضیان با فایل‌ها' },
  { id: 'toggle_sidebar', defaultKey: 'ctrl+b', title: 'تغییر وضعیت منو (جمع/باز)', category: 'system', description: 'باز و بسته کردن نوار کناری برنامه' }
];

export function getEffectiveShortcut(id: string): string {
  try {
    const saved = localStorage.getItem('app_custom_shortcuts');
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed[id]) return parsed[id].toLowerCase();
    }
  } catch {}
  const def = DEFAULT_SHORTCUTS.find(s => s.id === id);
  return def ? def.defaultKey.toLowerCase() : '';
}

export function saveCustomShortcut(id: string, newKey: string) {
  try {
    let current: Record<string, string> = {};
    const saved = localStorage.getItem('app_custom_shortcuts');
    if (saved) current = JSON.parse(saved);
    current[id] = newKey.toLowerCase();
    localStorage.setItem('app_custom_shortcuts', JSON.stringify(current));
  } catch (e) {
    console.error('Error saving custom shortcut:', e);
  }
}

export function resetAllShortcuts() {
  localStorage.removeItem('app_custom_shortcuts');
}

interface UseKeyboardShortcutsProps {
  onOpenShortcutsModal?: () => void;
  onToggleSidebar?: () => void;
}

export function useKeyboardShortcuts({
  onOpenShortcutsModal,
  onToggleSidebar
}: UseKeyboardShortcutsProps = {}) {
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't trigger action shortcuts while actively typing in input/textarea/select unless it's Ctrl+K or Esc
      const activeTag = (document.activeElement?.tagName || '').toLowerCase();
      const isInputFocused = activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select';

      // Build key combo string
      const parts: string[] = [];
      if (e.ctrlKey || e.metaKey) parts.push('ctrl');
      if (e.altKey) parts.push('alt');
      if (e.shiftKey) parts.push('shift');
      
      const keyName = e.key.toLowerCase();
      if (!['control', 'alt', 'shift', 'meta'].includes(keyName)) {
        parts.push(keyName);
      }

      const combo = parts.join('+');

      // Esc closes focused element
      if (keyName === 'escape') {
        if (isInputFocused && document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
        return;
      }

      // Check shortcuts
      if (combo === getEffectiveShortcut('shortcuts_help')) {
        e.preventDefault();
        onOpenShortcutsModal?.();
        return;
      }

      if (combo === getEffectiveShortcut('new_contract')) {
        e.preventDefault();
        navigate('/contracts?action=new');
        return;
      }

      if (combo === getEffectiveShortcut('search_quick')) {
        e.preventDefault();
        // Focus first search input on current page or navigate
        const searchInput = document.querySelector('input[type="search"], input[placeholder*="جستجو"]') as HTMLInputElement;
        if (searchInput) {
          searchInput.focus();
          searchInput.select();
        }
        return;
      }

      if (combo === getEffectiveShortcut('toggle_sidebar')) {
        e.preventDefault();
        onToggleSidebar?.();
        return;
      }

      if (combo === getEffectiveShortcut('nav_dashboard')) {
        e.preventDefault();
        navigate('/');
        return;
      }

      if (combo === getEffectiveShortcut('nav_properties')) {
        e.preventDefault();
        navigate('/properties');
        return;
      }

      if (combo === getEffectiveShortcut('nav_contracts')) {
        e.preventDefault();
        navigate('/contracts');
        return;
      }

      if (combo === getEffectiveShortcut('nav_customers')) {
        e.preventDefault();
        navigate('/customers');
        return;
      }

      if (combo === getEffectiveShortcut('nav_accounting')) {
        e.preventDefault();
        navigate('/accounting');
        return;
      }

      if (combo === getEffectiveShortcut('nav_correspondence')) {
        e.preventDefault();
        navigate('/correspondence');
        return;
      }

      if (combo === getEffectiveShortcut('nav_smart_matching')) {
        e.preventDefault();
        navigate('/smart-matching');
        return;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [navigate, location, onOpenShortcutsModal, onToggleSidebar]);
}

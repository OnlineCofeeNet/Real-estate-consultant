import type { Settings } from '../types';

export function isGlassEnvironment(settings?: Partial<Settings> | null): boolean {
  if (!settings) return false;
  return settings.themeEffect === 'glass' || settings.theme === 'glass';
}

export function applyThemeClasses(settings?: Partial<Settings> | null): void {
  if (typeof document === 'undefined') return;

  const theme = settings?.theme || 'blue';
  const effectiveTheme = theme === 'glass' ? 'blue' : theme;
  const isGlass = isGlassEnvironment(settings);
  const effect = isGlass ? 'glass' : (settings?.themeEffect || 'none');
  const buttonStyle = settings?.buttonStyle || (isGlass ? 'glass' : 'default');
  const glassIntensity = settings?.glassIntensity || 'medium';
  const font = settings?.font || 'vazirmatn';
  const fontSize = settings?.fontSize || 'normal';
  const darkMode = Boolean(settings?.darkMode);

  const classes = [
    `${effectiveTheme}-theme`,
    theme === 'glass' ? 'glass-theme' : '',
    `effect-${effect}`,
    `btn-style-${buttonStyle}`,
    isGlass ? `glass-intensity-${glassIntensity}` : '',
    `${font}-font`,
    `font-size-${fontSize}`,
    darkMode ? 'dark-mode' : ''
  ].filter(Boolean);

  document.body.className = classes.join(' ');
}

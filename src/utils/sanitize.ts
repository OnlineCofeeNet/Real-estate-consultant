import React from 'react';
import DOMPurify from 'dompurify';

const SAFE_URL_PROTOCOLS = new Set(['http:', 'https:', 'blob:']);
const SAFE_DATA_IMAGE_RE = /^data:image\/(?:png|jpeg|jpg|gif|webp);base64,[A-Za-z0-9+/=]+$/i;
const SAFE_DATA_FONT_RE = /^data:(?:font\/(?:woff2?|ttf|otf|sfnt)|application\/(?:font-woff2?|x-font-(?:ttf|woff|otf)|vnd\.ms-fontobject));base64,[A-Za-z0-9+/=]+$/i;

/**
 * Sanitize untrusted HTML strictly with DOMPurify before rendering.
 */
export function sanitizeHtml(dirtyHtml: string | undefined | null): string {
  if (!dirtyHtml) return '';
  return DOMPurify.sanitize(String(dirtyHtml), {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'form', 'input', 'button', 'meta', 'link', 'base'],
    FORBID_ATTR: [
      'onerror',
      'onload',
      'onclick',
      'onmouseover',
      'onfocus',
      'onblur',
      'onchange',
      'onsubmit',
      'srcdoc',
      'formaction'
    ],
    ALLOW_DATA_ATTR: false
  });
}

/**
 * Escape plain text for contexts where literal characters must appear as text.
 */
export function escapeHtml(text: string | undefined | null): string {
  if (!text) return '';
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Validate URL against safe protocols (blocks javascript:, vbscript:, data:text/html, etc.)
 */
export function sanitizeUrl(rawUrl: string | undefined | null, allowDataFont = false): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  if (SAFE_DATA_IMAGE_RE.test(trimmed)) return trimmed;
  if (allowDataFont && SAFE_DATA_FONT_RE.test(trimmed)) return trimmed;

  try {
    const parsed = new URL(trimmed, typeof window !== 'undefined' ? window.location.origin : 'https://localhost');
    if (SAFE_URL_PROTOCOLS.has(parsed.protocol)) {
      return parsed.href;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Sanitize CSS identifier / font family name against CSS injection.
 */
export function sanitizeCssIdentifier(value: string | undefined | null): string {
  if (!value) return 'CustomFont';
  return String(value)
    .replace(/['"`\\;{}()<>:/\r\n]/g, '')
    .trim()
    .slice(0, 64) || 'CustomFont';
}

interface SafeHtmlProps {
  html: string;
  className?: string;
  as?: 'div' | 'span' | 'article' | 'section';
}

/**
 * Safe HTML renderer backed by DOMPurify.
 */
export const SafeHtml: React.FC<SafeHtmlProps> = ({ html, className, as: Tag = 'div' }) => {
  const clean = React.useMemo(() => sanitizeHtml(html), [html]);
  return React.createElement(Tag, {
    className,
    dangerouslySetInnerHTML: { __html: clean }
  });
};

import { db } from '../db/db';
import type { AgentProfile } from '../types';

export interface ActiveUserState {
  role: 'manager' | 'agent';
  agentId?: string;
  agentName?: string;
  agentPhone?: string;
}

const STORAGE_KEY = 'active_real_estate_user_role';

export const DEFAULT_AGENTS_SEED: AgentProfile[] = [
  {
    id: 'agent-1',
    fullName: 'مهندس آرش سرمدی',
    firstName: 'آرش',
    lastName: 'سرمدی',
    phone: '09123456789',
    guildCode: 'A-10492',
    description: 'مباشر تخصصی املاک مسکونی و آپارتمان',
    commissionPercent: 35,
    status: 'active',
    createdAt: Date.now() - 30 * 86400000
  },
  {
    id: 'agent-2',
    fullName: 'خانم سارا کاظمی',
    firstName: 'سارا',
    lastName: 'کاظمی',
    phone: '09129876543',
    guildCode: 'A-10884',
    description: 'مباشر املاک تجاری، مغازه و اداری',
    commissionPercent: 40,
    status: 'active',
    createdAt: Date.now() - 20 * 86400000
  },
  {
    id: 'agent-3',
    fullName: 'آقای کامران فرهمند',
    firstName: 'کامران',
    lastName: 'فرهمند',
    phone: '09121112233',
    guildCode: 'A-11029',
    description: 'مباشر اراضی، کارخانه، کارگاه و انبار',
    commissionPercent: 30,
    status: 'active',
    createdAt: Date.now() - 15 * 86400000
  }
];

export function getActiveUser(): ActiveUserState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && (parsed.role === 'manager' || parsed.role === 'agent')) {
        return parsed;
      }
    }
  } catch {
    /* fallback to default manager */
  }

  return {
    role: 'manager',
    agentName: 'مدیریت نرم‌افزار',
  };
}

export function setActiveUser(state: ActiveUserState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    window.dispatchEvent(new CustomEvent('active_user_changed', { detail: state }));
  } catch (e) {
    console.error('Failed to save active user', e);
  }
}

export async function ensureDefaultAgents(): Promise<AgentProfile[]> {
  try {
    const settings = await db.settings.get(1);
    if (!settings) return DEFAULT_AGENTS_SEED;

    if (!settings.agents || settings.agents.length === 0) {
      await db.settings.update(1, { agents: DEFAULT_AGENTS_SEED });
      return DEFAULT_AGENTS_SEED;
    }

    return settings.agents;
  } catch {
    return DEFAULT_AGENTS_SEED;
  }
}

import React, { useState } from 'react';
import { db } from '../db/db';
import { 
  MessageSquare, X, Plus, Trash2, Clock, 
  Send, UserCheck, Users, Copy, Check 
} from 'lucide-react';
import type { NoteItem, Customer, AgentProfile } from '../types';
import { toPersianDigits } from '../utils/format';
import moment from 'moment-jalaali';
import toast from 'react-hot-toast';

interface NotesModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetType: 'customer' | 'agent';
  targetId: number | string;
  targetName: string;
  notes: NoteItem[];
  onNotesUpdated?: (updatedNotes: NoteItem[]) => void;
}

export const NotesModal: React.FC<NotesModalProps> = ({
  isOpen,
  onClose,
  targetType,
  targetId,
  targetName,
  notes = [],
  onNotesUpdated
}) => {
  const [newNoteText, setNewNoteText] = useState('');
  const [saving, setSaving] = useState(false);

  if (!isOpen) return null;

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNoteText.trim()) return;

    setSaving(true);
    const newNote: NoteItem = {
      id: String(Date.now()),
      text: newNoteText.trim(),
      createdAt: Date.now(),
      authorName: 'مدیر سیستم'
    };

    const updated = [newNote, ...notes];

    try {
      if (targetType === 'customer') {
        await db.customers.update(Number(targetId), {
          notes: updated,
          updatedAt: Date.now()
        });
      } else {
        // Agent note update inside settings.agents
        const s = await db.settings.get(1);
        if (s && s.agents) {
          const updatedAgents = s.agents.map(a => {
            if (a.id === targetId || a.fullName === targetId) {
              return { ...a, notes: updated, updatedAt: Date.now() };
            }
            return a;
          });
          await db.settings.update(1, { agents: updatedAgents, updatedAt: Date.now() });
        }
      }

      setNewNoteText('');
      if (onNotesUpdated) onNotesUpdated(updated);
      toast.success('یادداشت جدید با موفقیت ثبت شد');
    } catch {
      toast.error('خطا در ثبت یادداشت');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteNote = async (noteId: string) => {
    const updated = notes.filter(n => n.id !== noteId);
    try {
      if (targetType === 'customer') {
        await db.customers.update(Number(targetId), {
          notes: updated,
          updatedAt: Date.now()
        });
      } else {
        const s = await db.settings.get(1);
        if (s && s.agents) {
          const updatedAgents = s.agents.map(a => {
            if (a.id === targetId || a.fullName === targetId) {
              return { ...a, notes: updated, updatedAt: Date.now() };
            }
            return a;
          });
          await db.settings.update(1, { agents: updatedAgents, updatedAt: Date.now() });
        }
      }
      if (onNotesUpdated) onNotesUpdated(updated);
      toast.success('یادداشت حذف شد');
    } catch {
      toast.error('خطا در حذف یادداشت');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto" dir="rtl">
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden animate-in fade-in zoom-in-95 duration-150 flex flex-col max-h-[85vh]">
        {/* Header */}
        <div className="bg-gradient-to-l from-slate-800 to-slate-900 text-white p-4.5 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center text-amber-400">
              <MessageSquare size={18} />
            </div>
            <div>
              <h2 className="font-bold text-sm">
                یادداشت‌های {targetType === 'customer' ? 'مشتری' : 'مباشر / مشاور'}: {targetName}
              </h2>
              <p className="text-[11px] text-slate-300">
                ثبت تاریخچه مذاکرات، نکات اختصاصی و پیگیری‌ها
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        {/* New Note Form */}
        <form onSubmit={handleAddNote} className="p-4 border-b border-slate-100 bg-slate-50/70 shrink-0">
          <label className="block text-xs font-bold text-slate-700 mb-1.5">ثبت یادداشت جدید:</label>
          <div className="flex gap-2">
            <textarea
              value={newNoteText}
              onChange={(e) => setNewNoteText(e.target.value)}
              placeholder="نکات پیگیری، ترجیحات مشتری، توافقات کمیسیون..."
              rows={2}
              className="flex-1 bg-white border border-slate-200 rounded-xl p-2.5 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              required
            />
            <button
              type="submit"
              disabled={saving || !newNoteText.trim()}
              className="px-3 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl flex items-center justify-center gap-1 text-xs shadow-sm disabled:opacity-50 shrink-0 self-end cursor-pointer"
            >
              <Send size={14} />
              <span>ثبت</span>
            </button>
          </div>
        </form>

        {/* Notes List */}
        <div className="p-4 overflow-y-auto space-y-2.5 flex-1 text-xs">
          {notes.length === 0 ? (
            <div className="py-8 text-center text-slate-400 space-y-1">
              <MessageSquare size={28} className="mx-auto text-slate-300" />
              <p className="font-medium">هنوز هیچ یادداشتی برای این شخص ثبت نشده است.</p>
              <p className="text-[11px] text-slate-400">یادداشت‌های ثبت‌شده فقط برای کادر مدیریت دفتر قابل مشاهده هستند.</p>
            </div>
          ) : (
            notes.map((n) => {
              const dateStr = moment(n.createdAt).format('jYYYY/jMM/jDD - HH:mm');
              return (
                <div key={n.id} className="bg-slate-50 border border-slate-200/80 rounded-2xl p-3 space-y-1.5 hover:border-slate-300 transition-colors">
                  <div className="flex items-center justify-between text-[10px] text-slate-500 border-b border-slate-200/60 pb-1">
                    <span className="flex items-center gap-1 font-mono">
                      <Clock size={11} /> {toPersianDigits(dateStr)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeleteNote(n.id)}
                      className="text-slate-400 hover:text-rose-500 p-0.5 rounded transition-colors"
                      title="حذف این یادداشت"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                  <p className="text-slate-800 leading-relaxed whitespace-pre-wrap">{n.text}</p>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="bg-slate-50 p-3 border-t border-slate-100 flex items-center justify-between shrink-0 text-xs">
          <span className="text-[11px] text-slate-500">
            تعداد کل: <strong>{toPersianDigits(notes.length)}</strong> یادداشت
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 font-bold"
          >
            بستن
          </button>
        </div>
      </div>
    </div>
  );
};

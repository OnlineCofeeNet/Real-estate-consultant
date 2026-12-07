import React, { useState, useEffect } from 'react';
import { db, useLiveQuery } from '../db/db';
import { createUserByAdmin, updateServerUserRole, fetchServerUsers, formatAuthError } from '../services/auth';
import { UserPlus, X } from 'lucide-react';
import { Shield, ShieldAlert, Check, UserCheck, Search, ShieldCheck, RefreshCw } from 'lucide-react';
import type { AuthUser, UserRole } from '../types';
import { useDebounce } from '../hooks/useDebounce';
import { useSubmitLock } from '../hooks/useSubmitLock';
import toast from 'react-hot-toast';

export default function Users() {
  const users = useLiveQuery(() => db.users.toArray()) || [];
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const { isLocked, runWithLock } = useSubmitLock();
  const [showAddModal, setShowAddModal] = useState(false);
  const [newUser, setNewUser] = useState({ username: '', password: '', email: '', phone: '', role: 'agent' });
  const [syncing, setSyncing] = useState(false);

  const syncUsersFromServer = async () => {
    try {
      setSyncing(true);
      const serverUsers = await fetchServerUsers();
      for (const su of serverUsers) {
        const existing = await db.users.where('username').equals(su.username).first();
        if (existing) {
          await db.users.update(existing.id!, {
            role: su.role,
            phone: su.phone || existing.phone,
            email: su.email || existing.email,
            lastLoginAt: su.lastLoginAt || existing.lastLoginAt
          });
        } else {
          await db.users.add({
            id: su.id,
            username: su.username,
            role: su.role,
            phone: su.phone,
            email: su.email,
            passwordHash: '',
            salt: '',
            createdAt: su.createdAt || Date.now(),
            lastLoginAt: su.lastLoginAt
          });
        }
      }
    } catch {
      // Offline fallback
    } finally {
      setSyncing(false);
    }
  };

  useEffect(() => {
    syncUsersFromServer();
  }, []);

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    await runWithLock('add-user', async () => {
      try {
        await createUserByAdmin(newUser.username.trim(), newUser.password, newUser.email.trim(), newUser.phone.trim(), newUser.role);
        toast.success('کاربر با موفقیت اضافه شد');
        setShowAddModal(false);
        setNewUser({ username: '', password: '', email: '', phone: '', role: 'agent' });
        await syncUsersFromServer();
      } catch(err: any) {
        toast.error(formatAuthError(err, 'خطا در افزودن کاربر'));
      }
    });
  };

  const normalizedQuery = debouncedSearch.trim().toLowerCase();
  const filteredUsers = users.filter(u =>
    !normalizedQuery ||
    u.username.toLowerCase().includes(normalizedQuery) ||
    (u.email && u.email.toLowerCase().includes(normalizedQuery)) ||
    (u.phone && u.phone.includes(normalizedQuery))
  );

  const changeRole = async (userId: number, newRole: UserRole) => {
    await runWithLock(`role-${userId}`, async () => {
      try {
        await updateServerUserRole(userId, newRole);
        await db.users.update(userId, { role: newRole });
        toast.success('سطح دسترسی کاربر تغییر کرد.');
      } catch (e: any) {
        toast.error(formatAuthError(e, 'تغییر سطح دسترسی ناموفق بود.'));
      }
    });
  };

  const roleLabels: Record<UserRole, string> = {
    developer: 'توسعه‌دهنده سیستم (Development)',
    admin: 'مدیریت / ادمین (Management/Admin)',
    user: 'کاربر سیستم (User)',
    manager: 'مدیر (مالی، قراردادها، مشتریان)',
    agent: 'مشاور (قراردادها، مشتریان)',
    accountant: 'حسابدار (مالی)',
    read_only: 'فقط مشاهده',
    pending: 'در انتظار تأیید'
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        
        <h1 className="text-2xl font-black text-slate-900 flex items-center gap-2">
          <ShieldCheck className="text-emerald-600" />
          مدیریت کاربران و دسترسی‌ها
        </h1>
        <button onClick={() => setShowAddModal(true)} className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-xl flex items-center gap-2 font-bold text-sm transition-colors shadow-sm">
          <UserPlus size={18} />
          افزودن کاربر
        </button>

      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
        <div className="flex items-center gap-4 mb-6">
          <div className="relative flex-1 max-w-sm">
            <input 
              type="text" 
              placeholder="جستجوی نام کاربری، ایمیل یا موبایل..." 
              value={search} 
              onChange={e => setSearch(e.target.value)} 
              className="w-full pl-4 pr-10 py-2.5 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500 transition-all" 
            />
            <Search size={18} className="absolute right-3 top-3 text-slate-400" />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-right">
            <thead className="bg-slate-50 text-slate-500 font-medium border-b border-slate-200">
              <tr>
                <th className="py-4 px-4 rounded-tr-xl">نام کاربری</th>
                <th className="py-4 px-4">موبایل</th>
                <th className="py-4 px-4">ایمیل</th>
                <th className="py-4 px-4">تاریخ ثبت‌نام</th>
                <th className="py-4 px-4">آخرین ورود</th>
                <th className="py-4 px-4 rounded-tl-xl w-64">سطح دسترسی (نقش)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredUsers.map((user) => (
                <tr key={user.id} className="hover:bg-slate-50 transition-colors group">
                  <td className="py-4 px-4 font-bold text-slate-900" dir="ltr">{user.username}</td>
                  <td className="py-4 px-4 text-slate-600">{user.phone || '-'}</td>
                  <td className="py-4 px-4 text-slate-600">{user.email || '-'}</td>
                  <td className="py-4 px-4 text-slate-500">
                    {new Date(user.createdAt).toLocaleDateString('fa-IR')}
                  </td>
                  <td className="py-4 px-4 text-slate-500">
                    {user.lastLoginAt ? new Date(user.lastLoginAt).toLocaleString('fa-IR') : 'هیچ‌وقت'}
                  </td>
                  <td className="py-4 px-4">
                    <select 
                      value={user.role} 
                      disabled={isLocked(`role-${user.id}`)}
                      onChange={(e) => changeRole(user.id!, e.target.value as UserRole)}
                      className={`w-full bg-slate-100 border-none outline-none py-2 px-3 rounded-lg text-sm font-medium disabled:opacity-50 ${user.role === 'developer' ? 'text-indigo-700 bg-indigo-50' : user.role === 'admin' ? 'text-red-700 bg-red-50' : 'text-slate-800'}`}
                    >
                      <option value="developer">{roleLabels.developer}</option>
                      <option value="admin">{roleLabels.admin}</option>
                      <option value="user">{roleLabels.user}</option>
                      <option value="manager">{roleLabels.manager}</option>
                      <option value="accountant">{roleLabels.accountant}</option>
                      <option value="agent">{roleLabels.agent}</option>
                      <option value="read_only">{roleLabels.read_only}</option>
                    </select>
                  </td>
                </tr>
              ))}
              {filteredUsers.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">هیچ کاربری یافت نشد.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    
      {showAddModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md overflow-hidden shadow-xl">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
              <h3 className="font-black text-slate-800 text-lg flex items-center gap-2">
                <UserPlus className="text-emerald-500" size={20} />
                افزودن کاربر جدید
              </h3>
              <button onClick={() => setShowAddModal(false)} className="text-slate-400 hover:text-slate-600 transition-colors p-1 rounded-lg hover:bg-slate-100">
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleAddUser} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">نام کاربری</label>
                <input required value={newUser.username} onChange={e => setNewUser({...newUser, username: e.target.value})} className="w-full border border-slate-200 rounded-xl px-4 py-2.5 outline-none focus:border-emerald-500 transition-colors bg-slate-50" />
              </div>
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">رمز عبور</label>
                <input required type="password" value={newUser.password} onChange={e => setNewUser({...newUser, password: e.target.value})} className="w-full border border-slate-200 rounded-xl px-4 py-2.5 outline-none focus:border-emerald-500 transition-colors bg-slate-50" />
              </div>
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">موبایل</label>
                <input required value={newUser.phone} onChange={e => setNewUser({...newUser, phone: e.target.value})} className="w-full border border-slate-200 rounded-xl px-4 py-2.5 outline-none focus:border-emerald-500 transition-colors bg-slate-50" />
              </div>
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">ایمیل</label>
                <input type="email" value={newUser.email} onChange={e => setNewUser({...newUser, email: e.target.value})} className="w-full border border-slate-200 rounded-xl px-4 py-2.5 outline-none focus:border-emerald-500 transition-colors bg-slate-50" />
              </div>
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">سطح دسترسی</label>
                <select value={newUser.role} onChange={e => setNewUser({...newUser, role: e.target.value})} className="w-full border border-slate-200 rounded-xl px-4 py-2.5 outline-none focus:border-emerald-500 transition-colors bg-slate-50">
                  <option value="user">کاربر سیستم (User)</option>
                  <option value="agent">مشاور</option>
                  <option value="accountant">حسابدار</option>
                  <option value="manager">مدیر</option>
                  <option value="admin">مدیریت / ادمین (Management/Admin)</option>
                  <option value="developer">توسعه‌دهنده سیستم (Development)</option>
                </select>
              </div>
              <button type="submit" disabled={isLocked('add-user')} className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold shadow-sm transition-colors mt-6 disabled:opacity-50">
                {isLocked('add-user') ? 'در حال ذخیره...' : 'ذخیره کاربر'}
              </button>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}

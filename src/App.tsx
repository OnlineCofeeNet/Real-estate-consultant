/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db/db';
import Layout from './components/Layout';
import Dashboard from './pages/Dashboard';
import Customers from './pages/Customers';
import Contracts from './pages/Contracts';
import Settings from './pages/Settings';
import Help from './pages/Help';
import SmartMatching from './pages/SmartMatching';
import Accounting from './pages/Accounting';
import Agents from './pages/Agents';
import Backup from './pages/Backup';
import Properties from './pages/Properties';
import Board from './pages/Board';
import About from './pages/About';
import Reports from './pages/Reports';
import HardwareSettings from './pages/HardwareSettings';
import Correspondence from './pages/Correspondence';
import Finance from './pages/Finance';
import Users from './pages/Users';
import PropertyIntake from './pages/PropertyIntake';
import PropertyRequests from './pages/PropertyRequests';
import Matching from './pages/Matching';
import DevAiConsole from './pages/DevAiConsole';
import { doAutoBackup, checkAndRestoreAutoBackup } from './utils/BackupManager';
import { useAutoMessages } from './hooks/useAutoMessages';
import { applyAppFont } from './utils/fontManager';
import { applyThemeClasses } from './utils/themeManager';
import { installGlobalErrorCapture } from './utils/errorCapture';
import { AuthGate, ProtectedRoute } from './components/AuthGate';

export default function App() {
  useAutoMessages();

  useEffect(() => {
    installGlobalErrorCapture();
    // On load, check for auto backup
    checkAndRestoreAutoBackup();

    // On exit / hide, do auto backup
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        doAutoBackup();
      }
    };
    
    // Fallback for beforeunload
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      doAutoBackup();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, []);

  const settings = useLiveQuery(() => db.settings.get(1));

  useEffect(() => {
    if (settings) {
      applyAppFont(settings.font || 'vazirmatn', settings.customFonts || [], settings.fontSize || 'normal');
      applyThemeClasses(settings);
    } else {
      applyAppFont('vazirmatn', [], 'normal');
      applyThemeClasses(null);
    }
  }, [settings]);

  return (
    <BrowserRouter>
      <Toaster position="top-center" />
      <Routes>
        <Route element={<AuthGate />}>
          <Route path="/" element={<Layout />}>
            <Route index element={<Dashboard />} />
            <Route path="properties" element={<Properties />} />
            <Route path="property-intake" element={<PropertyIntake />} />
            <Route path="property-requests" element={<PropertyRequests />} />
            <Route path="matching" element={<Matching />} />
            <Route path="board" element={<Board />} />
            <Route path="contracts" element={<Contracts />} />
            <Route path="customers" element={<Customers />} />
            <Route path="smart-matching" element={<SmartMatching />} />
            <Route path="about" element={<Navigate to="/help?tab=about" replace />} />
            <Route path="help" element={<Help />} />

            {/* Financial & Accounting Modules - Finance Permission Guard */}
            <Route element={<ProtectedRoute permission="finance" />}>
              <Route path="accounting" element={<Accounting />} />
              <Route path="finance" element={<Finance />} />
            </Route>

            {/* Reports & Analytics - Reports Permission Guard */}
            <Route element={<ProtectedRoute permission="reports" />}>
              <Route path="reports" element={<Reports />} />
            </Route>

            {/* Correspondence & Formal Letters Guard */}
            <Route element={<ProtectedRoute permission="correspondence" />}>
              <Route path="correspondence" element={<Correspondence />} />
            </Route>

            {/* User & Agent Management - Strictly Admin Role Guard */}
            <Route element={<ProtectedRoute permission="users" />}>
              <Route path="users" element={<Users />} />
              <Route path="agents" element={<Agents />} />
            </Route>

            {/* System Configuration & Backup - Strictly Admin/Developer Role Guard */}
            <Route element={<ProtectedRoute permission="settings" />}>
              <Route path="settings" element={<Settings />} />
              <Route path="settings/hardware" element={<HardwareSettings />} />
              <Route path="hardware-settings" element={<HardwareSettings />} />
              <Route path="backup" element={<Backup />} />
            </Route>

            {/* Developer AI Console & Multi-AI API Keys - Strictly User 1 (development) */}
            <Route element={<ProtectedRoute permission="developer" />}>
              <Route path="dev-ai" element={<DevAiConsole />} />
            </Route>
          </Route>
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

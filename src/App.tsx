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
import { doAutoBackup, checkAndRestoreAutoBackup } from './utils/BackupManager';
import { useAutoMessages } from './hooks/useAutoMessages';
import { applyAppFont } from './utils/fontManager';

export default function App() {
  useAutoMessages();

  useEffect(() => {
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
      document.body.className = `${settings.theme}-theme ${settings.font}-font font-size-${settings.fontSize || 'normal'} ${settings.darkMode ? 'dark-mode' : ''}`;
    } else {
      applyAppFont('vazirmatn', [], 'normal');
    }
  }, [settings]);

  return (
    <BrowserRouter>
      <Toaster position="top-center" />
      <Routes>
        <Route path="/" element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="properties" element={<Properties />} />
          <Route path="board" element={<Board />} />
          <Route path="contracts" element={<Contracts />} />
          <Route path="customers" element={<Customers />} />
          <Route path="agents" element={<Agents />} />
          <Route path="accounting" element={<Accounting />} />
          <Route path="smart-matching" element={<SmartMatching />} />
          <Route path="correspondence" element={<Correspondence />} />
          <Route path="reports" element={<Reports />} />
          <Route path="backup" element={<Backup />} />
          <Route path="settings" element={<Settings />} />
          <Route path="settings/hardware" element={<HardwareSettings />} />
          <Route path="hardware-settings" element={<HardwareSettings />} />
          <Route path="about" element={<Navigate to="/help?tab=about" replace />} />
          <Route path="help" element={<Help />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

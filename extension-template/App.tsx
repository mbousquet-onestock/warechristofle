// Shell of the extension: OneStock context (environment + site ID), tabs, hidden settings tab.
import React, { useCallback, useEffect, useState } from 'react';
import { ExtensionLayout } from './components/Layout';
import { OsLoading, OsTabs } from './components/os';
import { OrdersTab } from './components/OrdersTab';
import { SettingsTab } from './components/SettingsTab';
import { HostContext, resolveHostContext, setManualContext } from './services/context';
import { t } from './services/i18n';

type Tab = 'orders' | 'settings';

/** ?settings (or #settings) in the URL opens the settings tab directly. */
const settingsRequested = () => {
  const u = new URL(window.location.href);
  return u.searchParams.has('settings') || /(^|[#&])settings\b/.test(u.hash);
};

const App: React.FC = () => {
  const [tab, setTab] = useState<Tab>(settingsRequested() ? 'settings' : 'orders');
  const [context, setContext] = useState<HostContext | null | undefined>(undefined);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    resolveHostContext().then((ctx) => {
      setContext(ctx);
      // First run outside OneStock: no environment known yet, show the settings so it can be entered.
      if (!ctx) setTab('settings');
    });
  }, []);

  if (context === undefined) return <ExtensionLayout><OsLoading text={t('Reading the OneStock context')} /></ExtensionLayout>;

  const tabs: { id: Tab; label: string; discreet?: boolean }[] = [
    { id: 'orders', label: t('Orders') },
    // Invisible until hovered (or selected).
    { id: 'settings', label: t('Settings'), discreet: true },
  ];

  return (
    <ExtensionLayout>
      <div className="os-col">
        <OsTabs tabs={tabs} value={tab} onChange={setTab} />
        {tab === 'orders' && context && <OrdersTab context={context} version={version} />}
        {tab === 'settings' && <SettingsTab context={context} onContextChange={(c) => setContext(setManualContext(c))} onSaved={reload} />}
      </div>
    </ExtensionLayout>
  );
};

export default App;

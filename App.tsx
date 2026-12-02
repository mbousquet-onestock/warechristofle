import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ExtensionLayout, PageHeader } from './components/Layout';
import { OsAlert, OsButton, OsLoading, OsStepper, OsTabs } from './components/os';
import { StrategiesTab } from './components/StrategiesTab';
import { CriteriaScreen } from './components/CriteriaScreen';
import { SelectionScreen } from './components/SelectionScreen';
import { WavesTab } from './components/WavesTab';
import { SettingsTab } from './components/SettingsTab';
import type { Dataset, Selection, Strategy, WaveOrder } from './types';
import { HostContext, resolveHostContext, setManualContext } from './services/context';
import { createDataSource, DataMode, DEFAULT_MODE, loadSavedMode } from './services/dataSource';
import { buildSelection, emptyCriteria, groupOrders, options, selectionTotals } from './services/selection';
import { date, t } from './services/i18n';

type Tab = 'strategies' | 'waves' | 'settings';

/** Strategy or manual orchestration being prepared (screens 2 and 3). */
type Flow = {
  manual: boolean;
  /** Whether the strategy is already saved (edit) or new. */
  saved: boolean;
  step: 'criteria' | 'selection';
  strategy: Strategy;
  selection: Selection | null;
  /** Criteria the selection was built from, to rebuild it when they change. */
  builtFrom?: string;
};

/** ?settings (or #settings) in the URL opens the settings tab directly. */
const settingsRequested = () => {
  const u = new URL(window.location.href);
  return u.searchParams.has('settings') || /(^|[#&])settings\b/.test(u.hash);
};

const newId = () => `ST-${Date.now().toString(36)}`;

const App: React.FC = () => {
  const [tab, setTab] = useState<Tab>(settingsRequested() ? 'settings' : 'strategies');

  // ---------- context and data ----------
  const [context, setContext] = useState<HostContext | null | undefined>(undefined);
  const [mode, setMode] = useState<DataMode | undefined>(undefined);
  useEffect(() => {
    resolveHostContext().then(async (ctx) => {
      setContext(ctx);
      // First run: no environment known yet, show the settings so it can be entered.
      if (!ctx) setTab('settings');
      setMode((ctx && (await loadSavedMode(ctx))) || DEFAULT_MODE);
    });
  }, []);
  const source = useMemo(() => (context === undefined || !mode ? null : createDataSource(mode, context)), [context, mode]);

  const changeContext = (ctx: { env: string; siteId: string }) => {
    const next = setManualContext(ctx);
    setContext(next);
    if (next) loadSavedMode(next).then((m) => setMode(m || DEFAULT_MODE));
  };

  const [data, setData] = useState<Dataset | null>(null);
  const [dataError, setDataError] = useState<string | null>(null);
  const [dataVersion, setDataVersion] = useState(0);
  const reloadData = useCallback(() => setDataVersion((v) => v + 1), []);
  useEffect(() => {
    if (!source) return;
    let alive = true;
    setData(null);
    setDataError(null);
    source.loadDataset().then(
      (d) => alive && setData(d),
      (e: Error) => alive && (setData(null), setDataError(e.message)),
    );
    return () => {
      alive = false;
    };
  }, [source, dataVersion]);
  const orders = useMemo(() => (data ? groupOrders(data.lines) : null), [data]);
  const opts = useMemo(() => (data ? options(data) : null), [data]);

  // ---------- strategies ----------
  const [strategies, setStrategies] = useState<Strategy[]>([]);
  const [strategiesLoading, setStrategiesLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const reloadStrategies = useCallback(async () => {
    if (!source) return;
    setStrategiesLoading(true);
    try {
      setStrategies(await source.listStrategies());
    } catch (e) {
      setStrategies([]);
      setError(t('The strategies could not be loaded: {error}', { error: (e as Error).message }));
    } finally {
      setStrategiesLoading(false);
    }
  }, [source]);
  useEffect(() => {
    reloadStrategies();
  }, [reloadStrategies]);

  const persist = async (s: Strategy): Promise<boolean> => {
    try {
      await source!.saveStrategy(s);
      setError(null);
      return true;
    } catch (e) {
      setError(t('The strategy could not be saved: {error}', { error: (e as Error).message }));
      return false;
    } finally {
      await reloadStrategies();
    }
  };

  const handleDuplicate = async (s: Strategy) => {
    const copy: Strategy = { ...JSON.parse(JSON.stringify(s)), id: newId(), name: t('{name} (copy)', { name: s.name }), status: 'Draft', lastExecuted: undefined, lastWave: undefined };
    try {
      await source!.saveStrategy(copy);
      const ids = strategies.map((x) => x.id);
      ids.splice(ids.indexOf(s.id) + 1, 0, copy.id);
      await source!.reorderStrategies(ids);
    } catch (e) {
      setError(t('The strategy could not be saved: {error}', { error: (e as Error).message }));
    }
    await reloadStrategies();
  };

  const handleReorder = async (ids: string[]) => {
    const rank = new Map(ids.map((id, i) => [id, i]));
    setStrategies((prev) => [...prev].sort((a, b) => (rank.get(a.id) ?? 1e9) - (rank.get(b.id) ?? 1e9)));
    try {
      await source!.reorderStrategies(ids);
    } catch (e) {
      setError(t('The order of the strategies could not be saved: {error}', { error: (e as Error).message }));
      await reloadStrategies();
    }
  };

  const handleDelete = async (s: Strategy) => {
    if (!window.confirm(t('Delete the strategy "{name}"?', { name: s.name }))) return;
    try {
      await source!.deleteStrategy(s.id);
    } catch (e) {
      setError(t('The strategy could not be deleted: {error}', { error: (e as Error).message }));
    }
    await reloadStrategies();
  };

  // ---------- flow: criteria (screen 2) → selection (screen 3) → launch ----------
  const [flow, setFlow] = useState<Flow | null>(null);
  const [launching, setLaunching] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const blank = (manual: boolean): Strategy => ({
    id: newId(),
    name: manual ? t('Manual orchestration {date}', { date: date(new Date()) }) : t('New strategy {date}', { date: date(new Date()) }),
    description: '',
    status: 'Draft',
    criteria: emptyCriteria(data?.statusOptions),
  });

  const build = (s: Strategy) => (orders ? buildSelection(orders, s.criteria, data?.itemNames).selection : { orderIds: [], lineIds: {} });

  const start = (f: Omit<Flow, 'selection'>) => {
    setError(null);
    setNotice(null);
    setFlow({ ...f, selection: f.step === 'selection' ? build(f.strategy) : null, builtFrom: f.step === 'selection' ? JSON.stringify(f.strategy.criteria) : undefined });
  };

  const toSelection = () => {
    if (!flow) return;
    const key = JSON.stringify(flow.strategy.criteria);
    // The list edited on screen 3 is kept when the criteria did not change.
    const keep = flow.selection && flow.builtFrom === key;
    setFlow({ ...flow, step: 'selection', selection: keep ? flow.selection : build(flow.strategy), builtFrom: key });
  };

  const saveStrategy = async () => {
    if (!flow || flow.manual) return;
    if (!flow.strategy.name.trim()) return setError(t('Give the strategy a name.'));
    if (await persist({ ...flow.strategy, name: flow.strategy.name.trim() })) {
      setFlow({ ...flow, saved: true });
      setNotice(t('Strategy "{name}" saved.', { name: flow.strategy.name.trim() }));
    }
  };

  /** Turns the "manual orchestration" into a saved strategy. */
  const saveAsStrategy = async () => {
    if (!flow) return;
    const name = window.prompt(t('Name of the new strategy'), t('New strategy {date}', { date: date(new Date()) }));
    if (!name?.trim()) return;
    const s: Strategy = { ...flow.strategy, id: newId(), name: name.trim() };
    if (await persist(s)) {
      setFlow({ ...flow, manual: false, saved: true, strategy: s });
      setNotice(t('Strategy "{name}" saved.', { name: s.name }));
    }
  };

  const launch = async () => {
    if (!flow?.selection || !orders || !source) return;
    const byId = new Map(orders.map((o) => [o.id, o]));
    const waveOrders: WaveOrder[] = flow.selection.orderIds
      .filter((id) => byId.has(id))
      .map((id, i) => {
        const o = byId.get(id)!;
        const keep = new Set(flow.selection!.lineIds[id] ?? o.lines.map((l) => l.id));
        return { orderId: id, priority: i + 1, lines: o.lines.filter((l) => keep.has(l.id)).map((l) => ({ id: l.id, sku: l.sku, name: data?.itemNames?.[l.sku], quantity: l.quantity, status: l.status })) };
      })
      .filter((o) => o.lines.length);
    if (!waveOrders.length) return setError(t('The wave is empty.'));
    const totals = selectionTotals(flow.selection, byId);
    const target = (await source.getSettings().catch(() => null))?.launchStatus || '';
    const question =
      t('Launch a wave of {orders} order(s), {lines} line(s), {units} unit(s)?', totals) +
      '\n' +
      (target
        ? t('The lines will move to the status "{status}", in priority order.', { status: target })
        : t('The order line statuses will not change: no status after launch is set in the settings.'));
    if (!window.confirm(question)) return;

    setLaunching(true);
    setError(null);
    try {
      const r = await source.launch({ strategyId: flow.manual ? null : flow.strategy.id, strategyName: flow.strategy.name, manual: flow.manual, orders: waveOrders });
      if (!flow.manual) {
        await persist({ ...flow.strategy, status: 'Active', lastExecuted: r.wave.createdAt, lastWave: totals });
      }
      setNotice(
        t('Wave {id} launched: {count} order(s).', { id: r.wave.id, count: waveOrders.length }) +
          (r.target ? ' ' + t('{updated} line(s) moved to "{status}", {failed} failed.', { updated: r.updated, status: r.target, failed: r.failed }) : ''),
      );
      setFlow(null);
      reloadData();
      setTab('waves');
    } catch (e) {
      setError(t('The launch failed: {error}', { error: (e as Error).message }));
    } finally {
      setLaunching(false);
    }
  };

  // ---------- rendering ----------
  if (!source) {
    return <ExtensionLayout><OsLoading text={t('Reading the OneStock context')} /></ExtensionLayout>;
  }

  const dataState = dataError ? (
    <OsAlert color="red">
      {t('Orders could not be loaded: {error}', { error: dataError })}
      {source.mode === 'dynamic' && ' ' + t('Check the environment connection and the order line statuses in the settings.')}
    </OsAlert>
  ) : !data ? (
    <OsLoading text={t('Loading orders')} />
  ) : null;

  if (flow) {
    const set = (s: Partial<Strategy>) => setFlow({ ...flow, strategy: { ...flow.strategy, ...s } });
    const onCriteria = flow.step === 'criteria';
    const footer = (
      <div className="os-actionbar">
        <OsButton kind="secondary" icon="arrow-left" onClick={() => (onCriteria ? setFlow(null) : setFlow({ ...flow, step: 'criteria' }))}>
          {onCriteria ? t('Back to strategies') : t('Previous step')}
        </OsButton>
        <div className="os-row">
          {flow.manual ? (
            <OsButton kind="secondary" icon="save" onClick={saveAsStrategy}>{t('Save as strategy')}</OsButton>
          ) : (
            <OsButton kind="secondary" icon="save" onClick={saveStrategy}>{t('Save strategy')}</OsButton>
          )}
          {onCriteria ? (
            <OsButton iconEnd="arrow-right" disabled={!orders} onClick={toSelection}>{t('Continue')}</OsButton>
          ) : (
            <OsButton icon="play" disabled={launching || !flow.selection?.orderIds.length} onClick={launch}>{launching ? t('Launching…') : t('Launch wave')}</OsButton>
          )}
        </div>
      </div>
    );
    return (
      <ExtensionLayout footer={footer}>
        <div className="os-col">
          <PageHeader title={flow.manual ? t('Manual orchestration') : flow.strategy.name || t('New strategy')} onBack={() => setFlow(null)}
            badge={flow.manual ? undefined : flow.saved ? undefined : t('Not saved')} />
          <div className="os-card" style={{ padding: '12px 16px' }}>
            <OsStepper steps={[t('Order selection'), t('Orders of the wave')]} current={onCriteria ? 0 : 1}
              onStepClick={(i) => (i === 0 ? setFlow({ ...flow, step: 'criteria' }) : toSelection())} />
          </div>
          {error && <OsAlert color="red">{error}</OsAlert>}
          {notice && <OsAlert color="green">{notice}</OsAlert>}
          {data?.truncated && <OsAlert color="orange">{t('Only the first 2,000 orders were loaded.')}</OsAlert>}
          {dataState ??
            (onCriteria ? (
              <CriteriaScreen manual={flow.manual} name={flow.strategy.name} description={flow.strategy.description}
                onNameChange={(name) => set({ name })} onDescriptionChange={(description) => set({ description })}
                criteria={flow.strategy.criteria} onChange={(criteria) => set({ criteria })}
                orders={orders!} options={opts!} itemNames={data!.itemNames} />
            ) : (
              <SelectionScreen selection={flow.selection!} onChange={(selection) => setFlow({ ...flow, selection })}
                orders={orders!} criteria={flow.strategy.criteria} options={opts!} itemNames={data!.itemNames}
                onReset={() => setFlow({ ...flow, selection: build(flow.strategy), builtFrom: JSON.stringify(flow.strategy.criteria) })} />
            ))}
        </div>
      </ExtensionLayout>
    );
  }

  const tabs: { id: Tab; label: string; discreet?: boolean }[] = [
    { id: 'strategies', label: t('Strategies') },
    { id: 'waves', label: t('Waves') },
    // Invisible until hovered (or selected).
    { id: 'settings', label: t('Settings'), discreet: true },
  ];

  return (
    <ExtensionLayout>
      <div className="os-col">
        <OsTabs tabs={tabs} value={tab} onChange={setTab} />
        {tab === 'strategies' && (
          <>
            {dataError && dataState}
            {error && <OsAlert color="red">{error}</OsAlert>}
            {notice && <OsAlert color="green">{notice}</OsAlert>}
            <StrategiesTab
              strategies={strategies}
              loading={strategiesLoading}
              orders={orders}
              itemNames={data?.itemNames}
              onManual={() => start({ manual: true, saved: false, step: 'criteria', strategy: blank(true) })}
              onCreate={() => start({ manual: false, saved: false, step: 'criteria', strategy: blank(false) })}
              onEdit={(s) => start({ manual: false, saved: true, step: 'criteria', strategy: JSON.parse(JSON.stringify(s)) })}
              onPrepare={(s) => start({ manual: false, saved: true, step: 'selection', strategy: JSON.parse(JSON.stringify(s)) })}
              onDuplicate={handleDuplicate}
              onDelete={handleDelete}
              onReorder={handleReorder}
            />
          </>
        )}
        {tab === 'waves' && <WavesTab source={source} notice={notice} />}
        {tab === 'settings' && (
          <SettingsTab source={source} context={context ?? null} mode={source.mode} onModeChange={setMode} onContextChange={changeContext} onSaved={reloadData} />
        )}
      </div>
    </ExtensionLayout>
  );
};

export default App;

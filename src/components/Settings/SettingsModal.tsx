import React, { useState } from 'react';
import {
  AppSettings,
  getStoredSettings,
  saveStoredSettings,
  RecoverySnapshot,
  getLastBackupSnapshot,
  getStoredTransactions,
  getStoredProducts,
} from '../../services/storage';
import { ConfirmModal } from '../Common/ConfirmModal';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onClearAllData: () => void;
  onClearAllTransactions: () => void;
  onClearAllProducts: () => void;
  onRestoreSnapshot: () => void;
  snapshot: RecoverySnapshot | null;
  totalTransactionsCount: number;
  totalProductsCount: number;
  onImportBackup: (data: { transactions: any[]; products: any[] }) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  onClearAllData,
  onClearAllTransactions,
  onClearAllProducts,
  onRestoreSnapshot,
  snapshot,
  totalTransactionsCount,
  totalProductsCount,
  onImportBackup,
}) => {
  const [settings, setSettings] = useState<AppSettings>(() => getStoredSettings());
  const [saveMessage, setSaveMessage] = useState(false);
  const [backupNotice, setBackupNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [confirmModalConfig, setConfirmModalConfig] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    subMessage?: string;
    confirmLabel: string;
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    confirmLabel: 'Delete',
    onConfirm: () => {},
  });

  if (!isOpen) return null;

  const effectiveSnapshot = snapshot || getLastBackupSnapshot();

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    saveStoredSettings(settings);
    setSaveMessage(true);
    setTimeout(() => setSaveMessage(false), 2000);
  };

  const handleExportBackup = () => {
    const backup = {
      version: 2,
      exportedAt: new Date().toISOString(),
      storeName: settings.storeName,
      transactions: getStoredTransactions(),
      products: getStoredProducts(),
    };

    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(backup, null, 2));
    const dlAnchorElem = document.createElement('a');
    dlAnchorElem.setAttribute('href', dataStr);
    dlAnchorElem.setAttribute('download', `amazon_sa_profit_tracker_backup_${new Date().toISOString().slice(0, 10)}.json`);
    dlAnchorElem.click();
  };

  const handleImportBackupFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const parsed = JSON.parse(event.target?.result as string);
        if (parsed.transactions && parsed.products) {
          onImportBackup({
            transactions: parsed.transactions,
            products: parsed.products,
          });
          setBackupNotice({ type: 'success', text: 'Backup data restored successfully!' });
          setTimeout(() => {
            setBackupNotice(null);
            onClose();
          }, 1500);
        } else {
          setBackupNotice({ type: 'error', text: 'Invalid backup file structure. Missing transactions or products.' });
        }
      } catch (err: any) {
        setBackupNotice({ type: 'error', text: 'Failed to read JSON backup file: ' + err.message });
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
      <div className="bg-white rounded-xl shadow-xl border border-slate-200 w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-slate-900">Store Settings &amp; Data Management</h3>
            <p className="text-xs text-slate-500 mt-0.5">Bulk delete data, auto-restore snapshots, and file backups.</p>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 text-lg cursor-pointer">
            &times;
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-6 text-xs">
          {/* Recovery Point Available Banner */}
          {effectiveSnapshot && (
            <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-amber-900 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-amber-500"></span>
                  Last Restore Point Available
                </span>
                <span className="text-[11px] text-amber-700 font-mono">
                  {new Date(effectiveSnapshot.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
              <p className="text-amber-800">
                <strong>{effectiveSnapshot.label}</strong> ({effectiveSnapshot.transactionsCount} transactions, {effectiveSnapshot.productsCount} catalog products).
              </p>
              <button
                type="button"
                onClick={() => {
                  onRestoreSnapshot();
                  onClose();
                }}
                className="w-full py-2 px-3 text-xs font-semibold text-slate-900 bg-amber-300 hover:bg-amber-200 rounded-lg transition-colors cursor-pointer shadow-xs text-center"
              >
                ↩ Restore Last Backup ({effectiveSnapshot.transactionsCount} Orders)
              </button>
            </div>
          )}

          {/* Settings Form */}
          <form onSubmit={handleSave} className="space-y-4">
            <div>
              <label className="font-semibold text-slate-800 block mb-1">Store / Brand Name</label>
              <input
                type="text"
                value={settings.storeName}
                onChange={(e) => setSettings({ ...settings, storeName: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-semibold text-slate-800 block mb-1">Marketplace</label>
                <input
                  type="text"
                  disabled
                  value="Amazon Saudi Arabia (amazon.sa)"
                  className="w-full px-3 py-2 border border-slate-200 bg-slate-100 rounded-lg text-slate-600"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-800 block mb-1">Currency</label>
                <input
                  type="text"
                  disabled
                  value="Saudi Riyal (SAR ﷼)"
                  className="w-full px-3 py-2 border border-slate-200 bg-slate-100 rounded-lg text-slate-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-semibold text-slate-800 block mb-1">VAT Rate (%)</label>
                <input
                  type="number"
                  step="0.1"
                  value={settings.vatRate}
                  onChange={(e) => setSettings({ ...settings, vatRate: parseFloat(e.target.value) || 0 })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-slate-900 font-mono focus:outline-none focus:ring-1 focus:ring-slate-900"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-800 block mb-1">Target Net Margin (%)</label>
                <input
                  type="number"
                  step="0.5"
                  value={settings.targetMarginPercent}
                  onChange={(e) => setSettings({ ...settings, targetMarginPercent: parseFloat(e.target.value) || 0 })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-slate-900 font-mono focus:outline-none focus:ring-1 focus:ring-slate-900"
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              {saveMessage ? (
                <span className="text-emerald-700 font-medium">Settings saved!</span>
              ) : (
                <span />
              )}
              <button
                type="submit"
                className="px-4 py-1.5 font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer shadow-xs"
              >
                Save Settings
              </button>
            </div>
          </form>

          {/* Backup & Restore Files */}
          <div className="pt-4 border-t border-slate-200 space-y-3">
            <h4 className="font-bold text-slate-900 uppercase tracking-wider">File Backup &amp; Restore</h4>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={handleExportBackup}
                className="w-full py-2 px-3 font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer shadow-xs text-center"
              >
                Export JSON Backup
              </button>

              <label className="w-full py-2 px-3 font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer shadow-xs text-center">
                <span>Restore from JSON File</span>
                <input type="file" accept=".json" onChange={handleImportBackupFile} className="hidden" />
              </label>
            </div>
          </div>

          {/* Bulk Deletion Section */}
          <div className="pt-4 border-t border-slate-200 space-y-3">
            <h4 className="font-bold text-rose-800 uppercase tracking-wider">Bulk Delete Operations</h4>
            <p className="text-slate-500 text-[11px]">
              Every bulk deletion automatically saves a restore point before wiping, so you can recover your data if needed.
            </p>

            <div className="space-y-2">
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 flex items-center justify-between">
                <div>
                  <span className="font-semibold text-slate-800 block">Delete All Transactions Only</span>
                  <span className="text-slate-500 font-mono text-[11px]">
                    {totalTransactionsCount} transaction records (keeps product costs intact)
                  </span>
                </div>
                <button
                  type="button"
                  disabled={totalTransactionsCount === 0}
                  onClick={() => {
                    setConfirmModalConfig({
                      isOpen: true,
                      title: `Delete All ${totalTransactionsCount} Transactions?`,
                      message: `Are you sure you want to delete all ${totalTransactionsCount} transactions from the database?`,
                      subMessage: 'A complete restore point is created automatically before deletion.',
                      confirmLabel: 'Delete All Transactions',
                      onConfirm: () => {
                        onClearAllTransactions();
                        setConfirmModalConfig((prev) => ({ ...prev, isOpen: false }));
                        onClose();
                      },
                    });
                  }}
                  className="px-3 py-1.5 font-medium text-rose-700 bg-white border border-rose-200 rounded-lg hover:bg-rose-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  Delete Transactions
                </button>
              </div>

              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 flex items-center justify-between">
                <div>
                  <span className="font-semibold text-slate-800 block">Delete All Product Costs Only</span>
                  <span className="text-slate-500 font-mono text-[11px]">
                    {totalProductsCount} product costs (keeps transactions intact)
                  </span>
                </div>
                <button
                  type="button"
                  disabled={totalProductsCount === 0}
                  onClick={() => {
                    setConfirmModalConfig({
                      isOpen: true,
                      title: `Delete All ${totalProductsCount} Product Costs?`,
                      message: `Are you sure you want to delete all ${totalProductsCount} product costs?`,
                      subMessage: 'An automatic restore point will be created before deletion.',
                      confirmLabel: 'Delete All Product Costs',
                      onConfirm: () => {
                        onClearAllProducts();
                        setConfirmModalConfig((prev) => ({ ...prev, isOpen: false }));
                        onClose();
                      },
                    });
                  }}
                  className="px-3 py-1.5 font-medium text-rose-700 bg-white border border-rose-200 rounded-lg hover:bg-rose-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  Delete Products
                </button>
              </div>

              <div className="p-3 bg-rose-50/70 rounded-lg border border-rose-200 flex items-center justify-between">
                <div>
                  <span className="font-semibold text-rose-900 block">Factory Wipe Entire Database</span>
                  <span className="text-rose-700 font-mono text-[11px]">
                    Clears all transactions + all products
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmModalConfig({
                      isOpen: true,
                      title: 'Factory Wipe Entire Database?',
                      message: 'Are you sure you want to completely wipe all transactions and product purchase costs?',
                      subMessage: 'An automatic full restore point will be saved before wiping.',
                      confirmLabel: 'Wipe Everything',
                      onConfirm: () => {
                        onClearAllData();
                        setConfirmModalConfig((prev) => ({ ...prev, isOpen: false }));
                        onClose();
                      },
                    });
                  }}
                  className="px-3 py-1.5 font-semibold text-white bg-rose-600 rounded-lg hover:bg-rose-700 cursor-pointer shadow-xs"
                >
                  Wipe Everything
                </button>
              </div>
            </div>
          </div>

          {backupNotice && (
            <div
              className={`p-3 rounded-lg text-xs font-medium ${
                backupNotice.type === 'success'
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : 'bg-rose-50 text-rose-800 border border-rose-200'
              }`}
            >
              {backupNotice.text}
            </div>
          )}
        </div>

        <div className="px-6 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>

      {/* Confirmation Modal */}
      <ConfirmModal
        isOpen={confirmModalConfig.isOpen}
        title={confirmModalConfig.title}
        message={confirmModalConfig.message}
        subMessage={confirmModalConfig.subMessage}
        confirmLabel={confirmModalConfig.confirmLabel}
        onConfirm={confirmModalConfig.onConfirm}
        onCancel={() => setConfirmModalConfig((prev) => ({ ...prev, isOpen: false }))}
      />
    </div>
  );
};

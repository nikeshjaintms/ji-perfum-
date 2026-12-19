import React, { useState, useEffect, useCallback } from 'react';
import {
  ShoppingBag,
  RefreshCw,
  ArrowDownToLine,
  ArrowUpFromLine,
  CheckCircle2,
  AlertCircle,
  Package,
  Receipt,
} from 'lucide-react';
import { shopifyAPI } from '../../services/api';

export default function ShopifyDashboardView() {
  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState('');
  const [feedback, setFeedback] = useState(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const res = await shopifyAPI.getDashboard();
      setDashboard(res?.data || null);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err?.response?.data?.message || err.message || 'Failed to load Shopify dashboard',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const runAction = async (key, fn, formatMsg) => {
    if (actionLoading) return;
    setActionLoading(key);
    setFeedback(null);
    try {
      const res = await fn();
      setFeedback({ type: 'success', message: formatMsg(res?.data || {}) });
      await loadDashboard();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err?.response?.data?.message || err.message || 'Shopify action failed',
      });
    } finally {
      setActionLoading('');
    }
  };

  const summary = dashboard?.summary || {};
  const status = dashboard?.status || {};
  const syncedProducts = dashboard?.syncedProducts || [];
  const importedOrders = dashboard?.importedOrders || [];

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center space-x-3">
          <div className="p-2.5 bg-emerald-100 text-emerald-700 rounded-xl">
            <ShoppingBag className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Shopify Integration</h1>
            <p className="text-xs text-slate-500">
              Store: <span className="font-medium text-slate-700">{summary.storeDomain || 'Not configured'}</span>
              {' · '}
              API Status:{' '}
              <span className={status.readyForApi ? 'text-emerald-600 font-semibold' : 'text-amber-600 font-semibold'}>
                {status.readyForApi ? 'Connected' : 'Pending'}
              </span>
            </p>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() =>
              runAction('pullInv', () => shopifyAPI.pullInventory(), (d) =>
                `Pulled inventory: checked ${d.checkedProducts ?? 0} products, updated ${d.updatedCount ?? 0} stock levels.`
              )
            }
            disabled={Boolean(actionLoading)}
            className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold flex items-center space-x-1.5 disabled:opacity-60 cursor-pointer"
          >
            <ArrowDownToLine className={`w-3.5 h-3.5 ${actionLoading === 'pullInv' ? 'animate-bounce' : ''}`} />
            <span>{actionLoading === 'pullInv' ? 'Pulling...' : 'Pull Stock'}</span>
          </button>

          <button
            onClick={() =>
              runAction('syncInv', () => shopifyAPI.syncInventory(), (d) =>
                `Synced ${d.syncedCount ?? 0} SKU stock levels to Shopify.`
              )
            }
            disabled={Boolean(actionLoading)}
            className="px-3 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-xs font-semibold flex items-center space-x-1.5 disabled:opacity-60 cursor-pointer"
          >
            <ArrowUpFromLine className={`w-3.5 h-3.5 ${actionLoading === 'syncInv' ? 'animate-bounce' : ''}`} />
            <span>{actionLoading === 'syncInv' ? 'Syncing...' : 'Push Stock'}</span>
          </button>

          <button
            onClick={() =>
              runAction('pullOrders', () => shopifyAPI.pullOrders(), (d) =>
                `Checked ${d.checkedOrders ?? 0} orders, imported ${d.importedCount ?? 0} new invoices.`
              )
            }
            disabled={Boolean(actionLoading)}
            className="px-3 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-lg text-xs font-semibold flex items-center space-x-1.5 disabled:opacity-60 cursor-pointer"
          >
            <Receipt className="w-3.5 h-3.5" />
            <span>{actionLoading === 'pullOrders' ? 'Importing...' : 'Pull Orders'}</span>
          </button>

          <button
            onClick={loadDashboard}
            disabled={loading}
            className="px-3 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold flex items-center space-x-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`p-3 rounded-lg border text-xs flex items-center space-x-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <div className="text-xs text-slate-500 font-medium">Synced Products</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">
            {summary.syncedProductsCount ?? 0}
            <span className="text-xs font-normal text-slate-400 ml-1">
              / {summary.totalActiveProducts ?? 0} active
            </span>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <div className="text-xs text-slate-500 font-medium">Imported Shopify Orders</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{summary.importedOrdersCount ?? 0}</div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <div className="text-xs text-slate-500 font-medium">Auto-Sync Schedule</div>
          <div className="mt-1 text-lg font-bold text-emerald-700">Every 3 mins</div>
        </div>
      </div>

      {/* Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Synced Products Table */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center space-x-2">
            <Package className="w-4 h-4 text-slate-500" />
            <h2 className="text-sm font-semibold text-slate-800">Synced Products</h2>
          </div>
          <div className="overflow-x-auto max-h-96">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-2.5">Product</th>
                  <th className="px-4 py-2.5">SKU</th>
                  <th className="px-4 py-2.5 text-right">Stock</th>
                  <th className="px-4 py-2.5 text-right">Last Sync</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {syncedProducts.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-slate-400">
                      No products synced yet. Click "Pull Stock" to link matching SKUs.
                    </td>
                  </tr>
                ) : (
                  syncedProducts.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-medium text-slate-800">{p.name}</td>
                      <td className="px-4 py-2.5 text-slate-500">{p.sku}</td>
                      <td className="px-4 py-2.5 text-right font-semibold">{p.stockQuantity}</td>
                      <td className="px-4 py-2.5 text-right text-slate-400">
                        {p.lastShopifySyncAt ? new Date(p.lastShopifySyncAt).toLocaleString() : '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Imported Orders Table */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center space-x-2">
            <Receipt className="w-4 h-4 text-slate-500" />
            <h2 className="text-sm font-semibold text-slate-800">Imported Shopify Orders</h2>
          </div>
          <div className="overflow-x-auto max-h-96">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-2.5">Invoice #</th>
                  <th className="px-4 py-2.5">Shopify Order</th>
                  <th className="px-4 py-2.5 text-right">Total</th>
                  <th className="px-4 py-2.5 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {importedOrders.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-slate-400">
                      No Shopify orders imported yet.
                    </td>
                  </tr>
                ) : (
                  importedOrders.map((o) => (
                    <tr key={o.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-medium text-slate-800">{o.invoiceNumber}</td>
                      <td className="px-4 py-2.5 text-slate-500">{o.shopifyOrderNumber || o.shopifyOrderId}</td>
                      <td className="px-4 py-2.5 text-right font-semibold">₹{Number(o.grandTotal).toFixed(2)}</td>
                      <td className="px-4 py-2.5 text-right">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                            o.paymentStatus === 'PAID'
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-amber-100 text-amber-700'
                          }`}
                        >
                          {o.paymentStatus}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

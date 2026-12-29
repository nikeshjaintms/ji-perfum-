import React, { useState, useEffect, useMemo, useCallback } from 'react';
import DataTable from '../../components/DataTable';
import { 
  Receipt, 
  Search, 
  Printer, 
  QrCode, 
  CheckCircle2, 
  Clock, 
  XCircle, 
  RefreshCw, 
  MapPin,
  Banknote,
  CreditCard,
  Layers,
  BookOpen,
  Wallet,
  X,
  AlertCircle,
  ArrowRight,
  MessageCircle,
  Trash2
} from 'lucide-react';
import { billingService } from '../../services/api';
import { hasPermission } from '../../utils/permissions';

export default function InvoicesListView({ onOpenQrModal, onOpenPrintModal, stores = [], currentUser = null }) {
  const canSettleDue = hasPermission(currentUser, 'billing:settle');
  const canCancelInvoice = hasPermission(currentUser, 'invoices:cancel');
  const canDeleteInvoice = hasPermission(currentUser, 'invoices:delete');
  const canSendWhatsApp = hasPermission(currentUser, 'invoices:whatsapp');
  const canPrintInvoice = hasPermission(currentUser, 'invoices:print');

  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(false);
  const [totalInvoices, setTotalInvoices] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [search, setSearch] = useState('');
  const [sortConfig, setSortConfig] = useState({ key: 'createdAt', direction: 'desc' });
  const [statusFilter, setStatusFilter] = useState('ALL'); // ALL | PENDING | PARTIALLY_PAID | PAID | CANCELLED
  const [selectedStoreFilter, setSelectedStoreFilter] = useState('ALL');
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Collect Due Settlement State
  const [selectedDueInvoice, setSelectedDueInvoice] = useState(null);
  const [collectAmount, setCollectAmount] = useState('');
  const [collectMethod, setCollectMethod] = useState('CASH');
  const [collectNotes, setCollectNotes] = useState('');
  const [collectLoading, setCollectLoading] = useState(false);
  const [collectError, setCollectError] = useState('');

  // Delete Invoice State
  const [selectedDeleteInvoice, setSelectedDeleteInvoice] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const fetchInvoices = useCallback(async () => {
    if (currentUser && !hasPermission(currentUser, 'invoices:view')) {
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      setErrorMsg('');
      const params = {
        page,
        limit: pageSize,
      };
      if (statusFilter !== 'ALL') {
        params.status = statusFilter;
      }
      if (selectedStoreFilter !== 'ALL') {
        params.storeId = selectedStoreFilter;
      }
      if (search && search.trim()) {
        params.search = search.trim();
      }
      if (sortConfig && sortConfig.key) {
        params.sortBy = sortConfig.key;
        params.sortOrder = sortConfig.direction || 'desc';
      }

      const res = await billingService.getInvoices(params);
      setInvoices(res.data || []);
      if (res.pagination) {
        setTotalInvoices(res.pagination.total);
      } else {
        setTotalInvoices((res.data || []).length);
      }
    } catch (err) {
      console.error('Failed to fetch invoices:', err);
      setErrorMsg('Failed to load invoices.');
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, statusFilter, selectedStoreFilter, search, sortConfig, currentUser]);

  useEffect(() => {
    fetchInvoices();
  }, [fetchInvoices]);

  const handleStatusFilterChange = (status) => {
    setStatusFilter(status);
    setPage(1);
  };

  const handleStoreFilterChange = (storeId) => {
    setSelectedStoreFilter(storeId);
    setPage(1);
  };

  const handleSearchChange = (newSearch) => {
    setSearch(newSearch);
    setPage(1);
  };

  const handlePageSizeChange = (newSize) => {
    setPageSize(newSize);
    setPage(1);
  };

  const handleSortChange = (newSort) => {
    setSortConfig(newSort);
    setPage(1);
  };

  const handleCancelInvoice = async (invoice) => {
    const reason = window.prompt(`Are you sure you want to cancel invoice #${invoice.invoiceNumber}? Enter cancellation reason:`);
    if (reason === null) return;

    try {
      setLoading(true);
      const res = await billingService.cancelInvoice(invoice.id, reason || 'Cancelled by store staff');
      if (res.success) {
        alert(`Invoice #${invoice.invoiceNumber} cancelled and stock has been restored to ${invoice.store?.name || 'inventory'}!`);
        fetchInvoices();
      }
    } catch (err) {
      alert('Failed to cancel invoice: ' + (err.response?.data?.message || err.message));
    } finally {
      setLoading(false);
    }
  };

  const openDeleteModal = (inv) => {
    setSelectedDeleteInvoice(inv);
    setDeleteError('');
  };

  const handleConfirmDelete = async () => {
    if (!selectedDeleteInvoice) return;
    try {
      setDeleteLoading(true);
      setDeleteError('');
      setErrorMsg('');
      const res = await billingService.deleteInvoice(selectedDeleteInvoice.id);
      if (res.success) {
        setSuccessMsg(res.message || `Invoice #${selectedDeleteInvoice.invoiceNumber} deleted successfully.`);
        setSelectedDeleteInvoice(null);
        if (invoices.length === 1 && page > 1) {
          setPage((p) => Math.max(1, p - 1));
        } else {
          fetchInvoices();
        }
        setTimeout(() => setSuccessMsg(''), 5000);
      }
    } catch (err) {
      setDeleteError(err.response?.data?.message || err.message || 'Failed to delete invoice.');
    } finally {
      setDeleteLoading(false);
    }
  };

  const openCollectDueModal = (inv) => {
    setSelectedDueInvoice(inv);
    setCollectAmount(inv.dueAmount ? Number(inv.dueAmount).toFixed(2) : '');
    setCollectMethod('CASH');
    setCollectNotes('');
    setCollectError('');
  };

  const handleConfirmCollectDue = async (e) => {
    e.preventDefault();
    if (!selectedDueInvoice) return;
    const num = Number(collectAmount);
    if (!num || num <= 0) {
      setCollectError('Please enter a valid payment amount.');
      return;
    }
    const currentDue = Number(selectedDueInvoice.dueAmount);
    if (num > currentDue + 0.05) {
      setCollectError(`Amount (₹${num}) cannot exceed outstanding due balance (₹${currentDue}).`);
      return;
    }

    try {
      setCollectLoading(true);
      setCollectError('');
      const res = await billingService.collectDue(selectedDueInvoice.id, {
        amount: num,
        method: collectMethod,
        notes: collectNotes.trim() || undefined,
      });

      if (res.success) {
        alert(`Payment of ₹${num} collected successfully! Outstanding Due: ₹${Number(res.data?.dueAmount || 0).toFixed(2)}`);
        const updated = res.data;
        setSelectedDueInvoice(null);
        fetchInvoices();
        if (onOpenPrintModal && updated) {
          onOpenPrintModal(updated);
        }
      }
    } catch (err) {
      setCollectError(err.response?.data?.message || err.message || 'Failed to collect payment');
    } finally {
      setCollectLoading(false);
    }
  };

  const columns = useMemo(() => [
    {
      key: 'invoiceNumber',
      header: 'Invoice #',
      accessor: 'invoiceNumber',
      sortable: true,
      className: 'tabular-nums font-medium text-amber-800 whitespace-nowrap',
      render: (val, inv) => (
        <>
          <span className="text-slate-400 mr-0.5">#</span>
          <span>{inv.invoiceNumber}</span>
        </>
      ),
    },
    {
      key: 'store',
      header: 'Counter',
      sortAccessor: (inv) => `${inv.store?.city?.name || ''} ${inv.store?.name || ''}`,
      sortable: true,
      render: (_, inv) => (
        <div>
          <div className="font-medium text-slate-900 flex items-center space-x-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 hover:bg-amber-600 inline-block" />
            <span>{inv.store?.city?.name || 'Mandvi'}</span>
          </div>
          <span className="text-[11px] text-slate-500 block truncate max-w-[160px] font-light">
            {inv.store?.name}
          </span>
        </div>
      ),
    },
    {
      key: 'createdAt',
      header: 'Date',
      accessor: 'createdAt',
      sortable: true,
      className: 'text-slate-500 whitespace-nowrap font-light',
      render: (val) => new Date(val).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }),
    },
    {
      key: 'customer',
      header: 'Customer',
      sortAccessor: (inv) => inv.customer?.name || '',
      sortable: true,
      render: (_, inv) => (
        <div>
          <div className="font-medium text-slate-900">
            {inv.customer?.name || 'Walk-in Guest'}
          </div>
          {inv.customer?.phone && (
            <div className="text-[11px] text-slate-500 tabular-nums">
              +91 {inv.customer.phone}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'items',
      header: 'Items',
      sortAccessor: (inv) => inv.items?.length || 0,
      sortable: true,
      className: 'text-slate-500 font-light whitespace-nowrap',
      headerClassName: 'whitespace-nowrap',
      render: (_, inv) => `${inv.items?.length || 0} fragrance${inv.items?.length !== 1 ? 's' : ''}`,
    },
    {
      key: 'paymentMethod',
      header: 'Paid by',
      sortable: true,
      className: 'whitespace-nowrap',
      headerClassName: 'whitespace-nowrap',
      render: (_, inv) => (
        <div className="whitespace-nowrap">
          <span className={`inline-flex items-center space-x-1.5 text-[11px] font-medium px-2 py-0.5 rounded-full border whitespace-nowrap ${
            inv.paymentMethod === 'SPLIT' ? 'bg-amber-50 border-amber-300 text-amber-800' :
            inv.paymentMethod === 'CREDIT' ? 'bg-rose-50 border-rose-300 text-rose-800' :
            inv.paymentMethod === 'CASH' ? 'bg-amber-50 border-amber-300 text-amber-800' :
            inv.paymentMethod === 'CARD' ? 'bg-purple-50 border-purple-300 text-purple-800' :
            'bg-slate-100 border-slate-200 text-slate-700'
          }`}>
            <span className="whitespace-nowrap">
              {inv.paymentMethod === 'UPI_QR' ? 'UPI QR' :
               inv.paymentMethod === 'SPLIT' ? 'Split' :
               inv.paymentMethod === 'CREDIT' ? 'On credit' :
               (inv.paymentMethod || '').charAt(0) + (inv.paymentMethod || '').slice(1).toLowerCase()}
            </span>
          </span>
          {inv.notes && (inv.notes.includes('Split:') || inv.notes.includes('Credit')) && (
            <span className="block text-[11px] text-slate-500 tabular-nums mt-0.5 truncate max-w-[170px] whitespace-nowrap">
              {inv.notes.split('|').find((n) => n.includes('Split:') || n.includes('Credit'))?.trim()}
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'paymentStatus',
      header: 'Status',
      sortable: true,
      className: 'whitespace-nowrap',
      headerClassName: 'whitespace-nowrap',
      render: (_, inv) => {
        const isPaid = inv.paymentStatus === 'PAID';
        const isPartiallyPaid = inv.paymentStatus === 'PARTIALLY_PAID';
        const isPending = inv.paymentStatus === 'PENDING';
        const isCancelled = inv.paymentStatus === 'CANCELLED';

        return (
          <div className="whitespace-nowrap">
            {isPaid && (
              <span className="inline-flex items-center space-x-1.5 text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full whitespace-nowrap">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                <span className="whitespace-nowrap">Paid</span>
              </span>
            )}
            {isPartiallyPaid && (
              <div className="flex flex-col items-start gap-0.5 whitespace-nowrap">
                <span className="inline-flex items-center space-x-1.5 text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full whitespace-nowrap">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 hover:bg-amber-600 animate-pulse shrink-0" />
                  <span className="whitespace-nowrap">Part paid</span>
                </span>
                <span className="text-[11px] text-rose-600 tabular-nums pl-1 whitespace-nowrap">
                  ₹{Number(inv.dueAmount || 0).toFixed(2)}
                </span>
              </div>
            )}
            {isPending && (
              <span className="inline-flex items-center space-x-1.5 text-[11px] font-medium text-sky-700 bg-sky-50 border border-sky-200 px-2.5 py-0.5 rounded-full whitespace-nowrap">
                <span className="w-1.5 h-1.5 rounded-full bg-sky-500 animate-pulse shrink-0" />
                <span className="whitespace-nowrap">Awaiting payment</span>
              </span>
            )}
            {isCancelled && (
              <span className="inline-flex items-center space-x-1.5 text-[11px] font-medium text-rose-700 bg-rose-50 border border-rose-200 px-2.5 py-0.5 rounded-full whitespace-nowrap">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0" />
                <span className="whitespace-nowrap">Cancelled</span>
              </span>
            )}
          </div>
        );
      },
    },
    {
      key: 'grandTotal',
      header: 'Total / due',
      sortAccessor: (inv) => Number(inv.grandTotal || 0),
      sortable: true,
      align: 'right',
      className: 'tabular-nums whitespace-nowrap',
      headerClassName: 'whitespace-nowrap',
      render: (_, inv) => {
        const hasDue = Number(inv.dueAmount || 0) > 0.01;
        const isCancelled = inv.paymentStatus === 'CANCELLED';
        return (
          <div className="whitespace-nowrap">
            <div className="font-semibold text-slate-900 whitespace-nowrap">
              ₹{Number(inv.grandTotal).toFixed(2)}
            </div>
            {hasDue && !isCancelled && (
              <div className="text-[11px] text-rose-600 font-medium whitespace-nowrap">
                Due: ₹{Number(inv.dueAmount).toFixed(2)}
              </div>
            )}
            {Number(inv.paidAmount || 0) > 0 && hasDue && (
              <div className="text-[11px] text-emerald-600 whitespace-nowrap">
                Recd: ₹{Number(inv.paidAmount).toFixed(2)}
              </div>
            )}
          </div>
        );
      },
    },
    {
      key: 'actions',
      header: 'Actions',
      sortable: false,
      align: 'center',
      className: 'whitespace-nowrap',
      headerClassName: 'whitespace-nowrap',
      render: (_, inv) => {
        const hasDue = Number(inv.dueAmount || 0) > 0.01;
        const isCancelled = inv.paymentStatus === 'CANCELLED';
        const isPending = inv.paymentStatus === 'PENDING';

        return (
          <div className="flex items-center justify-center space-x-1.5">
            {hasDue && !isCancelled && canSettleDue && (
              <button
                id={`collect-due-btn-${inv.invoiceNumber}`}
                onClick={(e) => { e.stopPropagation(); openCollectDueModal(inv); }}
                className="px-2.5 py-1 bg-amber-500 hover:bg-amber-600 text-white rounded-md text-xs font-semibold flex items-center space-x-1 transition shadow-sm cursor-pointer"
                title="Collect Outstanding Balance"
              >
                <Wallet className="w-3 h-3" />
                <span>Settle Due</span>
              </button>
            )}

            {isPending && inv.paymentMethod === 'UPI_QR' && (
              <button
                onClick={(e) => { e.stopPropagation(); onOpenQrModal(inv); }}
                className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-900 rounded-full text-xs font-medium flex items-center space-x-1 border border-amber-200 transition cursor-pointer"
              >
                <QrCode className="w-3 h-3 text-amber-600" />
                <span>Scan QR</span>
              </button>
            )}

            {inv.paymentStatus === 'PAID' && inv.customer?.phone && canSendWhatsApp && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  const clean = (inv.customer.phone || '').replace(/\D/g, '').slice(-10);
                  if (clean) {
                    const brandName = (inv.store?.name || 'JI Perfume').toUpperCase();
                    const text = `*${brandName} - INVOICE ${inv.invoiceNumber}*\nDear ${inv.customer.name || 'Customer'},\nThank you for shopping at ${inv.store?.name || 'JI Perfume'}!\nGrand Total: ₹${Number(inv.grandTotal).toFixed(2)} (${inv.paymentStatus})\nVisit us again soon! 🌸`;
                    window.open(`https://api.whatsapp.com/send?phone=91${clean}&text=${encodeURIComponent(text)}`, '_blank');
                    billingService.sendWhatsApp(inv.id).catch(() => {});
                  }
                }}
                className="p-1.5 text-emerald-600 hover:text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition cursor-pointer"
                title={`Send bill to WhatsApp (+91 ${inv.customer.phone})`}
              >
                <MessageCircle className="w-3.5 h-3.5" />
              </button>
            )}

            {canPrintInvoice && (
              <button
                onClick={(e) => { e.stopPropagation(); onOpenPrintModal(inv); }}
                className="p-1.5 text-slate-500 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg transition cursor-pointer"
                title="Print / View Invoice"
              >
                <Printer className="w-3.5 h-3.5 text-slate-600" />
              </button>
            )}

            {!isCancelled && canCancelInvoice && (
              <button
                onClick={(e) => { e.stopPropagation(); handleCancelInvoice(inv); }}
                className="p-1.5 text-slate-400 hover:text-amber-600 hover:bg-amber-50 rounded-lg transition cursor-pointer"
                title="Cancel Invoice & Restore Stock"
              >
                <XCircle className="w-3.5 h-3.5" />
              </button>
            )}

            {canDeleteInvoice && (
              <button
                id={`delete-invoice-btn-${inv.invoiceNumber}`}
                onClick={(e) => { e.stopPropagation(); openDeleteModal(inv); }}
                className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition cursor-pointer"
                title="Delete Invoice Permanently"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        );
      },
    },
  ], [canSettleDue, canCancelInvoice, canDeleteInvoice, canSendWhatsApp, canPrintInvoice]);

  return (
    <div className="max-w-[1700px] mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6">
      
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-6">
        <div>
          <h2 className="text-2xl font-serif font-semibold text-slate-900">Invoices</h2>
          <p className="text-sm text-slate-500 mt-1 max-w-2xl">Every bill from every counter. Open one to print it or collect what is still due.</p>
        </div>

        {/* Search Bar & City Selector */}
        <div className="flex items-center space-x-2 w-full sm:w-auto min-w-0">
          <button
            onClick={fetchInvoices}
            className="p-2 bg-white hover:bg-slate-100 border border-slate-200 rounded-full text-slate-500 hover:text-slate-900 shadow-sm transition"
            title="Refresh Invoices"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-amber-500' : ''}`} />
          </button>
        </div>
      </div>

      {/* Status Filter Pills (Clean Wrap, Zero Horizontal Scroll) */}
      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 mb-4">
        {[
          { id: 'ALL', label: 'All Invoices' },
          { id: 'PARTIALLY_PAID', label: 'Money due', dot: 'bg-amber-500' },
          { id: 'PENDING', label: 'Awaiting payment', dot: 'bg-sky-500' },
          { id: 'PAID', label: 'Paid in full', dot: 'bg-emerald-500' },
          { id: 'CANCELLED', label: 'Cancelled', dot: 'bg-rose-500' },
        ].map((tab) => {
          const isActive = statusFilter === tab.id;
          return (
            <button
              key={tab.id}
              id={`filter-tab-${tab.id}`}
              type="button"
              onClick={() => handleStatusFilterChange(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                isActive
                  ? 'bg-amber-500 text-white font-semibold shadow-xs'
                  : 'bg-white hover:bg-slate-100 text-slate-700 hover:text-slate-900 border border-slate-200 shadow-2xs'
              }`}
            >
              {tab.dot && (
                <span className={`w-1.5 h-1.5 rounded-full ${tab.dot} ${isActive ? 'ring-1 ring-white' : ''} shrink-0`} />
              )}
              <span className="whitespace-nowrap">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {successMsg && (
        <div className="mb-4 px-3.5 py-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{successMsg}</span>
          </div>
          <button type="button" onClick={() => setSuccessMsg('')} className="text-emerald-600 hover:text-emerald-900 cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="mb-4 px-3.5 py-2.5 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button type="button" onClick={() => setErrorMsg('')} className="text-rose-600 hover:text-rose-900 cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Invoices DataTable */}
      <DataTable
        columns={columns}
        data={invoices}
        loading={loading}
        serverSide={true}
        totalCount={totalInvoices}
        page={page}
        onPageChange={setPage}
        pageSize={pageSize}
        onPageSizeChange={handlePageSizeChange}
        searchValue={search}
        onSearchChange={handleSearchChange}
        sortConfig={sortConfig}
        onSortChange={handleSortChange}
        searchPlaceholder="Instant search invoice #, customer, phone, counter..."
        defaultPageSize={10}
        pageSizeOptions={[10, 25, 50, 100]}
        emptyIcon={Receipt}
        emptyMessage="No records match the active criteria"
        emptySubtext="Try adjusting your status filter tab or outlet selection."
        initialSort={{ key: 'createdAt', direction: 'desc' }}
      />

      {/* Collect Due Settlement Modal */}
      {selectedDueInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/50 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md shadow-2xl overflow-hidden p-4 sm:p-6 text-left relative text-slate-900 my-auto max-h-[92vh] overflow-y-auto no-scrollbar">
            <button
              onClick={() => setSelectedDueInvoice(null)}
              className="absolute top-5 right-5 text-slate-400 hover:text-slate-900 transition p-1 rounded-full hover:bg-slate-100"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-center space-x-3 mb-5">
              <div className="w-10 h-10 rounded-lg bg-amber-500/15 border border-amber-400/30 flex items-center justify-center">
                <Wallet className="w-4 h-4 text-amber-600" />
              </div>
              <div>
                <h3 className="text-base font-serif text-slate-900 ">
                  Collect Customer Due
                </h3>
                <p className="text-xs text-slate-500 tabular-nums">
                  Invoice #{selectedDueInvoice.invoiceNumber} • {selectedDueInvoice.customer?.name || 'Guest'}
                </p>
              </div>
            </div>

            {/* Financial Ledger Snapshot */}
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 mb-4 space-y-2 text-xs">
              <div className="flex justify-between items-center text-slate-600">
                <span className="font-light">Invoice Grand Total:</span>
                <span className="tabular-nums text-slate-900 font-medium">₹{Number(selectedDueInvoice.grandTotal).toFixed(2)}</span>
              </div>
              <div className="flex justify-between items-center text-slate-600">
                <span className="font-light">Received Prior:</span>
                <span className="tabular-nums text-emerald-600 font-medium">₹{Number(selectedDueInvoice.paidAmount || 0).toFixed(2)}</span>
              </div>
              <div className="flex justify-between items-center pt-2.5 border-t border-slate-200">
                <span className="font-medium text-rose-700">Outstanding Balance:</span>
                <span className="tabular-nums text-rose-600 font-bold text-base">₹{Number(selectedDueInvoice.dueAmount).toFixed(2)}</span>
              </div>
            </div>

            {/* Settlement Form */}
            <form onSubmit={handleConfirmCollectDue} className="space-y-4">
              <div>
                <div className="flex justify-between items-center mb-1.5">
                  <label className="text-xs font-medium text-slate-700">
                    Amount to Collect (₹)
                  </label>
                  <button
                    type="button"
                    onClick={() => setCollectAmount(Number(selectedDueInvoice.dueAmount).toFixed(2))}
                    className="text-xs text-amber-700 hover:underline transition font-semibold whitespace-nowrap"
                  >
                    Collect Full Due
                  </button>
                </div>
                <div className="relative">
                  <span className="absolute left-3.5 top-2.5 text-slate-400 font-bold tabular-nums">₹</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    max={Number(selectedDueInvoice.dueAmount)}
                    value={collectAmount}
                    onChange={(e) => setCollectAmount(e.target.value)}
                    required
                    placeholder="0.00"
                    className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-200 focus:border-amber-500 rounded-md text-base font-bold tabular-nums text-slate-900 focus:outline-none transition shadow-sm"
                  />
                </div>
              </div>

              {/* Settlement Payment Method */}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Payment method
                </label>
                <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                  {[
                    { id: 'CASH', label: 'Cash', icon: Banknote },
                    { id: 'CARD', label: 'Card Swipe', icon: CreditCard },
                    { id: 'UPI', label: 'UPI / Direct', icon: QrCode },
                  ].map((m) => {
                    const Icon = m.icon;
                    const isSelected = collectMethod === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setCollectMethod(m.id)}
                        className={`flex items-center justify-center space-x-1.5 py-2 px-2 rounded-md text-xs font-medium border transition whitespace-nowrap shrink-0 ${
                          isSelected
                            ? 'bg-amber-50 border-amber-400 text-amber-950 shadow-sm font-semibold'
                            : 'bg-slate-50 border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span className="whitespace-nowrap">{m.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Reference / Staff Notes */}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Cashier Reference / Note (Optional)
                </label>
                <input
                  type="text"
                  value={collectNotes}
                  onChange={(e) => setCollectNotes(e.target.value)}
                  placeholder="e.g. Counter cash receipt / transaction ref"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 focus:border-amber-500 rounded-md text-xs text-slate-900 placeholder-slate-400 focus:outline-none transition font-sans shadow-sm"
                />
              </div>

              {collectError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-md flex items-center space-x-2 text-rose-700 text-xs">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  <span>{collectError}</span>
                </div>
              )}

              {/* Submit Buttons */}
              <div className="flex flex-col-reverse sm:flex-row gap-2 sm:gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedDueInvoice(null)}
                  className="w-full sm:flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-medium transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  id="confirm-collect-due-btn"
                  disabled={collectLoading}
                  className="w-full sm:flex-1 py-2.5 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-xs font-semibold flex items-center justify-center space-x-1.5 shadow-md transition disabled:opacity-50 cursor-pointer"
                >
                  {collectLoading ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <>
                      <span>Record Payment</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Invoice Confirmation Modal */}
      {selectedDeleteInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/50 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md shadow-2xl overflow-hidden p-4 sm:p-6 text-left relative text-slate-900 my-auto">
            <button
              type="button"
              onClick={() => !deleteLoading && setSelectedDeleteInvoice(null)}
              disabled={deleteLoading}
              className="absolute top-5 right-5 text-slate-400 hover:text-slate-900 transition p-1 rounded-full hover:bg-slate-100 cursor-pointer disabled:opacity-40"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-center space-x-3 mb-4">
              <div className="w-10 h-10 rounded-lg bg-rose-50 border border-rose-200 flex items-center justify-center shrink-0">
                <Trash2 className="w-4 h-4 text-rose-600" />
              </div>
              <div>
                <h3 className="text-base font-serif text-slate-900">
                  Delete Invoice
                </h3>
                <p className="text-xs text-slate-500 tabular-nums">
                  #{selectedDeleteInvoice.invoiceNumber} • ₹{Number(selectedDeleteInvoice.grandTotal || 0).toFixed(2)}
                </p>
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 mb-4 space-y-1.5 text-xs text-slate-600">
              <p>
                This will permanently remove invoice <strong className="text-slate-900">#{selectedDeleteInvoice.invoiceNumber}</strong>
                {selectedDeleteInvoice.customer?.name ? ` for ${selectedDeleteInvoice.customer.name}` : ''} along with its line items, payments, and saved PDF.
              </p>
              <p className="text-slate-500">
                Stock will not be restored when deleting this invoice.
              </p>
              <p className="text-amber-700">
                If this is the latest invoice, the next created bill will reuse #{selectedDeleteInvoice.invoiceNumber}.
              </p>
            </div>

            {deleteError && (
              <div className="mb-4 p-3 bg-rose-50 border border-rose-200 rounded-md flex items-center space-x-2 text-rose-700 text-xs">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{deleteError}</span>
              </div>
            )}

            <div className="flex flex-col-reverse sm:flex-row gap-2 sm:gap-2.5">
              <button
                type="button"
                onClick={() => setSelectedDeleteInvoice(null)}
                disabled={deleteLoading}
                className="w-full sm:flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-medium transition cursor-pointer disabled:opacity-50"
              >
                Keep Invoice
              </button>
              <button
                type="button"
                id="confirm-delete-invoice-btn"
                onClick={handleConfirmDelete}
                disabled={deleteLoading}
                className="w-full sm:flex-1 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-semibold flex items-center justify-center space-x-1.5 shadow-md transition disabled:opacity-50 cursor-pointer"
              >
                {deleteLoading ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete Permanently</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

import React, { useState } from 'react';
import { 
  X, 
  QrCode, 
  CheckCircle2, 
  Printer, 
  Copy, 
  Check, 
  Clock, 
  ArrowRight,
  ShieldCheck,
  Receipt,
  Banknote,
  CreditCard,
  Layers,
  BookOpen,
  MessageCircle,
  Send,
  RefreshCw,
  FileDown,
  AlertTriangle,
  AlertCircle
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { paymentService, billingService, getInvoicePdfUrl } from '../../services/api';
import { loadRazorpayScript } from '../../utils/loadRazorpay';
export default function DynamicQrModal({ invoiceData, onClose, onPrintInvoice, onPrintReceipt }) {
  const [copied, setCopied] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);
  const [utrInput, setUtrInput] = useState('');
  const [currentInvoice, setCurrentInvoice] = useState(invoiceData);
  const [currentStatus, setCurrentStatus] = useState(invoiceData?.paymentStatus || 'PENDING');
  const [txRef, setTxRef] = useState(invoiceData?.payment?.transactionReference || '');
  const [whatsappState, setWhatsappState] = useState(invoiceData?.whatsapp || null);
  const [isSendingWa, setIsSendingWa] = useState(false);
  const [waFeedback, setWaFeedback] = useState('');

  if (!invoiceData) return null;

  const qrDataUrl = invoiceData.payment?.qrDataUrl || invoiceData.qrCode?.qrDataUrl;
  const upiString = invoiceData.payment?.upiString || invoiceData.qrCode?.upiString;
  const grandTotal = Number(invoiceData.grandTotal || 0);

  const isSplit = invoiceData.paymentMethod === 'SPLIT';
  const isCredit = invoiceData.paymentMethod === 'CREDIT';
  const cashPay = invoiceData.payments?.find((p) => p.method === 'CASH');
  const cardPay = invoiceData.payments?.find((p) => p.method === 'CARD');
  const upiPay = invoiceData.payments?.find((p) => p.method === 'UPI_QR');
  const creditPay = invoiceData.payments?.find((p) => p.method === 'CREDIT');

  const cashAmount = invoiceData.splitDetails?.cashAmount ?? (cashPay ? Number(cashPay.amount) : 0);
  const cardAmount = invoiceData.splitDetails?.cardAmount ?? (cardPay ? Number(cardPay.amount) : 0);
  const upiAmount = invoiceData.splitDetails?.upiAmount ?? (upiPay ? Number(upiPay.amount) : (invoiceData.qrCode?.amount !== undefined ? Number(invoiceData.qrCode.amount) : (isCredit ? 0 : grandTotal)));
  const creditAmount = invoiceData.splitDetails?.creditAmount ?? (creditPay ? Number(creditPay.amount) : (isCredit ? grandTotal : Number(invoiceData.dueAmount || 0)));

  const handleCopyUpi = () => {
    if (upiString) {
      navigator.clipboard.writeText(upiString);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleConfirmPayment = async () => {
    try {
      setIsConfirming(true);
      const res = await paymentService.confirmPayment(invoiceData.id, {
        transactionReference: utrInput.trim() || undefined,
        method: invoiceData.paymentMethod || 'UPI_QR',
      });

      if (res.success) {
        setCurrentStatus(res.data.paymentStatus || 'PAID');
        setTxRef(res.data.transactionReference);
        if (res.data.invoice) {
          setCurrentInvoice(res.data.invoice);
        }
        if (res.data.whatsapp) {
          setWhatsappState(res.data.whatsapp);
          if (!res.data.whatsapp.success) {
            console.error('[WhatsApp Delivery Error on Mark As Paid]:', res.data.whatsapp.message);
          } else {
            console.log('[WhatsApp Delivery Success]:', res.data.whatsapp);
          }
        }
        confetti({
          particleCount: 80,
          spread: 70,
          origin: { y: 0.6 },
          colors: ['#0A47E5', '#00A3FF', '#E5C07B', '#10B981'],
        });

        window.dispatchEvent(new CustomEvent('catalog:refresh'));
        window.dispatchEvent(new CustomEvent('invoices:refresh'));
      }
    } catch (err) {
      console.error('Failed to confirm payment:', err);
      alert('Failed to update payment status: ' + (err.response?.data?.message || err.message));
    } finally {
      setIsConfirming(false);
    }
  };

  const handleResendWhatsApp = async () => {
    try {
      setIsSendingWa(true);
      setWaFeedback('');
      const res = await billingService.sendWhatsApp(invoiceData.id);
      const waData = res.data?.data || res.data;
      if (waData) {
        setWhatsappState(waData);
        if (waData.success) {
          setWaFeedback('Bill sent to WhatsApp successfully!');
        } else {
          setWaFeedback(waData.message || 'WhatsApp delivery failed via API.');
        }
        setTimeout(() => setWaFeedback(''), 5000);
      }
    } catch (err) {
      console.error('WhatsApp re-send error:', err);
      const errMsg = err.response?.data?.message || err.message || 'Could not send via API';
      setWaFeedback(`Error: ${errMsg}`);
      setTimeout(() => setWaFeedback(''), 5000);
    } finally {
      setIsSendingWa(false);
    }
  };

  const handlePayWithRazorpay = async () => {
  try {
    // 1. Ensure Razorpay script is loaded
    const isLoaded = await loadRazorpayScript();
    if (!isLoaded) {
      alert('Razorpay SDK failed to load. Are you online?');
      return;
    }

    // 2. Request backend to create an Order
    const orderRes = await paymentService.createRazorpayOrder(invoiceData.id);
    if (!orderRes.success) {
      alert(orderRes.message || 'Could not initiate Razorpay order');
      return;
    }

    const { orderId, amount, currency, customerName, customerPhone } = orderRes.data;

    // 3. Configure checkout options
    const options = {
      key: import.meta.env.VITE_RAZORPAY_KEY_ID,
      amount: amount,
      currency: currency,
      name: 'J I PERFUME',
      description: `Invoice #${invoiceData.invoiceNumber}`,
      order_id: orderId,
      prefill: {
        name: customerName,
        contact: customerPhone,
      },
      theme: {
        color: '#D97706', // Amber brand color matching your POS
      },
      handler: async function (response) {
        // 4. Verify payment on backend
        try {
          const verifyRes = await paymentService.verifyRazorpayPayment(invoiceData.id, {
            razorpay_order_id: response.razorpay_order_id,
            razorpay_payment_id: response.razorpay_payment_id,
            razorpay_signature: response.razorpay_signature,
          });

          if (verifyRes.success) {
            // Trigger UI success state, print modals, or confetti
            setCurrentStatus('PAID');
            setTxRef(response.razorpay_payment_id);
            if (verifyRes.data?.invoice) {
              setCurrentInvoice(verifyRes.data.invoice);
            }
            if (verifyRes.data?.whatsapp) {
              setWhatsappState(verifyRes.data.whatsapp);
            }
            confetti({
              particleCount: 80,
              spread: 70,
              origin: { y: 0.6 },
              colors: ['#0A47E5', '#00A3FF', '#E5C07B', '#10B981'],
            });
            window.dispatchEvent(new CustomEvent('catalog:refresh'));
            window.dispatchEvent(new CustomEvent('invoices:refresh'));
          }
        } catch (err) {
          alert('Payment verification failed');
        }
      },
      modal: {
        ondismiss: function () {
          console.log('Payment checkout closed');
        },
      },
    };

    // 5. Open Razorpay popup
    const razorpayWindow = new window.Razorpay(options);
    razorpayWindow.open();
  } catch (err) {
    console.error('Razorpay Error:', err);
  }
};

  const customerPhone = invoiceData.customer?.phone || invoiceData.customerPhone || '';
  const customerName = invoiceData.customer?.name || 'Customer';
  const cleanPhone = customerPhone.replace(/\D/g, '').slice(-10);

  const getDirectWhatsAppUrl = () => {
    if (whatsappState?.whatsappUrl) return whatsappState.whatsappUrl;
    if (!cleanPhone) return null;
    const pdfUrl = getInvoicePdfUrl(invoiceData.id);
    const storeName = invoiceData.store?.name || 'JI Perfume';
    const text = `✨ *${storeName.toUpperCase()} - TAX INVOICE* ✨\n━━━━━━━━━━━━━━━━━━━━━━━━━━\nDear *${customerName}*,\nThank you for shopping at *${storeName}*!\n\n🧾 *Bill Number:* ${invoiceData.invoiceNumber}\n💰 *Grand Total:* ₹${grandTotal.toFixed(2)}\n💳 *Payment:* ${invoiceData.paymentMethod || 'UPI QR'} · *${isPaid ? 'PAID IN FULL ✅' : 'PARTIALLY PAID ⏳'}*\n━━━━━━━━━━━━━━━━━━━━━━━━━━\n📄 *Download Official PDF Invoice:*\n${pdfUrl}\n━━━━━━━━━━━━━━━━━━━━━━━━━━\n📍 Outlet: ${storeName}${invoiceData.store?.city?.name ? `, ${invoiceData.store.city.name}` : ''}\nWe hope you love your fragrance! Visit us again soon. 🌸`;
    return `https://api.whatsapp.com/send?phone=91${cleanPhone}&text=${encodeURIComponent(text)}`;
  };

  const handleOpenWhatsAppWithPdf = () => {
    try {
      const pdfUrl = getInvoicePdfUrl(invoiceData.id);
      
      // Auto-download PDF so cashier has it ready to attach in WhatsApp
      const link = document.createElement('a');
      link.href = pdfUrl;
      link.download = `JI-Perfume-Invoice-${invoiceData.invoiceNumber}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      // Open WhatsApp chat
      const directUrl = getDirectWhatsAppUrl();
      if (directUrl) {
        window.open(directUrl, '_blank');
      }
      setWaFeedback('PDF downloaded & WhatsApp opened! You can attach the PDF in chat.');
      setTimeout(() => setWaFeedback(''), 6000);
    } catch (e) {
      console.warn('PDF download error:', e);
    }
  };

  const isPaid = currentStatus === 'PAID';
  const isPartial = currentStatus === 'PARTIALLY_PAID' || isCredit || (isSplit && creditAmount > 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/50 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full overflow-hidden shadow-2xl relative max-h-[92vh] flex flex-col my-auto">
        
        {/* Modal Header */}
        <div className="bg-slate-50/80 p-5 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className={`h-10 w-10 rounded-lg border flex items-center justify-center ${
 isCredit ? 'bg-rose-500/10 border-rose-500/30 text-rose-500' :
 isSplit ? 'bg-amber-500/10 border-amber-500/30 text-amber-600' :
 'bg-amber-500/10 border-amber-500/30 text-amber-600'
 }`}>
              {isCredit ? <BookOpen className="w-4 h-4" /> : isSplit ? <Layers className="w-4 h-4" /> : <QrCode className="w-4 h-4" />}
            </div>
            <div>
              <h3 className="text-base font-serif text-slate-900 ">
                {isCredit ? 'Credit bill' : isSplit ? 'Split payment' : 'UPI payment'}
              </h3>
              <p className="text-xs text-slate-500 tabular-nums">
                Invoice #{invoiceData.invoiceNumber}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-full hover:bg-slate-100 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-6 flex flex-col items-center text-center space-y-3.5 sm:space-y-4 overflow-y-auto no-scrollbar">
          
          {/* Status Badge */}
          {isPaid ? (
            <div className="w-full bg-emerald-500/10 border border-emerald-500/25 text-slate-600 py-2.5 px-4 rounded-md flex items-center justify-center space-x-2 text-sm font-medium whitespace-nowrap">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
              <span className="whitespace-nowrap">Paid in full</span>
            </div>
          ) : isPartial ? (
            <div className="w-full bg-amber-500/10 border border-amber-500/25 text-amber-700 py-2 px-4 rounded-md flex items-center justify-center space-x-2 text-sm font-medium whitespace-nowrap">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 hover:bg-amber-600 shrink-0" />
              <span className="whitespace-nowrap">Part paid. Still due: ₹{creditAmount.toFixed(2)}</span>
            </div>
          ) : (
            <div className="w-full bg-slate-100 border border-slate-200 text-slate-600 py-2 px-4 rounded-md flex items-center justify-center space-x-2 text-sm font-medium whitespace-nowrap">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 hover:bg-amber-600 shrink-0" />
              <span className="whitespace-nowrap">Waiting for the customer to pay</span>
            </div>
          )}

          {/* Split Tender Breakdown Box (if Split or Credit) */}
          {(isSplit || isCredit) && (
            <div className="w-full bg-slate-50 border border-slate-200 rounded-lg p-3 text-left space-y-1.5 text-xs">
              <div className="text-[11px] text-amber-600 font-semibold flex items-center space-x-1.5 mb-1 whitespace-nowrap">
                <Layers className="w-3 h-3 shrink-0" />
                <span className="whitespace-nowrap">How this bill is paid</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                {cashAmount > 0 && (
                  <div className="p-2 bg-white border border-slate-200 rounded-md whitespace-nowrap">
                    <span className="text-[11px] text-slate-600 flex items-center justify-center space-x-1 whitespace-nowrap">
                      <Banknote className="w-3 h-3 shrink-0" />
                      <span className="whitespace-nowrap">Cash</span>
                    </span>
                    <span className="text-xs font-semibold text-slate-900 tabular-nums mt-0.5 block whitespace-nowrap">
                      ₹{cashAmount.toFixed(2)}
                    </span>
                  </div>
                )}
                {cardAmount > 0 && (
                  <div className="p-2 bg-white border border-slate-200 rounded-md whitespace-nowrap">
                    <span className="text-[11px] text-slate-600 flex items-center justify-center space-x-1 whitespace-nowrap">
                      <CreditCard className="w-3 h-3 shrink-0" />
                      <span className="whitespace-nowrap">Card</span>
                    </span>
                    <span className="text-xs font-semibold text-slate-900 tabular-nums mt-0.5 block whitespace-nowrap">
                      ₹{cardAmount.toFixed(2)}
                    </span>
                  </div>
                )}
                {upiAmount > 0 && (
                  <div className="p-2 bg-white border border-slate-200 rounded-md whitespace-nowrap">
                    <span className="text-[11px] text-amber-700 flex items-center justify-center space-x-1 whitespace-nowrap">
                      <QrCode className="w-3 h-3 shrink-0" />
                      <span className="whitespace-nowrap">UPI QR</span>
                    </span>
                    <span className="text-xs font-semibold text-slate-900 tabular-nums mt-0.5 block whitespace-nowrap">
                      ₹{upiAmount.toFixed(2)}
                    </span>
                  </div>
                )}
                {creditAmount > 0 && (
                  <div className="p-2 bg-rose-50 border border-rose-200 rounded-md whitespace-nowrap">
                    <span className="text-[11px] text-rose-600 flex items-center justify-center space-x-1 whitespace-nowrap">
                      <BookOpen className="w-3 h-3 shrink-0" />
                      <span className="whitespace-nowrap">On credit</span>
                    </span>
                    <span className="text-xs font-semibold text-rose-600 tabular-nums mt-0.5 block whitespace-nowrap">
                      ₹{creditAmount.toFixed(2)}
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Amount Display */}
          <div>
            <div className="text-[11px] text-slate-500 font-medium">
              {upiAmount > 0 ? 'Amount to pay' : isPartial ? 'Total and amount due' : 'Bill total'}
            </div>
            <div className="text-3xl font-bold text-amber-600 tabular-nums mt-1">
              ₹{(upiAmount > 0 ? upiAmount : grandTotal).toFixed(2)}
            </div>
            <div className="text-xs text-slate-500 mt-0.5 font-light">
              {creditAmount > 0 && <span className="text-rose-500 font-medium mr-1.5">Due: ₹{creditAmount.toFixed(2)} •</span>}
              Inclusive of 18% GST (CGST 9% + SGST 9%)
            </div>
          </div>
                    {/* Razorpay Online Payment Box */}
          {!isPaid ? (
            <div className="w-full p-4 bg-amber-50/60 border border-amber-200 rounded-xl flex flex-col items-center gap-3 text-center">
              <div className="w-12 h-12 rounded-full bg-amber-500/10 text-amber-700 flex items-center justify-center">
                <CreditCard className="w-6 h-6" />
              </div>
              <div>
                <h4 className="text-sm font-semibold text-slate-900">Instant Online Payment</h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  Scan QR, Google Pay, PhonePe, Paytm, or pay with Debit/Credit Card
                </p>
              </div>

              <div className="w-full flex flex-col gap-2">
                {import.meta.env.VITE_ENABLE_RAZORPAY === 'true' && (
                  <button
                    type="button"
                    onClick={handlePayWithRazorpay}
                    className="w-full py-3 px-4 bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-700 hover:to-amber-800 text-white font-semibold rounded-lg text-sm shadow transition flex items-center justify-center space-x-2 cursor-pointer"
                  >
                    <CreditCard className="w-4 h-4" />
                    <span>Open Razorpay Checkout</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleConfirmPayment}
                  disabled={isConfirming}
                  className="w-full py-3 px-4 bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-400 disabled:cursor-wait text-white font-semibold rounded-lg text-sm shadow transition flex items-center justify-center space-x-2 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{isConfirming ? 'Confirming & Sending WhatsApp…' : 'Payment Done'}</span>
                </button>
              </div>
              <p className="text-[11px] text-slate-500">
                Clicking <strong className="text-slate-700">Payment Done</strong> marks the bill paid, sends the invoice PDF on WhatsApp, and unlocks PDF &amp; print buttons.
              </p>
            </div>
          ) : (
            <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl w-full text-center">
              <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto mb-1.5 drop-shadow" />
              <h4 className="text-sm font-semibold text-slate-900">Payment Completed</h4>
              <span className="text-xs tabular-nums text-slate-600 mt-0.5 block">Ref: {txRef}</span>
            </div>
          )}
          {/* WhatsApp Bill Dispatch Status & Action */}
          {isPaid && (
            <div className={`w-full p-3.5 rounded-xl border text-left transition ${
              !cleanPhone
                ? 'bg-amber-50/90 border-amber-300 text-amber-950'
                : whatsappState?.success
                ? 'bg-emerald-50/90 border-emerald-300 text-emerald-950'
                : 'bg-rose-50/90 border-rose-300 text-rose-950'
            }`}>
              {!cleanPhone ? (
                <div className="flex items-center space-x-2.5">
                  <div className="p-2 rounded-full shadow-xs shrink-0 text-white bg-amber-600">
                    <AlertTriangle className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-semibold flex items-center gap-1.5">
                      <span>WhatsApp Bill Skipped</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded font-semibold bg-amber-200 text-amber-900">
                        Missing Mobile
                      </span>
                    </h4>
                    <p className="text-xs text-amber-800 mt-1">
                      No valid 10-digit customer mobile number found for <strong>{customerName}</strong>. Please add customer phone to send bills via WhatsApp.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-2.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start space-x-2.5">
                      <div className={`p-2 rounded-full shadow-xs shrink-0 text-white mt-0.5 ${
                        whatsappState?.success ? 'bg-emerald-600' : 'bg-rose-600'
                      }`}>
                        {whatsappState?.success ? (
                          <MessageCircle className="w-4 h-4" />
                        ) : (
                          <AlertCircle className="w-4 h-4" />
                        )}
                      </div>
                      <div>
                        <h4 className="text-xs font-semibold flex items-center gap-1.5 flex-wrap">
                          <span>{whatsappState?.success ? 'Bill Auto-Sent to WhatsApp' : 'WhatsApp Delivery Status'}</span>
                          <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                            whatsappState?.success 
                              ? 'bg-emerald-200 text-emerald-900' 
                              : 'bg-rose-200 text-rose-900 border border-rose-300'
                          }`}>
                            {whatsappState?.success ? 'Delivered / Queued' : 'API Action Needed'}
                          </span>
                        </h4>
                        <p className="text-xs mt-0.5 opacity-90">
                          Recipient: <strong className="font-semibold">+91 {cleanPhone}</strong> ({customerName})
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
                      {getDirectWhatsAppUrl() && (
                        <button
                          type="button"
                          onClick={handleOpenWhatsAppWithPdf}
                          className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md text-xs font-semibold flex items-center space-x-1.5 transition shadow-sm cursor-pointer whitespace-nowrap"
                          title="Downloads PDF Bill & Opens WhatsApp chat"
                        >
                          <Send className="w-3 h-3 text-white" />
                          <span>Send on WhatsApp</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleResendWhatsApp}
                        disabled={isSendingWa}
                        className="px-2.5 py-1.5 bg-white hover:bg-slate-100 text-slate-700 text-xs font-medium rounded-md border border-slate-300 transition flex items-center space-x-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                        title="Trigger auto-send via API"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isSendingWa ? 'animate-spin' : ''}`} />
                        <span>{isSendingWa ? 'Sending…' : 'Retry API'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Validation / Error Callout Banner */}
                  {!whatsappState?.success && whatsappState?.message && (
                    <div className="p-2.5 bg-white/90 border border-rose-200 rounded-lg text-xs text-rose-900 flex items-start gap-2 shadow-2xs">
                      <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      <div className="flex-1">
                        <p className="font-semibold text-rose-950">
                          {whatsappState.message}
                        </p>
                        <p className="text-[11px] text-rose-800 mt-0.5">
                          💡 <strong>Fast Alternative:</strong> Click the green <strong>"Send on WhatsApp"</strong> button above to download the PDF bill and open the customer's chat with 1 click.
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Success notification */}
                  {whatsappState?.success && (
                    <p className="text-xs text-emerald-800 font-medium">
                      ✅ {whatsappState.message || 'Bill and tax invoice PDF dispatched to customer WhatsApp.'}
                    </p>
                  )}

                  {/* Live retry feedback */}
                  {waFeedback && (
                    <p className="text-xs font-semibold text-slate-800 bg-white/80 px-2 py-1 rounded border border-slate-200">
                      ℹ️ {waFeedback}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Print & PDF Actions (enabled only after payment is PAID) */}
          <div className="w-full pt-3 border-t border-slate-200 space-y-2">
            {!isPaid && (
              <p className="text-[11px] text-slate-500 text-center">
                Complete payment to enable PDF download &amp; print buttons.
              </p>
            )}
            <div className="w-full grid grid-cols-1 sm:grid-cols-3 gap-2 whitespace-nowrap">
              {isPaid ? (
                <a
                  href={getInvoicePdfUrl(currentInvoice.id)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="py-2.5 px-3 bg-slate-900 hover:bg-black text-amber-400 hover:text-amber-300 rounded-md text-xs font-semibold flex items-center justify-center space-x-1.5 transition shadow-xs whitespace-nowrap"
                  title="Download or view official A4 Tax Invoice PDF"
                >
                  <FileDown className="w-3.5 h-3.5 shrink-0" />
                  <span className="whitespace-nowrap">Download PDF Bill</span>
                </a>
              ) : (
                <button
                  type="button"
                  disabled
                  className="py-2.5 px-3 bg-slate-100 text-slate-400 rounded-md text-xs font-semibold flex items-center justify-center space-x-1.5 border border-slate-200 cursor-not-allowed opacity-60 whitespace-nowrap"
                  title="Complete payment first to download PDF"
                >
                  <FileDown className="w-3.5 h-3.5 shrink-0" />
                  <span className="whitespace-nowrap">Download PDF Bill</span>
                </button>
              )}

              <button
                type="button"
                disabled={!isPaid}
                onClick={() => isPaid && onPrintInvoice(currentInvoice)}
                className={`py-2.5 px-3 rounded-md text-xs font-medium flex items-center justify-center space-x-1.5 border border-slate-200 transition whitespace-nowrap ${
                  isPaid
                    ? 'bg-slate-100 hover:bg-slate-200 text-slate-700 hover:text-slate-900 cursor-pointer'
                    : 'bg-slate-100 text-slate-400 cursor-not-allowed opacity-60'
                }`}
                title={isPaid ? 'View / Print A4 Tax Invoice' : 'Complete payment first to print invoice'}
              >
                <Printer className={`w-3.5 h-3.5 shrink-0 ${isPaid ? 'text-amber-600' : 'text-slate-400'}`} />
                <span className="whitespace-nowrap">A4 Tax Invoice</span>
              </button>

              <button
                type="button"
                disabled={!isPaid}
                onClick={() => isPaid && onPrintReceipt(currentInvoice)}
                className={`py-2.5 px-3 rounded-md text-xs font-medium flex items-center justify-center space-x-2 border border-slate-200 transition whitespace-nowrap ${
                  isPaid
                    ? 'bg-slate-100 hover:bg-slate-200 text-slate-700 hover:text-slate-900 cursor-pointer'
                    : 'bg-slate-100 text-slate-400 cursor-not-allowed opacity-60'
                }`}
                title={isPaid ? 'Print 80mm thermal receipt' : 'Complete payment first to print receipt'}
              >
                <Receipt className={`w-3.5 h-3.5 shrink-0 ${isPaid ? 'text-slate-600' : 'text-slate-400'}`} />
                <span className="whitespace-nowrap">Print receipt</span>
              </button>
            </div>
          </div>

        </div>

      </div>
    </div>
  );
}

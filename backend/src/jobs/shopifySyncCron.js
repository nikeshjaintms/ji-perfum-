import cron from 'node-cron';
import {
  getShopifyConfigStatus,
  pullInventoryFromShopify,
  pullOrdersFromShopify,
} from '../modules/shopify/shopify.service.js';

let isSyncRunning = false;
let warnedProtectedCustomerData = false;

export async function runShopifySyncCycle() {
  if (isSyncRunning) return;
  const { readyForApi } = getShopifyConfigStatus();
  if (!readyForApi) return;

  isSyncRunning = true;
  try {
    const invResult = await pullInventoryFromShopify();
    let orderResult = { importedCount: 0 };

    try {
      orderResult = await pullOrdersFromShopify();
    } catch (orderErr) {
      if (orderErr.message?.includes('protected customer data')) {
        if (!warnedProtectedCustomerData) {
          warnedProtectedCustomerData = true;
          console.warn(
            '⚠️ [SHOPIFY SYNC]: Order pull skipped — app is not approved for Protected Customer Data in Shopify Partners. Inventory sync continues normally.'
          );
        }
      } else {
        throw orderErr;
      }
    }

    if (invResult.updatedCount > 0 || orderResult.importedCount > 0) {
      console.log(
        `🛍️ [SHOPIFY SYNC]: Updated ${invResult.updatedCount} stock item(s), imported ${orderResult.importedCount} order(s).`
      );
    }
  } catch (err) {
    console.error('❌ [SHOPIFY SYNC CRON ERROR]:', err.message);
  } finally {
    isSyncRunning = false;
  }
}

export function initShopifySyncCron() {
  const schedule = process.env.SHOPIFY_SYNC_CRON || '*/3 * * * *';
  cron.schedule(schedule, () => {
    runShopifySyncCycle();
  });
  console.log(`🛍️ Shopify auto-sync cron scheduled (${schedule})`);
}

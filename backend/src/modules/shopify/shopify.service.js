import { prisma } from '../../config/prisma.js';

const SHOPIFY_API_VERSION = process.env.SHOPIFY_API_VERSION || '2025-01';

let cachedToken = null;
let cachedTokenExpiresAt = 0;

function getShopifyCredentials() {
  const storeDomain = (process.env.SHOPIFY_STORE_DOMAIN || '').trim().replace(/^https?:\/\//, '').replace(/\/$/, '');
  const accessToken = (process.env.SHOPIFY_ACCESS_TOKEN || '').trim();
  const clientId = (process.env.CLIENT_ID || '').trim();
  const clientSecret = (process.env.CLIENT_SECRET_KEY || '').trim();
  const secretKey = (process.env.SHOPIFY_SECRET_KEY || '').trim();

  return {
    storeDomain,
    accessToken,
    clientId,
    clientSecret,
    secretKey,
    canUseClientCredentials: Boolean(storeDomain && clientId && clientSecret),
    isReadyForApi: Boolean(storeDomain && (accessToken || (clientId && clientSecret))),
  };
}

async function getValidAccessToken() {
  const { storeDomain, accessToken, clientId, clientSecret, canUseClientCredentials } = getShopifyCredentials();

  if (accessToken) {
    return accessToken;
  }

  if (!canUseClientCredentials) {
    const err = new Error(
      'Shopify Admin API requires SHOPIFY_STORE_DOMAIN and either SHOPIFY_ACCESS_TOKEN or CLIENT_ID + CLIENT_SECRET_KEY in backend/.env'
    );
    err.statusCode = 400;
    throw err;
  }

  // Return cached token if still valid (with 60s buffer)
  if (cachedToken && Date.now() < cachedTokenExpiresAt - 60_000) {
    return cachedToken;
  }

  const response = await fetch(`https://${storeDomain}/admin/oauth/access_token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: clientId,
      client_secret: clientSecret,
    }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.access_token) {
    const err = new Error(
      data.error_description || data.error || `Shopify client_credentials auth failed (${response.status})`
    );
    err.statusCode = response.status || 401;
    throw err;
  }

  cachedToken = data.access_token;
  const expiresInSec = Number(data.expires_in) || 86399;
  cachedTokenExpiresAt = Date.now() + expiresInSec * 1000;
  return cachedToken;
}

async function shopifyRequest(endpoint, { method = 'GET', body } = {}) {
  const { storeDomain, isReadyForApi } = getShopifyCredentials();
  if (!isReadyForApi) {
    const err = new Error(
      'Shopify Admin API requires SHOPIFY_STORE_DOMAIN (e.g. your-store.myshopify.com) and credentials in backend/.env'
    );
    err.statusCode = 400;
    throw err;
  }

  const token = await getValidAccessToken();
  const url = `https://${storeDomain}/admin/api/${SHOPIFY_API_VERSION}${endpoint}`;
  const response = await fetch(url, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'X-Shopify-Access-Token': token,
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(data.errors ? JSON.stringify(data.errors) : `Shopify API error (${response.status})`);
    err.statusCode = response.status;
    throw err;
  }

  return data;
}

export function getShopifyConfigStatus() {
  const creds = getShopifyCredentials();
  return {
    configured: {
      SHOPIFY_SECRET_KEY: Boolean(creds.secretKey),
      CLIENT_ID: Boolean(creds.clientId),
      CLIENT_SECRET_KEY: Boolean(creds.clientSecret),
      SHOPIFY_STORE_DOMAIN: Boolean(creds.storeDomain),
      SHOPIFY_ACCESS_TOKEN: Boolean(creds.accessToken),
    },
    apiVersion: SHOPIFY_API_VERSION,
    readyForApi: creds.isReadyForApi,
  };
}

export async function pushProductsToShopify({ productIds = [] } = {}) {
  const where = {
    isActive: true,
    ...(productIds.length > 0 ? { id: { in: productIds } } : {}),
  };

  const products = await prisma.product.findMany({
    where,
    include: { category: true },
    orderBy: { createdAt: 'desc' },
  });

  const results = [];
  for (const product of products) {
    const payload = {
      product: {
        title: product.name,
        body_html: product.description || product.fragranceNotes || '',
        vendor: product.brand || 'J I PERFUME',
        product_type: product.category?.name || 'Perfume',
        status: product.isActive ? 'active' : 'draft',
        variants: [
          {
            sku: product.sku,
            barcode: product.barcode || undefined,
            price: String(product.sellingPrice),
            inventory_management: 'shopify',
            inventory_quantity: product.stockQuantity,
          },
        ],
      },
    };

    const created = await shopifyRequest('/products.json', {
      method: 'POST',
      body: payload,
    });

    results.push({
      erpProductId: product.id,
      sku: product.sku,
      shopifyProductId: created.product?.id || null,
    });
  }

  return { syncedCount: results.length, results };
}

export async function pullInventoryFromShopify() {
  const data = await shopifyRequest('/products.json?limit=250');
  const shopifyProducts = data.products || [];

  const updates = [];
  for (const sp of shopifyProducts) {
    for (const variant of sp.variants || []) {
      if (!variant.sku || typeof variant.inventory_quantity !== 'number') continue;

      const erpProduct = await prisma.product.findUnique({
        where: { sku: variant.sku },
        select: { id: true, sku: true, stockQuantity: true },
      });

      if (!erpProduct) continue;

      const shopifyIds = {
        shopifyProductId: String(sp.id),
        shopifyVariantId: String(variant.id),
        shopifyInventoryItemId: variant.inventory_item_id ? String(variant.inventory_item_id) : null,
        lastShopifySyncAt: new Date(),
      };

      if (erpProduct.stockQuantity !== variant.inventory_quantity) {
        await prisma.product.update({
          where: { id: erpProduct.id },
          data: {
            stockQuantity: variant.inventory_quantity,
            ...shopifyIds,
          },
        });
        updates.push({
          sku: variant.sku,
          previousStock: erpProduct.stockQuantity,
          newStock: variant.inventory_quantity,
        });
      } else {
        await prisma.product.update({
          where: { id: erpProduct.id },
          data: shopifyIds,
        });
      }
    }
  }

  return { checkedProducts: shopifyProducts.length, updatedCount: updates.length, updates };
}

export async function syncInventoryToShopify({ storeId } = {}) {
  const data = await shopifyRequest('/products.json?limit=250');
  const shopifyProducts = data.products || [];

  const locationsData = await shopifyRequest('/locations.json');
  const primaryLocationId = locationsData.locations?.[0]?.id;
  if (!primaryLocationId) {
    const err = new Error('No Shopify location found to update inventory levels');
    err.statusCode = 400;
    throw err;
  }

  const synced = [];
  for (const sp of shopifyProducts) {
    for (const variant of sp.variants || []) {
      if (!variant.sku || !variant.inventory_item_id) continue;

      const erpProduct = await prisma.product.findUnique({
        where: { sku: variant.sku },
        include: storeId
          ? { stockBalances: { where: { storeId } } }
          : undefined,
      });

      if (!erpProduct) continue;

      const targetQty = storeId
        ? erpProduct.stockBalances?.[0]?.quantity ?? 0
        : erpProduct.stockQuantity;

      await shopifyRequest('/inventory_levels/set.json', {
        method: 'POST',
        body: {
          location_id: primaryLocationId,
          inventory_item_id: variant.inventory_item_id,
          available: targetQty,
        },
      });

      synced.push({
        sku: variant.sku,
        inventoryItemId: variant.inventory_item_id,
        available: targetQty,
      });
    }
  }

  return { locationId: primaryLocationId, syncedCount: synced.length, synced };
}

export async function pullOrdersFromShopify() {
  const data = await shopifyRequest('/orders.json?status=any&limit=50');
  const orders = data.orders || [];

  const imported = [];
  for (const order of orders) {
    const shopifyOrderId = String(order.id);
    const existing = await prisma.shopifyOrder.findUnique({
      where: { shopifyOrderId },
      select: { id: true },
    });
    if (existing) continue;

    const lineItems = order.line_items || [];
    const matchedItems = [];
    for (const item of lineItems) {
      if (!item.sku) continue;
      const product = await prisma.product.findUnique({
        where: { sku: item.sku },
        select: { id: true, name: true, sku: true },
      });
      if (!product) continue;

      matchedItems.push({
        productId: product.id,
        productName: product.name,
        sku: product.sku,
        quantity: Number(item.quantity) || 1,
        unitPrice: Number(item.price) || 0,
      });
    }

    const subtotal = Number(order.subtotal_price) || 0;
    const taxAmount = Number(order.total_tax) || 0;
    const grandTotal = Number(order.total_price) || subtotal + taxAmount;
    const shopifyOrderNumber = order.name || `#${order.order_number || shopifyOrderId}`;
    const customerName = order.customer
      ? `${order.customer.first_name || ''} ${order.customer.last_name || ''}`.trim() || null
      : null;

    const created = await prisma.$transaction(async (tx) => {
      const savedOrder = await tx.shopifyOrder.create({
        data: {
          shopifyOrderId,
          shopifyOrderNumber,
          customerName,
          customerEmail: order.email || order.customer?.email || null,
          subtotal,
          taxAmount,
          grandTotal,
          financialStatus: order.financial_status || 'pending',
          fulfillmentStatus: order.fulfillment_status || null,
          lineItemsJson: lineItems.map((li) => ({
            sku: li.sku || null,
            title: li.title,
            quantity: li.quantity,
            price: li.price,
          })),
          orderDate: order.created_at ? new Date(order.created_at) : new Date(),
        },
      });

      for (const item of matchedItems) {
        await tx.product.update({
          where: { id: item.productId },
          data: { stockQuantity: { decrement: item.quantity } },
        });
      }

      return savedOrder;
    });

    imported.push({
      id: created.id,
      shopifyOrderNumber: created.shopifyOrderNumber,
      shopifyOrderId,
      grandTotal,
    });
  }

  return { checkedOrders: orders.length, importedCount: imported.length, imported };
}

export async function getShopifyDashboardData() {
  const status = getShopifyConfigStatus();

  const [syncedProducts, importedOrders, totalActiveProducts] = await Promise.all([
    prisma.product.findMany({
      where: { shopifyProductId: { not: null } },
      select: {
        id: true,
        name: true,
        sku: true,
        sellingPrice: true,
        stockQuantity: true,
        shopifyProductId: true,
        shopifyVariantId: true,
        lastShopifySyncAt: true,
      },
      orderBy: { lastShopifySyncAt: 'desc' },
      take: 50,
    }),
    prisma.shopifyOrder.findMany({
      select: {
        id: true,
        shopifyOrderId: true,
        shopifyOrderNumber: true,
        customerName: true,
        customerEmail: true,
        subtotal: true,
        taxAmount: true,
        grandTotal: true,
        financialStatus: true,
        fulfillmentStatus: true,
        lineItemsJson: true,
        orderDate: true,
      },
      orderBy: { orderDate: 'desc' },
      take: 50,
    }),
    prisma.product.count({ where: { isActive: true } }),
  ]);

  return {
    status,
    summary: {
      totalActiveProducts,
      syncedProductsCount: syncedProducts.length,
      importedOrdersCount: importedOrders.length,
      storeDomain: (process.env.SHOPIFY_STORE_DOMAIN || '').trim(),
    },
    syncedProducts,
    importedOrders: importedOrders.map((o) => ({
      id: o.id,
      invoiceNumber: o.shopifyOrderNumber,
      shopifyOrderId: o.shopifyOrderId,
      shopifyOrderNumber: o.shopifyOrderNumber,
      customerName: o.customerName,
      customerEmail: o.customerEmail,
      subtotal: o.subtotal,
      taxAmount: o.taxAmount,
      grandTotal: o.grandTotal,
      paymentStatus: (o.financialStatus || 'pending').toUpperCase(),
      fulfillmentStatus: o.fulfillmentStatus,
      lineItems: Array.isArray(o.lineItemsJson) ? o.lineItemsJson : [],
      createdAt: o.orderDate,
    })),
  };
}

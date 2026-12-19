import {
  getShopifyConfigStatus,
  pushProductsToShopify,
  pullInventoryFromShopify,
  syncInventoryToShopify,
  pullOrdersFromShopify,
  getShopifyDashboardData,
} from './shopify.service.js';

export const getStatus = async (req, res) => {
  try {
    const status = getShopifyConfigStatus();
    return res.json({ success: true, data: status });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
};

export const pushProducts = async (req, res) => {
  try {
    const { productIds } = req.body || {};
    const result = await pushProductsToShopify({
      productIds: Array.isArray(productIds) ? productIds : [],
    });
    return res.json({ success: true, data: result });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
};

export const pullInventory = async (req, res) => {
  try {
    const result = await pullInventoryFromShopify();
    return res.json({ success: true, data: result });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
};

export const syncInventory = async (req, res) => {
  try {
    const { storeId } = req.body || {};
    const result = await syncInventoryToShopify({ storeId });
    return res.json({ success: true, data: result });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
};

export const pullOrders = async (req, res) => {
  try {
    const { storeId } = req.body || {};
    const result = await pullOrdersFromShopify({
      cashierId: req.user?.id,
      storeId: storeId || req.user?.storeId,
    });
    return res.json({ success: true, data: result });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
};

export const getDashboard = async (req, res) => {
  try {
    const data = await getShopifyDashboardData();
    return res.json({ success: true, data });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
};

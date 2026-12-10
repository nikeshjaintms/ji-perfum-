import { Router } from 'express';
import { authenticate, authorize } from '../../middleware/auth.js';
import {
  getStatus,
  pushProducts,
  pullInventory,
  syncInventory,
  pullOrders,
} from './shopify.controller.js';

const router = Router();

router.get('/status', authenticate, getStatus);
router.post('/products/push', authenticate, authorize(['products:edit']), pushProducts);
router.post('/inventory/pull', authenticate, authorize(['products:stock']), pullInventory);
router.post('/inventory/sync', authenticate, authorize(['products:stock']), syncInventory);
router.post('/orders/pull', authenticate, authorize(['billing:create']), pullOrders);

export default router;

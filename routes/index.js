const express = require('express');

const {
  authenticate,
  adminOnly,
  workerOrAbove,
  customerOnly,
  workerOnly,
} = require('../middleware/auth');
const auth = require('../controllers/authController');
const users = require('../controllers/usersController');
const workers = require('../controllers/workersController');
const customers = require('../controllers/customersController');
const products = require('../controllers/productsController');
const orders = require('../controllers/ordersController');
const invoices = require('../controllers/invoicesController');
const finance = require('../controllers/financeController');
const inventory = require('../controllers/inventoryController');
const myAccount = require('../controllers/myAccountController');
const myWorker = require('../controllers/myWorkerController');
const workerLedger = require('../controllers/workerLedgerController');
const notifications = require('../controllers/notificationsController');
const hero = require('../controllers/heroController');
const site = require('../controllers/siteController');
const notes = require('../controllers/notesController');
const view = require('../controllers/viewController');

const router = express.Router();

// Authentication
router.post('/auth/login', auth.login);
router.post('/auth/register', auth.register);
router.get('/auth/me', authenticate, auth.getMe);

// User administration
router.get('/users', authenticate, adminOnly, users.getAllUsers);
router.patch('/users/:id/approve', authenticate, adminOnly, users.approveUser);
router.patch('/users/:id/link-customer', authenticate, adminOnly, users.linkCustomer);
router.patch('/users/:id/link-worker', authenticate, adminOnly, users.linkWorker);
router.patch('/users/:id', authenticate, adminOnly, users.updateUser);
router.delete('/users/:id', authenticate, adminOnly, users.deleteUser);

// Customer and worker accounts
router.get('/me/worker', authenticate, workerOnly, myWorker.getMyPanel);
router.get('/me/worker/ledger', authenticate, workerOnly, workerLedger.getMyLedger);
router.get('/me/account', authenticate, customerOnly, myAccount.getMyAccount);
router.get('/me/catalog', authenticate, customerOnly, myAccount.getCatalogForOrder);
router.post('/me/orders', authenticate, customerOnly, myAccount.createMyOrder);
router.get('/me/invoices/:id', authenticate, customerOnly, myAccount.getMyInvoice);
router.get('/me/stock', authenticate, customerOnly, myAccount.getMyStock);

// Notes
router.get('/notes/recipients', authenticate, workerOrAbove, notes.getRecipients);
router.get('/notes/received', authenticate, workerOrAbove, notes.listReceived);
router.delete('/notes/received/:id', authenticate, workerOrAbove, notes.leaveReceived);
router.get('/notes/unread-count', authenticate, workerOrAbove, notes.unreadCount);
router.get('/notes/files/:fileId/download', authenticate, workerOrAbove, notes.downloadFile);
router.patch('/notes/files/:fileId', authenticate, workerOrAbove, notes.renameFile);
router.delete('/notes/files/:fileId', authenticate, workerOrAbove, notes.removeFile);
router.post('/notes/:id/files', authenticate, workerOrAbove, notes.uploadFiles, notes.addFiles);
router.get('/notes/:id', authenticate, workerOrAbove, notes.getOne);
router.put('/notes/:id', authenticate, workerOrAbove, notes.update);
router.delete('/notes/:id', authenticate, workerOrAbove, notes.remove);
router.get('/notes', authenticate, workerOrAbove, notes.listMine);
router.post('/notes', authenticate, workerOrAbove, notes.create);

// Read-only worker product list
router.get('/worker/products', authenticate, workerOrAbove, view.getWorkerProducts);

// Public website data and admin uploads
router.get('/hero', hero.getAll);
router.post('/hero', authenticate, adminOnly, hero.upload.single('image'), hero.add);
router.delete('/hero/:id', authenticate, adminOnly, hero.remove);
router.get('/site/settings', site.getPublicSettings);
router.post('/site/logo', authenticate, adminOnly, site.upload.single('logo'), site.uploadLogo);

// Workers
router.get('/workers', authenticate, adminOnly, workers.getAll);
router.post('/workers', authenticate, adminOnly, workers.create);
router.post('/workers/day-entry', authenticate, adminOnly, workerLedger.saveDay);
router.post('/workers/attendance', authenticate, adminOnly, workers.logAttendance);
router.post('/workers/advances', authenticate, adminOnly, workers.addAdvance);
router.post('/workers/payments', authenticate, adminOnly, workers.addPayment);
router.get('/workers/:id/day', authenticate, adminOnly, workerLedger.getDay);
router.delete('/workers/:id/day', authenticate, adminOnly, workerLedger.deleteDay);
router.get('/workers/:id/ledger', authenticate, adminOnly, workerLedger.getLedger);
router.delete('/workers/:id/payments/:paymentId', authenticate, adminOnly, workerLedger.deletePayment);
router.get('/workers/:id/attendance', authenticate, adminOnly, workers.getAttendance);
router.get('/workers/:id/report', authenticate, adminOnly, workers.getReport);
router.get('/workers/:id/usage', authenticate, adminOnly, workers.getUsage);
router.get('/workers/:id', authenticate, adminOnly, workers.getOne);
router.put('/workers/:id', authenticate, adminOnly, workers.update);
router.delete('/workers/:id', authenticate, adminOnly, workers.remove);

// Customers
router.get('/customers', authenticate, adminOnly, customers.getAll);
router.post('/customers', authenticate, adminOnly, customers.create);
router.post('/customers/payments', authenticate, adminOnly, customers.addPayment);
router.get('/customers/:id/usage', authenticate, adminOnly, customers.getUsage);
router.get('/customers/:id', authenticate, adminOnly, customers.getOne);
router.put('/customers/:id', authenticate, adminOnly, customers.update);
router.delete('/customers/:id', authenticate, adminOnly, customers.remove);

// Notifications
router.get('/notifications', authenticate, adminOnly, notifications.getAll);
router.patch('/notifications/read-all', authenticate, adminOnly, notifications.markAllRead);
router.patch('/notifications/:id/read', authenticate, adminOnly, notifications.markRead);

// Products
router.get('/products/public', products.getPublic);
router.get('/products/categories', products.getCategories);
router.get('/products', authenticate, adminOnly, products.getAll);
router.post('/products', authenticate, adminOnly, products.upload.single('image'), products.create);
router.get('/products/:id', authenticate, adminOnly, products.getOne);
router.put('/products/:id', authenticate, adminOnly, products.upload.single('image'), products.update);
router.delete('/products/:id', authenticate, adminOnly, products.remove);

// Orders
router.get('/orders/next-number', authenticate, adminOnly, orders.getNextNumber);
router.get('/orders', authenticate, adminOnly, orders.getAll);
router.post(
  '/orders',
  authenticate,
  adminOnly,
  orders.upload.fields([
    { name: 'sample_image', maxCount: 1 },
    { name: 'design_file', maxCount: 1 },
  ]),
  orders.create,
);
router.patch('/orders/:id/status', authenticate, adminOnly, orders.updateStatus);
router.get('/orders/:id/usage', authenticate, adminOnly, orders.getUsage);
router.get('/orders/:id', authenticate, adminOnly, orders.getOne);
router.delete('/orders/:id', authenticate, adminOnly, orders.remove);

// Invoices
router.get('/invoices/next-number', authenticate, adminOnly, invoices.getNextNumber);
router.get('/invoices', authenticate, adminOnly, invoices.getAll);
router.post('/invoices', authenticate, adminOnly, invoices.create);
router.get('/invoices/:id', authenticate, adminOnly, invoices.getOne);
router.put('/invoices/:id', authenticate, adminOnly, invoices.update);
router.delete('/invoices/:id', authenticate, adminOnly, invoices.remove);

// Finance
router.get('/finance/income', authenticate, adminOnly, finance.getIncomes);
router.post('/finance/income', authenticate, adminOnly, finance.addIncome);
router.delete('/finance/income/:id', authenticate, adminOnly, finance.deleteIncome);
router.get('/finance/factory-expenses', authenticate, adminOnly, finance.getFactoryExpenses);
router.post('/finance/factory-expenses', authenticate, adminOnly, finance.addFactoryExpense);
router.delete('/finance/factory-expenses/:id', authenticate, adminOnly, finance.deleteFactoryExpense);
router.get('/finance/home-expenses', authenticate, adminOnly, finance.getHomeExpenses);
router.post('/finance/home-expenses', authenticate, adminOnly, finance.addHomeExpense);
router.delete('/finance/home-expenses/:id', authenticate, adminOnly, finance.deleteHomeExpense);
router.get('/finance/dashboard', authenticate, adminOnly, finance.getDashboard);

// Inventory
router.get('/inventory/raw', authenticate, adminOnly, inventory.getRawMaterials);
router.post('/inventory/raw', authenticate, adminOnly, inventory.addRawMaterial);
router.put('/inventory/raw/:id', authenticate, adminOnly, inventory.updateRawMaterial);
router.post('/inventory/raw/log', authenticate, adminOnly, inventory.logRawMaterial);
router.get('/inventory/raw/:id/usage', authenticate, adminOnly, inventory.getUsageRawMaterial);
router.delete('/inventory/raw/:id', authenticate, adminOnly, inventory.removeRawMaterial);
router.get('/inventory/low-stock', authenticate, adminOnly, inventory.getLowStock);
router.get('/inventory/products', authenticate, workerOrAbove, inventory.getProductInventory);
router.put('/inventory/products', authenticate, adminOnly, inventory.updateProductInventory);

module.exports = router;

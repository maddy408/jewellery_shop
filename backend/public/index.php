<?php

require_once __DIR__ . '/../vendor/autoload.php';
require_once __DIR__ . '/../config/database.php';

use App\Controllers\AuditLogController;
use App\Controllers\AuthController;
use App\Controllers\BarcodeLabelController;
use App\Controllers\CashSessionController;
use App\Controllers\CrudController;
use App\Controllers\BranchScopedCrudController;
use App\Controllers\CustomerController;
use App\Controllers\DashboardController;
use App\Controllers\InvoiceController;
use App\Controllers\ItemController;
use App\Controllers\ItemPieceController;
use App\Controllers\ManufacturingController;
use App\Controllers\MetalRateController;
use App\Controllers\OldGoldExchangeController;
use App\Controllers\PurchaseController;
use App\Controllers\PurchaseReturnController;
use App\Controllers\RepairJobController;
use App\Controllers\ReportsController;
use App\Controllers\SalesReturnController;
use App\Controllers\SettingsController;
use App\Controllers\StockVerificationController;
use App\Controllers\UserController;
use App\Helpers\Response;
use App\Helpers\Router;
use App\Middleware\CorsMiddleware;
use App\Services\DatabaseInstaller;
use App\Services\MetalRateService;
use App\Services\OldGoldExchangeService;
use App\Services\RawMetalLedgerService;

CorsMiddleware::handle();

$config = require __DIR__ . '/../config/config.php';
$pdo = get_pdo();

$auth = new AuthController($pdo);
$items = new ItemController($pdo);
$pieces = new ItemPieceController($pdo);
$metalRateService = new MetalRateService($pdo, $config);
$rates = new MetalRateController($pdo, $metalRateService);
$invoices = new InvoiceController($pdo, $metalRateService);
$oldGold = new OldGoldExchangeController($pdo, new OldGoldExchangeService($pdo, $metalRateService, new RawMetalLedgerService($pdo)));
$customers = new CustomerController($pdo);
$purchases = new PurchaseController($pdo);
$manufacturing = new ManufacturingController($pdo);
$cash = new CashSessionController($pdo);
$dashboard = new DashboardController($pdo);
$settings = new SettingsController($pdo);
$users = new UserController($pdo);
$salesReturns = new SalesReturnController($pdo);
$purchaseReturns = new PurchaseReturnController($pdo);
$repairJobs = new RepairJobController($pdo);
$reports = new ReportsController($pdo);
$stockVerification = new StockVerificationController($pdo);
$auditLogs = new AuditLogController($pdo);
$barcodeLabels = new BarcodeLabelController($pdo);

$suppliers = new CrudController($pdo, 'suppliers', ['name', 'contact_number', 'address', 'gstin', 'opening_balance', 'payment_terms', 'is_active'], 'suppliers.manage', null, 'id DESC', ['name', 'contact_number', 'gstin', 'payment_terms']);
$goldsmiths = new CrudController($pdo, 'goldsmiths', ['name', 'contact_number', 'address', 'specialization', 'is_active'], 'manufacturing.manage', null, 'id DESC', ['name', 'contact_number', 'specialization']);
$categories = new CrudController($pdo, 'categories', ['parent_id', 'name', 'metal_type_id', 'is_active'], 'catalog.manage_items');
$purities = new CrudController($pdo, 'purities', ['metal_type_id', 'karat_label', 'fineness_permille', 'is_active', 'sort_order'], 'catalog.manage_items', null, 'sort_order, id', ['karat_label']);
$metalTypes = new CrudController($pdo, 'metal_types', ['code', 'name', 'is_preciousmetal_by_weight'], 'catalog.manage_items', null, 'id', ['name', 'code']);
$taxCodes = new CrudController($pdo, 'tax_codes', ['code', 'name', 'hsn_code', 'cgst_rate', 'sgst_rate', 'igst_rate', 'is_default', 'is_active'], 'settings.manage', null, 'id', ['name', 'code', 'hsn_code']);
$branches = new CrudController($pdo, 'branches', ['code', 'name', 'address', 'state_code', 'phone', 'invoice_prefix', 'is_active'], 'settings.manage', null, 'id', ['name', 'code']);
$expenseCategories = new CrudController($pdo, 'expense_categories', ['name', 'is_active'], 'expenses.manage');
$expenses = new BranchScopedCrudController($pdo, 'expenses', ['category_id', 'amount', 'payment_mode', 'expense_date', 'notes', 'attachment_path', 'created_by'], 'expenses.manage', 'id DESC', null, 'code', [], null, ['notes', 'payment_mode']);
$otherIncome = new BranchScopedCrudController($pdo, 'other_income', ['category', 'amount', 'payment_mode', 'income_date', 'notes', 'created_by'], 'expenses.manage', 'id DESC', null, 'code', [], null, ['category', 'notes']);
$advances = new BranchScopedCrudController($pdo, 'customer_advances', ['customer_id', 'amount', 'balance_remaining', 'payment_mode', 'purpose', 'received_date', 'status', 'created_by'], 'advances.manage', 'id DESC', null, 'code', [], null, ['purpose', 'payment_mode']);
$schemes = new BranchScopedCrudController($pdo, 'gold_savings_schemes', ['scheme_code', 'customer_id', 'monthly_installment', 'duration_months', 'bonus_benefit_description', 'start_date', 'maturity_date', 'status', 'total_paid'], 'advances.manage', 'id', 'SCH', 'scheme_code', [], null, ['scheme_code', 'bonus_benefit_description']);

$router = new Router();

$router->get('/', function () {
    Response::json(['status' => 'ok', 'service' => 'jewellery-pos-api']);
});

$router->get('/api/health', function () use ($pdo) {
    $init = DatabaseInstaller::ensureInstalled($pdo);
    Response::json(['status' => 'ok', 'db' => $init]);
});

$router->post('/api/auth/login', function () use ($auth, $pdo) {
    if (!DatabaseInstaller::isInitialized($pdo)) {
        DatabaseInstaller::ensureInstalled($pdo);
    }
    $auth->login();
});
$router->get('/api/auth/me', fn() => $auth->me());

$router->get('/api/items', fn() => $items->index());
$router->get('/api/items/{id}', fn($id) => $items->show($id));
$router->post('/api/items', fn() => $items->store());
$router->put('/api/items/{id}', fn($id) => $items->update($id));
$router->delete('/api/items/{id}', fn($id) => $items->destroy($id));

$router->get('/api/pieces', fn() => $pieces->index());
$router->get('/api/pieces/barcode/{barcode}', fn($b) => $pieces->showByBarcode($b));
$router->post('/api/pieces', fn() => $pieces->store());
$router->post('/api/pieces/{id}/transition', fn($id) => $pieces->transition($id));

$router->get('/api/metal-rates', fn() => $rates->index());
$router->post('/api/metal-rates/refresh', fn() => $rates->refresh());
$router->post('/api/metal-rates/manual', fn() => $rates->setManual());
$router->post('/api/metal-rates/mode', fn() => $rates->setMode());
$router->get('/api/metal-rates/history', fn() => $rates->history());

$router->get('/api/invoices', fn() => $invoices->index());
$router->get('/api/invoices/{id}', fn($id) => $invoices->show($id));
$router->put('/api/invoices/{id}', fn($id) => $invoices->update($id));
$router->delete('/api/invoices/{id}', fn($id) => $invoices->destroy($id));
$router->post('/api/invoices/calculate', fn() => $invoices->calculate());
$router->post('/api/invoices/hold', fn() => $invoices->hold());
$router->delete('/api/invoices/{id}/hold', fn($id) => $invoices->discardHold($id));
$router->post('/api/invoices/complete', fn() => $invoices->complete());
$router->post('/api/invoices/{id}/cancel', fn($id) => $invoices->cancel($id));

$router->get('/api/old-gold-exchanges', fn() => $oldGold->index());
$router->get('/api/old-gold-exchanges/{id}', fn($id) => $oldGold->show($id));
$router->post('/api/old-gold-exchanges', fn() => $oldGold->store());

$router->get('/api/customers', fn() => $customers->index());
$router->get('/api/customers/{id}', fn($id) => $customers->show($id));
$router->post('/api/customers', fn() => $customers->store());
$router->put('/api/customers/{id}', fn($id) => $customers->update($id));
$router->delete('/api/customers/{id}', fn($id) => $customers->destroy($id));

$router->get('/api/purchases', fn() => $purchases->index());
$router->get('/api/purchases/{id}', fn($id) => $purchases->show($id));
$router->post('/api/purchases', fn() => $purchases->store());

$router->get('/api/manufacturing-orders', fn() => $manufacturing->index());
$router->get('/api/manufacturing-orders/{id}', fn($id) => $manufacturing->show($id));
$router->post('/api/manufacturing-orders', fn() => $manufacturing->issue());
$router->post('/api/manufacturing-orders/{id}/receive', fn($id) => $manufacturing->receive($id));
$router->get('/api/raw-metal-stock', fn() => $manufacturing->rawStock());
$router->post('/api/raw-metal-stock', fn() => $manufacturing->addRawStock());

$router->get('/api/cash-sessions/current', fn() => $cash->current());
$router->post('/api/cash-sessions/open', fn() => $cash->open());
$router->post('/api/cash-sessions/{id}/close', fn($id) => $cash->close($id));
$router->post('/api/cash-sessions/movement', fn() => $cash->recordMovement());

$router->get('/api/dashboard/summary', fn() => $dashboard->summary());

$router->get('/api/settings', fn() => $settings->index());
$router->put('/api/settings', fn() => $settings->update());

$router->get('/api/users', fn() => $users->index());
$router->post('/api/users', fn() => $users->store());
$router->put('/api/users/{id}', fn($id) => $users->update($id));
$router->delete('/api/users/{id}', fn($id) => $users->destroy($id));
$router->get('/api/roles', fn() => $users->roles());
$router->get('/api/permissions', fn() => $users->permissions());
$router->get('/api/roles/{id}/permissions', fn($id) => $users->rolePermissions($id));
$router->put('/api/roles/{id}/permissions', fn($id) => $users->setRolePermissions($id));

foreach ([
    ['suppliers', $suppliers], ['goldsmiths', $goldsmiths], ['categories', $categories], ['purities', $purities],
    ['metal-types', $metalTypes], ['tax-codes', $taxCodes], ['branches', $branches], ['expense-categories', $expenseCategories],
] as [$path, $controller]) {
    $router->get("/api/{$path}", fn() => $controller->index());
    $router->get("/api/{$path}/{id}", fn($id) => $controller->show($id));
    $router->post("/api/{$path}", fn() => $controller->store());
    $router->put("/api/{$path}/{id}", fn($id) => $controller->update($id));
    $router->delete("/api/{$path}/{id}", fn($id) => $controller->destroy($id));
}

foreach ([
    ['expenses', $expenses], ['other-income', $otherIncome], ['advances', $advances],
    ['savings-schemes', $schemes],
] as [$path, $controller]) {
    $router->get("/api/{$path}", fn() => $controller->index());
    $router->get("/api/{$path}/{id}", fn($id) => $controller->show($id));
    $router->post("/api/{$path}", fn() => $controller->store());
    $router->put("/api/{$path}/{id}", fn($id) => $controller->update($id));
    $router->delete("/api/{$path}/{id}", fn($id) => $controller->destroy($id));
}

$router->get('/api/sales-returns', fn() => $salesReturns->index());
$router->get('/api/sales-returns/{id}', fn($id) => $salesReturns->show($id));
$router->post('/api/sales-returns', fn() => $salesReturns->store());
$router->post('/api/sales-returns/{id}/approve', fn($id) => $salesReturns->approve($id));

$router->get('/api/purchase-returns', fn() => $purchaseReturns->index());
$router->get('/api/purchase-returns/{id}', fn($id) => $purchaseReturns->show($id));
$router->post('/api/purchase-returns', fn() => $purchaseReturns->store());

$router->get('/api/repair-jobs', fn() => $repairJobs->index());
$router->get('/api/repair-jobs/{id}', fn($id) => $repairJobs->show($id));
$router->post('/api/repair-jobs', fn() => $repairJobs->store());
$router->put('/api/repair-jobs/{id}/status', fn($id) => $repairJobs->updateStatus($id));
$router->post('/api/repair-jobs/{id}/payment', fn($id) => $repairJobs->recordPayment($id));

$router->get('/api/reports/sales-summary', fn() => $reports->salesSummary());
$router->get('/api/reports/item-wise-sales', fn() => $reports->itemWiseSales());
$router->get('/api/reports/metal-wise-sales', fn() => $reports->metalWiseSales());
$router->get('/api/reports/purity-wise-sales', fn() => $reports->purityWiseSales());
$router->get('/api/reports/stock-valuation', fn() => $reports->stockValuation());
$router->get('/api/reports/low-stock', fn() => $reports->lowStock());
$router->get('/api/reports/customer-outstanding', fn() => $reports->customerOutstanding());
$router->get('/api/reports/supplier-outstanding', fn() => $reports->supplierOutstanding());
$router->get('/api/reports/expense-report', fn() => $reports->expenseReport());
$router->get('/api/reports/income-report', fn() => $reports->incomeReport());
$router->get('/api/reports/profit-loss', fn() => $reports->profitLoss());
$router->get('/api/reports/metal-movement', fn() => $reports->metalMovement());
$router->get('/api/reports/old-gold-exchange-report', fn() => $reports->oldGoldExchangeReport());
$router->get('/api/reports/day-closing-report', fn() => $reports->dayClosingReport());

$router->get('/api/stock-verifications', fn() => $stockVerification->index());
$router->get('/api/stock-verifications/{id}', fn($id) => $stockVerification->show($id));
$router->post('/api/stock-verifications', fn() => $stockVerification->store());
$router->post('/api/stock-verifications/{id}/scan', fn($id) => $stockVerification->scan($id));
$router->post('/api/stock-verifications/{id}/submit', fn($id) => $stockVerification->submit($id));
$router->post('/api/stock-verifications/{id}/approve', fn($id) => $stockVerification->approve($id));
$router->post('/api/stock-verifications/{id}/reject', fn($id) => $stockVerification->reject($id));

$router->get('/api/audit-logs', fn() => $auditLogs->index());
$router->get('/api/audit-logs/actions', fn() => $auditLogs->actions());

$router->get('/api/barcode-labels/summary', fn() => $barcodeLabels->summary());
$router->post('/api/barcode-labels/mark-printed', fn() => $barcodeLabels->markPrinted());
$router->post('/api/barcode-labels/regenerate-stuck', fn() => $barcodeLabels->regenerateStuck());

$uri = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
$basePath = '/pos/jewellery-pos/backend/public';
if (str_starts_with($uri, $basePath)) {
    $uri = substr($uri, strlen($basePath));
}
if ($uri === '' ) {
    $uri = '/';
}

try {
    $router->dispatch($_SERVER['REQUEST_METHOD'], $uri);
} catch (\Throwable $e) {
    error_log($e->getMessage() . "\n" . $e->getTraceAsString());
    Response::error('Internal server error: ' . $e->getMessage(), 500);
}

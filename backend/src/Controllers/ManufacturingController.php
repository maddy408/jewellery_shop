<?php

namespace App\Controllers;

use App\Helpers\Paginator;
use App\Helpers\Response;
use App\Middleware\JwtAuthMiddleware;
use App\Middleware\PermissionMiddleware;
use App\Services\AuditLogService;
use App\Services\GoldsmithLedgerService;
use App\Services\RawMetalLedgerService;
use App\Services\WeightCalculator;
use PDO;

/** Raw-gold-issue -> goldsmith -> finished-piece-receipt workflow. Wastage here is REAL metal loss, never confused with billing wastage. */
class ManufacturingController
{
    public function __construct(private PDO $pdo) {}

    public function index(): void
    {
        $claims = JwtAuthMiddleware::authenticate();
        $branchId = $_GET['branch_id'] ?? $claims['branch_id'];
        $status = $_GET['status'] ?? null;
        $search = trim((string) ($_GET['search'] ?? ''));

        $where = ['mo.branch_id = :b'];
        $params = ['b' => $branchId];
        if ($status && $status !== 'all') {
            $where[] = 'mo.status = :st';
            $params['st'] = $status;
        }
        if ($search !== '') {
            $where[] = '(mo.order_no LIKE :s1 OR g.name LIKE :s2 OR mo.notes LIKE :s3)';
            $params['s1'] = $params['s2'] = $params['s3'] = "%{$search}%";
        }
        $whereSql = 'WHERE ' . implode(' AND ', $where);
        $joins = 'FROM manufacturing_orders mo JOIN goldsmiths g ON g.id = mo.goldsmith_id';

        Response::json(Paginator::paginate(
            $this->pdo,
            "SELECT COUNT(*) {$joins} {$whereSql}",
            "SELECT mo.*, g.name AS goldsmith_name {$joins} {$whereSql} ORDER BY mo.id DESC",
            $params,
            10
        ));
    }

    public function show(string $id): void
    {
        JwtAuthMiddleware::authenticate();
        $stmt = $this->pdo->prepare('SELECT * FROM manufacturing_orders WHERE id = :id');
        $stmt->execute(['id' => $id]);
        $order = $stmt->fetch();
        if (!$order) { Response::error('Not found', 404); }
        $receipts = $this->pdo->prepare('SELECT * FROM manufacturing_receipts WHERE manufacturing_order_id = :id ORDER BY id');
        $receipts->execute(['id' => $id]);
        $order['receipts'] = $receipts->fetchAll();
        Response::json($order);
    }

    /** Issue raw gold to a goldsmith: branch raw_gold bucket decreases, goldsmith's owed balance increases. */
    public function issue(): void
    {
        $claims = JwtAuthMiddleware::authenticate();
        PermissionMiddleware::require($claims, 'manufacturing.manage');
        $data = json_decode(file_get_contents('php://input'), true) ?? [];
        $branchId = $data['branch_id'] ?? $claims['branch_id'];
        $rawMetal = new RawMetalLedgerService($this->pdo);
        $goldsmithLedger = new GoldsmithLedgerService($this->pdo);

        $this->pdo->beginTransaction();
        try {
            $orderNo = 'MFG' . date('ymd') . '-' . random_int(1000, 9999);
            $this->pdo->prepare(
                'INSERT INTO manufacturing_orders (order_no, branch_id, goldsmith_id, item_id, metal_type_id, purity_id, weight_issued, issue_date, expected_completion_date, notes, created_by)
                 VALUES (:no, :b, :g, :item, :metal, :purity, :w, :issue, :exp, :notes, :u)'
            )->execute([
                'no' => $orderNo, 'b' => $branchId, 'g' => $data['goldsmith_id'], 'item' => !empty($data['item_id']) ? $data['item_id'] : null,
                'metal' => $data['metal_type_id'], 'purity' => $data['purity_id'], 'w' => $data['weight_issued'],
                'issue' => !empty($data['issue_date']) ? $data['issue_date'] : date('Y-m-d'),
                'exp' => !empty($data['expected_completion_date']) ? $data['expected_completion_date'] : null,
                'notes' => !empty($data['notes']) ? $data['notes'] : null, 'u' => $claims['sub'],
            ]);
            $orderId = (int) $this->pdo->lastInsertId();

            $rawMetal->applyMovement($branchId, (int) $data['metal_type_id'], (int) $data['purity_id'], 'raw_gold', -((float) $data['weight_issued']),
                'issued_to_goldsmith', 'manufacturing_orders', $orderId, (int) $claims['sub']);
            $goldsmithLedger->record((int) $data['goldsmith_id'], (int) $data['metal_type_id'], (int) $data['purity_id'], 'issued',
                (float) $data['weight_issued'], 'manufacturing_orders', $orderId, (int) $claims['sub']);

            $this->pdo->commit();
        } catch (\Throwable $e) {
            $this->pdo->rollBack();
            Response::error($e->getMessage(), 422);
        }

        Response::json(['id' => $orderId, 'order_no' => $orderNo], 201);
    }

    /** Goldsmith returns finished piece(s): clears their ledger balance for this order, books real wastage, creates sellable item_pieces. */
    public function receive(string $orderId): void
    {
        $claims = JwtAuthMiddleware::authenticate();
        PermissionMiddleware::require($claims, 'manufacturing.manage');
        $data = json_decode(file_get_contents('php://input'), true) ?? [];

        $orderStmt = $this->pdo->prepare('SELECT * FROM manufacturing_orders WHERE id = :id');
        $orderStmt->execute(['id' => $orderId]);
        $order = $orderStmt->fetch();
        if (!$order) { Response::error('Manufacturing order not found', 404); }

        $weightReceived = (float) $data['weight_received'];
        $stoneWeightAdded = (float) ($data['stone_weight_added'] ?? 0);
        $wastageWeight = max(0, round((float) $order['weight_issued'] - $weightReceived - $stoneWeightAdded, 3));

        $goldsmithLedger = new GoldsmithLedgerService($this->pdo);

        $this->pdo->beginTransaction();
        try {
            $this->pdo->prepare(
                'INSERT INTO manufacturing_receipts (manufacturing_order_id, received_date, weight_received, stone_weight_added, wastage_weight, labour_charges, other_charges, pieces_created, created_by)
                 VALUES (:order, :date, :wr, :swa, :ww, :labour, :other, :pieces, :u)'
            )->execute([
                'order' => $orderId, 'date' => $data['received_date'] ?? date('Y-m-d'), 'wr' => $weightReceived, 'swa' => $stoneWeightAdded,
                'ww' => $wastageWeight, 'labour' => $data['labour_charges'] ?? 0, 'other' => $data['other_charges'] ?? 0,
                'pieces' => $data['pieces_count'] ?? 1, 'u' => $claims['sub'],
            ]);
            $receiptId = (int) $this->pdo->lastInsertId();

            // Clear the goldsmith's balance for what was returned (finished + wastage consumed) — the issued amount this receipt accounts for.
            $goldsmithLedger->record((int) $order['goldsmith_id'], (int) $order['metal_type_id'], (int) $order['purity_id'], 'returned_finished',
                -($weightReceived + $wastageWeight), 'manufacturing_receipts', $receiptId, (int) $claims['sub']);
            if ($wastageWeight > 0) {
                $goldsmithLedger->record((int) $order['goldsmith_id'], (int) $order['metal_type_id'], (int) $order['purity_id'], 'wastage_consumed',
                    0, 'manufacturing_receipts', $receiptId, (int) $claims['sub']); // weight already cleared above; this row is the audit marker for reporting
            }

            $itemId = !empty($order['item_id']) ? (int) $order['item_id'] : (!empty($data['item_id']) ? (int) $data['item_id'] : null);
            $piecesCreated = max(1, (int) ($data['pieces_count'] ?? 1));
            if ($itemId) {
                $perPieceWeight = round(($weightReceived + $stoneWeightAdded) / $piecesCreated, 3);
                $perPieceLabour = round(((float) ($data['labour_charges'] ?? 0)) / $piecesCreated, 2);
                $itemCodeStmt = $this->pdo->prepare('SELECT item_code FROM items WHERE id = :id');
                $itemCodeStmt->execute(['id' => $itemId]);
                $code = $itemCodeStmt->fetchColumn() ?: 'MFG';

                for ($i = 0; $i < $piecesCreated; $i++) {
                    $this->pdo->prepare(
                        'INSERT INTO item_pieces (item_id, branch_id, barcode, purity_id, gross_weight, stone_weight, net_weight, stone_charges, purchase_cost,
                         source_type, source_ref_table, source_ref_id, bucket, status)
                         VALUES (:item, :branch, \'TMP\', :purity, :gross, :stone, :net, 0, :cost, \'manufactured\', \'manufacturing_receipts\', :ref, \'finished_goods\', \'in_stock\')'
                    )->execute([
                        'item' => $itemId, 'branch' => $order['branch_id'], 'purity' => $order['purity_id'], 'gross' => $perPieceWeight,
                        'stone' => round($stoneWeightAdded / $piecesCreated, 3), 'net' => round($perPieceWeight - ($stoneWeightAdded / $piecesCreated), 3),
                        'cost' => $perPieceLabour, 'ref' => $receiptId,
                    ]);
                    $pieceId = (int) $this->pdo->lastInsertId();
                    $barcode = $code . '-' . str_pad((string) $pieceId, 6, '0', STR_PAD_LEFT);
                    $this->pdo->prepare('UPDATE item_pieces SET barcode = :b WHERE id = :id')->execute(['b' => $barcode, 'id' => $pieceId]);
                    $this->pdo->prepare(
                        'INSERT INTO piece_movements (piece_id, movement_type, to_status, to_bucket, reference_table, reference_id, created_by)
                         VALUES (:pid, \'manufactured_in\', \'in_stock\', \'finished_goods\', \'manufacturing_receipts\', :ref, :actor)'
                    )->execute(['pid' => $pieceId, 'ref' => $receiptId, 'actor' => $claims['sub']]);
                }
            }

            $status = $weightReceived + $stoneWeightAdded + $wastageWeight >= (float) $order['weight_issued'] ? 'completed' : 'partially_received';
            $this->pdo->prepare('UPDATE manufacturing_orders SET status = :s WHERE id = :id')->execute(['s' => $status, 'id' => $orderId]);

            $this->pdo->commit();
        } catch (\Throwable $e) {
            $this->pdo->rollBack();
            Response::error($e->getMessage(), 422);
        }

        Response::json(['receipt_id' => $receiptId, 'wastage_weight' => $wastageWeight], 201);
    }

    /** List current raw bullion (`raw_gold`) and unverified old-gold (`old_gold_unverified`) stock balances for the branch. */
    public function rawStock(): void
    {
        $claims = JwtAuthMiddleware::authenticate();
        $branchId = (int) ($_GET['branch_id'] ?? $claims['branch_id']);

        $stmt = $this->pdo->prepare(
            'SELECT r.id, r.branch_id, r.metal_type_id, mt.name AS metal_name,
                    r.purity_id, p.karat_label, r.bucket, r.weight_on_hand, r.updated_at
             FROM raw_metal_stock r
             JOIN metal_types mt ON mt.id = r.metal_type_id
             LEFT JOIN purities p ON p.id = r.purity_id
             WHERE r.branch_id = :b
             ORDER BY FIELD(r.bucket, \'raw_gold\', \'old_gold_unverified\'), r.metal_type_id ASC, r.purity_id ASC'
        );
        $stmt->execute(['b' => $branchId]);
        Response::json(['data' => $stmt->fetchAll()]);
    }

    /** Credit raw bullion (`raw_gold`) either directly (purchase / opening stock) or by refining `old_gold_unverified`. */
    public function addRawStock(): void
    {
        $claims = JwtAuthMiddleware::authenticate();
        PermissionMiddleware::require($claims, 'manufacturing.manage');
        $data = json_decode(file_get_contents('php://input'), true) ?? [];

        $branchId = (int) ($data['branch_id'] ?? $claims['branch_id']);
        $metalTypeId = (int) ($data['metal_type_id'] ?? 0);
        $purityId = !empty($data['purity_id']) ? (int) $data['purity_id'] : 0;
        $weightGrams = round((float) ($data['weight_grams'] ?? 0), 3);
        $sourceMode = (string) ($data['source_mode'] ?? 'direct');
        $remarks = !empty($data['remarks']) ? trim((string) $data['remarks']) : null;

        if ($metalTypeId <= 0) { Response::error('Metal type is required', 422); }
        if ($purityId <= 0) { Response::error('Purity is required for raw bullion stock', 422); }
        if ($weightGrams <= 0) { Response::error('Weight (g) must be greater than 0', 422); }
        if (!in_array($sourceMode, ['direct', 'melt_old_gold'], true)) {
            Response::error('Invalid source_mode; must be direct or melt_old_gold', 422);
        }

        // Verify purity belongs to the chosen metal type
        $pStmt = $this->pdo->prepare('SELECT metal_type_id FROM purities WHERE id = :id');
        $pStmt->execute(['id' => $purityId]);
        $purityMetalId = $pStmt->fetchColumn();
        if (!$purityMetalId || (int) $purityMetalId !== $metalTypeId) {
            Response::error('Selected purity does not match the chosen metal type', 422);
        }

        $rawMetal = new RawMetalLedgerService($this->pdo);
        $this->pdo->beginTransaction();
        try {
            if ($sourceMode === 'melt_old_gold') {
                $refinedWeight = !empty($data['refined_weight_grams'])
                    ? round((float) $data['refined_weight_grams'], 3)
                    : $weightGrams;
                if ($refinedWeight <= 0) {
                    throw new \RuntimeException('Refined weight (g) must be greater than 0');
                }
                $oldGoldAfter = $rawMetal->applyMovement(
                    $branchId, $metalTypeId, null, 'old_gold_unverified', -$weightGrams,
                    'refined_conversion_out', 'raw_metal_stock', null, (int) $claims['sub'],
                    $remarks ?: 'Refined from old gold into raw bullion'
                );
                $rawGoldAfter = $rawMetal->applyMovement(
                    $branchId, $metalTypeId, $purityId, 'raw_gold', $refinedWeight,
                    'refined_conversion_in', 'raw_metal_stock', null, (int) $claims['sub'],
                    $remarks ?: 'Refined from old gold into raw bullion'
                );
            } else {
                $reqMovementType = $data['movement_type'] ?? 'purchased';
                $movementType = in_array($reqMovementType, ['purchased', 'adjusted'], true)
                    ? (string) $reqMovementType
                    : 'purchased';
                $rawGoldAfter = $rawMetal->applyMovement(
                    $branchId, $metalTypeId, $purityId, 'raw_gold', $weightGrams,
                    $movementType, 'raw_metal_stock', null, (int) $claims['sub'],
                    $remarks ?: 'Raw bullion stock added'
                );
                $oldGoldAfter = $rawMetal->currentWeight($branchId, $metalTypeId, null, 'old_gold_unverified');
            }

            AuditLogService::record(
                $this->pdo,
                (int) $claims['sub'],
                $branchId,
                'raw_metal_stock.add',
                'raw_metal_stock',
                null,
                [
                    'metal_type_id' => $metalTypeId,
                    'purity_id' => $purityId,
                    'source_mode' => $sourceMode,
                    'weight_grams' => $weightGrams,
                    'raw_gold_after' => $rawGoldAfter,
                ]
            );

            $this->pdo->commit();
        } catch (\Throwable $e) {
            $this->pdo->rollBack();
            Response::error($e->getMessage(), 422);
        }

        Response::json([
            'metal_type_id' => $metalTypeId,
            'purity_id' => $purityId,
            'raw_gold_balance' => $rawGoldAfter,
            'old_gold_balance' => $oldGoldAfter,
        ], 201);
    }
}

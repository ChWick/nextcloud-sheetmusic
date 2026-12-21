<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Db;

use OCP\IDBConnection;
use WeakMap;

/**
 * Re-entrant database transaction helper for Nextcloud IDBConnection.
 *
 * Ensures outermost operations start/commit/rollBack an atomic DB transaction,
 * while nested mapper/service calls join the active transaction without throwing
 * nested beginTransaction errors.
 */
final class TransactionHelper {
	/** @var WeakMap<IDBConnection, int>|null */
	private static ?WeakMap $depths = null;

	/**
	 * @template T
	 * @param callable(): T $callback
	 * @return T
	 */
	public static function runInTransaction(IDBConnection $db, callable $callback): mixed {
		if (self::$depths === null) {
			/** @var WeakMap<IDBConnection, int> $map */
			$map = new WeakMap();
			self::$depths = $map;
		}

		$currentDepth = self::$depths[$db] ?? 0;
		if ($currentDepth > 0 || $db->inTransaction()) {
			self::$depths[$db] = $currentDepth + 1;
			try {
				return $callback();
			} finally {
				self::$depths[$db] = $currentDepth;
			}
		}

		self::$depths[$db] = 1;
		$db->beginTransaction();
		try {
			$result = $callback();
			$db->commit();
			return $result;
		} catch (\Throwable $e) {
			if ($db->inTransaction()) {
				$db->rollBack();
			}
			throw $e;
		} finally {
			self::$depths[$db] = 0;
		}
	}
}

<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Sync\MobileSheets;

use OCA\SheetMusic\Db\InternalSongFile;

class SongFileMapper extends AbstractDatabaseMapper {
	/** Source of a file that lives in the library folder. */
	private const FILE_SOURCE_LOCAL = 1;

	/** Type constants for MobileSheets Files.Type column */
	public const FILE_TYPE_OTHER = InternalSongFile::FILE_TYPE_OTHER;
	public const FILE_TYPE_PDF = InternalSongFile::FILE_TYPE_PDF;
	public const FILE_TYPE_IMAGE = InternalSongFile::FILE_TYPE_IMAGE;
	public const FILE_TYPE_TEXT = InternalSongFile::FILE_TYPE_TEXT;
	public const FILE_TYPE_ABC = InternalSongFile::FILE_TYPE_ABC;

	/** Width/Height of a file whose dimensions were not measured. */
	private const FILE_DIMENSION_UNKNOWN = -1;

	/**
	 * Map a file path's extension to MobileSheets Files.Type.
	 */
	public static function determineFileType(string $path): int {
		$type = InternalSongFile::determineFileType($path);
		return $type <= InternalSongFile::FILE_TYPE_ABC ? $type : InternalSongFile::FILE_TYPE_OTHER;
	}

	/**
	 * @return list<MobileSheetsFile>
	 */
	public function filesOfSong(string $databasePath, int $songId): array {
		$database = $this->openConnection($databasePath);

		if (!$this->hasTable($database, 'Files')) {
			return [];
		}

		// Ordered by Id so a song's files always come back in the same order: their
		// position decides the numeric prefix in the regenerated file name.
		$statement = $database->query('SELECT Id, Path, PageOrder, SourceFilePageCount FROM Files WHERE SongId = ' . $songId . ' ORDER BY Id ASC');

		$files = [];
		if ($statement !== false) {
			while ($row = $statement->fetch()) {
				$files[] = new MobileSheetsFile(
					(int)$row['Id'],
					(string)$row['Path'],
					isset($row['PageOrder']) ? (string)$row['PageOrder'] : null,
					isset($row['SourceFilePageCount']) ? (int)$row['SourceFilePageCount'] : 0,
				);
			}
		}

		return $files;
	}

	/**
	 * Record a file of a song, filling in every column MobileSheets keeps next to
	 * the path: the file's size, its modification time (LastModified, in
	 * milliseconds) and the derived content metadata.
	 */
	public function setSongFile(string $databasePath, int $songId, string $filePath, MobileSheetsFileFacts $facts): void {
		$database = $this->openConnection($databasePath);

		// Files carries no creation date, but its LastModified is required.
		$this->requireColumn($database, 'Files', 'LastModified');

		$values = [
			'SongId' => $songId,
			'Path' => $filePath,
			'PageOrder' => $facts->pageOrder,
			'FileSize' => $facts->fileSize,
			'LastModified' => $facts->lastModified,
			'Source' => self::FILE_SOURCE_LOCAL,
			'Type' => self::determineFileType($filePath),
			'Password' => '',
			'SourceFilePageCount' => $facts->sourceFilePageCount,
			'FileHash' => $facts->fileHash,
			'Width' => self::FILE_DIMENSION_UNKNOWN,
			'Height' => self::FILE_DIMENSION_UNKNOWN,
		];

		$this->insertRow($database, 'Files', $values);
	}

	public function removeSongFile(string $databasePath, int $songId, int $fileId): ?string {
		$database = $this->openConnection($databasePath);

		$stmt = $database->prepare('SELECT Path FROM Files WHERE SongId = :songId AND Id = :fileId');
		$stmt->execute([':songId' => $songId, ':fileId' => $fileId]);
		$row = $stmt->fetch();
		if ($row === false) {
			return null;
		}

		$delStmt = $database->prepare('DELETE FROM Files WHERE SongId = :songId AND Id = :fileId');
		$delStmt->execute([':songId' => $songId, ':fileId' => $fileId]);

		return (string)$row['Path'];
	}

	/**
	 * Persist a file's new location and refresh the metadata that a change to the
	 * file invalidates - notably LastModified, which must track the file's
	 * modification time whenever the file is created or changed. Source, Password,
	 * Width and Height are fixed at creation and left untouched. Type is updated
	 * if the file extension changed.
	 */
	public function updateFile(string $databasePath, int $fileId, string $newPath, MobileSheetsFileFacts $facts): void {
		$database = $this->openConnection($databasePath);

		// Files carries no creation date, but its LastModified is required.
		$this->requireColumn($database, 'Files', 'LastModified');

		$values = [
			'Path' => $newPath,
			'Type' => self::determineFileType($newPath),
			'PageOrder' => $facts->pageOrder,
			'FileSize' => $facts->fileSize,
			'LastModified' => $facts->lastModified,
			'SourceFilePageCount' => $facts->sourceFilePageCount,
			'FileHash' => $facts->fileHash,
		];

		$this->updateRowById($database, 'Files', $values, $fileId);
	}

	public function isPathReferencedByOtherSong(string $databasePath, string $filePath, int $songId): bool {
		$database = $this->openConnection($databasePath);

		if (!$this->hasTable($database, 'Files')) {
			return false;
		}

		$cleanPath = strtolower(ltrim($filePath, '/'));
		$stmt = $database->prepare('SELECT COUNT(*) FROM Files WHERE LOWER(LTRIM(Path, "/")) = :path AND SongId != :songId');
		$stmt->execute([':path' => $cleanPath, ':songId' => $songId]);
		return ((int)$stmt->fetchColumn()) > 0;
	}
}

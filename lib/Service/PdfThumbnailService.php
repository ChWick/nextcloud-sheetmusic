<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Service;

use OCP\Files\File;
use OCP\Files\IAppData;
use OCP\Files\IRootFolder;
use OCP\Files\NotFoundException;
use OCP\Files\SimpleFS\ISimpleFolder;
use OCP\IUser;
use Psr\Log\LoggerInterface;

/**
 * Stores and serves precomputed miniature PDF page thumbnails in Nextcloud IAppData,
 * keyed by `(fileId, etag, pageNum)` so updates to a PDF automatically invalidate stale caches.
 */
class PdfThumbnailService {
	public const THUMBNAIL_WIDTH = 132;
	private const ROOT_FOLDER = 'pdf-thumbnails';

	public function __construct(
		private IAppData $appData,
		private IRootFolder $rootFolder,
		private LoggerInterface $logger,
	) {
	}

	/**
	 * Scale and encode a GD image into a compact WebP (or JPEG fallback) thumbnail.
	 *
	 * @return ?array{bytes: string, mimeType: string, ext: string}
	 */
	public static function encodeGdImageToThumbnail(\GdImage $img, int $targetWidth = self::THUMBNAIL_WIDTH): ?array {
		$srcW = imagesx($img);
		$srcH = imagesy($img);
		if ($srcW <= 0 || $srcH <= 0) {
			return null;
		}

		$scaled = $img;
		$ownsScaled = false;
		if ($srcW > $targetWidth && function_exists('imagescale')) {
			$candidate = @imagescale($img, $targetWidth, -1, IMG_BILINEAR_FIXED);
			if ($candidate instanceof \GdImage) {
				$scaled = $candidate;
				$ownsScaled = true;
			}
		}

		try {
			if (function_exists('imagewebp')) {
				ob_start();
				$ok = @imagewebp($scaled, null, 72);
				$bytes = ob_get_clean();
				if ($ok && is_string($bytes) && $bytes !== '') {
					return [
						'bytes' => $bytes,
						'mimeType' => 'image/webp',
						'ext' => 'webp',
					];
				}
			}

			if (function_exists('imagejpeg')) {
				ob_start();
				$ok = @imagejpeg($scaled, null, 75);
				$bytes = ob_get_clean();
				if ($ok && is_string($bytes) && $bytes !== '') {
					return [
						'bytes' => $bytes,
						'mimeType' => 'image/jpeg',
						'ext' => 'jpg',
					];
				}
			}

			return null;
		} finally {
			if ($ownsScaled) {
				unset($scaled);
			}
		}
	}

	/**
	 * Build a filesystem-safe folder key for `(fileId, etag)`.
	 */
	public static function buildFolderKey(int $fileId, string $etag): string {
		$safeEtag = preg_replace('/[^a-zA-Z0-9_-]/', '', $etag) ?? '';
		if ($safeEtag === '') {
			$safeEtag = 'default';
		}
		return $fileId . '-' . substr($safeEtag, 0, 40);
	}

	/**
	 * Persist a precomputed page thumbnail into IAppData.
	 */
	public function storeThumbnailForFile(int $fileId, string $etag, int $pageNum, \GdImage $img): bool {
		if ($fileId <= 0 || $pageNum <= 0) {
			return false;
		}

		$encoded = self::encodeGdImageToThumbnail($img);
		if ($encoded === null) {
			return false;
		}

		try {
			$folder = $this->getOrCreateFileFolder($fileId, $etag);
			$fileName = 'p' . $pageNum . '.' . $encoded['ext'];
			try {
				$existing = $folder->getFile($fileName);
				$existing->putContent($encoded['bytes']);
			} catch (NotFoundException) {
				$file = $folder->newFile($fileName);
				$file->putContent($encoded['bytes']);
			}
			return true;
		} catch (\Throwable $e) {
			$this->logger->debug('Could not store PDF thumbnail: ' . $e->getMessage(), [
				'fileId' => $fileId,
				'pageNum' => $pageNum,
			]);
			return false;
		}
	}

	/**
	 * Look up a precomputed thumbnail for a PDF file accessible to the authenticated user.
	 *
	 * @return ?array{bytes: string, mimeType: string, etag: string}
	 */
	public function getThumbnailForUserFile(IUser $user, int $fileId, int $pageNum): ?array {
		if ($fileId <= 0 || $pageNum <= 0) {
			return null;
		}

		try {
			$userFolder = $this->rootFolder->getUserFolder($user->getUID());
			$nodes = $userFolder->getById($fileId);
			$fileNode = null;
			foreach ($nodes as $node) {
				if ($node instanceof File) {
					$fileNode = $node;
					break;
				}
			}
			if ($fileNode === null) {
				return null;
			}

			$etag = $fileNode->getEtag();
			$folderPath = self::ROOT_FOLDER . '/' . self::buildFolderKey($fileId, $etag);
			$folder = $this->appData->getFolder($folderPath);

			foreach (['webp' => 'image/webp', 'jpg' => 'image/jpeg'] as $ext => $mimeType) {
				try {
					$thumbFile = $folder->getFile('p' . $pageNum . '.' . $ext);
					$bytes = $thumbFile->getContent();
					if ($bytes !== '') {
						return [
							'bytes' => $bytes,
							'mimeType' => $mimeType,
							'etag' => $etag,
						];
					}
				} catch (NotFoundException) {
					continue;
				}
			}
		} catch (NotFoundException) {
			return null;
		} catch (\Throwable $e) {
			$this->logger->debug('Could not read PDF thumbnail: ' . $e->getMessage(), [
				'fileId' => $fileId,
				'pageNum' => $pageNum,
			]);
		}

		return null;
	}

	/**
	 * Delete cached thumbnail folders for a file (optionally keeping the folder matching `$keepEtag`).
	 */
	public function deleteThumbnailsForFile(int $fileId, ?string $keepEtag = null): void {
		if ($fileId <= 0) {
			return;
		}
		try {
			$root = $this->appData->getFolder(self::ROOT_FOLDER);
		} catch (NotFoundException) {
			return;
		}

		$prefix = $fileId . '-';
		$keepName = $keepEtag !== null ? self::buildFolderKey($fileId, $keepEtag) : null;

		try {
			foreach ($root->getDirectoryListing() as $entry) {
				if (!($entry instanceof ISimpleFolder)) {
					continue;
				}
				$name = $entry->getName();
				if (str_starts_with($name, $prefix) && $name !== $keepName) {
					$entry->delete();
				}
			}
		} catch (\Throwable $e) {
			$this->logger->debug('Could not prune PDF thumbnails: ' . $e->getMessage(), [
				'fileId' => $fileId,
			]);
		}
	}

	private function getOrCreateFileFolder(int $fileId, string $etag): ISimpleFolder {
		try {
			$root = $this->appData->getFolder(self::ROOT_FOLDER);
		} catch (NotFoundException) {
			$root = $this->appData->newFolder(self::ROOT_FOLDER);
		}

		$subName = self::buildFolderKey($fileId, $etag);
		try {
			return $root->getFolder($subName);
		} catch (NotFoundException) {
			return $root->newFolder($subName);
		}
	}
}

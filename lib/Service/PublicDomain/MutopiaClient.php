<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Service\PublicDomain;

use OCP\Http\Client\IClientService;
use Psr\Log\LoggerInterface;

/**
 * Searches the Mutopia Project public-domain sheet music archive and downloads
 * validated PDF / MIDI score assets.
 */
class MutopiaClient {
	private const SEARCH_URL = 'https://www.mutopiaproject.org/cgibin/make-table.cgi';
	private const PIECE_INFO_BASE = 'https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=';
	private const ALLOWED_DOWNLOAD_PREFIX = 'https://www.mutopiaproject.org/ftp/';
	private const ALLOWED_PREVIEW_PREFIXES = [
		'https://www.mutopiaproject.org/ftp/',
		'https://cdn.imslp.org/images/thumb/pdfs/',
		'https://imslp.org/images/lilypond/',
	];
	private const USER_AGENT = 'NextcloudSheetmusic/0.2.3 (+https://github.com/ChWick/nextcloud-sheetmusic)';
	private const MAX_DOWNLOAD_BYTES = 52428800; // 50 MB

	public function __construct(
		private IClientService $clientService,
		private LoggerInterface $logger,
	) {
	}

	/**
	 * Resolve a Mutopia piece-info URL (e.g. https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1211).
	 *
	 * @return array<string, mixed>|null
	 */
	public function resolveFromUrl(string $url): ?array {
		$parts = parse_url(trim($url));
		if (!is_array($parts)) {
			return null;
		}
		$host = strtolower((string)($parts['host'] ?? ''));
		if ($host !== 'mutopiaproject.org' && $host !== 'www.mutopiaproject.org') {
			return null;
		}
		$queryStr = (string)($parts['query'] ?? '');
		parse_str($queryStr, $q);
		$pieceId = is_string($q['id'] ?? null) ? trim($q['id']) : '';
		if ($pieceId === '' || !ctype_digit($pieceId)) {
			return null;
		}

		$lookupUrl = self::SEARCH_URL . '?' . http_build_query([
			'id' => $pieceId,
			'preview' => '0',
		]);

		try {
			$client = $this->clientService->newClient();
			$response = $client->get($lookupUrl, [
				'timeout' => 15,
				'headers' => [
					'User-Agent' => self::USER_AGENT,
				],
			]);
			if ($response->getStatusCode() >= 400) {
				return null;
			}
			$items = $this->parseSearchHtml($response->getBody(), 1);
			return $items[0] ?? null;
		} catch (\Throwable) {
			return null;
		}
	}

	/**
	 * Search Mutopia Project for public-domain works matching the query.
	 *
	 * @return array<int, array<string, mixed>>
	 */
	public function search(string $query, int $limit = 15, int $startAt = 0): array {
		return $this->searchPage($query, $limit, $startAt)['results'];
	}

	/**
	 * Search Mutopia Project with pagination metadata (`hasMore`, `nextStartAt`).
	 *
	 * @return array{results: array<int, array<string, mixed>>, hasMore: bool, nextStartAt: int}
	 */
	public function searchPage(string $query, int $limit = 15, int $startAt = 0): array {
		$trimmed = trim($query);
		if ($trimmed === '') {
			return ['results' => [], 'hasMore' => false, 'nextStartAt' => 0];
		}

		$results = [];
		$offset = max(0, $startAt);
		$hasMore = false;
		$maxPages = max(1, min(4, (int)ceil($limit / 10)));

		for ($page = 0; $page < $maxPages && count($results) < $limit; $page++) {
			$url = self::SEARCH_URL . '?' . http_build_query([
				'searchingfor' => $trimmed,
				'Composer' => '',
				'Instrument' => '',
				'Style' => '',
				'collection' => '',
				'id' => '',
				'solo' => '',
				'recent' => '',
				'timelength' => '1',
				'timeunit' => 'week',
				'lilyversion' => '',
				'preview' => '0',
				'startat' => (string)$offset,
			]);

			try {
				$client = $this->clientService->newClient();
				$response = $client->get($url, [
					'timeout' => 15,
					'headers' => [
						'User-Agent' => self::USER_AGENT,
					],
				]);
				if ($response->getStatusCode() >= 400) {
					break;
				}
				$body = $response->getBody();
				$pageItems = $this->parseSearchHtml($body, $limit - count($results));
				$results = array_merge($results, $pageItems);
				$hasMore = $this->hasNextPage($body);
				$offset += count($pageItems);
				if (!$hasMore || empty($pageItems)) {
					break;
				}
			} catch (\Throwable $e) {
				$this->logger->warning('Mutopia search request failed', [
					'query' => $trimmed,
					'startAt' => $offset,
					'error' => $e->getMessage(),
				]);
				break;
			}
		}

		return [
			'results' => $results,
			'hasMore' => $hasMore,
			'nextStartAt' => $offset,
		];
	}

	private function hasNextPage(string $html): bool {
		return preg_match('/startat=\d+[^>]*>\s*Next\b/i', $html) === 1;
	}

	/**
	 * Parse Mutopia Project `make-table.cgi` HTML into normalized score results.
	 *
	 * @return array<int, array<string, mixed>>
	 */
	public function parseSearchHtml(string $html, int $limit = 15): array {
		if (trim($html) === '') {
			return [];
		}

		$results = [];
		$prevErrors = libxml_use_internal_errors(true);
		try {
			$dom = new \DOMDocument();
			$dom->loadHTML('<?xml encoding="utf-8" ?>' . $html, LIBXML_NONET | LIBXML_NOERROR | LIBXML_NOWARNING);
			$xpath = new \DOMXPath($dom);
			$tables = $xpath->query('//table[contains(concat(" ", normalize-space(@class), " "), " result-table ")]');
			if ($tables === false) {
				return [];
			}

			foreach ($tables as $table) {
				if (count($results) >= $limit) {
					break;
				}
				$parsed = $this->parseResultTable($xpath, $table);
				if ($parsed !== null) {
					$results[] = $parsed;
				}
			}
		} finally {
			libxml_clear_errors();
			libxml_use_internal_errors($prevErrors);
		}

		return $results;
	}

	/**
	 * Validate that a download URL points strictly to Mutopia's HTTPS FTP mirror (PDF or MIDI).
	 */
	public static function isAllowedDownloadUrl(string $url): bool {
		if (!self::isBaseAllowedMutopiaUrl($url)) {
			return false;
		}
		$lower = strtolower($url);
		return str_ends_with($lower, '.pdf') || str_ends_with($lower, '.mid') || str_ends_with($lower, '.midi');
	}

	/**
	 * Validate that an asset URL points strictly to an allowed public-domain preview or download host.
	 */
	public static function isAllowedAssetUrl(string $url): bool {
		if (str_contains($url, '..') || str_contains($url, '\\') || preg_match('/\s/', $url) === 1) {
			return false;
		}
		$lower = strtolower($url);
		if (str_starts_with($url, self::ALLOWED_DOWNLOAD_PREFIX)) {
			return str_ends_with($lower, '.pdf')
				|| str_ends_with($lower, '.mid')
				|| str_ends_with($lower, '.midi')
				|| str_ends_with($lower, '.png');
		}
		foreach (self::ALLOWED_PREVIEW_PREFIXES as $prefix) {
			if (str_starts_with($url, $prefix) && str_ends_with($lower, '.png')) {
				return true;
			}
		}
		return false;
	}

	private static function isBaseAllowedMutopiaUrl(string $url): bool {
		if (!str_starts_with($url, self::ALLOWED_DOWNLOAD_PREFIX)) {
			return false;
		}
		return !str_contains($url, '..') && !str_contains($url, '\\') && preg_match('/\s/', $url) !== 1;
	}

	/**
	 * Download a validated PDF or MIDI file from Mutopia Project.
	 *
	 * @return array{bytes: string, fileName: string, mimeType: string}
	 */
	public function downloadFile(string $url): array {
		if (!self::isAllowedDownloadUrl($url)) {
			throw new \InvalidArgumentException('Unsupported or disallowed Mutopia download URL.');
		}
		return $this->downloadAsset($url);
	}

	/**
	 * Download a validated PDF, MIDI, or PNG preview asset from Mutopia Project.
	 *
	 * @return array{bytes: string, fileName: string, mimeType: string}
	 */
	public function downloadAsset(string $url): array {
		if (!self::isAllowedAssetUrl($url)) {
			throw new \InvalidArgumentException('Unsupported or disallowed Mutopia asset URL.');
		}

		$client = $this->clientService->newClient();
		$response = $client->get($url, [
			'timeout' => 30,
			'headers' => [
				'User-Agent' => self::USER_AGENT,
			],
		]);
		if ($response->getStatusCode() >= 400) {
			throw new \RuntimeException('Failed to download file from Mutopia (HTTP ' . $response->getStatusCode() . ').');
		}

		$bytes = $response->getBody();
		if ($bytes === '' || strlen($bytes) > self::MAX_DOWNLOAD_BYTES) {
			throw new \RuntimeException('Downloaded Mutopia file is empty or exceeds the 50 MB size limit.');
		}

		$path = (string)(parse_url($url, PHP_URL_PATH) ?? '');
		$fileName = basename($path) ?: 'mutopia-score.pdf';
		$lower = strtolower($fileName);
		$isPdf = str_ends_with($lower, '.pdf');
		$isPng = str_ends_with($lower, '.png');

		if ($isPdf && !str_starts_with($bytes, '%PDF-')) {
			throw new \RuntimeException('Downloaded Mutopia asset is not a valid PDF document.');
		}
		if ($isPng && !str_starts_with($bytes, "\x89PNG")) {
			throw new \RuntimeException('Downloaded Mutopia preview is not a valid PNG image.');
		}

		$mimeType = $isPdf ? 'application/pdf' : ($isPng ? 'image/png' : 'audio/midi');

		return [
			'bytes' => $bytes,
			'fileName' => $fileName,
			'mimeType' => $mimeType,
		];
	}

	/**
	 * @return array<string, mixed>|null
	 */
	private function parseResultTable(\DOMXPath $xpath, \DOMNode $table): ?array {
		$rows = $xpath->query('./tr|./tbody/tr', $table);
		if ($rows === false || $rows->length < 3) {
			return null;
		}

		$row0 = $this->extractRowCells($xpath, $rows->item(0));
		$row1 = $this->extractRowCells($xpath, $rows->item(1));
		$row2 = $this->extractRowCells($xpath, $rows->item(2));

		$title = $row0[0] ?? '';
		if ($title === '') {
			return null;
		}

		$composer = $this->cleanComposer($row0[1] ?? '');
		$opus = $row0[2] ?? '';
		$instrumentation = $this->cleanInstrumentation($row1[0] ?? '');
		$year = $this->extractYear($row1[1] ?? '');
		$genre = $row1[2] ?? '';
		$publisher = $row2[0] ?? '';
		$license = $row2[1] ?? '';

		$externalId = '';
		$sourceUrl = '';
		$previewUrl = '';
		$files = [];

		$links = $xpath->query('.//a[@href]', $table);
		if ($links !== false) {
			foreach ($links as $link) {
				if (!($link instanceof \DOMElement)) {
					continue;
				}
				$href = trim($link->getAttribute('href'));
				if (preg_match('/piece-info\.cgi\?id=(\d+)/', $href, $m) === 1) {
					$externalId = $m[1];
					$sourceUrl = self::PIECE_INFO_BASE . $externalId;
					continue;
				}
				if (str_starts_with($href, self::ALLOWED_DOWNLOAD_PREFIX)) {
					$lower = strtolower($href);
					if (str_ends_with($lower, '-preview.png')) {
						$previewUrl = $href;
					} elseif (str_ends_with($lower, '-a4.pdf')) {
						$files[] = [
							'label' => 'A4 PDF',
							'url' => $href,
							'format' => 'pdf',
							'paperSize' => 'a4',
						];
					} elseif (str_ends_with($lower, '-let.pdf')) {
						$files[] = [
							'label' => 'Letter PDF',
							'url' => $href,
							'format' => 'pdf',
							'paperSize' => 'letter',
						];
					} elseif (str_ends_with($lower, '.pdf')) {
						$files[] = [
							'label' => 'PDF',
							'url' => $href,
							'format' => 'pdf',
							'paperSize' => '',
						];
					} elseif (str_ends_with($lower, '.mid') || str_ends_with($lower, '.midi')) {
						$files[] = [
							'label' => 'MIDI',
							'url' => $href,
							'format' => 'midi',
							'paperSize' => '',
						];
					}
				}
			}
		}

		if ($externalId === '') {
			$externalId = substr(md5($title . '|' . $composer), 0, 12);
		}

		return [
			'source' => 'mutopia',
			'externalId' => $externalId,
			'title' => $title,
			'composer' => $composer,
			'opus' => $opus,
			'key' => '',
			'year' => $year,
			'genre' => $genre,
			'instrumentation' => $instrumentation,
			'publisher' => $publisher,
			'license' => $license,
			'sourceUrl' => $sourceUrl,
			'previewUrl' => $previewUrl,
			'directDownloadSupported' => count($files) > 0,
			'files' => $files,
		];
	}

	/**
	 * @return array<int, string>
	 */
	private function extractRowCells(\DOMXPath $xpath, ?\DOMNode $row): array {
		if ($row === null) {
			return [];
		}
		$cells = $xpath->query('./td|./th', $row);
		if ($cells === false) {
			return [];
		}
		$out = [];
		foreach ($cells as $cell) {
			$text = html_entity_decode($cell->textContent, ENT_QUOTES | ENT_HTML5, 'UTF-8');
			$text = str_replace("\u{00A0}", ' ', $text);
			$text = trim((string)preg_replace('/\s+/', ' ', $text));
			$out[] = $text;
		}
		return $out;
	}

	private function cleanComposer(string $raw): string {
		$cleaned = (string)preg_replace('/^by\s+/i', '', trim($raw));
		$cleaned = (string)preg_replace('/\s*\([^)]*\d{3,4}[^)]*\)\s*$/', '', $cleaned);
		return trim($cleaned);
	}

	private function cleanInstrumentation(string $raw): string {
		$cleaned = (string)preg_replace('/^for\s+/i', '', trim($raw));
		return trim($cleaned);
	}

	private function extractYear(string $raw): string {
		if (preg_match('/\b(1\d{3}|20\d{2})\b/', $raw, $m) === 1) {
			return $m[1];
		}
		return '';
	}
}

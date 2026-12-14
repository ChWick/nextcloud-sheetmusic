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
 * Searches IMSLP (Petrucci Music Library) via its MediaWiki API and extracts
 * structured work metadata and edition listings from work page wikitext.
 *
 * Note: IMSLP gates automated PDF downloads behind a browser-side human
 * verification disclaimer, so this client intentionally does not scrape or
 * bypass that gate — it returns pre-filled metadata plus direct IMSLP work
 * page URLs so musicians can download the PDF in their browser.
 */
class ImslpClient {
	private const API_URL = 'https://imslp.org/api.php';
	private const WIKI_BASE = 'https://imslp.org/wiki/';
	private const USER_AGENT = 'NextcloudSheetmusic/0.2.3 (+https://github.com/ChWick/nextcloud-sheetmusic)';

	public function __construct(
		private IClientService $clientService,
		private LoggerInterface $logger,
	) {
	}

	/**
	 * Search IMSLP works by title (and fall back to composer category lookup).
	 *
	 * @return array<int, array<string, mixed>>
	 */
	public function search(string $query, int $limit = 15): array {
		$trimmed = trim($query);
		if ($trimmed === '') {
			return [];
		}

		$titles = [];
		$seen = [];

		// 1. Direct work-title opensearch (namespace 0)
		$directTitles = $this->openSearch($trimmed, 0, $limit);
		foreach ($directTitles as $pageTitle) {
			$norm = strtolower($pageTitle);
			if (!isset($seen[$norm])) {
				$seen[$norm] = true;
				$titles[] = $pageTitle;
			}
		}

		// 2. If few direct matches, also check composer categories (namespace 14)
		if (count($titles) < $limit) {
			$categories = $this->openSearch($trimmed, 14, 3);
			foreach ($categories as $catTitle) {
				if (count($titles) >= $limit) {
					break;
				}
				if (!str_starts_with($catTitle, 'Category:') || !str_contains($catTitle, ',')) {
					continue;
				}
				$members = $this->fetchCategoryMembers($catTitle, $limit - count($titles));
				foreach ($members as $memberTitle) {
					$norm = strtolower($memberTitle);
					if (!isset($seen[$norm])) {
						$seen[$norm] = true;
						$titles[] = $memberTitle;
					}
					if (count($titles) >= $limit) {
						break;
					}
				}
			}
		}

		$results = [];
		foreach (array_slice($titles, 0, $limit) as $pageTitle) {
			$results[] = $this->buildSearchSummary($pageTitle);
		}

		return $results;
	}

	/**
	 * Fetch detailed work metadata and edition listings for an IMSLP work page.
	 *
	 * @return array<string, mixed>|null
	 */
	public function getWorkDetails(string $pageTitle): ?array {
		$trimmed = trim($pageTitle);
		if ($trimmed === '') {
			return null;
		}

		$url = self::API_URL . '?' . http_build_query([
			'action' => 'query',
			'titles' => $trimmed,
			'prop' => 'revisions',
			'rvprop' => 'content',
			'redirects' => '1',
			'format' => 'json',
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
				return null;
			}
			$decoded = json_decode($response->getBody(), true);
			if (!is_array($decoded) || !isset($decoded['query']['pages']) || !is_array($decoded['query']['pages'])) {
				return null;
			}
			$page = reset($decoded['query']['pages']);
			if (!is_array($page) || isset($page['missing'])) {
				return null;
			}
			$resolvedTitle = is_string($page['title'] ?? null) ? $page['title'] : $trimmed;
			$wikitext = (string)($page['revisions'][0]['*'] ?? '');
			return $this->parseWorkWikitext($resolvedTitle, $wikitext);
		} catch (\Throwable $e) {
			$this->logger->warning('IMSLP work details request failed', [
				'pageTitle' => $trimmed,
				'error' => $e->getMessage(),
			]);
			return null;
		}
	}

	/**
	 * Parse IMSLP work page wikitext into normalized metadata and edition items.
	 *
	 * @return array<string, mixed>
	 */
	public function parseWorkWikitext(string $pageTitle, string $wikitext): array {
		$summary = $this->buildSearchSummary($pageTitle);
		$workInfo = $this->extractWorkInfoFields($wikitext);

		$title = $this->cleanWikiValue($workInfo['Work Title'] ?? '');
		if ($title === '') {
			$title = (string)$summary['title'];
		}
		$altTitle = $this->cleanWikiValue($workInfo['Alternative Title'] ?? '');
		$opus = $this->cleanWikiValue($workInfo['Opus/Catalogue Number'] ?? '');
		if ($opus === '') {
			$opus = (string)$summary['opus'];
		}
		$key = $this->normalizeImslpKey($workInfo['Key'] ?? '');
		$yearRaw = $workInfo['Year/Date of Composition'] ?? ($workInfo['Year of First Publication'] ?? '');
		$year = $this->extractYear($yearRaw);
		$genre = $this->cleanWikiValue($workInfo['Piece Style'] ?? '');
		$instrumentation = $this->cleanWikiValue($workInfo['Instrumentation'] ?? '');
		$editions = $this->extractEditions($wikitext);

		return [
			...$summary,
			'title' => $title,
			'alternativeTitle' => $altTitle,
			'opus' => $opus,
			'key' => $key,
			'year' => $year,
			'genre' => $genre,
			'instrumentation' => $instrumentation,
			'editions' => $editions,
		];
	}

	/**
	 * Build a normalized search summary from an IMSLP page title such as
	 * "Piano Sonata No.14, Op.27 No.2 (Beethoven, Ludwig van)".
	 *
	 * @return array<string, mixed>
	 */
	public function buildSearchSummary(string $pageTitle): array {
		$title = $pageTitle;
		$composer = '';

		if (preg_match('/^(.+?)\s*\(([^()]+)\)\s*$/', $pageTitle, $m) === 1) {
			$title = trim($m[1]);
			$composer = $this->formatComposerName(trim($m[2]));
		}

		$opus = '';
		if (preg_match('/\b((?:Op\.|Op\s|BWV\s*|K\.|KV\s*|Hob\.|D\.|WoO\s*|RV\s*|S\.|HWV\s*)\s*\d[0-9A-Za-z.,\/\-\s]*?)(?:$|,|\()/', $title, $om) === 1) {
			$opus = trim($om[1], ' ,;');
		}

		return [
			'source' => 'imslp',
			'externalId' => $pageTitle,
			'pageTitle' => $pageTitle,
			'title' => $title,
			'composer' => $composer,
			'opus' => $opus,
			'key' => '',
			'year' => '',
			'genre' => '',
			'instrumentation' => '',
			'publisher' => '',
			'license' => 'IMSLP / Public Domain',
			'sourceUrl' => self::WIKI_BASE . rawurlencode(str_replace(' ', '_', $pageTitle)),
			'previewUrl' => '',
			'directDownloadSupported' => false,
			'files' => [],
		];
	}

	/**
	 * Convert "Beethoven, Ludwig van" to "Ludwig van Beethoven".
	 */
	private function formatComposerName(string $raw): string {
		if (str_contains($raw, ',')) {
			[$last, $first] = array_map('trim', explode(',', $raw, 2));
			if ($first !== '' && $last !== '') {
				return $first . ' ' . $last;
			}
		}
		return $raw;
	}

	/**
	 * @return array<int, string>
	 */
	private function openSearch(string $query, int $namespace, int $limit): array {
		$url = self::API_URL . '?' . http_build_query([
			'action' => 'opensearch',
			'search' => $query,
			'namespace' => (string)$namespace,
			'limit' => (string)max(1, min(30, $limit)),
			'format' => 'json',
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
				return [];
			}
			$decoded = json_decode($response->getBody(), true);
			if (!is_array($decoded) || !isset($decoded[1]) || !is_array($decoded[1])) {
				return [];
			}
			return array_values(array_filter($decoded[1], static fn ($item): bool => is_string($item) && trim($item) !== ''));
		} catch (\Throwable $e) {
			$this->logger->warning('IMSLP opensearch request failed', [
				'query' => $query,
				'namespace' => $namespace,
				'error' => $e->getMessage(),
			]);
			return [];
		}
	}

	/**
	 * @return array<int, string>
	 */
	private function fetchCategoryMembers(string $categoryTitle, int $limit): array {
		$url = self::API_URL . '?' . http_build_query([
			'action' => 'query',
			'list' => 'categorymembers',
			'cmtitle' => $categoryTitle,
			'cmnamespace' => '0',
			'cmlimit' => (string)max(1, min(30, $limit)),
			'format' => 'json',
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
				return [];
			}
			$decoded = json_decode($response->getBody(), true);
			$members = $decoded['query']['categorymembers'] ?? [];
			if (!is_array($members)) {
				return [];
			}
			$titles = [];
			foreach ($members as $member) {
				if (is_array($member) && is_string($member['title'] ?? null)) {
					$titles[] = $member['title'];
				}
			}
			return $titles;
		} catch (\Throwable $e) {
			$this->logger->warning('IMSLP categorymembers request failed', [
				'categoryTitle' => $categoryTitle,
				'error' => $e->getMessage(),
			]);
			return [];
		}
	}

	/**
	 * @return array<string, string>
	 */
	private function extractWorkInfoFields(string $wikitext): array {
		$fields = [];
		$pos = strpos($wikitext, '*****WORK INFO*****');
		$section = $pos !== false ? substr($wikitext, $pos) : $wikitext;

		$lines = preg_split('/\r?\n/', $section) ?: [];
		foreach ($lines as $line) {
			if (preg_match('/^\|([^=|]+)=(.*)$/', $line, $m) === 1) {
				$key = trim($m[1]);
				$val = trim($m[2]);
				if ($key !== '' && !isset($fields[$key])) {
					$fields[$key] = $val;
				}
			}
		}
		return $fields;
	}

	/**
	 * @return array<int, array<string, string>>
	 */
	private function extractEditions(string $wikitext, int $maxEditions = 15): array {
		$editions = [];
		if (preg_match_all('/\{\{#fte:imslpfile(.*?)\}\}/s', $wikitext, $matches) === false) {
			return [];
		}
		foreach ($matches[1] as $block) {
			if (count($editions) >= $maxEditions) {
				break;
			}
			$fileName = $this->extractBlockField($block, 'File Name 1');
			if ($fileName === '' || !str_ends_with(strtolower($fileName), '.pdf')) {
				continue;
			}
			$description = $this->cleanWikiValue($this->extractBlockField($block, 'File Description 1'));
			$copyright = $this->cleanWikiValue($this->extractBlockField($block, 'Copyright'));
			$imageType = $this->cleanWikiValue($this->extractBlockField($block, 'Image Type'));
			$editions[] = [
				'fileName' => $fileName,
				'description' => $description !== '' ? $description : $fileName,
				'copyright' => $copyright,
				'imageType' => $imageType,
			];
		}
		return $editions;
	}

	private function extractBlockField(string $block, string $fieldName): string {
		$escaped = preg_quote($fieldName, '/');
		if (preg_match('/^\|' . $escaped . '=(.*)$/m', $block, $m) === 1) {
			return trim($m[1]);
		}
		return '';
	}

	private function normalizeImslpKey(string $raw): string {
		$trimmed = trim($raw);
		if ($trimmed === '') {
			return '';
		}
		if (preg_match('/\{\{(?:Key|K)\|([^}|]+)\}\}/i', $trimmed, $m) === 1) {
			$token = trim($m[1]);
			if ($token !== '') {
				$isMinor = ctype_lower($token[0]);
				$note = strtoupper($token[0]) . substr($token, 1);
				return $note . ($isMinor ? ' minor' : ' major');
			}
		}
		return $this->cleanWikiValue($trimmed);
	}

	private function cleanWikiValue(string $raw): string {
		$text = trim($raw);
		if ($text === '') {
			return '';
		}
		// Replace [[target|label]] with label, [[target]] with target
		$text = (string)preg_replace('/\[\[[^|\]]+\|([^\]]+)\]\]/', '$1', $text);
		$text = (string)preg_replace('/\[\[([^\]]+)\]\]/', '$1', $text);
		// Strip simple wiki templates like {{...}}
		$text = (string)preg_replace('/\{\{[^{}]*\}\}/', '', $text);
		$text = strip_tags($text);
		return trim((string)preg_replace('/\s+/', ' ', $text));
	}

	private function extractYear(string $raw): string {
		if (preg_match('/\b(1\d{3}|20\d{2})\b/', $raw, $m) === 1) {
			return $m[1];
		}
		return '';
	}
}

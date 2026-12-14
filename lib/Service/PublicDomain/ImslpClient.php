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
	 * Search IMSLP works by title, composer category, or combined "Composer + Work keywords"
	 * queries (e.g. "Beethoven Piano Sonata" or "Chopin Nocturne").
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
		$addTitle = static function (string $pageTitle) use (&$titles, &$seen): void {
			$norm = strtolower($pageTitle);
			if (!isset($seen[$norm])) {
				$seen[$norm] = true;
				$titles[] = $pageTitle;
			}
		};

		$words = preg_split('/\s+/', $trimmed) ?: [];
		$words = array_values(array_filter($words, static fn (string $w): bool => $w !== ''));

		// 1. Composer + work keyword search (e.g. "Beethoven Piano Sonata", "Bach Prelude", "Sonata Beethoven")
		if (count($words) >= 2) {
			$candidates = [
				['token' => $words[0], 'rest' => array_slice($words, 1)],
				['token' => $words[count($words) - 1], 'rest' => array_slice($words, 0, -1)],
			];
			foreach ($candidates as $candidate) {
				$composerToken = $candidate['token'];
				if (strlen($composerToken) < 3) {
					continue;
				}
				$categories = $this->openSearch($composerToken, 14, 5);
				$matchedCat = $this->pickBestComposerCategory($categories, $composerToken);
				if ($matchedCat === null) {
					continue;
				}

				$members = $this->fetchCategoryMembers($matchedCat, 500);
				$filterTerms = $this->normalizeFilterTerms($candidate['rest']);
				$matchedMembers = [];
				foreach ($members as $memberTitle) {
					if ($this->matchesAllTerms($memberTitle, $filterTerms)) {
						$matchedMembers[] = $memberTitle;
					}
				}
				usort($matchedMembers, 'strnatcasecmp');
				foreach ($matchedMembers as $m) {
					$addTitle($m);
					if (count($titles) >= $limit) {
						break 2;
					}
				}
			}
		}

		// 2. Direct work-title prefix opensearch (namespace 0)
		if (count($titles) < $limit) {
			$directTitles = $this->openSearch($trimmed, 0, $limit);
			foreach ($directTitles as $pageTitle) {
				// Skip bare composer/disambiguation pages without "(Composer)" when searching works
				if (!str_contains($pageTitle, '(') && count($directTitles) > 1) {
					continue;
				}
				$addTitle($pageTitle);
				if (count($titles) >= $limit) {
					break;
				}
			}
		}

		// 3. Single-word composer category fallback (e.g. "Beethoven", "Chopin")
		if (count($titles) < $limit && count($words) === 1) {
			$categories = $this->openSearch($trimmed, 14, 5);
			$matchedCat = $this->pickBestComposerCategory($categories, $trimmed);
			if ($matchedCat !== null) {
				$members = $this->fetchCategoryMembers($matchedCat, $limit - count($titles));
				foreach ($members as $memberTitle) {
					$addTitle($memberTitle);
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
	 * Pick the most relevant composer category (e.g. "Category:Beethoven, Ludwig van")
	 * from IMSLP namespace-14 opensearch results.
	 *
	 * @param array<int, string> $categories
	 */
	private function pickBestComposerCategory(array $categories, string $token): ?string {
		$lowerToken = strtolower($token);
		$fallback = null;
		foreach ($categories as $cat) {
			if (!str_starts_with($cat, 'Category:') || !str_contains($cat, ',')) {
				continue;
			}
			$afterPrefix = strtolower(substr($cat, strlen('Category:')));
			if (str_starts_with($afterPrefix, $lowerToken . ',')) {
				// Prefer famous/standard composer entry (e.g. "Beethoven, Ludwig van") if multiple match
				if ($fallback === null || str_contains($afterPrefix, 'ludwig van') || str_contains($afterPrefix, 'johann sebastian') || str_contains($afterPrefix, 'wolfgang amadeus') || str_contains($afterPrefix, 'frédéric')) {
					$fallback = $cat;
				}
			} elseif ($fallback === null) {
				$fallback = $cat;
			}
		}
		return $fallback;
	}

	/**
	 * Normalize filter keywords (lowercased, stripping simple trailing plural "s"
	 * so "Sonatas" matches "Sonata" and "Nocturnes" matches "Nocturne").
	 *
	 * @param array<int, string> $words
	 * @return array<int, string>
	 */
	private function normalizeFilterTerms(array $words): array {
		$stopWords = ['for', 'in', 'the', 'of', 'by', 'and', 'a', 'an'];
		$terms = [];
		foreach ($words as $w) {
			$clean = strtolower(trim($w, " \t\n\r\0\x0B,.;:()"));
			if ($clean === '' || in_array($clean, $stopWords, true)) {
				continue;
			}
			if (strlen($clean) > 4 && str_ends_with($clean, 's') && !str_ends_with($clean, 'ss')) {
				$clean = substr($clean, 0, -1);
			}
			$terms[] = $clean;
		}
		return $terms;
	}

	/**
	 * @param array<int, string> $terms
	 */
	private function matchesAllTerms(string $title, array $terms): bool {
		if (empty($terms)) {
			return true;
		}
		$haystack = strtolower($title);
		foreach ($terms as $term) {
			if (!str_contains($haystack, $term)) {
				return false;
			}
		}
		return true;
	}

	/**
	 * Resolve an IMSLP URL (including Special:ReverseLookup/<id> or /wiki/<Page_Title>#IMSLP<id>)
	 * into full work details with metadata, editions, preview thumbnails, and preselected edition.
	 *
	 * @return array<string, mixed>|null
	 */
	public function resolveFromUrl(string $url): ?array {
		$trimmed = trim($url);
		$parts = parse_url($trimmed);
		if (!is_array($parts)) {
			return null;
		}
		$host = strtolower((string)($parts['host'] ?? ''));
		if ($host !== 'imslp.org' && $host !== 'www.imslp.org') {
			return null;
		}
		$path = (string)($parts['path'] ?? '');
		if (!str_starts_with($path, '/wiki/')) {
			return null;
		}

		$fragmentId = self::extractImslpIdFromFragment((string)($parts['fragment'] ?? ''));
		$wikiTarget = substr($path, strlen('/wiki/'));
		if (preg_match('#^Special:ReverseLookup/(\d+)#i', $wikiTarget, $m) === 1) {
			$resolved = $this->resolveReverseLookupId($m[1]);
			if ($resolved === null) {
				return null;
			}
			return $this->getWorkDetails($resolved['pageTitle'], $resolved['imslpId'] ?? $m[1]);
		}

		$pageTitle = str_replace('_', ' ', rawurldecode($wikiTarget));
		if (trim($pageTitle) === '') {
			return null;
		}
		return $this->getWorkDetails($pageTitle, $fragmentId);
	}

	/**
	 * @return array{pageTitle: string, imslpId: ?string}|null
	 */
	private function resolveReverseLookupId(string $id): ?array {
		$lookupUrl = self::WIKI_BASE . 'Special:ReverseLookup/' . $id;
		try {
			$client = $this->clientService->newClient();
			$response = $client->get($lookupUrl, [
				'timeout' => 15,
				'allow_redirects' => false,
				'headers' => [
					'User-Agent' => self::USER_AGENT,
				],
			]);
			$location = (string)($response->getHeader('Location') ?? '');
			if ($location === '') {
				return null;
			}
			$pageTitle = self::extractPageTitleFromLocation($location);
			if ($pageTitle === null) {
				return null;
			}
			$locParts = parse_url(str_starts_with($location, '//') ? 'https:' . $location : $location);
			$locFragment = is_array($locParts) ? (string)($locParts['fragment'] ?? '') : '';
			return [
				'pageTitle' => $pageTitle,
				'imslpId' => self::extractImslpIdFromFragment($locFragment) ?? $id,
			];
		} catch (\Throwable $e) {
			$this->logger->warning('IMSLP ReverseLookup resolution failed', [
				'id' => $id,
				'error' => $e->getMessage(),
			]);
			return null;
		}
	}

	public static function extractImslpIdFromFragment(string $fragment): ?string {
		if (preg_match('/IMSLP(\d+)/i', $fragment, $m) === 1) {
			return $m[1];
		}
		return null;
	}

	public static function extractPageTitleFromLocation(string $location): ?string {
		$normalized = str_starts_with($location, '//') ? 'https:' . $location : $location;
		$parts = parse_url($normalized);
		if (!is_array($parts)) {
			return null;
		}
		$path = (string)($parts['path'] ?? '');
		if (!str_starts_with($path, '/wiki/')) {
			return null;
		}
		$rawTitle = substr($path, strlen('/wiki/'));
		$decoded = trim(str_replace('_', ' ', rawurldecode($rawTitle)));
		return $decoded !== '' ? $decoded : null;
	}

	/**
	 * Fetch detailed work metadata and edition listings for an IMSLP work page.
	 *
	 * @return array<string, mixed>|null
	 */
	public function getWorkDetails(string $pageTitle, ?string $selectedEditionId = null): ?array {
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
			$details = $this->parseWorkWikitext($resolvedTitle, $wikitext);

			$previews = $this->fetchWorkPreviewImages($resolvedTitle);
			$editions = is_array($details['editions'] ?? null) ? $details['editions'] : [];
			$byFile = $previews['byFile'] ?? [];

			// Enrich each wikitext edition with its exact IMSLP ID and CDN PDF thumbnail
			foreach ($editions as $idx => &$edition) {
				$normFile = self::normalizeFileName((string)($edition['fileName'] ?? ''));
				if ($normFile !== '' && isset($byFile[$normFile])) {
					$edition['imslpId'] = $byFile[$normFile]['imslpId'];
					if ($byFile[$normFile]['previewUrl'] !== '') {
						$edition['previewUrl'] = $byFile[$normFile]['previewUrl'];
					}
				} elseif (isset($previews['pdfThumbs'][$idx])) {
					$edition['previewUrl'] = $previews['pdfThumbs'][$idx];
				}
			}
			unset($edition);

			// If a specific #IMSLP<id> edition was requested (e.g. from Special:ReverseLookup),
			// ensure it is at the top of the editions list, preselected, and its preview is active.
			$matchedEdition = null;
			if ($selectedEditionId !== null && $selectedEditionId !== '') {
				$details['selectedEditionId'] = $selectedEditionId;
				$details['sourceUrl'] = (string)$details['sourceUrl'] . '#IMSLP' . $selectedEditionId;

				$matchIdx = null;
				foreach ($editions as $idx => $ed) {
					if (($ed['imslpId'] ?? '') === $selectedEditionId) {
						$matchIdx = $idx;
						break;
					}
				}
				if ($matchIdx !== null) {
					$matchedEdition = $editions[$matchIdx];
					array_splice($editions, $matchIdx, 1);
					array_unshift($editions, $matchedEdition);
				} elseif (isset($previews['byId'][$selectedEditionId])) {
					$fromHtml = $previews['byId'][$selectedEditionId];
					$matchedEdition = [
						'fileName' => $fromHtml['fileName'],
						'description' => $fromHtml['description'] !== '' ? $fromHtml['description'] : 'IMSLP #' . $selectedEditionId,
						'copyright' => '',
						'imageType' => '',
						'imslpId' => $selectedEditionId,
						'previewUrl' => $fromHtml['previewUrl'],
					];
					array_unshift($editions, $matchedEdition);
				}
			}

			$details['editions'] = array_slice($editions, 0, 15);
			if ($matchedEdition !== null && !empty($matchedEdition['previewUrl'])) {
				$details['previewUrl'] = $matchedEdition['previewUrl'];
			} elseif (!empty($previews['pdfThumbs'])) {
				$details['previewUrl'] = $previews['pdfThumbs'][0];
			} elseif (!empty($previews['incipits'])) {
				$details['previewUrl'] = $previews['incipits'][0];
			}

			return $details;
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
	 * Fetch public PDF thumbnail and LilyPond incipit PNG URLs from IMSLP's parsed work page.
	 *
	 * @return array{
	 *   pdfThumbs: array<int, string>,
	 *   incipits: array<int, string>,
	 *   byId: array<string, array{imslpId: string, fileName: string, description: string, previewUrl: string}>,
	 *   byFile: array<string, array{imslpId: string, fileName: string, description: string, previewUrl: string}>
	 * }
	 */
	private function fetchWorkPreviewImages(string $pageTitle): array {
		$url = self::API_URL . '?' . http_build_query([
			'action' => 'parse',
			'page' => $pageTitle,
			'prop' => 'text',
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
				return ['pdfThumbs' => [], 'incipits' => [], 'byId' => [], 'byFile' => []];
			}
			$decoded = json_decode($response->getBody(), true);
			$html = (string)($decoded['parse']['text']['*'] ?? '');
			return $this->extractPreviewUrlsFromHtml($html);
		} catch (\Throwable) {
			return ['pdfThumbs' => [], 'incipits' => [], 'byId' => [], 'byFile' => []];
		}
	}

	/**
	 * @return array{
	 *   pdfThumbs: array<int, string>,
	 *   incipits: array<int, string>,
	 *   byId: array<string, array{imslpId: string, fileName: string, description: string, previewUrl: string}>,
	 *   byFile: array<string, array{imslpId: string, fileName: string, description: string, previewUrl: string}>
	 * }
	 */
	public function extractPreviewUrlsFromHtml(string $html): array {
		$pdfThumbs = [];
		$incipits = [];
		$byId = [];
		$byFile = [];
		if ($html === '') {
			return ['pdfThumbs' => [], 'incipits' => [], 'byId' => [], 'byFile' => []];
		}

		if (preg_match_all('/<img[^>]+src="([^"]+)"/i', $html, $matches) !== false) {
			foreach ($matches[1] as $src) {
				if (str_contains($src, 'cdn.imslp.org/images/thumb/pdfs/') && str_ends_with(strtolower($src), '.png')) {
					$normalized = str_starts_with($src, '//') ? 'https:' . $src : $src;
					if (!in_array($normalized, $pdfThumbs, true)) {
						$pdfThumbs[] = $normalized;
					}
				} elseif (str_starts_with($src, '/images/lilypond/') && str_ends_with(strtolower($src), '.png')) {
					$normalized = 'https://imslp.org' . $src;
					if (!in_array($normalized, $incipits, true)) {
						$incipits[] = $normalized;
					}
				}
			}
		}

		// Map each <div id="IMSLP<id>"> edition block to its exact fileName, description, and CDN thumbnail
		$blocks = preg_split('/<div\s+id="IMSLP(\d+)"/i', $html, -1, PREG_SPLIT_DELIM_CAPTURE);
		if (is_array($blocks) && count($blocks) >= 3) {
			for ($i = 1; $i + 1 < count($blocks); $i += 2) {
				$imslpId = $blocks[$i];
				$chunk = substr($blocks[$i + 1], 0, 5000);

				$fileName = '';
				if (preg_match('#href="/images/[^/]+/[^/]+/([^"]+\.pdf)"#i', $chunk, $fm) === 1) {
					$fileName = rawurldecode($fm[1]);
				}

				$description = '';
				if (preg_match('#Special:ImagefromIndex/' . preg_quote($imslpId, '#') . '"[^>]*>(.*?)</a>#is', $chunk, $dm) === 1) {
					$description = trim((string)preg_replace('/\s+/', ' ', html_entity_decode(strip_tags($dm[1]), ENT_QUOTES | ENT_HTML5, 'UTF-8')));
				}

				$thumbUrl = '';
				if (preg_match('#src="([^"]*cdn\.imslp\.org/images/thumb/pdfs/[^"]+\.png)"#i', $chunk, $tm) === 1) {
					$thumbUrl = str_starts_with($tm[1], '//') ? 'https:' . $tm[1] : $tm[1];
				}

				$entry = [
					'imslpId' => $imslpId,
					'fileName' => $fileName,
					'description' => $description,
					'previewUrl' => $thumbUrl,
				];
				$byId[$imslpId] = $entry;
				$normFile = self::normalizeFileName($fileName);
				if ($normFile !== '') {
					$byFile[$normFile] = $entry;
				}
			}
		}

		return [
			'pdfThumbs' => $pdfThumbs,
			'incipits' => $incipits,
			'byId' => $byId,
			'byFile' => $byFile,
		];
	}

	private static function normalizeFileName(string $name): string {
		return strtolower(str_replace(' ', '_', trim($name)));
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
			'cmlimit' => (string)max(1, min(500, $limit)),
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
	private function extractEditions(string $wikitext, int $maxEditions = 100): array {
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

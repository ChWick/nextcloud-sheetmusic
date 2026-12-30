<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Service;

use OCA\SheetMusic\Db\Song;
use OCA\SheetMusic\Sync\MobileSheets\MobileSheetsFile;

class SongPathNamingRule {
	public const SONGS_DIR = 'Songs';
	public const PRESET_AUTO = 'auto';
	public const PRESET_COMPOSER = 'composer';
	public const PRESET_ARTIST = 'artist';
	public const PRESET_COLLECTION = 'collection';
	public const PRESET_ALPHABETICAL = 'alphabetical';
	public const PRESET_DISABLED = 'disabled';

	public const PRESETS = [
		self::PRESET_AUTO,
		self::PRESET_COMPOSER,
		self::PRESET_ARTIST,
		self::PRESET_COLLECTION,
		self::PRESET_ALPHABETICAL,
		self::PRESET_DISABLED,
	];

	public static function isDisabledPreset(string $preset): bool {
		return $preset === self::PRESET_DISABLED || $preset === 'none';
	}

	public static function getFileExtension(string $filename): string {
		$extension = pathinfo($filename, PATHINFO_EXTENSION);

		return $extension !== '' ? '.' . $extension : '';
	}

	/**
	 * Zero-padded index prefix used to tell the files of a multi-file song apart,
	 * e.g. "001 " producing "001 Miles - Real Book - Blue.pdf".
	 *
	 * Files with different extensions (e.g. .pdf and .mid) do not compete for the
	 * same file name and keep their plain, unprefixed name.
	 *
	 * A song with a single file (or only one file for given extension) keeps its plain, unprefixed name.
	 */
	public static function fileIndexPrefix(?int $fileIndex, int $fileCount): string {
		if ($fileIndex === null || $fileCount < 2) {
			return '';
		}

		return sprintf('%03d ', $fileIndex);
	}

	/**
	 * 1-based position of $file within $song among files sharing the same extension,
	 * or null when it is not listed there.
	 */
	public static function fileIndexOf(Song $song, MobileSheetsFile $file): ?int {
		$ext = strtolower(self::getFileExtension($file->path));
		$position = 0;
		foreach ($song->files as $candidate) {
			if (strtolower(self::getFileExtension($candidate->path)) === $ext) {
				$position++;
				if ($candidate->id === $file->id) {
					return $position;
				}
			}
		}

		return null;
	}

	/** Number of files in $song sharing the same extension as $file. */
	public static function fileCountForExtension(Song $song, MobileSheetsFile $file): int {
		$ext = strtolower(self::getFileExtension($file->path));
		$count = 0;
		foreach ($song->files as $candidate) {
			if (strtolower(self::getFileExtension($candidate->path)) === $ext) {
				$count++;
			}
		}

		return $count;
	}

	/**
	 * Normalize a generated path for Windows, Linux, and Nextcloud's 250-byte
	 * filename limit before it is used for a folder or file operation.
	 */
	public static function normalizeGeneratedPath(string $path): string {
		$path = str_replace('\\', '/', $path);
		$segments = array_map(
			static fn (string $segment): string => self::normalizeGeneratedPathSegment($segment),
			explode('/', trim($path, '/')),
		);

		return implode('/', $segments);
	}

	public static function normalizeGeneratedPathSegment(string $segment): string {
		$segment = mb_scrub($segment, 'UTF-8');
		$segment = str_replace(['<', '>', ':', '"', '/', '\\', '|', '?', '*'], '-', $segment);
		$segment = preg_replace('/[\x00-\x1F\x7F]/', '-', $segment) ?? '';
		$segment = rtrim($segment, ' .');

		if ($segment === '' || $segment === '.' || $segment === '..') {
			$segment = 'untitled';
		}

		// Windows treats these device names as reserved, even when an extension follows.
		$windowsBasename = rtrim(explode('.', $segment, 2)[0], ' .');
		if (preg_match('/^(CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|COM[1-9¹²³]|LPT[1-9¹²³])$/iu', $windowsBasename) === 1
			|| strcasecmp($segment, '.htaccess') === 0) {
			$segment = '_' . $segment;
		}

		// Nextcloud reserves these suffixes for incomplete uploads.
		foreach (['.filepart', '.part'] as $forbiddenExtension) {
			if (str_ends_with(strtolower($segment), $forbiddenExtension)) {
				$segment = substr($segment, 0, -strlen($forbiddenExtension)) . '-' . substr($forbiddenExtension, 1);
				break;
			}
		}

		// Nextcloud's file cache permits at most 250 bytes per filename; keep a file
		// extension intact when shortening long generated file names.
		$extension = self::getFileExtension($segment);
		$name = $extension === '' ? $segment : substr($segment, 0, -strlen($extension));
		$extensionBytes = min(strlen($extension), 250);
		$extension = mb_strcut($extension, 0, $extensionBytes, 'UTF-8');
		$name = mb_strcut($name, 0, 250 - strlen($extension), 'UTF-8');

		return rtrim($name . $extension, ' .') ?: 'untitled';
	}

	public static function normalizeKeyNameForGeneratedPath(string $name): string {
		$name = mb_scrub($name, 'UTF-8');
		$name = preg_replace('/([A-Ga-g])#(?=(?:m|M)?(?:\s|$|[,0-9]))/u', '$1♯', $name) ?? $name;

		return preg_replace('/([A-Ga-g])b(?=(?:m|M)?(?:\s|$|[,0-9]))/u', '$1♭', $name) ?? $name;
	}

	/**
	 * Extract non-empty string properties (like 'name' or 'title') from an entity list.
	 *
	 * @param array<object> $entities
	 * @return list<string>
	 */
	public static function extractNonEmptyEntityNames(array $entities, string $property = 'name'): array {
		$names = [];
		foreach ($entities as $entity) {
			$val = $entity->{$property} ?? '';
			if ($val !== '') {
				$names[] = $val;
			}
		}
		return $names;
	}

	/**
	 * Sort strings by length descending, and alphabetically ascending as tie-breaker.
	 *
	 * @param array<string> $items
	 * @return list<string>
	 */
	public static function sortStringsByLengthDescending(array $items): array {
		$result = array_values($items);
		usort($result, static function (string $a, string $b): int {
			$lenA = mb_strlen($a);
			$lenB = mb_strlen($b);
			if ($lenA !== $lenB) {
				return $lenB <=> $lenA;
			}
			return strcmp($a, $b);
		});
		return $result;
	}

	private static function effectiveOpus(Song $song): string {
		$own = trim((string)($song->opus ?? ''));
		if ($own !== '') {
			return $own;
		}
		foreach ($song->works as $work) {
			$workOpus = trim((string)($work->opus ?? ''));
			if ($workOpus !== '') {
				return $workOpus;
			}
		}
		return '';
	}

	private static function effectiveCatalogNumber(Song $song): string {
		$own = trim((string)($song->catalogNumber ?? ''));
		if ($own !== '') {
			return $own;
		}
		foreach ($song->works as $work) {
			$workCat = trim((string)($work->catalogNumber ?? ''));
			if ($workCat !== '') {
				return $workCat;
			}
		}
		return '';
	}

	public static function hasClassicalIndicators(Song $song): bool {
		if (self::effectiveOpus($song) !== '' || self::effectiveCatalogNumber($song) !== '') {
			return true;
		}

		$genreNames = self::extractNonEmptyEntityNames($song->genres);
		foreach ($genreNames as $genre) {
			if (preg_match('/classical|baroque|romantic|renaissance|choral|orchestr|sacred|church|cantata|sonata|symphon|opera/i', $genre) === 1) {
				return true;
			}
		}

		$sourceTypeNames = self::extractNonEmptyEntityNames($song->versionLabels);
		foreach ($sourceTypeNames as $source) {
			if (preg_match('/classical|urtext|henle|b[aä]renreiter|breitkopf|peters/i', $source) === 1) {
				return true;
			}
		}

		$artistNames = self::extractNonEmptyEntityNames($song->artists);
		foreach ($artistNames as $artist) {
			if (preg_match('/orchestra|philharmonic|philharmonie|orchester|symphony|sinfonie|choir|chor|ensemble|quartet|quartett|quintet|quintett|trio|conductor|dirigent/i', $artist) === 1) {
				return true;
			}
		}

		return false;
	}

	private static function joinEntityNames(array $names): string {
		sort($names, SORT_STRING);
		return implode(', ', array_map(
			static fn (string $name): string => self::normalizeGeneratedPathSegment($name),
			$names,
		));
	}

	/**
	 * @return list<string>
	 */
	private static function buildPathsForEntity(
		string $entityName,
		string $book,
		string $collection,
		string $songTitlePart,
		string $filePrefix,
		string $ext,
	): array {
		if ($entityName === '') {
			return [];
		}

		if ($book !== '') {
			$folder = $entityName . DIRECTORY_SEPARATOR . "{$entityName} - {$book}";
			$fileName = "{$entityName} - {$book} - {$songTitlePart}";
			return [self::normalizeGeneratedPath($folder . DIRECTORY_SEPARATOR . $filePrefix . $fileName . $ext)];
		}

		if ($collection !== '') {
			$folder = $entityName . DIRECTORY_SEPARATOR . "{$entityName} - {$collection}";
			$fileName = "{$entityName} - {$collection} - {$songTitlePart}";
			return [self::normalizeGeneratedPath($folder . DIRECTORY_SEPARATOR . $filePrefix . $fileName . $ext)];
		}

		$folder = $entityName;
		$fileName = "{$entityName} - {$songTitlePart}";
		return [
			self::normalizeGeneratedPath($folder . DIRECTORY_SEPARATOR . $filePrefix . $fileName . $ext),
			self::normalizeGeneratedPath($filePrefix . $fileName . $ext),
		];
	}

	/**
	 * @return list<string>
	 */
	private static function buildPathsForCollectionBook(
		string $collBook,
		string $secondaryEntity,
		string $songTitlePart,
		string $filePrefix,
		string $ext,
	): array {
		if ($collBook === '') {
			return [];
		}

		if ($secondaryEntity !== '') {
			$folder = $collBook . DIRECTORY_SEPARATOR . "{$collBook} - {$secondaryEntity}";
			$fileName = "{$collBook} - {$secondaryEntity} - {$songTitlePart}";
			return [
				self::normalizeGeneratedPath($folder . DIRECTORY_SEPARATOR . $filePrefix . $fileName . $ext),
				self::normalizeGeneratedPath($collBook . DIRECTORY_SEPARATOR . $filePrefix . "{$collBook} - {$songTitlePart}" . $ext),
			];
		}

		$folder = $collBook;
		$fileName = "{$collBook} - {$songTitlePart}";
		return [
			self::normalizeGeneratedPath($folder . DIRECTORY_SEPARATOR . $filePrefix . $fileName . $ext),
			self::normalizeGeneratedPath($filePrefix . $fileName . $ext),
		];
	}

	public static function titleContainsComponent(string $title, string $component): bool {
		$cleanTitle = mb_strtolower(trim($title));
		$cleanComp = mb_strtolower(trim($component));
		if ($cleanComp === '' || $cleanTitle === '') {
			return false;
		}

		if (str_contains($cleanTitle, $cleanComp)) {
			return true;
		}

		$unaccentedTitle = str_replace(['♯', '♭', '.'], ['#', 'b', ''], $cleanTitle);
		$unaccentedComp = str_replace(['♯', '♭', '.'], ['#', 'b', ''], $cleanComp);

		return str_contains($unaccentedTitle, $unaccentedComp);
	}

	/**
	 * Parse a musical key string into base note, accidental, and mode.
	 *
	 * @return array{note: string, accidental: string, mode: string}|null
	 */
	public static function parseKeyComponents(string $key): ?array {
		$clean = trim($key);
		if ($clean === '') {
			return null;
		}

		$norm = str_replace(['♯', '♭'], ['#', 'b'], $clean);

		if (preg_match('/^([A-Ga-gHh])(?:(#|b|sharp|flat)|(is|es|s))?(?:[-_\s]?(major|minor|dur|moll|maj|min|m))?$/i', $norm, $m) === 1) {
			$note = strtoupper($m[1]);
			$accRaw = strtolower($m[2] ?? $m[3] ?? '');
			$modeRaw = strtolower($m[4] ?? '');

			$acc = match ($accRaw) {
				'#', 'sharp', 'is' => '#',
				'b', 'flat', 'es', 's' => 'b',
				default => '',
			};

			$isMinor = in_array($modeRaw, ['m', 'min', 'minor', 'moll'], true);
			$mode = $isMinor ? 'minor' : 'major';

			return [
				'note' => $note,
				'accidental' => $acc,
				'mode' => $mode,
			];
		}

		return null;
	}

	/**
	 * Determine if a song title or path already contains the specified musical key.
	 */
	public static function titleContainsKey(string $title, string $key): bool {
		$title = trim($title);
		$key = trim($key);
		if ($title === '' || $key === '') {
			return false;
		}

		$parsed = self::parseKeyComponents($key);
		if ($parsed === null) {
			return (bool)preg_match('/\b' . preg_quote($key, '/') . '\b/iu', $title);
		}

		$note = $parsed['note'];
		$acc = $parsed['accidental'];
		$mode = $parsed['mode'];

		if ($acc === '#') {
			$notePattern = $note . '(?:[#♯]|[-_\s]*(?:sharp|is))';
		} elseif ($acc === 'b') {
			$notePattern = $note . '(?:[b♭]|[-_\s]*(?:flat|es|s))';
		} else {
			$notePattern = $note;
		}

		// What can legitimately follow a key in a title:
		// - end of title
		// - punctuation / brackets
		// - standard movement/opus/catalog numbers or digits
		$validFollowers = '(?:\s*(?:op|no|nr|kv|bwv|hob|woo|twv|hwv|rv|\d)|[,;:\(\)\[\]\/\-._]|\s*$)';

		// 1. "in <Key>" context:
		if ($mode === 'minor') {
			$inMinorPattern = '/\bin\s+' . $notePattern . '(?:m\b|[-_\s]*(?:minor|moll|min)\b)/iu';
			if (preg_match($inMinorPattern, $title) === 1) {
				return true;
			}
		} else {
			$inMajorPattern = '/\bin\s+' . $notePattern . '(?:[-_\s]*(?:major|dur|maj)\b|' . $validFollowers . ')/iu';
			if (preg_match($inMajorPattern, $title) === 1) {
				return true;
			}
		}

		// 2. Parenthesized or bracketed: e.g. "(D)", "[D]", "(D major)", "(Dm)", "(C# minor)"
		if ($mode === 'minor') {
			$parenPattern = '/[\(\[]\s*' . $notePattern . '(?:\s*(?:minor|moll|min|m))\s*[\)\]]/iu';
		} else {
			$parenPattern = '/[\(\[]\s*' . $notePattern . '(?:\s*(?:major|dur|maj))?\s*[\)\]]/iu';
		}
		if (preg_match($parenPattern, $title) === 1) {
			return true;
		}

		// 3. Explicit mode words (even without "in"): e.g. "D Major", "D-Dur", "D Minor", "D-Moll"
		if ($mode === 'minor') {
			$explicitMinor = '/(?:^|[\s,;:\(\)\[\]\/\-_])' . $notePattern . '[-_\s]*(?:minor|moll|min)\b/iu';
			if (preg_match($explicitMinor, $title) === 1) {
				return true;
			}
			// Delimited short minor: e.g. ", Dm", "- Dm", "/ Dm"
			$delimitedMinor = '/(?:[,;:\/\-_]\s*)' . $notePattern . 'm\b/iu';
			if (preg_match($delimitedMinor, $title) === 1) {
				return true;
			}
		} else {
			$explicitMajor = '/(?:^|[\s,;:\(\)\[\]\/\-_])' . $notePattern . '[-_\s]+(?:major|dur)\b/iu';
			if (preg_match($explicitMajor, $title) === 1) {
				return true;
			}
		}

		return false;
	}

	/**
	 * Identify books (lowercase normalized titles) that contain songs from at least
	 * two distinct composers across the provided song list.
	 *
	 * @param array<Song> $songs
	 * @return array<string, true>
	 */
	public static function findMultiComposerBooks(array $songs): array {
		/** @var array<string, array<string, true>> $bookComposers */
		$bookComposers = [];

		foreach ($songs as $song) {
			$bookTitles = self::extractNonEmptyEntityNames($song->books, 'title');
			if ($bookTitles === []) {
				continue;
			}
			$composerNames = self::extractNonEmptyEntityNames($song->composers);
			if ($composerNames === []) {
				continue;
			}

			foreach ($bookTitles as $bookTitle) {
				$bookKey = mb_strtolower(trim($bookTitle));
				if ($bookKey === '') {
					continue;
				}
				foreach ($composerNames as $composerName) {
					$composerKey = mb_strtolower(trim($composerName));
					if ($composerKey !== '') {
						$bookComposers[$bookKey][$composerKey] = true;
					}
				}
			}
		}

		$multi = [];
		foreach ($bookComposers as $bookKey => $composers) {
			if (count($composers) >= 2) {
				$multi[$bookKey] = true;
			}
		}

		return $multi;
	}

	/**
	 * Returns true when the song's primary book is in the multi-composer books set.
	 *
	 * @param array<string, true> $multiComposerBooks
	 */
	public static function isMultiComposerBook(Song $song, array $multiComposerBooks): bool {
		if ($multiComposerBooks === []) {
			return false;
		}
		$bookTitles = self::sortStringsByLengthDescending(self::extractNonEmptyEntityNames($song->books, 'title'));
		if ($bookTitles === []) {
			return false;
		}
		$primaryBookKey = mb_strtolower(trim($bookTitles[0]));
		return isset($multiComposerBooks[$primaryBookKey]);
	}

	/**
	 * Resolve the primary book title (longest title, matching existing ordering)
	 * together with THAT specific book's song number so folder and number always match.
	 *
	 * @return array{book: string, songNumber: ?string}
	 */
	public static function resolvePrimaryBookAndNumber(Song $song): array {
		$bookTitles = self::sortStringsByLengthDescending(self::extractNonEmptyEntityNames($song->books, 'title'));
		if ($bookTitles === []) {
			return ['book' => '', 'songNumber' => null];
		}

		$primaryRawTitle = $bookTitles[0];
		$matchedNumber = null;
		foreach ($song->books as $bookObj) {
			if ($bookObj->title === $primaryRawTitle) {
				$num = trim((string)($bookObj->songNumber ?? ''));
				if ($num !== '') {
					$matchedNumber = $num;
				}
				break;
			}
		}

		if ($matchedNumber === null) {
			$hasAnyPerBookNumber = false;
			foreach ($song->books as $bookObj) {
				if (trim((string)($bookObj->songNumber ?? '')) !== '') {
					$hasAnyPerBookNumber = true;
					break;
				}
			}
			// Only fall back to legacy scalar $song->songNumber when no per-book numbers are set
			if (!$hasAnyPerBookNumber) {
				$legacy = trim((string)($song->songNumber ?? ''));
				if ($legacy !== '') {
					$matchedNumber = $legacy;
				}
			}
		}

		return [
			'book' => self::normalizeGeneratedPathSegment($primaryRawTitle),
			'songNumber' => $matchedNumber,
		];
	}

	public static function buildSongTitlePart(
		Song $song,
		bool $prefixSongNumber = false,
		?string $overrideSongNumber = null,
		bool $useOverrideSongNumber = false,
	): string {
		$songTitle = self::normalizeGeneratedPathSegment($song->title);

		// 1. Key: e.g. "in G", "in C♯m"
		$keyNames = self::extractNonEmptyEntityNames($song->keys);
		sort($keyNames, SORT_STRING);
		$normalizedKeyNames = array_map(
			static fn (string $name): string => self::normalizeGeneratedPathSegment(self::normalizeKeyNameForGeneratedPath($name)),
			$keyNames,
		);
		$keyString = implode(', ', $normalizedKeyNames);

		$keyPart = '';
		if ($keyString !== '') {
			$alreadyHasKey = false;
			$allKeyVariants = array_unique([...$keyNames, ...$normalizedKeyNames]);
			foreach ($allKeyVariants as $k) {
				if (self::titleContainsKey($songTitle, $k)) {
					$alreadyHasKey = true;
					break;
				}
			}
			if (!$alreadyHasKey) {
				$keyPart = " in {$keyString}";
			}
		}

		$result = $songTitle . $keyPart;

		// 2. Catalog number & Opus: e.g. "KV 545", "Op. 27 No. 2" (falling back to linked Work metadata)
		$catOpusParts = [];
		$catalog = self::effectiveCatalogNumber($song);
		if ($catalog !== '' && !self::titleContainsComponent($result, $catalog)) {
			$catOpusParts[] = self::normalizeGeneratedPathSegment($catalog);
		}

		$opus = self::effectiveOpus($song);
		if ($opus !== '' && !self::titleContainsComponent($result, $opus)) {
			$catOpusParts[] = self::normalizeGeneratedPathSegment($opus);
		}

		if (!empty($catOpusParts)) {
			$result .= ', ' . implode(', ', $catOpusParts);
		}

		// 3. Song / Hymn Number:
		//    - When $prefixSongNumber is true (e.g. multi-composer book), prefix as "<No> - <Title>" so songs sort numerically.
		//    - Otherwise append as "(No. <No>)" for disambiguation.
		$songNumber = $useOverrideSongNumber
			? trim((string)($overrideSongNumber ?? ''))
			: trim((string)($song->songNumber ?? ''));
		if ($songNumber !== '' && !self::titleContainsComponent($result, $songNumber)) {
			$normNumber = self::normalizeGeneratedPathSegment($songNumber);
			if ($prefixSongNumber) {
				$result = "{$normNumber} - {$result}";
			} else {
				$formattedNumber = preg_match('/^no\.?\s*/i', $normNumber) === 1 ? $normNumber : "No. {$normNumber}";
				$result .= " ({$formattedNumber})";
			}
		}

		// 4. Year: e.g. "1969" -> "(1969)"
		$yearValues = [];
		foreach ($song->years as $yearObj) {
			$yVal = trim((string)($yearObj->name ?? $yearObj->year ?? ''));
			if ($yVal !== '' && $yVal !== '0') {
				$yearValues[] = $yVal;
			}
		}
		if (!empty($yearValues)) {
			$yearStr = implode(', ', array_unique($yearValues));
			if (!self::titleContainsComponent($result, $yearStr)) {
				$result .= ' (' . self::normalizeGeneratedPathSegment($yearStr) . ')';
			}
		}

		return $result;
	}

	/**
	 * @return list<string> all valid target paths for a song given its composers, artists, books, and collections
	 */
	public static function createTargetPaths(
		Song $song,
		string $ext,
		?int $fileIndex = null,
		int $fileCount = 1,
		string $preset = self::PRESET_AUTO,
		bool $isMultiComposerBook = false,
	): array {
		$paths = self::computeRawTargetPaths($song, $ext, $fileIndex, $fileCount, $preset, $isMultiComposerBook);
		return array_values(array_map(
			static fn (string $path): string => self::SONGS_DIR . '/' . ltrim($path, '/'),
			$paths,
		));
	}

	/**
	 * Determine the A–Z (or 0-9 / #) bucket folder for a song title.
	 */
	public static function alphabeticalBucketForTitle(string $title): string {
		$trimmed = trim($title);
		if ($trimmed === '') {
			return '#';
		}

		// Strip leading punctuation/quotes
		$trimmed = ltrim($trimmed, "\"'«»„“‚‘¡¿([{-–— ");
		if ($trimmed === '') {
			return '#';
		}

		$firstChar = mb_substr($trimmed, 0, 1, 'UTF-8');
		if (class_exists(\Normalizer::class)) {
			$decomposed = \Normalizer::normalize($firstChar, \Normalizer::FORM_D);
			if (is_string($decomposed) && $decomposed !== '') {
				$firstChar = mb_substr($decomposed, 0, 1, 'UTF-8');
			}
		}

		$upper = strtoupper($firstChar);
		if (preg_match('/^[A-Z]$/', $upper) === 1) {
			return $upper;
		}
		if (preg_match('/^[0-9]$/', $upper) === 1) {
			return '0-9';
		}

		// Fallback ASCII transliteration for characters like Ł, Ø, Æ
		$translit = @iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', $firstChar);
		if (is_string($translit) && preg_match('/([A-Za-z])/', $translit, $m) === 1) {
			return strtoupper($m[1]);
		}

		return '#';
	}

	/**
	 * @return list<string>
	 */
	private static function computeRawTargetPaths(
		Song $song,
		string $ext,
		?int $fileIndex = null,
		int $fileCount = 1,
		string $preset = self::PRESET_AUTO,
		bool $isMultiComposerBook = false,
	): array {
		$filePrefix = self::fileIndexPrefix($fileIndex, $fileCount);
		$ext = $ext === '' ? '' : self::normalizeGeneratedPathSegment($ext);

		$composerNames = self::extractNonEmptyEntityNames($song->composers);
		$artistNames = self::extractNonEmptyEntityNames($song->artists);
		$composerStr = self::joinEntityNames($composerNames);
		$artistStr = self::joinEntityNames($artistNames);

		$primaryBookInfo = self::resolvePrimaryBookAndNumber($song);
		$workNames = self::sortStringsByLengthDescending(self::extractNonEmptyEntityNames($song->works));

		$book = $primaryBookInfo['book'];
		$primaryBookNumber = $primaryBookInfo['songNumber'];
		$hasBooks = $book !== '';
		$collection = $workNames === [] ? '' : self::normalizeGeneratedPathSegment($workNames[0]);
		$collBook = $book !== '' ? $book : $collection;

		$songTitlePart = self::buildSongTitlePart($song, false, $primaryBookNumber, $hasBooks);

		if (self::isDisabledPreset($preset)) {
			throw new NoNamingRuleException('Naming rule is disabled for this library');
		}

		if ($preset === self::PRESET_ALPHABETICAL) {
			$bucket = self::alphabeticalBucketForTitle($song->title);
			// Omit per-book song numbers so paths stay stable across multiple books
			$alphaTitlePart = self::buildSongTitlePart($song, false, null, true);
			return [self::normalizeGeneratedPath($bucket . DIRECTORY_SEPARATOR . $filePrefix . $alphaTitlePart . $ext)];
		}

		if ($preset === self::PRESET_COLLECTION) {
			if ($collBook !== '') {
				$sec = $composerStr !== '' ? $composerStr : $artistStr;
				return self::buildPathsForCollectionBook($collBook, $sec, $songTitlePart, $filePrefix, $ext);
			}
			// Fallback to composer or artist if no book/collection
			$primary = $composerStr !== '' ? $composerStr : $artistStr;
			if ($primary !== '') {
				return self::buildPathsForEntity($primary, $book, $collection, $songTitlePart, $filePrefix, $ext);
			}
			throw new NoNamingRuleException('No composer, artist, or collection');
		}

		if ($preset === self::PRESET_ARTIST) {
			if ($artistStr !== '') {
				return self::buildPathsForEntity($artistStr, $book, $collection, $songTitlePart, $filePrefix, $ext);
			}
			if ($composerStr !== '') {
				return self::buildPathsForEntity($composerStr, $book, $collection, $songTitlePart, $filePrefix, $ext);
			}
			if ($collBook !== '') {
				return self::buildPathsForCollectionBook($collBook, '', $songTitlePart, $filePrefix, $ext);
			}
			throw new NoNamingRuleException('No composer, artist, or collection');
		}

		if ($preset === self::PRESET_COMPOSER) {
			if ($composerStr !== '') {
				return self::buildPathsForEntity($composerStr, $book, $collection, $songTitlePart, $filePrefix, $ext);
			}
			if ($artistStr !== '') {
				return self::buildPathsForEntity($artistStr, $book, $collection, $songTitlePart, $filePrefix, $ext);
			}
			if ($collBook !== '') {
				return self::buildPathsForCollectionBook($collBook, '', $songTitlePart, $filePrefix, $ext);
			}
			throw new NoNamingRuleException('No composer, artist, or collection');
		}

		// Default: PRESET_AUTO
		// 0. Multi-composer book (anthology / hymnal / fake book): place all songs directly under <Book>/<Song.no - Title>
		if ($isMultiComposerBook && $book !== '') {
			$bookSongTitlePart = self::buildSongTitlePart($song, true, $primaryBookNumber, true);
			return [self::normalizeGeneratedPath($book . DIRECTORY_SEPARATOR . $filePrefix . $bookSongTitlePart . $ext)];
		}

		// 1. Both composer and artist are present: smart guess
		if ($composerStr !== '' && $artistStr !== '') {
			$preferComposer = self::hasClassicalIndicators($song);
			$primary = $preferComposer ? $composerStr : $artistStr;
			$secondary = $preferComposer ? $artistStr : $composerStr;

			$primaryPaths = self::buildPathsForEntity($primary, $book, $collection, $songTitlePart, $filePrefix, $ext);
			$secondaryPaths = self::buildPathsForEntity($secondary, $book, $collection, $songTitlePart, $filePrefix, $ext);

			return array_values(array_unique(array_merge($primaryPaths, $secondaryPaths)));
		}

		// 2. Only composer is present
		if ($composerStr !== '') {
			return self::buildPathsForEntity($composerStr, $book, $collection, $songTitlePart, $filePrefix, $ext);
		}

		// 3. Only artist is present
		if ($artistStr !== '') {
			return self::buildPathsForEntity($artistStr, $book, $collection, $songTitlePart, $filePrefix, $ext);
		}

		// 4. Neither composer nor artist, but book or collection is present
		if ($collBook !== '') {
			return self::buildPathsForCollectionBook($collBook, '', $songTitlePart, $filePrefix, $ext);
		}

		throw new NoNamingRuleException('No composer, artist, or collection');
	}

	public static function createTargetPath(
		Song $song,
		string $ext,
		?int $fileIndex = null,
		int $fileCount = 1,
		string $preset = self::PRESET_AUTO,
		bool $isMultiComposerBook = false,
	): string {
		$paths = self::createTargetPaths($song, $ext, $fileIndex, $fileCount, $preset, $isMultiComposerBook);

		return $paths[0];
	}

	/**
	 * Compute all valid relative Song Folder paths (1-folder-per-song model).
	 *
	 * - When $autoPaths is false or the preset is disabled, the Song Folder lives
	 *   directly at the library root: `<Distinct Song Folder>`.
	 * - When $autoPaths is true, the Song Folder lives under `Songs/<Hierarchy>/<Distinct Song Folder>`
	 *   (or `Songs/<Distinct Song Folder>` when the song has no composer/artist/book/collection).
	 *
	 * @return list<string>
	 */
	public static function createSongFolderPaths(
		Song $song,
		bool $autoPaths = true,
		string $preset = self::PRESET_AUTO,
		bool $isMultiComposerBook = false,
	): array {
		$distinctFolder = self::normalizeGeneratedPathSegment(self::buildSongTitlePart($song));

		if (!$autoPaths || self::isDisabledPreset($preset)) {
			return [$distinctFolder];
		}

		try {
			$rawPaths = self::computeRawTargetPaths($song, '', null, 1, $preset, $isMultiComposerBook);
			return array_values(array_map(
				static fn (string $path): string => self::SONGS_DIR . '/' . ltrim($path, '/'),
				$rawPaths,
			));
		} catch (NoNamingRuleException) {
			return [self::SONGS_DIR . '/' . $distinctFolder];
		}
	}

	public static function createSongFolderPath(
		Song $song,
		bool $autoPaths = true,
		string $preset = self::PRESET_AUTO,
		bool $isMultiComposerBook = false,
	): string {
		$paths = self::createSongFolderPaths($song, $autoPaths, $preset, $isMultiComposerBook);
		return $paths[0];
	}
}

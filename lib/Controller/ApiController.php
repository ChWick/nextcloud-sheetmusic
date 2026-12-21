<?php

declare(strict_types=1);

namespace OCA\SheetMusic\Controller;

use OCA\SheetMusic\Db\InternalSetlistFileMapper;
use OCA\SheetMusic\Db\InternalSongFileMapper;
use OCA\SheetMusic\Db\InternalSongMapper;
use OCA\SheetMusic\Service\EntityService;
use OCA\SheetMusic\Service\LibraryIntegrityService;
use OCA\SheetMusic\Service\LibraryService;
use OCA\SheetMusic\Service\LibraryShareService;
use OCA\SheetMusic\Service\LibraryToolService;
use OCA\SheetMusic\Service\SetlistService;
use OCA\SheetMusic\Service\SongAnnotationService;
use OCA\SheetMusic\Service\SongFileService;
use OCA\SheetMusic\Service\SongHistoryService;
use OCA\SheetMusic\Service\SongService;
use OCA\SheetMusic\Service\SublibraryService;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\ApiRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\AppFramework\Http\Attribute\OpenAPI;
use OCP\AppFramework\Http\Attribute\PublicPage;
use OCP\AppFramework\Http\DataResponse;
use OCP\AppFramework\OCSController;
use OCP\IConfig;
use OCP\IRequest;
use OCP\IUserSession;
use OCP\Share\IShare;

/**
 * Main API controller facade delegating to specialized domain controllers and services.
 *
 * @psalm-suppress UnusedClass
 */
class ApiController extends OCSController {
	private LibraryController $libraryController;
	private SongController $songController;
	private SongFileController $songFileController;
	private EntityController $entityController;
	private SetlistController $setlistController;
	private SongAnnotationController $songAnnotationController;

	public function __construct(
		string $appName,
		IRequest $request,
		LibraryService $libraryService,
		SongService $songService,
		SongFileService $songFileService,
		EntityService $entityService,
		LibraryIntegrityService $libraryIntegrityService,
		IUserSession $userSession,
		?SongHistoryService $songHistoryService = null,
		?SetlistService $setlistService = null,
		?SongAnnotationService $songAnnotationService = null,
		?LibraryShareService $libraryShareService = null,
		?LibraryToolService $libraryToolService = null,
		?SublibraryService $sublibraryService = null,
		?IConfig $config = null,
		?InternalSongMapper $songMapper = null,
		?InternalSongFileMapper $songFileMapper = null,
		?InternalSetlistFileMapper $setlistFileMapper = null,
	) {
		parent::__construct($appName, $request);

		$resolveOptional = static function (string $class): mixed {
			if (\OC::$server !== null && \OC::$server->has($class)) {
				try {
					return \OC::$server->get($class);
				} catch (\Throwable) {
					return null;
				}
			}
			return null;
		};

		$shareService = $libraryShareService ?? $resolveOptional(LibraryShareService::class);
		$resolvedSetlistService = $setlistService ?? $resolveOptional(SetlistService::class) ?? \OC::$server->get(SetlistService::class);
		$resolvedToolService = $libraryToolService ?? $resolveOptional(LibraryToolService::class);
		$resolvedSublibraryService = $sublibraryService ?? $resolveOptional(SublibraryService::class);
		$resolvedConfig = $config ?? $resolveOptional(IConfig::class);
		$resolvedSongMapper = $songMapper ?? $resolveOptional(InternalSongMapper::class);
		$resolvedSongFileMapper = $songFileMapper ?? $resolveOptional(InternalSongFileMapper::class);
		$resolvedSetlistFileMapper = $setlistFileMapper ?? $resolveOptional(InternalSetlistFileMapper::class);

		$this->libraryController = new LibraryController(
			$appName,
			$request,
			$libraryService,
			$userSession,
			$libraryIntegrityService,
			$resolvedToolService,
			$resolvedSublibraryService,
			$shareService,
		);
		$this->songController = new SongController($appName, $request, $songService, $userSession, $songHistoryService, $shareService);
		$this->songFileController = new SongFileController($appName, $request, $songFileService, $userSession);
		$this->entityController = new EntityController($appName, $request, $entityService, $userSession);
		$this->setlistController = new SetlistController(
			$appName,
			$request,
			$resolvedSetlistService,
			$userSession,
			$shareService,
		);
		$this->songAnnotationController = new SongAnnotationController(
			$appName,
			$request,
			$songAnnotationService ?? \OC::$server->get(SongAnnotationService::class),
			$userSession,
			$resolvedSetlistService,
			$shareService,
			$resolvedConfig,
			$libraryService,
			$resolvedSongMapper,
			$resolvedSongFileMapper,
			$resolvedSetlistFileMapper,
		);
	}

	/**
	 * An example API endpoint
	 *
	 * @return DataResponse<Http::STATUS_OK, array{message: string}, array{}>
	 *
	 * 200: Data returned
	 */
	#[NoAdminRequired]
	#[ApiRoute(verb: 'GET', url: '/api')]
	public function index(): DataResponse {
		return new DataResponse(['message' => 'Hello world!']);
	}

	#[PublicPage]
	#[NoCSRFRequired]
	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'GET', url: '/api/libraries')]
	public function getLibraries(): DataResponse {
		return $this->libraryController->getLibraries();
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/libraries')]
	public function addLibrary(
		string $path,
		bool $importExistingDb = true,
		?string $progressId = null,
		bool $importPdfMetadata = true,
	): DataResponse {
		return $this->libraryController->addLibrary($path, $importExistingDb, $progressId, $importPdfMetadata);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'GET', url: '/api/libraries/progress/{progressId}')]
	public function getProgress(string $progressId): DataResponse {
		return $this->libraryController->getProgress($progressId);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'DELETE', url: '/api/libraries/{id}')]
	public function deleteLibrary(int $id): DataResponse {
		return $this->libraryController->deleteLibrary($id);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'GET', url: '/api/libraries/{id}/shares')]
	public function getShares(int $id): DataResponse {
		return $this->libraryController->getShares($id);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/libraries/{id}/shares')]
	public function createShare(
		int $id,
		string $shareWith = '',
		int|string $shareType = IShare::TYPE_USER,
		string $permission = 'read',
		?string $password = null,
	): DataResponse {
		return $this->libraryController->createShare($id, $shareWith, $shareType, $permission, $password);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'PUT', url: '/api/libraries/{id}/shares/{shareId}')]
	public function updateShare(int $id, string $shareId, string $permission = 'read'): DataResponse {
		return $this->libraryController->updateShare($id, $shareId, $permission);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'DELETE', url: '/api/libraries/{id}/shares/{shareId}')]
	public function deleteShare(int $id, string $shareId): DataResponse {
		return $this->libraryController->deleteShare($id, $shareId);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'GET', url: '/api/libraries/{id}/sublibraries/{subId}/shares')]
	public function getSublibraryShares(int $id, int $subId): DataResponse {
		return $this->libraryController->getSublibraryShares($id, $subId);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/libraries/{id}/sublibraries/{subId}/shares')]
	public function createSublibraryShare(
		int $id,
		int $subId,
		string $shareWith = '',
		int|string $shareType = IShare::TYPE_USER,
		string $permission = 'read',
		?string $password = null,
	): DataResponse {
		return $this->libraryController->createSublibraryShare($id, $subId, $shareWith, $shareType, $permission, $password);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'PUT', url: '/api/libraries/{id}/sublibraries/{subId}/shares/{shareId}')]
	public function updateSublibraryShare(int $id, int $subId, string $shareId, string $permission = 'read'): DataResponse {
		return $this->libraryController->updateSublibraryShare($id, $subId, $shareId, $permission);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'DELETE', url: '/api/libraries/{id}/sublibraries/{subId}/shares/{shareId}')]
	public function deleteSublibraryShare(int $id, int $subId, string $shareId): DataResponse {
		return $this->libraryController->deleteSublibraryShare($id, $subId, $shareId);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'GET', url: '/api/libraries/{id}/integrity')]
	public function getIntegrity(int $id, bool|string $autoMatchOrphans = true, ?string $progressId = null): DataResponse {
		return $this->libraryController->getIntegrity($id, $autoMatchOrphans, $progressId);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/libraries/{id}/integrity/fix')]
	public function fixIntegrityIssue(
		int $id,
		string $issueType,
		?int $songId = null,
		?int $fileId = null,
		?string $entityType = null,
		?int $entityId = null,
		?string $path = null,
	): DataResponse {
		return $this->libraryController->fixIntegrityIssue($id, $issueType, $songId, $fileId, $entityType, $entityId, $path);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/libraries/{id}/integrity/fix-all')]
	public function fixAllIntegrityIssues(int $id, ?string $issueType = null, ?string $progressId = null): DataResponse {
		return $this->libraryController->fixAllIntegrityIssues($id, $issueType, $progressId);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'GET', url: '/api/libraries/{id}/tools/page-order-audit')]
	public function auditPageOrders(int $id): DataResponse {
		return $this->libraryController->auditPageOrders($id);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/libraries/{id}/tools/reset-page-orders')]
	public function resetPageOrders(
		int $id,
		?array $fileIds = null,
		string $mode = 'stuck',
		?string $progressId = null,
	): DataResponse {
		return $this->libraryController->resetPageOrders($id, $fileIds, $mode, $progressId);
	}

	#[PublicPage]
	#[NoCSRFRequired]
	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'GET', url: '/api/songs')]
	public function getSongs(?string $id = null): DataResponse {
		return $this->songController->getSongs($id);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/songs')]
	public function createSong(
		?int $libraryId = null,
		?string $title = null,
		array $composerIds = [],
		array $bookIds = [],
		array $collectionIds = [],
		array $artistIds = [],
		array $genreIds = [],
		array $keyIds = [],
		array $customGroupIds = [],
		array $yearIds = [],
		array $signatureIds = [],
		array $sourceTypeIds = [],
	): DataResponse {
		return $this->songController->createSong($libraryId, $title, $composerIds, $bookIds, $collectionIds, $artistIds, $genreIds, $keyIds, $customGroupIds, $yearIds, $signatureIds, $sourceTypeIds);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/songs/merge')]
	public function mergeSong(
		?int $libraryId = null,
		?int $keepId = null,
		?int $droppedId = null,
		array $merged = [],
	): DataResponse {
		return $this->songController->mergeSong($libraryId, $keepId, $droppedId, $merged);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/songs/resolve-both')]
	public function resolveBothSongs(
		?int $libraryId = null,
		?array $songA = null,
		?array $songB = null,
	): DataResponse {
		return $this->songController->resolveBothSongs($libraryId, $songA, $songB);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/songs/{id}', requirements: ['id' => '\d+'])]
	public function updateSong(
		int $id,
		?int $libraryId = null,
		?string $title = null,
		array $composerIds = [],
		array $bookIds = [],
		array $collectionIds = [],
		array $artistIds = [],
		array $genreIds = [],
		array $keyIds = [],
		array $customGroupIds = [],
		array $yearIds = [],
		array $signatureIds = [],
		array $sourceTypeIds = [],
	): DataResponse {
		return $this->songController->updateSong($id, $libraryId, $title, $composerIds, $bookIds, $collectionIds, $artistIds, $genreIds, $keyIds, $customGroupIds, $yearIds, $signatureIds, $sourceTypeIds);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/songs-batch-update')]
	public function batchUpdateSongs(
		?int $libraryId = null,
		array $songIds = [],
		?array $composers = null,
		?array $books = null,
		?array $collections = null,
		?array $artists = null,
		?array $genres = null,
		?array $keys = null,
		?array $customGroups = null,
		?array $years = null,
		?array $signatures = null,
		?array $sourceTypes = null,
		?array $instruments = null,
		?array $arrangers = null,
		?array $scalars = null,
		?string $progressId = null,
	): DataResponse {
		return $this->songController->batchUpdateSongs($libraryId, $songIds, $composers, $books, $collections, $artists, $genres, $keys, $customGroups, $years, $signatures, $sourceTypes, $instruments, $arrangers, $scalars, $progressId);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/songs-batch-cluster')]
	public function batchClusterSongs(
		?int $libraryId = null,
		array $songIds = [],
		?string $clusterId = null,
	): DataResponse {
		return $this->songController->batchClusterSongs($libraryId, $songIds, $clusterId);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/songs-batch-delete')]
	public function batchDeleteSongs(
		?int $libraryId = null,
		array $songIds = [],
		bool $deleteFiles = true,
	): DataResponse {
		return $this->songController->batchDeleteSongs($libraryId, $songIds, $deleteFiles);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'DELETE', url: '/api/songs/{id}', requirements: ['id' => '\d+'])]
	public function deleteSong(int $id, ?int $libraryId = null, bool $deleteFiles = true): DataResponse {
		return $this->songController->deleteSong($id, $libraryId, $deleteFiles);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/songs/{id}/delete')]
	public function deleteSongPost(int $id, ?int $libraryId = null, bool $deleteFiles = true): DataResponse {
		return $this->songController->deleteSong($id, $libraryId, $deleteFiles);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/import-metadata')]
	public function importSongMetadata(): DataResponse {
		return $this->songFileController->importSongMetadata();
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/libraries/{libraryId}/songs/{id}/file/upload')]
	public function uploadSongFile(int $id, int $libraryId): DataResponse {
		return $this->songFileController->uploadSongFile($id, $libraryId);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/libraries/{libraryId}/songs/{id}/file/{fileId}/update')]
	public function updateSongFile(int $id, int $fileId, int $libraryId): DataResponse {
		return $this->songFileController->updateSongFile($id, $fileId, $libraryId);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/libraries/{libraryId}/songs/{id}/file/merge')]
	public function mergeSongFiles(int $id, int $libraryId): DataResponse {
		return $this->songFileController->mergeSongFiles($id, $libraryId);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'GET', url: '/api/libraries/{libraryId}/songs/{id}/file/{fileId}/versions')]
	public function getSongFileVersions(int $id, int $fileId, int $libraryId): DataResponse {
		return $this->songFileController->getSongFileVersions($id, $fileId, $libraryId);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/libraries/{libraryId}/songs/{id}/file/{fileId}/versions/{revision}/revert')]
	public function revertSongFileVersion(int $id, int $fileId, int $libraryId, string $revision): DataResponse {
		return $this->songFileController->revertSongFileVersion($id, $fileId, $libraryId, $revision);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/songs/{id}/file/attach')]
	public function attachNextcloudFile(
		int $id,
		?int $libraryId = null,
		?string $sourcePath = null,
		string $action = 'copy',
	): DataResponse {
		return $this->songFileController->attachNextcloudFile($id, $libraryId, $sourcePath, $action);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/songs/{id}/file/{fileId}/delete')]
	public function deleteSongFile(int $id, int $fileId, ?int $libraryId = null): DataResponse {
		return $this->songFileController->deleteSongFile($id, $fileId, $libraryId);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'GET', url: '/api/songs/{id}/history')]
	public function getSongHistory(int $id): DataResponse {
		return $this->songController->getSongHistory($id);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/songs/{id}/revert/{historyId}')]
	public function revertSongHistory(int $id, int $historyId): DataResponse {
		return $this->songController->revertSongHistory($id, $historyId);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'GET', url: '/api/libraries/{libraryId}/deleted-songs')]
	public function getDeletedSongs(int $libraryId): DataResponse {
		return $this->songController->getDeletedSongs($libraryId);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/songs/{id}/restore')]
	public function restoreDeletedSong(int $id): DataResponse {
		return $this->songController->restoreDeletedSong($id);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/songs/{id}/file/{fileId}/detach')]
	public function detachSongFile(int $id, int $fileId, ?int $libraryId = null): DataResponse {
		return $this->songFileController->detachSongFile($id, $fileId, $libraryId);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/songs/{id}/file/{fileId}/page-order')]
	public function updateSongFilePageOrder(int $id, int $fileId, ?int $libraryId = null, ?string $pageOrder = null): DataResponse {
		return $this->songFileController->updateSongFilePageOrder($id, $fileId, $libraryId, $pageOrder);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/songs/{id}/file/{fileId}/meta')]
	public function updateSongFileMeta(int $id, int $fileId, ?int $libraryId = null): DataResponse {
		return $this->songFileController->updateSongFileMeta($id, $fileId, $libraryId);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/songs/{id}/file/{fileId}/reassign')]
	public function reassignSongFile(int $id, int $fileId, ?int $libraryId = null): DataResponse {
		return $this->songFileController->reassignSongFile($id, $fileId, $libraryId);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/songs/{id}/bookmarks/{bookmarkId}/file-page')]
	public function setBookmarkFilePage(
		int $id,
		int $bookmarkId,
		?int $libraryId = null,
		?int $songFileId = null,
		mixed $pageNum = null,
		mixed $endPage = null,
	): DataResponse {
		return $this->songController->setBookmarkFilePage($id, $bookmarkId, $libraryId, $songFileId, $pageNum, $endPage);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/songs/{id}/audio-cues')]
	public function updateAudioPageTurnCues(
		int $id,
		?int $libraryId = null,
		mixed $audioPageTurnCues = null,
	): DataResponse {
		return $this->songController->updateAudioPageTurnCues($id, $libraryId, $audioPageTurnCues);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/composers')]
	public function createComposer(?int $libraryId = null, ?string $name = null): DataResponse {
		return $this->entityController->createComposer($libraryId, $name);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/books')]
	public function createBook(?int $libraryId = null, ?string $title = null): DataResponse {
		return $this->entityController->createBook($libraryId, $title);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/collections')]
	public function createCollection(?int $libraryId = null, ?string $name = null): DataResponse {
		return $this->entityController->createCollection($libraryId, $name);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/artists')]
	public function createArtist(?int $libraryId = null, ?string $name = null): DataResponse {
		return $this->entityController->createArtist($libraryId, $name);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/genres')]
	public function createGenre(?int $libraryId = null, ?string $name = null): DataResponse {
		return $this->entityController->createGenre($libraryId, $name);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/keys')]
	public function createKey(?int $libraryId = null, ?string $name = null): DataResponse {
		return $this->entityController->createKey($libraryId, $name);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/customgroups')]
	public function createCustomGroup(?int $libraryId = null, ?string $name = null): DataResponse {
		return $this->entityController->createCustomGroup($libraryId, $name);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/years')]
	public function createYear(?int $libraryId = null, ?string $name = null, ?string $year = null): DataResponse {
		return $this->entityController->createYear($libraryId, $name, $year);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/signatures')]
	public function createSignature(?int $libraryId = null, ?string $name = null): DataResponse {
		return $this->entityController->createSignature($libraryId, $name);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/sourcetypes')]
	public function createSourceType(?int $libraryId = null, ?string $name = null): DataResponse {
		return $this->entityController->createSourceType($libraryId, $name);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/instruments')]
	public function createInstrument(?int $libraryId = null, ?string $name = null): DataResponse {
		return $this->entityController->createInstrument($libraryId, $name);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/voices')]
	public function createVoice(?int $libraryId = null, ?string $name = null): DataResponse {
		return $this->entityController->createVoice($libraryId, $name);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/arrangers')]
	public function createArranger(?int $libraryId = null, ?string $name = null): DataResponse {
		return $this->entityController->createArranger($libraryId, $name);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'DELETE', url: '/api/composers/{id}')]
	public function deleteComposer(int $id, ?int $libraryId = null): DataResponse {
		return $this->entityController->deleteComposer($id, $libraryId);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'DELETE', url: '/api/books/{id}')]
	public function deleteBook(int $id, ?int $libraryId = null): DataResponse {
		return $this->entityController->deleteBook($id, $libraryId);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'DELETE', url: '/api/collections/{id}')]
	public function deleteCollection(int $id, ?int $libraryId = null): DataResponse {
		return $this->entityController->deleteCollection($id, $libraryId);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'DELETE', url: '/api/artists/{id}')]
	public function deleteArtist(int $id, ?int $libraryId = null): DataResponse {
		return $this->entityController->deleteArtist($id, $libraryId);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'DELETE', url: '/api/genres/{id}')]
	public function deleteGenre(int $id, ?int $libraryId = null): DataResponse {
		return $this->entityController->deleteGenre($id, $libraryId);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'DELETE', url: '/api/keys/{id}')]
	public function deleteKey(int $id, ?int $libraryId = null): DataResponse {
		return $this->entityController->deleteKey($id, $libraryId);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'DELETE', url: '/api/customgroups/{id}')]
	public function deleteCustomGroup(int $id, ?int $libraryId = null): DataResponse {
		return $this->entityController->deleteCustomGroup($id, $libraryId);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'DELETE', url: '/api/years/{id}')]
	public function deleteYear(int $id, ?int $libraryId = null): DataResponse {
		return $this->entityController->deleteYear($id, $libraryId);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'DELETE', url: '/api/signatures/{id}')]
	public function deleteSignature(int $id, ?int $libraryId = null): DataResponse {
		return $this->entityController->deleteSignature($id, $libraryId);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'DELETE', url: '/api/sourcetypes/{id}')]
	public function deleteSourceType(int $id, ?int $libraryId = null): DataResponse {
		return $this->entityController->deleteSourceType($id, $libraryId);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'DELETE', url: '/api/instruments/{id}')]
	public function deleteInstrument(int $id, ?int $libraryId = null): DataResponse {
		return $this->entityController->deleteInstrument($id, $libraryId);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'DELETE', url: '/api/voices/{id}')]
	public function deleteVoice(int $id, ?int $libraryId = null): DataResponse {
		return $this->entityController->deleteVoice($id, $libraryId);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'DELETE', url: '/api/arrangers/{id}')]
	public function deleteArranger(int $id, ?int $libraryId = null): DataResponse {
		return $this->entityController->deleteArranger($id, $libraryId);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/entities/{id}', requirements: ['id' => '\d+'])]
	public function updateEntity(
		int $id,
		?int $libraryId = null,
		?string $entityType = null,
		?string $name = null,
		?string $title = null,
	): DataResponse {
		return $this->entityController->updateEntity($id, $libraryId, $entityType, $name, $title);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/entities/merge')]
	public function mergeEntities(
		?int $libraryId = null,
		?string $entityType = null,
		?int $keepId = null,
		mixed $duplicateIds = null,
	): DataResponse {
		return $this->entityController->mergeEntities($libraryId, $entityType, $keepId, $duplicateIds);
	}

	#[PublicPage]
	#[NoCSRFRequired]
	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'GET', url: '/api/libraries/{libraryId}/setlists')]
	public function getSetlists(int $libraryId): DataResponse {
		return $this->setlistController->getSetlists($libraryId);
	}

	#[PublicPage]
	#[NoCSRFRequired]
	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'GET', url: '/api/libraries/{libraryId}/setlists/{id}')]
	public function getSetlist(int $libraryId, int $id): DataResponse {
		return $this->setlistController->getSetlist($libraryId, $id);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/setlists')]
	public function createSetlist(?int $libraryId = null, ?string $name = null): DataResponse {
		return $this->setlistController->createSetlist($libraryId, $name);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/setlists/{id}')]
	public function updateSetlist(int $id, ?int $libraryId = null, ?string $name = null, ?int $sortBy = null, ?int $ascending = null): DataResponse {
		return $this->setlistController->updateSetlist($id, $libraryId, $name, $sortBy, $ascending);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'DELETE', url: '/api/setlists/{id}')]
	public function deleteSetlist(int $id, ?int $libraryId = null): DataResponse {
		return $this->setlistController->deleteSetlist($id, $libraryId);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/setlists/{id}/items')]
	public function addSetlistItem(int $id, ?int $libraryId = null, ?int $songId = null, ?int $bookmarkId = null, ?int $position = null, ?int $preferredFileId = null): DataResponse {
		return $this->setlistController->addItem($id, $libraryId, $songId, $bookmarkId, $position, $preferredFileId);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/setlists/{id}/items/{itemId}')]
	public function updateSetlistItem(int $id, int $itemId, ?int $libraryId = null, ?int $bookmarkId = null, ?int $preferredFileId = null, ?int $songId = null): DataResponse {
		return $this->setlistController->updateItem($id, $itemId, $libraryId, $bookmarkId, $preferredFileId, $songId);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'DELETE', url: '/api/setlists/{id}/items/{itemId}')]
	public function removeSetlistItem(int $id, int $itemId, ?int $libraryId = null): DataResponse {
		return $this->setlistController->removeItem($id, $itemId, $libraryId);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/setlists/{id}/reorder')]
	public function reorderSetlistItems(int $id, ?int $libraryId = null, ?array $itemIds = null): DataResponse {
		return $this->setlistController->reorderItems($id, $libraryId, $itemIds);
	}

	#[PublicPage]
	#[NoCSRFRequired]
	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'GET', url: '/api/songs/{songId}/annotations')]
	public function getSongAnnotations(int $songId, ?int $fileId = null): DataResponse {
		return $this->songAnnotationController->getAnnotations($songId, $fileId);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/songs/{songId}/annotations')]
	public function saveSongAnnotation(int $songId): DataResponse {
		return $this->songAnnotationController->saveAnnotation($songId);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/songs/{songId}/annotations/batch')]
	public function batchSongAnnotations(int $songId): DataResponse {
		return $this->songAnnotationController->batchAnnotations($songId);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'POST', url: '/api/songs/{id}/relations', requirements: ['id' => '\d+'])]
	public function linkRelatedSong(int $id, ?int $libraryId = null, ?int $relatedSongId = null, ?string $clusterId = null): DataResponse {
		return $this->songController->linkRelatedSong($id, $libraryId, $relatedSongId, $clusterId);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'DELETE', url: '/api/songs/{id}/relations/{relatedSongId}', requirements: ['id' => '\d+', 'relatedSongId' => '\d+'])]
	public function unlinkRelatedSong(int $id, int $relatedSongId, ?int $libraryId = null, ?string $clusterId = null): DataResponse {
		return $this->songController->unlinkRelatedSong($id, $relatedSongId, $libraryId, $clusterId);
	}

	#[NoAdminRequired]
	#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
	#[ApiRoute(verb: 'DELETE', url: '/api/annotations/{id}')]
	public function deleteSongAnnotation(int $id): DataResponse {
		return $this->songAnnotationController->deleteAnnotation($id);
	}
}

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
use OCP\AppFramework\Http\DataResponse;
use OCP\AppFramework\OCSController;
use OCP\IConfig;
use OCP\IRequest;
use OCP\IUserSession;

/**
 * Main API controller facade delegating to specialized domain controllers and services.
 *
 * @psalm-suppress UnusedClass
 */
class ApiController extends OCSController {
	private const ALIAS_MAP = [
		'deleteSongPost' => ['songController', 'deleteSong'],
		'addSetlistItem' => ['setlistController', 'addItem'],
		'updateSetlistItem' => ['setlistController', 'updateItem'],
		'removeSetlistItem' => ['setlistController', 'removeItem'],
		'reorderSetlistItems' => ['setlistController', 'reorderItems'],
		'getSongAnnotations' => ['songAnnotationController', 'getAnnotations'],
		'saveSongAnnotation' => ['songAnnotationController', 'saveAnnotation'],
		'batchSongAnnotations' => ['songAnnotationController', 'batchAnnotations'],
		'deleteSongAnnotation' => ['songAnnotationController', 'deleteAnnotation'],
		'createCollection' => ['entityController', 'createBook'],
		'deleteCollection' => ['entityController', 'deleteBook'],
		'createCustomGroup' => ['entityController', 'createTag'],
		'deleteCustomGroup' => ['entityController', 'deleteTag'],
		'createSourceType' => ['entityController', 'createVersionLabel'],
		'deleteSourceType' => ['entityController', 'deleteVersionLabel'],
	];

	private LibraryController $libraryController;
	private SongController $songController;
	private SongFileController $songFileController;
	private EntityController $entityController;
	private SetlistController $setlistController;
	private SongAnnotationController $songAnnotationController;

	/** @var list<OCSController> */
	private array $delegates;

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

		$this->delegates = [
			$this->libraryController,
			$this->songController,
			$this->songFileController,
			$this->entityController,
			$this->setlistController,
			$this->songAnnotationController,
		];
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

	/**
	 * Forward legacy facade method calls to the owning domain controller.
	 *
	 * @param array<int|string, mixed> $arguments
	 */
	public function __call(string $name, array $arguments): mixed {
		if (isset(self::ALIAS_MAP[$name])) {
			[$prop, $method] = self::ALIAS_MAP[$name];
			return $this->{$prop}->{$method}(...$arguments);
		}

		foreach ($this->delegates as $delegate) {
			if (method_exists($delegate, $name)) {
				return $delegate->{$name}(...$arguments);
			}
		}

		throw new \BadMethodCallException(sprintf('Call to undefined method %s::%s()', self::class, $name));
	}
}

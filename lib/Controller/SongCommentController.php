<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Controller;

use OCA\SheetMusic\Db\InternalSongMapper;
use OCA\SheetMusic\Service\LibraryService;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\ApiRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\OpenAPI;
use OCP\AppFramework\Http\DataResponse;
use OCP\AppFramework\OCSController;
use OCP\Comments\IComment;
use OCP\Comments\ICommentsManager;
use OCP\Comments\NotFoundException;
use OCP\IRequest;
use OCP\IUser;
use OCP\IUserManager;
use OCP\IUserSession;

#[OpenAPI(OpenAPI::SCOPE_IGNORE)]
class SongCommentController extends OCSController {
	use SheetMusicControllerTrait;

	public const OBJECT_TYPE = 'sheetmusic_song';
	private const MAX_MESSAGE_LENGTH = 2000;

	public function __construct(
		string $appName,
		IRequest $request,
		private IUserSession $userSession,
		private ICommentsManager $commentsManager,
		private IUserManager $userManager,
		private InternalSongMapper $songMapper,
		private LibraryService $libraryService,
	) {
		parent::__construct($appName, $request);
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'GET', url: '/api/songs/{songId}/comments')]
	public function getComments(int $songId): DataResponse {
		return $this->runWithSongAccess($songId, function (IUser $user, array $access) use ($songId): DataResponse {
			$comments = $this->commentsManager->getForObject(self::OBJECT_TYPE, (string)$songId, 100, 0);
			$uid = $user->getUID();
			$canModerate = $access['canWrite'];

			$result = array_map(
				fn (IComment $c): array => $this->serializeComment($c, $uid, $canModerate),
				$comments,
			);

			return new DataResponse($result);
		});
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'POST', url: '/api/songs/{songId}/comments')]
	public function createComment(int $songId, ?string $message = null): DataResponse {
		return $this->runWithSongAccess($songId, function (IUser $user, array $access) use ($songId, $message): DataResponse {
			$text = trim($message ?? (string)$this->request->getParam('message', ''));
			if ($text === '') {
				return new DataResponse(['error' => 'Message cannot be empty'], Http::STATUS_BAD_REQUEST);
			}
			if (mb_strlen($text) > self::MAX_MESSAGE_LENGTH) {
				$text = mb_substr($text, 0, self::MAX_MESSAGE_LENGTH);
			}

			$comment = $this->commentsManager->create('users', $user->getUID(), self::OBJECT_TYPE, (string)$songId);
			$comment->setVerb('comment');
			$comment->setMessage($text, self::MAX_MESSAGE_LENGTH);
			$comment->setCreationDateTime(new \DateTime());
			$this->commentsManager->save($comment);

			return new DataResponse(
				$this->serializeComment($comment, $user->getUID(), $access['canWrite']),
				Http::STATUS_CREATED,
			);
		});
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'DELETE', url: '/api/songs/{songId}/comments/{commentId}')]
	public function deleteComment(int $songId, string $commentId): DataResponse {
		return $this->runWithSongAccess($songId, function (IUser $user, array $access) use ($songId, $commentId): DataResponse {
			try {
				$comment = $this->commentsManager->get($commentId);
			} catch (NotFoundException) {
				return new DataResponse([], Http::STATUS_NOT_FOUND);
			}

			if ($comment->getObjectType() !== self::OBJECT_TYPE || $comment->getObjectId() !== (string)$songId) {
				return new DataResponse([], Http::STATUS_NOT_FOUND);
			}

			$isAuthor = $comment->getActorType() === 'users' && $comment->getActorId() === $user->getUID();
			if (!$isAuthor && !$access['canWrite']) {
				return new DataResponse([], Http::STATUS_FORBIDDEN);
			}

			$this->commentsManager->delete($commentId);
			return new DataResponse(['deleted' => true]);
		});
	}

	/**
	 * @param callable(IUser, array{canWrite: bool}): DataResponse $action
	 */
	private function runWithSongAccess(int $songId, callable $action): DataResponse {
		return $this->runAuthenticated(function (IUser $user) use ($songId, $action): DataResponse {
			$access = $this->resolveSongAccess($user, $songId);
			if ($access === null) {
				return new DataResponse([], Http::STATUS_NOT_FOUND);
			}

			return $action($user, $access);
		});
	}

	/**
	 * @return array{canWrite: bool}|null
	 */
	private function resolveSongAccess(IUser $user, int $songId): ?array {
		$song = $this->songMapper->findById($songId);
		if ($song === null || $song->deletedAt !== null) {
			return null;
		}
		$library = $this->libraryService->getAccessibleLibrary($user->getUID(), $song->libraryId);
		if ($library === null || !$this->libraryService->canReadLibrary($user->getUID(), $library)) {
			return null;
		}
		return [
			'canWrite' => $this->libraryService->canWriteLibrary($user->getUID(), $library),
		];
	}

	/**
	 * @return array{id: string, authorId: string, authorDisplayName: string, message: string, createdAt: string, canDelete: bool}
	 */
	private function serializeComment(IComment $comment, string $currentUid, bool $canModerate): array {
		$authorId = $comment->getActorId();
		$authorUser = $comment->getActorType() === 'users' ? $this->userManager->get($authorId) : null;
		$displayName = $authorUser?->getDisplayName() ?: $authorId;
		$createdAt = $comment->getCreationDateTime()->format(\DateTimeInterface::ATOM);

		return [
			'id' => $comment->getId(),
			'authorId' => $authorId,
			'authorDisplayName' => $displayName,
			'message' => $comment->getMessage(),
			'createdAt' => $createdAt,
			'canDelete' => $canModerate || ($comment->getActorType() === 'users' && $authorId === $currentUid),
		];
	}
}

<?php

declare(strict_types=1);

namespace OCA\SheetMusic\Controller;

use OCA\SheetMusic\Db\InternalLibrary;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\DataResponse;
use OCP\IUser;

/**
 * Shared request helpers for SheetMusic OCS controllers.
 */
trait SheetMusicControllerTrait {
	/**
	 * Run a controller action for an authenticated user, returning 401 when logged out.
	 *
	 * @param callable(IUser): DataResponse $action
	 */
	private function runAuthenticated(callable $action): DataResponse {
		$user = $this->userSession->getUser();
		if ($user === null) {
			return new DataResponse([], Http::STATUS_UNAUTHORIZED);
		}

		return $action($user);
	}
	/**
	 * Extract the public share token from the X-Public-Share-Token header or token query parameter.
	 */
	private function extractPublicShareToken(): ?string {
		$headerToken = trim((string)$this->request->getHeader('X-Public-Share-Token'));
		$token = $headerToken !== '' ? $headerToken : trim((string)$this->request->getParam('token', ''));

		return $token !== '' ? $token : null;
	}

	/**
	 * Resolve public share token info and optionally verify it matches the requested library ID.
	 *
	 * @return array{library: InternalLibrary, sublibraryId: ?int, permission: string}|null
	 */
	private function resolvePublicTokenInfo(string $publicToken, ?int $expectedLibraryId = null): ?array {
		$info = $this->shareService?->findLibraryByPublicToken($publicToken);
		if ($info === null) {
			return null;
		}
		if ($expectedLibraryId !== null && (int)$info['library']->id !== $expectedLibraryId) {
			return null;
		}

		return $info;
	}
}

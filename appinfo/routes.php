<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

return [
	'routes' => [
		[
			'name' => 'PublicDomainAsset#getAsset',
			'url' => '/public-domain/asset',
			'verb' => 'GET',
		],
		[
			'name' => 'PdfThumbnail#getThumbnail',
			'url' => '/pdf-thumbnail',
			'verb' => 'GET',
		],
	],
	'ocs' => [
		[
			'name' => 'Song#getSongs',
			'url' => '/api/songs',
			'verb' => 'GET',
		],
		[
			'name' => 'Song#createSong',
			'url' => '/api/songs',
			'verb' => 'POST',
		],
		[
			'name' => 'Song#mergeSong',
			'url' => '/api/songs/merge',
			'verb' => 'POST',
		],
		[
			'name' => 'Song#resolveBothSongs',
			'url' => '/api/songs/resolve-both',
			'verb' => 'POST',
		],
		[
			'name' => 'Song#updateSong',
			'url' => '/api/songs/{id}',
			'verb' => 'POST',
			'requirements' => ['id' => '\d+'],
		],
		[
			'name' => 'Song#batchClusterSongs',
			'url' => '/api/songs-batch-cluster',
			'verb' => 'POST',
		],
		[
			'name' => 'Song#linkRelatedSong',
			'url' => '/api/songs/{id}/relations',
			'verb' => 'POST',
			'requirements' => ['id' => '\d+'],
		],
		[
			'name' => 'Song#unlinkRelatedSong',
			'url' => '/api/songs/{id}/relations/{relatedSongId}',
			'verb' => 'DELETE',
			'requirements' => ['id' => '\d+', 'relatedSongId' => '\d+'],
		],
		[
			'name' => 'Song#deleteSong',
			'url' => '/api/songs/{id}',
			'verb' => 'DELETE',
			'requirements' => ['id' => '\d+'],
		],
		[
			'name' => 'Song#getSongHistory',
			'url' => '/api/songs/{id}/history',
			'verb' => 'GET',
		],
		[
			'name' => 'Song#revertSongHistory',
			'url' => '/api/songs/{id}/revert/{historyId}',
			'verb' => 'POST',
		],
		[
			'name' => 'Song#getDeletedSongs',
			'url' => '/api/libraries/{libraryId}/deleted-songs',
			'verb' => 'GET',
		],
		[
			'name' => 'Song#restoreDeletedSong',
			'url' => '/api/songs/{id}/restore',
			'verb' => 'POST',
		],
		[
			'name' => 'SongFile#uploadSongFile',
			'url' => '/api/libraries/{libraryId}/songs/{id}/file/upload',
			'verb' => 'POST',
		],
		[
			'name' => 'SongFile#updateSongFile',
			'url' => '/api/libraries/{libraryId}/songs/{id}/file/{fileId}/update',
			'verb' => 'POST',
		],
		[
			'name' => 'SongFile#mergeSongFiles',
			'url' => '/api/libraries/{libraryId}/songs/{id}/file/merge',
			'verb' => 'POST',
		],
		[
			'name' => 'SongFile#getSongFileVersions',
			'url' => '/api/libraries/{libraryId}/songs/{id}/file/{fileId}/versions',
			'verb' => 'GET',
		],
		[
			'name' => 'SongFile#revertSongFileVersion',
			'url' => '/api/libraries/{libraryId}/songs/{id}/file/{fileId}/versions/{revision}/revert',
			'verb' => 'POST',
		],
		[
			'name' => 'SongFile#attachNextcloudFile',
			'url' => '/api/songs/{id}/file/attach',
			'verb' => 'POST',
		],
		[
			'name' => 'SongFile#deleteSongFile',
			'url' => '/api/songs/{id}/file/{fileId}/delete',
			'verb' => 'POST',
		],
		[
			'name' => 'SongFile#detachSongFile',
			'url' => '/api/songs/{id}/file/{fileId}/detach',
			'verb' => 'POST',
		],
		[
			'name' => 'SongFile#updateSongFilePageOrder',
			'url' => '/api/songs/{id}/file/{fileId}/page-order',
			'verb' => 'POST',
		],
		[
			'name' => 'SongFile#updateSongFileMeta',
			'url' => '/api/songs/{id}/file/{fileId}/meta',
			'verb' => 'POST',
		],
		[
			'name' => 'SongFile#reassignSongFile',
			'url' => '/api/songs/{id}/file/{fileId}/reassign',
			'verb' => 'POST',
		],
		[
			'name' => 'Song#setBookmarkFilePage',
			'url' => '/api/songs/{id}/bookmarks/{bookmarkId}/file-page',
			'verb' => 'POST',
		],
		[
			'name' => 'Song#updateAudioPageTurnCues',
			'url' => '/api/songs/{id}/audio-cues',
			'verb' => 'POST',
		],
		[
			'name' => 'SongFile#saveFileCropBoxes',
			'url' => '/api/files/{fileId}/crop-boxes',
			'verb' => 'POST',
			'requirements' => ['fileId' => '\d+'],
		],
		[
			'name' => 'Entity#createComposer',
			'url' => '/api/composers',
			'verb' => 'POST',
		],
		[
			'name' => 'Entity#createBook',
			'url' => '/api/books',
			'verb' => 'POST',
		],
		[
			'name' => 'Entity#createCollection',
			'url' => '/api/collections',
			'verb' => 'POST',
		],
		[
			'name' => 'Entity#createArtist',
			'url' => '/api/artists',
			'verb' => 'POST',
		],
		[
			'name' => 'Entity#createGenre',
			'url' => '/api/genres',
			'verb' => 'POST',
		],
		[
			'name' => 'Entity#createKey',
			'url' => '/api/keys',
			'verb' => 'POST',
		],
		[
			'name' => 'Entity#createCustomGroup',
			'url' => '/api/customgroups',
			'verb' => 'POST',
		],
		[
			'name' => 'Entity#createYear',
			'url' => '/api/years',
			'verb' => 'POST',
		],
		[
			'name' => 'Entity#createInstrument',
			'url' => '/api/instruments',
			'verb' => 'POST',
		],
		[
			'name' => 'Entity#createVoice',
			'url' => '/api/voices',
			'verb' => 'POST',
		],
		[
			'name' => 'Entity#createArranger',
			'url' => '/api/arrangers',
			'verb' => 'POST',
		],
		[
			'name' => 'Entity#deleteComposer',
			'url' => '/api/composers/{id}',
			'verb' => 'DELETE',
		],
		[
			'name' => 'Entity#deleteBook',
			'url' => '/api/books/{id}',
			'verb' => 'DELETE',
		],
		[
			'name' => 'Entity#deleteCollection',
			'url' => '/api/collections/{id}',
			'verb' => 'DELETE',
		],
		[
			'name' => 'Entity#deleteArtist',
			'url' => '/api/artists/{id}',
			'verb' => 'DELETE',
		],
		[
			'name' => 'Entity#deleteGenre',
			'url' => '/api/genres/{id}',
			'verb' => 'DELETE',
		],
		[
			'name' => 'Entity#deleteKey',
			'url' => '/api/keys/{id}',
			'verb' => 'DELETE',
		],
		[
			'name' => 'Entity#deleteCustomGroup',
			'url' => '/api/customgroups/{id}',
			'verb' => 'DELETE',
		],
		[
			'name' => 'Entity#deleteYear',
			'url' => '/api/years/{id}',
			'verb' => 'DELETE',
		],
		[
			'name' => 'Entity#deleteInstrument',
			'url' => '/api/instruments/{id}',
			'verb' => 'DELETE',
		],
		[
			'name' => 'Entity#deleteVoice',
			'url' => '/api/voices/{id}',
			'verb' => 'DELETE',
		],
		[
			'name' => 'Entity#deleteArranger',
			'url' => '/api/arrangers/{id}',
			'verb' => 'DELETE',
		],
		[
			'name' => 'Library#deleteLibrary',
			'url' => '/api/libraries/{id}',
			'verb' => 'DELETE',
		],
		[
			'name' => 'Library#getProgress',
			'url' => '/api/libraries/progress/{progressId}',
			'verb' => 'GET',
		],
		[
			'name' => 'Library#fixIntegrityIssue',
			'url' => '/api/libraries/{id}/integrity/fix',
			'verb' => 'POST',
		],
		[
			'name' => 'Library#fixAllIntegrityIssues',
			'url' => '/api/libraries/{id}/integrity/fix-all',
			'verb' => 'POST',
		],
		[
			'name' => 'Library#auditPageOrders',
			'url' => '/api/libraries/{id}/tools/page-order-audit',
			'verb' => 'GET',
		],
		[
			'name' => 'Library#resetPageOrders',
			'url' => '/api/libraries/{id}/tools/reset-page-orders',
			'verb' => 'POST',
		],
		[
			'name' => 'Entity#createSignature',
			'url' => '/api/signatures',
			'verb' => 'POST',
		],
		[
			'name' => 'Entity#deleteSignature',
			'url' => '/api/signatures/{id}',
			'verb' => 'DELETE',
		],
		[
			'name' => 'Entity#createSourceType',
			'url' => '/api/sourcetypes',
			'verb' => 'POST',
		],
		[
			'name' => 'Entity#deleteSourceType',
			'url' => '/api/sourcetypes/{id}',
			'verb' => 'DELETE',
		],
		[
			'name' => 'Entity#updateEntity',
			'url' => '/api/entities/{id}',
			'verb' => 'POST',
		],
		[
			'name' => 'Entity#mergeEntities',
			'url' => '/api/entities/merge',
			'verb' => 'POST',
		],
		[
			'name' => 'Setlist#getSetlists',
			'url' => '/api/libraries/{libraryId}/setlists',
			'verb' => 'GET',
		],
		[
			'name' => 'Setlist#getSetlist',
			'url' => '/api/libraries/{libraryId}/setlists/{id}',
			'verb' => 'GET',
		],
		[
			'name' => 'Setlist#createSetlist',
			'url' => '/api/setlists',
			'verb' => 'POST',
		],
		[
			'name' => 'Setlist#updateSetlist',
			'url' => '/api/setlists/{id}',
			'verb' => 'POST',
		],
		[
			'name' => 'Setlist#deleteSetlist',
			'url' => '/api/setlists/{id}',
			'verb' => 'DELETE',
		],
		[
			'name' => 'Setlist#addItem',
			'url' => '/api/setlists/{id}/items',
			'verb' => 'POST',
		],
		[
			'name' => 'Setlist#updateItem',
			'url' => '/api/setlists/{id}/items/{itemId}',
			'verb' => 'POST',
		],
		[
			'name' => 'Setlist#removeItem',
			'url' => '/api/setlists/{id}/items/{itemId}',
			'verb' => 'DELETE',
		],
		[
			'name' => 'Setlist#reorderItems',
			'url' => '/api/setlists/{id}/reorder',
			'verb' => 'POST',
		],
		[
			'name' => 'SongAnnotation#getAnnotations',
			'url' => '/api/songs/{songId}/annotations',
			'verb' => 'GET',
		],
		[
			'name' => 'SongAnnotation#saveAnnotation',
			'url' => '/api/songs/{songId}/annotations',
			'verb' => 'POST',
		],
		[
			'name' => 'SongAnnotation#batchAnnotations',
			'url' => '/api/songs/{songId}/annotations/batch',
			'verb' => 'POST',
		],
		[
			'name' => 'SongAnnotation#deleteAnnotation',
			'url' => '/api/annotations/{id}',
			'verb' => 'DELETE',
		],
		[
			'name' => 'Library#getSublibraries',
			'url' => '/api/libraries/{id}/sublibraries',
			'verb' => 'GET',
		],
		[
			'name' => 'Library#createSublibrary',
			'url' => '/api/libraries/{id}/sublibraries',
			'verb' => 'POST',
		],
		[
			'name' => 'Library#updateSublibrary',
			'url' => '/api/libraries/{id}/sublibraries/{subId}',
			'verb' => 'PUT',
		],
		[
			'name' => 'Library#deleteSublibrary',
			'url' => '/api/libraries/{id}/sublibraries/{subId}',
			'verb' => 'DELETE',
		],
		[
			'name' => 'Library#getShares',
			'url' => '/api/libraries/{id}/shares',
			'verb' => 'GET',
		],
		[
			'name' => 'Library#createShare',
			'url' => '/api/libraries/{id}/shares',
			'verb' => 'POST',
		],
		[
			'name' => 'Library#updateShare',
			'url' => '/api/libraries/{id}/shares/{shareId}',
			'verb' => 'PUT',
		],
		[
			'name' => 'Library#deleteShare',
			'url' => '/api/libraries/{id}/shares/{shareId}',
			'verb' => 'DELETE',
		],
		[
			'name' => 'Library#getSublibraryShares',
			'url' => '/api/libraries/{id}/sublibraries/{subId}/shares',
			'verb' => 'GET',
		],
		[
			'name' => 'Library#createSublibraryShare',
			'url' => '/api/libraries/{id}/sublibraries/{subId}/shares',
			'verb' => 'POST',
		],
		[
			'name' => 'Library#updateSublibraryShare',
			'url' => '/api/libraries/{id}/sublibraries/{subId}/shares/{shareId}',
			'verb' => 'PUT',
		],
		[
			'name' => 'Library#deleteSublibraryShare',
			'url' => '/api/libraries/{id}/sublibraries/{subId}/shares/{shareId}',
			'verb' => 'DELETE',
		],
		[
			'name' => 'PracticeAndSmartCollection#getPracticeData',
			'url' => '/api/libraries/{libraryId}/practice',
			'verb' => 'GET',
			'requirements' => ['libraryId' => '\d+'],
		],
		[
			'name' => 'PracticeAndSmartCollection#createPracticeSession',
			'url' => '/api/libraries/{libraryId}/practice/sessions',
			'verb' => 'POST',
			'requirements' => ['libraryId' => '\d+'],
		],
		[
			'name' => 'PracticeAndSmartCollection#deletePracticeSession',
			'url' => '/api/libraries/{libraryId}/practice/sessions/{sessionId}',
			'verb' => 'DELETE',
			'requirements' => ['libraryId' => '\d+', 'sessionId' => '\d+'],
		],
		[
			'name' => 'PracticeAndSmartCollection#updatePracticeGoals',
			'url' => '/api/libraries/{libraryId}/practice/goals',
			'verb' => 'PUT',
			'requirements' => ['libraryId' => '\d+'],
		],
		[
			'name' => 'PracticeAndSmartCollection#getSmartCollections',
			'url' => '/api/libraries/{libraryId}/smart-collections',
			'verb' => 'GET',
			'requirements' => ['libraryId' => '\d+'],
		],
		[
			'name' => 'PracticeAndSmartCollection#saveSmartCollection',
			'url' => '/api/libraries/{libraryId}/smart-collections',
			'verb' => 'POST',
			'requirements' => ['libraryId' => '\d+'],
		],
		[
			'name' => 'PracticeAndSmartCollection#deleteSmartCollection',
			'url' => '/api/libraries/{libraryId}/smart-collections/{clientId}',
			'verb' => 'DELETE',
			'requirements' => ['libraryId' => '\d+'],
		],
		[
			'name' => 'PracticeAndSmartCollection#getRecentlyOpened',
			'url' => '/api/libraries/{libraryId}/recently-opened',
			'verb' => 'GET',
			'requirements' => ['libraryId' => '\d+'],
		],
		[
			'name' => 'PracticeAndSmartCollection#recordRecentlyOpened',
			'url' => '/api/libraries/{libraryId}/recently-opened',
			'verb' => 'POST',
			'requirements' => ['libraryId' => '\d+'],
		],
		[
			'name' => 'PracticeAndSmartCollection#getUserPreferences',
			'url' => '/api/user/preferences',
			'verb' => 'GET',
		],
		[
			'name' => 'PracticeAndSmartCollection#updateUserPreferences',
			'url' => '/api/user/preferences',
			'verb' => 'PUT',
		],
		[
			'name' => 'Setlist#updateSetlistMeta',
			'url' => '/api/libraries/{libraryId}/setlists/{id}/meta',
			'verb' => 'POST',
			'requirements' => ['libraryId' => '\d+', 'id' => '\d+'],
		],
		[
			'name' => 'SongComment#getComments',
			'url' => '/api/songs/{songId}/comments',
			'verb' => 'GET',
			'requirements' => ['songId' => '\d+'],
		],
		[
			'name' => 'SongComment#createComment',
			'url' => '/api/songs/{songId}/comments',
			'verb' => 'POST',
			'requirements' => ['songId' => '\d+'],
		],
		[
			'name' => 'SongComment#deleteComment',
			'url' => '/api/songs/{songId}/comments/{commentId}',
			'verb' => 'DELETE',
			'requirements' => ['songId' => '\d+'],
		],
		[
			'name' => 'Entity#duplicateBook',
			'url' => '/api/books/{id}/duplicate',
			'verb' => 'POST',
			'requirements' => ['id' => '\d+'],
		],
		[
			'name' => 'Entity#updateVoiceVariant',
			'url' => '/api/voices/{id}/variant',
			'verb' => 'POST',
			'requirements' => ['id' => '\d+'],
		],
		[
			'name' => 'PublicDomain#search',
			'url' => '/api/public-domain/search',
			'verb' => 'GET',
		],
		[
			'name' => 'PublicDomain#getImslpWork',
			'url' => '/api/public-domain/imslp-work',
			'verb' => 'GET',
		],
		[
			'name' => 'PublicDomain#importScore',
			'url' => '/api/libraries/{libraryId}/public-domain/import',
			'verb' => 'POST',
			'requirements' => ['libraryId' => '\d+'],
		],
	],
];

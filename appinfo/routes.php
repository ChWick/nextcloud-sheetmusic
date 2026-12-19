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
			'name' => 'Api#getSongs',
			'url' => '/api/songs',
			'verb' => 'GET',
		],
		[
			'name' => 'Api#createSong',
			'url' => '/api/songs',
			'verb' => 'POST',
		],
		[
			'name' => 'Api#mergeSong',
			'url' => '/api/songs/merge',
			'verb' => 'POST',
		],
		[
			'name' => 'Api#resolveBothSongs',
			'url' => '/api/songs/resolve-both',
			'verb' => 'POST',
		],
		[
			'name' => 'Api#updateSong',
			'url' => '/api/songs/{id}',
			'verb' => 'POST',
			'requirements' => ['id' => '\d+'],
		],
		[
			'name' => 'Api#batchClusterSongs',
			'url' => '/api/songs-batch-cluster',
			'verb' => 'POST',
		],
		[
			'name' => 'Api#linkRelatedSong',
			'url' => '/api/songs/{id}/relations',
			'verb' => 'POST',
			'requirements' => ['id' => '\d+'],
		],
		[
			'name' => 'Api#unlinkRelatedSong',
			'url' => '/api/songs/{id}/relations/{relatedSongId}',
			'verb' => 'DELETE',
			'requirements' => ['id' => '\d+', 'relatedSongId' => '\d+'],
		],
		[
			'name' => 'Api#deleteSong',
			'url' => '/api/songs/{id}',
			'verb' => 'DELETE',
			'requirements' => ['id' => '\d+'],
		],
		[
			'name' => 'Api#getSongHistory',
			'url' => '/api/songs/{id}/history',
			'verb' => 'GET',
		],
		[
			'name' => 'Api#revertSongHistory',
			'url' => '/api/songs/{id}/revert/{historyId}',
			'verb' => 'POST',
		],
		[
			'name' => 'Api#getDeletedSongs',
			'url' => '/api/libraries/{libraryId}/deleted-songs',
			'verb' => 'GET',
		],
		[
			'name' => 'Api#restoreDeletedSong',
			'url' => '/api/songs/{id}/restore',
			'verb' => 'POST',
		],
		[
			'name' => 'Api#uploadSongFile',
			'url' => '/api/libraries/{libraryId}/songs/{id}/file/upload',
			'verb' => 'POST',
		],
		[
			'name' => 'Api#updateSongFile',
			'url' => '/api/libraries/{libraryId}/songs/{id}/file/{fileId}/update',
			'verb' => 'POST',
		],
		[
			'name' => 'Api#mergeSongFiles',
			'url' => '/api/libraries/{libraryId}/songs/{id}/file/merge',
			'verb' => 'POST',
		],
		[
			'name' => 'Api#getSongFileVersions',
			'url' => '/api/libraries/{libraryId}/songs/{id}/file/{fileId}/versions',
			'verb' => 'GET',
		],
		[
			'name' => 'Api#revertSongFileVersion',
			'url' => '/api/libraries/{libraryId}/songs/{id}/file/{fileId}/versions/{revision}/revert',
			'verb' => 'POST',
		],
		[
			'name' => 'Api#attachNextcloudFile',
			'url' => '/api/songs/{id}/file/attach',
			'verb' => 'POST',
		],
		[
			'name' => 'Api#deleteSongFile',
			'url' => '/api/songs/{id}/file/{fileId}/delete',
			'verb' => 'POST',
		],
		[
			'name' => 'Api#detachSongFile',
			'url' => '/api/songs/{id}/file/{fileId}/detach',
			'verb' => 'POST',
		],
		[
			'name' => 'Api#updateSongFilePageOrder',
			'url' => '/api/songs/{id}/file/{fileId}/page-order',
			'verb' => 'POST',
		],
		[
			'name' => 'Api#updateSongFileMeta',
			'url' => '/api/songs/{id}/file/{fileId}/meta',
			'verb' => 'POST',
		],
		[
			'name' => 'Api#reassignSongFile',
			'url' => '/api/songs/{id}/file/{fileId}/reassign',
			'verb' => 'POST',
		],
		[
			'name' => 'Api#setBookmarkFilePage',
			'url' => '/api/songs/{id}/bookmarks/{bookmarkId}/file-page',
			'verb' => 'POST',
		],
		[
			'name' => 'Api#updateAudioPageTurnCues',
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
			'name' => 'Api#createComposer',
			'url' => '/api/composers',
			'verb' => 'POST',
		],
		[
			'name' => 'Api#createBook',
			'url' => '/api/books',
			'verb' => 'POST',
		],
		[
			'name' => 'Api#createCollection',
			'url' => '/api/collections',
			'verb' => 'POST',
		],
		[
			'name' => 'Api#createArtist',
			'url' => '/api/artists',
			'verb' => 'POST',
		],
		[
			'name' => 'Api#createGenre',
			'url' => '/api/genres',
			'verb' => 'POST',
		],
		[
			'name' => 'Api#createKey',
			'url' => '/api/keys',
			'verb' => 'POST',
		],
		[
			'name' => 'Api#createCustomGroup',
			'url' => '/api/customgroups',
			'verb' => 'POST',
		],
		[
			'name' => 'Api#createYear',
			'url' => '/api/years',
			'verb' => 'POST',
		],
		[
			'name' => 'Api#createInstrument',
			'url' => '/api/instruments',
			'verb' => 'POST',
		],
		[
			'name' => 'Api#createVoice',
			'url' => '/api/voices',
			'verb' => 'POST',
		],
		[
			'name' => 'Api#createArranger',
			'url' => '/api/arrangers',
			'verb' => 'POST',
		],
		[
			'name' => 'Api#deleteComposer',
			'url' => '/api/composers/{id}',
			'verb' => 'DELETE',
		],
		[
			'name' => 'Api#deleteBook',
			'url' => '/api/books/{id}',
			'verb' => 'DELETE',
		],
		[
			'name' => 'Api#deleteCollection',
			'url' => '/api/collections/{id}',
			'verb' => 'DELETE',
		],
		[
			'name' => 'Api#deleteArtist',
			'url' => '/api/artists/{id}',
			'verb' => 'DELETE',
		],
		[
			'name' => 'Api#deleteGenre',
			'url' => '/api/genres/{id}',
			'verb' => 'DELETE',
		],
		[
			'name' => 'Api#deleteKey',
			'url' => '/api/keys/{id}',
			'verb' => 'DELETE',
		],
		[
			'name' => 'Api#deleteCustomGroup',
			'url' => '/api/customgroups/{id}',
			'verb' => 'DELETE',
		],
		[
			'name' => 'Api#deleteYear',
			'url' => '/api/years/{id}',
			'verb' => 'DELETE',
		],
		[
			'name' => 'Api#deleteInstrument',
			'url' => '/api/instruments/{id}',
			'verb' => 'DELETE',
		],
		[
			'name' => 'Api#deleteVoice',
			'url' => '/api/voices/{id}',
			'verb' => 'DELETE',
		],
		[
			'name' => 'Api#deleteArranger',
			'url' => '/api/arrangers/{id}',
			'verb' => 'DELETE',
		],
		[
			'name' => 'Api#deleteLibrary',
			'url' => '/api/libraries/{id}',
			'verb' => 'DELETE',
		],
		[
			'name' => 'Api#getProgress',
			'url' => '/api/libraries/progress/{progressId}',
			'verb' => 'GET',
		],
		[
			'name' => 'Api#fixIntegrityIssue',
			'url' => '/api/libraries/{id}/integrity/fix',
			'verb' => 'POST',
		],
		[
			'name' => 'Api#fixAllIntegrityIssues',
			'url' => '/api/libraries/{id}/integrity/fix-all',
			'verb' => 'POST',
		],
		[
			'name' => 'Api#auditPageOrders',
			'url' => '/api/libraries/{id}/tools/page-order-audit',
			'verb' => 'GET',
		],
		[
			'name' => 'Api#resetPageOrders',
			'url' => '/api/libraries/{id}/tools/reset-page-orders',
			'verb' => 'POST',
		],
		[
			'name' => 'Api#createSignature',
			'url' => '/api/signatures',
			'verb' => 'POST',
		],
		[
			'name' => 'Api#deleteSignature',
			'url' => '/api/signatures/{id}',
			'verb' => 'DELETE',
		],
		[
			'name' => 'Api#createSourceType',
			'url' => '/api/sourcetypes',
			'verb' => 'POST',
		],
		[
			'name' => 'Api#deleteSourceType',
			'url' => '/api/sourcetypes/{id}',
			'verb' => 'DELETE',
		],
		[
			'name' => 'Api#updateEntity',
			'url' => '/api/entities/{id}',
			'verb' => 'POST',
		],
		[
			'name' => 'Api#mergeEntities',
			'url' => '/api/entities/merge',
			'verb' => 'POST',
		],
		[
			'name' => 'Api#getSetlists',
			'url' => '/api/libraries/{libraryId}/setlists',
			'verb' => 'GET',
		],
		[
			'name' => 'Api#getSetlist',
			'url' => '/api/libraries/{libraryId}/setlists/{id}',
			'verb' => 'GET',
		],
		[
			'name' => 'Api#createSetlist',
			'url' => '/api/setlists',
			'verb' => 'POST',
		],
		[
			'name' => 'Api#updateSetlist',
			'url' => '/api/setlists/{id}',
			'verb' => 'POST',
		],
		[
			'name' => 'Api#deleteSetlist',
			'url' => '/api/setlists/{id}',
			'verb' => 'DELETE',
		],
		[
			'name' => 'Api#addSetlistItem',
			'url' => '/api/setlists/{id}/items',
			'verb' => 'POST',
		],
		[
			'name' => 'Api#updateSetlistItem',
			'url' => '/api/setlists/{id}/items/{itemId}',
			'verb' => 'POST',
		],
		[
			'name' => 'Api#removeSetlistItem',
			'url' => '/api/setlists/{id}/items/{itemId}',
			'verb' => 'DELETE',
		],
		[
			'name' => 'Api#reorderSetlistItems',
			'url' => '/api/setlists/{id}/reorder',
			'verb' => 'POST',
		],
		[
			'name' => 'Api#getSongAnnotations',
			'url' => '/api/songs/{songId}/annotations',
			'verb' => 'GET',
		],
		[
			'name' => 'Api#saveSongAnnotation',
			'url' => '/api/songs/{songId}/annotations',
			'verb' => 'POST',
		],
		[
			'name' => 'Api#batchSongAnnotations',
			'url' => '/api/songs/{songId}/annotations/batch',
			'verb' => 'POST',
		],
		[
			'name' => 'Api#deleteSongAnnotation',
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

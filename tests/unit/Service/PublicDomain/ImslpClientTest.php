<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Tests\Unit\Service\PublicDomain;

use OCA\SheetMusic\Service\PublicDomain\ImslpClient;
use OCP\Http\Client\IClient;
use OCP\Http\Client\IClientService;
use OCP\Http\Client\IResponse;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;

class ImslpClientTest extends TestCase {
	private const SAMPLE_WIKITEXT = <<<'WIKI'
{{#fte:imslppage
| *****FILES***** =
====Complete====
{{#fte:imslpfile
|File Name 1=PMLP1458-Beethoven_sonata.pdf
|File Description 1=Complete Score
|Image Type=Normal Scan
|Copyright=Public Domain
}}
| *****WORK INFO*****
|Work Title=Piano Sonata No.14
|Alternative Title=Moonlight Sonata
|Opus/Catalogue Number=Op.27 No.2
|Key={{Key|c#}}
|Year/Date of Composition=1802
|Piece Style=Classical
|Instrumentation=Piano
}}
WIKI;

	private function createClient(callable $responder): ImslpClient {
		$httpClient = $this->createMock(IClient::class);
		$httpClient->method('get')->willReturnCallback(function (string $url) use ($responder): IResponse {
			$spec = $responder($url);
			$response = $this->createMock(IResponse::class);
			$response->method('getStatusCode')->willReturn($spec['status'] ?? 200);
			$response->method('getBody')->willReturn($spec['body'] ?? '');
			return $response;
		});

		$clientService = $this->createMock(IClientService::class);
		$clientService->method('newClient')->willReturn($httpClient);

		return new ImslpClient($clientService, new NullLogger());
	}

	public function testSearchCombinesDirectOpensearchAndComposerCategoryFallback(): void {
		$client = $this->createClient(function (string $url): array {
			if (str_contains($url, 'action=opensearch') && str_contains($url, 'namespace=0')) {
				return [
					'status' => 200,
					'body' => json_encode([
						'Beethoven',
						['Piano Sonata No.14, Op.27 No.2 (Beethoven, Ludwig van)'],
					]),
				];
			}
			if (str_contains($url, 'action=opensearch') && str_contains($url, 'namespace=14')) {
				return [
					'status' => 200,
					'body' => json_encode([
						'Beethoven',
						['Category:Beethoven, Ludwig van'],
					]),
				];
			}
			if (str_contains($url, 'list=categorymembers')) {
				return [
					'status' => 200,
					'body' => json_encode([
						'query' => [
							'categorymembers' => [
								['title' => 'Symphony No.5, Op.67 (Beethoven, Ludwig van)'],
							],
						],
					]),
				];
			}
			return ['status' => 404, 'body' => ''];
		});

		$results = $client->search('Beethoven', 5);
		$this->assertCount(2, $results);

		$this->assertSame('imslp', $results[0]['source']);
		$this->assertSame('Piano Sonata No.14, Op.27 No.2', $results[0]['title']);
		$this->assertSame('Ludwig van Beethoven', $results[0]['composer']);
		$this->assertSame('Op.27 No.2', $results[0]['opus']);
		$this->assertFalse($results[0]['directDownloadSupported']);

		$this->assertSame('Symphony No.5, Op.67', $results[1]['title']);
		$this->assertSame('Ludwig van Beethoven', $results[1]['composer']);
	}

	public function testSearchSupportsComposerPlusWorkKeywordsAndPluralNormalization(): void {
		$client = $this->createClient(function (string $url): array {
			if (str_contains($url, 'action=opensearch') && str_contains($url, 'namespace=14') && str_contains($url, 'search=Beethoven')) {
				return [
					'status' => 200,
					'body' => json_encode([
						'Beethoven',
						['Category:Beethoven, Kaspar Anton Karl van', 'Category:Beethoven, Ludwig van'],
					]),
				];
			}
			if (str_contains($url, 'list=categorymembers') && str_contains($url, 'Ludwig')) {
				return [
					'status' => 200,
					'body' => json_encode([
						'query' => [
							'categorymembers' => [
								['title' => 'Piano Sonata No.10, Op.14 No.2 (Beethoven, Ludwig van)'],
								['title' => 'Symphony No.5, Op.67 (Beethoven, Ludwig van)'],
								['title' => 'Piano Sonata No.2, Op.2 No.2 (Beethoven, Ludwig van)'],
								['title' => 'Piano Sonata No.1, Op.2 No.1 (Beethoven, Ludwig van)'],
							],
						],
					]),
				];
			}
			return ['status' => 200, 'body' => json_encode(['', []])];
		});

		$results = $client->search('Beethoven Piano Sonatas', 10);
		$this->assertCount(3, $results);
		// Natural numeric order: No.1, No.2, No.10
		$this->assertSame('Piano Sonata No.1, Op.2 No.1', $results[0]['title']);
		$this->assertSame('Piano Sonata No.2, Op.2 No.2', $results[1]['title']);
		$this->assertSame('Piano Sonata No.10, Op.14 No.2', $results[2]['title']);
	}

	public function testGetWorkDetailsParsesWikitextMetadataAndEditions(): void {
		$client = $this->createClient(function (string $url): array {
			if (str_contains($url, 'prop=revisions')) {
				return [
					'status' => 200,
					'body' => json_encode([
						'query' => [
							'pages' => [
								'12345' => [
									'title' => 'Piano Sonata No.14, Op.27 No.2 (Beethoven, Ludwig van)',
									'revisions' => [
										['*' => self::SAMPLE_WIKITEXT],
									],
								],
							],
						],
					]),
				];
			}
			return ['status' => 404, 'body' => ''];
		});

		$details = $client->getWorkDetails('Piano Sonata No.14, Op.27 No.2 (Beethoven, Ludwig van)');
		$this->assertNotNull($details);
		$this->assertSame('Piano Sonata No.14', $details['title']);
		$this->assertSame('Moonlight Sonata', $details['alternativeTitle']);
		$this->assertSame('Ludwig van Beethoven', $details['composer']);
		$this->assertSame('Op.27 No.2', $details['opus']);
		$this->assertSame('C# minor', $details['key']);
		$this->assertSame('1802', $details['year']);
		$this->assertSame('Classical', $details['genre']);
		$this->assertSame('Piano', $details['instrumentation']);
		$this->assertCount(1, $details['editions']);
		$this->assertSame('PMLP1458-Beethoven_sonata.pdf', $details['editions'][0]['fileName']);
	}

	public function testExtractPreviewUrlsFromHtmlFindsCdnPdfThumbsAndLilypondIncipits(): void {
		$client = $this->createClient(static fn (): array => ['status' => 200, 'body' => '']);
		$html = '<img src="/images/lilypond/abc123.png" />'
			. '<img src="//cdn.imslp.org/images/thumb/pdfs/07/deadbeef.png" />'
			. '<img src="//cdn.imslp.org/images/thumb/pdfs/f8/cafebabe.png" />';

		$previews = $client->extractPreviewUrlsFromHtml($html);
		$this->assertSame([
			'https://cdn.imslp.org/images/thumb/pdfs/07/deadbeef.png',
			'https://cdn.imslp.org/images/thumb/pdfs/f8/cafebabe.png',
		], $previews['pdfThumbs']);
		$this->assertSame(['https://imslp.org/images/lilypond/abc123.png'], $previews['incipits']);
	}

	public function testExtractPageTitleFromReverseLookupLocation(): void {
		$title = ImslpClient::extractPageTitleFromLocation(
			'//imslp.org/wiki/Piano_Sonata_No.1,_Op.2_No.1_(Beethoven,_Ludwig_van)#IMSLP725667'
		);
		$this->assertSame('Piano Sonata No.1, Op.2 No.1 (Beethoven, Ludwig van)', $title);
		$this->assertSame('725667', ImslpClient::extractImslpIdFromFragment('IMSLP725667'));
	}

	public function testExtractPreviewUrlsMapsEditionBlocksByImslpId(): void {
		$client = $this->createClient(static fn (): array => ['status' => 200, 'body' => '']);
		$html = '<div id="IMSLP725667" class="we_file_first">'
			. '<a href="https://imslp.org/wiki/Special:ImagefromIndex/725667">Complete Score (600dpi)</a>'
			. '<a href="/images/f/fb/PMLP1446-Beeth_op02_no1_EB4341.pdf">*</a>'
			. '<img src="//cdn.imslp.org/images/thumb/pdfs/fb/282d72df.png" />'
			. '</div>';

		$previews = $client->extractPreviewUrlsFromHtml($html);
		$this->assertArrayHasKey('725667', $previews['byId']);
		$this->assertSame('Complete Score (600dpi)', $previews['byId']['725667']['description']);
		$this->assertSame('https://cdn.imslp.org/images/thumb/pdfs/fb/282d72df.png', $previews['byId']['725667']['previewUrl']);
	}
}

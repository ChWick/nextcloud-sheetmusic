<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\SheetMusic\Tests\Unit\Service\PublicDomain;

use OCA\SheetMusic\Service\PublicDomain\MutopiaClient;
use OCP\Http\Client\IClient;
use OCP\Http\Client\IClientService;
use OCP\Http\Client\IResponse;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;

class MutopiaClientTest extends TestCase {
	private const SAMPLE_HTML = <<<'HTML'
<!DOCTYPE html>
<html><body>
<table class="outer-table">
<tr><td>
<table class="table-bordered result-table">
<tr><td>Sonata No. 1 (1st Movement: Allegro)</td>
<td>by L. V. Beethoven (1770–1827)</td>
<td>Op. 2, No. 1</td>
<td>&nbsp;</td>
</tr><tr>
<td>for Piano</td>
<td>1794/95</td>
<td>Classical</td>
<td></td>
</tr><tr>
<td>Breitkopf &amp; Hartel (1862-1865)</td>
<td><a href="../legal.html#publicdomain">Public Domain</a></td>
<td><a href="piece-info.cgi?id=1211">More Information</a></td>
<td>2008/01/07</td>
</tr><tr>
<td>Download: <a href="https://www.mutopiaproject.org/ftp/BeethovenLv/O2/LVB_Sonate_02no1_1/LVB_Sonate_02no1_1.ly">.ly file</a></td>
<td><a href="https://www.mutopiaproject.org/ftp/BeethovenLv/O2/LVB_Sonate_02no1_1/LVB_Sonate_02no1_1.mid">.mid file</a></td>
<td><a href="https://www.mutopiaproject.org/ftp/BeethovenLv/O2/LVB_Sonate_02no1_1/LVB_Sonate_02no1_1-preview.png">Preview image</a></td>
<td><a href="https://www.mutopiaproject.org/ftp/BeethovenLv/O2/LVB_Sonate_02no1_1/">Appropriate FTP area</a></td>
</tr><tr>
<td><a href="https://www.mutopiaproject.org/ftp/BeethovenLv/O2/LVB_Sonate_02no1_1/LVB_Sonate_02no1_1-a4.ps.gz">A4 .ps</a></td>
<td><a href="https://www.mutopiaproject.org/ftp/BeethovenLv/O2/LVB_Sonate_02no1_1/LVB_Sonate_02no1_1-a4.pdf">A4 .pdf file</a></td>
<td><a href="https://www.mutopiaproject.org/ftp/BeethovenLv/O2/LVB_Sonate_02no1_1/LVB_Sonate_02no1_1-let.ps.gz">Letter .ps</a></td>
<td><a href="https://www.mutopiaproject.org/ftp/BeethovenLv/O2/LVB_Sonate_02no1_1/LVB_Sonate_02no1_1-let.pdf">Letter .pdf file</a></td>
</tr>
</table>
</td></tr>
</table>
</body></html>
HTML;

	private function createClient(array $responsesByPrefix = []): MutopiaClient {
		$httpClient = $this->createMock(IClient::class);
		$httpClient->method('get')->willReturnCallback(
			function (string $url) use ($responsesByPrefix): IResponse {
				$response = $this->createMock(IResponse::class);
				foreach ($responsesByPrefix as $prefix => $spec) {
					if (str_contains($url, $prefix)) {
						$response->method('getStatusCode')->willReturn($spec['status'] ?? 200);
						$response->method('getBody')->willReturn($spec['body'] ?? '');
						return $response;
					}
				}
				$response->method('getStatusCode')->willReturn(404);
				$response->method('getBody')->willReturn('');
				return $response;
			}
		);

		$clientService = $this->createMock(IClientService::class);
		$clientService->method('newClient')->willReturn($httpClient);

		return new MutopiaClient($clientService, new NullLogger());
	}

	public function testSearchParsesMutopiaResultTable(): void {
		$client = $this->createClient([
			'make-table.cgi' => ['status' => 200, 'body' => self::SAMPLE_HTML],
		]);

		$results = $client->search('Beethoven', 10);
		$this->assertCount(1, $results);

		$first = $results[0];
		$this->assertSame('mutopia', $first['source']);
		$this->assertSame('1211', $first['externalId']);
		$this->assertSame('Sonata No. 1 (1st Movement: Allegro)', $first['title']);
		$this->assertSame('L. V. Beethoven', $first['composer']);
		$this->assertSame('Op. 2, No. 1', $first['opus']);
		$this->assertSame('Piano', $first['instrumentation']);
		$this->assertSame('1794', $first['year']);
		$this->assertSame('Classical', $first['genre']);
		$this->assertSame('Breitkopf & Hartel (1862-1865)', $first['publisher']);
		$this->assertSame('Public Domain', $first['license']);
		$this->assertSame('https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1211', $first['sourceUrl']);
		$this->assertTrue($first['directDownloadSupported']);
		$this->assertCount(3, $first['files']);
	}

	public function testIsAllowedDownloadUrlEnforcesStrictAllowlist(): void {
		$this->assertTrue(MutopiaClient::isAllowedDownloadUrl(
			'https://www.mutopiaproject.org/ftp/BeethovenLv/O2/LVB_Sonate_02no1_1/LVB_Sonate_02no1_1-a4.pdf'
		));
		$this->assertTrue(MutopiaClient::isAllowedDownloadUrl(
			'https://www.mutopiaproject.org/ftp/BeethovenLv/O2/LVB_Sonate_02no1_1/LVB_Sonate_02no1_1.mid'
		));
		$this->assertFalse(MutopiaClient::isAllowedDownloadUrl(
			'http://www.mutopiaproject.org/ftp/score.pdf'
		));
		$this->assertFalse(MutopiaClient::isAllowedDownloadUrl(
			'https://evil.example.com/score.pdf'
		));
		$this->assertFalse(MutopiaClient::isAllowedDownloadUrl(
			'https://www.mutopiaproject.org/ftp/../etc/passwd.pdf'
		));
		$this->assertFalse(MutopiaClient::isAllowedDownloadUrl(
			'https://www.mutopiaproject.org/ftp/BeethovenLv/O2/score.ly'
		));

		$this->assertTrue(MutopiaClient::isAllowedAssetUrl(
			'https://cdn.imslp.org/images/thumb/pdfs/07/ecd4da88d740bfafb7c56cce9938dda0d9684602.png'
		));
		$this->assertTrue(MutopiaClient::isAllowedAssetUrl(
			'https://imslp.org/images/lilypond/a2c6d2b70b8de63b128449a827541188.png'
		));
		$this->assertFalse(MutopiaClient::isAllowedAssetUrl(
			'https://cdn.imslp.org/images/thumb/pdfs/07/bad.pdf'
		));
	}

	public function testDownloadFileValidatesPdfMagicBytes(): void {
		$client = $this->createClient([
			'-a4.pdf' => ['status' => 200, 'body' => "%PDF-1.4\n%fake-pdf-content"],
		]);

		$downloaded = $client->downloadFile(
			'https://www.mutopiaproject.org/ftp/BeethovenLv/O2/LVB_Sonate_02no1_1/LVB_Sonate_02no1_1-a4.pdf'
		);
		$this->assertSame('LVB_Sonate_02no1_1-a4.pdf', $downloaded['fileName']);
		$this->assertSame('application/pdf', $downloaded['mimeType']);
		$this->assertStringStartsWith('%PDF-', $downloaded['bytes']);
	}

	public function testDownloadFileRejectsNonPdfBodyForPdfUrl(): void {
		$client = $this->createClient([
			'-a4.pdf' => ['status' => 200, 'body' => '<html>not a pdf</html>'],
		]);

		$this->expectException(\RuntimeException::class);
		$client->downloadFile(
			'https://www.mutopiaproject.org/ftp/BeethovenLv/O2/LVB_Sonate_02no1_1/LVB_Sonate_02no1_1-a4.pdf'
		);
	}
}

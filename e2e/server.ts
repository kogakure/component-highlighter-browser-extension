/** Serves the fixture pages; the content script only runs on http(s) pages. */
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';

const root = path.join(import.meta.dirname, 'fixtures');

createServer(async (req, res) => {
	const file = path.join(root, path.normalize(new URL(req.url ?? '/', 'http://x').pathname));
	try {
		const body = await readFile(file);
		res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(body);
	} catch {
		res.writeHead(404).end();
	}
}).listen(5577);

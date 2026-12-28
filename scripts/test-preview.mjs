// Use a private listening socket per suite. Never attach to an existing dev server.
import { preview } from 'vite';
import { readFile } from 'node:fs/promises';

export async function testPreview(){
  const html = await readFile('dist/index.html','utf8');
  const server = await preview({preview:{host:'127.0.0.1',port:0,strictPort:true},logLevel:'error'});
  const base = 'http://127.0.0.1:'+server.httpServer.address().port;
  const close = () => server.close();
  try {
    const res = await fetch(base);
    if (!res.ok || await res.text() !== html) throw Error('Preview differs from dist/index.html');
    return {base,close};
  } catch (error) {
    await close();
    throw error;
  }
}

/* GitHub's browser uploader limits individual files. Serve large engine assets
   as a streamed response assembled from standard static parts. */
(() => {
  const original = globalThis.fetch.bind(globalThis);
  const folder = new URL("./", document.currentScript.src);
  const files = new Map([
    [new URL("index.wasm", folder).pathname, {parts: ["sibir_wasm.gz"], gzip: true, mime: "application/wasm", size: 39514754}],
    [new URL("index.pck", folder).pathname, {parts: ["sibir_pack.00","sibir_pack.01","sibir_pack.02","sibir_pack.03","sibir_pack.04","sibir_pack.05"], gzip: false, mime: "application/octet-stream", size: 114463084}],
  ]);
  globalThis.fetch = (resource, options) => {
    const url = new URL(resource instanceof Request ? resource.url : resource, folder);
    const plan = url.origin === folder.origin ? files.get(url.pathname) : null;
    if (!plan) return original(resource, options);
    let part = 0, reader = null, cancelled = false;
    const abort = new AbortController();
    if (options?.signal) options.signal.addEventListener("abort", () => abort.abort(), {once:true});
    let stream = new ReadableStream({
      async pull(controller) {
        try {
          while (!cancelled) {
            if (!reader) {
              if (part === plan.parts.length) { controller.close(); return; }
              const next = await original(new URL(plan.parts[part++], folder), {signal:abort.signal});
              if (!next.ok || !next.body) throw new Error("Не загрузилась часть игры: " + next.status);
              reader = next.body.getReader();
            }
            const chunk = await reader.read();
            if (chunk.done) { reader = null; continue; }
            if (!cancelled) controller.enqueue(chunk.value);
            return;
          }
        } catch (error) { if (!cancelled) controller.error(error); }
      },
      cancel() { cancelled = true; abort.abort(); return reader?.cancel().catch(() => {}); },
    });
    if (plan.gzip) stream = stream.pipeThrough(new DecompressionStream("gzip"));
    return Promise.resolve(new Response(stream, {headers:{"Content-Type":plan.mime,"Content-Length":String(plan.size)}}));
  };
})();

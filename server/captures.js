import { mkdir, readFile, writeFile, rename, readdir, unlink } from 'node:fs/promises';
import path from 'node:path';

// Captured pixels stay on this device. Supermemory receives lesson summaries only.
export function captureStore(directory, { ttlMs = 86400000, limit = 20 } = {}) {
  const validId = id => /^[a-f0-9-]{36}$/.test(id);
  return {
    async save(job) {
      if (!directory) return;
      await mkdir(directory, { recursive: true, mode: 0o700 });
      const { controller, ...record } = job;
      const file = path.join(directory, `${job.id}.json`);
      await writeFile(file + '.tmp', JSON.stringify(record), { mode: 0o600 });
      await rename(file + '.tmp', file);
      const records = await Promise.all((await readdir(directory)).filter(name => name.endsWith('.json')).map(async name => {
        try { const value = JSON.parse(await readFile(path.join(directory, name), 'utf8')); return { name, created: value.created }; } catch { return { name, created: 0 }; }
      }));
      records.sort((a, b) => b.created - a.created);
      await Promise.all(records.filter((r, i) => i >= limit || Date.now() - r.created > ttlMs).map(r => unlink(path.join(directory, r.name)).catch(() => {})));
    },
    async read(id) {
      if (!directory || !validId(id)) return null;
      try {
        const record = JSON.parse(await readFile(path.join(directory, `${id}.json`), 'utf8'));
        if (Date.now() - record.created > ttlMs) { await this.remove(id); return null; }
        if (record.status === 'running') { record.status = 'error'; record.message = 'The local service restarted. Your captured moment is saved; draw it again.'; }
        return record;
      } catch (error) { if (error.code === 'ENOENT') return null; throw error; }
    },
    async remove(id) {
      if (directory && validId(id)) await unlink(path.join(directory, `${id}.json`)).catch(error => { if (error.code !== 'ENOENT') throw error; });
    }
  };
}

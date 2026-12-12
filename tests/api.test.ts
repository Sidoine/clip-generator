import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const testData = mkdtempSync(path.join(tmpdir(), 'frameforge-api-'));
process.env.MVS_DATA_DIR = testData;
process.env.NODE_ENV = 'test';

let client: any;
beforeAll(async () => {
  const [{ app }, supertest] = await Promise.all([import('../api/server.ts'), import('supertest')]);
  client = supertest.default(app);
});
afterAll(() => rmSync(testData, { recursive: true, force: true }));

describe('Frameforge API', () => {
  it('creates, updates, and reads a project storyboard', async () => {
    const created = await client.post('/api/projects').send({ title: 'Test clip' }).expect(200);
    expect(created.body.duration).toBeNull();
    const updated = await client.patch(`/api/projects/${created.body.id}`).send({
      scenes: [{ start: 0, end: 6, title: 'Opening' }],
    }).expect(200);
    expect(updated.body.scenes[0].title).toBe('Opening');
    const read = await client.get(`/api/projects/${created.body.id}`).expect(200);
    expect(read.body.title).toBe('Test clip');
  });

  it('returns 404 for an unknown project', async () => {
    await client.get('/api/projects/not-a-project').expect(404);
  });
});

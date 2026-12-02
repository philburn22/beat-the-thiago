const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

function createScoreStore(db, file = path.join(__dirname, 'data', 'high-scores.json')) {
  let queue = Promise.resolve();
  let ready;
  const initialize = () => ready ||= db.query(`CREATE TABLE IF NOT EXISTS high_scores (
    id BIGSERIAL PRIMARY KEY, initials VARCHAR(3) NOT NULL CHECK (initials ~ '^[A-Z0-9]{3}$'),
    score INTEGER NOT NULL CHECK (score > 0), created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`).catch(err => { ready = null; throw err; });
  const rank = rows => rows.sort((a,b) => b.score - a.score || a.created_at.localeCompare(b.created_at)).slice(0,10);
  async function read() {
    try { return JSON.parse(await fs.readFile(file, 'utf8')); }
    catch (err) { if (err.code === 'ENOENT') return []; throw err; }
  }
  return {
    async list() {
      if (db) {
        await initialize();
        return (await db.query('SELECT initials, score FROM high_scores ORDER BY score DESC, id ASC LIMIT 10')).rows;
      }
      await queue;
      return rank(await read()).map(({initials, score}) => ({initials, score}));
    },
    async add(initials, score) {
      if (typeof initials !== 'string' || !/^[A-Z0-9]{3}$/.test(initials) || !Number.isInteger(score) || score < 1 || score > 2147483647) throw new TypeError('Invalid score or initials');
      if (db) {
        await initialize();
        await db.query('INSERT INTO high_scores (initials, score) VALUES ($1, $2)', [initials, score]);
        return;
      }
      const job = queue.then(async () => {
        const rows = await read();
        rows.push({initials, score, created_at: new Date().toISOString()});
        await fs.mkdir(path.dirname(file), {recursive:true});
        const temp = file + '.' + randomUUID() + '.tmp';
        try { await fs.writeFile(temp, JSON.stringify(rank(rows), null, 2) + '\n'); await fs.rename(temp, file); }
        finally { await fs.rm(temp, {force:true}); }
      });
      queue = job.catch(() => {});
      await job;
    }
  };
}
module.exports = { createScoreStore };

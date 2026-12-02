// PostgreSQL persistence for one browser-generated player ID.
const ID = /^[a-f0-9-]{36}$/i;
const limits = { gloves: 5, luck: 4, magnet: 3 };
const items = { skin: ['skin-classic','skin-robo','skin-fire','skin-lightning'], hat: ['hat-none','hat-grad','hat-party','hat-crown'], arena: ['arena-classroom','arena-gym','arena-lab','arena-space'] };
const statKeys = ['punches','left','right','damage','hardest','kos','bestCombo'];
const integer = (v, min=0, max=2147483647) => Number.isInteger(v) && v >= min && v <= max;
function valid(s) {
  return !!s && integer(s.level,1,1000000) && integer(s.coins) && integer(s.hp,1,60+s.level*40) &&
    Object.entries(limits).every(([k,max]) => integer(s.upgrades?.[k],0,max)) &&
    statKeys.every(k => integer(s.stats?.[k])) && typeof s.greatJobShown === 'boolean' &&
    Object.entries(items).every(([type, ids]) => s.owned?.[ids[0]] === true && ids.includes(s.equipped?.[type]) && s.owned[s.equipped[type]] === true) &&
    Object.entries(s.owned || {}).every(([k,v]) => Object.values(items).flat().includes(k) && typeof v === 'boolean');
}
function registerProgression(app, db) {
  let ready;
  const init = () => ready ||= db.query(`CREATE TABLE IF NOT EXISTS player_progress (
    player_id UUID PRIMARY KEY, revision BIGINT NOT NULL CHECK (revision >= 0),
    state JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`).catch(e => { ready = null; throw e; });
  function check(req,res) {
    res.set('Cache-Control','no-store');
    if (!ID.test(req.params.id)) { res.status(400).json({error:'Invalid player ID'}); return false; }
    if (!db) { res.status(503).json({error:'Database not configured'}); return false; }
    return true;
  }
  app.get('/api/progression/:id', async (req,res) => {
    if (!check(req,res)) return;
    try { await init(); const r = await db.query('SELECT revision, state FROM player_progress WHERE player_id=$1',[req.params.id]);
      res.json(r.rows[0] || null);
    } catch(e) { console.error('Load progression:',e.message); res.status(503).json({error:'Database unavailable'}); }
  });
  app.put('/api/progression/:id', async (req,res) => {
    if (!check(req,res)) return;
    const {revision,state} = req.body || {};
    if (!Number.isSafeInteger(revision) || revision < 1 || !valid(state)) return res.status(400).json({error:'Invalid progression'});
    try { await init(); await db.query(`INSERT INTO player_progress(player_id,revision,state) VALUES($1,$2,$3)
      ON CONFLICT(player_id) DO UPDATE SET revision=EXCLUDED.revision,state=EXCLUDED.state,updated_at=NOW()
      WHERE player_progress.revision < EXCLUDED.revision`,[req.params.id,revision,JSON.stringify(state)]);
      res.json({ok:true});
    } catch(e) { console.error('Save progression:',e.message); res.status(503).json({error:'Database unavailable'}); }
  });
}
module.exports = {registerProgression, valid};

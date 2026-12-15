/**
 * Verifies Step 3 (lessons, units and unlock gating) against a running server.
 *
 *   1. Start the server first:  npm run dev
 *   2. In a SECOND terminal:    npm run verify:step3
 *
 * Expects the demo accounts to be seeded (npm run seed:users) and the learner
 * to have no progress yet. To reset and run again, in MySQL Workbench:
 *
 *     USE braillevision;
 *     DELETE FROM character_mastery;
 *     DELETE FROM lesson_progress;
 */
const B='http://localhost:4000'; let pass=0, fail=0;
const ck=(l,c,d)=>{ if(c){console.log(`  PASS  ${l}`);pass++;} else {console.log(`  FAIL  ${l}  got: ${d}`);fail++;} };
const J=async(m,p,h,b)=>{const r=await fetch(B+p,{method:m,headers:{'content-type':'application/json',...h},body:b?JSON.stringify(b):undefined});return{s:r.status,b:await r.json().catch(()=>({}))};};
(async()=>{
const hl=await J('GET','/api/health',{}); console.log('health:',hl.b.status, hl.b.recognition);
const lg=await J('POST','/api/auth/login',{},{email:'aisyah@demo.my',password:'braillevision'});

/* Stop here rather than carrying on without a token. Every later check would
   fail for the same reason, which buries the one fact that matters. */
if (!lg.b.token) {
  console.log(`\n  Could not sign in as aisyah@demo.my (HTTP ${lg.s}).`);
  console.log('  The demo accounts are missing, or have a different password.\n');
  console.log('  Fix:  npm run seed:users\n');
  process.exitCode = 1;
  return;
}
const h={authorization:`Bearer ${lg.b.token}`};
ck('logged in', true, null);

let u=(await J('GET','/api/units',h)).b.units;

// Fail clearly, not with a TypeError twenty lines later. An empty unit table
// almost always means the schema was re-run (which drops every table) without
// the curriculum seed being re-run after it.
if (!u || u.length === 0) {
  console.log('\n  FAIL  the curriculum is empty - no units were returned.\n');
  console.log('  The unit and braille_character tables have no rows. Re-running');
  console.log('  001_schema.sql drops every table, so the seed has to follow it.\n');
  console.log('  Fix:  npm run seed:curriculum');
  console.log('  (or run db/seeds/001_units_and_characters.sql in Workbench)\n');
  process.exitCode = 1;
  return;
}
const u1=u.find(x=>x.unitCode==='U1'), u2=u.find(x=>x.unitCode==='U2');
ck('five units', u.length===5, u.length);
ck('unit 1 open', u1.unlocked===true, u1.unlocked);
ck('unit 1 has 10 characters', u1.total===10, u1.total);
ck('unit 2 has a lockReason', !!u2.lockReason, u2.lockReason);
console.log('  U2 lockReason:', u2.lockReason);

const locked=await J('GET','/api/units/U2/characters',h);
ck('U2 refused with 403', locked.s===403, locked.s);
const rLocked=await J('GET','/api/characters/r',h);
ck("'r' refused while unit 2 locked", rLocked.s===403, rLocked.s);

const c1=await J('GET','/api/units/U1/characters',h);
ck('unit 1 returns 10 characters', c1.b.characters.length===10, c1.b.characters.length);
ck("'a' has tactile description", !!c1.b.characters.find(c=>c.letter==='a').tactileDescription);

for(const L of ['a','b','c','d','e','f','g','h']) await J('PUT',`/api/characters/${L}/mastery`,h,{accuracy:95});
u=(await J('GET','/api/units',h)).b.units;
const a1=u.find(x=>x.unitCode==='U1'), a2=u.find(x=>x.unitCode==='U2'), a3=u.find(x=>x.unitCode==='U3');
ck('unit 1 reads exactly 80%', a1.percent===80, a1.percent);
ck('unit 1 complete', a1.complete===true, a1.complete);
ck('unit 2 unlocked', a2.unlocked===true, a2.unlocked);
ck('unit 3 still locked', a3.unlocked===false, a3.unlocked);
const c2=await J('GET','/api/units/U2/characters',h);
ck('unit 2 now returns 10 characters', c2.b.characters.length===10, c2.b.characters.length);

const r=(await J('GET','/api/characters/r',h)).b.character;
const p=(await J('GET','/api/characters/p',h)).b.character;
console.log(`  r = ${r.dotPattern} dots ${r.dots.join(',')}  |  p = ${p.dotPattern} dots ${p.dots.join(',')}`);
ck('r is dots 1,2,3,5', r.dots.join(',')==='1,2,3,5', r.dots.join(','));
ck('p is dots 1,2,3,4', p.dots.join(',')==='1,2,3,4', p.dots.join(','));

await J('POST','/api/characters/a/progress',h,{status:'viewed'});
const done=await J('POST','/api/characters/a/progress',h,{status:'completed'});
ck('progress updates to completed', done.b.status==='completed', done.b.status);

const sm=(await J('GET','/api/me/progress',h)).b.summary;
console.log('  summary:', JSON.stringify(sm));
ck('8 mastered', sm.charactersMastered===8, sm.charactersMastered);
ck('44 total', sm.charactersTotal===44, sm.charactersTotal);
ck('1 complete / 2 open', sm.unitsComplete===1 && sm.unitsOpen===2, `${sm.unitsComplete}/${sm.unitsOpen}`);
console.log(`\n  ${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
})();

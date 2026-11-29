// Task studio-surface-military-base-meshy-auth-recovery-20261128-235333-01 (lead): ONE short, serial browser spot check of the Surface
// Run Military Base (root CLAUDE.md browser policy: the workspace lock / owned-browser cleanup of browser-env.mjs; a 10 GiB anon + shmem
// guard closes the owned browser, plus an earlier self-stop at --stop). Firefox + Mesa on this worker (its WebGL 2 path): functional
// evidence and after-views only, never hardware performance. A new campaign (networkSeed 1, Subway host) rides the cargo lift up into a
// never-realized district (district version 3), then, by QA teleport, looks at:
//   the access road and the gate (HESCO front, watchtowers, boom gate, guard booth), the helipad (pad paint, the helicopter wreck, the
//   windsock), the motor-pool hardstand (utility-truck wrecks), an armory weapon rack with its gun pickups, an ammo crate on its hand truck,
//   an armored soldier zombie, and a fog-pressure pocket beside the base (the green gas) — the HUD's pressure text with each.
//   npm run build && node tools/qa/surface-military-base-check.mjs [outDir] [--size=640x360] [--quality=low] [--lighting=off] [--stop=9.8]
import fs from 'node:fs';
import path from 'node:path';
import {launchBrowser, withBrowserLock} from './browser-env.mjs';
import {serveStatic} from './static-server.mjs';

const ARGS = process.argv.slice(2), POS = ARGS.filter(a => !a.startsWith('--'));
const opt = (k, d) => (ARGS.find(a => a.startsWith(`--${k}=`)) ?? `--${k}=${d}`).slice(k.length + 3);
const out = path.resolve(POS[0] ?? 'qa-artifacts/surface-military-base/browser');
const SIZE = opt('size', '640x360').split('x').map(Number), QUALITY = opt('quality', 'low'), LIGHTING = opt('lighting', 'off');
const NETWORK_SEED = Number(opt('network', '1')), GUARD_GIB = 10, STOP_GIB = Number(opt('stop', '9.8')), VIEWS = opt('views', 'all').split(',');
fs.mkdirSync(out, {recursive: true});
const sleep = ms => new Promise(r => setTimeout(r, ms));
const anon = () => { try { const s = fs.readFileSync('/sys/fs/cgroup/memory.stat', 'utf8'); const g = k => Number(new RegExp(`^${k} (\\d+)$`, 'm').exec(s)?.[1] ?? 0); return g('anon') + g('shmem'); } catch { return 0; } };
const gib = () => +(anon() / 1024 ** 3).toFixed(2);
const report = {started: new Date().toISOString(), size: SIZE, quality: QUALITY || 'default', lighting: LIGHTING || 'default', network: NETWORK_SEED, steps: [], shots: [], consoleErrors: [], peakGiB: 0, guard: false, stoppedAt: null};
const step = (name, data = {}) => { report.steps.push({name, gib: gib(), t: new Date().toISOString(), ...data}); console.log(name, `${gib()} GiB`, JSON.stringify(data).slice(0, 1200)); };
const headroom = name => { if (gib() >= STOP_GIB) { report.stoppedAt = name; step(`self-stop before ${name}`, {stopGib: STOP_GIB}); return false; } return true; };
const save = () => fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 2));

await withBrowserLock(async () => {
  const {server, port} = await serveStatic(path.resolve('dist/game'), {prefix: '/'});
  let browser = null;
  const guard = setInterval(() => { const b = anon(); report.peakGiB = Math.max(report.peakGiB, +(b / 1024 ** 3).toFixed(2)); if (b > GUARD_GIB * 1024 ** 3 && !report.guard) { report.guard = true; console.error('memory guard: closing the owned browser'); void browser?.close(); } }, 500);
  try {
    step('before launch');
    browser = await launchBrowser({protocolTimeout: 900000});
    const page = await browser.newPage();
    page.on('console', m => { if (m.type() === 'error' && report.consoleErrors.length < 40) report.consoleErrors.push(m.text().slice(0, 300)); });
    page.on('pageerror', e => { if (report.consoleErrors.length < 40) report.consoleErrors.push(`pageerror: ${String(e).slice(0, 300)}`); });
    await page.setViewport({width: SIZE[0], height: SIZE[1]});
    const ev = (fn, ...a) => page.evaluate(fn, ...a);
    const q = (QUALITY ? `&quality=${QUALITY}` : '') + (LIGHTING ? `&lighting=${LIGHTING}` : '');
    const t0 = Date.now();
    await page.goto(`http://127.0.0.1:${port}/index.html?qa=1&qaPrebuild=0&menuScene=0${q}`);
    let booted = false;
    for (let i = 0; i < 300 && !booted && !report.guard; i++) { booted = await ev(() => !!window.__game?.pickups && !!window.__LL).catch(() => false); if (!booted) await sleep(1000); }
    step('booted', {booted, seconds: (Date.now() - t0) / 1000, backend: await ev(() => window.__game?.renderer?.backend?.isWebGPUBackend ? 'webgpu' : 'webgl2').catch(e => String(e))});
    if (!booted) throw new Error('game did not boot');
    const waitState = async (want, capS) => { const r0 = Date.now(); while (Date.now() - r0 < capS * 1000 && !report.guard) { if (await ev(w => window.__game.state === w, want).catch(() => false)) return true; await sleep(1000); } return false; };
    const frames = async n => { await ev(k => new Promise(res => { let i = 0; const f = () => (++i >= k ? res(null) : requestAnimationFrame(f)); requestAnimationFrame(f); }), n).catch(() => {}); };
    const drawStats = () => ev(() => new Promise(res => { const inf = window.__game.renderer.info, orig = inf.update; let draws = 0, tris = 0;
      inf.update = function (o, c, n) { draws++; tris += c / 3 * n; return orig.call(this, o, c, n); };
      requestAnimationFrame(() => { inf.update = orig; res({draws, tris: Math.round(tris)}); });
    })).catch(e => String(e));
    // (harness only: the QA route stands among armored zombies and in the gas on purpose; hp is reset before each pose so a later view is
    // not the death screen — recorded in the report, never a game change)
    const heal = () => ev(() => { const p = window.__game.player; const was = p.hp; if (p.alive) p.hp = 100; return was; }).catch(() => null);
    const hudText = () => ev(() => { const f = window.__LL.surfaceFog?.(); return f && {field: f.fieldAtPlayer, atEye: f.pressureAtEye, dps: f.dps, high: f.high, protected: f.protected}; }).catch(e => String(e));
    const face = (x, z, tx, tz, ty = 1.6) => ev(a => { window.__LL.teleport(a.x, a.z, Math.atan2(-(a.tx - a.x), -(a.tz - a.z))); window.__LL.lookAt?.(a.tx, a.ty, a.tz); }, {x, z, tx, tz, ty});
    const shot = async (name, note, extra = {}) => {
      if (report.guard) return;
      await sleep(400);
      const file = path.join(out, `${String(report.shots.length + 1).padStart(2, '0')}-${name}.png`);
      await page.screenshot({path: file});
      const pos = await ev(() => { const g = window.__game; return {x: +g.player.x.toFixed(1), y: +g.player.y.toFixed(2), z: +g.player.z.toFixed(1), hp: g.player.hp, exposure: g.gas?.exposure ? {...g.gas.exposure} : null}; }).catch(e => String(e));
      report.shots.push({name, file: path.basename(file), note, gib: gib(), draws: await drawStats(), hud: await hudText(), pos, ...extra});
      step(`shot ${name}`, {note});
      save();
    };
    const pose = async (name, note, x, z, tx, tz, ty, extra) => {
      if (!VIEWS.includes('all') && !VIEWS.includes(name)) return false;
      if (!headroom(name)) return false;
      await heal(); await face(x, z, tx, tz, ty); await frames(45); await heal();
      await shot(name, note, extra);
      return true;
    };

    if (!headroom('new campaign')) return;
    const t1 = Date.now();
    await ev(seed => { window.__srNewGame = null; void window.__game.newCampaign(1, {overwrite: true, networkSeed: seed, dev: {level: 'subway'}}).then(r => { window.__srNewGame = r; }, e => { window.__srNewGame = {ok: false, error: String(e)}; }); }, NETWORK_SEED);
    const playing = await waitState('playing', 900);
    step('station playing', {playing, seconds: (Date.now() - t1) / 1000, newGame: await ev(() => window.__srNewGame).catch(e => String(e)),
      access: await ev(() => { const a = window.__game.layout.surfaceAccess; return a && {v: a.v, kind: a.kind}; }).catch(e => String(e))});
    if (!playing) throw new Error('station never reached playing');
    await frames(30);
    if (!headroom('ride up')) return;
    step('lift go', {ok: await ev(() => window.__LL.surface.liftGo())});
    await frames(5);
    const t2 = Date.now();
    const up = await ev(() => window.__LL.surface.cross('up')).catch(e => ({ok: false, error: String(e)}));
    step('rode up', {up, seconds: (Date.now() - t2) / 1000, state: await ev(() => window.__game.state).catch(e => String(e))});
    if (!up?.ok) throw new Error(`ride up failed: ${JSON.stringify(up)}`);
    await waitState('playing', 300);
    // (tent-first staging, PR #151: the up-crossing releases into the STAGED tent while the street is still being built behind the held
    // flap — wait for the swap to the district's real tent and the flap's release before any view leaves the tent)
    const waitFor = async (fn, capS) => { const r0 = Date.now(); while (Date.now() - r0 < capS * 1000 && !report.guard) { if (await ev(fn).catch(() => false)) return true; await sleep(1000); } return false; };
    const tSwap = Date.now();
    const swapped = await waitFor(() => !window.__game.surfaceTentShell && !window.__game.transitGap, 1500);
    const released = await waitFor(() => window.__game.surfaceTentStage?.phase === 'idle', 1500);
    step('street built and released', {swapped, released, waitedS: (Date.now() - tSwap) / 1000, stage: await ev(() => window.__LL.surfaceTentStage()).catch(e => String(e)),
      build: await ev(() => { const b = window.__game.journeyBuildStats; return b && {workMs: Math.round(b.workMs), steps: b.steps, last: Object.keys(b.stages).slice(-2)}; }).catch(e => String(e))});
    if (!swapped || !released) throw new Error('the district street never finished building');
    await frames(60);
    step('district draws (arrival)', await drawStats());
    const S = await ev(() => { const L = window.__game.layout, s = L.surface, b = s?.base; if (!b) return {v: s?.v ?? null, base: null};
      const props = L.props.map((p, i) => ({i, kind: p.kind, x: p.x, z: p.z, y: p.y ?? 0, rot: p.rot ?? 0})).filter(p => /^sr(Hesco|Watchtower|BoomGate|GuardBooth|WeaponRack|BunkBed|Windsock|HeliWreck|WreckHumvee|Flagpole)$/.test(p.kind));
      return {v: s.v, name: b.name, side: b.side, gate: b.gate, fence: b.fence, loading: b.loading, helipad: b.helipad, crates: b.crates, road: s.streets.find(t => t.id === b.road[0]),
        zones: b.zones.map(z => ({role: z.role, name: z.name, rect: z.rect})), boundary: s.boundary, props,
        finds: b.finds.map(i => ({i, itemId: L.pickups[i].itemId, x: L.pickups[i].x, y: L.pickups[i].y, z: L.pickups[i].z})), armored: b.armored.length}; });
    fs.writeFileSync(path.join(out, 'base.json'), JSON.stringify(S, null, 1));
    step('the district', {v: S.v, name: S.name, side: S.side, armored: S.armored, props: S.props?.length});
    if (!S.base && !S.name) throw new Error(`no base in this district (v ${S.v})`);

    // the road's axis toward the gate (the road's far end from the gate is the city end)
    const R = S.road, G = S.gate;
    const dA = Math.hypot(R.ax - G.x, R.az - G.z), dB = Math.hypot(R.bx - G.x, R.bz - G.z);
    const city = dA > dB ? {x: R.ax, z: R.az} : {x: R.bx, z: R.bz};
    const ux = (G.x - city.x) / Math.hypot(G.x - city.x, G.z - city.z), uz = (G.z - city.z) / Math.hypot(G.x - city.x, G.z - city.z);
    await pose('road-approach', 'the access road ~45 m out, facing the gate: HESCO front, watchtowers, gate dressing, restricted boards', G.x - ux * 45, G.z - uz * 45, G.x, G.z, 2.5);
    const boom = S.props.find(p => p.kind === 'srBoomGate') ?? G;
    await pose('gate', 'the vehicle gate ~8 m out, aimed at the boom gate: Meshy boom gate + guard booth, HESCO units, boards', G.x - ux * 8 + (boom.x - G.x) * 0.5, G.z - uz * 8 + (boom.z - G.z) * 0.5, boom.x, boom.z, 1.0);
    const tower = S.props.find(p => p.kind === 'srWatchtower');
    if (tower) await pose('watchtower', 'a corner watchtower (Meshy) from ~10 m', tower.x - ux * 10, tower.z - uz * 10, tower.x, tower.z, 4.5);
    const heli = S.props.find(p => p.kind === 'srHeliWreck'), pad = S.helipad;
    if (heli && pad) { const hd = Math.hypot(pad.x - heli.x, pad.z - heli.z) || 1;
      await pose('helipad', 'from the helipad marking ~6 m past its centre, facing the helicopter wreck beside the pad', pad.x + (pad.x - heli.x) / hd * 6, pad.z + (pad.z - heli.z) / hd * 6, heli.x, heli.z, 1.5); }
    const hum = S.props.find(p => p.kind === 'srWreckHumvee');
    if (hum) await pose('hardstand', 'the motor-pool hardstand: the utility-truck wreck among the army trucks', hum.x + 7, hum.z + 7, hum.x, hum.z, 1.2);
    const rackFind = S.finds.find(f => f.itemId === 'barrage') ?? S.finds[0];
    if (rackFind) {
      const rack = S.props.filter(p => p.kind === 'srWeaponRack').sort((a, b) => Math.hypot(a.x - rackFind.x, a.z - rackFind.z) - Math.hypot(b.x - rackFind.x, b.z - rackFind.z))[0];
      const fx = rack ? -Math.sin(rack.rot) : 0, fz = rack ? -Math.cos(rack.rot) : 1;
      // stand in front of the rack (its front = local +Z rotated by rot)
      const sx = rack ? rack.x + Math.sin(rack.rot) * 1.9 : rackFind.x + 1.5, sz = rack ? rack.z + Math.cos(rack.rot) * 1.9 : rackFind.z;
      // (the vault is unlit: the flashlight on for this view, key F as a player would)
      if (VIEWS.includes('all') || VIEWS.includes('armory-rack')) { await page.keyboard.press('KeyF'); await frames(5); }
      await pose('armory-rack', `an armory weapon rack (Meshy) with the ${rackFind.itemId} pickup on its shelf (flashlight on)`, sx, sz, rack?.x ?? rackFind.x, rack?.z ?? rackFind.z, (rackFind.y ?? 0) + 0.6, {rack, find: rackFind, fx, fz});
    }
    const crate = S.crates?.[0];
    if (crate) await pose('ammo-crate', `an ammo crate (Meshy body on the hand truck), table ${crate.table}`, crate.pose.x + 1.6, crate.pose.z + 1.2, crate.pose.x, crate.pose.z, 0.5);
    const z = await ev(() => { const g = window.__game, p = g.player; const a = g.zombies.filter(e => e.armor && e.brain.alive !== false).map(e => ({x: e.brain.x, z: e.brain.z, d: Math.hypot(e.brain.x - p.x, e.brain.z - p.z)})).sort((a, b) => a.d - b.d); return a[0] ?? null; }).catch(e => String(e));
    if (z && typeof z === 'object') await pose('armored-zombie', 'the nearest armored soldier zombie (Meshy helmet + plate carrier) from ~4 m', z.x + 3, z.z + 2.5, z.x, z.z, 1.4);
    // the fog: from the access road, step sideways (perpendicular to the road) until the pressure field reads ~0.3 on still-walkable ground,
    // then look further out across the pocket beside the road (the SAME field draws the green fog: surfaceFogAt = fogPressureAt)
    const g = await ev(a => { const L = window.__LL, out = [];
      const mx = (a.R.ax + a.R.bx) / 2, mz = (a.R.az + a.R.bz) / 2, len = Math.hypot(a.R.bx - a.R.ax, a.R.bz - a.R.az);
      const nx = -(a.R.bz - a.R.az) / len, nz = (a.R.bx - a.R.ax) / len;
      for (const sgn of [1, -1]) for (let d = 2; d <= 60; d += 1) { const x = mx + nx * sgn * d, z = mz + nz * sgn * d, p = L.surfaceFogAt(x, z);
        if (p >= 0.3) { const sn = window.__game.snap(x, z, 0); if (sn && Math.hypot(sn[0] - x, sn[1] - z) < 1.5) { out.push({x, z, p, tx: x + nx * sgn * 30, tz: z + nz * sgn * 30, pt: L.surfaceFogAt(x + nx * sgn * 30, z + nz * sgn * 30)}); break; } } }
      return out; }, {R}).catch(e => String(e));
    step('gas pocket search', {g});
    if (Array.isArray(g) && g[0]) await pose('gas-pocket', `beside the access road at pressure ${g[0].p.toFixed(2)}, looking out across the pocket (pressure ${g[0].pt.toFixed(2)} 30 m on): the green fog`, g[0].x, g[0].z, g[0].tx, g[0].tz, 1.4, {pocket: g[0]});
    step('district draws (end)', await drawStats());
  } catch (e) {
    step('error', {error: String(e).slice(0, 600)});
  } finally {
    clearInterval(guard);
    save();
    try { await browser?.close(); } catch { /* already closed */ }
    server.close();
    step('closed', {peakGiB: report.peakGiB, guard: report.guard});
    save();
  }
});

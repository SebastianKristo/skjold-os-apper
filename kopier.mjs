// Kopierer de ferdige Android-appene fra skjold hit, én utgivelse per app, og lager Torgets katalog på nytt.
// Bygger ingenting. Hver APK kontrolleres mot sjekksummen i katalogen til skjold før den legges ut.
//
// Bruk: node kopier.mjs [app]        (uten app: alle)
// Trenger gh med GH_TOKEN. Navnet på repoet leses fra GITHUB_REPOSITORY, så det tåler å bytte navn.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, createReadStream, createWriteStream, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export const KILDE = 'https://github.com/SebastianKristo/skjold/releases/download/';
const TORGET = 'torget';   // utgivelsen med Torget, katalog.json og ikonene

export const filnavn = adresse => decodeURIComponent(new URL(adresse).pathname.split('/').pop());

/** Appene som skal hit: har APK fra skjold, gyldig sjekksum og er ikke utelatt. */
export const velg = (apper, utelat) => apper.filter(a =>
  !utelat[a.id] && !a.kommer && a.apk?.startsWith(KILDE) && /^[a-f0-9]{64}$/.test(a.sha256 || '') && /^[a-z0-9-]+$/.test(a.id));

/** Samme oppføring, men med APK, ikon og side herfra. Tidligere utgaver ligger fortsatt i arkivet til skjold. */
export function flytt(app, repo) {
  const ut = `https://github.com/${repo}/releases/download`;
  const { kilde, ...rest } = app;
  return { ...rest,
    apk: `${ut}/${app.id}/${filnavn(app.apk)}`,
    side: `https://github.com/${repo}/releases/tag/${app.id}`,
    ...(app.ikon ? { ikon: `${ut}/${TORGET}/${filnavn(app.ikon)}` } : {}) };
}

async function hent(adresse, fil) {
  for (let forsøk = 1; ; forsøk++) {
    try {
      const r = await fetch(adresse, { signal: AbortSignal.timeout(300000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      await pipeline(Readable.fromWeb(r.body), createWriteStream(fil));
      return;
    } catch (e) { if (forsøk === 3) throw e; await new Promise(f => setTimeout(f, forsøk * 5000)); }
  }
}
async function sjekksum(fil) {
  const h = createHash('sha256');
  await pipeline(createReadStream(fil), h);
  return h.digest('hex');
}

async function kjør(bare) {
  const repo = process.env.GITHUB_REPOSITORY;
  if (!repo) throw new Error('GITHUB_REPOSITORY mangler');
  const gh = (...a) => execFileSync('gh', [...a, '--repo', repo], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const finnes = merke => { try { return JSON.parse(gh('release', 'view', merke, '--json', 'assets')).assets.map(a => a.name); } catch { return null; } };
  const linje = t => { console.log(t); if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `- ${t}\n`); };

  const utelat = JSON.parse(readFileSync(new URL('utelat.json', import.meta.url), 'utf8'));
  const mappe = mkdtempSync(join(tmpdir(), 'apper-'));
  const kilde = await (await fetch(KILDE + 'butikk-latest/katalog.json')).json();
  const apper = velg(kilde.apper, utelat);
  if (bare && !apper.some(a => a.id === bare)) throw new Error(`Ukjent app: ${bare}`);

  // Det som alt ligger her, fra forrige kjøring.
  let før = {};
  try {
    gh('release', 'download', TORGET, '--pattern', 'katalog.json', '--dir', mappe);
    før = Object.fromEntries(JSON.parse(readFileSync(join(mappe, 'katalog.json'), 'utf8')).apper.map(a => [a.id, a]));
  } catch { /* første gang */ }

  const ut = [];
  let feil = 0;
  for (const app of apper) {
    const navn = filnavn(app.apk), ny = flytt(app, repo), filer = finnes(app.id);
    const har = filer?.includes(navn) && før[app.id]?.sha256 === app.sha256;
    if (har || (bare && bare !== app.id)) {
      if (har) { ut.push(ny); linje(`${app.navn} ${app.versjon}: uendret`); }
      else if (filer?.includes(navn) && før[app.id]) ut.push(flytt({ ...før[app.id], apk: app.apk, ikon: app.ikon }, repo));
      continue;
    }
    const fil = join(mappe, navn);
    try {
      await hent(app.apk, fil);
      const sum = await sjekksum(fil);
      if (sum !== app.sha256) throw new Error('sjekksummen stemmer ikke');
      const tittel = `${app.navn} ${app.versjon}`;
      const tekst = join(mappe, 'tekst.md');
      writeFileSync(tekst, `${app.beskrivelse}\n\n${app.endringer ? `**Nytt:** ${app.endringer}\n\n` : ''}Android. Last ned \`${navn}\`, eller installer fra Skjold Torget.\n\nSHA-256: \`${app.sha256}\`\n`);
      const nyest = `--latest=${app.id === TORGET}`;
      if (filer) gh('release', 'edit', app.id, '--title', tittel, '--notes-file', tekst, nyest);
      else gh('release', 'create', app.id, '--title', tittel, '--notes-file', tekst, nyest);
      gh('release', 'upload', app.id, fil, '--clobber');
      ut.push(ny);
      linje(`${tittel}: kopiert`);
    } catch (e) {
      feil++;
      linje(`${app.navn} ${app.versjon}: FEIL, ${e.stderr || e.message}`);
      // Den forrige utgaven kan ha blitt erstattet, så appen tas ikke med før neste vellykkede kjøring.
    } finally { rmSync(fil, { force: true }); }
  }

  const ikoner = [...new Set(kilde.apper.filter(a => ut.some(u => u.id === a.id) && a.ikon?.startsWith(KILDE)).map(a => a.ikon))];
  const filer = [];
  for (const i of ikoner) { const f = join(mappe, filnavn(i)); await hent(i, f); filer.push(f); }
  const katalog = join(mappe, 'katalog.json');
  writeFileSync(katalog, JSON.stringify({ format: 1, laget: new Date().toISOString(), repo, apper: ut }, null, 1) + '\n');
  if (!finnes(TORGET)) throw new Error('Utgivelsen for Torget mangler');
  gh('release', 'upload', TORGET, ...filer, '--clobber');
  gh('release', 'upload', TORGET, katalog, '--clobber');
  for (const [id, grunn] of Object.entries(utelat)) linje(`${id}: ikke med, ${grunn}`);
  linje(`Katalogen har ${ut.length} apper`);
  rmSync(mappe, { recursive: true, force: true });
  if (feil) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const app = process.argv[2];
  await kjør(app && app !== 'alle' ? app : '');
}

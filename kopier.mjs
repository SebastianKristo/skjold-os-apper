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

const gyldig = a => !a.kommer && a.apk?.startsWith(KILDE) && /^[a-f0-9]{64}$/.test(a.sha256 || '') && /^[a-z0-9-]+$/.test(a.id);

/** Appene som skal hit: har APK fra skjold, gyldig sjekksum og er ikke utelatt. */
export const velg = (apper, utelat) => apper.filter(a => gyldig(a) && !utelat[a.id]);

/** Hele katalogen, i samme rekkefølge som i skjold. Apper som ikke ligger her, peker fortsatt til skjold. */
export const settSammen = (apper, her, repo) => apper.filter(gyldig).map(a => {
  if (her.has(a.id)) return flytt(a, repo);
  const { kilde, ...rest } = a;
  return rest;
});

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
  const gh = (...a) => execFileSync('gh', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const utgivelse = (...a) => gh('release', ...a, '--repo', repo);
  // Filene i en utgivelse med sjekksum, eller null hvis utgivelsen ikke finnes. Andre feil stopper kjøringen.
  const filer = merke => {
    try {
      return new Map(JSON.parse(gh('api', `repos/${repo}/releases/tags/${merke}`)).assets.map(a => [a.name, a.digest]));
    } catch (e) { if (/HTTP 404/.test(e.stderr || '')) return null; throw e; }
  };
  const linje = t => { console.log(t); if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `- ${t}\n`); };

  const utelat = JSON.parse(readFileSync(new URL('utelat.json', import.meta.url), 'utf8'));
  const mappe = mkdtempSync(join(tmpdir(), 'apper-'));
  const kildefil = join(mappe, 'kilde.json');
  await hent(KILDE + 'butikk-latest/katalog.json', kildefil);
  const kilde = JSON.parse(readFileSync(kildefil, 'utf8'));
  const apper = velg(kilde.apper, utelat);
  if (!apper.some(a => a.id === TORGET)) throw new Error('Torget mangler i katalogen til skjold');
  if (bare && !apper.some(a => a.id === bare)) throw new Error(`Ukjent app: ${bare}`);

  // Hvilke apper som alt ligger her i riktig utgave.
  const før = new Map(apper.map(a => [a.id, filer(a.id)]));
  const her = new Set(apper.filter(a => før.get(a.id)?.get(filnavn(a.apk)) === `sha256:${a.sha256}`).map(a => a.id));

  const katalog = join(mappe, 'katalog.json');
  let sist = '';
  try {
    utgivelse('download', TORGET, '--pattern', 'katalog.json', '--dir', mappe);
    sist = JSON.stringify(JSON.parse(readFileSync(katalog, 'utf8')).apper);
  } catch { /* første gang */ }
  const publiser = () => {
    const ut = settSammen(kilde.apper, her, repo);
    if (JSON.stringify(ut) === sist) return;
    writeFileSync(katalog, JSON.stringify({ format: 1, laget: new Date().toISOString(), repo, apper: ut }, null, 1) + '\n');
    utgivelse('upload', TORGET, katalog, '--clobber');
    sist = JSON.stringify(ut);
  };

  // Ikonene først, så katalogen aldri peker på et ikon som mangler.
  const ikoner = async () => {
    const har = filer(TORGET);
    for (const i of new Set(apper.filter(a => a.ikon?.startsWith(KILDE)).map(a => a.ikon))) {
      const f = join(mappe, filnavn(i));
      await hent(i, f);
      if (har?.get(filnavn(i)) !== `sha256:${await sjekksum(f)}`) utgivelse('upload', TORGET, f, '--clobber');
    }
  };

  let feil = 0;
  if (før.get(TORGET)) await ikoner();
  // Mens en app byttes ut, peker katalogen til skjold for den. Slik stemmer sjekksummen hele tiden.
  if (før.get(TORGET)) publiser();
  for (const app of apper) {
    if (her.has(app.id)) { linje(`${app.navn} ${app.versjon}: uendret`); continue; }
    if (bare && bare !== app.id) continue;
    const navn = filnavn(app.apk), fil = join(mappe, navn);
    try {
      await hent(app.apk, fil);
      if (await sjekksum(fil) !== app.sha256) throw new Error('sjekksummen stemmer ikke');
      const tittel = `${app.navn} ${app.versjon}`;
      const tekst = join(mappe, 'tekst.md');
      writeFileSync(tekst, `${app.beskrivelse}\n\n${app.endringer ? `**Nytt:** ${app.endringer}\n\n` : ''}Android. Last ned \`${navn}\`, eller installer fra Skjold Torget.\n\nSHA-256: \`${app.sha256}\`\n`);
      const nyest = `--latest=${app.id === TORGET}`;
      utgivelse(før.get(app.id) ? 'edit' : 'create', app.id, '--title', tittel, '--notes-file', tekst, nyest);
      utgivelse('upload', app.id, fil, '--clobber');
      her.add(app.id);
      if (app.id === TORGET && !før.get(TORGET)) await ikoner();
      publiser();
      linje(`${tittel}: kopiert`);
    } catch (e) {
      feil++;
      linje(`${app.navn} ${app.versjon}: FEIL, katalogen peker til skjold. ${e.stderr || e.message}`);
    } finally { rmSync(fil, { force: true }); }
  }
  for (const [id, grunn] of Object.entries(utelat)) linje(`${id}: ikke kopiert (${grunn}), katalogen peker til skjold`);
  linje(`Katalogen har ${JSON.parse(sist).length} apper`);
  rmSync(mappe, { recursive: true, force: true });
  if (feil) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const app = process.argv[2];
  await kjør(app && app !== 'alle' ? app : '');
}

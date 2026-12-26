import test from 'node:test';
import assert from 'node:assert/strict';
import { KILDE, flytt, settSammen, velg } from './kopier.mjs';

const app = { id: 'musikk', navn: 'Skjold Musikk', versjon: '1.0', sha256: 'a'.repeat(64), sertifikat: 'b'.repeat(64),
  apk: KILDE + 'musikk-android-latest/SkjoldMusikk.apk', ikon: KILDE + 'butikk-latest/ikon-musikk.png', kilde: { id: 1 },
  historikk: [{ apk: KILDE + 'torget-arkiv-2026-12/musikk-1.apk' }] };

test('velger bare apper med APK fra skjold og gyldig sjekksum', () => {
  assert.deepEqual(velg([app], {}).map(a => a.id), ['musikk']);
  assert.equal(velg([app], { musikk: 'venter' }).length, 0);
  assert.equal(velg([{ ...app, sha256: '' }, { ...app, kommer: true }, { ...app, apk: 'https://example.org/a.apk' }, { ...app, id: '../x' }], {}).length, 0);
});
test('peker på dette repoet og beholder sjekksum, sertifikat og historikk', () => {
  const n = flytt(app, 'eier/apper');
  assert.equal(n.apk, 'https://github.com/eier/apper/releases/download/musikk/SkjoldMusikk.apk');
  assert.equal(n.ikon, 'https://github.com/eier/apper/releases/download/torget/ikon-musikk.png');
  assert.equal(n.side, 'https://github.com/eier/apper/releases/tag/musikk');
  assert.equal(n.sha256, app.sha256);
  assert.equal(n.sertifikat, app.sertifikat);
  assert.deepEqual(n.historikk, app.historikk);
  assert.equal('kilde' in n, false);
});
test('katalogen har alle appene, og de som ikke ligger her, peker til skjold', () => {
  const k = { ...app, id: 'kalender', apk: KILDE + 'lab-android-latest/SkjoldKalender.apk' };
  const ut = settSammen([app, k, { ...app, id: 'senere', kommer: true }], new Set(['musikk']), 'eier/apper');
  assert.deepEqual(ut.map(a => a.id), ['musikk', 'kalender']);
  assert.match(ut[0].apk, /eier\/apper/);
  assert.equal(ut[1].apk, k.apk);
  assert.equal(ut[1].ikon, k.ikon);
  assert.equal('kilde' in ut[1], false);
});

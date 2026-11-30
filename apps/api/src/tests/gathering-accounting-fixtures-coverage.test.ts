import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import {
  ACCOUNTING_FIXTURE_IDS,
  ACCOUNTING_SYNTHETIC_FIXTURES,
  DESIGN_SECTION_4_9_ROWS,
  DOUBLE_COUNTING_RISK_COVERAGE,
} from './fixtures/accounting.js';

const REPO_ROOT = join(import.meta.dirname, '../../../..');
const API_TESTS = join(import.meta.dirname);
const DOMAIN_TESTS = join(REPO_ROOT, 'packages/gathering-domain/src');

function listSources(dir: string, suffix: string): string[] {
  return readdirSync(dir)
    .filter((name) => name.endsWith(suffix))
    .map((name) => join(dir, name));
}

function rel(path: string) {
  return relative(REPO_ROOT, path).replace(/\\/g, '/');
}

function loadTestBodies(): { path: string; text: string }[] {
  const api = listSources(API_TESTS, '.test.ts').map((path) => ({
    path: rel(path),
    text: readFileSync(path, 'utf8'),
  }));
  const domain = listSources(DOMAIN_TESTS, '.test.ts').map((path) => ({
    path: rel(path),
    text: readFileSync(path, 'utf8'),
  }));
  return [...api, ...domain];
}

function fixtureMentioned(text: string, id: string): boolean {
  if (id === 'P') {
    return /\bit\(\s*['`]P[:：]/.test(text) || /속성 테스트 P/.test(text) || /presentYearTotals.*200/.test(text);
  }
  const pattern = new RegExp(`\\bit\\(\\s*['\`]${id}[:：·]`);
  return pattern.test(text);
}

describe('홈·회계 합성 픽스처 커버리지 (HA-13)', () => {
  const sources = loadTestBodies();
  const merged = sources.map((s) => s.text).join('\n');

  it('공용 픽스처 모듈 ACCOUNTING_SYNTHETIC_FIXTURES 가 S1·S5·P 기대값을 고정한다', () => {
    expect(ACCOUNTING_SYNTHETIC_FIXTURES.S1.totals.balanceWon).toBe(140_000);
    expect(ACCOUNTING_SYNTHETIC_FIXTURES.S5.summary.valueWon).toBe(300_000);
    expect(ACCOUNTING_SYNTHETIC_FIXTURES.P.caseCount).toBe(200);
  });

  it.each(ACCOUNTING_FIXTURE_IDS.map((id) => [id]))('%s 픽스처를 실행하는 it(...) 가 존재한다', (id) => {
    const hits = sources.filter((source) => fixtureMentioned(source.text, id));
    expect(hits.length, `${id} 미발견 — ${hits.map((h) => h.path).join(', ')}`).toBeGreaterThan(0);
  });

  it('HA-05·06·07 API 테스트가 공용 픽스처 모듈을 import 한다', () => {
    for (const file of [
      'apps/api/src/tests/gathering-sponsorships.test.ts',
      'apps/api/src/tests/gathering-ledger-present.test.ts',
      'apps/api/src/tests/gathering-home-summary.test.ts',
    ]) {
      const text = readFileSync(join(REPO_ROOT, file), 'utf8');
      expect(text, file).toMatch(/from '\.\/fixtures\/accounting\.js'/);
    }
  });

  it.each(DESIGN_SECTION_4_9_ROWS.map((row) => [row.no, row.title, row.fixtureIds, row.testFileHints] as const))(
    '§4.9 #%s %s',
    (no, _title, fixtureIds, hints) => {
      for (const id of fixtureIds) {
        expect(fixtureMentioned(merged, id), `§4.9 ${no} → ${id}`).toBe(true);
      }
      const fileHit = hints.some((hint) => sources.some((s) => s.path.includes(hint)));
      expect(fileHit, `§4.9 ${no} 파일 힌트 ${hints.join(', ')}`).toBe(true);
    },
  );

  it.each(DOUBLE_COUNTING_RISK_COVERAGE.map((row) => [row.risk, row.topic, row.testFileHints] as const))(
    '§2 위험 %s %s — 테스트 파일 존재',
    (_risk, _topic, hints) => {
      const hit = hints.some((hint) => sources.some((s) => s.path.includes(hint)));
      expect(hit).toBe(true);
    },
  );
});
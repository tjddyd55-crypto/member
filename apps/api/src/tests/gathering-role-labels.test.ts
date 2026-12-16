import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROLE_LABEL } from '../../../gathering-mobile/src/copy';
import {
  LOCAL_BOARD_LABEL,
  LOCAL_POSITION_LABEL,
  LOCAL_ROLE_LABEL,
  localRoleLabel,
} from '../../../gathering-mobile/src/features/local/local-labels';

const root = resolve(__dirname, '../../..');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (name === 'node_modules') return [];
    if (statSync(path).isDirectory()) return files(path);
    return /\.(tsx?|ts)$/.test(name) ? [path] : [];
  });
}

describe('D-23 모임·로컬 명칭 분리 (표시명만)', () => {
  it('일반 모임 역할 표시명은 집행부·협의회장·총무·재무이고 식별자는 그대로다', () => {
    expect(ROLE_LABEL).toEqual({
      PRESIDENT: '협의회장',
      SECRETARY: '총무',
      TREASURER: '재무',
      EXECUTIVE: '집행부',
      MEMBER: '일반 회원',
    });
  });

  it('모임 앱 화면과 관리자 웹에 회장단이라는 표현이 로컬 명칭 모듈 밖에서 노출되지 않는다', () => {
    const scanned = [
      ...files(join(root, 'gathering-mobile/app')),
      ...files(join(root, 'gathering-mobile/src')),
      ...files(join(root, 'gathering-admin/src')),
    ].filter((path) => !path.includes(join('src', 'features', 'local')));
    const offenders = scanned.filter((path) => readFileSync(path, 'utf8').includes('회장단'));
    expect(offenders).toEqual([]);
  });

  it('관리자 웹 모임 화면은 회장 대신 협의회장으로 표시한다', () => {
    const screens = readFileSync(join(root, 'gathering-admin/src/screens.tsx'), 'utf8');
    expect(screens).toContain('현재 협의회장');
    expect(screens).not.toMatch(/현재 회장|생성자\/회장/);
  });

  it('로컬 명칭은 회장단·회장·사무국장·임원이고 역할 식별자(MembershipRole)를 바꾸지 않는다', () => {
    expect(LOCAL_BOARD_LABEL).toBe('회장단');
    expect(Object.values(LOCAL_POSITION_LABEL)).toEqual(['회장', '사무국장', '임원']);
    expect(Object.keys(LOCAL_ROLE_LABEL).sort()).toEqual(['LOCAL_ADMIN', 'LOCAL_OWNER', 'MEMBER']);
    expect(localRoleLabel('UNKNOWN')).toBe('회원');
    const schema = readFileSync(join(root, '../prisma/schema.prisma'), 'utf8');
    expect(schema).toMatch(/enum MembershipRole \{\s*MEMBER\s*LOCAL_ADMIN\s*LOCAL_OWNER\s*\}/);
  });
});

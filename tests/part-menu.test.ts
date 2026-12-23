import { test } from 'node:test';
import assert from 'node:assert/strict';
import { categories } from '../lib/concept.ts';
import { defaultBuild } from '../lib/desktop-build.ts';
import {
  branches,
  levelIds,
  systemRoots,
  type LevelId,
} from '../lib/levels.ts';
import {
  caseSystem,
  fittedName,
  installedLevels,
  makerTag,
  products,
  rowSystem,
  systemsIn,
} from '../lib/part-menu.ts';

const row = (label: string, system: LevelId = 'pc') =>
  branches(system).find((branch) => branch.label === label)!;

void test('every scale is a step inside exactly one product', () => {
  for (const system of systemRoots)
    for (const branch of branches(system))
      assert.deepEqual(
        products(branch).flatMap((p) => p.levels),
        branch.levels,
        branch.label,
      );
  assert.deepEqual(
    products(row('GPU')).map((p) => p.name),
    ['RTX 5090', 'RX 9070 XT', 'Arc B580', 'RTX 5060 Ti', 'RTX 5060'],
  );
  assert.deepEqual(
    products(row('Cooling')).map((p) => p.levels),
    [['fan'], ['cooler'], ['liquid']],
  );
  assert.equal(products(row('Memory', 'legion')).length, 1);
});

void test('on the whole machine every system has exactly one eye', () => {
  for (const system of systemRoots) {
    const eyes = branches(system).flatMap((b) => rowSystem(b) ?? []);
    assert.deepEqual(
      categories.filter((c) => [...eyes, caseSystem].includes(c)),
      systemsIn(system),
      system,
    );
    assert.equal(new Set(eyes).size, eyes.length, system);
    assert.ok(!eyes.includes(caseSystem), system);
  }
  assert.equal(rowSystem(row('Memory')), null);
  assert.equal(rowSystem(row('GPU')), 'Graphics');
  // A notebook's processors are on its board; the Graphics piece is the panel.
  assert.equal(rowSystem(row('Graphics', 'legion')), null);
  assert.equal(rowSystem(row('Display', 'legion')), 'Graphics');
});

void test('a row names the part the build put there', () => {
  assert.equal(fittedName(row('Motherboard'), defaultBuild), 'ASUS X670E');
  assert.equal(fittedName(row('GPU'), defaultBuild), 'RTX 5090');
  const changed = {
    ...defaultBuild,
    board: 'tomahawk',
    graphics: 'arcb580',
    storage: 'nvme',
  } as const;
  assert.equal(fittedName(row('Motherboard'), changed), 'MSI X870 Tomahawk');
  assert.equal(fittedName(row('GPU'), changed), 'Arc B580');
  assert.equal(fittedName(row('Storage'), changed), 'NVMe SSD');
  assert.ok(!installedLevels(changed).has('ssd'));
  // A processor that does not fit the board leaves the socket empty.
  assert.match(
    fittedName(row('Processor'), { ...defaultBuild, processor: 'corei9' }),
    /empty/,
  );
});

void test('every fitted part is listed in its row', () => {
  const listed = branches('pc').flatMap((b) => products(b).map((p) => p.root));
  for (const id of installedLevels(defaultBuild))
    assert.ok(listed.includes(id), id);
  assert.ok(levelIds.length > listed.length);
});

void test("a product wears its maker's tag, and none is given a wrong one", () => {
  const tagsOf = (label: string) =>
    products(row(label)).map((p) => makerTag(p.root)?.text ?? null);
  assert.deepEqual(tagsOf('Motherboard'), [
    'AS',
    'AS',
    'AS',
    'MSI',
    'GB',
    'AR',
  ]);
  assert.deepEqual(tagsOf('GPU'), ['NV', 'AMD', 'IN', 'NV', 'NV']);
  assert.deepEqual(tagsOf('Processor'), ['AMD', 'IN']);
  assert.deepEqual(tagsOf('Cooling'), [null, null, null]);
});

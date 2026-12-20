import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_STRUCTURE_IDS,
  STRUCTURE_CATEGORY_MAP,
  STRUCTURE_SPECS,
  computeStructuralMetrics,
  computeExplodedOffset,
  getStructuresByCategory,
} from './studio3d.ts';

test('all 18 civil engineering structures have valid specs, categories, parts, and camera presets', () => {
  assert.equal(ALL_STRUCTURE_IDS.length, 18);

  const categorizedCount =
    getStructuresByCategory('bridges').length +
    getStructuresByCategory('buildings').length +
    getStructuresByCategory('geotech').length +
    getStructuresByCategory('residential').length;
  assert.equal(categorizedCount, ALL_STRUCTURE_IDS.length);
  assert.equal(getStructuresByCategory('all').length, ALL_STRUCTURE_IDS.length);

  for (const id of ALL_STRUCTURE_IDS) {
    const spec = STRUCTURE_SPECS[id];
    assert.ok(spec, `Spec for ${id} must exist`);
    assert.ok(STRUCTURE_CATEGORY_MAP[id], `Category for ${id} must exist`);
    assert.equal(spec.id, id);
    assert.ok(spec.name.length > 5);
    assert.ok(spec.subtitle.length > 10);
    assert.ok(spec.spanMeters > 0);
    assert.ok(spec.maxLoadKn > 0);
    assert.ok(spec.safetyFactor >= 2.0);
    assert.equal(spec.parts.length, 4, `${id} must have exactly 4 tagged assembly parts`);

    for (const part of spec.parts) {
      assert.ok(part.key);
      assert.ok(part.label);
      assert.ok(part.role);
      assert.ok(part.materialNote);
      assert.equal(part.explodeOffset.length, 3);
    }

    assert.ok(spec.cameraPresets.isometric);
    assert.ok(spec.cameraPresets.elevation);
    assert.ok(spec.cameraPresets.plan);
    assert.ok(spec.cameraPresets.detail);
  }
});

test('computeStructuralMetrics produces domain-realistic calculations for each structure', () => {
  const deepPilesMetrics = computeStructuralMetrics('deep_piles', 1.0);
  assert.equal(deepPilesMetrics.status, 'OPTIMAL');
  assert.equal(deepPilesMetrics.effectiveSafetyFactor, 3.0);
  assert.ok(deepPilesMetrics.midspanDeflectionMm > 0 && deepPilesMetrics.midspanDeflectionMm < 10);
  assert.equal(deepPilesMetrics.allowableDeflectionMm, 100);
  assert.ok(deepPilesMetrics.utilizationPct > 30 && deepPilesMetrics.utilizationPct < 40);

  const viaductMetrics = computeStructuralMetrics('metro_viaduct', 1.0);
  assert.equal(viaductMetrics.status, 'OPTIMAL');
  assert.equal(viaductMetrics.effectiveSafetyFactor, 2.65);
  assert.ok(viaductMetrics.midspanDeflectionMm > 0);
  assert.ok(viaductMetrics.allowableDeflectionMm > 90);

  const coastalMetrics = computeStructuralMetrics('home_coastal', 1.0);
  assert.equal(coastalMetrics.status, 'OPTIMAL');
  assert.equal(coastalMetrics.effectiveSafetyFactor, 2.9);

  const overload = computeStructuralMetrics('cable_bridge', 1.9);
  assert.equal(overload.status, 'CRITICAL');
  assert.ok(overload.effectiveSafetyFactor < 1.35);
  assert.ok(overload.utilizationPct > 70);

  const offset = computeExplodedOffset([0, 2.5, 0], 0.5);
  assert.deepEqual(offset, [0, 1.25, 0]);
});


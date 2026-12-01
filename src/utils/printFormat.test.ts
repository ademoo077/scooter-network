import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPrintPageStyleCss,
  PAPER_DIMENSIONS,
} from './printFormat';

test('PAPER_DIMENSIONS defines exact portrait pixel & mm dimensions for A4 and A5', () => {
  assert.equal(PAPER_DIMENSIONS.a4.widthPx, 794);
  assert.equal(PAPER_DIMENSIONS.a4.minHeightPx, 1123);
  assert.equal(PAPER_DIMENSIONS.a4.cssSize, 'A4 portrait');

  assert.equal(PAPER_DIMENSIONS.a5.widthPx, 559);
  assert.equal(PAPER_DIMENSIONS.a5.minHeightPx, 794);
  assert.equal(PAPER_DIMENSIONS.a5.cssSize, 'A5 portrait');
});

test('buildPrintPageStyleCss outputs proper @page size and media print width for A5 and A4', () => {
  const cssA5 = buildPrintPageStyleCss('a5');
  assert.ok(cssA5.includes('size: A5 portrait;'));
  assert.ok(cssA5.includes('width: 559px !important;'));
  assert.ok(cssA5.includes('min-height: 794px !important;'));

  const cssA4 = buildPrintPageStyleCss('a4');
  assert.ok(cssA4.includes('size: A4 portrait;'));
  assert.ok(cssA4.includes('width: 794px !important;'));
});

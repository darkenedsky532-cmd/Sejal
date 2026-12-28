import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LANDMARKS,
  PHASE_MARKS,
  TOTAL_DURATION_SEC,
  applyUnsharpMask,
  buildAsciiText,
  buildStandaloneHtml,
  computeEyeEnhancement,
  computeSubjectMask,
  getCropRect,
  getDotSuppressionFactor,
  getGlyphRgb,
  getTimelineState,
  luminanceToChar,
  sourceToCropNorm,
} from './asciiMath';

test('getTimelineState transitions through all cinematic phases monotonically', () => {
  const swirl = getTimelineState(0.5, 'face');
  assert.equal(swirl.phase, 'swirl');
  assert.ok(swirl.swirlFactor > 0.8);
  assert.equal(swirl.cameraZoom, 1);

  const assemble = getTimelineState(3.2, 'face');
  assert.equal(assemble.phase, 'assemble');
  assert.ok(assemble.assemblyProgress > 0.3 && assemble.assemblyProgress < 0.8);

  const portrait = getTimelineState(6.2, 'face');
  assert.equal(portrait.phase, 'portrait');
  assert.equal(portrait.assemblyProgress, 1);
  assert.equal(portrait.swirlFactor, 0);

  const zoomStart = getTimelineState(PHASE_MARKS.portraitHoldEnd + 0.5, 'face');
  const zoomMid = getTimelineState(11.5, 'face');
  const zoomEnd = getTimelineState(PHASE_MARKS.zoomEnd, 'face');
  assert.equal(zoomMid.phase, 'zoom');
  assert.ok(zoomMid.cameraZoom > zoomStart.cameraZoom);
  assert.ok(zoomEnd.cameraZoom > zoomMid.cameraZoom);
  assert.ok(zoomEnd.cameraZoom > 2.4);

  const hold = getTimelineState(TOTAL_DURATION_SEC, 'face');
  assert.equal(hold.phase, 'hold');
  const crop = getCropRect('face');
  const expectedEye = sourceToCropNorm(LANDMARKS.eyeMidpoint.x, LANDMARKS.eyeMidpoint.y, crop);
  assert.ok(Math.abs(hold.targetNormX - expectedEye.x) < 0.001);
  assert.ok(Math.abs(hold.targetNormY - expectedEye.y) < 0.001);
});

test('computeSubjectMask isolates the portrait and suppresses bright indoor background corners', () => {
  const faceCenter = computeSubjectMask(LANDMARKS.faceCenter.x, LANDMARKS.faceCenter.y, 'face');
  const eyes = computeSubjectMask(LANDMARKS.eyeMidpoint.x, LANDMARKS.eyeMidpoint.y, 'face');
  const topLeftWall = computeSubjectMask(0.05, 0.05, 'face');
  const farRightWall = computeSubjectMask(0.95, 0.15, 'face');
  const lowerSareeInFace = computeSubjectMask(0.5, 0.8, 'face');
  const lowerSareeInFull = computeSubjectMask(0.5, 0.72, 'full');

  assert.ok(faceCenter > 0.9, `expected face center mask > 0.9, got ${faceCenter}`);
  assert.ok(eyes > 0.9, `expected eyes mask > 0.9, got ${eyes}`);
  assert.equal(topLeftWall, 0);
  assert.equal(farRightWall, 0);
  assert.equal(lowerSareeInFace, 0);
  assert.ok(lowerSareeInFull > 0.8, `expected saree visible in full mode, got ${lowerSareeInFull}`);
});

test('getDotSuppressionFactor flags white screenshot carousel dots but ignores dark hair and skin', () => {
  const dot = LANDMARKS.carouselDots[1];
  const whiteDotSuppression = getDotSuppressionFactor(dot.x, dot.y, 250, 250, 248);
  const darkHairNearby = getDotSuppressionFactor(dot.x, dot.y, 28, 22, 22);
  const cheekSkin = getDotSuppressionFactor(LANDMARKS.faceCenter.x, LANDMARKS.faceCenter.y, 235, 200, 190);

  assert.ok(whiteDotSuppression > 0.85, `expected dot suppressed, got ${whiteDotSuppression}`);
  assert.equal(darkHairNearby, 0);
  assert.equal(cheekSkin, 0);
});

test('computeEyeEnhancement peaks around both eyes and stays zero far from eyes', () => {
  const left = computeEyeEnhancement(LANDMARKS.leftEye.x, LANDMARKS.leftEye.y);
  const right = computeEyeEnhancement(LANDMARKS.rightEye.x, LANDMARKS.rightEye.y);
  const cheek = computeEyeEnhancement(0.58, 0.44);

  assert.ok(left.proximity > 0.9);
  assert.ok(right.proximity > 0.9);
  assert.equal(cheek.proximity, 0);
  assert.equal(cheek.ringHighlight, 0);
});

test('applyUnsharpMask enhances local contrast edge transitions', () => {
  const input = new Float32Array(25).fill(0.2);
  input[12] = 0.8;
  const sharpened = applyUnsharpMask(input, 5, 5, 0.8);
  assert.ok(sharpened[12] > input[12], 'peak pixel should become sharper');
  assert.ok(sharpened[11] < input[11], 'neighboring dark pixel should deepen slightly');
});

test('luminanceToChar and getGlyphRgb produce accurate ASCII density and warm champagne tones', () => {
  assert.equal(luminanceToChar(0, 0.5, 'stippled'), ' ');
  assert.equal(luminanceToChar(1, 0.5, 'grid'), '@');
  assert.notEqual(luminanceToChar(0.6, 0.2, 'stippled'), ' ');

  const [r, g, b] = getGlyphRgb(0.85, 200, 180, 160, 'champagne');
  assert.ok(r > g && g > b, `champagne palette should stay warmly tinted (${r},${g},${b})`);

  const [sr, sg, sb] = getGlyphRgb(0.75, 200, 100, 100, 'color');
  assert.ok(sr > sg && sg >= sb, `color palette should preserve warm hue (${sr},${sg},${sb})`);
});

test('buildAsciiText and buildStandaloneHtml output valid self-contained ASCII without img tags', () => {
  const text = buildAsciiText(['.', '#', '@', ' ', ':', '*'], 3, 2);
  assert.equal(text, '.#@\n :*');

  const html = buildStandaloneHtml(text, 'champagne', 'Portrait <Test>');
  assert.ok(html.includes('Portrait &lt;Test&gt;'));
  assert.ok(html.includes('<canvas id="scene"></canvas>'));
  assert.ok(!html.includes('<img'), 'standalone HTML must contain only ASCII, zero <img> tags');
});

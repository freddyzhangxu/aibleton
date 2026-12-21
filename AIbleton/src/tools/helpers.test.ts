import assert from "node:assert/strict";
import { test } from "node:test";
import { Clip, Scene, type Song } from "@ableton-extensions/sdk";
import { buildSongSnapshot, snapshotClip, songBeatsPerBar } from "./helpers.js";

test("song snapshot uses the SDK's numeric Scene signature and defaults when it is unset", () => {
  const scene = (numerator: bigint, denominator: bigint): Scene<"1.0.0"> =>
    Object.create(Scene.prototype, {
      handle: { value: { id: 1n } },
      dataModel: {
        value: {
          sceneGetSignatureNumerator: () => numerator,
          sceneGetSignatureDenominator: () => denominator,
        },
      },
    });
  const snapshotSignature = (scenes: Scene<"1.0.0">[]) =>
    buildSongSnapshot({ scenes } as Song<"1.0.0">).timeSig;

  const explicit = scene(6n, 8n);
  assert.equal(explicit.signatureNumerator, 6);
  assert.equal(explicit.signatureDenominator, 8);
  assert.deepEqual(snapshotSignature([explicit]), { numerator: 6, denominator: 8 });
  assert.deepEqual(snapshotSignature([scene(-1n, -1n)]), { numerator: 4, denominator: 4 });
  assert.deepEqual(snapshotSignature([]), { numerator: 4, denominator: 4 });
  assert.equal(songBeatsPerBar({ scenes: [explicit] } as Song<"1.0.0">), 3);
  assert.equal(songBeatsPerBar({ scenes: [scene(6n, -1n)] } as Song<"1.0.0">), 4);
});

test("clip snapshots use SDK duration for both Session and Arrangement clips", () => {
  const clip = (parentClass: string, start: number, end: number): Clip<"1.0.0"> =>
    Object.create(Clip.prototype, {
      handle: { value: { id: 1n } },
      dataModel: {
        value: {
          clipGetName: () => "Clip",
          clipGetStartTime: () => start,
          clipGetEndTime: () => end,
          getObjectCanonicalParent: () => ({ id: 2n }),
          getObjectIsOfClass: (_parent: unknown, name: string) => name === parentClass,
          clipGetLooping: () => false,
          clipGetLoopStart: () => 0,
          clipGetLoopEnd: () => 8,
          clipGetStartMarker: () => 0,
          clipGetMuted: () => false,
        },
      },
    });
  assert.equal(snapshotClip(clip("ClipSlot", 2, 8), null).duration, 8);
  assert.equal(snapshotClip(clip("MidiTrack", 16, 24), 16).duration, 8);
});

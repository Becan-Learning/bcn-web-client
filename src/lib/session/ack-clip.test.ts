import { describe, expect, it, vi } from "vitest";
import { createAckPlayer } from "./ack-clip";

/** عنصر صوت مزيّف: `ack-N` بأرقام فوق `have` غير موجودة (يطلق `onerror` عند التشغيل) */
function fakeAudio(have: number) {
  const played: string[] = [];
  const audio = {
    src: "",
    onerror: null as null | (() => void),
    paused: true,
    play: vi.fn(async function (this: unknown) {
      const n = Number(/ack-(\d+)/.exec(audio.src)?.[1]);
      if (n > have) {
        audio.onerror?.();
        return;
      }
      played.push(audio.src);
      audio.paused = false;
    }),
    pause: vi.fn(() => { audio.paused = true; }),
  };
  return { audio: audio as unknown as HTMLAudioElement, played };
}
const urlFor = (n: number) => `https://cdn/voices/v/ar/ack-${n}.mp3`;

describe("the Acknowledgement player", () => {
  it("plays ack-1 first and rotates through the clips the voice has, finding their count by the first missing one", async () => {
    const { audio, played } = fakeAudio(3);
    const ack = createAckPlayer({ urlFor, createAudio: () => audio });
    for (let i = 0; i < 6; i += 1) {
      ack.play();
      await Promise.resolve();
    }
    expect(played.map((u) => /ack-(\d)/.exec(u)![1])).toEqual(["1", "2", "3", "1", "2", "3"].slice(0, played.length));
    expect(played.slice(0, 3).map((u) => u.slice(-9))).toEqual(["ack-1.mp3", "ack-2.mp3", "ack-3.mp3"]);
    expect(played.length).toBe(6);
  });

  it("falls back to ack-1 at once when the next clip does not exist, and does not ask for it again", async () => {
    const { audio, played } = fakeAudio(1);
    const ack = createAckPlayer({ urlFor, createAudio: () => audio });
    ack.play();
    ack.play();
    await Promise.resolve();
    ack.play();
    const files = played.map((u) => u.slice(-9));
    expect(files.every((f) => f === "ack-1.mp3")).toBe(true);
    expect(files.length).toBe(3);
    const asked = vi.mocked(audio.play).mock.calls.length;
    ack.play();
    expect(vi.mocked(audio.play).mock.calls.length).toBe(asked + 1);
  });

  it("plays nothing before the voice is known, and stop pauses what plays", () => {
    const { audio } = fakeAudio(1);
    const create = vi.fn(() => audio);
    createAckPlayer({ urlFor: () => null, createAudio: create }).play();
    expect(create).not.toHaveBeenCalled();
    const ack = createAckPlayer({ urlFor, createAudio: () => audio });
    ack.play();
    ack.stop();
    expect(audio.pause).toHaveBeenCalled();
  });
});

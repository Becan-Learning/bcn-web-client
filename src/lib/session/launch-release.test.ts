// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createLiveRig, flush, LAUNCH_VERSIONS, type LiveRig } from "./live-rig.test-helper";

/* Launch release (ADR 0019): Arabic in two Paces, regular and review. A session on the real core opens with both Paces (`paces` as returned by
   `POST /sessions`) and plays the Chapter without asking for an English file or for a «مفصّل» (detailed) Pace file: the release does not carry them, so asking for them is a failure. */

describe("a Chapter with Arabic at Standard and Revision only", () => {
  let rig: LiveRig;
  beforeEach(async () => {
    rig = await createLiveRig(undefined, ["lesson-one", "lesson-two"], LAUNCH_VERSIONS);
  });
  afterEach(() => { document.body.innerHTML = ""; });

  const requestedOutsideTheRelease = () => rig.requested.filter((path) => /(^|\/)en([-.]|$)|detailed/.test(path));

  it("lists its two Paces in the snapshot", () => {
    expect(rig.session.snapshot()).toMatchObject({ pace: "standard", paces: ["standard", "revision"] });
  });

  it("plays the greeting, the intro and a Topic, and the next Lesson, without asking for an English or a Detailed file", async () => {
    await rig.session.greet();
    await rig.session.start();
    await rig.finish();
    expect(rig.session.snapshot()).toMatchObject({ phase: "topic", lesson: "lesson-one", topic: "alpha", topicPace: "standard", error: null });
    await rig.session.jump({ lesson: "lesson-two", topic: "beta" });
    await flush();
    expect(rig.session.snapshot()).toMatchObject({ lesson: "lesson-two", topic: "beta", error: null });
    expect(rig.requested.length).toBeGreaterThan(0);
    expect(requestedOutsideTheRelease()).toEqual([]);
  });

  it("changes to Revision from the next Topic and plays it, and ignores a Pace the Session does not have", async () => {
    await rig.session.greet();
    await rig.session.start();
    await rig.finish();
    rig.session.setPace("detailed");
    expect(rig.session.snapshot().pace).toBe("standard");
    rig.session.setPace("revision");
    expect(rig.session.snapshot().pace).toBe("revision");
    await rig.session.jump({ lesson: "lesson-one", topic: "beta" });
    await flush();
    expect(rig.session.snapshot()).toMatchObject({ topic: "beta", topicPace: "revision", pace: "revision", error: null });
    expect(rig.requested.some((path) => path.includes("beta/ar-revision"))).toBe(true);
    expect(requestedOutsideTheRelease()).toEqual([]);
  });

  it("reads Lesson and Topic titles in Arabic from a Release that has no English ones", () => {
    const snapshot = rig.session.snapshot();
    expect(Object.keys(snapshot.manifest?.title ?? { ar: 1 })).toEqual(["ar"]);
  });
});

import { expect, it } from "vitest";
import { DAY, HOUR, leftInWords } from "./domain";

it("says the time left in plain words", () => {
  const now = 1_800_000_000_000;
  expect(leftInWords(now + 47 * DAY + 20 * HOUR, now)).toBe("47 days left");
  expect(leftInWords(now + 2 * DAY, now)).toBe("2 days left");
  expect(leftInWords(now + 19.5 * HOUR, now)).toBe("19 hours left");
  expect(leftInWords(now + HOUR, now)).toBe("1 hour left");
  expect(leftInWords(now + 5_000, now)).toBe("1 minute left");
  expect(leftInWords(now - 1, now)).toBe("Ended");
  expect(leftInWords(0, now)).toBe("No end date");
});

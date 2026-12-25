import { describe, expect, it } from "vitest";
import { weatherIdea, weatherLabel } from "./weather-idea";

describe("weatherIdea", () => {
  it("suggests hot food in the rain", () => {
    expect(weatherLabel(63)).toBe("rain");
    expect(weatherIdea({ temp_c: 26, code: 63 })).toMatch(/soup|pakoras/);
    expect(weatherIdea({ temp_c: 26, code: 95 })).toMatch(/Rainy/);
  });
  it("suggests cool food in the heat and warm food in the cold", () => {
    expect(weatherIdea({ temp_c: 36.4, code: 0 })).toBe("It's 36°C: something cool, like lassi or curd rice");
    expect(weatherIdea({ temp_c: 12, code: 2 })).toMatch(/warm and filling/);
    expect(weatherIdea({ temp_c: 18, code: 0 })).toBe("Chilly at 18°C: something warm and filling");
  });
  it("stays quiet in pleasant weather", () => {
    expect(weatherIdea({ temp_c: 24, code: 1 })).toBeNull();
  });
});

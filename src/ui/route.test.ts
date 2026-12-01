import { describe, expect, it } from "vitest";
import { parseHash, routeToHash, type Route } from "./route";

// Requirements 6.5, 8.2, 8.5
const routes: Route[] = [
  { name: "inbox" },
  { name: "compose" },
  { name: "sent" },
  { name: "settings" },
  { name: "message", id: "abc-123" },
];

describe("route", () => {
  it.each(routes.map((r) => [routeToHash(r), r] as const))(
    "%s parses and round-trips",
    (hash, route) => {
      expect(parseHash(hash)).toEqual(route);
      expect(routeToHash(parseHash(hash))).toBe(hash);
    },
  );

  it.each(["", "#", "#/", "#/nope", "#/message/", "#/message/%E0%A4%A", "#/inbox/extra"])(
    "unknown hash %j goes to the inbox",
    (hash) => {
      expect(parseHash(hash)).toEqual({ name: "inbox" });
    },
  );

  it.each(["a/b", "100%", "a%2Fb", "x y#?", "%"])(
    "message id %j round-trips",
    (id) => {
      const hash = routeToHash({ name: "message", id });
      expect(parseHash(hash)).toEqual({ name: "message", id });
    },
  );

  it("decodes an id with an encoded slash and percent sign", () => {
    expect(parseHash("#/message/a%2Fb%25")).toEqual({ name: "message", id: "a/b%" });
  });
});

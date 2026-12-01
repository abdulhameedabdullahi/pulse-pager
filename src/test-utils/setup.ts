import "@testing-library/jest-dom/vitest";
import "fake-indexeddb/auto";
import fc from "fast-check";

// Every property runs at least 100 times unless a test asks for more.
fc.configureGlobal({ numRuns: 100 });

// D1259: a name says what the thing is. A bare number or a repository is no name: lists say the title until one comes.
import { expect, test } from "bun:test";
import { cleanName } from "../src/task-name.ts";

test("a bare number, or one beside a product or a verb, is no name; a number that is part of a name is", () => {
  for (const n of ["#1204", "PR 12", "Shop #1204", "接手 #12", "1204", "lin/shop#12", "lin/shop"]) expect([n, cleanName(n, "跟进购物车")]).toEqual([n, undefined]);
  for (const n of ["Spring sale", "iPhone 17", "2027 taxes", "购物车", "Cart totals #12"]) expect(cleanName(n, "跟进购物车")).toBe(n);
});

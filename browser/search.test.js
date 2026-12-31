import assert from "node:assert/strict"
import test from "node:test"
import { search, siteName, suggest } from "./search.js"

const entries = ["cloud/aws/prod", "email/gmail", "social/github", "work/git"]

test("ranks like the TUI and returns match ranges", () => {
  // The same two cases as the test in src/filter.blood.
  assert.deepEqual(search(entries, "gmail"), [{ path: "email/gmail", score: 234, ranges: [[6, 11]] }])
  assert.deepEqual(search(entries, "cprd").map((r) => r.path), ["cloud/aws/prod"])
  assert.deepEqual(search(entries, "GIT").map((r) => r.path), ["work/git", "social/github"])
  assert.deepEqual(search(entries, "zzz"), [])
})

test("a lookalike subdomain does not suggest the real site's entry", () => {
  assert.equal(suggest(entries, "github.evil.com", [])[0].path, "cloud/aws/prod")
  const names = ["github.com", "a.b.shop.co.id", "x.co", "10.0.0.1", "localhost"].map(siteName)
  assert.deepEqual(names, ["github", "shop", "x", "", ""])
})

test("suggests used entries, then hostname matches, then the rest", () => {
  const order = suggest(entries, "www.github.com", ["work/git"]).map((r) => r.path)
  assert.deepEqual(order, ["work/git", "social/github", "cloud/aws/prod", "email/gmail"])
})

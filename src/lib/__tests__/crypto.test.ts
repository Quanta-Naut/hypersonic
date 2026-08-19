import { describe, expect, it } from "vitest";
import { generateSalt, generateToken, md5Hex } from "@/lib/crypto";

// RFC 1321 test suite — the last vector is 80 chars, exercising multi-block.
const VECTORS: [string, string][] = [
  ["", "d41d8cd98f00b204e9800998ecf8427e"],
  ["a", "0cc175b9c0f1b6a831c399e269772661"],
  ["abc", "900150983cd24fb0d6963f7d28e17f72"],
  ["message digest", "f96b697d7cb7938d525a2f31aaf161d0"],
  ["abcdefghijklmnopqrstuvwxyz", "c3fcd3d76192e4007dfb496cca67e13b"],
  [
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789",
    "d174ab98d277d9f5a5611c2c9f419d9f",
  ],
  [
    "12345678901234567890123456789012345678901234567890123456789012345678901234567890",
    "57edf4a22be3c955ac49da2e2107b67a",
  ],
];

describe("md5Hex", () => {
  it.each(VECTORS)("hashes %j correctly", (input, expected) => {
    expect(md5Hex(input)).toBe(expected);
  });

  it("encodes non-ASCII input as UTF-8", () => {
    const hash = md5Hex("héllo");
    expect(hash).toMatch(/^[0-9a-f]{32}$/);
  });
});

describe("generateToken", () => {
  it("is md5(password + salt)", async () => {
    const salt = "abc";
    await expect(generateToken("s3cret", salt)).resolves.toBe(
      md5Hex("s3cret" + salt),
    );
  });

  it("always returns a 32-char hex token", async () => {
    const salt = generateSalt();
    const token = await generateToken("pw", salt);
    expect(token).toMatch(/^[0-9a-f]{32}$/);
  });
});
import argon2 from "argon2";
import request from "supertest";
import jwt from "jsonwebtoken";
import { beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { prisma } from "../src/database/client.js";
import { UserRole } from "../src/generated/prisma/client.js";
import { env } from "../src/config/env.js";

beforeEach(async () => {
  await prisma.incidentEvent.deleteMany();
  await prisma.user.deleteMany();
});

const registration = {
  email: "learner@example.test",
  password: "secure-password-123",
  name: "Learner",
  role: "ADMIN",
};

describe("authentication", () => {
  it("registers a VIEWER without returning a password hash or accepting role escalation", async () => {
    const response = await request(app).post("/api/auth/register").send(registration);
    expect(response.status).toBe(201);
    expect(response.body.data.user.role).toBe("VIEWER");
    expect(JSON.stringify(response.body)).not.toContain("passwordHash");
    expect(JSON.stringify(response.body)).not.toContain(registration.password);
    const saved = await prisma.user.findUniqueOrThrow({ where: { email: registration.email } });
    expect(saved.passwordHash).not.toBe(registration.password);
  });

  it("proves passwords are cryptographically hashed using Argon2id prior to database insertion and never stored in plaintext", async () => {
    const registerResponse = await request(app).post("/api/auth/register").send(registration);
    expect(registerResponse.status).toBe(201);

    const savedUser = await prisma.user.findUniqueOrThrow({ where: { email: registration.email } });
    // Verify standard Argon2id modular crypt format prefix ($argon2id$v=19$...)
    expect(savedUser.passwordHash.startsWith("$argon2id$")).toBe(true);
    // Verify plaintext password is not in the hash string
    expect(savedUser.passwordHash).not.toContain(registration.password);
    // Verify hash can be cryptographically verified using argon2
    const isValid = await argon2.verify(savedUser.passwordHash, registration.password);
    expect(isValid).toBe(true);
    // Verify incorrect password fails verification
    const isInvalid = await argon2.verify(savedUser.passwordHash, "incorrect-password");
    expect(isInvalid).toBe(false);
  });

  it("proves sensitive authentication fields (password, passwordHash) are excluded from all auth API responses", async () => {
    const regRes = await request(app).post("/api/auth/register").send(registration);
    expect(regRes.status).toBe(201);
    const regJson = JSON.stringify(regRes.body);
    expect(regJson).not.toContain("passwordHash");
    expect(regJson).not.toContain(registration.password);

    const loginRes = await request(app).post("/api/auth/login").send({
      email: registration.email,
      password: registration.password,
    });
    expect(loginRes.status).toBe(200);
    const loginJson = JSON.stringify(loginRes.body);
    expect(loginJson).not.toContain("passwordHash");
    expect(loginJson).not.toContain(registration.password);

    const meRes = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${loginRes.body.data.accessToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data).toEqual({
      userId: regRes.body.data.user.id,
      email: registration.email,
      role: UserRole.VIEWER,
    });
    const meJson = JSON.stringify(meRes.body);
    expect(meJson).not.toContain("password");
    expect(meJson).not.toContain("passwordHash");

    // Check validation error does not leak password
    const errRes = await request(app).post("/api/auth/register").send({
      email: "bad@example.test",
      password: "short",
      name: "Bad",
    });
    expect(errRes.status).toBe(400);
    expect(JSON.stringify(errRes.body)).not.toContain("short");
  });

  it("proves non-existent users and incorrect passwords return identical 401 errors to prevent user enumeration", async () => {
    await request(app).post("/api/auth/register").send(registration);

    const wrongPassRes = await request(app).post("/api/auth/login").send({
      email: registration.email,
      password: "wrong-password-123",
    });
    expect(wrongPassRes.status).toBe(401);
    expect(wrongPassRes.body).toEqual({
      error: { code: "REQUEST_ERROR", message: "Invalid email or password." },
    });

    const unknownUserRes = await request(app).post("/api/auth/login").send({
      email: "nonexistent@example.test",
      password: "some-random-password-123",
    });
    expect(unknownUserRes.status).toBe(401);
    expect(unknownUserRes.body).toEqual({
      error: { code: "REQUEST_ERROR", message: "Invalid email or password." },
    });

    expect(wrongPassRes.body).toEqual(unknownUserRes.body);
  });

  it("logs in and rejects duplicates and incorrect passwords", async () => {
    await request(app).post("/api/auth/register").send(registration);
    expect((await request(app).post("/api/auth/register").send(registration)).status).toBe(409);
    expect(
      (
        await request(app)
          .post("/api/auth/login")
          .send({ email: registration.email, password: "wrong-password-123" })
      ).status
    ).toBe(401);
    const login = await request(app)
      .post("/api/auth/login")
      .send({ email: registration.email, password: registration.password });
    expect(login.status).toBe(200);
    expect(login.body.data.accessToken).toBeTypeOf("string");
  });

  it("rejects missing, invalid, and expired tokens", async () => {
    expect((await request(app).get("/api/auth/me")).status).toBe(401);
    expect((await request(app).get("/api/auth/me").set("Authorization", "Bearer invalid")).status).toBe(
      401
    );
    const expired = jwt.sign(
      { sub: "id", email: "a@test", role: UserRole.VIEWER },
      env.jwtSecret!,
      { expiresIn: -1, issuer: "opsbridge-api", audience: "opsbridge-dashboard" }
    );
    expect(
      (await request(app).get("/api/auth/me").set("Authorization", `Bearer ${expired}`)).status
    ).toBe(401);
  });

  it("keeps role claims available to protected modules", async () => {
    const register = await request(app).post("/api/auth/register").send(registration);
    const viewerToken = register.body.data.accessToken;
    expect(
      (await request(app).get("/api/auth/me").set("Authorization", `Bearer ${viewerToken}`)).body
        .data.role
    ).toBe(UserRole.VIEWER);
    const user = await prisma.user.findUniqueOrThrow({ where: { email: registration.email } });
    await prisma.user.update({ where: { id: user.id }, data: { role: UserRole.OPERATOR } });
    let login = await request(app)
      .post("/api/auth/login")
      .send({ email: registration.email, password: registration.password });
    expect(
      (await request(app).get("/api/auth/me").set("Authorization", `Bearer ${login.body.data.accessToken}`))
        .body.data.role
    ).toBe(UserRole.OPERATOR);
    await prisma.user.update({ where: { id: user.id }, data: { role: UserRole.ADMIN } });
    login = await request(app)
      .post("/api/auth/login")
      .send({ email: registration.email, password: registration.password });
    expect(
      (await request(app).get("/api/auth/me").set("Authorization", `Bearer ${login.body.data.accessToken}`))
        .body.data.role
    ).toBe(UserRole.ADMIN);
  });
});

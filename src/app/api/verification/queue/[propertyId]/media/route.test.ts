import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  profile: vi.fn(),
  rpc: vi.fn(),
  upload: vi.fn(),
  createSignedUrl: vi.fn(),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    storage: {
      from: () => ({
        upload: mocks.upload,
        createSignedUrl: mocks.createSignedUrl,
      }),
    },
  }),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: mocks.getUser },
    rpc: mocks.rpc,
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: mocks.profile }) }) }),
  }),
}));

import { POST } from "./route";

const propId = "11111111-1111-4111-8111-111111111111";
const opId = "22222222-2222-4222-8222-222222222222";
const H = { "x-expected-user-id": "officer-1" };

function setup() {
  vi.resetAllMocks();
  mocks.getUser.mockResolvedValue({ data: { user: { id: "officer-1" } }, error: null });
  mocks.profile.mockResolvedValue({ data: { role: "verification_officer", is_suspended: false }, error: null });
  mocks.rpc.mockResolvedValue({ data: { id: propId, fieldVerificationProof: [] }, error: null });
  mocks.upload.mockResolvedValue({ data: { path: "some-path" }, error: null });
  mocks.createSignedUrl.mockResolvedValue({ data: { signedUrl: "https://storage.local/signed" }, error: null });
}

// 8 bytes PNG header + minimal body
const pngHeader = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);

const postForm = (formData: FormData, id = propId, headers: Record<string, string> = H) =>
  POST(
    new Request(`http://localhost/api/verification/queue/${id}/media`, {
      method: "POST",
      headers,
      body: formData,
    }),
    { params: Promise.resolve({ propertyId: id }) }
  );

describe("POST /api/verification/queue/[propertyId]/media", () => {
  beforeEach(() => {
    setup();
  });

  it("returns 401 when unauthenticated", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: null });
    const fd = new FormData();
    const res = await postForm(fd, propId, { "x-expected-user-id": "officer-1" });
    expect(res.status).toBe(401);
  });

  it("returns 400 for invalid propertyId", async () => {
    const fd = new FormData();
    const res = await postForm(fd, "bad-id");
    expect(res.status).toBe(400);
  });

  it("returns 400 when missing required form fields", async () => {
    const fd = new FormData();
    fd.append("kind", "photo");
    const res = await postForm(fd);
    expect(res.status).toBe(400);
  });

  it("returns 400 for unsupported mime type or spoofed extension", async () => {
    const fd = new FormData();
    fd.append("operationId", opId);
    fd.append("kind", "photo");
    // Text file claiming to be PNG
    fd.append("file", new File(["not a png"], "image.png", { type: "image/png" }));
    const res = await postForm(fd);
    expect(res.status).toBe(400);
  });

  it("rejects legacy kind labels", async () => {
    const fd = new FormData();
    fd.append("operationId", opId);
    fd.append("kind", "photo");
    fd.append("file", new File([pngHeader], "proof.png", { type: "image/png" }));
    expect((await postForm(fd)).status).toBe(400);
  });

  it("accepts mixed proof files with magic-byte validation", async () => {
    const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 1, 2, 3]);
    const fd = new FormData();
    fd.append("operationId", opId);
    fd.append("kind", "proof");
    fd.append("file", new File([pdf], "minutes.pdf", { type: "application/pdf" }));
    const res = await postForm(fd);
    expect(res.status).toBe(200);
    expect((await res.json()).kind).toBe("proof");
  });

  it("returns 413 when multipart payload exceeds 11 MB cap", async () => {
    const res = await POST(
      new Request(`http://localhost/api/verification/queue/${propId}/media`, {
        method: "POST",
        headers: {
          ...H,
          "content-type": "multipart/form-data; boundary=----boundary",
          "content-length": String(11 * 1024 * 1024 + 1),
        },
        body: "placeholder",
      }),
      { params: Promise.resolve({ propertyId: propId }) }
    );
    expect(res.status).toBe(413);
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it("uploads valid photo and returns storage object path and signed url", async () => {
    const fd = new FormData();
    fd.append("operationId", opId);
    fd.append("kind", "proof");
    fd.append("file", new File([pngHeader], "proof.png", { type: "image/png" }));

    const res = await postForm(fd);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.objectPath).toMatch(new RegExp(`^officer-1/${propId}/${opId}/[0-9a-f]{64}\\.png$`));
    expect(json.kind).toBe("proof");
    expect(json.signedUrl).toBe("https://storage.local/signed");
    expect(mocks.upload).toHaveBeenCalled();
  });

  it("treats storage status 409 as an already-uploaded proof", async () => {
    mocks.upload.mockResolvedValue({ data: null, error: { status: 409, message: "Conflict" } });
    const fd = new FormData();
    fd.append("operationId", opId);
    fd.append("kind", "proof");
    fd.append("file", new File([pngHeader], "proof.png", { type: "image/png" }));

    const res = await postForm(fd);

    expect(res.status).toBe(200);
    expect(mocks.createSignedUrl).toHaveBeenCalledOnce();
  });

  it("returns 404 when property is not in the active pending verification queue", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: null });
    const fd = new FormData();
    fd.append("operationId", opId);
    fd.append("kind", "proof");
    fd.append("file", new File([pngHeader], "proof.png", { type: "image/png" }));

    const res = await postForm(fd);
    expect(res.status).toBe(404);
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it("allows a replacement proof upload when the submitted proof array already has 10 items", async () => {
    mocks.rpc.mockResolvedValue({
      data: { id: propId, fieldVerificationProof: Array.from({ length: 10 }, (_, i) => ({ kind: "proof", object_path: `p/${i}.png` })) },
      error: null,
    });
    const fd = new FormData();
    fd.append("operationId", opId);
    fd.append("kind", "proof");
    fd.append("file", new File([pngHeader], "proof.png", { type: "image/png" }));

    const res = await postForm(fd);
    expect(res.status).toBe(200);
    expect(mocks.upload).toHaveBeenCalledOnce();
  });

  it("returns 503 when queue verification lookup errors", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "rpc unavailable" } });
    const fd = new FormData();
    fd.append("operationId", opId);
    fd.append("kind", "proof");
    fd.append("file", new File([pngHeader], "proof.png", { type: "image/png" }));

    const res = await postForm(fd);
    expect(res.status).toBe(503);
    expect(mocks.upload).not.toHaveBeenCalled();
  });
});

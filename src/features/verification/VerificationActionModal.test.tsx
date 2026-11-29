import { afterEach, describe, expect, it, vi } from "vitest";
import { submitVerificationDecisionRequest, type VerificationQueueItem } from "./VerificationActionModal";

const item: VerificationQueueItem = {
  id: "property-1",
  submissionDraftId: "draft-1",
  submissionExpectedRevision: 4,
  submissionOperationId: "operation-1",
  submissionCreatedAt: "2026-11-14T00:00:00Z",
  reviewStatus: "pending",
  fieldVerificationStatus: "pending_verification",
};

afterEach(() => vi.unstubAllGlobals());

describe("submitVerificationDecisionRequest", () => {
  it("submits a verified decision with proof and the site visit contract", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetchMock);

    await submitVerificationDecisionRequest({
      userId: "officer-1",
      item,
      status: "verified",
      notes: "Visited and confirmed the property.",
      proof: [{ kind: "proof", object_path: "property-1/proof.jpg" }],
      visitWith: "owner",
      proxyName: "",
      proxyRelationship: "",
    });

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/verification/queue/property-1");
    expect(options.headers).toEqual({
      "content-type": "application/json",
      "x-expected-user-id": "officer-1",
    });
    expect(JSON.parse(options.body)).toMatchObject({
      contractVersion: 2,
      submissionDraftId: "draft-1",
      submissionExpectedRevision: 4,
      status: "verified",
      method: "site_visit",
      notes: "Visited and confirmed the property.",
      proof: [{ kind: "proof", object_path: "property-1/proof.jpg" }],
      visitWith: "owner",
      representativeName: null,
      representativeRelationship: null,
    });
  });

  it("submits flagged decisions with representative details", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetchMock);

    await submitVerificationDecisionRequest({
      userId: "officer-1",
      item,
      status: "flagged",
      notes: "Unsafe stairs need repair.",
      proof: [],
      visitWith: "representative",
      proxyName: "Maria",
      proxyRelationship: "Caretaker",
    });

    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({
      status: "flagged",
      visitWith: "representative",
      representativeName: "Maria",
      representativeRelationship: "Caretaker",
    });
  });

  it("surfaces API errors without treating the decision as successful", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({ error: "Revision conflict." }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(submitVerificationDecisionRequest({
      userId: "officer-1",
      item,
      status: "flagged",
      notes: "Unsafe stairs need repair.",
      proof: [],
      visitWith: "owner",
      proxyName: "",
      proxyRelationship: "",
    })).rejects.toThrow("Revision conflict.");
  });
});

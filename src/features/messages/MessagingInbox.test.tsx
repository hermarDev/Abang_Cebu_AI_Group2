import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { RentalResult } from "@/contracts/preview";
import { MessageItem, MessagingInbox, handleRealtimeMessageInsert } from "./MessagingInbox";
import {
  composerBlockedReason,
  listingBadgeLabel,
  listingHref,
  mergeMessages,
  postThreadMessage,
  type RentalMessageAttachment,
  type RentalMessageItem,
  type RentalThreadSummary,
} from "./messaging-client";

vi.mock("@/components/ui/Modal", () => ({ Modal: ({ open, children }: { open: boolean; children: React.ReactNode }) => open ? <div>{children}</div> : null }));

const thread = (over: Partial<RentalThreadSummary> = {}): RentalThreadSummary => ({
  id: "t1", listingId: "l1", listingTitle: "Cozy room <b>Lahug</b>", listingPrice: 8500, listingStatus: "published", listingAvailable: true, listingPhotoUrl: null,
  counterpart: { id: "u2", fullName: "Maria Santos", avatarUrl: null, role: "landlord" }, unreadCount: 3, isArchived: false, isBlocked: false, blockedByViewer: false,
  canSend: true, lastMessagePreview: "Is it still available?", lastMessageAt: "2026-11-09T01:00:00Z", ...over,
});
const render = (props: Partial<React.ComponentProps<typeof MessagingInbox>> = {}) => renderToStaticMarkup(<MessagingInbox userId="u1" userRole="renter" {...props} />);
const listing: RentalResult = {
  id: "l1", title: "Studio in Cebu", address: "1 Mango Avenue", locality: "Cebu City",
  imageUrls: ["https://example.com/studio.jpg"], price: 8500, type: "studio", propertyType: "studio",
  available: true, availableUnitsCount: 1, totalUnitsCount: 2,
  coordinates: [123.9, 10.3], basis: "room", amenities: [], description: "Furnished studio",
  area: 25, tone: "sage", distanceMeters: null,
};

describe("MessagingInbox rendering", () => {
  it("opens the new inquiry composer when a listing is supplied", () => {
    const html = render({ initialListingId: "l1", initialThreads: [] });
    expect(html).toContain("Start your conversation");
    expect(html).toContain('id="compose-inquiry"');
  });

  it("does not offer photos before the inquiry exists", () => {
    const html = render({ initialListingId: "l1", initialThreads: [] });
    expect(html).not.toContain('aria-label="Attach photos"');
    expect(html).toContain("Send photos after starting the conversation");
  });

  it("shows preloaded listing context and details actions before sending", () => {
    const html = render({ initialListingId: listing.id, initialListing: listing, initialThreads: [] });
    for (const text of [listing.title, listing.address, listing.locality, "₱8,500", "/month", "1 of 2 units available", "Published · Available", "View property details", listing.imageUrls?.[0]]) {
      expect(html).toContain(text);
    }
    expect(html).toContain('href="/?selected=l1"');
    expect(html).not.toContain('aria-label="Loading listing"');
  });

  it("shows loading for a missing or mismatched preload and unavailable context for an unavailable listing", () => {
    const loading = render({ initialListingId: "l2", initialListing: listing, initialThreads: [] });
    expect(loading).toContain('aria-label="Loading listing"');
    expect(loading).not.toContain(listing.title);

    const unavailable = render({ initialListingId: listing.id, initialListing: { ...listing, available: false }, initialThreads: [] });
    expect(unavailable).toContain("Listing no longer available");
    expect(unavailable).toContain("View property details");
  });

  it("shows four thread skeletons while loading", () => {
    const html = render();
    expect(html).toContain('aria-label="Loading conversations"');
    expect(html.match(/animate-pulse/g)?.length).toBe(4);
  });

  it("renders filter tabs and a thread row with unread count, badge, counterpart and escaped text", () => {
    const html = render({ initialThreads: [thread()] });
    expect(html).toContain("Active");
    expect(html).toContain("(1)");
    expect(html).toContain("Archived");
    expect(html).toContain("Published · Available");
    expect(html).toContain("Maria Santos");
    expect(html).toContain('aria-label="3 unread"');
    expect(html).toContain("Is it still available?");
    expect(html).not.toContain("<b>Lahug</b>");
    expect(html).toContain("&lt;b&gt;Lahug&lt;/b&gt;");
    expect(html).toContain('placeholder="Search conversations…"');
  });

  it("replaces emoji attachment previews with Lucide icons in both renter and landlord conversation lists", () => {
    const sampleThreads = [
      thread({ id: "t-photo", lastMessagePreview: "📷 Photo" }),
      thread({ id: "t-video", lastMessagePreview: "🎥 Video" }),
      thread({ id: "t-voice", lastMessagePreview: "🎤 Voice message" }),
      thread({ id: "t-file", lastMessagePreview: "📎 Attachment" }),
    ];
    for (const userRole of ["renter", "landlord"] as const) {
      const html = render({ userRole, initialThreads: sampleThreads });
      expect(html).not.toContain("📷");
      expect(html).not.toContain("🎥");
      expect(html).not.toContain("🎤");
      expect(html).not.toContain("📎");
      expect(html).toContain("lucide-image");
      expect(html).toContain("lucide-video");
      expect(html).toContain("lucide-mic");
      expect(html).toContain("lucide-paperclip");
      expect(html).toContain('<span class="truncate">Photo</span>');
      expect(html).toContain('<span class="truncate">Video</span>');
      expect(html).toContain('<span class="truncate">Voice message</span>');
      expect(html).toContain('<span class="truncate">Attachment</span>');
    }
  });

  it("opens the property context banner with the role-specific link and thread actions", () => {
    const renter = render({ initialThreads: [thread()], initialThreadId: "t1" });
    expect(renter).toContain('href="/?selected=l1"');
    expect(renter).toContain("Back to messages");
    for (const label of ["Archive", "Block user", "Report"]) expect(renter).toContain(label);
    expect(render({ initialThreads: [thread()], initialThreadId: "t1", userRole: "landlord" })).toContain('href="/landlord/map?selected=l1"');
  });

  it("disables the composer with a clear banner when the thread cannot send", () => {
    const html = render({ initialThreads: [thread({ canSend: false, isBlocked: true, blockedByViewer: true })], initialThreadId: "t1" });
    expect(html).toContain("You blocked this user");
    expect(html).toMatch(/<textarea[^>]*disabled/);
  });

  it("shows Unblock user and Unarchive where applicable", () => {
    const html = render({ initialThreads: [thread({ canSend: false, isBlocked: true, blockedByViewer: true, isArchived: true })], initialThreadId: "t1" });
    expect(html).toContain("Unblock user");
    expect(html).toContain("Unarchive");
  });

  it("renders the in-chat dual-button mutual rental agreement bar for active threads", () => {
    const activeThread = thread({
      availableUnits: [
        { id: "u1", unitNumber: "Room 1", isAvailable: true, monthlyRent: 4500 },
        { id: "u2", unitNumber: "Room 2", isAvailable: false, monthlyRent: 5000 },
      ],
      agreement: {
        status: "pending_both",
        unitId: "u1",
        renterAgreed: false,
        landlordAgreed: false,
      },
    });

    const renterHtml = render({ initialThreads: [activeThread], initialThreadId: "t1", userRole: "renter" });
    expect(renterHtml).toContain("Rental Agreement");
    expect(renterHtml).toContain("Room 1");
    expect(renterHtml).toContain("Renter: Pending");
    expect(renterHtml).toContain("Landlord: Pending");
    expect(renterHtml).toContain("I Agree to Rent Room 1");

    const landlordHtml = render({ initialThreads: [activeThread], initialThreadId: "t1", userRole: "landlord" });
    expect(landlordHtml).toContain("I Agree to Rent Room 1 to this Renter");
  });

  it("renders emerald success banner when both have agreed", () => {
    const agreedThread = thread({
      agreement: {
        status: "agreed",
        unitId: "u1",
        unitNumber: "Room 1",
        bothAgreed: true,
        renterAgreed: true,
        landlordAgreed: true,
        renterName: "Maria Santos",
      },
    });

    const html = render({ initialThreads: [agreedThread], initialThreadId: "t1", userRole: "renter" });
    expect(html).toContain("Rental Agreed");
    expect(html).toContain("Room 1 is now rented");
  });

  it("keeps chat available without agreement controls for a standalone listing", () => {
    const html = render({ initialThreads: [thread({ listingSource: "listing" })], initialThreadId: "t1" });
    expect(html).not.toContain("Rental Agreement");
    expect(html).toContain('aria-label="Send message"');
  });

  it("renders the modern inline composer with send icon and helper text", () => {
    const html = render({ initialThreads: [thread()], initialThreadId: "t1" });
    expect(html).toContain('aria-label="Send message"');
    expect(html).toContain('aria-label="Attach photos"');
    expect(html).toContain("lucide-plus");
    expect(html).toContain("lucide-arrow-up");
    expect(html).toContain("Enter to send · Shift+Enter for new line");
    expect(html).toContain("0 / 2000");
  });
});

describe("per-message reporting", () => {
  const m = (senderId: string): RentalMessageItem => ({ id: "m1", conversationId: "t1", senderId, operationId: "o", body: "hello", createdAt: "2026-11-09T00:00:00Z" });
  it("renders Report message only on counterpart messages", () => {
    expect(renderToStaticMarkup(<MessageItem message={m("u2")} mine={false} onReport={() => {}} />)).toContain('aria-label="Report message"');
    expect(renderToStaticMarkup(<MessageItem message={m("u1")} mine onReport={() => {}} />)).not.toContain("Report message");
  });
  it("prefers listingThumbnailUrl over listingPhotoUrl", () => {
    const html = render({ initialThreads: [thread({ listingThumbnailUrl: "https://cdn.test/thumb.jpg", listingPhotoUrl: "https://cdn.test/photo.jpg" })] });
    expect(html).toContain("thumb.jpg");
    expect(html).not.toContain("photo.jpg");
  });
});

describe("messaging helpers", () => {
  it("maps listing state to the canonical badge", () => {
    expect(listingBadgeLabel({ listingStatus: "published", listingAvailable: true })).toBe("Published · Available");
    for (const listingStatus of ["archived", "removed"]) expect(listingBadgeLabel({ listingStatus, listingAvailable: true })).toBe("Listing no longer available");
    expect(listingBadgeLabel({ listingStatus: "published", listingAvailable: false })).toBe("Listing no longer available");
  });

  it("explains why the composer is disabled", () => {
    const base = thread({ canSend: false });
    expect(composerBlockedReason(thread())).toBeNull();
    expect(composerBlockedReason({ ...base, blockedByViewer: true })).toBe("You blocked this user");
    expect(composerBlockedReason({ ...base, listingStatus: "removed" })).toBe("Listing no longer available");
    expect(composerBlockedReason(base)).toBe("This conversation is unavailable");
  });

  it("builds listing links and merges messages without duplicates", () => {
    expect(listingHref({ listingId: "a b" }, "renter")).toBe("/?selected=a%20b");
    const m = (id: string, createdAt: string): RentalMessageItem => ({ id, conversationId: "t1", senderId: "u1", operationId: id, body: id, createdAt });
    expect(mergeMessages([m("b", "2")], [m("a", "1"), m("b", "2")]).map(x => x.id)).toEqual(["a", "b"]);
  });

  it("reuses the same operationId when retrying a failed send", async () => {
    const message = { id: "m1", conversationId: "t1", senderId: "u1", operationId: "op-1", body: "hi", createdAt: "2026-11-09T00:00:00Z" };
    const fetchImpl = vi.fn()
      .mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValueOnce({ ok: true, json: async () => ({ message }) });
    await expect(postThreadMessage("t1", "u1", "op-1", "hi", fetchImpl as unknown as typeof fetch)).rejects.toThrow();
    await expect(postThreadMessage("t1", "u1", "op-1", "hi", fetchImpl as unknown as typeof fetch)).resolves.toEqual(message);
    const bodies = fetchImpl.mock.calls.map(([, init]) => JSON.parse(init.body));
    expect(bodies).toEqual([{ operationId: "op-1", body: "hi" }, { operationId: "op-1", body: "hi" }]);
    expect(fetchImpl.mock.calls[0][1].headers["x-expected-user-id"]).toBe("u1");
  });

  it("supports replyTo and attachments in postThreadMessage", async () => {
    const message = { id: "m2", conversationId: "t1", senderId: "u1", operationId: "op-2", body: "with reply", createdAt: "2026-11-09T00:00:00Z" };
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ message }) });
    const attachments: RentalMessageAttachment[] = [{ id: "att-1", storagePath: "threads/t1/p.jpg", url: "https://example.com/p.jpg", fileName: "p.jpg", mimeType: "image/jpeg", fileSize: 1024 }];
    await postThreadMessage("t1", "u1", "op-2", "with reply", "m1", attachments, fetchImpl as unknown as typeof fetch);
    const parsed = JSON.parse(fetchImpl.mock.calls[0][1].body);
    expect(parsed.replyToMessageId).toBe("m1");
    expect(parsed.attachments).toHaveLength(1);
    expect(parsed.attachments[0].id).toBe("att-1");
  });
});

describe("MessageItem reply and attachments UI", () => {
  it("renders quote preview and attachments inside MessageItem", () => {
    const item: RentalMessageItem = {
      id: "m10",
      conversationId: "t1",
      senderId: "u2",
      operationId: "op-10",
      body: "Here is the property photo",
      createdAt: "2026-11-09T02:00:00Z",
      replyTo: {
        id: "m9",
        senderId: "u1",
        senderName: "John",
        body: "Can you send a photo?",
      },
      attachments: [
        {
          id: "att-1",
          storagePath: "threads/t1/living_room.webp",
          url: "https://example.com/photo1.webp",
          fileName: "living_room.webp",
          mimeType: "image/webp",
          fileSize: 204800,
        },
      ],
    };

    const html = renderToStaticMarkup(
      <MessageItem
        message={item}
        mine={false}
        counterpart={{ fullName: "Maria", avatarUrl: null }}
        onReport={() => {}}
        onReply={() => {}}
      />
    );

    expect(html).toContain("John");
    expect(html).toContain("Can you send a photo?");
    expect(html).toContain("Here is the property photo");
    expect(html).toContain("living_room.webp");
    expect(html).toContain("Reply");

    const sentHtml = renderToStaticMarkup(
      <MessageItem
        message={{ ...item, body: "", replyTo: null, attachments: item.attachments }}
        mine={true}
        onReport={() => {}}
      />
    );
    expect(sentHtml).toContain("· Sent");
    expect(sentHtml).toContain("p-0.5 overflow-hidden");
  });
});

describe("outgoing message avatar", () => {
  const message: RentalMessageItem = {
    id: "outgoing", conversationId: "t1", senderId: "u1", operationId: "o", body: "My message", createdAt: "2026-11-09T00:00:00Z",
  };
  const renderOutgoing = (props: Partial<React.ComponentProps<typeof MessageItem>> = {}) =>
    renderToStaticMarkup(<MessageItem message={message} mine onReport={() => {}} {...props} />);

  it("renders the sender image and initials after the outgoing bubble", () => {
    const html = renderOutgoing({ sender: { fullName: "Test Renter", avatarUrl: "https://example.com/avatar.png" } });
    expect(html).toMatch(/My message.*<img[^>]+src="https:\/\/example\.com\/avatar\.png"[^>]+alt="Test Renter"/);
    expect(html).toContain(">TR</div>");
  });

  it("falls back to You initials when sender details are missing", () => {
    expect(renderOutgoing()).toContain(">YO</div>");
  });

  it("reserves right-side space when the group avatar is hidden", () => {
    const html = renderOutgoing({ showAvatar: false });
    expect(html).toMatch(/My message.*<div class="size-7 shrink-0" aria-hidden="true"><\/div><\/li>/);
    expect(html).not.toContain(">YO</div>");
  });
});

describe("handleRealtimeMessageInsert", () => {
  it("dispatches update when new message arrives in an inactive thread", () => {
    const onInactive = vi.fn();
    const onActive = vi.fn();
    const result = handleRealtimeMessageInsert(
      { new: { conversation_id: "thread-2", sender_id: "counterpart-user" } },
      "current-user",
      "thread-1",
      onInactive,
      onActive
    );
    expect(result).toBe(true);
    expect(onInactive).toHaveBeenCalledTimes(1);
    expect(onActive).not.toHaveBeenCalled();
  });

  it("dispatches update when no thread is selected (inbox list view)", () => {
    const onInactive = vi.fn();
    const onActive = vi.fn();
    const result = handleRealtimeMessageInsert(
      { new: { conversation_id: "thread-1", sender_id: "counterpart-user" } },
      "current-user",
      null,
      onInactive,
      onActive
    );
    expect(result).toBe(true);
    expect(onInactive).toHaveBeenCalledTimes(1);
    expect(onActive).not.toHaveBeenCalled();
  });

  it("does not dispatch when message is from current user", () => {
    const onInactive = vi.fn();
    const onActive = vi.fn();
    const result = handleRealtimeMessageInsert(
      { new: { conversation_id: "thread-2", sender_id: "current-user" } },
      "current-user",
      "thread-1",
      onInactive,
      onActive
    );
    expect(result).toBe(false);
    expect(onInactive).not.toHaveBeenCalled();
    expect(onActive).not.toHaveBeenCalled();
  });

  it("calls onActive when message arrives in the currently active thread", () => {
    const onInactive = vi.fn();
    const onActive = vi.fn();
    const result = handleRealtimeMessageInsert(
      { new: { conversation_id: "thread-1", sender_id: "counterpart-user" } },
      "current-user",
      "thread-1",
      onInactive,
      onActive
    );
    expect(result).toBe(true);
    expect(onInactive).not.toHaveBeenCalled();
    expect(onActive).toHaveBeenCalledTimes(1);
  });
});

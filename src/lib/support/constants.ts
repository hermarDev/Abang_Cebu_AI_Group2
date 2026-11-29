export const SUPPORT_CATEGORIES = [
  { value: "account_access", label: "Account & sign-in" },
  { value: "rental_search", label: "Rental search & listings" },
  { value: "listing_submission", label: "Landlord listing submission" },
  { value: "messaging_safety", label: "Messaging & safety" },
  { value: "bug_report", label: "Technical issue or bug" },
  { value: "billing_or_policy", label: "Policies & verification" },
  { value: "other", label: "Other inquiry" },
] as const;

export type SupportCategory = (typeof SUPPORT_CATEGORIES)[number]["value"];

export const SUPPORT_STATUSES = [
  { value: "open", label: "Open" },
  { value: "in_progress", label: "In progress" },
  { value: "awaiting_landlord", label: "Awaiting landlord" },
  { value: "escalated", label: "Escalated" },
  { value: "resolved", label: "Resolved" },
  { value: "closed", label: "Closed" },
] as const;

export type SupportTicketStatus = (typeof SUPPORT_STATUSES)[number]["value"];

export const SUPPORT_PRIORITIES = [
  { value: "low", label: "Low" },
  { value: "normal", label: "Normal" },
  { value: "high", label: "High" },
  { value: "urgent", label: "Urgent" },
] as const;

export type SupportTicketPriority = (typeof SUPPORT_PRIORITIES)[number]["value"];

export type SupportAttachmentMeta = {
  storagePath: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
};

export type SupportTicketRecord = {
  id: string;
  ticketNumber: string;
  userId: string | null;
  requesterName: string;
  requesterEmail: string;
  requesterRole: string;
  category: SupportCategory;
  subject: string;
  description: string;
  relatedListingId: string | null;
  attachments: SupportAttachmentMeta[];
  status: SupportTicketStatus;
  priority: SupportTicketPriority;
  reportedLandlordId?: string | null;
  reportedLandlordName?: string | null;
  landlordInquiryNote?: string | null;
  landlordInquirySentAt?: string | null;
  landlordResponse?: string | null;
  landlordRespondedAt?: string | null;
  handledBySupportId?: string | null;
  handledBySupportName?: string | null;
  supportResolutionNote?: string | null;
  escalatedToAdminAt?: string | null;
  escalationReason?: string | null;
  recommendedAdminAction?: string | null;
  adminResponse: string | null;
  assignedAdminId: string | null;
  assignedAdminName?: string | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export const MAX_SUPPORT_FILES = 3;
export const MAX_SUPPORT_FILE_BYTES = 5 * 1024 * 1024;
export const ALLOWED_SUPPORT_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
] as const;

export const SUPPORT_CATEGORY_LABELS: Record<SupportCategory, string> = {
  account_access: "Account & sign-in",
  rental_search: "Rental search & listings",
  listing_submission: "Landlord listing submission",
  messaging_safety: "Messaging & safety",
  bug_report: "Technical issue or bug",
  billing_or_policy: "Policies & verification",
  other: "Other inquiry",
};

export const SUPPORT_STATUS_LABELS: Record<SupportTicketStatus, string> = {
  open: "Open",
  in_progress: "In progress",
  awaiting_landlord: "Awaiting landlord",
  escalated: "Escalated",
  resolved: "Resolved",
  closed: "Closed",
};

export type HelpFaqCategoryId =
  | "all"
  | "finding_rentals"
  | "landlords"
  | "verification"
  | "support"
  | "administration"
  | "messaging_safety"
  | "account_security"
  | "policies";

export const HELP_FAQ_ROLES = [
  "guest",
  "renter",
  "landlord",
  "verification_officer",
  "customer_support",
  "admin",
] as const;

export type HelpFaqRole = (typeof HELP_FAQ_ROLES)[number];

export interface HelpFaqCategory {
  id: HelpFaqCategoryId;
  label: string;
  description: string;
}

export interface HelpFaqItem {
  id: string;
  category: Exclude<HelpFaqCategoryId, "all">;
  question: string;
  answer: string;
  keywords: string[];
  roles: HelpFaqRole[];
}

export const HELP_FAQ_CATEGORIES: HelpFaqCategory[] = [
  { id: "all", label: "All topics", description: "Browse every guide across AbangCebu." },
  { id: "finding_rentals", label: "Finding rentals", description: "Map search, the rental assistant, filters, and saved homes." },
  { id: "landlords", label: "For landlords", description: "Property drafts, availability, messages, and listing review." },
  { id: "verification", label: "Field verification", description: "FVO inspections, proof, notes, and decisions." },
  { id: "support", label: "Support tickets", description: "Ticket history, guest status links, and Support Desk workflows." },
  { id: "administration", label: "Admin tools", description: "Reviews, accounts, reports, audit history, and escalations." },
  { id: "messaging_safety", label: "Messaging & safety", description: "Inquiries, reporting, and scam prevention." },
  { id: "account_security", label: "Account & notifications", description: "Registration, profile details, passwords, and updates." },
  { id: "policies", label: "Policies", description: "Listing evidence, safety, and platform standards." },
];

export const HELP_FAQ_ITEMS: HelpFaqItem[] = [
  {
    id: "search-map-filters",
    category: "finding_rentals",
    question: "How do I narrow down rentals on the Cebu map?",
    answer: "Use the map search to find a barangay, landmark, or city. The quick filters set Budget and Property type; open Filters for the rest of the rental criteria. The map radius is a separate control, and Search this area refreshes results after you move the map.",
    keywords: ["map", "search", "filters", "budget", "property type", "radius", "barangay", "cebu"],
    roles: ["guest", "renter"],
  },
  {
    id: "map-radius-search-area",
    category: "finding_rentals",
    question: "How do map radius and Search this area work?",
    answer: "Choose a distance with the separate map radius selector. After panning the map, select Search this area to load rentals around the new map area. Budget and Property type are quick filters; they do not set the search radius.",
    keywords: ["radius", "distance", "Search this area", "pan", "map area"],
    roles: ["guest", "renter"],
  },
  {
    id: "verified-direct-landlord-filters",
    category: "finding_rentals",
    question: "Can I find verified listings or contact a landlord directly?",
    answer: "Open Filters and choose Verified listings or Direct landlord to narrow map results. These are separate from the Budget and Property type quick filters.",
    keywords: ["verified", "direct landlord", "filters", "landlord", "badge"],
    roles: ["guest", "renter"],
  },
  {
    id: "rental-assistant-and-chat-history",
    category: "finding_rentals",
    question: "Where is Help finding a rental, and where can I find chat history?",
    answer: "On the rental map, open Help finding a rental from the navigation to chat with the rental assistant. Your assistant conversations are chat history; the Help Center is a separate place for written guides and FAQs.",
    keywords: ["AI", "assistant", "help finding a rental", "chat", "history", "conversation"],
    roles: ["guest", "renter"],
  },
  {
    id: "save-compare-rentals",
    category: "finding_rentals",
    question: "How do I save rentals to compare later?",
    answer: "Sign in with a renter account and click the bookmark button on any listing card or details sheet. Open Saved rentals from the menu to review your shortlisted places and check current availability.",
    keywords: ["bookmark", "favorites", "saved", "shortlist", "compare"],
    roles: ["renter"],
  },
  {
    id: "message-landlord",
    category: "finding_rentals",
    question: "How do I contact a landlord about an available unit?",
    answer: "Open a listing on the map and select Message landlord. You must be signed in with an active renter account to send an inquiry and view replies in your Messages inbox.",
    keywords: ["contact", "inquiry", "chat", "renter", "landlord"],
    roles: ["renter"],
  },
  {
    id: "landlord-submit-property",
    category: "landlords",
    question: "How do I submit a property for listing?",
    answer: "Sign in with a Landlord account, then choose Add property from your landlord workspace. Complete the property details and map location. Photos are optional but recommended. Permit evidence supports multiple document types, or can be marked Not required when that option applies. Submitted listings go through a Field Verification Officer (FVO) inspection and Admin review.",
    keywords: ["list", "publish", "add property", "landlord", "submit", "draft", "photos", "permit", "FVO", "inspection"],
    roles: ["landlord"],
  },
  {
    id: "landlord-review-statuses",
    category: "landlords",
    question: "What do Under review and Published mean?",
    answer: "Under review means the listing is in the FVO inspection and Admin review process. Published means the approved listing is visible in rental search. Availability is set per unit; units marked unavailable are excluded from map search.",
    keywords: ["under review", "published", "status", "availability", "unit", "map search"],
    roles: ["landlord"],
  },
  {
    id: "landlord-drafts-and-restoring",
    category: "landlords",
    question: "Where can I save, edit, or restore a property draft?",
    answer: "Open /landlord/properties to manage your properties and drafts. Save an unfinished submission as a draft, restore it from your property list to continue editing, and submit it when its details are ready for review.",
    keywords: ["draft", "save", "restore", "edit", "properties", "revision"],
    roles: ["landlord"],
  },
  {
    id: "landlord-dashboard-and-properties",
    category: "landlords",
    question: "What can I do from the landlord dashboard?",
    answer: "Use /landlord/dashboard for a summary of your property activity and shortcuts into your workspace. Open /landlord/properties to manage property details, drafts, submissions, and unit availability.",
    keywords: ["dashboard", "properties", "workspace", "activity", "landlord"],
    roles: ["landlord"],
  },
  {
    id: "landlord-map",
    category: "landlords",
    question: "Where can I check my properties on a map?",
    answer: "Open /landlord/map to view your property locations in the landlord workspace. Use your property management page to update listing details or per-unit availability.",
    keywords: ["landlord map", "property map", "location", "pin"],
    roles: ["landlord"],
  },
  {
    id: "landlord-messages",
    category: "landlords",
    question: "Where do I reply to rental inquiries?",
    answer: "Open /landlord/messages to review renter conversations and reply to inquiries. Check /notifications for account and workspace updates.",
    keywords: ["messages", "inquiries", "reply", "conversation", "notifications"],
    roles: ["landlord"],
  },
  {
    id: "fvo-workspace",
    category: "verification",
    question: "Where does a Field Verification Officer manage inspections?",
    answer: "Use /verification/dashboard for the workspace overview, /verification/queue for assigned properties, and /verification/map for their locations. The verification statuses are Pending, Verified, and Flagged.",
    keywords: ["FVO", "Field Verification Officer", "verification", "dashboard", "queue", "map", "pending", "verified", "flagged"],
    roles: ["verification_officer"],
  },
  {
    id: "fvo-site-inspection",
    category: "verification",
    question: "How do I record a property site visit?",
    answer: "Open the property from /verification/queue or /verification/map. Record inspection notes, attach proof from the visit, and submit a verification decision based on the evidence. Use Flagged when a listing needs attention.",
    keywords: ["site visit", "inspection", "proof", "evidence", "notes", "decision", "flagged"],
    roles: ["verification_officer"],
  },
  {
    id: "support-desk-tickets",
    category: "support",
    question: "How does Customer Support work with tickets?",
    answer: "Use /support-desk/dashboard for ticket workload and /support-desk/tickets to manage cases. Statuses are Open, In progress, Awaiting landlord, Escalated, Resolved, and Closed; priorities are Low, Normal, High, and Urgent. Request a landlord response when more information is needed, resolve the ticket, or escalate it to Admin.",
    keywords: ["support desk", "tickets", "status", "priority", "landlord response", "resolve", "escalate", "Admin"],
    roles: ["customer_support"],
  },
  {
    id: "support-ticket-status-history",
    category: "support",
    question: "How can I check the status or history of a support ticket?",
    answer: "Signed-in users can review ticket updates from /support. If you submitted as a guest, keep the private status link provided after submission to return to that ticket. Signing in or creating an account later does not recover or attach a guest ticket to your account.",
    keywords: ["ticket history", "status", "guest", "private link", "sign in", "ticket"],
    roles: ["guest", "renter", "landlord", "verification_officer", "customer_support", "admin"],
  },
  {
    id: "support-attribution",
    category: "support",
    question: "Who handles complaints and support tickets?",
    answer: "Submit complaints and questions through /support. Customer Support handles tickets in the Support Desk: they can request a landlord response, resolve a case, or escalate it to Admin. Admin handles escalated cases. Check your ticket or notifications for updates; response times can vary.",
    keywords: ["complaint", "support", "ticket", "Support Desk", "landlord response", "Admin", "response time"],
    roles: ["guest", "renter", "landlord", "verification_officer", "customer_support", "admin"],
  },
  {
    id: "support-attachments",
    category: "support",
    question: "What can I attach to a support request?",
    answer: "Attach up to 3 files per request, each no larger than 5 MB. Supported formats are JPEG, PNG, WebP, and PDF. Include only files relevant to your question or complaint.",
    keywords: ["attachment", "file", "photo", "PDF", "upload", "support request"],
    roles: ["guest", "renter", "landlord", "verification_officer", "customer_support", "admin"],
  },
  {
    id: "admin-dashboard-and-reviews",
    category: "administration",
    question: "Where do Admins review listings?",
    answer: "Open /admin/dashboard for the admin workspace overview and /admin/reviews to inspect listing submissions and record review outcomes. Listings pass through FVO inspection and Admin review before publication.",
    keywords: ["admin", "dashboard", "reviews", "listing", "approve", "reject"],
    roles: ["admin"],
  },
  {
    id: "admin-accounts",
    category: "administration",
    question: "How do I suspend or reinstate an account?",
    answer: "Open /admin/accounts to find renter or landlord accounts and use the available account actions to suspend or reinstate them. Account actions require an Admin account.",
    keywords: ["accounts", "suspend", "reinstate", "admin"],
    roles: ["admin"],
  },
  {
    id: "admin-reports-audit",
    category: "administration",
    question: "Where do I review reports and audit history?",
    answer: "Use /admin/reports to review abuse reports and record moderation decisions. Open /admin/audit to inspect the audit history of administrative actions.",
    keywords: ["reports", "audit", "moderation", "admin", "history"],
    roles: ["admin"],
  },
  {
    id: "admin-support",
    category: "administration",
    question: "Where can I review escalated support tickets?",
    answer: "Open /admin/support to review support tickets escalated by Customer Support, update their status or priority, and record an Admin response. Ticket updates are shared with the requester and recorded in the audit log.",
    keywords: ["support", "tickets", "escalated", "priority", "Admin response"],
    roles: ["admin"],
  },
  {
    id: "scam-prevention-payments",
    category: "messaging_safety",
    question: "How should I stay safe before paying a deposit or reservation fee?",
    answer: "Always visit the property in person, verify the landlord's identity and ownership documents, and never send reservation money before inspecting the unit and signing a written lease agreement. Report suspicious requests immediately.",
    keywords: ["scam", "fraud", "deposit", "payment", "safety", "visit"],
    roles: ["guest", "renter", "landlord"],
  },
  {
    id: "report-listing-or-user",
    category: "messaging_safety",
    question: "How do I report suspicious messages or inaccurate listings?",
    answer: "Inside any conversation, use the report action to flag harassment, off-platform payment pressure, or spam—you can also block the counterpart at the same time. For urgent safety concerns, submit a Messaging & safety support ticket.",
    keywords: ["report", "abuse", "block", "harassment", "spam"],
    roles: ["renter", "landlord"],
  },
  {
    id: "reset-account-password",
    category: "account_security",
    question: "I forgot my password or my reset link expired. What should I do?",
    answer: "Open the Log in dialog and choose Forgot password to request a fresh recovery link. Reset links expire for security; if you already signed in, you can also update your password anytime from Account settings.",
    keywords: ["password", "reset", "forgot", "expired", "recovery", "login"],
    roles: ["guest", "renter", "landlord", "verification_officer", "customer_support", "admin"],
  },
  {
    id: "account-profile-avatar-password",
    category: "account_security",
    question: "Where can I update my profile, avatar, or password?",
    answer: "Sign in and open /account to update your profile details, change or remove your avatar, and change your password. Guests need to register or sign in before using account settings.",
    keywords: ["account", "profile", "avatar", "photo", "password", "settings"],
    roles: ["guest", "renter", "landlord", "verification_officer", "customer_support", "admin"],
  },
  {
    id: "notifications",
    category: "account_security",
    question: "Where can I find account and workspace notifications?",
    answer: "Open /notifications to review your notification history. Sign in to use notifications; new account or workspace updates may also appear in the notification bell.",
    keywords: ["notifications", "alerts", "updates", "bell", "history"],
    roles: ["guest", "renter", "landlord", "verification_officer", "customer_support", "admin"],
  },
  {
    id: "registration-account-types",
    category: "account_security",
    question: "What account types can I choose when I register?",
    answer: "Open /register and choose Renter to find rentals or Landlord to list properties. The public registration form does not offer Field Verification Officer, Customer Support, or Admin account types.",
    keywords: ["register", "registration", "account type", "renter", "landlord", "staff"],
    roles: ["guest", "renter", "landlord", "verification_officer", "customer_support", "admin"],
  },
  {
    id: "suspended-account-appeal",
    category: "account_security",
    question: "Why is my account suspended and how can I request a review?",
    answer: "Accounts may be suspended after confirmed policy violations or safety reports. You can submit an Account & sign-in support request on the Contact support page using your registered email so an administrator can review your case.",
    keywords: ["suspended", "locked", "appeal", "ban", "account"],
    roles: ["renter", "landlord", "verification_officer", "customer_support", "admin"],
  },
  {
    id: "listing-verification-policy",
    category: "policies",
    question: "Are photos and permit documents required for a listing?",
    answer: "Photos are optional but recommended. Permit evidence supports multiple document types, or can be marked Not required when applicable. Submitted listings still go through FVO inspection and Admin review.",
    keywords: ["permit", "documents", "photos", "verification", "moderation", "not required"],
    roles: ["landlord", "verification_officer", "admin"],
  },
];

export function getHelpFaqItemsForRole(role: HelpFaqRole): HelpFaqItem[] {
  return HELP_FAQ_ITEMS.filter((item) => item.roles.includes(role));
}

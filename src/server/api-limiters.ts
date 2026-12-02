import { createRateLimiter } from "./rate-limit";

export const assistantLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  maxPerIp: 15,
  maxPerActor: 30,
});

export const blocksLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxPerIp: 20,
  maxPerActor: 20,
});

export const favoritesLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxPerIp: 60,
  maxPerActor: 30,
});

export const landlordSubmissionsLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxPerIp: 30,
  maxPerActor: 15,
});

export const placesSearchLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxPerIp: 30,
  maxPerActor: 30,
});

export const placesReverseLimiter = createRateLimiter({
  windowMs: 60_000,
  maxPerIp: 60,
  maxPerActor: 60,
});

export const propertyDraftsLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxPerIp: 60,
  maxPerActor: 30,
});

export const supportTicketsLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxPerIp: 5,
  maxPerActor: 8,
});

export const supportTicketLookupLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxPerIp: 20,
  maxPerActor: 20,
});

export const assistantConversationsLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxPerIp: 30,
  maxPerActor: 30,
});

export const publicRentalsLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxPerIp: 60,
  maxPerActor: 60,
});

export const supportRespondLimiter = createRateLimiter({
  windowMs: 5 * 60 * 1000,
  maxPerIp: 30,
  maxPerActor: 30,
});

export const agreementLimiter = createRateLimiter({
  windowMs: 5 * 60 * 1000,
  maxPerIp: 20,
  maxPerActor: 20,
});

export const notificationsMutationLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxPerIp: 60,
  maxPerActor: 60,
});

export const accountPasswordLimiter = createRateLimiter({
  windowMs: 15 * 60_000,
  maxPerIp: 10,
  maxPerActor: 5,
});

export const accountAvatarLimiter = createRateLimiter({
  windowMs: 15 * 60_000,
  maxPerIp: 15,
  maxPerActor: 10,
});

export const registerLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxPerIp: 5,
  maxPerActor: 3,
});

export const passwordResetRequestLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxPerIp: 5,
  maxPerActor: 3,
});

export const messageAttachmentUploadLimiter = createRateLimiter({
  windowMs: 60_000,
  maxPerIp: 20,
  maxPerActor: 20,
});

export const messageSendLimiter = createRateLimiter({
  windowMs: 5 * 60_000,
  maxPerIp: 30,
  maxPerActor: 30,
});

export const inquiryCreateLimiter = createRateLimiter({
  windowMs: 15 * 60_000,
  maxPerIp: 10,
  maxPerActor: 10,
});

export const abuseReportLimiter = createRateLimiter({
  windowMs: 15 * 60_000,
  maxPerIp: 10,
  maxPerActor: 10,
});

export const supportAttachmentReadLimiter = createRateLimiter({
  windowMs: 5 * 60_000,
  maxPerIp: 30,
  maxPerActor: 30,
});

"use client";

import { useId, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Building2, ChevronDown, Headset, Home, Search, X } from "lucide-react";
import { BrandLogo } from "@/components/brand";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { cn } from "@/lib/utils";
import {
  getHelpFaqItemsForRole,
  HELP_FAQ_CATEGORIES,
  HELP_FAQ_ROLES,
  type HelpFaqCategoryId,
  type HelpFaqItem,
  type HelpFaqRole,
} from "@/lib/support/constants";

export interface HelpCenterClientProps {
  backHref: string;
  backLabel: string;
  userRole?: string | null;
  isSuspended?: boolean;
  isLandlordMobile?: boolean;
  faqItems?: HelpFaqItem[];
}

interface QuickGuidanceAction {
  href: string;
  label: string;
}

interface QuickGuidanceCard {
  title: string;
  description: string;
  icon: "home" | "building";
  primary: QuickGuidanceAction;
  secondary?: QuickGuidanceAction;
}

function getQuickGuidanceCards(role: HelpFaqRole, isSuspended: boolean): QuickGuidanceCard[] {
  if (isSuspended) {
    return [{
      title: "Account access",
      description: "Contact Support about account access or review your profile settings.",
      icon: "home",
      primary: { href: "/support", label: "Contact support" },
      secondary: { href: "/account", label: "Account settings" },
    }];
  }

  switch (role) {
    case "landlord":
      return [
        {
          title: "Landlord workspace",
          description: "Manage property submissions, drafts, and per-unit availability.",
          icon: "building",
          primary: { href: "/landlord/dashboard", label: "Open dashboard" },
          secondary: { href: "/landlord/properties", label: "Manage properties" },
        },
        {
          title: "Messages & updates",
          description: "Reply to renter inquiries and check workspace updates.",
          icon: "building",
          primary: { href: "/landlord/messages", label: "Open messages" },
          secondary: { href: "/notifications", label: "Notifications" },
        },
      ];
    case "verification_officer":
      return [
        {
          title: "Verification workspace",
          description: "Review your inspection overview and assigned properties.",
          icon: "building",
          primary: { href: "/verification/dashboard", label: "Open dashboard" },
          secondary: { href: "/verification/queue", label: "Open queue" },
        },
        {
          title: "Inspection map",
          description: "Find properties and check account updates.",
          icon: "building",
          primary: { href: "/verification/map", label: "Open map" },
          secondary: { href: "/notifications", label: "Notifications" },
        },
      ];
    case "customer_support":
      return [
        {
          title: "Support Desk",
          description: "Review ticket workload, statuses, and priorities.",
          icon: "building",
          primary: { href: "/support-desk/dashboard", label: "Open dashboard" },
          secondary: { href: "/support-desk/tickets", label: "Manage tickets" },
        },
        {
          title: "Account & updates",
          description: "Manage your profile and read workspace notifications.",
          icon: "home",
          primary: { href: "/account", label: "Account settings" },
          secondary: { href: "/notifications", label: "Notifications" },
        },
      ];
    case "admin":
      return [
        {
          title: "Admin workspace",
          description: "Open the overview or review property submissions.",
          icon: "building",
          primary: { href: "/admin/dashboard", label: "Open dashboard" },
          secondary: { href: "/admin/reviews", label: "Review listings" },
        },
        {
          title: "Accounts & audit",
          description: "Manage account status and inspect administrative history.",
          icon: "building",
          primary: { href: "/admin/accounts", label: "Manage accounts" },
          secondary: { href: "/admin/audit", label: "View audit log" },
        },
      ];
    case "renter":
      return [
        {
          title: "Find a rental",
          description: "Browse the map, use rental filters, or open Help finding a rental from the map navigation.",
          icon: "home",
          primary: { href: "/", label: "Browse rentals" },
          secondary: { href: "/notifications", label: "Notifications" },
        },
        {
          title: "Your account",
          description: "Update your profile or contact the Support Desk.",
          icon: "home",
          primary: { href: "/account", label: "Account settings" },
          secondary: { href: "/support", label: "Contact support" },
        },
      ];
    case "guest":
    default:
      return [{
        title: "Find a rental",
        description: "Browse the map, use rental filters, or open Help finding a rental from the map navigation.",
        icon: "home",
        primary: { href: "/", label: "Browse rentals" },
        secondary: { href: "/support", label: "Contact support" },
      }];
  }
}

export function HelpCenterClient({
  backHref,
  backLabel,
  userRole,
  isSuspended = false,
  isLandlordMobile = false,
  faqItems,
}: HelpCenterClientProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<HelpFaqCategoryId>("all");
  const [showAllRoles, setShowAllRoles] = useState(false);
  const [openIds, setOpenIds] = useState<Set<string>>(() => new Set());
  const searchInputId = useId();
  const currentRole = HELP_FAQ_ROLES.find((role) => role === userRole) ?? "guest";
  const canBrowseAllRoles = currentRole === "admin" && !isSuspended;

  const trimmedQuery = searchQuery.trim().toLowerCase();
  const roleFaqs = useMemo(() => {
    const baseItems = faqItems ?? getHelpFaqItemsForRole(currentRole);
    if (canBrowseAllRoles && showAllRoles) {
      return baseItems;
    }
    return baseItems.filter((item) => item.roles.includes(currentRole));
  }, [canBrowseAllRoles, currentRole, faqItems, showAllRoles]);

  const visibleCategories = useMemo(() => {
    const present = new Set(roleFaqs.map((item) => item.category));
    return HELP_FAQ_CATEGORIES.filter(
      (cat) => cat.id === "all" || present.has(cat.id),
    );
  }, [roleFaqs]);

  const filteredFaqs = useMemo(() => {
    return roleFaqs.filter((item: HelpFaqItem) => {
      const matchesCategory =
        selectedCategory === "all" || item.category === selectedCategory;
      if (!matchesCategory) return false;

      if (!trimmedQuery) return true;

      const inQuestion = item.question.toLowerCase().includes(trimmedQuery);
      const inAnswer = item.answer.toLowerCase().includes(trimmedQuery);
      const inKeywords = item.keywords.some((kw) =>
        kw.toLowerCase().includes(trimmedQuery)
      );

      return inQuestion || inAnswer || inKeywords;
    });
  }, [roleFaqs, selectedCategory, trimmedQuery]);

  const quickGuidanceCards = getQuickGuidanceCards(currentRole, isSuspended);

  const allVisibleExpanded =
    filteredFaqs.length > 0 &&
    filteredFaqs.every((item) => openIds.has(item.id));

  function toggleFaq(id: string) {
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  function toggleExpandAll() {
    if (allVisibleExpanded) {
      setOpenIds(new Set());
    } else {
      setOpenIds(new Set(filteredFaqs.map((item) => item.id)));
    }
  }

  function resetFilters() {
    setSearchQuery("");
    setSelectedCategory("all");
    setShowAllRoles(false);
    setOpenIds(new Set());
  }

  return (
    <main className={`relative isolate min-h-[100dvh] overflow-x-clip bg-background text-foreground${isLandlordMobile ? " pb-20 md:pb-0" : ""}`}>
      <div className="mx-auto w-full max-w-5xl px-4 py-5 sm:px-6 sm:py-8 lg:px-8">
        <header className="sticky top-3 z-20 flex items-center justify-between gap-4 rounded-2xl border border-border/70 bg-white/90 p-3 shadow-sm backdrop-blur-sm dark:bg-slate-950/90 sm:px-5">
          <Link
            href={backHref}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <ArrowLeft size={18} aria-hidden="true" />
            <span>{backLabel}</span>
          </Link>
          <BrandLogo className="h-auto w-28 sm:w-32" />
        </header>

        <div
          className={cn(
            "relative z-10 mt-6 space-y-8 sm:mt-8",
            isLandlordMobile ? "pb-[calc(5rem+env(safe-area-inset-bottom))]" : "pb-16"
          )}
        >
          {/* Hero Section */}
          <section className="rounded-2xl border border-border/70 bg-white/90 p-5 shadow-sm backdrop-blur-sm dark:bg-slate-950/90 sm:p-6">
            <p className="m-0 text-xs font-bold uppercase tracking-[.14em] text-action">
              Support &amp; Documentation
            </p>
            <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
              <div>
                <h1 className="m-0 text-3xl font-bold tracking-tight sm:text-4xl">
                  Help Center
                </h1>
                <p className="mb-0 mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
                  Find answers about guides, support tickets, safety, and your account.
                </p>
              </div>
              <Link
                href="/support"
                className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-action px-4 text-sm font-semibold text-action-foreground hover:bg-action-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <Headset size={18} aria-hidden="true" />
                <span>Contact support</span>
              </Link>
            </div>
          </section>

          {/* Quick Guidance Cards */}
          <section className="grid gap-4 sm:grid-cols-2" aria-label="Quick Guidance">
            {quickGuidanceCards.map((card) => (
              <article key={card.title} className="rounded-2xl border border-border/70 bg-card/95 p-5 shadow-sm backdrop-blur-sm sm:p-6">
                <div className="flex items-center gap-2 text-action">
                  {card.icon === "home" ? <Home size={18} aria-hidden="true" /> : <Building2 size={18} aria-hidden="true" />}
                  <h2 className="m-0 text-base font-semibold text-foreground">{card.title}</h2>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                  {card.description}
                </p>
                <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-border/60 pt-3 text-xs font-medium">
                  <Link href={card.primary.href} className="text-action hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                    {card.primary.label} →
                  </Link>
                  {card.secondary && (
                    <>
                      <span className="text-muted-foreground/40" aria-hidden="true">·</span>
                      <Link href={card.secondary.href} className="text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                        {card.secondary.label}
                      </Link>
                    </>
                  )}
                </div>
              </article>
            ))}
          </section>

          {/* Search & Topic Filters */}
          <section className="space-y-4" aria-labelledby="faq-search-heading">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <h2 id="faq-search-heading" className="text-xl font-bold tracking-tight text-foreground">
                Frequently Asked Questions
              </h2>
              <p role="status" aria-live="polite" className="text-xs font-medium text-muted-foreground">
                {filteredFaqs.length === roleFaqs.length
                  ? `${roleFaqs.length} articles`
                  : `${filteredFaqs.length} of ${roleFaqs.length} articles`}
              </p>
            </div>

            {/* Search Input */}
            <div className="relative">
              <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-muted-foreground">
                <Search size={18} aria-hidden="true" />
              </span>
              <Input
                id={searchInputId}
                type="search"
                role="searchbox"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search guides, questions, or keywords…"
                aria-label="Search help articles"
                className="pl-10 pr-10"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear search"
                  className="absolute inset-y-0 right-0 flex items-center pr-3.5 text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring cursor-pointer"
                >
                  <X size={16} aria-hidden="true" />
                </button>
              )}
            </div>

            {canBrowseAllRoles && (
              <div
                className="flex flex-wrap items-center gap-2 pt-1"
                role="group"
                aria-label="Filter guides by role"
              >
                <button
                  type="button"
                  aria-pressed={!showAllRoles}
                  aria-controls="faq-list"
                  onClick={() => setShowAllRoles(false)}
                  className={cn(
                    "inline-flex min-h-11 items-center justify-center rounded-full px-4 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring cursor-pointer",
                    !showAllRoles
                      ? "bg-action text-action-foreground shadow-xs"
                      : "border border-border/80 bg-card text-muted-foreground hover:bg-muted hover:text-foreground"
                  )}
                >
                  For my role
                </button>
                <button
                  type="button"
                  aria-pressed={showAllRoles}
                  aria-controls="faq-list"
                  onClick={() => setShowAllRoles(true)}
                  className={cn(
                    "inline-flex min-h-11 items-center justify-center rounded-full px-4 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring cursor-pointer",
                    showAllRoles
                      ? "bg-action text-action-foreground shadow-xs"
                      : "border border-border/80 bg-card text-muted-foreground hover:bg-muted hover:text-foreground"
                  )}
                >
                  All roles
                </button>
              </div>
            )}

            {/* Category Filter Chips */}
            <div
              className="flex flex-wrap items-center gap-2 pt-1"
              role="group"
              aria-label="Filter guides by category"
            >
              {visibleCategories.map((cat) => {
                const isSelected = selectedCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    aria-pressed={isSelected}
                    aria-controls="faq-list"
                    onClick={() => setSelectedCategory(cat.id)}
                    className={cn(
                      "inline-flex min-h-11 items-center justify-center rounded-full px-4 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring cursor-pointer",
                      isSelected
                        ? "bg-action text-action-foreground shadow-xs"
                        : "border border-border/80 bg-card text-muted-foreground hover:bg-muted hover:text-foreground"
                    )}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Accordion Controls & Items */}
          <section id="faq-list" className="space-y-4" aria-label="FAQ List">
            {filteredFaqs.length > 0 && (
              <div className="flex items-center justify-end">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={toggleExpandAll}
                  className="text-xs"
                >
                  {allVisibleExpanded ? "Collapse all" : "Expand all"}
                </Button>
              </div>
            )}

            {filteredFaqs.length === 0 ? (
              <div
                className="rounded-2xl border border-border/80 bg-card p-8 text-center"
                role="status"
              >
                <div className="mx-auto grid size-12 place-items-center rounded-full bg-muted text-muted-foreground">
                  <Search size={22} aria-hidden="true" />
                </div>
                <h3 className="mt-4 text-lg font-semibold text-foreground">
                  No matching guides found
                </h3>
                <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
                  We couldn&apos;t find any answers matching your search. Try different keywords or reset your filters.
                </p>
                <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                  <Button type="button" variant="outline" onClick={resetFilters}>
                    Reset filters
                  </Button>
                  <Link
                    href="/support"
                    className="inline-flex min-h-11 items-center justify-center rounded-lg bg-action px-4 text-sm font-semibold text-action-foreground hover:bg-action-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    Contact support
                  </Link>
                </div>
              </div>
            ) : (
              <ul className="list-none space-y-3 p-0">
                {filteredFaqs.map((faq) => {
                  const isOpen = openIds.has(faq.id);
                  const triggerId = `faq-trigger-${faq.id}`;
                  const panelId = `faq-panel-${faq.id}`;

                  return (
                    <li
                      key={faq.id}
                      className="overflow-hidden rounded-xl border border-border/80 bg-card text-card-foreground shadow-xs transition-colors"
                    >
                      <button
                        type="button"
                        id={triggerId}
                        aria-expanded={isOpen}
                        aria-controls={panelId}
                        onClick={() => toggleFaq(faq.id)}
                        className="flex min-h-11 w-full items-center justify-between gap-4 p-4 text-left font-medium text-foreground hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring cursor-pointer"
                      >
                        <span className="text-sm font-semibold leading-snug sm:text-base">
                          {faq.question}
                        </span>
                        <ChevronDown
                          size={18}
                          className={cn(
                            "shrink-0 text-muted-foreground transition-transform duration-200",
                            isOpen && "rotate-180"
                          )}
                          aria-hidden="true"
                        />
                      </button>
                      <div
                        id={panelId}
                        role="region"
                        aria-labelledby={triggerId}
                        hidden={!isOpen}
                        className={cn(
                          "border-t border-border/40 px-4 pb-4 pt-3 text-sm leading-relaxed text-muted-foreground",
                          !isOpen && "hidden"
                        )}
                      >
                        <p className="m-0 whitespace-pre-wrap">{faq.answer}</p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Need Further Assistance Banner */}
          <section className="rounded-2xl border border-border/70 bg-card/90 p-6 text-center sm:p-8">
            <h2 className="text-xl font-bold tracking-tight text-foreground">
              Still have questions?
            </h2>
            <p className="mx-auto mt-2 max-w-lg text-sm text-muted-foreground">
              Can&apos;t find what you need? Send a support request and follow updates through your ticket or guest status link.
            </p>
            <div className="mt-5 flex justify-center">
              <Link
                href="/support"
                className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-action px-5 text-sm font-semibold text-action-foreground hover:bg-action-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <Headset size={18} aria-hidden="true" />
                <span>Contact support</span>
              </Link>
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}

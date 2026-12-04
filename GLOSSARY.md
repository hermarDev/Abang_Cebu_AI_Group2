# Support Desk & Moderation

AbangCebuAI uses this context to triage support requests, mediate disputes, and review suspected abuse.

## Language

### Roles and routing

**Customer Support** (`customer_support`)
The staff role responsible for first-line triage, requester replies, landlord mediation, and escalation.

**Administrator** (`admin`)
The staff role responsible for reviewing escalations in the **Escalation Queue**, deciding whether to take enforcement action on accounts or listings, or returning an item to **Customer Support**.

**CS-First Routing**
New support tickets and abuse reports notify active **Customer Support** profiles other than the submitter. They enter the **Escalation Queue** and notify active **Administrators** only after an explicit **Escalation**. Routine items that were never escalated never appear in the **Escalation Queue**.

**Escalation Queue**
The single **Administrator** moderation workspace that holds escalated abuse reports and escalated support tickets, including their escalated history (open escalations, resolved, and dismissed).

**Return to CS**
An **Administrator** decision on an escalated item indicating that administrative enforcement is not needed and handing ownership back to **Customer Support** with a note, notifying the handling **Customer Support** staff member.

### Triage and moderation

**Support Ticket Lifecycle**
A ticket can be `open` (new), `in_progress` (being handled), `awaiting_landlord` (waiting on a **Landlord Inquiry**), or `escalated` (handed to an **Administrator**). The outcomes are `resolved` for a resolution and `closed` for a dismissal, shown as **Dismissed**.

**CS Triage Actions**
The ticket actions are `claim` to take ownership, `reply` to respond to the requester, and `request_landlord_response` to initiate a **Landlord Inquiry**. Use `resolve` to record a resolution, `dismiss` to close the ticket as dismissed, or `escalate_to_admin` to hand it off.

**Abuse Report Lifecycle**
An abuse report starts `open`, moves to `in_review` when review starts, and can be handed to an **Administrator** as `escalated`. Its outcomes are `resolved` and `dismissed`.

**Landlord Inquiry**
A mediation request for a response from the ticket's reported landlord (`reported_landlord_id`) or, if unspecified, the owner of its related listing (`related_listing_id`).

**Escalation**
An explicit handoff of a support ticket or abuse report to an **Administrator**, with a reason and an optional **Recommended Admin Action**.

**Recommended Admin Action**
A proposal for the **Administrator** to suspend an account (`suspend_account`), unpublish a listing (`unpublish_listing`), do both (`both`), or review the item (`review`). The enforcement decision belongs to the **Administrator**.

**Operation Idempotency**
A retry of the same triage action by the same actor with the same `operation_id` returns the recorded result without repeating its effects. Support tickets record results in `support_ticket_operations` and abuse reports in `abuse_report_operations`.

See [ADR 0001](docs/adr/0001-cs-first-triage-and-escalation-routing.md) for the routing and transition rules.

# CS-first triage and escalation routing

## Context

Support tickets and abuse reports need first-line triage, and some tickets can be settled by replying to the requester or asking the landlord for a response. Sending every intake event to Administrators mixes routine work with items that need an enforcement decision.

## Decision

Customer Support owns first-line triage. An explicit `escalate_to_admin` action records the reason, may recommend an action, and puts the item in the unified Administrator **Escalation Queue** at `/admin/reports` (sidebar label **Reports**, default tab **Escalated**). `/admin/support` redirects to `/admin/reports` (preserving `?ticket=` as `?ticketId=`).

Administrator queue visibility is strictly limited to escalated items (`escalated_to_admin_at IS NOT NULL`) across all tabs (`Escalated`, `Resolved`, `Dismissed`, `All`), so routine CS-only items never leak into Admin's workspace. Administrator dashboard triage KPI shows the combined active escalation count (`openReportCount + openSupportTicketCount`, labeled **Escalated reports & tickets**) matching `/admin/reports`.

On escalated items (both support tickets and abuse reports), Administrators have three symmetric actions: **Resolve** (with optional Suspend Account / Unpublish Listing enforcement), **Dismiss**, and **Return to CS** (hands ownership back to Customer Support with an internal note when enforcement is not needed).

## State machine

| Item | Action | Actor | Allowed starting states | Result |
| --- | --- | --- | --- | --- |
| Support ticket | `claim` | CS / Admin | `open` | `in_progress`, assigned to acting staff |
| Support ticket | `reply` | CS / Admin | `open`, `in_progress`, `awaiting_landlord` | `open` moves to `in_progress`. Other states preserved. |
| Support ticket | `request_landlord_response` | CS / Admin | `open`, `in_progress` | `awaiting_landlord`. Landlord reply returns it to `in_progress`. |
| Support ticket | `resolve`, `dismiss`, `escalate_to_admin` | CS / Admin | `open`, `in_progress`, `awaiting_landlord` | `resolved`, `closed` (Dismissed), or `escalated` |
| Support ticket | Admin Resolve / Dismiss | Admin | `escalated` | `resolved` or `closed`, records `admin_response` + audit log |
| Support ticket | Admin Return to CS | Admin | `escalated` | `in_progress`, records internal admin note + audit log |
| Abuse report | `start_review` | CS / Admin | `open` | `in_review` |
| Abuse report | `resolve`, `dismiss`, `escalate_to_admin` | CS / Admin | `open`, `in_review` | `resolved`, `dismissed`, or `escalated` |
| Abuse report | Admin Resolve / Dismiss | Admin | `escalated` | `resolved` or `dismissed`, records `resolution_note` + optional enforcement + audit log |
| Abuse report | Admin Return to CS | Admin | `escalated` | `in_review`, records internal admin note + audit log |

Customer Support triage rejects transitions on `escalated`, `resolved`, `closed`, or `dismissed` items.

## Notification routing

| Event | Allowed recipients | Forbidden recipients |
| --- | --- | --- |
| New ticket or abuse report | Active Customer Support profiles other than the submitter | Administrators, suspended Customer Support profiles, the submitter, and other users |
| Ticket status change or changed staff reply (excluding Return to CS) | The requester, if present, with one requester notification per qualifying update | Everyone else for the requester update |
| Landlord Inquiry | The designated active landlord (reported landlord or related listing owner fallback). Requester separately receives the ticket status update. | Administrators as staff recipients, unrelated landlords, and suspended landlords |
| Ticket or abuse report escalation | Active Administrators (ticket link: `/admin/reports?ticketId=<id>`, report link: `/admin/reports?reportId=<id>`). Ticket escalation also triggers requester status update. | Suspended Administrators and non-Administrators for the escalation alert |
| Admin Resolve / Dismiss on escalated item | Handling Customer Support staff (`handled_by_support_id`, if active) with link back to `/support-desk/tickets`. Ticket resolve/dismiss also notifies the requester. | Suspended CS profiles, unrelated staff |
| Admin Return to CS on escalated item | Handling Customer Support staff (`handled_by_support_id`, if active) with link back to `/support-desk/tickets`. Internal handoff only. | Requester (no noisy status ping-pong), suspended CS profiles, unrelated staff |

Routine triage sends no Administrator alert. If no active Customer Support recipient is eligible at intake, there is no fallback Administrator alert.

## Migration history and security

- Preserve pushed migrations `20261204000000` and `20261204010000` as written. They establish CS-first intake notifications. Apply ticket triage, requester-reply routing, and Administrator dashboard count changes in the forward-only migration `20261204020000`.
- Privileged database functions use `SECURITY DEFINER`, `SET search_path = ''`, and schema-qualified application objects. Staff RPCs derive the actor from the authenticated session and require the role authorized for the operation plus `NOT is_suspended`. Support Desk staff RPCs admit active Customer Support and Administrators. Administrator-only operations require an active Administrator.
- Triage mutations take a transaction-scoped advisory lock keyed by actor and `operation_id` in the relevant workflow, and lock the item row for a new operation before validating the transition. A matching replay returns the stored result. Reuse of the same key for a different item or action is rejected. The mutation, notification inserts, and operation record commit together.

## Consequences and trade-offs

Administrator alerts and default queues focus on escalations, while Customer Support can handle routine cases and mediate before enforcement. This makes timely intake dependent on Customer Support coverage. A recommendation supplies context to Administrators and leaves enforcement to their judgment. Recipient checks must cover both the intended audience and excluded profiles, including on replay.

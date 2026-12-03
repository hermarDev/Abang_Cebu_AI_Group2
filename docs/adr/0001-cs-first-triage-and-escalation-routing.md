# CS-first triage and escalation routing

## Context

Support tickets and abuse reports need first-line triage, and some tickets can be settled by replying to the requester or asking the landlord for a response. Sending every intake event to Administrators mixes routine work with items that need an enforcement decision.

## Decision

Customer Support owns first-line triage. An explicit `escalate_to_admin` action records the reason, may recommend an action, and puts the item in the Administrator escalation queue. Administrator dashboard triage counts include only escalated items. The escalation queue is the default triage view. Existing Administrator status filters remain available for lookup and follow-up.

## State machine

| Item | Triage action | Allowed starting states | Result |
| --- | --- | --- | --- |
| Support ticket | `claim` | `open` | `in_progress`, assigned to the acting staff member |
| Support ticket | `reply` | `open`, `in_progress`, `awaiting_landlord` | `open` moves to `in_progress`. Other states are preserved. |
| Support ticket | `request_landlord_response` | `open`, `in_progress` | `awaiting_landlord`. A response from the designated landlord returns it to `in_progress`. |
| Support ticket | `resolve`, `dismiss`, `escalate_to_admin` | `open`, `in_progress`, `awaiting_landlord` | `resolved`, `closed` (Dismissed), or `escalated`, respectively |
| Abuse report | `start_review` | `open` | `in_review` |
| Abuse report | `resolve`, `dismiss`, `escalate_to_admin` | `open`, `in_review` | `resolved`, `dismissed`, or `escalated`, respectively |

Triage rejects transitions outside these starting states. Administrator follow-up on escalated items belongs to the moderation workflow.

## Notification routing

| Event | Allowed recipients | Forbidden recipients |
| --- | --- | --- |
| New ticket or abuse report | Active Customer Support profiles other than the submitter | Administrators, suspended Customer Support profiles, the submitter, and other users |
| Ticket status change or changed staff reply | The requester, if present, with one requester notification per qualifying update | Everyone else for the requester update |
| Landlord Inquiry | The designated active landlord. Use the supplied or recorded reported landlord, with the related listing owner as fallback. The requester separately receives the ticket status update. | Administrators as staff recipients, unrelated landlords, and suspended landlords as inquiry recipients |
| Ticket or abuse report escalation | Active Administrators for the escalation alert. A ticket escalation also triggers the requester status update. | Suspended Administrators and non-Administrators for the escalation alert |

Routine triage sends no Administrator alert. If no active Customer Support recipient is eligible at intake, there is no fallback Administrator alert.

## Migration history and security

- Preserve pushed migrations `20261204000000` and `20261204010000` as written. They establish CS-first intake notifications. Apply ticket triage, requester-reply routing, and Administrator dashboard count changes in the forward-only migration `20261204020000`.
- Privileged database functions use `SECURITY DEFINER`, `SET search_path = ''`, and schema-qualified application objects. Staff RPCs derive the actor from the authenticated session and require the role authorized for the operation plus `NOT is_suspended`. Support Desk staff RPCs admit active Customer Support and Administrators. Administrator-only operations require an active Administrator.
- Triage mutations take a transaction-scoped advisory lock keyed by actor and `operation_id` in the relevant workflow, and lock the item row for a new operation before validating the transition. A matching replay returns the stored result. Reuse of the same key for a different item or action is rejected. The mutation, notification inserts, and operation record commit together.

## Consequences and trade-offs

Administrator alerts and default queues focus on escalations, while Customer Support can handle routine cases and mediate before enforcement. This makes timely intake dependent on Customer Support coverage. A recommendation supplies context to Administrators and leaves enforcement to their judgment. Recipient checks must cover both the intended audience and excluded profiles, including on replay.

// Ticket status rules for Employee Report & Ticket. The same rules are enforced
// in the database (trigger on d3_tickets), so a request that skips the web
// page is refused too; keep both in step when one changes.
//
// The normal path is PENDING → TODO → IN_PROGRESS → RESOLVED, and a ticket can
// be rejected until it is resolved. Two steps back are allowed because they
// happen in real work: putting a ticket in progress back in the queue
// (IN_PROGRESS → TODO) and reopening a resolved ticket that turns out not to be
// fixed (RESOLVED → IN_PROGRESS). Each ticket may take at most two steps back
// in total, so the status cannot be flipped back and forth to fill the history.
// Nothing returns to PENDING (the ticket has already been reviewed), and
// REJECTED is final.

export type TicketStatus = "PENDING" | "TODO" | "IN_PROGRESS" | "RESOLVED" | "REJECTED";

export const MAX_TICKET_STATUS_STEPS_BACK = 2;

const FORWARD: Record<TicketStatus, readonly TicketStatus[]> = {
  PENDING: ["TODO", "IN_PROGRESS", "REJECTED"],
  TODO: ["IN_PROGRESS", "REJECTED"],
  IN_PROGRESS: ["RESOLVED", "REJECTED"],
  RESOLVED: [],
  REJECTED: [],
};

const BACKWARD: Record<TicketStatus, readonly TicketStatus[]> = {
  PENDING: [],
  TODO: [],
  IN_PROGRESS: ["TODO"],
  RESOLVED: ["IN_PROGRESS"],
  REJECTED: [],
};

export function isStatusStepBack(from: TicketStatus, to: TicketStatus) {
  return BACKWARD[from].includes(to);
}

// How many steps back a ticket has already taken, from its status history.
export function countStatusStepsBack(changes: readonly { from?: TicketStatus | null; to?: TicketStatus | null }[]) {
  return changes.filter((change) => change.from && change.to && isStatusStepBack(change.from, change.to)).length;
}

// The statuses a ticket may move to next, in display order.
export function nextTicketStatuses(current: TicketStatus, stepsBackUsed: number): TicketStatus[] {
  const back = stepsBackUsed < MAX_TICKET_STATUS_STEPS_BACK ? BACKWARD[current] : [];
  return [...back, ...FORWARD[current]];
}

export function canChangeTicketStatus(from: TicketStatus, to: TicketStatus, stepsBackUsed: number) {
  return nextTicketStatuses(from, stepsBackUsed).includes(to);
}

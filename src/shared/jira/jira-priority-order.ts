// Why: Jira instances can use synonymous names for the same standard priority tier.
export const JIRA_PRIORITY_ORDER: Record<string, number> = {
  blocker: 99,
  highest: 99,
  critical: 99,
  high: 75,
  major: 75,
  medium: 50,
  normal: 50,
  low: 25,
  minor: 25,
  lowest: 1,
  trivial: 1
}

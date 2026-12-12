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

const JIRA_PRIORITY_WEIGHTS = [...new Set(Object.values(JIRA_PRIORITY_ORDER))].sort((a, b) => b - a)

/** 1-based rank of a standard Jira priority tier, highest first; undefined for custom schemes. */
export function jiraPriorityRank(name: string | undefined): number | undefined {
  const key = name?.toLowerCase() ?? ''
  return Object.hasOwn(JIRA_PRIORITY_ORDER, key)
    ? JIRA_PRIORITY_WEIGHTS.indexOf(JIRA_PRIORITY_ORDER[key]) + 1
    : undefined
}

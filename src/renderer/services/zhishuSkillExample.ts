/**
 * The example a skill card is tried with: the skill square keeps it here, the agent page types it into the new
 * task. The route between the two carries ids only, and pages do not import each other.
 */
const skillExamples = new Map<string, string>()

export function rememberZhishuSkillExample(skillId: string, example?: string | null): void {
  const text = example?.trim()
  if (text) skillExamples.set(skillId, text)
  else skillExamples.delete(skillId)
}

/** The example kept for this skill, once: later tries from the skill list get the usual sentence. */
export function takeZhishuSkillExample(skillId: string): string | undefined {
  const example = skillExamples.get(skillId)
  skillExamples.delete(skillId)
  return example
}

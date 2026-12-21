import {
  assessModerationReport,
  moderationSuggestionResultSchema,
  parseModerationSuggestion,
  type AiTextTaskService,
  type ModerationAssistanceInput,
  type ModerationSuggestionResult,
  type UnavailableReason,
} from '@watchtube/ai';

export interface ModerationAssistanceRequest extends ModerationAssistanceInput {
  consentToExternalProcessing: boolean;
}

export async function provideModerationAssistance(
  input: ModerationAssistanceRequest,
  userId: string,
  aiText: AiTextTaskService,
): Promise<ModerationSuggestionResult> {
  const localSuggestion = (aiFallbackReason?: UnavailableReason) => moderationSuggestionResultSchema.parse({
    ...assessModerationReport(input),
    source: 'local-rules',
    ...(aiFallbackReason ? { aiFallbackReason } : {}),
  });
  if (!input.consentToExternalProcessing) return localSuggestion();
  if (!input.details?.trim()) return localSuggestion('invalid_request');

  let result: Awaited<ReturnType<AiTextTaskService['run']>>;
  try {
    result = await aiText.run(
      { userId, signal: AbortSignal.timeout(9000) },
      {
        task: 'moderation-assistance',
        input: JSON.stringify({
          subjectId: input.subjectId,
          targetType: input.targetType,
          reason: input.reason,
          details: input.details,
        }),
        consentToExternalProcessing: true,
      },
    );
  } catch {
    console.error('[AI] Moderation assistance failed; returning local signals.');
    return localSuggestion('provider_unavailable');
  }
  if (result.status !== 'complete') return localSuggestion(result.reason);

  let output: unknown;
  try {
    output = JSON.parse(result.text);
  } catch {
    return localSuggestion('invalid_output');
  }
  const suggestion = parseModerationSuggestion(output, input.subjectId, input.details);
  if (!suggestion.success) return localSuggestion('invalid_output');

  return moderationSuggestionResultSchema.parse({
    ...suggestion.data,
    promptVersion: result.promptVersion,
    source: 'ai',
  });
}

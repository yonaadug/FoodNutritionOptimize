/**
 * PLACEHOLDER URL-import worker. It exists so the CDK example synthesizes and bundles,
 * and it does nothing: each message is logged and dropped. The stack keeps it disconnected
 * (its queue trigger is off and nothing may send to the queue) and gives it no AI, table or
 * bucket permissions (lib/nutrition-dictionary-stack.ts, "AI worker").
 *
 * A real handler must follow the same rules as the web function's /api/recipes/parse:
 * AI only for a paid Plus account (re-checked here, not trusted from the message), every
 * image through photo moderation before any model sees it, the account's monthly quota,
 * and the daily AI budget. Its grants must be as narrow as the web function's.
 */
interface SqsRecord {
  messageId: string;
  body: string;
}

export async function handler(event: { Records?: SqsRecord[] }): Promise<{ batchItemFailures: { itemIdentifier: string }[] }> {
  for (const record of event.Records ?? []) {
    console.log(JSON.stringify({ msg: 'import worker placeholder: message ignored', messageId: record.messageId }));
  }
  return { batchItemFailures: [] };
}

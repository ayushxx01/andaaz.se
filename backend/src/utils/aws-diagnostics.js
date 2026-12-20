export function sanitizeAwsMessage(value) {
  return String(value || 'No AWS error message')
    .replace(/https?:\/\/[^\s"'<>]+/gi, '[redacted URL]')
    .replace(/\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g, '[redacted access key]')
    .replace(/\bBearer\s+[^\s,;]+/gi, 'Bearer [redacted]')
    .replace(/\b((?:aws[_ -]?)?(?:secret[_ -]?access[_ -]?key|session[_ -]?token|access[_ -]?key[_ -]?id)|authorization|x-amz-security-token)\s*[:=]\s*[^\s,;]+/gi, '$1=[redacted]')
    .replace(/[A-Za-z0-9+/_=-]{32,}/g, '[redacted value]')
    .slice(0, 2000);
}

export function logAwsFailure(operation, resource, error) {
  console.error('AWS worker operation failed', {
    operation, resource,
    code: sanitizeAwsMessage(error?.Code || error?.name || 'UnknownError'),
    message: sanitizeAwsMessage(error?.Message || error?.message),
  });
}

export async function sendCleanupCommand(client, command, resource) {
  try { return await client.send(command); }
  catch (error) {
    logAwsFailure(command.constructor.name, resource, error);
    throw error;
  }
}

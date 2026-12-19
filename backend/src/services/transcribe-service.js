import { StartTranscriptionJobCommand, GetTranscriptionJobCommand } from '@aws-sdk/client-transcribe';
import { transcribeClient } from '../config/aws.js';
import { env } from '../config/env.js';
import { mediaUri } from './media-service.js';

export async function ensureTranscription(jobName, audioKey, rawKey, format) {
  try {
    return (await transcribeClient.send(new GetTranscriptionJobCommand({ TranscriptionJobName: jobName }))).TranscriptionJob;
  } catch (error) {
    // Transcribe can report a missing job as BadRequestException.
    const missing = error.name === 'NotFoundException' ||
      (error.name === 'BadRequestException' && /job (couldn't|could not) be found/i.test(error.message));
    if (!missing) throw error;
  }
  try {
    const result = await transcribeClient.send(new StartTranscriptionJobCommand({
      TranscriptionJobName: jobName,
      Media: { MediaFileUri: mediaUri(audioKey) },
      MediaFormat: format === 'mp4' ? 'mp4' : format,
      IdentifyMultipleLanguages: true,
      LanguageOptions: ['hi-IN', 'en-IN'],
      OutputBucketName: env.S3_BUCKET_NAME,
      OutputKey: rawKey,
    }));
    return result.TranscriptionJob;
  } catch (error) {
    // Another worker may have started the deterministic job already.
    if (error.name !== 'ConflictException') throw error;
    return (await transcribeClient.send(new GetTranscriptionJobCommand({ TranscriptionJobName: jobName }))).TranscriptionJob;
  }
}

export function normalizeTranscript(raw) {
  const result = raw?.results;
  if (!Array.isArray(result?.items) || !Array.isArray(result?.transcripts)) throw new Error('Invalid transcription output');
  const words = [];
  for (const item of result.items) {
    const text = item.alternatives?.[0]?.content;
    if (typeof text !== 'string') throw new Error('Invalid transcription item');
    if (item.type === 'punctuation') {
      if (words.length) words[words.length - 1].text += text;
    } else if (item.type === 'pronunciation') {
      const startMs = Math.round(Number(item.start_time) * 1000);
      const endMs = Math.round(Number(item.end_time) * 1000);
      if (item.start_time == null || item.end_time == null || !Number.isSafeInteger(startMs) ||
          !Number.isSafeInteger(endMs) || startMs < 0 || endMs < startMs) throw new Error('Invalid word timestamps');
      words.push({ id: words.length, text, startMs, endMs });
    }
  }
  return { fullTranscript: result.transcripts.map(t => t.transcript || '').join(' '), words };
}

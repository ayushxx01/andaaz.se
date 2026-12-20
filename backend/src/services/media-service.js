import {
  GetObjectCommand, HeadObjectCommand, PutObjectCommand, ListObjectVersionsCommand, DeleteObjectsCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { s3Client } from '../config/aws.js';
import { env } from '../config/env.js';
import { requireCondition } from '../utils/errors.js';
import { sendCleanupCommand, logAwsFailure } from '../utils/aws-diagnostics.js';

export const audioFormats = {
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/mp4': 'mp4',
  'audio/wav': 'wav',
};

export function audioFormat(type) {
  const key = type?.split(';')[0].trim().toLowerCase();
  return Object.hasOwn(audioFormats, key) ? audioFormats[key] : undefined;
}

function bucket() {
  requireCondition(Boolean(env.S3_BUCKET_NAME), 503, 'S3 bucket is not configured');
  return env.S3_BUCKET_NAME;
}

export function uploadUrl(key, contentType, size) {
  return getSignedUrl(s3Client, new PutObjectCommand({
    Bucket: bucket(), Key: key, ContentType: contentType, ContentLength: size, IfNoneMatch: '*',
  }), { expiresIn: 900, signableHeaders: new Set(['content-type', 'content-length', 'if-none-match']) });
}

export function downloadUrl(key) {
  return getSignedUrl(s3Client, new GetObjectCommand({ Bucket: bucket(), Key: key }), { expiresIn: 900 });
}

export async function verifyObject({ key, size, contentType, format }) {
  const head = await s3Client.send(new HeadObjectCommand({ Bucket: bucket(), Key: key }));
  requireCondition(head.ContentLength === size && head.ContentType === contentType, 400, 'Uploaded object metadata differs');
  const result = await s3Client.send(new GetObjectCommand({ Bucket: bucket(), Key: key, Range: 'bytes=0-15' }));
  const bytes = Buffer.from(await result.Body.transformToByteArray());
  const valid = format === 'png' ? bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    : format === 'webp' ? bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP'
    : format === 'jpg' ? bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))
    : format === 'webm' ? bytes.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))
    : format === 'ogg' ? bytes.toString('ascii', 0, 4) === 'OggS'
    : format === 'mp4' ? bytes.toString('ascii', 4, 8) === 'ftyp'
    : format === 'wav' ? bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WAVE'
    : false;
  requireCondition(valid, 400, 'Uploaded object has an unexpected file signature');
}

// Include noncurrent versions and delete markers when the bucket uses versioning.
export async function deletePrefix(prefix) {
  const objects = [];
  const resource = 's3://' + bucket() + '/' + prefix;
  let keyMarker;
  let versionMarker;
  do {
    const page = await sendCleanupCommand(s3Client, new ListObjectVersionsCommand({
      Bucket: bucket(), Prefix: prefix, KeyMarker: keyMarker, VersionIdMarker: versionMarker,
    }), resource);
    for (const entry of [...(page.Versions || []), ...(page.DeleteMarkers || [])]) {
      requireCondition(entry.Key?.startsWith(prefix) && entry.VersionId, 500, 'Invalid storage listing');
      objects.push({ Key: entry.Key, VersionId: entry.VersionId });
    }
    keyMarker = page.IsTruncated ? page.NextKeyMarker : undefined;
    versionMarker = page.IsTruncated ? page.NextVersionIdMarker : undefined;
    requireCondition(!page.IsTruncated || keyMarker, 500, 'Invalid storage pagination');
  } while (keyMarker);
  for (let offset = 0; offset < objects.length; offset += 1000) {
    const result = await sendCleanupCommand(s3Client, new DeleteObjectsCommand({
      Bucket: bucket(), Delete: { Objects: objects.slice(offset, offset + 1000), Quiet: true },
    }), resource);
    if (result.Errors?.length) {
      for (const error of result.Errors.slice(0, 10)) {
        const key = error.Key?.startsWith(prefix) ? error.Key : prefix;
        logAwsFailure('DeleteObjectsCommand', 's3://' + bucket() + '/' + key, error);
      }
      throw new Error('Storage cleanup incomplete');
    }
  }
}

export async function readJson(key) {
  const result = await s3Client.send(new GetObjectCommand({ Bucket: bucket(), Key: key }));
  return JSON.parse(await result.Body.transformToString());
}

export async function writeJson(key, value) {
  await s3Client.send(new PutObjectCommand({
    Bucket: bucket(), Key: key, Body: JSON.stringify(value), ContentType: 'application/json',
  }));
}

export function mediaUri(key) {
  return 's3://' + bucket() + '/' + key;
}

# Andaaz Se

A digital family recipe book for capturing the way people cook. Record audio and visual cues, review a timestamped recipe timeline, and keep the original recording and transcript alongside the finished recipe.

## Features

- Cognito email sign-up, verification, sign-in and password recovery
- Personal recipe collections with private, user-scoped storage
- Audio recording, photo capture and recording restart
- Background transcription and instruction extraction from Hindi or English speech
- Editable timelines with audio seeking and the original transcript
- Recipe covers, permanent deletion and deferred storage cleanup
- Responsive React interface with a warm cookbook aesthetic

## Architecture

The React and Vite frontend uses Amplify for Cognito sessions. The Express API verifies Cognito access tokens and derives ownership from the token's `sub` claim.

DynamoDB stores recipes in `AndaazSeRecipes` using `userId` as the partition key and `recipeId` as the sort key. Private S3 objects are stored under `users/{userId}/{recipeId}/`. The API issues short-lived presigned URLs for authorized media access.

A background worker uses Amazon Transcribe and the Amazon Bedrock Chat Completions API. The backend derives timeline timestamps from original transcript word references. The worker also retries deferred deletion of S3 object versions before removing the DynamoDB item.

## Local setup

Use Node.js 24 and npm.

```sh
npm --prefix frontend ci
npm --prefix backend ci
cp -n backend/.env.example backend/.env
cp -n frontend/.env.example frontend/.env
```

### Configure Cognito

Create or use a Cognito user pool and a public app client without a client secret. Enable email sign-in, email verification, SRP and refresh-token authentication.

Set matching values in the two environment files.

| Backend | Frontend |
| --- | --- |
| `COGNITO_USER_POOL_ID` | `VITE_COGNITO_USER_POOL_ID` |
| `COGNITO_CLIENT_ID` | `VITE_COGNITO_CLIENT_ID` |

### Configure AWS

Set these values in `backend/.env`.

| Variable | Purpose |
| --- | --- |
| `AWS_REGION` | S3, DynamoDB and Transcribe region, default `ap-south-1` |
| `S3_BUCKET_NAME` | Private media bucket |
| `DYNAMODB_TABLE_NAME` | Recipe table, normally `AndaazSeRecipes` |
| `BEDROCK_API_KEY` | Bedrock API key for Chat Completions |
| `BEDROCK_BASE_URL` | HTTPS OpenAI-compatible API base URL |
| `BEDROCK_MODEL_ID` | Model ID available in the configured region |
| `BEDROCK_MAX_COMPLETION_TOKENS` | Extraction output limit, default 16384 |
| `PROCESSING_WORKER` | `enabled` or `disabled` for recipe processing |

The DynamoDB table needs string keys `userId` and `recipeId`. No secondary index is required. Block public S3 access and configure bucket CORS for the frontend origin, GET and PUT, including `Content-Type` and `If-None-Match` request headers.

The backend uses the AWS SDK credential provider chain. Grant the backend appropriate S3 read/write access, DynamoDB get/put/update/query/scan access, and Transcribe start/get access. Deletion additionally requires `s3:ListBucketVersions` on the bucket, `s3:DeleteObjectVersion` on the recipe objects and `dynamodb:DeleteItem` on the table. Configure Bedrock access for the selected model and allow Transcribe to access its input and output locations.

Keep credentials and API keys out of Git. The app does not provision AWS resources or IAM policies.

### Start the applications

Run in separate terminals.

```sh
npm --prefix backend run dev
npm --prefix frontend run dev
```

Open [http://localhost:5173](http://localhost:5173), sign up and verify your email. The backend defaults to port 5001. If you change it, update `VITE_API_URL` in `frontend/.env` and keep `FRONTEND_URL` aligned with the browser origin.

Camera and microphone access require browser permission and a secure context such as localhost. Keep the backend running while recipes process or deletion cleanup is pending.

## Using the journal

1. Record a recipe and capture photos of useful cooking cues.
2. Finish and submit the recording. The processing screen shows the current stage.
3. Review the timeline, edit instruction text and save. Select a timestamp to seek the original audio.
4. Use the card menu or detail page to change the cover or delete a recipe.

Deletion removes the recipe from the collection immediately. The worker waits for outstanding upload URLs to expire, removes stored object versions, then deletes the DynamoDB item. Failed cleanup is retried. Deletion is permanent. Changing a cover preserves timeline photos. Unused uploaded covers remain private until recipe deletion.

## Verification

```sh
npm --prefix backend test
npm --prefix frontend run build
npm --prefix backend run check:aws
```

The AWS connectivity check uses read-only APIs and verifies the table key schema. It checks Bedrock configuration without invoking inference. To run a billable, 100-token Bedrock HTTP test explicitly, use

```sh
npm --prefix backend run check:bedrock
```

Recording, transcription, inference, storage and AWS requests can incur charges. The worker scans DynamoDB every 15 seconds while running.

For production, build the frontend with `npm --prefix frontend run build` and start the backend with `npm --prefix backend start` after configuring the deployment environment and origins.

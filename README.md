# Andaaz Se

A local MVP for recording cooking audio and visual cues, transcribing them, extracting instructions and reviewing a chronological recipe timeline.

## Run locally

Use Node.js 24 and npm.

```sh
npm --prefix frontend ci
npm --prefix backend ci
cp backend/.env.example backend/.env
```

Configure `backend/.env` with your existing private S3 bucket, DynamoDB table and Bedrock source region and inference profile. Use the standard AWS SDK credential provider chain, such as an AWS profile or IAM role. Keep credentials outside the repository. The example enables local-only development authentication.

Start the applications in separate terminals.

```sh
npm --prefix backend run dev
npm --prefix frontend run dev
```

Open http://localhost:5173. Browser microphone and camera access requires permission and a secure context such as localhost. The backend binds to 127.0.0.1 in development authentication mode and rejects nonlocal requests. Do not deploy this authentication mode publicly. Without real authentication, production protected routes remain unavailable.

## AWS configuration

- `AWS_REGION` defaults to `ap-south-1` for S3, DynamoDB and Transcribe.
- `S3_BUCKET_NAME` names the private bucket. Block public access. Configure bucket CORS for the local frontend origin, PUT and the `Content-Type` and `If-None-Match` headers. Browser playback and image retrieval also require GET CORS.
- `DYNAMODB_TABLE_NAME` names `AndaazSeRecipes`, with string partition key `userId` and string sort key `recipeId`.
- Set `BEDROCK_API_KEY`, `BEDROCK_BASE_URL` (HTTPS OpenAI-compatible API base), and `BEDROCK_MODEL_ID` for Chat Completions. The example uses `global.openai.gpt-6.2-sol`. `BEDROCK_MAX_COMPLETION_TOKENS` defaults to 16384.
- `AUTH_MODE=dev` requires `NODE_ENV=development`. The middleware supplies the fixed user ID. `PROCESSING_WORKER=enabled` runs the local worker.

The AWS principal needs the appropriate S3 object read/write permissions, DynamoDB get/put/update/query/scan permissions, Transcribe start/get permissions and Bedrock API key access and invocation permission for the selected model and its destinations. Transcribe also needs access to the input and output locations. Connectivity checks have their own read-only permissions.

## Processing

The backend creates server-owned keys under `users/{userId}/{recipeId}/`. Uploaded originals are write-once via conditional PUT. Transcribe writes its original JSON to `transcript.raw.json`; the worker writes the normalized words to `transcript.normalized.json`. The worker resolves model word references against the original timestamps and stores the merged timeline in DynamoDB or a separate S3 object when large. Edits change instruction text only.

The local worker discovers pending work with a filtered DynamoDB scan every 15 seconds. This incurs read usage. Conditional versions and leases prevent concurrent processing, and deterministic Transcribe job names prevent duplicate jobs. An interrupted inference with an unknown outcome requires manual retry. Failed processing can be retried from the recipe page. AWS transcription, inference, storage and requests can incur charges. Keep the server running for processing to advance.

## Checks

```sh
npm --prefix backend test
npm --prefix frontend run build
npm --prefix backend run check:aws
```

The connectivity script uses read-only APIs and verifies the table key schema. The connectivity script checks Bedrock configuration only and reports HTTP inference as unverified. Run `npm --prefix backend run check:bedrock` manually for a billable, 100-token HTTP test. The local sample script requires an explicit `--approve-aws-usage` flag and a running backend with the worker disabled. It creates one sample recipe and incurs AWS usage charges. Supply a WAV and JPEG and set `SAMPLE_DURATION_MS` to the audio duration.

```sh
PORT=5000 SAMPLE_DURATION_MS=4200 node backend/scripts/live-sample.js --approve-aws-usage sample.wav cue.jpg
```

The sample and uploaded objects remain in the configured AWS resources for review. Remove them separately if desired. No infrastructure or IAM policies are provisioned by the app.

## Local API port

The backend defaults to port 5001 because macOS ControlCenter may occupy port 5000. If you change `PORT`, set `VITE_API_URL` in `frontend/.env.local` to the matching backend base URL and restart both development servers. Keep `FRONTEND_URL` set to the browser origin, normally `http://localhost:5173`.

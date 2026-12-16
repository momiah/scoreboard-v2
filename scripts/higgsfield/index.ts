import path from 'path';
import dotenv from 'dotenv';
import { config, higgsfield, HiggsfieldError, APIError } from '@higgsfield/client/v2';

dotenv.config({ path: path.resolve(__dirname, '../../.env.local'), quiet: true });

const MODEL = 'bytedance/seedance-2.5/text-to-video';

const input = {
  prompt: 'A cinematic scene at sunset',
  duration: 5,
  resolution: '720p',
  aspect_ratio: '16:9',
};

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

async function main() {
  if (!process.env.HF_CREDENTIALS) {
    fail('HF_CREDENTIALS is not set. Add HF_CREDENTIALS=<key-id>:<key-secret> to .env.local.');
  }

  config({
    credentials: process.env.HF_CREDENTIALS,
    maxPollTime: 15 * 60 * 1000,
  });

  console.log(`Submitting ${MODEL} (${input.duration}s, ${input.resolution}, ${input.aspect_ratio})...`);

  const result = await higgsfield.subscribe(MODEL, { input, withPolling: true });
  const status: string = result.status;

  if (status === 'completed') {
    const url = result.video?.url;
    if (!url) fail(`Request ${result.request_id} completed but returned no video URL.`);
    console.log(`Completed. Request ${result.request_id}`);
    console.log(url);
    return;
  }

  const reasons: Record<string, string> = {
    failed: 'failed',
    nsfw: 'was rejected by content moderation (nsfw)',
    canceled: 'was canceled',
  };
  fail(`Request ${result.request_id} ${reasons[status] ?? `ended with status "${status}"`}. No video was produced.`);
}

main().catch((error: unknown) => {
  if (error instanceof APIError) {
    fail(`Higgsfield API error ${error.statusCode ?? ''}: ${error.name}: ${error.message}`.trim());
  }
  if (error instanceof HiggsfieldError) {
    fail(`Higgsfield error: ${error.name}: ${error.message}`);
  }
  const message = error instanceof Error ? error.message : 'unknown error';
  fail(`Request did not complete: ${message}`);
});

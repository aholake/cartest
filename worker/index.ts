interface AssetFetcher {
  fetch(request: Request): Promise<Response>;
}

interface WorkerEnv {
  ASSETS: AssetFetcher;
}

type CfRequest = Request & {
  cf?: {
    country?: string;
    colo?: string;
  };
};

const ALLOWED_ORIGINS = new Set([
  'cartest.frog.io.vn',
  'cartest.vn-driving-sim.workers.dev',
  'localhost',
  '127.0.0.1',
]);

const VALID_STATIONS = new Set([
  'start',
  'pedestrian',
  'hill',
  'wheeltrack',
  'intersection',
  'scurve',
  'parking_vertical',
  'parking_parallel',
  'railway',
  'accel',
  'finish',
]);

const VALID_REASONS = new Set([
  'passed',
  'practice_complete',
  'curb_mount',
  'score_below_80',
  'time_limit',
]);

function isAllowedOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return false;
  try {
    const parsed = new URL(origin);
    return ALLOWED_ORIGINS.has(parsed.hostname);
  } catch {
    return false;
  }
}

async function handleScoreLog(request: CfRequest): Promise<Response> {
  if (request.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405 });
  }

  if (!isAllowedOrigin(request)) {
    return new Response('Forbidden', { status: 403 });
  }

  const raw = await request.text();
  if (!raw || raw.length > 512) {
    return new Response('Bad Request', { status: 400 });
  }

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return new Response('Bad Request', { status: 400 });
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return new Response('Bad Request', { status: 400 });
  }

  const { mode, status, score, station, reason, elapsedSec, lang } = body;

  if (
    (mode !== 'exam' && mode !== 'practice') ||
    (status !== 'passed' && status !== 'failed') ||
    typeof score !== 'number' ||
    !Number.isInteger(score) ||
    score < 0 ||
    score > 100 ||
    typeof station !== 'string' ||
    !VALID_STATIONS.has(station) ||
    typeof reason !== 'string' ||
    !VALID_REASONS.has(reason) ||
    typeof elapsedSec !== 'number' ||
    !Number.isInteger(elapsedSec) ||
    elapsedSec < 0 ||
    elapsedSec > 7200 ||
    (lang !== 'vi' && lang !== 'en')
  ) {
    return new Response('Bad Request', { status: 400 });
  }

  console.log(
    JSON.stringify({
      event: 'exam_result',
      mode,
      status,
      score,
      station,
      reason,
      elapsedSec,
      lang,
      country: request.cf?.country ?? 'unknown',
      colo: request.cf?.colo ?? 'unknown',
    }),
  );

  return new Response(null, { status: 204 });
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api/score') {
      return handleScoreLog(request as CfRequest);
    }
    return env.ASSETS.fetch(request);
  },
};

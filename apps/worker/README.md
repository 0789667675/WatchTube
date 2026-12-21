# WatchTube Video Worker

The video worker is a persistent Node process. It consumes the `video-transcode`
BullMQ queue and processes video jobs with FFprobe and FFmpeg.

## Required deployment model

- Run exactly one logical worker deployment per environment.
- Do not run the worker as a serverless request handler or an API replica.
- Keep the API and worker on the same `REDIS_URL` or Redis host/port.
- Use Redis 5 or newer with BullMQ-compatible persistence and no eviction.
- Provide the same Neon-compatible `WATCHTUBE_DATABASE_URL`/`DATABASE_URL`
  configuration used by the application.
- Provide R2 credentials and raw/public bucket configuration only through the
  approved secret-management environment.
- The worker container or process must include FFmpeg and FFprobe.
- Do not run multiple deployments with the same queue until leader or
  deployment fencing is approved; BullMQ consumers may process jobs concurrently.

## Health and recovery

- Worker health includes Redis connectivity, queue counts, and last completed or
  failed job timestamps.
- Redis PING or a ready TCP connection is not sufficient; BullMQ requires Redis
  5 or newer.
- `UPLOADED`, `PROCESSING`, and recoverable `FAILED` videos can use the owner
  retry-processing API. The same deterministic job ID generation prevents
  duplicate queue records for a retry generation.
- Retries preserve valid media and do not delete existing raw or processed
  objects.

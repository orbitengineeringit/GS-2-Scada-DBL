// Optional NAV_RECORD mode for verify_navigation_perf.cjs. Use a separate
// run for timings. Requires ffmpeg on PATH, no application dependencies.
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const path = require('node:path');
module.exports = async function camera(cdp, page, dir) {
  const origin = await page.evaluate(() => performance.timeOrigin);
  let clickTime;
  let frames = [];
  cdp.on('Page.screencastFrame', ({ metadata, sessionId, data }) => {
    void cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
    frames.push({
      ms: metadata.timestamp * 1000,
      jpeg: Buffer.from(data, 'base64'),
    });
  });
  async function start() {
    frames = [];
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 94 });
    await page.waitForFunction(() => document.visibilityState === 'visible');
  }
  async function finish(name, duration) {
    const end = await page.evaluate(
      () => performance.timeOrigin + performance.now(),
    );
    await cdp.send('Page.stopScreencast');
    if (!frames.length || !clickTime) throw Error('Missing recording or click');
    const output = path.join(dir, name + '.mp4');
    const encoder = spawn(
      'ffmpeg',
      [
        '-y',
        '-loglevel',
        'error',
        '-f',
        'image2pipe',
        '-framerate',
        '20',
        '-vcodec',
        'mjpeg',
        '-i',
        'pipe:0',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '15',
        '-pix_fmt',
        'yuv420p',
        '-movflags',
        '+faststart',
        output,
      ],
      { stdio: ['pipe', 'ignore', 'inherit'] },
    );
    const exit = once(encoder, 'close');
    // Keep wall clock time even when Chrome coalesces unchanged frames.
    let i = 0;
    for (let ms = 0; ms < (duration ?? end - clickTime); ms += 50) {
      while (i + 1 < frames.length && frames[i + 1].ms <= clickTime + ms) i++;
      if (!encoder.stdin.write(frames[i].jpeg))
        await once(encoder.stdin, 'drain');
    }
    encoder.stdin.end();
    const [code] = await exit;
    if (code !== 0) throw Error('Video encoding failed');
    console.log(
      name,
      frames.length,
      'frames',
      Math.round(frames[0].ms - clickTime),
      Math.round(frames.at(-1).ms - clickTime),
    );
    frames = [];
  }
  await start();
  return {
    start,
    mark(at) {
      clickTime = origin + at;
    },
    finish,
  };
};

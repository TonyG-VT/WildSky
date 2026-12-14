import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { join } from 'node:path';
import { writeFileSync } from 'node:fs';
export function movieWriter(stem, fps) {
    const ff = spawn(
        'ffmpeg',
        [
            '-hide_banner',
            '-loglevel',
            'error',
            '-n',
            '-f',
            'image2pipe',
            '-framerate',
            String(fps),
            '-vcodec',
            'mjpeg',
            '-i',
            'pipe:0',
            '-c:v',
            'libx264',
            '-preset',
            'veryfast',
            '-crf',
            '20',
            '-pix_fmt',
            'yuv420p',
            stem + '-picture.mp4',
        ],
        { stdio: ['pipe', 'inherit', 'inherit'] },
    );
    const finished = once(ff, 'exit');
    ff.stdin.on('error', () => {});
    return {
        async frame(jpeg) {
            if (!ff.stdin.write(jpeg)) await once(ff.stdin, 'drain');
        },
        async finish(sounds, zero) {
            ff.stdin.end();
            const [code] = await finished;
            if (code) throw new Error('ffmpeg picture ' + code);
            // Render the game's own WAV clips at the exact game-clock events heard in this take.
            const urls = [...new Set(sounds.map((s) => s.url))],
                files = urls.flatMap((url) => ['-i', join('dist', new URL(url, 'http://localhost').pathname)]);
            const lines = sounds.map(
                (s, i) =>
                    '[' +
                    (urls.indexOf(s.url) + 1) +
                    ':a]volume=' +
                    s.gain +
                    ',adelay=' +
                    Math.max(0, Math.round(s.at - zero)) +
                    ':all=1[a' +
                    i +
                    ']',
            );
            lines.push(
                sounds.map((_, i) => '[a' + i + ']').join('') +
                    'amix=inputs=' +
                    sounds.length +
                    ':normalize=0,alimiter=limit=0.92,apad[mix]',
            );
            writeFileSync(stem + '-mix.txt', lines.join(';\n'));
            execFileSync('ffmpeg', [
                '-hide_banner',
                '-loglevel',
                'error',
                '-n',
                '-i',
                stem + '-picture.mp4',
                ...files,
                '-/filter_complex',
                stem + '-mix.txt',
                '-map',
                '0:v',
                '-map',
                '[mix]',
                '-shortest',
                '-c:v',
                'copy',
                '-c:a',
                'aac',
                '-b:a',
                '128k',
                '-movflags',
                '+faststart',
                stem + '.mp4',
            ]);
        },
        abort() {
            ff.stdin.end();
            ff.kill();
        },
    };
}
